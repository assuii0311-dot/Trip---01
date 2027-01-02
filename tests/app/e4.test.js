import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dwellOf, stayKind, descHead, STAY_KIND_MIN, STAY_DESC, STAY_NAME, DWELL_MIN, mealSlots, mealRoom, isEatery, LUNCH_LATE_MAX, LUNCH_WAIT_MAX, BALANCE_GAP_MIN, BALANCE_TRAVEL_MAX, clusterPlaces, orderRoute, shutDay, placeDay, generate, regenerateEdit, REASON_NO_DAY, moveBlock, MOVE_ALLOW_MIN, memoTravel, spreadOverDays, toMin, toHHMM, REASON_HOURS, hoursFor, isOutdoor, DAYLIGHT_CATS, dayWindow, DAYTRIP_MIN_STAY, keepLegs, dinnerFrom, DINNER_EARLY, assumesHours, ASSUME_OPEN, LATE_START_MOVE_MAX, RETURN_MIN, mealLoad, backDinner, departLimits, DEPART_EARLIEST } from "../../app/src/engines/e4.js";
import { cityLeg } from "../../app/src/engines/e3.js";
import { applyStay } from "../../app/src/data/places.js";

const mk = (id, lat, lon, cat = "heritage", hrs = null) => ({ id, lat, lon, cat: [cat], hrs });
const P = [mk("prado", 40.4138, -3.6921, "museum", "Mon-Sat 10:00-20:00"), mk("retiro", 40.4150, -3.6840, "park"), mk("mayor", 40.4154, -3.7074, "square"), mk("palacio", 40.4180, -3.7143, "heritage", "10:00-18:00"), mk("sol", 40.4169, -3.7033, "square"), mk("debod", 40.4240, -3.7178, "heritage"), mk("eat1", 40.4160, -3.7050, "restaurant")];
const travel = (a, b) => { const d = Math.hypot((a.lat - b.lat) * 111000, (a.lon - b.lon) * 85000) * 1.24; return { min: Math.round(d / 75), m: Math.round(d), mode: "walk" }; };

test("체류 시간 기본값(1.5배)과 식사 슬롯", () => {
  assert.equal(dwellOf(P[0]), 180); assert.equal(dwellOf(P[2]), 45); assert.equal(dwellOf(P[0], { prado: 90 }), 90);
  assert.equal(mealSlots(["light"])[0].min, 60); assert.equal(mealSlots(["snack"]).length, 3);
  // 저녁은 시작 시각이 아니라 범위로 둔다(D-089). 범위는 스페인의 끼니 시간에 맞춘 20:00~22:00이고 점심은 13:00~15:00에 시작한다(D-143). "가볍게"는 15분 짧다
  assert.deepEqual(mealSlots([])[1], { kind: "dinner", min: 90, from: toMin("20:00"), until: toMin("22:00"), prefer: toMin("20:00") }); assert.equal(mealSlots(["light"])[1].min, 75);
  assert.deepEqual(mealSlots([])[0], { kind: "lunch", min: 75, from: toMin("13:00"), to: toMin("15:00") });
  // 마감이 이른 날은 저녁을 당긴다(dinnerFrom, D-143): 마감 22:00 이후는 20:00, 21:00이면 19:30, 20:00이면 18:30. 18:00보다 이르게는 당기지 않는다
  const din = mealSlots([])[1]; assert.equal(DINNER_EARLY, toMin("18:00"));
  assert.deepEqual(["23:00", "22:00", "21:30", "21:00", "20:00", "19:30", "19:00"].map((e) => toHHMM(dinnerFrom(din, toMin(e)))), ["20:00", "20:00", "20:00", "19:30", "18:30", "18:00", "18:00"]);
});
// 고정 입력: 2026-12-20 기준 데이터에서 옮긴 34곳과 그날의 검수 표 값(tests/app/fixtures/stay34.json의 note)
const SX = JSON.parse(readFileSync(new URL("./fixtures/stay34.json", import.meta.url), "utf8"));
const sx = (id) => SX.places.find((p) => p.id === id);
const wdEn = (text) => [{ src: "wikidata", lang: "en", text }];

test("stayKind: 이름과 설명 머리말의 낱말로 장소의 종류를 가른다(D-098)", () => {
  assert.deepEqual(Object.fromEntries(SX.places.map((p) => [p.id, stayKind(p)])), {
    Q1140634: "gate", Q2288815: "statue", Q1414600: "fountain", Q996197: "bridge", Q245151: "lighthouse", Q800449: "station", Q1143218: "megalith",
    Q207870: "building", Q336246: "tower", Q2865980: "viewpoint", Q211250: "theatre", Q244947: "aqueduct", Q3050235: "walls", Q126453: "cemetery",
    Q1123493: "square", Q850593: "street", Q756621: "bullring", Q908802: "church", Q1324080: "mosque", Q645157: "monastery",
    Q48435: "cathedral", Q658893: "archaeology", Q133575: "cave", Q47476: "castle", Q498261: "palace", Q1131807: "park", Q164027: "stadium", Q1046529: "museum",
    Q160112: null, Q715124: null, Q5754310: null, Q6770825: null, Q1520376: null, Q1140249: null });
  // 범주로 대상을 가린다: 식당 "Casa Lucio"는 건물이 아니고, 시장이 붙은 유적과 박물관 범주도 가르지 않는다
  assert.equal(sx("Q5754310").n.local, "Casa Lucio"); assert.deepEqual(sx("Q5754310").cat, ["restaurant"]);
  assert.equal(stayKind({ ...sx("Q5754310"), cat: ["heritage"] }), "building"); // 같은 이름이 유적이면 건물로 잡힌다(범주가 막은 것이다)
  assert.equal(stayKind({ ...sx("Q1123493"), cat: ["heritage", "market"] }), null); assert.equal(stayKind({ ...sx("Q1123493"), cat: ["beach"] }), null); assert.equal(stayKind({ ...sx("Q1123493"), cat: [] }), null);
  // 국립공원·자연공원은 공원으로 잡지 않는다. 설명이 없어도 이름으로 가린다
  assert.equal(stayKind(sx("Q715124")), null); assert.equal(stayKind({ cat: ["nature"], n: { local: "Parc Natural del Montseny" } }), null);
  assert.equal(stayKind({ cat: ["park"], n: { local: "Parque de María Luisa" } }), "park");
  // 설명 머리말이 자연 지형이면 이름의 낱말로 잡지 않는다(산 "Torre Cerredo"). 전망대 이름만 전망대로 둔다. "hill fort"와 다른 것을 함께 적은 머리말은 지형이 아니다
  assert.equal(sx("Q1520376").n.local, "Torre Cerredo"); assert.equal(stayKind(sx("Q1520376")), null);
  assert.equal(stayKind({ ...sx("Q1520376"), desc: [] }), "tower"); // 설명이 없으면 이름대로다
  assert.equal(stayKind(sx("Q2865980")), "viewpoint"); assert.equal(sx("Q2865980").desc[0].text, "mountain in Spain");
  assert.equal(stayKind({ cat: ["nature"], n: { local: "La Catedral" }, desc: wdEn("mountain, Teide National Park") }), null);
  assert.equal(stayKind({ cat: ["heritage"], n: { local: "Castro de Yecla" }, desc: wdEn("hill fort") }), "castle");
  assert.equal(stayKind({ cat: ["religious", "nature"], n: { local: "San Juan de Gaztelugatxe" }, desc: wdEn("island and hermitage in Bakio") }), "church");
  // 이름이 먼저인 셋: 투우장(광장이 아니다), 박물관, 대성당(설명이 "church"여도)
  assert.equal(stayKind(sx("Q756621")), "bullring"); assert.match(sx("Q756621").n.local, /^Plaza de Toros/);
  assert.equal(stayKind({ cat: ["activity", "heritage"], n: { local: "Plaza de Toros de la Real Maestranza de Caballería de Sevilla" }, desc: wdEn("cultural property in Sevilla, Spain") }), "bullring"); // 설명이 종류를 말하지 않아도 광장이 되지 않는다
  assert.equal(stayKind({ cat: ["heritage"], n: { local: "Museo de Santa Cruz" }, desc: wdEn("former hospital in Toledo") }), "museum");
  assert.equal(stayKind({ cat: ["religious"], n: { local: "Catedral de Burgos" }, desc: wdEn("church in Burgos, Spain") }), "cathedral");
  // 그다음은 설명 머리말: 이름이 "Basílica"여도 설명이 "church"면 성당, 이름이 "Torre"여도 설명이 "lighthouse"면 등대
  assert.equal(stayKind(sx("Q908802")), "church"); assert.match(sx("Q908802").n.local, /^Basílica/);
  assert.equal(stayKind(sx("Q245151")), "lighthouse"); assert.match(sx("Q245151").n.local, /^Torre/);
  // 설명이 종류를 말하지 않으면("cultural property in …") 이름의 첫 낱말, 설명의 건물 낱말은 이름 다음이다
  assert.equal(stayKind(sx("Q1140634")), "gate"); assert.match(sx("Q1140634").desc[0].text, /^cultural property/);
  assert.equal(stayKind({ cat: ["heritage"], n: { local: "Palacio de Cibeles" }, desc: wdEn("building in Madrid") }), "palace");
  assert.equal(stayKind({ cat: ["heritage"], n: { local: "Edificio Metrópolis" }, desc: wdEn("office building in Madrid") }), "building");
  // 머리말 뒤쪽의 낱말(지명, 수식어)은 보지 않는다
  assert.equal(descHead("square in Madrid, Spain"), "square"); assert.equal(descHead("palace and fortress complex in Granada, Andalusia, Spain"), "palace and fortress complex");
  assert.equal(descHead(null), ""); assert.equal(descHead("Roman bridge over the Tagus"), "roman bridge");
  assert.equal(stayKind({ cat: ["heritage"], n: { local: "Can Framis" }, desc: wdEn("cultural property in the castle district of Barcelona") }), null);
  // 가르지 못하면 null. 입력은 바꾸지 않고 같은 입력에 같은 답을 낸다
  assert.equal(stayKind({ cat: ["heritage"], n: { local: "Sa Llotgeta" } }), null); assert.equal(stayKind({ cat: ["heritage"] }), null); assert.equal(stayKind(null), null); assert.equal(stayKind({}), null);
  const before = JSON.stringify(SX.places);
  assert.deepEqual(SX.places.map(stayKind), SX.places.map(stayKind)); assert.equal(JSON.stringify(SX.places), before);
});

test("종류별 값: 표에 든 종류는 모두 값이 있고, 값은 5분 단위다(D-098)", () => {
  const kinds = new Set([...STAY_DESC, ...STAY_NAME].map(([k]) => k));
  for (const k of ["bullring", "museum", "cathedral", "viewpoint"]) kinds.add(k);
  assert.deepEqual([...kinds].filter((k) => !(STAY_KIND_MIN[k] > 0)), []);
  assert.deepEqual(Object.keys(STAY_KIND_MIN).filter((k) => !kinds.has(k)), []); // 값만 있고 규칙이 없는 종류도 없다
  assert.ok(Object.values(STAY_KIND_MIN).every((m) => Number.isInteger(m) && m % 5 === 0 && m >= 20 && m <= 180));
  assert.equal(STAY_KIND_MIN.gate, 20); assert.equal(STAY_KIND_MIN.building, 30); assert.equal(STAY_KIND_MIN.walls, 30); assert.equal(STAY_KIND_MIN.square, 45); assert.equal(STAY_KIND_MIN.monastery, 60);
  assert.equal(STAY_KIND_MIN.cathedral, 75); assert.equal(STAY_KIND_MIN.palace, 90); assert.equal(STAY_KIND_MIN.museum, DWELL_MIN.museum);
});

test("dwellOf: 사용자 값 → 검수 표의 값 → 종류별 값 → 범주별 기본값의 순이다(D-098)", () => {
  const rule = Object.fromEntries(SX.places.map((p) => [p.id, dwellOf(p)]));
  assert.deepEqual(rule, {
    Q1140634: 20, Q2288815: 20, Q1414600: 20, Q996197: 20, Q245151: 20, Q800449: 20, Q1143218: 20,
    Q207870: 30, Q336246: 30, Q2865980: 30, Q211250: 30, Q244947: 30, Q3050235: 30, Q126453: 30,
    Q1123493: 45, Q850593: 45, Q756621: 45, Q908802: 45, Q1324080: 45, Q645157: 60,
    Q48435: 75, Q658893: 75, Q133575: 75, Q47476: 90, Q498261: 90, Q1131807: 90, Q164027: 90, Q1046529: 90,
    Q160112: 180, Q715124: 70, Q5754310: 135, Q6770825: 90, Q1520376: 70, Q1140249: 120 }); // 박물관은 알려진 정도로(D-142): 사이트링크 19개 90분, 30개 120분, 80개(프라도) 180분
  // 문 하나를 보는 데 2시간 15분을 잡지 않고(예전 값 135분), 큰 미술관은 줄지 않는다
  assert.ok(rule.Q1140634 <= 30); assert.equal(Math.max(...sx("Q1140634").cat.map((c) => DWELL_MIN[c])), 135); assert.ok(rule.Q160112 >= 120);
  // 종류를 가르지 못한 곳은 범주별 값의 최댓값이다(D-024). 유적 범주는 알려진 정도로 고른 값(사이트링크 8개: 45분, D-142)이라 시장 범주의 90분이 크다
  assert.equal(rule.Q6770825, Math.max(45, DWELL_MIN.market)); assert.equal(rule.Q715124, DWELL_MIN.nature);
  // 검수 표의 값이 종류별 값과 범주별 기본값보다 먼저다. 표에 없는 곳은 그대로다
  const withTable = applyStay(SX.places, SX.stay), tabled = Object.fromEntries(withTable.map((p) => [p.id, dwellOf(p)]));
  assert.deepEqual(Object.fromEntries(Object.entries(tabled).filter(([id, m]) => m !== rule[id])), { Q245151: 60, Q207870: 75, Q48435: 120, Q133575: 90, Q47476: 180, Q498261: 120, Q715124: 240, Q1140249: 30 });
  assert.deepEqual(Object.keys(SX.stay.items).filter((id) => tabled[id] !== SX.stay.items[id]), []);
  // 사용자가 정한 값이 표의 값보다 먼저다
  const sagrada = withTable.find((p) => p.id === "Q48435");
  assert.equal(dwellOf(sagrada), 120); assert.equal(dwellOf(sagrada, { Q48435: 45 }), 45); assert.equal(dwellOf(sagrada, { Q47476: 45 }), 120);
  // 표의 값이 양수가 아니면 쓰지 않는다
  for (const bad of [0, -30, NaN, "120", null, undefined, Infinity]) assert.equal(dwellOf({ ...sx("Q48435"), stay: bad }), 75, String(bad));
});

test("placeDay: 종류별 값으로는 마드리드의 여섯 곳이 하루에 들고, 범주별 기본값으로는 넘친다(D-098)", () => {
  const ids = ["Q1140634", "Q211250", "Q1123493", "Q1131807", "Q160112", "Q1140249"]; // 알칼라 문, 왕립극장, 마요르 광장, 레티로 공원, 프라도, 데보드 신전
  const places = applyStay(SX.places, SX.stay).filter((p) => ids.includes(p.id));
  const day = (dwell) => placeDay({ start: "09:00", end: "22:00", places: places.map((p) => ({ p, dwell: dwell(p) })), origin: { lat: 40.4169, lon: -3.7033 }, travel, meals: ["normal"] });
  const now = day((p) => dwellOf(p)), old = day((p) => Math.max(...p.cat.map((c) => DWELL_MIN[c] ?? 60)));
  assert.deepEqual(places.map((p) => dwellOf(p)).sort((a, b) => a - b), [20, 30, 30, 45, 90, 180]);
  assert.equal(now.overflow.length, 0); assert.equal(now.items.filter((i) => i.kind === "place").length, 6);
  assert.ok(now.items.filter((i) => i.kind === "place").every((i) => i.end <= toMin("22:00")));
  assert.ok(old.overflow.length >= 1); // 135·180분씩 잡던 값으로는 여섯 곳이 들지 않았다
});

test("k-means와 경로 순서는 결정적", () => {
  const g1 = clusterPlaces(P, 2), g2 = clusterPlaces(P, 2); assert.deepEqual(g1, g2); assert.equal(g1.flat().length, P.length);
  const o1 = orderRoute(P, { lat: 40.4169, lon: -3.7033 }, (a, b) => travel(a, b).min); assert.deepEqual(o1, orderRoute(P, { lat: 40.4169, lon: -3.7033 }, (a, b) => travel(a, b).min)); assert.equal(new Set(o1).size, P.length);
});
// 영업시간(4절 6항, D-099). 2027-06-06은 일요일, 06-07 월요일, 06-08 화요일
const HOME = { lat: 40.4169, lon: -3.7033 };
test("placeDay: 그날의 요일로 영업시간을 읽는다 — 일요일 마감, 낮 휴식, 날짜가 없으면 첫 시간대(D-099)", () => {
  const prado = mk("prado2", 40.4138, -3.6921, "museum", "Mon-Sat 10:00-20:00, Sun 10:00-19:00");
  const at = (date, fixedAt) => placeDay({ start: "09:00", end: "22:00", date, places: [{ p: prado, dwell: 180, fixedAt: toMin(fixedAt) }], origin: HOME, travel, meals: [] }).items.find((i) => i.kind === "place");
  assert.equal(at("2027-06-05", "16:30").flag, null); // 토요일 16:30~19:30은 20:00 마감 안
  assert.equal(at("2027-06-06", "16:30").flag, "closed_or_short"); // 일요일은 19:00 마감이라 넘긴다
  assert.equal(at(null, "16:30").flag, null); // 날짜를 모르면 글의 첫 시간대(10:00~20:00)
  // 오전·오후로 나뉜 곳: 낮 휴식(14:00~16:00)에 닿으면 오후에 여는 시각까지 기다린다
  const split = mk("split", 40.4150, -3.7000, "heritage", "Mon-Sat 10:00-14:00 16:00-19:00");
  // 닿는 시각을 하루 시작으로 맞춘다(출발지가 그 장소라 이동 0분). 2026-12-23까지는 예약 시각으로 맞췄는데, 예약 시각을 정한 곳은 영업시간에 맞춰 옮기지 않게 됐다(D-109)
  const day = (at0, dwell = 60, end = "22:00") => placeDay({ start: at0, end, date: "2027-06-05", places: [{ p: split, dwell }], origin: { lat: split.lat, lon: split.lon, name: "split" }, travel, meals: [] }).items.find((i) => i.kind === "place");
  assert.deepEqual([day("14:30").start, day("14:30").flag], [toMin("16:00"), null]);
  assert.deepEqual([day("13:10", 60, "14:20").start, day("13:10", 60, "14:20").flag], [toMin("13:10"), "closed_or_short"]); // 열려 있는데 다음 시간대까지 90분 넘게: 기다리지 않는다(마감 14:20: 점심 칸이 들지 않는 날로 둔다)
  assert.deepEqual([day("09:00").start, day("09:00").flag], [toMin("10:00"), null]);
  // 예약 시각을 정한 곳(D-109): 영업시간에 맞춰 옮기지 않고 예약 시각에 놓는다. 그 시각에 열려 있지 않으면 closed_then, 열려 있지만 마감을 넘기면 closed_or_short
  const fx = (fixedAt, dwell = 60) => placeDay({ start: "09:00", end: "22:00", date: "2027-06-05", places: [{ p: split, dwell, fixedAt: toMin(fixedAt) }], origin: HOME, travel, meals: [] }).items.find((i) => i.kind === "place");
  assert.deepEqual([fx("14:30").start, fx("14:30").flag, fx("14:30").fixed], [toMin("14:30"), "closed_then", true]); // 낮 휴식에 잡은 예약: 16:00으로 옮기지 않는다
  assert.deepEqual([fx("09:30").start, fx("09:30").flag], [toMin("09:30"), "closed_then"]); // 여는 시각(10:00) 전의 예약
  assert.deepEqual([fx("13:10").start, fx("13:10").flag], [toMin("13:10"), "closed_or_short"]);
  assert.deepEqual([fx("16:30").start, fx("16:30").flag, fx("16:30").lateMin, fx("16:30").overMin], [toMin("16:30"), null, undefined, undefined]);
  // hoursOf를 넘기면 그 값을 쓴다({open, close} 한 쌍도 받는다)
  const legacy = placeDay({ start: "09:00", end: "22:00", places: [{ p: mk("z", 40.4150, -3.7000), dwell: 60 }], origin: HOME, travel, meals: [], hoursOf: () => ({ open: 720, close: 900 }) }).items.find((i) => i.kind === "place");
  assert.deepEqual([legacy.start, legacy.flag], [720, null]);
});
test("placeDay·generate: 쉬는 날 — 자동 배정 장소는 여는 날로 가고, 사용자가 둔 곳은 표시와 함께 남는다(D-099)", () => {
  const museum = mk("monshut", 40.4138, -3.6921, "museum", "Tue-Sun 10:00-20:00"); // 월요일에 쉰다
  assert.equal(shutDay(museum, "2027-06-07"), true); assert.equal(shutDay(museum, "2027-06-08"), false); assert.equal(shutDay(mk("nohrs", 40.41, -3.70), "2027-06-07"), false);
  const one = (keep) => placeDay({ start: "09:00", end: "22:00", date: "2027-06-07", places: [{ p: museum, dwell: 120, keep }], origin: HOME, travel, meals: [] });
  assert.deepEqual(one(false).overflow, ["monshut"]); assert.equal(one(false).items.length, 0);
  assert.equal(one(true).items.find((i) => i.kind === "place").flag, "closed_day"); assert.deepEqual(one(true).overflow, []);
  // 일정 전체: 월요일(06-07)과 화요일(06-08). 박물관은 어느 묶음에 들든 화요일에 놓인다
  const others = [mk("a", 40.4150, -3.6840, "park"), mk("b", 40.4154, -3.7074, "square"), mk("c", 40.4180, -3.7143, "heritage"), mk("d", 40.4169, -3.7033, "square")];
  const sel = [museum, ...others];
  const gen = (dates, extra = {}) => generate({ days: dates.map((date) => ({ date, cityId: "M", origin: HOME })), placesByCity: { __all: new Map(sel.map((p) => [p.id, p])), M: sel }, travelFor: () => travel, meals: ["normal"], dayStart: "09:00", dayEnd: "22:00", ...extra });
  const dayOf = (r, id) => (r.days.find((d) => d.items.some((i) => i.id === id)) || {}).date || null;
  const two = gen(["2027-06-07", "2027-06-08"]);
  assert.equal(dayOf(two, "monshut"), "2027-06-08"); assert.deepEqual(two.overflow, []);
  assert.ok(two.days.every((d) => d.items.every((i) => i.flag !== "closed_day")));
  assert.deepEqual(gen(["2027-06-07", "2027-06-08"]), two); // 같은 입력에 같은 결과
  // 월요일 하루뿐이면 여는 날이 없어 초과분("쉬는 날")이 된다. 다른 곳은 그대로 든다
  const mon = gen(["2027-06-07"]);
  assert.deepEqual(mon.overflow, [{ id: "monshut", reason: "쉬는 날" }]); assert.equal(mon.days[0].items.filter((i) => i.kind === "place").length, 4);
  // 사용자가 월요일에 둔 곳은 그대로 두고 표시한다
  const pinned = gen(["2027-06-07", "2027-06-08"], { assigned: { "2027-06-07": ["monshut"] } });
  assert.equal(dayOf(pinned, "monshut"), "2027-06-07"); assert.equal(pinned.days[0].items.find((i) => i.id === "monshut").flag, "closed_day");
  // 예약 시각을 정한 자동 배정 장소는 여는 날이 없어도 그 날에 둔다
  const fixedOnly = gen(["2027-06-07"], { fixed: { monshut: "11:00" } });
  assert.equal(fixedOnly.days[0].items.find((i) => i.id === "monshut").flag, "closed_day"); assert.deepEqual(fixedOnly.overflow, []);
});
test("placeDay: 시작·마감(끝 시각 기준, D-084), 확인 필요 표시, 초과분", () => {
  const d = placeDay({ start: "09:00", end: "22:00", places: P.map((p) => ({ p, dwell: dwellOf(p) })), origin: { lat: 40.4169, lon: -3.7033 }, travel, meals: ["normal"] });
  const items = d.items.filter((i) => i.kind === "place");
  assert.ok(items.every((i) => i.start >= toMin("09:00") && (i.meal === "dinner" ? i.start <= toMin("20:30") && !("overMin" in i) : i.end <= toMin("22:00")))); // 끝이 마감을 넘는 장소는 없다. 저녁이 된 식당만 저녁을 시작할 수 있는 시각(20:30)까지 시작하면 놓는다(식사가 마감을 넘겨 끝날 수 있다, D-143)
  assert.ok(items.some((i) => i.flag === "no_hours")); // 참고값 없는 장소
  assert.ok(d.items.some((i) => i.kind === "meal"));
  assert.ok(items.length + d.overflow.length === P.length);
  // 마감 09:30: 09:00에 시작해도 180분짜리는 마감 안에 끝나지 않아 모두 초과분(D-084. D-024에서는 첫 항목이 들어갔다)
  const short = placeDay({ start: "09:00", end: "09:30", places: P.slice(0, 3).map((p) => ({ p, dwell: 180 })), origin: { lat: 40.4138, lon: -3.6921 }, travel, meals: [] });
  assert.equal(short.items.filter((i) => i.kind === "place").length, 0); assert.equal(short.overflow.length, 3);
  // 21:30에 1시간짜리: 마감 22:00이면 넣지 않고(끝 22:30 > 22:00), 마감 22:30이면 넣는다(끝이 마감과 같으면 든다)
  const late = placeDay({ start: "21:30", end: "22:00", places: [{ p: P[1], dwell: 60 }], origin: { lat: 40.4150, lon: -3.6840 }, travel, meals: [] });
  assert.equal(late.items.length, 0); assert.deepEqual(late.overflow, ["retiro"]);
  const late2 = placeDay({ start: "21:30", end: "22:30", places: [{ p: P[1], dwell: 60 }], origin: { lat: 40.4150, lon: -3.6840 }, travel, meals: [] });
  assert.equal(late2.items.length, 1); assert.equal(late2.items[0].end, toMin("22:30"));
});
test("generate: 배치된 장소는 그 날에, 나머지는 도시 묶음으로, 넘친 곳은 시간이 남는 날이나 초과분으로", () => {
  const all = new Map(P.map((p) => [p.id, p]));
  const r = generate({ days: [{ date: "2027-05-01", cityId: "Q2807", origin: { lat: 40.4169, lon: -3.7033 } }, { date: "2027-05-02", cityId: "Q2807", origin: { lat: 40.4169, lon: -3.7033 } }], placesByCity: { Q2807: P, __all: all }, assigned: { "2027-05-02": ["debod"] }, travelFor: () => travel, meals: ["normal"], dayStart: "09:00", dayEnd: "22:00" });
  assert.equal(r.days.length, 2); assert.deepEqual(r.days[0].origin, { lat: 40.4169, lon: -3.7033 });
  const day2 = r.days[1].items.filter((i) => i.kind === "place").map((i) => i.id); assert.ok(day2.includes("debod"));
  const placed = r.days.flatMap((d) => d.items.filter((i) => i.kind === "place").map((i) => i.id)); assert.equal(new Set(placed).size, placed.length);
  assert.equal(placed.length + r.overflow.length, P.length);
  const r2 = generate({ days: [{ date: "2027-05-01", cityId: "Q2807", origin: { lat: 40.4169, lon: -3.7033 } }, { date: "2027-05-02", cityId: "Q2807", origin: { lat: 40.4169, lon: -3.7033 } }], placesByCity: { Q2807: P, __all: all }, assigned: { "2027-05-02": ["debod"] }, travelFor: () => travel, meals: ["normal"], dayStart: "09:00", dayEnd: "22:00" });
  assert.deepEqual(r, r2);
  assert.equal(toHHMM(toMin("13:05")), "13:05");
});

// 고정 입력: 마드리드 10일 여행의 추천 54곳(앱의 "추천 모두 담기" 결과). expected는 구간 기억을 넣기 전 엔진의 출력이었고(T-052),
// 마감을 장소의 끝 시각에 적용하도록 바꾸며(D-084, T-084) 바뀐 엔진의 출력으로 다시 만들었다(배치 42곳·초과분 12곳 → 36곳·18곳).
// 날 고르기와 저녁 범위를 바꾸며(D-089, T-089) 다시 만들었다(36곳·18곳 → 32곳·22곳). 줄어든 까닭: 저녁 칸이 10일 중 5일 → 10일 모두에 생겨 하루 90분씩 장소가 들어갈 시간이 줄었다.
// 영업시간을 요일별로 읽으며(D-099, T-107) 다시 만들었다(32곳·22곳 그대로, 놓이는 날과 시각이 바뀜).
// 점심 칸을 저녁처럼 미리 비워 두며(D-100, T-108) 다시 만들었다(32곳·22곳 → 30곳·24곳). 줄어든 까닭: 점심이 없던 2일(1·2일째, 걸어서 2시간 반 걸리는 구간이 낀 날)에 점심이 생기고, 14:30을 넘겨 시작하던 점심 2일(4·10일째)이 12:30으로 당겨졌다.
// 끼니 시각을 바꾸며(D-143, T-147: 점심 13:00~15:00, 저녁 20:00~22:00) 다시 만들었다(30곳·24곳 그대로. 4일째와 10일째의 순서와 시각이 바뀌었고 열흘 모두 점심과 저녁이 있다).
// 이 입력에는 점수가 없어(모두 0점) 무엇을 뺄지는 ID 순으로 정해진다
test("generate: 장소가 많아도 같은 구간의 이동 계산은 한 번만 하고 일정은 고정 출력과 같다(T-052)", () => {
  const fx = JSON.parse(readFileSync(new URL("./fixtures/madrid54.json", import.meta.url), "utf8"));
  const km = (a, b) => { const p = Math.PI / 180, x = Math.sin((b.lat - a.lat) * p / 2) ** 2 + Math.cos(a.lat * p) * Math.cos(b.lat * p) * Math.sin((b.lon - a.lon) * p / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
  let calls = 0; const tr = (a, b) => { calls++; const d = km(a, b); return { min: Math.round(d * 14), mode: "walk", m: Math.round(d * 1000) }; };
  const days = Array.from({ length: 10 }, (_, i) => ({ date: `2027-05-${String(i + 1).padStart(2, "0")}`, cityId: "Q2807", origin: { lat: 40.4169, lon: -3.7033 } }));
  const r = generate({ days, placesByCity: { Q2807: fx.places, __all: new Map(fx.places.map((p) => [p.id, p])) }, travelFor: () => tr, meals: ["normal"], dayStart: "09:00", dayEnd: "22:00" });
  const got = { days: r.days.map((d) => d.items.filter((i) => i.kind === "place").map((i) => [i.id, i.start])), overflow: r.overflow.map((o) => o.id) };
  assert.deepEqual(got, fx.expected);
  const n = fx.places.length;
  assert.ok(calls <= n * n, `이동 계산 ${calls}회: 구간 수(장소 쌍 n(n-1) + 출발지 n = ${n * n})를 넘으면 안 된다`); // 고치기 전에는 30,047회
});
test("memoTravel: 같은 구간은 한 번만 계산하고, id가 없는 출발지는 좌표로 구분한다", () => {
  let calls = 0; const t = memoTravel((a, b) => { calls++; return { min: 1 }; });
  const o1 = { lat: 1, lon: 2 }, o2 = { lat: 1, lon: 3 }, x = { id: "x", lat: 0, lon: 0 }, y = { id: "y", lat: 0, lon: 1 };
  t(o1, x); t(o1, x); t(o2, x); t(x, y); t(y, x); t(x, y);
  assert.equal(calls, 4);
});

// 묶음 13: 배치 화면의 자동 배정. 고정 입력은 마드리드 추천 54곳
test("spreadOverDays: 하루 용량을 넘지 않게 날짜에 나누고, 남는 곳은 미배치로 돌려준다", () => {
  const fx = JSON.parse(readFileSync(new URL("./fixtures/madrid54.json", import.meta.url), "utf8"));
  const dates = Array.from({ length: 10 }, (_, i) => `2027-05-${String(i + 1).padStart(2, "0")}`);
  const r = spreadOverDays(fx.places, dates, 4);
  const placed = Object.values(r.byDate).flat();
  assert.ok(Object.values(r.byDate).every((ids) => ids.length >= 1 && ids.length <= 4));
  assert.equal(placed.length, 40); assert.equal(r.rest.length, 14); // 10일 × 4곳
  assert.equal(new Set([...placed, ...r.rest]).size, 54); // 빠지거나 겹친 장소가 없다
  assert.deepEqual(spreadOverDays(fx.places, dates, 4), r); // 같은 입력에 같은 결과
  const few = spreadOverDays(fx.places.slice(0, 6), dates.slice(0, 3), 4);
  assert.equal(Object.values(few.byDate).flat().length, 6); assert.deepEqual(few.rest, []);
  assert.deepEqual(spreadOverDays(fx.places.slice(0, 2), [], 4), { byDate: {}, rest: fx.places.slice(0, 2).map((p) => p.id) });
  // 하루 용량의 기본값은 6곳이다(D-098): 5일이면 30곳을 놓고 24곳이 남는다
  // 쉬는 날(D-099): 쉬는 날의 묶음에 든 곳은 자리가 남은 여는 날의 묶음으로 간다. 옮길 곳이 없으면 그대로 둔다
  const eight = fx.places.slice(0, 8), base8 = spreadOverDays(eight, dates.slice(0, 3), 4, () => false);
  const [dx, [x]] = Object.entries(base8.byDate)[0]; // 쉬는 날을 가리지 않을 때 첫 날짜에 놓이는 한 곳
  const moved = spreadOverDays(eight, dates.slice(0, 3), 4, (p, date) => date === dx && p.id === x);
  assert.ok(base8.byDate[dx].includes(x) && !(moved.byDate[dx] || []).includes(x)); assert.ok(Object.values(moved.byDate).flat().includes(x));
  assert.equal(Object.values(moved.byDate).flat().length + moved.rest.length, 8);
  const stuck = spreadOverDays(eight, dates.slice(0, 3), 4, (p) => p.id === x); assert.ok(stuck.byDate[dx].includes(x)); // 모든 날이 쉬는 날이면 그대로 둔다
  const six = spreadOverDays(fx.places, dates.slice(0, 5));
  assert.deepEqual(six, spreadOverDays(fx.places, dates.slice(0, 5), 6));
  assert.ok(Object.values(six.byDate).every((ids) => ids.length <= 6)); assert.equal(Object.values(six.byDate).flat().length, 30); assert.equal(six.rest.length, 24);
});

// T-081: "이 날 다시 만들기"(다른 날은 지난 일정의 순서로 고정, lockedOrder)에서 장소가 일정과 초과분 어디에도 남지 않던 결함(E4 4절 9항)
const km54 = (a, b) => { const p = Math.PI / 180, x = Math.sin((b.lat - a.lat) * p / 2) ** 2 + Math.cos(a.lat * p) * Math.cos(b.lat * p) * Math.sin((b.lon - a.lon) * p / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
const tr54 = (a, b) => { const d = km54(a, b); return { min: Math.round(d * 14), mode: "walk", m: Math.round(d * 1000) }; };
const placeIds = (d) => d.items.filter((i) => i.kind === "place").map((i) => i.id);

test("generate: 하루만 다시 만들면 순서가 고정된 날은 그대로 두고, 새 장소는 다시 만드는 날이나 초과분에 남는다(T-081)", () => {
  const fx = JSON.parse(readFileSync(new URL("./fixtures/madrid54.json", import.meta.url), "utf8"));
  const all = new Map(fx.places.map((p) => [p.id, p]));
  const days = Array.from({ length: 10 }, (_, i) => ({ date: `2027-05-${String(i + 1).padStart(2, "0")}`, cityId: "Q2807", origin: { lat: 40.4169, lon: -3.7033 } }));
  const common = { travelFor: () => tr54, meals: ["normal"], dayStart: "09:00", dayEnd: "22:00" };
  // 지난 일정: 앞 44곳으로 만든다. 그 뒤 10곳을 새로 골랐다
  const prev = generate({ ...common, days, placesByCity: { Q2807: fx.places.slice(0, 44), __all: all } });
  const added = fx.places.slice(44).map((p) => p.id);
  // 2일째만 다시 만들기: 앱(1판 runGenerate, 2판 controller.runGenerate)처럼 다른 날은 지난 일정의 순서로 고정하고 배치에 넣는다
  const days2 = days.map((d, i) => (i === 1 ? { ...d } : { ...d, lockedOrder: placeIds(prev.days[i]) }));
  const assigned = Object.fromEntries(days2.filter((d) => d.lockedOrder).map((d) => [d.date, d.lockedOrder]));
  const r = generate({ ...common, days: days2, placesByCity: { Q2807: fx.places, __all: all }, assigned });
  days2.forEach((d, i) => { if (d.lockedOrder) assert.deepEqual(placeIds(r.days[i]), d.lockedOrder, `${i + 1}일째는 순서 그대로`); });
  const placed = r.days.flatMap(placeIds), over = r.overflow.map((o) => o.id);
  assert.equal(new Set([...placed, ...over]).size, placed.length + over.length); // 겹친 장소 없음
  assert.equal(placed.length + over.length, fx.places.length); // 고치기 전에는 고정된 날로 나뉜 장소가 빠졌다
  const day2 = new Set(placeIds(r.days[1]));
  assert.ok(added.every((id) => day2.has(id) || over.includes(id)), "새 장소는 2일째나 초과분에");
  assert.ok(added.some((id) => day2.has(id)), "새 장소 일부는 2일째에 들어간다");
});

test("generate: 다시 만드는 날에 들지 못한 장소는 순서가 고정된 다음 날로 넘기지 않고 초과분으로, 날이 모두 고정된 도시의 새 장소도 초과분으로(T-081)", () => {
  const b1 = mk("b1", 40.4200, -3.7000), b2 = mk("b2", 40.4210, -3.7010);
  const all = new Map([...P, b1, b2].map((p) => [p.id, p]));
  const O = { lat: 40.4169, lon: -3.7033 };
  const days = [{ date: "2027-05-01", cityId: "Q2807", origin: O }, { date: "2027-05-02", cityId: "Q2807", origin: O, lockedOrder: ["debod"] }, { date: "2027-05-03", cityId: "B", origin: O, lockedOrder: ["b1"] }];
  const r = generate({ days, placesByCity: { Q2807: P, B: [b1, b2], __all: all }, assigned: { "2027-05-02": ["debod"], "2027-05-03": ["b1"] }, travelFor: () => travel, meals: [], dayStart: "09:00", dayEnd: "12:00" });
  // 마감 12:00(T-084에서 11:00을 고침): 끝 시각 기준(D-084)에서도 순서가 고정된 2일째의 debod(09:24–11:39)가 들어가고 1일째는 넘친다
  assert.ok(r.days[0].overflow.length > 0, "1일째에 들지 못한 장소가 있는 입력");
  assert.deepEqual(placeIds(r.days[1]), ["debod"]); // 넘친 장소를 받지 않는다
  assert.deepEqual(placeIds(r.days[2]), ["b1"]); // 새 장소 b2를 받지 않는다
  const over = r.overflow.map((o) => o.id);
  assert.ok(r.days[0].overflow.every((id) => over.includes(id)), "1일째에 들지 못한 장소는 초과분");
  assert.deepEqual(r.overflow.find((o) => o.id === "b2"), { id: "b2", reason: "시간 부족" });
  const placed = r.days.flatMap(placeIds);
  assert.equal(new Set([...placed, ...over]).size, P.length + 2); assert.equal(placed.length + over.length, P.length + 2);
  assert.deepEqual(generate({ days, placesByCity: { Q2807: P, B: [b1, b2], __all: all }, assigned: { "2027-05-02": ["debod"], "2027-05-03": ["b1"] }, travelFor: () => travel, meals: [], dayStart: "09:00", dayEnd: "12:00" }), r); // 결정적
});

test("placeDay: 고정된 순서(order)에 들지 않은 장소는 버리지 않고 초과분으로 돌린다(T-081 안전장치)", () => {
  const d = placeDay({ start: "09:00", end: "22:00", places: P.slice(0, 3).map((p) => ({ p, dwell: 60 })), origin: { lat: 40.4169, lon: -3.7033 }, travel, meals: [], order: [2, 0] });
  assert.deepEqual(d.items.filter((i) => i.kind === "place").map((i) => i.id), [P[2].id, P[0].id]); // 고정된 순서 그대로
  assert.deepEqual(d.overflow, [P[1].id]);
});

// 고정값: 2도시 10일(앞 5일 A, 뒤 5일 B) 54곳 전체 생성의 고치기 전 엔진 출력("장소id@시작 분"). 전체 다시 만들기에는 고정된 순서가 없으므로 같아야 한다
// 기대값은 T-081 고치기 전 엔진의 출력이었고, D-084(마감은 끝 시각 기준, T-084)로 바뀐 엔진의 출력으로 다시 만들었다.
// D-089(날 고르기·저녁 범위, T-089)로 다시 만들었다(배치 31곳·초과분 23곳 → 33곳·21곳). 점수가 없는 입력이라 모두 0점이다
// D-099(요일별 영업시간, T-107)로 다시 만들었다(33곳·21곳 그대로, 놓이는 날과 시각이 바뀜: 05-03과 05-10이 월요일이라 월요일에 쉬는 곳이 다른 날로 간다)
// D-100(점심 칸, T-108)으로 다시 만들었다(33곳·21곳 → 32곳·22곳: 점심이 없던 1일째에 점심이 생기고, 14:30을 넘기던 2·7·9일째의 점심이 12:30으로 당겨졌다)
// D-101(날 사이 고르기, T-109)로 다시 만들었다(32곳·22곳 그대로: 4곳이 놓여 20:29에 끝나던 3일째의 Q1070622가 18:19에 끝나던 5일째로 갔다)
// D-143(끼니 시각, T-147)으로 다시 만들었다(32곳·22곳 → 31곳·23곳: 9일째의 Q5117114가 빠졌다. 점심이 13:00부터라 2·3일째의 뒤쪽 시각이 30분 밀리고 7일째는 점심이 둘째 장소 뒤로 갔다)
test("generate: 2도시 10일 전체 다시 만들기의 고정 출력(T-081, D-089·D-099·D-100·D-101·D-143으로 다시 만듦)", () => {
  const fx = JSON.parse(readFileSync(new URL("./fixtures/madrid54.json", import.meta.url), "utf8"));
  const s = [...fx.places].sort((a, b) => a.lon - b.lon || (a.id < b.id ? -1 : 1));
  const days = Array.from({ length: 10 }, (_, i) => ({ date: `2027-05-${String(i + 1).padStart(2, "0")}`, cityId: i < 5 ? "A" : "B", origin: { lat: 40.4169, lon: -3.7033 } }));
  const r = generate({ days, placesByCity: { A: s.slice(0, 27), B: s.slice(27), __all: new Map(fx.places.map((p) => [p.id, p])) }, travelFor: () => tr54, meals: ["normal"], dayStart: "09:00", dayEnd: "22:00" });
  const got = { days: r.days.map((d) => d.items.filter((i) => i.kind === "place").map((i) => `${i.id}@${i.start}`).join(" ")), overflow: r.overflow.map((o) => o.id).join(" ") };
  assert.deepEqual(got, {
    days: [
      "Q604921@696 Q1368571@973",
      "Q976019@557 Q1140249@859 Q1046524@1085",
      "Q3109752@570 Q49101402@885 Q1367970@1031",
      "Q2473884@630 Q2838423@896 Q3845616@1055",
      "Q1123493@545 Q171517@688 Q1070622@950 Q1687025@1060",
      "Q2982559@545 Q5117080@692 Q876383@908 Q1164358@1093",
      "Q1849031@554 Q1352282@697 Q1592523@971",
      "Q160112@600 Q1794858@859 Q1131807@1048",
      "Q756621@593 Q2054035@941",
      "Q3321632@548 Q4889526@731 Q5117102@943 Q3889284@1082",
    ],
    overflow: "Q205524 Q211250 Q2268271 Q2568412 Q3288223 Q3682887 Q3827251 Q4407295 Q5117018 Q5117097 Q6770825 Q7415013 Q2079615 Q2420025 Q2628455 Q2917041 Q3321174 Q3567521 Q3891623 Q460889 Q5117114 Q570665 Q7131757",
  });
});

// D-084(T-084): 하루 마감은 장소의 끝 시각에 적용한다. 예약 시각을 정한 장소(고정 항목)만 시작 시각에 적용한다
const ma = mk("ma", 40.4170, -3.7030, "museum"), mb = mk("mb", 40.4175, -3.7025, "museum"); // 출발지 바로 옆 박물관 두 곳(체류 180분)
const O84 = { lat: 40.4169, lon: -3.7033 };
const gen84 = (days, extra = {}) => generate({ days, placesByCity: { Q2807: [ma, mb], __all: new Map([ma, mb].map((p) => [p.id, p])) }, assigned: { "2027-05-01": ["ma", "mb"] }, travelFor: () => travel, meals: [], dayStart: "09:00", dayEnd: "13:00", ...extra });

test("generate: 끝이 마감을 넘는 장소는 같은 도시의 시간이 남는 날로 옮긴다(D-084, D-089)", () => {
  const r = gen84([{ date: "2027-05-01", cityId: "Q2807", origin: O84 }, { date: "2027-05-02", cityId: "Q2807", origin: O84 }]);
  assert.deepEqual(placeIds(r.days[0]), ["ma"]); // mb는 12:0x에 시작할 수 있지만 끝(15:0x)이 마감 13:00을 넘는다
  assert.deepEqual(placeIds(r.days[1]), ["mb"]);
  assert.deepEqual(r.overflow, []);
  assert.ok(r.days.every((d) => d.items.every((i) => i.end <= toMin("13:00")) && d.summary.end <= toMin("13:00"))); // 하루 요약의 끝도 마감 안
});

test("generate: 옮길 날이 없으면(그 도시의 날이 하루뿐) 끝이 마감을 넘는 장소는 초과분으로(D-084)", () => {
  const r = gen84([{ date: "2027-05-01", cityId: "Q2807", origin: O84 }, { date: "2027-05-02", cityId: "B", origin: O84 }]);
  assert.deepEqual(placeIds(r.days[0]), ["ma"]);
  assert.deepEqual(r.overflow, [{ id: "mb", reason: "시간 부족" }]);
});

test("generate: 예약 시각을 정한 장소는 시작 시각에 마감을 적용한다(끝이 마감을 넘어도 넣는다, D-084)", () => {
  const r = gen84([{ date: "2027-05-01", cityId: "Q2807", origin: O84 }], { fixed: { mb: "12:30" } });
  assert.deepEqual(placeIds(r.days[0]), ["ma", "mb"]);
  const it = r.days[0].items.find((i) => i.id === "mb");
  assert.equal(it.start, toMin("12:30")); assert.equal(it.end, toMin("15:30")); assert.equal(it.fixed, true);
  assert.deepEqual(r.overflow, []);
  // 예약 시각이 마감 뒤면 넣지 않는다
  const r2 = gen84([{ date: "2027-05-01", cityId: "Q2807", origin: O84 }], { fixed: { mb: "13:30" } });
  assert.deepEqual(placeIds(r2.days[0]), ["ma"]); assert.deepEqual(r2.overflow, [{ id: "mb", reason: "시간 부족" }]);
});

// D-089(T-089): 날 고르기에 하루에 들어가는 양과 점수를 쓴다. 저녁은 18:00~22:00 범위에서 그날 일정과 가장 잘 맞는 자리에 둔다
// 고정 입력 madrid12·barcelona20: 실제 데이터의 추천 목록과 E2 인기 점수. 중립 검증(2026-12-13)에서 하루가 비는데 대표 명소가 빠진 입력이다
const fxOf = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8"));
// E3 도시 안 이동(걷기·대중교통 색인 없이: 걷는 길 1.5km까지 걷기, 그 위는 택시 추정). 이동 시간은 E4의 입력이라 고정 입력과 함께 묶어 둔다:
// 아래 고정 출력은 도보 한계가 1.5km일 때(D-023) 만든 것이고, 앱의 한계는 2.5km로 올랐다(D-103, E3 4절 7항. 한계 자체는 e3.test.js가 본다)
const FX_WALK_M = 1500;
const legT = (a, b) => { const o = cityLeg(a, b, {}).options; return o[0].m <= FX_WALK_M ? o[0] : [...o].sort((x, y) => x.min - y.min)[0]; };
const dayList = (fx) => Array.from({ length: fx.days }, (_, i) => ({ date: `2027-05-${String(i + 1).padStart(2, "0")}`, cityId: fx.cityId, origin: fx.origin }));
const gen89 = (fx, extra = {}) => { const all = new Map(fx.places.map((p) => [p.id, p])); return { all, r: generate({ days: dayList(fx), placesByCity: { [fx.cityId]: fx.places, __all: all }, travelFor: () => legT, meals: ["normal"], dayStart: "09:00", dayEnd: "22:00", scoreOf: (p) => p.score, ...extra }) }; };
const dinners = (d) => d.items.filter((i) => i.kind === "meal" && i.meal === "dinner"); // 저녁 칸(저녁이 된 식당은 세지 않는다, D-100)
const noOverlap = (d) => d.items.every((it, i) => i === 0 || it.start >= d.items[i - 1].end);

test("generate: 하루가 비는데 대표 명소가 빠지지 않는다. 점수 상위 5곳은 일정에 들고 빠지는 곳은 점수가 낮은 곳이다(D-089)", () => {
  // 고치기 전(같은 입력): 마드리드 1+3+4 = 8곳, 초과분 프라도(Q160112)·티센(Q176251)·왕궁(Q171517)·레티로(Q1131807). 바르셀로나 1+2+4+5+3 = 15곳, 초과분에 사그라다 파밀리아(Q48435) 포함 5곳
  const cases = [["madrid12", [3, 4, 3], ["Q1140249", "Q1131807"]], ["barcelona20", [3, 4, 4, 3, 4], ["Q630630", "Q861252"]]];
  for (const [name, perDay, over] of cases) {
    const fx = fxOf(name); const { r } = gen89(fx);
    const placed = r.days.flatMap(placeIds), ov = r.overflow.map((o) => o.id);
    assert.equal(new Set([...placed, ...ov]).size, fx.places.length, `${name}: 겹친 장소 없음`); assert.equal(placed.length + ov.length, fx.places.length, `${name}: 빠진 장소 없음`);
    const top5 = [...fx.places].sort((a, b) => b.score - a.score).slice(0, 5).map((p) => p.id);
    assert.ok(top5.every((id) => placed.includes(id)), `${name}: 점수 상위 5곳은 일정에`);
    assert.deepEqual(r.days.map((d) => d.summary.places), perDay, `${name}: 날마다 놓인 수`);
    assert.deepEqual(ov, over, `${name}: 초과분(점수가 높은 순)`);
    const score = new Map(fx.places.map((p) => [p.id, p.score]));
    assert.ok(Math.max(...ov.map((id) => score.get(id))) < Math.max(...placed.map((id) => score.get(id))), `${name}: 초과분의 점수는 일정의 가장 높은 점수보다 낮다`);
    assert.ok(r.overflow.every((o) => o.reason === "시간 부족"));
    assert.deepEqual(gen89(fx).r, r, `${name}: 같은 입력에 같은 결과`);
  }
});

test("generate: 초과분의 어떤 곳도 어느 날에 더하면 그날이 넘친다(들어갈 자리가 있는데 빠진 곳 0, D-089)", () => {
  for (const name of ["madrid12", "barcelona20"]) {
    const fx = fxOf(name); const { r, all } = gen89(fx); const tf = memoTravel(legT);
    assert.ok(r.overflow.length > 0, `${name}: 초과분이 있는 입력`);
    for (const o of r.overflow) for (const d of r.days) {
      const ps = placeIds(d).concat([o.id]).map((id) => all.get(id));
      const x = placeDay({ start: "09:00", end: "22:00", places: ps.map((p) => ({ p, dwell: dwellOf(p) })), origin: d.origin, travel: tf, meals: ["normal"] });
      assert.ok(x.overflow.length > 0, `${name}: ${o.id}를 ${d.date}에 더하면 넘쳐야 한다`);
    }
  }
});

test("generate: 날마다 저녁 칸은 하나, 18:00 이후 시작해 22:00 전에 끝나고 다른 항목과 겹치지 않는다(D-089)", () => {
  for (const name of ["madrid12", "barcelona20", "madrid54"]) {
    const fx = fxOf(name); const r = name === "madrid54"
      ? generate({ days: Array.from({ length: 10 }, (_, i) => ({ date: `2027-05-${String(i + 1).padStart(2, "0")}`, cityId: "Q2807", origin: { lat: 40.4169, lon: -3.7033 } })), placesByCity: { Q2807: fx.places, __all: new Map(fx.places.map((p) => [p.id, p])) }, travelFor: () => tr54, meals: ["normal"], dayStart: "09:00", dayEnd: "22:00" })
      : gen89(fx).r;
    for (const d of r.days) {
      const dn = dinners(d); assert.equal(dn.length, 1, `${name} ${d.date}: 저녁 칸 하나`); // 고치기 전: madrid12 3일 중 1일, barcelona20 5일 중 1일, madrid54 10일 중 5일
      assert.ok(dn[0].start >= toMin("18:00") && dn[0].end <= toMin("22:00") && dn[0].end - dn[0].start === 90, `${name} ${d.date}: 저녁 범위 안 90분`);
      assert.ok(noOverlap(d), `${name} ${d.date}: 겹치는 항목 없음`);
      assert.ok(d.items.every((i) => i.end <= toMin("22:00")) && d.summary.end <= toMin("22:00"), `${name} ${d.date}: 모두 마감 안`);
    }
  }
});

test("generate: 점수가 낮은 곳부터 빠지고, 점수가 없으면 ID 순, 사용자가 날짜를 정한 곳은 점수가 낮아도 그날에 남는다(D-089)", () => {
  // 출발지 옆 박물관 세 곳(체류 180분씩), 하루 09:00~13:00이라 한 곳만 든다
  const O = { lat: 40.4169, lon: -3.7033 }; const hi = mk("m_hi", 40.4170, -3.7030, "museum"), mid = mk("m_mid", 40.4172, -3.7028, "museum"), low = mk("m_low", 40.4174, -3.7026, "museum");
  const sc = { m_hi: 0.9, m_mid: 0.5, m_low: 0.1 }; const list = [low, mid, hi]; const all = new Map(list.map((p) => [p.id, p]));
  const g = (extra = {}) => generate({ days: [{ date: "2027-05-01", cityId: "Q2807", origin: O }], placesByCity: { Q2807: list, __all: all }, travelFor: () => travel, meals: [], dayStart: "09:00", dayEnd: "13:00", scoreOf: (p) => sc[p.id], ...extra });
  const r = g(); assert.deepEqual(placeIds(r.days[0]), ["m_hi"]); assert.deepEqual(r.overflow.map((o) => o.id), ["m_mid", "m_low"]); // 초과분은 점수가 높은 순
  const r0 = g({ scoreOf: undefined }); assert.deepEqual(placeIds(r0.days[0]), ["m_hi"]); assert.deepEqual(r0.overflow.map((o) => o.id), ["m_low", "m_mid"]); // 점수가 없으면 ID 순("m_hi" < "m_low" < "m_mid")
  const rn = g({ scoreOf: () => NaN }); assert.deepEqual(rn, r0); // 숫자가 아닌 점수는 0으로 본다
  const rp = g({ assigned: { "2027-05-01": ["m_low"] } }); assert.deepEqual(placeIds(rp.days[0]), ["m_low"]); assert.deepEqual(rp.overflow.map((o) => o.id), ["m_hi", "m_mid"]); // 날짜를 정한 곳은 자리를 비키지 않는다
  // 실제 입력에서도: 초과분이던 두 곳(레티로, 데보드)을 사용자가 날짜에 두면 그날에 남는다
  const fx = fxOf("madrid12"); const { r: r2 } = gen89(fx, { assigned: { "2027-05-01": ["Q1131807"], "2027-05-03": ["Q1140249"] } });
  assert.ok(placeIds(r2.days[0]).includes("Q1131807")); assert.ok(placeIds(r2.days[2]).includes("Q1140249"));
  const placed = r2.days.flatMap(placeIds), ov = r2.overflow.map((o) => o.id); assert.equal(new Set([...placed, ...ov]).size, 12); assert.equal(placed.length + ov.length, 12);
});

test("generate: 넘친 곳은 앞날이든 뒷날이든 시간이 남는 날로 가고, 순서가 고정된 날에서 밀린 곳도 버리지 않는다(D-089, T-081)", () => {
  const d1 = { date: "2027-05-01", cityId: "Q2807", origin: O84 }, d2 = { date: "2027-05-02", cityId: "Q2807", origin: O84 };
  const g = (days, assigned) => generate({ days, placesByCity: { Q2807: [ma, mb], __all: new Map([ma, mb].map((p) => [p.id, p])) }, assigned, travelFor: () => travel, meals: [], dayStart: "09:00", dayEnd: "13:00" });
  // 둘 다 2일째에 둠: mb는 2일째에 들지 못한다. 고치기 전에는 다음 날이 없어 초과분이었고, 이제 비어 있는 1일째로 간다
  const r = g([d1, d2], { "2027-05-02": ["ma", "mb"] });
  assert.deepEqual(placeIds(r.days[1]), ["ma"]); assert.deepEqual(placeIds(r.days[0]), ["mb"]); assert.deepEqual(r.overflow, []); assert.deepEqual(r.days[1].overflow, ["mb"]);
  // 2일째의 순서가 고정된 경우("이 날 다시 만들기"의 다른 날)에도 밀린 mb는 열린 1일째로 간다
  const rl = g([d1, { ...d2, lockedOrder: ["ma", "mb"] }], { "2027-05-02": ["ma", "mb"] });
  assert.deepEqual(placeIds(rl.days[1]), ["ma"]); assert.deepEqual(placeIds(rl.days[0]), ["mb"]); assert.deepEqual(rl.overflow, []);
  // 열린 날이 없으면 초과분
  const rx = g([{ ...d1, lockedOrder: [] }, { ...d2, lockedOrder: ["ma", "mb"] }], { "2027-05-02": ["ma", "mb"] });
  assert.deepEqual(placeIds(rx.days[0]), []); assert.deepEqual(placeIds(rx.days[1]), ["ma"]); assert.deepEqual(rx.overflow, [{ id: "mb", reason: "시간 부족" }]);
});

test("placeDay: 저녁 칸은 범위 안에 한 번. 장소가 없는 날, 일찍 끝나는 날, 저녁 시간대에 식당이 있는 날에는 두지 않는다(D-089)", () => {
  const O = { lat: 40.4169, lon: -3.7033 }; const pd = (places, extra = {}) => placeDay({ start: "09:00", end: "22:00", places, origin: O, travel, meals: ["normal"], ...extra });
  const d = pd(P.filter((p) => !isEatery(p)).map((p) => ({ p, dwell: dwellOf(p) }))); const dn = dinners(d); // 식당을 빼고 본다(식당이 있으면 그 식당이 저녁이 되어 저녁 칸이 없다)
  assert.equal(dn.length, 1); assert.ok(dn[0].start >= toMin("20:00") && dn[0].end <= toMin("22:00")); assert.equal(dn[0].end - dn[0].start, 90); assert.ok(noOverlap(d));
  const dl = dinners(pd(P.slice(0, 3).map((p) => ({ p, dwell: 60 })), { meals: ["light"] })); assert.equal(dl.length, 1); assert.equal(dl[0].end - dl[0].start, 75);
  assert.deepEqual(pd([]).items, []); // 장소가 없는 날
  const early = pd(P.slice(0, 2).map((p) => ({ p, dwell: 60 })), { end: "19:00" }); // 18:00~19:00에는 90분이 들어가지 않는다
  assert.equal(dinners(early).length, 0); assert.equal(early.items.filter((i) => i.kind === "place").length, 2);
  const lastFit = pd(P.slice(0, 2).map((p) => ({ p, dwell: 60 })), { end: "19:30" }); // 18:00~19:30에는 꼭 맞게 들어간다
  assert.deepEqual(dinners(lastFit).map((i) => [i.start, i.end]), [[toMin("18:00"), toMin("19:30")]]);
  const eat = pd([{ p: P[0], dwell: 180 }, { p: P[6], dwell: 90, fixedAt: toMin("19:00") }]); // 19:00에 예약한 식당이 저녁이다(D-100부터 그 항목에 meal이 붙는다)
  assert.equal(dinners(eat).length, 0); const e1 = eat.items.find((i) => i.id === "eat1"); assert.equal(e1.start, toMin("19:00")); assert.equal(e1.meal, "dinner");
});

test("placeDay: 저녁 칸의 자리는 그날 일정에 맞춘다. 예약을 밀거나 빼지 않고, 일찍 닫는 곳은 저녁보다 먼저 간다(D-089)", () => {
  const O = { lat: 40.4169, lon: -3.7033 }; const pd = (places, extra = {}) => placeDay({ start: "09:00", end: "22:00", places, origin: O, travel, meals: ["normal"], ...extra });
  // 18:30 예약(180분): 저녁을 앞에 두면 예약에 늦고(19:30 이후 시작), 뒤에는 22:00 전에 끝낼 자리가 없다 → 저녁 칸 없이 예약을 지킨다
  const a = pd([{ p: ma, dwell: 180, fixedAt: toMin("18:30") }]);
  assert.equal(dinners(a).length, 0); assert.equal(a.items.find((i) => i.id === "ma").start, toMin("18:30")); assert.deepEqual(a.overflow, []);
  // 19:00 예약(60분): 저녁은 예약 뒤(20:00~21:30)
  const b = pd([{ p: ma, dwell: 60, fixedAt: toMin("19:00") }]);
  assert.equal(b.items.find((i) => i.id === "ma").start, toMin("19:00")); assert.deepEqual(dinners(b).map((i) => [i.start, i.end]), [[toMin("20:00"), toMin("21:30")]]);
  // 20:30 예약(60분): 저녁은 예약 앞(18:00~19:30). 예약은 제시각에 시작한다
  const c = pd([{ p: ma, dwell: 60, fixedAt: toMin("20:30") }]);
  assert.equal(c.items.find((i) => i.id === "ma").start, toMin("20:30")); assert.deepEqual(dinners(c).map((i) => [i.start, i.end]), [[toMin("18:00"), toMin("19:30")]]);
  // 20:00에 닫는 프라도(120분)에 17시 넘어 닿는 날: 저녁을 먼저 두면 프라도가 마감을 넘긴다 → 프라도를 먼저 가고 저녁은 그 뒤
  const e = pd([{ p: P[4], dwell: 480 }, { p: P[0], dwell: 120 }]); const prado = e.items.find((i) => i.id === "prado"), de = dinners(e)[0];
  assert.equal(prado.flag, null); assert.ok(prado.end <= toMin("20:00")); assert.ok(de.start >= prado.end && de.end <= toMin("22:00"));
});

// T-097(D-094): 수정 뒤에는 걸린 날만 다시 계산한다(E4 4절 9항 "수정 뒤 다시 계산의 세부 규칙"). 고정 입력은 위 madrid12·barcelona20의 처음 일정이다
// madrid12 처음 일정: 1일째 마요르 광장(Q1123493) · 왕궁(Q171517) · 사르수엘라 궁(Q604921), 2일째 솔(Q427163) · 티센(Q176251) · 베르나베우(Q164027) · 몽클로아 궁(Q1367970),
//   3일째 레이나 소피아(Q460889) · 프라도(Q160112) · 왕립 학술원(Q11993457), 초과분 데보드 신전(Q1140249) · 레티로 공원(Q1131807)
const editBase = (fx, all) => ({ days: dayList(fx), getPlace: (id) => all.get(id), destOf: () => fx.cityId, travelFor: () => legT, meals: ["normal"], dayStart: "09:00", dayEnd: "22:00", scoreOf: (p) => p.score });
const overIds = (it) => it.overflow.map((o) => o.id);
const everyId = (it) => [...it.days.flatMap(placeIds), ...overIds(it)].sort();
const otherDaysSame = (prev, it, dates, msg) => prev.days.forEach((pd, i) => { if (!dates.includes(pd.date)) assert.equal(it.days[i], pd, msg); }); // 걸리지 않은 날은 지난 일정의 값 그대로(같은 객체)
const overSorted = (it, all) => overIds(it).every((id, i, a) => i === 0 || all.get(a[i - 1]).score >= all.get(id).score);
const D1 = "2027-05-01", D2 = "2027-05-02", D3 = "2027-05-03";

test("regenerateEdit 빼기: 그 날만 다시 계산한다. 남은 곳은 그 날에 있고, 빈 시간에는 초과분이 점수가 높은 것부터 든다(D-094)", () => {
  for (const name of ["madrid12", "barcelona20"]) {
    const fx = fxOf(name); const { all, r } = gen89(fx); const sel = fx.places.map((p) => p.id);
    for (const d of r.days) for (const x of placeIds(d)) {
      const rest = sel.filter((id) => id !== x);
      const o = regenerateEdit({ kind: "remove", id: x }, { ...editBase(fx, all), prev: r, selection: rest }); const it = o.itinerary;
      otherDaysSame(r, it, [d.date], `${name} ${x}: 다른 날은 그대로`); assert.deepEqual(o.changed, [d.date]);
      const day = it.days.find((dd) => dd.date === d.date);
      assert.ok(placeIds(d).filter((id) => id !== x).every((id) => placeIds(day).includes(id)), `${name} ${x}: 남은 곳은 그 날에`);
      assert.deepEqual(everyId(it), [...rest].sort(), `${name} ${x}: 뺀 곳 말고는 모두 남는다`);
      assert.deepEqual(o.lost, []); assert.deepEqual(o.moved, []); assert.equal(o.landed, null);
      assert.ok(o.entered.every((e) => e.date === d.date && overIds(r).includes(e.id)), `${name} ${x}: 들어온 곳은 지난 초과분에서`);
      assert.ok(noOverlap(day)); assert.ok(overSorted(it, all)); assert.ok(it.overflow.every((v) => v.reason === "시간 부족"));
    }
  }
  const fx = fxOf("madrid12"); const { all, r } = gen89(fx); const sel = fx.places.map((p) => p.id); const run = (x) => regenerateEdit({ kind: "remove", id: x }, { ...editBase(fx, all), prev: r, selection: sel.filter((id) => id !== x) });
  // 마요르 광장(1일째)을 빼면 초과분 가운데 점수가 높은 데보드 신전이 1일째에 든다
  const a = run("Q1123493"); assert.deepEqual(a.entered, [{ id: "Q1140249", date: D1 }]); assert.deepEqual(overIds(a.itinerary), ["Q1131807"]);
  // 솔(2일째, 45분)을 빼도 들어올 자리가 없다: 남은 곳의 순서 그대로 시각만 당긴다
  const b = run("Q427163"); assert.deepEqual(b.entered, []); assert.deepEqual(placeIds(b.itinerary.days[1]), ["Q176251", "Q164027", "Q1367970"]); assert.deepEqual(overIds(b.itinerary), ["Q1140249", "Q1131807"]);
  assert.ok(b.itinerary.days[1].items.find((i) => i.id === "Q176251").start <= r.days[1].items.find((i) => i.id === "Q176251").start);
  // 초과분에 있는 곳을 빼면 초과분에서만 지운다
  const c = run("Q1131807"); assert.deepEqual(c.changed, []); otherDaysSame(r, c.itinerary, [], "초과분 빼기: 날짜는 그대로"); assert.deepEqual(overIds(c.itinerary), ["Q1140249"]);
});

test("regenerateEdit 옮기기: 보내는 날과 받는 날만 다시 계산한다. 옮긴 곳은 받는 날에 들고, 밀려난 곳은 보내는 날의 빈 시간이나 초과분으로 간다(D-094)", () => {
  for (const name of ["madrid12", "barcelona20"]) {
    const fx = fxOf(name); const { all, r } = gen89(fx); const sel = fx.places.map((p) => p.id);
    for (const d of r.days) for (const x of placeIds(d)) for (const t of r.days) {
      if (t.date === d.date) continue;
      const o = regenerateEdit({ kind: "move", id: x, date: t.date }, { ...editBase(fx, all), prev: r, selection: sel, assigned: { [t.date]: [x] } }); const it = o.itinerary; const tag = `${name} ${x} → ${t.date}`;
      otherDaysSame(r, it, [d.date, t.date], `${tag}: 나머지 날은 그대로`); assert.deepEqual(o.changed, [t.date, d.date]);
      assert.equal(o.landed, true, tag); assert.ok(placeIds(it.days.find((dd) => dd.date === t.date)).includes(x), `${tag}: 옮긴 곳은 받는 날에`);
      assert.deepEqual(everyId(it), [...sel].sort(), `${tag}: 빠진 장소 없음`);
      assert.ok(o.moved.every((m) => m.from === t.date && m.to === d.date), `${tag}: 밀려난 곳은 보내는 날로만`);
      assert.ok(o.entered.every((e) => e.date === d.date && overIds(r).includes(e.id))); assert.ok(o.lost.every((id) => overIds(it).includes(id) && id !== x));
      assert.ok(it.days.every(noOverlap)); assert.ok(overSorted(it, all), `${tag}: 초과분은 점수가 높은 순`);
    }
  }
  const fx = fxOf("madrid12"); const { all, r } = gen89(fx); const sel = fx.places.map((p) => p.id);
  const run = (x, date, extra = {}) => regenerateEdit({ kind: "move", id: x, date }, { ...editBase(fx, all), prev: r, selection: sel, assigned: { [date]: [x] }, ...extra });
  // 왕궁을 1일째에서 2일째로: 2일째에서 밀려난 티센이 1일째의 빈 시간으로 간다
  const a = run("Q171517", D2); assert.deepEqual(a.moved, [{ id: "Q176251", from: D2, to: D1 }]); assert.deepEqual(a.lost, []); assert.deepEqual(a.entered, []); assert.deepEqual(overIds(a.itinerary), ["Q1140249", "Q1131807"]);
  // 사르수엘라 궁을 1일째에서 2일째로: 2일째에서 밀려난 몽클로아 궁은 초과분으로 가고, 1일째의 빈 시간에는 점수가 더 높은 데보드 신전이 든다
  const b = run("Q604921", D2); assert.deepEqual(b.lost, ["Q1367970"]); assert.deepEqual(b.entered, [{ id: "Q1140249", date: D1 }]); assert.deepEqual(overIds(b.itinerary), ["Q1367970", "Q1131807"]);
  // 초과분에 있던 레티로 공원을 1일째로: 1일째만 다시 계산한다. 직접 옮긴 곳이 남고 점수가 낮은 자동 배정 장소(사르수엘라 궁)가 자리를 비킨다
  const c = run("Q1131807", D1); assert.deepEqual(c.changed, [D1]); assert.equal(c.landed, true); otherDaysSame(r, c.itinerary, [D1], "초과분에서 옮기기"); assert.deepEqual(c.lost, ["Q604921"]); assert.deepEqual(overIds(c.itinerary), ["Q604921", "Q1140249"]);
  // 받는 날에 들지 못하면(머무는 시간 15시간) 초과분에 남고 landed가 false다. 그 날의 다른 곳은 그대로다
  const e = run("Q1131807", D1, { dwellOverrides: { Q1131807: 900 } }); assert.equal(e.landed, false); assert.deepEqual(placeIds(e.itinerary.days[0]), placeIds(r.days[0])); assert.deepEqual(overIds(e.itinerary), ["Q1140249", "Q1131807"]);
  // 같은 날로 옮기면 아무것도 다시 계산하지 않는다
  const f = run("Q1123493", D1); assert.deepEqual(f.changed, []); assert.equal(f.landed, true); otherDaysSame(r, f.itinerary, [], "같은 날"); assert.deepEqual(f.itinerary.overflow, r.overflow);
});

test("regenerateEdit 머무는 시간: 그 날의 순서를 지킨다. 늘려서 넘치면 바꾼 곳은 두고 다른 곳을 가장 적게, 점수가 낮은 것부터 뺀다(D-094, D-095)", () => {
  for (const name of ["madrid12", "barcelona20"]) {
    const fx = fxOf(name); const { all, r } = gen89(fx); const sel = fx.places.map((p) => p.id);
    // 견줄 기준: 그 목록을 그 순서로 하루에 놓았을 때 모두 드는가(엔진의 하루 배치를 그대로 쓴다)
    const fits = (date, list, dw) => { const pl = list.map((id) => all.get(id)); const g = generate({ days: [{ date, cityId: fx.cityId, origin: fx.origin, lockedOrder: list }], placesByCity: { __all: new Map(pl.map((q) => [q.id, q])), [fx.cityId]: pl }, assigned: { [date]: list }, dwellOverrides: dw, travelFor: () => legT, meals: ["normal"], dayStart: "09:00", dayEnd: "22:00", scoreOf: (q) => q.score }); return placeIds(g.days[0]).length === list.length; };
    for (const d of r.days) for (const x of placeIds(d)) {
      const cur = d.items.find((i) => i.id === x), min = cur.end - cur.start;
      for (const delta of [60, -30]) {
        const dw = { [x]: min + delta };
        const o = regenerateEdit({ kind: "dwell", id: x }, { ...editBase(fx, all), prev: r, selection: sel, dwellOverrides: dw }); const it = o.itinerary; const tag = `${name} ${x} ${delta}`;
        otherDaysSame(r, it, [d.date], `${tag}: 다른 날은 그대로`); assert.deepEqual(o.changed, [d.date]);
        const day = it.days.find((dd) => dd.date === d.date), kept = placeIds(day);
        assert.deepEqual(kept, placeIds(d).filter((id) => kept.includes(id)), `${tag}: 순서 그대로`);
        assert.deepEqual(everyId(it), [...sel].sort(), `${tag}: 빠진 장소 없음`); assert.deepEqual(o.entered, []); assert.deepEqual(o.moved, []);
        assert.equal(o.landed, kept.includes(x)); if (kept.includes(x)) { const now = day.items.find((i) => i.id === x); assert.equal(now.end - now.start, min + delta, `${tag}: 바꾼 시간대로`); }
        if (delta < 0) { assert.deepEqual(kept, placeIds(d), `${tag}: 줄이면 빠지는 곳이 없다`); assert.deepEqual(o.lost, []); assert.deepEqual(it.overflow, r.overflow); }
        else {
          // 바꾼 곳이 빠지는 것은 다른 곳을 모두 빼도 그곳이 들지 못할 때뿐이다(D-095)
          if (!kept.includes(x)) { assert.ok(!fits(d.date, [x], dw), `${tag}: 혼자서도 들지 못한다`); assert.deepEqual(o.lost, [], `${tag}: 다른 곳은 그대로`); }
          else if (fits(d.date, placeIds(d), dw)) assert.deepEqual(o.lost, [], `${tag}: 모두 들면 빼지 않는다`);
          else { // 한 곳을 빼서 풀리면 그 가운데 점수가 가장 낮은 곳이 빠진다
            const single = placeIds(d).filter((y) => y !== x && fits(d.date, placeIds(d).filter((id) => id !== y), dw)).sort((a, b) => all.get(a).score - all.get(b).score);
            if (single.length) assert.deepEqual(o.lost, [single[0]], `${tag}: 한 곳만, 점수가 가장 낮은 곳`); else assert.ok(o.lost.length >= 2, `${tag}: 한 곳으로 풀리지 않으면 두 곳 이상`);
          }
        }
        assert.ok(noOverlap(day)); assert.ok(overSorted(it, all));
      }
    }
  }
  const fx = fxOf("madrid12"); const { all, r } = gen89(fx); const sel = fx.places.map((p) => p.id); const run = (x, min, extra = {}) => regenerateEdit({ kind: "dwell", id: x }, { ...editBase(fx, all), prev: r, selection: sel, dwellOverrides: { [x]: min }, ...extra });
  // 왕궁을 3시간에서 3시간 30분으로: 1일째에 모두 든다. 순서는 같고 뒤의 시각이 밀린다(D-100 전에는 5시간으로 늘려 봤다. 그때는 점심 칸 없이 세 곳이 들었다)
  const a = run("Q171517", 210); assert.deepEqual(placeIds(a.itinerary.days[0]), placeIds(r.days[0])); assert.equal(a.landed, true); assert.deepEqual(a.lost, []);
  assert.ok(a.itinerary.days[0].items.find((i) => i.id === "Q604921").start > r.days[0].items.find((i) => i.id === "Q604921").start);
  // 5시간으로: 점심 칸(13:00)을 두면 뒤의 사르수엘라 궁 자리가 모자란다(D-100). 바꾼 왕궁은 남고 다른 한 곳이 빠진다
  const dayRows = (o) => o.itinerary.days[0].items.map((i) => [i.kind === "meal" ? i.meal : i.id, toHHMM(i.start)]);
  const a5 = run("Q171517", 300); assert.equal(a5.landed, true); assert.deepEqual(a5.lost, ["Q604921"]);
  assert.deepEqual(dayRows(a5), [["Q1123493", "09:06"], ["lunch", "13:00"], ["Q171517", "14:24"], ["dinner", "20:00"]]);
  // 마요르 광장을 5시간으로(09:06~14:06)해도 같다: 바꾼 마요르 광장은 남고 점수가 가장 낮은 한 곳이 빠진다
  const a6 = run("Q1123493", 300); assert.equal(a6.landed, true); assert.deepEqual(a6.lost, ["Q604921"]);
  assert.deepEqual(dayRows(a6), [["Q1123493", "09:06"], ["lunch", "14:06"], ["Q171517", "15:30"], ["dinner", "20:00"]]);
  // 왕립 학술원(3일째 마지막)을 4시간으로: 전 규칙(D-094)은 순서대로 놓다가 학술원 자신이 빠졌다. 이제 학술원은 남고 점수가 가장 낮은 레이나 소피아가 빠진다
  const b = run("Q11993457", 240); assert.equal(b.landed, true); assert.deepEqual(b.lost, ["Q460889"]); assert.deepEqual(placeIds(b.itinerary.days[2]), ["Q160112", "Q11993457"]); assert.deepEqual(overIds(b.itinerary), ["Q460889", "Q1140249", "Q1131807"]);
  // 프라도를 8시간으로: 한 곳을 빼서는 풀리지 않아 두 곳이 빠지고 프라도는 남는다(전 규칙은 프라도가 빠졌다)
  const c = run("Q160112", 480); assert.equal(c.landed, true); assert.deepEqual(placeIds(c.itinerary.days[2]), ["Q160112"]); assert.deepEqual([...c.lost].sort(), ["Q11993457", "Q460889"]); assert.deepEqual(overIds(c.itinerary), ["Q11993457", "Q460889", "Q1140249", "Q1131807"]);
  // 사용자가 그 날에 둔 곳(날짜 지정, 잠금)은 빼지 않는다. 레이나 소피아를 3일째에 직접 뒀다면 뺄 수 있는 곳은 학술원뿐이고, 학술원을 빼도 프라도가 들지 못하므로 순서대로 놓은 결과를 쓴다(프라도가 초과분으로)
  const e = run("Q160112", 480, { assigned: { [D3]: ["Q460889"] } }); assert.equal(e.landed, false); assert.deepEqual(e.lost, []); assert.deepEqual(placeIds(e.itinerary.days[2]), ["Q460889", "Q11993457"]); assert.deepEqual(overIds(e.itinerary), ["Q160112", "Q1140249", "Q1131807"]);
  // 직접 둔 곳이 있어도 다른 자동 배정 장소를 빼서 풀리면 그렇게 한다: 2일째 베르나베우를 4시간으로, 점수가 가장 낮은 몽클로아 궁을 직접 뒀다면 그다음으로 낮은 티센이 빠진다
  const f0 = run("Q164027", 240); assert.deepEqual(f0.lost, ["Q1367970"]);
  const f = run("Q164027", 240, { assigned: { [D2]: ["Q1367970"] } }); assert.equal(f.landed, true); assert.deepEqual(f.lost, ["Q176251"]); assert.deepEqual(placeIds(f.itinerary.days[1]), ["Q427163", "Q164027", "Q1367970"]);
  // 솔(2일째 첫 곳)을 4시간으로: 점수가 가장 낮은 몽클로아 궁을 빼서는 남은 곳이 모두 들지 못한다. 한 곳을 빼서 모두 드는 것은 티센뿐이므로 티센이 빠진다(남은 곳이 모두 드는 조합만 받는다)
  const s4 = run("Q427163", 240); assert.deepEqual(s4.lost, ["Q176251"]); assert.deepEqual(placeIds(s4.itinerary.days[1]), ["Q427163", "Q164027", "Q1367970"]);
  // 4시간 45분으로 더 늘리면 두 곳이 빠진다. 점수 1위 베르나베우는 남는다
  const s5 = run("Q427163", 285); assert.deepEqual([...s5.lost].sort(), ["Q1367970", "Q176251"]); assert.deepEqual(placeIds(s5.itinerary.days[1]), ["Q427163", "Q164027"]);
  // 날짜에 없는 곳(초과분)의 머무는 시간: 일정은 그대로
  const g = run("Q1131807", 30); assert.deepEqual(g.changed, []); assert.equal(g.landed, null); otherDaysSame(r, g.itinerary, [], "초과분의 머무는 시간"); assert.deepEqual(g.itinerary.overflow, r.overflow);

  // 바르셀로나: 점수 1위와 바꾼 곳 자신이 남는다
  const bx = fxOf("barcelona20"); const { all: ball, r: br } = gen89(bx); const bsel = bx.places.map((p) => p.id); const cur = (id) => { const it = br.days.flatMap((d) => d.items).find((i) => i.id === id); return it.end - it.start; };
  let calls = 0; const brun = (x, min, extra = {}) => regenerateEdit({ kind: "dwell", id: x }, { ...editBase(bx, ball), prev: br, selection: bsel, dwellOverrides: { [x]: min }, ...extra });
  // 사그라다 파밀리아(5일째, 점수 1위)를 60분 늘리면 전 규칙은 사그라다 파밀리아 자신이 빠졌다. 이제 그 날에서 점수가 가장 낮은 곳이 빠진다
  // (요일별 영업시간(D-099)으로 처음 일정이 바뀌어 5일째는 Q48435 · Q336246 · Q507282 · Q631075이고 가장 낮은 곳은 Q631075(0.727)다. 그 전에는 독일관 Q807915였다)
  const h = brun("Q48435", cur("Q48435") + 60); assert.equal(h.landed, true); assert.deepEqual(h.lost, ["Q631075"]);
  // 카사 바트요(3일째)를 60분 늘리면 전 규칙은 맨 뒤의 캄프누(점수 0.95)가 빠졌다. 이제 몬주이크(0.74)가 빠지고 캄프누는 남는다
  const k = brun("Q461371", cur("Q461371") + 60); assert.deepEqual(k.lost, ["Q1122701"]); assert.ok(placeIds(k.itinerary.days[2]).includes("Q159848"));
  // 혼자서도 22:00 전에 끝나지 않게 늘리면(800분. 09:00~22:00은 780분) 다른 곳은 그대로 두고 자신이 초과분으로 간다(landed false).
  // D-099 전에는 토레 글로리에스(Q336246)의 빛 공연 시간(19:00~23:00)을 영업시간으로 읽어 60분만 늘려도 이렇게 됐다. 이제 그 글은 읽지 않는다
  const m = brun("Q336246", 800); assert.equal(m.landed, false); assert.deepEqual(m.lost, []); assert.deepEqual(placeIds(m.itinerary.days[4]), ["Q48435", "Q507282", "Q631075"]);
  // 살피는 조합은 64개까지다: 자동 배정된 다른 곳이 8곳인 날(조합 255개)에서 들 수 없는 곳을 늘려도 하루 계산은 처음 1번과 조합 64번뿐이다
  const nine = ["Q48435", "Q507282", "Q631075", "Q461371", "Q1122701", "Q327940", "Q159848", "Q17155", "Q336246"]; // 5일째의 네 곳에 3일째의 네 곳과 2일째의 한 곳을 더한다
  const packed = { ...br, days: br.days.map((d, i) => (i === 4 ? { ...d, items: nine.map((id) => ({ kind: "place", id, start: 0, end: 0 })) } : i === 1 || i === 2 ? { ...d, items: d.items.filter((it) => !nine.includes(it.id)) } : d)) };
  const n = regenerateEdit({ kind: "dwell", id: "Q336246" }, { ...editBase(bx, ball), prev: packed, selection: bsel, dwellOverrides: { Q336246: 800 }, travelFor: () => { calls += 1; return legT; } });
  assert.equal(n.landed, false); assert.equal(calls, 65);
});

test("regenerateEdit 예약 시각: 그 날에 있던 곳만으로 다시 계산한다. 다른 날과 초과분의 다른 곳은 그대로다(D-094)", () => {
  const fx = fxOf("madrid12"); const { all, r } = gen89(fx); const sel = fx.places.map((p) => p.id); const run = (x, at) => regenerateEdit({ kind: "fixed", id: x }, { ...editBase(fx, all), prev: r, selection: sel, fixed: { [x]: at } });
  // 왕궁(1일째)을 15:00으로: 제시각에 시작하고, 들지 못한 사르수엘라 궁은 초과분으로 간다. 초과분에서 넣지 않는다
  const a = run("Q171517", "15:00"); const pal = a.itinerary.days[0].items.find((i) => i.id === "Q171517");
  assert.equal(pal.start, toMin("15:00")); assert.equal(pal.fixed, true); assert.equal(a.landed, true); assert.deepEqual(a.changed, [D1]); otherDaysSame(r, a.itinerary, [D1], "예약 시각");
  assert.deepEqual(a.lost, ["Q604921"]); assert.deepEqual(a.entered, []); assert.deepEqual(overIds(a.itinerary), ["Q604921", "Q1140249", "Q1131807"]); assert.deepEqual(everyId(a.itinerary), [...sel].sort());
  // 베르나베우(2일째)를 17:00으로
  const b = run("Q164027", "17:00"); assert.equal(b.itinerary.days[1].items.find((i) => i.id === "Q164027").start, toMin("17:00")); otherDaysSame(r, b.itinerary, [D2], "예약 시각 2일째"); assert.deepEqual(everyId(b.itinerary), [...sel].sort());
  // 날짜에 없는 곳의 예약 시각: 일정은 그대로
  const c = run("Q1131807", "10:00"); assert.deepEqual(c.changed, []); otherDaysSame(r, c.itinerary, [], "초과분의 예약 시각");
});

test("regenerateEdit: 도시 사이 이동과 일정의 다른 값은 남기고, 고른 장소에서 빠진 곳은 걸린 날에서 지운다. 모르는 수정과 없는 날짜는 오류다", () => {
  const fx = fxOf("madrid12"); const { all, r } = gen89(fx); const sel = fx.places.map((p) => p.id); const base = editBase(fx, all);
  const prev = { ...r, generated: "2026-12-20T00:00:00.000Z", days: r.days.map((d, i) => (i === 1 ? { ...d, intercity: { from: "Q1492", to: fx.cityId } } : d)) };
  const a = regenerateEdit({ kind: "remove", id: "Q427163" }, { ...base, prev, selection: sel.filter((id) => id !== "Q427163") });
  assert.deepEqual(a.itinerary.days[1].intercity, { from: "Q1492", to: fx.cityId }); assert.equal(a.itinerary.generated, prev.generated);
  // 일정을 만든 뒤 고른 장소에서 빠진 곳(몽클로아 궁)은 걸린 날을 다시 계산할 때 빠지고 초과분에도 가지 않는다. 걸리지 않은 날은 손대지 않는다
  const b = regenerateEdit({ kind: "remove", id: "Q427163" }, { ...base, prev: r, selection: sel.filter((id) => id !== "Q427163" && id !== "Q1367970") });
  assert.ok(!everyId(b.itinerary).includes("Q1367970")); otherDaysSame(r, b.itinerary, [D2], "고른 장소에서 빠진 곳");
  // 한 곳뿐인 날에서 그곳을 빼면 빈 날이 된다(식사 칸도 없다). 넣을 초과분이 없으면 다른 날에서 끌어오지 않는다
  const three = fx.places.slice(0, 3), m3 = new Map(three.map((p) => [p.id, p])); const g3 = generate({ days: dayList(fx), placesByCity: { [fx.cityId]: three, __all: m3 }, travelFor: () => legT, meals: ["normal"], dayStart: "09:00", dayEnd: "22:00", scoreOf: (p) => p.score });
  assert.deepEqual(g3.days.map((d) => placeIds(d).length), [1, 1, 1]); const lone = placeIds(g3.days[2])[0];
  const c = regenerateEdit({ kind: "remove", id: lone }, { ...base, getPlace: (id) => m3.get(id), prev: g3, selection: three.map((p) => p.id).filter((id) => id !== lone) });
  assert.deepEqual(c.itinerary.days[2].items, []); otherDaysSame(g3, c.itinerary, [D3], "한 곳뿐인 날"); assert.deepEqual(c.itinerary.overflow, []);
  assert.throws(() => regenerateEdit({ kind: "swap", id: "Q427163" }, { ...base, prev: r, selection: sel }), /모르는 수정 종류/);
  assert.throws(() => regenerateEdit({ kind: "move", id: "Q427163", date: "2027-06-01" }, { ...base, prev: r, selection: sel }), /날짜를 찾지 못했습니다/);
  assert.throws(() => regenerateEdit({ kind: "remove", id: "Q427163" }, { ...base, getPlace: () => null, prev: r, selection: sel.filter((id) => id !== "Q427163") }), /장소 정보를 읽지 못했습니다/);
});

// ── 이동일(4절 3항, D-096, T-100): 도시 간 이동 블록 뒤에 그날 일정을 시작한다 ──
// 고정 입력 두 개를 이은 두 도시 여행: 마드리드 3일(5/1~5/3) → 바르셀로나 5일(5/4~5/8). 4일째(5/4)가 이동일이다
const M12 = fxOf("madrid12"), B20 = fxOf("barcelona20");
const all2 = new Map([...M12.places, ...B20.places].map((p) => [p.id, p]));
const days2 = (mv, patch = {}) => Array.from({ length: 8 }, (_, i) => { const f = i < 3 ? M12 : B20; const date = `2027-05-0${i + 1}`; return { date, cityId: f.cityId, origin: f.origin, ...(i === 3 && mv ? { move: mv } : {}), ...(patch[date] || {}) }; });
const gen2 = (mv, patch, extra = {}) => generate({ days: days2(mv, patch), placesByCity: { [M12.cityId]: M12.places, [B20.cityId]: B20.places, __all: all2 }, travelFor: () => legT, meals: ["normal"], dayStart: "09:00", dayEnd: "22:00", scoreOf: (p) => p.score, ...extra });
const D4 = "2027-05-04", TRAIN = { mode: "train", min: 182, allow: 60 };
const afterMove = (d) => d.items.every((it) => (it.kind === "place" ? it.start - it.travel.min : it.start) >= d.move.end); // 이동과 머묾, 식사가 모두 도착 뒤에 있다

test("moveBlock: 가장 빠른 수단의 시간에 수단별 여유를 붙인다. 차량과 모르는 수단은 여유가 없고, 시간을 읽지 못하면 이동 블록이 없다(D-096)", () => {
  assert.deepEqual(MOVE_ALLOW_MIN, { train: 60, flight: 60, ferry: 60, bus: 60, car: 0 }); // bus: 차 없이 다니는 여행의 도로 구간 "버스 등"(D-146)
  assert.deepEqual(moveBlock({ mode: "bus", min: 70, confidence: "estimate" }), { mode: "bus", min: 70, allow: 60 });
  assert.deepEqual(moveBlock({ mode: "train", min: 182, perDay: 28, confidence: "computed" }), { mode: "train", min: 182, allow: 60 });
  assert.deepEqual(moveBlock({ mode: "flight", min: 162.6 }), { mode: "flight", min: 163, allow: 60 });
  assert.deepEqual(moveBlock({ mode: "ferry", min: 400 }), { mode: "ferry", min: 400, allow: 60 });
  assert.deepEqual(moveBlock({ mode: "car", min: 124 }), { mode: "car", min: 124, allow: 0 });
  assert.deepEqual(moveBlock({ mode: "bus", min: 90 }), { mode: "bus", min: 90, allow: 60 }); // 버스 등(D-146)
  assert.deepEqual(moveBlock({ mode: "tram", min: 90 }), { mode: "tram", min: 90, allow: 0 }); // 표에 없는 수단은 여유 0
  for (const bad of [null, undefined, {}, { mode: "train" }, { mode: "train", min: 0 }, { mode: "train", min: -5 }, { mode: "train", min: "x" }]) assert.equal(moveBlock(bad), null);
});

test("generate 이동일: 하루 시작 시각에 떠나 이동 블록이 끝난 뒤에 일정을 시작한다. 다른 도시의 날은 그대로이고 고른 곳은 모두 남는다(D-096)", () => {
  const a = gen2(null), b = gen2(TRAIN);
  const d = b.days[3];
  assert.deepEqual(d.move, { start: 540, end: 782, mode: "train", min: 182, allow: 60 }); // 09:00 출발, 13:02 도착
  assert.equal(d.summary.start, 782);
  assert.ok(afterMove(d) && noOverlap(d));
  assert.deepEqual(d.items.map((it) => [it.kind === "meal" ? it.meal : it.id, toHHMM(it.start)]), [["lunch", "13:02"], ["Q908802", "14:24"], ["Q658271", "17:05"], ["dinner", "20:05"]]); // 고정 출력(끼니 시각 D-143으로 다시 만듦. 그 전에는 Q597051 14:25)
  // 이동 블록이 없을 때 이 날은 09:00에 시작해 세 곳이 들었다. 이동이 끝나기 전에 첫 장소를 시작하던 것이 사라진다
  assert.deepEqual(a.days[3].items.filter((it) => it.kind === "place").map((it) => [it.id, toHHMM(it.start)]), [["Q908802", "10:00"], ["Q807915", "12:28"], ["Q658271", "16:22"]]); // D-143으로 다시 만듦(점심 14:43. 그 전에는 Q597051 10:00, Q807915 13:55, Q658271 16:34)
  assert.ok(!("move" in a.days[3]));
  // 이동일이 아닌 날에는 이동 블록이 없고, 다른 도시(마드리드)의 날은 값이 같다
  b.days.forEach((x, i) => { if (i !== 3) assert.ok(!("move" in x), x.date); });
  assert.deepEqual(b.days.slice(0, 3), a.days.slice(0, 3));
  // 이동일에서 밀린 곳은 그 도시의 다른 날이나 초과분으로 간다. 사라지는 곳은 없다
  assert.deepEqual(everyId(b), everyId(a));
  assert.deepEqual(everyId(b), [...all2.keys()].sort());
  assert.equal(b.days.flatMap(placeIds).length, 27); assert.equal(a.days.flatMap(placeIds).length, 28);
  assert.deepEqual(overIds(b), ["Q1140249", "Q1131807", "Q807915", "Q630630", "Q861252"]);
  for (const x of b.days) assert.ok(noOverlap(x), x.date);
  // 초과분의 어떤 곳도 이동일에 더하면 넘친다(들어갈 자리가 있는데 빠진 곳 0, D-089)
  for (const id of overIds(b).filter((v) => all2.get(v) && B20.places.some((p) => p.id === v))) {
    const ids = placeIds(d).concat([id]);
    const r = generate({ days: [{ ...days2(TRAIN)[3] }], placesByCity: { [B20.cityId]: ids.map((v) => all2.get(v)), __all: new Map(ids.map((v) => [v, all2.get(v)])) }, assigned: { [D4]: ids }, travelFor: () => legT, meals: ["normal"], dayStart: "09:00", dayEnd: "22:00", scoreOf: (p) => p.score });
    assert.ok(r.overflow.length > 0, id);
  }
  // 같은 입력은 같은 출력
  assert.deepEqual(gen2(TRAIN), b);
});

test("generate 이동일: 여유가 없는 수단은 이동 시간만큼만 늦추고, 읽지 못하는 이동 블록은 없는 것으로 본다(D-096)", () => {
  const a = gen2(null);
  const c = gen2({ mode: "car", min: 410 }); // 여유 값이 없으면 0
  assert.deepEqual(c.days[3].move, { start: 540, end: 950, mode: "car", min: 410, allow: 0 });
  assert.equal(c.days[3].summary.start, 950); assert.ok(afterMove(c.days[3]));
  assert.deepEqual(gen2({ mode: "car", min: 410.4, allow: -30 }).days[3].move, { start: 540, end: 950, mode: "car", min: 410, allow: 0 }); // 분으로 반올림, 음수 여유는 0
  assert.ok(placeIds(c.days[3]).length <= placeIds(gen2(TRAIN).days[3]).length); // 이동이 길수록 그날에 드는 곳이 늘지 않는다
  for (const bad of [{}, { mode: "train" }, { mode: "train", min: 0 }, { mode: "train", min: -10, allow: 60 }, { mode: "train", min: "x" }]) assert.deepEqual(gen2(bad), a, JSON.stringify(bad));
});

test("generate 이동일: 이동이 마감을 넘기면 그날을 비우고 곳은 다른 날이나 초과분으로 보낸다. 출국일·도착 시각·고정된 순서와 함께 쓸 수 있다(D-096)", () => {
  // 하루보다 긴 이동(배 1099분 + 여유 60분): 그날은 비고 이동 블록은 그대로 적는다
  const f = gen2({ mode: "ferry", min: 1099, allow: 60 });
  assert.deepEqual(f.days[3].move, { start: 540, end: 1699, mode: "ferry", min: 1099, allow: 60 });
  assert.deepEqual(f.days[3].items, []); assert.equal(f.days[3].summary.places, 0);
  assert.deepEqual(everyId(f), [...all2.keys()].sort());
  assert.ok(f.days.slice(4).every((x) => placeIds(x).length > 0 && noOverlap(x)));
  // 이동일이 출국일이기도 하면(출발 15:00, 비행기 3시간 전 = 12:00 마감) 도착(13:02)이 마감보다 늦어 그날은 빈다
  const one = (day, ids, extra = {}) => generate({ days: [day], placesByCity: { [B20.cityId]: ids.map((v) => all2.get(v)), __all: new Map(ids.map((v) => [v, all2.get(v)])) }, travelFor: () => legT, meals: ["normal"], dayStart: "09:00", dayEnd: "22:00", scoreOf: (p) => p.score, ...extra });
  const base = { date: D4, cityId: B20.cityId, origin: B20.origin };
  const e = one({ ...base, move: TRAIN, edge: "depart", departAt: "15:00", departMode: "flight" }, ["Q507282", "Q658271"]);
  assert.deepEqual(e.days[0].items, []); assert.deepEqual(e.days[0].move, { start: 540, end: 782, mode: "train", min: 182, allow: 60 });
  assert.deepEqual(overIds(e).sort(), ["Q507282", "Q658271"]);
  // 출발이 늦으면(21:00 → 18:00 마감) 도착 뒤부터 마감까지만 쓴다
  const e2 = one({ ...base, move: TRAIN, edge: "depart", departAt: "21:00", departMode: "flight" }, ["Q507282", "Q658271"]);
  assert.ok(placeIds(e2.days[0]).length >= 1 && afterMove(e2.days[0]));
  assert.ok(e2.days[0].items.every((it) => it.end <= toMin("18:00")));
  // 도착 시각이 있는 날이면 그 시각에 떠나는 것으로 본다(첫날이 이동일인 경우는 화면에서 생기지 않는다. 엔진의 정의만 둔다)
  const g = one({ ...base, move: TRAIN, edge: "arrive", arriveAt: "11:00" }, ["Q507282"]);
  assert.deepEqual(g.days[0].move, { start: 660, end: 902, mode: "train", min: 182, allow: 60 }); assert.ok(afterMove(g.days[0]));
  // 순서가 고정된 날(하루 안 순서 바꾸기, 이 날만 다시 만들 때의 다른 날): 순서를 지키고 도착 뒤에 시작한다. 들지 못한 곳은 초과분으로
  const order = ["Q658271", "Q507282", "Q631075", "Q17155"];
  const h = one({ ...base, move: TRAIN, lockedOrder: order }, order, { assigned: { [D4]: order } });
  const kept = placeIds(h.days[0]);
  assert.deepEqual(kept, order.filter((id) => kept.includes(id))); assert.ok(kept.length >= 1 && kept.length < order.length && afterMove(h.days[0]));
  assert.deepEqual([...kept, ...overIds(h)].sort(), [...order].sort());
  assert.deepEqual(h.days[0].move, { start: 540, end: 782, mode: "train", min: 182, allow: 60 });
});

test("regenerateEdit 이동일: 걸린 날을 다시 계산해도 이동 블록 뒤에 시작하고, 이 규칙 전에 만든 일정은 다시 계산한 날에만 이동 블록이 생긴다(D-094, D-096)", () => {
  const base2 = { getPlace: (id) => all2.get(id), destOf: (p) => (M12.places.some((q) => q.id === p.id) ? M12.cityId : B20.cityId), travelFor: () => legT, meals: ["normal"], dayStart: "09:00", dayEnd: "22:00", scoreOf: (p) => p.score, selection: [...all2.keys()] };
  const prev = gen2(TRAIN), mv = { start: 540, end: 782, mode: "train", min: 182, allow: 60 };
  prev.days[3].intercity = { from: M12.cityId, to: B20.cityId, leg: { best: { mode: "train", min: 182 } } }; // 화면이 붙이는 도시 사이 이동 카드의 값
  const check = (r, dates, msg) => { otherDaysSame(prev, r.itinerary, dates, msg); const d = r.itinerary.days[3]; assert.deepEqual(d.move, mv, msg); assert.ok(afterMove(d) && noOverlap(d), msg); assert.deepEqual(d.intercity, prev.days[3].intercity, msg); };
  // (이동일 5/4의 곳은 끼니 시각(D-143)으로 처음 일정이 바뀌어 Q908802 · Q658271이다. 그 전에는 Q597051 · Q658271)
  // 빼기: 이동일의 한 곳을 빼면 그 날만 다시 계산하고, 이동 블록은 그대로다
  const rm = regenerateEdit({ kind: "remove", id: "Q908802" }, { ...base2, prev, days: days2(TRAIN), selection: base2.selection.filter((id) => id !== "Q908802") });
  assert.deepEqual(rm.changed, [D4]); check(rm, [D4], "빼기");
  assert.ok(!placeIds(rm.itinerary.days[3]).includes("Q908802") && placeIds(rm.itinerary.days[3]).includes("Q658271"));
  // 머무는 시간: 순서를 지키고 도착 뒤에 시작한다
  const dw = regenerateEdit({ kind: "dwell", id: "Q658271" }, { ...base2, prev, days: days2(TRAIN), dwellOverrides: { Q658271: 60 } });
  assert.deepEqual(dw.changed, [D4]); check(dw, [D4], "머무는 시간");
  assert.deepEqual(placeIds(dw.itinerary.days[3]), ["Q908802", "Q658271"]); assert.equal(dw.landed, true);
  // 옮기기: 다른 날의 곳을 이동일로 옮기면 받는 날(이동일)과 보내는 날만 다시 계산한다
  const src = prev.days[4], x = placeIds(src)[0];
  const mvE = regenerateEdit({ kind: "move", id: x, date: D4 }, { ...base2, prev, days: days2(TRAIN), assigned: { [D4]: [x] } });
  assert.deepEqual([...mvE.changed].sort(), [D4, src.date]); check(mvE, [D4, src.date], "옮기기");
  assert.equal(mvE.landed, placeIds(mvE.itinerary.days[3]).includes(x));
  assert.deepEqual(everyId(mvE.itinerary), everyId(prev));
  // 이 규칙 전에 만든 일정(이동 블록 없음): 이동일의 곳을 고치면 그 날에 이동 블록이 생기고 도착 뒤로 밀린다. 다른 날은 지난 일정 그대로다
  const old = gen2(null);
  const up = regenerateEdit({ kind: "dwell", id: "Q908802" }, { ...base2, prev: old, days: days2(TRAIN), dwellOverrides: { Q908802: 120 } });
  assert.deepEqual(up.changed, [D4]); otherDaysSame(old, up.itinerary, [D4], "옛 일정");
  assert.deepEqual(up.itinerary.days[3].move, mv); assert.ok(afterMove(up.itinerary.days[3]));
  assert.ok(placeIds(up.itinerary.days[3]).includes("Q908802")); // 바꾼 곳은 그 날에 남는다(D-095)
  assert.deepEqual(everyId(up.itinerary), everyId(old));
  // 이동일이 아닌 날을 고치면 이동 블록이 생기지 않는다
  const y = placeIds(old.days[5])[0];
  const no = regenerateEdit({ kind: "remove", id: y }, { ...base2, prev: old, days: days2(TRAIN), selection: base2.selection.filter((id) => id !== y) });
  assert.deepEqual(no.changed, [old.days[5].date]); assert.ok(no.itinerary.days.every((d) => !("move" in d)));
});

// ── 끼니(D-100, T-108): 점심 칸과 식당 ──
const lunches = (d) => d.items.filter((i) => i.kind === "meal" && i.meal === "lunch"); // 점심 칸(점심이 된 식당은 세지 않는다)
const mealLine = (d) => d.items.map((i) => `${i.kind === "meal" ? i.meal : i.id}${i.kind === "place" && i.meal ? "=" + i.meal : ""}@${toHHMM(i.start)}`).join(" ");
const O100 = { lat: 40.4169, lon: -3.7033 };
const pd100 = (places, extra = {}) => placeDay({ start: "09:00", end: "22:00", places, origin: O100, travel, meals: ["normal"], ...extra });
const sq = (dw) => ({ p: P[4], dwell: dw }), my = (dw) => ({ p: P[2], dwell: dw });
const eatery = (id, hrs = null) => mk(id, 40.4160, -3.7050, "restaurant", hrs);

test("mealRoom·isEatery: 끼니 칸을 두는 날과 식당의 뜻(D-100)", () => {
  assert.deepEqual(mealRoom({ start: "09:00", end: "22:00" }), { lunch: true, dinner: true });
  // 점심: 13:00~15:00에 시작해 75분을 마감 전에 끝낼 수 있는 날(D-143)
  assert.equal(mealRoom({ start: "09:00", end: "14:14" }).lunch, false); assert.equal(mealRoom({ start: "09:00", end: "14:15" }).lunch, true);
  assert.equal(mealRoom({ start: "15:00", end: "22:00" }).lunch, true); assert.equal(mealRoom({ start: "15:01", end: "22:00" }).lunch, false);
  // 저녁: 20:00~22:00 안에 90분이 드는 날("가볍게"는 75분). 마감이 이르면 18:00까지 당긴 자리에 드는 날(D-143)
  assert.equal(mealRoom({ start: "09:00", end: "21:00" }).dinner, true); assert.equal(mealRoom({ start: "19:31", end: "21:00" }).dinner, false); // 마감 21:00이면 19:30에만 시작할 수 있다
  assert.equal(mealRoom({ start: "09:00", end: "19:29" }).dinner, false); assert.equal(mealRoom({ start: "09:00", end: "19:30" }).dinner, true);
  assert.equal(mealRoom({ start: "09:00", end: "19:15", meals: ["light"] }).dinner, true); assert.equal(mealRoom({ start: "20:31", end: "23:00" }).dinner, false);
  // 식당: 범주에 식당이 든 곳(범주가 섞인 곳도 식당이다). 카페·시장은 아니다
  assert.equal(isEatery(P[6]), true); assert.equal(isEatery({ id: "x", cat: ["heritage", "restaurant"] }), true);
  assert.equal(isEatery(P[0]), false); assert.equal(isEatery({ id: "c", cat: ["cafe"] }), false); assert.equal(isEatery({ id: "m", cat: ["market"] }), false); assert.equal(isEatery(null), false);
  assert.equal(LUNCH_LATE_MAX, 60); assert.equal(LUNCH_WAIT_MAX, 120);
});

test("placeDay 점심 칸: 점심 시간대에 걸치는 날에는 한 번, 13:00~15:00에 시작한다(D-143). 마지막 장소 뒤에도 두고, 오전을 비우며 기다리지는 않는다(D-100)", () => {
  // 장소가 오전에 끝나는 날: 점심은 마지막 장소 뒤 13:00에 온다(D-100 전에는 다음 장소 앞에만 두어 이런 날에 점심이 없었다)
  assert.equal(mealLine(pd100([sq(60), my(45)])), "sol@09:00 mayor@10:06 lunch@13:00 dinner@20:00");
  // 6곳: 점심 한 번(시간대 안), 저녁 한 번, 겹치지 않는다
  const full = pd100(P.slice(0, 6).map((p) => ({ p, dwell: dwellOf(p) })));
  assert.deepEqual(lunches(full).map((i) => [toHHMM(i.start), i.end - i.start]), [["14:51", 75]]); assert.equal(dinners(full).length, 1); assert.ok(noOverlap(full));
  // 점심 칸을 두는 날의 경계: 14:15에 끝나는 날에는 13:00~14:15로 꼭 맞게 들고, 15:00에 시작하는 날에는 그 시각에 둔다
  assert.equal(lunches(pd100([sq(60), my(45)], { end: "14:14" })).length, 0); assert.deepEqual(lunches(pd100([sq(60), my(45)], { end: "14:15" })).map((i) => [i.start, i.end]), [[780, 855]]);
  assert.deepEqual(lunches(pd100([sq(60), my(45)], { start: "15:00" })).map((i) => i.start), [900]); assert.equal(lunches(pd100([sq(60), my(45)], { start: "15:01" })).length, 0);
  // 순서를 고정하고 머무는 시간만 바꿔 본다
  const seq = (a, b) => mealLine(pd100([sq(a), my(b)], { order: [0, 1] }));
  assert.equal(seq(180, 180), "sol@09:00 lunch@13:00 mayor@14:21 dinner@20:00"); // 앞 장소가 12:00에 끝난다: 60분을 기다려 점심을 먼저 한다(다음 장소를 먼저 가면 점심이 15:06으로 시간대를 넘긴다)
  assert.equal(seq(150, 180), "sol@09:00 mayor@11:36 lunch@14:36 dinner@20:00"); // 11:30에 끝난다: 다음 장소를 먼저 가도 점심이 시간대 안(14:36)이라 기다리지 않는다
  assert.equal(seq(90, 180), "sol@09:00 mayor@10:36 lunch@13:36 dinner@20:00"); // 10:30에 끝난다: 점심까지 150분(한도 90분)을 기다리지 않고 다음 장소를 먼저 간다
  assert.equal(seq(90, 300), "sol@09:00 mayor@10:36 lunch@15:36 dinner@20:00"); // 다음 장소가 15:36에 끝난다: 시간대의 끝(15:00)을 넘겼지만 한도(16:00) 안이라 그 뒤에 둔다
  assert.equal(seq(90, 330), "sol@09:00 mayor@10:36 dinner@20:00"); // 다음 장소가 16:06에 끝난다: 점심의 한도(16:00)를 넘기므로 그날에는 점심 칸이 없다
  assert.equal(mealLine(pd100([{ p: P[1], dwell: 480 }])), "retiro@09:27 dinner@20:00"); // 점심 시간대를 통째로 덮는 긴 장소
  // 늦게 여는 곳(15:30) 앞에서는 어차피 기다리므로 그 기다림 안에 점심을 둔다(기다림 한도의 예외)
  const late = mk("late", 40.4165, -3.7040, "heritage", "15:30-20:00");
  assert.equal(mealLine(pd100([{ p: late, dwell: 120 }, sq(45)], { order: [1, 0] })), "sol@09:00 lunch@13:00 late@15:30 dinner@20:00");
  // 장소가 없는 날에는 끼니 칸도 없다. 같은 입력은 같은 출력
  assert.deepEqual(pd100([]).items, []); assert.deepEqual(pd100([sq(60), my(45)]), pd100([sq(60), my(45)]));
});

test("placeDay 식당: 끼니 칸의 자리에만 놓이고 그 끼니가 된다. 하루에 점심 하나와 저녁 하나까지이고 남는 식당은 그날에 들지 못한다(D-100)", () => {
  const base = [sq(60), my(45)], e1 = { p: P[6], dwell: 90 }, e2 = { p: eatery("eat2"), dwell: 90 }, e3 = { p: eatery("eat3"), dwell: 90 };
  // 식당 하나: 점심이 되고 점심 칸은 따로 없다. 저녁 칸은 그대로다
  const one = pd100([...base, e1]); assert.equal(mealLine(one), "sol@09:00 mayor@10:06 eat1=lunch@13:00 dinner@20:00"); assert.deepEqual(one.overflow, []);
  assert.equal(lunches(one).length, 0); assert.equal(one.items.find((i) => i.id === "eat1").kind, "place");
  // 둘: 점심과 저녁. 셋: 셋째는 끼니 밖의 시간에 놓이지 않고 그날에 들지 못한다
  const two = pd100([...base, e1, e2]); assert.equal(mealLine(two), "sol@09:00 mayor@10:06 eat1=lunch@13:00 eat2=dinner@20:00"); assert.deepEqual(two.overflow, []);
  const three = pd100([...base, e1, e2, e3]); assert.equal(mealLine(three), mealLine(two)); assert.deepEqual(three.overflow, ["eat3"]);
  // 영업시간 참고값: 저녁에만 여는 식당은 저녁, 점심에만 여는 식당은 점심이 된다. 끼니 시간에 닫혀 있는 식당은 끼니가 되지 못한다
  assert.equal(mealLine(pd100([...base, { p: eatery("night", "20:00-23:30"), dwell: 90 }])), "sol@09:00 mayor@10:06 lunch@13:00 night=dinner@20:00");
  assert.equal(mealLine(pd100([...base, { p: eatery("noon", "13:00-16:00"), dwell: 90 }])), "sol@09:00 mayor@10:06 noon=lunch@13:00 dinner@20:00");
  const morn = { p: eatery("morn", "08:00-11:00"), dwell: 90 };
  const shutAtMeal = pd100([...base, morn]); assert.equal(mealLine(shutAtMeal), "sol@09:00 mayor@10:06 lunch@13:00 dinner@20:00"); assert.deepEqual(shutAtMeal.overflow, ["morn"]);
  // 사용자가 그날에 둔 식당(keep)은 닫힌 시각이어도 두고 표시를 붙인다(다른 장소와 같다, D-099). 표시는 "그 시간에는 닫혀 있음"이다(D-110)
  const kept = pd100([...base, { ...morn, keep: true }]); assert.deepEqual(kept.overflow, []);
  assert.deepEqual(kept.items.filter((i) => i.id === "morn").map((i) => [i.meal, i.flag]), [["lunch", "closed_then"]]);
  // 열려 있지만 머무는 시간이 마감을 넘기면 놓고 표시를 붙인다
  const short = pd100([...base, { p: eatery("short", "13:00-14:00"), dwell: 90 }]); assert.deepEqual(short.items.filter((i) => i.id === "short").map((i) => [i.meal, toHHMM(i.start), i.flag]), [["lunch", "13:00", "closed_or_short"]]);
  // 예약 시각: 17:30(점심 시간대의 끝 15:00과 저녁 범위의 시작 20:00의 가운데)보다 이르면 점심, 아니면 저녁이 된다. 예약 시각에 늦지 않는 자리에 놓는다(오전 예약은 앞자리)
  const fx = (hhmm) => mealLine(pd100([...base, { ...e1, fixedAt: toMin(hhmm) }]));
  assert.equal(fx("13:00"), "sol@09:00 mayor@10:06 eat1=lunch@13:00 dinner@20:00"); assert.equal(fx("10:00"), "eat1=lunch@10:00 sol@11:33 mayor@12:39 dinner@20:00");
  assert.equal(fx("17:00"), "sol@09:00 mayor@10:06 eat1=lunch@17:00 dinner@20:00"); assert.equal(fx("17:30"), "sol@09:00 mayor@10:06 lunch@13:00 eat1=dinner@17:30"); assert.equal(fx("19:00"), "sol@09:00 mayor@10:06 lunch@13:00 eat1=dinner@19:00");
  // 순서가 고정된 날: 식당은 순서의 제자리에서 끼니가 된다. 넷 가운데 식당이 셋이면 하나는 들지 못한다
  assert.equal(mealLine(pd100([sq(60), e1, my(45)], { order: [0, 1, 2] })), "sol@09:00 eat1=lunch@13:00 mayor@14:34 dinner@20:00");
  assert.equal(mealLine(pd100([e1, sq(60), my(45)], { order: [0, 1, 2] })), "eat1=lunch@13:00 sol@14:33 mayor@15:39 dinner@20:00");
  const lk = pd100([e1, sq(60), e2, e3], { order: [0, 1, 2, 3] }); assert.equal(lk.overflow.length, 1); assert.equal(lk.items.filter((i) => i.kind === "place" && i.meal).length, 2); assert.equal(lk.items.filter((i) => i.kind === "meal").length, 0);
  // 끼니 칸이 없는 날(13:00에 끝나는 날)에는 식당이 들지 못한다
  const noSlot = pd100([sq(60), e1], { end: "13:00" }); assert.equal(mealLine(noSlot), "sol@09:00"); assert.deepEqual(noSlot.overflow, ["eat1"]);
  // 어느 경우에도 식당은 끼니로만 놓이고, 한 끼니는 한 번뿐이다(끼니 칸과 끼니가 된 식당을 합쳐서)
  for (const d of [one, two, three, shutAtMeal, kept, short, lk, noSlot]) {
    for (const it of d.items) if (it.kind === "place" && it.id !== "sol" && it.id !== "mayor") assert.ok(it.meal === "lunch" || it.meal === "dinner", it.id);
    for (const k of ["lunch", "dinner"]) assert.ok(d.items.filter((i) => i.meal === k).length <= 1, k);
    assert.ok(noOverlap(d));
  }
});

// 고정 입력 madrid17eat: madrid12의 12곳에 마드리드의 실제 식당 다섯 곳을 더했다(2026-12-20 데이터의 좌표·범주·영업시간 글)
const EATS17 = ["Q2263744", "Q5754310", "Q5681555", "Q5754349", "Q3237508"]; // 소브리노 드 보틴, Casa Lucio, La Bola, Casa Mingo, Lhardy
const mealsOk = (d, name) => { // 그날의 끼니: 식당은 끼니로만, 점심은 13:00~15:00에 시작, 저녁 칸은 20:00~22:00 안, 저녁이 된 식당은 20:00~20:30에 시작(식사는 마감을 넘겨 끝날 수 있다, D-143), 점심과 저녁은 한 번씩
  for (const it of d.items) if (it.kind === "place" && EATS17.includes(it.id)) assert.ok(it.meal, `${name} ${d.date} ${it.id}: 식당은 끼니로만`);
  const ln = d.items.filter((i) => i.meal === "lunch"), dn = d.items.filter((i) => i.meal === "dinner");
  assert.equal(ln.length, 1, `${name} ${d.date}: 점심 한 번`); assert.equal(dn.length, 1, `${name} ${d.date}: 저녁 한 번`);
  assert.ok(ln[0].start >= toMin("13:00") && ln[0].start <= toMin("15:00"), `${name} ${d.date}: 점심 ${toHHMM(ln[0].start)}`);
  assert.ok(dn[0].start >= toMin("20:00") && (dn[0].kind === "place" ? dn[0].start <= toMin("20:30") : dn[0].end <= toMin("22:00")), `${name} ${d.date}: 저녁 ${toHHMM(dn[0].start)}`);
  assert.ok(ln[0].start < dn[0].start && noOverlap(d));
};

test("generate 끼니: 실제 입력의 모든 날에 점심(13:00~15:00 시작)과 저녁이 한 번씩 있다(D-100, D-143)", () => {
  // D-100 전에는 madrid54의 10일 가운데 이틀에 점심이 없었고, 2개 도시 10일 일정의 사흘은 점심이 14:30을 넘겼다
  for (const name of ["madrid12", "barcelona20", "madrid54", "madrid17eat"]) { const { r } = gen89(fxOf(name)); for (const d of r.days) { assert.ok(placeIds(d).length >= 2, `${name} ${d.date}`); mealsOk(d, name); } }
  for (const d of gen2(null).days) mealsOk(d, "두 도시"); for (const d of gen2(TRAIN).days) mealsOk(d, "두 도시(이동일)");
});

test("generate 식당: 식당은 끼니 칸에만 놓이고, 그날의 끼니 칸보다 많으면 다른 날의 빈 끼니 칸으로 간다. 남으면 이유를 붙여 초과분이 된다(D-100, 고정 입력 madrid17eat)", () => {
  const fx = fxOf("madrid17eat"); const { all, r } = gen89(fx);
  // 고정 출력(2026-12-26, 끼니 시각 D-143으로 다시 만듦). 3일의 끼니 칸 6개에 식당 넷이 들고, 영업시간과 하루 마감에 맞는 끼니 칸이 없는 La Bola는 초과분이다(빈 끼니 칸은 남아 있으므로 이유는 "시간 부족").
  // 저녁이 된 식당(Casa Mingo, 보틴)은 20시대에 시작한다. 135분을 머물러 하루 마감 22:00을 넘겨 끝난다(표시는 없다)
  assert.deepEqual(r.days.map(mealLine), [
    "Q427163@09:00 Q11993457@10:03 lunch@13:03 Q1367970@14:37 Q604921@17:18 Q5754349=dinner@20:07",
    "Q1123493@09:06 Q460889@11:28 Q5754310=lunch@14:35 Q171517@17:00 Q2263744=dinner@20:09",
    "Q1131807@09:08 Q160112@11:35 Q3237508=lunch@14:49 Q164027@17:21 dinner@20:21"]);
  assert.deepEqual(r.overflow, [{ id: "Q176251", reason: "시간 부족" }, { id: "Q1140249", reason: "시간 부족" }, { id: "Q5681555", reason: "시간 부족" }]);
  assert.deepEqual(r.days.flatMap((d) => d.items).filter((i) => i.meal === "dinner" && i.kind === "place").map((i) => [i.id, toHHMM(i.end), i.overMin]), [["Q5754349", "22:22", undefined], ["Q2263744", "22:24", undefined]]);
  assert.deepEqual(everyId(r), [...all.keys()].sort()); assert.deepEqual(gen89(fx).r, r);
  // 식당은 영업시간 참고값 안에서 끼니를 시작한다(보틴 13:00~16:00, Casa Lucio 13:00~16:00, Casa Mingo 11:00~24:00). 135분을 머물러 영업 마감을 넘기면 closed_or_short가 붙을 수 있다(닫힌 시각에 시작하는 closed_then은 없다)
  for (const d of r.days) for (const it of d.items) if (it.kind === "place" && it.meal && all.get(it.id).hrs) assert.ok(it.flag === null || it.flag === "closed_or_short", `${it.id} ${it.flag}`);
  // 식당 셋을 사용자가 1일째에 두면: 하루 배치는 앞의 둘만 살펴 그 둘이 그날의 점심과 저녁이 되고, 끼니가 되지 못한 셋째(Lhardy)는 끼니 밖에 놓이지 않고 다른 날의 빈 끼니 칸으로 간다
  const three = gen89(fx, { assigned: { "2027-05-01": ["Q2263744", "Q5754310", "Q3237508"] } }).r;
  for (const d of three.days) mealsOk(d, "식당 셋을 1일째에");
  assert.deepEqual(three.days[0].items.filter((i) => i.kind === "place" && i.meal).map((i) => [i.id, i.meal]), [["Q5754310", "lunch"], ["Q2263744", "dinner"]]); assert.deepEqual(three.days[0].overflow.filter((id) => EATS17.includes(id)), ["Q3237508"]);
  assert.deepEqual(three.days[1].items.filter((i) => i.kind === "place" && i.meal).map((i) => [i.id, i.meal]), [["Q5681555", "lunch"], ["Q5754349", "dinner"]]);
  assert.deepEqual(three.days[2].items.filter((i) => i.kind === "place" && i.meal).map((i) => [i.id, i.meal]), [["Q3237508", "dinner"]]);
  // 하루뿐인 여행에서 식당 셋을 그날에 두면: 끼니 칸 둘이 식당으로 차고, 나머지 식당의 이유는 "끼니 칸이 모자람"이다
  const one = generate({ days: dayList(fx).slice(0, 1), placesByCity: { [fx.cityId]: fx.places, __all: all }, assigned: { "2027-05-01": ["Q2263744", "Q5754310", "Q3237508"] }, travelFor: () => legT, meals: ["normal"], dayStart: "09:00", dayEnd: "22:00", scoreOf: (p) => p.score });
  assert.deepEqual(one.days[0].items.filter((i) => i.kind === "place" && i.meal).map((i) => [i.id, i.meal]), [["Q5754310", "lunch"], ["Q2263744", "dinner"]]);
  assert.deepEqual(one.overflow.filter((o) => EATS17.includes(o.id)), [{ id: "Q3237508", reason: "끼니 칸이 모자람" }, { id: "Q5754349", reason: "끼니 칸이 모자람" }, { id: "Q5681555", reason: "끼니 칸이 모자람" }]);
  assert.ok(one.overflow.filter((o) => !EATS17.includes(o.id)).every((o) => o.reason === "시간 부족"));
  // 끼니 칸이 없는 날뿐이면(13:00에 끝나는 날) 식당은 하나도 놓이지 않는다
  const short = gen89(fx, { dayEnd: "13:00" }).r;
  assert.ok(short.days.every((d) => d.items.every((i) => i.kind === "place" && !i.meal))); assert.deepEqual(short.overflow.filter((o) => EATS17.includes(o.id)).map((o) => o.reason), Array(5).fill("끼니 칸이 모자람"));
  // 예약 시각을 정한 식당은 그 시각의 끼니가 된다(21:00 → 저녁)
  const fixedDin = gen89(fx, { fixed: { Q2263744: "21:00" } }).r; const b = fixedDin.days.flatMap((d) => d.items).find((i) => i.id === "Q2263744");
  assert.deepEqual([b.meal, toHHMM(b.start), b.fixed], ["dinner", "21:00", true]);
});

test("regenerateEdit 식당: 걸린 날에도 끼니 규칙을 쓴다. 그 날의 끼니 칸이 차서 들지 못한 식당의 이유는 \"끼니 칸이 모자람\"이다(D-100)", () => {
  const fx = fxOf("madrid17eat"); const { all, r } = gen89(fx); const sel = fx.places.map((p) => p.id); const base = { ...editBase(fx, all), selection: sel };
  const why = (it, id) => (it.overflow.find((o) => o.id === id) || {}).reason;
  // 초과분의 La Bola를 2일째(자동 배정 식당이 점심과 저녁)로 옮기면: 옮긴 곳은 사용자가 둔 곳이므로 자동 배정 식당 가운데 점수가 낮은 Casa Lucio가 자리를 비킨다
  const a = regenerateEdit({ kind: "move", id: "Q5681555", date: "2027-05-02" }, { ...base, prev: r, assigned: { "2027-05-02": ["Q5681555"] } });
  assert.equal(a.landed, true); assert.deepEqual(a.lost, ["Q5754310"]); assert.equal(why(a.itinerary, "Q5754310"), "끼니 칸이 모자람"); assert.deepEqual(a.changed, ["2027-05-02"]);
  mealsOk(a.itinerary.days[1], "La Bola를 2일째로"); otherDaysSame(r, a.itinerary, ["2027-05-02"], "다른 날은 그대로");
  // 2027-05-02는 일요일이고 La Bola는 일요일 저녁에 닫는다. 그날의 점심이 되고(저녁은 보틴 그대로), 머무는 시간이 영업 마감을 넘겨 표시가 붙는다(D-099)
  assert.deepEqual(a.itinerary.days[1].items.filter((i) => i.kind === "place" && i.meal).map((i) => [i.id, i.meal, i.flag]), [["Q5681555", "lunch", "closed_or_short"], ["Q2263744", "dinner", null]]);
  // Lhardy(3일째 점심)를 1일째(저녁이 자동 배정 식당 Casa Mingo)로 옮기면 그날의 저녁이 되고, 밀려난 Casa Mingo는 보내는 날(3일째)의 빈 끼니 칸으로 간다. 빠지는 곳은 없다
  const m = regenerateEdit({ kind: "move", id: "Q3237508", date: "2027-05-01" }, { ...base, prev: r, assigned: { "2027-05-01": ["Q3237508"] } });
  const eatsOf = (d) => d.items.filter((i) => i.kind === "place" && i.meal).map((i) => [i.id, i.meal]);
  assert.equal(m.landed, true); assert.deepEqual(eatsOf(m.itinerary.days[0]), [["Q3237508", "dinner"]]); assert.deepEqual(eatsOf(m.itinerary.days[2]), [["Q5754349", "lunch"]]); assert.deepEqual(m.lost, []);
  for (const d of m.itinerary.days) mealsOk(d, "Lhardy를 1일째로");
  // 사용자가 1일째에 식당 둘을 둔 일정에서 셋째 식당을 그날로 옮기면 들지 못하고, 이유는 "끼니 칸이 모자람"이다. 그날의 두 식당은 그대로다
  const as = { "2027-05-01": ["Q2263744", "Q5754349"] }; const rp = gen89(fx, { assigned: as }).r;
  assert.deepEqual(rp.days[0].items.filter((i) => i.kind === "place" && i.meal).map((i) => [i.id, i.meal]), [["Q5754349", "lunch"], ["Q2263744", "dinner"]]);
  const x = regenerateEdit({ kind: "move", id: "Q3237508", date: "2027-05-01" }, { ...base, prev: rp, assigned: { "2027-05-01": [...as["2027-05-01"], "Q3237508"] } });
  assert.equal(x.landed, false); assert.equal(why(x.itinerary, "Q3237508"), "끼니 칸이 모자람"); assert.deepEqual(placeIds(x.itinerary.days[0]), placeIds(rp.days[0]));
  assert.deepEqual(everyId(x.itinerary), [...all.keys()].sort());
  // 예약 시각 20:30을 정하면 보틴이 그 날의 저녁이 되고 점심은 다른 식당이나 점심 칸이 맡는다
  const f = regenerateEdit({ kind: "fixed", id: "Q2263744" }, { ...base, prev: r, fixed: { Q2263744: "20:30" } });
  assert.deepEqual(f.itinerary.days[1].items.filter((i) => i.id === "Q2263744").map((i) => [i.meal, toHHMM(i.start)]), [["dinner", "20:30"]]); // 예약한 곳은 시작 시각 기준으로 마감을 본다(D-084): 22:00을 넘겨 끝나도 둔다
  assert.equal(f.itinerary.days[1].items.filter((i) => i.meal === "lunch").length, 1); assert.equal(f.itinerary.days[1].items.filter((i) => i.meal === "dinner").length, 1); assert.equal(f.landed, true);
  // 받는 날에서 시간이 모자라 빠진 식당은, 보내는 날의 빈 시간에 넣어 볼 때 그 날의 끼니 칸이 차 있어 들지 못해도 이유가 "시간 부족"이다(있던 날에는 빈 끼니 칸이 있다)
  const sp = (id, lat, lon, cat, score) => ({ id, lat, lon, cat: [cat], hrs: null, score });
  const ps = [sp("r2", 40.4160, -3.7050, "restaurant", 0.9), sp("r3", 40.4162, -3.7052, "restaurant", 0.8), sp("x", 40.4170, -3.7040, "heritage", 0.7), sp("rt", 40.4165, -3.7045, "restaurant", 0.1),
    sp("b1", 40.4138, -3.6921, "museum", 0.95), sp("b2", 40.4180, -3.7143, "museum", 0.94), sp("b3", 40.4150, -3.6840, "museum", 0.93), sp("y", 40.4172, -3.7038, "heritage", 0.6)];
  const m2 = new Map(ps.map((p) => [p.id, p])); const D3 = "2027-05-03", D4b = "2027-05-04"; const days = [D3, D4b].map((date) => ({ date, cityId: "C", origin: O100 }));
  const common = { travelFor: () => travel, meals: ["normal"], dayStart: "09:00", dayEnd: "22:00", scoreOf: (p) => p.score, dwellOverrides: { x: 80, y: 60, b1: 150, b2: 150, b3: 150, r2: 90, r3: 90, rt: 135 } };
  // 지난 일정: 3일째에 식당 둘과 x, 4일째에 식당 rt와 세 곳. y는 날짜에 들지 못한 장소였다고 둔다
  const made = generate({ days, placesByCity: { C: ps.filter((p) => p.id !== "y"), __all: m2 }, assigned: { [D3]: ["r2", "r3", "x"], [D4b]: ["rt", "b1", "b2", "b3"] }, ...common });
  const prev = { ...made, overflow: [{ id: "y", reason: "시간 부족" }] };
  assert.deepEqual(prev.days.map(mealLine), ["x@09:01 r2=lunch@13:00 r3=dinner@20:00", "b2@09:16 b1@12:18 lunch@14:48 b3@16:15 rt=dinner@20:00"]); assert.deepEqual(made.overflow, []);
  const mv = regenerateEdit({ kind: "move", id: "x", date: D4b }, { prev, days, selection: ps.map((p) => p.id), assigned: { [D4b]: ["x"] }, getPlace: (id) => m2.get(id), destOf: () => "C", ...common });
  // x를 4일째로 옮기면 rt가 시간이 모자라 빠지고(b3가 20:05에 끝나 rt에 닿으면 저녁을 시작할 수 있는 20:30을 넘긴다. 4일째의 저녁은 저녁 칸이 맡는다), 3일째의 빈 시간에는 y가 든다. rt는 3일째에도 넣어 보지만 끼니 칸 둘이 식당으로 차 있다
  assert.deepEqual(mv.itinerary.days.map(mealLine), ["y@09:01 r2=lunch@13:00 r3=dinner@20:00", "x@09:01 b2@10:36 lunch@13:06 b1@14:53 b3@17:35 dinner@20:05"]);
  assert.deepEqual(mv.lost, ["rt"]); assert.deepEqual(mv.entered, [{ id: "y", date: D3 }]); assert.deepEqual(mv.itinerary.overflow, [{ id: "rt", reason: "시간 부족" }]);
});

// --- 날 사이 고르기(4절 4항 (바), D-101, T-109) ---
// 가상의 입력: 서쪽에 광장 하나(w1), 동쪽에 유적 넷(e1~e4, e1이 가장 서쪽). 좌표로 묶으면 화요일(05-04)에 w1, 수요일(05-05)에 e1~e4가 놓인다.
// 고르기 전의 남는 시간은 화요일 558분, 수요일 62분이다(하루 780분 − 끼니 165분 − 머무는 시간 − 이동)
const BAL_DATES = ["2027-05-04", "2027-05-05"];
const balW = (lon = -3.7120) => mk("w1", 40.4169, lon, "square");
const balE = (first = null) => [first || mk("e1", 40.4169, -3.6960), mk("e2", 40.4169, -3.6952), mk("e3", 40.4169, -3.6944), mk("e4", 40.4169, -3.6936)];
const balGen = (list, extra = {}, dates = BAL_DATES) => generate({ days: dates.map((date) => ({ date, cityId: "M", origin: HOME, ...((extra.dayExtra || {})[date] || {}) })), placesByCity: { __all: new Map(list.map((p) => [p.id, p])), M: list }, travelFor: () => travel, meals: ["normal"], dayStart: "09:00", dayEnd: "22:00", scoreOf: (p) => p.score ?? 1, ...Object.fromEntries(Object.entries(extra).filter(([k]) => k !== "dayExtra")) });
const balDays = (r) => r.days.map((d) => d.items.filter((i) => i.kind === "place").map((i) => i.id).sort().join(" "));
const balSpare = (d) => 780 - d.items.reduce((sum, it) => sum + (it.end - it.start) + (it.kind === "place" ? it.travel.min : 0), 0);

test("generate 고르기: 남는 시간이 적은 날의 장소를 많은 날로, 받는 날에 가까운 것부터 옮긴다(D-101)", () => {
  assert.equal(BALANCE_GAP_MIN, 120); assert.equal(BALANCE_TRAVEL_MAX, 20);
  const r = balGen([balW(), ...balE()]);
  // e1을 옮기면 이동이 꼭 20분 늘어난다(화요일 12 → 32분, 수요일 13 → 13분: 한도와 같으면 옮긴다). 다음으로 가까운 e2까지 옮기면 차이가 120분 아래가 된다
  assert.deepEqual(balDays(r), ["e1 e2 w1", "e3 e4"]); assert.deepEqual(r.overflow, []);
  assert.deepEqual(r.days.map(balSpare), [266, 331]); assert.deepEqual(r.days.map((d) => d.summary.travelMin), [34, 14]);
  assert.deepEqual(r.days[1].overflow, ["e1", "e2"]); // 그날에 두려다 다른 날로 간 곳
  for (const d of r.days) { assert.equal(d.items.filter((i) => i.meal === "lunch").length, 1); assert.equal(d.items.filter((i) => i.meal === "dinner").length, 1); }
  assert.deepEqual(balGen([balW(), ...balE()]), r); // 결정적
  // 열린 날이 하나뿐이면 옮길 곳이 없다
  const one = balGen([balW(), ...balE()], {}, BAL_DATES.slice(0, 1));
  assert.deepEqual(balDays(one), ["e1 e2 e3 e4"]); assert.deepEqual(one.overflow, [{ id: "w1", reason: "시간 부족" }]);
});

test("generate 고르기: 차이가 120분 이상일 때만 옮기고, 받는 날이 더 빠듯해지거나 끼니가 줄거나 이동이 20분 넘게 늘면 옮기지 않는다(D-101, D-143)", () => {
  const sq = mk("e1", 40.4169, -3.6960, "square"); // e1이 45분짜리 광장이면 수요일의 남는 시간은 152분
  // w1을 331분으로 늘리면 화요일의 남는 시간은 272분(차이 120분), 332분이면 271분(차이 119분)
  assert.deepEqual(balDays(balGen([balW(), ...balE(sq)], { dwellOverrides: { w1: 331 } })), ["e1 w1", "e2 e3 e4"]);
  const keep = balGen([balW(), ...balE(sq)], { dwellOverrides: { w1: 332 } });
  assert.deepEqual(balDays(keep), ["w1", "e1 e2 e3 e4"]); assert.deepEqual(keep.days.map(balSpare), [271, 152]);
  // 받는 날이 넘치거나 더 빠듯해지면 옮기지 않는다: w1이 400분이면 차이는 141분이지만 e1·e2를 받으면 화요일이 넘치고(①), e3·e4를 받으면 화요일의 남는 시간이 수요일의 62분보다 적어진다(②)
  const tight = balGen([balW(), ...balE()], { dwellOverrides: { w1: 400 } });
  assert.deepEqual(balDays(tight), ["w1", "e1 e2 e3 e4"]); assert.deepEqual(tight.days.map(balSpare), [203, 62]);
  // ⑥ 끼니가 줄면 옮기지 않는다(D-143): w1이 300분, e1이 90분이면 차이는 196분이다. e1을 받은 화요일은 e1이 10:40에 끝나 점심(13:00부터)까지 120분 넘게 기다려야 하고,
  // w1(11:02~16:02)이 끝나면 점심을 둘 수 있는 시각(16:00)이 지나 점심 칸이 사라진다. 변이 시험에서 이 조건을 빼면 e1이 화요일로 가는 것을 확인한 입력이다(다른 곳은 이동 한도에 걸린다)
  const meal = balGen([balW(), ...balE()], { dwellOverrides: { w1: 300, e1: 90 } });
  assert.deepEqual(balDays(meal), ["w1", "e1 e2 e3 e4"]); assert.deepEqual(meal.days.map(balSpare), [303, 107]);
  assert.deepEqual(meal.days.map(mealLine), ["w1@09:12 lunch@14:12 dinner@20:00", "e1@09:10 e2@10:41 lunch@13:00 e3@14:16 e4@16:32 dinner@20:00"]);
  // 이동 한도: w1이 더 서쪽이면 e1을 옮길 때 이동이 21분 늘어난다(차이는 485분)
  const far = balGen([balW(-3.72), ...balE()]);
  assert.deepEqual(balDays(far), ["w1", "e1 e2 e3 e4"]); assert.deepEqual(far.days.map(balSpare), [547, 62]);
});

test("generate 고르기: 예약 시각을 정한 곳, 날짜를 정한 곳, 순서를 고정한 날, 받는 날에 쉬는 곳은 옮기지 않고 운영 시간 표시가 늘면 옮기지 않는다(D-101)", () => {
  // 예약 시각을 정한 e1은 두고 다음으로 가까운 e2와 e3를 옮긴다(w1을 조금 동쪽(-3.7090)에 둔다: 기본 자리에서는 e2를 옮길 때 이동이 23분 늘어 한도에 걸린다)
  const fx = balGen([balW(-3.709), ...balE()], { fixed: { e1: "10:00" } });
  assert.deepEqual(balDays(fx), ["e2 e3 w1", "e1 e4"]); assert.equal(fx.days[1].items.find((i) => i.id === "e1").start, 600);
  assert.deepEqual(balDays(balGen([balW(), ...balE()], { fixed: { e1: "10:00" } })), ["w1", "e1 e2 e3 e4"]);
  // 날짜를 정한 곳: e3·e4를 수요일에 두면 자동 배정인 e1·e2만 옮겨진다. e1만 수요일에 두면 e1은 남고, 다른 곳은 이동 한도에 걸려 남는다
  assert.deepEqual(balDays(balGen([balW(), ...balE()], { assigned: { "2027-05-05": ["e3", "e4"] } })), ["e1 e2 w1", "e3 e4"]);
  assert.deepEqual(balDays(balGen([balW(), ...balE()], { assigned: { "2027-05-05": ["e1"] } })), ["w1", "e1 e2 e3 e4"]);
  // 순서를 고정한 날은 그대로다
  const lock = ["e1", "e2", "e3", "e4"];
  const lk = balGen([balW(), ...balE()], { assigned: { "2027-05-05": lock }, dayExtra: { "2027-05-05": { lockedOrder: lock } } });
  assert.deepEqual(lk.days.map((d) => d.items.filter((i) => i.kind === "place").map((i) => i.id)), [["w1"], lock]);
  // 받는 날(화요일)에 쉬는 e1은 옮기지 않는다
  const shut = balGen([balW(), ...balE(mk("e1", 40.4169, -3.6960, "heritage", "We-Su 09:00-21:00"))]);
  assert.deepEqual(balDays(shut), ["w1", "e1 e2 e3 e4"]); assert.ok(shutDay(mk("e1", 40.4169, -3.6960, "heritage", "We-Su 09:00-21:00"), "2027-05-04"));
  // 운영 시간 표시: w1이 출발지에 더 가까우면(-3.7100) 화요일은 w1부터 돈다. 영업시간이 없으면 e1·e2가 옮겨지지만,
  // e1이 11:30에 닫으면 화요일에는 마감을 넘기게 되어("확인 필요") 옮기지 않는다
  assert.deepEqual(balDays(balGen([balW(-3.71), ...balE()])), ["e1 e2 w1", "e3 e4"]);
  const early = balGen([balW(-3.71), ...balE(mk("e1", 40.4169, -3.6960, "heritage", "09:00-11:30"))]);
  assert.deepEqual(balDays(early), ["w1", "e1 e2 e3 e4"]); assert.equal(early.days[1].items.find((i) => i.id === "e1").flag, null);
});

test("generate 고르기: 옮기는 조건을 하나씩 가르는 입력(넘치지 않음, 빠듯한 쪽이 느슨해짐, 차이가 줌, 남는 시간에 끼니가 듦, D-101)", () => {
  // 변이 시험에서 원본과 결과가 갈리는 것을 확인한 입력이다(저장소 밖 조사 스크립트로 머무는 시간을 훑어 골랐다)
  const w2 = mk("w2", 40.4172, -3.7124, "square"), c1 = mk("c1", 40.4169, -3.7040, "square"), c2 = mk("c2", 40.4172, -3.7036, "square");
  const D3 = ["2027-05-04", "2027-05-05", "2027-05-06"];
  const all = (r, n) => assert.equal(r.days.reduce((sum, d) => sum + d.items.filter((i) => i.kind === "place").length, 0) + r.overflow.length, n);
  // ① 받는 날이 넘치면 옮기지 않는다(넘치는데 옮기면 w2가 일정에서도 초과분에서도 사라진다)
  const a = balGen([balW(), w2, ...balE()], { dwellOverrides: { w1: 125, w2: 200, e1: 180 } });
  assert.deepEqual(balDays(a), ["e1 w1 w2", "e2 e3 e4"]); all(a, 6);
  // ① 보내는 날이 넘치면 옮기지 않는다(세 날)
  const b = balGen([balW(), c1, c2, ...balE()], { dwellOverrides: { w1: 255, c1: 375 } }, D3);
  assert.deepEqual(balDays(b), ["c2 e1 w1", "e2 e3 e4", "c1"]); all(b, 7);
  // ② 빠듯한 쪽이 느슨해져야 한다(이 조건이 없으면 e1 대신 e2가 간다)
  assert.deepEqual(balDays(balGen([balW(), ...balE()], { dwellOverrides: { w1: 115 } })), ["e1 w1", "e2 e3 e4"]);
  // ③ 두 날의 차이가 줄어야 한다(이 조건이 없으면 e1이 3일째로, c2가 1일째로 간다)
  assert.deepEqual(balDays(balGen([balW(), c1, c2, ...balE()], { dwellOverrides: { w1: 300, c1: 270 } }, D3)), ["e1 w1", "e2 e3 e4", "c1 c2"]);
  // 남는 시간에는 끼니 칸도 든다: w1이 410분이면(16:02에 끝나 점심을 둘 수 있는 16:00을 넘긴다) 화요일에 점심 칸이 없어 남는 시간이 75분 더 많다(268분. 수요일은 137분).
  // 점심 칸이 있었다면 차이가 56분이라 옮기지 않았다
  const noLunch = balGen([balW(), ...balE()], { dwellOverrides: { w1: 410, e1: 60 } });
  assert.deepEqual(balDays(noLunch), ["e1 w1", "e2 e3 e4"]); assert.deepEqual(noLunch.days.map(mealLine), ["e1@09:10 w1@10:32 dinner@20:00", "e2@09:11 e3@11:27 lunch@13:42 e4@14:58 dinner@20:00"]);
  // 옮긴 뒤에는 옮길 곳이 없던 쌍도 다시 본다(두 날 가운데 하나가 바뀐 쌍)
  assert.deepEqual(balDays(balGen([balW(-3.71), c1, c2, ...balE()], { dwellOverrides: { w1: 285, c1: 315 } }, D3)), ["e4 w1", "e1 e2 e3", "c1 c2"]);
});

test("generate 고르기: 고른 뒤에 가벼워진 날로 초과분을 한 번 더 넣어 본다(D-101)", () => {
  // v1과 x는 17시에 여는 곳이라 하루에 하나만 든다. 화요일에 w1·v1·x가 놓이면 점수가 낮은 x가 빠지고, 수요일(e1~e4)은 꽉 차서 x를 받지 못한다.
  // 고르기가 e1을 화요일로 옮기면 수요일 저녁이 비어 x가 들어간다
  const list = [balW(), mk("v1", 40.4172, -3.7122, "heritage", "17:00-22:00"), { ...mk("x", 40.4166, -3.7118, "heritage", "17:00-22:00"), score: 0 }, ...balE()];
  const r = balGen(list, { dwellOverrides: { e4: 150 } });
  assert.deepEqual(balDays(r), ["e1 v1 w1", "e2 e3 e4 x"]); assert.deepEqual(r.overflow, []);
  const x = r.days[1].items.find((i) => i.id === "x"); assert.ok(x.start >= 17 * 60 && x.end <= 22 * 60 && x.flag === null);
});

// 고르기 전(2026-12-20, 커밋 40b33fd5의 엔진): 2·8·8곳, 마지막 장소의 끝 13:58·19:45·21:56, 채운 시간 298·570·558분, 이동 28·60·58분
const BCN18_DAYS = ["Q746333 Q658271 Q212867 Q159848", "Q17155 Q327940 Q275715 Q850593 Q597051 Q1122701 Q807915", "Q908802 Q461371 Q631075 Q48435 Q336246 Q507282 Q207870"];
const BCN18_ENDS = ["18:58", "18:04", "19:19"];
test("generate 고르기: 바르셀로나 18곳·3일의 고정 출력(좌표로만 묶으면 2·8·8곳, D-101)", () => {
  const fx = fxOf("barcelona18"); const { r } = gen89(fx, { scoreOf: (p) => p.score });
  const pl = (d) => d.items.filter((i) => i.kind === "place");
  assert.deepEqual(r.days.map((d) => pl(d).map((i) => i.id).join(" ")), BCN18_DAYS);
  assert.deepEqual(r.overflow, []); assert.deepEqual(r.days.map((d) => pl(d).length), [4, 7, 7]);
  assert.deepEqual(r.days.map((d) => toHHMM(pl(d)[pl(d).length - 1].end)), BCN18_ENDS);
  // 채운 시간(머무는 시간 + 이동)이 가장 긴 날과 가장 짧은 날의 차이가 120분 아래다(고르기 전에는 2곳인 1일째가 13:58에 끝났다)
  const load = r.days.map((d) => pl(d).reduce((sum, i) => sum + (i.end - i.start) + i.travel.min, 0));
  assert.deepEqual(load, [476, 469, 491]); assert.deepEqual(r.days.map((d) => d.summary.travelMin), [56, 49, 51]);
  assert.ok(Math.max(...load) - Math.min(...load) < BALANCE_GAP_MIN);
  for (const d of r.days) { const lunch = d.items.find((i) => i.meal === "lunch"); assert.ok(lunch.start >= 780 && lunch.start <= 900); assert.equal(d.items.filter((i) => i.meal === "dinner").length, 1); }
});

// T-116 단계 1(D-108): 날짜를 받지 못한 여행지의 고른 곳이 일정에도 초과분에도 남지 않던 결함(E4 4절 8항).
// 고정 입력: 모의 검증(T-115)의 재현과 같은 꼴(날은 A·B 여행지에만 있고 C·D 여행지는 날이 없다)
test("generate: 날짜를 받지 못한 여행지의 고른 곳은 초과분에 \"여행지에 날짜 없음\"으로 남는다(D-108)", () => {
  const A = [mk("a1", 40.41, -3.70, "square"), mk("a2", 40.42, -3.71, "square")], B = [mk("b1", 39.47, -0.37, "square")];
  const C = [mk("c1", 37.17, -3.59, "heritage"), mk("c2", 37.18, -3.59, "square"), mk("c3", 37.18, -3.60, "square")], D = [mk("d1", 36.72, -4.42, "square")];
  const all = new Map([...A, ...B, ...C, ...D].map((p) => [p.id, p]));
  const days = [{ date: "2027-03-20", cityId: "A", origin: { lat: 40.41, lon: -3.70, name: "A" } }, { date: "2027-03-21", cityId: "B", origin: { lat: 39.47, lon: -0.37, name: "B" } }];
  const scoreOf = (p) => ({ c2: 0.9, c1: 0.5, c3: 0.5 })[p.id] || 0;
  const run = (assigned = {}) => generate({ days, placesByCity: { __all: all, A, B, C, D }, assigned, travelFor: () => travel, meals: [], dayStart: "09:00", dayEnd: "22:00", scoreOf });
  const r = run();
  const placed = r.days.flatMap((d) => d.items.filter((it) => it.kind === "place").map((it) => it.id));
  assert.deepEqual(placed.slice().sort(), ["a1", "a2", "b1"]);
  // 날이 없는 여행지의 곳: 입력의 여행지 순서(C, D), 여행지 안에서는 점수가 높은 순(같으면 ID 순)
  assert.deepEqual(r.overflow, [{ id: "c2", reason: REASON_NO_DAY }, { id: "c1", reason: REASON_NO_DAY }, { id: "c3", reason: REASON_NO_DAY }, { id: "d1", reason: REASON_NO_DAY }]);
  assert.equal(REASON_NO_DAY, "여행지에 날짜 없음");
  // 고른 곳은 모두 일정이나 초과분에 있다
  assert.deepEqual([...new Set(placed.concat(r.overflow.map((o) => o.id)))].sort(), [...all.keys()].sort());
  // 사용자가 다른 여행지의 날에 둔 곳은 그 날에서 다루고 "날짜 없음"에는 넣지 않는다(가까운 곳이면 그 날에 놓이고, 너무 멀어 들지 못하면 그 날의 이유로 초과분이 된다)
  const near = mk("c4", 39.48, -0.37, "square"); all.set("c4", near);
  const r2 = generate({ days, placesByCity: { __all: all, A, B, C: [...C, near], D }, assigned: { "2027-03-21": ["c4", "c1"] }, travelFor: () => travel, meals: [], dayStart: "09:00", dayEnd: "22:00", scoreOf });
  assert.ok(r2.days[1].items.some((it) => it.id === "c4"));
  assert.deepEqual(r2.overflow, [{ id: "c1", reason: "시간 부족" }, { id: "c2", reason: REASON_NO_DAY }, { id: "c3", reason: REASON_NO_DAY }, { id: "d1", reason: REASON_NO_DAY }]);
  all.delete("c4");
  // 모든 여행지에 날이 있으면 전과 같다(이유에 "날짜 없음"이 없다)
  const r3 = generate({ days, placesByCity: { __all: all, A, B }, travelFor: () => travel, meals: [], dayStart: "09:00", dayEnd: "22:00" });
  assert.deepEqual(r3.overflow, []);
});

test("regenerateEdit: 날짜를 받지 못한 여행지의 초과분은 다른 날을 고쳐도 이유와 함께 남는다(D-108)", () => {
  const A = [mk("a1", 40.41, -3.70, "square"), mk("a2", 40.42, -3.71, "square")], C = [mk("c1", 37.17, -3.59, "heritage")];
  const all = new Map([...A, ...C].map((p) => [p.id, p]));
  const days = [{ date: "2027-03-20", cityId: "A", origin: { lat: 40.41, lon: -3.70, name: "A" } }];
  const common = { travelFor: () => travel, meals: [], dayStart: "09:00", dayEnd: "22:00" };
  const prev = generate({ days, placesByCity: { __all: all, A, C }, ...common });
  assert.deepEqual(prev.overflow, [{ id: "c1", reason: REASON_NO_DAY }]);
  const r = regenerateEdit({ kind: "remove", id: "a2" }, { prev, days, selection: ["a1", "c1"], getPlace: (id) => all.get(id), destOf: (p) => (p.id.startsWith("c") ? "C" : "A"), ...common });
  assert.deepEqual(r.itinerary.days[0].items.filter((it) => it.kind === "place").map((it) => it.id), ["a1"]); // 다른 여행지의 곳을 빈 시간에 끌어오지 않는다
  assert.deepEqual(r.itinerary.overflow, [{ id: "c1", reason: REASON_NO_DAY }]);
});

// T-116 단계 2(D-109): 예약 시각을 정한 장소가 동선의 자리에 그대로 놓여 예약 앞이 비거나 다른 곳이 빠지던 결함(E4 4절 7항).
// 고정 입력: 마드리드 중심의 다섯 곳. 기대값은 고친 엔진의 출력이고, "전"은 고치기 전 엔진의 출력이다
const FX = { sol: mk("sol", 40.4169, -3.7033, "square"), mayor: mk("mayor", 40.4154, -3.7074, "square"), retiro: mk("retiro", 40.4150, -3.6840, "park"), debod: mk("debod", 40.4240, -3.7178, "heritage"), palacio: mk("palacio", 40.4180, -3.7143, "heritage") };
const fxDay = (places, extra = {}) => placeDay({ start: "09:00", end: "22:00", date: "2027-06-05", places, origin: HOME, travel, meals: [], ...extra });
const fxRows = (r) => r.items.map((it) => [it.kind === "place" ? it.id : it.meal, toHHMM(it.start), toHHMM(it.end)]);
test("placeDay: 예약 시각을 정한 장소가 먼저 자리를 잡고 나머지를 앞뒤에 채운다(D-109)", () => {
  const r = fxDay([{ p: FX.sol, dwell: 45, fixedAt: toMin("15:00") }, { p: FX.mayor, dwell: 45 }, { p: FX.retiro, dwell: 90 }, { p: FX.debod, dwell: 60 }, { p: FX.palacio, dwell: 120 }]);
  // 전: 점심 12:30 → sol 15:00 → mayor → palacio → debod → 저녁, retiro는 들지 못함(오전이 통째로 비었다)
  assert.deepEqual(fxRows(r), [["mayor", "09:06", "09:51"], ["palacio", "10:02", "12:02"], ["debod", "12:14", "13:14"], ["lunch", "13:14", "14:29"], ["sol", "15:00", "15:45"], ["retiro", "16:12", "17:42"], ["dinner", "20:00", "21:30"]]);
  assert.deepEqual(r.overflow, []);
  const sol = r.items.find((it) => it.id === "sol"); assert.equal(sol.fixed, true); assert.equal(sol.lateMin, undefined); assert.equal(sol.overMin, undefined);
  // 예약 시각을 정한 장소가 없으면 전과 같다
  assert.deepEqual(fxRows(fxDay([{ p: FX.mayor, dwell: 45 }, { p: FX.retiro, dwell: 90 }, { p: FX.debod, dwell: 60 }, { p: FX.palacio, dwell: 120 }])),
    [["mayor", "09:06", "09:51"], ["palacio", "10:02", "12:02"], ["debod", "12:14", "13:14"], ["lunch", "13:14", "14:29"], ["retiro", "15:19", "16:49"], ["dinner", "20:00", "21:30"]]);
  // 순서가 고정된 날은 그 순서를 따른다(예약 시각을 정한 곳도 제자리)
  assert.deepEqual(fxRows(fxDay([{ p: FX.sol, dwell: 45, fixedAt: toMin("15:00") }, { p: FX.mayor, dwell: 45 }, { p: FX.retiro, dwell: 90 }], { order: [0, 1, 2] })),
    [["lunch", "13:00", "14:15"], ["sol", "15:00", "15:45"], ["mayor", "15:51", "16:36"], ["retiro", "17:09", "18:39"], ["dinner", "20:00", "21:30"]]);
});
test("placeDay: 예약끼리 겹치면 일정은 만들고 늦는 곳에 lateMin을 적는다. 끝이 하루 마감을 넘으면 overMin(D-109)", () => {
  // 예약 10:00(120분)과 11:00: 앞의 것이 12:00에 끝나므로 뒤의 것은 이동 6분을 더해 66분 늦는다
  const r = fxDay([{ p: FX.sol, dwell: 120, fixedAt: toMin("10:00") }, { p: FX.mayor, dwell: 60, fixedAt: toMin("11:00") }, { p: FX.retiro, dwell: 90 }]);
  assert.deepEqual(fxRows(r), [["sol", "10:00", "12:00"], ["mayor", "12:06", "13:06"], ["lunch", "13:06", "14:21"], ["retiro", "14:54", "16:24"], ["dinner", "20:00", "21:30"]]);
  assert.equal(r.items.find((it) => it.id === "mayor").lateMin, 66); assert.equal(r.items.find((it) => it.id === "sol").lateMin, undefined);
  assert.deepEqual(r.overflow, []);
  // 예약 21:15에 180분: 마감(22:00) 전에 시작하므로 넣고, 넘긴 135분을 적는다. 끝 시각은 자정을 넘는다(24:15). 전: mayor가 들지 못했다
  const late = fxDay([{ p: FX.sol, dwell: 180, fixedAt: toMin("21:15") }, { p: FX.mayor, dwell: 45 }]);
  const sol = late.items.find((it) => it.id === "sol");
  assert.deepEqual([sol.start, sol.end, sol.overMin, sol.lateMin], [toMin("21:15"), 1455, 135, undefined]);
  assert.deepEqual(fxRows(late).map((x) => x[0]), ["mayor", "lunch", "dinner", "sol"]); assert.deepEqual(late.overflow, []);
});
test("generate: 예약 시각을 정한 곳이 있어도 고른 곳은 모두 일정이나 초과분에 있고, 예약한 곳은 그 시각에 시작한다(D-109)", () => {
  const list = Object.values(FX); const all = new Map(list.map((p) => [p.id, p]));
  const days = [{ date: "2027-06-05", cityId: "M", origin: HOME }, { date: "2027-06-06", cityId: "M", origin: HOME }];
  const r = generate({ days, placesByCity: { __all: all, M: list }, fixed: { palacio: "16:00" }, travelFor: () => travel, meals: [], dayStart: "09:00", dayEnd: "22:00" });
  const placed = r.days.flatMap((d) => d.items.filter((it) => it.kind === "place"));
  assert.deepEqual([...placed.map((it) => it.id), ...r.overflow.map((o) => o.id)].sort(), [...all.keys()].sort());
  const pal = placed.find((it) => it.id === "palacio"); assert.equal(toHHMM(pal.start), "16:00"); assert.equal(pal.lateMin, undefined);
});

// T-116 단계 3(D-110): 그날 영업이 끝난 뒤에 닿는 자동 배정 장소가 그 자리에 놓이던 결함(E4 4절 6항).
// 고정 입력: 마드리드 중심의 네 곳과 동쪽의 박물관 하나(동선의 마지막 자리). 2027-06-05는 토요일
const HB = [{ p: FX.sol, dwell: 45 }, { p: FX.mayor, dwell: 45 }, { p: FX.palacio, dwell: 120 }, { p: FX.debod, dwell: 60 }];
const mus = (hrs) => mk("mus", 40.4150, -3.6840, "museum", hrs);
const hLine = (r) => r.items.map((it) => `${it.kind === "place" ? it.id : it.meal}@${toHHMM(it.start)}${it.flag && it.flag !== "no_hours" ? ":" + it.flag : ""}`).join(" ");
test("placeDay: 영업이 끝난 뒤에 닿는 자동 배정 장소는 앞자리로 옮기고, 옮길 자리가 없으면 그날에 놓지 않는다(D-110)", () => {
  // 10:00~14:00에 여는 박물관: 전에는 동선의 마지막 자리(16:04)에 "마감을 넘길 수 있음"으로 놓였다. 이제 열린 시간 안의 앞자리로 간다
  // (끼니 시각을 바꾼 뒤(D-143)에는 첫 자리와 둘째 자리의 빈 시간과 이동의 합이 같아(이동 83분) 먼저 살핀 첫 자리에 놓인다. 박물관은 여는 10:00에 시작한다)
  const pulled = fxDay([...HB, { p: mus("10:00-14:00"), dwell: 90 }]);
  assert.equal(hLine(pulled), "mus@10:00 sol@11:57 mayor@12:48 lunch@13:33 palacio@14:59 debod@17:11 dinner@20:00"); assert.deepEqual(pulled.overflow, []); assert.deepEqual(pulled.afterHours, []);
  assert.equal(pulled.items.find((it) => it.id === "mus").flag, null);
  // 하루 시작 전에 닫는 곳: 어느 자리에서도 닫혀 있으므로 놓지 않고 들지 못한 장소와 afterHours로 돌려준다. 다른 곳의 배치는 그 곳이 없을 때와 같다
  const out = fxDay([...HB, { p: mus("07:00-08:30"), dwell: 90 }]);
  assert.equal(hLine(out), "sol@09:00 mayor@09:51 palacio@10:47 debod@12:59 lunch@13:59 dinner@20:00"); assert.deepEqual(out.overflow, ["mus"]); assert.deepEqual(out.afterHours, ["mus"]);
  assert.equal(hLine(out), hLine(fxDay(HB)));
  // 사용자가 그날에 둔 곳(keep)은 놓고 "그 시간에는 닫혀 있음"을 붙인다. afterHours에는 적지 않는다
  const kept = fxDay([...HB, { p: mus("07:00-08:30"), dwell: 90, keep: true }]);
  assert.equal(hLine(kept), "sol@09:00 mayor@09:51 palacio@10:47 debod@12:59 lunch@13:59 mus@16:04:closed_then dinner@20:00"); assert.deepEqual(kept.overflow, []); assert.deepEqual(kept.afterHours, []);
  // 순서가 고정된 날에는 옮기지 않는다: 사용자가 둔 곳은 표시와 함께 그 자리에, 자동 배정이면 놓지 않는다
  const locked = fxDay([...HB, { p: mus("10:00-14:00"), dwell: 90, keep: true }], { order: [0, 1, 2, 3, 4] });
  assert.equal(hLine(locked), "sol@09:00 mayor@09:51 palacio@10:47 debod@12:59 lunch@13:59 mus@16:04:closed_then dinner@20:00");
  assert.deepEqual(fxDay([...HB, { p: mus("10:00-14:00"), dwell: 90 }], { order: [0, 1, 2, 3, 4] }).afterHours, ["mus"]);
  // 영업시간 참고값이 없는 곳은 전과 같이 마지막 자리에 놓인다
  assert.equal(hLine(fxDay([...HB, { p: mus(null), dwell: 90 }])), "sol@09:00 mayor@09:51 palacio@10:47 debod@12:59 lunch@13:59 mus@16:04 dinner@20:00");
});
const genH = (hrs, extra = {}) => { const l = [FX.sol, FX.mayor, FX.palacio, FX.debod, mus(hrs)]; const all = new Map(l.map((p) => [p.id, p])); const days = [{ date: "2027-06-05", cityId: "M", origin: HOME }, { date: "2027-06-06", cityId: "M", origin: HOME }];
  return { all, days, r: generate({ days, placesByCity: { __all: all, M: l }, travelFor: () => travel, meals: [], dayStart: "09:00", dayEnd: "22:00", ...extra }) }; };
test("generate: 영업이 끝난 뒤에만 닿는 곳은 초과분이 되고 이유는 \"영업시간에 맞는 자리 없음\"이다. 사용자가 날짜에 두면 표시와 함께 놓인다(D-110)", () => {
  // 어느 날에도 하루 시작 전에 닫는 박물관
  const { r, all, days } = genH("07:00-08:30");
  assert.deepEqual(r.overflow, [{ id: "mus", reason: REASON_HOURS }]); assert.equal(REASON_HOURS, "영업시간에 맞는 자리 없음");
  const flags = r.days.flatMap((d) => d.items.filter((it) => it.kind === "place").map((it) => it.flag));
  assert.ok(!flags.includes("closed_then") && !flags.includes("closed_or_short")); assert.ok(r.days.every((d) => !("afterHours" in d)), "하루 결과에 afterHours를 남기지 않는다");
  assert.deepEqual([...r.days.flatMap(placeIds), ...r.overflow.map((o) => o.id)].sort(), [...all.keys()].sort());
  // 열린 시간에 닿을 수 있는 박물관은 그 시간 안에 놓인다(초과분 없음)
  const ok = genH("10:00-14:00").r; assert.deepEqual(ok.overflow, []);
  const m = ok.days.flatMap((d) => d.items).find((it) => it.id === "mus"); assert.equal(m.flag, null); assert.ok(m.start >= toMin("10:00") && m.end <= toMin("14:00"));
  // 사용자가 날짜에 둔 곳은 닫힌 시각이어도 놓고 "그 시간에는 닫혀 있음"을 붙인다
  const pin = genH("07:00-08:30", { assigned: { "2027-06-06": ["mus"] } }).r; assert.deepEqual(pin.overflow, []);
  assert.deepEqual(pin.days[1].items.filter((it) => it.id === "mus").map((it) => it.flag), ["closed_then"]);
  // 부분 다시 계산: 초과분의 그 곳을 날짜로 옮기면 사용자가 둔 곳이 되어 표시와 함께 놓이고, 다른 날은 그대로다
  const a = regenerateEdit({ kind: "move", id: "mus", date: "2027-06-06" }, { days, getPlace: (id) => all.get(id), destOf: () => "M", travelFor: () => travel, meals: [], dayStart: "09:00", dayEnd: "22:00", prev: r, selection: [...all.keys()], assigned: { "2027-06-06": ["mus"] } });
  assert.equal(a.landed, true); assert.deepEqual(a.itinerary.days[1].items.filter((it) => it.id === "mus").map((it) => it.flag), ["closed_then"]);
  assert.deepEqual(a.itinerary.days[0], r.days[0]); assert.deepEqual(a.itinerary.overflow.filter((o) => o.id === "mus"), []);
});

// T-116 단계 4(D-111): 첫날·마지막 날의 시간(E4 4절 3항). 고정 입력: 마드리드 중심의 네 곳, 하루 09:00~22:00, 끼니 보통
test("generate: 출발 기준 마감은 하루 마감보다 늦어지지 않고, 하루 여행은 도착과 출발을 모두 적용한다(D-111)", () => {
  const l = [FX.sol, FX.mayor, FX.palacio, FX.debod]; const all = new Map(l.map((p) => [p.id, p]));
  const gen = (days, extra = {}) => generate({ days: days.map((d, i) => ({ date: `2027-06-0${5 + i}`, cityId: "M", origin: HOME, ...d })), placesByCity: { __all: all, M: l }, travelFor: () => travel, meals: ["normal"], dayStart: "09:00", dayEnd: "22:00", ...extra });
  const ends = (d) => Math.max(...d.items.map((it) => it.end));
  // 하루 마감 18:00에 23:30 출국: 전에는 그날 마감이 20:30으로 늘어 저녁 칸(18:00~19:30)이 놓였다
  const late = gen([{}, { edge: "depart", departAt: "23:30", departMode: "flight" }], { dayEnd: "18:00" });
  assert.ok(ends(late.days[1]) <= toMin("18:00")); assert.ok(!late.days[1].items.some((it) => it.kind === "meal" && it.meal === "dinner"));
  // 출국이 이르면 전과 같이 출발 3시간 전에 끝난다
  const early = gen([{}, { edge: "depart", departAt: "17:00", departMode: "flight" }]); assert.ok(ends(early.days[1]) <= toMin("14:00"));
  // 하루 여행: 14:00부터(도착), 20:00까지(23:00 출국 3시간 전). 전에는 edge가 "depart"로 덮여 09:00부터 놓였다
  const one = gen([{ edge: "both", arriveAt: "14:00", departAt: "23:00", departMode: "flight" }]);
  assert.ok(Math.min(...one.days[0].items.map((it) => it.start)) >= toMin("14:00")); assert.ok(ends(one.days[0]) <= toMin("20:00")); assert.ok(one.days[0].items.some((it) => it.kind === "place"));
  assert.deepEqual([...one.days.flatMap(placeIds), ...one.overflow.map((o) => o.id)].sort(), [...all.keys()].sort());
  // 도착이 하루 마감보다 늦으면(23:59) 첫날은 비고 고른 곳은 다음 날에 든다
  const empty = gen([{ edge: "arrive", arriveAt: "23:59" }, {}]); assert.deepEqual(empty.days[0].items, []); assert.equal(placeIds(empty.days[1]).length, 4);
});


test("해가 떠 있는 동안: 영업시간 참고값이 없는 자연·해변은 해 뜨는 시각~지는 시각을 영업시간처럼 쓴다(D-114)", () => {
  assert.deepEqual(DAYLIGHT_CATS, ["nature", "beach"]);
  const view = mk("view", 40.4070, -3.7250, "nature"), beach = mk("beach", 28.1403, -15.4370, "beach"), park = mk("park", 40.4150, -3.6840, "park"), open24 = mk("cliff", 40.41, -3.72, "nature", "24/7");
  assert.equal(isOutdoor(view), true); assert.equal(isOutdoor(beach), true); assert.equal(isOutdoor(park), false); assert.equal(isOutdoor(null), false);
  // 마드리드의 동지: 08:34~17:51(tests/app/sun.test.js). 날짜가 없으면 쓰지 않는다
  assert.deepEqual(hoursFor(view, "2027-12-21"), { windows: [[514, 1071]], daylight: true }); assert.equal(hoursFor(view, null), null);
  assert.equal(hoursFor(park, "2027-12-21"), null); // 다른 범주에는 쓰지 않는다
  assert.deepEqual(hoursFor(open24, "2027-12-21").windows, [[0, 1440]]); assert.equal(hoursFor(open24, "2027-12-21").daylight, undefined); // 영업시간 글이 있으면 그 글을 따른다
  const day = (start, opt = {}) => placeDay({ start, end: "22:00", date: "2027-12-21", places: [{ p: view, dwell: 60, ...opt }], origin: { lat: view.lat, lon: view.lon, name: "o" }, travel, meals: [] });
  // 해가 떠 있는 동안 온전히 들면 표시 없이 놓이고 daylight가 붙는다(영업시간 정보 없음 표시는 붙지 않는다)
  const ok = day("10:00"); assert.deepEqual(ok.items.filter((i) => i.kind === "place").map((i) => [i.id, i.start, i.flag, i.daylight]), [["view", 600, null, true]]);
  // 해 뜨기 전에 닿으면 해가 뜰 때까지 기다린다
  assert.equal(day("08:00").items.find((i) => i.kind === "place").start, 514);
  // 머무는 동안 해가 지면 표시를 붙인다(17:20 시작, 17:51에 해가 진다)
  assert.equal(day("17:20").items.find((i) => i.kind === "place").flag, "closed_or_short");
  // 해가 진 뒤에 닿는 자동 배정 장소는 놓지 않는다(D-110의 규칙). 사용자가 그날에 둔 곳은 표시와 함께 놓는다
  const late = day("18:30"); assert.deepEqual(late.items.filter((i) => i.kind === "place"), []); assert.deepEqual(late.overflow, ["view"]); assert.deepEqual(late.afterHours, ["view"]);
  const kept = day("18:30", { keep: true }).items.find((i) => i.kind === "place"); assert.equal(kept.flag, "closed_then"); assert.equal(kept.daylight, true);
  // 공원처럼 해를 쓰지 않는 곳은 전과 같다: 밤에도 놓이고 영업시간 정보 없음 표시
  const pk = placeDay({ start: "18:30", end: "22:00", date: "2027-12-21", places: [{ p: park, dwell: 60 }], origin: { lat: park.lat, lon: park.lon, name: "o" }, travel, meals: [] }).items.find((i) => i.kind === "place");
  assert.equal(pk.flag, "no_hours"); assert.equal(pk.daylight, undefined);
});

test("dayWindow: 그날의 창은 도착 시각, 출발 여유, 이동 블록을 반영한다(4절 3항. generate와 추천 수가 같이 쓴다)", () => {
  assert.deepEqual(dayWindow({}, "09:00", "22:00"), { start: "09:00", end: "22:00", len: 780, move: null, back: null });
  // 첫날: 도착 시각부터(하루 시작보다 이르면 하루 시작). 마지막 날: 비행기 출발 3시간 전까지(하루 마감보다 늦어지지 않는다)
  assert.equal(dayWindow({ edge: "arrive", arriveAt: "15:00" }, "09:00", "22:00").len, 420); assert.equal(dayWindow({ edge: "arrive", arriveAt: "07:00" }, "09:00", "22:00").len, 780);
  assert.deepEqual(dayWindow({ edge: "depart", departAt: "16:00", departMode: "flight" }, "09:00", "22:00"), { start: "09:00", end: "13:00", len: 240, move: null, back: null });
  assert.equal(dayWindow({ edge: "depart", departAt: "23:50", departMode: "train" }, "09:00", "22:00").len, 780); assert.equal(dayWindow({ edge: "both", arriveAt: "11:00", departAt: "20:00", departMode: "flight" }, "09:00", "22:00").len, 360);
  // 이동일: 하루 시작에 떠나 이동 블록(이동 + 여유)이 끝난 뒤부터
  assert.deepEqual(dayWindow({ move: { mode: "train", min: 182, allow: 60 } }, "09:00", "22:00"), { start: "13:02", end: "22:00", len: 538, move: { start: 540, end: 782, mode: "train", min: 182, allow: 60 }, back: null });
  assert.equal(dayWindow({ move: { mode: "car", min: 64, allow: 0 } }, "09:00", "22:00").len, 716); assert.equal(dayWindow({ move: { mode: "flight", min: 900, allow: 60 } }, "09:00", "22:00").len, 0);
  // generate가 같은 창을 쓴다: 이동일의 첫 장소는 이동 블록 뒤에 시작한다
  const r = generate({ days: [{ date: "2027-06-05", cityId: "m", origin: HOME, move: { mode: "train", min: 182, allow: 60 } }], placesByCity: { m: [P[1]] }, travelFor: () => travel, meals: [], dayStart: "09:00", dayEnd: "22:00" });
  assert.ok(r.days[0].items.find((i) => i.kind === "place").start >= 782);
});
test("당일치기 날(4절 3항, D-131): 가는 이동 뒤에 시작하고, 돌아오는 이동이 하루 마감까지 끝나도록 마감을 당긴다", () => {
  // 창: 09:00에 떠나 기차 25분 + 여유 60분 → 10:25 시작. 22:00까지 돌아오려면 20:35에는 떠나야 한다
  const w = dayWindow({ move: { mode: "train", min: 25, allow: 60 }, back: { mode: "train", min: 25, allow: 60 } }, "09:00", "22:00");
  assert.deepEqual(w, { start: "10:25", end: "20:35", len: 610, move: { start: 540, end: 625, mode: "train", min: 25, allow: 60 }, back: { min: 25, allow: 60, mode: "train", latest: 1235 } });
  // 오가는 이동이 하루보다 길면 머물 시간이 없다(창 길이 0)
  assert.equal(dayWindow({ move: { mode: "train", min: 400, allow: 60 }, back: { mode: "train", min: 400, allow: 60 } }, "09:00", "22:00").len, 0);
  const day = { date: "2027-06-05", cityId: "seg", base: "mad", origin: HOME, move: { mode: "train", min: 25, allow: 60 }, back: { mode: "train", min: 25, allow: 60 } };
  const r = generate({ days: [day], placesByCity: { seg: [P[1], P[2]] }, travelFor: () => travel, meals: [], dayStart: "09:00", dayEnd: "22:00" });
  const d = r.days[0], items = d.items.filter((i) => i.kind === "place"), last = items[items.length - 1];
  assert.equal(d.base, "mad"); assert.ok(items[0].start >= 625); assert.ok(last.end <= 1235);
  // 돌아오는 이동은 마지막 항목이 끝난 뒤에 떠난다. room은 머물 수 있는 시간(도착 ~ 늦어도 떠나야 하는 시각)
  assert.deepEqual(d.back, { start: d.summary.end, end: d.summary.end + 85, mode: "train", min: 25, allow: 60, latest: 1235, room: 610 });
  assert.ok(d.back.end <= 1320); assert.equal(DAYTRIP_MIN_STAY, 240);
  // 둔 장소가 없는 당일치기 날도 base와 back을 낸다(도착하자마자 돌아오는 것으로 적는다)
  const e = generate({ days: [day], placesByCity: { seg: [] }, travelFor: () => travel, meals: [], dayStart: "09:00", dayEnd: "22:00" }).days[0];
  assert.equal(e.base, "mad"); assert.equal(e.back.start, 625); assert.equal(e.back.room, 610);
  // 당일치기가 아닌 날에는 base와 back이 없다
  const n = generate({ days: [{ date: "2027-06-05", cityId: "m", origin: HOME }], placesByCity: { m: [P[1]] }, travelFor: () => travel, meals: [], dayStart: "09:00", dayEnd: "22:00" }).days[0];
  assert.equal("base" in n, false); assert.equal("back" in n, false);
  // 도시 사이 구간 정보(화면의 이동 카드)는 하루를 다시 계산해도 남긴다
  assert.deepEqual(keepLegs({ intercity: { from: "a" }, intercityBack: { from: "b" }, items: [] }), { intercity: { from: "a" }, intercityBack: { from: "b" } });
  assert.deepEqual(keepLegs({ intercity: { from: "a" } }), { intercity: { from: "a" } }); assert.deepEqual(keepLegs({}), {});
});

test("당일치기 날의 저녁(4절 3항, D-162): 현지에 저녁 칸을 두지 않고, 돌아온 뒤 본거지에서 먹는 저녁을 적는다", () => {
  // 끼니 칸: noDinner면 저녁을 세지도 두지도 않는다(점심은 그대로)
  assert.equal(mealLoad(540, 1320, []), 165); assert.equal(mealLoad(540, 1320, [], true), 75); assert.equal(mealLoad(1200, 1320, [], true), 0);
  assert.deepEqual(mealRoom({ start: "10:25", end: "20:35", meals: [] }), { lunch: true, dinner: true });
  assert.deepEqual(mealRoom({ start: "10:25", end: "20:35", meals: [], noDinner: true }), { lunch: true, dinner: false });
  // 하루 배치: 저녁 칸이 없다. 예약 시각을 정하지 않은 식당은 저녁이 되지 못한다(하나만 점심이 되고 다른 하나는 들지 못한다)
  const arg = { start: "10:25", end: "20:35", date: "2027-06-05", places: [P[1], P[2]].map((p) => ({ p, dwell: 60 })), origin: HOME, travel, meals: [] };
  const meal = (r, k) => r.items.filter((i) => i.meal === k).length;
  assert.equal(meal(placeDay(arg), "dinner"), 1);
  const nd = placeDay({ ...arg, noDinner: true }); assert.equal(meal(nd, "dinner"), 0); assert.equal(meal(nd, "lunch"), 1);
  const two = placeDay({ ...arg, places: [eatery("r1"), eatery("r2"), P[1]].map((p) => ({ p, dwell: 90 })), noDinner: true });
  assert.equal(meal(two, "lunch"), 1); assert.equal(meal(two, "dinner"), 0); assert.equal(two.overflow.length, 1);
  // 예약 시각을 정한 저녁 식당은 그 시각에 둔다(사용자가 정한 것이다)
  const fx = placeDay({ ...arg, places: [{ p: eatery("r3"), dwell: 90, fixedAt: 1140 }], noDinner: true });
  assert.equal(fx.items.find((i) => i.id === "r3").meal, "dinner");
  // 돌아온 뒤의 저녁: 닿은 시각과 그 여행의 저녁 시작(보통 20:00) 가운데 늦은 쪽에 시작한다
  assert.deepEqual(backDinner(1100, "09:00", "22:00", []), { start: 1200, end: 1290 });
  assert.deepEqual(backDinner(1290, "09:00", "22:00", []), { start: 1290, end: 1380 }); // 늦게 돌아오면 하루 마감(22:00)을 넘겨 끝난다(늦은 저녁)
  assert.deepEqual(backDinner(1100, "09:00", "22:00", ["light"]), { start: 1200, end: 1275 });
  assert.deepEqual(backDinner(1000, "09:00", "20:00", []), { start: 1110, end: 1200 }); // 하루 마감이 이른 여행은 저녁도 당긴 시각(18:30)부터
  assert.equal(backDinner(1000, "09:00", "19:00", []), null); assert.equal(backDinner(NaN, "09:00", "22:00", []), null); // 묵는 날에도 저녁 칸을 두지 않는 여행, 읽지 못한 시각
  // 일정 생성: 당일치기 날은 저녁 칸 없이 마지막 항목 뒤에 돌아오고, 돌아온 뒤의 저녁(backDinner)을 적는다
  const day = { date: "2027-06-05", cityId: "seg", base: "mad", origin: HOME, move: { mode: "train", min: 25, allow: 60 }, back: { mode: "train", min: 25, allow: 60 } };
  const gen = (d, pl = [P[1], P[2]], fixed = {}) => generate({ days: [d], placesByCity: { [d.cityId]: pl }, fixed, travelFor: () => travel, meals: [], dayStart: "09:00", dayEnd: "22:00" }).days[0];
  const d = gen(day), last = d.items[d.items.length - 1], at = Math.max(1200, d.back.end);
  assert.ok(d.items.every((i) => i.meal !== "dinner")); assert.equal(d.back.start, last.end); assert.deepEqual(d.backDinner, { start: at, end: at + 90 });
  assert.deepEqual(gen(day), d); // 결정적
  // 묵는 날에는 저녁 칸이 그대로 있고 backDinner가 없다
  const n = gen({ date: "2027-06-05", cityId: "m", origin: HOME });
  assert.ok(n.items.some((i) => i.kind === "meal" && i.meal === "dinner")); assert.equal("backDinner" in n, false);
  // 둔 장소가 없는 당일치기 날에도 돌아온 뒤의 저녁을 적는다
  assert.deepEqual(gen(day, []).backDinner, { start: 1200, end: 1290 });
  // 예약한 저녁 식당이 현지에 있는 날과 그날 출국하는 날에는 돌아온 뒤의 저녁을 적지 않는다
  const rsv = gen(day, [P[1], eatery("r3")], { r3: "19:00" });
  assert.equal(rsv.items.find((i) => i.id === "r3").meal, "dinner"); assert.equal("backDinner" in rsv, false);
  assert.equal("backDinner" in gen({ ...day, edge: "depart", departAt: "23:30", departMode: "flight" }), false);
});

// --- 한 덩어리 모으기(4절 4항 (사), D-121, T-121) ---
// 날 사이 고르기와 같은 가상의 입력을 쓴다: 표가 없으면 화요일에 e1 e2 w1, 수요일에 e3 e4가 놓인다.
// inPart(list, {안쪽 장소: 큰 장소}): 한 덩어리 검수 표를 붙인 것처럼 안쪽 장소에 part를 단다(앱에서는 applyGroup이 단다)
const inPart = (list, map) => list.map((p) => (map[p.id] ? { ...p, part: { id: map[p.id], name: map[p.id] } } : p));
const balOrder = (r) => r.days.map((d) => d.items.filter((i) => i.kind === "place").map((i) => i.id).join(" "));

test("generate 모으기: 큰 장소와 다른 날에 놓인 안쪽 장소를 큰 장소의 날로 옮긴다(D-121)", () => {
  assert.deepEqual(balDays(balGen([balW(), ...balE()])), ["e1 e2 w1", "e3 e4"]); // 표가 없으면 고르기까지의 결과 그대로
  const r = balGen(inPart([balW(), ...balE()], { e1: "e3" }));
  assert.deepEqual(balOrder(r), ["e2 w1", "e1 e3 e4"]); assert.deepEqual(r.overflow, []); // 같은 날에, 이어서 놓인다
  assert.deepEqual(r.days.map((d) => d.overflow), [[], ["e2"]]); // 처음에 수요일에 묶였던 e1은 고르기에서 화요일로 갔다가 제자리로 돌아왔다(그날에 두려다 다른 날로 간 곳은 e2뿐)
  assert.deepEqual(balGen(inPart([balW(), ...balE()], { e1: "e3" })), r); // 결정적
  // 안쪽 장소가 수요일, 큰 장소가 화요일이어도 안쪽 장소가 간다. 안쪽 장소가 둘이면 둘 다 간다
  assert.deepEqual(balDays(balGen(inPart([balW(), ...balE()], { e3: "e1" }))), ["e1 e2 e3 w1", "e4"]);
  assert.deepEqual(balDays(balGen(inPart([balW(), ...balE()], { e1: "e3", e2: "e3" }))), ["w1", "e1 e2 e3 e4"]);
  // 날이 셋이어도 같다(표가 없으면 e1 w1 | e2 e3 | e4)
  const three = [...BAL_DATES, "2027-05-06"];
  assert.deepEqual(balDays(balGen([balW(), ...balE()], {}, three)), ["e1 w1", "e2 e3", "e4"]);
  assert.deepEqual(balDays(balGen(inPart([balW(), ...balE()], { e1: "e3" }), {}, three)), ["w1", "e1 e2 e3", "e4"]);
  assert.deepEqual(balDays(balGen(inPart([balW(), ...balE()], { e1: "e4", e2: "e4" }), {}, three)), ["w1", "e3", "e1 e2 e4"]);
  // 열린 날이 하나뿐이면 옮길 곳이 없다
  assert.deepEqual(balDays(balGen(inPart([balW(), ...balE()], { e1: "e3" }), {}, BAL_DATES.slice(0, 1))), ["e1 e2 e3 e4"]);
});

test("generate 모으기: 안쪽 장소를 옮길 수 없으면 큰 장소가 가고, 둘 다 옮길 수 없으면 그대로 둔다(D-121)", () => {
  const list = () => inPart([balW(), ...balE()], { e1: "e3" });
  // 예약 시각을 정한 안쪽 장소(고르기 뒤 e2 e3 w1 | e1 e4. w1을 -3.7090에 둔 입력이다)는 두고 큰 장소 e3가 수요일로 간다
  const fx = balGen(inPart([balW(-3.709), ...balE()], { e1: "e3" }), { fixed: { e1: "10:00" } });
  assert.deepEqual(balDays(fx), ["e2 w1", "e1 e3 e4"]); assert.equal(fx.days[1].items.find((i) => i.id === "e1").start, 600);
  // 날짜를 정한 곳은 옮기지 않는다: e1을 화요일에 두면 e3가 화요일로, e3를 수요일에 두면 e1이 수요일로, 둘 다 정했으면 그대로
  assert.deepEqual(balDays(balGen(list(), { assigned: { "2027-05-04": ["e1"] } })), ["e1 e2 e3 w1", "e4"]);
  assert.deepEqual(balDays(balGen(list(), { assigned: { "2027-05-05": ["e3"] } })), ["e2 w1", "e1 e3 e4"]);
  assert.deepEqual(balDays(balGen(list(), { assigned: { "2027-05-04": ["e1"], "2027-05-05": ["e3"] } })), ["e1 e2 w1", "e3 e4"]);
  // 받는 날이 쉬는 날이면 옮기지 않는다: e1이 수요일에 쉬면 e3가 화요일로 가고, e3도 화요일에 쉬면 그대로
  const E = (h1, h3) => inPart([balW(), mk("e1", 40.4169, -3.6960, "heritage", h1), mk("e2", 40.4169, -3.6952), mk("e3", 40.4169, -3.6944, "heritage", h3), mk("e4", 40.4169, -3.6936)], { e1: "e3" });
  assert.deepEqual(balDays(balGen(E("Mo-Tu 09:00-21:00", null))), ["e1 e2 e3 w1", "e4"]);
  assert.deepEqual(balDays(balGen(E("Mo-Tu 09:00-21:00", "We-Su 09:00-21:00"))), ["e1 e2 w1", "e3 e4"]);
  // 운영 시간 표시가 늘면 옮기지 않는다: e3가 화요일에 쉬어 e1이 가야 하는데, e1이 수요일에는 40분만 열면("확인 필요"가 붙는다) 그대로 둔다
  assert.deepEqual(balDays(balGen(E(null, "We-Su 09:00-21:00"))), ["e2 w1", "e1 e3 e4"]);
  const short = balGen(E("Tu 09:00-21:00; We 09:00-09:40", "We-Su 09:00-21:00"));
  assert.deepEqual(balDays(short), ["e1 e2 w1", "e3 e4"]); assert.equal(short.days[0].items.find((i) => i.id === "e1").flag, null);
  // 순서를 고정한 날은 그대로다
  const lock = ["e3", "e4"];
  assert.deepEqual(balDays(balGen(list(), { assigned: { "2027-05-05": lock }, dayExtra: { "2027-05-05": { lockedOrder: lock } } })), ["e1 e2 w1", "e3 e4"]);
  // 식당인 안쪽 장소는 옮기지 않고(끼니 규칙을 따른다) 큰 장소가 간다(표가 없으면 e1 e3 w1 | e2 e4)
  const eat = [balW(), ...balE(mk("e1", 40.4169, -3.6960, "restaurant"))];
  assert.deepEqual(balDays(balGen(eat)), ["e1 e3 w1", "e2 e4"]);
  assert.deepEqual(balDays(balGen(inPart(eat, { e1: "e2" }))), ["e1 e2 e3 w1", "e4"]);
});

test("generate 모으기: 받는 날이 차 있으면 큰 장소를 옮기거나 다른 곳과 맞바꾸고, 가벼워진 날에 초과분을 다시 넣는다(D-121)", () => {
  const list = () => inPart([balW(), ...balE()], { e1: "e3" });
  // e3·e4가 240분이면 수요일은 e1을 더 받지 못한다. 큰 장소 e3가 화요일로 간다
  assert.deepEqual(balDays(balGen(list(), { dwellOverrides: { e3: 240, e4: 240 } })), ["e1 e2 e3 w1", "e4"]);
  // 270분이면 화요일도 e3를 받지 못한다. e1을 수요일의 e4와 맞바꾼다
  const sw = balGen(list(), { dwellOverrides: { e3: 270, e4: 270 } });
  assert.deepEqual(balDays(sw), ["e2 e4 w1", "e1 e3"]); assert.deepEqual(sw.overflow, []);
  // e3가 330분, e4가 300분이면 모으기 전에는 e4가 들지 못했다(e1 e2 w1 | e3, 초과분 e4). e1이 수요일로 가서 가벼워진 화요일에 e4가 든다
  const fill = balGen(list(), { dwellOverrides: { e3: 330, e4: 300 } });
  assert.deepEqual(balDays(fill), ["e2 e4 w1", "e1 e3"]); assert.deepEqual(fill.overflow, []);
  assert.deepEqual(balGen([balW(), ...balE()], { dwellOverrides: { e3: 330, e4: 300 } }).overflow, [{ id: "e4", reason: "시간 부족" }]);
  // 큰 장소 곁에 이미 다른 안쪽 장소가 있으면 큰 장소는 옮기지 않는다: 화요일에 둔 e2 때문에 e3가 화요일로 가면 e1과 다시 갈린다
  assert.deepEqual(balDays(balGen(inPart([balW(), ...balE()], { e1: "e3", e2: "e3" }), { assigned: { "2027-05-04": ["e2"] } })), ["e2 w1", "e1 e3 e4"]);
  // 맞바꿀 때 제 짝과 같은 날에 있는 곳은 내보내지 않는다(변이 시험에서 원본과 결과가 갈리는 것을 확인한 입력).
  // 날이 셋이고 w1·e2가 e1의 안쪽 장소이면 모으기 전에는 w1 | e1 e4 | e2 e3다. e2가 먼저 수요일로 온 뒤, 270분짜리 w1을 수요일로 들이려면 한 곳을 내보내야 하는데 e1 곁의 e2(화요일에 더 가깝다)가 아니라 e4와 맞바꾼다
  const sib = balGen(inPart([balW(), ...balE()], { w1: "e1", e2: "e1" }), { dwellOverrides: { w1: 270, e3: 270 } }, [...BAL_DATES, "2027-05-06"]);
  assert.deepEqual(balDays(sib), ["e4", "e1 e2 w1", "e3"]); assert.deepEqual(sib.overflow, []);
});


test("generate: 여행 기간에 없는 날짜에 둔 장소는 자동 배정 장소로 다룬다. 일정에도 초과분에도 없는 곳이 생기지 않는다(D-129)", () => {
  // 고정 입력: 마드리드 중심가의 다섯 점(위 날 고르기 테스트와 같은 좌표). "old"는 기간을 바꾸기 전의 날짜(05-01)에 둔 곳이다
  const sel = [mk("a", 40.4150, -3.6840, "park"), mk("b", 40.4154, -3.7074, "square"), mk("c", 40.4180, -3.7143, "heritage"), mk("d", 40.4169, -3.7033, "square"), mk("old", 40.4138, -3.6921, "museum")];
  const gen = (assigned, dates = ["2027-06-08", "2027-06-09"], byCity = { M: sel }) => generate({ days: dates.map((date) => ({ date, cityId: "M", origin: HOME })), placesByCity: { __all: new Map(sel.map((p) => [p.id, p])), ...byCity }, travelFor: () => travel, meals: ["normal"], dayStart: "09:00", dayEnd: "22:00", assigned });
  const placed = (r) => r.days.flatMap((d) => d.items.filter((i) => i.kind === "place").map((i) => i.id)).sort();
  const dayOf = (r, id) => (r.days.find((d) => d.items.some((i) => i.id === id)) || {}).date || null;
  const none = gen({}), stale = gen({ "2027-05-01": ["old"] });
  assert.deepEqual(placed(stale), ["a", "b", "c", "d", "old"]); assert.deepEqual(stale.overflow, []);
  assert.deepEqual(stale.days.map((d) => d.items.map((i) => i.id || i.meal)), none.days.map((d) => d.items.map((i) => i.id || i.meal))); // 배치가 없을 때와 같은 일정이다
  // 기간 안의 날짜에 둔 곳은 그대로 그 날에 놓인다(옛 날짜의 목록이 함께 있어도)
  const mixed = gen({ "2027-05-01": ["old"], "2027-06-08": ["a"] });
  assert.equal(dayOf(mixed, "a"), "2027-06-08"); assert.deepEqual(placed(mixed), ["a", "b", "c", "d", "old"]);
  assert.equal(dayOf(gen({ "2027-06-09": ["old"] }), "old"), "2027-06-09");
  // 그 여행지가 날짜를 받지 못했으면 옛 날짜에 둔 곳도 초과분("날짜를 받지 못한 여행지")에 남는다
  const other = mk("far", 41.3874, 2.1686, "heritage");
  const r = generate({ days: [{ date: "2027-06-08", cityId: "M", origin: HOME }], placesByCity: { __all: new Map([...sel, other].map((p) => [p.id, p])), M: sel, B: [other] }, travelFor: () => travel, meals: ["normal"], dayStart: "09:00", dayEnd: "22:00", assigned: { "2027-05-01": ["far"] } });
  assert.ok(r.overflow.some((o) => o.id === "far")); assert.ok(!placed(r).includes("far"));
});

// D-147(T-147): 영업시간 참고값이 없는 실내 장소는 10:00~19:00에 여는 것으로 본다. 빼거나 기다리게 하지 않고, 늦은 출발과 끼니 자리 고르기에만 쓴다
test("assumesHours: 영업시간을 모르는 실내 장소를 가린다. 시장·식당·카페와 겉을 보는 곳, 바깥 장소는 아니다(D-147)", () => {
  assert.deepEqual(ASSUME_OPEN, [600, 1140]);
  for (const cat of ["museum", "heritage", "religious", "activity"]) assert.equal(assumesHours(mk("x", 0, 0, cat)), true, cat);
  for (const cat of ["square", "park", "nature", "beach", "market", "restaurant", "cafe", "lodging"]) assert.equal(assumesHours(mk("x", 0, 0, cat)), false, cat);
  assert.equal(assumesHours({ id: "x", cat: ["museum", "cafe"] }), false); // 카페가 붙은 곳은 여닫는 시각이 따로다
  // 종류를 가른 곳은 종류로 본다: 대성당은 안에 들어가 보는 곳, 등대는 겉을 보는 곳
  assert.equal(stayKind(sx("Q48435")), "cathedral"); assert.equal(assumesHours(sx("Q48435")), true);
  assert.equal(stayKind(sx("Q245151")), "lighthouse"); assert.equal(assumesHours(sx("Q245151")), false);
  for (const bad of [null, undefined, {}, { cat: "museum" }]) assert.equal(assumesHours(bad), false);
});

test("generate 늦은 출발: 영업시간을 모르는 실내 장소가 10:00 전에 시작하는 날은 시작을 늦춘다. 놓인 곳이 달라지면 늦추지 않는다(D-147)", () => {
  const one = (list, end, late = 120) => generate({ days: [{ date: "2027-05-04", cityId: "M", origin: HOME }], placesByCity: { __all: new Map(list.map((p) => [p.id, p])), M: list }, travelFor: () => travel, meals: ["normal"], dayStart: "09:00", dayEnd: end, lateStart: late });
  const row = (r) => [r.days[0].summary.start, mealLine(r.days[0])];
  // 출발지 옆 박물관(180분, 영업시간 모름) 하나, 14:00에 끝나는 날: 뜬 시간은 없지만 09:00에 시작하므로 10:00으로 늦춘다
  assert.deepEqual(row(one([ma], "14:00")), [600, "ma@10:00"]);
  assert.deepEqual(row(one([ma], "14:00", 0)), [540, "ma@09:00"]); // 늦은 출발을 쓰지 않으면 그대로(기본값)
  // 12:30에 끝나는 날은 10:00에 시작하면 박물관이 들지 못한다: 빼지 않고 09:00 그대로 둔다
  const tight = one([ma], "12:30"); assert.deepEqual(row(tight), [540, "ma@09:00"]); assert.deepEqual(tight.overflow, []);
  // 바깥 장소(광장)는 보지 않는다
  assert.deepEqual(row(one([mk("sqa", 40.4170, -3.7030, "square")], "14:00")), [540, "sqa@09:00"]);
  // 박물관 세 곳, 22:00에 끝나는 날: 10:00에 시작해도 세 곳과 두 끼니가 모두 든다. 더 늦추면 저녁이 들지 못하므로 10:00에서 멈춘다
  const three = [ma, mb, mk("mc", 40.4172, -3.7028, "museum")];
  assert.deepEqual(row(one(three, "22:00", 0)), [540, "ma@09:00 mc@12:00 lunch@15:00 mb@16:16 dinner@20:00"]);
  assert.deepEqual(row(one(three, "22:00")), [600, "ma@10:00 lunch@13:00 mc@14:15 mb@17:16 dinner@20:16"]);
});

test("generate 늦은 출발: 이동일은 떠나는 시각을 1시간까지만 늦춘다. 다른 날은 2시간까지다(D-145)", () => {
  assert.equal(LATE_START_MOVE_MAX, 60);
  const sqM = mk("sqm", 40.4170, -3.7030, "square"), sqB = mk("sqb", 41.3852, 2.1735, "square");
  const days = [{ date: "2027-05-04", cityId: "M", origin: HOME }, { date: "2027-05-05", cityId: "B", origin: { lat: 41.3851, lon: 2.1734 }, move: { mode: "train", min: 60, allow: 60 } }];
  const run = (lateStart) => generate({ days, placesByCity: { __all: new Map([sqM, sqB].map((p) => [p.id, p])), M: [sqM], B: [sqB] }, travelFor: () => travel, meals: ["normal"], dayStart: "09:00", dayEnd: "22:00", lateStart });
  const r = run(120);
  // 광장 하나뿐인 날: 늦게 나설수록 점심 앞의 뜬 시간이 준다. 이동일이 아닌 날은 11:00에, 이동일은 10:00에 떠난다(12:00 도착)
  assert.deepEqual(r.days.map((d) => [d.summary.start, mealLine(d)]), [[660, "sqm@11:00 lunch@13:00 dinner@20:00"], [720, "sqb@12:00 lunch@13:00 dinner@20:00"]]);
  assert.deepEqual(r.days[1].move, { start: 600, end: 720, mode: "train", min: 60, allow: 60 }); assert.ok(!("move" in r.days[0]));
  assert.deepEqual(run(0).days[1].move, { start: 540, end: 660, mode: "train", min: 60, allow: 60 }); // 늦은 출발을 쓰지 않으면 하루 시작 시각에 떠난다
  assert.deepEqual(run(30).days.map((d) => d.move ? d.move.start : d.summary.start), [570, 570]); // 한도가 1시간보다 짧으면 그 한도를 쓴다
});

test("generate 돌아가는 이동: 마지막 장소에서 시작점까지가 도보가 아니고 20분 이상이면 마지막 항목 뒤에 붙인다. 놓인 장소와 시각은 그대로다(D-148)", () => {
  assert.equal(RETURN_MIN, 20);
  // 1.5km를 넘으면 택시(분속 400m), 아니면 도보인 이동 함수
  const trR = (a, b) => { const d = Math.hypot((a.lat - b.lat) * 111000, (a.lon - b.lon) * 85000) * 1.24; return d > 1500 ? { min: Math.round(d / 400), m: Math.round(d), mode: "taxi", confidence: "estimate" } : { min: Math.round(d / 75), m: Math.round(d), mode: "walk" }; };
  const far = mk("far", 40.4169, -3.6000, "square"), mid = mk("mid", 40.4169, -3.6400, "square"), near = mk("near", 40.4170, -3.7030, "square");
  const run = (list, dx = {}) => generate({ days: [{ date: "2027-05-04", cityId: "M", origin: HOME, ...dx }], placesByCity: { __all: new Map(list.map((p) => [p.id, p])), M: list }, travelFor: () => trR, meals: ["normal"], dayStart: "09:00", dayEnd: "22:00" }).days[0];
  // 먼 곳(택시 27분)이 마지막 장소인 날: 마지막 항목(저녁 칸, 21:30에 끝남) 뒤에 돌아가는 이동을 붙인다. 하루의 끝(summary.end)과 항목은 그대로다
  const a = run([far]);
  assert.equal(mealLine(a), "far@09:27 lunch@13:00 dinner@20:00");
  assert.deepEqual(a.ret, { start: 1290, end: 1317, from: "far", travel: { min: 27, m: 10888, mode: "taxi", confidence: "estimate" } }); assert.equal(a.summary.end, 1290);
  const b = run([near, far]); assert.equal(mealLine(b), "near@09:00 far@10:12 lunch@13:00 dinner@20:00"); assert.deepEqual(b.ret, a.ret); // 마지막 장소 기준
  // 20분보다 짧거나(택시 17분) 걸어서 돌아가는 날, 출국하는 마지막 날에는 붙이지 않는다
  assert.ok(!("ret" in run([mid]))); assert.ok(!("ret" in run([near]))); assert.ok(!("ret" in run([far], { edge: "depart", departAt: "23:00" }))); assert.ok(!("ret" in run([])));
  const { ret: _r, ...plain } = a; assert.deepEqual({ ...run([far], { edge: "depart", departAt: "23:00" }), departure: undefined }, { ...plain, departure: undefined }); // 블록이 없을 뿐 일정은 같다
});

// --- 들렀다 가는 날(4절 3항, D-163, T-163) ---
test("들렀다 가는 날(D-163): 본거지 대신 다음 숙박지를 적고, 저녁의 이동과 닿아서 먹는 저녁은 당일치기 날과 같은 계산이다", () => {
  const P2 = [0, 1, 2].map((i) => ({ id: "w" + i, name: "w" + i, city: "ner", cat: ["heritage"], lat: 36.75 + i * 0.002, lon: -3.87 }));
  const HOME2 = { lat: 36.75, lon: -3.88 }, travel2 = () => ({ mode: "walk", min: 10, m: 700 });
  const mv = { mode: "bus", min: 70, allow: 40 }, bk = { mode: "bus", min: 110, allow: 40 };
  const gen = (d) => generate({ days: [d], placesByCity: { ner: P2 }, travelFor: () => travel2, meals: [], dayStart: "09:00", dayEnd: "22:00" }).days[0];
  const thru = gen({ date: "2027-06-05", cityId: "ner", onward: "gra", origin: HOME2, move: mv, back: bk }), trip = gen({ date: "2027-06-05", cityId: "ner", base: "mal", origin: HOME2, move: mv, back: bk });
  assert.equal(thru.onward, "gra"); assert.equal("base" in thru, false); assert.equal(trip.base, "mal"); assert.equal("onward" in trip, false);
  // 이동 블록, 항목, 저녁은 당일치기 날과 같다(적히는 곳만 다르다)
  const strip = ({ base: _b, onward: _o, ...r }) => r;
  assert.deepEqual(strip(thru), strip(trip));
  assert.ok(thru.items.every((i) => i.meal !== "dinner")); assert.ok(thru.back.end <= 22 * 60); assert.equal(thru.back.end - thru.back.start, 150);
  assert.deepEqual(thru.backDinner, { start: Math.max(1200, thru.back.end), end: Math.max(1200, thru.back.end) + 90 });
  // 저녁의 이동이 없는 입력(도시 간 자료를 읽지 못했다)에도 다음 숙박지는 적는다
  const bare = gen({ date: "2027-06-05", cityId: "ner", onward: "gra", origin: HOME2 });
  assert.equal(bare.onward, "gra"); assert.equal("back" in bare, false);
});

// ── 떠나는 시각을 정한 이동과 떠나기 전 구간(D-165, T-169) ──
// 고정 입력: 떠나는 곳 A(마드리드 자리)와 도착하는 곳 B(론다 자리). 구간은 기차 238분 + 여유 60분, 도시 안 이동은 어디든 12분으로 둔다
const LA = { lat: 40.4168, lon: -3.7038, name: "마드리드 숙소" }, LB = { lat: 36.7423, lon: -5.1671, name: "론다" };
const lmk = (id, city, dlat, dlon) => ({ id, city, lat: (city === "A" ? LA : LB).lat + dlat, lon: (city === "A" ? LA : LB).lon + dlon, cat: ["heritage"], name: id });
const LP = [lmk("a1", "A", 0.002, 0.001), lmk("a2", "A", -0.003, 0.002), lmk("a3", "A", 0.004, -0.002), lmk("b1", "B", 0.001, 0.001), lmk("b2", "B", -0.002, 0.001), lmk("b3", "B", 0.002, -0.002), lmk("b4", "B", 0.003, 0.002)];
const LALL = new Map(LP.map((p) => [p.id, p]));
const LBY = { __all: LALL, A: LP.filter((p) => p.city === "A"), B: LP.filter((p) => p.city === "B") };
const legTravel = () => ({ min: 12, mode: "walk", m: 800, confidence: "computed" });
const legDays = (mv = {}, bk = null) => [{ date: "2027-05-04", cityId: "A", origin: LA }, { date: "2027-05-05", cityId: "B", origin: LB, move: { mode: "train", min: 238, allow: 60, from: "A", origin: LA, ...mv }, ...(bk ? { base: "A", back: bk } : {}) }];
const legGen = (mv = {}, assigned = {}, bk = null, extra = {}) => generate({ days: legDays(mv, bk), placesByCity: LBY, assigned, travelFor: () => legTravel, meals: [], dayStart: "09:00", dayEnd: "22:00", lateStart: 120, ...extra });
const idsIn = (d) => d.items.filter((i) => i.kind === "place").map((i) => i.id);

test("dayWindow: 떠나는 시각을 정하면 그 시각에 떠나고(set), 돌아오는 시각은 늦어도 떠나야 하는 시각을 넘지 않는다(D-165)", () => {
  const w0 = dayWindow({ move: { mode: "train", min: 238, allow: 60 } }, "09:00", "22:00");
  assert.deepEqual(w0.move, { start: 540, end: 838, mode: "train", min: 238, allow: 60 });
  const w1 = dayWindow({ move: { mode: "train", min: 238, allow: 60, at: 720, set: true } }, "09:00", "22:00");
  assert.deepEqual(w1.move, { start: 720, end: 1018, mode: "train", min: 238, allow: 60, set: true });
  assert.equal(w1.start, "16:58"); // 도착한 뒤에 시작한다
  const early = dayWindow({ move: { mode: "train", min: 238, allow: 60, at: 360, set: true } }, "09:00", "22:00");
  assert.equal(early.move.start, 360); assert.equal(early.start, "10:58"); // 하루 시작보다 일찍 떠나면 도착한 시각에 시작한다
  // at만 있고 set이 없으면(떠나기 전 구간이 끝나는 시각에 떠나는 날) 표시는 붙지 않는다
  assert.equal("set" in dayWindow({ move: { mode: "train", min: 238, allow: 60, at: 600 } }, "09:00", "22:00").move, false);
  const b0 = dayWindow({ move: { mode: "train", min: 60, allow: 30 }, back: { mode: "train", min: 60, allow: 30 } }, "09:00", "22:00");
  assert.equal(b0.back.latest, 1230); assert.equal("at" in b0.back, false); assert.equal(b0.end, "20:30");
  const b1 = dayWindow({ move: { mode: "train", min: 60, allow: 30 }, back: { mode: "train", min: 60, allow: 30, at: 960, set: true } }, "09:00", "22:00");
  assert.equal(b1.back.at, 960); assert.equal(b1.back.set, true); assert.equal(b1.end, "16:00"); // 그 날 일정의 끝이 돌아오는 시각이다
  const b2 = dayWindow({ move: { mode: "train", min: 60, allow: 30 }, back: { mode: "train", min: 60, allow: 30, at: 1400, set: true } }, "09:00", "22:00");
  assert.equal(b2.back.at, 1230); // 하루 마감보다 늦게 돌아오기는 받지 않는다
});

test("departLimits: 가는 이동은 05:00부터 도착이 하루 마감(돌아오는 이동이 있으면 그 앞)을 넘지 않는 시각까지(D-165)", () => {
  assert.equal(DEPART_EARLIEST, 300);
  assert.deepEqual(departLimits({ move: { min: 238, allow: 60 } }, "09:00", "22:00"), { start: 540, min: 300, max: 1022, len: 298 });
  assert.deepEqual(departLimits({ move: { min: 60, allow: 30 }, back: { min: 60, allow: 30 } }, "09:00", "22:00"), { start: 540, min: 300, max: 1140, len: 90 });
  assert.equal(departLimits({ move: { min: 60, allow: 30 } }, "04:00", "22:00").min, 240); // 하루 시작이 05:00보다 이르면 그 시각부터
  assert.equal(departLimits({}, "09:00", "22:00"), null);
});

test("generate: 떠나는 시각을 정하지 않은 날은 전과 같고, 정한 날은 그 시각에 떠나며 자동 늦춤을 하지 않는다(D-165)", () => {
  const r0 = legGen(), d0 = r0.days[1];
  assert.deepEqual(d0.move, { start: 540, end: 838, mode: "train", min: 238, allow: 60 }); // from·origin·lead는 붙지 않는다(전과 같은 값)
  const r1 = legGen({ at: 720, set: true }), d1 = r1.days[1];
  assert.deepEqual(d1.move, { start: 720, end: 1018, mode: "train", min: 238, allow: 60, set: true });
  assert.ok(d1.items.every((i) => i.start >= 1018)); assert.ok(idsIn(d1).length >= 1);
  assert.ok(idsIn(d1).length < idsIn(d0).length); // 늦게 떠나면 도착한 곳에서 보는 곳이 준다
  const lost = idsIn(d0).filter((id) => !idsIn(d1).includes(id));
  assert.ok(lost.every((id) => r1.overflow.some((o) => o.id === id))); // 들지 못한 곳은 초과분으로 간다
  // 자동 늦춤(D-141, D-145)은 시각을 정한 날에 쓰지 않는다: 하루 시작보다 이르게 정해도 그대로다
  assert.equal(legGen({ at: 480, set: true }).days[1].move.start, 480);
});

test("generate: 떠나는 곳의 장소를 이동일에 놓으면 떠나기 전 구간에 먼저 놓고, 시각을 정하지 않았으면 마지막 곳이 끝날 때 떠난다(D-165)", () => {
  const d = legGen({}, { "2027-05-05": ["a1"] }).days[1];
  assert.equal(d.items[0].id, "a1"); assert.equal(d.items[0].start, 552); // 떠나는 곳의 출발 자리에서 12분
  assert.equal(d.move.start, d.items[0].end); assert.equal(d.move.lead, 1); assert.deepEqual(d.move.origin, LA); assert.equal("set" in d.move, false);
  assert.ok(d.items.slice(1).every((i) => i.start >= d.move.end));
  assert.equal(d.summary.start, 540); // 그 날의 시작은 떠나기 전 구간의 시작이다
  assert.equal(d.summary.places, idsIn(d).length);
});

test("generate: 떠나는 시각을 정한 날은 그때까지 드는 곳만 떠나기 전에 놓고 나머지는 초과분으로 보낸다. 떠나기 전에 먹은 점심은 도착한 뒤에 다시 넣지 않는다(D-165)", () => {
  const r = legGen({ at: 870, set: true }, { "2027-05-05": ["a1", "a2"] }, null, { meals: ["normal"] }), d = r.days[1];
  assert.equal(d.move.start, 870); assert.equal(d.move.set, true); assert.equal(d.move.lead, d.items.filter((i) => i.end <= 870).length);
  const pre = d.items.slice(0, d.move.lead), post = d.items.slice(d.move.lead);
  assert.ok(pre.some((i) => i.kind === "place")); assert.ok(pre.every((i) => i.end <= 870)); assert.ok(post.every((i) => i.start >= d.move.end));
  assert.equal(pre.filter((i) => i.meal === "lunch").length, 1); assert.equal(post.filter((i) => i.meal === "lunch").length, 0);
  for (const id of ["a1", "a2"]) assert.ok(idsIn(d).includes(id) !== r.overflow.some((o) => o.id === id), id); // 놓였거나 초과분에 있거나 둘 중 하나
  // 아무 곳도 들지 못하는 시각: 떠나기 전 구간 없이 그 시각에 떠나고, 옮긴 곳은 모두 초과분으로 간다
  const r2 = legGen({ at: 545, set: true }, { "2027-05-05": ["a1", "a2", "a3"] }), d2 = r2.days[1];
  assert.equal(d2.move.start, 545); assert.equal("lead" in d2.move, false);
  assert.deepEqual(["a1", "a2", "a3"].filter((id) => r2.overflow.some((o) => o.id === id && o.reason === "시간 부족")), ["a1", "a2", "a3"]);
  assert.ok(d2.items.every((i) => i.start >= d2.move.end));
});

test("generate: 당일치기 날의 돌아오는 시각을 정하면 그 시각에 떠나고(set), 정하지 않으면 전처럼 마지막 일정 뒤에 떠난다(D-165)", () => {
  const bk = { mode: "train", min: 60, allow: 30 };
  const d0 = legGen({ min: 60, allow: 30 }, {}, bk).days[1], d1 = legGen({ min: 60, allow: 30 }, {}, { ...bk, at: 960, set: true }).days[1];
  assert.equal("set" in d0.back, false); assert.equal(d0.back.latest, 1230);
  assert.equal(d1.back.start, 960); assert.equal(d1.back.end, 1050); assert.equal(d1.back.set, true); assert.equal(d1.back.latest, 1230);
  assert.equal(d1.back.room, 960 - d1.move.end); // 현지에서 쓸 수 있는 시간은 돌아오는 시각까지다
  assert.ok(d1.items.every((i) => i.end <= 960)); assert.ok(idsIn(d1).length <= idsIn(d0).length);
  assert.ok(d1.backDinner && d1.backDinner.start >= d1.back.end); // 저녁은 돌아온 뒤에 먹는다(D-162)
});

test("regenerateEdit 떠나는 시각: 그 날만 다시 계산한다. 들지 못한 곳은 lost로 알리고, 되돌리면 빈 시간에 초과분이 다시 든다(D-165)", () => {
  const prev = legGen();
  const base = { selection: LP.map((p) => p.id), getPlace: (id) => LALL.get(id), travelFor: () => legTravel, meals: [], dayStart: "09:00", dayEnd: "22:00", lateStart: 120 };
  const o = regenerateEdit({ kind: "leg", date: "2027-05-05" }, { ...base, prev, days: legDays({ at: 720, set: true }) });
  assert.deepEqual(o.changed, ["2027-05-05"]);
  assert.deepEqual(o.itinerary.days[0], prev.days[0]); // 다른 날은 그대로다
  const d = o.itinerary.days[1]; assert.equal(d.move.start, 720); assert.equal(d.move.set, true);
  const was = idsIn(prev.days[1]), now = idsIn(d);
  assert.deepEqual([...o.lost].sort(), was.filter((id) => !now.includes(id)).sort()); assert.ok(o.lost.length >= 1);
  assert.ok(o.lost.every((id) => o.itinerary.overflow.some((x) => x.id === id)));
  // 자동으로 되돌리기: 정한 시각 없이 그 날을 다시 놓으면 빠졌던 곳이 돌아온다
  const back = regenerateEdit({ kind: "leg", date: "2027-05-05" }, { ...base, prev: o.itinerary, days: legDays() });
  assert.equal(back.itinerary.days[1].move.start, 540); assert.equal("set" in back.itinerary.days[1].move, false);
  assert.deepEqual(idsIn(back.itinerary.days[1]).sort(), was.slice().sort());
  assert.deepEqual(back.entered.map((e) => e.id).sort(), o.lost.slice().sort());
});

test("regenerateEdit 옮기기: 떠나는 곳의 장소를 이동일로 옮기면 떠나기 전 구간에 든다(D-165)", () => {
  const prev = legGen();
  const o = regenerateEdit({ kind: "move", id: "a1", date: "2027-05-05" }, { prev, days: legDays(), selection: LP.map((p) => p.id), assigned: { "2027-05-05": ["a1"] }, getPlace: (id) => LALL.get(id), travelFor: () => legTravel, meals: [], dayStart: "09:00", dayEnd: "22:00", lateStart: 120 });
  const d = o.itinerary.days[1];
  assert.equal(o.landed, true); assert.equal(d.items[0].id, "a1"); assert.equal(d.move.lead, 1); assert.equal(d.move.start, d.items[0].end);
  assert.equal(idsIn(o.itinerary.days[0]).includes("a1"), false);
});
