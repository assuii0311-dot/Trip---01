#!/usr/bin/env python3
"""대표 사진 수집(E1 4절 25항, D-138): 1등급 장소의 Wikidata 항목에서 대표 사진(P18)의 Wikimedia Commons 파일 이름을 묶음으로 조회한다.

대상: 장소 파일(places_tier1.json.gz)에서 Wikidata 연결(src.wd)이 있는 장소와, 추천 보강 표(boost.json)가 항목을 적어 둔 장소.
결과는 <루트>/e1/images_wd.jsonl에 한 줄씩 덧붙인다: {"qid": 항목, "files": [파일 이름(사진이 없으면 빈 목록)], "date": 조회한 날}.
이미 조회한 항목은 건너뛰므로 중단돼도 이어서 실행할 수 있다. 속도 제한 규칙은 wikidata_collect.py와 같다(동시 1개, 요청 간 1초 이상).
사진 파일 자체와 저작자·라이선스는 받지 않는다. 앱이 사진을 볼 때 Commons에서 불러오고, 출처 줄이 파일 설명 페이지로 잇는다.

실행: python -I poc/wikidata_images.py <데이터 디렉터리 루트> [--tier1 data/places_tier1.json.gz] [--boost data/boost.json] [--date YYYY-MM-DD]
"""
import argparse
import datetime
import functools
import gzip
import json
import pathlib
import sys
from urllib.parse import unquote

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from wikidata_collect import Client  # noqa: E402

print = functools.partial(print, flush=True)
ROOT = pathlib.Path(__file__).resolve().parents[1]
BATCH = 250  # 한 질의의 항목 수. GET 주소 길이 안에 들어가는 크기(추정)


def q_batch(qids):
    vals = " ".join(f"wd:{q}" for q in qids)
    return f"SELECT ?x ?img WHERE {{ VALUES ?x {{ {vals} }} ?x wdt:P18 ?img }}"


def file_of(url):
    """Special:FilePath 주소 → 파일 이름(빈칸은 빈칸으로)."""
    return unquote(url.rsplit("/Special:FilePath/", 1)[-1]).replace("_", " ").strip()


def targets(tier1_path, boost_path):
    """조회할 항목 ID(정렬). 장소의 src.wd와 보강 표의 wd."""
    with gzip.open(tier1_path, "rt", encoding="utf-8") as fh:
        places = json.load(fh)
    qids = {(p.get("src") or {}).get("wd") for p in places}
    if boost_path and pathlib.Path(boost_path).exists():
        items = json.loads(pathlib.Path(boost_path).read_text(encoding="utf-8")).get("items") or {}
        qids |= {v.get("wd") for v in items.values() if isinstance(v, dict)}
    return sorted((q for q in qids if isinstance(q, str) and q.startswith("Q") and q[1:].isdigit()), key=lambda q: int(q[1:]))


def main():
    ap = argparse.ArgumentParser(description="1등급 장소의 Wikidata 대표 사진(P18) 파일 이름을 받는다")
    ap.add_argument("root")
    ap.add_argument("--tier1", default=str(ROOT / "data" / "places_tier1.json.gz"))
    ap.add_argument("--boost", default=str(ROOT / "data" / "boost.json"))
    ap.add_argument("--date", default=datetime.date.today().isoformat())
    a = ap.parse_args()
    out = pathlib.Path(a.root) / "e1" / "images_wd.jsonl"
    out.parent.mkdir(parents=True, exist_ok=True)
    done = set()
    if out.exists():
        for line in open(out, encoding="utf-8"):
            if line.strip():
                done.add(json.loads(line)["qid"])
    todo = [q for q in targets(a.tier1, a.boost) if q not in done]
    print(f"대상 {len(todo) + len(done)} | 이미 조회 {len(done)} | 남은 것 {len(todo)}")
    client, with_img = Client(), 0
    with open(out, "a", encoding="utf-8") as fh:
        for i in range(0, len(todo), BATCH):
            part = todo[i:i + BATCH]
            found = {}
            for b in client.query(q_batch(part)):
                found.setdefault(b["x"]["value"].rsplit("/", 1)[1], set()).add(file_of(b["img"]["value"]))
            for q in part:
                files = sorted(found.get(q, ()))
                with_img += bool(files)
                fh.write(json.dumps({"qid": q, "files": files, "date": a.date}, ensure_ascii=False) + "\n")
            fh.flush()
            if (i // BATCH) % 20 == 0:
                print(f"  {i + len(part)}/{len(todo)} 조회, 사진 있음 {with_img}, 질의 {client.calls}회, 429 {client.r429}회")
    print(f"끝: 이번에 조회 {len(todo)}, 사진 있음 {with_img}, 질의 {client.calls}회, 429 {client.r429}회 → {out}")


if __name__ == "__main__":
    main()
