"""E1 대표 사진 표(E1 4절 25항, D-138) 테스트. 고정 입력은 2026-12-25 조회 결과와 기준 데이터에서 필요한 칸만 옮겼다."""
import gzip
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from pipeline.e1 import images  # noqa: E402

PLACES = [
    {"id": "Q47476", "src": {"wd": "Q47476"}, "n": {"ko": "알람브라"}},
    {"id": "Q48435", "src": {"wd": "Q48435"}, "n": {"ko": "사그라다 파밀리아"}},
    {"id": "Q23988942", "src": {"wd": "Q23988942"}, "n": {"ko": "보강 표가 항목을 적은 곳"}},
    {"id": "osm:n1", "src": {"wd": None, "osm": ["n1"]}, "n": {"local": "Wikidata 연결이 없는 곳"}},
    {"id": "Q900", "src": {"wd": "Q900"}, "n": {"local": "사진이 없는 곳"}},
    {"id": "Q901", "src": {"wd": "Q901"}, "n": {"local": "그림 파일만 있는 곳"}},
    {"id": "Q902", "src": {"wd": "Q902"}, "n": {"local": "아직 조회하지 않은 곳"}},
]
ROWS = [
    {"qid": "Q47476", "files": ["Alhambra detail.jpg"], "date": "2026-12-25"},
    {"qid": "Q48435", "files": ["sagrada B.JPG", "SF maig 2026.jpg", "Plan.svg", "Sagrada a.png"], "date": "2026-12-24"},
    {"qid": "Q483905", "files": ["Torre de Hércules.jpeg"], "date": "2026-12-25"},
    {"qid": "Q23988942", "files": ["다른 항목의 사진.jpg"], "date": "2026-12-25"},
    {"qid": "Q900", "files": [], "date": "2026-12-25"},
    {"qid": "Q901", "files": ["Escudo.svg", "Mapa.pdf", "Sin extension"], "date": "2026-12-25"},
]
BOOST = {"Q23988942": {"wd": "Q483905", "pop": {"sl": 19}}}
META = [
    {"file": "Alhambra detail.jpg", "missing": False, "artist": '<a href="//commons.wikimedia.org/wiki/User:Jebulon" title="User:Jebulon">Jebulon</a>', "license": "CC0", "license_url": "http://creativecommons.org/publicdomain/zero/1.0/deed.en", "date": "2026-12-26"},
    {"file": "Sagrada a.png", "missing": True, "artist": "", "license": "", "license_url": "", "date": "2026-12-25"},
]


def test_pick_keeps_photos_only_and_first_by_name():
    assert images.pick(["b.jpg", "A.JPG", "a.png"]) == "A.JPG"            # 이름순(대소문자 무시), 같으면 글자 그대로
    assert images.pick(["a.JPG", "A.JPG"]) == "A.JPG"
    assert images.pick(["Escudo.svg", "Plano.pdf", "Vista.tif", "Clip.webm", "x"]) is None
    assert images.pick([" Foto.WebP ", None, ""]) == "Foto.WebP" and images.pick([]) is None and images.pick(None) is None
    assert images.ext_of("Torre.de.Hércules.JPEG") == "jpeg" and images.ext_of("sin extension") == ""


def test_shard_of_matches_md5_prefix():
    assert images.shard_of("Q47476") == __import__("hashlib").md5(b"Q47476").hexdigest()[:2]
    assert len(images.SHARDS) == 256 and images.SHARDS[0] == "00" and images.SHARDS[-1] == "ff"


def test_export_maps_place_to_file_and_reports():
    shards, meta, report = images.export(ROWS, PLACES, BOOST)
    flat = {k: v for s in shards.values() for k, v in s.items()}
    assert flat == {"Q47476": ["Alhambra detail.jpg", "", ""], "Q48435": ["Sagrada a.png", "", ""], "Q23988942": ["Torre de Hércules.jpeg", "", ""]}  # 보강 표의 항목이 장소의 항목보다 먼저다
    assert shards[images.shard_of("Q47476")]["Q47476"][0] == "Alhambra detail.jpg" and set(shards) == set(images.SHARDS)
    assert report == {"places": 7, "linked": 6, "asked": 5, "with_image": 3, "no_image": 2, "dropped": {"(없음)": 1, "pdf": 1, "svg": 1}, "multi": 1, "gone": 0, "credited": 0, "no_meta": 3}
    assert meta["format"] == "trip01-images" and meta["generated"] == "2026-12-25" and meta["count"] == 3 and meta["credited"] == 0 and meta["shards"] == 256
    again = images.export(list(reversed(ROWS)), list(reversed(PLACES)), BOOST)
    assert json.dumps(again[0], ensure_ascii=False) == json.dumps(shards, ensure_ascii=False) and again[1] == meta  # 줄의 차례가 달라도 같다
    empty = images.export([], PLACES, None)
    assert all(not v for v in empty[0].values()) and empty[1]["generated"] is None and empty[2]["asked"] == 0


def test_export_adds_credit_and_drops_files_gone_from_commons():
    shards, meta, report = images.export(ROWS, PLACES, BOOST, META)
    flat = {k: v for s in shards.values() for k, v in s.items()}
    assert flat == {"Q47476": ["Alhambra detail.jpg", "Jebulon", "CC0"], "Q23988942": ["Torre de Hércules.jpeg", "", ""]}  # Commons에 없는 파일의 장소는 빠진다
    assert report["with_image"] == 2 and report["gone"] == 1 and report["credited"] == 1 and report["no_meta"] == 1
    assert meta["count"] == 2 and meta["credited"] == 1 and meta["generated"] == "2026-12-26"


def test_clean_artist_and_license():
    assert images.clean_artist('<a rel="nofollow" class="external text" href="https://www.flickr.com/photos/1">Enrique L&oacute;pez-Tamayo Biosca</a> from Madrid') == "Enrique López-Tamayo Biosca from Madrid"
    assert images.clean_artist("Unknown authorUnknown author") == "Unknown author" and images.clean_artist("  Diego\n Delso ") == "Diego Delso"
    assert images.clean_artist("<style>.x{color:red}</style><span>Zarateman</span>") == "Zarateman" and images.clean_artist(None) == "" and images.clean_artist("&amp;") == "&"
    assert images.clean_artist("JoJo") == "JoJo" and images.clean_artist("Lulu Lulu") == "Lulu Lulu"  # 짧은 이름은 두 번 붙은 값으로 보지 않는다
    long = images.clean_artist("가" * 59 + "나" * 41)
    assert len(long) == images.ARTIST_MAX and long == "가" * 59 + "…" and images.clean_artist("가" * 59 + "나") == "가" * 59 + "나"
    assert images.clean_license(" CC BY-SA  4.0 ") == "CC BY-SA 4.0" and images.clean_license("<b>Public domain</b>") == "Public domain" and images.clean_license(None) == ""


def test_dump_gz_is_byte_stable(tmp_path):
    a, b = tmp_path / "a.json.gz", tmp_path / "b.json.gz"
    images.dump_gz(a, {"Q1": "가 나.jpg"}); images.dump_gz(b, {"Q1": "가 나.jpg"})
    assert a.read_bytes() == b.read_bytes() and json.loads(gzip.decompress(a.read_bytes())) == {"Q1": "가 나.jpg"}


def test_repo_files_are_consistent():
    """저장소의 사진 표: 조각 256개가 있고, 장소 ID가 제 조각에 있으며, 파일 이름이 사진 형식이고, 저작자·라이선스가 정리된 글이고, meta의 수와 맞는다."""
    out = ROOT / "data" / "images"
    meta = json.loads((out / "meta.json").read_text(encoding="utf-8"))
    with gzip.open(ROOT / "data" / "places_tier1.json.gz", "rt", encoding="utf-8") as fh:
        ids = {p["id"] for p in json.load(fh)}
    ids |= {p["id"] for p in json.loads((ROOT / "data" / "boost.json").read_text(encoding="utf-8")).get("add") or []}
    count = 0
    for k in images.SHARDS:
        data = json.loads(gzip.decompress((out / f"{k}.json.gz").read_bytes()))
        count += len(data)
        assert list(data) == sorted(data)
        for pid, row in data.items():
            name, artist, lic = row
            assert images.shard_of(pid) == k and pid in ids and images.ext_of(name) in images.EXTS and name == name.strip()
            assert len(artist) <= images.ARTIST_MAX and len(lic) <= images.LICENSE_MAX and "<" not in artist and "\n" not in artist
    assert meta["format"] == "trip01-images" and meta["count"] == count and meta["shards"] == 256
