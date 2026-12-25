"""E1 다른 표기 표(E1 4절 24항, D-137) 테스트. 고정 입력은 기준 데이터(2026-12-25)의 여행지와 장소에서 필요한 칸만 옮겼다."""
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from pipeline.e1 import alias  # noqa: E402

CITIES = [
    {"id": "Q8717", "n": {"local": "Sevilla", "en": "Seville", "ko": "세비야", "ca": None}},
    {"id": "Q52631", "n": {"local": "Eivissa", "es": "Ibiza", "ko": "이비사섬"}},
    {"id": "Q8757", "n": {"local": "La Coruña", "en": "A Coruña", "ko": "라코루냐"}},
    {"id": "Q5836", "n": {"local": "Toledo", "ko": "톨레도"}},
]
PLACES = [
    {"id": "Q47476", "city": "Q8810", "n": {"local": "Alhambra", "ko": "알람브라", "ko_src": "osm"}},
    {"id": "Q1143722", "city": "Q6839", "n": {"local": "Teatro-Museo Dalí", "ko_src": None}},
    {"id": "Q48435", "city": "Q1492", "n": {"local": "Templo Expiatorio de la Sagrada Familia", "ko": "사그라다 파밀리아"}},
]


def row(kind, rid, name, alt, date="2026-12-25"):
    return {"kind": kind, "id": rid, "name": name, "alt": alt, "why": "흔한 다른 표기", "date": date}


def test_key_ignores_case_accents_and_spaces():
    assert alias.key("Teatro-Museo  DALÍ") == "teatro-museodali" and alias.key(" 사그라다 파밀리아 ") == "사그라다파밀리아"
    assert alias.key("세비아") != alias.key("세비야") and alias.key(None) == ""
    assert alias.names_of({"n": {"ko": "알람브라", "ko_src": "osm", "ca": None, "local": "Alhambra"}}) == ["알람브라", "Alhambra"]


def test_export_groups_by_kind_sorted_and_deterministic():
    rows = [row("place", "Q47476", "알람브라", ["알함브라", "알함브라 궁전"]), row("city", "Q8717", "세비야", ["세비아", "세빌리아"], "2026-12-24"),
            row("city", "Q52631", "이비사섬", ["이비자"]), row("place", "Q1143722", "teatro-museo dali", ["달리 미술관"])]
    obj, report = alias.export(rows, PLACES, CITIES)
    assert obj == {"format": "trip01-alias", "version": 1, "generated": "2026-12-25",
                   "cities": {"Q52631": ["이비자"], "Q8717": ["세비아", "세빌리아"]}, "places": {"Q1143722": ["달리 미술관"], "Q47476": ["알함브라", "알함브라 궁전"]}}
    assert list(obj["cities"]) == ["Q52631", "Q8717"] and report["out"] == 4 and report["alts"] == 6
    assert all(not report[k] for k in ("invalid", "duplicate", "missing", "mismatch", "short", "same", "clash"))
    assert alias.dumps(obj) == alias.dumps(alias.export(list(reversed(rows)), PLACES, CITIES)[0])  # 줄의 차례가 달라도 같은 바이트
    assert json.loads(alias.dumps(obj)) == obj and alias.dumps(obj).endswith("\n")


def test_export_reports_and_skips_bad_rows_and_alts():
    rows = [row("city", "Q8717", "세비야", ["세비아"]), row("city", "Q8717", "세비야", ["세빌"]),            # 두 번 나온 대상
            row("city", "Qnone", "없는 곳", ["어디"]),                                                      # 입력 자료에 없는 ID
            row("city", "Q5836", "세비야", ["똘레도"]),                                                     # 이름이 대상과 다름(ID를 잘못 적음)
            row("place", "Q48435", "사그라다 파밀리아", ["사그라다파밀리아", "성가족 성당", "성", "성가족성당"]),  # 이미 있는 이름(띄어쓰기만 다름), 한 글자, 같은 표기 두 번
            row("city", "Q8757", "라코루냐", ["톨레도", "아코루냐", "a coruna"]),                             # 다른 대상의 이름, 대상에 이미 있는 영어 이름
            {"kind": "town", "id": "Q1", "name": "x", "alt": ["가나"], "why": "x", "date": "2026-12-25"},     # 모르는 종류
            {"kind": "city", "id": "Q52631", "name": "이비사섬", "alt": [], "why": "", "date": "25-12-2026"}]  # 표기·까닭 없음, 날짜 꼴
    obj, report = alias.export(rows, PLACES, CITIES)
    assert obj["cities"] == {"Q8717": ["세비아"], "Q8757": ["아코루냐"]} and obj["places"] == {"Q48435": ["성가족 성당"]}
    assert report["duplicate"] == ["Q8717"] and report["missing"] == ["Qnone"] and report["mismatch"] == [{"id": "Q5836", "name": "세비야"}]
    assert report["short"] == [{"id": "Q48435", "alt": "성"}]
    assert report["same"] == [{"id": "Q48435", "alt": "사그라다파밀리아"}, {"id": "Q48435", "alt": "성가족성당"}, {"id": "Q8757", "alt": "a coruna"}]
    assert report["clash"] == [{"id": "Q8757", "alt": "톨레도", "with": ["Q5836"]}]
    assert [x["id"] for x in report["invalid"]] == ["Q1", "Q52631"] and len(report["invalid"][1]["problems"]) == 3
    assert alias.export([], PLACES, CITIES)[0] == {"format": "trip01-alias", "version": 1, "generated": None, "cities": {}, "places": {}}


def test_repo_table_exports_clean():
    """저장소의 표가 저장소의 자료에서 걸리는 것 없이 나오고, 내보낸 파일과 같다."""
    import gzip
    table = json.loads((ROOT / "pipeline" / "e1" / "alias.json").read_text(encoding="utf-8"))
    with gzip.open(ROOT / "data" / "places_tier1.json.gz", "rt", encoding="utf-8") as fh:
        places = json.load(fh)
    with gzip.open(ROOT / "data" / "cities.json.gz", "rt", encoding="utf-8") as fh:
        cities = json.load(fh)
    obj, report = alias.export(table["rows"], places, cities)
    assert all(not report[k] for k in ("invalid", "duplicate", "missing", "mismatch", "short", "same", "clash")), report
    assert alias.dumps(obj) == (ROOT / "data" / "alias.json").read_text(encoding="utf-8")
