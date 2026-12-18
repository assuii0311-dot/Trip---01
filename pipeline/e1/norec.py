"""E1 추천 제외 표(E1 4절 18항, D-090): 갈 수 없는 곳·볼거리가 아닌 곳·없어진 곳을 적은 표를 앱이 읽는 파일로 내보낸다.

표(pipeline/e1/norec.json): {"format": "trip01-e1-norec", "version": 1, "reviewed": {"date", "ids"}, "rows": [줄]}
줄: {"id": 장소 ID, "kind": 종류, "note": 화면에 보일 사유, "why": 근거, "basis": 근거의 종류, "date": 확인한 날짜, "name": 참고용 이름}
- kind: closed(들어갈 수 없는 곳) | not_sight(볼거리가 아닌 곳) | gone(없어진 곳)
- basis: 자료(입력 자료나 공개 자료에서 확인한 것) | 추정(검수자의 지식으로 판단한 것)
내보낸 파일(data/norec.json): {"format": "trip01-norec", "version": 1, "generated": 날짜, "items": {장소 ID: {"kind", "note", "basis"}}}
- items는 ID 순, generated는 내보낸 줄의 날짜 가운데 가장 늦은 날(줄이 없으면 null). 같은 표와 같은 장소 파일이면 같은 바이트가 나온다.
- 1등급 장소 파일에 없는 ID와 검사에 걸린 줄은 내보내지 않고 보고에 적는다. 장소 파일은 바꾸지 않는다.
사람이 확인해 적는 표이므로 넣을 줄은 사용자 확인을 받는다. 함수는 순수 함수이며 테스트는 pipeline/tests/test_norec.py.

실행: python -I pipeline/run.py e1.norec [--table <표>] [--tier1 <places_tier1.json.gz>] [--out <norec.json>]
"""
import argparse
import gzip
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
KINDS = ("closed", "not_sight", "gone")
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


def export(rows, known_ids):
    """표의 줄과 장소 ID 집합 → (내보낼 파일 내용, 보고). 입력은 바꾸지 않는다.

    보고: rows(표의 줄 수), out(내보낸 수), invalid(검사에 걸린 줄), duplicate(두 번 나온 ID. 앞의 줄을 쓴다), unknown(장소 파일에 없는 ID)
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
    return {"format": "trip01-norec", "version": 1, "generated": max(dates) if dates else None, "items": items}, report


def dumps(obj):
    """내보낼 파일의 글. 줄바꿈과 들여쓰기를 고정한다."""
    return json.dumps(obj, ensure_ascii=False, indent=1) + "\n"


def main(argv=None):
    ap = argparse.ArgumentParser(description="추천 제외 표를 data/norec.json으로 내보낸다")
    ap.add_argument("--table", default=str(ROOT / "pipeline" / "e1" / "norec.json"))
    ap.add_argument("--tier1", default=str(ROOT / "data" / "places_tier1.json.gz"))
    ap.add_argument("--out", default=str(ROOT / "data" / "norec.json"))
    a = ap.parse_args(argv)
    table = json.loads(pathlib.Path(a.table).read_text(encoding="utf-8"))
    with gzip.open(a.tier1, "rt", encoding="utf-8") as fh:
        known = {p["id"] for p in json.load(fh)}
    obj, report = export(table.get("rows") or [], known)
    pathlib.Path(a.out).write_text(dumps(obj), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False))
    return 1 if report["invalid"] or report["duplicate"] else 0  # 걸린 줄이 있으면 파일은 쓰되 실패로 알린다


if __name__ == "__main__":
    sys.exit(main())
