"""E1 지역 이름 표(E1 4절 23항, D-130) 테스트. 고정 입력은 기준 데이터(2026-12-25)의 코스타 브라바·피코스 데 에우로파 쪽 지자체와 장소에서 필요한 칸만 옮긴 것이다."""
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from pipeline.e1 import areas  # noqa: E402

BRAVA = {"id": "costa-brava", "ko": "코스타 브라바", "names": ["Costa Brava"], "match": "Costa Brava", "why": "사례 3건", "date": "2026-12-25"}
PICOS = {"id": "picos-de-europa", "ko": "피코스 데 에우로파", "names": ["Picos de Europa", "Picos"], "match": "Picos de Europa", "why": "사례 2건", "date": "2026-12-24"}
CITIES = [
    {"id": "Q11296", "n": {"local": "Colera"}, "wv": {"lead": "Colera is a small coastal village on the northern Costa Brava, in the comarca of Alt Empordà."}},
    {"id": "Q11811", "n": {"local": "Puerto de la Selva"}, "wv": {"lead": None}},
    {"id": "Q13006", "n": {"local": "Tosa de Mar"}, "wv": {"lead": "Tossa de Mar is a town of 5,600 people (2018) in the Costa Brava region of Catalonia."}},
    {"id": "Q15967", "n": {"local": "Santa Susanna"}, "wv": {"lead": "Santa Susanna is a town of 3,300 people (2018) on the Costa Maresme in Catalonia. The beaches, bays and facilities of the Costa Brava are nearby."}},
    {"id": "Q7038", "n": {"local": "Gerona"}, "wv": {"lead": "Girona is a city in Catalonia."}},
    {"id": "Q1635220", "n": {"local": "Posada de Valdeón"}, "wv": {}},
    {"id": "Q58343", "n": {"local": "Cabrales"}},
]
PLACES = [
    {"id": "Q1", "city": "Q11811", "n": {"local": "Old bridge"}, "desc": [{"src": "wikidata", "lang": "es", "text": "puente de El Port de la Selva, Costa Brava, Cataluña, España"}]},
    {"id": "Q2", "city": "Q11811", "n": {"local": "Far"}, "desc": [{"src": "wikidata", "lang": "en", "text": "lighthouse in COSTA BRAVA"}]},
    {"id": "Q3", "city": "Q7038", "n": {"local": "ibis Girona Costa Brava"}, "desc": []},  # 이름에만 든 곳은 세지 않는다
    {"id": "Q4", "city": "Q7038", "n": {"local": "Hotel"}, "desc": [{"src": "wikivoyage", "lang": "en", "text": "A hotel near the Costa Brava."}]},  # Wikidata 설명이 아니면 세지 않는다
    {"id": "Q5", "city": "Q1635220", "n": {"local": "Torre de las Llastrias"}, "desc": [{"src": "wikidata", "lang": "es", "text": "montaña en los Picos de Európa"}]},  # 강세 부호는 가리지 않는다
    {"id": "Q6", "city": "Q58343", "n": {"local": "Puente de la Jaya"}, "desc": [{"src": "wikidata", "lang": "es", "text": "Puente sobre el río Cares en las Picos de Europa, Asturias, España"}]},
    {"id": "Q7", "city": "Qnone", "n": {"local": "x"}, "desc": [{"src": "wikidata", "lang": "es", "text": "playa de la Costa Brava"}]},  # 지자체 파일에 없는 곳의 장소
]


def test_norm_and_first_sentence():
    assert areas.norm("Picos de Európa") == "picos de europa" and areas.norm(None) == ""
    assert areas.first_sentence("A is in B. C is near.") == "A is in B." and areas.first_sentence("끝이 없는 글") == "끝이 없는 글" and areas.first_sentence(None) == ""
    assert areas.first_sentence("A town of 5,600 people (2018) in X.") == "A town of 5,600 people (2018) in X."  # 수의 쉼표와 괄호에서 끊지 않는다


def test_validate_names_each_problem():
    assert areas.validate(BRAVA) == [] and areas.validate(PICOS) == []
    assert areas.validate({**BRAVA, "id": "Costa Brava"}) == ["id가 없거나 영문 소문자·숫자·붙임표가 아님"]
    assert areas.validate({**BRAVA, "ko": "Costa Brava"}) == ["한국어 이름(ko) 없음"]
    assert areas.validate({**BRAVA, "names": []}) == ["원어 이름(names) 없음"]
    assert areas.validate({**BRAVA, "match": "mar"}) == ["찾을 말(match)이 없거나 5자 미만"]
    assert areas.validate({**BRAVA, "why": ""}) == ["넣은 까닭(why) 없음"]
    assert areas.validate({**BRAVA, "date": "12-25"}) == ["날짜(date)가 없거나 YYYY-MM-DD가 아님"]
    assert len(areas.validate({})) == 6


def test_members_come_from_place_descriptions_and_the_first_sentence_of_the_guide():
    found = areas.members("Costa Brava", PLACES, CITIES)
    assert found == {"Q11811": {"places": 2, "guide": False}, "Q11296": {"places": 0, "guide": True}, "Q13006": {"places": 0, "guide": True}}
    assert "Q15967" not in found  # 둘째 문장의 "가까이에 있다"는 세지 않는다
    assert "Q7038" not in found  # 호텔 이름과 Wikivoyage 장소 글은 근거가 아니다
    assert areas.members("Picos de Europa", PLACES, CITIES) == {"Q1635220": {"places": 1, "guide": False}, "Q58343": {"places": 1, "guide": False}}


def test_export_orders_items_and_cities_and_reports_what_it_leaves_out():
    obj, rep = areas.export([PICOS, BRAVA], PLACES, CITIES)
    assert obj == {"format": "trip01-areas", "version": 1, "generated": "2026-12-25", "items": [
        {"id": "costa-brava", "n": {"ko": "코스타 브라바", "local": "Costa Brava"}, "alt": [], "cities": ["Q11296", "Q11811", "Q13006"]},
        {"id": "picos-de-europa", "n": {"ko": "피코스 데 에우로파", "local": "Picos de Europa"}, "alt": ["Picos"], "cities": ["Q1635220", "Q58343"]}]}
    assert rep["rows"] == 2 and rep["out"] == 2 and rep["invalid"] == [] and rep["duplicate"] == [] and rep["empty"] == []
    assert rep["basis"]["costa-brava"]["Q11811"] == {"places": 2, "guide": False}
    assert areas.dumps(areas.export([BRAVA, PICOS], list(reversed(PLACES)), list(reversed(CITIES)))[0]) == areas.dumps(obj)  # 입력의 순서가 달라도 같은 바이트
    # 검사에 걸린 줄, 두 번 나온 ID, 지자체를 찾지 못한 지역은 내보내지 않는다
    nowhere = {**BRAVA, "id": "costa-nada", "match": "Costa Nada"}
    obj, rep = areas.export([BRAVA, BRAVA, {**PICOS, "ko": ""}, nowhere], PLACES, CITIES)
    assert [i["id"] for i in obj["items"]] == ["costa-brava"] and rep["duplicate"] == ["costa-brava"] and rep["empty"] == ["costa-nada"] and rep["invalid"][0]["id"] == "picos-de-europa"
    assert areas.export([], PLACES, CITIES)[0] == {"format": "trip01-areas", "version": 1, "generated": None, "items": []}


def test_table_exports_cleanly_and_matches_the_data_file():
    """저장소의 표를 내보내면 걸리는 줄이 없고 data/areas.json과 같은 바이트다(파이프라인의 재현성)."""
    import gzip
    table = json.loads((ROOT / "pipeline" / "e1" / "areas.json").read_text(encoding="utf-8"))
    places = json.load(gzip.open(ROOT / "data" / "places_tier1.json.gz", "rt", encoding="utf-8"))
    cities = json.load(gzip.open(ROOT / "data" / "cities.json.gz", "rt", encoding="utf-8"))
    obj, rep = areas.export(table["rows"], places, cities)
    assert rep["invalid"] == [] and rep["duplicate"] == [] and rep["empty"] == [] and rep["out"] == len(table["rows"]) > 0
    assert areas.dumps(obj) == (ROOT / "data" / "areas.json").read_text(encoding="utf-8")
