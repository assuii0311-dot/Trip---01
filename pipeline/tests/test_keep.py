"""E1 추천 유지 표(E1 4절 21항, D-120) 테스트. 고정 입력은 검수 범위에서 뽑은 기차역 둘(발렌시아 북역, 톨레도역)이다."""
import gzip
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from pipeline.e1 import keep  # noqa: E402

NORTE = {"id": "Q1102684", "why": "국가 지정 문화재이고 발렌시아 기본 추천 5위", "basis": "자료", "date": "2026-12-24", "name": "발렌시아 북역"}
TOLEDO = {"id": "Q801520", "why": "국가 지정 문화재이고 톨레도 기본 추천 12위", "basis": "추정", "date": "2026-12-23", "name": "톨레도역"}
KNOWN = {"Q1102684", "Q801520", "Q47476"}


def test_validate_accepts_full_row_and_names_each_problem():
    assert keep.validate(NORTE) == []
    assert keep.validate({**NORTE, "id": ""}) == ["id 없음"]
    assert keep.validate({**NORTE, "why": "  "}) == ["근거(why) 없음"]
    assert keep.validate({**NORTE, "basis": "사실"}) == ["모르는 근거의 종류: 사실"]
    assert keep.validate({**NORTE, "date": "2026-12"}) == ["날짜(date)가 없거나 YYYY-MM-DD가 아님"]
    assert len(keep.validate({})) == 4


def test_export_lists_ids_in_order():
    obj, rep = keep.export([TOLEDO, NORTE], KNOWN)
    assert obj == {"format": "trip01-keep", "version": 1, "generated": "2026-12-24", "items": ["Q1102684", "Q801520"]}  # ID 순, 날짜는 가장 늦은 날
    assert rep == {"rows": 2, "out": 2, "invalid": [], "duplicate": [], "unknown": []}


def test_export_skips_invalid_duplicate_and_unknown_rows():
    rows = [TOLEDO, {**NORTE, "why": ""}, {**TOLEDO, "why": "다른 근거"}, {**NORTE, "id": "Q999", "date": "2026-12-30"}]
    obj, rep = keep.export(rows, KNOWN)
    assert obj["items"] == ["Q801520"] and obj["generated"] == "2026-12-23"  # 내보내지 않은 줄의 날짜는 세지 않는다
    assert rep["invalid"] == [{"id": "Q1102684", "problems": ["근거(why) 없음"]}]
    assert rep["duplicate"] == ["Q801520"] and rep["unknown"] == ["Q999"] and rep["out"] == 1 and rep["rows"] == 4


def test_export_of_empty_table_has_no_items_and_no_date():
    obj, rep = keep.export([], KNOWN)
    assert obj == {"format": "trip01-keep", "version": 1, "generated": None, "items": []}
    assert rep["out"] == 0


def test_export_does_not_change_input_and_is_deterministic():
    rows = [dict(TOLEDO), dict(NORTE)]
    before = json.dumps(rows, ensure_ascii=False)
    a, _ = keep.export(rows, KNOWN)
    b, _ = keep.export(list(reversed(rows)), KNOWN)
    assert json.dumps(rows, ensure_ascii=False) == before
    assert keep.dumps(a) == keep.dumps(b) and keep.dumps(a).endswith("\n")


def test_repo_table_exports_to_the_committed_file():
    """저장소의 표를 내보내면 저장소의 data/keep.json과 같은 바이트가 나오고, 걸린 줄이 없다."""
    table = json.loads((ROOT / "pipeline" / "e1" / "keep.json").read_text(encoding="utf-8"))
    with gzip.open(ROOT / "data" / "places_tier1.json.gz", "rt", encoding="utf-8") as fh:
        known = {p["id"] for p in json.load(fh)}
    obj, rep = keep.export(table["rows"], known)
    assert rep["invalid"] == [] and rep["duplicate"] == [] and rep["unknown"] == []
    assert keep.dumps(obj) == (ROOT / "data" / "keep.json").read_text(encoding="utf-8")
