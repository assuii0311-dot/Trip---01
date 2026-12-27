import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { straightWalk, makeIntraIndex, walkTime, makeTransitIndex, transitCities, transitEstimate, cityLeg, intercityLeg, nearestPaxAirport, withAirportSea, PARAMS, makeIslandIndex, islandCar, perDayKo, TRAIN_NOTE, TIMETABLE_LINK_LABEL, gmapsCityQuery, gmapsTransitCities } from "../../app/src/engines/e3.js";

const A = { id: "a", lat: 40.4138, lon: -3.6921 }, B = { id: "b", lat: 40.4154, lon: -3.7074 }, C = { id: "c", lat: 40.4300, lon: -3.7100 };
test("직선 추정: 우회 1.24, 4.5km/h", () => { const w = straightWalk(A, B); assert.ok(w.m > 1500 && w.m < 1800); assert.ok(w.min >= 20 && w.min <= 24); assert.equal(w.confidence, "estimate"); });
test("사전 계산 조회가 있으면 계산값, 없으면 추정", () => {
  const intra = makeIntraIndex({ ids: ["a", "b"], pairs: [[0, 1, 25.3, 2090]] });
  assert.deepEqual(walkTime(A, B, intra), { min: 25, m: 2090, confidence: "computed" });
  assert.equal(walkTime(A, C, intra).confidence, "estimate");
});
test("대중교통 B 추정: 직통과 1회 환승", () => {
  // 정류장 0,1,2는 노선 L1(지하철), 2,3은 L2(버스). A는 0 근처, B는 1 근처, C는 3 근처
  const file = { stops: [[40.4139, -3.6922, "S0"], [40.4155, -3.7075, "S1"], [40.4200, -3.7000, "S2"], [40.4301, -3.7101, "S3"]], routes: [{ id: "L1", name: "1", type: 1, seq: [[0, 2, 1]] }, { id: "L2", name: "27", type: 3, seq: [[2, 3]] }], fares: [] };
  const t = makeTransitIndex(file);
  const direct = transitEstimate(A, B, t); assert.equal(direct.transfers, 0); assert.equal(direct.legs[0].route, "1"); assert.ok(direct.min > 5 && direct.min < 40);
  const x = transitEstimate(A, C, t); assert.equal(x.transfers, 1); assert.equal(x.legs.length, 2);
  assert.equal(transitEstimate(A, { lat: 41, lon: -3 }, t), null);
});
test("transitCities: 대중교통 파일 목록의 도시만 집합에 든다. 목록이 없거나 형식이 다르면 빈 집합(T-106)", () => {
  const set = transitCities({ format: "trip01-transit-index", version: 1, cities: ["Q2807", "Q8717", "", 7] });
  assert.deepEqual([...set], ["Q2807", "Q8717"]); assert.ok(set.has("Q8717")); assert.ok(!set.has("Q5836"));
  for (const bad of [null, undefined, {}, { format: "trip01-transit-index" }, { format: "other", cities: ["Q2807"] }, { format: "trip01-transit-index", cities: "Q2807" }]) assert.equal(transitCities(bad).size, 0);
  // 저장소의 목록 파일: 형식이 맞고, 파일이 있는 세비야(도시 기록의 transit_feeds는 비어 있다)가 들어 있다
  const repo = JSON.parse(readFileSync(new URL("../../data/transit/index.json", import.meta.url), "utf8"));
  assert.ok(transitCities(repo).has("Q8717")); assert.equal(transitCities(repo).size, repo.cities.length);
});
test("cityLeg: 걷는 길 2.5km 이하는 도보 우선(D-103), 대안 2개, 택시 요금", () => {
  assert.equal(PARAMS.walkPreferM, 2500);
  const near = { id: "n", lat: 40.4140, lon: -3.6950 };
  const r = cityLeg(A, near, { taxi: { base_eur: 2.8, per_km_eur: 1.35, min_eur: 8 } });
  assert.equal(r.best.mode, "walk"); assert.ok(r.alternatives.length <= 2); assert.equal(r.options.find((o) => o.mode === "taxi").fare, 8);
  // A–B는 걷는 길 1.6km(전의 한계 1.5km로는 택시였다): 도보가 최적안이고 택시가 대안이다
  const mid = cityLeg(A, B, {}); assert.equal(mid.best.mode, "walk"); assert.ok(mid.best.m > 1500 && mid.best.m <= 2500); assert.deepEqual(mid.alternatives.map((o) => o.mode), ["taxi"]); assert.ok(mid.alternatives[0].min < mid.best.min);
  // A–C는 걷는 길 2.9km: 가장 빠른 수단(택시)이 최적안이고, 걷는 시간이 대안으로 붙는다
  const far = cityLeg(A, C, {}); assert.equal(far.best.mode, "taxi"); assert.ok(far.options[0].m > 2500); assert.deepEqual(far.alternatives.map((o) => o.mode), ["walk"]); assert.equal(far.alternatives[0].min, straightWalk(A, C).min);
});
test("cityLeg 도보 한계의 경계(D-103): 걷는 길이 2,500m 이하면 도보, 넘으면 가장 빠른 수단. 사전 계산값이 있으면 그 길이로 가른다", () => {
  // 같은 경도에서 위도만 다른 두 점: 직선 × 1.24가 2,500m 바로 아래와 바로 위
  const P = { id: "p", lat: 40, lon: -3 }, under = { id: "u", lat: 40.0181, lon: -3 }, over = { id: "o", lat: 40.0182, lon: -3 };
  assert.ok(straightWalk(P, under).m <= 2500 && straightWalk(P, under).m > 2480); assert.ok(straightWalk(P, over).m > 2500 && straightWalk(P, over).m < 2520);
  assert.equal(cityLeg(P, under, {}).best.mode, "walk"); assert.equal(cityLeg(P, over, {}).best.mode, "taxi");
  // 사전 계산 조회: 직선으로는 한계 아래인 쌍도 계산한 길이 2,501m면 도보가 아니고, 2,500m면 도보다(계산값 표시가 남는다)
  const idx = (m) => makeIntraIndex({ ids: ["p", "u"], pairs: [[0, 1, 31.2, m]] });
  const at = cityLeg(P, under, { intra: idx(2500) }); assert.deepEqual(at.best, { mode: "walk", min: 31, m: 2500, confidence: "computed" });
  const past = cityLeg(P, under, { intra: idx(2501) }); assert.equal(past.best.mode, "taxi"); assert.deepEqual(past.alternatives[0], { mode: "walk", min: 31, m: 2501, confidence: "computed" });
  // 대중교통 추정까지 세 수단이 있을 때: 대안은 최적안이 아닌 둘을 시간이 짧은 순으로(4절 7항). 한계를 넘는 A–C는 택시 10분에 대중교통 27분·도보 39분이 붙고, 한계 안의 A–B는 도보 22분에 택시 7분·대중교통 9분이 붙는다
  const tidx = makeTransitIndex({ stops: [[40.4139, -3.6922, "S0"], [40.4155, -3.7075, "S1"], [40.4200, -3.7000, "S2"], [40.4301, -3.7101, "S3"]], routes: [{ id: "L1", name: "1", type: 1, seq: [[0, 2, 1]] }, { id: "L2", name: "27", type: 3, seq: [[2, 3]] }], fares: [] });
  const pair = (r) => [[r.best.mode, r.best.min], ...r.alternatives.map((o) => [o.mode, o.min])];
  assert.deepEqual(pair(cityLeg(A, C, { tidx })), [["taxi", 10], ["transit", 27], ["walk", 39]]);
  assert.deepEqual(pair(cityLeg(A, B, { tidx })), [["walk", 22], ["taxi", 7], ["transit", 9]]);
});
test("cityLeg 차로 다니는 여행(D-132): 도보 한계 안은 도보, 넘으면 차량 + 주차 여유. 택시는 선택지에 없다", () => {
  assert.equal(PARAMS.parkMin, 10);
  // A–B(걷는 길 1.6km): 도보가 최적안, 차량이 대안
  const mid = cityLeg(A, B, { car: true }); assert.equal(mid.best.mode, "walk"); assert.deepEqual(mid.alternatives.map((o) => o.mode), ["car"]); assert.ok(!mid.options.some((o) => o.mode === "taxi"));
  // A–C(걷는 길 2.9km): 차량이 최적안. 시간은 택시의 값에서 대기 2분을 빼고 주차 10분을 더한 값이고 주차 여유를 적는다
  const far = cityLeg(A, C, { car: true }), taxi = cityLeg(A, C, {}).best;
  assert.equal(far.best.mode, "car"); assert.equal(far.best.park, 10); assert.equal(far.best.min, taxi.min - PARAMS.taxiWaitMin + PARAMS.parkMin); assert.equal(far.best.m, taxi.m); assert.equal(far.best.confidence, "estimate");
  assert.deepEqual(far.alternatives.map((o) => o.mode), ["walk"]); assert.ok(!("fare" in far.best));
  // 아주 가까운 구간: 차량(주차 10분)이 걷는 것보다 빠르지 않으면 대안에도 내지 않는다(선택지에는 있다)
  const near = cityLeg(A, { id: "n", lat: 40.4140, lon: -3.6950 }, { car: true }); assert.equal(near.best.mode, "walk"); assert.ok(near.options.some((o) => o.mode === "car" && o.min >= near.best.min)); assert.deepEqual(near.alternatives, []);
  // 대중교통 추정이 더 빨라도(차량 + 주차보다) 차 여행의 최적안은 차량이고 대중교통은 대안이다
  const tidx = makeTransitIndex({ stops: [[40.4139, -3.6922, "S0"], [40.4155, -3.7075, "S1"], [40.4200, -3.7000, "S2"], [40.4301, -3.7101, "S3"]], routes: [{ id: "L1", name: "1", type: 1, seq: [[0, 2, 1]] }, { id: "L2", name: "27", type: 3, seq: [[2, 3]] }], fares: [] });
  const withTransit = cityLeg(A, C, { tidx, car: true }); assert.equal(withTransit.best.mode, "car"); assert.deepEqual(withTransit.alternatives.map((o) => o.mode).sort(), ["transit", "walk"]);
  // 넘기지 않으면 지금까지와 같다
  assert.deepEqual(cityLeg(A, C, { car: false }), cityLeg(A, C, {}));
});
test("intercityLeg 차로 다니는 여행(D-132): 바다를 건너지 않으면 차량이 최적안, 기차는 대안. 바다 구간은 그대로", () => {
  const inter = { cities: [{ id: "m", lat: 40.4, lon: -3.7 }, { id: "b", lat: 41.4, lon: 2.2 }, { id: "p", kind: "island", lat: 39.6, lon: 2.65 }], car_min: [[0, 333, null], [333, 0, null], [null, null, 0]], car_km: [[0, 620, null], [620, 0, null], [null, null, 0]], train_min: [[null, 150, null], [150, null, null], [null, null, null]], trains_per_day: [[0, 20, 0], [20, 0, 0], [0, 0, 0]] };
  const mb = intercityLeg(inter.cities[0], inter.cities[1], inter, { car: true });
  assert.deepEqual(mb.best, { mode: "car", min: 333, km: 620, confidence: "computed" }); assert.equal(mb.alternatives[0].mode, "train"); assert.equal(mb.alternatives[0].min, 150);
  // 차 없이 다니는 여행(D-146)은 같은 도로 구간을 "버스 등"으로 낸다: 차량 시간 × 1.1(추정), 바탕이 된 차량 값의 종류는 road에 남긴다. 나머지 선택지는 같다
  const plain = intercityLeg(inter.cities[0], inter.cities[1], inter).options;
  assert.deepEqual(plain[0], { mode: "bus", min: 366, km: 620, confidence: "estimate", road: "computed", note: "차량 시간의 1.1배로 어림(버스 시간표 자료 없음)" });
  assert.deepEqual(mb.options.slice(1), plain.slice(1)); assert.deepEqual([mb.options.map((o) => o.mode), plain.map((o) => o.mode)], [["car", "train", "flight"], ["bus", "train", "flight"]]);
  const mp = intercityLeg(inter.cities[0], inter.cities[2], inter, { car: true }); assert.equal(mp.best.mode, "flight"); assert.deepEqual(mp.options.map((o) => o.mode), ["flight", "ferry"]);
  // 행렬 밖 도시(차량이 직선 추정)도 차량이 최적안
  const out = intercityLeg({ id: "x", lat: 40.0, lon: -4.0 }, { id: "y", lat: 37.4, lon: -6.0 }, inter, { car: true }); assert.equal(out.best.mode, "car"); assert.equal(out.best.confidence, "estimate");
});
test("intercityLeg: 행렬·기차·섬은 비행기·배 추정", () => {
  const inter = { cities: [{ id: "m", lat: 40.4, lon: -3.7 }, { id: "b", lat: 41.4, lon: 2.2 }, { id: "p", kind: "island", lat: 39.6, lon: 2.65 }], car_min: [[0, 333, null], [333, 0, null], [null, null, 0]], car_km: [[0, 620, null], [620, 0, null], [null, null, 0]], train_min: [[null, 150, null], [150, null, null], [null, null, null]], trains_per_day: [[0, 20, 0], [20, 0, 0], [0, 0, 0]] };
  const mb = intercityLeg(inter.cities[0], inter.cities[1], inter); assert.equal(mb.best.mode, "train"); assert.equal(mb.best.min, 150); assert.ok(mb.options.some((o) => o.mode === "flight"));
  const mp = intercityLeg(inter.cities[0], inter.cities[2], inter); assert.deepEqual(mp.options.map((o) => o.mode), ["flight", "ferry"]); assert.equal(mp.best.mode, "flight");
});
test("intercityLeg: 섬 여행지가 끼면 차량 없이 비행기·배만(D-030)", () => {
  const inter = { cities: [], car_min: [], car_km: [], train_min: [], trains_per_day: [] };
  const ibiza = { id: "Q52631", kind: "island", lat: 38.91, lon: 1.43 }, mallorca = { id: "Q8828", kind: "island", lat: 39.57, lon: 2.65 };
  const palma = { id: "Q8826", island: "Q8828", lat: 39.57, lon: 2.65 }, soller = { id: "Qs", island: "Q8828", lat: 39.77, lon: 2.71 }, valencia = { id: "Q8818", lat: 39.47, lon: -0.38 };
  const a = intercityLeg(ibiza, mallorca, inter); assert.deepEqual(a.options.map((o) => o.mode).sort(), ["ferry", "flight"]);
  const b = intercityLeg(valencia, palma, inter); assert.ok(!b.options.some((o) => o.mode === "car" || o.mode === "bus"));
  const c = intercityLeg(palma, soller, inter); assert.ok(c.options.some((o) => o.mode === "bus")); // 같은 섬 안은 도로로 갈 수 있다(차 없이 다니는 여행은 "버스 등", D-146)
  const d = intercityLeg(mallorca, soller, inter); assert.ok(d.options.some((o) => o.mode === "bus"));
});


// T-048: 섬 안의 다른 지자체 사이는 사전 계산한 차량 시간을 쓴다(테네리페 3곳의 가상 행렬)
test("islandCar: 다른 지자체의 먼 구간은 행렬값, 가깝거나 같은 지자체면 직선 추정", () => {
  const file = { cities: [{ id: "SC", lat: 28.4682, lon: -16.2546 }, { id: "AD", lat: 28.1227, lon: -16.7260 }, { id: "LL", lat: 28.4874, lon: -16.3159 }], car_min: [[0, 62, 14], [62, 0, 70], [14, 70, 0]], car_km: [[0, 78.4, 9.1], [78.4, 0, 86.0], [9.1, 86.0, 0]] };
  const isl = makeIslandIndex(file);
  const a = { id: "p1", lat: 28.47, lon: -16.25, city: "SC" }, b = { id: "p2", lat: 28.10, lon: -16.74, city: "AD" }, c = { id: "p3", lat: 28.465, lon: -16.26, city: "SC" };
  assert.deepEqual(islandCar(a, b, isl), { min: 62, m: 78400, confidence: "estimate", source: "island_matrix" });
  assert.equal(islandCar(a, c, isl), null); // 같은 지자체
  assert.equal(islandCar(a, { lat: 28.48, lon: -16.28, city: "LL" }, isl), null); // 다른 지자체지만 직선 5km 미만(약 3km)
  assert.equal(islandCar(a, b, null), null);
  // 소속을 모르는 지점(숙박 구역)은 가장 가까운 지자체로 본다. 15km 안에 없으면 쓰지 않는다
  assert.equal(islandCar({ lat: 28.47, lon: -16.26 }, b, isl).min, 62);
  assert.equal(islandCar({ lat: 29.5, lon: -13.5 }, b, isl), null);
  // cityLeg의 택시 시간이 행렬값에서 나온다: 직선 추정(22km/h)이면 3시간이 넘는 구간
  const leg = cityLeg(a, b, { island: isl }); const taxi = leg.options.find((o) => o.mode === "taxi");
  assert.equal(taxi.min, 62 + PARAMS.taxiWaitMin); assert.equal(taxi.m, 78400); assert.equal(leg.best.mode, "taxi");
  const noMatrix = cityLeg(a, b, {}).options.find((o) => o.mode === "taxi"); assert.ok(noMatrix.min > 150);
});
test("perDayKo: 하루 운행 수 표기(D-055). 10 이상은 정수, 1 미만은 '하루 1회 미만', 값이 없으면 빈 문자열", () => {
  assert.equal(perDayKo(261.5), "하루 약 262회"); assert.equal(perDayKo(27.8), "하루 약 28회"); assert.equal(perDayKo(10), "하루 약 10회");
  assert.equal(perDayKo(9.96), "하루 약 10회"); assert.equal(perDayKo(3), "하루 약 3회"); assert.equal(perDayKo(4.9), "하루 약 4.9회"); assert.equal(perDayKo(1), "하루 약 1회");
  assert.equal(perDayKo(0.7), "하루 1회 미만"); assert.equal(perDayKo(0), ""); assert.equal(perDayKo(null), ""); assert.equal(perDayKo(undefined), "");
  const inter = { cities: [{ id: "m", lat: 40.4, lon: -3.7 }, { id: "b", lat: 41.4, lon: 2.2 }], car_min: [[0, 333], [333, 0]], car_km: [[0, 620], [620, 0]], train_min: [[null, 182], [182, null]], trains_per_day: [[0, 27.8], [27.8, 0]] };
  assert.equal(perDayKo(intercityLeg(inter.cities[0], inter.cities[1], inter).options.find((o) => o.mode === "train").perDay), "하루 약 28회");
});
test("intercityLeg: 수단과 관계없이 실제 시간표 확인 링크가 붙는다(D-058)", () => {
  const inter = { cities: [{ id: "m", lat: 40.4, lon: -3.7 }, { id: "b", lat: 41.4, lon: 2.2 }, { id: "x", lat: 40.5, lon: -3.4 }], car_min: [[0, 333, 35], [333, 0, 300], [35, 300, 0]], car_km: [[0, 620, 30], [620, 0, 600], [30, 600, 0]], train_min: [[null, 182, null], [182, null, null], [null, null, null]], trains_per_day: [[0, 27.8, 0], [27.8, 0, 0], [0, 0, 0]] };
  const train = intercityLeg(inter.cities[0], inter.cities[1], inter); assert.ok(train.options.some((o) => o.mode === "train" && !o.link)); // 기차 선택지 자체에는 링크가 없다
  assert.equal(train.link, "https://www.google.com/maps/dir/?api=1&origin=40.400000,-3.700000&destination=41.400000,2.200000&travelmode=transit");
  const car = intercityLeg(inter.cities[0], inter.cities[2], inter); assert.equal(car.best.mode, "bus"); assert.ok(car.link.includes("travelmode=transit") && car.link.includes("destination=40.500000,-3.400000"));
  // 이름 링크(D-060): 스페인어 이름 → 현지 이름 → 위키백과 제목 순으로 쓰고 "España"를 붙인다. 이름이 없으면 좌표
  const named = (id, n, wiki) => ({ id, lat: 37.4, lon: -6, n, wiki });
  assert.equal(gmapsCityQuery(named("s", { es: "Sevilla", local: "Sevilla" })), "Sevilla%2C%20Espa%C3%B1a");
  assert.equal(gmapsCityQuery(named("i", { es: "Ibiza", local: "Eivissa" })), "Ibiza%2C%20Espa%C3%B1a");
  assert.equal(gmapsCityQuery(named("x", { es: null, local: "Xàbia" })), encodeURIComponent("Xàbia, España"));
  assert.equal(gmapsCityQuery(named("e", { es: null, local: null, en: null, ko: "엘체" }, { es: "Elche" })), "Elche%2C%20Espa%C3%B1a");
  assert.equal(gmapsCityQuery(named("z", { ko: "이름 없음" })), "37.400000,-6.000000");
  assert.equal(gmapsTransitCities(named("s", { es: "Sevilla" }), named("c", { es: "Córdoba" })), "https://www.google.com/maps/dir/?api=1&origin=Sevilla%2C%20Espa%C3%B1a&destination=C%C3%B3rdoba%2C%20Espa%C3%B1a&travelmode=transit");
  const inter2 = { ...inter, cities: [{ ...inter.cities[0], n: { es: "Madrid" } }, { ...inter.cities[1], n: { es: "Barcelona" } }, inter.cities[2]] };
  assert.equal(intercityLeg(inter2.cities[0], inter2.cities[1], inter2).link, "https://www.google.com/maps/dir/?api=1&origin=Madrid%2C%20Espa%C3%B1a&destination=Barcelona%2C%20Espa%C3%B1a&travelmode=transit");
  assert.ok(TRAIN_NOTE.includes("역까지의 이동") && TIMETABLE_LINK_LABEL.includes("실제 시간표"));
});

// ── 도시 간 수단 판정(T-102, D-097. E3 4절 6·7항) ──
// 고정 입력: 2026-12-20 기준 데이터에서 옮긴 여행지 15곳과 팔마·세우타·멜리야, 그 사이의 차량·기차 값, 공항 53곳(tests/app/fixtures/intercity18.json의 note)
const FX = JSON.parse(readFileSync(new URL("./fixtures/intercity18.json", import.meta.url), "utf8"));
const cityOf = (ko) => { const c = FX.cities.find((x) => x.n.ko === ko); assert.ok(c, ko); return c; };
const legOf = (a, b, opt = { airports: FX.airports }) => intercityLeg(cityOf(a), cityOf(b), FX.inter, opt);
const modes = (l) => l.options.map((o) => o.mode);
const flightOf = (l) => l.options.find((o) => o.mode === "flight");

test("intercityLeg: 배는 바다를 건너는 구간에만 낸다(D-097)", () => {
  // 도시 간 행렬에 없는 내륙 도시(톨레도, 지로나, 카세레스): 전에는 차량 추정에 비행기와 배가 붙었다
  const mt = legOf("마드리드", "톨레도"); assert.deepEqual(modes(mt), ["bus"]); assert.deepEqual([mt.best.min, mt.best.confidence], [70, "estimate"]); // 차량 64분 × 1.1(D-146) assert.deepEqual(mt.alternatives, []);
  assert.deepEqual(modes(legOf("바르셀로나", "지로나")), ["bus"]); assert.deepEqual(modes(legOf("톨레도", "코르도바")), ["bus"]); assert.deepEqual(modes(legOf("세비야", "카세레스")), ["bus"]);
  for (const [a, b] of [["마드리드", "바르셀로나"], ["바르셀로나", "톨레도"], ["마드리드", "카세레스"], ["톨레도", "세비야"]]) assert.ok(!modes(legOf(a, b)).includes("ferry"), `${a}→${b}`);
  // 섬과 본토, 섬과 섬: 차량 없이 비행기와 배(두 곳 사이의 거리로 추정, 공항 판정 없음). 같은 섬 안은 차량
  const bm = legOf("바르셀로나", "마요르카섬"); assert.deepEqual(modes(bm), ["flight", "ferry"]); assert.deepEqual([bm.options[0].min, bm.options[1].min], [138, 413]);
  assert.equal(flightOf(bm).airports, undefined); assert.equal(flightOf(bm).accessExtra, undefined);
  assert.deepEqual(modes(legOf("발렌시아", "팔마데마요르카")), ["flight", "ferry"]);
  assert.ok(modes(legOf("마요르카섬", "팔마데마요르카")).includes("bus"));
  // 세우타·멜리야는 본토와 바다로 떨어져 있다. 멜리야의 두 레코드끼리는 바다를 건너지 않는다
  assert.deepEqual(modes(legOf("말라가", "세우타")), ["flight", "ferry"]); assert.deepEqual(modes(legOf("멜리야", "말라가")), ["flight", "ferry"]); assert.deepEqual(modes(legOf("세우타", "멜리야")), ["flight", "ferry"]);
  const mel = cityOf("멜리야"); assert.equal(mel.id, "Q5831");
  assert.deepEqual(modes(intercityLeg(mel, { id: "Q24022058", lat: 35.29187, lon: -2.9409 }, FX.inter, { airports: FX.airports })), ["bus"]);
});

test("intercityLeg: 본토 구간의 비행기는 가장 가까운 공항을 잇고, 공항이 멀면 넘는 만큼 더한다(D-097)", () => {
  // 가장 가까운 여객 공항: 연 이용객 10만 명 이상만(코르도바 공항 30,797명, 살라망카 공항 13,021명은 건너뛴다)
  const near = (ko) => { const r = nearestPaxAirport(cityOf(ko), FX.airports); return [r.a.iata, Math.round(r.m / 1000)]; };
  assert.deepEqual(near("마드리드"), ["MAD", 13]); assert.deepEqual(near("톨레도"), ["MAD", 79]); assert.deepEqual(near("코르도바"), ["SVQ", 111]); assert.deepEqual(near("살라망카"), ["VLL", 107]);
  assert.equal(nearestPaxAirport(cityOf("마드리드"), []), null); assert.equal(nearestPaxAirport(cityOf("마드리드"), [{ id: "x", iata: "XXX", lat: 40.4, lon: -3.7, pax: 99999 }, { id: "y", lat: null, lon: null, pax: 5e6 }]), null);
  // 두 공항이 가깝다: 공항 사이 거리 ÷ 700km/h + 2시간, 더하는 시간 없음
  const mb = flightOf(legOf("마드리드", "바르셀로나"));
  assert.equal(mb.min, 161); assert.equal(mb.accessExtra, 0); assert.equal(mb.confidence, "estimate");
  assert.deepEqual(mb.airports, [{ iata: "MAD", name: "마드리드 바라하스 국제공항" }, { iata: "BCN", name: "바르셀로나 엘프라트 공항" }]);
  assert.deepEqual(flightOf(legOf("바르셀로나", "마드리드")).airports.map((a) => a.iata), ["BCN", "MAD"]);
  // 공항이 멀다: 톨레도는 마드리드 공항까지 직선 79km(도로 추정 75분) → 30분을 넘는 45분을 더한다
  const bt = legOf("바르셀로나", "톨레도"); assert.deepEqual(modes(bt), ["bus", "flight"]);
  assert.deepEqual([flightOf(bt).min, flightOf(bt).accessExtra, flightOf(bt).airports.map((a) => a.iata).join(">")], [206, 45, "BCN>MAD"]);
  assert.equal(bt.best.mode, "flight"); assert.deepEqual(bt.alternatives.map((o) => [o.mode, o.min]), [["bus", 576]]);
  assert.deepEqual([flightOf(legOf("톨레도", "세비야")).min, flightOf(legOf("톨레도", "세비야")).accessExtra], [199, 45]);
  // 양쪽 공항이 다 멀면 양쪽을 더한다: 마드리드 → 카세레스(세비야 공항까지 232km)는 차량이 더 빠르다
  const mc = legOf("마드리드", "카세레스"); assert.deepEqual([flightOf(mc).min, flightOf(mc).accessExtra, mc.best.mode, mc.best.min], [345, 191, "bus", 263]);
  // 직선 250km 이하의 본토 구간에는 비행기를 내지 않는다(행렬에 없는 도시도 같다)
  for (const [a, b] of [["마드리드", "톨레도"], ["마드리드", "세고비아"], ["세비야", "론다"], ["톨레도", "코르도바"], ["바르셀로나", "지로나"]]) assert.equal(flightOf(legOf(a, b)), undefined, `${a}→${b}`);
  // 두 곳의 가장 가까운 공항이 같으면 내지 않는다
  const onlyMad = FX.airports.filter((a) => a.iata === "MAD");
  assert.equal(flightOf(intercityLeg(cityOf("마드리드"), cityOf("바르셀로나"), FX.inter, { airports: onlyMad })), undefined);
  // 공항 자료를 넘기지 않으면 두 곳의 좌표를 공항 자리로 본다(250km 조건은 같다)
  const noAp = legOf("마드리드", "바르셀로나", {}); assert.equal(flightOf(noAp).min, 163); assert.equal(flightOf(noAp).airports, undefined);
  assert.equal(flightOf(legOf("바르셀로나", "톨레도", {})).min, 167); assert.equal(flightOf(legOf("마드리드", "톨레도", {})), undefined);
});

test("intercityLeg: 비행기가 가장 짧아도 하루 1회 이상의 직통 기차가 60분 안이면 기차가 최적안(D-097)", () => {
  // 고정 입력: 마드리드 → 바르셀로나 기차 182분(하루 27.8회)·비행기 161분, 마드리드 → 그라나다 기차 203분(5회)·비행기 151분
  const mb = legOf("마드리드", "바르셀로나"); assert.deepEqual([mb.best.mode, mb.best.min, mb.best.perDay, mb.best.confidence], ["train", 182, 27.8, "computed"]);
  assert.deepEqual(mb.alternatives.map((o) => [o.mode, o.min]), [["flight", 161], ["bus", 451]]);
  assert.deepEqual([legOf("마드리드", "세비야").best.mode, legOf("마드리드", "그라나다").best.mode, legOf("바르셀로나", "코르도바").best.mode], ["train", "train", "train"]);
  // 60분을 넘게 느리면 비행기 그대로: 마드리드 → 빌바오 기차 310분·비행기 147분, 발렌시아 → 세비야 기차 260분(하루 1회)·비행기 165분
  assert.deepEqual([legOf("마드리드", "빌바오").best.mode, legOf("발렌시아", "세비야").best.mode, legOf("바르셀로나", "세비야").best.mode], ["flight", "flight", "flight"]);
  // 기차가 가장 짧으면 전과 같다. 차량이 가장 짧을 때는 기차로 바꾸지 않는다
  assert.deepEqual([legOf("마드리드", "코르도바").best.mode, legOf("마드리드", "코르도바").best.min, legOf("마드리드", "세고비아").best.mode], ["train", 104, "train"]);
  // 경계(공항 자료 없이, 이 좌표의 비행기는 164분): 기차 224분은 기차, 225분은 비행기. 하루 1회는 기차, 0.9회·값 없음은 비행기
  const mk = (tr, pd, car = 333) => { const inter = { cities: [{ id: "m", lat: 40.4, lon: -3.7 }, { id: "b", lat: 41.4, lon: 2.2 }], car_min: [[0, car], [car, 0]], car_km: [[0, 620], [620, 0]], train_min: [[null, tr], [tr, null]], trains_per_day: [[0, pd], [pd, 0]] }; return intercityLeg(inter.cities[0], inter.cities[1], inter).best; };
  assert.deepEqual([mk(224, 5).mode, mk(225, 5).mode, mk(224, 1).mode, mk(224, 0.9).mode, mk(224, null).mode, mk(150, 0.5).mode], ["train", "flight", "train", "flight", "flight", "train"]);
  assert.deepEqual([mk(224, 5, 140).mode, mk(224, 5, 140).min], ["bus", 154]); // 버스 등 154분(차량 140분 × 1.1, D-146)이 가장 짧다(비행기 164분, 기차 224분)
  assert.equal(mk(205, 5, 140).mode, "bus"); // 기차 205분이 버스 등 + 60분 안이어도 그대로다. 기차 우선은 비행기가 가장 짧을 때만 본다
  assert.equal(mk(224, 5, 160).mode, "train"); // 차량 160분이면 버스 등 176분이라 비행기 164분이 가장 짧고, 기차 224분이 비행기 + 60분 안이라 기차다
});

test("대중교통 추정: 가까운 정류장은 지점마다 한 번만 찾고, 모두 훑은 결과와 같다(T-119)", () => {
  // 반경(400m) 안팎과 위도 걸러내기의 경계에 걸친 정류장: 같은 자리, 300m 북, 395m 북, 405m 북, 300m 동, 1km 남
  const lat0 = 40.4168, lon0 = -3.7038, dLat = (m) => m / 111320, dLon = (m) => m / (111320 * Math.cos(lat0 * Math.PI / 180));
  const stops = [[lat0, lon0, "가"], [lat0 + dLat(300), lon0, "나"], [lat0 + dLat(395), lon0, "다"], [lat0 + dLat(405), lon0, "라"], [lat0, lon0 + dLon(300), "마"], [lat0 - dLat(1000), lon0, "바"]];
  const tidx = makeTransitIndex({ stops, routes: [{ id: "L", name: "1", type: 1, seq: [[0, 1, 2, 3, 4, 5]] }] });
  const p = { lat: lat0, lon: lon0 };
  const got = tidx.near(p);
  assert.deepEqual(got.map(([i]) => i), [0, 1, 2, 4]); // 반경 안의 정류장만, 정류장 번호 순
  for (const [i, d] of got) assert.ok(d <= PARAMS.stopRadiusM && Math.abs(d - [0, 300, 395, 405, 300, 1000][i]) < 3);
  assert.equal(tidx.near({ lat: lat0, lon: lon0 }), got); // 같은 지점은 다시 계산하지 않는다
  assert.deepEqual(tidx.near({ lat: lat0 - dLat(1000), lon: lon0 }).map(([i]) => i), [5]);
  assert.deepEqual(tidx.near({ lat: lat0 + 1, lon: lon0 }), []);
});

test("cityLeg: 걷는 시간이 60분을 넘는 도보는 대안으로 내지 않는다(D-133)", () => {
  assert.equal(PARAMS.walkAltMaxMin, 60);
  const A = { lat: 40.4168, lon: -3.7038 }, at = (km) => ({ lat: 40.4168 + km / 111.19, lon: -3.7038 }); // 북쪽으로 km만큼
  const ok = cityLeg(A, at(3.5), {}); assert.equal(ok.best.mode, "taxi"); assert.ok(ok.options[0].min <= 60); assert.deepEqual(ok.alternatives.map((o) => o.mode), ["walk"]); // 3.5km × 1.24 ÷ 4.5km/h = 58분
  const far = cityLeg(A, at(12), {}); assert.equal(far.best.mode, "taxi"); assert.ok(far.options[0].min > 60);
  assert.deepEqual(far.alternatives, []); assert.deepEqual(far.options.map((o) => o.mode), ["walk", "taxi"]); // 선택지에는 남는다
  const car = cityLeg(A, at(12), { car: true }); assert.equal(car.best.mode, "car"); assert.deepEqual(car.alternatives, []); // 차 여행의 "대안 도보 3시간 24분"도 같다
});

test("intercityLeg: 바다를 건너는 비행기에 같은 바다 구역의 가까운 공항 이름을 적는다. 시간은 그대로다(D-133)", () => {
  const cid = (ko) => cityOf(ko).id, at = { MAD: cid("마드리드"), PMI: cid("팔마데마요르카"), MLN: cid("멜리야"), BCN: cid("바르셀로나"), AGP: cid("말라가") };
  const raw = FX.airports.map((a) => (at[a.iata] ? { ...a, city: { id: at[a.iata] } } : a)), ap = withAirportSea(raw, FX.cities);
  const sea = Object.fromEntries(ap.filter((a) => at[a.iata]).map((a) => [a.iata, a.sea]));
  assert.deepEqual(sea, { MAD: null, BCN: null, AGP: null, PMI: cid("마요르카섬"), MLN: "melilla" }); assert.equal("sea" in ap.find((a) => a.iata === "IBZ"), false); // 지자체를 찾지 못한 공항은 구역이 없다
  const fl = (a, b, list) => intercityLeg(cityOf(a), cityOf(b), FX.inter, { airports: list }).options.find((o) => o.mode === "flight");
  const f = fl("마드리드", "마요르카섬", ap); assert.deepEqual(f.airports.map((x) => x.iata), ["MAD", "PMI"]); assert.equal(f.accessExtra, 0);
  assert.equal(f.min, fl("마드리드", "마요르카섬", FX.airports).min); assert.equal(fl("마드리드", "마요르카섬", FX.airports).airports, undefined); // 구역을 모르는 공항 목록이면 적지 않는다(시간은 같다)
  assert.deepEqual(fl("마요르카섬", "바르셀로나", ap).airports.map((x) => x.iata), ["PMI", "BCN"]); assert.deepEqual(fl("말라가", "멜리야", ap).airports.map((x) => x.iata), ["AGP", "MLN"]);
  assert.equal(fl("마드리드", "세우타", ap).airports, undefined); // 세우타에는 여객 공항이 없다(헬기장은 이용객 기준 미달)
  assert.equal(nearestPaxAirport(cityOf("세우타"), ap, "ceuta"), null); assert.equal(nearestPaxAirport(cityOf("마요르카섬"), ap, cid("마요르카섬")).a.iata, "PMI");
});

test("intercityLeg: 기차 값만 붙인 여행지는 차량이 직선 추정이고 기차는 표의 값이다(D-135)", () => {
  const A = { id: "a", lat: 40.4168, lon: -3.7038 }, B = { id: "b", lat: 39.8628, lon: -4.0273 }, C = { id: "c", lat: 40.95, lon: -4.12 }; // 마드리드, 톨레도, 세고비아 자리
  const inter = { cities: [A, B], car_min: [[0, null], [null, 0]], car_km: [[0, null], [null, 0]], train_min: [[null, 34], [34, null]], trains_per_day: [[0, 13], [13, 0]] };
  const r = intercityLeg(A, B, inter, {}); assert.equal(r.best.mode, "train"); assert.equal(r.best.min, 34); assert.equal(r.best.perDay, 13);
  const car = r.options.find((o) => o.mode === "bus"); assert.equal(car.confidence, "estimate"); assert.equal(car.road, "estimate"); assert.equal(car.rail, true); assert.ok(car.min > 34); // 차 없이 다니는 여행의 도로 구간은 "버스 등"(D-146). 바탕이 된 차량 값의 종류(road)와 rail 표시는 그대로 옮긴다
  const out = intercityLeg(A, C, inter, {}).options.find((o) => o.mode === "bus"); assert.equal(out.confidence, "estimate"); assert.equal("rail" in out, false); // 표에 없는 곳이 끼면 표시가 없다
  assert.equal(intercityLeg(A, B, inter, { car: true }).best.mode, "car"); // 차 여행은 차량(직선 추정)이 최적안
});

// ── 공항과 여행지 사이의 경로 확인 링크(D-156) ──
import { gmapsAirportQuery, gmapsAirportLink } from "../../app/src/engines/e3.js";
test("공항 경로 링크: 공항 이름과 여행지 이름으로 구글맵 길찾기를 연다. 출국은 방향을 뒤집고 차 여행은 운전 경로다(D-156)", () => {
  const mad = { id: "Q166276", iata: "MAD", n: { ko: "마드리드 바라하스 국제공항", es: "Aeropuerto Adolfo Suárez Madrid-Barajas" }, lat: 40.4722, lon: -3.5608 };
  const tol = { id: "Q5836", n: { es: "Toledo", ko: "톨레도" }, lat: 39.8567, lon: -4.0244 };
  const A = encodeURIComponent("Aeropuerto Adolfo Suárez Madrid-Barajas"), C = encodeURIComponent("Toledo, España");
  assert.equal(gmapsAirportQuery(mad), A);
  assert.equal(gmapsAirportLink(mad, tol), `https://www.google.com/maps/dir/?api=1&origin=${A}&destination=${C}&travelmode=transit`);
  assert.equal(gmapsAirportLink(mad, tol, { toAirport: true }), `https://www.google.com/maps/dir/?api=1&origin=${C}&destination=${A}&travelmode=transit`);
  assert.ok(gmapsAirportLink(mad, tol, { car: true }).endsWith("&travelmode=driving"));
  assert.equal(gmapsAirportQuery({ iata: "XYZ", n: {}, lat: 1, lon: 2 }), encodeURIComponent("XYZ airport")); // 이름이 없으면 코드
  assert.equal(gmapsAirportQuery({ n: {}, lat: 40.4722, lon: -3.5608 }), "40.472200,-3.560800"); // 코드도 없으면 좌표
  assert.equal(gmapsAirportLink(null, tol), null); assert.equal(gmapsAirportLink(mad, null), null);
  assert.ok(!gmapsAirportLink(mad, tol).includes("%EB%A7%88")); // 한글 이름은 넘기지 않는다(구글맵이 현지 이름으로 찾게)
});

// 고정 입력: data/travel/intercity.json.gz(2026-12-27 기준)에서 마드리드·세고비아·톨레도·바르셀로나 사이의 직통 열차 값만 옮겼다
import { trainHubs } from "../../app/src/engines/e3.js";
test("trainHubs: 직통 열차의 하루 운행 수 합과 2시간 안에 닿는 도시 수(본거지 점수의 교통, D-161)", () => {
  const inter = { cities: [{ id: "mad" }, { id: "seg" }, { id: "tol" }, { id: "bcn" }],
    train_min: [[null, 25, 34, 182], [25, null, null, null], [34, null, null, null], [182, null, null, null]],
    trains_per_day: [[0, 36.9, 13, 27.8], [37.5, 0, 0, 0], [13, 0, 0, 0], [27.9, 0, 0, 0]] };
  const h = trainHubs(inter);
  assert.equal(Math.round(h.mad.trains * 10) / 10, 77.7); assert.equal(h.mad.reach, 2); // 바르셀로나(182분)는 2시간을 넘는다
  assert.deepEqual(h.seg, { trains: 37.5, reach: 1 }); assert.deepEqual(h.bcn, { trains: 27.9, reach: 0 });
  assert.equal(trainHubs(inter, 200).mad.reach, 3); assert.equal(trainHubs(inter, 25).mad.reach, 1); // 한도는 경계를 넣는다
  // 표가 없거나 비어 있어도 값을 낸다
  assert.deepEqual(trainHubs({ cities: [{ id: "a" }] }), { a: { trains: 0, reach: 0 } }); assert.deepEqual(trainHubs(null), {}); assert.deepEqual(trainHubs({}), {});
});
