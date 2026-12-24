"""E1 한 덩어리 검수 표(E1 4절 20항, D-118): 큰 장소 안에 있어 따로 추천하지 않을 장소를 사람이 확인해 적은 표를 앱이 읽는 파일로 내보낸다.

표(pipeline/e1/group.json): {"format": "trip01-e1-group", "version": 1, "rows": [줄]}
줄: {"id": 안쪽 장소 ID, "parent": 큰 장소 ID, "why": 근거, "basis": 근거의 종류, "date": 확인한 날짜, "name"·"parent_name": 참고용 이름, "rel": 관계(없어도 된다)}
- rel(D-119): 없거나 in(큰 장소 안에 있는 곳) | with(안에 있지는 않지만 큰 장소에 가면 함께 보는 곳. 언덕과 그 위의 성)
- basis: 자료(자료의 이름·설명에 큰 장소 안이라고 적힌 것) | 추정(검수자의 지식으로 판단한 것)
내보낸 파일(data/group.json): {"format": "trip01-group", "version": 1, "generated": 날짜, "items": {안쪽 장소 ID: 큰 장소 ID}, "with": [관계가 with인 안쪽 장소 ID]}
- items와 with는 ID 순, generated는 내보낸 줄의 날짜 가운데 가장 늦은 날(줄이 없으면 null). 같은 표와 같은 장소 파일이면 같은 바이트가 나온다.
- 검사에 걸린 줄, 안쪽 장소나 큰 장소가 1등급 장소 파일에 없는 줄, 큰 장소가 다른 줄의 안쪽 장소인 줄(두 겹)은 내보내지 않고 보고에 적는다. 장소 파일은 바꾸지 않는다.
- 추천 보강 표(E1 4절 22항)가 1등급 목록에 올린 곳(data/boost.json의 add)도 1등급 장소로 본다. 그래서 보강 표를 먼저 내보낸다.
앱은 안쪽 장소를 추천 후보에서 빼고 큰 장소의 상세에 "안에서 볼 것"(with는 "함께 보는 곳")으로 보인다(E2 4절 4항). 목록과 검색, 직접 담기는 그대로다.
사람이 확인해 적는 표이므로 넣을 줄은 사용자 확인을 받는다. 함수는 순수 함수이며 테스트는 pipeline/tests/test_group.py.

실행: python -I pipeline/run.py e1.group [--table <표>] [--tier1 <places_tier1.json.gz>] [--boost <boost.json>] [--out <group.json>]
"""
import argparse
import gzip
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
BASES = ("자료", "추정")
RELS = ("in", "with")  # 관계(D-119). 줄에 없으면 in
DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def validate(row):
    """줄의 문제 목록. 비어 있으면 쓸 수 있다."""
    out = []
    if not isinstance(row.get("id"), str) or not row.get("id"):
        out.append("id 없음")
    if not isinstance(row.get("parent"), str) or not row.get("parent"):
        out.append("큰 장소(parent) 없음")
    elif row.get("parent") == row.get("id"):
        out.append("큰 장소(parent)가 자기 자신")
    if not str(row.get("why") or "").strip():
        out.append("근거(why) 없음")
    if row.get("basis") not in BASES:
        out.append(f"모르는 근거의 종류: {row.get('basis')}")
    if not DATE.match(str(row.get("date") or "")):
        out.append("날짜(date)가 없거나 YYYY-MM-DD가 아님")
    if row.get("rel") is not None and row.get("rel") not in RELS:
        out.append(f"모르는 관계(rel): {row.get('rel')}")
    return out


def export(rows, known_ids):
    """표의 줄과 장소 ID 집합 → (내보낼 파일 내용, 보고). 입력은 바꾸지 않는다.

    보고: rows(표의 줄 수), out(내보낸 수), invalid(검사에 걸린 줄), duplicate(두 번 나온 안쪽 ID. 앞의 줄을 쓴다),
    unknown(장소 파일에 없는 안쪽·큰 장소 ID), nested(큰 장소가 다른 줄의 안쪽 장소인 줄의 안쪽 ID)
    """
    report = {"rows": len(rows), "out": 0, "invalid": [], "duplicate": [], "unknown": [], "nested": []}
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
    items, dates, together = {}, [], []
    for pid in sorted(picked):
        parent = picked[pid]["parent"]
        missing = [x for x in (pid, parent) if x not in known_ids]
        if missing:
            report["unknown"].extend(missing)
            continue
        if parent in picked:
            report["nested"].append(pid)
            continue
        items[pid] = parent
        if picked[pid].get("rel") == "with":
            together.append(pid)
        dates.append(picked[pid]["date"])
    report["out"] = len(items)
    report["duplicate"] = sorted(set(report["duplicate"]))
    report["unknown"] = sorted(set(report["unknown"]))
    return {"format": "trip01-group", "version": 1, "generated": max(dates) if dates else None, "items": items, "with": together}, report


def dumps(obj):
    """내보낼 파일의 글. 줄바꿈과 들여쓰기를 고정한다."""
    return json.dumps(obj, ensure_ascii=False, indent=1) + "\n"


def boost_added(path):
    """추천 보강 표를 내보낸 파일(data/boost.json)이 1등급 목록에 올린 장소의 ID 집합. 파일이 없거나 다른 파일이면 빈 집합."""
    p = pathlib.Path(path)
    if not p.exists():
        return set()
    obj = json.loads(p.read_text(encoding="utf-8"))
    if not isinstance(obj, dict) or obj.get("format") != "trip01-boost":
        return set()
    return {r["id"] for r in obj.get("add") or [] if isinstance(r, dict) and r.get("id")}


def main(argv=None):
    ap = argparse.ArgumentParser(description="한 덩어리 검수 표를 data/group.json으로 내보낸다")
    ap.add_argument("--table", default=str(ROOT / "pipeline" / "e1" / "group.json"))
    ap.add_argument("--tier1", default=str(ROOT / "data" / "places_tier1.json.gz"))
    ap.add_argument("--boost", default=str(ROOT / "data" / "boost.json"))
    ap.add_argument("--out", default=str(ROOT / "data" / "group.json"))
    a = ap.parse_args(argv)
    table = json.loads(pathlib.Path(a.table).read_text(encoding="utf-8"))
    with gzip.open(a.tier1, "rt", encoding="utf-8") as fh:
        places = json.load(fh)
    obj, report = export(table.get("rows") or [], {p["id"] for p in places} | boost_added(a.boost))
    pathlib.Path(a.out).write_text(dumps(obj), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False))
    return 1 if report["invalid"] or report["duplicate"] or report["unknown"] or report["nested"] else 0  # 걸린 것이 있으면 파일은 쓰되 실패로 알린다


if __name__ == "__main__":
    sys.exit(main())
