#!/usr/bin/env python3
"""편집 동작 브라우저 점검. 처음에는 묶음 13(1판) 점검이었고, 2판 화면(T-078, T-082)으로 옮기며 2판에 있는 같은 동작을 본다.
- 끌어 놓기: 타임라인 안에서 블록 순서 바꾸기, 날짜 띠의 칩에 놓아 다른 날로 옮기기(1판 "끌어다 놓기")
- 블록 메뉴의 앞으로·뒤로(끌어 놓기의 대체 동작, 1판 "위로·아래로")
- 여행지 빼기(여행 고치기 시트의 목록에서 찾기): 그 여행지에서 고른 장소도 함께 빠진다(확인 시트)
- 여행지 밖에서 고른 곳 지우기, 고른 장소 모두 지우기(1판 "모두 지우기")
- 범주 설명: 취향 칩을 누른 채 있으면 뜻과 예시(1판 "범주 설명 보기")
2판에 없는 1판 동작(D-078 E18: 되살리지 않는다)은 결과의 not_in_v2에 적는다.
준비: 앱의 데이터에서 마드리드(인기순 8곳)·마요르카섬(3곳)·세비야(1곳, 여행지 밖)를 골라 계획을 기기에 넣고 "일정 만들기"로 일정을 만든다.
실행: <venv>/bin/python -I scripts/batch13_check.py <앱 주소> <스크린샷 디렉터리> [가로x세로, 기본 390x844]
"""
import json
import pathlib
import sys

from playwright.sync_api import sync_playwright

CHROME = "/opt/pw-browsers/chromium"  # 환경이 제공하는 크로미움의 고정 경로(판 번호가 바뀌어도 같다)
GL_ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]  # 헤드리스에서 2판 지도(WebGL)를 그리려고 소프트웨어 GL을 쓴다
MADRID, MALLORCA, SEVILLA = "Q2807", "Q8828", "Q8717"
NOT_IN_V2 = ["다음 단계 버튼(2판은 입력 단계 없이 여행 시트 한 장)", "자동 배정 단추(2판은 일정 만들기가 날짜를 정한다)", "집어서 넣기(2판은 블록 메뉴의 다른 날로 옮기기와 끌어 놓기)"]
# 앱의 데이터와 모듈(data/dest.js inDest, data/places.js sortByProminence)로 준비 계획을 만든다
SEED_JS = """async ([madrid, mallorca, sevilla]) => {
  const gz = async (u) => { const r = await fetch(u); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json(); };
  const [tier1, cities] = await Promise.all([gz('data/places_tier1.json.gz'), gz('data/cities.json.gz')]);
  const { inDest } = await import(new URL('src/data/dest.js', location.href).href);
  const { sortByProminence } = await import(new URL('src/data/places.js', location.href).href);
  const city = (id) => cities.find((c) => c.id === id);
  const top = (id, n) => sortByProminence(tier1.filter((p) => inDest(p, city(id)))).slice(0, n).map((p) => p.id);
  const sel = [...top(madrid, 8), ...top(mallorca, 3), ...top(sevilla, 1)];
  const plan = { trip: { start: '2027-05-01', end: '2027-05-06', cities: [madrid, mallorca], people: 2, tastes: ['museum'] }, selection: sel, custom: {}, days: {}, lodging: {}, reservations: {}, version: 1 };
  localStorage.setItem('trip01.plan.v1', JSON.stringify(plan)); localStorage.removeItem('trip01.nav2.v1');
  return { selection: sel, mallorca: top(mallorca, 3), sevilla: top(sevilla, 1) };
}"""
PLAN_JS = "() => JSON.parse(localStorage.getItem('trip01.plan.v1'))"


def main():
    url, shots = sys.argv[1], pathlib.Path(sys.argv[2]); shots.mkdir(parents=True, exist_ok=True)
    w, h = (int(v) for v in (sys.argv[3] if len(sys.argv) > 3 else "390x844").split("x"))
    res = {"ui": 2, "viewport": f"{w}x{h}", "console_errors": [], "dialogs": [], "flow_errors": [], "not_in_v2": NOT_IN_V2}
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=CHROME, headless=True, args=GL_ARGS)
        pg = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=1, locale="ko-KR").new_page()
        pg.on("console", lambda m: res["console_errors"].append(m.text[:160]) if m.type == "error" and "404" not in m.text else None)  # 이동 시간 파일이 없는 지자체의 404는 정상 동작(flow_check와 같다)
        pg.on("pageerror", lambda e: res["console_errors"].append(f"pageerror: {e}"))
        pg.on("dialog", lambda d: (res["dialogs"].append(d.message), d.accept()))  # 2판은 브라우저 대화 상자를 쓰지 않는다(0이어야 한다)
        plan = lambda: pg.evaluate(PLAN_JS)
        note = lambda m: res["flow_errors"].append(m)

        def toast(has, wait=60000):
            sel = f".u2-toast-text:has-text('{has}')"
            try:
                pg.wait_for_selector(sel, timeout=wait); return pg.locator(sel).first.inner_text()
            except Exception:
                note(f"알림을 기다렸지만 보이지 않음: {has}"); return None

        def day_ids(n):
            d = (plan().get("itinerary") or {}).get("days") or []
            return [i["id"] for i in d[n - 1]["items"] if i["kind"] == "place"] if len(d) >= n else []

        def center(sel):
            """요소 가운데의 화면 좌표(화면 밖이면 None). 화면을 밀지 않는다: 여럿을 잴 때 앞서 잰 좌표가 바뀌지 않게"""
            bb = pg.locator(sel).first.bounding_box()
            return (bb["x"] + bb["width"] / 2, bb["y"] + bb["height"] / 2) if bb and 0 <= bb["y"] + bb["height"] / 2 <= h else None

        def show(sel, block="center"):
            pg.locator(sel).first.evaluate("(e, b) => e.scrollIntoView({ block: b })", block); pg.wait_for_timeout(400)

        def drag(src, dst, shot):
            """마우스로 블록을 누르고 바로 움직여 끈다(useBlockPress: 마우스는 누르고 0.5초 안에 움직이면 끌기). 놓기 전의 이름표·강조를 돌려준다"""
            pg.mouse.move(*src); pg.mouse.down(); pg.mouse.move(src[0], src[1] + 14, steps=3); pg.mouse.move(*dst, steps=12); pg.wait_for_timeout(300)
            seen = {"ghost": pg.locator(".u2-dragghost").count(), "hint": pg.locator(".u2-dragghost small").first.inner_text() if pg.locator(".u2-dragghost small").count() else None,
                    "chip_drop": pg.locator(".u2-chip.is-drop").count()}
            pg.screenshot(path=str(shots / shot)); pg.mouse.up(); pg.wait_for_timeout(300)
            return seen

        try:
            pg.goto(url, wait_until="domcontentloaded", timeout=60000); pg.wait_for_selector(".ui2", timeout=30000)
            seed = pg.evaluate(SEED_JS, [MADRID, MALLORCA, SEVILLA]); res["seed"] = {"picked": len(seed["selection"]), "mallorca": seed["mallorca"], "outside": seed["sevilla"]}
            pg.reload(wait_until="domcontentloaded"); pg.wait_for_selector(".u2-sfoot .u2-btn", timeout=30000); pg.wait_for_timeout(1000)
            pg.click(".u2-sfoot .u2-btn"); pg.wait_for_function("() => !!JSON.parse(localStorage.getItem('trip01.plan.v1')).itinerary", timeout=90000); pg.wait_for_timeout(2000)
            counts = [len(day_ids(i + 1)) for i in range(len(plan()["itinerary"]["days"]))]
            dn = next((i + 1 for i, c in enumerate(counts) if c >= 3), None)  # 장소가 3곳 이상인 첫 날(첫날은 도착 시각에 따라 적을 수 있다)
            res["places_per_day"] = counts; res["day"] = dn
            if dn is None:
                raise RuntimeError("장소가 3곳 이상인 날이 없음")
            other = 1 if dn != 1 else 2  # 날짜 띠로 옮길 다른 날

            # 끌어 놓기 1: 그 날 첫 블록을 둘째 블록 아래로(타임라인 안 순서 바꾸기)
            pg.click(f'.u2-chip[data-n="{dn}"]'); pg.wait_for_selector(".u2-tb-main", timeout=15000); pg.wait_for_timeout(1200)
            ids = day_ids(dn)
            show(f'.u2-sg-place[data-block="{ids[0]}"]')
            a, c2 = center(f'.u2-sg-place[data-block="{ids[0]}"] .u2-tb-main'), center(f'.u2-sg-place[data-block="{ids[1]}"] .u2-tb-main')
            if not (a and c2):
                note("첫째·둘째 블록이 한 화면에 보이지 않아 끌지 못함")
            else:
                seen = drag(a, (c2[0], c2[1] + 12), "b13_1_reorder_drag.png")
                res["drag_reorder"] = {**seen, "notice": toast("번째로 옮겼습니다"), "before": ids[:3], "after": day_ids(dn)[:3]}
            # 블록 메뉴의 앞으로(방금 둘째로 간 블록을 다시 첫째로)
            pg.wait_for_timeout(800)
            moved = day_ids(dn)[1]  # 지금 둘째 블록을 앞으로
            show(f'.u2-sg-place[data-block="{moved}"]'); pg.click(f'.u2-sg-place[data-block="{moved}"] .u2-tb-more'); pg.wait_for_selector(".u2-menusheet", timeout=5000); pg.wait_for_timeout(300)
            rows = [x.split("\n")[0] for x in pg.locator(".u2-menusheet .u2-mrow").all_inner_texts()]
            pg.locator('.u2-menusheet .u2-mrow:has-text("앞으로 옮기기")').click()
            res["menu_step"] = {"place": moved, "rows": rows, "notice": toast("1번째로 옮겼습니다"), "after": day_ids(dn)[:3]}
            pg.wait_for_timeout(800)
            # 끌어 놓기 2: 그 날 블록을 날짜 띠의 다른 날 칩에 놓는다(다른 날로 옮기기, 일정을 다시 만든다)
            pg.evaluate("() => { const s = document.querySelector('.ui2 .u2-sheet .u2-scroll'); if (s) s.scrollTop = 0; }"); pg.wait_for_timeout(400)
            ids = day_ids(dn); pid = ids[0]; date2 = plan()["itinerary"]["days"][other - 1]["date"]
            a, chip = center(f'.u2-sg-place[data-block="{pid}"] .u2-tb-main'), center(f'.u2-chip[data-n="{other}"]')
            if not (a and chip):
                note(f"블록과 {other}일째 칩이 한 화면에 보이지 않아 끌지 못함")
            else:
                seen = drag(a, chip, "b13_2_chip_drag.png")
                try:
                    pg.wait_for_function("([id, d]) => (JSON.parse(localStorage.getItem('trip01.plan.v1')).days[d] || []).includes(id)", arg=[pid, date2], timeout=30000)
                except Exception:
                    note(f"{other}일째 칩에 놓은 장소가 날짜 배치에 없음")
                pg.wait_for_timeout(2500)
                res["drag_to_day"] = {**seen, "place": pid, "to_day": other, "pinned": [d for d, v in plan()["days"].items() if pid in v], "in_that_day": pid in day_ids(other), "notice": pg.locator(".u2-toast-text").first.inner_text() if pg.locator(".u2-toast-text").count() else None}

            # 여행지 빼기: 여행 고치기 시트 → 목록에서 찾기 → 마요르카섬의 ✓ → 확인 시트
            pg.click(".u2-fab-trip"); pg.wait_for_selector(".u2-find", timeout=10000); pg.wait_for_timeout(600)
            # 범주 설명: 취향 칩을 누른 채 있으면 뜻과 예시
            tc = center(".u2-tc")
            if tc:
                pg.mouse.move(*tc); pg.mouse.down(); pg.wait_for_timeout(700); pg.mouse.up(); pg.wait_for_timeout(200)
                res["category_help"] = pg.locator(".u2-tip").first.inner_text()[:120] if pg.locator(".u2-tip").count() else None
                res["category_help_toggled"] = plan()["trip"].get("tastes")  # 누른 채 있으면 고르기가 바뀌지 않아야 한다(['museum'] 그대로)
            pg.click(".u2-find"); pg.wait_for_selector(".u2-finder input[type=search]", timeout=5000)
            pg.fill(".u2-finder input[type=search]", "마요르카"); pg.wait_for_timeout(600)
            before_sel = len(plan()["selection"])
            # 모든 여행지 목록 안에서 찾는다(T-086: 목록이 시트 맨 끝으로 가서, 범위가 없으면 위쪽 "취향에 맞는 도시"의 고른 줄이 먼저 잡힌다)
            pg.locator(".u2-finder .u2-dr.is-on .u2-add").first.click()
            pg.wait_for_selector(".u2-confirm", timeout=15000); ask = pg.locator(".u2-confirm").inner_text().replace("\n", " ")
            pg.screenshot(path=str(shots / "b13_3_remove_dest.png")); pg.locator(".u2-confirm button:text-is('빼기')").click(); pg.wait_for_timeout(1200)
            pl = plan(); left = [i for i in seed["mallorca"] if i in pl["selection"]]
            res["remove_destination"] = {"cities": pl["trip"]["cities"], "picked_before": before_sel, "picked_after": len(pl["selection"]), "mallorca_places_left": len(left), "confirm": ask[:160]}
            # 여행지 밖에서 고른 곳 지우기(세비야 1곳), 고른 장소 모두 지우기
            pg.fill(".u2-finder input[type=search]", ""); pg.click(".u2-find"); pg.wait_for_timeout(500)
            if pg.locator(".u2-clearorphan").count():
                lab = pg.locator(".u2-clearorphan").inner_text(); pg.locator(".u2-clearorphan").scroll_into_view_if_needed(); pg.click(".u2-clearorphan")
                pg.locator(".u2-confirm button:text-is('모두 지우기')").click(); pg.wait_for_timeout(800)
                pl = plan(); res["clear_orphan"] = {"button": lab, "outside_left": len([i for i in seed["sevilla"] if i in pl["selection"]]), "picked": len(pl["selection"])}
            else:
                note("여행지 밖에서 고른 곳 지우기 단추가 보이지 않음")
            lab = pg.locator(".u2-clearall").inner_text() if pg.locator(".u2-clearall").count() else None
            if lab:
                pg.locator(".u2-clearall").scroll_into_view_if_needed(); pg.click(".u2-clearall"); pg.wait_for_selector(".u2-confirm", timeout=5000)
                ask = pg.locator(".u2-confirm").inner_text().replace("\n", " "); pg.locator(".u2-confirm button:text-is('모두 지우기')").click(); pg.wait_for_timeout(800)
                pl = plan(); res["clear_all"] = {"button": lab, "picked": len(pl["selection"]), "assigned": sum(len(v) for v in pl["days"].values()), "confirm": ask[:120], "notice": pg.locator(".u2-toast-text").first.inner_text() if pg.locator(".u2-toast-text").count() else None}
            else:
                note("고른 장소 모두 지우기 단추가 보이지 않음")
            pg.screenshot(path=str(shots / "b13_4_cleared.png"))
        except Exception as e:  # noqa: BLE001 — 멈춘 자리를 결과에 남기고 그때까지의 값을 출력한다
            note(f"중단: {str(e)[:200]}")
        finally:
            b.close()
    print(json.dumps(res, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
