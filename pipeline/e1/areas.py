"""E1 지역 이름 표(E1 4절 23항, D-130): 지자체도 장소도 아닌 지역 이름(코스타 브라바, 피코스 데 에우로파)으로 여행지를 찾게, 그 지역에 드는 지자체 목록을 앱이 읽는 파일로 내보낸다.

표(pipeline/e1/areas.json): {"format": "trip01-e1-areas", "version": 1, "rows": [줄]}
줄: {"id": 지역 ID(영문 소문자와 붙임표), "ko": 한국어 이름, "names": [원어·영어 이름], "match": 근거 자료에서 찾을 말, "why": 넣은 까닭, "date": 확인한 날짜}
어느 지자체가 그 지역에 드는지는 사람이 적지 않고 입력 자료에서 찾는다. 둘 가운데 하나라도 맞으면 든다.
- 장소: 그 지자체의 1등급 장소 가운데 Wikidata 설명에 match가 든 곳이 있다(이름에 든 것은 세지 않는다. 호텔·식당 이름에 지역 이름이 흔하다).
- 소개: 그 지자체의 영문 Wikivoyage 머리글 첫 문장에 match가 들어 있다(둘째 문장부터는 "가까이에 있다" 같은 말이 섞여 세지 않는다).
견줄 때는 대소문자와 강세 부호를 가리지 않는다.
내보낸 파일(data/areas.json): {"format": "trip01-areas", "version": 1, "generated": 날짜, "items": [{"id", "n": {"ko", "local"}, "alt": [그 밖의 이름], "cities": [지자체 ID]}]}
- items는 지역 ID 순, cities는 ID 순, n.local은 names의 첫 이름, generated는 내보낸 줄의 날짜 가운데 가장 늦은 날(줄이 없으면 null). 같은 표와 같은 입력 자료면 같은 바이트가 나온다.
- 검사에 걸린 줄(invalid), 두 번 나온 ID(duplicate), 지자체를 하나도 찾지 못한 지역(empty)은 내보내지 않고 보고에 적는다. 보고의 basis에는 지자체마다 근거(장소 수, 소개 여부)를 적는다.
앱은 여행지 찾기에서 검색어가 지역 이름과 맞으면 그 지자체들을 보인다(app/src/util/destinations.js searchAreas).
함수는 순수 함수이며 테스트는 pipeline/tests/test_areas.py.

실행: python -I pipeline/run.py e1.areas [--table <표>] [--tier1 <places_tier1.json.gz>] [--cities <cities.json.gz>] [--out <areas.json>]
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
SLUG = re.compile(r"^[a-z][a-z0-9-]*$")
HANGUL = re.compile(r"[가-힣]")
MATCH_MIN = 5  # 찾을 말의 최소 길이(짧은 말은 엉뚱한 글에 걸린다)


def norm(text):
    """대소문자와 강세 부호를 지운 글."""
    return "".join(ch for ch in unicodedata.normalize("NFD", str(text or "").lower()) if unicodedata.category(ch) != "Mn")


def first_sentence(text):
    """글의 첫 문장(마침표 뒤가 공백이거나 글의 끝인 자리까지)."""
    m = re.search(r"\.(\s|$)", str(text or ""))
    return str(text or "")[: m.start() + 1] if m else str(text or "")


def validate(row):
    """줄의 문제 목록. 비어 있으면 쓸 수 있다."""
    out = []
    if not SLUG.match(str(row.get("id") or "")):
        out.append("id가 없거나 영문 소문자·숫자·붙임표가 아님")
    if not HANGUL.search(str(row.get("ko") or "")):
        out.append("한국어 이름(ko) 없음")
    names = row.get("names")
    if not isinstance(names, list) or not names or not all(isinstance(n, str) and n.strip() for n in names):
        out.append("원어 이름(names) 없음")
    if len(norm(row.get("match")).strip()) < MATCH_MIN:
        out.append(f"찾을 말(match)이 없거나 {MATCH_MIN}자 미만")
    if not str(row.get("why") or "").strip():
        out.append("넣은 까닭(why) 없음")
    if not DATE.match(str(row.get("date") or "")):
        out.append("날짜(date)가 없거나 YYYY-MM-DD가 아님")
    return out


def members(match, places, cities):
    """찾을 말이 근거 자료에 든 지자체 → {지자체 ID: {"places": 장소 수, "guide": 소개 여부}}."""
    key = norm(match).strip()
    known = {c["id"] for c in cities}
    out = {}
    for p in places:
        if p.get("city") in known and any(d.get("src") == "wikidata" and key in norm(d.get("text")) for d in p.get("desc") or []):
            out.setdefault(p["city"], {"places": 0, "guide": False})["places"] += 1
    for c in cities:
        if key in norm(first_sentence((c.get("wv") or {}).get("lead"))):
            out.setdefault(c["id"], {"places": 0, "guide": False})["guide"] = True
    return out


def export(rows, places, cities):
    """표의 줄과 1등급 장소·지자체 목록 → (내보낼 파일 내용, 보고). 입력은 바꾸지 않는다."""
    report = {"rows": len(rows), "out": 0, "invalid": [], "duplicate": [], "empty": [], "basis": {}}
    picked = {}
    for row in rows:
        problems = validate(row)
        if problems:
            report["invalid"].append({"id": row.get("id"), "problems": problems}); continue
        if row["id"] in picked:
            report["duplicate"].append(row["id"]); continue
        picked[row["id"]] = row
    items, dates = [], []
    for aid in sorted(picked):
        row = picked[aid]
        found = members(row["match"], places, cities)
        if not found:
            report["empty"].append(aid); continue
        report["basis"][aid] = {cid: found[cid] for cid in sorted(found)}
        names = [n.strip() for n in row["names"]]
        items.append({"id": aid, "n": {"ko": row["ko"].strip(), "local": names[0]}, "alt": names[1:], "cities": sorted(found)})
        dates.append(row["date"])
    report["out"] = len(items)
    report["duplicate"] = sorted(set(report["duplicate"]))
    return {"format": "trip01-areas", "version": 1, "generated": max(dates) if dates else None, "items": items}, report


def dumps(obj):
    """내보낼 파일의 글. 줄바꿈과 들여쓰기를 고정한다."""
    return json.dumps(obj, ensure_ascii=False, indent=1) + "\n"


def main(argv=None):
    ap = argparse.ArgumentParser(description="지역 이름 표를 data/areas.json으로 내보낸다")
    ap.add_argument("--table", default=str(ROOT / "pipeline" / "e1" / "areas.json"))
    ap.add_argument("--tier1", default=str(ROOT / "data" / "places_tier1.json.gz"))
    ap.add_argument("--cities", default=str(ROOT / "data" / "cities.json.gz"))
    ap.add_argument("--out", default=str(ROOT / "data" / "areas.json"))
    a = ap.parse_args(argv)
    table = json.loads(pathlib.Path(a.table).read_text(encoding="utf-8"))
    with gzip.open(a.tier1, "rt", encoding="utf-8") as fh:
        places = json.load(fh)
    with gzip.open(a.cities, "rt", encoding="utf-8") as fh:
        cities = json.load(fh)
    obj, report = export(table.get("rows") or [], places, cities)
    pathlib.Path(a.out).write_text(dumps(obj), encoding="utf-8")
    print(json.dumps({k: v for k, v in report.items() if k != "basis"}, ensure_ascii=False))
    for aid, found in report["basis"].items():
        print(f"{aid}: 지자체 {len(found)}곳 (장소 근거 {sum(1 for v in found.values() if v['places'])}, 소개 근거 {sum(1 for v in found.values() if v['guide'])})")
    return 1 if report["invalid"] or report["duplicate"] or report["empty"] else 0  # 걸린 것이 있으면 파일은 쓰되 실패로 알린다


if __name__ == "__main__":
    sys.exit(main())
