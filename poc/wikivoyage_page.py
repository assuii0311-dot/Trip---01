"""Wikivoyage 문서 한 건의 원문(위키텍스트)을 받는다(E5 4절 8항의 더하기만 하는 내보내기, D-164).

가이드 덤프 전체가 없을 때 여행지 한 곳의 소개 출처를 만드는 데 쓴다. 받은 원문은 pipeline/e1/wikivoyage.py의 page 모드가 덤프에서 뽑을 때와 같은 계산으로 다듬는다.
요청은 한 번이다(MediaWiki API, 식별 UA). --before를 주면 그 날짜(UTC 0시) 이전의 마지막 판을 받는다(저장소의 다른 줄과 같은 시점의 글을 쓰기 위해).
넘겨주기(redirect) 문서는 따라가지 않는다(덤프에서도 넘겨주기 문서는 쓰지 않는다).

실행: python -I poc/wikivoyage_page.py <lang> <문서 제목> <출력.json> [--before YYYY-MM-DD]
출력: {"lang", "title", "revid", "timestamp", "text"}
"""
import argparse
import json
import pathlib
import sys
import urllib.error
import urllib.parse
import urllib.request

UA = "place-data-pipeline/0.1 (batch; 1 req/s)"


def api_url(lang, title, before=None):
    """요청 주소. before(YYYY-MM-DD)가 있으면 그 날짜 0시(UTC)부터 거꾸로 첫 판."""
    q = {"action": "query", "format": "json", "formatversion": "2", "prop": "revisions", "titles": title, "rvlimit": "1", "rvprop": "ids|timestamp|content", "rvslots": "main"}
    if before:
        q.update({"rvstart": before + "T00:00:00Z", "rvdir": "older"})
    return f"https://{lang}.wikivoyage.org/w/api.php?" + urllib.parse.urlencode(q)


def parse_response(body, lang):
    """API 응답에서 {lang, title, revid, timestamp, text}를 꺼낸다. 문서나 판이 없으면 None."""
    pages = ((body or {}).get("query") or {}).get("pages") or []
    page = pages[0] if pages else {}
    revs = page.get("revisions") or []
    if page.get("missing") or not revs:
        return None
    rev = revs[0]
    text = ((rev.get("slots") or {}).get("main") or {}).get("content")
    if not isinstance(text, str):
        return None
    return {"lang": lang, "title": page.get("title"), "revid": rev.get("revid"), "timestamp": rev.get("timestamp"), "text": text}


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("lang", choices=("en", "es")); ap.add_argument("title"); ap.add_argument("out"); ap.add_argument("--before")
    a = ap.parse_args()
    req = urllib.request.Request(api_url(a.lang, a.title, a.before), headers={"User-Agent": UA, "Accept": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            rec = parse_response(json.loads(r.read().decode("utf-8")), a.lang)
    except urllib.error.HTTPError as e:  # 429(요청이 많다) 등. 다시 시도하지 않는다. 잠시 뒤 사람이 다시 돌린다
        print(f"요청이 거절됐다(HTTP {e.code}). 다시 시도하지 않는다"); sys.exit(1)
    if not rec:
        print(f"문서나 판이 없다: {a.lang} {a.title}"); sys.exit(1)
    out = pathlib.Path(a.out); out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(rec, ensure_ascii=False), encoding="utf-8")
    print(f"{rec['title']}: 판 {rec['revid']}({rec['timestamp']}), {len(rec['text']):,}자 → {out}")


if __name__ == "__main__":
    main()
