#!/usr/bin/env python3
"""앱 흐름 점검(와이어프레임 검증 항목). 이 환경의 Chromium으로 로컬 사이트를 열어 화면 흐름과 콘솔 오류를 확인한다.
기본은 2판 화면(T-078 10단계, docs/03-screen-flow.md 3절): 여행 만들기 → 여행지 → 장소 고르기 → 일정 → 숙박 → 공유.
--ui1을 주면 예전 1판 흐름(S1 → S8, 섬 여행지, 전체 일정 대안, 장소 한국어 설명)을 주소에 ?ui=1을 붙여 그대로 점검한다.
실행: <venv>/bin/python -I scripts/flow_check.py <주소> <스크린샷 디렉터리> [--ui1]
"""
import json
import pathlib
import sys
import time
from urllib.parse import parse_qsl, urlencode, urljoin, urlsplit, urlunsplit

from playwright.sync_api import sync_playwright

CHROME = "/opt/pw-browsers/chromium"  # 환경이 제공하는 크로미움의 고정 경로(판 번호가 바뀌어도 같다)
GL_ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]  # 헤드리스에서 2판 지도(WebGL)를 그리려고 소프트웨어 GL을 쓴다
PLAN = "() => JSON.parse(localStorage.getItem('trip01.plan.v1') || 'null')"
# 2판 지도에 그린 여행지 점의 화면 좌표(지도 층의 points). 2판은 여행지를 지도 점을 눌러 고른다
MAP_XY = """(id) => { const h = document.querySelector('.u2-map'); const L = h && h.__tripMap && h.__tripMap.state.layer;
  const p = L && L.points.find((q) => q.id === id); const r = h && h.getBoundingClientRect(); return p ? [p.xy[0] + r.left, p.xy[1] + r.top] : null; }"""


def ui_url(url, ui=None):
    """주소의 ui 값을 바꾼다(None이면 뺀다). 2판이 기본 화면이므로 1판은 ui=1을 붙여 연다"""
    s = urlsplit(url)
    q = [(k, v) for k, v in parse_qsl(s.query, keep_blank_values=True) if k != "ui"]
    if ui is not None:
        q.append(("ui", ui))
    return urlunsplit((s.scheme, s.netloc, s.path, urlencode(q), s.fragment))


def flow_v2(url, shots):
    """2판 흐름: 새 여행(달력·취향·지도에서 여행지·이름) → 장소 고르러 가기 → 추천 모두 담기 → 일정 만들기 → 날짜 칩·블록 펼침·새로 고침
    → 블록 메뉴(다른 날로 옮기기, 날짜만 풀기) → 숙박 구역 바꾸기(다시 만들기 점) → 메뉴(공유·앱 정보·뒤로 가기) → 1판 링크"""
    res = {"ui": 2, "console_errors": [], "http404": [], "flow_errors": [], "external_hosts": {}, "failed_hosts": {}, "steps": {}}
    S = res["steps"]
    host0 = urlsplit(url).netloc
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=CHROME, headless=True, args=GL_ARGS)
        pg = None
        try:
            ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, locale="ko-KR")
            pg = ctx.new_page()

            def watch(page, tag=""):
                def con(m):
                    if m.type != "error":
                        return
                    # 이동 시간 파일이 없는 지자체의 404는 세기만 한다(직선 추정으로 대체되는 정상 동작)
                    (res["http404"] if "404" in m.text else res["console_errors"]).append(tag + m.text[:160])

                def req(r):
                    h = urlsplit(r.url).netloc
                    if h and h != host0:
                        res["external_hosts"][h] = res["external_hosts"].get(h, 0) + 1

                def fail(r):
                    h = urlsplit(r.url).netloc
                    if h and h != host0:
                        res["failed_hosts"][h] = res["failed_hosts"].get(h, 0) + 1

                page.on("console", con)
                page.on("pageerror", lambda e: res["console_errors"].append(f"{tag}pageerror: {e}"))
                page.on("dialog", lambda d: (res["console_errors"].append(f"{tag}dialog: {d.message}"), d.dismiss()))
                page.on("request", req)
                page.on("requestfailed", fail)

            watch(pg)
            hsh = lambda: pg.evaluate("location.hash")
            plan = lambda: pg.evaluate(PLAN)

            def txt(sel):
                loc = pg.locator(sel)
                return loc.first.inner_text().replace("\n", " | ")[:240] if loc.count() else None

            def note(msg):
                res["flow_errors"].append(msg)

            # ① 여행 만들기: 매개변수 없는 주소는 2판(#trip 새 여행 시트)
            t0 = time.time()
            pg.goto(ui_url(url), wait_until="domcontentloaded", timeout=60000)
            try:
                pg.wait_for_function("() => document.querySelectorAll('.u2m-cand').length > 50", timeout=30000)
            except Exception:
                res["boot_html"] = pg.inner_html("#app")[:600]
                return res
            time.sleep(1.5)
            S["boot"] = {"s": round(time.time() - t0, 2), "hash": hsh(), "ui2": pg.locator(".ui2").count(), "ui1": pg.locator(".steps, nav.tabs").count(), "fab": txt(".u2-fab-trip")}
            pg.click('.u2-dy[data-day="2027-06-01"]')
            pg.click('.u2-dy[data-day="2027-06-05"]')
            pg.locator('.u2-tc:has-text("유적·기념물")').click()
            time.sleep(0.4)
            # ② 여행지: 지도에서 세비야 › 코르도바
            for cid in ("Q8717", "Q5818"):
                xy = pg.evaluate(MAP_XY, cid)
                if not xy:
                    note(f"지도에서 여행지 {cid}의 점을 찾지 못함")
                    continue
                pg.mouse.move(*xy)
                pg.mouse.down()
                time.sleep(0.3)
                pg.mouse.up()
                time.sleep(0.6)
            pg.mouse.move(195, 830)
            # 여행 이름(D-078 E1): 비우면 자동 이름, 적으면 그 이름
            S["name"] = {"fab_auto": txt(".u2-fab-trip"), "placeholder": pg.get_attribute("#u2-tname", "placeholder"), "note_empty": txt("#u2-tname-note")}
            pg.fill("#u2-tname", "안달루시아 봄 여행")
            time.sleep(0.4)
            S["name"]["fab_named"] = txt(".u2-fab-trip")
            pg.locator("#u2-tname").scroll_into_view_if_needed()
            pg.screenshot(path=str(shots / "v2_trip.png"))
            # 고른 장소가 없으면 맨 아래 단추는 "장소 고르러 가기"(D-078 E8) → 장소 모드
            S["trip_footer"] = txt(".u2-sfoot .u2-btn")
            pg.click(".u2-sfoot .u2-btn")
            time.sleep(2.5)
            P = plan()
            S["after_make"] = {"hash": hsh(), "fab": txt(".u2-fab-trip"), "toast": txt(".u2-toast-text"), "cities": P["trip"].get("cities"), "name": P["trip"].get("name")}
            # ③ 장소 고르기: 목록 줄에는 "영업시간 정보 없음"이 없다(E7). 펼친 설명에 라이선스 링크(E5)
            pg.wait_for_selector(".u2-pr", timeout=30000)
            time.sleep(1.5)
            S["places"] = {"rows": pg.locator(".u2-pr").count(), "check_spans": pg.locator(".u2-pm-chk").count(),
                           "hours_unknown_in_rows": pg.locator('.u2-pr .u2-pm:has-text("영업시간 정보 없음")').count(), "footer": txt(".u2-sfoot .u2-btn")}
            pg.screenshot(path=str(shots / "v2_places.png"))
            pg.locator(".u2-pr .u2-pm").first.click()
            try:
                pg.wait_for_selector(".u2-pb-lic", timeout=10000)
            except Exception:
                note("장소 모드에서 펼친 설명의 라이선스 줄이 보이지 않음")
            time.sleep(0.8)
            S["place_open"] = {"hash": hsh(), "license": txt(".u2-pb-lic"), "links": [a.get_attribute("href") for a in pg.locator(".u2-pb-lic a").all()]}
            if pg.locator(".u2-pb-lic").count():
                pg.locator(".u2-pb-lic").first.scroll_into_view_if_needed()
                pg.screenshot(path=str(shots / "v2_place_license.png"))
            pg.locator(".u2-pr .u2-pm").first.click()  # 접기
            time.sleep(0.6)
            pg.locator(".u2-addall").first.click()
            time.sleep(0.5)
            S["picked"] = len(plan()["selection"])
            # ④ 일정: 맨 아래 "일정 만들기"
            S["places_footer"] = txt(".u2-sfoot .u2-btn")
            pg.click(".u2-sfoot .u2-btn")
            pg.wait_for_function("() => !!JSON.parse(localStorage.getItem('trip01.plan.v1')).itinerary", timeout=90000)
            time.sleep(2)
            P = plan()
            its = P["itinerary"]["days"]
            S["itinerary"] = {"hash": hsh(), "days": len(its), "items": sum(len([i for i in d["items"] if i["kind"] == "place"]) for d in its),
                              "days_with_origin": sum(1 for d in its if d.get("origin")), "overflow": len(P["itinerary"].get("overflow") or [])}
            pg.screenshot(path=str(shots / "v2_overview.png"))
            # 날짜 칩 → 그날, 고른 날짜를 다시 누르면 개요(D-078 E3)
            pg.click('.u2-chip[data-n="2"]')
            time.sleep(0.8)
            tap = hsh()
            pg.click('.u2-chip[data-n="2"]')
            time.sleep(0.8)
            S["day_chip"] = {"tap": tap, "retap": hsh()}
            # 1일차 첫 블록 펼치기 → 라이선스 줄 → 새로 고침해도 펼침(D-078 E15)
            pg.click('.u2-chip[data-n="1"]')
            pg.wait_for_selector(".u2-tb-main", timeout=15000)
            time.sleep(1)
            day1 = [i["id"] for i in its[0]["items"] if i["kind"] == "place"]
            pg.locator(".u2-tb .u2-tb-main").first.click()
            time.sleep(1.2)
            S["block_open"] = {"hash": hsh(), "license": txt(".u2-pb-lic"), "compass_opacity": pg.evaluate("(() => { const c = document.querySelector('.u2-compass'); return c ? getComputedStyle(c).opacity : null; })()")}
            before = hsh()
            pg.reload(wait_until="domcontentloaded")
            try:
                pg.wait_for_selector(".u2-tb-main", timeout=30000)
            except Exception:
                note("새로 고친 뒤 타임라인이 보이지 않음")
            time.sleep(2.5)
            S["reload"] = {"before": before, "after": hsh(), "open_blocks": pg.locator(".u2-tb.is-open").count(), "license_lines": pg.locator(".u2-pb-lic").count()}
            # 블록 메뉴(D-078 E19): 일정 생성이 날짜를 정한 장소는 "날짜만 풀기"를 누를 수 없다 → 다른 날로 옮겨 직접 배치 → 그 메뉴에서 풀기
            pid = day1[0] if day1 else None
            more = pg.locator(".u2-tb-more").first
            pname = (more.get_attribute("aria-label") or "").split(" 메뉴")[0]
            more.click()
            time.sleep(0.8)
            un = pg.locator('.u2-mrow:has-text("날짜만 풀기")')
            S["unpin_auto"] = {"place": pname, "rows": un.count(), "disabled": un.first.is_disabled() if un.count() else None, "text": txt('.u2-mrow:has-text("날짜만 풀기")')}
            pg.screenshot(path=str(shots / "v2_blockmenu_auto.png"))
            pg.locator('.u2-mrow:has-text("다른 날로 옮기기")').click()
            time.sleep(0.6)
            pg.locator(".u2-daylist .u2-mrow").nth(1).click()
            pin_js = "(id) => Object.values(JSON.parse(localStorage.getItem('trip01.plan.v1')).days || {}).some((a) => a.includes(id))"
            day2_js = "(id) => { const d = JSON.parse(localStorage.getItem('trip01.plan.v1')).itinerary.days[1]; return !!d && d.items.some((i) => i.id === id); }"
            try:
                pg.wait_for_function(pin_js, arg=pid, timeout=30000)
                pg.wait_for_function(day2_js, arg=pid, timeout=60000)
            except Exception:
                note("다른 날로 옮긴 결과가 계획에 보이지 않음")
            time.sleep(2.5)
            P = plan()
            S["moved"] = {"pinned": [d for d, a in (P.get("days") or {}).items() if pid in a], "hash": hsh(), "toast": txt(".u2-toast-text")}
            pg.click('.u2-chip[data-n="2"]')
            time.sleep(1.2)
            target = next((x for x in pg.locator(".u2-tb-more").all() if (x.get_attribute("aria-label") or "").startswith(pname + " 메뉴")), None)
            if target is None:
                note("2일차에서 옮긴 장소의 블록 메뉴를 찾지 못함")
            else:
                target.click()
                time.sleep(0.8)
                un = pg.locator('.u2-mrow:has-text("날짜만 풀기")')
                S["unpin_pinned"] = {"disabled": un.first.is_disabled() if un.count() else None, "text": txt('.u2-mrow:has-text("날짜만 풀기")')}
                pg.screenshot(path=str(shots / "v2_blockmenu_pinned.png"))
                if un.count() and not un.first.is_disabled():
                    un.first.click()
                    try:
                        pg.wait_for_function("(id) => !Object.values(JSON.parse(localStorage.getItem('trip01.plan.v1')).days || {}).some((a) => a.includes(id))", arg=pid, timeout=30000)
                    except Exception:
                        note("날짜만 풀기 뒤에도 배치가 남음")
                    time.sleep(3)
                    P = plan()
                    S["unpinned"] = {"selected": pid in P["selection"], "pinned": [d for d, a in (P.get("days") or {}).items() if pid in a], "toast": txt(".u2-toast-text")}
            # ⑤ 숙박: 구역만 바꿔도 "일정 다시 만들기"에 점(D-078 E11), 구역 근거 한 줄(E9)
            pg.click('.u2-seg button:has-text("숙박")')
            pg.wait_for_selector(".u2-srm", timeout=15000)
            time.sleep(1.2)
            S["stay_before"] = {"hash": hsh(), "footer": txt(".u2-sfoot .u2-btn"), "dot": pg.locator(".u2-sfoot .u2-btn-dot").count()}
            pg.locator(".u2-srm").first.click()
            time.sleep(1)
            S["zones"] = [x.replace("\n", " | ")[:90] for x in pg.locator(".u2-zr").all_inner_texts()]
            alt = pg.locator("button.u2-zr:not(.is-on)")
            if alt.count():
                alt.first.click()
                time.sleep(1.2)
            else:
                note("고를 수 있는 다른 숙박 구역이 없음")
            P = plan()
            S["stay_after_zone"] = {"lodging": {k: {"zone": (v or {}).get("zone"), "nights": (v or {}).get("nights")} for k, v in (P.get("lodging") or {}).items()},
                                    "footer": txt(".u2-sfoot .u2-btn"), "dot": pg.locator(".u2-sfoot .u2-btn-dot").count(), "toast": txt(".u2-toast-text")}
            pg.screenshot(path=str(shots / "v2_stay_drift.png"))
            pg.click('.u2-seg button:has-text("일정")')
            time.sleep(1)
            S["plan_drift_line"] = txt(".u2-drift")
            # ⑥ 공유: 메뉴(#menu) → 공유 묶음 → 앱 정보("Trip01", 1판 링크는 ?ui=1) → 뒤로 가기로 닫힘
            pg.click(".u2-fab-menu")
            time.sleep(0.8)
            S["menu_hash"] = hsh()
            pg.click('.u2-mg-hd[data-mg="share"]')
            time.sleep(0.8)
            S["share"] = {"text": txt("#u2-mg-share"), "controls": pg.locator("#u2-mg-share button, #u2-mg-share a").count()}
            pg.screenshot(path=str(shots / "v2_menu_share.png"))
            pg.click('.u2-mg-hd[data-mg="about"]')
            time.sleep(0.8)
            about = txt("#u2-mg-about") or ""
            v1_href = pg.get_attribute("#u2-mg-about a.u2-btn", "href")
            S["about"] = {"text": about, "has_app_name": "Trip01" in about, "v1_href": v1_href}
            pg.screenshot(path=str(shots / "v2_menu_about.png"))
            pg.go_back()
            time.sleep(0.8)
            S["back_closes_menu"] = {"hash": hsh(), "menu": pg.locator(".u2-menu").count()}
            # 1판 링크는 같은 기기의 여행으로 1판을 연다
            if v1_href:
                p1 = ctx.new_page()
                watch(p1, "v1link: ")
                p1.goto(urljoin(pg.url, v1_href), wait_until="domcontentloaded", timeout=60000)
                try:
                    p1.wait_for_selector(".steps, nav.tabs", timeout=30000)
                except Exception:
                    note("1판 링크에서 1판 화면이 보이지 않음")
                time.sleep(1.5)
                S["v1_link"] = {"url": p1.url[len(url.rstrip('/')):], "ui1": p1.locator(".steps, nav.tabs").count(), "ui2": p1.locator(".ui2").count()}
                p1.close()
        finally:
            if pg is not None:
                try:
                    pg.screenshot(path=str(shots / "v2_last.png"))
                except Exception:
                    pass
            b.close()
    return res


def flow_v1(url, shots):
    """1판 흐름(T-078 10단계 전까지의 점검 그대로). 2판이 기본 화면이 되어 주소에 ?ui=1을 붙여 연다"""
    url = ui_url(url, "1")
    res = {"ui": 1, "console_errors": [], "steps": {}}
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=CHROME, headless=True)
        page = None
        try:
            ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, locale="ko-KR")
            page = ctx.new_page()
            page.on("console", lambda m: res["console_errors"].append(m.text) if m.type == "error" else None)
            page.on("pageerror", lambda e: res["console_errors"].append(f"pageerror: {e}"))
            t = time.time(); page.goto(url, wait_until="networkidle", timeout=60000)
            try:
                page.wait_for_selector(".steps", timeout=30000)
            except Exception:
                res["boot_html"] = page.inner_html("#app")[:600]; return res
            res["steps"]["boot_s"] = round(time.time() - t, 2)
            page.screenshot(path=str(shots / "s1.png"))
            # S1 ①: 나라(고정)·기간·인원 → 다음
            dates = page.locator("input[type=date]"); dates.nth(0).fill("2027-05-01"); dates.nth(1).fill("2027-05-10")
            page.click("text=다음 ▶"); page.wait_for_selector(".destlist .card.dest", timeout=10000)
            # S1 ②: 여행지 카드(D-030). 목록 수, 섬 필터, 취향 필터, 검색 → 선택
            res["steps"]["dest_cards"] = page.locator(".destlist .card.dest").count()
            res["steps"]["dest_first"] = page.locator(".destlist .card.dest").first.inner_text().replace("\n", " | ")[:260]
            res["steps"]["dest_ko_summaries"] = page.locator(".destlist .card.dest .lead.ko").count()  # E5 한국어 소개(D-032)
            page.click(".seg button:has-text('섬')"); time.sleep(0.3); res["steps"]["dest_islands"] = page.locator(".destlist .card.dest").count(); page.click(".seg button:has-text('전체')")
            # 인기와 취향 추천을 따로 본다(D-049): 취향을 골라도 순서는 인기순 그대로, 취향 추천은 10곳, "취향 추천만"과 "취향순"으로 따로 본다
            res["steps"]["dest_popular"] = page.locator(".destlist .card.dest .chip.pop").count()
            res["steps"]["categories"] = page.locator(".tastes button.taste").count()
            page.locator(".tastes button.taste:has-text('해변')").click(); time.sleep(0.3); res["steps"]["dest_first_with_beach_taste"] = page.locator(".destlist .card.dest").first.inner_text().split("\n")[0][:30]
            res["steps"]["dest_recommended"] = page.locator(".destlist .card.dest .chip.rec").count()
            res["steps"]["dest_rec_why"] = page.locator(".destlist .card.dest .recwhy").first.inner_text()[:70]
            page.click("button.reconly"); time.sleep(0.3); res["steps"]["dest_beach"] = page.locator(".destlist .card.dest").count(); page.click("button.reconly")
            page.click(".sortseg button:has-text('취향순')"); time.sleep(0.3); res["steps"]["dest_first_taste_sort"] = page.locator(".destlist .card.dest").first.inner_text().split("\n")[0][:30]; page.click(".sortseg button:has-text('인기순')")
            page.click("button.poponly"); time.sleep(0.3); res["steps"]["dest_poponly"] = page.locator(".destlist .card.dest").count(); page.click("button.poponly"); page.locator(".tastes button.taste:has-text('해변')").click()
            tastes = page.locator(".tastes button.taste"); tastes.nth(2).click(); tastes.nth(0).click()
            page.fill("input[placeholder*='여행지 검색']", "madrid"); time.sleep(0.4)
            res["steps"]["city_hits"] = [x.strip().split("\n")[0][:40] for x in page.locator(".destlist .card.dest .title").all_inner_texts()][:4]
            page.locator(".destlist .card.dest .pick").first.click(); time.sleep(0.2)
            res["steps"]["city_chip"] = page.locator(".picked .chip.on").first.inner_text()
            page.screenshot(path=str(shots / "s1_dest.png"))
            page.click(".stepnav .btn:has-text('다음')"); page.wait_for_selector(".airport", timeout=5000); res["steps"]["s1_step3"] = True
            # S1 ③ 공항(D-029): 검색 → 첫 제안 선택, 여행 형태
            page.locator("input[placeholder*='공항 검색']").first.fill("madrid"); page.wait_for_selector(".airport .chips button.chip", timeout=5000)
            res["steps"]["airport_hits"] = [x.strip()[:70] for x in page.locator(".airport .chips button.chip").all_inner_texts()][:3]; page.locator(".airport .chips button.chip").first.click()
            res["steps"]["airport_in"] = page.locator(".airport .chip.on").first.inner_text()
            page.screenshot(path=str(shots / "s1_tastes.png"))
            page.click("text=장소 고르러 가기"); page.wait_for_selector(".card", timeout=30000); time.sleep(1)
            res["steps"]["summary_cards"] = page.locator(".card").count(); res["steps"]["summary_profile"] = page.locator(".section p").first.inner_text()[:80]
            page.screenshot(path=str(shots / "s2.png"))
            page.wait_for_selector(".recprev .recrow", timeout=20000); res["steps"]["summary_rec_preview"] = page.locator(".recprev .recrow").count(); res["steps"]["summary_addall"] = page.locator("button.addall").first.inner_text()
            page.locator(".card .btn.explore").first.click(); page.wait_for_selector(".toolbar .seg", timeout=10000); time.sleep(2)
            res["steps"]["rec_cards"] = page.locator(".card").count(); res["steps"]["rec_first"] = page.locator(".card .title").first.inner_text() if page.locator(".card").count() else None
            res["steps"]["rec_note"] = page.locator("p.note").first.inner_text()[:100]
            res["steps"]["rec_bundles"] = page.locator("h3.bundlehead").all_inner_texts()
            page.screenshot(path=str(shots / "s3_rec.png"))
            page.click("text=대안 ▸"); page.wait_for_selector(".sheet", timeout=10000); res["steps"]["alt_rows"] = page.locator(".sheet .row").count(); page.click(".sheet .close")
            page.click("button:has-text('전체 후보')"); page.wait_for_selector(".card", timeout=30000); time.sleep(1)
            res["steps"]["cards"] = page.locator(".card").count(); res["steps"]["note"] = page.locator(".note").first.inner_text()[:120]
            res["steps"]["map_canvas"] = page.locator(".map canvas").count()
            page.screenshot(path=str(shots / "s3.png"))
            # 범주 필터와 검색
            page.locator(".toolbar.chips button").nth(2).click(); time.sleep(0.5); res["steps"]["cards_filtered"] = page.locator(".card").count(); page.locator(".toolbar.chips button").nth(2).click()
            page.fill("input[placeholder='장소 이름 검색']", "prado"); time.sleep(0.5); res["steps"]["cards_prado"] = page.locator(".card").count()
            res["steps"]["first_title"] = page.locator(".card .title").first.inner_text()
            page.locator(".card").first.click(); page.wait_for_selector(".sheet", timeout=10000); time.sleep(1.5)
            res["steps"]["detail_title"] = page.locator(".sheet h2").inner_text(); res["steps"]["detail_text"] = page.locator(".sheet").inner_text()[:400]
            res["steps"]["detail_gmaps"] = [f"{a.inner_text()} → {a.get_attribute('href')[42:]}" for a in page.locator(".sheet a[href*='maps/search']").all()]  # 이름+도시 검색, 좌표(D-035)
            res["steps"]["detail_desc_heading"] = page.locator(".sheet .desc-h").inner_text().replace("\n", " ")  # 설명이 아직 없는 장소는 "생성 전"
            page.screenshot(path=str(shots / "s6.png"))
            page.click(".sheet .btn:has-text('선택')"); time.sleep(0.3); page.click(".sheet .close")
            # S4: 선택한 장소를 1일에 배치, 숙박 탭
            page.click("nav.tabs button:has-text('일정')"); page.wait_for_selector(".arr .mini.place", timeout=10000)
            page.locator(".mini.place").first.click(); page.locator(".daybox[data-drop]:not(.none) .dayhead").first.click(); time.sleep(0.3)  # 장소를 집고 1일을 누른다(묶음 13)
            res["steps"]["day1_items"] = page.locator(".daybox[data-drop]:not(.none)").first.locator(".mini").count()
            page.click(".toolbar .seg button:has-text('숙박')"); page.wait_for_selector("input[type=number]", timeout=5000); res["steps"]["lodging_zones"] = page.locator(".chips button.chip").count()
            page.screenshot(path=str(shots / "s4.png"))
            page.click("button:has-text('장소 배치')"); page.click("button:has-text('일정 생성')"); page.wait_for_selector("text=이 날 재생성", timeout=60000); time.sleep(1)
            res["steps"]["itin_days"] = page.locator(".toolbar .chip").count(); res["steps"]["itin_items"] = page.locator(".card .title").count(); res["steps"]["itin_note"] = page.locator("p.note").first.inner_text()[:120]
            page.screenshot(path=str(shots / "s5.png"))
            page.click("button:has-text('비용 €')"); page.wait_for_selector(".sheet", timeout=10000); res["steps"]["cost_total"] = page.locator(".sheet p").first.inner_text()[:60]; page.screenshot(path=str(shots / "s5_cost.png")); page.click(".sheet .close")
            page.click("nav.tabs button:has-text('공유')"); page.wait_for_selector("text=구글맵 일괄 저장", timeout=5000)
            res["steps"]["share_links"] = page.locator("a[href*='maps/dir']").count(); res["steps"]["share_limit"] = page.locator("p.note").first.inner_text()[:100]
            page.screenshot(path=str(shots / "s7.png"))
            page.click("nav.tabs button:has-text('설정')"); page.wait_for_selector("text=출처 표기", timeout=5000)
            page.fill("input[placeholder*='trip-2027']", "assuii0311-dot/Trip---01"); page.click("button:has-text('연결 확인')"); page.wait_for_selector("text=연결됨:", timeout=30000)
            res["steps"]["gh_check"] = page.locator("p.note:has-text('연결됨')").inner_text()[:80]
            page.screenshot(path=str(shots / "s8.png"))
            res["steps"]["tabs"] = page.locator("nav.tabs button").count()
            # --- 섬 여행지 흐름(D-030): 마요르카섬 선택 → 요약 → 추천·전체 후보 → 장소 선택 → 숙박 구역 → 일정 생성
            ctx2 = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, locale="ko-KR"); pg = ctx2.new_page(); isl = {}
            isl["missing_files_404"] = 0  # 이동 시간 파일이 없는 지자체의 404는 세기만 한다(직선 추정으로 대체되는 정상 동작)
            def on_console(m):
                if m.type != "error": return
                if "404" in m.text: isl["missing_files_404"] += 1
                else: res["console_errors"].append("island: " + m.text)
            pg.on("console", on_console)
            pg.on("pageerror", lambda e: res["console_errors"].append(f"island pageerror: {e}"))
            pg.goto(url, wait_until="networkidle", timeout=60000); pg.wait_for_selector(".steps", timeout=30000)
            d2 = pg.locator("input[type=date]"); d2.nth(0).fill("2027-06-01"); d2.nth(1).fill("2027-06-05"); pg.click("text=다음 ▶"); pg.wait_for_selector(".destlist .card.dest", timeout=10000)
            pg.fill("input[placeholder*='여행지 검색']", "mallorca"); time.sleep(0.4); isl["card"] = pg.locator(".destlist .card.dest").first.inner_text().replace("\n", " | ")[:300]
            pg.locator(".destlist .card.dest .pick").first.click(); pg.screenshot(path=str(shots / "island_s1.png"))
            pg.click(".stepnav .btn:has-text('다음')"); pg.wait_for_selector(".airport", timeout=5000)
            pg.locator("input[placeholder*='공항 검색']").first.focus(); pg.wait_for_selector(".airport .chips button.chip", timeout=5000); isl["airport_first"] = pg.locator(".airport .chips button.chip").first.inner_text().split("\n")[0]
            pg.click("text=장소 고르러 가기"); pg.wait_for_selector(".card", timeout=30000); time.sleep(1)
            isl["summary"] = pg.locator(".card").first.inner_text().replace("\n", " | ")[:260]; pg.screenshot(path=str(shots / "island_s2.png"))
            pg.locator(".card .btn.explore").first.click(); pg.wait_for_selector(".toolbar .seg", timeout=10000); time.sleep(3)
            isl["rec_cards"] = pg.locator(".card").count(); isl["rec_note"] = pg.locator("p.note").first.inner_text()[:110]
            picks = pg.locator(".card button[aria-label='선택']"); [picks.nth(i).click() for i in range(min(5, picks.count()))]
            pg.click("button:has-text('전체 후보')"); pg.wait_for_selector(".card", timeout=30000); time.sleep(1.5); isl["all_note"] = pg.locator(".note").first.inner_text()[:110]; pg.screenshot(path=str(shots / "island_s3.png"))
            pg.click("nav.tabs button:has-text('일정')"); pg.wait_for_selector(".arr .mini.place", timeout=10000); isl["arrange_groups"] = pg.locator(".arr-cityhead h2").all_inner_texts()[:3]
            pg.click(".toolbar .seg button:has-text('숙박')"); pg.wait_for_selector("input[type=number]", timeout=5000); isl["lodging_zones"] = [x[:30] for x in pg.locator(".chips button.chip").all_inner_texts()][:3]
            pg.click("button:has-text('장소 배치')"); pg.click("button:has-text('일정 생성')"); pg.wait_for_selector("text=이 날 재생성", timeout=60000); time.sleep(1)
            isl["itin_note"] = pg.locator("p.note").first.inner_text()[:120]; isl["itin_items"] = pg.locator(".card .title").count(); pg.screenshot(path=str(shots / "island_s5.png"))
            res["island"] = isl; ctx2.close()
            # --- 전체 일정 대안(E2 4절 5·6항, D-051): 여행지 네 곳을 일부러 돌아가는 순서로 고른다 → 대안 창의 네 안 → 이동 최소안 적용 → 숙박 탭에서 순서 바꾸기 → 일정표의 추정 안내
            ctx4 = b.new_context(viewport={"width": 1180, "height": 820}, device_scale_factor=1, locale="ko-KR"); pt = ctx4.new_page(); ta = {}
            pt.on("console", lambda m: res["console_errors"].append("tripalts: " + m.text) if m.type == "error" and "404" not in m.text else None)
            pt.on("pageerror", lambda e: res["console_errors"].append(f"tripalts pageerror: {e}"))
            pt.goto(url, wait_until="networkidle", timeout=60000); pt.wait_for_selector(".steps", timeout=30000)
            d4 = pt.locator("input[type=date]"); d4.nth(0).fill("2027-05-01"); d4.nth(1).fill("2027-05-10"); pt.click("text=다음 ▶"); pt.wait_for_selector(".destlist .card.dest", timeout=10000)
            pt.locator(".tastes button.taste:has-text('종교')").click()
            for q in ("madrid", "barcelona", "granada", "sevilla"):
                pt.fill("input[placeholder*='여행지 검색']", q); time.sleep(0.4); pt.locator(".destlist .card.dest .pick").first.click()
            pt.fill("input[placeholder*='여행지 검색']", ""); pt.click(".stepnav .btn:has-text('다음')"); pt.wait_for_selector(".airport", timeout=5000)
            pt.click("text=장소 고르러 가기"); pt.wait_for_selector(".card .btn.explore", timeout=30000); time.sleep(1)
            pt.locator(".card .btn.explore").first.click(); pt.wait_for_selector("h3.bundlehead", timeout=20000); time.sleep(1)
            tp = pt.locator(".card button[aria-label='선택']"); [tp.nth(i).click() for i in range(min(3, tp.count()))]  # 첫 여행지에서 세 곳을 고른다(고른 장소가 일수에 반영된다)
            ta["rec_note_before"] = pt.locator("p.note").first.inner_text()[:70]
            pt.click("button:has-text('대안 ▸')"); pt.wait_for_selector(".altcard", timeout=20000); time.sleep(0.5)
            ta["alts"] = [x.replace("\n", " | ")[:150] for x in pt.locator(".altcard .alttitle").all_inner_texts()]
            ta["routes"] = [x.replace("\n", " ")[:90] for x in pt.locator(".altcard .altroute").all_inner_texts()]
            ta["move_legs"] = pt.locator(".altcard[data-key='move'] .altlegs").inner_text()[:160]; ta["warn_lines"] = [x[:110] for x in pt.locator(".altcard .warnline").all_inner_texts()][:4]
            ta["estimate_note"] = pt.locator(".tripalts .estnote").count(); pt.screenshot(path=str(shots / "tripalts.png"))
            pt.locator(".altcard[data-key='move'] .applyalt").click(); time.sleep(0.5); ta["notice_apply"] = pt.locator(".toast").inner_text()[:60] if pt.locator(".toast").count() else None
            ta["plan_after_apply"] = pt.evaluate("(() => { const p = JSON.parse(localStorage.getItem('trip01.plan.v1') || '{}'); return { cities: p.trip.cities, nights: Object.fromEntries(Object.entries(p.lodging || {}).map(([k, v]) => [k, v.nights])), balance: p.trip.foreignBalance }; })()")
            pt.click(".sheet .close"); pt.click("nav.tabs button:has-text('일정')"); pt.click(".toolbar .seg button:has-text('숙박')"); pt.wait_for_selector(".citymove", timeout=10000)
            ta["lodging_titles"] = [x.split("\n")[0][:40] for x in pt.locator(".card .title").all_inner_texts()][:4]
            pt.locator(".citymove .movedown").first.click(); time.sleep(0.3); ta["order_after_move"] = pt.evaluate("JSON.parse(localStorage.getItem('trip01.plan.v1')).trip.cities")
            pt.locator(".citymove .moveup").nth(1).click(); time.sleep(0.3); ta["order_restored"] = pt.evaluate("JSON.parse(localStorage.getItem('trip01.plan.v1')).trip.cities")
            pt.click("button:has-text('장소 배치')"); pt.click("button:has-text('일정 생성')"); pt.wait_for_selector("text=이 날 재생성", timeout=90000); time.sleep(1)
            ta["itin_note"] = pt.locator("p.note").first.inner_text()[:90]
            ta["estimate_notes_in_itinerary"] = pt.evaluate("(() => { const p = JSON.parse(localStorage.getItem('trip01.plan.v1')); return (p.itinerary?.days || []).filter((d) => d.intercity).map((d) => [d.intercity.from, d.intercity.to, d.intercity.leg.best.mode, d.intercity.leg.best.confidence]); })()")
            res["tripalts"] = ta; ctx4.close()
            # --- 장소 한국어 설명과 듣기(E5 4절 9항, D-033): 코르도바 → 전체 후보 → 생성 이름으로 검색 → 상세 → 듣기
            # 헤드리스 브라우저에는 음성이 없으므로 가짜 음성 합성기를 넣어 화면 연결만 확인한다(실제 소리는 기기에서 확인)
            ctx3 = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, locale="ko-KR"); e5 = {}
            ctx3.add_init_script("(() => { const log = []; const synth = { getVoices: () => [{ lang: 'ko-KR', localService: true, name: 'fake-ko' }], speak: (u) => log.push(u.text), cancel: () => log.push('<cancel>') };"
                                 " Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true }); window.SpeechSynthesisUtterance = function (t) { this.text = t; }; window.__speechLog = log; })();")
            pd = ctx3.new_page()
            pd.on("console", lambda m: res["console_errors"].append("e5: " + m.text) if m.type == "error" and "404" not in m.text else None)
            pd.on("pageerror", lambda e: res["console_errors"].append(f"e5 pageerror: {e}"))
            pd.goto(url, wait_until="networkidle", timeout=60000); pd.wait_for_selector(".steps", timeout=30000)
            d3 = pd.locator("input[type=date]"); d3.nth(0).fill("2027-04-01"); d3.nth(1).fill("2027-04-04"); pd.click("text=다음 ▶"); pd.wait_for_selector(".destlist .card.dest", timeout=10000)
            pd.fill("input[placeholder*='여행지 검색']", "cordoba"); time.sleep(0.4); e5["dest"] = pd.locator(".destlist .card.dest .title").first.inner_text().split("\n")[0][:30]
            pd.locator(".destlist .card.dest .pick").first.click(); pd.click(".stepnav .btn:has-text('다음')"); pd.wait_for_selector(".airport", timeout=5000)
            pd.click("text=장소 고르러 가기"); pd.wait_for_selector(".card", timeout=30000); time.sleep(1)
            pd.locator(".card .btn.explore").first.click(); pd.wait_for_selector(".toolbar .seg", timeout=10000); time.sleep(1.5)
            pd.click("button:has-text('전체 후보')"); pd.wait_for_selector(".card", timeout=30000); time.sleep(1)
            pd.fill("input[placeholder='장소 이름 검색']", "칼리프"); time.sleep(0.5); e5["search_hits"] = pd.locator(".card").count()
            pd.locator(".card").first.click(); pd.wait_for_selector(".sheet .desc-ko", timeout=10000)
            e5["title"] = pd.locator(".sheet h2").inner_text().replace("\n", " "); e5["heading"] = pd.locator(".sheet .desc-h").inner_text().replace("\n", " | ")
            e5["summary"] = pd.locator(".sheet .desc-ko > p").first.inner_text()[:80]
            pd.locator(".sheet .desc-ko summary").click(); e5["detail_paragraphs"] = pd.locator(".sheet .desc-ko details p").count()
            e5["source_links"] = pd.locator(".sheet .desc-ko .note a").count(); pd.locator(".sheet .desc-ko").scroll_into_view_if_needed(); pd.screenshot(path=str(shots / "s6_ko.png"))
            pd.click(".sheet .speak"); time.sleep(0.2); e5["speak_button_after_click"] = pd.locator(".sheet .speak").inner_text()
            log = pd.evaluate("window.__speechLog"); spoken = [x for x in log if x != "<cancel>"]
            e5["spoken_chunks"] = len(spoken); e5["spoken_first"] = spoken[:2]; e5["spoken_has_latin_parens"] = any("(" in x and any("a" <= ch.lower() <= "z" for ch in x[x.index("("):]) for x in spoken)
            pd.click(".sheet .speak"); time.sleep(0.2); e5["speak_button_after_stop"] = pd.locator(".sheet .speak").inner_text(); e5["cancel_calls"] = pd.evaluate("window.__speechLog").count("<cancel>")
            res["e5_place"] = e5; ctx3.close()
        finally:
            if page is not None:
                try:
                    page.screenshot(path=str(shots / "last.png"))
                except Exception:
                    pass
            b.close()
    return res


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if len(args) < 2:
        sys.exit(__doc__)
    url, shots = args[0], pathlib.Path(args[1])
    shots.mkdir(parents=True, exist_ok=True)
    res = flow_v1(url, shots) if "--ui1" in sys.argv[1:] else flow_v2(url, shots)
    print(json.dumps(res, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
