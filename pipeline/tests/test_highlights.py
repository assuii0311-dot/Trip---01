"""E5 장소의 매력과 평(E5 4절 16항, D-157)의 검사와 내보내기."""
import copy
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2]))

from pipeline.e5 import highlights as H  # noqa: E402

SRC = {"https://a.example/1": {"title": "글 하나", "date": "2026-12-26"}, "https://b.example/2": {"title": "글 둘", "date": "2026-12-26"}}
REC = {"id": "Q943873", "title": "강물에 금빛을 비추던 탑", "charm": "강가에 선 십이각형 탑이에요.", "say": "해 질 무렵이 좋다는 평이 있어요.", "tip": "강변 산책과 함께 보세요.",
       "ev": {"charm": ["app"], "say": ["https://b.example/2", "https://a.example/1"], "tip": ["https://b.example/2"]}, "date": "2026-12-26"}


def test_export_shape_and_order():
    before = copy.deepcopy(REC)
    obj, rep = H.export([{**REC, "id": "Q9"}, REC], SRC)
    assert list(obj["items"]) == ["Q9", "Q943873"] and REC == before
    assert obj["items"]["Q943873"] == {"t": REC["title"], "c": REC["charm"], "s": REC["say"], "p": REC["tip"], "u": [0, 1], "app": 1}
    assert obj["sources"] == [["https://a.example/1", "글 하나"], ["https://b.example/2", "글 둘"]]
    assert (rep["out"], rep["say"], rep["tip"], rep["invalid"]) == (2, 2, 2, [])


def test_say_needs_article():
    assert any("글이 없음" in x for x in H.validate({**REC, "ev": {**REC["ev"], "say": ["app"]}}, SRC))
    assert any("출처 없음" in x for x in H.validate({**REC, "ev": {"charm": ["app"], "tip": ["https://b.example/2"]}}, SRC))


def test_rejects_unknown_source_length_tone():
    assert any("글 목록에 없음" in x for x in H.validate({**REC, "ev": {**REC["ev"], "tip": ["https://c.example/"]}}, SRC))
    assert any("한도" in x for x in H.validate({**REC, "title": "가" * 27}, SRC))
    assert any("끝나지 않음" in x for x in H.validate({**REC, "charm": "강가에 선 탑이다."}, SRC))
    assert H.export([{**REC, "date": ""}], SRC)[0]["items"] == {}


def test_optional_fields_and_duplicate():
    r = {k: v for k, v in REC.items() if k not in ("say", "tip")}
    obj, rep = H.export([r, r], SRC)
    assert obj["items"]["Q943873"] == {"t": REC["title"], "c": REC["charm"], "u": [], "app": 1} and obj["sources"] == [] and rep["duplicate"] == ["Q943873"]


def test_same_bytes(tmp_path):
    obj, _ = H.export([REC], SRC)
    H.write_gz(tmp_path / "a", obj); H.write_gz(tmp_path / "b", obj)
    assert (tmp_path / "a").read_bytes() == (tmp_path / "b").read_bytes()


def test_name_for_places_without_korean_name():
    obj, _ = H.export([{**REC, "name": " 황금의 탑 "}], SRC)
    assert obj["items"]["Q943873"]["n"] == "황금의 탑"
    assert any("name" in x for x in H.validate({**REC, "name": "가" * 31}, SRC))
