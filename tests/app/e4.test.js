import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dwellOf, mealSlots, clusterPlaces, orderRoute, parseHours, placeDay, generate, memoTravel, spreadOverDays, toMin, toHHMM } from "../../app/src/engines/e4.js";

const mk = (id, lat, lon, cat = "heritage", hrs = null) => ({ id, lat, lon, cat: [cat], hrs });
const P = [mk("prado", 40.4138, -3.6921, "museum", "Mon-Sat 10:00-20:00"), mk("retiro", 40.4150, -3.6840, "park"), mk("mayor", 40.4154, -3.7074, "square"), mk("palacio", 40.4180, -3.7143, "heritage", "10:00-18:00"), mk("sol", 40.4169, -3.7033, "square"), mk("debod", 40.4240, -3.7178, "heritage"), mk("eat1", 40.4160, -3.7050, "restaurant")];
const travel = (a, b) => { const d = Math.hypot((a.lat - b.lat) * 111000, (a.lon - b.lon) * 85000) * 1.24; return { min: Math.round(d / 75), m: Math.round(d), mode: "walk" }; };

test("체류 시간 기본값(1.5배)과 식사 슬롯", () => {
  assert.equal(dwellOf(P[0]), 180); assert.equal(dwellOf(P[2]), 45); assert.equal(dwellOf(P[0], { prado: 90 }), 90);
  assert.equal(mealSlots(["light"])[0].min, 60); assert.equal(mealSlots(["snack"]).length, 3);
});
test("k-means와 경로 순서는 결정적", () => {
  const g1 = clusterPlaces(P, 2), g2 = clusterPlaces(P, 2); assert.deepEqual(g1, g2); assert.equal(g1.flat().length, P.length);
  const o1 = orderRoute(P, { lat: 40.4169, lon: -3.7033 }, (a, b) => travel(a, b).min); assert.deepEqual(o1, orderRoute(P, { lat: 40.4169, lon: -3.7033 }, (a, b) => travel(a, b).min)); assert.equal(new Set(o1).size, P.length);
});
test("parseHours: 첫 시간대", () => { assert.deepEqual(parseHours("Mon-Sat 10:00-20:00, Sun 10:00-19:00"), { open: 600, close: 1200 }); assert.equal(parseHours("daily"), null); });
test("placeDay: 시작·마감(끝 시각 기준, D-084), 확인 필요 표시, 초과분", () => {
  const d = placeDay({ start: "09:00", end: "22:00", places: P.map((p) => ({ p, dwell: dwellOf(p) })), origin: { lat: 40.4169, lon: -3.7033 }, travel, meals: ["normal"] });
  const items = d.items.filter((i) => i.kind === "place");
  assert.ok(items.every((i) => i.start >= toMin("09:00") && i.end <= toMin("22:00"))); // 끝이 마감을 넘는 장소는 없다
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
test("generate: 배치된 장소는 그 날에, 나머지는 도시 묶음으로, 초과분은 다음 날로", () => {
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
// 마감을 장소의 끝 시각에 적용하도록 바꾸며(D-084, T-084) 바뀐 엔진의 출력으로 다시 만들었다(배치 42곳·초과분 12곳 → 36곳·18곳)
test("generate: 장소가 많아도 같은 구간의 이동 계산은 한 번만 하고 일정은 전과 같다(T-052)", () => {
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
// 기대값은 T-081 고치기 전 엔진의 출력이었고, D-084(마감은 끝 시각 기준, T-084)로 바뀐 엔진의 출력으로 다시 만들었다
test("generate: 순서가 고정된 날이 없으면(전체 다시 만들기) 결과가 고치기 전과 같다(T-081)", () => {
  const fx = JSON.parse(readFileSync(new URL("./fixtures/madrid54.json", import.meta.url), "utf8"));
  const s = [...fx.places].sort((a, b) => a.lon - b.lon || (a.id < b.id ? -1 : 1));
  const days = Array.from({ length: 10 }, (_, i) => ({ date: `2027-05-${String(i + 1).padStart(2, "0")}`, cityId: i < 5 ? "A" : "B", origin: { lat: 40.4169, lon: -3.7033 } }));
  const r = generate({ days, placesByCity: { A: s.slice(0, 27), B: s.slice(27), __all: new Map(fx.places.map((p) => [p.id, p])) }, travelFor: () => tr54, meals: ["normal"], dayStart: "09:00", dayEnd: "22:00" });
  const got = { days: r.days.map((d) => d.items.filter((i) => i.kind === "place").map((i) => `${i.id}@${i.start}`).join(" ")), overflow: r.overflow.map((o) => o.id).join(" ") };
  assert.deepEqual(got, {
    days: [
      "Q604921@696 Q1368571@973",
      "Q1046524@603",
      "Q3109752@570 Q2568412@845 Q49101402@1037",
      "Q3845616@570 Q2473884@722 Q2838423@988 Q1367970@1172",
      "Q2268271@544 Q5117097@726 Q1123493@939 Q3682887@1078",
      "Q2982559@545 Q5117080@692",
      "Q3321632@720 Q4889526@978 Q5117102@1115",
      "Q3567521@549 Q2079615@687 Q160112@899 Q3321174@1083",
      "Q3889284@552 Q2628455@690 Q1849031@902 Q460889@1054",
      "Q1794858@600 Q2917041@862 Q7131757@1004 Q570665@1140",
    ],
    overflow: "Q6770825 Q4407295 Q5117018 Q3827251 Q171517 Q7415013 Q211250 Q205524 Q1070622 Q1140249 Q976019 Q3288223 Q1687025 Q2420025 Q3891623 Q1131807 Q5117114 Q1352282 Q1164358 Q876383 Q1592523 Q756621 Q2054035",
  });
});

// D-084(T-084): 하루 마감은 장소의 끝 시각에 적용한다. 예약 시각을 정한 장소(고정 항목)만 시작 시각에 적용한다
const ma = mk("ma", 40.4170, -3.7030, "museum"), mb = mk("mb", 40.4175, -3.7025, "museum"); // 출발지 바로 옆 박물관 두 곳(체류 180분)
const O84 = { lat: 40.4169, lon: -3.7033 };
const gen84 = (days, extra = {}) => generate({ days, placesByCity: { Q2807: [ma, mb], __all: new Map([ma, mb].map((p) => [p.id, p])) }, assigned: { "2027-05-01": ["ma", "mb"] }, travelFor: () => travel, meals: [], dayStart: "09:00", dayEnd: "13:00", ...extra });

test("generate: 끝이 마감을 넘는 장소는 같은 도시의 다음 날로 넘긴다(D-084)", () => {
  const r = gen84([{ date: "2027-05-01", cityId: "Q2807", origin: O84 }, { date: "2027-05-02", cityId: "Q2807", origin: O84 }]);
  assert.deepEqual(placeIds(r.days[0]), ["ma"]); // mb는 12:0x에 시작할 수 있지만 끝(15:0x)이 마감 13:00을 넘는다
  assert.deepEqual(placeIds(r.days[1]), ["mb"]);
  assert.deepEqual(r.overflow, []);
  assert.ok(r.days.every((d) => d.items.every((i) => i.end <= toMin("13:00")) && d.summary.end <= toMin("13:00"))); // 하루 요약의 끝도 마감 안
});

test("generate: 넘길 날이 없으면(그 도시의 마지막 날) 끝이 마감을 넘는 장소는 초과분으로(D-084)", () => {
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
