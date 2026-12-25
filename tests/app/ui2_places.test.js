// 2판 장소 모드의 순수 함수(T-078 5단계): 머리말, 도시 소개 한 줄, 범주 칩, 추천 두 묶음과 근거, 확인 필요, 그 밖에 고른 곳, 지도 핀, 직접 추가 입력
import { test } from "node:test";
import assert from "node:assert/strict";
import { ALL_LIMIT, PIN_LIMIT, BALANCE_LABEL, placesEyebrow, cityIntro, matchesCat, categoryChips, rowChecks, listChecks, recGroups, allWhy, rowView, farText, FAR_FROM_CENTER_M, extraIds, pinsOf, pickedCount, parseCustom, allCountText } from "../../app/src/ui2/placesmodel.js";
import { hoursView } from "../../app/src/ui2/placemodel.js";
import { recommend } from "../../app/src/engines/e2.js";
import { addCustomPlace, emptyPlan } from "../../app/src/state/plan.js";

// 고정 입력: data/places_tier1.json.gz(2026-11-25 기준)의 마드리드 장소에서 필요한 칸만 옮겼다(한 줄 설명은 data/e5/lines.json.gz, 2026-11-15 생성)
const PRADO = { id: "Q160112", cv: "match", ver: true, n: { local: "Museo del Prado", es: "Museo del Prado", en: "Museo del Prado", ko: "프라도 미술관" }, lat: 40.413889, lon: -3.692222, cat: ["museum"], her: ["Q23712"], hrs: "Mon-Sat 10:00-20:00, Sun 10:00-19:00", pop: { sl: 80, pv: { en: 12111, es: 6093 }, en_share: 0.665 }, desc: [{ src: "wikidata", lang: "ko", text: "스페인 마드리드의 국립미술관" }], tier: 1, city: "Q2807", line: "프라도 미술관은 마드리드 중심부에 있는 스페인의 주요 국립 미술관으로, 정식 이름은 국립 프라도 미술관(Museo Nacional del Prado)이다." };
const REINA = { id: "Q460889", cv: "match", ver: true, n: { local: "Museo Nacional Centro de Arte Reina Sofía", es: "Museo Nacional Centro de Arte Reina Sofía", en: "Museo Nacional Centro de Arte Reina Sofía", ko: "국립 소피아 왕비 예술센터(레이나 소피아 국립미술센터)" }, lat: 40.408189, lon: -3.694494, cat: ["museum", "heritage"], her: ["Q23712"], hrs: "Mon Wed-Sat 10:00-21:00, Sun 10:00-19:00", pop: { sl: 46, pv: { en: 4370, es: 2222 }, en_share: 0.663 }, desc: [], tier: 1, city: "Q2807" };
const PALACIO = { id: "Q171517", cv: "match", ver: true, n: { local: "Palacio Real de Madrid", es: "Palacio Real de Madrid", en: "Royal Palace of Madrid", ko: "마드리드 왕궁" }, lat: 40.41674, lon: -3.713622, cat: ["museum", "heritage"], her: ["Q23712"], hrs: "Oct-Mar daily 10:00-18:00", pop: { sl: 45, pv: { en: 14886, es: 8821 }, en_share: 0.628 }, desc: [], tier: 1, city: "Q2807" };
const SOL = { id: "Q427163", cv: "match", ver: true, n: { local: "Puerta del Sol", es: "Puerta del Sol", en: "Puerta del Sol", ko: "푸에르타 델 솔" }, lat: 40.41694, lon: -3.70361, cat: ["square"], her: [], hrs: null, pop: { sl: 34, pv: { en: 4099, es: 4351 }, en_share: 0.485 }, desc: [{ src: "wikidata", lang: "es", text: "plaza de Madrid" }, { src: "wikidata", lang: "en", text: "square in Madrid, Spain" }], tier: 1, city: "Q2807" };
const BERNA = { id: "Q164027", cv: "match", ver: true, n: { local: "Bernabéu", es: "Estadio Santiago Bernabéu", en: "Bernabéu", ko: "에스타디오 산티아고 베르나베우" }, lat: 40.453, lon: -3.688265, cat: ["activity"], her: [], hrs: null, pop: { sl: 81, pv: { en: 39635, es: 13160 }, en_share: 0.751 }, desc: [], tier: 1, city: "Q2807" };
const RAE = { id: "Q11993457", cv: "match", ver: true, n: { local: "Real Academia Española", es: "Real Academia Española", en: "Royal Spanish Academy", ko: "스페인 왕립 학술원" }, lat: 40.41502, lon: -3.69091, cat: ["museum"], her: [], hrs: null, pop: { sl: 45, pv: { en: 2177, es: 7306 }, en_share: 0.23 }, desc: [], tier: 1, city: "Q2807" };
// 2등급, 검증되지 않음(data/places_tier2/Q2807.json.gz)
const TXAKO = { id: "Q140645274", cv: "single", ver: false, n: { local: "Txakolina Cava Baja", es: "Txakolina Cava Baja", en: "Txakolina Cava Baja" }, lat: 40.412454, lon: -3.70928, cat: ["restaurant"], her: [], hrs: null, pop: { sl: 0, pv: null }, desc: [], tier: 2, city: "Q2807" };
const CATS = [
  { id: "heritage", ko: "유적·기념물", desc: "성, 궁전" }, { id: "religious", ko: "종교 건축" }, { id: "museum", ko: "박물관·미술관", desc: "박물관, 미술관, 갤러리" }, { id: "nature", ko: "자연·전망" },
  { id: "park", ko: "공원·정원" }, { id: "beach", ko: "해변" }, { id: "square", ko: "광장·거리" }, { id: "market", ko: "시장·쇼핑" },
  { id: "restaurant", ko: "식당" }, { id: "cafe", ko: "카페·바" }, { id: "lodging", ko: "숙박" }, { id: "activity", ko: "체험·공연" },
];
const MADRID = { id: "Q2807", n: { ko: "마드리드", local: "Madrid", es: "Madrid" }, ko: { summary: "마드리드는 스페인의 수도이자 가장 큰 도시다. 대로와 광장, 기념물, 미술관과 박물관 등 문화·건축 유산이 있고 축구팀으로도 알려져 있다. 음식과 새벽까지 이어지는 밤 문화로도 이름나 있다." } };
const SEVILLA = { id: "Q8717", n: { ko: "세비야" }, ko: { summary: "세비야는 안달루시아의 주도로, 인구 68만 5천 명 이상(2021년)인 스페인 제4의 도시다. 아랍 시대와 대항해 시대의 유산이 남아 있고 플라멩코로 알려져 있다." } };
const ALL = [PRADO, REINA, PALACIO, SOL, BERNA, RAE];

test("장소 모드: 상수(1판 S3의 표시 수, 추천 기준 이름)", () => {
  assert.equal(ALL_LIMIT, 300);
  assert.ok(PIN_LIMIT > 0);
  assert.deepEqual(BALANCE_LABEL.map(([k]) => k), ["landmark", "balance", "other"]);
  assert.deepEqual(BALANCE_LABEL.map(([, v]) => v), ["대표 명소 중심", "균형", "취향 중심"]);
});

test("장소 모드: 머리말과 도시 소개 한 줄", () => {
  assert.equal(placesEyebrow({ cityId: "Q2807", first: 1, last: 3, count: 3, nights: 2 }), "1–3일째 이야기 · 가 볼 곳");
  assert.equal(placesEyebrow({ cityId: "Q5836", first: 4, last: 4, count: 1, nights: 0 }), "4일째 이야기 · 가 볼 곳");
  assert.equal(placesEyebrow({ cityId: "Q1", first: null, last: null, count: 0 }), "가 볼 곳"); // 날짜가 없는 여행지
  assert.equal(placesEyebrow(undefined), "가 볼 곳");
  // 한국어 여행지 소개(E5)의 첫 문장. 숫자 속 마침표와 괄호에서는 자르지 않는다
  assert.equal(cityIntro(MADRID), "마드리드는 스페인의 수도이자 가장 큰 도시다.");
  assert.equal(cityIntro(SEVILLA), "세비야는 안달루시아의 주도로, 인구 68만 5천 명 이상(2021년)인 스페인 제4의 도시다.");
  assert.equal(cityIntro({ ko: { summary: "인구는 3.5만 명이다. 둘째 문장." } }), "인구는 3.5만 명이다.");
  assert.equal(cityIntro({ ko: { summary: "마침표 없는 소개" } }), "마침표 없는 소개");
  // 한국어 소개가 없으면 비운다(영문 원문은 쓰지 않는다)
  assert.equal(cityIntro({ wv: { lead: "Madrid is the capital." } }), "");
  assert.equal(cityIntro(null), "");
});

test("장소 모드: 범주 칩(앱 데이터 순서, 수, 수 0은 빼되 고른 범주는 남긴다)", () => {
  assert.equal(matchesCat(REINA, "heritage"), true); assert.equal(matchesCat(REINA, "square"), false); assert.equal(matchesCat(REINA, null), true);
  const chips = categoryChips(ALL, CATS);
  assert.deepEqual(chips.map((c) => [c.id, c.n]), [["heritage", 2], ["museum", 4], ["square", 1], ["activity", 1]]);
  assert.equal(chips[0].ko, "유적·기념물"); assert.equal(chips[0].desc, "성, 궁전");
  assert.deepEqual(categoryChips(ALL, CATS, "beach").map((c) => [c.id, c.n]), [["heritage", 2], ["museum", 4], ["beach", 0], ["square", 1], ["activity", 1]]);
  // 범주가 겹친 장소는 한 번만 센다
  assert.deepEqual(categoryChips([{ cat: ["museum", "museum"] }], CATS).map((c) => [c.id, c.n]), [["museum", 1]]);
  assert.deepEqual(categoryChips([], CATS), []);
});

test("장소 모드: 확인 필요(영업시간 정보 없음, 검증되지 않은 장소)", () => {
  assert.deepEqual(rowChecks(PRADO), []);
  assert.deepEqual(rowChecks(SOL), ["영업시간 정보 없음"]);
  assert.deepEqual(rowChecks(TXAKO), ["영업시간 정보 없음", "검증되지 않은 장소"]);
  assert.deepEqual(rowChecks({ hrs: "  " }), ["영업시간 정보 없음"]);
  assert.deepEqual(rowChecks(null), []);
});

test("장소 모드: 목록 줄에는 '영업시간 정보 없음'을 보이지 않는다(D-078 E7, 펼친 설명과 타임라인에만)", () => {
  assert.deepEqual(listChecks(PRADO), []);
  assert.deepEqual(listChecks(SOL), []);
  assert.deepEqual(listChecks(TXAKO), ["검증되지 않은 장소"]);
  assert.deepEqual(listChecks(null), []);
  // 펼친 설명은 그대로 영업시간 확인 필요를 보인다(placemodel.hoursView: 원문이 없으면 "정보 없음")
  assert.equal(hoursView(SOL).check, "정보 없음");
});

test("장소 모드: 추천 두 묶음(인기·취향)과 근거. 묶음과 수는 E2 결과 그대로(1판 S3와 같다)", () => {
  const recs = recommend(ALL, { tastes: ["museum"], dayCapacity: 4, days: 1, balance: "balance" });
  const g = recGroups(recs, { tastes: ["museum"], categories: CATS });
  assert.deepEqual(g.pop.map((r) => r.id), recs.filter((r) => r.bundle === "top").map((r) => r.p.id));
  assert.deepEqual(g.taste.map((r) => r.id), recs.filter((r) => r.bundle === "taste").map((r) => r.p.id));
  assert.equal(g.pop.length + g.taste.length, 4); assert.equal(g.pop.length, 2); // 하루 4곳 × 1일, 균형은 절반
  assert.equal(g.tasteTitle, "취향: 박물관·미술관");
  // 근거는 말로: 점수·순위는 넘기지 않는다
  for (const r of [...g.pop, ...g.taste]) { assert.ok(!("score" in r)); assert.ok(r.why.every((w) => typeof w === "string" && !/\d/.test(w))); }
  // 인기 줄도 고른 취향에 들면 그 취향을 함께 적는다(1판 "대표 명소 · 취향 일치"), 유산 지정이면 "유산 지정"
  // 경기장(베르나베우)은 "체험·공연" 취향을 고르지 않았으므로 추천에 없다(D-117)
  assert.deepEqual(g.pop.map((r) => [r.id, r.why]), [["Q160112", ["인기", "취향: 박물관·미술관", "유산 지정"]], ["Q171517", ["인기", "취향: 박물관·미술관", "유산 지정"]]]);
  assert.deepEqual(g.taste.map((r) => [r.id, r.why]), [["Q11993457", ["취향: 박물관·미술관"]], ["Q460889", ["취향: 박물관·미술관", "유산 지정"]]]);
  // "체험·공연"을 함께 고르면 경기장이 인기 묶음의 맨 앞에 나온다
  const gAct = recGroups(recommend(ALL, { tastes: ["museum", "activity"], dayCapacity: 4, days: 1, balance: "balance" }), { tastes: ["museum", "activity"], categories: CATS });
  assert.deepEqual(gAct.pop.map((r) => r.id), ["Q164027", "Q160112"]);
  // 취향 중심(인기 1/4). 범주가 둘인 장소는 고른 취향을 장소의 범주 순서대로 적는다. 묶음 머리는 앱 데이터의 범주 순서
  const g2 = recGroups(recommend(ALL, { tastes: ["museum", "heritage"], dayCapacity: 4, days: 1, balance: "other" }), { tastes: ["museum", "heritage"], categories: CATS });
  assert.equal(g2.pop.length, 1); assert.equal(g2.taste.length, 3);
  assert.equal(g2.tasteTitle, "취향: 유적·기념물, 박물관·미술관");
  assert.deepEqual(g2.taste.find((r) => r.id === "Q171517").why, ["취향: 박물관·미술관, 유적·기념물", "유산 지정"]);
  // 취향을 고르지 않았으면 모두 인기
  const g3 = recGroups(recommend(ALL, { tastes: [], dayCapacity: 4, days: 1 }), { tastes: [], categories: CATS });
  assert.equal(g3.taste.length, 0); assert.equal(g3.pop.length, 4); assert.ok(g3.pop.every((r) => r.why.join() === "인기" || r.why.join() === "인기,유산 지정"));
  assert.deepEqual(recGroups([], {}), { pop: [], taste: [], tasteTitle: "취향: " });
});

test("장소 모드: 전체 후보 줄의 근거와 장소 줄", () => {
  assert.deepEqual(allWhy(PRADO, CATS), ["박물관·미술관", "해외 대표 명소", "유산 지정"]);
  assert.deepEqual(allWhy(SOL, CATS), ["광장·거리"]); // 영어 조회 비중 0.485 < 0.5: 해외 대표 명소가 아니다
  assert.deepEqual(allWhy(REINA, CATS), ["박물관·미술관", "유적·기념물", "해외 대표 명소", "유산 지정"]);
  const custom = Object.values(addCustomPlace(emptyPlan(), { name: "숙소", lat: 40.42, lon: -3.7, cityId: "Q2807" }).custom)[0];
  assert.deepEqual(allWhy(custom, CATS), ["직접 추가"]);
  const r = rowView(REINA, ["인기"]);
  assert.equal(r.title, "국립 소피아 왕비 예술센터"); // 괄호 속 다른 이름은 뺀다
  assert.equal(r.local, "Museo Nacional Centro de Arte Reina Sofía");
  assert.equal(r.line, null); // 한 줄 설명도 Wikidata 설명도 없다
  assert.deepEqual(rowView(PRADO).line, { text: PRADO.line, lang: "ko" });
  assert.deepEqual(rowView(SOL).line, { text: "square in Madrid, Spain", lang: "en" }); // 한국어가 없으면 Wikidata 설명 원문(영어 → 스페인어)
  assert.deepEqual(rowView(SOL, ["", null, "광장·거리"]).why, ["광장·거리"]);
  assert.deepEqual(rowView(TXAKO).checks, ["검증되지 않은 장소"]); // 목록 줄에는 영업시간 정보 없음을 보이지 않는다(D-078 E7)
  assert.deepEqual(rowView(SOL).checks, []);
});

test("장소 모드: 그 밖에 고른 곳(목록에 없는 이 도시의 고른 곳, 빼도 이 보기에서는 남는다)", () => {
  const plan = addCustomPlace({ ...emptyPlan(), selection: ["Q160112", "Q140645274", "Q5836x"] }, { name: "숙소", lat: 40.42, lon: -3.7, cityId: "Q2807" });
  const cid = plan.selection[3];
  const lookup = new Map([PRADO, TXAKO, { id: "Q5836x", city: "Q5836", cat: [] }].map((p) => [p.id, p]));
  const getPlace = (id) => lookup.get(id) || plan.custom[id];
  const city = { id: "Q2807" };
  assert.deepEqual(extraIds({ selection: plan.selection, listed: new Set(["Q160112"]), getPlace, city }), ["Q140645274", cid]); // 다른 도시(Q5836x)는 빼고 직접 추가는 넣는다
  // 검색어가 있으면 그 이름에 맞는 곳만
  assert.deepEqual(extraIds({ selection: plan.selection, listed: new Set(), getPlace, city, query: "txako" }), ["Q140645274"]);
  // 앞서 보인 줄(sticky)은 고른 곳에서 빼도 그 차례에 남고, 새로 고른 곳은 뒤에 붙는다
  assert.deepEqual(extraIds({ selection: ["Q160112"], listed: new Set(), getPlace, city, sticky: ["Q140645274"] }), ["Q140645274", "Q160112"]);
  // 모르는 장소(도시 파일을 읽기 전)는 넣지 않는다
  assert.deepEqual(extraIds({ selection: ["Qnone"], listed: new Set(), getPlace, city }), []);
  assert.equal(pickedCount(plan.selection, getPlace, city), 3);
  assert.equal(pickedCount(plan.selection, getPlace, { id: "Q5836" }), 1);
  // 섬 여행지는 소속 지자체의 장소를 센다(dest.inDest)
  assert.equal(pickedCount(["Q140645274"], getPlace, { id: "isle", members: ["Q2807"] }), 1);
});

test("장소 모드: 지도 핀(목록 앞 limit곳, 그 밖에 고른 곳, 범주 칩에 들지 않는 핀은 흐리게)", () => {
  const picked = new Set(["Q160112", "Q140645274"]);
  const pins = pinsOf({ main: [PRADO, SOL, REINA], extra: [TXAKO], cat: "museum", picked });
  assert.deepEqual(pins.map((p) => [p.id, p.picked, p.dim]), [["Q160112", true, false], ["Q427163", false, true], ["Q460889", false, false], ["Q140645274", true, true]]);
  assert.equal(pins[2].name, "국립 소피아 왕비 예술센터");
  assert.ok(pinsOf({ main: [PRADO], cat: null }).every((p) => !p.dim));
  // main·context는 앞 limit곳, 같은 장소는 한 번, 좌표가 없으면 뺀다
  const many = Array.from({ length: 10 }, (_, i) => ({ id: "x" + i, n: { local: "x" + i }, lat: 40 + i / 100, lon: -3.7, cat: [i % 2 ? "museum" : "park"] }));
  const lim = pinsOf({ main: many.filter((p) => p.cat[0] === "museum"), context: many, cat: "museum", limit: 3 });
  assert.deepEqual(lim.map((p) => p.id), ["x1", "x3", "x5", "x0", "x2"]); // 맞는 곳 3 + 둘레(흐림) 앞 3곳 가운데 겹치지 않는 곳
  assert.deepEqual(lim.map((p) => p.dim), [false, false, false, true, true]);
  assert.deepEqual(pinsOf({ main: [{ id: "n", lat: null, lon: 1 }, PRADO, PRADO] }).map((p) => p.id), ["Q160112"]);
});

test("장소 모드: 직접 추가 입력(1판 S4와 같은 조건)", () => {
  assert.deepEqual(parseCustom({ name: " 숙소 ", lat: "40.4168", lon: "-3.7038" }), { ok: true, value: { name: "숙소", lat: 40.4168, lon: -3.7038 } });
  assert.deepEqual(parseCustom({ name: "숙소", lat: "40.41, -3.70", lon: "-3.70" }).value, { name: "숙소", lat: 40.41, lon: -3.7 }); // 1판과 같이 parseFloat로 읽는다
  for (const bad of [{ name: "", lat: "1", lon: "2" }, { name: "  ", lat: "1", lon: "2" }, { name: "a", lat: "", lon: "2" }, { name: "a", lat: "1", lon: "x" }, {}]) assert.equal(parseCustom(bad).ok, false, JSON.stringify(bad));
  // 만든 장소는 1판과 같은 모양(사용자 추가, 고른 곳에 들어간다)
  const p = addCustomPlace(emptyPlan(), { ...parseCustom({ name: "숙소", lat: "40.42", lon: "-3.7" }).value, cityId: "Q2807" });
  const c = Object.values(p.custom)[0];
  assert.equal(c.cv, "user"); assert.equal(c.city, "Q2807"); assert.deepEqual(p.selection, [c.id]); assert.equal(c.n.local, "숙소");
});

test("장소 모드: 전체 후보 수 글", () => {
  assert.equal(allCountText(18963, 300), "18,963곳 가운데 알려진 순 300곳");
  assert.equal(allCountText(31, 31), "31곳");
  assert.equal(allCountText(0, 0), "0곳");
});

test("장소 모드: 추천 제외 표의 장소는 추천 묶음에 없고, 전체 후보 줄에는 짧은 말을 확인 필요 맨 앞에 보인다 (D-090)", () => {
  const RAE_X = { ...RAE, norec: { kind: "not_sight", note: "스페인어 규범 기관", basis: "자료" } };
  const TX = { ...TXAKO, norec: { kind: "gone", note: "문을 닫음", basis: "추정" } };
  assert.deepEqual(listChecks(RAE_X), ["볼거리가 아님"]);
  assert.deepEqual(listChecks(TX), ["지금은 없는 곳", "검증되지 않은 장소"]);
  assert.deepEqual(rowView(RAE_X, allWhy(RAE_X, CATS)).checks, ["볼거리가 아님"]);
  // 추천 6곳을 요청해도 제외 장소는 나오지 않는다(후보 6곳 가운데 4곳. 경기장도 "체험·공연" 취향이 없어 빠진다, D-117)
  const recs = recommend([PRADO, REINA, PALACIO, SOL, BERNA, RAE_X], { tastes: ["museum"], limit: 6 });
  const g = recGroups(recs, { tastes: ["museum"], categories: CATS });
  assert.equal(recs.length, 4); assert.ok(![...g.pop, ...g.taste].some((r) => r.id === RAE.id));
  // 직접 담은 제외 장소는 "그 밖에 고른 곳"으로 남는다(추천 목록에 없으므로)
  const get = (id) => [PRADO, REINA, PALACIO, SOL, BERNA, RAE_X].find((p) => p.id === id);
  assert.deepEqual(extraIds({ selection: [PRADO.id, RAE.id], listed: new Set(recs.map((r) => r.p.id)), getPlace: (id) => ({ ...get(id), city: "Q2807" }), city: MADRID }), [RAE.id]);
});

test("장소 줄: 여행지 중심에서 30km 넘게 떨어진 곳은 거리를 적는다. 섬 여행지와 가까운 곳에는 적지 않는다 (D-127)", () => {
  // 고정 입력: data/cities.json.gz와 data/places_tier1.json.gz(2026-12-25 기준)의 카세레스와 그 장소 2곳, 마요르카섬의 좌표
  const CACERES = { id: "Q15678", n: { ko: "카세레스" }, lat: 39.473056, lon: -6.371111 };
  const SIERRA = { id: "Q15277734", n: { local: "Sierra de San Pedro" }, city: "Q15678", lat: 39.287953, lon: -6.742553, cat: ["nature"], her: [], pop: { sl: 8 } };
  const SANTA = { id: "Q2942653", n: { local: "Iglesia de Santa María" }, city: "Q15678", lat: 39.474552, lon: -6.370051, cat: ["religious"], her: [], pop: { sl: 11 } };
  const MALLORCA = { id: "Q8828", kind: "island", n: { ko: "마요르카섬" }, lat: 39.566667, lon: 2.649722 };
  assert.equal(FAR_FROM_CENTER_M, 30000);
  assert.equal(farText(SIERRA, CACERES), "중심에서 약 38km");
  assert.equal(farText(SANTA, CACERES), ""); // 중심에서 200m쯤
  assert.equal(farText({ ...SIERRA, lat: 39.9, lon: 3.1 }, MALLORCA), ""); // 섬 여행지는 섬 전체가 범위다
  assert.equal(farText(SIERRA, null), ""); assert.equal(farText({ id: "x" }, CACERES), ""); assert.equal(farText(null, CACERES), "");
  assert.equal(rowView(SIERRA, ["인기"], CACERES).far, "중심에서 약 38km");
  assert.equal(rowView(SIERRA, ["인기"]).far, ""); assert.equal(rowView(SANTA, [], CACERES).far, "");
});
