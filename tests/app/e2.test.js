import { test } from "node:test";
import assert from "node:assert/strict";
import { profile, popularity, diversify, recommend, cityAlternatives, placeAlternatives, lodgingZones, reservationHint, pvTop10Of, PV_TOP_MIN_COUNT, BUNDLE_SHARE } from "../../app/src/engines/e2.js";

const CATS = [{ id: "museum", ko: "박물관·미술관" }, { id: "heritage", ko: "유적·기념물" }, { id: "cafe", ko: "카페·바" }, { id: "park", ko: "공원·정원" }];
const mk = (id, cat, sl, en, es, her = [], extra = {}) => ({ id, cat: [cat], her, lat: 40.41 + Math.random() * 0, lon: -3.7, pop: { sl, pv: { en, es }, en_share: en + es ? en / (en + es) : null }, ...extra });
const P = [
  mk("prado", "museum", 80, 14000, 8700, ["Q23712"], { lat: 40.4139, lon: -3.6922, price: { eur: 15, free: false } }),
  mk("reina", "museum", 60, 9000, 6000, ["Q23712"], { lat: 40.4080, lon: -3.6945, price: { eur: 12, free: false } }),
  mk("thyssen", "museum", 50, 7000, 5000, [], { lat: 40.4160, lon: -3.6949 }),
  mk("palacio", "heritage", 70, 12000, 9000, ["Q23712"], { lat: 40.4180, lon: -3.7143 }),
  mk("retiro", "park", 40, 6000, 7000, [], { lat: 40.4150, lon: -3.6840 }),
  mk("cafe1", "cafe", 0, 0, 0, [], { lat: 40.4200, lon: -3.7000, ver: false }),
  mk("ermita", "heritage", 0, 5, 300, [], { lat: 40.4300, lon: -3.7100 }),
];

test("profile: 선택 범주 1.0, 비선택 0.3, 미선택이면 전부 1.0", () => {
  const pr = profile({ tastes: ["museum"], budget: "mid" }, CATS);
  assert.equal(pr.weights.museum, 1.0); assert.equal(pr.weights.cafe, 0.3); assert.ok(pr.sentence.includes("박물관·미술관 중심"));
  assert.equal(profile({ tastes: [], budget: "low" }, CATS).weights.cafe, 1.0);
  // 하루 수용 수의 기본값은 6곳이다(D-098). 넘겨받으면 그 값을 쓴다
  const many = Array.from({ length: 20 }, (_, i) => mk("p" + i, "heritage", 50 - i, 500 - i * 10, 250));
  assert.equal(recommend(many, { days: 1 }).length, 6); assert.equal(recommend(many, { days: 2 }).length, 12); assert.equal(recommend(many, { days: 2, dayCapacity: 4 }).length, 8); // 추천 수 = 하루 수용 수 × 일수
  assert.equal(pr.dayCapacity, 6); assert.ok(pr.sentence.endsWith("하루 6곳 안팎")); assert.equal(profile({ tastes: [] }, CATS, 4).dayCapacity, 4); assert.ok(profile({ tastes: [] }, CATS, 4).sentence.endsWith("하루 4곳 안팎"));
});
test("popularity: 실제 크기의 로그 비율, 0~1, 큰 도시에서도 상위권이 동점이 아니다 (D-049)", () => {
  const pop = popularity(P);
  assert.equal(pop(P[0]), 1); assert.equal(pop(P[5]), 0); // 사이트링크와 조회수가 모두 가장 큰 곳이 1, 둘 다 0이면 0
  assert.ok(pop(P[3]) > pop(P[1]) && pop(P[1]) > pop(P[2]) && pop(P[2]) > pop(P[4]) && pop(P[4]) > pop(P[6]));
  // 예전 백분위 방식은 장소가 수천 곳이면 상위권이 같은 값이 됐다. 지금은 5,000곳 가운데 위 20곳의 점수가 모두 다르다
  const many = Array.from({ length: 5000 }, (_, i) => mk("m" + i, "heritage", 1 + (i % 200), 10 * (i + 1), 5 * (i + 1)));
  const top = many.map(popularity(many)).sort((a, b) => b - a).slice(0, 20);
  assert.equal(new Set(top).size, 20);
  assert.equal(popularity([])({ pop: {} }), 0);
});
test("diversify: 같은 첫 범주 3곳 뒤에는 다른 범주가 나올 때까지 미뤘다가 다시 끼운다", () => {
  const s = (id, cat) => ({ p: { id, cat: [cat] } });
  const L = [s("a1", "A"), s("a2", "A"), s("a3", "A"), s("a4", "A"), s("a5", "A"), s("b1", "B"), s("a6", "A"), s("c1", "C")];
  assert.deepEqual(diversify(L, 8).map((x) => x.p.id), ["a1", "a2", "a3", "b1", "a4", "a5", "a6", "c1"]);
  assert.deepEqual(diversify(L, 5).map((x) => x.p.id), ["a1", "a2", "a3", "b1", "a4"]);
  assert.deepEqual(diversify(L.slice(0, 5), 5).map((x) => x.p.id), ["a1", "a2", "a3", "a4", "a5"]); // 한 범주뿐이면 그대로 잇는다
});
test("recommend: 대표 명소와 취향 추천의 두 묶음, 수는 하루 수용 × 일수, 결정적 (D-049)", () => {
  const r1 = recommend(P, { tastes: ["museum"], dayCapacity: 4, days: 1 });
  assert.deepEqual(r1.map((x) => [x.p.id, x.bundle]), [["prado", "top"], ["palacio", "top"], ["reina", "taste"], ["thyssen", "taste"]]);
  assert.deepEqual(r1.map((x) => x.p.id), recommend(P, { tastes: ["museum"], dayCapacity: 4, days: 1 }).map((x) => x.p.id));
  assert.equal(r1[0].score, 1); assert.deepEqual(r1[0].reasons, ["대표 명소", "취향 일치"]); assert.deepEqual(r1[1].reasons, ["대표 명소", "유산 지정"]); assert.deepEqual(r1[2].reasons, ["취향 일치", "유산 지정"]);
  assert.ok(r1[0].landmark);
  assert.equal(recommend(P, { tastes: ["museum"], dayCapacity: 4, days: 2 }).length, P.length); // 후보보다 많이 추천하지 않는다(8곳 요청, 후보 7곳)
  assert.equal(recommend(P, { tastes: ["museum"], dayCapacity: 2, days: 3 }).length, 6); // 1.5배를 곱하지 않는다
  // 취향을 고르지 않으면 전부 대표 명소이고 인기 점수순이다
  const none = recommend(P, { tastes: [], dayCapacity: 4, days: 1 });
  assert.deepEqual(none.map((x) => [x.p.id, x.bundle]), [["prado", "top"], ["palacio", "top"], ["reina", "top"], ["thyssen", "top"]]);
});
test("recommend: 묶음의 몫은 추천 기준으로 정하고, 취향에 맞는 곳이 모자라면 인기순으로 채운다", () => {
  assert.deepEqual(BUNDLE_SHARE, { landmark: 0.75, balance: 0.5, other: 0.25 });
  const count = (balance) => recommend(P, { tastes: ["museum", "heritage"], balance, limit: 4 }).filter((x) => x.bundle === "top").length;
  assert.equal(count("landmark"), 3); assert.equal(count("balance"), 2); assert.equal(count("other"), 1);
  const r = recommend(P, { tastes: ["park"], balance: "other", limit: 4 }); // 공원은 한 곳뿐이라 나머지 두 자리는 대표 명소로 채운다
  assert.deepEqual(r.map((x) => [x.p.id, x.bundle]), [["prado", "top"], ["palacio", "top"], ["reina", "top"], ["retiro", "taste"]]);
  // 취향을 하나만 골라도 취향 묶음은 그 범주로 찬다(예전에는 연속 3곳 제한 때문에 3곳뿐이었다)
  const mus = Array.from({ length: 12 }, (_, i) => mk("mu" + i, "museum", 30 - i, 3000 - i * 100, 1000));
  const her = Array.from({ length: 12 }, (_, i) => mk("he" + i, "heritage", 90 - i, 9000 - i * 100, 3000));
  const rr = recommend([...mus, ...her], { tastes: ["museum"], limit: 12 });
  assert.equal(rr.filter((x) => x.bundle === "taste").length, 6); assert.ok(rr.filter((x) => x.bundle === "taste").every((x) => x.p.cat[0] === "museum"));
  assert.ok(rr.filter((x) => x.bundle === "top").every((x) => x.p.cat[0] === "heritage"));
});
test("cityAlternatives: 대표 명소 중심 세트와 취향 중심 세트는 묶음의 몫이 다르다", () => {
  const alt = cityAlternatives(P, { tastes: ["park", "cafe"], limit: 4 });
  assert.equal(alt.landmark[0].p.id, "prado"); assert.equal(alt.other[0].p.id, "prado");
  assert.equal(alt.landmark.filter((x) => x.bundle === "taste").length, 1); assert.equal(alt.other.filter((x) => x.bundle === "taste").length, 2); // 공원·카페는 두 곳뿐
});
test("placeAlternatives: 같은 범주 2km 안 인기 점수 상위 2", () => {
  const alts = placeAlternatives(P[0], P);
  assert.deepEqual(alts.map((a) => a.p.id), ["reina", "thyssen"]); assert.ok(alts[0].score > alts[1].score);
});
test("lodgingZones: 1.5km 안 숙박 수 상위 3, 없으면 도시 중심", () => {
  const city = { lat: 40.4168, lon: -3.7038, districts: [{ id: "d1", n: "Sol", kind: "quarter", lat: 40.417, lon: -3.703, lodging: 104 }, { id: "d2", n: "Letras", kind: "neighbourhood", lat: 40.414, lon: -3.698, lodging: 90 }, { id: "d3", n: "Far", kind: "suburb", lat: 40.47, lon: -3.60, lodging: 300 }] };
  const z = lodgingZones(city, [P[0], P[1], P[2]]);
  assert.deepEqual(z.zones.map((x) => x.id), ["d1", "d2"]); assert.equal(z.fallback, null);
  assert.ok(lodgingZones({ lat: 1, lon: 1, districts: [] }, []).fallback);
});
test("reservationHint: 유료 박물관+유산 → 권장, 고가 식당 → 권장, 그 외 불필요", () => {
  assert.equal(reservationHint(P[0]).level, "recommended");
  assert.equal(reservationHint({ cat: ["restaurant"], price: { tier: "고가", eur: 40 }, pop: {} }).level, "recommended");
  assert.equal(reservationHint(P[4]).level, "none");
  assert.equal(reservationHint({ cat: ["cafe"], pop: {}, osm_tags: { reservation: "required" } }).level, "required");
});
test("lodgingZones: 섬 여행지는 거리 제한 없이 숙박 많은 구역(D-030)", () => {
  const isl = { kind: "island", lat: 39.57, lon: 2.65, districts: [{ id: "d1", n: "Palma Centre", lat: 39.57, lon: 2.65, kind: "suburb", lodging: 40 }, { id: "d2", n: "Alcúdia", lat: 39.85, lon: 3.12, kind: "suburb", lodging: 90 }, { id: "d3", n: "Empty", lat: 39.6, lon: 2.7, kind: "suburb", lodging: 0 }] };
  const z = lodgingZones(isl, [{ lat: 39.57, lon: 2.65 }]);
  assert.deepEqual(z.zones.map((x) => x.id), ["d2", "d1"]); assert.ok(z.zones[0].reason.includes("km")); assert.equal(z.fallback, null);
  assert.deepEqual(lodgingZones({ ...isl, kind: undefined }, [{ lat: 39.57, lon: 2.65 }]).zones.map((x) => x.id), ["d1"]);
});

import { recommendForDestination, RECOMMEND_TIER2_CATS } from "../../app/src/engines/e2.js";
test("recommendForDestination: 1등급 전부와 2등급의 식당·카페·시장만 후보 (D-039)", () => {
  const mk = (id, tier, cat, sl) => ({ id, tier, cat: [cat], pop: { sl, pv: null, en_share: null }, lat: 40, lon: -3, her: [] });
  const places = [mk("a", 1, "museum", 30), mk("b", 2, "restaurant", 0), mk("c", 2, "shop", 0), mk("d", 2, "cafe", 0)];
  const ids = recommendForDestination(places, { tastes: ["museum", "restaurant", "cafe", "shop"], limit: 10 }).map((r) => r.p.id).sort();
  assert.deepEqual(ids, ["a", "b", "d"]); assert.ok(RECOMMEND_TIER2_CATS.includes("market"));
});

test("recommendForDestination: 2등급 카페·시장은 그 취향을 골랐을 때만 후보다 (D-125)", () => {
  // 고정 입력: 베니도름의 모양(2026-12-25 측정). 관심도가 있는 1등급 2곳, 관심도 0인 1등급 2곳(안내서에 실린 전망대와 시장), 2등급 술집·가게·식당
  const mk = (id, tier, cat, sl) => ({ id, tier, cat, pop: { sl, pv: null, en_share: null }, lat: 38.5, lon: -0.1, her: [] });
  const places = [mk("Q1", 1, ["beach"], 12), mk("Q2", 1, ["heritage"], 3), mk("wv:en:Benidorm:7", 1, ["nature"], 0), mk("wv:en:Benidorm:9", 1, ["market"], 0),
    mk("osm:n1", 2, ["cafe"], 0), mk("osm:n2", 2, ["market"], 0), mk("osm:n3", 2, ["cafe", "market"], 0), mk("osm:n4", 2, ["restaurant"], 0), mk("osm:n5", 2, ["park"], 0)];
  const ids = (tastes) => recommendForDestination(places, { tastes, limit: 30 }).map((r) => r.p.id);
  // 취향을 고르지 않으면 1등급만: 2등급 가게가 관심도 0인 1등급보다 ID 순으로 앞서 끼어들지 않는다. 목록은 후보 수만큼만 나온다
  assert.deepEqual(ids([]), ["Q1", "Q2", "wv:en:Benidorm:7", "wv:en:Benidorm:9"]);
  assert.deepEqual(ids(undefined), ids([])); assert.deepEqual(recommendForDestination(places).map((r) => r.p.id), ids([]).slice(0, 6));
  // 다른 취향을 골라도 2등급 카페·시장은 들지 않는다
  assert.deepEqual(ids(["heritage"]).filter((id) => id.startsWith("osm:")), []);
  // 카페를 고르면 2등급 카페(범주가 둘이면 하나만 맞아도)가, 시장을 고르면 2등급 시장이 후보다. 2등급 식당은 식당 취향일 때만(D-100), 그 밖의 2등급 범주는 늘 빠진다
  assert.deepEqual(ids(["cafe"]).filter((id) => id.startsWith("osm:")).sort(), ["osm:n1", "osm:n3"]);
  assert.deepEqual(ids(["market"]).filter((id) => id.startsWith("osm:")).sort(), ["osm:n2", "osm:n3"]);
  assert.deepEqual(ids(["cafe", "market", "restaurant", "park"]).filter((id) => id.startsWith("osm:")).sort(), ["osm:n1", "osm:n2", "osm:n3", "osm:n4"]);
  // 1등급은 범주와 상관없이 그대로 후보다(안내서에 실린 시장)
  assert.ok(ids([]).includes("wv:en:Benidorm:9"));
});

// --- 전체 일정 대안과 기본 일수(E2 4절 5·6항, D-051). 고정 입력은 2026-11-16 시험 계산(마드리드·세비야·그라나다·바르셀로나)의 모양을 축약한 것.
import { knownCount, shareOut, splitDays, defaultDays, daysToNights, shortestOrder, stopovers, tripAlternatives, KNOWN_TH, LONG_LEG_MIN, isZeroNights, dayTripBases, allotDays, stayDays } from "../../app/src/engines/e2.js";
test("knownCount: 인기 점수 0.5 이상인 곳, 취향을 주면 그 범주만", () => {
  assert.equal(KNOWN_TH, 0.5);
  assert.equal(knownCount(P), 5); // 카페(0)와 에르미타(조회수 조금)는 빠진다
  assert.equal(knownCount(P, ["museum"]), 3); assert.equal(knownCount(P, ["park", "cafe"]), 1); assert.equal(knownCount([]), 0);
});
test("shareOut/splitDays: 가장 큰 나머지 방식, 여행지마다 1일 보장, 합은 그대로", () => {
  assert.deepEqual(shareOut(["a", "b", "c"], { a: 5, b: 3, c: 2 }, 7), { a: 4, b: 2, c: 1 }); // 3.5·2.1·1.4 → 내림 3·2·1, 남은 1은 나머지가 가장 큰 a
  assert.deepEqual(shareOut(["a", "b"], {}, 3), { a: 2, b: 1 }); assert.deepEqual(shareOut(["a"], { a: 1 }, 0), { a: 0 });
  // 알려진 곳 수(마드리드 119, 세비야 42, 그라나다 21, 바르셀로나 99)로 9일을 나누면 3·2·1·3
  const ids = ["mad", "sev", "gra", "bcn"], known = { mad: 119, sev: 42, gra: 21, bcn: 99 };
  assert.deepEqual(splitDays(ids, known, 9), { mad: 3, sev: 2, gra: 1, bcn: 3 });
  assert.deepEqual(splitDays(ids, {}, 9), { mad: 3, sev: 2, gra: 2, bcn: 2 }); // 무게가 없으면 고르게
  assert.deepEqual(splitDays(ids, known, 4), { mad: 1, sev: 1, gra: 1, bcn: 1 }); assert.deepEqual(splitDays(ids, known, 2), { mad: 1, sev: 1, gra: 0, bcn: 0 });
  assert.deepEqual(splitDays([], known, 5), {});
});
test("defaultDays: 알려진 곳 수로 나누고, 고른 장소는 일수를 늘리기만 한다 (D-051, D-053)", () => {
  const order = ["mad", "sev", "gra", "bcn"], known = { mad: 119, sev: 42, gra: 21, bcn: 99 };
  // 수치는 하루 4곳으로 맞춘 고정 입력이다. 기본값(6곳, D-098)은 끝에서 따로 본다
  const d = (picked, extra = {}) => defaultDays({ order, totalDays: 10, known, picked, dayCapacity: 4, ...extra });
  // 아무것도 고르지 않았으면 알려진 곳 수에 비례
  assert.deepEqual(d({}).days, { mad: 4, sev: 2, gra: 1, bcn: 3 });
  // 고른 장소가 받은 일수에 들어가면 일수는 그대로다. 장소를 하나만 골라도 그 여행지의 일수가 줄지 않는다(예전 규칙은 마드리드가 1일이 됐다)
  assert.deepEqual(d({ mad: 1 }).days, { mad: 4, sev: 2, gra: 1, bcn: 3 }); assert.deepEqual(d({ mad: 5 }).days, { mad: 4, sev: 2, gra: 1, bcn: 3 });
  const r = d({ mad: 12, sev: 8, gra: 4 });
  assert.deepEqual(r.days, { mad: 4, sev: 2, gra: 1, bcn: 3 }); assert.equal(r.over, false); assert.deepEqual(r.need, { mad: 3, sev: 2, gra: 1, bcn: 0 });
  // 고른 장소가 받은 일수를 넘는 여행지만 늘리고, 늘린 만큼은 여유가 있는 여행지에서 줄인다: 하루씩, 받은 날에 견주어 알려진 곳이 가장 적은 여행지부터(D-155)
  assert.deepEqual(d({ gra: 9 }).days, { mad: 3, sev: 1, gra: 3, bcn: 3 });  // 그라나다 1 → 3일. 하루당 알려진 곳은 세비야 21(42 ÷ 2), 마드리드 29.75, 바르셀로나 33 → 세비야, 그다음 마드리드
  assert.deepEqual(d({ mad: 20 }).days, { mad: 5, sev: 1, gra: 1, bcn: 3 }); // 마드리드 4 → 5일. 세비야 21, 바르셀로나 33 → 세비야
  assert.deepEqual(d({ mad: 16, sev: 8 }).days, { mad: 4, sev: 2, gra: 1, bcn: 3 }); // 딱 맞으면 그대로
  // 줄이는 쪽은 자기가 고른 장소에 필요한 일수 밑으로 내려가지 않는다
  const k = d({ gra: 9, mad: 16 });
  assert.equal(k.days.mad, 4); assert.equal(k.days.gra, 3); assert.equal(k.days.sev + k.days.bcn, 3); assert.equal(k.over, false);
  // 여유를 다 모아도 모자라면 필요한 일수에 비례해 나누고 알린다
  const o = defaultDays({ order, totalDays: 6, known, picked: { mad: 20, sev: 12, gra: 4 }, dayCapacity: 4 });
  assert.equal(Object.values(o.days).reduce((a, b) => a + b, 0), 6); assert.equal(o.over, true); assert.ok(o.days.mad >= o.days.sev && o.days.bcn === 1);
  // 숙박 탭에서 직접 정한 일수는 그대로 두고 나머지만 나눈다
  const fx = d({}, { fixed: { bcn: 5 } });
  assert.equal(fx.days.bcn, 5); assert.deepEqual([fx.days.mad, fx.days.sev, fx.days.gra], [2, 2, 1]); // 남은 5일: 1일씩 주고 2일을 119:42:21로
  assert.deepEqual(defaultDays({ order: ["mad"], totalDays: 5, known }).days, { mad: 5 });
  for (const p of [{}, { mad: 1 }, { gra: 9 }, { mad: 20 }, { gra: 9, mad: 16 }]) assert.equal(Object.values(d(p).days).reduce((a, b) => a + b, 0), 10); // 합은 언제나 여행 일수
  // 기본값은 하루 6곳이다(D-098): 12곳은 2일, 8곳은 2일, 4곳은 1일. 그라나다 9곳은 3일이 아니라 2일이면 된다
  const d6 = (picked) => defaultDays({ order, totalDays: 10, known, picked });
  assert.deepEqual(d6({ mad: 12, sev: 8, gra: 4 }).need, { mad: 2, sev: 2, gra: 1, bcn: 0 });
  assert.deepEqual(d6({ gra: 9 }).days, { mad: 4, sev: 1, gra: 2, bcn: 3 }); assert.deepEqual(d6({ gra: 6 }).days, { mad: 4, sev: 2, gra: 1, bcn: 3 });
  assert.deepEqual(d6({ gra: 9 }), defaultDays({ order, totalDays: 10, known, picked: { gra: 9 }, dayCapacity: 6 }));
});
test("daysToNights: 숙박 일수는 마지막 여행지만 하루 적다", () => {
  assert.deepEqual(daysToNights(["a", "b", "c"], { a: 3, b: 2, c: 5 }), { a: 3, b: 2, c: 4 }); assert.deepEqual(daysToNights(["a"], { a: 1 }), { a: 0 });
});
// 도시 간 시간(분). 마드리드에서 세비야·그라나다는 남쪽, 바르셀로나는 동쪽
const LEGS = { "mad>sev": 158, "mad>gra": 200, "mad>bcn": 182, "sev>gra": 157, "sev>bcn": 330, "gra>bcn": 400 };
const legMin = (a, b) => LEGS[a + ">" + b] ?? LEGS[b + ">" + a];
test("shortestOrder: 첫 여행지는 그대로, 이동 합이 가장 작은 순서, 같으면 원래 순서", () => {
  assert.deepEqual(shortestOrder(["mad", "bcn", "gra", "sev"], legMin), ["mad", "bcn", "sev", "gra"]); // 182+330+157=669. 원래 순서는 182+400+157=739
  assert.deepEqual(shortestOrder(["mad", "gra", "sev", "bcn"], legMin), ["mad", "bcn", "sev", "gra"]); // 687 → 669
  assert.deepEqual(shortestOrder(["mad", "bcn", "sev", "gra"], legMin), ["mad", "bcn", "sev", "gra"]); // 이미 가장 짧으면 그대로
  assert.deepEqual(shortestOrder(["sev", "mad"], legMin), ["sev", "mad"]); assert.deepEqual(shortestOrder(["a"], legMin), ["a"]);
  // 여행지가 9곳 이상이면 근사 계산: 한 줄로 늘어선 곳을 뒤섞어 넣어도 줄 순서를 찾는다
  const line = (a, b) => Math.abs(Number(a.slice(1)) - Number(b.slice(1)));
  assert.deepEqual(shortestOrder(["p0", "p5", "p2", "p8", "p1", "p7", "p3", "p9", "p4", "p6"], line), ["p0", "p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8", "p9"]);
});
test("stopovers: 두 여행지를 잇는 길 가까이의 여행지를 참고 순위순으로, 섬이 끼면 없음", () => {
  const D = [{ id: "mad", lat: 40.42, lon: -3.70, dest: { rank: 2 } }, { id: "gra", lat: 37.18, lon: -3.60, dest: { rank: 6 } },
    { id: "tol", lat: 39.86, lon: -4.02, dest: { rank: 21 } }, { id: "jae", lat: 37.77, lon: -3.79, dest: { rank: 80 } }, { id: "ube", lat: 38.01, lon: -3.37, dest: { rank: 143 } },
    { id: "bcn", lat: 41.38, lon: 2.18, dest: { rank: 1 } }, { id: "near", lat: 40.45, lon: -3.69, dest: { rank: 3 } }, { id: "nodest", lat: 39.0, lon: -3.7 }, { id: "isl", kind: "island", lat: 39.57, lon: 2.65, dest: { rank: 4 } }];
  assert.deepEqual(stopovers(D[0], D[1], D).map((c) => c.id), ["tol", "jae", "ube"]); // 바르셀로나는 길에서 멀고, 마드리드 바로 옆과 목록 밖은 뺀다
  assert.deepEqual(stopovers(D[0], D[1], D, ["tol"]).map((c) => c.id), ["jae", "ube"]); // 이미 가는 여행지는 뺀다
  assert.deepEqual(stopovers(D[0], D[8], D), []); assert.deepEqual(stopovers(null, D[1], D), []);
});
test("tripAlternatives: 기준별 조합 네 가지 안, 기본안과 같은지, 긴 구간과 넘치는 고른 장소 (D-051)", () => {
  const order = ["mad", "bcn", "gra", "sev"], known = { mad: 119, sev: 42, gra: 21, bcn: 99 }, tasteKnown = { mad: 10, sev: 30, gra: 20, bcn: 5 };
  const leg = (a, b) => ({ mode: a === "bcn" || b === "bcn" ? "flight" : "train", min: legMin(a, b), estimate: a === "bcn" || b === "bcn" });
  const alts = tripAlternatives({ order, totalDays: 10, picked: { gra: 9 }, known, tasteKnown, tastes: ["religious"], leg, dayCapacity: 4 }); // 수치는 하루 4곳으로 맞춘 고정 입력
  assert.deepEqual(alts.map((a) => a.key), ["base", "move", "landmark", "taste"]); assert.equal(LONG_LEG_MIN, 240);
  const [base, move, land, taste] = alts;
  assert.deepEqual(base.order, order); assert.deepEqual(base.days, { gra: 3, mad: 3, bcn: 3, sev: 1 }); // 그라나다 9곳 → 3일. 내주는 곳은 하루당 알려진 곳이 적은 세비야(42 ÷ 2), 그다음 마드리드(119 ÷ 4). D-155 assert.equal(base.balance, "balance"); assert.equal(base.travelMin, 739);
  assert.deepEqual(move.order, ["mad", "bcn", "sev", "gra"]); assert.equal(move.travelMin, 669); assert.deepEqual(move.days, base.days); assert.equal(move.same, false);
  assert.deepEqual(move.nights, { mad: 3, bcn: 3, sev: 1, gra: 2 }); // 마지막 여행지만 하루 적다
  assert.equal(base.estimateLegs, 2); assert.deepEqual(base.longLegs.map((l) => [l.from, l.to, l.min]), [["bcn", "gra", 400]]); assert.deepEqual(move.longLegs.map((l) => l.to), ["sev"]);
  assert.deepEqual(land.days, { mad: 4, bcn: 3, sev: 2, gra: 1 }); assert.equal(land.balance, "landmark"); assert.deepEqual(land.overPicked, { gra: 5 }); // 그라나다 9곳을 골랐는데 1일(4곳)
  assert.deepEqual(taste.days, { mad: 2, bcn: 1, sev: 4, gra: 3 }); assert.equal(taste.balance, "other"); assert.deepEqual(taste.overPicked, {});
  // 취향을 고르지 않으면 취향안이 없다. 여행지가 한 곳이면 대안이 없다. 순서가 이미 가장 짧으면 이동 최소안은 기본안과 같다
  assert.deepEqual(tripAlternatives({ order, totalDays: 10, known, leg }).map((a) => a.key), ["base", "move", "landmark"]);
  assert.deepEqual(tripAlternatives({ order: ["mad"], totalDays: 5, known, leg }), []);
  assert.equal(tripAlternatives({ order: ["mad", "bcn", "sev", "gra"], totalDays: 10, known, leg })[1].same, true);
  // 기본값은 하루 6곳이다(D-098): 그라나다 9곳은 2일, 대표 명소안의 1일(6곳)에는 3곳이 넘친다
  const alts6 = tripAlternatives({ order, totalDays: 10, picked: { gra: 9 }, known, tasteKnown, tastes: ["religious"], leg });
  assert.deepEqual(alts6[0].days, { gra: 2, mad: 4, bcn: 3, sev: 1 }); assert.deepEqual(alts6[2].days, alts[2].days); assert.deepEqual(alts6[2].overPicked, { gra: 3 });
  // 넘침을 시간으로 잰다(D-150): 고른 곳에 필요한 일수(needDays, D-141)를 주면 그 안이 준 날보다 모자라는 날 수를 적고(overDays) 곳 수 기준(overPicked)은 비운다
  const altsT = tripAlternatives({ order, totalDays: 10, picked: { gra: 9 }, known, tasteKnown, tastes: ["religious"], leg, dayCapacity: 4, needDays: { gra: 2.2 } }); // 2.2일 → 3일이 필요하다
  assert.deepEqual(altsT.map((a) => [a.key, a.days.gra, a.overDays, a.overPicked]), [["base", 3, {}, {}], ["move", 3, {}, {}], ["landmark", 1, { gra: 2 }, {}], ["taste", 3, {}, {}]]);
  assert.ok(alts.every((a) => !("overDays" in a))); // 주지 않으면 전과 같다(곳 수 기준)
});

test("recommend: 추천 제외 표의 장소는 두 묶음 어디에도 없고 그 자리는 다음 순위가 채운다. 다른 장소의 점수는 그대로다 (D-090)", () => {
  const X = P.map((p) => (p.id === "palacio" ? { ...p, norec: { kind: "closed", note: "시험", basis: "자료" } } : p));
  const base = recommend(P, { tastes: [], dayCapacity: 4, days: 1 }), cut = recommend(X, { tastes: [], dayCapacity: 4, days: 1 });
  assert.deepEqual(base.map((x) => x.p.id), ["prado", "palacio", "reina", "thyssen"]);
  assert.deepEqual(cut.map((x) => x.p.id), ["prado", "reina", "thyssen", "retiro"]);
  const score = (rs) => Object.fromEntries(rs.map((x) => [x.p.id, x.score]));
  for (const id of ["prado", "reina", "thyssen"]) assert.equal(score(cut)[id], score(base)[id]);
  // 취향 묶음에서도 뺀다(취향이 유적이어도 제외 장소는 나오지 않는다)
  const taste = recommend(X, { tastes: ["heritage"], dayCapacity: 4, days: 1 });
  assert.ok(!taste.some((x) => x.p.id === "palacio")); assert.deepEqual(taste.filter((x) => x.bundle === "taste").map((x) => x.p.id), ["ermita"]);
  // 후보보다 많이 요청하면 제외 장소를 뺀 수만 나온다
  assert.equal(recommend(X, { tastes: [], dayCapacity: 4, days: 5 }).length, P.length - 1);
  // 도시 대안 세트와 여행지 추천도 같은 후보를 쓴다
  const alt = cityAlternatives(X, { tastes: ["heritage"], limit: 6 });
  assert.ok(![...alt.landmark, ...alt.other].some((x) => x.p.id === "palacio"));
  assert.ok(!recommendForDestination(X.map((p) => ({ ...p, tier: 1 })), { limit: 7 }).some((x) => x.p.id === "palacio"));
  // 가장 인기 있는 곳을 빼도 남은 곳의 점수가 올라가지 않는다(기준은 빼기 전의 후보)
  const noPrado = recommend(P.map((p) => (p.id === "prado" ? { ...p, norec: { kind: "gone", note: "시험", basis: "자료" } } : p)), { limit: 3 });
  assert.equal(noPrado[0].p.id, "palacio"); assert.equal(noPrado[0].score, score(base).palacio); assert.ok(noPrado[0].score < 1);
});
test("placeAlternatives: 추천 제외 표의 장소는 대체 후보로 내지 않는다. 제외 장소의 대안은 낸다 (D-090)", () => {
  const X = P.map((p) => (p.id === "reina" ? { ...p, norec: { kind: "not_sight", note: "시험", basis: "추정" } } : p));
  assert.deepEqual(placeAlternatives(X[0], X).map((a) => a.p.id), ["thyssen"]); // 프라도의 대안에서 레이나가 빠진다
  assert.deepEqual(placeAlternatives(X[1], X).map((a) => a.p.id), ["prado", "thyssen"]); // 제외 장소를 펼치면 갈 수 있는 대안이 나온다
  assert.equal(placeAlternatives(X[0], X)[0].score, placeAlternatives(P[0], P)[1].score); // 점수는 그대로
});

test("recommend: 식당은 식당 취향을 골랐을 때만 추천한다. 범주가 섞인 곳도 식당으로 본다 (D-100)", () => {
  // 인기 점수가 가장 높은 식당과, 유적이면서 식당인 곳을 더한다. 식당이 아닌 일곱 곳은 그대로다
  const botin = mk("botin", "restaurant", 90, 16000, 9000, [], { lat: 40.4142, lon: -3.7080 }), mixed = { ...mk("colon", "heritage", 85, 15000, 8000, [], { lat: 40.4250, lon: -3.6900 }), cat: ["heritage", "restaurant"] };
  const all = [...P, botin, mixed]; const ids = (r) => r.map((x) => x.p.id);
  // 취향을 고르지 않았거나 식당이 아닌 취향만 골랐으면 식당은 두 묶음 어디에도 없고, 그 자리는 다음 순위가 채운다
  const none = recommend(all, { days: 2 }); assert.ok(!ids(none).includes("botin") && !ids(none).includes("colon")); assert.deepEqual(ids(none).sort(), P.map((p) => p.id).sort());
  const mus = recommend(all, { tastes: ["museum"], days: 2 }); assert.ok(!ids(mus).includes("botin") && !ids(mus).includes("colon"));
  assert.ok(recommend(all, { limit: 3 }).every((x) => !x.p.cat.includes("restaurant"))); // 점수가 가장 높은 두 곳이 식당이어도 위 3곳에 들지 않는다
  // 식당 취향을 고르면 대표 명소 묶음과 취향 추천 묶음에 모두 들 수 있다
  const eat = recommend(all, { tastes: ["restaurant"], days: 2 }); assert.ok(ids(eat).includes("botin") && ids(eat).includes("colon")); assert.equal(eat.length, 9);
  assert.ok(eat.find((x) => x.p.id === "botin").match);
  // 식당을 빼도 다른 장소의 점수는 달라지지 않는다(인기 점수의 기준은 빼기 전의 후보)
  const sc = (r) => Object.fromEntries(r.map((x) => [x.p.id, x.score])); const a = sc(none), b = sc(eat); for (const id of Object.keys(a)) assert.equal(a[id], b[id], id);
  assert.deepEqual(recommend(all, { days: 2 }), none); // 결정적
});

import { readyForTaste } from "../../app/src/engines/e2.js";
test("recommend: 취향 추천은 한국어 이름·설명이 있고 검증된 곳을 먼저 채우고, 모자랄 때만 나머지를 채운다. 점수와 대표 명소는 그대로다 (D-105)", () => {
  // 고정 입력: 유적 2곳(대표 명소 자리)과 식당 6곳. 식당 가운데 인기 점수가 높은 둘은 한국어 이름이나 설명이 없고, 인기 점수가 0인 2등급 둘은 검증되지 않았다
  const ko = (name, line) => ({ n: { local: name, ...(line === null ? {} : { ko: name + "(한)" }) }, ...(line ? { line } : {}) });
  const PL = [
    { ...mk("h1", "heritage", 90, 9000, 9000), ...ko("H1", "유적 하나") },
    { ...mk("h2", "heritage", 80, 8000, 8000), ...ko("H2", "유적 둘") },
    { ...mk("r-pop-noko", "restaurant", 30, 3000, 3000), n: { local: "Sin Nombre" }, line: "한 줄은 있지만 한국어 이름이 없다" },
    { ...mk("r-pop-noline", "restaurant", 25, 2500, 2500), n: { local: "Sin Texto", ko: "신 텍스토" } },
    { ...mk("r-ready-a", "restaurant", 5, 50, 50), ...ko("Bodeguita", "타파스 집") },
    { ...mk("r-ready-b", "restaurant", 0, 0, 0), ...ko("Habanita", "쿠바 음식점") },
    { ...mk("r-ready-wd", "restaurant", 0, 0, 0), n: { local: "Casa", ko: "카사" }, desc: [{ src: "wikidata", lang: "ko", text: "세비야의 식당" }] },
    { ...mk("osm:1", "restaurant", 0, 0, 0), ...ko("Chain", "설명"), tier: 2, ver: false },
    { ...mk("osm:2", "restaurant", 0, 0, 0), n: { local: "Vips" }, tier: 2, ver: false },
    { ...mk("r-en", "restaurant", 0, 0, 0), n: { local: "Only English", ko: "온리" }, desc: [{ src: "wikidata", lang: "en", text: "restaurant" }] },
  ];
  // 준비된 곳의 판정: 한국어 이름, 한국어 설명(한 줄 설명 또는 Wikidata 한국어 설명), 검증의 세 가지가 모두 있어야 한다
  assert.deepEqual(PL.filter(readyForTaste).map((p) => p.id), ["h1", "h2", "r-ready-a", "r-ready-b", "r-ready-wd"]);
  assert.equal(readyForTaste(null), false);
  // 하루 6곳 × 1일, 균형: 대표 명소 3자리(인기순), 취향 추천 3자리(준비된 식당 3곳이 인기 점수가 더 높은 식당보다 먼저)
  const r = recommend(PL, { tastes: ["restaurant"], balance: "balance", dayCapacity: 6, days: 1 });
  assert.deepEqual(r.filter((x) => x.bundle === "top").map((x) => x.p.id), ["h1", "h2", "r-pop-noko"]);
  assert.deepEqual(r.filter((x) => x.bundle === "taste").map((x) => x.p.id), ["r-ready-a", "r-ready-b", "r-ready-wd"]);
  // 취향 중심(대표 명소 2자리, 취향 추천 4자리): 준비된 3곳을 다 쓴 뒤 남는 한 자리는 나머지 가운데 인기 점수가 가장 높은 곳
  const r1 = recommend(PL, { tastes: ["restaurant"], balance: "other", dayCapacity: 6, days: 1 });
  assert.deepEqual(r1.filter((x) => x.bundle === "top").map((x) => x.p.id), ["h1", "h2"]);
  assert.deepEqual(r1.filter((x) => x.bundle === "taste").map((x) => x.p.id), ["r-ready-a", "r-ready-b", "r-ready-wd", "r-pop-noko"]);
  // 자리가 더 많으면(2일, 대표 명소 3자리와 취향 추천 7자리) 준비된 곳 뒤에 나머지가 인기 점수순, 같은 점수는 ID 순으로 온다
  const r2 = recommend(PL, { tastes: ["restaurant"], balance: "other", dayCapacity: 6, days: 2 });
  assert.deepEqual(r2.filter((x) => x.bundle === "top").map((x) => x.p.id), ["h1", "h2", "r-pop-noko"]);
  assert.deepEqual(r2.filter((x) => x.bundle === "taste").map((x) => x.p.id), ["r-ready-a", "r-ready-b", "r-ready-wd", "r-pop-noline", "osm:1", "osm:2", "r-en"]);
  // 점수는 순서 규칙과 무관하다(준비된 곳이라고 점수가 오르지 않는다)
  const by = new Map(r2.map((x) => [x.p.id, x.score]));
  assert.equal(by.get("r-ready-b"), 0);
  assert.ok(by.get("r-pop-noline") > by.get("r-ready-b"));
  // 취향을 고르지 않으면 취향 추천 묶음이 없어 순서 규칙도 쓰이지 않는다
  assert.ok(recommend(PL, { tastes: [], dayCapacity: 6, days: 1 }).every((x) => x.bundle === "top"));
});

test("pvTop10Of·reservationHint: 조회수 상위 10% 경계값을 넘기면 유산 지정이 없는 유료 박물관도 예약 권장이 된다(D-112)", () => {
  const pv = (en, es = 0) => ({ pop: { pv: { en, es } } });
  // 조회수가 있는 곳이 10곳 미만이면 0(조건을 쓰지 않는다). 조회수가 없는 곳은 세지 않는다
  assert.equal(PV_TOP_MIN_COUNT, 10);
  assert.equal(pvTop10Of([]), 0); assert.equal(pvTop10Of(Array.from({ length: 9 }, (_, i) => pv(100 + i))), 0);
  assert.equal(pvTop10Of([...Array.from({ length: 9 }, (_, i) => pv(100 + i)), pv(0), { pop: {} }, {}]), 0);
  // 10곳: 1곳(가장 높은 값). 25곳: 2곳(두 번째 값). 영어와 스페인어 조회수를 더한다
  assert.equal(pvTop10Of(Array.from({ length: 10 }, (_, i) => pv(100 * (i + 1)))), 1000);
  assert.equal(pvTop10Of(Array.from({ length: 25 }, (_, i) => pv(10 * (i + 1), 5))), 245);
  // 유료 박물관, 유산 지정 없음: 경계값이 없으면 불필요(추정), 경계값 이상이면 예약 권장. 무료이거나 범주가 다르면 해당 없음
  const mus = { cat: ["museum"], price: { eur: 13 }, pop: { pv: { en: 5000, es: 1613 } } };
  assert.equal(reservationHint(mus).level, "none"); assert.equal(reservationHint(mus, { pvTop10: 0 }).level, "none");
  assert.equal(reservationHint(mus, { pvTop10: 6613 }).level, "recommended"); assert.equal(reservationHint(mus, { pvTop10: 6614 }).level, "none");
  assert.equal(reservationHint({ ...mus, price: { free: true } }, { pvTop10: 100 }).level, "none");
  assert.equal(reservationHint({ ...mus, cat: ["park"] }, { pvTop10: 100 }).level, "none");
});

import { PACE_CAPACITY, PACE_NEW, PACE_LEGACY, paceOf, dayCapacityOf, recCounts } from "../../app/src/engines/e2.js";
test("여행 강도(D-116): 여유 4·보통 5·빡빡 6곳. 값이 없는 여행은 지금까지의 6곳", () => {
  assert.deepEqual(PACE_CAPACITY, { relaxed: 4, normal: 5, packed: 6 }); assert.equal(PACE_NEW, "normal"); assert.equal(PACE_LEGACY, "packed");
  assert.equal(paceOf({ pace: "relaxed" }), "relaxed"); assert.equal(paceOf({ pace: "normal" }), "normal"); assert.equal(paceOf({}), "packed"); assert.equal(paceOf(null), "packed"); assert.equal(paceOf({ pace: "x" }), "packed");
  assert.deepEqual([{ pace: "relaxed" }, { pace: "normal" }, { pace: "packed" }, {}].map(dayCapacityOf), [4, 5, 6, 6]);
  assert.equal(profile({ tastes: [], budget: "mid", pace: "normal" }, [], dayCapacityOf({ pace: "normal" })).dayCapacity, 5);
});

test("여행지별 추천 수(D-116): 날마다 쓸 수 있는 시간의 비율을 더해 하루 수용 수를 곱한다", () => {
  const full = 780; // 09:00~22:00
  // 온종일 쓰는 날만 있으면 하루 수용 수 × 일수
  assert.deepEqual(recCounts([{ cityId: "a", usable: 780 }, { cityId: "a", usable: 780 }, { cityId: "b", usable: 780 }], { dayCapacity: 6, full }), { a: 12, b: 6 });
  assert.deepEqual(recCounts([{ cityId: "a", usable: 780 }, { cityId: "a", usable: 780 }], { dayCapacity: 5, full }), { a: 10 });
  // 이동일(기차 3시간 2분 + 여유 1시간 = 242분을 뺀 538분): 5 × (1 + 538/780) = 8.45 → 8곳
  assert.deepEqual(recCounts([{ cityId: "a", usable: 538 }, { cityId: "a", usable: 780 }], { dayCapacity: 5, full }), { a: 8 });
  // 도착일(15:00부터 420분)과 출발일(13:00까지 240분): 6 × (420 + 780 + 240) / 780 = 11.08 → 11곳
  assert.deepEqual(recCounts([{ cityId: "a", usable: 420 }, { cityId: "a", usable: 780 }, { cityId: "a", usable: 240 }], { dayCapacity: 6, full }), { a: 11 });
  // 쓸 수 있는 시간이 없는 여행지도 1곳은 추천한다. 시간이 하루보다 길거나 음수면 0~1로 자른다. 시간을 모르면 온종일로 센다
  assert.deepEqual(recCounts([{ cityId: "a", usable: 0 }, { cityId: "b", usable: 9999 }, { cityId: "c", usable: -30 }, { cityId: "d" }], { dayCapacity: 4, full }), { a: 1, b: 4, c: 1, d: 4 });
  assert.deepEqual(recCounts([], { dayCapacity: 5, full }), {}); assert.deepEqual(recCounts([{ usable: 780 }, null], { dayCapacity: 5, full }), {});
  // 반올림: 5 × 0.5 = 2.5 → 3곳
  assert.deepEqual(recCounts([{ cityId: "a", usable: 390 }], { dayCapacity: 5, full }), { a: 3 });
});

// ── 종류로 빼는 곳과 큰 장소 안의 곳(4절 4항, D-117·D-118). 고정 입력: tests/app/fixtures/rec_kinds.json(1등급 자료에서 뽑은 15곳) ──
import { readFileSync as readFixture } from "node:fs";
import { REC_SKIP_KIND, recSkip } from "../../app/src/engines/e2.js";
import { stayKind as kindOf } from "../../app/src/engines/e4.js";
import { applyGroup as attachGroup, applyKeep as attachKeep } from "../../app/src/data/places.js";
const RK = JSON.parse(readFixture(new URL("./fixtures/rec_kinds.json", import.meta.url), "utf8")).places;
const rk = (id) => RK.find((p) => p.id === id);
const GROUP_FILE = { format: "trip01-group", version: 1, items: { Q525811: "Q47476", Q3361204: "Q47476", Q2046808: "Q47476" } };

test("종류로 빼는 곳: 기차역·묘지는 언제나, 경기장은 체험·공연 취향이 없을 때 (D-117)", () => {
  assert.deepEqual(REC_SKIP_KIND, { station: true, cemetery: true, stadium: "activity" });
  // 종류: 축구장(범주가 유적이어도), 실내 경기장, 경륜장은 경기장. 투우장과 극장은 경기장이 아니다
  assert.deepEqual(["Q164027", "Q159848", "Q630630", "Q2238280"].map((id) => kindOf(rk(id))), ["stadium", "stadium", "stadium", "stadium"]);
  assert.deepEqual(["Q1102684", "Q801520", "Q126453", "Q526528", "Q211250"].map((id) => kindOf(rk(id))), ["station", "station", "cemetery", "bullring", "theatre"]);
  for (const id of ["Q1102684", "Q801520", "Q126453"]) { assert.equal(recSkip(rk(id), []), true); assert.equal(recSkip(rk(id), ["activity", "heritage"]), true); }
  for (const id of ["Q164027", "Q159848", "Q630630", "Q2238280"]) { assert.equal(recSkip(rk(id), []), true); assert.equal(recSkip(rk(id), ["heritage"]), true); assert.equal(recSkip(rk(id), ["activity"]), false); assert.equal(recSkip(rk(id), new Set(["activity"])), false); }
  for (const id of ["Q526528", "Q211250", "Q160112", "Q47476"]) assert.equal(recSkip(rk(id), []), false);
  assert.equal(recSkip({ id: "x", cat: ["museum"], n: { es: "Museo del Estadio" } }, []), false); // 박물관 범주는 종류를 가르지 않는다
});

test("추천 유지 표의 장소는 종류로 빼지 않는다: 볼거리로 알려진 기차역이 추천에 돌아온다 (D-120)", () => {
  const kept = attachKeep(RK, { format: "trip01-keep", version: 1, items: ["Q1102684"] }), get = (id) => kept.find((p) => p.id === id);
  assert.equal(recSkip(get("Q1102684"), []), false); assert.equal(recSkip(get("Q1102684"), new Set(["heritage"])), false);
  assert.equal(recSkip(get("Q801520"), []), true); assert.equal(recSkip(get("Q126453"), []), true); // 표에 없는 기차역과 묘지는 그대로 빠진다
  assert.equal(recSkip({ ...rk("Q159848"), reckeep: true }, []), false); // 표에 적으면 경기장도 취향과 상관없이 남는다
  const ids = recommend(kept, { tastes: [], limit: 20 }).map((r) => r.p.id), base = recommend(RK, { tastes: [], limit: 20 }).map((r) => r.p.id);
  assert.ok(ids.includes("Q1102684") && !base.includes("Q1102684")); assert.equal(ids.length, base.length + 1);
  assert.deepEqual(ids.filter((id) => id !== "Q1102684"), base); // 다른 곳의 순서는 그대로
});

test("recommend: 기차역·묘지·경기장을 후보에서 빼고 다음 순위가 채운다. 체험·공연을 고르면 경기장이 돌아온다 (D-117)", () => {
  const ids = (opts) => recommend(RK, { limit: 20, ...opts }).map((r) => r.p.id);
  const none = ids({ tastes: [] });
  for (const id of ["Q164027", "Q159848", "Q630630", "Q2238280", "Q1102684", "Q801520", "Q126453"]) assert.ok(!none.includes(id), id);
  assert.equal(none.length, 8); // 15곳 가운데 경기장 4, 기차역 2, 묘지 1이 빠진다
  assert.ok(none.includes("Q526528") && none.includes("Q211250")); // 투우장과 극장은 그대로
  const her = ids({ tastes: ["heritage"] }); // 범주가 유적인 캄프 누와 기차역도 유적 취향으로 돌아오지 않는다
  assert.ok(!her.includes("Q159848") && !her.includes("Q1102684") && !her.includes("Q126453"));
  const act = ids({ tastes: ["activity"] });
  for (const id of ["Q164027", "Q159848", "Q630630", "Q2238280"]) assert.ok(act.includes(id), id);
  for (const id of ["Q1102684", "Q801520", "Q126453"]) assert.ok(!act.includes(id), id);
  // 수를 정해 두면 빠진 자리를 다음 순위가 채운다(인기 점수는 빼기 전의 후보로 구한다)
  const top3 = recommend(RK, { tastes: [], limit: 3 });
  assert.deepEqual(top3.map((r) => r.p.id), ["Q47476", "Q160112", "Q525811"]);
  assert.ok(top3[0].score < 1); // 기준은 빠진 캄프 누의 인기 점수다
});

test("recommend: 한 덩어리 표의 안쪽 장소는 큰 장소가 후보에 있을 때 뺀다 (D-118)", () => {
  const G = attachGroup(RK, GROUP_FILE);
  const ids = (list, opts = {}) => recommend(list, { tastes: [], limit: 20, ...opts }).map((r) => r.p.id);
  const all = ids(G);
  assert.ok(all.includes("Q47476") && all.includes("Q576339")); // 큰 장소와, 표에 없는 가까운 곳(알바이신)은 그대로
  for (const id of ["Q525811", "Q3361204", "Q2046808"]) assert.ok(!all.includes(id), id);
  assert.equal(all.length, 5);
  assert.ok(!ids(G, { tastes: ["heritage"] }).includes("Q525811")); // 취향을 골라도 돌아오지 않는다
  // 큰 장소가 후보에 없으면(다른 여행지의 목록 등) 안쪽 장소를 빼지 않는다
  assert.ok(ids(G.filter((p) => p.id !== "Q47476")).includes("Q525811"));
  // 표를 붙이지 않았으면 지금까지와 같다
  assert.ok(ids(RK).includes("Q525811"));
});

test("placeAlternatives: 큰 장소 안의 곳과 종류로 빼는 곳은 대안으로 내지 않는다 (D-117, D-118)", () => {
  const G = attachGroup(RK, GROUP_FILE), alhambra = G.find((p) => p.id === "Q47476");
  assert.deepEqual(placeAlternatives(alhambra, G).map((a) => a.p.id), ["Q576339"]); // 헤네랄리페·나사리 궁전·카를로스 5세 궁전은 안쪽 장소
  assert.deepEqual(placeAlternatives(rk("Q47476"), RK).map((a) => a.p.id), ["Q525811", "Q576339"]); // 표가 없으면 그대로
  const near = (o) => ({ ...o, lat: 41.36, lon: 2.15 });
  const list = [near(rk("Q211250")), near(rk("Q630630")), near(rk("Q126453")), near(rk("Q1102684"))];
  assert.deepEqual(placeAlternatives(list[0], list).map((a) => a.p.id), ["Q630630"]); // 범주에 체험·공연이 있는 곳의 대안에는 경기장이 나온다. 묘지·기차역은 아니다
  assert.deepEqual(placeAlternatives(list[2], list).map((a) => a.p.id), ["Q211250"]); // 유적 범주인 곳의 대안에 경기장·기차역은 없다
});

import { lodgingOnly } from "../../app/src/engines/e2.js";
test("recommend: 범주가 숙박뿐인 곳은 숙박 취향을 골랐을 때만 추천한다. 숙박과 다른 범주를 함께 가진 곳은 그대로다 (D-122)", () => {
  // 인기 점수가 가장 높은 호텔(숙박만)과, 유적이면서 숙박인 곳(파라도르)을 더한다. 나머지 일곱 곳은 그대로다
  const hotel = mk("hotel", "lodging", 90, 16000, 9000, [], { lat: 40.4142, lon: -3.7080 }), parador = { ...mk("parador", "heritage", 85, 15000, 8000, [], { lat: 40.4250, lon: -3.6900 }), cat: ["lodging", "heritage"] };
  const all = [...P, hotel, parador]; const ids = (r) => r.map((x) => x.p.id);
  assert.deepEqual([lodgingOnly(hotel), lodgingOnly(parador), lodgingOnly(P[0]), lodgingOnly({ cat: [] }), lodgingOnly(null)], [true, false, false, false, false]);
  // 취향을 고르지 않았거나 숙박이 아닌 취향만 골랐으면 호텔은 어디에도 없고 그 자리는 다음 순위가 채운다. 파라도르는 남는다
  const none = recommend(all, { days: 2 }); assert.ok(!ids(none).includes("hotel") && ids(none).includes("parador")); assert.equal(none.length, 8);
  assert.equal(ids(recommend(all, { limit: 1 }))[0], "parador"); // 점수가 가장 높은 곳이 호텔이어도 첫 자리에 오지 않는다
  assert.ok(!ids(recommend(all, { tastes: ["museum"], days: 2 })).includes("hotel"));
  // 숙박 취향을 고르면 추천에 든다
  const stay = recommend(all, { tastes: ["lodging"], days: 2 }); assert.ok(ids(stay).includes("hotel")); assert.equal(stay.length, 9); assert.ok(stay.find((x) => x.p.id === "hotel").match);
  // 호텔을 빼도 다른 장소의 점수는 달라지지 않는다(인기 점수의 기준은 빼기 전의 후보)
  const sc = (r) => Object.fromEntries(r.map((x) => [x.p.id, x.score])); const a = sc(none), b = sc(stay); for (const id of Object.keys(a)) assert.equal(a[id], b[id], id);
  assert.deepEqual(recommend(all, { days: 2 }), none); // 결정적
});

// ── 근교 당일치기(4절 6항, D-131) ──
test("dayTripBases: 박 수를 0으로 정한 여행지는 앞의 가장 가까운 묵는 여행지에 딸린다", () => {
  assert.equal(isZeroNights(0), true); assert.equal(isZeroNights("0"), true);
  for (const v of [null, undefined, "", 1, "2"]) assert.equal(isZeroNights(v), false, String(v));
  const L = (o) => Object.fromEntries(Object.entries(o).map(([id, n]) => [id, { nights: n }]));
  // 마드리드 4박, 세고비아·톨레도 당일 → 둘 다 마드리드에서 다녀온다
  assert.deepEqual(dayTripBases(["mad", "seg", "tol"], L({ mad: 4, seg: 0, tol: 0 })), { seg: "mad", tol: "mad" });
  // 본거지는 여행 순서에서 앞의 묵는 여행지다. 박 수를 정하지 않은 곳은 묵는 여행지다
  assert.deepEqual(dayTripBases(["mad", "seg", "sev", "cad"], L({ seg: 0, cad: 0 })), { seg: "mad", cad: "sev" });
  // 맨 앞이 당일이면 뒤의 첫 묵는 여행지에 딸린다
  assert.deepEqual(dayTripBases(["tol", "mad", "seg"], L({ tol: 0, seg: 0 })), { tol: "mad", seg: "mad" });
  // 묵는 여행지가 하나도 없으면 당일치기가 없다(전처럼 여행지마다 하루). 숙박 정보가 없어도 같다
  assert.deepEqual(dayTripBases(["a", "b"], L({ a: 0, b: 0 })), {}); assert.deepEqual(dayTripBases(["a", "b"], {}), {}); assert.deepEqual(dayTripBases([], {}), {});
});
test("allotDays: 묵는 여행지에 박 수대로 날을 주고, 당일치기는 본거지의 날 가운데 첫날과 여행 마지막 날을 뺀 뒤쪽 날에 둔다", () => {
  const ids = (a) => a.map((d) => (d.base ? `${d.cityId}<${d.base}` : d.cityId));
  // 사례: 5일, 마드리드 4박 + 세고비아·톨레도 당일 → 마드리드, 마드리드, 세고비아, 톨레도, 마드리드
  assert.deepEqual(ids(allotDays(["mad", "seg", "tol"], 5, () => 4, { seg: "mad", tol: "mad" })), ["mad", "mad", "seg<mad", "tol<mad", "mad"]);
  // 본거지가 마지막 묵는 여행지가 아니면 그 구간의 끝 날에 둔다(다음 날 아침 본거지에서 떠난다)
  const n1 = { mad: 3, sev: 2 };
  assert.deepEqual(ids(allotDays(["mad", "seg", "sev"], 6, (id) => n1[id], { seg: "mad" })), ["mad", "mad", "seg<mad", "sev", "sev", "sev"]);
  // 본거지의 날이 모자라면 넘치는 당일치기는 날짜를 받지 못한다(앞의 것부터 둔다)
  assert.deepEqual(ids(allotDays(["mad", "seg", "tol"], 3, () => 2, { seg: "mad", tol: "mad" })), ["mad", "seg<mad", "mad"]);
  assert.deepEqual(ids(allotDays(["mad", "seg"], 2, () => 1, { seg: "mad" })), ["mad", "mad"]); // 첫날과 마지막 날뿐이면 자리가 없다
  // 당일치기가 없으면 전의 날짜 배분과 같다(박 수만큼, 남는 날은 마지막 여행지)
  const n2 = { a: 2, b: 1, c: 3 };
  assert.deepEqual(ids(allotDays(["a", "b", "c"], 7, (id) => n2[id])), ["a", "a", "b", "c", "c", "c", "c"]);
  assert.deepEqual(ids(allotDays(["a", "b"], 3, () => 0)), ["a", "b", "b"]); // 묵는 여행지가 없는 여행(전과 같음): 0박에도 하루
  assert.deepEqual(allotDays([], 3), []); assert.deepEqual(allotDays(["a"], 0), []);
});
test("defaultDays: 최소 일수(min)는 본거지에 당일치기 날을 보장한다", () => {
  const known = { mad: 119, sev: 42 };
  assert.deepEqual(defaultDays({ order: ["mad", "sev"], totalDays: 5, known }).days, { mad: 3, sev: 2 });
  // 세비야에서 당일치기 둘(자기 날 1 + 당일치기 2 + 마지막 묵는 곳 1)
  assert.deepEqual(defaultDays({ order: ["mad", "sev"], totalDays: 5, known, min: { sev: 4 } }).days, { mad: 1, sev: 4 });
  assert.deepEqual(defaultDays({ order: ["mad", "sev"], totalDays: 5, known, min: {} }), defaultDays({ order: ["mad", "sev"], totalDays: 5, known }));
  assert.deepEqual(defaultDays({ order: ["mad", "sev"], totalDays: 5, known, min: { sev: 9 } }).days, { mad: 1, sev: 4 }); // 기간보다 큰 최소 일수: 다른 여행지에 1일씩 남기고 채운다
});
test("stayDays: 당일치기 하루는 기간에서 먼저 떼어 본거지에 주고, 남은 날을 묵는 여행지에 나눈다", () => {
  const order = ["sev", "cor", "gra", "mal"], known = { sev: 42, cor: 20, gra: 21, mal: 30, marb: 5 };
  // 당일치기가 없으면 defaultDays와 같다
  assert.deepEqual(stayDays({ order, totalDays: 8, known }), defaultDays({ order, totalDays: 8, known }));
  assert.deepEqual(stayDays({ order, totalDays: 8, known, tripCount: { mal: 0 } }), defaultDays({ order, totalDays: 8, known }));
  // 말라가에서 당일치기 하나: 7일을 네 곳에 나눈 값에 말라가만 하루를 더한다(다른 여행지의 몫은 7일 여행 때와 같다)
  const d7 = defaultDays({ order, totalDays: 7, known, min: { mal: 2 } }).days, d8 = stayDays({ order, totalDays: 8, known, tripCount: { mal: 1 } }).days;
  assert.deepEqual(d8, { ...d7, mal: d7.mal + 1 }); assert.equal(Object.values(d8).reduce((a, b) => a + b, 0), 8); assert.ok(d7.mal >= 2); // 마지막 묵는 곳은 자기 날 2일 이상
  // 한 곳에 묵으면서 둘을 다녀오는 5일: 5일 모두 그곳의 날이다
  assert.deepEqual(stayDays({ order: ["mad"], totalDays: 5, known: { mad: 119 }, tripCount: { mad: 2 } }).days, { mad: 5 });
  // 일수를 정한 본거지는 정한 일수 안에서 다녀온다(날을 더 받지 않는다)
  assert.deepEqual(stayDays({ order: ["mad", "sev"], totalDays: 6, known: { mad: 119, sev: 42 }, fixed: { mad: 4 }, tripCount: { mad: 2 } }).days, { mad: 4, sev: 2 });
  // 본거지가 마지막이 아니면 자기 날은 1일이어도 된다
  assert.deepEqual(stayDays({ order: ["a", "b"], totalDays: 3, known: { a: 1, b: 1 }, tripCount: { a: 1 } }).days, { a: 2, b: 1 });
});
test("tripAlternatives: 당일치기 여행지는 순서를 바꿀 때 본거지를 따라가고 일수·박 수는 0이다", () => {
  const leg = (a, b) => ({ mode: "train", min: legMin(a, b) ?? 30, estimate: false });
  const order = ["mad", "tol", "bcn", "gra", "sev"], known = { mad: 119, sev: 42, gra: 21, bcn: 99, tol: 30 };
  const alts = tripAlternatives({ order, totalDays: 10, known, leg, dayTrips: { tol: "mad" } });
  const [base, move] = alts;
  assert.deepEqual(base.order, order); assert.equal(base.days.tol, 0); assert.equal(base.nights.tol, 0); assert.deepEqual(base.dayTrips, { tol: "mad" });
  assert.equal(Object.values(base.days).reduce((a, b) => a + b, 0), 10); // 당일치기 날은 본거지의 일수에 들어 있다
  assert.deepEqual(move.order, ["mad", "tol", "bcn", "sev", "gra"]); // 묵는 여행지의 가장 짧은 순서 + 본거지 바로 뒤의 당일치기
  assert.equal(move.travelMin, 669); assert.deepEqual(move.legs.map((l) => [l.from, l.to]), [["mad", "bcn"], ["bcn", "sev"], ["sev", "gra"]]); // 당일치기 왕복은 이동 합에 넣지 않는다
  // 묵는 여행지가 하나뿐이면 대안이 없다
  assert.deepEqual(tripAlternatives({ order: ["mad", "tol"], totalDays: 4, known, leg, dayTrips: { tol: "mad" } }), []);
});

// --- 받는 날의 예산으로 센 필요한 일수와 첫·마지막 여행지의 최소 일수(4절 6항, D-151, D-152) ---
// 고정 입력: 점검 실행(docs/12-itinerary-audit.md 10절) R005·R014·R031의 값. R005는 발렌시아(46)·베니도름(9)·알리칸테(28)·엘체(8) 10일, 보통 강도, 09:00~22:00,
// 입국 10:30(여행지에 닿는 시각 11:58), 출국 10:30(공항까지 34분 + 2시간 30분 전 도착 = 184분 전에 떠난다), 구간은 버스 등 111분·39분, 기차 21분(여유 60분씩)
{
  const { edgeDays, defaultDays: dd, stayDays: sd, needDaysOf, destCapacity, tripAlternatives: alts, MIN_VISIT_MIN } = await import("../../app/src/engines/e2.js");
  const R005 = { order: ["vlc", "ben", "alc", "elx"], active: 480, dayStart: "09:00", dayEnd: "22:00", meals: ["normal"],
    edgeIn: { edge: "arrive", arriveAt: "11:58" }, edgeOut: { edge: "depart", departAt: "10:30", departMode: "flight", departBuffer: 184 }, edgeBoth: null,
    moveOf: (i) => [null, { mode: "bus", min: 111, allow: 60 }, { mode: "bus", min: 39, allow: 60 }, { mode: "train", min: 21, allow: 60 }][i] };
  const K005 = { vlc: 46, ben: 9, alc: 28, elx: 8 };

  test("edgeDays: 받는 날의 예산, 하루만 받을 때의 볼 시간, 마지막 여행지의 최소 일수(D-151)", () => {
    assert.equal(MIN_VISIT_MIN, 180);
    const e = edgeDays({ ...R005, loads: { vlc: 900, elx: 100 }, counts: { vlc: 8, elx: 2 } });
    // 온종일은 480분(창 780분 − 끼니 165분이 활동 시간보다 길다). 입국한 날은 11:58부터라 437분, 옮겨 온 날은 이동(시간 + 여유)을 뺀다
    assert.deepEqual(e.cap.vlc, { one: 437, first: 437, full: 480, last: 480, active: 480 });
    assert.deepEqual(e.cap.ben, { one: 309, first: 309, full: 480, last: 480, active: 480 });
    assert.deepEqual(e.cap.alc, { one: 381, first: 381, full: 480, last: 480, active: 480 });
    // 마지막 여행지: 옮겨 온 날 399분, 출국하는 날은 07:26에 떠나야 해 0분. 하루만 받으면 그날 옮겨 와서 출국하므로 0분
    assert.deepEqual(e.cap.elx, { one: 0, first: 399, full: 480, last: 0, active: 480 });
    assert.deepEqual(e.window, { vlc: 602, ben: 609, alc: 681, elx: 0 });
    assert.deepEqual(e.edgeMin, { elx: 2 }); assert.equal(e.edgeMust, "elx"); // 첫 여행지는 입국한 날에 602분이 있어 그대로다
    assert.deepEqual(e.needDays, { vlc: 2, elx: 2 }); // 고른 곳이 있는 여행지만. 엘체 100분은 온종일 기준(D-141)으로는 1일이었다
    // 입국·출국 시각을 모르면 가장자리 날도 온종일이다(최소 일수 없음)
    const plain = edgeDays({ ...R005, edgeIn: null, edgeOut: null });
    assert.deepEqual(plain.edgeMin, {}); assert.equal(plain.edgeMust, null); assert.deepEqual(plain.cap.elx, { one: 399, first: 399, full: 480, last: 480, active: 480 });
    // 여행지가 한 곳이면 최소 일수가 없다(모든 날을 받는다). 하루 여행은 입국과 출국을 다 적용한 값(edgeBoth)을 쓴다
    const solo = edgeDays({ order: ["vlc"], active: 480, edgeIn: R005.edgeIn, edgeOut: R005.edgeOut, edgeBoth: { edge: "both", arriveAt: "11:58", departAt: "20:00", departMode: "flight", departBuffer: 184 } });
    assert.deepEqual(solo.edgeMin, {}); assert.equal(solo.window.vlc, 298); // 11:58 ~ 16:56
    assert.deepEqual(edgeDays({}), { cap: {}, window: {}, needDays: {}, edgeMin: {}, edgeMust: null });
  });

  test("needDaysOf·destCapacity: 고른 곳에 필요한 일수는 받는 날의 예산 합으로 센다(D-152)", () => {
    const e = edgeDays(R005), v = e.cap.vlc, x = e.cap.elx;
    assert.deepEqual([1, 2, 3].map((n) => destCapacity(v, n)), [437, 917, 1397]); assert.deepEqual([0, 1, 2, 3].map((n) => destCapacity(x, n)), [0, 0, 399, 879]);
    assert.equal(needDaysOf(467, v), 1); assert.equal(needDaysOf(468, v), 2); // 넘김 한도 30분까지는 그 일수에 담는다(추천이 예산을 넘기는 만큼)
    assert.equal(needDaysOf(947, v), 2); assert.equal(needDaysOf(948, v), 3);
    assert.equal(needDaysOf(100, x, { count: 2 }), 2); assert.equal(needDaysOf(430, x), 3); // 출국하는 날은 쓸 수 없어 하루가 더 든다
    assert.equal(needDaysOf(100, x, { count: 1 }), 1); // 한 곳은 1일(추천은 예산이 모자라도 한 곳을 담는다)
    assert.equal(needDaysOf(0, x), 0);
    assert.equal(needDaysOf(1000, { one: 0, first: 0, full: 0, last: 0, active: 480 }), 3); // 온종일의 예산이 0이면 전처럼 ÷ 하루 활동 시간
    assert.equal(needDaysOf(1000, null), 3);
  });

  test("defaultDays: 볼 시간이 없는 첫·마지막 여행지는 2일을 받고, 그만큼 여유가 있는 여행지에서 줄인다(D-151)", () => {
    const e = edgeDays(R005);
    assert.deepEqual(dd({ order: R005.order, totalDays: 10, known: K005 }).days, { vlc: 4, ben: 2, alc: 3, elx: 1 }); // 전과 같다(엘체는 출국하는 날 하루)
    const r = dd({ order: R005.order, totalDays: 10, known: K005, edgeMin: e.edgeMin, edgeMust: e.edgeMust });
    assert.deepEqual(r.days, { vlc: 4, ben: 1, alc: 3, elx: 2 }); assert.deepEqual(r.short, []); assert.equal(r.over, false); // 하루는 받은 날에 견주어 알려진 곳이 가장 적은 베니도름이 내준다(D-155. 전에는 발렌시아)
    assert.equal(Object.values(r.days).reduce((a, b) => a + b, 0), 10);
    // 고른 곳에 필요한 일수와 함께: 베니도름에 2일이 필요하면 베니도름에서 빼지 않고 그다음으로 적은 알리칸테(28 ÷ 3)에서 뺀다(발렌시아는 46 ÷ 4)
    assert.deepEqual(dd({ order: R005.order, totalDays: 10, known: K005, needDays: { ben: 2 }, edgeMin: e.edgeMin }).days, { vlc: 4, ben: 2, alc: 2, elx: 2 });
    // 일수를 직접 정한 마지막 여행지는 그대로 두고 알린다(short)
    const f = dd({ order: R005.order, totalDays: 10, known: K005, fixed: { elx: 1 }, edgeMin: e.edgeMin, edgeMust: e.edgeMust });
    assert.deepEqual(f.days, { vlc: 4, ben: 2, alc: 3, elx: 1 }); assert.deepEqual(f.short, ["elx"]);
    // 당일치기가 있는 여행(stayDays)에도 같은 값이 넘어간다: 당일치기 하루를 뗀 9일을 4·1·3·1로 나누고, 엘체가 알리칸테(28 ÷ 3. 발렌시아는 46 ÷ 4)에서 하루를 받은 뒤 알리칸테에 당일치기 날을 더한다
    assert.deepEqual(sd({ order: R005.order, totalDays: 10, known: K005, tripCount: { alc: 1 } }).days, { vlc: 4, ben: 1, alc: 4, elx: 1 });
    assert.deepEqual(sd({ order: R005.order, totalDays: 10, known: K005, tripCount: { alc: 1 }, edgeMin: e.edgeMin }).days, { vlc: 4, ben: 1, alc: 3, elx: 2 });
  });

  test("defaultDays: 남는 날이 모자라면 마지막 여행지를 먼저 주고, 비행기를 탈 수 없을 때만 첫 여행지에서 뺀다(D-151)", () => {
    // R031: 여행지 6곳 7일, 입국 18:00과 출국 09:00이라 첫·마지막 여행지 모두 2일이 필요하지만 남는 날은 하루다
    const o31 = ["bcn", "bio", "mad", "vlc", "grx", "svq"], k31 = { bcn: 95, bio: 27, mad: 118, vlc: 46, grx: 20, svq: 43 };
    assert.deepEqual(dd({ order: o31, totalDays: 7, known: k31 }).days, { bcn: 1, bio: 1, mad: 2, vlc: 1, grx: 1, svq: 1 });
    const r = dd({ order: o31, totalDays: 7, known: k31, edgeMin: { bcn: 2, svq: 2 }, edgeMust: "svq" });
    assert.deepEqual(r.days, { bcn: 1, bio: 1, mad: 1, vlc: 1, grx: 1, svq: 2 }); assert.deepEqual(r.short, ["bcn"]);
    // 마지막 여행지의 일수를 정했으면 첫 여행지가 받는다
    assert.deepEqual(dd({ order: o31, totalDays: 7, known: k31, fixed: { svq: 1 }, edgeMin: { bcn: 2, svq: 2 }, edgeMust: "svq" }).days, { bcn: 2, bio: 1, mad: 1, vlc: 1, grx: 1, svq: 1 });
    // R014: 여행지 2곳 3일. 첫 여행지(입국 20:00)도 2일이 필요해 날을 내주지 않는다. 마지막 날에 비행기를 탈 수 없으면(edgeMust) 그때는 첫 여행지에서 뺀다
    const e14 = edgeDays({ order: ["ovd", "elx"], active: 480, dayStart: "09:00", dayEnd: "23:00", meals: ["normal"], edgeIn: { edge: "arrive", arriveAt: "21:50" },
      edgeOut: { edge: "depart", departAt: "16:00", departMode: "flight", departBuffer: 184 }, moveOf: () => ({ mode: "flight", min: 184, allow: 60 }) });
    assert.deepEqual(e14.edgeMin, { ovd: 2, elx: 2 }); assert.equal(e14.edgeMust, "elx"); assert.deepEqual(e14.window, { ovd: 70, elx: 0 }); // 옮겨 오면 13:04, 떠나야 하는 시각은 12:56
    const k14 = { ovd: 37, elx: 8 };
    const keep = dd({ order: ["ovd", "elx"], totalDays: 3, known: k14, edgeMin: e14.edgeMin });
    assert.deepEqual(keep.days, { ovd: 2, elx: 1 }); assert.deepEqual(keep.short, ["elx"]);
    const must = dd({ order: ["ovd", "elx"], totalDays: 3, known: k14, edgeMin: e14.edgeMin, edgeMust: e14.edgeMust });
    assert.deepEqual(must.days, { ovd: 1, elx: 2 }); assert.deepEqual(must.short, ["ovd"]);
    // 여행지 2곳 2일: 줄 날이 없으면 전과 같다
    const none = dd({ order: ["ovd", "elx"], totalDays: 2, known: k14, edgeMin: e14.edgeMin, edgeMust: e14.edgeMust });
    assert.deepEqual(none.days, { ovd: 1, elx: 1 }); assert.deepEqual(none.short, ["ovd", "elx"]);
  });

  test("tripAlternatives: 안마다 그 순서의 마지막 여행지에 최소 일수를 다시 센다(D-151)", () => {
    const known = { a: 30, b: 10, c: 5 }, far = { "a>b": 300, "b>a": 300, "a>c": 60, "c>a": 60, "b>c": 60, "c>b": 60 };
    const leg = (x, y) => ({ mode: "train", min: far[x + ">" + y], estimate: false });
    const edgeOf = (o) => ({ needDays: {}, edgeMin: { [o[o.length - 1]]: 2 }, edgeMust: null }); // 마지막 여행지는 출국하는 날에 볼 시간이 없다
    const before = alts({ order: ["a", "b", "c"], totalDays: 6, known, leg });
    assert.deepEqual(before[0].days, { a: 3, b: 2, c: 1 }); assert.deepEqual(before[1].order, ["a", "c", "b"]); assert.deepEqual(before[1].days, { a: 3, b: 2, c: 1 }); // 전과 같다
    const after = alts({ order: ["a", "b", "c"], totalDays: 6, known, leg, edgeOf });
    assert.deepEqual(after[0].days, { a: 3, b: 1, c: 2 }); // 기본안: 마지막 여행지 c가 2일. 하루는 b가 내준다(하루당 알려진 곳 a 10, b 5. D-155)
    assert.deepEqual(after[1].order, ["a", "c", "b"]); assert.deepEqual(after[1].days, { a: 3, c: 1, b: 2 }); // 이동 최소안: 마지막이 b라 c는 하루로 둔다
    assert.deepEqual(after[2].days, { a: 3, c: 1, b: 2 }); assert.deepEqual(after[0].overDays, {});
  });
}

// ── 공항이 있는 도시를 처음·마지막에 묶는 순서(D-154), 하루를 내줄 여행지(D-155) ──
import { routeOrder as ro, routeCost as rc, orderAnchors, EARLY_LEAVE_MIN } from "../../app/src/engines/e2.js";
{
  // 사용자 사례(2026-12-26)의 앞 세 곳을 줄인 고정 입력: 마드리드 공항으로 들어와 톨레도·마드리드·세고비아·론다를 돈다. 값은 그날 엔진이 낸 분(구간 + 수단별 여유)
  const L = { "tol>mad": 94, "mad>tol": 94, "mad>seg": 85, "seg>mad": 85, "tol>seg": 187, "seg>tol": 187, "seg>ron": 281, "tol>ron": 289, "mad>ron": 298, "ron>seg": 281, "ron>tol": 289, "ron>mad": 298 };
  const legMin = (a, b) => L[a + ">" + b], S = { tol: 100, mad: 36, seg: 92, ron: 400 }, ends = { startCost: (id) => S[id], endCost: () => 0 };
  test("routeOrder: 처음·마지막에 묶은 여행지는 그 자리에 두고 나머지를 가장 짧게 잇는다(D-154)", () => {
    const order = ["tol", "mad", "seg", "ron"];
    assert.deepEqual(ro(order, legMin, ends), ["tol", "mad", "seg", "ron"]); assert.equal(rc(["tol", "mad", "seg", "ron"], legMin, ends), 560); // 묶지 않으면 톨레도에서 시작한다(100 + 94 + 85 + 281)
    const pinned = ro(order, legMin, { ...ends, first: "mad" });
    assert.deepEqual(pinned, ["mad", "seg", "tol", "ron"]); assert.equal(rc(pinned, legMin, ends), 597); // 37분 길어도 마드리드에서 시작한다(36 + 85 + 187 + 289). 이동 합에는 묶는 값이 들어가지 않는다
    assert.deepEqual(ro(["mad", "tol", "seg", "ron"], legMin, { ...ends, first: "mad" }), ["mad", "seg", "tol", "ron"]); // 묶음에 맞는 순서도 더 짧으면 바꾼다
    assert.deepEqual(ro(pinned, legMin, { ...ends, first: "mad" }), pinned); // 이미 가장 짧으면 그대로
    assert.deepEqual(ro(order, legMin, { ...ends, last: "tol" }).slice(-1), ["tol"]);
    const both = ro(order, legMin, { ...ends, first: "seg", last: "mad" }); assert.equal(both[0], "seg"); assert.equal(both[3], "mad");
    assert.deepEqual(ro(order, legMin, { ...ends, first: "xxx", last: "yyy" }), ro(order, legMin, ends)); // 목록에 없는 값은 무시한다
    const same = ro(order, legMin, { ...ends, first: "mad", last: "mad" }); assert.equal(same[0], "mad"); // 둘이 같으면 처음에만 묶는다
    // 여행지가 많아 가까운 곳부터 잇는 경우(14곳)에도 묶은 자리를 지킨다
    const many = Array.from({ length: 14 }, (_, i) => "c" + i), far = (a, b) => Math.abs(Number(a.slice(1)) - Number(b.slice(1))) * 10;
    const m = ro(many, far, { startCost: (id) => Number(id.slice(1)), endCost: () => 0, first: "c7", last: "c3" }); assert.equal(m[0], "c7"); assert.equal(m[13], "c3"); assert.equal(new Set(m).size, 14);
  });
  test("orderAnchors: 공항의 도시가 여행지에 있으면 입국 쪽은 처음에, 출국 쪽은 마지막에. 왕복은 처음에, 이른 출국만 마지막에(D-154)", () => {
    const stays = ["tol", "mad", "seg", "ron"], base = { stays, legMin, startCost: (id) => S[id], endCost: (id) => S[id] };
    assert.deepEqual(orderAnchors({ ...base, cityIn: "mad", cityOut: "ron" }), { first: "mad", last: "ron", round: false, swap: false });
    assert.deepEqual(orderAnchors({ ...base, cityIn: "mad", cityOut: null }), { first: "mad", last: null, round: false, swap: false });
    assert.deepEqual(orderAnchors({ ...base, cityIn: "bcn", cityOut: "seg" }), { first: null, last: "seg", round: false, swap: false }); // 여행지에 없는 도시는 묶지 않는다
    assert.deepEqual(orderAnchors({ ...base, cityIn: "bcn", cityOut: null }), { first: null, last: null, round: false, swap: false });
    assert.deepEqual(orderAnchors({ ...base, stays: ["mad"], cityIn: "mad", cityOut: "mad" }), { first: null, last: null, round: false, swap: false }); // 묵는 여행지가 한 곳이면 묶을 것이 없다
    // 왕복: 시각을 모르거나 출국이 늦으면 그 도시에서 시작한다
    assert.deepEqual(orderAnchors({ ...base, cityIn: "mad", cityOut: "mad" }), { first: "mad", last: null, round: true, swap: false });
    assert.deepEqual(orderAnchors({ ...base, cityIn: "mad", cityOut: "mad", timeIn: "18:00", timeOut: "20:00" }), { first: "mad", last: null, round: true, swap: false });
    // 왕복인데 출국이 이르다(09:00): 마드리드에서 시작하면 마지막 여행지 론다에서 09:00 − 2시간 30분 − 400분 = 전날이라 07:00 전에 떠나야 한다.
    // 입국이 이르면(10:00) 마드리드에서 끝내게 두어도 첫 여행지에 하루 마감 전에 닿으므로 마드리드를 마지막에 둔다
    assert.equal(EARLY_LEAVE_MIN, 420);
    assert.deepEqual(orderAnchors({ ...base, cityIn: "mad", cityOut: "mad", timeIn: "10:00", timeOut: "09:00" }), { first: null, last: "mad", round: true, swap: true });
    // 입국도 늦어(21:30) 첫 여행지에 하루 마감(22:00) 전에 닿지 못하면 그대로 처음에 둔다
    assert.deepEqual(orderAnchors({ ...base, cityIn: "mad", cityOut: "mad", timeIn: "21:30", timeOut: "09:00" }), { first: "mad", last: null, round: true, swap: false });
  });
  test("defaultDays: 하루를 내줄 여행지는 받은 날에 견주어 알려진 곳이 가장 적은 곳부터다(D-155. 사용자 사례의 고정 입력)", () => {
    // 2026-12-26 사용자 사례: 16일에 13곳. 알려진 곳 수는 그날 자료의 값. 톨레도가 첫 여행지이고 입국한 날에 볼 시간이 없어 2일이 필요하다
    const order = ["tol", "mad", "seg", "ron", "svq", "cor", "agp", "ner", "grx", "vlc", "gro", "bcn", "sit"];
    const known = { tol: 44, mad: 118, seg: 7, ron: 16, svq: 43, cor: 25, agp: 32, ner: 9, grx: 20, vlc: 46, gro: 16, bcn: 95, sit: 11 };
    const plain = defaultDays({ order, totalDays: 16, known }).days;
    assert.deepEqual([plain.tol, plain.mad, plain.vlc, plain.bcn], [1, 2, 2, 2]); assert.equal(Object.values(plain).filter((d) => d === 1).length, 10);
    const r = defaultDays({ order, totalDays: 16, known, edgeMin: { tol: 2 } }).days;
    assert.deepEqual([r.tol, r.mad, r.vlc, r.bcn], [2, 2, 1, 2]); // 하루는 발렌시아(46 ÷ 2)가 내준다. 전에는 순서상 앞쪽인 마드리드(118 ÷ 2)가 내줘 1일이 됐다
    assert.equal(Object.values(r).reduce((a, b) => a + b, 0), 16);
    // 고른 곳에 필요한 날이 여유보다 많을 때(같은 사례, 공항 도시를 양끝에 둔 순서): 필요한 일수에 비례해 나누되, 필요한 일수가 같은 톨레도·시체스·바르셀로나(2일) 가운데 두 곳만 받을 수 있으면
    // 알려진 곳이 많은 바르셀로나(95)와 톨레도(44)가 받는다. 전에는 순서상 앞쪽이 받아 마지막 여행지 바르셀로나가 1일, 시체스(11)가 2일이 됐다
    const pinned = ["mad", "seg", "tol", "ron", "svq", "cor", "agp", "ner", "grx", "vlc", "sit", "gro", "bcn"];
    const o = defaultDays({ order: pinned, totalDays: 16, known, needDays: { mad: 3, tol: 2, sit: 2, bcn: 2 }, edgeMin: { mad: 2 } });
    assert.deepEqual([o.days.mad, o.days.tol, o.days.sit, o.days.bcn], [2, 2, 1, 2]); assert.equal(o.over, true); assert.equal(Object.values(o.days).reduce((a, b) => a + b, 0), 16);
    assert.deepEqual(shareOut(["a", "b", "c"], { a: 1, b: 1, c: 1 }, 2), { a: 1, b: 1, c: 0 }); assert.deepEqual(shareOut(["a", "b", "c"], { a: 1, b: 1, c: 1 }, 2, { a: 5, b: 1, c: 9 }), { a: 1, b: 0, c: 1 }); // 나머지가 같으면 tie 값이 큰 쪽부터
    assert.deepEqual(shareOut(["a", "b", "c"], { a: 1, b: 3, c: 1 }, 1, { a: 9 }), { a: 0, b: 1, c: 0 }); // 나머지가 다르면 tie를 보지 않는다
    // 알려진 곳 수를 모르면(모두 0) 날이 더 많은 곳, 그래도 같으면 순서상 앞쪽에서 줄인다
    assert.deepEqual(defaultDays({ order: ["a", "b", "c"], totalDays: 6, fixed: {}, known: {}, edgeMin: { c: 3 } }).days, { a: 1, b: 2, c: 3 });
  });
}

// ── 본거지 점수와 자동 당일치기(4절 6항, D-161) ──
// 고정 입력: 2026-12-27 기준 data/cities.json.gz(dest.rank, lodging_3km, pop), data/airports.json.gz(pax), data/travel/intercity.json.gz(직통 열차의 하루 운행 수 합과 2시간 안에 닿는 도시 수)에서 여덟 여행지의 값을 옮겼다
import { baseScores, dayTripPlan, fitsDayTrip, DAYTRIP_MAX_MIN, BASE_GAP } from "../../app/src/engines/e2.js";
const BASE_ROWS = [
  { id: "mad", rank: 2, trains: 2510.3, reach: 28, pax: 66197066, lodging: 644, pop: 3506730 }, // 마드리드
  { id: "bcn", rank: 1, trains: 1673, reach: 21, pax: 57483036, lodging: 583, pop: 1731649 }, // 바르셀로나
  { id: "sev", rank: 6, trains: 320.7, reach: 10, pax: 9686487, lodging: 284, pop: 689423 }, // 세비야
  { id: "cor", rank: 15, trains: 268.4, reach: 10, pax: 30797, lodging: 150, pop: 323262 }, // 코르도바
  { id: "seg", rank: 39, trains: 112.4, reach: 8, pax: 0, lodging: 35, pop: 52375 }, // 세고비아
  { id: "tol", rank: 21, trains: 14.2, reach: 2, pax: 0, lodging: 66, pop: 87216 }, // 톨레도
  { id: "sit", rank: 47, trains: 412.9, reach: 9, pax: 0, lodging: 56, pop: 32609 }, // 시체스
  { id: "gir", rank: 20, trains: 163.7, reach: 5, pax: 2185561, lodging: 40, pop: 108666 }, // 지로나
];
test("baseScores: 유명함·교통·숙박을 같은 무게로 평균한 본거지 점수(D-161)", () => {
  assert.equal(DAYTRIP_MAX_MIN, 120); assert.equal(BASE_GAP, 0.1);
  const s = baseScores(BASE_ROWS);
  // 마드리드: 순위는 둘째(1 − 1/7), 교통과 숙박은 목록에서 가장 크다
  assert.deepEqual(s.mad, { score: 0.952, fame: 0.857, hub: 1, stay: 1 });
  assert.deepEqual(s.bcn, { score: 0.96, fame: 1, hub: 0.91, stay: 0.969 });
  // 시체스: 순위는 꼴찌(0)지만 근교 열차가 많아 교통은 세고비아·톨레도보다 높다. 공항이 없으면 그 몫은 0
  assert.deepEqual(s.sit, { score: 0.374, fame: 0, hub: 0.465, stay: 0.657 });
  assert.deepEqual(s.gir, { score: 0.558, fame: 0.429, hub: 0.573, stay: 0.672 });
  assert.ok(s.sev.score > s.cor.score && s.cor.score > s.gir.score && s.gir.score > s.tol.score && s.tol.score > s.seg.score);
  // 유명함은 순위 값이 아니라 목록 안의 자리로 센다(순위 값은 여행지가 아닌 도시까지 매긴 값이다)
  const far = baseScores(BASE_ROWS.map((r) => ({ ...r, rank: r.rank * 10 })));
  for (const r of BASE_ROWS) assert.equal(far[r.id].fame, s[r.id].fame, r.id);
  // 값이 없으면 0으로 센다. 한 곳뿐이면 유명함은 1. 빈 목록
  assert.deepEqual(baseScores([{ id: "a", rank: 5 }]), { a: { score: 0.333, fame: 1, hub: 0, stay: 0 } });
  assert.deepEqual(baseScores([{ id: "a" }, { id: "b", rank: 1, pop: 100 }]).a, { score: 0, fame: 0, hub: 0, stay: 0 });
  assert.deepEqual(baseScores([]), {}); assert.deepEqual(baseScores(), {});
  assert.deepEqual(baseScores(BASE_ROWS), s); // 결정적
});

// 점수는 여행지 목록 전체(111곳)로 센 값(2026-12-27), 구간은 도시 간 자료의 직통 열차(분)와 역을 오가는 여유 60분. 섬(ibz)과 x·y·z의 값은 규칙을 보려고 지은 값이다
const TRIP_SC = { mad: 0.997, bcn: 0.96, sev: 0.84, cor: 0.757, gir: 0.691, tol: 0.571, sit: 0.568, seg: 0.555, ibz: 0.7 };
const TRIP_LEGS = { "mad|seg": ["train", 25, 60], "mad|tol": ["train", 34, 60], "cor|sev": ["train", 41, 60], "bcn|sit": ["train", 31, 60], "bcn|gir": ["train", 41, 60], "bcn|mad": ["train", 182, 60], "mad|sev": ["train", 150, 60], "bcn|ibz": ["ferry", 50, 60] };
const tripLeg = (legs) => (a, b) => { const l = legs[[a, b].sort().join("|")]; return l ? { mode: l[0], min: l[1], allow: l[2] } : null; };
const nightsOf = (o) => Object.fromEntries(Object.entries(o).map(([id, n]) => [id, { nights: n }]));
const tripPlan = (order, lodging = {}, more = {}) => dayTripPlan({ order, lodging, score: (id) => (more.sc || TRIP_SC)[id] ?? null, oneWay: tripLeg(more.legs || TRIP_LEGS), ...more.opts });
test("dayTripPlan: 박 수를 정하지 않은 여행지는 편도 120분 안에 점수가 0.1 이상 높은 묵는 여행지가 있으면 당일치기(D-161)", () => {
  const r = tripPlan(["seg", "mad", "sit", "sev", "cor", "gir", "bcn"]);
  assert.deepEqual(r.bases, { seg: "mad", sit: "bcn", gir: "bcn" }); assert.deepEqual(r.auto, { seg: true, sit: true, gir: true });
  assert.deepEqual(r.legs.seg, { mode: "train", min: 25, allow: 60, total: 85, ground: true }); assert.deepEqual(r.tight, {});
  // 코르도바는 세비야가 편도 101분에 있지만 점수 차가 0.083이라 따로 묵는다. 나머지 묵는 여행지는 한도 안에 더 높은 곳이 없다
  assert.deepEqual(r.why, { mad: "far", bcn: "far", sev: "far", cor: "peer" }); assert.deepEqual(r.peer, { cor: "sev" });
  // 박 수를 1 이상으로 정한 여행지는 묵는다
  const f = tripPlan(["mad", "seg", "tol"], nightsOf({ seg: 1 }));
  assert.deepEqual(f.bases, { tol: "mad" }); assert.equal(f.why.seg, "fixed"); assert.equal(f.auto.seg, undefined);
  // 한도(편도 120분)와 점수 차(0.1)의 경계는 당일치기 쪽이다
  const edge = (min, hi) => tripPlan(["a", "b"], {}, { sc: { a: hi, b: 0.5 }, legs: { "a|b": ["train", min, 60] } }).bases;
  assert.deepEqual(edge(60, 0.6), { b: "a" }); assert.deepEqual(edge(61, 0.6), {}); assert.deepEqual(edge(60, 0.59), {});
  // 본거지는 늘 묵는 여행지다: b가 a의 당일치기가 되면 c는 b에 딸리지 않고 묵는다
  const chain = tripPlan(["c", "b", "a"], {}, { sc: { a: 0.9, b: 0.7, c: 0.5 }, legs: { "a|b": ["train", 30, 60], "b|c": ["train", 30, 60], "a|c": ["train", 150, 60] } });
  assert.deepEqual(chain.bases, { b: "a" }); assert.equal(chain.why.c, "far");
  // 닿는 묵는 여행지가 여럿이면 점수가 가장 높은 곳이 본거지다(가까운 곳이 아니다)
  const two = tripPlan(["x", "cor", "sev"], {}, { sc: { ...TRIP_SC, x: 0.4 }, legs: { ...TRIP_LEGS, "cor|x": ["car", 40, 0], "sev|x": ["car", 110, 0] } });
  assert.deepEqual(two.bases, { x: "sev" }); assert.equal(two.legs.x.total, 110);
});
test("dayTripPlan: 0박으로 정한 여행지의 본거지는 닿는 묵는 여행지 가운데 점수가 가장 높은 곳, 없으면 가장 가까운 곳(D-161)", () => {
  // 사용자가 겪은 경우: 시체스·지로나를 0박으로 정하면 순서에서 앞의 묵는 여행지(코르도바)가 아니라 바르셀로나에서 다녀온다
  const order = ["mad", "seg", "sev", "cor", "sit", "gir", "bcn"], r = tripPlan(order, nightsOf({ sit: 0, gir: 0 }));
  assert.deepEqual(r.bases, { seg: "mad", sit: "bcn", gir: "bcn" }); assert.deepEqual(r.auto, { seg: true }); assert.deepEqual(r.tight, {});
  assert.deepEqual(dayTripBases(order, nightsOf({ sit: 0, gir: 0 })), { sit: "cor", gir: "cor" }); // 전의 규칙(순서만)
  // 0박으로 정하면 점수 차가 작아도 당일치기다(코르도바 ← 세비야)
  assert.deepEqual(tripPlan(["sev", "cor"], nightsOf({ cor: 0 })).bases, { cor: "sev" });
  // 한도 안에 묵는 여행지가 없으면 가장 가까운 묵는 여행지에 딸리고 tight로 알린다
  const t = tripPlan(["sev", "gir", "mad"], nightsOf({ gir: 0 }), { legs: { ...TRIP_LEGS, "gir|mad": ["train", 220, 60], "gir|sev": ["flight", 100, 150] } });
  assert.deepEqual(t.bases, { gir: "sev" }); assert.deepEqual(t.tight, { gir: true }); assert.equal(t.legs.gir.total, 250);
  // 구간을 하나도 모르면 전처럼 순서에서 앞의 묵는 여행지다(구간 값은 없다)
  const u = tripPlan(["sev", "gir", "mad"], nightsOf({ gir: 0 }), { legs: {} });
  assert.deepEqual(u.bases, { gir: "sev" }); assert.equal(u.legs.gir, undefined); assert.deepEqual(u.tight, {});
  // 점수나 구간 함수가 없으면(도시 간 자료를 읽기 전) 0박으로 정한 곳만 순서로 정한다(바로 앞의 묵는 여행지. 자동 당일치기는 없다)
  const n = dayTripPlan({ order: ["mad", "seg", "tol"], lodging: nightsOf({ tol: 0 }) });
  assert.deepEqual(n.bases, { tol: "seg" }); assert.deepEqual(n.auto, {}); assert.deepEqual(n.why, {});
  // 묵는 여행지가 하나도 없으면 당일치기가 없다
  assert.deepEqual(tripPlan(["seg", "tol"], nightsOf({ seg: 0, tol: 0 })).bases, {}); assert.deepEqual(dayTripPlan().bases, {});
});
test("dayTripPlan: 섬, 비행기·배 구간, 하루에 들지 않는 고른 곳, 날짜가 없는 당일치기는 묵는다(D-161)", () => {
  // 섬 여행지는 당일치기로 잡지 않고 본거지로 삼지도 않는다. 배 구간은 편도 한도 안이어도 세지 않는다
  const isle = { opts: { island: (id) => id === "ibz" }, sc: { ...TRIP_SC, x: 0.4 }, legs: { ...TRIP_LEGS, "ibz|x": ["car", 30, 0] } };
  const a = tripPlan(["bcn", "ibz", "x"], {}, isle);
  assert.deepEqual(a.bases, {}); assert.equal(a.why.ibz, "island"); assert.equal(a.why.x, "far");
  assert.deepEqual(tripPlan(["bcn", "ibz"], {}, { sc: { bcn: 0.96, ibz: 0.5 } }).why, { bcn: "far", ibz: "far" }); // 섬 표시가 없어도 배 구간이라 묵는다
  // 고른 곳이 당일치기 하루에 들지 않으면 묵는다(본거지였을 곳은 peer로 알린다)
  const p = tripPlan(["mad", "seg", "tol"], {}, { opts: { roomy: (id) => id !== "seg" } });
  assert.deepEqual(p.bases, { tol: "mad" }); assert.equal(p.why.seg, "picks"); assert.equal(p.peer.seg, "mad");
  // 날짜를 받지 못하는 당일치기는 점수가 낮은 곳부터 묵는 여행지로 돌린다(세고비아 0.555 < 톨레도 0.571)
  const calls = [], fits = (bases) => { calls.push(Object.keys(bases).sort().join()); return Object.keys(bases).length > 1 ? Object.keys(bases) : []; };
  const d = tripPlan(["mad", "seg", "tol"], {}, { opts: { fits } });
  assert.deepEqual(d.bases, { tol: "mad" }); assert.equal(d.why.seg, "noday"); assert.equal(d.peer.seg, "mad"); assert.deepEqual(calls, ["seg,tol", "tol"]);
  // 0박으로 직접 정한 곳은 날짜가 없어도 돌리지 않는다(사용자가 정한 값이다)
  const z = tripPlan(["mad", "seg"], nightsOf({ seg: 0 }), { opts: { fits: () => ["seg"] } });
  assert.deepEqual(z.bases, { seg: "mad" });
});
test("fitsDayTrip: 고른 곳이 당일치기 하루의 활동 예산에 드는가(넘김 한도 30분까지, D-161)", () => {
  assert.equal(fitsDayTrip(300, 4, 270), true); assert.equal(fitsDayTrip(301, 4, 270), false); // 예산 270분 + 넘김 30분
  assert.equal(fitsDayTrip(0, 0, 0), true); assert.equal(fitsDayTrip(null, null, 100), true); // 고른 곳이 없다
  assert.equal(fitsDayTrip(600, 1, 100), true); // 한 곳은 길어도 그 하루에 둔다
  assert.equal(fitsDayTrip(600, 2, 100), false); assert.equal(fitsDayTrip(600, null, 100), false); assert.equal(fitsDayTrip(120, 3, null), false);
});

// --- 날 하나의 활동 예산(D-141, D-162) ---
import { dayRow } from "../../app/src/engines/e2.js";

test("dayRow: 이동일은 옮겨 오는 이동을, 당일치기 날은 가는 이동만 빼고 저녁 칸을 세지 않는다(D-162)", () => {
  const opt = { active: 360, dayStart: "09:00", dayEnd: "22:00", meals: [] }, mv = { mode: "train", min: 25, allow: 60 };
  assert.deepEqual(dayRow({}, opt), { usable: 780, budget: 360 }); assert.deepEqual(dayRow(null, opt), { usable: 780, budget: 360 }); // 온종일
  assert.deepEqual(dayRow({ move: mv }, opt), { usable: 695, budget: 275 }); // 이동일: 360 − 85
  // 당일치기 날: 창은 가는 이동 뒤(10:25)부터 돌아오는 이동이 22:00에 끝나도록 당긴 시각(20:35)까지. 예산은 가는 이동만 뺀다(왕복을 빼면 190분이었다)
  assert.deepEqual(dayRow({ move: mv, back: mv }, opt), { usable: 610, budget: 275 });
  assert.equal(dayRow({ move: mv, back: mv }, opt).budget, dayRow({ move: mv }, opt).budget); // 하루 묵는 여행지에 도착한 날과 같은 양
  // 먼 당일치기(편도 2시간)에 빡빡(600분): 창(11:00~20:00)에서 점심만 뺀 465분이 상한이다. 저녁 칸은 세지 않는다(세면 375분)
  const far = { mode: "bus", min: 90, allow: 30 };
  assert.deepEqual(dayRow({ move: far, back: far }, { ...opt, active: 600 }), { usable: 540, budget: 465 });
  // 오가는 이동이 하루보다 길면 쓸 수 있는 시간도 예산도 0
  assert.deepEqual(dayRow({ move: { mode: "train", min: 400, allow: 60 }, back: { mode: "train", min: 400, allow: 60 } }, opt), { usable: 0, budget: 0 });
  // 고른 곳이 당일치기 하루에 드는가(fitsDayTrip)는 이 예산으로 센다
  assert.equal(fitsDayTrip(300, 4, dayRow({ move: mv, back: mv }, opt).budget), true); assert.equal(fitsDayTrip(306, 4, dayRow({ move: mv, back: mv }, opt).budget), false);
});

// --- 다녀오는 날 고르기와 들렀다 가기(4절 6항, D-163, T-163) ---
import { onwardTrips } from "../../app/src/engines/e2.js";
const allotIds = (a) => a.map((d) => (d.base ? `${d.cityId}<${d.base}` : d.onward ? `${d.cityId}>${d.onward}` : d.cityId));

test("allotDays의 다녀오는 날(D-163): 고른 날에 두고, 둘 수 없는 날이면 고르지 않은 것으로 센다", () => {
  const n1 = { mad: 3, tol: 2 }, of1 = (id) => n1[id], b = { seg: "mad" };
  // 값이 없으면 전과 같다(본거지 구간의 뒤쪽 날)
  assert.deepEqual(allotIds(allotDays(["mad", "seg", "tol"], 5, of1, b)), ["mad", "mad", "seg<mad", "tol", "tol"]);
  assert.deepEqual(allotDays(["mad", "seg", "tol"], 5, of1, b, {}), allotDays(["mad", "seg", "tol"], 5, of1, b));
  // 마드리드 3박 + 세고비아 당일: 2일째로 옮긴다(사용자의 예)
  assert.deepEqual(allotIds(allotDays(["mad", "seg", "tol"], 5, of1, b, { tripDay: { seg: 2 } })), ["mad", "seg<mad", "mad", "tol", "tol"]);
  // 본거지의 첫날, 구간 밖, 숫자가 아닌 값은 고르지 않은 것으로 센다
  for (const k of [1, 4, 0, -1, 1.5, "x", null]) assert.deepEqual(allotIds(allotDays(["mad", "seg", "tol"], 5, of1, b, { tripDay: { seg: k } })), ["mad", "mad", "seg<mad", "tol", "tol"], String(k));
  // 여행의 마지막 날은 고를 수 없다(마지막 묵는 여행지가 본거지)
  assert.deepEqual(allotIds(allotDays(["mad", "seg"], 4, () => 3, b, { tripDay: { seg: 4 } })), ["mad", "mad", "seg<mad", "mad"]);
  assert.deepEqual(allotIds(allotDays(["mad", "seg"], 4, () => 3, b, { tripDay: { seg: 2 } })), ["mad", "seg<mad", "mad", "mad"]);
  // 두 곳: 고른 곳을 먼저 두고 나머지는 남은 날의 뒤쪽부터. 같은 날을 둘이 고르면 순서가 앞선 곳이 받는다
  const b2 = { seg: "mad", tol: "mad" }, o2 = ["mad", "seg", "tol"];
  assert.deepEqual(allotIds(allotDays(o2, 6, () => 5, b2)), ["mad", "mad", "mad", "seg<mad", "tol<mad", "mad"]);
  assert.deepEqual(allotIds(allotDays(o2, 6, () => 5, b2, { tripDay: { tol: 2 } })), ["mad", "tol<mad", "mad", "mad", "seg<mad", "mad"]);
  assert.deepEqual(allotIds(allotDays(o2, 6, () => 5, b2, { tripDay: { seg: 5, tol: 3 } })), ["mad", "mad", "tol<mad", "mad", "seg<mad", "mad"]);
  assert.deepEqual(allotIds(allotDays(o2, 6, () => 5, b2, { tripDay: { seg: 3, tol: 3 } })), ["mad", "mad", "seg<mad", "mad", "tol<mad", "mad"]);
  // 당일치기가 아닌 여행지의 값은 쓰지 않는다
  assert.deepEqual(allotIds(allotDays(["mad", "seg", "tol"], 5, of1, b, { tripDay: { mad: 2, tol: 2 } })), ["mad", "mad", "seg<mad", "tol", "tol"]);
});

test("onwardTrips(D-163): 앞과 뒤에 묵는 여행지가 있어야 하고, 한 숙박지로 들렀다 가는 곳은 하나다", () => {
  assert.deepEqual(onwardTrips(["mal", "ner", "gra"], { ner: "mal" }, { ner: true }), { ner: { from: "mal", to: "gra" } });
  assert.deepEqual(onwardTrips(["mal", "ner", "gra"], { ner: "mal" }, {}), {}); assert.deepEqual(onwardTrips(["mal", "ner", "gra"], { ner: "mal" }), {});
  assert.deepEqual(onwardTrips(["ner", "mal", "gra"], { ner: "mal" }, { ner: true }), {}); // 앞에 묵는 여행지가 없다
  assert.deepEqual(onwardTrips(["mal", "gra", "ner"], { ner: "mal" }, { ner: true }), {}); // 뒤에 묵는 여행지가 없다
  assert.deepEqual(onwardTrips(["mal", "ner", "gra"], {}, { ner: true, mal: true }), {}); // 묵는 여행지는 해당이 없다
  // 앞·다음 숙박지는 본거지가 아니라 순서로 정한다(본거지가 뒤에 있어도 된다)
  assert.deepEqual(onwardTrips(["cor", "tol", "mad"], { tol: "mad" }, { tol: true }), { tol: { from: "cor", to: "mad" } });
  // 같은 다음 숙박지로는 순서가 앞선 한 곳만. 사이에 낀 다른 당일치기는 건너뛴다
  assert.deepEqual(onwardTrips(["mal", "ner", "fri", "gra"], { ner: "mal", fri: "mal" }, { ner: true, fri: true }), { ner: { from: "mal", to: "gra" } });
  assert.deepEqual(onwardTrips(["mal", "ner", "fri", "gra"], { ner: "mal", fri: "mal" }, { fri: true }), { fri: { from: "mal", to: "gra" } });
});

test("allotDays의 들렀다 가기(D-163): 다음 숙박지의 첫날을 쓰고, 그 숙박지의 날이 하루뿐이면 날짜를 받지 못한다", () => {
  const o = ["mal", "ner", "gra"], b = { ner: "mal" }, ow = onwardTrips(o, b, { ner: true }), n1 = { mal: 2, gra: 4 }, of1 = (id) => n1[id];
  assert.deepEqual(allotIds(allotDays(o, 6, of1, b)), ["mal", "ner<mal", "gra", "gra", "gra", "gra"]); // 전: 말라가로 돌아온다
  assert.deepEqual(allotIds(allotDays(o, 6, of1, b, { onward: ow })), ["mal", "mal", "ner>gra", "gra", "gra", "gra"]); // 말라가를 떠나는 날에 들르고 그라나다에서 잔다
  // 다음 숙박지가 마지막 묵는 여행지가 아니어도 같다. 다녀오는 날 값은 쓰지 않는다
  const o2 = ["mal", "ner", "gra", "cor"], n2 = { mal: 2, gra: 2, cor: 2 };
  assert.deepEqual(allotIds(allotDays(o2, 6, (id) => n2[id], b, { onward: onwardTrips(o2, b, { ner: true }), tripDay: { ner: 2 } })), ["mal", "mal", "ner>gra", "gra", "cor", "cor"]);
  // 다음 숙박지의 날이 하루뿐이면 들를 날이 없다(본거지로 돌아오는 날로 바꾸지 않는다: 그 하루는 다음 숙박지에 얹어 센 날이다)
  const n3 = { mal: 2, gra: 1, cor: 3 };
  assert.deepEqual(allotIds(allotDays(o2, 6, (id) => n3[id], b, { onward: onwardTrips(o2, b, { ner: true }) })), ["mal", "mal", "gra", "cor", "cor", "cor"]);
  // 돌아오는 당일치기와 함께: 들렀다 가는 곳은 본거지의 날을 쓰지 않는다
  const o4 = ["mal", "ron", "ner", "gra"], b4 = { ron: "mal", ner: "mal" }, n4 = { mal: 3, gra: 3 };
  assert.deepEqual(allotIds(allotDays(o4, 6, (id) => n4[id], b4, { onward: onwardTrips(o4, b4, { ner: true }) })), ["mal", "mal", "ron<mal", "ner>gra", "gra", "gra"]);
  assert.deepEqual(allotIds(allotDays(o4, 6, (id) => n4[id], b4, { onward: onwardTrips(o4, b4, { ner: true }), tripDay: { ron: 2 } })), ["mal", "ron<mal", "mal", "ner>gra", "gra", "gra"]);
  // 다음 숙박지가 본거지이기도 하면: 그 숙박지의 첫날은 들렀다 가는 날, 돌아오는 당일치기는 그 뒤의 날
  const o5 = ["cor", "tol", "mad", "seg"], b5 = { tol: "mad", seg: "mad" };
  assert.deepEqual(allotIds(allotDays(o5, 6, (id) => ({ cor: 2, mad: 4 })[id], b5, { onward: onwardTrips(o5, b5, { tol: true }) })), ["cor", "cor", "tol>mad", "mad", "seg<mad", "mad"]);
});

test("stayDays의 passCount(D-163): 들렀다 가는 하루는 다음 숙박지에 얹고, 마지막 여행지의 최소 2일은 돌아오는 당일치기에만 준다", () => {
  const order = ["mal", "gra"], known = { mal: 40, gra: 40 };
  assert.deepEqual(stayDays({ order, totalDays: 6, known, passCount: {} }), defaultDays({ order, totalDays: 6, known }));
  const base = defaultDays({ order, totalDays: 5, known }).days, pass = stayDays({ order, totalDays: 6, known, passCount: { gra: 1 } }).days;
  assert.deepEqual(pass, { mal: base.mal, gra: base.gra + 1 }); assert.equal(pass.mal + pass.gra, 6);
  // 돌아오는 당일치기(tripCount)는 마지막 묵는 여행지에 자기 날 2일을 주지만, 들렀다 가는 날(passCount)은 주지 않는다
  const k1 = { a: 100, b: 1 };
  assert.equal(stayDays({ order: ["a", "b"], totalDays: 4, known: k1, tripCount: { b: 1 } }).days.b, 3);
  assert.equal(stayDays({ order: ["a", "b"], totalDays: 4, known: k1, passCount: { b: 1 } }).days.b, 2);
  // 일수를 직접 정한 숙박지는 정한 일수 안에서 쓴다(날을 더 받지 않는다)
  assert.equal(stayDays({ order, totalDays: 6, known, fixed: { gra: 2 }, passCount: { gra: 1 } }).days.gra, 2);
});

test("tripAlternatives의 hosts(D-163): 들렀다 가는 하루를 본거지가 아니라 다음 숙박지의 일수에 얹어 센다", () => {
  const leg = () => ({ mode: "train", min: 60 }), args = { order: ["mal", "ner", "gra"], totalDays: 6, known: { mal: 40, gra: 40 }, leg, dayTrips: { ner: "mal" } };
  const a = tripAlternatives(args)[0], b = tripAlternatives({ ...args, hosts: { ner: "gra" } })[0];
  assert.equal(a.days.mal + a.days.gra, 6); assert.equal(b.days.mal + b.days.gra, 6);
  assert.equal(b.days.gra, a.days.gra + 1); assert.equal(b.days.mal, a.days.mal - 1); assert.equal(b.days.ner, 0);
  assert.deepEqual(tripAlternatives({ ...args, hosts: {} }), tripAlternatives(args));
});
