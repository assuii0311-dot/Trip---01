#!/usr/bin/env python3
"""앱 흐름 점검(와이어프레임 검증 항목). 이 환경의 Chromium으로 로컬 사이트를 열어 화면 흐름과 콘솔 오류를 확인한다.
2판 화면(T-078 10단계, docs/03-screen-flow.md 3절): 여행 만들기 → 여행지 → 장소 고르기 → 일정 → 숙박 → 공유.
1판 흐름 점검(--ui1)은 1판 화면 코드와 함께 지웠다(T-083). 예전 주소(?ui=1)로 열어도 2판이 뜨는지만 본다.
실행: <venv>/bin/python -I scripts/flow_check.py <주소> <스크린샷 디렉터리>
"""
import json
import pathlib
import sys
import time
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from playwright.sync_api import sync_playwright

CHROME = "/opt/pw-browsers/chromium"  # 환경이 제공하는 크로미움의 고정 경로(판 번호가 바뀌어도 같다)
GL_ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]  # 헤드리스에서 2판 지도(WebGL)를 그리려고 소프트웨어 GL을 쓴다
PLAN = "() => JSON.parse(localStorage.getItem('trip01.plan.v1') || 'null')"
# 2판 지도에 그린 여행지 점의 화면 좌표(지도 층의 points). 2판은 여행지를 지도 점을 눌러 고른다
MAP_XY = """(id) => { const h = document.querySelector('.u2-map'); const L = h && h.__tripMap && h.__tripMap.state.layer;
  const p = L && L.points.find((q) => q.id === id); const r = h && h.getBoundingClientRect(); return p ? [p.xy[0] + r.left, p.xy[1] + r.top] : null; }"""


def ui_url(url, ui=None):
    """주소의 ui 값을 바꾼다(None이면 뺀다). 1판을 지운 뒤(T-083)에는 예전 주소(?ui=1)가 2판을 여는지 볼 때만 붙인다"""
    s = urlsplit(url)
    q = [(k, v) for k, v in parse_qsl(s.query, keep_blank_values=True) if k != "ui"]
    if ui is not None:
        q.append(("ui", ui))
    return urlunsplit((s.scheme, s.netloc, s.path, urlencode(q), s.fragment))


def flow_v2(url, shots):
    """2판 흐름: 새 여행(달력·취향·지도에서 여행지·이름) → 장소 고르러 가기 → 추천 모두 담기 → 일정 만들기 → 날짜 칩·블록 펼침·새로 고침
    → 블록 메뉴(다른 날로 옮기기, 날짜만 풀기) → 숙박 구역 바꾸기(다시 만들기 점) → 메뉴(공유·앱 정보·뒤로 가기) → 예전 주소(?ui=1)"""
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
            S["boot"] = {"s": round(time.time() - t0, 2), "hash": hsh(), "ui2": pg.locator(".ui2").count(), "fab": txt(".u2-fab-trip")}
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
            # ⑥ 공유: 메뉴(#menu) → 공유 묶음 → 앱 정보("Trip01", 예전 화면 링크 없음) → 뒤로 가기로 닫힘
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
            S["about"] = {"text": about, "has_app_name": "Trip01" in about, "links": pg.locator("#u2-mg-about a").count()}
            pg.screenshot(path=str(shots / "v2_menu_about.png"))
            pg.go_back()
            time.sleep(0.8)
            S["back_closes_menu"] = {"hash": hsh(), "menu": pg.locator(".u2-menu").count()}
            # 예전 1판 주소(?ui=1)로 열어도 같은 기기의 여행으로 2판이 뜬다(T-083)
            p1 = ctx.new_page()
            watch(p1, "legacy: ")
            p1.goto(ui_url(url, "1"), wait_until="domcontentloaded", timeout=60000)
            try:
                p1.wait_for_selector(".ui2 .u2-fab-trip", timeout=30000)
            except Exception:
                note("예전 주소(?ui=1)에서 2판 화면이 보이지 않음")
            time.sleep(1.5)
            S["legacy_ui1_url"] = {"ui2": p1.locator(".ui2").count(), "boot_error": p1.locator("#app .boot").count(), "fab": p1.locator(".u2-fab-trip").first.inner_text() if p1.locator(".u2-fab-trip").count() else None}
            p1.close()
        finally:
            if pg is not None:
                try:
                    pg.screenshot(path=str(shots / "v2_last.png"))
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
    res = flow_v2(url, shots)
    print(json.dumps(res, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
