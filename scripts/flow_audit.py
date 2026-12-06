#!/usr/bin/env python3
"""화면 흐름 점검(D-036, D-037). 계획을 세울 때처럼 화면을 앞뒤로 오가며 무엇이 남고 무엇이 처음으로 돌아가는지 잰다.
2판 화면(T-078, T-082, 문서 03 2판 80줄): 지도 + 시트의 세 모드(일정·장소·숙박), 여행 시트, 메뉴를 오간다.
- 누름 수: 앱을 연 첫 화면(여행 개요)부터 과업까지 누른 수(docs/09-ux-review.md의 ① 3일차 일정, ② 프라도 설명, ③ 마드리드→코르도바 이동)
- 자리 유지: 장소 모드의 목록(추천/전체 후보)·검색어·범주·목록 위치·펼친 장소, 일정 모드의 날짜·펼친 블록, 뒤로 가기, 새로 고침
준비: 앱의 데이터에서 마드리드(프라도 미술관 포함)·코르도바·세비야의 인기 장소를 골라 계획을 기기에 넣고 "일정 만들기"로 일정을 만든다.
실행: <venv>/bin/python -I scripts/flow_audit.py <앱 주소> [가로x세로, 기본 390x844] [프록시 주소]
출력: 상황별 결과(JSON). 기다릴 때는 page.wait_for_timeout을 쓴다.
"""
import json
import sys

from playwright.sync_api import sync_playwright

CHROME = "/opt/pw-browsers/chromium"  # 환경이 제공하는 크로미움의 고정 경로(판 번호가 바뀌어도 같다)
GL_ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]  # 헤드리스에서 2판 지도(WebGL)를 그리려고 소프트웨어 GL을 쓴다
PRADO = "Q160112"
SEED_JS = """async ([prado]) => {
  const gz = async (u) => { const r = await fetch(u); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json(); };
  const [tier1, cities] = await Promise.all([gz('data/places_tier1.json.gz'), gz('data/cities.json.gz')]);
  const { inDest } = await import(new URL('src/data/dest.js', location.href).href);
  const { sortByProminence } = await import(new URL('src/data/places.js', location.href).href);
  const top = (id, n) => sortByProminence(tier1.filter((p) => inDest(p, cities.find((c) => c.id === id)))).slice(0, n).map((p) => p.id);
  const sel = [...new Set([prado, ...top('Q2807', 6), ...top('Q5818', 3), ...top('Q8717', 5)])];
  const plan = { trip: { start: '2027-05-01', end: '2027-05-07', cities: ['Q2807', 'Q5818', 'Q8717'], people: 2, tastes: ['museum'] }, selection: sel, custom: {}, days: {}, lodging: {}, reservations: {}, version: 1 };
  localStorage.setItem('trip01.plan.v1', JSON.stringify(plan)); localStorage.removeItem('trip01.nav2.v1');
  return sel.length;
}"""
# 장소 모드의 보기 상태(시트 안만 본다: 메뉴·여행 시트에도 같은 모양의 단추가 있다)
PLACES_STATE = """() => { const s = document.querySelector('.ui2 .u2-sheet'); if (!s) return null; const q = s.querySelector('.u2-search-in');
  const seg = s.querySelector('.u2-lseg button[aria-pressed="true"]'), cat = s.querySelector('.u2-cats .u2-cat[aria-pressed="true"]'), sc = s.querySelector('.u2-scroll'), op = s.querySelector('.u2-pr.is-open');
  return { 목록: seg ? seg.textContent.trim() : null, 검색어: q ? q.value : null, 범주: cat ? cat.getAttribute('aria-label') : null, 위치: sc ? Math.round(sc.scrollTop) : null, 펼친장소: op ? op.dataset.prow : null }; }"""


def main():
    url = sys.argv[1]
    w, h = (int(x) for x in (sys.argv[2] if len(sys.argv) > 2 else "390x844").split("x"))
    proxy = {"server": sys.argv[3]} if len(sys.argv) > 3 else None
    out = {"ui": 2, "viewport": f"{w}x{h}"}
    errors = []

    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=CHROME, headless=True, proxy=proxy, args=GL_ARGS)
        pg = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=1, locale="ko-KR").new_page()
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.on("console", lambda m: errors.append(m.text[:160]) if m.type == "error" and "404" not in m.text else None)  # 이동 시간 파일이 없는 지자체의 404는 정상 동작

        def wait(ms=500):
            pg.wait_for_timeout(ms)

        hsh = lambda: pg.evaluate("location.hash")
        state = lambda: {**(pg.evaluate(PLACES_STATE) or {}), "주소": hsh()}

        def mode(name):
            pg.click(f'.u2-seg button:has-text("{name}")'); wait(900)

        def fresh():
            """앱을 처음 연 상태: 기기에 적어 둔 화면 위치를 지우고 주소의 #도 없이 연다(여행 개요)"""
            pg.evaluate("() => localStorage.removeItem('trip01.nav2.v1')"); pg.goto(url, wait_until="domcontentloaded"); pg.wait_for_selector(".u2-crw", timeout=60000); wait(1500)

        def compare(before, after):
            return {k: (f"{before.get(k)} (그대로)" if before.get(k) == after.get(k) else f"{before.get(k)} → {after.get(k)}") for k in after}

        try:
            pg.goto(url, wait_until="domcontentloaded", timeout=90000); pg.wait_for_selector(".ui2", timeout=60000)
            out["준비 고른 장소"] = pg.evaluate(SEED_JS, [PRADO])
            pg.reload(wait_until="domcontentloaded"); pg.wait_for_selector(".u2-sfoot .u2-btn", timeout=60000); wait(800)
            pg.click(".u2-sfoot .u2-btn"); pg.wait_for_function("() => !!JSON.parse(localStorage.getItem('trip01.plan.v1')).itinerary", timeout=120000); wait(1500)
            days = pg.evaluate("() => JSON.parse(localStorage.getItem('trip01.plan.v1')).itinerary.days.map((d) => ({ date: d.date, ids: d.items.filter((i) => i.kind === 'place').map((i) => i.id) }))")
            prado_day = next((i + 1 for i, d in enumerate(days) if PRADO in d["ids"]), None)
            out["일정"] = {"날 수": len(days), "프라도 날": prado_day}

            # ---- 누름 수(문서 09 ①~③): 여행 개요에서 시작한다
            fresh(); out["처음 화면"] = hsh()
            pg.click('.u2-chip[data-n="3"]'); wait(800)
            out["① 3일차 일정"] = {"누름": 1, "확인": pg.locator(".u2-sheet h1, .u2-sheet h2").first.inner_text().replace("\n", " ")[:40], "주소": hsh()}
            fresh()
            if prado_day:
                pg.click(f'.u2-chip[data-n="{prado_day}"]'); pg.wait_for_selector(f'.u2-sg-place[data-block="{PRADO}"] .u2-tb-main', timeout=15000); wait(600)
                pg.click(f'.u2-sg-place[data-block="{PRADO}"] .u2-tb-main'); wait(1200)
                out["② 프라도 설명(일정에서)"] = {"누름": 2, "펼침": pg.locator(".u2-tb.is-open").count(), "주소": hsh()}
            fresh(); mode("장소"); pg.wait_for_selector(".u2-pr", timeout=30000); wait(800)
            row = pg.locator(f'[data-prow="{PRADO}"] .u2-pm')
            if row.count():
                row.first.click(); wait(1000)
                out["② 프라도 설명(장소에서)"] = {"누름": 2, "펼침": pg.locator(f'.u2-pr.is-open[data-prow="{PRADO}"]').count(), "주소": hsh()}
            fresh()
            tp = [x.get_attribute("aria-label") for x in pg.locator(".u2m-tp").all()]
            leg = next((x for x in tp if x and x.startswith("마드리드에서 코르도바")), None)
            out["③ 마드리드→코르도바 이동(개요 지도)"] = {"누름": 0 if leg else None, "이름표": leg, "이름표 수": len(tp)}
            xd = None  # 코르도바로 가는 이동 카드가 있는 날(날짜 칩을 차례로 눌러 찾는다. 누름 수는 그 날 칩 하나)
            for n in range(1, len(days) + 1):
                pg.click(f'.u2-chip[data-n="{n}"]'); wait(700)
                xc = pg.locator(".u2-xc")
                if xc.count() and "코르도바" in (xc.first.get_attribute("aria-label") or ""):
                    xd = n; out["③ 이동 카드(하루 일정)"] = {"누름": 1, "날": n, "카드": xc.first.get_attribute("aria-label")}; break
            if xd is None:
                out["③ 이동 카드(하루 일정)"] = "코르도바로 가는 이동 카드를 찾지 못함"

            # ---- 장소 모드: 목록·검색어·범주·위치·펼침이 다른 모드·메뉴·여행 시트·새로 고침 뒤에도 남는가
            fresh(); mode("장소"); pg.wait_for_selector(".u2-pr", timeout=30000); wait(800)
            pg.click('.u2-sheet .u2-lseg button:has-text("전체 후보")'); wait(1200)
            pg.fill(".u2-sheet .u2-search-in", "de"); wait(800)
            pg.locator(".u2-sheet .u2-cats .u2-cat").nth(1).click(); wait(800)
            pg.evaluate("() => { const s = document.querySelector('.ui2 .u2-sheet .u2-scroll'); if (s) s.scrollTop = 600; }"); wait(500)
            base = state(); out["b0 장소 모드에서 정한 보기"] = base
            mode("일정"); mode("장소"); wait(600)
            out["b1 일정 모드에 다녀오면"] = compare(base, state())
            pg.click(".u2-fab-menu"); wait(700); pg.click(".u2-fab-menu"); wait(700)
            out["b2 메뉴를 열고 닫으면"] = compare(base, state())
            pg.click(".u2-fab-trip"); wait(900); pg.click(".u2-fab-trip"); wait(900)
            out["b3 여행 시트를 열고 닫으면"] = compare(base, state())
            first = pg.locator(".u2-sheet .u2-pr .u2-pm").first; first.scroll_into_view_if_needed(); first.click(); wait(1000)
            opened = state(); out["b4 장소를 펼친 상태"] = opened
            mode("숙박"); mode("장소"); wait(800)
            out["b4 펼친 채 숙박 모드에 다녀오면"] = compare(opened, state())
            pg.reload(wait_until="domcontentloaded"); pg.wait_for_selector(".u2-pr", timeout=60000); wait(2500)
            out["b5 새로 고침 뒤"] = compare(opened, state())
            pg.click(".u2-cityb"); wait(600); pg.locator(".u2-cityrow:not(.is-current)").first.click(); wait(2500)
            out["b6 도시를 바꾸면"] = {**compare(opened, state()), "조건 지우기 단추": pg.locator('.u2-sheet button:has-text("조건 지우기")').count() > 0}

            # ---- 일정 모드: 날짜와 펼친 블록
            mode("일정"); pg.click('.u2-chip[data-n="2"]'); pg.wait_for_selector(".u2-tb-main", timeout=15000); wait(800)
            pg.locator(".u2-tb .u2-tb-main").first.click(); wait(1000); day_open = hsh()
            mode("장소"); mode("일정")
            out["c1 하루 일정에서 블록을 펼친 채 장소 모드에 다녀오면"] = f"{day_open} → {hsh()}"
            mode("숙박"); mode("일정")
            out["c2 숙박 모드에 다녀오면"] = f"{day_open} → {hsh()}"

            # ---- 뒤로 가기와 주소
            trail = [hsh()]
            mode("장소"); trail.append(hsh()); pg.click(".u2-fab-menu"); wait(700); trail.append(hsh())
            backs = []
            for _ in range(3):
                pg.go_back(); wait(900); backs.append(hsh() if pg.url.startswith(url) else "앱을 벗어남")
            out["d1 일정(2일째) → 장소 → 메뉴 뒤 뒤로 가기 세 번"] = {"간 자리": trail, "뒤로": backs}
            out["d2 주소"] = pg.url.replace(url, "/")
        finally:
            out["화면 오류"] = errors
            print(json.dumps(out, ensure_ascii=False, indent=1))
            b.close()


if __name__ == "__main__":
    main()
