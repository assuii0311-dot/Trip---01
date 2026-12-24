"""E1 한 덩어리 검수 표(E1 4절 20항, D-118) 테스트. 고정 입력은 검수 범위에서 뽑은 큰 장소 둘(알람브라, 레티로 공원)과 그 안쪽 장소 셋이다."""
import gzip
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from pipeline.e1 import group  # noqa: E402

GENERALIFE = {"id": "Q525811", "parent": "Q47476", "why": "알람브라 일반 입장권으로 함께 보는 여름 별궁과 정원", "basis": "추정", "date": "2026-12-24", "name": "헤네랄리페", "parent_name": "알람브라"}
NASRID = {"id": "Q3361204", "parent": "Q47476", "why": "알람브라 안의 궁전", "basis": "자료", "date": "2026-12-23", "name": "나사리 궁전", "parent_name": "알람브라"}
CRISTAL = {"id": "Q2420025", "parent": "Q1131807", "why": "레티로 공원 안의 유리 궁전", "basis": "추정", "date": "2026-12-22", "name": "Palacio de Cristal", "parent_name": "레티로 공원"}
KNOWN = {"Q525811", "Q3361204", "Q2420025", "Q47476", "Q1131807"}


def test_validate_accepts_full_row_and_names_each_problem():
    assert group.validate(GENERALIFE) == []
    assert group.validate({**GENERALIFE, "id": ""}) == ["id 없음"]
    assert group.validate({**GENERALIFE, "parent": ""}) == ["큰 장소(parent) 없음"]
    assert group.validate({**GENERALIFE, "parent": None}) == ["큰 장소(parent) 없음"]
    assert group.validate({**GENERALIFE, "parent": "Q525811"}) == ["큰 장소(parent)가 자기 자신"]
    assert group.validate({**GENERALIFE, "why": "  "}) == ["근거(why) 없음"]
    assert group.validate({**GENERALIFE, "basis": "사실"}) == ["모르는 근거의 종류: 사실"]
    assert group.validate({**GENERALIFE, "date": "2026-12"}) == ["날짜(date)가 없거나 YYYY-MM-DD가 아님"]
    assert group.validate({**GENERALIFE, "rel": "near"}) == ["모르는 관계(rel): near"]
    assert group.validate({**GENERALIFE, "rel": "with"}) == [] and group.validate({**GENERALIFE, "rel": "in"}) == []
    assert len(group.validate({})) == 5


def test_export_sorts_by_id_and_keeps_only_the_parent():
    obj, rep = group.export([GENERALIFE, CRISTAL, NASRID], KNOWN)
    assert list(obj["items"]) == ["Q2420025", "Q3361204", "Q525811"]
    assert obj["items"] == {"Q2420025": "Q1131807", "Q3361204": "Q47476", "Q525811": "Q47476"}
    assert obj["format"] == "trip01-group" and obj["version"] == 1 and obj["with"] == []
    assert obj["generated"] == "2026-12-24"  # 내보낸 줄의 날짜 가운데 가장 늦은 날
    assert rep == {"rows": 3, "out": 3, "invalid": [], "duplicate": [], "unknown": [], "nested": []}


def test_export_skips_invalid_duplicate_and_unknown_rows():
    rows = [CRISTAL, {**GENERALIFE, "why": ""}, {**CRISTAL, "parent": "Q47476"}, {**NASRID, "id": "Q999", "date": "2026-12-30"}, {**NASRID, "parent": "Q998"}]
    obj, rep = group.export(rows, KNOWN)
    assert obj["items"] == {"Q2420025": "Q1131807"}  # 같은 안쪽 장소는 앞의 줄을 쓴다
    assert obj["generated"] == "2026-12-22"  # 내보내지 않은 줄의 날짜는 세지 않는다
    assert rep["invalid"] == [{"id": "Q525811", "problems": ["근거(why) 없음"]}]
    assert rep["duplicate"] == ["Q2420025"] and rep["unknown"] == ["Q998", "Q999"] and rep["out"] == 1 and rep["rows"] == 5


def test_export_does_not_nest_groups():
    """큰 장소가 다른 줄의 안쪽 장소이면(두 겹) 그 줄은 내보내지 않는다. 바깥 줄은 그대로 내보낸다."""
    rows = [GENERALIFE, {**NASRID, "parent": "Q525811"}]
    obj, rep = group.export(rows, KNOWN)
    assert obj["items"] == {"Q525811": "Q47476"}
    assert rep["nested"] == ["Q3361204"] and rep["out"] == 1


def test_export_lists_the_rows_seen_together():
    """관계가 with인 줄(언덕과 그 위의 성, D-119)은 items에도 들고 with 목록에도 든다. ID 순."""
    rows = [{**CRISTAL, "rel": "with"}, {**GENERALIFE, "rel": "in"}, {**NASRID, "rel": "with"}]
    obj, rep = group.export(rows, KNOWN)
    assert list(obj["items"]) == ["Q2420025", "Q3361204", "Q525811"] and obj["with"] == ["Q2420025", "Q3361204"]
    assert rep["out"] == 3 and rep["invalid"] == []
    # 걸러진 줄은 with에도 들지 않는다
    obj2, _ = group.export([{**CRISTAL, "rel": "with", "parent": "Q998"}], KNOWN)
    assert obj2["items"] == {} and obj2["with"] == []


def test_export_of_empty_table_has_no_items_and_no_date():
    obj, rep = group.export([], KNOWN)
    assert obj == {"format": "trip01-group", "version": 1, "generated": None, "items": {}, "with": []}
    assert rep["out"] == 0


def test_same_rows_in_any_order_give_same_bytes_and_input_is_untouched():
    rows = [dict(GENERALIFE), dict(CRISTAL), dict(NASRID)]
    before = json.dumps(rows, ensure_ascii=False)
    a = group.dumps(group.export(rows, KNOWN)[0])
    b = group.dumps(group.export(list(reversed(rows)), KNOWN)[0])
    assert a == b and a.endswith("\n")
    assert json.dumps(rows, ensure_ascii=False) == before


def test_main_writes_file_and_fails_on_invalid_row(tmp_path):
    table, tier1, out = tmp_path / "t.json", tmp_path / "p.json.gz", tmp_path / "o.json"
    with gzip.open(tier1, "wt", encoding="utf-8") as fh:
        json.dump([{"id": i} for i in sorted(KNOWN)], fh)
    table.write_text(json.dumps({"rows": [GENERALIFE, CRISTAL]}, ensure_ascii=False), encoding="utf-8")
    args = ["--table", str(table), "--tier1", str(tier1), "--out", str(out)]
    assert group.main(args) == 0
    assert json.loads(out.read_text(encoding="utf-8"))["items"] == {"Q2420025": "Q1131807", "Q525811": "Q47476"}
    table.write_text(json.dumps({"rows": [GENERALIFE, {**CRISTAL, "basis": "?"}]}, ensure_ascii=False), encoding="utf-8")
    assert group.main(args) == 1
    assert json.loads(out.read_text(encoding="utf-8"))["items"] == {"Q525811": "Q47476"}


def test_repo_table_is_valid_and_data_file_is_its_export():
    """저장소의 표가 검사를 통과하고, data/group.json이 그 표를 내보낸 것과 바이트까지 같다(손으로 고친 파일을 잡는다)."""
    table = json.loads((ROOT / "pipeline" / "e1" / "group.json").read_text(encoding="utf-8"))
    assert table["format"] == "trip01-e1-group"
    rows = table["rows"]
    assert [r["id"] for r in rows if group.validate(r)] == []
    assert len({r["id"] for r in rows}) == len(rows)
    with gzip.open(ROOT / "data" / "places_tier1.json.gz", "rt", encoding="utf-8") as fh:
        known = {p["id"] for p in json.load(fh)} | group.boost_added(ROOT / "data" / "boost.json")  # 추천 보강 표가 1등급 목록에 올린 곳도 센다(E1 4절 22항)
    obj, rep = group.export(rows, known)
    assert rep["unknown"] == [] and rep["nested"] == []  # 표의 ID는 모두 지금의 장소 파일에 있고 두 겹이 없다
    assert rep["out"] == len(rows)
    assert (ROOT / "data" / "group.json").read_text(encoding="utf-8") == group.dumps(obj)


def test_boost_added_reads_only_the_boost_file(tmp_path):
    """추천 보강 표가 올린 곳의 ID만 읽는다. 파일이 없거나 다른 파일이면 빈 집합이다."""
    f = tmp_path / "boost.json"
    assert group.boost_added(f) == set()
    f.write_text(json.dumps({"format": "trip01-boost", "items": {"a": {}, "osm:w1": {}}, "add": [{"id": "osm:w1"}, {"n": {}}]}), encoding="utf-8")
    assert group.boost_added(f) == {"osm:w1"}  # items에만 있는 곳(이미 1등급)은 세지 않는다
    f.write_text(json.dumps({"format": "trip01-keep", "add": [{"id": "osm:w1"}]}), encoding="utf-8")
    assert group.boost_added(f) == set()
