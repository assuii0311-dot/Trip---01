"""E5 장소의 매력과 평(E5 4절 16항, D-157): 여행 글과 생성 설명에서 요약한 짧은 소개를 앱이 읽는 파일로 내보낸다.

내용 파일(pipeline/e5/content/highlights_ko.jsonl): 한 줄에 장소(또는 여행지) 하나
  {"id", "name"?: 한국어 이름이 없는 곳에 붙일 이름, "title": 매력 한 줄, "charm": 매력 1~2문장, "say"?: 다녀온 사람들의 평, "tip"?: 팁, "ev": {"charm": [출처], "say": [출처], "tip": [출처]}, "date": 만든 날짜}
  출처는 "app"(그 장소의 E5 생성 설명) 또는 글 주소. say와 tip은 글 주소가 하나 이상 있어야 한다(평을 지어내지 않는다).
글 목록(pipeline/e5/content/highlight_sources.json): {"글 주소": {"title": 글 제목, "date": 읽은 날짜}}
  글의 문장, 사진, 별점, 글쓴이 이름은 저장하지 않는다.
내보낸 파일(data/e5/highlights.json.gz): {"format": "trip01-e5-highlights", "version": 1, "generated", "sources": [[주소, 제목]], "items": {ID: {"t", "c", "s"?, "p"?, "n"?: 이름, "u": [글 번호], "app"?: 1}}}
같은 입력에 같은 바이트가 나온다. 검사에 걸린 줄은 내보내지 않고 보고한다.

실행: python -I pipeline/run.py e5.highlights [--content <jsonl>] [--sources <json>] [--out <json.gz>]
"""
import argparse
import gzip
import io
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
LIMITS = {"name": 30, "title": 26, "charm": 130, "say": 130, "tip": 60}
TEXTS = ("charm", "say", "tip")
END = re.compile(r"요[.!]?$")
BANNED = re.compile(r"강력 추천|인생샷|꼭 가야|별점|€|유로|https?:|[—–]")
DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
URL = re.compile(r"^https?://[^\s\"<>]+$")


def validate(rec, sources):
    """줄의 문제 목록. 비어 있으면 쓸 수 있다."""
    out = []
    if not rec.get("id"):
        out.append("id 없음")
    for f in ("title", "charm"):
        if not str(rec.get(f) or "").strip():
            out.append(f"{f} 없음")
    ev = rec.get("ev") if isinstance(rec.get("ev"), dict) else {}
    for f, limit in LIMITS.items():
        v = rec.get(f)
        if not v:
            continue
        if len(v) > limit:
            out.append(f"{f} {len(v)}자(한도 {limit}자)")
        if BANNED.search(v):
            out.append(f"{f}에 쓰지 않는 표현")
        if f in TEXTS:
            if not END.search(v):
                out.append(f"{f}이 '~요'로 끝나지 않음")
            refs = ev.get(f) or []
            if not refs:
                out.append(f"{f}의 출처 없음")
            elif f != "charm" and all(r == "app" for r in refs):
                out.append(f"{f}의 출처에 글이 없음")
    for f, refs in ev.items():
        for r in refs:
            if r != "app" and (r not in sources or not URL.match(r)):
                out.append(f"{f}의 출처가 글 목록에 없음: {r}")
    if not DATE.match(str(rec.get("date") or "")):
        out.append("날짜(date)가 없거나 YYYY-MM-DD가 아님")
    return out


def export(records, sources):
    """내용 줄과 글 목록 → (내보낼 내용, 보고). 입력은 바꾸지 않는다. 보고: rows, out, say, tip, invalid, duplicate"""
    report = {"rows": len(records), "out": 0, "say": 0, "tip": 0, "sources": 0, "invalid": [], "duplicate": []}
    good = {}
    for rec in records:
        problems = validate(rec, sources)
        if problems:
            report["invalid"].append({"id": rec.get("id"), "problems": problems})
        elif rec["id"] in good:
            report["duplicate"].append(rec["id"])
        else:
            good[rec["id"]] = rec
    urls = sorted({r for rec in good.values() for f in TEXTS if rec.get(f) for r in rec["ev"].get(f, []) if r != "app"})
    num = {u: i for i, u in enumerate(urls)}
    items = {}
    for pid in sorted(good):
        rec = good[pid]
        refs = [r for f in TEXTS if rec.get(f) for r in rec["ev"].get(f, [])]
        item = {"t": rec["title"].strip(), "c": rec["charm"].strip()}
        for key, f in (("s", "say"), ("p", "tip")):
            if rec.get(f):
                item[key] = rec[f].strip()
                report[f] += 1
        if rec.get("name"):
            item["n"] = rec["name"].strip()
        item["u"] = sorted({num[r] for r in refs if r != "app"})
        if "app" in refs:
            item["app"] = 1
        items[pid] = item
    report["out"], report["sources"] = len(items), len(urls)
    return {"format": "trip01-e5-highlights", "version": 1, "generated": max((r["date"] for r in good.values()), default=None),
            "sources": [[u, sources[u]["title"]] for u in urls], "items": items}, report


def write_gz(path, obj):
    """시각을 0으로 고정한 gzip(같은 입력에 같은 바이트)"""
    buf = io.BytesIO()
    with gzip.GzipFile(fileobj=buf, mode="wb", mtime=0, filename="") as fh:
        fh.write(json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
    pathlib.Path(path).write_bytes(buf.getvalue())


def main(argv=None):
    content = ROOT / "pipeline" / "e5" / "content"
    ap = argparse.ArgumentParser(description="장소의 매력과 평을 data/e5/highlights.json.gz로 내보낸다")
    ap.add_argument("--content", default=str(content / "highlights_ko.jsonl"))
    ap.add_argument("--sources", default=str(content / "highlight_sources.json"))
    ap.add_argument("--out", default=str(ROOT / "data" / "e5" / "highlights.json.gz"))
    a = ap.parse_args(argv)
    records = [json.loads(line) for line in pathlib.Path(a.content).read_text(encoding="utf-8").splitlines() if line.strip()]
    obj, report = export(records, json.loads(pathlib.Path(a.sources).read_text(encoding="utf-8")))
    write_gz(a.out, obj)
    print(json.dumps(report, ensure_ascii=False))
    return 1 if report["invalid"] or report["duplicate"] else 0


if __name__ == "__main__":
    sys.exit(main())
