"""E1 추천 제외 표(E1 4절 18항, D-090) 테스트. 고정 입력은 마드리드 상위 20곳에서 뽑은 장소 ID다."""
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
    table, tier1, out = tmp_path / "t.json", tmp_path / "p.json.gz", tmp_path / "o.json"
    with gzip.open(tier1, "wt", encoding="utf-8") as fh:
        json.dump([{"id": i} for i in sorted(KNOWN)], fh)
    table.write_text(json.dumps({"rows": [ZARZUELA, RAE]}, ensure_ascii=False), encoding="utf-8")
    assert norec.main(["--table", str(table), "--tier1", str(tier1), "--out", str(out)]) == 0
    assert list(json.loads(out.read_text(encoding="utf-8"))["items"]) == ["Q11993457", "Q604921"]
    table.write_text(json.dumps({"rows": [ZARZUELA, {**RAE, "kind": "ask"}]}, ensure_ascii=False), encoding="utf-8")
    assert norec.main(["--table", str(table), "--tier1", str(tier1), "--out", str(out)]) == 1
    assert list(json.loads(out.read_text(encoding="utf-8"))["items"]) == ["Q604921"]


def test_repo_table_is_valid_and_data_file_is_its_export():
    """저장소의 표가 검사를 통과하고, data/norec.json이 그 표를 내보낸 것과 바이트까지 같다(손으로 고친 파일을 잡는다)."""
    table = json.loads((ROOT / "pipeline" / "e1" / "norec.json").read_text(encoding="utf-8"))
    assert table["format"] == "trip01-e1-norec"
    rows = table["rows"]
    assert [r["id"] for r in rows if norec.validate(r)] == []
    assert len({r["id"] for r in rows}) == len(rows)
    reviewed = set(table["reviewed"]["ids"])
    assert not rows or table["reviewed"]["date"]  # 줄이 있으면 검수한 날짜가 있다
    assert len(reviewed) == len(table["reviewed"]["ids"])
    with gzip.open(ROOT / "data" / "places_tier1.json.gz", "rt", encoding="utf-8") as fh:
        known = {p["id"] for p in json.load(fh)}
    obj, rep = norec.export(rows, known)
    assert rep["unknown"] == []  # 표의 ID는 모두 지금의 장소 파일에 있다
    assert (ROOT / "data" / "norec.json").read_text(encoding="utf-8") == norec.dumps(obj)
