import { test } from "node:test";
import assert from "node:assert/strict";
import { toKML, toCSV, checkLimits, dayRouteLinks, exportPlanJson, importPlanJson, fileName, sheetText, GMAPS_MODE } from "../../app/src/engines/export.js";

const P = [{ id: "a", n: { ko: "프라도 미술관", local: "Museo del Prado" }, lat: 40.4138, lon: -3.6921, cat: ["museum"] }, { id: "b", n: { local: "Bar \"Pepe\", Sol" }, lat: 40.4169, lon: -3.7033, cat: ["cafe"] }];
test("KML: Placemark 수와 이스케이프", () => {
  const k = toKML(P, { name: "Trip<1>", descOf: (p) => p.cat[0] });
  assert.ok(k.includes("<name>Trip&lt;1&gt;</name>")); assert.equal((k.match(/<Placemark>/g) || []).length, 2); assert.ok(k.includes("-3.692100,40.413800,0")); assert.ok(k.includes("&quot;") === false && k.includes('Bar "Pepe", Sol'));
});
test("CSV: 머리글과 따옴표 처리", () => {
  const c = toCSV(P); const lines = c.trim().split("\n");
  assert.equal(lines[0], "name,description,latitude,longitude"); assert.equal(lines.length, 3); assert.ok(lines[2].startsWith('"Bar ""Pepe"", Sol",'));
});
test("한도 검사: 2,000행과 5MB", () => {
  const many = Array.from({ length: 2001 }, (_, i) => ({ id: String(i), n: { local: "x" }, lat: 40, lon: -3, cat: [] }));
  const r = checkLimits(many, toKML(many)); assert.equal(r.rowsOk, false); assert.equal(r.kmlOk, true);
  assert.equal(checkLimits(P, toKML(P)).rowsOk, true);
});
test("하루 경유지 링크: 숙소 출발, 모바일 3개 단위 분할", () => {
  const items = Array.from({ length: 6 }, (_, i) => ({ kind: "place", id: String(i) })).concat([{ kind: "meal" }]);
  const getPlace = (id) => ({ id, n: { local: "p" + id }, lat: 40 + Number(id) / 100, lon: -3 });
  const links = dayRouteLinks(items, getPlace, { lat: 40.5, lon: -3, name: "숙소" });
  assert.equal(links.length, 2); assert.equal(links[0].from.name, "숙소"); assert.ok(links[0].url.includes("travelmode=walking"));
  assert.equal(dayRouteLinks([], getPlace, null).length, 0);
});
test("JSON 내보내기·가져오기 왕복과 형식 검사", () => {
  const plan = { trip: { cities: ["Q2807"] }, selection: ["a"], days: {}, lodging: {}, reservations: {} };
  const text = exportPlanJson(plan); assert.deepEqual(importPlanJson(text), plan);
  assert.throws(() => importPlanJson("{"), /JSON/); assert.throws(() => importPlanJson('{"format":"x"}'), /Trip01/); assert.throws(() => importPlanJson('{"format":"trip01-plan","plan":{}}'), /비어/);
  assert.equal(fileName("kml", new Date("2026-10-26T01:00:00Z")), "trip-2026-10-26.kml");
});

// ── 일정표 내보내기(T-111, D-104. docs/03-screen-flow.md 4.6절) ──
test("CSV: 덧붙이는 열(D-104)은 기존 네 열 뒤에, 값이 없으면 빈칸, 한글은 UTF-8 그대로(BOM 없음)", () => {
  const cols = [{ head: "날짜", of: (p) => (p.id === "a" ? "2027-05-01" : "") }, { head: "이동 수단", of: (p) => (p.id === "a" ? "도보 12분" : "") }];
  const c = toCSV(P, { descOf: () => "박물관·미술관 / 마드리드", cols }); const lines = c.trim().split("\n");
  assert.equal(lines[0], "name,description,latitude,longitude,날짜,이동 수단");
  assert.equal(lines[1], "프라도 미술관,박물관·미술관 / 마드리드,40.413800,-3.692100,2027-05-01,도보 12분");
  assert.equal(lines[2], '"Bar ""Pepe"", Sol",박물관·미술관 / 마드리드,40.416900,-3.703300,,');
  const bytes = new TextEncoder().encode(c);
  assert.notDeepEqual([...bytes.slice(0, 3)], [0xef, 0xbb, 0xbf]); // 맨 앞 표시(BOM)를 넣지 않는다(D-104 (5))
  assert.equal(new TextDecoder("utf-8", { fatal: true }).decode(bytes), c);
  assert.equal(toCSV(P, { cols: [] }), toCSV(P)); // 열을 주지 않으면 전과 같은 네 열
});
test("하루 경유지 링크: 구간의 수단을 따른다(D-104). 같은 수단은 경유지 3곳까지 묶고 대중교통은 한 구간씩", () => {
  assert.deepEqual(GMAPS_MODE, { walk: "walking", transit: "transit", taxi: "driving", car: "driving" });
  const modes = ["walk", "walk", "taxi", "taxi", "taxi", "taxi", "taxi", "transit", "transit", "walk", "car"]; // 장소 0..10으로 오는 수단(0은 숙소에서)
  const items = modes.map((m, i) => ({ kind: "place", id: String(i), travel: { mode: m, min: 10 } }));
  const getPlace = (id) => ({ id, n: { local: "p" + id }, lat: 40 + Number(id) / 100, lon: -3 });
  const links = dayRouteLinks(items, getPlace, { lat: 40.5, lon: -3, name: "숙소" });
  assert.deepEqual(links.map((l) => [l.mode, l.by, l.from.name, l.via.map((v) => v.name).join(","), l.to.name]), [
    ["walking", "walk", "숙소", "p0", "p1"],
    ["driving", "taxi", "p1", "p2,p3,p4", "p5"], // 택시 다섯 구간: 경유지 3곳까지 묶고
    ["driving", "taxi", "p5", "", "p6"], //         나머지 한 구간
    ["transit", "transit", "p6", "", "p7"], // 대중교통은 경유지 없이 한 구간에 링크 하나
    ["transit", "transit", "p7", "", "p8"],
    ["walking", "walk", "p8", "", "p9"],
    ["driving", "car", "p9", "", "p10"],
  ]);
  for (const l of links) assert.ok(l.url.endsWith(`&travelmode=${l.mode}`), l.url);
  assert.equal(links[1].url, "https://www.google.com/maps/dir/?api=1&origin=40.010000,-3.000000&destination=40.050000,-3.000000&waypoints=40.020000,-3.000000%7C40.030000,-3.000000%7C40.040000,-3.000000&travelmode=driving");
  assert.ok(!links[3].url.includes("waypoints"));
  // 숙소가 없으면 첫 장소에서 시작한다(첫 장소로 오는 수단은 쓰지 않는다). 수단을 모르는 구간은 넘겨준 기본 수단
  const noOrigin = dayRouteLinks(items.slice(0, 3), getPlace, null);
  assert.deepEqual(noOrigin.map((l) => [l.mode, l.from.name, l.to.name]), [["walking", "p0", "p1"], ["driving", "p1", "p2"]]);
  const plain = dayRouteLinks([{ kind: "place", id: "1" }, { kind: "place", id: "2" }], getPlace, null, "driving");
  assert.deepEqual(plain.map((l) => [l.mode, l.by]), [["driving", null]]);
});
test("일정표를 글로(D-104): 날 머리, 출발, 이동, 장소(표시·영업시간·확인 필요·링크), 끼니 칸, 넣지 못한 곳과 안내", () => {
  const doc = {
    title: "마드리드 외 1곳 · 2일", sub: "5월 1일(토) – 2일(일) · 2027년 · 1박 2일 · 2명 · 도시 2곳",
    days: [
      { head: "1일째 · 5월 1일(토) · 마드리드", stat: "09:00–21:00 · 장소 2곳 · 이동 45분", rows: [
        { type: "start", time: "09:00", text: "솔에서 출발" },
        { type: "leg", text: "도보 18분 · 1.3km", tag: "추정" },
        { type: "place", no: 1, time: "09:18–12:18", name: "프라도 미술관", local: "Museo del Prado", dwell: "3시간", marks: ["예약 권장"], hours: "그날 영업 10:00~20:00", checks: [], link: "https://www.google.com/maps/search/?api=1&query=Museo%20del%20Prado%2C%20Madrid" },
        { type: "leg", text: "도보 27분 · 2.0km", tag: "계산" },
        { type: "place", no: 2, time: "13:00–14:30", name: "보틴", local: "", dwell: "1시간 30분", marks: ["점심 식사", "예약 13:00", "예약 필요"], hours: "영업시간 정보 없음", checks: ["영업시간 정보 없음", "검증되지 않은 장소"], link: null },
        { type: "gap", text: "빈 시간 45분" },
        { type: "meal", time: "19:30–21:00", text: "저녁", note: "장소는 정하지 않음" },
      ] },
      { head: "2일째 · 5월 2일(일) · 톨레도", stat: "장소 없음", rows: [{ type: "move", time: "09:00–10:30", text: "마드리드 → 톨레도", note: "기차 30분 + 역을 오가는 여유 1시간", tag: "추정" }] },
    ],
    out: "일정에 넣지 못한 곳 1곳: 소피아 왕비 미술관", notes: ["이동 시간은 계획용 값입니다.", "영업시간은 참고값입니다."], sources: "출처: 인쇄에만 넣는다",
  };
  assert.equal(sheetText(doc), [
    "마드리드 외 1곳 · 2일",
    "5월 1일(토) – 2일(일) · 2027년 · 1박 2일 · 2명 · 도시 2곳",
    "",
    "■ 1일째 · 5월 1일(토) · 마드리드",
    "09:00–21:00 · 장소 2곳 · 이동 45분",
    "09:00 솔에서 출발",
    "  ↓ 도보 18분 · 1.3km (추정)",
    "1. 09:18–12:18 프라도 미술관 (Museo del Prado) · 3시간",
    "   예약 권장",
    "   그날 영업 10:00~20:00",
    "   https://www.google.com/maps/search/?api=1&query=Museo%20del%20Prado%2C%20Madrid",
    "  ↓ 도보 27분 · 2.0km (계산)",
    "2. 13:00–14:30 보틴 · 1시간 30분",
    "   점심 식사 · 예약 13:00 · 예약 필요",
    "   영업시간 정보 없음",
    "   확인 필요: 영업시간 정보 없음, 검증되지 않은 장소",
    "  빈 시간 45분",
    "19:30–21:00 저녁 (장소는 정하지 않음)",
    "",
    "■ 2일째 · 5월 2일(일) · 톨레도",
    "장소 없음",
    "09:00–10:30 마드리드 → 톨레도 · 기차 30분 + 역을 오가는 여유 1시간 (추정)",
    "",
    "일정에 넣지 못한 곳 1곳: 소피아 왕비 미술관",
    "※ 이동 시간은 계획용 값입니다.",
    "※ 영업시간은 참고값입니다.",
    "",
  ].join("\n"));
  assert.ok(!sheetText(doc).includes("출처")); // 출처 줄은 인쇄용 일정표에만 있다
  // 택시 구간의 대안은 이동 줄 끝에 적는다(D-128)
  assert.ok(sheetText({ ...doc, days: [{ ...doc.days[0], rows: [{ type: "leg", text: "택시 17분 · 5.3km", tag: "추정", alt: "대중교통 30분 · 도보 51분" }] }] }).includes("  ↓ 택시 17분 · 5.3km (추정) · 대안 대중교통 30분 · 도보 51분\n"));
  // 이동이 긴 날 알림(D-127)은 그날의 요약 줄 아래에 ※로 적는다. 알림이 없는 날에는 줄이 없다
  const long = sheetText({ ...doc, days: [{ ...doc.days[0], long: "이동이 긴 날 · 도시 안 이동 합계 2시간 15분. 먼 곳을 빼면 줄어듭니다." }, doc.days[1]] }).split("\n");
  assert.deepEqual(long.slice(3, 6), ["■ 1일째 · 5월 1일(토) · 마드리드", "09:00–21:00 · 장소 2곳 · 이동 45분", "※ 이동이 긴 날 · 도시 안 이동 합계 2시간 15분. 먼 곳을 빼면 줄어듭니다."]);
  assert.equal(sheetText(doc).split("\n").filter((l) => l.startsWith("※ 이동이 긴 날")).length, 0);
  assert.equal(sheetText(null), "");
  assert.equal(sheetText({ title: "여행", days: [] }), "여행\n"); // 날이 없고 덧붙일 글이 없으면 제목만
});
test("파일 이름(D-104): KML·CSV는 여행 기간, 기간이 없으면 오늘 날짜", () => {
  assert.equal(fileName("csv", { start: "2027-06-05", end: "2027-06-07" }), "trip-2027-06-05_2027-06-07.csv");
  assert.equal(fileName("kml", { start: "2027-06-05", end: "2027-06-05" }), "trip-2027-06-05.kml"); // 하루
  assert.equal(fileName("kml", { start: "2027-06-05" }), "trip-2027-06-05.kml");
  assert.match(fileName("csv", {}), /^trip-\d{4}-\d{2}-\d{2}\.csv$/);
  assert.match(fileName("csv", { start: "6월 5일", end: "2027-06-07" }), /^trip-\d{4}-\d{2}-\d{2}\.csv$/); // 읽지 못한 기간
  assert.match(fileName("json"), /^trip-\d{4}-\d{2}-\d{2}\.json$/); // 계획 파일은 전처럼 내려받은 날짜
});
