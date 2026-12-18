"""E1 추천 제외 표(E1 4절 18항, D-090) 테스트. 고정 입력은 마드리드 상위 20곳에서 뽑은 장소 ID와,
대표 명소 다시 고르기(D-092)에 쓰는 산티아고데콤포스텔라의 1등급 장소 5곳(data/places_tier1.json.gz 2026-11-25, 대표 명소 규칙에 쓰는 필드만)이다."""
import copy
import gzip
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from pipeline.e1 import norec  # noqa: E402

ZARZUELA = {"id": "Q604921", "kind": "closed", "note": "스페인 왕실의 사저", "why": "Wikidata 설명 'private residence of the Spanish royal family'", "basis": "자료", "date": "2026-12-18", "name": "사르수엘라 궁전"}
RAE = {"id": "Q11993457", "kind": "not_sight", "note": "스페인어 규범 기관", "why": "Wikidata 설명 'official regulator for the Spanish language'", "basis": "자료", "date": "2026-12-10", "name": "스페인 왕립 학술원"}
KNOWN = {"Q604921", "Q11993457", "Q160112"}


def test_validate_accepts_full_row_and_names_each_problem():
    assert norec.validate(ZARZUELA) == []
    assert norec.validate({**ZARZUELA, "id": ""}) == ["id 없음"]
    assert norec.validate({**ZARZUELA, "kind": "ask"}) == ["모르는 종류: ask"]
    assert norec.validate({**ZARZUELA, "note": "  "}) == ["사유(note) 없음"]
    assert norec.validate({**ZARZUELA, "why": None}) == ["근거(why) 없음"]
    assert norec.validate({**ZARZUELA, "basis": "사실"}) == ["모르는 근거의 종류: 사실"]
    assert norec.validate({**ZARZUELA, "date": "2026-12"}) == ["날짜(date)가 없거나 YYYY-MM-DD가 아님"]
    assert len(norec.validate({})) == 6


def test_kinds_are_four_and_not_single_is_exported_like_the_others():
    """종류는 넷이다(E1 4절 18항, D-093). 한 곳이 아닌 이름(not_single)도 검사를 통과하고 그대로 내보낸다."""
    assert norec.KINDS == ("closed", "not_sight", "not_single", "gone")
    camino = {**ZARZUELA, "id": "Q41150", "kind": "not_single", "note": "순례길 전체"}
    assert norec.validate(camino) == []
    obj, rep = norec.export([camino, RAE], {"Q41150", "Q11993457"})
    assert obj["items"]["Q41150"] == {"kind": "not_single", "note": "순례길 전체", "basis": "자료"}
    assert obj["items"]["Q11993457"]["kind"] == "not_sight" and rep["invalid"] == []


def test_export_sorts_by_id_and_keeps_only_app_fields():
    obj, rep = norec.export([ZARZUELA, RAE], KNOWN)
    assert list(obj["items"]) == ["Q11993457", "Q604921"]
    assert obj["items"]["Q604921"] == {"kind": "closed", "note": "스페인 왕실의 사저", "basis": "자료"}
    assert obj["format"] == "trip01-norec" and obj["version"] == 1
    assert obj["generated"] == "2026-12-18"  # 내보낸 줄의 날짜 가운데 가장 늦은 날
    assert rep == {"rows": 2, "out": 2, "invalid": [], "duplicate": [], "unknown": []}


def test_export_skips_invalid_duplicate_and_unknown_rows():
    rows = [ZARZUELA, {**RAE, "why": ""}, {**ZARZUELA, "note": "두 번째 줄"}, {**RAE, "id": "Q999", "date": "2026-12-30"}]
    obj, rep = norec.export(rows, KNOWN)
    assert list(obj["items"]) == ["Q604921"]
    assert obj["items"]["Q604921"]["note"] == "스페인 왕실의 사저"  # 같은 ID는 앞의 줄을 쓴다
    assert obj["generated"] == "2026-12-18"  # 내보내지 않은 줄의 날짜는 세지 않는다
    assert rep["invalid"] == [{"id": "Q11993457", "problems": ["근거(why) 없음"]}]
    assert rep["duplicate"] == ["Q604921"] and rep["unknown"] == ["Q999"] and rep["out"] == 1 and rep["rows"] == 4


def test_export_of_empty_table_has_no_items_and_no_date():
    obj, rep = norec.export([], KNOWN)
    assert obj == {"format": "trip01-norec", "version": 1, "generated": None, "items": {}}
    assert rep["out"] == 0


def test_same_rows_in_any_order_give_same_bytes_and_input_is_untouched():
    rows = [dict(ZARZUELA), dict(RAE)]
    before = json.dumps(rows, ensure_ascii=False)
    a = norec.dumps(norec.export(rows, KNOWN)[0])
    b = norec.dumps(norec.export(list(reversed(rows)), KNOWN)[0])
    assert a == b and a.endswith("\n")
    assert json.dumps(rows, ensure_ascii=False) == before


def test_main_writes_file_and_fails_on_invalid_row(tmp_path):
    table, tier1, cities, out = tmp_path / "t.json", tmp_path / "p.json.gz", tmp_path / "c.json.gz", tmp_path / "o.json"
    with gzip.open(tier1, "wt", encoding="utf-8") as fh:
        json.dump([{"id": i} for i in sorted(KNOWN)], fh)
    with gzip.open(cities, "wt", encoding="utf-8") as fh:
        json.dump([{"id": "Q2807", "hl": [{"id": "Q160112", "n": {"ko": "프라도 미술관"}}]}], fh)
    table.write_text(json.dumps({"rows": [ZARZUELA, RAE]}, ensure_ascii=False), encoding="utf-8")
    args = ["--table", str(table), "--tier1", str(tier1), "--cities", str(cities), "--out", str(out)]
    assert norec.main(args) == 0
    written = json.loads(out.read_text(encoding="utf-8"))
    assert list(written["items"]) == ["Q11993457", "Q604921"] and written["hl"] == {}  # 대표 명소에 제외 장소가 없으면 hl은 비어 있다
    table.write_text(json.dumps({"rows": [ZARZUELA, {**RAE, "kind": "ask"}]}, ensure_ascii=False), encoding="utf-8")
    assert norec.main(args) == 1
    assert list(json.loads(out.read_text(encoding="utf-8"))["items"]) == ["Q604921"]


def test_repo_table_is_valid_and_data_file_is_its_export():
    """저장소의 표가 검사를 통과하고, data/norec.json이 그 표를 내보낸 것과 바이트까지 같다(손으로 고친 파일을 잡는다)."""
    table = json.loads((ROOT / "pipeline" / "e1" / "norec.json").read_text(encoding="utf-8"))
    assert table["format"] == "trip01-e1-norec"
    rows = table["rows"]
    assert [r["id"] for r in rows if norec.validate(r)] == []
    assert len({r["id"] for r in rows}) == len(rows)
    # 한 곳이 아닌 이름의 사유는 화면의 머리말("한 곳을 가리키는 이름이 아닙니다")과 겹치는 말로 시작하지 않는다(D-093)
    assert [r["id"] for r in rows if r["kind"] == "not_single" and r["note"].startswith("한 곳이 아니라")] == []
    reviewed = set(table["reviewed"]["ids"])
    assert not rows or table["reviewed"]["date"]  # 줄이 있으면 검수한 날짜가 있다
    assert len(reviewed) == len(table["reviewed"]["ids"])
    with gzip.open(ROOT / "data" / "places_tier1.json.gz", "rt", encoding="utf-8") as fh:
        places = json.load(fh)
    with gzip.open(ROOT / "data" / "cities.json.gz", "rt", encoding="utf-8") as fh:
        cities = json.load(fh)
    known = {p["id"] for p in places}
    obj, rep = norec.export(rows, known, places=places, cities=cities)
    assert rep["unknown"] == []  # 표의 ID는 모두 지금의 장소 파일에 있다
    assert rep["hl_mismatch"] == []  # 대표 명소 규칙을 다시 돌린 결과가 도시 파일과 같다
    for cid, hl in obj["hl"].items():  # 다시 고른 대표 명소에는 제외 장소가 없고 모두 지금의 장소다
        assert all(h["id"] in known and h["id"] not in obj["items"] for h in hl), cid
    left = [c["id"] for c in cities if c["id"] not in obj["hl"] and any(h["id"] in obj["items"] for h in c.get("hl") or [])]
    assert left == []  # 대표 명소에 제외 장소가 든 도시는 모두 다시 골랐다
    assert (ROOT / "data" / "norec.json").read_text(encoding="utf-8") == norec.dumps(obj)


def _place(pid, cat, names, sl, en_share, wv=False, city="Q14314"):
    return {"id": pid, "tier": 1, "city": city, "cat": cat, "n": names, "pop": {"sl": sl, "en_share": en_share}, "src": {"wv": ["Santiago de Compostela"] if wv else []}}


CAMINO = _place("Q41150", ["heritage"], {"ko": "산티아고 순례길", "en": "Saint James the Apostle", "local": "Santiago Apóstolo"}, 78, 0.863)
CATHEDRAL = _place("Q205136", ["religious"], {"ko": "산티아고데콤포스텔라 대성당", "en": "Cathedral of Santiago de Compostela"}, 65, 0.537, wv=True)
HOSPITAL = _place("Q155443", ["heritage"], {"en": "Hospital de los Reyes Católicos", "local": "Hospital de los Reyes Católicos"}, 19, 0.819)
GOZO = _place("Q1568704", ["nature"], {"en": "Monte do Gozo", "local": "Monte do Gozo"}, 14, 0.395)
ROCHA = _place("Q3395078", ["heritage"], {"en": "Castle da Rocha Forte", "local": "O Castelo da Rocha Forte"}, 13, 0.078)
SANTIAGO_PLACES = [CAMINO, CATHEDRAL, HOSPITAL, GOZO, ROCHA]
HL = lambda *ps: [{"id": p["id"], "n": p["n"]} for p in ps]  # noqa: E731


def test_highlight_fixes_repick_with_the_same_rule_and_skip_cities_that_do_not_reproduce():
    isle = [_place("QA", ["beach"], {"en": "Playa A"}, 30, 0.6, city="M1"), _place("QB", ["nature"], {"en": "Mirador B"}, 12, 0.2, city="M2"), _place("QC", ["heritage"], {"en": "Torre C"}, 5, 0.1, city="M2")]
    places = SANTIAGO_PLACES + isle + [{**ROCHA, "id": "Q2x", "tier": 2}]  # 2등급 장소는 보지 않는다
    cities = [
        {"id": "Q14314", "hl": HL(CAMINO, CATHEDRAL, HOSPITAL)},
        {"id": "QISL", "kind": "island", "members": ["M1", "M2"], "hl": HL(isle[0], isle[1], isle[2])},  # 섬은 소속 지자체의 장소를 모은다
        {"id": "M1", "hl": HL(isle[0])},  # 대표 명소에 제외 장소가 없는 도시는 건드리지 않는다
        {"id": "QBAD", "hl": HL(CAMINO, GOZO)},  # 규칙을 다시 돌린 결과와 다른 도시(장소가 없다)
        {"id": "QNOHL"},
    ]
    before = copy.deepcopy((places, cities))
    fixes, mismatch = norec.highlight_fixes({"Q41150": {}, "QB": {}}, places, cities)
    assert fixes == {"Q14314": HL(CATHEDRAL, HOSPITAL, GOZO), "QISL": HL(isle[0], isle[2])}  # 빈자리는 다음 순위(몬테 도 고소). 남은 곳이 모자라면 있는 만큼
    assert list(fixes) == ["Q14314", "QISL"] and mismatch == ["QBAD"]
    assert (places, cities) == before  # 입력은 바꾸지 않는다
    assert norec.highlight_fixes({}, places, cities) == ({}, [])


def test_export_adds_hl_only_when_places_and_cities_are_given():
    cities = [{"id": "Q14314", "hl": HL(CAMINO, CATHEDRAL, HOSPITAL)}]
    row = {**ZARZUELA, "id": "Q41150", "kind": "not_single", "note": "순례길 전체"}
    known = {p["id"] for p in SANTIAGO_PLACES}
    obj, rep = norec.export([row], known, places=SANTIAGO_PLACES, cities=cities)
    assert obj["hl"] == {"Q14314": HL(CATHEDRAL, HOSPITAL, GOZO)} and rep["hl"] == 1 and rep["hl_mismatch"] == []
    assert list(obj) == ["format", "version", "generated", "items", "hl"]
    plain, rep2 = norec.export([row], known)
    assert "hl" not in plain and "hl" not in rep2 and plain["items"] == obj["items"]
    assert norec.dumps(obj) == norec.dumps(norec.export([row], known, places=list(reversed(SANTIAGO_PLACES)), cities=cities)[0])  # 장소의 순서가 달라도 같은 바이트
