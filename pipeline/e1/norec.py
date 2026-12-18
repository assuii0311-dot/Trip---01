"""E1 추천 제외 표(E1 4절 18항, D-090): 갈 수 없는 곳·볼거리가 아닌 곳·한 곳이 아닌 이름·없어진 곳을 적은 표를 앱이 읽는 파일로 내보낸다.

표(pipeline/e1/norec.json): {"format": "trip01-e1-norec", "version": 1, "reviewed": {"date", "ids"}, "rows": [줄]}
줄: {"id": 장소 ID, "kind": 종류, "note": 화면에 보일 사유, "why": 근거, "basis": 근거의 종류, "date": 확인한 날짜, "name": 참고용 이름}
- kind: closed(들어갈 수 없는 곳) | not_sight(볼거리가 아닌 곳) | not_single(한 곳이 아닌 이름, D-093) | gone(없어진 곳)
- basis: 자료(입력 자료나 공개 자료에서 확인한 것) | 추정(검수자의 지식으로 판단한 것)
내보낸 파일(data/norec.json): {"format": "trip01-norec", "version": 1, "generated": 날짜, "items": {장소 ID: {"kind", "note", "basis"}}, "hl": {도시 ID: [대표 명소]}}
- items는 ID 순, generated는 내보낸 줄의 날짜 가운데 가장 늦은 날(줄이 없으면 null). 같은 표와 같은 장소 파일이면 같은 바이트가 나온다.
- 1등급 장소 파일에 없는 ID와 검사에 걸린 줄은 내보내지 않고 보고에 적는다. 장소 파일은 바꾸지 않는다.
- hl(D-092): 대표 명소에 제외 장소가 든 도시의 대표 명소를 같은 규칙(destinations.highlights)으로 다시 고른 목록. 도시 ID 순. 도시 파일은 바꾸지 않는다.
사람이 확인해 적는 표이므로 넣을 줄은 사용자 확인을 받는다. 함수는 순수 함수이며 테스트는 pipeline/tests/test_norec.py.

실행: python -I pipeline/run.py e1.norec [--table <표>] [--tier1 <places_tier1.json.gz>] [--cities <cities.json.gz>] [--out <norec.json>]
"""
import argparse
import gzip
import json
import pathlib
import re
import sys

from . import destinations

ROOT = pathlib.Path(__file__).resolve().parents[2]
KINDS = ("closed", "not_sight", "not_single", "gone")
BASES = ("자료", "추정")
DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def validate(row):
    """줄의 문제 목록. 비어 있으면 쓸 수 있다."""
    out = []
    if not row.get("id"):
        out.append("id 없음")
    if row.get("kind") not in KINDS:
        out.append(f"모르는 종류: {row.get('kind')}")
    if not str(row.get("note") or "").strip():
        out.append("사유(note) 없음")
    if not str(row.get("why") or "").strip():
        out.append("근거(why) 없음")
    if row.get("basis") not in BASES:
        out.append(f"모르는 근거의 종류: {row.get('basis')}")
    if not DATE.match(str(row.get("date") or "")):
        out.append("날짜(date)가 없거나 YYYY-MM-DD가 아님")
    return out


def highlight_fixes(items, places, cities):
    """제외 장소(items의 ID)가 대표 명소에 든 도시의 대표 명소를 다시 고른다(E1 4절 18항, D-092). 입력은 바꾸지 않는다.

    places: 1등급 장소 레코드, cities: 도시 레코드(섬은 소속 지자체의 장소를 모은다). 규칙은 E1 4절 16항의 것을 그대로 쓴다.
    반환: ({도시 ID: [대표 명소]}(도시 ID 순), 건너뛴 도시 ID 목록)
    제외 장소를 빼지 않고 규칙을 돌린 결과가 도시 레코드의 대표 명소와 다른 도시는 건너뛴다(규칙이나 자료가 달라진 것이라 다시 고른 값을 믿을 수 없다).
    """
    by_city = {}
    for p in places:
        if p.get("tier") == 1:
            by_city.setdefault(p.get("city"), []).append(p)
    fixes, mismatch = {}, []
    for c in sorted(cities, key=lambda c: c["id"]):
        hl = c.get("hl") or []
        if not any(h.get("id") in items for h in hl):
            continue
        members = (c.get("members") or []) if c.get("kind") == "island" else [c["id"]]
        ps = [p for m in members for p in by_city.get(m, [])]
        if destinations.highlights(ps) != hl:
            mismatch.append(c["id"])
            continue
        fixes[c["id"]] = destinations.highlights([p for p in ps if p["id"] not in items])
    return fixes, mismatch


def export(rows, known_ids, places=None, cities=None):
    """표의 줄과 장소 ID 집합 → (내보낼 파일 내용, 보고). 입력은 바꾸지 않는다.

    보고: rows(표의 줄 수), out(내보낸 수), invalid(검사에 걸린 줄), duplicate(두 번 나온 ID. 앞의 줄을 쓴다), unknown(장소 파일에 없는 ID)
    places(1등급 장소 레코드)와 cities(도시 레코드)를 주면 다시 고른 대표 명소 hl을 함께 낸다(highlight_fixes).
    이때 보고에 hl(다시 고른 도시 수)과 hl_mismatch(건너뛴 도시)가 더해진다.
    """
    report = {"rows": len(rows), "out": 0, "invalid": [], "duplicate": [], "unknown": []}
    picked = {}
    for row in rows:
        problems = validate(row)
        if problems:
            report["invalid"].append({"id": row.get("id"), "problems": problems})
            continue
        if row["id"] in picked:
            report["duplicate"].append(row["id"])
            continue
        picked[row["id"]] = row
    items, dates = {}, []
    for pid in sorted(picked):
        if pid not in known_ids:
            report["unknown"].append(pid)
            continue
        row = picked[pid]
        items[pid] = {"kind": row["kind"], "note": row["note"].strip(), "basis": row["basis"]}
        dates.append(row["date"])
    report["out"] = len(items)
    report["duplicate"] = sorted(set(report["duplicate"]))
    obj = {"format": "trip01-norec", "version": 1, "generated": max(dates) if dates else None, "items": items}
    if places is not None and cities is not None:
        obj["hl"], report["hl_mismatch"] = highlight_fixes(items, places, cities)
        report["hl"] = len(obj["hl"])
    return obj, report


def dumps(obj):
    """내보낼 파일의 글. 줄바꿈과 들여쓰기를 고정한다."""
    return json.dumps(obj, ensure_ascii=False, indent=1) + "\n"


def main(argv=None):
    ap = argparse.ArgumentParser(description="추천 제외 표를 data/norec.json으로 내보낸다")
    ap.add_argument("--table", default=str(ROOT / "pipeline" / "e1" / "norec.json"))
    ap.add_argument("--tier1", default=str(ROOT / "data" / "places_tier1.json.gz"))
    ap.add_argument("--cities", default=str(ROOT / "data" / "cities.json.gz"))
    ap.add_argument("--out", default=str(ROOT / "data" / "norec.json"))
    a = ap.parse_args(argv)
    table = json.loads(pathlib.Path(a.table).read_text(encoding="utf-8"))
    with gzip.open(a.tier1, "rt", encoding="utf-8") as fh:
        places = json.load(fh)
    with gzip.open(a.cities, "rt", encoding="utf-8") as fh:
        cities = json.load(fh)
    obj, report = export(table.get("rows") or [], {p["id"] for p in places}, places=places, cities=cities)
    pathlib.Path(a.out).write_text(dumps(obj), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False))
    return 1 if report["invalid"] or report["duplicate"] or report["hl_mismatch"] else 0  # 걸린 것이 있으면 파일은 쓰되 실패로 알린다


if __name__ == "__main__":
    sys.exit(main())
