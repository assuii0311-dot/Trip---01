#!/usr/bin/env python3
"""공동 편집 흐름 점검(E7 4절 2항·3항·5항·6항, D-034). 실제 GitHub 대신 이 스크립트 안의 모의 GitHub API를 브라우저에 붙인다.
2판 화면(T-078, T-082): 메인(mina)·서브(minsu)·공유자 세 브라우저로 초기화 → 서브 등록 → 제안 → 승인·거절 → 충돌 → 내 변경 보존을 차례로 확인한다.
저장소·서브 수립자·제안은 오른쪽 위 메뉴의 묶음(여행 저장소, 서브 수립자, 공유)에서, 서브의 편집 제안은 블록 메뉴에서 보낸다.
측정값(E7 설계 5절 완료 기준): 역할별 PUT 수(공유자 0, 서브의 본문 쓰기 0), 승인 전 본문 파일과 본문 커밋이 그대로인가, 같은 기준 버전 저장에 충돌 창이 뜨는가.
기다릴 때는 time.sleep이 아니라 page.wait_for_timeout을 쓴다(sleep 동안에는 모의 API가 요청에 답하지 못한다).
실행: <venv>/bin/python -I scripts/collab_check.py <앱 주소> <스크린샷 디렉터리>
"""
import base64
import json
import pathlib
import re
import sys
from urllib.parse import parse_qs, unquote, urlparse

from playwright.sync_api import sync_playwright

CHROME = "/opt/pw-browsers/chromium"  # 환경이 제공하는 크로미움의 고정 경로(판 번호가 바뀌어도 같다)
GL_ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]  # 헤드리스에서 2판 지도(WebGL)를 그리려고 소프트웨어 GL을 쓴다
REPO, KEY = "o/trip-test", "correct horse battery staple"
TOKENS = {"tok-main": "mina", "tok-sub": "minsu"}
PLACES = ["Q160112", "Q171517"]  # 마드리드의 1등급 장소 둘(프라도 미술관, 마드리드 왕궁)
DATES = ["2027-05-01", "2027-05-02", "2027-05-03"]
PLAN_JS = "() => JSON.parse(localStorage.getItem('trip01.plan.v1') || 'null')"
CORS = {"access-control-allow-origin": "*", "access-control-expose-headers": "etag, x-ratelimit-limit, x-ratelimit-remaining", "x-ratelimit-limit": "60", "x-ratelimit-remaining": "59", "content-type": "application/json"}


class FakeGitHub:
    """contents·commits·user만 흉내 낸다. PUT은 토큰이 있어야 하고 blob SHA가 다르면 409를 준다."""

    def __init__(self):
        self.files, self.commits, self.n, self.log = {}, {}, 0, []

    def put(self, path, content):
        self.n += 1
        self.files[path] = {"content": content, "sha": f"blob{self.n}"}; self.commits[path] = f"{self.n:04x}abc{self.n:033x}"  # 앞 7자가 저장마다 다르다
        return self.files[path]["sha"], self.commits[path]

    def handle(self, route, who):
        req = route.request; u = urlparse(req.url); path = unquote(u.path); auth = (req.headers.get("authorization") or "").replace("Bearer ", "")
        self.log.append((who, req.method, path))
        def out(status, data):
            route.fulfill(status=status, headers=CORS, body=json.dumps(data))
        if path == "/user":
            return out(200, {"login": TOKENS[auth]}) if auth in TOKENS else out(401, {"message": "Bad credentials"})
        m = re.match(r"^/repos/([^/]+/[^/]+)(/.*)?$", path)
        if not m or m.group(1) != REPO:
            return out(404, {"message": "Not Found"})
        rest = m.group(2) or ""
        if rest == "":
            return out(200, {"default_branch": "main", "private": False})
        if rest == "/commits":
            sha = self.commits.get(parse_qs(u.query).get("path", [""])[0])
            return out(200, [{"sha": sha, "commit": {"committer": {"date": "2026-11-15T03:00:00Z"}}}] if sha else [])
        fp = rest[len("/contents/"):] if rest.startswith("/contents/") else None
        if fp is None:
            return out(404, {"message": "Not Found"})
        if req.method == "GET":
            f = self.files.get(fp)
            if f:
                return out(200, {"content": base64.b64encode(f["content"].encode()).decode(), "encoding": "base64", "sha": f["sha"]})
            kids = sorted(k for k in self.files if k.startswith(fp + "/"))
            return out(200, [{"name": k.split("/")[-1], "path": k, "sha": self.files[k]["sha"], "type": "file"} for k in kids]) if kids else out(404, {"message": "Not Found"})
        if req.method == "PUT":
            if auth not in TOKENS:
                return out(401, {"message": "Requires authentication"})
            body = json.loads(req.post_data); f = self.files.get(fp)
            if f and body.get("sha") != f["sha"]:
                return out(409, {"message": "sha mismatch"})
            sha, commit = self.put(fp, base64.b64decode(body["content"]).decode())
            return out(200 if f else 201, {"content": {"sha": sha}, "commit": {"sha": commit}})
        return out(405, {"message": "Method Not Allowed"})

    def count(self, who, method=None):
        return sum(1 for w, m, _ in self.log if w == who and (method is None or m == method))


def open_app(b, gh, who, url, storage, res):
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, locale="ko-KR")
    ctx.add_init_script("(() => { if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1'); const s = %s; for (const k in s) localStorage.setItem(k, JSON.stringify(s[k])); })();" % json.dumps(storage))
    ctx.route("https://api.github.com/**", lambda route: gh.handle(route, who))
    pg = ctx.new_page()
    pg.on("console", lambda m: res["console_errors"].append(f"{who}: {m.text}") if m.type == "error" and "the server responded with a status of 40" not in m.text else None)
    pg.on("pageerror", lambda e: res["console_errors"].append(f"{who} pageerror: {e}"))
    pg.on("dialog", lambda d: (res["console_errors"].append(f"{who} 브라우저 대화 상자(2판은 쓰지 않는다): {d.message}"), d.accept()))
    pg.goto(url, wait_until="domcontentloaded", timeout=60000); pg.wait_for_selector(".ui2 .u2-fab-menu", timeout=30000)
    return ctx, pg


def toast(pg, wait=8000, has=None):
    """화면 아래 알림의 글(has를 주면 그 글이 든 알림을 기다린다). 없으면 None"""
    sel = ".u2-toast-text" + (f":has-text('{has}')" if has else "")
    try:
        pg.wait_for_selector(sel, timeout=wait); return pg.locator(sel).first.inner_text()
    except Exception:
        return None


def menu(pg, group=None):
    """메뉴를 열고(열려 있으면 그대로) 묶음을 펼친다(펼쳐 있으면 그대로). 묶음 본문의 선택자를 돌려준다"""
    if not pg.locator(".u2-menu").count():
        pg.click(".u2-fab-menu"); pg.wait_for_selector(".u2-menu", timeout=5000); pg.wait_for_timeout(300)
    if group is None:
        return None
    hd = pg.locator(f'.u2-mg-hd[data-mg="{group}"]')
    if hd.get_attribute("aria-expanded") != "true":
        hd.click(); pg.wait_for_timeout(600)
    return f"#u2-mg-{group}"


def close_menu(pg):
    if pg.locator(".u2-menu").count():
        pg.click(".u2-fab-menu"); pg.wait_for_timeout(500)


def kv(pg, label):
    """여행 저장소 묶음의 상태 표(상태·역할·수립자·버전)에서 한 줄"""
    body = menu(pg, "repo"); loc = pg.locator(f"{body} dl.u2-kv div:has(dt:text-is('{label}')) dd")
    return loc.first.inner_text().replace("\n", " ") if loc.count() else None


def confirm(pg, ok):
    """확인 시트의 단추(ok 글)를 누른다"""
    pg.wait_for_selector(".u2-confirm", timeout=5000); pg.locator(f".u2-confirm button:text-is('{ok}')").click(); pg.wait_for_timeout(300)


def block_menu(pg, day, pid):
    """그 날짜로 가서 장소 pid 블록의 메뉴를 연다. 블록 메뉴가 없으면(공유자) None"""
    chip = pg.locator(f'.u2-chip[data-n="{day}"]')
    if chip.get_attribute("aria-pressed") != "true":
        chip.click()
    pg.wait_for_selector(".u2-tb-main", timeout=15000); pg.wait_for_timeout(600)
    more = pg.locator(f'.u2-sg-place[data-block="{pid}"] .u2-tb-more')
    if not more.count():
        return None
    name = (more.get_attribute("aria-label") or "").split(" 메뉴")[0]
    more.click(); pg.wait_for_selector(".u2-menusheet", timeout=5000); pg.wait_for_timeout(300)
    return name


def wait_pinned(pg, pid, date):
    """메인의 옮기기: 계획의 날짜 배치에 들고 일정을 다시 만들 때까지 기다린다"""
    pg.wait_for_function("([id, d]) => (JSON.parse(localStorage.getItem('trip01.plan.v1')).days[d] || []).includes(id)", arg=[pid, date], timeout=30000)
    pg.wait_for_timeout(2500)


def move_to(pg, day):
    """열린 블록 메뉴에서 다른 날로 옮기기(서브는 옮기기 제안) → 그 날짜"""
    pg.locator('.u2-menusheet .u2-mrow:has-text("다른 날로 옮기기")').click(); pg.wait_for_timeout(400)
    pg.locator(".u2-daylist .u2-mrow").nth(day - 1).click(); pg.wait_for_timeout(300)


def pinned(plan, pid):
    return [d for d, a in (plan.get("days") or {}).items() if pid in a]


def prop_rows(pg):
    """메뉴 공유 묶음의 제안 줄: [{종류, 상태, 글}]"""
    rows = []
    for li in pg.locator(".u2-prop").all():
        cls = li.get_attribute("class") or ""
        rows.append({"kind": li.locator(".u2-prop-k").inner_text(), "status": next((s for s in ("pending", "approved", "rejected") if f"is-{s}" in cls), "?"), "text": li.locator(".u2-prop-t").inner_text()[:60]})
    return rows


def main():
    url, shots = sys.argv[1], pathlib.Path(sys.argv[2]); shots.mkdir(parents=True, exist_ok=True)
    res = {"ui": 2, "console_errors": []}; gh = FakeGitHub()
    plan = {"trip": {"start": DATES[0], "end": DATES[-1], "cities": ["Q2807"], "airportOut": None, "airportIn": None, "timeOut": "", "timeIn": "", "people": 2, "budget": "mid", "dayStart": "09:00", "dayEnd": "22:00", "meals": ["normal"], "tastes": ["museum"], "foreignBalance": "balance"},
            "selection": PLACES, "custom": {}, "days": {DATES[0]: [PLACES[0]], DATES[1]: [PLACES[1]]}, "lodging": {}, "reservations": {}, "version": 1}
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=CHROME, headless=True, args=GL_ARGS)
        try:
            # --- 메인: 일정 만들기, 초기화, 서브 등록
            mctx, mp = open_app(b, gh, "main", url, {"trip01.plan.v1": plan, "trip01.sync.v1": {"repo": REPO, "key": KEY, "token": "tok-main"}}, res)
            m = res["main"] = {}
            m["boot_notice"] = toast(mp)  # 빈 저장소: 읽지 못했다는 안내
            mp.click(".u2-sfoot .u2-btn"); mp.wait_for_function("() => !!JSON.parse(localStorage.getItem('trip01.plan.v1')).itinerary", timeout=90000); mp.wait_for_timeout(1500)
            body = menu(mp, "repo"); mp.click(f"{body} button:has-text('초기화(첫 저장)')"); confirm(mp, "초기화")
            mp.wait_for_selector(f"{body} .u2-mnote:has-text('초기화와 첫 저장 완료')", timeout=30000)
            m["role"] = kv(mp, "역할"); m["files_after_init"] = sorted(gh.files)
            m["plaintext_leak"] = any(PLACES[0] in f["content"] or "mina" in f["content"] for k, f in gh.files.items())  # 저장소 파일에 장소 ID·계정이 평문으로 보이면 안 된다
            body = menu(mp, "subs"); mp.fill("input[aria-label='서브 수립자 계정']", "minsu"); mp.click(f"{body} button:has-text('추가')")
            mp.wait_for_selector(f"{body} .u2-mnote:has-text('저장됨:')", timeout=30000)
            m["planners"] = kv(mp, "수립자"); mp.screenshot(path=str(shots / "main_repo.png")); close_menu(mp)
            trip_after_roles = dict(gh.files["trip.json.enc"]); commit_after_roles = gh.commits["trip.json.enc"]

            # --- 서브: 열면 자동으로 읽고, 편집은 제안으로 바뀐다
            sctx, sp = open_app(b, gh, "sub", url, {"trip01.sync.v1": {"repo": REPO, "key": KEY, "token": "tok-sub"}}, res)
            s = res["sub"] = {}
            s["boot_notice"] = toast(sp, has="불러옴"); sp.wait_for_selector(".u2-chip", timeout=15000); s["role"] = kv(sp, "역할"); close_menu(sp)
            before = sp.evaluate(PLAN_JS)
            s["block"] = block_menu(sp, 1, PLACES[0])
            s["block_rows"] = [x.split("\n")[0] for x in sp.locator(".u2-menusheet .u2-mrow").all_inner_texts()]  # 서브: 머무는 시간·옮기기·날짜만 풀기·빼기(제안), 예약 시각·잠금·앞뒤 순서는 없다
            move_to(sp, 3); sp.wait_for_selector(".u2-propose", timeout=5000)
            s["proposal_text"] = sp.locator(".u2-propose .u2-confirm-q").inner_text(); sp.fill(".u2-propose textarea", "마지막 날이 한가하다")
            sp.screenshot(path=str(shots / "sub_proposal.png")); sp.click(".u2-propose button:has-text('제안 보내기')")
            s["sent_notice"] = toast(sp, wait=10000, has="제안을 보냈습니다")
            after = sp.evaluate(PLAN_JS)
            s["plan_unchanged"] = after.get("days") == before.get("days") and after.get("selection") == before.get("selection")  # 계획은 그대로여야 한다
            s["edit_controls"] = {"맨 아래 단추": sp.locator(".u2-sfoot .u2-btn").count(), "날짜 머리 메뉴": sp.locator(".u2-hd-more").count(), "순서 끌기 안내": sp.locator(".u2-rolenote:has-text('블록을 누른 채')").count()}
            body = menu(sp, "share"); sp.click(f"{body} button:has-text('메모 제안 쓰기')"); sp.wait_for_selector(".u2-propose", timeout=5000)
            sp.fill(".u2-propose textarea", "숙소는 역 근처가 좋겠다"); sp.click(".u2-propose button:has-text('제안 보내기')"); toast(sp, wait=10000, has="제안을 보냈습니다")
            sp.click(f"{body} button:has-text('새로 고침')"); sp.wait_for_timeout(1000)
            s["my_proposals"] = prop_rows(sp); s["decide_buttons"] = sp.locator(".u2-prop button").count()
            s["trip_file_unchanged"] = gh.files["trip.json.enc"] == trip_after_roles and gh.commits["trip.json.enc"] == commit_after_roles  # 제안은 본문 파일을 바꾸지 않는다(R-23)
            s["proposal_files"] = len([k for k in gh.files if k.startswith("proposals/")]); sp.screenshot(path=str(shots / "sub_share.png")); close_menu(sp)

            # --- 공유자: 공유 링크로 열어 Key만 입력(메뉴의 여행 저장소 묶음이 열린 채 시작한다)
            vctx, vp = open_app(b, gh, "viewer", url + "?repo=" + REPO, {}, res)
            v = res["viewer"] = {}
            v["boot_notice"] = toast(vp); vp.wait_for_selector("#u2-mg-repo", timeout=10000); v["menu_opened"] = vp.locator(".u2-menu").count() == 1
            v["repo_prefilled"] = vp.locator("#u2-mg-repo input").first.input_value()
            vp.locator("#u2-mg-repo input[type=password]").first.fill(KEY); vp.click("#u2-mg-repo button:text-is('불러오기')")
            vp.wait_for_selector("#u2-mg-repo .u2-mnote:has-text('불러옴:')", timeout=30000)
            v["role"] = kv(vp, "역할"); v["save_buttons"] = vp.locator("#u2-mg-repo button:text-is('저장'), .u2-sync-save").count()
            body = menu(vp, "share"); v["proposals_note"] = vp.locator(f"{body} h3:text-is('제안') + p").first.inner_text()[:70] if vp.locator(f"{body} h3:text-is('제안') + p").count() else None
            close_menu(vp); vp.wait_for_selector(".u2-chip", timeout=15000)
            v["block_menu"] = block_menu(vp, 1, PLACES[0])  # 공유자는 블록 메뉴가 없다(None)
            v["edit_controls"] = {"블록 메뉴": vp.locator(".u2-tb-more").count(), "끌 수 있는 블록": vp.locator(".u2-tb.can-drag").count(), "날짜 머리 메뉴": vp.locator(".u2-hd-more").count(), "맨 아래 단추": vp.locator(".u2-sfoot .u2-btn").count()}
            vp.click('.u2-seg button:has-text("장소")'); vp.wait_for_selector(".u2-pr", timeout=30000); vp.wait_for_timeout(800)
            v["places_mode"] = {"고르기 단추": vp.locator(".u2-pr .u2-add").count(), "안내": vp.locator(".u2-rolenote").first.inner_text() if vp.locator(".u2-rolenote").count() else None}
            vp.click(".u2-fab-trip"); vp.wait_for_timeout(800); v["trip_sheet_note"] = vp.locator(".u2-rolenote").first.inner_text()[:60] if vp.locator(".u2-rolenote").count() else None
            vp.click(".u2-fab-trip"); vp.wait_for_timeout(500)
            before = gh.count("viewer"); vp.reload(wait_until="domcontentloaded"); vp.wait_for_selector(".ui2 .u2-fab-menu", timeout=30000); v["reload_notice"] = toast(vp, has="불러옴")
            v["api_calls_on_reopen"] = gh.count("viewer") - before; v["put_calls"] = gh.count("viewer", "PUT"); vp.screenshot(path=str(shots / "viewer.png"))

            # --- 메인: 다시 열면 대기 제안이 메뉴 단추에 보이고, 승인하면 본문에 반영된다
            mp.reload(wait_until="domcontentloaded"); mp.wait_for_selector(".ui2 .u2-fab-menu", timeout=30000); m["reload_notice"] = toast(mp, has="불러옴"); mp.wait_for_timeout(1500)
            m["menu_button"] = mp.get_attribute(".u2-fab-menu", "aria-label")
            body = menu(mp, "share"); mp.wait_for_selector(".u2-prop", timeout=10000); m["proposals"] = prop_rows(mp)
            m["sync_line"] = mp.locator(".u2-sync").inner_text().replace("\n", " "); mp.screenshot(path=str(shots / "main_share.png"))
            mp.locator(".u2-prop:has(.u2-prop-k:text-is('이동')) button:has-text('승인')").click(); mp.wait_for_selector(f"{body} .u2-mnote:has-text('승인해 계획에 반영했습니다')", timeout=30000)
            mp.locator(".u2-prop.is-pending:has(.u2-prop-k:text-is('메모')) button:has-text('거절')").click(); mp.wait_for_selector(f"{body} .u2-mnote:has-text('거절했습니다')", timeout=30000)
            m["statuses"] = prop_rows(mp)
            m["trip_commit_changed"] = gh.commits["trip.json.enc"] != commit_after_roles; m["proposal_files_kept"] = len([k for k in gh.files if k.startswith("proposals/")])
            m["first_place_pinned_after_approve"] = pinned(mp.evaluate(PLAN_JS), PLACES[0]); close_menu(mp)

            # --- 충돌: 다른 기기가 먼저 저장한 상황을 만들고(본문 커밋만 바꾼다) 메인이 편집 후 저장
            gh.put("trip.json.enc", gh.files["trip.json.enc"]["content"])
            m["edit_block"] = block_menu(mp, 2, PLACES[1]); move_to(mp, 1); wait_pinned(mp, PLACES[1], DATES[0])
            menu(mp); mp.click(".u2-sync-save"); mp.wait_for_selector("#u2-conflict-title", timeout=30000); m["conflict_dialog"] = mp.locator(".u2-dialog").inner_text().replace("\n", " ")[:90]
            mp.screenshot(path=str(shots / "main_conflict.png")); mp.click(".u2-dialog button:has-text('최신 불러오기')")
            m["conflict_notice"] = toast(mp, wait=30000, has="최신 계획을 불러왔습니다")
            body = menu(mp, "repo"); m["mine_card"] = mp.locator(f"{body} .u2-mine").count()
            mp.click(f"{body} .u2-mine button:text-is('다시 적용')"); confirm(mp, "다시 적용"); m["restore_notice"] = toast(mp, has="다시 적용")
            m["restored_pinned"] = pinned(mp.evaluate(PLAN_JS), PLACES[1])  # 보존한 내 변경: 왕궁을 1일째로 옮긴 계획
            mp.click(f"{body} button:text-is('저장')"); mp.wait_for_selector(f"{body} .u2-mnote:has-text('저장됨:')", timeout=30000); m["saved_after_restore"] = True; close_menu(mp)
            # --- 저장 안 된 내 변경은 다시 열어도 남는다
            m["draft_block"] = block_menu(mp, 1, PLACES[1]); move_to(mp, 2); wait_pinned(mp, PLACES[1], DATES[1])
            draft = pinned(mp.evaluate(PLAN_JS), PLACES[1])
            mp.reload(wait_until="domcontentloaded"); mp.wait_for_selector(".ui2 .u2-fab-menu", timeout=30000); m["reopen_with_draft_notice"] = toast(mp, has="불러옴"); mp.wait_for_timeout(800)
            m["draft_kept"] = {"before_reload": draft, "after_reload": pinned(mp.evaluate(PLAN_JS), PLACES[1])}; m["menu_button_dirty"] = mp.get_attribute(".u2-fab-menu", "aria-label")

            # --- 서브: 메뉴에서 새로 고치면 처리 결과가 보인다
            body = menu(sp, "share"); sp.click(f"{body} button:has-text('새로 고침')"); sp.wait_for_selector(".u2-prop.is-approved", timeout=10000)
            s["statuses_after_decision"] = prop_rows(sp)
            res["github"] = {"puts_by": {w: gh.count(w, "PUT") for w in ("main", "sub", "viewer")}, "files": sorted(gh.files)}
            for c in (mctx, sctx, vctx):
                c.close()
        finally:
            b.close()
    print(json.dumps(res, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
