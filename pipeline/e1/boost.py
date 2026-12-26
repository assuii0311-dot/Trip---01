"""E1 추천 보강 표(E1 4절 22항, D-124): Wikidata 연결이 없어 관심도가 0인 장소에, 사람이 확인한 Wikidata 항목의 사이트링크 수와 조회수를 붙여 앱이 읽는 파일로 내보낸다.

표(pipeline/e1/boost.json): {"format": "trip01-e1-boost", "version": 1, "rows": [줄]}
줄: {"id": 장소 ID, "wd": 같은 곳을 가리키는 Wikidata 항목, "sl": 그 항목의 사이트링크 수,
     "pv": {"en", "es", "ko"}(그 항목의 위키백과 문서 월평균 조회수. 1등급 자료와 같은 달, 문서가 없으면 0),
     "why": 근거, "basis": 근거의 종류, "date": 확인한 날짜, "name": 참고용 이름,
     "ko": (선택) 그 항목의 한국어 라벨, "tier2": (선택) 그 장소가 든 2등급 도시 파일의 도시 ID}
- new: (선택) 어느 장소 파일에도 없는 널리 알려진 곳의 기록(D-155): {"n": {"local", "es"?, "en"?, "ca"?, "eu"?}, "lat", "lon", "cat": [범주], "city": 지자체 ID, "her"?: [유산 지정], "links"?, "hours_of"?: 장소 ID}.
  이 줄의 id는 wd와 같다. 값은 그 Wikidata 항목(CC0)에서 옮긴다. hours_of는 이 곳의 여행 안내가 잘못 붙은 1등급 장소이며, 영업시간과 가격을 그 레코드에서 복사한다.
- basis: 자료(입력 자료나 공개 자료에서 확인한 것) | 추정(검수자의 지식으로 판단한 것)
- tier2가 있는 줄은 2등급 도시 파일(data/places_tier2/<도시 ID>.json.gz)의 장소다. 사이트링크가 1등급 기준(config.TIER1_MIN_SITELINKS) 이상이면
  그 레코드를 그대로 복사해 등급만 1로 바꿔 add에 싣는다(통합 생성의 등급 규칙과 같다).
내보낸 파일(data/boost.json): {"format": "trip01-boost", "version": 1, "generated": 날짜, "items": {장소 ID: {"wd", "pop", "ko"?}}, "add": [레코드]}
- pop은 1등급 자료의 관심도와 같은 꼴({"sl", "pv": {"en", "es", "ko"}, "en_share"})이고 en_share는 통합 생성과 같은 식이다.
- items와 add는 ID 순, generated는 내보낸 줄의 날짜 가운데 가장 늦은 날(줄이 없으면 null). 같은 표와 같은 장소 파일이면 같은 바이트가 나온다.
- 내보내지 않고 보고에 적는 줄: 검사에 걸린 줄(invalid), 두 번 나온 ID(duplicate), 같은 항목을 가리키는 둘째 줄(duplicate_wd), 장소 파일에 없는 ID(unknown),
  그 항목이 이미 1등급 장소로 있는 줄(conflict), tier2 줄인데 이미 1등급에 있는 ID(already_tier1), tier2 줄인데 사이트링크가 기준에 못 미치는 것(low).
앱은 items의 pop을 그 장소의 관심도로 쓰고 add의 장소를 1등급 목록에 더한다(E2 4절 3항). 장소 파일은 바꾸지 않는다.
사람이 확인해 적는 표이므로 넣을 줄은 사용자 확인을 받는다. 함수는 순수 함수이며 테스트는 pipeline/tests/test_boost.py.

실행: python -I pipeline/run.py e1.boost [--table <표>] [--tier1 <places_tier1.json.gz>] [--tier2-dir <places_tier2>] [--out <boost.json>]
"""
import argparse
import copy
import gzip
import json
import pathlib
import re
import sys

from . import config as C

ROOT = pathlib.Path(__file__).resolve().parents[2]
BASES = ("자료", "추정")
DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
QID = re.compile(r"^Q[1-9]\d*$")
LANGS = ("en", "es", "ko")


def _count(v):
    return isinstance(v, int) and not isinstance(v, bool) and v >= 0


def validate(row):
    """줄의 문제 목록. 비어 있으면 쓸 수 있다."""
    out = []
    if not row.get("id"):
        out.append("id 없음")
    if not QID.match(str(row.get("wd") or "")):
        out.append("Wikidata 항목(wd)이 없거나 Q로 시작하는 ID가 아님")
    if not (_count(row.get("sl")) and row["sl"] >= 1):
        out.append("사이트링크 수(sl)가 1 이상의 정수가 아님")
    pv = row.get("pv")
    if not (isinstance(pv, dict) and set(pv) == set(LANGS) and all(_count(pv[k]) for k in LANGS)):
        out.append("조회수(pv)가 en, es, ko의 0 이상 정수가 아님")
    if not str(row.get("why") or "").strip():
        out.append("근거(why) 없음")
    if row.get("basis") not in BASES:
        out.append(f"모르는 근거의 종류: {row.get('basis')}")
    if not DATE.match(str(row.get("date") or "")):
        out.append("날짜(date)가 없거나 YYYY-MM-DD가 아님")
    if "new" in row:
        x = row["new"] if isinstance(row["new"], dict) else {}
        n = x.get("n") if isinstance(x.get("n"), dict) else {}
        num = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool)  # noqa: E731
        if row.get("id") != row.get("wd") or row.get("tier2"):
            out.append("새 장소(new)의 id가 wd와 다르거나 tier2가 있음")
        if not n.get("local") or not (num(x.get("lat")) and num(x.get("lon"))) or not QID.match(str(x.get("city") or "")):
            out.append("새 장소(new)의 이름, 좌표, 지자체가 없음")
        if not x.get("cat") or any(c not in C.CATEGORIES for c in x["cat"]):
            out.append("새 장소(new)의 범주가 없거나 모르는 범주")
    if "ko" in row and not str(row.get("ko") or "").strip():
        out.append("한국어 라벨(ko)이 비어 있음")
    return out


def pop_of(row):
    """줄 → 1등급 자료의 관심도와 같은 꼴. en_share는 통합 생성(merge.py)과 같은 식이다."""
    en, es = row["pv"]["en"], row["pv"]["es"]
    share = round(en / (en + es), 3) if (en + es) > 0 else None
    return {"sl": row["sl"], "pv": {"en": en, "es": es, "ko": row["pv"]["ko"]}, "en_share": share}


def new_place(row, donor=None):
    """새 장소 줄 → 1등급 장소 레코드(통합 생성의 레코드와 같은 꼴). donor: 영업시간과 가격을 복사할 레코드"""
    x = row["new"]
    d = donor or {}
    return {"id": row["wd"], "src": {"wd": row["wd"], "osm": [], "wv": []}, "cv": "single", "ver": True, "n": {**x["n"], "ko_src": None},
            "lat": x["lat"], "lon": x["lon"], "cs": "wikidata", "cc": "mid", "cat": list(x["cat"]), "her": list(x.get("her") or []),
            "hrs": d.get("hrs"), "hrs_src": d.get("hrs_src"), "price": copy.deepcopy(d.get("price")), "desc": [],
            "pop": {"sl": 0, "pv": None, "en_share": None}, "links": dict(x.get("links") or {}), "tier": 1, "osm_tags": {}, "city": x["city"]}


def export(rows, tier1_ids, tier2_of, tier1_get=lambda pid: None, min_sitelinks=C.TIER1_MIN_SITELINKS):
    """표의 줄, 1등급 장소 ID 집합, 2등급 도시 파일을 읽는 함수 → (내보낼 파일 내용, 보고). 입력은 바꾸지 않는다.

    tier2_of(도시 ID): 그 도시의 2등급 장소를 {장소 ID: 레코드}로 돌려준다. 파일이 없으면 None.
    보고: rows(표의 줄 수), out(내보낸 수), added(2등급에서 올린 수)와 내보내지 않은 줄의 목록(모듈 설명의 이름)
    """
    report = {"rows": len(rows), "out": 0, "added": 0, "invalid": [], "duplicate": [], "duplicate_wd": [], "unknown": [], "conflict": [], "already_tier1": [], "low": []}
    picked, seen_wd = {}, {}
    for row in rows:
        problems = validate(row)
        if problems:
            report["invalid"].append({"id": row.get("id"), "problems": problems})
            continue
        if row["id"] in picked:
            report["duplicate"].append(row["id"])
            continue
        if row["wd"] in seen_wd:
            report["duplicate_wd"].append(row["id"])
            continue
        picked[row["id"]] = row
        seen_wd[row["wd"]] = row["id"]
    items, add, dates = {}, [], []
    for pid in sorted(picked):
        row = picked[pid]
        if row["wd"] in tier1_ids and row["wd"] != pid:
            report["conflict"].append(pid)  # 그 항목의 장소가 이미 따로 있다. 관심도를 옮기면 같은 곳이 둘이 된다
            continue
        city = row.get("tier2")
        if row.get("new"):
            if pid in tier1_ids:
                report["already_tier1"].append(pid)
                continue
            donor = row["new"].get("hours_of")
            if donor and donor not in tier1_ids:
                report["unknown"].append(pid)
                continue
            add.append(new_place(row, tier1_get(donor) if donor else None))
        elif city:
            if pid in tier1_ids:
                report["already_tier1"].append(pid)
                continue
            rec = (tier2_of(city) or {}).get(pid)
            if rec is None:
                report["unknown"].append(pid)
                continue
            if row["sl"] < min_sitelinks:
                report["low"].append(pid)
                continue
            add.append({**copy.deepcopy(rec), "tier": 1})
        elif pid not in tier1_ids:
            report["unknown"].append(pid)
            continue
        item = {"wd": row["wd"], "pop": pop_of(row)}
        if row.get("ko"):
            item["ko"] = row["ko"].strip()
        items[pid] = item
        dates.append(row["date"])
    report["out"], report["added"] = len(items), len(add)
    for k in ("duplicate", "duplicate_wd"):
        report[k] = sorted(set(report[k]))
    return {"format": "trip01-boost", "version": 1, "generated": max(dates) if dates else None, "items": items, "add": add}, report


def dumps(obj):
    """내보낼 파일의 글. 줄바꿈과 들여쓰기를 고정한다."""
    return json.dumps(obj, ensure_ascii=False, indent=1) + "\n"


def problems_in(report):
    """보고에 걸린 줄이 있는가."""
    return any(report[k] for k in ("invalid", "duplicate", "duplicate_wd", "unknown", "conflict", "already_tier1", "low"))


def main(argv=None):
    ap = argparse.ArgumentParser(description="추천 보강 표를 data/boost.json으로 내보낸다")
    ap.add_argument("--table", default=str(ROOT / "pipeline" / "e1" / "boost.json"))
    ap.add_argument("--tier1", default=str(ROOT / "data" / "places_tier1.json.gz"))
    ap.add_argument("--tier2-dir", default=str(ROOT / "data" / "places_tier2"))
    ap.add_argument("--out", default=str(ROOT / "data" / "boost.json"))
    a = ap.parse_args(argv)
    table = json.loads(pathlib.Path(a.table).read_text(encoding="utf-8"))
    with gzip.open(a.tier1, "rt", encoding="utf-8") as fh:
        tier1 = {p["id"]: p for p in json.load(fh)}
    tier1_ids = set(tier1)
    cache = {}

    def tier2_of(city):
        if city not in cache:
            path = pathlib.Path(a.tier2_dir) / f"{city}.json.gz"
            if not re.match(r"^Q\d+$", str(city)) or not path.exists():
                cache[city] = None
            else:
                with gzip.open(path, "rt", encoding="utf-8") as fh:
                    cache[city] = {p["id"]: p for p in json.load(fh)}
        return cache[city]

    obj, report = export(table.get("rows") or [], tier1_ids, tier2_of, tier1.get)
    pathlib.Path(a.out).write_text(dumps(obj), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False))
    return 1 if problems_in(report) else 0  # 걸린 것이 있으면 파일은 쓰되 실패로 알린다


if __name__ == "__main__":
    sys.exit(main())
