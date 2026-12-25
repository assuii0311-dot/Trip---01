#!/usr/bin/env python3
"""대표 사진의 저작자·라이선스 수집(E1 4절 25항, D-138): 사진 표가 쓸 Wikimedia Commons 파일마다 저작자와 라이선스 이름을 50개씩 묶어 조회한다.

대상: <루트>/e1/images_wd.jsonl(poc/wikidata_images.py)의 항목마다 내보내기와 같은 규칙(pipeline.e1.images.pick)으로 고른 파일 이름.
결과는 <루트>/e1/images_meta.jsonl에 한 줄씩 덧붙인다:
  {"file": 파일 이름, "missing": Commons에 없는 파일인가, "artist": 저작자(원문 그대로, HTML일 수 있다), "license": 라이선스 짧은 이름, "license_url": 라이선스 주소, "date": 조회한 날}
이미 조회한 파일은 건너뛰므로 중단돼도 이어서 실행할 수 있다. 요청은 동시 1개, 요청 간 1초 이상, 429·503은 Retry-After만큼(최대 120초) 기다렸다가 다시 한다.
사진 파일 자체는 받지 않는다.

--first <파일>: 먼저 조회할 파일 이름을 한 줄씩 적은 글(많이 볼 장소의 사진부터 받을 때). 조회 순서만 바꾸고 결과는 같다.

실행: python -I poc/commons_imageinfo.py <데이터 디렉터리 루트> [--date YYYY-MM-DD] [--limit N] [--first <파일>]
"""
import argparse
import datetime
import functools
import json
import pathlib
import sys
import time

import requests

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from pipeline.e1.images import pick  # noqa: E402

print = functools.partial(print, flush=True)
UA = "place-data-pipeline/0.1 (batch; 1 req/s)"
API = "https://commons.wikimedia.org/w/api.php"
BATCH = 50  # MediaWiki API가 한 번에 받는 제목 수


def norm(title):
    """제목 견주기: 밑줄은 빈칸, 첫 글자는 대문자(Commons의 제목 규칙)."""
    t = str(title or "").replace("_", " ").strip()
    return t[:1].upper() + t[1:]


def fetch(session, files, state):
    params = {"action": "query", "format": "json", "formatversion": "2", "prop": "imageinfo", "iiprop": "extmetadata",
              "iiextmetadatafilter": "Artist|LicenseShortName|LicenseUrl", "maxlag": "5", "titles": "|".join("File:" + f for f in files)}
    for attempt in range(12):
        wait = 1.0 - (time.time() - state["last"])
        if wait > 0:
            time.sleep(wait)
        state["last"] = time.time()
        state["calls"] += 1
        try:
            r = session.post(API, data=params, timeout=70)
        except requests.RequestException as e:
            print(f"    요청 오류 {type(e).__name__}, 재시도 {attempt + 1}", file=sys.stderr)
            time.sleep(5)
            continue
        if r.status_code in (429, 503):
            state["r429"] += 1
            ra = r.headers.get("Retry-After", "30")
            time.sleep(min(int(ra) if ra.isdigit() else 30, 120) * (1 + attempt // 3))
            continue
        r.raise_for_status()
        body = r.json()
        if "error" in body:  # maxlag 등
            time.sleep(10)
            continue
        return body.get("query") or {}
    raise RuntimeError("재시도 초과")


def main():
    ap = argparse.ArgumentParser(description="대표 사진의 저작자·라이선스를 Commons에서 받는다")
    ap.add_argument("root")
    ap.add_argument("--date", default=datetime.date.today().isoformat())
    ap.add_argument("--limit", type=int, default=0, help="이번에 조회할 파일 수(0이면 전부)")
    ap.add_argument("--first", default=None, help="먼저 조회할 파일 이름 목록(한 줄에 하나)")
    a = ap.parse_args()
    base = pathlib.Path(a.root) / "e1"
    out = base / "images_meta.jsonl"
    wanted = set()
    for line in open(base / "images_wd.jsonl", encoding="utf-8"):
        if line.strip():
            f = pick(json.loads(line).get("files"))
            if f:
                wanted.add(f)
    done = set()
    if out.exists():
        for line in open(out, encoding="utf-8"):
            if line.strip():
                done.add(json.loads(line)["file"])
    todo = sorted(wanted - done)
    if a.first:
        head = [f.strip() for f in open(a.first, encoding="utf-8") if f.strip()]
        head = [f for f in dict.fromkeys(head) if f in wanted and f not in done]
        todo = head + [f for f in todo if f not in set(head)]
        print(f"먼저 조회할 파일 {len(head)}")
    if a.limit:
        todo = todo[:a.limit]
    print(f"대상 파일 {len(wanted)} | 이미 조회 {len(done & wanted)} | 이번에 조회 {len(todo)}")
    session = requests.Session()
    session.headers.update({"User-Agent": UA})
    state, t0, n_missing = {"last": 0.0, "calls": 0, "r429": 0}, time.time(), 0
    with open(out, "a", encoding="utf-8") as fh:
        for i in range(0, len(todo), BATCH):
            part = todo[i:i + BATCH]
            q = fetch(session, part, state)
            back = {norm(n["to"]): n["from"] for n in q.get("normalized") or []}  # 정리된 제목 → 보낸 제목
            got = {}
            for pg in q.get("pages") or []:
                title = pg.get("title", "")
                sent = back.get(norm(title), title)
                name = sent.split(":", 1)[1] if ":" in sent else sent
                em = ((pg.get("imageinfo") or [{}])[0]).get("extmetadata") or {}
                got[norm(name)] = {"missing": bool(pg.get("missing")) or not pg.get("imageinfo"), "artist": (em.get("Artist") or {}).get("value") or "",
                                   "license": (em.get("LicenseShortName") or {}).get("value") or "", "license_url": (em.get("LicenseUrl") or {}).get("value") or ""}
            for f in part:
                row = got.get(norm(f)) or {"missing": True, "artist": "", "license": "", "license_url": ""}
                n_missing += row["missing"]
                fh.write(json.dumps({"file": f, **row, "date": a.date}, ensure_ascii=False) + "\n")
            fh.flush()
            if (i // BATCH) % 40 == 0:
                print(f"  {i + len(part)}/{len(todo)} 조회, 없는 파일 {n_missing}, 요청 {state['calls']}회, 429·503 {state['r429']}회, {int(time.time() - t0)}초")
    print(f"끝: 조회 {len(todo)}, 없는 파일 {n_missing}, 요청 {state['calls']}회, 429·503 {state['r429']}회, {int(time.time() - t0)}초 → {out}")


if __name__ == "__main__":
    main()
