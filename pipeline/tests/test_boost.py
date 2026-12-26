"""E1 추천 보강 표(E1 4절 22항, D-124) 테스트. 고정 입력은 검수한 줄에서 뽑은 둘(마드리드 그란 비아, 산세바스티안 라 콘차 해변)이다."""
import gzip
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from pipeline.e1 import boost  # noqa: E402

GRANVIA = {"id": "osm:n11092212205", "wd": "Q1324163", "sl": 28, "pv": {"en": 300, "es": 100, "ko": 5}, "why": "항목의 좌표가 175m 거리", "basis": "자료", "date": "2026-12-24", "name": "그란 비아"}
CONCHA = {"id": "osm:w22779812", "wd": "Q2720154", "sl": 26, "pv": {"en": 0, "es": 0, "ko": 0}, "why": "항목의 좌표가 192m 거리", "basis": "자료", "date": "2026-12-23", "name": "라 콘차 해변", "ko": "라콘차 해변", "tier2": "Q10313"}
TIER1 = {"osm:n11092212205", "Q47476"}
CONCHA_REC = {"id": "osm:w22779812", "n": {"es": "Playa de La Concha"}, "cat": ["beach"], "pop": {"sl": 0, "pv": None, "en_share": None}, "tier": 2, "city": "Q10313"}
TIER2 = {"Q10313": {"osm:w22779812": CONCHA_REC}}


def tier2_of(city):
    return TIER2.get(city)


def test_validate_accepts_full_row_and_names_each_problem():
    assert boost.validate(GRANVIA) == [] and boost.validate(CONCHA) == []
    assert boost.validate({**GRANVIA, "id": ""}) == ["id 없음"]
    assert boost.validate({**GRANVIA, "wd": "osm:1"}) == ["Wikidata 항목(wd)이 없거나 Q로 시작하는 ID가 아님"]
    assert boost.validate({**GRANVIA, "sl": 0}) == ["사이트링크 수(sl)가 1 이상의 정수가 아님"]
    assert boost.validate({**GRANVIA, "sl": True}) == ["사이트링크 수(sl)가 1 이상의 정수가 아님"]
    assert boost.validate({**GRANVIA, "pv": {"en": 1, "es": 2}}) == ["조회수(pv)가 en, es, ko의 0 이상 정수가 아님"]
    assert boost.validate({**GRANVIA, "pv": {"en": 1, "es": -2, "ko": 0}}) == ["조회수(pv)가 en, es, ko의 0 이상 정수가 아님"]
    assert boost.validate({**GRANVIA, "pv": None}) == ["조회수(pv)가 en, es, ko의 0 이상 정수가 아님"]
    assert boost.validate({**GRANVIA, "why": "  "}) == ["근거(why) 없음"]
    assert boost.validate({**GRANVIA, "basis": "사실"}) == ["모르는 근거의 종류: 사실"]
    assert boost.validate({**GRANVIA, "date": "2026-12"}) == ["날짜(date)가 없거나 YYYY-MM-DD가 아님"]
    assert boost.validate({**GRANVIA, "ko": " "}) == ["한국어 라벨(ko)이 비어 있음"]
    assert len(boost.validate({})) == 7


def test_pop_has_the_same_shape_as_the_place_file():
    assert boost.pop_of(GRANVIA) == {"sl": 28, "pv": {"en": 300, "es": 100, "ko": 5}, "en_share": 0.75}
    assert boost.pop_of(CONCHA) == {"sl": 26, "pv": {"en": 0, "es": 0, "ko": 0}, "en_share": None}  # 조회수가 없으면 몫을 내지 않는다(통합 생성과 같다)


def test_export_lists_items_in_order_and_copies_tier2_records():
    obj, rep = boost.export([CONCHA, GRANVIA], TIER1, tier2_of)
    assert list(obj["items"]) == ["osm:n11092212205", "osm:w22779812"]  # ID 순
    assert obj["items"]["osm:n11092212205"] == {"wd": "Q1324163", "pop": {"sl": 28, "pv": {"en": 300, "es": 100, "ko": 5}, "en_share": 0.75}}
    assert obj["items"]["osm:w22779812"]["ko"] == "라콘차 해변"
    assert obj["add"] == [{**CONCHA_REC, "tier": 1}]  # 레코드는 그대로이고 등급만 1이다. 관심도는 items에만 둔다
    assert obj["format"] == "trip01-boost" and obj["generated"] == "2026-12-24"  # 날짜는 가장 늦은 날
    assert rep == {"rows": 2, "out": 2, "added": 1, "invalid": [], "duplicate": [], "duplicate_wd": [], "unknown": [], "conflict": [], "already_tier1": [], "low": []}
    assert not boost.problems_in(rep)


def test_export_skips_rows_that_do_not_hold():
    rows = [GRANVIA, {**GRANVIA, "why": "다른 근거"}, {**CONCHA, "why": ""}, {**GRANVIA, "id": "Q999", "wd": "Q5"}, {**GRANVIA, "id": "osm:x", "wd": "Q1324163"}]
    obj, rep = boost.export(rows, TIER1, tier2_of)
    assert list(obj["items"]) == ["osm:n11092212205"] and obj["add"] == []
    assert rep["duplicate"] == ["osm:n11092212205"] and rep["unknown"] == ["Q999"] and rep["duplicate_wd"] == ["osm:x"]
    assert rep["invalid"] == [{"id": "osm:w22779812", "problems": ["근거(why) 없음"]}]
    assert rep["out"] == 1 and rep["rows"] == 5 and boost.problems_in(rep)


def test_export_refuses_a_row_whose_item_is_already_a_place():
    obj, rep = boost.export([{**GRANVIA, "wd": "Q47476"}], TIER1, tier2_of)  # 그 항목의 장소가 이미 따로 있으면 같은 곳이 둘이 된다
    assert obj["items"] == {} and rep["conflict"] == ["osm:n11092212205"]
    obj, rep = boost.export([{**GRANVIA, "id": "Q47476", "wd": "Q47476"}], TIER1, tier2_of)  # 자기 자신을 가리키는 줄은 받는다
    assert list(obj["items"]) == ["Q47476"] and rep["conflict"] == []


def test_export_checks_tier2_rows():
    obj, rep = boost.export([{**CONCHA, "tier2": "Q1"}], TIER1, tier2_of)  # 도시 파일이 없다
    assert rep["unknown"] == ["osm:w22779812"] and obj["items"] == {} and obj["add"] == []
    obj, rep = boost.export([{**CONCHA, "id": "osm:nope"}], TIER1, tier2_of)  # 도시 파일에 그 ID가 없다
    assert rep["unknown"] == ["osm:nope"]
    obj, rep = boost.export([{**GRANVIA, "tier2": "Q10313"}], TIER1, tier2_of)  # 이미 1등급인 ID
    assert rep["already_tier1"] == ["osm:n11092212205"] and obj["items"] == {}
    obj, rep = boost.export([CONCHA], TIER1, tier2_of, min_sitelinks=30)  # 사이트링크가 1등급 기준에 못 미친다
    assert rep["low"] == ["osm:w22779812"] and obj["items"] == {} and obj["add"] == []
    obj, rep = boost.export([{**CONCHA, "tier2": None}], TIER1, tier2_of)  # tier2가 없으면 1등급에서 찾는다
    assert rep["unknown"] == ["osm:w22779812"]


def test_export_of_empty_table_has_no_items_and_no_date():
    obj, rep = boost.export([], TIER1, tier2_of)
    assert obj == {"format": "trip01-boost", "version": 1, "generated": None, "items": {}, "add": []}
    assert rep["out"] == 0 and not boost.problems_in(rep)


def test_export_does_not_change_input_and_is_deterministic():
    rows = [dict(CONCHA), dict(GRANVIA)]
    before = json.dumps(rows, ensure_ascii=False)
    rec_before = json.dumps(TIER2, ensure_ascii=False)
    a, _ = boost.export(rows, TIER1, tier2_of)
    b, _ = boost.export(list(reversed(rows)), TIER1, tier2_of)
    assert json.dumps(rows, ensure_ascii=False) == before and json.dumps(TIER2, ensure_ascii=False) == rec_before
    assert boost.dumps(a) == boost.dumps(b) and boost.dumps(a).endswith("\n")
    a["add"][0]["n"]["es"] = "바꿈"  # 내보낸 레코드를 고쳐도 원본은 그대로다
    assert CONCHA_REC["n"]["es"] == "Playa de La Concha"


def test_repo_table_exports_to_the_committed_file():
    """저장소의 표를 내보내면 저장소의 data/boost.json과 같은 바이트가 나오고, 걸린 줄이 없다."""
    table = json.loads((ROOT / "pipeline" / "e1" / "boost.json").read_text(encoding="utf-8"))
    with gzip.open(ROOT / "data" / "places_tier1.json.gz", "rt", encoding="utf-8") as fh:
        tier1 = {p["id"]: p for p in json.load(fh)}

    def repo_tier2(city):
        path = ROOT / "data" / "places_tier2" / f"{city}.json.gz"
        if not path.exists():
            return None
        with gzip.open(path, "rt", encoding="utf-8") as fh:
            return {p["id"]: p for p in json.load(fh)}

    obj, rep = boost.export(table["rows"], set(tier1), repo_tier2, tier1.get)
    assert not boost.problems_in(rep), rep
    assert boost.dumps(obj) == (ROOT / "data" / "boost.json").read_text(encoding="utf-8")
    assert all(p["tier"] == 1 and p["id"] in obj["items"] for p in obj["add"])


NEW = {"id": "Q849711", "wd": "Q849711", "sl": 44, "pv": {"en": 10, "es": 10, "ko": 0}, "why": "장소 파일에 없음", "basis": "자료", "date": "2026-12-26", "name": "알무데나 대성당", "ko": "알무데나 대성당",
       "new": {"n": {"local": "Catedral de la Almudena"}, "lat": 40.415556, "lon": -3.714444, "cat": ["religious"], "city": "Q2807", "hours_of": "Q107611898"}}


def test_new_place_row():
    """어느 파일에도 없는 곳(D-158): 새 레코드를 더하고 영업시간은 여행 안내가 잘못 붙은 곳에서 복사한다"""
    donor = {"id": "Q107611898", "hrs": "Daily 09:00-20:30", "hrs_src": "wikivoyage", "price": None}
    obj, rep = boost.export([NEW], {"Q107611898"}, lambda c: None, {"Q107611898": donor}.get)
    p = obj["add"][0]
    assert (p["id"], p["tier"], p["city"], p["hrs"], p["n"]["local"]) == ("Q849711", 1, "Q2807", "Daily 09:00-20:30", "Catedral de la Almudena")
    assert obj["items"]["Q849711"]["pop"]["sl"] == 44 and rep["added"] == 1 and not boost.problems_in(rep)
    assert boost.export([NEW], {"Q849711", "Q107611898"}, lambda c: None)[1]["already_tier1"] == ["Q849711"]
    assert boost.validate({**NEW, "new": {**NEW["new"], "cat": ["모름"]}}) and boost.validate({**NEW, "id": "Q1"})
