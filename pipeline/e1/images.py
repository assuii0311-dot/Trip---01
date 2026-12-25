"""E1 대표 사진 표(E1 4절 25항, D-138): 1등급 장소의 대표 사진(Wikidata P18)의 Wikimedia Commons 파일 이름과 저작자·라이선스를 앱이 읽는 조각 파일로 내보낸다.

입력
- 조회 결과(저장소 밖, poc/wikidata_images.py가 만든다): 한 줄에 {"qid": Wikidata 항목, "files": [Commons 파일 이름], "date": 조회한 날}
- 저작자·라이선스(저장소 밖, poc/commons_imageinfo.py가 만든다. 없어도 된다): 한 줄에 {"file", "missing", "artist", "license", "license_url", "date"}
- 장소 파일(data/places_tier1.json.gz)과 추천 보강 표(data/boost.json): 장소 ID와 그 장소의 Wikidata 항목(보강 표가 적은 항목이 있으면 그것, 없으면 장소의 src.wd)
출력(data/images/)
- <조각>.json.gz 256개: {장소 ID: [파일 이름, 저작자, 라이선스 이름]}. 조각 키는 md5(장소 ID)의 앞 두 자리(출처 조각·설명 조각과 같다). 사진이 없는 조각도 빈 표로 쓴다.
- meta.json: {"format": "trip01-images", "version": 1, "generated": 조회한 날 가운데 가장 늦은 날, "source", "license", "count": 사진이 있는 장소 수, "credited": 저작자나 라이선스를 적은 수, "shards": 256}
규칙
- 사진 파일만 쓴다: 확장자가 jpg, jpeg, png, webp, gif인 것(대소문자 무시). 그림 파일(svg), 문서(pdf, djvu), 영상·소리, tif는 뺀다.
- 한 항목에 사진이 여럿이면 이름순(대소문자 무시, 같으면 글자 그대로)으로 첫 파일 하나를 쓴다.
- 파일 이름은 조회 결과의 값을 그대로 둔다(빈칸은 빈칸). 앱이 주소로 바꿀 때 부호화한다.
- Commons에 없는 파일(지워졌거나 이름이 바뀜)은 내보내지 않는다.
- 저작자는 태그를 지우고 문자 참조를 풀어 한 줄로 만들고 60자에서 자른다. 라이선스는 Commons의 짧은 이름 그대로(30자까지). 값이 없으면 빈 글이다.
사진 파일 자체는 저장소에 담지 않는다. 앱이 Commons에서 불러오고 출처 줄이 저작자·라이선스를 적고 파일 설명 페이지로 잇는다.
같은 입력이면 같은 바이트가 나온다. 함수는 순수 함수이며 테스트는 pipeline/tests/test_images.py.

실행: python -I pipeline/run.py e1.images <조회 결과 jsonl> [--meta <저작자·라이선스 jsonl>] [--tier1 <places_tier1.json.gz>] [--boost <boost.json>] [--out <data/images>]
"""
import argparse
import gzip
import hashlib
import html
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
EXTS = ("jpg", "jpeg", "png", "webp", "gif")  # 브라우저가 그대로 보이는 사진 형식
SHARDS = [f"{i:02x}" for i in range(256)]
ARTIST_MAX = 60   # 저작자 글의 최대 길이(추정: 출처 줄이 좁은 화면에서 세 줄을 넘지 않는 정도)
LICENSE_MAX = 30


def shard_of(place_id):
    """조각 키: md5(장소 ID)의 앞 두 자리(앱 placebody.js의 shardOf와 같다)."""
    return hashlib.md5(str(place_id).encode()).hexdigest()[:2]


def ext_of(name):
    """파일 이름의 확장자(소문자). 없으면 빈 글."""
    base = str(name or "")
    return base.rsplit(".", 1)[1].lower() if "." in base else ""


def pick(files):
    """항목의 파일 목록 → 쓸 파일 이름 하나(없으면 None). 사진 형식만, 이름순 첫 파일."""
    names = (f.strip() for f in files or [] if isinstance(f, str))
    ok = [f for f in names if f and ext_of(f) in EXTS]
    return sorted(ok, key=lambda f: (f.casefold(), f))[0] if ok else None


def wd_of(place, boost_items):
    """장소의 Wikidata 항목: 추천 보강 표가 적은 항목이 있으면 그것, 없으면 장소의 src.wd."""
    b = (boost_items or {}).get(place.get("id"))
    if isinstance(b, dict) and b.get("wd"):
        return b["wd"]
    return (place.get("src") or {}).get("wd") or None


def cut(text, limit):
    """limit 글자까지. 넘으면 끝을 말줄임표로 바꾼다."""
    return text if len(text) <= limit else text[:limit - 1].rstrip() + "…"


def clean_artist(value):
    """Commons의 저작자 값(HTML일 수 있다) → 한 줄 글. 태그를 지우고 문자 참조를 풀고 빈칸을 하나로 줄인다."""
    text = re.sub(r"<(style|script)[^>]*>.*?</\1>", " ", str(value or ""), flags=re.S | re.I)
    text = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", text))).strip()
    half = len(text) // 2
    if half >= 8 and len(text) % 2 == 0 and text[:half] == text[half:]:  # "Unknown authorUnknown author"처럼 같은 말이 두 번 붙은 값(짧은 이름 "JoJo"는 건드리지 않는다)
        text = text[:half].strip()
    return cut(text, ARTIST_MAX)


def clean_license(value):
    """라이선스 짧은 이름 → 한 줄 글."""
    return cut(re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", str(value or "")))).strip(), LICENSE_MAX)


def export(rows, places, boost_items=None, meta_rows=None):
    """조회 결과의 줄, 장소 목록, 저작자·라이선스의 줄 → ({조각: {장소 ID: [파일 이름, 저작자, 라이선스]}}, meta, 보고). 입력은 바꾸지 않는다."""
    by_qid, dates = {}, []
    for r in rows:
        if isinstance(r, dict) and r.get("qid"):
            by_qid[r["qid"]] = r.get("files") or []
            if r.get("date"):
                dates.append(r["date"])
    info = {}
    for r in meta_rows or []:
        if isinstance(r, dict) and r.get("file"):
            info[r["file"]] = r
            if r.get("date"):
                dates.append(r["date"])
    report = {"places": len(places), "linked": 0, "asked": 0, "with_image": 0, "no_image": 0, "dropped": {}, "multi": 0, "gone": 0, "credited": 0, "no_meta": 0}
    shards = {k: {} for k in SHARDS}
    for p in places:
        qid = wd_of(p, boost_items)
        if not qid:
            continue
        report["linked"] += 1
        if qid not in by_qid:
            continue  # 아직 조회하지 않은 항목
        report["asked"] += 1
        files = by_qid[qid]
        name = pick(files)
        if name is None:
            report["no_image"] += 1
            for f in files:
                e = ext_of(f) or "(없음)"
                report["dropped"][e] = report["dropped"].get(e, 0) + 1
            continue
        m = info.get(name)
        if m is not None and m.get("missing"):
            report["gone"] += 1  # Commons에 없는 파일: 보이지 않을 사진이라 내보내지 않는다
            continue
        artist, lic = (clean_artist(m.get("artist")), clean_license(m.get("license"))) if m else ("", "")
        report["with_image"] += 1
        report["multi"] += len(files) > 1
        report["credited"] += bool(artist or lic)
        report["no_meta"] += m is None
        shards[shard_of(p["id"])][p["id"]] = [name, artist, lic]
    report["dropped"] = dict(sorted(report["dropped"].items()))
    meta = {"format": "trip01-images", "version": 1, "generated": max(dates) if dates else None,
            "source": "Wikidata P18 (image) → Wikimedia Commons file name; Commons imageinfo (Artist, LicenseShortName)",
            "license": "파일 이름은 Wikidata(CC0 1.0). 사진은 저장소에 없고 사진마다 라이선스가 다르다(조각의 셋째 값, Commons의 파일 설명 페이지)",
            "count": report["with_image"], "credited": report["credited"], "shards": len(SHARDS)}
    return {k: dict(sorted(v.items())) for k, v in shards.items()}, meta, report


def dump_gz(path, obj):
    """머리말의 시각과 파일 이름을 고정해 쓴다: 같은 내용이면 같은 바이트(build.py dump_gz와 같다)."""
    path.parent.mkdir(parents=True, exist_ok=True)
    raw = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    with open(path, "wb") as fh, gzip.GzipFile(filename="", fileobj=fh, mode="wb", compresslevel=9, mtime=0) as f:
        f.write(raw)
    return path.stat().st_size


def read_rows(path):
    with open(path, encoding="utf-8") as fh:
        return [json.loads(line) for line in fh if line.strip()]


def main(argv=None):
    ap = argparse.ArgumentParser(description="대표 사진 표를 data/images/로 내보낸다")
    ap.add_argument("rows", help="조회 결과(poc/wikidata_images.py의 images_wd.jsonl)")
    ap.add_argument("--meta", default=None, help="저작자·라이선스(poc/commons_imageinfo.py의 images_meta.jsonl)")
    ap.add_argument("--tier1", default=str(ROOT / "data" / "places_tier1.json.gz"))
    ap.add_argument("--boost", default=str(ROOT / "data" / "boost.json"))
    ap.add_argument("--out", default=str(ROOT / "data" / "images"))
    a = ap.parse_args(argv)
    with gzip.open(a.tier1, "rt", encoding="utf-8") as fh:
        places = json.load(fh)
    boost = json.loads(pathlib.Path(a.boost).read_text(encoding="utf-8")) if pathlib.Path(a.boost).exists() else {}
    places = places + [p for p in boost.get("add") or [] if isinstance(p, dict) and p.get("id")]  # 보강 표가 1등급 목록에 올린 곳
    shards, meta, report = export(read_rows(a.rows), places, boost.get("items") or {}, read_rows(a.meta) if a.meta else None)
    out = pathlib.Path(a.out)
    size = sum(dump_gz(out / f"{k}.json.gz", v) for k, v in shards.items())
    (out / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(json.dumps({**report, "bytes": size}, ensure_ascii=False))
    # 조회하지 않은 항목이 남았거나, 저작자·라이선스를 받았는데 빠진 파일이 있으면 실패로 알린다
    return 0 if report["asked"] == report["linked"] and not (a.meta and report["no_meta"]) else 1


if __name__ == "__main__":
    sys.exit(main())
