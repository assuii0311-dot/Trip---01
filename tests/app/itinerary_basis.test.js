// 일정·동선 기준 개선(T-144, D-139~D-142)의 순수 함수: 공항까지 넣은 여행지 순서, 공항과 여행지 사이의 이동, 시간으로 정한 여행 강도와 추천, 알려진 정도에 따른 머무는 시간,
// 첫날·마지막 날의 입국·출국 블록. 고정 입력은 다른 테스트와 같은 파일을 쓴다(intercity18: 여행지 18곳·공항 53곳, madrid54: 마드리드 1등급 54곳)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { routeOrder, routeCost, shortestOrder, ORDER_EXACT_MAX, PACE_ACTIVE_MIN, REC_TRAVEL_MIN, REC_OVER_MIN, dayActiveOf, dayBudget, placeLoad, recommendByTime, recommendForDestination, defaultDays, profile } from "../../app/src/engines/e2.js";
import { airportLeg, intercityLeg, PARAMS } from "../../app/src/engines/e3.js";
import { dwellOf, mealLoad, dayWindow, keepLegs, moveBlock, generate, MOVE_ALLOW_MIN, ARRIVE_PROC_MIN, AIRPORT_BEFORE_MIN, STAY_FAME_MIN, LATE_START_MAX } from "../../app/src/engines/e4.js";
import { dayEdge, edgeView, daySegments, dayEndMin, freeLabel, FREE_NOTE_MIN } from "../../app/src/ui2/daymodel.js";

const FX = JSON.parse(readFileSync(new URL("./fixtures/intercity18.json", import.meta.url), "utf8"));
const M54 = JSON.parse(readFileSync(new URL("./fixtures/madrid54.json", import.meta.url), "utf8"));
const cityOf = (ko) => { const c = FX.cities.find((x) => x.n.ko === ko); assert.ok(c, ko); return c; };
// 고정 입력의 공항에는 소속 도시가 없어(실제 자료에는 city.id가 있다) 이 테스트에 쓰는 세 공항에 붙인다
const AP_CITY = { MAD: "마드리드", BCN: "바르셀로나", PMI: "팔마데마요르카" };
const apOf = (iata) => { const a = FX.airports.find((x) => x.iata === iata); assert.ok(a, iata); return AP_CITY[iata] ? { ...a, city: { id: cityOf(AP_CITY[iata]).id } } : a; };
const S34 = JSON.parse(readFileSync(new URL("./fixtures/stay34.json", import.meta.url), "utf8")).places;

// ── 여행지 순서(D-139) ──
test("routeOrder: 들어오는 곳과 나가는 곳까지 넣어 가장 짧은 순서를 찾고, 첫 여행지도 마지막 여행지도 정해 두지 않는다(D-139)", () => {
  const pt = { A: 0, B: 1, C: 2, D: 3, E: 4 }, leg = (a, b) => Math.abs(pt[a] - pt[b]);
  const ends = { startCost: (id) => leg(id, "A"), endCost: (id) => leg(id, "E") };
  assert.deepEqual(routeOrder(["C", "A", "E", "B", "D"], leg, ends), ["A", "B", "C", "D", "E"]);
  assert.equal(routeCost(["C", "A", "E", "B", "D"], leg, ends), 2 + 2 + 4 + 3 + 2 + 1); assert.equal(routeCost(["A", "B", "C", "D", "E"], leg, ends), 4);
  // 들어오고 나가는 곳이 같으면(왕복) 한 바퀴를 돈다: 가장 먼 곳까지 갔다가 돌아오는 값
  const round = { startCost: (id) => leg(id, "A"), endCost: (id) => leg(id, "A") };
  assert.equal(routeCost(routeOrder(["C", "E", "B", "D"], leg, round), leg, round), 8);
  // 양끝 값이 없으면 여행지 사이의 이동만 본다. 줄지 않으면 원래 순서를 그대로 돌려준다(같은 값이면 바꾸지 않는다)
  assert.deepEqual(routeOrder(["A", "B", "C"], leg), ["A", "B", "C"]); assert.deepEqual(routeOrder(["E", "D", "C", "B", "A"], leg), ["E", "D", "C", "B", "A"]);
  assert.deepEqual(routeOrder(["B", "A", "C"], leg), ["C", "B", "A"]); assert.equal(routeCost(["C", "B", "A"], leg), 2); // 양끝이 없으면 뒤집은 순서도 같은 값이다. 먼저 찾은 쪽을 쓴다
  assert.deepEqual(routeOrder(["A"], leg), ["A"]); assert.deepEqual(routeOrder([], leg), []);
  // shortestOrder는 양끝 값을 주면 routeOrder와 같고, 주지 않으면 전처럼 첫 여행지를 그대로 둔다
  assert.deepEqual(shortestOrder(["C", "A", "E", "B", "D"], leg, ends), ["A", "B", "C", "D", "E"]); assert.equal(shortestOrder(["C", "A", "E", "B", "D"], leg)[0], "C");
});
test("routeOrder: 여행지가 많아 모든 경우를 따지지 않을 때도(ORDER_EXACT_MAX 초과) 한 줄로 늘어선 곳은 차례대로 잇는다. 같은 입력에 같은 출력이다", () => {
  const n = ORDER_EXACT_MAX + 3, ids = Array.from({ length: n }, (_, i) => "c" + i), pos = Object.fromEntries(ids.map((id, i) => [id, i * 10]));
  const mixed = ids.map((_, i) => ids[(i * 7) % n]), leg = (a, b) => Math.abs(pos[a] - pos[b]);
  assert.equal(new Set(mixed).size, n);
  const out = routeOrder(mixed, leg, { startCost: (id) => pos[id], endCost: () => 0 });
  assert.deepEqual(out, ids); assert.deepEqual(routeOrder(mixed, leg, { startCost: (id) => pos[id], endCost: () => 0 }), out);
  assert.ok(routeCost(mixed, leg) > routeCost(out, leg));
});
test("routeOrder 고정 입력: 마드리드 입국·바르셀로나 출국에서 세비야 다음에 지로나로 가던 순서를 고친다. 지로나는 바르셀로나 곁에 놓인다(D-139)", () => {
  const picked = ["마드리드", "세비야", "지로나", "바르셀로나", "그라나다"].map((k) => cityOf(k).id), byId = (id) => FX.cities.find((c) => c.id === id);
  const leg = (a, b) => { const l = intercityLeg(byId(a), byId(b), FX.inter, { airports: FX.airports }).best; return l.min + ((moveBlock(l) || {}).allow || 0); };
  const opt = { inter: FX.inter, cities: FX.cities, airports: FX.airports, allow: MOVE_ALLOW_MIN };
  const ends = { startCost: (id) => airportLeg(apOf("MAD"), byId(id), opt).min, endCost: (id) => airportLeg(apOf("BCN"), byId(id), opt).min };
  const best = routeOrder(picked, leg, ends), name = best.map((id) => byId(id).n.ko);
  assert.equal(name[0], "마드리드"); assert.equal(Math.abs(name.indexOf("지로나") - name.indexOf("바르셀로나")), 1); assert.equal(Math.abs(name.indexOf("세비야") - name.indexOf("그라나다")), 1);
  assert.ok(["바르셀로나", "지로나"].includes(name[4]));
  assert.ok(routeCost(picked, leg, ends) - routeCost(best, leg, ends) >= 180, "3시간 넘게 준다"); // 고른 순서는 세비야 → 지로나 → 바르셀로나 → 그라나다로 반도를 두 번 가로지른다
});

// ── 공항과 여행지 사이(D-140) ──
test("airportLeg: 가까운 공항은 도로 거리로, 먼 공항은 그 공항의 도시를 거치는 도시 간 구간으로 어림한다. 값은 모두 추정이다(D-140)", () => {
  const opt = { inter: FX.inter, cities: FX.cities, airports: FX.airports, allow: MOVE_ALLOW_MIN };
  const mad = airportLeg(apOf("MAD"), cityOf("마드리드"), opt), bcn = airportLeg(apOf("BCN"), cityOf("바르셀로나"), opt);
  assert.deepEqual([mad.mode, mad.via, mad.iata, mad.confidence], ["road", null, "MAD", "estimate"]);
  assert.ok(mad.min >= 25 && mad.min <= 45, String(mad.min)); assert.ok(bcn.min >= 25 && bcn.min <= 45, String(bcn.min)); // 공항 철도·버스의 공개 소요 시간(25~40분)과 같은 크기
  assert.equal(mad.min, Math.round(PARAMS.airportWaitMin + (mad.m * PARAMS.carDetour / 1000) / PARAMS.airportSlowKmh * 60)); // 20km 안쪽은 느린 구간만
  // 마드리드 공항 → 세비야: 도로로 5시간 넘게 달리지 않고 마드리드를 거쳐 기차를 탄다(공항 → 마드리드 + 기차 + 역 여유)
  const sev = airportLeg(apOf("MAD"), cityOf("세비야"), opt), train = intercityLeg(cityOf("마드리드"), cityOf("세비야"), FX.inter, { airports: FX.airports }).options.find((o) => o.mode === "train");
  assert.deepEqual([sev.mode, sev.via], ["train", cityOf("마드리드").id]); assert.equal(sev.min, mad.min + Math.round(train.min) + MOVE_ALLOW_MIN.train);
  assert.ok(sev.min < airportLeg(apOf("MAD"), cityOf("세비야"), { ...opt, inter: null }).min); // 도시 간 자료가 없으면 도로 어림만
  // 세고비아·톨레도처럼 60km를 넘어도 거쳐 가는 쪽이 길면 도로 어림을 쓴다. 값은 짧은 쪽이다
  for (const k of ["세고비아", "톨레도"]) { const r = airportLeg(apOf("MAD"), cityOf(k), opt), road = airportLeg(apOf("MAD"), cityOf(k), { ...opt, inter: null }); assert.ok(r.min <= road.min, k); assert.ok(r.min >= 60 && r.min <= 150, `${k} ${r.min}`); }
  // 바다 건너(본토 공항 → 섬)는 비행기나 배를 넣어 견준다
  const pal = airportLeg(apOf("MAD"), cityOf("팔마데마요르카"), opt); assert.ok(["flight", "ferry"].includes(pal.mode), pal.mode);
  assert.equal(airportLeg(apOf("PMI"), cityOf("팔마데마요르카"), opt).mode, "road");
  assert.equal(airportLeg(null, cityOf("마드리드"), opt), null); assert.equal(airportLeg(apOf("MAD"), { id: "x" }, opt), null);
});

// ── 여행 강도는 시간이다(D-141) ──
test("여행 강도(D-141): 하루 활동 시간은 여유 6시간·보통 8시간·빡빡 10시간. 그날의 예산은 도시 사이 이동을 빼고, 쓸 수 있는 시간에서 끼니를 뺀 값을 넘지 않는다", () => {
  assert.deepEqual(PACE_ACTIVE_MIN, { relaxed: 360, normal: 480, packed: 600 });
  assert.equal(dayActiveOf({ pace: "normal" }), 480); assert.equal(dayActiveOf({}), 600); // 값이 없는 저장된 여행은 지금까지처럼 가장 많이 넣는다(D-116)
  assert.equal(dayBudget({ active: 450, usable: 780, mealMin: 165 }), 450); // 온종일인 날
  assert.equal(dayBudget({ active: 450, usable: 780, mealMin: 165, moveMin: 240 }), 210); // 4시간 옮기는 날
  assert.equal(dayBudget({ active: 570, usable: 300, mealMin: 90 }), 210); // 늦게 닿은 첫날: 쓸 수 있는 시간이 먼저 막는다
  assert.equal(dayBudget({ active: 330, usable: 780, mealMin: 165, moveMin: 400 }), 0); assert.equal(dayBudget({ active: 450, usable: 0 }), 0);
  // 끼니 칸: 창이 칸의 범위와 칸 길이만큼 겹칠 때만 센다
  assert.equal(mealLoad(540, 1320, []), 165); assert.equal(mealLoad(540, 1320, ["light"]), 135); assert.equal(mealLoad(915, 1020, []), 0);
  assert.equal(mealLoad(900, 1020, []), 75); // 점심은 15:00까지 시작할 수 있다(D-143): 15:00에 시작하는 창에는 점심이 든다
  assert.equal(mealLoad(1200, 1320, []), 90); assert.equal(mealLoad(540, 1020, []), 75); assert.equal(mealLoad(1260, 1320, []), 0);
  assert.match(profile({ pace: "normal", tastes: [] }, [], 5, 450).sentence, /하루 활동 7시간 30분 안팎$/); assert.match(profile({ tastes: [] }, [], 6).sentence, /하루 6곳 안팎$/);
});
test("recommendByTime: 추천한 곳들의 머무는 시간과 시내 이동의 합이 예산에 드는 만큼 추천한다. 오래 머무는 곳이 많으면 수가 줄고 예산이 늘면 수가 는다(D-141)", () => {
  const places = M54.places.map((p) => ({ ...p, tier: 1 })), opts = { tastes: [], dayCapacity: 5, days: 1, balance: "balance" };
  const load = (r) => r.reduce((s, x) => s + placeLoad(x.p), 0);
  assert.equal(placeLoad(places[0]), dwellOf(places[0]) + REC_TRAVEL_MIN); assert.equal(placeLoad(places[0], { [places[0].id]: 200 }), 200 + REC_TRAVEL_MIN);
  const a = recommendByTime(places, opts, { budgetMin: 450 }), b = recommendByTime(places, opts, { budgetMin: 900 }), c = recommendByTime(places, opts, { budgetMin: 330 });
  assert.ok(load(a) <= 450 + REC_OVER_MIN && load(b) <= 900 + REC_OVER_MIN && load(c) <= 330 + REC_OVER_MIN, [load(a), load(b), load(c)].join()); // 마지막 한 곳은 30분까지 넘겨도 담는다
  assert.ok(c.length <= a.length && a.length < b.length, [c.length, a.length, b.length].join());
  const more = recommendForDestination(places, { ...opts, limit: a.length + 1 }); assert.ok(load(more) > 450 + REC_OVER_MIN, "한 곳을 더 넣으면 예산을 30분 넘게 넘는다");
  assert.deepEqual(a.map((x) => x.p.id), recommendForDestination(places, { ...opts, limit: a.length }).map((x) => x.p.id)); // 같은 수의 추천과 같은 목록이다
  assert.equal(recommendByTime(places, opts, { budgetMin: 100000, max: 7 }).length, 7); // 상한
  assert.equal(recommendByTime(places, opts, { budgetMin: 0 }).length, 1); // 예산이 없어도 1곳은 추천한다
  const long = Object.fromEntries(places.map((p) => [p.id, 200])); // 모든 곳에 200분씩 머문다고 정하면 수가 준다
  assert.ok(recommendByTime(places, opts, { budgetMin: 450, dwell: long }).length <= 2);
  assert.deepEqual(recommendByTime(places, opts, { budgetMin: 450 }).map((x) => x.p.id), a.map((x) => x.p.id)); // 같은 입력에 같은 출력
});
test("defaultDays: 고른 장소에 필요한 일수를 시간으로 받으면(needDays) 곳 수 대신 그 값을 쓴다(D-141)", () => {
  const base = { order: ["a", "b"], totalDays: 6, picked: { a: 4, b: 4 }, known: { a: 10, b: 10 }, dayCapacity: 5 };
  assert.deepEqual(defaultDays(base).need, { a: 1, b: 1 });
  const r = defaultDays({ ...base, needDays: { a: 4 } }); // a에서 고른 4곳이 오래 머무는 곳이라 나흘이 든다
  assert.deepEqual(r.need, { a: 4, b: 1 }); assert.deepEqual(r.days, { a: 4, b: 2 }); assert.equal(r.over, false);
  assert.equal(defaultDays({ ...base, needDays: { a: 6, b: 3 } }).over, true);
});

// ── 머무는 시간(D-142) ──
test("dwellOf: 박물관과 종류를 가르지 못한 유적은 알려진 정도(사이트링크 수)로 머무는 시간을 고른다. 모르는 곳과 직접 추가한 곳은 전의 값이다(D-142)", () => {
  const mus = (sl) => dwellOf({ id: "m", cat: ["museum"], n: { local: "Museo de Prueba" }, pop: { sl } }), her = (sl) => dwellOf({ id: "h", cat: ["heritage"], pop: { sl } });
  assert.deepEqual([80, 50, 49, 20, 19, 8, 7, 0].map(mus), [180, 180, 120, 120, 90, 90, 60, 60]);
  assert.deepEqual([60, 30, 29, 10, 9, 0].map(her), [120, 120, 75, 75, 45, 45]);
  assert.deepEqual(STAY_FAME_MIN.museum[0], [50, 180]);
  assert.equal(dwellOf({ id: "m", cat: ["museum"], n: { local: "Museo de Prueba" } }), 180); assert.equal(dwellOf({ id: "h", cat: ["heritage"] }), 135); // 사이트링크 수를 모르면 전의 값
  assert.equal(dwellOf({ id: "user:1", cat: ["heritage"], cv: "user", pop: { sl: 0 } }), 135); // 직접 추가한 장소
  assert.equal(dwellOf({ id: "m", cat: ["museum"], pop: { sl: 5 }, stay: 150 }), 150); assert.equal(dwellOf({ id: "m", cat: ["museum"], pop: { sl: 5 } }, { m: 40 }), 40); // 검수 표와 사용자 값이 먼저다
  const gate = S34.find((x) => x.id === "Q1140634"); assert.equal(dwellOf({ ...gate, pop: { sl: 90 } }), 20); assert.equal(dwellOf({ id: "b", cat: ["beach"], pop: { sl: 3 } }), 180); // 다른 종류(알칼라 문)와 범주는 그대로
  assert.equal(dwellOf({ id: "x", cat: ["heritage", "park"], pop: { sl: 3 } }), 90); // 범주가 여럿이면 큰 쪽
});

// ── 첫날의 입국, 마지막 날의 출국(D-140) ──
test("dayEdge: 공항 이동을 주면 첫날은 입국 절차와 시내까지의 이동 뒤부터, 마지막 날은 공항까지의 이동과 출발 2시간 30분 전 도착에 맞춘다(D-140)", () => {
  const trip = { timeIn: "13:10", timeOut: "19:30", dayStart: "09:00", dayEnd: "22:00" };
  assert.equal(ARRIVE_PROC_MIN, 60); assert.equal(AIRPORT_BEFORE_MIN, 150);
  const first = dayEdge(trip, 0, 3, { arrive: { min: 36, iata: "MAD", name: "마드리드 바라하스 국제공항", mode: "road", via: null } });
  assert.deepEqual(first, { edge: "arrive", arriveAt: "14:46", arrival: { at: 790, proc: 60, travel: 36, end: 886, iata: "MAD", name: "마드리드 바라하스 국제공항", mode: "road", via: null } });
  const last = dayEdge(trip, 2, 3, { depart: { min: 34, iata: "BCN", name: "바르셀로나 엘프라트 공항" } });
  assert.deepEqual(last, { edge: "depart", departAt: "19:30", departMode: "flight", departBuffer: 184, departure: { leave: 986, travel: 34, at: 1020, flight: 1170, iata: "BCN", name: "바르셀로나 엘프라트 공항", mode: "road", via: null } });
  assert.deepEqual(dayEdge(trip, 1, 3, { arrive: { min: 36 }, depart: { min: 34 } }), {});
  assert.equal(dayEdge({ timeIn: "22:40" }, 0, 3, { arrive: { min: 90 } }).arriveAt, "23:59"); // 자정을 넘기지 않는다
  assert.deepEqual(dayEdge(trip, 0, 3), { edge: "arrive", arriveAt: "14:10" }); // 공항 이동을 주지 않으면 전과 같다
  // 일정 생성과 화면이 같은 마감을 쓴다
  assert.equal(dayWindow({ ...last }, "09:00", "22:00").end, "16:26"); assert.equal(dayEndMin(last, trip), 986);
  assert.equal(dayWindow({ edge: "depart", departAt: "19:30", departMode: "flight" }, "09:00", "22:00").end, "16:30"); // 값이 없으면 전처럼 3시간 전
  assert.equal(dayWindow({ ...first }, "09:00", "22:00").start, "14:46");
  assert.deepEqual(keepLegs({ arrival: first.arrival, departure: last.departure, items: [] }), { arrival: first.arrival, departure: last.departure }); // 하루를 다시 계산해도 남는다
});
test("edgeView·daySegments: 첫날 맨 앞에 입국 블록, 마지막 날 맨 뒤에 출국 블록을 두고, 떠나기 전 남는 시간은 자유 시간으로 적는다(D-140, D-141)", () => {
  const arrival = { at: 790, proc: 60, travel: 36, end: 886, iata: "MAD", name: "마드리드 바라하스 국제공항", mode: "road", via: null };
  const departure = { leave: 986, travel: 34, at: 1020, flight: 1170, iata: "BCN", name: "", mode: "road", via: null };
  const day = { items: [{ kind: "place", id: "p1", start: 900, end: 945, travel: { mode: "walk", min: 10, m: 700 } }], summary: { start: 886, end: 945 }, arrival, departure };
  assert.deepEqual(edgeView(day, "arrival"), { title: "입국 · MAD", range: "13:10–14:46", parts: "입국 절차 1시간 + 시내까지 36분", tag: "추정", t0: 790, t1: 886 });
  assert.deepEqual(edgeView(day, "departure"), { title: "출국 · BCN", range: "16:26–19:30", parts: "공항까지 34분 + 출발 2시간 30분 전 공항 도착", tag: "추정", t0: 986, t1: 1170 });
  assert.equal(edgeView({ items: [] }, "arrival"), null);
  assert.match(edgeView({ arrival: { ...arrival, travel: 254, end: 1104, mode: "train", via: "Q2807" } }, "arrival", () => "마드리드").parts, /시내까지 4시간 14분 · 마드리드 거쳐 기차$/);
  assert.equal(edgeView({ arrival: { ...arrival, travel: 0, end: 850 } }, "arrival").parts, "입국 절차 1시간");
  assert.match(edgeView({ arrival: { ...arrival, travel: 114, end: 964, mode: "car", via: "Q1" } }, "arrival", () => "Villanubla").parts, /시내까지 1시간 54분 · 차량$/); // 차량이면 거쳐 가는 곳의 이름을 적지 않는다
  const segs = daySegments(day, { end: 986 });
  assert.deepEqual(segs.map((g) => [g.type, g.t0, g.t1]), [["arrive", 790, 886], ["leg", 886, 896], ["wait", 896, 900], ["place", 900, 945], ["free", 945, 986], ["depart", 986, 1170]]);
  assert.equal(freeLabel({ type: "free", t0: 945, t1: 986 }), "자유 시간 41분"); assert.equal(freeLabel({ type: "free", t0: 900, t1: 900 + FREE_NOTE_MIN }), "자유 시간 1시간 · 쉬거나 주변 산책");
  assert.equal(freeLabel({ type: "wait", t0: 900, t1: 930 }), "빈 시간 30분"); assert.equal(freeLabel({ type: "wait", t0: 900, t1: 1020 }), "빈 시간 2시간 · 쉬어 가기");
  // 저녁 앞에서 기다리는 구간은 쉬는 시간으로 적는다(저녁이 20:00부터라 생긴다, D-143)
  assert.equal(freeLabel({ type: "wait", t0: 1100, t1: 1200, rest: true }), "쉬는 시간 1시간 40분 · 저녁 전"); assert.equal(freeLabel({ type: "wait", t0: 1180, t1: 1200, rest: true }), "쉬는 시간 20분 · 저녁 전");
  const eve = daySegments({ items: [{ kind: "place", id: "p1", start: 900, end: 1100, travel: { mode: "walk", min: 10, m: 700 } }, { kind: "meal", meal: "dinner", start: 1200, end: 1290 }] }, { end: 1320 });
  assert.deepEqual(eve.map((g) => [g.type, g.t0, g.t1, !!g.rest]), [["leg", 890, 900, false], ["place", 900, 1100, false], ["wait", 1100, 1200, true], ["meal", 1200, 1290, false], ["free", 1290, 1320, false]]);
  const eat = daySegments({ items: [{ kind: "place", id: "p1", start: 900, end: 1100, travel: { mode: "walk", min: 10, m: 700 } }, { kind: "place", id: "r1", meal: "dinner", start: 1200, end: 1335, travel: { mode: "walk", min: 5, m: 300 } }] });
  assert.deepEqual(eat.filter((g) => g.type === "wait").map((g) => [g.t0, g.t1, g.rest]), [[1105, 1200, true]]); // 저녁이 된 식당 앞의 기다림도 같다
  // 공항을 고르지 않아 가까운 공항으로 어림한 블록에는 그 말을 붙인다(D-150). 버스 등은 거쳐 가는 곳을 적지 않는다(D-146)
  assert.equal(edgeView({ arrival: { ...arrival, guess: true } }, "arrival").parts, "입국 절차 1시간 + 시내까지 36분 (가까운 공항으로 어림)");
  assert.equal(edgeView({ departure: { ...departure, guess: true } }, "departure").parts, "공항까지 34분 + 출발 2시간 30분 전 공항 도착 (가까운 공항으로 어림)");
  assert.match(edgeView({ arrival: { ...arrival, travel: 125, end: 975, mode: "bus", via: "Q1" } }, "arrival", () => "Villanubla").parts, /시내까지 2시간 5분 · 버스 등$/);
  assert.equal(dayEdge({ start: "2027-05-01", end: "2027-05-03", timeIn: "13:10" }, 0, 3, { arrive: { min: 36, iata: "MAD", name: "", guess: true } }).arrival.guess, true);
  assert.ok(!("guess" in dayEdge({ start: "2027-05-01", end: "2027-05-03", timeIn: "13:10" }, 0, 3, { arrive: { min: 36, iata: "MAD", name: "" } }).arrival));
  // 입국·출국 값이 없는 날은 전과 같다
  const { arrival: _a, departure: _d, ...plain } = day;
  assert.deepEqual(daySegments(plain, { end: 986 }).map((g) => g.type), ["leg", "wait", "place", "free"]);
});

// ── 덜 찬 날의 늦은 출발(D-141) ──
test("generate 늦은 출발: 덜 찬 날은 시작을 늦춰 항목 사이에 뜬 시간을 줄인다. 놓인 곳은 같고, 도착 시각이 시작을 정하는 날과 꽉 찬 날은 그대로다(D-141)", () => {
  const mk = (id, i) => ({ id, n: { local: id }, lat: 40.4 + i * 0.002, lon: -3.7, cat: ["square"], city: "c", pop: { sl: 5 } });
  const two = [mk("a", 0), mk("b", 1)], travelFor = () => () => ({ mode: "walk", min: 10, m: 700, confidence: "estimate" });
  const run = (places, day, lateStart) => generate({ days: [{ date: "2027-05-04", cityId: "c", origin: { lat: 40.4, lon: -3.7, name: "숙소" }, ...day }], placesByCity: { c: places }, travelFor, meals: [], dayStart: "09:00", dayEnd: "22:00", ...(lateStart == null ? {} : { lateStart }) });
  const gaps = (d) => { let g = 0, t = d.summary.start; for (const it of d.items) { g += Math.max(0, it.start - t - ((it.travel && it.travel.min) || 0)); t = it.end; } return g; };
  const ids = (d) => d.items.filter((it) => it.kind === "place").map((it) => it.id).sort();
  const early = run(two, {}).days[0], late = run(two, {}, LATE_START_MAX).days[0];
  assert.equal(LATE_START_MAX, 120); assert.equal(early.summary.start, 540); assert.deepEqual(run(two, {}, 0).days[0], early); // 값을 주지 않으면 하지 않는다
  assert.ok(late.summary.start > 540 && late.summary.start <= 540 + LATE_START_MAX, String(late.summary.start));
  assert.deepEqual(ids(late), ids(early)); assert.deepEqual(late.items.filter((it) => it.kind === "meal").map((it) => it.meal), early.items.filter((it) => it.kind === "meal").map((it) => it.meal));
  assert.ok(gaps(late) <= gaps(early) - 15, `${gaps(early)} → ${gaps(late)}`);
  assert.deepEqual(run(two, {}, LATE_START_MAX).days[0], late); // 같은 입력에 같은 출력
  // 이동일은 떠나는 시각이 늦어진다(이동 블록의 길이는 같다)
  const mv = run(two, { move: { mode: "train", min: 60, allow: 60 } }, LATE_START_MAX).days[0], mv0 = run(two, { move: { mode: "train", min: 60, allow: 60 } }).days[0];
  assert.equal(mv0.move.start, 540); assert.ok(mv.move.start >= 540 && mv.move.end - mv.move.start === 120); assert.equal(mv.summary.start, mv.move.end); assert.ok(gaps(mv) <= gaps(mv0));
  // 첫날처럼 도착 시각이 시작을 정하는 날은 늦추지 않는다
  const arr0 = run(two, { edge: "arrive", arriveAt: "15:00" }).days[0], arr = run(two, { edge: "arrive", arriveAt: "15:00" }, LATE_START_MAX).days[0];
  assert.deepEqual(arr, arr0); assert.equal(arr.summary.start, 900);
  // 꽉 찬 날은 그대로다
  const many = Array.from({ length: 12 }, (_, i) => mk("p" + i, i));
  assert.deepEqual(run(many, {}, LATE_START_MAX).days[0], run(many, {}).days[0]);
});
