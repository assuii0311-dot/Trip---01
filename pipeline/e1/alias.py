"""E1 다른 표기 표(E1 4절 24항, D-137): 한국어 글에서 흔히 쓰는 다른 표기로도 여행지와 유명한 장소를 찾게, 찾기에만 쓰는 이름을 앱이 읽는 파일로 내보낸다.

표(pipeline/e1/alias.json): {"format": "trip01-e1-alias", "version": 1, "rows": [줄]}
줄: {"kind": "city"(지자체·섬 여행지) 또는 "place"(1등급 장소), "id": 대상 ID, "name": 대상의 지금 이름(ID를 잘못 적지 않았는지 견주는 값),
     "alt": [다른 표기], "why": 넣은 까닭, "date": 확인한 날짜}
견줄 때는 대소문자·강세 부호·띄어쓰기를 가리지 않는다.
내보낸 파일(data/alias.json): {"format": "trip01-alias", "version": 1, "generated": 날짜, "cities": {지자체 ID: [표기]}, "places": {장소 ID: [표기]}}
- 대상은 ID 순, 표기는 표에 적은 순. generated는 내보낸 줄의 날짜 가운데 가장 늦은 날(줄이 없으면 null). 같은 표와 같은 입력 자료면 같은 바이트가 나온다.
- 줄을 내보내지 않는 경우: 꼴이 틀림(invalid), 두 번 나온 대상(duplicate), 입력 자료에 없는 ID(missing), name이 대상의 어느 이름과도 다름(mismatch).
- 표기만 빼는 경우: 두 글자 미만(short), 대상에 이미 있는 이름(same), 같은 종류의 다른 대상에 이미 있는 이름(clash). 표기가 하나도 남지 않은 줄은 내보내지 않는다.
앱은 읽을 때 대상 레코드의 alt에 붙이고(app/src/data/dest.js applyAlias), 여행지 찾기가 이름을 견줄 때 alt도 함께 본다(app/src/util/destinations.js).
함수는 순수 함수이며 테스트는 pipeline/tests/test_alias.py.

실행: python -I pipeline/run.py e1.alias [--table <표>] [--tier1 <places_tier1.json.gz>] [--cities <cities.json.gz>] [--out <alias.json>]
"""
import argparse
import gzip
import json
import pathlib
import re
import sys
import unicodedata

ROOT = pathlib.Path(__file__).resolve().parents[2]
DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
KINDS = {"city": "cities", "place": "places"}
ALT_MIN = 2  # 표기의 최소 글자 수(띄어쓰기 제외). 한 글자는 너무 많은 검색어에 걸린다


def key(text):
    """견주는 값: 대소문자, 강세 부호, 띄어쓰기를 지운 글(한글은 강세 부호가 없어 그대로다)."""
    base = "".join(ch for ch in unicodedata.normalize("NFD", str(text or "").lower()) if unicodedata.category(ch) != "Mn")
    return re.sub(r"\s+", "", unicodedata.normalize("NFC", base))


def names_of(rec):
    """레코드의 이름 칸 값들(ko_src 같은 표시 칸은 이름이 아니다)."""
    return [v for k, v in ((rec or {}).get("n") or {}).items() if isinstance(v, str) and v and not k.endswith("_src")]


def validate(row):
    """줄의 문제 목록. 비어 있으면 쓸 수 있다."""
    out = []
    if row.get("kind") not in KINDS:
        out.append("종류(kind)가 city나 place가 아님")
    if not str(row.get("id") or "").strip():
        out.append("대상 ID(id) 없음")
    if not str(row.get("name") or "").strip():
        out.append("대상의 지금 이름(name) 없음")
    alt = row.get("alt")
    if not isinstance(alt, list) or not alt or not all(isinstance(a, str) and a.strip() for a in alt):
        out.append("다른 표기(alt) 없음")
    if not str(row.get("why") or "").strip():
        out.append("넣은 까닭(why) 없음")
    if not DATE.match(str(row.get("date") or "")):
        out.append("날짜(date)가 없거나 YYYY-MM-DD가 아님")
    return out


def export(rows, places, cities):
    """표의 줄과 1등급 장소·지자체 목록 → (내보낼 파일 내용, 보고). 입력은 바꾸지 않는다."""
    report = {"rows": len(rows), "out": 0, "alts": 0, "invalid": [], "duplicate": [], "missing": [], "mismatch": [], "short": [], "same": [], "clash": []}
    pools = {"city": {c["id"]: c for c in cities}, "place": {p["id"]: p for p in places}}
    owners = {}
    for kind, pool in pools.items():
        table = owners.setdefault(kind, {})
        for rid, rec in pool.items():
            for name in names_of(rec):
                table.setdefault(key(name), set()).add(rid)
    out = {"cities": {}, "places": {}}
    seen, dates = set(), []
    for row in rows:
        problems = validate(row)
        if problems:
            report["invalid"].append({"id": row.get("id"), "problems": problems}); continue
        kind, rid = row["kind"], str(row["id"]).strip()
        if (kind, rid) in seen:
            report["duplicate"].append(rid); continue
        seen.add((kind, rid))
        rec = pools[kind].get(rid)
        if rec is None:
            report["missing"].append(rid); continue
        mine = {key(n) for n in names_of(rec)}
        if key(row["name"]) not in mine:
            report["mismatch"].append({"id": rid, "name": row["name"]}); continue
        kept = []
        for alt in (a.strip() for a in row["alt"]):
            k = key(alt)
            if len(k) < ALT_MIN:
                report["short"].append({"id": rid, "alt": alt})
            elif k in mine or k in {key(a) for a in kept}:
                report["same"].append({"id": rid, "alt": alt})
            elif owners[kind].get(k, set()) - {rid}:
                report["clash"].append({"id": rid, "alt": alt, "with": sorted(owners[kind][k] - {rid})})
            else:
                kept.append(alt)
        if kept:
            out[KINDS[kind]][rid] = kept
            dates.append(row["date"])
            report["alts"] += len(kept)
    report["out"] = len(out["cities"]) + len(out["places"])
    report["duplicate"] = sorted(set(report["duplicate"]))
    return {"format": "trip01-alias", "version": 1, "generated": max(dates) if dates else None,
            "cities": {k: out["cities"][k] for k in sorted(out["cities"])}, "places": {k: out["places"][k] for k in sorted(out["places"])}}, report


def dumps(obj):
    """내보낼 파일의 글. 줄바꿈과 들여쓰기를 고정한다."""
    return json.dumps(obj, ensure_ascii=False, indent=1) + "\n"


def main(argv=None):
    ap = argparse.ArgumentParser(description="다른 표기 표를 data/alias.json으로 내보낸다")
    ap.add_argument("--table", default=str(ROOT / "pipeline" / "e1" / "alias.json"))
    ap.add_argument("--tier1", default=str(ROOT / "data" / "places_tier1.json.gz"))
    ap.add_argument("--cities", default=str(ROOT / "data" / "cities.json.gz"))
    ap.add_argument("--out", default=str(ROOT / "data" / "alias.json"))
    a = ap.parse_args(argv)
    table = json.loads(pathlib.Path(a.table).read_text(encoding="utf-8"))
    with gzip.open(a.tier1, "rt", encoding="utf-8") as fh:
        places = json.load(fh)
    with gzip.open(a.cities, "rt", encoding="utf-8") as fh:
        cities = json.load(fh)
    obj, report = export(table.get("rows") or [], places, cities)
    pathlib.Path(a.out).write_text(dumps(obj), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False))
    bad = ("invalid", "duplicate", "missing", "mismatch", "short", "same", "clash")
    return 1 if any(report[k] for k in bad) else 0  # 걸린 것이 있으면 파일은 쓰되 실패로 알린다


if __name__ == "__main__":
    sys.exit(main())
