#!/usr/bin/env python3
"""시안 스크린샷과 점검. 실행: python -I shoot.py <html 경로> <출력 png> [화면 해시 예: s1] [가로 390] [세로 844]
- 해시(#s1, #s2)로 화면을 고르고, 애니메이션이 끝나도록 1.8초 기다린 뒤 찍는다.
- 콘솔 오류와 file:// 밖의 요청(외부 요청)을 세어 출력한다."""
import json, sys, time, pathlib
from playwright.sync_api import sync_playwright
html, out = pathlib.Path(sys.argv[1]).resolve(), sys.argv[2]
state = sys.argv[3] if len(sys.argv) > 3 else "s1"
w = int(sys.argv[4]) if len(sys.argv) > 4 else 390
h = int(sys.argv[5]) if len(sys.argv) > 5 else 844
res = {"console_errors": [], "external_requests": []}
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/opt/pw-browsers/chromium", headless=True)
    ctx = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=2, locale="ko-KR")
    page = ctx.new_page()
    page.on("console", lambda m: res["console_errors"].append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: res["console_errors"].append(str(e)))
    page.on("request", lambda r: res["external_requests"].append(r.url) if not r.url.startswith(("file://", "data:", "blob:")) else None)
    page.goto(html.as_uri() + "#" + state)
    time.sleep(1.8)
    page.screenshot(path=out)
    # 터치 대상 44px 미만 수(버튼·링크·role=button)
    res["small_targets"] = page.evaluate("""() => [...document.querySelectorAll('button,a,[role=button]')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.width < 44 || r.height < 44); }).length""")
    b.close()
print(json.dumps(res, ensure_ascii=False))
