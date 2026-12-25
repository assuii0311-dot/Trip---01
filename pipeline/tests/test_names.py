"""E5 이름과 한 줄(E5 4절 14항, D-126) 테스트. 고정 입력은 2026-12-25에 만든 내용 파일의 세 줄과 그 장소 레코드(data/places_tier1.json.gz)에서 필요한 칸만 옮긴 것이다."""
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from pipeline.e5 import names, terms as T  # noqa: E402

NAVAZO = {"id": "Q43148439", "name_ko": "토로스 델 프라도 델 나바소 바위그늘", "line_ko": "토로스 델 프라도 델 나바소 바위그늘은 알바라신에 있는 스페인 문화재이자 유네스코 세계유산이다.",
          "src_name": "Abrigo de los Toros del Prado del Navazo", "src_lang": "en", "src_text": "cultural property in Albarracín, Spain", "generated": "2026-12-25"}
SANTIAGO = {"id": "Q59211008", "name_ko": "알바라신 산티아고 성당", "line_ko": None, "src_name": "iglesia de Santiago (Albarracín)", "src_lang": None, "src_text": None, "generated": "2026-12-25"}
ANAGA = {"id": "Q23988942", "name_ko": "아나가산맥", "line_ko": "아나가산맥은 테네리페섬에 있다.", "src_name": "Montañas de Anaga", "src_lang": "es", "src_text": "montaña de España", "generated": "2026-12-24"}
P_NAVAZO = {"id": "Q43148439", "n": {"local": "Abrigo de los Toros del Prado del Navazo", "ko_src": None}, "city": "Q695488",
            "desc": [{"src": "wikidata", "lang": "es", "text": "bien de interés cultural", "lic": "CC0"}, {"src": "wikidata", "lang": "en", "text": "cultural property in Albarracín, Spain", "lic": "CC0"}]}
P_SANTIAGO = {"id": "Q59211008", "n": {"local": "iglesia de Santiago (Albarracín)", "ko_src": None}, "city": "Q695488", "desc": []}
P_ANAGA = {"id": "Q23988942", "n": {"local": "Montañas de Anaga", "ko_src": None}, "city": "Q14328",
           "desc": [{"src": "wikidata", "lang": "es", "text": "montaña de España", "lic": "CC0"}, {"src": "wikidata", "lang": "en", "text": "mountain in Spain", "lic": "CC0"}]}
PLACES = [P_NAVAZO, P_SANTIAGO, P_ANAGA]


def test_validate_accepts_the_three_rows_and_names_each_problem():
    assert names.validate(NAVAZO) == [] and names.validate(SANTIAGO) == [] and names.validate(ANAGA) == []
    assert names.validate("x") == ["줄이 객체가 아님"]
    assert names.validate({**SANTIAGO, "name_ko": ""}) == ["한글 이름 없음"]
    assert names.validate({**SANTIAGO, "name_ko": "Iglesia de Santiago"}) == ["이름에 한글이 없음"]
    assert names.validate({**SANTIAGO, "name_ko": "산티아고 성당 (Santiago)"}) == ["이름에 괄호(원어 병기 금지)"]
    assert names.validate({**SANTIAGO, "name_ko": "가" * 61}) == ["이름 61자(60자 초과)"]
    assert names.validate({**SANTIAGO, "name_ko": "산티아고  성당"}) == ["이름의 앞뒤나 사이에 남는 공백"]
    assert names.validate({**SANTIAGO, "src_name": ""}) == ["src_name(원어 이름) 없음"]
    assert names.validate({**SANTIAGO, "generated": "오늘"}) == ["generated(날짜) 없음"]
    # 한 줄이 없으면 출처 칸도 비어 있어야 한다
    assert names.validate({**SANTIAGO, "src_lang": "en", "src_text": "church"}) == ["한 줄이 없는데 src_lang·src_text가 있음"]
    # 한 줄: 출처, 길이, 평서문, 한 문장, 이름으로 시작, 금지어
    assert names.validate({**ANAGA, "src_lang": "ko"}) == ["한 줄의 출처(src_lang, src_text) 없음"]
    assert names.validate({**ANAGA, "line_ko": "아나가산맥은 테네리페섬에 있음"}) == ["한 줄이 평서문으로 끝나지 않음"]
    assert names.validate({**ANAGA, "line_ko": "아나가산맥은 산이다. 테네리페섬에 있다."}) == ["한 줄이 두 문장 이상"]
    assert names.validate({**ANAGA, "line_ko": "테네리페섬에 있는 산이다."}) == ["한 줄이 이름(아나가산맥)으로 시작하지 않음"]
    assert names.validate({**ANAGA, "line_ko": "아나가산맥은 " + "가" * 111 + "다."}) == []  # 120자까지는 된다
    assert names.validate({**ANAGA, "line_ko": "아나가산맥은 " + "가" * 112 + "다."}) == ["한 줄 121자(120자 초과)"]
    assert any(m.startswith("금지어") for m in names.validate({**ANAGA, "line_ko": "아나가산맥은 테네리페섬에 있는 아름다운 산이다."}))


def test_export_writes_names_and_lines_sorted_and_is_deterministic():
    obj, rep = names.export([NAVAZO, SANTIAGO, ANAGA], PLACES)
    assert obj["format"] == "trip01-e5-names" and obj["version"] == 1 and obj["license"] == "CC0 1.0"
    assert obj["generated"] == "2026-12-25"  # 내보낸 줄의 날짜 가운데 가장 늦은 날
    assert list(obj["names"]) == ["Q23988942", "Q43148439", "Q59211008"]  # ID 순(글자 순)
    assert obj["names"]["Q59211008"] == "알바라신 산티아고 성당" and "Q59211008" not in obj["lines"]  # 한 줄이 없는 곳은 이름만
    assert obj["lines"] == {"Q23988942": "아나가산맥은 테네리페섬에 있다.", "Q43148439": NAVAZO["line_ko"]}
    assert rep["names"] == 3 and rep["lines"] == 2 and not names.problems_in(rep)
    again, _ = names.export([ANAGA, SANTIAGO, NAVAZO], list(reversed(PLACES)))
    assert names.dumps(again) == names.dumps(obj)  # 줄과 장소의 순서가 달라도 같은 바이트
    empty, rep0 = names.export([], PLACES)
    assert empty["generated"] is None and empty["names"] == {} and empty["lines"] == {} and not names.problems_in(rep0)


def test_export_leaves_out_and_reports_bad_rows():
    bad = {**SANTIAGO, "name_ko": "Santiago"}
    ghost = {**SANTIAGO, "id": "Q0"}
    obj, rep = names.export([NAVAZO, NAVAZO, bad, ghost], PLACES)
    assert list(obj["names"]) == ["Q43148439"]
    assert rep["duplicate"] == ["Q43148439"] and rep["unknown"] == ["Q0"] and rep["invalid"] == {"Q59211008": ["이름에 한글이 없음"]}
    assert names.problems_in(rep)
    # 이미 한국어 이름이 있는 곳(기준 데이터, 다른 표)은 내보내지 않는다. 문제로 치지 않는다
    with_ko = [{**P_NAVAZO, "n": {**P_NAVAZO["n"], "ko": "나바소 바위그늘"}}, P_SANTIAGO, P_ANAGA]
    obj, rep = names.export([NAVAZO, SANTIAGO, ANAGA], with_ko, named={"Q59211008"})
    assert list(obj["names"]) == ["Q23988942"] and sorted(rep["named"]) == ["Q43148439", "Q59211008"] and not names.problems_in(rep)
    # 원어 이름이 만들 때와 달라지면 내보내지 않고 문제로 알린다
    obj, rep = names.export([SANTIAGO], [{**P_SANTIAGO, "n": {"local": "Iglesia de Santiago", "ko_src": None}}])
    assert obj["names"] == {} and rep["stale_name"] == ["Q59211008"] and names.problems_in(rep)
    # Wikidata 설명이 만들 때와 달라지면 이름만 내보내고 한 줄은 뺀다. 문제로 치지 않는다
    obj, rep = names.export([ANAGA], [{**P_ANAGA, "desc": [{"src": "wikidata", "lang": "es", "text": "macizo montañoso de Tenerife", "lic": "CC0"}]}])
    assert obj["names"] == {"Q23988942": "아나가산맥"} and obj["lines"] == {} and rep["stale_line"] == ["Q23988942"] and not names.problems_in(rep)


def test_export_reports_spellings_that_differ_from_the_term_dictionary():
    """표기 사전(E5 4절 13항)과 다른 표기가 남은 줄은 내보내되 보고에 적는다. 사전은 저장소의 것을 읽는다."""
    terms = names.load_terms(ROOT / "pipeline" / "e5" / "content" / "terms_ko.json")
    assert terms is not None
    obj, rep = names.export([NAVAZO, SANTIAGO, ANAGA], PLACES, terms=terms, communities={})
    assert rep["terms"] == {} and len(obj["names"]) == 3
    assert names.as_record(ANAGA) == {"id": "Q23988942", "name_ko": "아나가산맥", "summary_ko": "아나가산맥은 테네리페섬에 있다.", "detail_ko": ""}
    assert names.as_record(SANTIAGO)["summary_ko"] == ""
    assert isinstance(T.violations(names.as_record(ANAGA), terms, {"city": "Q14328", "community": None}), list)


CHUNK = [
    {"id": "Q43148439", "names": {"local": "Abrigo de los Toros del Prado del Navazo"}, "city": "알바라신", "heritage": ["bic", "unesco"],
     "wikidata": [{"lang": "es", "text": "bien de interés cultural"}, {"lang": "en", "text": "cultural property in Albarracín, Spain"}], "need_line": True},
    {"id": "Q59211008", "names": {"local": "iglesia de Santiago (Albarracín)"}, "city": "알바라신", "heritage": ["bic"], "wikidata": [], "need_line": False},
    {"id": "Q23988942", "names": {"local": "Montañas de Anaga"}, "city": "테네리페섬", "heritage": [], "wikidata": [{"lang": "es", "text": "montaña de España"}, {"lang": "en", "text": "mountain in Spain"}], "need_line": True},
]


def test_check_part_passes_a_good_part_and_names_each_problem():
    assert names.check_part([NAVAZO, SANTIAGO, ANAGA], CHUNK) == ([], [])
    # 묶음에 없는 장소, 두 번 나온 장소, 결과가 없는 장소
    problems, _ = names.check_part([NAVAZO, NAVAZO, {**SANTIAGO, "id": "Q0"}], CHUNK)
    assert ("Q43148439", "같은 장소가 두 번 나옴") in problems and ("Q0", "묶음에 없는 장소") in problems
    assert ("Q59211008", "결과가 없음(만들거나 skipped에 사유를 적어야 함)") in problems and ("Q23988942", "결과가 없음(만들거나 skipped에 사유를 적어야 함)") in problems
    # 건너뛴 곳은 결과가 없어도 된다
    assert names.check_part([NAVAZO, ANAGA], CHUNK, skipped=["Q59211008"]) == ([], [])
    # 원어 이름과 설명은 묶음의 것을 글자 그대로 적어야 한다
    problems, _ = names.check_part([{**NAVAZO, "src_name": "Abrigo de los Toros"}, SANTIAGO, {**ANAGA, "src_text": "montaña"}], CHUNK)
    assert problems == [("Q43148439", "src_name이 묶음의 names.local과 다름"), ("Q23988942", "src_lang·src_text가 묶음의 wikidata 설명과 다름")]
    # 한 줄을 만들지 않는 곳(need_line이 거짓)에 한 줄을 적으면 문제다
    line = {**SANTIAGO, "line_ko": "알바라신 산티아고 성당은 알바라신에 있는 성당이다.", "src_lang": "en", "src_text": "church"}
    assert names.check_part([NAVAZO, line, ANAGA], CHUNK)[0] == [("Q59211008", "한 줄을 만들지 않는 곳인데 line_ko를 적음(null이어야 함)")]
    # 한 줄 대상인데 만들지 않은 곳은 문제가 아니라 따로 알린다(설명이 장소와 맞지 않으면 만들지 않는다)
    none = {**ANAGA, "line_ko": None, "src_lang": None, "src_text": None}
    assert names.check_part([NAVAZO, SANTIAGO, none], CHUNK) == ([], ["Q23988942"])


def test_merge_parts_appends_new_places_and_keeps_existing_rows():
    edited = {**ANAGA, "name_ko": "아나가 산지"}
    merged, added = names.merge_parts([edited], [("chunk_002.jsonl", [SANTIAGO]), ("chunk_001.jsonl", [NAVAZO, ANAGA])])
    assert added == 2 and [r["id"] for r in merged] == ["Q23988942", "Q43148439", "Q59211008"]  # 부분 파일은 이름순으로 붙인다
    assert merged[0]["name_ko"] == "아나가 산지"  # 이미 있는 장소는 건드리지 않는다
    assert names.merge_parts(merged, [("chunk_001.jsonl", [NAVAZO, ANAGA])]) == (merged, 0)  # 다시 붙여도 같다


def test_content_file_exports_cleanly_and_matches_the_data_file():
    """저장소의 내용 파일을 내보내면 문제가 없고 data/e5/names.json과 같은 바이트다(파이프라인의 재현성)."""
    import gzip
    content = ROOT / "pipeline" / "e5" / "content" / "names_ko.jsonl"
    rows = names.read_jsonl(content)
    places = json.load(gzip.open(ROOT / "data" / "places_tier1.json.gz", "rt", encoding="utf-8"))
    boost = json.load(open(ROOT / "data" / "boost.json", encoding="utf-8"))
    have = {p["id"] for p in places}
    places += [p for p in boost.get("add") or [] if p.get("id") not in have]
    named = {i for i, v in (boost.get("items") or {}).items() if v.get("ko")} | set(json.load(open(ROOT / "data" / "e5" / "index.json", encoding="utf-8")).get("names") or {})
    communities = {c["id"]: (c.get("region") or {}).get("community") for c in json.load(gzip.open(ROOT / "data" / "cities.json.gz", "rt", encoding="utf-8"))}
    city_recs = json.load(gzip.open(ROOT / "data" / "cities.json.gz", "rt", encoding="utf-8"))
    city_content = ROOT / "pipeline" / "e5" / "content" / "city_names_ko.jsonl"
    city_rows = names.read_jsonl(city_content) if city_content.exists() else []
    obj, rep = names.export(rows, places, named, names.load_terms(ROOT / "pipeline" / "e5" / "content" / "terms_ko.json"), communities, city_rows, city_recs)
    assert not names.problems_in(rep), {k: rep[k] for k in ("invalid", "duplicate", "unknown", "stale_name", "terms", "cities")}
    assert rep["names"] == len(obj["names"]) > 0 and rep["stale_line"] == []
    assert rep["cities"]["names"] == len(obj["cities"]) == len(city_rows) and rep["cities"]["named"] == []
    assert names.dumps(obj) == (ROOT / "data" / "e5" / "names.json").read_text(encoding="utf-8")


# 지자체 이름(E5 4절 15항, D-130). 고정 입력: 문서 10의 사례에 나온 지자체 둘과 기준 데이터(2026-12-25)의 그 레코드에서 필요한 칸만 옮긴 것
MONISTROL = {"id": "Q16704", "name_ko": "모니스트롤데몬세라트", "src_name": "Monistrol de Montserrat", "generated": "2026-12-25"}
CANGAS = {"id": "Q225515", "name_ko": "캉가스데오니스", "src_name": "Cangas de Onís", "generated": "2026-12-24"}
C_MONISTROL = {"id": "Q16704", "n": {"local": "Monistrol de Montserrat", "es": "Monistrol de Montserrat", "ko": None}}
C_CANGAS = {"id": "Q225515", "n": {"local": "Cangas de Onís", "ko": None}}
C_CABRALES = {"id": "Q58343", "n": {"local": "Cabrales", "ko": "카브랄레스"}}


def test_validate_city_names_each_problem():
    assert names.validate_city(MONISTROL) == [] and names.validate_city(CANGAS) == []
    assert names.validate_city("x") == ["줄이 객체가 아님"]
    assert names.validate_city({**CANGAS, "id": ""}) == ["id 없음"]
    assert names.validate_city({**CANGAS, "name_ko": " "}) == ["한글 이름 없음"]
    assert names.validate_city({**CANGAS, "name_ko": "Cangas de Onís"}) == ["이름에 한글이 없음", "이름에 로마자가 남음"]
    assert names.validate_city({**CANGAS, "name_ko": "캉가스 de 오니스"}) == ["이름에 로마자가 남음"]
    assert names.validate_city({**CANGAS, "name_ko": "캉가스데오니스(Cangas)"}) == ["이름에 로마자가 남음", "이름에 괄호(원어 병기 금지)"]
    assert names.validate_city({**CANGAS, "name_ko": " 캉가스데오니스"}) == ["이름의 앞뒤나 사이에 남는 공백"]
    assert names.validate_city({**CANGAS, "name_ko": "가" * 41}) == ["이름 41자(40자 초과)"]
    assert names.validate_city({**CANGAS, "name_ko": "오 포리뇨"}) == []  # 사이의 빈칸 하나는 검사가 막지 않는다(굳은 이름)
    assert names.validate_city({**CANGAS, "src_name": None}) == ["src_name(원어 이름) 없음"]
    assert names.validate_city({**CANGAS, "generated": "2026-12"}) == ["generated(날짜) 없음"]


def test_export_puts_city_names_in_id_order_and_reports_rows_it_leaves_out():
    cities = [C_MONISTROL, C_CANGAS, C_CABRALES]
    obj, rep = names.export([NAVAZO], PLACES, city_rows=[CANGAS, MONISTROL], cities=cities)
    assert obj["cities"] == {"Q16704": "모니스트롤데몬세라트", "Q225515": "캉가스데오니스"} and list(obj["cities"]) == ["Q16704", "Q225515"]
    assert list(obj) == ["format", "version", "generated", "license", "names", "lines", "cities"] and obj["generated"] == "2026-12-25"
    assert rep["cities"] == {"rows": 2, "invalid": {}, "duplicate": [], "unknown": [], "named": [], "stale_name": [], "names": 2} and not names.problems_in(rep)
    assert names.dumps(names.export([NAVAZO], PLACES, city_rows=[MONISTROL, CANGAS], cities=list(reversed(cities)))[0]) == names.dumps(obj)  # 줄과 레코드의 순서가 달라도 같은 바이트
    # 지자체 줄이 없으면 빈 객체가 나가고, 날짜는 장소 줄만으로 정한다
    obj0, rep0 = names.export([ANAGA], PLACES)
    assert obj0["cities"] == {} and obj0["generated"] == "2026-12-24" and rep0["cities"]["rows"] == 0
    # 지자체 줄의 날짜가 더 늦으면 그 날짜가 파일의 날짜다
    assert names.export([ANAGA], PLACES, city_rows=[MONISTROL], cities=cities)[0]["generated"] == "2026-12-25"
    # 내보내지 않는 줄: 검사에 걸린 줄, 두 번 나온 ID, 지자체 파일에 없는 ID, 원어 이름이 달라진 곳(문제), 이미 한국어 이름이 있는 곳(문제 아님)
    bad = {**CANGAS, "name_ko": "Cangas"}
    obj, rep = names.export([], PLACES, city_rows=[MONISTROL, MONISTROL, bad, {**CANGAS, "id": "Q0"}], cities=cities)
    assert obj["cities"] == {"Q16704": "모니스트롤데몬세라트"} and rep["cities"]["duplicate"] == ["Q16704"] and rep["cities"]["unknown"] == ["Q0"] and "Q225515" in rep["cities"]["invalid"] and names.problems_in(rep)
    obj, rep = names.export([], PLACES, city_rows=[{"id": "Q58343", "name_ko": "카브랄레스", "src_name": "Cabrales", "generated": "2026-12-25"}], cities=cities)
    assert obj["cities"] == {} and rep["cities"]["named"] == ["Q58343"] and not names.problems_in(rep)
    obj, rep = names.export([], PLACES, city_rows=[{**CANGAS, "src_name": "Cangas de Onis"}], cities=cities)
    assert obj["cities"] == {} and rep["cities"]["stale_name"] == ["Q225515"] and names.problems_in(rep)


def test_check_city_part_compares_rows_with_the_chunk():
    chunk = [{"id": "Q16704", "names": {"local": "Monistrol de Montserrat"}, "community": "Catalunya", "pop": 3250}, {"id": "Q225515", "names": {"local": "Cangas de Onís"}, "community": "Asturias / Asturies", "pop": 6344}]
    assert names.check_city_part([MONISTROL, CANGAS], chunk) == []
    assert names.check_city_part([MONISTROL], chunk) == [("Q225515", "결과가 없음(만들거나 skipped에 사유를 적어야 함)")]
    assert names.check_city_part([MONISTROL], chunk, skipped=["Q225515"]) == []
    assert names.check_city_part([MONISTROL, MONISTROL, CANGAS], chunk) == [("Q16704", "같은 지자체가 두 번 나옴")]
    assert names.check_city_part([MONISTROL, CANGAS, {**CANGAS, "id": "Q1"}], chunk) == [("Q1", "묶음에 없는 지자체")]
    assert names.check_city_part([MONISTROL, {**CANGAS, "src_name": "Cangas"}], chunk) == [("Q225515", "src_name이 묶음의 names.local과 다름")]
    assert names.check_city_part([MONISTROL, {**CANGAS, "name_ko": "Cangas"}], chunk) == [("Q225515", "이름에 한글이 없음"), ("Q225515", "이름에 로마자가 남음")]
