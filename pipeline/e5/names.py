#!/usr/bin/env python3
"""E5 이름과 한 줄(E5 4절 14항, D-126): 글 출처가 없어 생성 설명을 만들지 못하는 추천 장소에 한국어 이름과 한 줄 설명을 붙인다.

대상은 여행지마다 기본 추천 상위 30곳에 드는데 한국어 이름이 없는 장소와, 여행지 찾기가 이름으로 찾는 유명한 장소(위키백과 언어판 10개 이상) 가운데 한국어 이름이 없는 장소다(D-130. scripts/names_scope.mjs가 낸다).
지자체 이름(E5 4절 15항, D-130): 여행지 찾기에 나오는데 한국어 이름이 없는 지자체에 한국어 이름을 붙인다. 내용 파일(pipeline/e5/content/city_names_ko.jsonl): 한 줄에 {id, name_ko, src_name, generated}.
- name_ko: 지자체의 원어 이름(src_name, 지자체 레코드의 n.local)을 E5 4절 4항의 규칙으로 옮긴 한국어 이름. 기준 데이터의 지자체 이름처럼 띄어 쓰지 않는다.
- 내보낸 파일의 cities({지자체 ID: 이름}, ID 순)에 담는다. 지자체 파일에 없는 ID(unknown), 이미 한국어 이름이 있는 지자체(named), 원어 이름이 달라진 곳(stale_name), 검사에 걸린 줄(invalid)은 내보내지 않고 보고에 적는다.
내용 파일(pipeline/e5/content/names_ko.jsonl): 한 줄에 {id, name_ko, line_ko, src_name, src_lang, src_text, generated}
- name_ko: 원어 이름(src_name, 장소 레코드의 n.local)을 E5 4절 4항의 규칙으로 옮긴 한국어 이름.
- line_ko: 장소의 Wikidata 설명(src_lang 언어의 src_text)을 옮긴 한 문장. 설명이 없거나 장소와 맞지 않으면 null이고 src_lang·src_text도 null이다.
  한 줄은 name_ko로 시작하고 "다."로 끝난다. 쓸 수 있는 사실은 그 설명과 묶음에 적힌 시 이름·유산 지정뿐이다.
내보낸 파일(data/e5/names.json): {"format": "trip01-e5-names", "version": 1, "generated": 날짜, "license": "CC0 1.0", "names": {장소 ID: 이름}, "lines": {장소 ID: 한 줄}, "cities": {지자체 ID: 이름}}
- names와 lines와 cities는 ID 순, generated는 내보낸 줄(장소와 지자체)의 날짜 가운데 가장 늦은 날(줄이 없으면 null). 같은 입력이면 같은 바이트가 나온다.
- 내보내지 않고 보고에 적는 줄: 검사에 걸린 줄(invalid), 두 번 나온 ID(duplicate), 장소 파일에 없는 ID(unknown), 이미 한국어 이름이 있는 곳(named: 기준 데이터, E5 색인의 생성 이름, 보강 표의 라벨),
  원어 이름이 만들 때와 달라진 곳(stale_name). Wikidata 설명이 만들 때와 달라진 곳(stale_line)은 이름만 내보내고 한 줄은 뺀다. 표기 사전과 다른 표기가 남은 줄(terms)은 내보내되 보고에 적는다.
앱은 한국어 이름이 없는 곳에 이름을, 한 줄 설명이 없는 곳에 한 줄을 붙인다(app/src/data/places.js applyPlaceNames). 지자체 이름은 한국어 이름이 없는 지자체에 붙인다(app/src/data/dest.js applyCityNames). 장소 파일과 생성 설명 파일(data/e5/places, index.json, lines.json.gz)은 바꾸지 않는다.
함수는 순수 함수이며 테스트는 pipeline/tests/test_names.py.

실행:
  python -I pipeline/run.py e5.names export [--content <내용 JSONL>] [--city-content <지자체 이름 JSONL>] [--tier1 <places_tier1.json.gz>] [--boost <boost.json>] [--index <e5/index.json>] [--terms <표기 사전>] [--cities <cities.json.gz>] [--out <names.json>]
  python -I pipeline/run.py e5.names check <부분 JSONL> <묶음 JSON>      # 한 묶음의 결과 검사. 문제가 있으면 종료 코드 1
  python -I pipeline/run.py e5.names check-cities <부분 JSONL> <묶음 JSON>  # 지자체 이름 한 묶음의 결과 검사
  python -I pipeline/run.py e5.names merge <내용 JSONL> <부분 디렉터리>   # 검사를 통과한 부분 파일을 내용 파일에 붙인다(이미 있는 장소는 그대로)
"""
import argparse
import gzip
import json
import pathlib
import re
import sys

from .destinations import banned_in
from . import terms as T

ROOT = pathlib.Path(__file__).resolve().parents[2]
NAME_MAX = 60
CITY_NAME_MAX = 40
LINE_MAX = 120
LANGS = ("en", "es")
DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
HANGUL = re.compile(r"[가-힣]")
SENTENCE_END = re.compile(r"다\.(?=\s|$)")
LICENSE = "CC0 1.0"  # 한 줄의 바탕인 Wikidata 설명의 라이선스


def validate(row):
    """한 줄의 문제 목록. 비어 있으면 통과."""
    out = []
    if not isinstance(row, dict):
        return ["줄이 객체가 아님"]
    name, line = row.get("name_ko"), row.get("line_ko")
    if not isinstance(row.get("id"), str) or not row.get("id"):
        out.append("id 없음")
    if not isinstance(name, str) or not name.strip():
        out.append("한글 이름 없음")
        name = ""
    else:
        if name != name.strip() or "  " in name or "\t" in name or "\n" in name:
            out.append("이름의 앞뒤나 사이에 남는 공백")
        if len(name) > NAME_MAX:
            out.append(f"이름 {len(name)}자({NAME_MAX}자 초과)")
        if not HANGUL.search(name):
            out.append("이름에 한글이 없음")
        if "(" in name or ")" in name:
            out.append("이름에 괄호(원어 병기 금지)")
    if not isinstance(row.get("src_name"), str) or not row.get("src_name"):
        out.append("src_name(원어 이름) 없음")
    if not isinstance(row.get("generated"), str) or not DATE.match(row.get("generated") or ""):
        out.append("generated(날짜) 없음")
    if line is None:
        if row.get("src_lang") is not None or row.get("src_text") is not None:
            out.append("한 줄이 없는데 src_lang·src_text가 있음")
        return out
    if not isinstance(line, str) or not line.strip():
        return out + ["한 줄이 빈 글"]
    if row.get("src_lang") not in LANGS or not isinstance(row.get("src_text"), str) or not row.get("src_text"):
        out.append("한 줄의 출처(src_lang, src_text) 없음")
    if len(line) > LINE_MAX:
        out.append(f"한 줄 {len(line)}자({LINE_MAX}자 초과)")
    if not line.endswith("다."):
        out.append("한 줄이 평서문으로 끝나지 않음")
    if len(SENTENCE_END.findall(line)) > 1:
        out.append("한 줄이 두 문장 이상")
    if name and not line.startswith(name):
        out.append(f"한 줄이 이름({name})으로 시작하지 않음")
    if line.count("(") != line.count(")"):
        out.append("괄호 짝이 맞지 않음")
    if line != line.strip() or "  " in line or "\t" in line or "\n" in line:
        out.append("한 줄에 남는 공백이나 줄바꿈")
    out += [f"금지어 '{b}'" for b in dict.fromkeys(banned_in(line))]
    return out


def validate_city(row):
    """지자체 이름 한 줄의 문제 목록. 비어 있으면 통과."""
    out = []
    if not isinstance(row, dict):
        return ["줄이 객체가 아님"]
    name = row.get("name_ko")
    if not isinstance(row.get("id"), str) or not row.get("id"):
        out.append("id 없음")
    if not isinstance(name, str) or not name.strip():
        out.append("한글 이름 없음")
    else:
        if name != name.strip() or "  " in name or "\t" in name or "\n" in name:
            out.append("이름의 앞뒤나 사이에 남는 공백")
        if len(name) > CITY_NAME_MAX:
            out.append(f"이름 {len(name)}자({CITY_NAME_MAX}자 초과)")
        if not HANGUL.search(name):
            out.append("이름에 한글이 없음")
        if re.search(r"[A-Za-zÀ-ÿ]", name):
            out.append("이름에 로마자가 남음")
        if "(" in name or ")" in name:
            out.append("이름에 괄호(원어 병기 금지)")
    if not isinstance(row.get("src_name"), str) or not row.get("src_name"):
        out.append("src_name(원어 이름) 없음")
    if not isinstance(row.get("generated"), str) or not DATE.match(row.get("generated") or ""):
        out.append("generated(날짜) 없음")
    return out


def export_cities(rows, cities):
    """(지자체 이름 {ID: 이름}, 날짜 목록, 보고서). cities: 지자체 레코드 목록."""
    by_id = {c["id"]: c for c in cities}
    names, dates, seen = {}, [], set()
    report = {"rows": len(rows), "invalid": {}, "duplicate": [], "unknown": [], "named": [], "stale_name": []}
    for row in rows:
        i = row.get("id") if isinstance(row, dict) else None
        problems = validate_city(row)
        if problems:
            report["invalid"][str(i)] = problems; continue
        if i in seen:
            report["duplicate"].append(i); continue
        seen.add(i)
        c = by_id.get(i)
        if not c:
            report["unknown"].append(i); continue
        if (c.get("n") or {}).get("ko"):
            report["named"].append(i); continue
        if (c.get("n") or {}).get("local") != row["src_name"]:
            report["stale_name"].append(i); continue
        names[i] = row["name_ko"]; dates.append(row["generated"])
    report["names"] = len(names)
    return dict(sorted(names.items())), dates, report


def check_city_part(rows, chunk, skipped=()):
    """지자체 이름 한 묶음의 결과 검사. 문제 목록 [(지자체 ID, 문구)]. 비어 있으면 통과."""
    want = {c["id"]: c for c in chunk}
    out, seen = [], set()
    for r in rows:
        i = r.get("id") if isinstance(r, dict) else None
        if i not in want:
            out.append((i, "묶음에 없는 지자체")); continue
        if i in seen:
            out.append((i, "같은 지자체가 두 번 나옴")); continue
        seen.add(i)
        out += [(i, m) for m in validate_city(r)]
        if r.get("src_name") != (want[i].get("names") or {}).get("local"):
            out.append((i, "src_name이 묶음의 names.local과 다름"))
    out += [(i, "결과가 없음(만들거나 skipped에 사유를 적어야 함)") for i in want if i not in seen and i not in set(skipped)]
    return out


def as_record(row):
    """표기 사전 함수(terms.py)가 읽는 꼴. 한 줄을 요약 자리에 둔다."""
    return {"id": row.get("id"), "name_ko": row.get("name_ko"), "summary_ko": row.get("line_ko") or "", "detail_ko": ""}


def wikidata_texts(place):
    return {(d.get("lang"), d.get("text")) for d in place.get("desc") or [] if d.get("src") == "wikidata" and d.get("text")}


def export(rows, places, named=(), terms=None, communities=None, city_rows=(), cities=()):
    """(내보낼 객체, 보고서). places: 1등급 장소와 보강 표가 올린 장소의 레코드 목록. named: 다른 표가 이미 한국어 이름을 붙인 장소 ID(E5 색인의 생성 이름, 보강 표의 라벨).
    city_rows와 cities: 지자체 이름의 줄과 지자체 레코드 목록(없으면 cities는 빈 객체로 나간다). 보고서의 cities에 지자체 쪽 보고를 담는다."""
    by_id = {p["id"]: p for p in places}
    named = set(named)
    names, lines, dates, seen = {}, {}, [], set()
    report = {"rows": len(rows), "invalid": {}, "duplicate": [], "unknown": [], "named": [], "stale_name": [], "stale_line": [], "terms": {}}
    for row in rows:
        i = row.get("id") if isinstance(row, dict) else None
        problems = validate(row)
        if problems:
            report["invalid"][str(i)] = problems; continue
        if i in seen:
            report["duplicate"].append(i); continue
        seen.add(i)
        p = by_id.get(i)
        if not p:
            report["unknown"].append(i); continue
        if (p.get("n") or {}).get("ko") or i in named:
            report["named"].append(i); continue
        if (p.get("n") or {}).get("local") != row["src_name"]:
            report["stale_name"].append(i); continue
        if terms:
            ctx = {"city": p.get("city"), "community": (communities or {}).get(p.get("city"))}
            bad = T.violations(as_record(row), terms, ctx)
            if bad:
                report["terms"][i] = bad
        names[i] = row["name_ko"]
        dates.append(row["generated"])
        if row.get("line_ko"):
            if (row["src_lang"], row["src_text"]) in wikidata_texts(p):
                lines[i] = row["line_ko"]
            else:
                report["stale_line"].append(i)
    city_names, city_dates, city_report = export_cities(list(city_rows), list(cities))
    dates += city_dates
    out = {"format": "trip01-e5-names", "version": 1, "generated": max(dates) if dates else None, "license": LICENSE,
           "names": dict(sorted(names.items())), "lines": dict(sorted(lines.items())), "cities": city_names}
    report["names"] = len(names); report["lines"] = len(lines); report["cities"] = city_report
    return out, report


def check_part(rows, chunk, skipped=(), terms=None):
    """한 묶음의 결과 검사. (문제 목록 [(장소 ID, 문구)], 한 줄을 만들지 않은 곳의 ID 목록). 문제가 비어 있으면 통과.
    묶음의 need_line이 참인데 한 줄이 없는 곳은 문제가 아니라 따로 알린다(설명이 장소와 맞지 않으면 한 줄을 만들지 않는다)."""
    want = {c["id"]: c for c in chunk}
    out, seen, no_line = [], set(), []
    for r in rows:
        i = r.get("id") if isinstance(r, dict) else None
        if i not in want:
            out.append((i, "묶음에 없는 장소")); continue
        if i in seen:
            out.append((i, "같은 장소가 두 번 나옴")); continue
        seen.add(i)
        c = want[i]
        out += [(i, m) for m in validate(r)]
        if r.get("src_name") != (c.get("names") or {}).get("local"):
            out.append((i, "src_name이 묶음의 names.local과 다름"))
        texts = {(d.get("lang"), d.get("text")) for d in c.get("wikidata") or []}
        if r.get("line_ko"):
            if not c.get("need_line"):
                out.append((i, "한 줄을 만들지 않는 곳인데 line_ko를 적음(null이어야 함)"))
            elif (r.get("src_lang"), r.get("src_text")) not in texts:
                out.append((i, "src_lang·src_text가 묶음의 wikidata 설명과 다름"))
        elif c.get("need_line"):
            no_line.append(i)
        if terms:
            fixed = T.normalize_record(as_record(r), terms, None)
            if (fixed.get("name_ko") or None) != (r.get("name_ko") or None):
                out.append((i, f"표기 사전과 다른 표기(name_ko). 고친 꼴: {fixed['name_ko']}"))
            if (fixed.get("summary_ko") or "") != (r.get("line_ko") or ""):
                out.append((i, f"표기 사전과 다른 표기(line_ko). 고친 꼴: {fixed['summary_ko'][:60]}"))
    out += [(i, "결과가 없음(만들거나 skipped에 사유를 적어야 함)") for i in want if i not in seen and i not in set(skipped)]
    return out, no_line


def merge_parts(content, parts):
    """내용 목록 뒤에 부분 파일들의 새 장소를 붙인다. 이미 있는 장소는 건드리지 않는다. parts: [(파일 이름, 줄 목록)] 이름순."""
    have = {r["id"] for r in content}
    out, added = list(content), 0
    for _, rows in sorted(parts, key=lambda x: x[0]):
        for r in rows:
            if r["id"] not in have:
                have.add(r["id"]); out.append(r); added += 1
    return out, added


def dumps(obj):
    return json.dumps(obj, ensure_ascii=False, indent=1) + "\n"


def problems_in(report):
    c = report.get("cities") or {}
    return bool(report["invalid"] or report["duplicate"] or report["unknown"] or report["stale_name"] or report["terms"]
                or c.get("invalid") or c.get("duplicate") or c.get("unknown") or c.get("stale_name"))


def read_jsonl(path):
    return [json.loads(l) for l in open(path, encoding="utf-8") if l.strip()]


def load_terms(path):
    p = pathlib.Path(path)
    return T.compile_terms(json.load(open(p, encoding="utf-8"))) if p.exists() else None


def main():
    content_dir = pathlib.Path(__file__).parent / "content"
    ap = argparse.ArgumentParser(); sub = ap.add_subparsers(dest="cmd", required=True)
    e = sub.add_parser("export")
    e.add_argument("--content", default=str(content_dir / "names_ko.jsonl")); e.add_argument("--tier1", default=str(ROOT / "data" / "places_tier1.json.gz"))
    e.add_argument("--boost", default=str(ROOT / "data" / "boost.json")); e.add_argument("--index", default=str(ROOT / "data" / "e5" / "index.json"))
    e.add_argument("--terms", default=str(content_dir / "terms_ko.json")); e.add_argument("--cities", default=str(ROOT / "data" / "cities.json.gz"))
    e.add_argument("--out", default=str(ROOT / "data" / "e5" / "names.json")); e.add_argument("--city-content", default=str(content_dir / "city_names_ko.jsonl"))
    k = sub.add_parser("check"); [k.add_argument(x) for x in ("part", "chunk")]
    kc = sub.add_parser("check-cities"); [kc.add_argument(x) for x in ("part", "chunk")]
    m = sub.add_parser("merge"); [m.add_argument(x) for x in ("content", "parts")]
    a = ap.parse_args()
    if a.cmd == "check":
        rows, chunk = read_jsonl(a.part), json.load(open(a.chunk, encoding="utf-8"))
        sk = pathlib.Path(a.part.replace(".jsonl", ".skipped.json"))
        skipped = [x["id"] for x in json.load(open(sk, encoding="utf-8"))] if sk.exists() else []
        problems, no_line = check_part(rows, chunk, skipped, load_terms(content_dir / "terms_ko.json"))
        for i, msg in problems:
            print(f"  {i}: {msg}")
        if no_line:
            print(f"  한 줄을 만들지 않은 곳(설명은 있음) {len(no_line)}곳: {', '.join(no_line)}")
        print(f"검사: 장소 {len(rows)}곳(묶음 {len(chunk)}곳, 건너뜀 {len(skipped)}곳), 문제 {len(problems)}건")
        sys.exit(1 if problems else 0)
    if a.cmd == "check-cities":
        rows, chunk = read_jsonl(a.part), json.load(open(a.chunk, encoding="utf-8"))
        sk = pathlib.Path(a.part.replace(".jsonl", ".skipped.json"))
        skipped = [x["id"] for x in json.load(open(sk, encoding="utf-8"))] if sk.exists() else []
        problems = check_city_part(rows, chunk, skipped)
        for i, msg in problems:
            print(f"  {i}: {msg}")
        print(f"검사: 지자체 {len(rows)}곳(묶음 {len(chunk)}곳, 건너뜀 {len(skipped)}곳), 문제 {len(problems)}건")
        sys.exit(1 if problems else 0)
    if a.cmd == "merge":
        cp = pathlib.Path(a.content)
        content = read_jsonl(cp) if cp.exists() else []
        parts = [(f.name, read_jsonl(f)) for f in sorted(pathlib.Path(a.parts).glob("*.jsonl"))]
        merged, added = merge_parts(content, parts)
        with open(cp, "w", encoding="utf-8") as f:
            for r in merged:
                f.write(json.dumps(r, ensure_ascii=False) + "\n")
        print(f"부분 파일 {len(parts)}개에서 {added}곳을 붙였다. 내용 파일 {len(merged)}곳 → {cp}"); return
    rows = read_jsonl(a.content) if pathlib.Path(a.content).exists() else []
    places = json.load(gzip.open(a.tier1, "rt", encoding="utf-8"))
    named = set()
    if pathlib.Path(a.boost).exists():
        boost = json.load(open(a.boost, encoding="utf-8"))
        have = {p["id"] for p in places}
        places = places + [p for p in boost.get("add") or [] if p.get("id") not in have]
        named |= {i for i, v in (boost.get("items") or {}).items() if v.get("ko")}
    if pathlib.Path(a.index).exists():
        named |= set((json.load(open(a.index, encoding="utf-8")).get("names") or {}))
    city_recs = json.load(gzip.open(a.cities, "rt", encoding="utf-8")) if pathlib.Path(a.cities).exists() else []
    communities = {c["id"]: (c.get("region") or {}).get("community") for c in city_recs} if city_recs else None
    city_rows = read_jsonl(a.city_content) if pathlib.Path(a.city_content).exists() else []
    out, report = export(rows, places, named, load_terms(a.terms), communities, city_rows, city_recs)
    pathlib.Path(a.out).write_text(dumps(out), encoding="utf-8")
    print(json.dumps({k: v for k, v in report.items()}, ensure_ascii=False))
    print(f"이름 {report['names']}건, 한 줄 {report['lines']}건, 지자체 이름 {report['cities']['names']}건 → {a.out}")
    sys.exit(1 if problems_in(report) else 0)


if __name__ == "__main__":
    main()
