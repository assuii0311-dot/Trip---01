import { test } from "node:test";
import assert from "node:assert/strict";
import { destinationList, filterDestinations, searchOthers, searchByPlace, searchAreas, searchRegions, famousPlaces, sightCount, FAMOUS_SL, nearestAirport, regionOptions, fmtPop } from "../../app/src/util/destinations.js";
import { memberIds, inDest, makeDestOf, destName, isIsland, applyDestinationKo, applyNorecHl, applyCityNames, applyAlias } from "../../app/src/data/dest.js";

// 고정 입력: 2026-11-14 빌드 결과의 모양을 축약
const C = [
  { id: "Q8810", n: { ko: "그라나다", en: "Granada", es: "Granada" }, lat: 37.178, lon: -3.6, pop: 233975, region: { community: "Q5783" }, wv: { en: "Granada" }, dest: { tier: 1, rank: 5 }, focus: ["heritage", "museum"], hl: [{ id: "a", n: { ko: "알람브라", en: "Alhambra" } }] },
  { id: "Q1492", n: { ko: "바르셀로나", en: "Barcelona" }, lat: 41.38, lon: 2.17, pop: 1731649, region: { community: "Q5705" }, wv: { en: "Barcelona" }, dest: { tier: 1, rank: 1 }, focus: ["heritage"], hl: [] },
  { id: "Q8828", kind: "island", members: ["Q8826", "Q1"], n: { ko: "마요르카섬", en: "Mallorca" }, lat: 39.57, lon: 2.65, pop: 960610, region: { community: "Q107356467" }, wv: { en: "Mallorca" }, dest: { tier: 2, rank: 23 }, focus: ["beach"], hl: [] },
  { id: "Q8826", n: { ko: "팔마", en: "Palma" }, lat: 39.57, lon: 2.65, pop: 434786, island: "Q8828", region: { community: "Q107356467" }, wv: { en: "Palma" } },
  { id: "Qronda", n: { ko: "론다", en: "Ronda" }, lat: 36.74, lon: -5.16, pop: 33671, region: { community: "Q5783" }, wv: { en: "Ronda" }, dest: { tier: 3, rank: 68 }, focus: [], hl: [] },
  { id: "Qsmall", n: { en: "Rondilla", es: "Rondilla" }, lat: 40, lon: -3, pop: 25000, region: { community: "Q5783" }, wv: { en: null } },
  { id: "Qtiny", n: { en: "Rondita" }, lat: 40, lon: -3, pop: 300, region: {}, wv: { en: null } },
];

test("여행지 목록: dest가 있는 것만 등급·순위 순", () => {
  assert.deepEqual(destinationList(C).map((c) => c.id), ["Q1492", "Q8810", "Q8828", "Qronda"]);
});
test("거르기: 검색어(이름·대표 명소, 악센트 무시), 종류, 취향, 자치주", () => {
  const L = destinationList(C);
  assert.deepEqual(filterDestinations(L, { q: "알람브라" }).map((c) => c.id), ["Q8810"]);
  assert.deepEqual(filterDestinations(L, { q: "mallor" }).map((c) => c.id), ["Q8828"]);
  assert.deepEqual(filterDestinations(L, { kind: "island" }).map((c) => c.id), ["Q8828"]);
  assert.deepEqual(filterDestinations(L, { kind: "city" }).map((c) => c.id), ["Q1492", "Q8810", "Qronda"]);
  assert.deepEqual(filterDestinations(L, { focus: ["beach", "museum"] }).map((c) => c.id), ["Q8810", "Q8828"]);
  assert.deepEqual(filterDestinations(L, { region: "Q5783" }).map((c) => c.id), ["Q8810", "Qronda"]);
  assert.deepEqual(filterDestinations(L, {}).length, 4);
});
test("목록 밖 지자체 검색: 여행지·섬·소규모 무가이드 제외, 정확 일치 우선", () => {
  assert.deepEqual(searchOthers(C, "rond").map((c) => c.id), ["Qsmall"]);
  assert.deepEqual(searchOthers(C, "palma").map((c) => c.id), ["Q8826"]);
  assert.deepEqual(searchOthers(C, ""), []);
});
test("가까운 여객 공항과 자치주 선택지, 인구 표기", () => {
  const A = [{ iata: "GRX", lat: 37.19, lon: -3.78, pax: 908713 }, { iata: "AGP", lat: 36.67, lon: -4.5, pax: 26760549 }, { iata: "X", lat: 37.18, lon: -3.6, pax: 10 }];
  assert.deepEqual(nearestAirport(C[0], A), { iata: "GRX", km: 16 });
  assert.equal(nearestAirport({ lat: null }, A), null);
  assert.deepEqual(regionOptions(destinationList(C), [{ id: "Q5783", n: { local: "Andalucía" } }, { id: "Q5705", n: { local: "Catalunya" } }]).map((r) => [r.name, r.n]), [["Andalucía", 2], ["Catalunya", 1], ["Q107356467", 1]]);
  assert.equal(fmtPop(233975), "23만 명"); assert.equal(fmtPop(8774), "8,774명"); assert.equal(fmtPop(0), "");
});
test("섬 여행지: 소속 지자체, 장소 포함 여부, 장소 → 여행지", () => {
  const isl = C[2], palma = C[3];
  assert.equal(isIsland(isl), true); assert.equal(isIsland(palma), false);
  assert.deepEqual(memberIds(isl), ["Q8826", "Q1"]); assert.deepEqual(memberIds(palma), ["Q8826"]); assert.deepEqual(memberIds(null), []);
  assert.equal(inDest({ city: "Q8826" }, isl), true); assert.equal(inDest({ city: "Q8826" }, palma), true); assert.equal(inDest({ city: "Q8810" }, isl), false);
  assert.equal(destName(isl), "마요르카섬"); assert.equal(destName({ id: "x", n: { es: "Uno" } }), "Uno");
  const viaIsland = makeDestOf(C, ["Q8810", "Q8828"]);
  assert.equal(viaIsland({ city: "Q8826" }), "Q8828"); assert.equal(viaIsland({ city: "Q8810" }), "Q8810"); assert.equal(viaIsland({ city: "Qother" }), null);
  const direct = makeDestOf(C, ["Q8828", "Q8826"]);
  assert.equal(direct({ city: "Q8826" }), "Q8826"); // 지자체를 직접 골랐으면 그 지자체가 우선
  assert.equal(direct({ city: "Q1" }), "Q8828");
});
test("E5 여행지 한국어 소개 붙이기: 요약, 생성 이름, 입력 불변(D-032)", () => {
  const cities = [{ id: "Q8810", n: { ko: "그라나다", en: "Granada" } }, { id: "Q492735", n: { ko: null, en: "Fuengirola" } }, { id: "Qx", n: { en: "X" } }];
  const e5 = { items: { Q8810: { summary: "그라나다는 도시다.", name_ko: "무시", sources: [{ title: "Granada", url: "u" }], confidence: "보통", generated: "2026-11-14", food: "타파스(바에서 음료를 시키면 함께 나옴)" }, Q492735: { summary: "푸엔히롤라는 도시다.", name_ko: "푸엔히롤라", sources: [], confidence: "보통" } } };
  const out = applyDestinationKo(cities, e5);
  assert.equal(out[0].ko.summary, "그라나다는 도시다."); assert.equal(out[0].n.ko, "그라나다"); assert.equal(out[0].n.ko_src, undefined); // 이름이 있으면 그대로
  assert.equal(out[1].n.ko, "푸엔히롤라"); assert.equal(out[1].n.ko_src, "generated"); assert.equal(destName(out[1]), "푸엔히롤라");
  assert.equal(out[0].ko.food, "타파스(바에서 음료를 시키면 함께 나옴)"); assert.equal(out[1].ko.food, null); // 대표 음식은 있는 여행지에만 붙는다(D-046)
  assert.equal(out[2], cities[2]); assert.equal(cities[1].n.ko, null); // 입력은 바꾸지 않는다
  assert.deepEqual(applyDestinationKo(cities, null), cities); assert.deepEqual(applyDestinationKo(cities, {}), cities);
});

import { tasteMatch, destViews, tasteRanking, tasteReasons, sortDestinations, onlyDestinations, isPopular, POPULAR_N, TASTE_TOP_N } from "../../app/src/util/destinations.js";
test("tasteMatch: 고른 취향이 여행지의 중심 범주인지(카드의 칩 강조용)", () => {
  const L = [{ id: "A", focus: ["heritage", "museum"] }, { id: "C", focus: ["museum", "beach"] }, { id: "D" }];
  assert.deepEqual(tasteMatch(L[0], ["museum"]), { matched: ["museum"], weight: 1 });
  assert.deepEqual(tasteMatch(L[1], ["museum", "beach"]), { matched: ["museum", "beach"], weight: 3 });
  assert.deepEqual(tasteMatch(L[2], ["beach"]), { matched: [], weight: 0 });
});
test("여행지의 인기와 취향 추천: 조회수의 크기와 비중으로 순위를 매기고 위 N곳만 추천 (D-049)", () => {
  // 고정 입력: 2026-11-16 시험 계산의 모양을 축약(큰 도시, 한 범주에 치우친 곳, 섬, 조회수가 없는 곳)
  const D = [
    { id: "big", dest: { tier: 1, rank: 1 } }, { id: "mus", dest: { tier: 2, rank: 30 } }, { id: "isl", kind: "island", members: ["m1", "m2"], dest: { tier: 1, rank: 4 } },
    { id: "her", dest: { tier: 3, rank: 60 } }, { id: "none", dest: { tier: 3, rank: 90 } }, { id: "notdest" },
  ];
  const pl = (city, cat, en, es = 0) => ({ city, cat, pop: { pv: en || es ? { en, es } : null } });
  const T1 = [pl("big", ["heritage"], 9000, 1000), pl("big", ["museum"], 1000), pl("big", ["park"], 500), pl("mus", ["museum", "heritage"], 1500), pl("mus", ["park"], 100),
    pl("m1", ["beach"], 800), pl("m2", ["nature"], 700), pl("m2", ["museum"], 0), pl("her", ["heritage"], 300), pl("none", ["museum"], 0), pl("notdest", ["museum"], 99999), pl("gone", ["museum"], 5)];
  const V = destViews(D, T1);
  assert.deepEqual([...V.keys()].sort(), ["big", "her", "isl", "mus"]); // 조회수가 있는 여행지만. 목록 밖 지자체와 조회수 0은 빠진다
  assert.equal(V.get("big").total, 11500); assert.equal(V.get("isl").total, 1500); assert.equal(V.get("isl").rows.length, 2); // 섬은 소속 지자체의 장소를 모은다
  const L = D.filter((c) => c.dest);
  const R = tasteRanking(L, V, ["museum"], 2);
  assert.equal(R.get("big").mass, 1000); assert.equal(R.get("mus").mass, 1500); assert.equal(Math.round(R.get("mus").share * 100), 94); // 범주가 둘인 장소도 한 번만 센다
  assert.deepEqual(L.map((c) => R.get(c.id).order), [2, 1, 3, 4, 5]); // 크기와 비중이 모두 큰 mus가 앞. 0인 곳은 참고 순위순
  assert.deepEqual(L.map((c) => tasteRanking(L, V, ["heritage"]).get(c.id).order), [1, 2, 4, 3, 5]); // 크기 순서와 비중 순서가 정반대라 동점이면 참고 순위순(big 1위, mus 30위, her 60위)
  assert.deepEqual(L.filter((c) => R.get(c.id).top).map((c) => c.id), ["big", "mus"]);
  assert.deepEqual([...tasteRanking(L, V, ["beach"], 3).entries()].filter(([, v]) => v.top).map(([k]) => k), ["isl"]); // 맞는 곳이 없으면(크기 0) 추천을 붙이지 않는다
  assert.equal(tasteRanking(L, V, []).size, 0); assert.equal(tasteRanking([], V, ["museum"]).size, 0);
  // 취향 추천의 이유(D-059): 조회수 합이 큰 범주부터 둘, 범주마다 조회수가 큰 장소 둘. 두 범주에 든 장소는 앞 범주에만
  const np = (name, cat, v) => ({ n: { ko: name }, city: "big", cat, pop: { pv: { en: v, es: 0 } } });
  const W = destViews([{ id: "big", dest: { tier: 1, rank: 1 } }], [np("궁전", ["heritage", "park"], 900), np("성벽", ["heritage"], 500), np("탑", ["heritage"], 300), np("정원", ["park"], 200), np("미술관", ["museum"], 100), np("해변", ["beach"], 50)]).get("big");
  const names = (r) => r.map((x) => [x.cat, x.places.map((p) => p.n.ko)]);
  assert.deepEqual(names(tasteReasons(W, ["park", "heritage", "museum"])), [["heritage", ["궁전", "성벽"]], ["park", ["정원"]]]); // heritage 1,700 > park 1,100 > museum 100. 궁전은 heritage에만
  assert.deepEqual(names(tasteReasons(W, ["museum", "beach", "market"])), [["museum", ["미술관"]], ["beach", ["해변"]]]); // 맞는 장소가 없는 범주(market)는 건너뛴다
  assert.deepEqual(names(tasteReasons(W, ["heritage"], { maxPlaces: 3 })), [["heritage", ["궁전", "성벽", "탑"]]]);
  assert.deepEqual(names(tasteReasons(W, ["park"])), [["park", ["궁전", "정원"]]]); // 한 범주만 고르면 두 범주에 든 장소도 그 범주에 나온다
  assert.deepEqual(tasteReasons(W, []), []); assert.deepEqual(tasteReasons(undefined, ["park"]), []); assert.deepEqual(tasteReasons(W, ["market"]), []);
  // 정렬과 거르기. 인기순은 받은 순서 그대로, 취향순은 순위순
  assert.equal(sortDestinations(L, "pop", R), L); assert.equal(sortDestinations(L, "taste", new Map()), L);
  assert.deepEqual(sortDestinations(L, "taste", R).map((c) => c.id), ["mus", "big", "isl", "her", "none"]);
  assert.deepEqual(onlyDestinations(L, "pop", R).map((c) => c.id), ["big", "isl"]); assert.deepEqual(onlyDestinations(L, "taste", R).map((c) => c.id), ["big", "mus"]); assert.equal(onlyDestinations(L, "", R), L);
  assert.ok(isPopular({ dest: { rank: POPULAR_N } }) && !isPopular({ dest: { rank: POPULAR_N + 1 } }) && !isPopular({}) && TASTE_TOP_N === 10);
});

// 고정 입력(D-092): data/cities.json.gz의 산티아고데콤포스텔라 대표 명소와 data/norec.json의 해당 줄(2026-12-18 내보냄)
const CAMINO = { id: "Q41150", n: { ko: "산티아고 순례길", en: "Saint James the Apostle", local: "Santiago Apóstolo" } };
const CATHEDRAL = { id: "Q205136", n: { ko: "산티아고데콤포스텔라 대성당", en: "Cathedral of Santiago de Compostela" } };
const HOSPITAL = { id: "Q155443", n: { en: "Hospital de los Reyes Católicos", local: "Hospital de los Reyes Católicos" } };
const GOZO = { id: "Q1568704", n: { en: "Monte do Gozo", local: "Monte do Gozo" } };
const SANTIAGO = { id: "Q14314", n: { ko: "산티아고데콤포스텔라", en: "Santiago de Compostela" }, dest: { tier: 1, rank: 15 }, hl: [CAMINO, CATHEDRAL, HOSPITAL] };
const NOREC = { format: "trip01-norec", version: 1, generated: "2026-12-18",
  items: { Q41150: { kind: "not_single", note: "순례길 전체", basis: "자료" } }, hl: { Q14314: [CATHEDRAL, HOSPITAL, GOZO] } };

test("applyNorecHl: 대표 명소의 제외 장소를 빼고 다시 고른 목록으로 바꿔 끼운다. 뺀 항목은 hlx에 남긴다 (D-092)", () => {
  const toledo = { id: "Q5836", n: { ko: "톨레도" }, hl: [{ id: "Q1123180", n: { ko: "톨레도 대성당" } }] }, plain = { id: "Qnohl", n: { en: "X" } };
  const cities = [SANTIAGO, toledo, plain], before = JSON.stringify(cities);
  const out = applyNorecHl(cities, NOREC);
  assert.deepEqual(out[0].hl.map((h) => h.id), ["Q205136", "Q155443", "Q1568704"]); // 순례길이 빠지고 그다음 순위(몬테 도 고소)가 든다
  assert.deepEqual(out[0].hlx, [CAMINO]);
  assert.equal(out[1], toledo); assert.equal(out[2], plain); // 대표 명소에 제외 장소가 없는 도시는 같은 레코드 그대로
  assert.equal(JSON.stringify(cities), before); // 입력은 바꾸지 않는다
  // 다시 고른 목록이 없으면 제외 장소만 뺀다(2곳). 다시 고른 목록에 제외 장소가 섞여 있어도 보이지 않는다
  assert.deepEqual(applyNorecHl([SANTIAGO], { ...NOREC, hl: undefined })[0].hl.map((h) => h.id), ["Q205136", "Q155443"]);
  assert.deepEqual(applyNorecHl([SANTIAGO], { ...NOREC, hl: { Q14314: [CAMINO, CATHEDRAL, GOZO] } })[0].hl.map((h) => h.id), ["Q205136", "Q1568704"]);
  // 표가 없거나 다른 파일이거나 모르는 종류면 그대로 둔다(applyNorec와 같은 기준)
  assert.equal(applyNorecHl(cities, null), cities); assert.equal(applyNorecHl(cities, { format: "other", items: NOREC.items }), cities);
  assert.equal(applyNorecHl([SANTIAGO], { ...NOREC, items: { Q41150: { kind: "ask" } } })[0], SANTIAGO);
});

test("여행지 검색: 추천 제외로 뺀 대표 명소의 이름으로도 찾고, 새로 든 대표 명소의 이름으로도 찾는다 (D-092)", () => {
  const L = destinationList(applyNorecHl([SANTIAGO, ...C], NOREC));
  assert.deepEqual(filterDestinations(L, { q: "순례길" }).map((c) => c.id), ["Q14314"]); // 뺀 이름(hlx)
  assert.deepEqual(filterDestinations(L, { q: "monte do gozo" }).map((c) => c.id), ["Q14314"]); // 새로 든 이름
  assert.deepEqual(filterDestinations(L, { q: "알람브라" }).map((c) => c.id), ["Q8810"]); // 다른 여행지는 그대로
});

test("취향 추천의 이유: 추천 제외 장소의 이름은 내지 않고 그다음 장소를 낸다. 범주의 순서는 그대로다 (D-092)", () => {
  const np = (name, cat, v, norec) => ({ n: { ko: name }, city: "big", cat, pop: { pv: { en: v, es: 0 } }, ...(norec ? { norec: { kind: "not_sight", note: "", basis: "자료" } } : {}) });
  const W = destViews([{ id: "big", dest: { tier: 1, rank: 1 } }], [np("순례길", ["heritage"], 900, true), np("대성당", ["heritage", "religious"], 500), np("탑", ["heritage"], 300), np("수도원", ["religious"], 200), np("기관", ["museum"], 100, true), np("해변", ["beach"], 50)]).get("big");
  const names = (r) => r.map((x) => [x.cat, x.places.map((p) => p.n.ko)]);
  assert.deepEqual(names(tasteReasons(W, ["heritage"])), [["heritage", ["대성당", "탑"]]]); // 조회수 1위인 순례길 대신 그다음 두 곳
  assert.deepEqual(names(tasteReasons(W, ["religious", "heritage"])), [["heritage", ["대성당", "탑"]], ["religious", ["수도원"]]]); // 범주의 순서는 제외 장소의 조회수를 넣은 합으로 정한다(heritage 1,700 > religious 700)
  assert.deepEqual(names(tasteReasons(W, ["museum", "beach"])), [["beach", ["해변"]]]); // 제외 장소뿐인 범주는 적지 않는다
  assert.equal(tasteRanking([{ id: "big", dest: { tier: 1, rank: 1 } }], new Map([["big", W]]), ["heritage"]).get("big").mass, 1700); // 취향 점수의 조회수 합에는 그대로 들어간다
});

// D-130의 고정 입력: 문서 10의 사례에 나온 곳을 기준 데이터(2026-12-25)에서 축약. 모니스트롤데몬세라트(인구 3,250, 1등급 58곳), 마르가넬(309명, 16곳), 카브랄레스, 캉가스데오니스, 카다케스(여행지 56위), 콜레라
const FIND = [
  ...C,
  { id: "Q16704", n: { local: "Monistrol de Montserrat", es: "Monistrol de Montserrat", ko: "모니스트롤데몬세라트", ko_src: "generated" }, lat: 41.609444, lon: 1.841944, pop: 3250, wv: { en: null }, places: { tier1: 58 } },
  { id: "Q16698", n: { local: "Marganell", es: "Marganell" }, lat: 41.640556, lon: 1.790752, pop: 309, wv: { en: null }, places: { tier1: 16 } },
  { id: "Q58343", n: { local: "Cabrales", ko: "카브랄레스" }, lat: 43.316062, lon: -4.845833, pop: 1884, wv: { en: null }, places: { tier1: 31 } },
  { id: "Q225515", n: { local: "Cangas de Onís" }, lat: 43.350417, lon: -5.1305, pop: 6344, wv: { en: null }, places: { tier1: 26 } },
  { id: "Q11263", n: { local: "Cadaqués", ko: "카다케스" }, lat: 42.288611, lon: 3.277778, pop: 2918, wv: { en: "Cadaqués" }, dest: { tier: 3, rank: 56 }, focus: [], hl: [], places: { tier1: 180 } },
  { id: "Q11296", n: { local: "Colera" }, lat: 42.406389, lon: 3.154444, pop: 494, wv: { en: "Colera" }, places: { tier1: 47 } },
];
const PLACES = [
  { id: "Q732115", n: { local: "Macizo de Montserrat", ko: "몬세라트" }, city: "Q16698", pop: { sl: 46 } },
  { id: "Q771935", n: { local: "Monestir de Montserrat", ko: "몬세라트 수도원" }, city: "Q16704", pop: { sl: 38 } },
  { id: "Q428559", n: { local: "Museu de Montserrat", ko: "몬세라트 박물관" }, city: "Q16704", pop: { sl: 9 } },
  { id: "Q48567", n: { local: "Parque nacional de Picos de Europa", ko: "피코스 데 에우로파 국립공원", ko_src: "generated" }, city: "Q58343", pop: { sl: 35 } },
  { id: "Qcat", n: { local: "Catedral de Mallorca", ko: "팔마 대성당" }, city: "Q8826", pop: { sl: 60 } },
  { id: "Qalh", n: { local: "Alhambra", ko: "알람브라" }, city: "Q8810", pop: { sl: 120 } },
];
const AREAS = { format: "trip01-areas", version: 1, generated: "2026-12-25", items: [
  { id: "costa-brava", n: { ko: "코스타 브라바", local: "Costa Brava" }, alt: [], cities: ["Q11263", "Q11296", "Qnone"] },
  { id: "picos-de-europa", n: { ko: "피코스 데 에우로파", local: "Picos de Europa" }, alt: [], cities: ["Q225515", "Q58343"] }] };

test("목록 밖 지자체 검색(D-130): 볼거리가 있는 작은 지자체도 찾고, 이름이 아닌 표시 칸으로는 찾지 않는다", () => {
  assert.equal(sightCount(FIND.find((c) => c.id === "Q16704")), 58); assert.equal(sightCount({}), 0); assert.equal(sightCount(null), 0);
  assert.deepEqual(searchOthers(FIND, "monistrol").map((c) => c.id), ["Q16704"]);
  assert.deepEqual(searchOthers(FIND, "모니스트롤").map((c) => c.id), ["Q16704"]);
  assert.deepEqual(searchOthers(FIND, "cangas de onis").map((c) => c.id), ["Q225515"]); // 악센트 무시
  assert.deepEqual(searchOthers(FIND, "rond").map((c) => c.id), ["Qsmall"]); // 볼거리도 인구도 가이드도 없는 곳(Qtiny)은 여전히 찾지 않는다
  assert.deepEqual(searchOthers(FIND, "generated"), []); // ko_src는 이름이 아니다
  assert.deepEqual(searchOthers(FIND, "cadaqu"), []); // 여행지 목록에 있는 곳은 목록 쪽에서 찾는다
  assert.deepEqual(searchOthers(FIND, "c", { limit: 2 }).map((c) => c.id), ["Q225515", "Q58343"]); // 인구 순(캉가스데오니스 6,344명, 카브랄레스 1,884명), 한도
});
test("장소 이름으로 찾기(D-130): 유명한 장소가 있는 곳을 언어판 수 순으로, 한 곳에 한 장소", () => {
  const famous = famousPlaces(PLACES);
  assert.equal(FAMOUS_SL, 10); assert.deepEqual(famous.map((p) => p.id), ["Q732115", "Q771935", "Q48567", "Qcat", "Qalh"]); // 언어판 9개인 박물관은 빠진다
  assert.deepEqual(searchByPlace(FIND, famous, "몬세라트").map((x) => [x.c.id, x.place.id]), [["Q16698", "Q732115"], ["Q16704", "Q771935"]]);
  assert.deepEqual(searchByPlace(FIND, famous, "montserrat").map((x) => x.c.id), ["Q16698", "Q16704"]);
  assert.deepEqual(searchByPlace(FIND, famous, "picos de europa").map((x) => [x.c.id, x.place.id]), [["Q58343", "Q48567"]]);
  assert.deepEqual(searchByPlace(FIND, famous, "팔마 대성당").map((x) => x.c.id), ["Q8828"]); // 섬에 속한 지자체의 장소는 섬 여행지로
  assert.deepEqual(searchByPlace(FIND, famous, "알람브라").map((x) => x.c.id), ["Q8810"]);
  assert.deepEqual(searchByPlace(FIND, famous, "알람브라", { skip: ["Q8810"] }), []); // 이미 다른 결과에 나온 곳은 뺀다
  assert.deepEqual(searchByPlace(FIND, famous, "몬"), []); assert.deepEqual(searchByPlace(FIND, famous, ""), []); // 한 글자와 빈 말로는 찾지 않는다
  assert.deepEqual(searchByPlace(FIND, famous, "generated"), []);
  assert.deepEqual(searchByPlace(FIND, famous, "몬세라트", { limit: 1 }).map((x) => x.c.id), ["Q16698"]);
  assert.deepEqual(searchByPlace(FIND, PLACES, "몬세라트 박물관"), []); // 목록에 섞여 들어와도 기준에 못 미치면 세지 않는다
});
test("지역 이름으로 찾기(D-130): 띄어쓰기 무시, 여행지 목록에 있는 곳 먼저, 그다음 볼거리 순", () => {
  const r = searchAreas(AREAS, FIND, "코스타브라바");
  assert.deepEqual(r.map((a) => [a.id, a.name, a.local, a.cities.map((c) => c.id)]), [["costa-brava", "코스타 브라바", "Costa Brava", ["Q11263", "Q11296"]]]); // 자료에 없는 지자체(Qnone)는 뺀다
  assert.deepEqual(searchAreas(AREAS, FIND, "Picos de Europa")[0].cities.map((c) => c.id), ["Q58343", "Q225515"]); // 볼거리 31곳 → 26곳
  assert.deepEqual(searchAreas(AREAS, FIND, "피코스").map((a) => a.id), ["picos-de-europa"]);
  assert.deepEqual(searchAreas(AREAS, FIND, "코"), []); assert.deepEqual(searchAreas(AREAS, FIND, ""), []);
  assert.deepEqual(searchAreas(null, FIND, "코스타"), []); assert.deepEqual(searchAreas({ format: "other", items: AREAS.items }, FIND, "코스타"), []);
  assert.deepEqual(searchAreas({ ...AREAS, items: [{ id: "x", n: { ko: "빈 지역" }, cities: ["Qnone"] }] }, FIND, "빈 지역"), []); // 지자체가 하나도 없으면 내지 않는다
});
test("지자체 이름 표(D-130): 한국어 이름이 없는 지자체에만 붙이고 생성 표시를 한다", () => {
  const file = { format: "trip01-e5-names", version: 1, names: {}, lines: {}, cities: { Q225515: "캉가스데오니스", Q58343: "다른 이름", Qnone: "없는 곳" } };
  const out = applyCityNames(FIND, file);
  assert.deepEqual(out.find((c) => c.id === "Q225515").n, { local: "Cangas de Onís", ko: "캉가스데오니스", ko_src: "generated" });
  assert.equal(out.find((c) => c.id === "Q58343").n.ko, "카브랄레스"); // 이미 이름이 있으면 그대로
  assert.equal(FIND.find((c) => c.id === "Q225515").n.ko, undefined); // 입력은 바꾸지 않는다
  assert.equal(out.length, FIND.length); assert.equal(out.find((c) => c.id === "Q16698"), FIND.find((c) => c.id === "Q16698"));
  assert.equal(applyCityNames(FIND, null), FIND); assert.equal(applyCityNames(FIND, { format: "trip01-e5-names", names: {} }), FIND); assert.equal(applyCityNames(FIND, { format: "other", cities: { Q225515: "x" } }), FIND);
  assert.deepEqual(searchOthers(out, "캉가스").map((c) => c.id), ["Q225515"]);
});

test("searchRegions: 지방 이름으로 그 지방의 여행지를 찾는다(D-136)", () => {
  // 고정 입력: data/cities.json.gz와 data/regions.json.gz(2026-12-25)에서 필요한 칸만 옮겼다
  const AND = "Q5783", CLM = "Q5748", CYL = "Q5739", BAL = "Q107356467";
  const cities = [
    { id: "Q8717", n: { ko: "세비야" }, dest: { tier: 1, rank: 5 }, region: { community: AND } }, { id: "Q8810", n: { ko: "그라나다" }, dest: { tier: 1, rank: 6 }, region: { community: AND } },
    { id: "Q8851", n: { ko: "말라가" }, dest: { tier: 1, rank: 9 }, region: { community: AND } }, { id: "Q5836", n: { ko: "톨레도" }, dest: { tier: 2, rank: 21 }, region: { community: CLM } },
    { id: "Q15681", n: { ko: "세고비아" }, dest: { tier: 2, rank: 39 }, region: { community: CYL } }, { id: "Q15695", n: { ko: "살라망카" }, dest: { tier: 2, rank: 18 }, region: { community: CYL } },
    { id: "Q8828", kind: "island", n: { ko: "마요르카섬" }, dest: { tier: 1, rank: 3 }, region: { community: BAL } }, { id: "Q8826", n: { ko: "팔마" }, island: "Q8828", region: { community: BAL } },
    { id: "Qx", n: { local: "Osuna" }, region: { community: AND }, pop: 17000 }]; // 여행지 목록에 없는 지자체는 지방 묶음에 넣지 않는다
  const regions = [{ id: AND, kind: "community", n: { local: "Andalucía", es: "Andalucía" } }, { id: CLM, kind: "community", n: { local: "Castilla-La Mancha", es: "Castilla-La Mancha" } },
    { id: CYL, kind: "community", n: { local: "Castilla y León", es: "Castilla y León" } }, { id: BAL, kind: "community", n: { local: "Illes Balears", es: "Islas Baleares" } },
    { id: "Qprov", kind: "province", n: { local: "Sevilla" } }];
  const ko = { [AND]: "안달루시아", [CLM]: "카스티야라만차", [CYL]: "카스티야 이 레온", [BAL]: "발레아레스 제도" };
  const ids = (q, opt = {}) => searchRegions(cities, regions, q, { ko, ...opt }).map((a) => [a.id, a.cities.map((c) => c.id)]);
  assert.deepEqual(ids("안달루시아"), [[AND, ["Q8717", "Q8810", "Q8851"]]]);                 // 여행지 목록의 곳만, 인기순
  const a = searchRegions(cities, regions, "안달루", { ko })[0]; assert.equal(a.name, "안달루시아"); assert.equal(a.local, "Andalucía"); assert.equal(a.region, true);
  assert.deepEqual(ids("andalucia"), ids("안달루시아")); assert.deepEqual(ids("ANDALUCÍA"), ids("안달루시아")); // 현지어 이름, 대소문자·강세 부호를 가리지 않는다
  assert.deepEqual(ids("카스티야").map((x) => x[0]), [CYL, CLM]);                             // 여러 지방이 맞으면 여행지가 많은 지방부터
  assert.deepEqual(ids("라만차"), [[CLM, ["Q5836"]]]); assert.deepEqual(ids("카스티야이레온"), [[CYL, ["Q15695", "Q15681"]]]); // 띄어쓰기를 가리지 않는다
  assert.deepEqual(ids("발레아레스"), [[BAL, ["Q8828"]]]); assert.deepEqual(ids("baleares"), [[BAL, ["Q8828"]]]);            // 스페인어 이름으로도
  assert.deepEqual(ids("발레아레스", { kind: "city" }), []); assert.deepEqual(ids("발레아레스", { kind: "island" }), [[BAL, ["Q8828"]]]); // 종류로 거른다. 여행지가 없으면 내지 않는다
  assert.deepEqual(ids("안"), []); assert.deepEqual(ids(""), []); assert.deepEqual(ids("세비야"), []);                       // 한 글자, 빈 검색어, 주 이름은 찾지 않는다
  assert.deepEqual(searchRegions(cities, null, "안달루시아", { ko }).map((x) => x.id), [AND]);                                // 지방 목록이 없어도 한국어 이름으로 찾는다
  assert.deepEqual(searchRegions(cities, regions, "andalucia").map((x) => x.name), ["Andalucía"]);                            // 한국어 이름 표가 없으면 현지어 이름을 쓴다
});

test("다른 표기 표(D-137): 표기를 alt에 붙이고 입력은 바꾸지 않는다. 표가 없거나 모르는 꼴이면 그대로다", () => {
  const file = { format: "trip01-alias", version: 1, generated: "2026-12-25", cities: { Q8810: ["그라나다시"], Q8828: ["마요르까", " ", 3], Qnone: ["없는 곳"] }, places: { a: ["알함브라", "알함브라 궁전"] } };
  const out = applyAlias(C, file, "cities");
  assert.deepEqual(out.find((c) => c.id === "Q8810").alt, ["그라나다시"]);
  assert.deepEqual(out.find((c) => c.id === "Q8828").alt, ["마요르까"]); // 글이 아닌 값과 빈 값은 버린다
  assert.equal(out.find((c) => c.id === "Q1492"), C.find((c) => c.id === "Q1492")); // 표에 없는 곳은 같은 객체
  assert.equal(C.find((c) => c.id === "Q8810").alt, undefined);
  assert.deepEqual(applyAlias([{ id: "a", n: { ko: "알람브라" } }, { id: "b" }], file, "places").map((p) => p.alt), [["알함브라", "알함브라 궁전"], undefined]);
  assert.equal(applyAlias(C, null, "cities"), C); assert.equal(applyAlias(C, { format: "other", cities: {} }, "cities"), C); assert.equal(applyAlias(C, { format: "trip01-alias" }, "cities"), C);
});

test("여행지 찾기(D-137): 띄어쓰기를 가리지 않고, 다른 표기로도 찾는다", () => {
  const cities = applyAlias(C.concat([
    { id: "Qsdc", n: { ko: "산티아고데콤포스텔라", en: "Santiago de Compostela" }, lat: 42.88, lon: -8.54, pop: 98000, region: { community: "Q3908" }, wv: { en: "Santiago de Compostela" }, dest: { tier: 2, rank: 20 }, focus: [], hl: [{ id: "g", n: { ko: "구엘 공원" } }] },
    { id: "Qlin", n: { ko: "라리네아데라콘셉시온", es: "La Línea de la Concepción" }, lat: 36.16, lon: -5.35, pop: 63000, region: { community: "Q5783" } },
  ]), { format: "trip01-alias", cities: { Q8810: ["그라나다 시티"], Q8828: ["마요르까"], Qlin: ["라 리네아"] } }, "cities");
  const list = destinationList(cities), ids = (q) => filterDestinations(list, { q }).map((c) => c.id);
  assert.deepEqual(ids("산티아고 데 콤포스텔라"), ["Qsdc"]); // 붙여 쓴 이름을 띄어 쓴 검색어로
  assert.deepEqual(ids("santiagode"), ["Qsdc"]);            // 띄어 쓴 이름을 붙여 쓴 검색어로
  assert.deepEqual(ids("구엘공원"), ["Qsdc"]);               // 대표 명소 이름도 같다
  assert.deepEqual(ids("마요르까"), ["Q8828"]); assert.deepEqual(ids("그라나다시티"), ["Q8810"]); // 다른 표기
  assert.deepEqual(ids("마요르"), ["Q8828"]); assert.deepEqual(ids("세비아"), []);
  assert.deepEqual(searchOthers(cities, "라리네아").map((c) => c.id), ["Qlin"]); assert.deepEqual(searchOthers(cities, "la linea de la").map((c) => c.id), ["Qlin"]);
  assert.deepEqual(searchOthers(cities, "라 리네아 데 라 콘셉시온").map((c) => c.id), ["Qlin"]);
  // 띄어쓰기까지 맞는 곳이 인구가 적어도 앞에 온다(낱말 경계를 넘어 걸린 곳은 뒤)
  const sant = [{ id: "Qa", n: { local: "Sant Adrià de Besòs" }, pop: 37000 }, { id: "Qb", n: { local: "Santa Fe" }, pop: 21000 }, { id: "Qc", n: { local: "Santa" }, pop: 20000 }];
  assert.deepEqual(searchOthers(sant, "santa").map((c) => c.id), ["Qc", "Qb", "Qa"]); assert.deepEqual(searchOthers(sant, "sant a").map((c) => c.id), ["Qc", "Qa", "Qb"]); // 이름 전체가 같은 곳(띄어쓰기 무시) → 띄어쓰기까지 맞는 곳 → 나머지
  const famous = [{ id: "a", city: "Q8810", n: { ko: "알람브라", local: "Alhambra" }, alt: ["알함브라", "알함브라 궁전"], pop: { sl: 96 } }, { id: "s", city: "Q1492", n: { ko: "사그라다 파밀리아" }, pop: { sl: 110 } }];
  assert.deepEqual(searchByPlace(cities, famous, "알함브라궁전").map((x) => [x.c.id, x.place.id]), [["Q8810", "a"]]);
  assert.deepEqual(searchByPlace(cities, famous, "사그라다파밀리아").map((x) => x.c.id), ["Q1492"]);
  assert.deepEqual(searchByPlace(cities, famous.map(({ alt, ...p }) => p), "알함브라"), []); // 표기를 붙이지 않으면 찾지 못한다
});
