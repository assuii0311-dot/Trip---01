"""수동 보정표의 포함(config.DEST_OVERRIDES의 include)을 이미 만든 도시 파일에 적용한다(E1 4절 15항, D-164).

원시 데이터가 없어 통합 생성(e1.build)을 다시 돌릴 수 없을 때 쓴다. 순위를 도시 파일의 레코드로 같은 규칙을 다시 매겨 넣는 곳의 dest를 쓰고,
다른 레코드는 바이트까지 그대로 둔다(같은 직렬화로 다시 쓴다). 보고서(crossval_report.json)의 여행지 수와 도시 파일 크기도 고친다.
이미 여행지인 곳의 순위가 다시 매긴 값과 다르거나 보정표에 제외·등급 고정이 있으면, 또는 넣지 못한 ID가 있으면 아무것도 쓰지 않고 종료 코드 1로 끝난다.
같은 보정표와 같은 도시 파일이면 같은 결과이고, 이미 적용된 파일에 다시 돌리면 바뀌는 것이 없다.
순수 함수는 destinations.include_destinations(파일과 네트워크를 모른다). 테스트는 pipeline/tests/test_e1.py.

실행: python -I pipeline/run.py e1.destpatch [--cities data/cities.json.gz] [--tier1 data/places_tier1.json.gz] [--report data/crossval_report.json] [--check]
  --check: 쓰지 않고 무엇이 바뀔지만 알린다.
"""
import argparse
import collections
import gzip
import io
import json
import pathlib
import sys

from . import destinations as dest_mod

ROOT = pathlib.Path(__file__).resolve().parents[2]


def pack(obj):
    """(풀어 쓴 바이트, 압축한 바이트). e1.build의 dump_gz와 같은 직렬화다: 같은 내용이면 같은 바이트."""
    raw = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    buf = io.BytesIO()
    with gzip.GzipFile(filename="", fileobj=buf, mode="wb", compresslevel=9, mtime=0) as f:
        f.write(raw)
    return raw, buf.getvalue()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cities", default=str(ROOT / "data/cities.json.gz")); ap.add_argument("--tier1", default=str(ROOT / "data/places_tier1.json.gz"))
    ap.add_argument("--report", default=str(ROOT / "data/crossval_report.json")); ap.add_argument("--check", action="store_true")
    a = ap.parse_args()
    cpath = pathlib.Path(a.cities)
    before = cpath.read_bytes()
    cities = json.loads(gzip.decompress(before).decode("utf-8"))
    if pack(cities)[1] != before:  # 같은 직렬화로 만든 파일이 아니면 다른 레코드까지 바뀐다
        print("도시 파일을 그대로 다시 써도 바이트가 달라진다(다른 직렬화로 만든 파일). 쓰지 않는다"); sys.exit(1)
    by_city = collections.defaultdict(list)
    for p in json.loads(gzip.decompress(pathlib.Path(a.tier1).read_bytes()).decode("utf-8")):
        by_city[p.get("city")].append(p)
    rep = dest_mod.include_destinations(cities, by_city)
    print(f"여행지 {rep['destinations']}곳(등급 {rep['tiers']}, 선정 {rep['via']}). 넣음 {rep['added']}, 이미 여행지 {rep['already']}")
    bad = {k: rep[k] for k in ("unsupported", "mismatch", "unknown", "not_candidate") if rep[k]}
    if bad:
        for k, v in bad.items():
            print(f"  {k}: {v[:10]}{' …' if len(v) > 10 else ''}")
        print("쓰지 않는다"); sys.exit(1)
    raw, gz = pack(cities)
    rpath = pathlib.Path(a.report)
    r = json.loads(rpath.read_text(encoding="utf-8")) if rpath.exists() else None
    r_before = json.dumps(r, ensure_ascii=False, indent=1) if r is not None else None
    if r is not None:  # 보고서의 여행지 수와 도시 파일 크기(e1.build가 적는 값과 같은 꼴). 도시 파일과 어긋나 있으면 도시 파일이 그대로여도 고친다
        if isinstance(r.get("destinations"), dict):
            r["destinations"].update({"via": rep["via"], "tiers": rep["tiers"], "destinations": rep["destinations"]})
        if isinstance((r.get("files") or {}).get("cities"), dict):
            r["files"]["cities"] = {"raw_bytes": len(raw), "gz_bytes": len(gz)}
    r_after = json.dumps(r, ensure_ascii=False, indent=1) if r is not None else None
    if gz == before and r_after == r_before:
        print("바뀌는 것이 없다"); return
    if a.check:
        print(f"--check: 쓰지 않는다(도시 파일 {len(before):,} → {len(gz):,}바이트, 보고서 {'바뀜' if r_after != r_before else '그대로'})"); return
    if gz != before:
        cpath.write_bytes(gz)
    if r_after != r_before:
        rpath.write_text(r_after, encoding="utf-8")
    print(f"저장 {cpath}({len(before):,} → {len(gz):,}바이트), 보고서 {'고침' if r_after != r_before else '그대로'}")


if __name__ == "__main__":
    main()
