"""E1 머무는 시간 검수 표(E1 4절 19항, D-098) 테스트. 고정 입력은 검수 범위에서 뽑은 장소 ID 세 개와 그 값이다."""
import gzip
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from pipeline.e1 import stay  # noqa: E402

SAGRADA = {"id": "Q48435", "min": 120, "why": "성당 안과 지하 박물관을 보는 데 1시간 반~2시간", "basis": "추정", "date": "2026-12-20", "name": "사그라다 파밀리아"}
DEBOD = {"id": "Q1140249", "min": 30, "why": "작은 신전 하나와 전망", "basis": "자료", "date": "2026-12-19", "name": "데보드 신전"}
KNOWN = {"Q48435", "Q1140249", "Q160112"}


def test_validate_accepts_full_row_and_names_each_problem():
    assert stay.validate(SAGRADA) == []
    assert stay.validate({**SAGRADA, "id": ""}) == ["id 없음"]
    assert stay.validate({**SAGRADA, "min": "120"}) == ["분(min)이 정수가 아님"]
    assert stay.validate({**SAGRADA, "min": True}) == ["분(min)이 정수가 아님"]
    assert stay.validate({**SAGRADA, "min": 120.0}) == ["분(min)이 정수가 아님"]
    assert stay.validate({**SAGRADA, "why": "  "}) == ["근거(why) 없음"]
    assert stay.validate({**SAGRADA, "basis": "사실"}) == ["모르는 근거의 종류: 사실"]
    assert stay.validate({**SAGRADA, "date": "2026-12"}) == ["날짜(date)가 없거나 YYYY-MM-DD가 아님"]
    assert len(stay.validate({})) == 5


def test_minutes_must_be_a_five_minute_step_between_10_and_480():
    ok = lambda m: stay.validate({**SAGRADA, "min": m}) == []  # noqa: E731
    assert ok(10) and ok(45) and ok(480)
    assert not ok(5) and not ok(0) and not ok(-30) and not ok(485) and not ok(600)
    assert stay.validate({**SAGRADA, "min": 62}) == ["분(min)이 10~480의 5분 단위가 아님: 62"]


def test_export_sorts_by_id_and_keeps_only_minutes():
    obj, rep = stay.export([SAGRADA, DEBOD], KNOWN)
    assert list(obj["items"]) == ["Q1140249", "Q48435"]
    assert obj["items"] == {"Q1140249": 30, "Q48435": 120}
    assert obj["format"] == "trip01-stay" and obj["version"] == 1
    assert obj["generated"] == "2026-12-20"  # 내보낸 줄의 날짜 가운데 가장 늦은 날
    assert rep == {"rows": 2, "out": 2, "invalid": [], "duplicate": [], "unknown": []}


def test_export_skips_invalid_duplicate_and_unknown_rows():
    rows = [DEBOD, {**SAGRADA, "why": ""}, {**DEBOD, "min": 90}, {**SAGRADA, "id": "Q999", "date": "2026-12-30"}]
    obj, rep = stay.export(rows, KNOWN)
    assert obj["items"] == {"Q1140249": 30}  # 같은 ID는 앞의 줄을 쓴다
    assert obj["generated"] == "2026-12-19"  # 내보내지 않은 줄의 날짜는 세지 않는다
    assert rep["invalid"] == [{"id": "Q48435", "problems": ["근거(why) 없음"]}]
    assert rep["duplicate"] == ["Q1140249"] and rep["unknown"] == ["Q999"] and rep["out"] == 1 and rep["rows"] == 4


def test_export_of_empty_table_has_no_items_and_no_date():
    obj, rep = stay.export([], KNOWN)
    assert obj == {"format": "trip01-stay", "version": 1, "generated": None, "items": {}}
    assert rep["out"] == 0


def test_same_rows_in_any_order_give_same_bytes_and_input_is_untouched():
    rows = [dict(SAGRADA), dict(DEBOD)]
    before = json.dumps(rows, ensure_ascii=False)
    a = stay.dumps(stay.export(rows, KNOWN)[0])
    b = stay.dumps(stay.export(list(reversed(rows)), KNOWN)[0])
    assert a == b and a.endswith("\n")
    assert json.dumps(rows, ensure_ascii=False) == before


def test_main_writes_file_and_fails_on_invalid_row(tmp_path):
    table, tier1, out = tmp_path / "t.json", tmp_path / "p.json.gz", tmp_path / "o.json"
    with gzip.open(tier1, "wt", encoding="utf-8") as fh:
        json.dump([{"id": i} for i in sorted(KNOWN)], fh)
    table.write_text(json.dumps({"rows": [SAGRADA, DEBOD]}, ensure_ascii=False), encoding="utf-8")
    args = ["--table", str(table), "--tier1", str(tier1), "--out", str(out)]
    assert stay.main(args) == 0
    assert json.loads(out.read_text(encoding="utf-8"))["items"] == {"Q1140249": 30, "Q48435": 120}
    table.write_text(json.dumps({"rows": [SAGRADA, {**DEBOD, "min": 7}]}, ensure_ascii=False), encoding="utf-8")
    assert stay.main(args) == 1
    assert json.loads(out.read_text(encoding="utf-8"))["items"] == {"Q48435": 120}


def test_repo_table_is_valid_and_data_file_is_its_export():
    """저장소의 표가 검사를 통과하고, data/stay.json이 그 표를 내보낸 것과 바이트까지 같다(손으로 고친 파일을 잡는다)."""
    table = json.loads((ROOT / "pipeline" / "e1" / "stay.json").read_text(encoding="utf-8"))
    assert table["format"] == "trip01-e1-stay"
    rows = table["rows"]
    assert [r["id"] for r in rows if stay.validate(r)] == []
    assert len({r["id"] for r in rows}) == len(rows)
    reviewed = set(table["reviewed"]["ids"])
    assert not rows or table["reviewed"]["date"]  # 줄이 있으면 검수한 날짜가 있다
    assert len(reviewed) == len(table["reviewed"]["ids"])
    assert [r["id"] for r in rows if r["id"] not in reviewed] == []  # 줄을 둔 곳은 모두 검수한 곳이다
    with gzip.open(ROOT / "data" / "places_tier1.json.gz", "rt", encoding="utf-8") as fh:
        known = {p["id"] for p in json.load(fh)}
    obj, rep = stay.export(rows, known)
    assert rep["unknown"] == []  # 표의 ID는 모두 지금의 장소 파일에 있다
    assert (ROOT / "data" / "stay.json").read_text(encoding="utf-8") == stay.dumps(obj)
