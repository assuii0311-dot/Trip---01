// 2판 일정 모드의 순수 함수(T-078 3단계): 타임라인 구간과 높이 배치, 확인 필요, 대표 장소 이름, 하루 요약, 이동 글자, 도시 사이 이동 카드, 비용 막대
import { test } from "node:test";
import assert from "node:assert/strict";
import { hhmm, hhmmStart, hhmmSpan, dur, dist, eur, eurRange, FLAG_REASON, checkReasons, softReasons, itinerarySoft, genSummary, dayLoad, placementMap, placementText, FLAG_REASON_DAYLIGHT, flagReason, reasonKo, REASON_DARK, daylightText, CAR_NOTE, GAP_NOTE, edgeNote, mealMark, MEAL_MARK, itineraryChecks, placeLocal, placeTitle, pickNames, dayPlaceIds, dayTitle, cityLine, dayStats, longTravel, longTravelText, LONG_TRAVEL_DAY_MIN, LONG_TRAVEL_LEG_MIN, dayEndMin, daySegments, timelineScale, layoutTimeline, confTag, legView, intercityView, moveOf, moveView, MOVE_ALLOW_KO, costRows, costSummary, hhmmEnd, fixedReasons, dayEdge, ARRIVE_ALLOW_MIN, legSubLines, legMinPx, backOf, dayTripView, DAYTRIP_SHORT_MIN, BACK_NOTE, MOVE_NOTE, BUS_NOTE, GAP_NOTE_BUS, retSubLines, freeLabel, legLimits, snapDepart, DEPART_STEP_MIN, MOVE_NOTE_SET, moveLeadNote, backSetNote } from "../../app/src/ui2/daymodel.js";

// 고정 입력: 1판으로 만든 마드리드 여행의 2일차(2027-05-02) 일정 생성 결과에서 옮겼다(T-078 2단계 plan.json). 장소 이름·사이트링크 수는 data/places_tier1(2026-11-25 기준)
const P = {
  Q1140249: { id: "Q1140249", n: { local: "Templo de Debod", es: "Templo de Debod", en: "Temple of Debod" }, cat: ["museum"], ver: true, pop: { sl: 30 } },
  Q1367970: { id: "Q1367970", n: { local: "Palacio de la Moncloa", es: "Palacio de la Moncloa", en: "Palace of Moncloa" }, cat: ["heritage"], ver: true, pop: { sl: 31 } },
  Q164027: { id: "Q164027", n: { local: "Bernabéu", es: "Estadio Santiago Bernabéu", en: "Bernabéu", ko: "에스타디오 산티아고 베르나베우" }, cat: ["activity"], ver: true, pop: { sl: 81 } },
  Q460889: { id: "Q460889", n: { local: "Museo Nacional Centro de Arte Reina Sofía", ko: "국립 소피아 왕비 예술센터(레이나 소피아 국립미술센터)" }, cat: ["museum", "heritage"], ver: true, pop: { sl: 46 } },
  Q171517: { id: "Q171517", n: { local: "Palacio Real de Madrid", ko: "마드리드 왕궁" }, cat: ["museum", "heritage"], ver: false, pop: { sl: 45 } },
};
const get = (id) => P[id] || null;
const taxi = (min, m) => ({ mode: "taxi", min, m, confidence: "estimate", alternatives: [{ mode: "transit", min: min + 13, confidence: "estimate" }, { mode: "walk", min: min * 3, m, confidence: "estimate" }] });
const DAY2 = {
  date: "2027-05-02", cityId: "Q2807", origin: { lat: 40.416944, lon: -3.703333, name: "마드리드" },
  items: [
    { kind: "place", id: "Q1140249", start: 600, end: 780, dwell: 180, travel: taxi(7, 1834), flag: null, fixed: false },
    { kind: "meal", meal: "lunch", start: 780, end: 855 },
    { kind: "place", id: "Q1367970", start: 866, end: 1001, dwell: 135, travel: taxi(11, 3454), flag: "no_hours", fixed: false },
    { kind: "place", id: "Q164027", start: 1018, end: 1198, dwell: 180, travel: { mode: "walk", min: 17, m: 1300, confidence: "computed" }, flag: "no_hours", fixed: false },
  ],
  overflow: [], summary: { places: 3, travelMin: 35, walkM: 1300, start: 540, end: 1198, travelShare: 0.04, warn: false },
};

test("ui2 day: 표기(문서 04 9절)", () => {
  assert.equal(hhmm(600), "10:00"); assert.equal(hhmm(1478), "00:38"); // 24시를 넘으면 엔진과 같이 0시부터
  assert.equal(dur(11), "11분"); assert.equal(dur(80), "1시간 20분"); assert.equal(dur(120), "2시간");
  assert.equal(dist(900), "900m"); assert.equal(dist(1834), "1.8km");
  assert.equal(eur(1700), "€1,700"); assert.equal(eurRange(1700, 2520), "€1,700~2,520"); assert.equal(eurRange(15, 15), "€15"); assert.equal(eurRange(12, 18), "€12~18");
});

test("ui2 day: 확인 필요 이유와 일정 전체의 확인 필요", () => {
  assert.deepEqual(checkReasons(DAY2.items[0], P.Q1140249), []);
  // 영업시간 정보가 없는 곳은 확인 필요에 세지 않고 옅은 알림으로 따로 둔다(D-113)
  assert.deepEqual(checkReasons(DAY2.items[2], P.Q1367970), []); assert.deepEqual(softReasons(DAY2.items[2]), [FLAG_REASON.no_hours]);
  assert.deepEqual(softReasons({ kind: "place", flag: "closed_or_short" }), []); assert.deepEqual(softReasons({ kind: "meal", flag: "no_hours" }), []); assert.deepEqual(softReasons(null), []);
  assert.deepEqual(checkReasons({ kind: "place", flag: "closed_or_short" }, P.Q171517), [FLAG_REASON.closed_or_short, "검증되지 않은 장소"]);
  assert.equal(FLAG_REASON.closed_day, "쉬는 날일 수 있음"); assert.deepEqual(checkReasons({ kind: "place", flag: "closed_day" }, P.Q1367970), ["쉬는 날일 수 있음"]); // 사용자가 둔 날이 쉬는 날(D-099)
  assert.deepEqual(checkReasons({ kind: "place", flag: null }, P.Q171517), ["검증되지 않은 장소"]);
  const it = { days: [{ date: "2027-05-01", items: [{ kind: "place", id: "Q171517", flag: null }] }, DAY2] };
  assert.deepEqual(itineraryChecks(it, get).map((c) => [c.date, c.id]), [["2027-05-01", "Q171517"]]);
  assert.equal(itinerarySoft(it), 2); assert.equal(itinerarySoft(null), 0); // DAY2의 영업시간 정보가 없는 두 곳
  assert.deepEqual(itineraryChecks(null, get), []);
});

test("ui2 day: 장소 이름(병기, 대표 장소, 그날 제목, 도시 줄)", () => {
  assert.equal(placeLocal(P.Q171517), "Palacio Real de Madrid");
  assert.equal(placeLocal(P.Q1140249), ""); // 한국어 이름이 없어 현지어가 이름이 되면 원어 줄은 비운다
  assert.equal(placeLocal({ n: { ko: "사그라다 파밀리아", local: "Sagrada Família", ca: "Sagrada Família", es: "Sagrada Familia" } }), "Sagrada Família · Sagrada Familia");
  assert.equal(placeTitle(P.Q460889), "국립 소피아 왕비 예술센터"); // 괄호 속 다른 이름은 뺀다
  assert.deepEqual(dayPlaceIds(DAY2), ["Q1140249", "Q1367970", "Q164027"]);
  // 알려진 정도(사이트링크)가 높은 둘을 일정 순서대로
  assert.deepEqual(pickNames(dayPlaceIds(DAY2), get, 2), ["Palacio de la Moncloa", "에스타디오 산티아고 베르나베우"]);
  assert.deepEqual(pickNames(["Q1140249", "X", "Q1140249"], get, 3), ["Templo de Debod"]); // 모르는 장소와 겹침은 건너뛴다
  assert.equal(dayTitle(DAY2, get), "에스타디오 산티아고 베르나베우"); // 둘을 이으면 너무 길어 하나만
  assert.equal(dayTitle(DAY2, get, { maxLen: 60 }), "Palacio de la Moncloa · 에스타디오 산티아고 베르나베우");
  assert.equal(dayTitle({ items: [] }, get), "");
  const d3 = { cityId: "Q2807", items: [{ kind: "place", id: "Q460889" }, { kind: "place", id: "Q171517" }] };
  assert.equal(cityLine("Q2807", [DAY2, d3, { cityId: "Q5836", items: [{ kind: "place", id: "Q1140249" }] }], get), "에스타디오 산티아고 베르나베우 · 국립 소피아 왕비 예술센터 · 마드리드 왕궁");
  assert.equal(cityLine("Q5836", [], get, { fallbackIds: ["Q1140249"] }), "Templo de Debod"); // 일정이 없으면 고른 장소에서
  assert.equal(cityLine("Q8717", [DAY2], get), "");
});

test("ui2 day: 하루 요약과 하루 끝", () => {
  const s = dayStats(DAY2);
  assert.deepEqual([s.start, s.end, s.places, s.walkM, s.walkMin, s.travelMin, s.warn], [540, 1198, 3, 1300, 17, 35, false]);
  assert.equal(dayEndMin({}, {}), 22 * 60);
  assert.equal(dayEndMin({}, { dayEnd: "20:30" }), 20 * 60 + 30);
  assert.equal(dayEndMin({ edge: "depart", departAt: "18:00", departMode: "flight" }, {}), 15 * 60); // 비행기 3시간 여유(E4)
  assert.equal(dayEndMin({ edge: "depart", departAt: "10:00", departMode: "flight" }, { dayStart: "09:00" }), 9 * 60); // 하루 시작보다 앞서지 않는다
});

test("ui2 day: 타임라인 구간(이동 → 기다림 → 머묾, 식사, 끝의 빈 시간)", () => {
  const segs = daySegments(DAY2, { end: 22 * 60 });
  assert.deepEqual(segs.map((g) => [g.type, g.t0, g.t1]), [
    ["leg", 540, 547], ["wait", 547, 600], ["place", 600, 780], ["meal", 780, 855],
    ["leg", 855, 866], ["place", 866, 1001], ["leg", 1001, 1018], ["place", 1018, 1198], ["free", 1198, 1320],
  ]);
  assert.deepEqual(segs.filter((g) => g.type === "place").map((g) => g.no), [1, 2, 3]); // 지도 핀과 같은 번호(식사는 세지 않는다)
  assert.equal(segs[0].first, true); assert.equal(segs[4].first, false); assert.equal(segs[4].to, "Q1367970");
  assert.equal(daySegments(DAY2).at(-1).type, "place"); // 끝을 주지 않으면 빈 시간 없음
  assert.deepEqual(daySegments({ items: [] }), []);
  // 마지막 항목이 하루 끝을 넘으면 빈 시간 없음
  assert.equal(daySegments(DAY2, { end: 1100 }).at(-1).type, "place");
});

test("ui2 day: 타임라인 높이(최소 높이, 최대 높이, 비례)와 눈금", () => {
  const segs = daySegments(DAY2, { end: 22 * 60 });
  const size = (g) => (g.type === "place" ? { min: 48 } : g.type === "leg" ? { min: 28 } : g.type === "free" ? { min: 34, max: 96 } : g.type === "meal" ? { min: 36 } : { min: 0 });
  const L = layoutTimeline(segs, { k: 0.6, size });
  assert.deepEqual(L.segs.map((g) => g.h), [28, 31.8, 108, 45, 28, 81, 28, 108, 73.2]);
  // 위치는 앞 구간 높이의 합이다
  L.segs.forEach((g, i) => assert.equal(g.y, Math.round(L.segs.slice(0, i).reduce((a, x) => a + x.h, 0) * 10) / 10));
  assert.equal(L.height, Math.round(L.segs.reduce((a, g) => a + g.h, 0) * 10) / 10);
  // 블록 높이는 머무는 시간에 비례(0.6px/분), 짧은 이동은 최소 높이, 긴 빈 시간은 최대 높이
  assert.equal(L.segs[2].h, 180 * 0.6); assert.equal(L.segs[0].h, 28);
  assert.equal(layoutTimeline([{ type: "free", t0: 0, t1: 600 }], { k: 0.6, size }).segs[0].h, 96);
  // 눈금: 9시는 첫 구간의 맨 위, 10시는 기다림의 끝(= 블록 1의 맨 위), 11시는 블록 1 안의 1/3 자리
  const at = Object.fromEntries(L.ticks.map((x) => [x.t / 60, x.y]));
  assert.equal(at[9], 0); assert.equal(at[10], L.segs[2].y); assert.equal(at[11], Math.round((L.segs[2].y + 36) * 10) / 10);
  assert.deepEqual(L.segs[2].ticks, [{ t: 600, y: 0 }, { t: 660, y: 36 }, { t: 720, y: 72 }]);
  // 눈금은 시각 순이고 tickGap보다 가깝지 않다
  for (let i = 1; i < L.ticks.length; i++) { assert.ok(L.ticks[i].t > L.ticks[i - 1].t); assert.ok(L.ticks[i].y - L.ticks[i - 1].y >= 16); }
  // 6시간을 96px에 줄인 빈 시간에서는 가까운 눈금을 뺀다(16px 간격 → 한 시간 건너 하나)
  const F = layoutTimeline([{ type: "free", t0: 0, t1: 360 }], { k: 0.6, size, tickGap: 20 });
  assert.deepEqual(F.ticks.map((x) => x.t / 60), [0, 2, 4, 6]);
  assert.deepEqual(layoutTimeline([], { k: 1 }), { segs: [], ticks: [], height: 0 });
});

test("ui2 day: 타임라인 비율(1분의 높이)", () => {
  assert.equal(timelineScale(780, 300), 0.6); // 시트에 다 들지 않으면 최소 비율
  assert.equal(timelineScale(300, 300), 1);
  assert.equal(timelineScale(100, 900), 1.1);
  assert.equal(timelineScale(0, 300), 0.6);
});

test("ui2 day: 이동 막대 글자", () => {
  assert.equal(confTag({ confidence: "computed" }), "계산"); assert.equal(confTag({ confidence: "estimate" }), "추정"); assert.equal(confTag(null), "추정");
  const v = legView(DAY2.items[0].travel);
  assert.deepEqual(v, { mode: "taxi", main: "택시 7분 · 1.8km", tag: "추정", route: "", alts: "대중교통 20분 · 도보 21분", link: null, park: "" });
  // 차로 다니는 여행의 차량 구간(D-132): 주차 여유를 따로 적는다. 도시 간 차량 값처럼 park가 없는 차량은 적지 않는다
  const c = legView({ mode: "car", min: 21, m: 4300, confidence: "estimate", park: 10, alternatives: [{ mode: "walk", min: 56 }] });
  assert.deepEqual(c, { mode: "car", main: "차량 21분 · 4.3km", tag: "추정", route: "", alts: "도보 56분", link: null, park: "주차 10분 포함" });
  assert.deepEqual(legSubLines(c, ""), ["주차 10분 포함 · 대안 도보 56분"]); assert.equal(legView({ mode: "car", min: 21, m: 4300 }).park, "");
  const w = legView({ mode: "transit", min: 20, legs: [{ route: "74" }, { route: "L1" }], confidence: "estimate", link: "https://www.google.com/maps/dir/?api=1&origin=1,2&destination=3,4&travelmode=transit" });
  assert.equal(w.main, "대중교통 20분"); assert.equal(w.route, "74 → L1"); assert.ok(w.link.startsWith("https://www.google.com/maps/dir/"));
  assert.equal(legView(null), null);
});

test("ui2 day: 도시 사이 이동 카드(1판과 같은 링크)", () => {
  const cities = { Q5818: { id: "Q5818", n: { es: "Córdoba" }, lat: 37.88, lon: -4.78 }, Q8717: { id: "Q8717", n: { es: "Sevilla" }, lat: 37.39, lon: -5.99 } };
  const train = { mode: "train", min: 52, perDay: 45, confidence: "computed" }, car = { mode: "car", min: 106, km: 148.2, confidence: "computed" };
  const v = intercityView({ from: "Q5818", to: "Q8717", leg: { best: train, alternatives: [car], options: [car, train] } }, (id) => cities[id]);
  assert.deepEqual([v.best.label, v.best.time, v.best.perDay, v.best.tag], ["기차", "52분", "하루 약 45회", "계산"]);
  assert.deepEqual(v.alts.map((a) => [a.label, a.time, a.dist, a.tag]), [["차량", "1시간 46분", "148.2km", "계산"]]);
  assert.equal(v.hasTrain, true); assert.equal(v.hasEstimate, false);
  assert.equal(v.link, "https://www.google.com/maps/dir/?api=1&origin=C%C3%B3rdoba%2C%20Espa%C3%B1a&destination=Sevilla%2C%20Espa%C3%B1a&travelmode=transit");
  // 도시를 찾지 못하면 저장된 링크
  const est = { mode: "car", min: 64, km: 85, confidence: "estimate" };
  const u = intercityView({ from: "A", to: "B", leg: { best: est, alternatives: [], link: "https://example.invalid/x" } }, () => null);
  assert.equal(u.link, "https://example.invalid/x"); assert.equal(u.hasEstimate, true); assert.equal(u.best.tag, "추정"); assert.deepEqual(u.alts, []);
  assert.equal(intercityView(null), null);
  assert.deepEqual([v.best.via, v.best.viaShort, v.best.far, v.alts[0].via, v.alts[0].viaShort], ["", "", "", "", ""]); // 공항은 비행기에만 적는다
});

test("ui2 day: 이동 카드의 비행기에는 이용 공항을 적는다(D-097)", () => {
  // 고정 입력: E3 intercityLeg가 내는 비행기 선택지(바르셀로나 → 톨레도, 마드리드 → 바르셀로나. tests/app/e3.test.js와 같은 값)
  const far = { mode: "flight", min: 206, confidence: "estimate", airports: [{ iata: "BCN", name: "바르셀로나 엘프라트 공항" }, { iata: "MAD", name: "마드리드 바라하스 국제공항" }], accessExtra: 45 };
  const car = { mode: "car", min: 524, km: 699, confidence: "estimate" };
  const v = intercityView({ from: "A", to: "B", leg: { best: far, alternatives: [car], options: [car, far] } });
  assert.equal(v.best.via, "바르셀로나 엘프라트 공항(BCN) → 마드리드 바라하스 국제공항(MAD)"); assert.equal(v.best.viaShort, "BCN → MAD"); assert.equal(v.best.far, "공항이 멀어 45분을 더한 값");
  assert.deepEqual([v.best.label, v.best.time, v.best.tag], ["비행기", "3시간 26분", "추정"]);
  // 기차가 최적안이고 비행기가 대안일 때: 대안에는 코드만 쓴다. 공항이 가까우면 더한 시간을 적지 않는다
  const train = { mode: "train", min: 182, perDay: 27.8, confidence: "computed" };
  const nearF = { mode: "flight", min: 161, confidence: "estimate", airports: [{ iata: "MAD", name: "마드리드 바라하스 국제공항" }, { iata: "BCN", name: "바르셀로나 엘프라트 공항" }], accessExtra: 0 };
  const w = intercityView({ from: "A", to: "B", leg: { best: train, alternatives: [nearF], options: [train, nearF] } });
  assert.deepEqual([w.best.label, w.best.via], ["기차", ""]); assert.deepEqual(w.alts.map((a) => [a.label, a.time, a.viaShort, a.far]), [["비행기", "2시간 41분", "MAD → BCN", ""]]);
  assert.equal(intercityView({ from: "A", to: "B", leg: { best: { ...far, accessExtra: 72 }, alternatives: [] } }).best.far, "공항이 멀어 1시간 12분을 더한 값");
  // 공항을 모르는 비행기(섬 구간, 이 규칙 전에 만든 일정)와 이름이나 코드가 빠진 값
  const old = { mode: "flight", min: 138, confidence: "estimate" };
  assert.deepEqual([intercityView({ from: "A", to: "B", leg: { best: old, alternatives: [] } }).best.via, intercityView({ from: "A", to: "B", leg: { best: { ...old, airports: [{ iata: "PMI" }] }, alternatives: [] } }).best.via], ["", ""]);
  const noCode = intercityView({ from: "A", to: "B", leg: { best: { ...old, airports: [{ iata: "", name: "가 공항" }, { iata: "VGO", name: "" }], accessExtra: 0 }, alternatives: [] } }).best;
  assert.deepEqual([noCode.via, noCode.viaShort], ["가 공항 → VGO", "가 공항 → VGO"]);
  const blank = intercityView({ from: "A", to: "B", leg: { best: { ...old, airports: [{ iata: "", name: "" }, { iata: "MAD", name: "마드리드 바라하스 국제공항" }], accessExtra: 45 }, alternatives: [] } }).best;
  assert.deepEqual([blank.via, blank.viaShort, blank.far], ["", "", ""]); // 한쪽 공항의 이름과 코드가 모두 비면 적지 않는다
  const notFlight = intercityView({ from: "A", to: "B", leg: { best: { ...train, airports: far.airports, accessExtra: 45 }, alternatives: [] } }).best;
  assert.deepEqual([notFlight.via, notFlight.viaShort, notFlight.far], ["", "", ""]); // 비행기가 아닌 수단에는 적지 않는다
});

test("ui2 day: 비용 막대와 한 줄", () => {
  const cost = {
    days: [{ entry: { min: 10, max: 10 }, meals: { min: 40, max: 80 }, transit: { min: null, max: null, confidence: "none" }, taxi: null }],
    total: { entry: { min: 10, max: 10 }, meals: { min: 40, max: 80 }, lodging: null, transit: null, taxi: null },
    grand: { min: 50, max: 90 }, people: 2, tier: "mid", notes: [],
  };
  const rows = costRows(cost);
  assert.deepEqual(rows.map((r) => [r.key, r.missing ? r.reason : r.text]), [["lodging", "박 수를 정하면 더함"], ["transit", "요금표 입력 전"], ["taxi", "이용 없음"], ["entry", "€10"], ["meals", "€40~80"]]);
  const meals = rows.find((r) => r.key === "meals");
  assert.equal(meals.from, 0.5); assert.equal(meals.width, 0.5); // 가장 큰 값(80)을 폭 1로
  assert.deepEqual(costSummary(cost), { min: 50, max: 90, text: "€50~90", parts: ["입장", "식비"] });
  assert.equal(costSummary(null), null); assert.deepEqual(costRows(null), []);
});

test("ui2 day: 추천 제외 표의 장소가 일정에 있으면 확인 필요 맨 앞에 짧은 말을 보인다 (D-090)", () => {
  const Z = { id: "Q604921", ver: true, norec: { kind: "closed", note: "스페인 왕실의 사저", basis: "자료" } };
  assert.deepEqual(checkReasons({ kind: "place", flag: null }, Z), ["일반 관람 불가"]);
  assert.deepEqual(checkReasons({ kind: "place", flag: "no_hours" }, { ...Z, ver: false }), ["일반 관람 불가", "검증되지 않은 장소"]);
  const it = { days: [{ date: "2027-05-01", items: [{ kind: "place", id: "Q604921", flag: null }, { kind: "place", id: "ok", flag: null }] }] };
  assert.deepEqual(itineraryChecks(it, (id) => (id === "Q604921" ? Z : { id, ver: true })), [{ date: "2027-05-01", id: "Q604921", reasons: ["일반 관람 불가"] }]);
});

test("ui2 day: 이동일의 이동 블록(타임라인 맨 앞의 구간, 머리의 시작 시각, 블록과 이동 카드의 글. D-096)", () => {
  // 고정 입력의 하루를 이동일로 바꾼다: 09:00에 떠나 13:02에 도착(기차 182분 + 여유 60분), 항목은 도착 뒤로 242분 민다
  const mv = { start: 540, end: 782, mode: "train", min: 182, allow: 60 }, sh = 242;
  const ic = { from: "Q2807", to: "Q1492", leg: { best: { mode: "train", min: 182, perDay: 28, confidence: "computed" } } };
  const day = { ...DAY2, cityId: "Q1492", move: mv, intercity: ic, items: DAY2.items.map((it) => ({ ...it, start: it.start + sh, end: it.end + sh })), summary: { ...DAY2.summary, start: 782, end: 1198 + sh } };
  const names = { Q2807: "마드리드", Q1492: "바르셀로나" }, nameOf = (id) => names[id] || id;
  assert.equal(moveOf(day), mv);
  for (const bad of [null, {}, DAY2, { move: {} }, { move: { start: 540 } }, { move: { start: 540, end: 540 } }, { move: { start: "09:00", end: "13:02" } }]) assert.equal(moveOf(bad), null);
  // 머리의 시각 범위는 출발 시각부터. 도시 안 이동 합계는 그대로다
  const st = dayStats(day);
  assert.deepEqual([st.start, st.end, st.places, st.travelMin], [540, 1440, 3, 35]);
  assert.equal(dayStats(DAY2).start, 540); // 이동일이 아닌 날은 전과 같다
  // 타임라인: 맨 앞에 이동 블록, 그 뒤 구간은 도착 시각부터 전과 같은 차례로 이어진다
  const segs = daySegments(day, { end: 1440 });
  assert.deepEqual(segs.map((g) => [g.type, g.t0, g.t1]), [
    ["move", 540, 782], ["leg", 782, 789], ["wait", 789, 842], ["place", 842, 1022], ["meal", 1022, 1097],
    ["leg", 1097, 1108], ["place", 1108, 1243], ["leg", 1243, 1260], ["place", 1260, 1440],
  ]);
  assert.equal(segs[0].move, mv); assert.equal(segs[1].first, true);
  assert.deepEqual(segs.filter((g) => g.type === "place").map((g) => g.no), [1, 2, 3]); // 이동 블록은 장소 번호를 쓰지 않는다
  assert.ok(daySegments(DAY2, { end: 1320 }).every((g) => g.type !== "move"));
  assert.deepEqual(daySegments({ items: [], move: mv }), []); // 장소가 없는 날은 타임라인이 없다(이동 카드가 시각을 보인다)
  // 긴 이동 블록의 높이는 size의 위·아래 한도 안에 든다(화면: 64~120px)
  const L = layoutTimeline(segs, { k: 0.6, size: (g) => (g.type === "move" ? { min: 64, max: 120 } : {}) });
  assert.equal(L.segs[0].h, 120); assert.equal(L.segs[1].y, 120);
  // 블록과 이동 카드의 글
  const v = moveView(day, nameOf);
  assert.deepEqual(v, { mode: "train", from: "마드리드", to: "바르셀로나", route: "마드리드 → 바르셀로나", depart: "09:00", arrive: "13:02", range: "09:00–13:02", parts: "기차 3시간 2분 + 역을 오가는 여유 1시간", total: 242, tag: "추정", set: false, lead: 0, via: "" }); // set·lead: 떠나는 시각을 정했는가, 떠나기 전 구간의 항목 수(D-165)
  assert.deepEqual(MOVE_ALLOW_KO, { train: "역을 오가는 여유", flight: "공항을 오가는 여유", ferry: "항구를 오가는 여유", bus: "정류장을 오가는 여유" });
  assert.equal(moveView({ ...day, move: { ...mv, mode: "bus", min: 99, end: 699 } }, nameOf).parts, "버스 등 1시간 39분 + 정류장을 오가는 여유 1시간"); // 차 없는 여행의 도로 구간(D-146)
  assert.ok(MOVE_NOTE.includes("1시간까지 늦춥니다") && MOVE_NOTE.includes("도착한 뒤에 시작")); // 이동일은 떠나는 시각을 1시간까지만 늦춘다(D-145)
  assert.equal(moveView({ ...day, move: { ...mv, mode: "flight", min: 163, end: 763 } }, nameOf).parts, "비행기 2시간 43분 + 공항을 오가는 여유 1시간");
  assert.equal(moveView({ ...day, move: { ...mv, mode: "ferry", min: 400, end: 1000 } }, nameOf).parts, "배 6시간 40분 + 항구를 오가는 여유 1시간");
  // 비행기로 가는 날: 도시 간 구간의 비행기 선택지에 두 공항이 있으면 이용 공항을 적는다(D-128). 최적안이 아니어도, 선택지 목록에만 있어도 찾는다
  const fl = { mode: "flight", min: 163, confidence: "estimate", airports: [{ iata: "MAD", name: "마드리드 바라하스 국제공항" }, { iata: "BCN", name: "바르셀로나 엘프라트 공항" }], accessExtra: 0 };
  const flyDay = { ...day, move: { ...mv, mode: "flight", min: 163, end: 763 } };
  assert.equal(moveView({ ...flyDay, intercity: { ...ic, leg: { best: fl, alternatives: [] } } }, nameOf).via, "마드리드 바라하스 국제공항(MAD) → 바르셀로나 엘프라트 공항(BCN)");
  assert.equal(moveView({ ...flyDay, intercity: { ...ic, leg: { best: { mode: "train", min: 182, confidence: "computed" }, alternatives: [fl] } } }, nameOf).via, "마드리드 바라하스 국제공항(MAD) → 바르셀로나 엘프라트 공항(BCN)");
  assert.equal(moveView({ ...flyDay, intercity: { ...ic, leg: { best: { ...fl, airports: [{ iata: "MAD" }] }, alternatives: [] } } }, nameOf).via, ""); // 공항 하나만 알면 적지 않는다
  assert.equal(moveView(flyDay, nameOf).via, ""); // 구간 값이 없는 옛 일정
  assert.equal(moveView({ ...day, intercity: { ...ic, leg: { best: fl, alternatives: [] } } }, nameOf).via, ""); // 기차로 가는 날에는 공항을 적지 않는다
  // 여유가 없는 수단(차량): 계산 값이면 "계산", 추정 값이면 "추정". 여유가 있으면 늘 "추정"
  const car = { start: 540, end: 664, mode: "car", min: 124, allow: 0 };
  const cv = moveView({ ...day, move: car, intercity: { ...ic, leg: { best: { mode: "car", min: 124, km: 130, confidence: "computed" } } } }, nameOf);
  assert.deepEqual([cv.parts, cv.range, cv.tag, cv.total], ["차량 2시간 4분", "09:00–11:04", "계산", 124]);
  assert.equal(moveView({ ...day, move: car, intercity: { ...ic, leg: { best: { mode: "car", min: 124, confidence: "estimate" } } } }, nameOf).tag, "추정");
  assert.equal(moveView({ ...day, move: car, intercity: ic }, nameOf).tag, "추정"); // 카드의 수단과 다르면 계산이라 하지 않는다
  // 자정을 넘는 도착, 도시 사이 이동 카드가 없는 날, 이동 블록이 없는 날
  const late = moveView({ ...day, move: { start: 540, end: 1699, mode: "ferry", min: 1099, allow: 60 } }, nameOf);
  assert.deepEqual([late.depart, late.arrive, late.range], ["09:00", "다음 날 04:19", "09:00–다음 날 04:19"]);
  const bare = moveView({ cityId: "Q1492", move: mv, items: [] }, nameOf);
  assert.deepEqual([bare.from, bare.to, bare.route], ["", "바르셀로나", "바르셀로나까지 이동"]);
  assert.equal(moveView(DAY2, nameOf), null); assert.equal(moveView(null), null);
});

test("ui2 day: 끼니가 된 식당의 블록 표시(D-100)", () => {
  assert.equal(mealMark({ kind: "place", id: "r", meal: "lunch" }), "점심 식사"); assert.equal(mealMark({ kind: "place", id: "r", meal: "dinner" }), "저녁 식사");
  // 끼니 칸(장소를 정하지 않은 식사)과 끼니가 아닌 장소에는 붙지 않는다
  assert.equal(mealMark({ kind: "meal", meal: "lunch" }), ""); assert.equal(mealMark({ kind: "place", id: "p" }), ""); assert.equal(mealMark({ kind: "place", id: "p", meal: "snack" }), ""); assert.equal(mealMark(null), "");
  assert.deepEqual(Object.keys(MEAL_MARK), ["lunch", "dinner"]);
  // 끼니가 된 식당은 타임라인에서 식사 줄이 아니라 장소 블록이다(번호가 붙고 이동 구간이 앞에 온다)
  const day = { items: [{ kind: "place", id: "a", start: 600, end: 700, travel: { min: 10, mode: "walk" } }, { kind: "place", id: "r", start: 760, end: 850, meal: "lunch", travel: { min: 8, mode: "walk" } }, { kind: "meal", meal: "dinner", start: 1080, end: 1170 }] };
  const segs = daySegments(day, { end: 1320 });
  assert.deepEqual(segs.filter((g) => g.type === "place").map((g) => [g.id, g.no, mealMark(g.item)]), [["a", 1, ""], ["r", 2, "점심 식사"]]);
  assert.deepEqual(segs.filter((g) => g.type === "meal").map((g) => g.meal), ["dinner"]);
});

test("확인 필요 이유: 예약 시각보다 늦음, 하루 마감을 넘김, 그 시간에는 닫혀 있음(D-109, D-110)", () => {
  const p = { id: "x", ver: true };
  assert.equal(FLAG_REASON.closed_then, "그 시간에는 닫혀 있음");
  assert.deepEqual(checkReasons({ kind: "place", id: "x", flag: "closed_then", fixed: true }, p), ["그 시간에는 닫혀 있음"]);
  assert.deepEqual(checkReasons({ kind: "place", id: "x", flag: null, fixed: true, lateMin: 66 }, p), ["예약 시각보다 1시간 6분 늦음"]);
  assert.deepEqual(checkReasons({ kind: "place", id: "x", flag: "no_hours", fixed: true, lateMin: 20, overMin: 135 }, p), ["예약 시각보다 20분 늦음", "하루 마감을 넘김"]);
  assert.deepEqual(fixedReasons({ kind: "place", id: "x" }), []); assert.deepEqual(fixedReasons(null), []);
  assert.deepEqual(checkReasons({ kind: "place", id: "x", flag: null }, p), []);
  // 끝 시각: 자정을 넘으면 "다음 날", 자정은 24:00. 그 밖에는 hhmm과 같다
  // 시작 시각과 범위(D-133): 자정을 넘겨 시작하면 "다음 날"을 앞에 한 번만 적는다
  assert.equal(hhmmStart(1450), "다음 날 00:10"); assert.equal(hhmmStart(1439), "23:59"); assert.equal(hhmmStart(1440), "다음 날 00:00");
  assert.equal(hhmmSpan(540, 630), "09:00–10:30"); assert.equal(hhmmSpan(1410, 1455), "23:30–다음 날 00:15"); assert.equal(hhmmSpan(1380, 1440), "23:00–24:00"); assert.equal(hhmmSpan(1450, 1480), "다음 날 00:10–00:40");
  assert.equal(hhmmEnd(1455), "다음 날 00:15"); assert.equal(hhmmEnd(1440), "24:00"); assert.equal(hhmmEnd(735), "12:15"); assert.equal(hhmmEnd(735), hhmm(735));
});

test("첫날·마지막 날의 도착·출발 값: 입국 + 60분, 자정을 넘으면 23:59, 하루 여행은 둘 다, 출발 기준 마감은 하루 끝을 넘지 않는다(D-111)", () => {
  assert.equal(ARRIVE_ALLOW_MIN, 60);
  const trip = { timeIn: "13:10", timeOut: "19:30" };
  assert.deepEqual(dayEdge(trip, 0, 3), { edge: "arrive", arriveAt: "14:10" });
  assert.deepEqual(dayEdge(trip, 1, 3), {});
  assert.deepEqual(dayEdge(trip, 2, 3), { edge: "depart", departAt: "19:30", departMode: "flight" });
  // 하루 여행: 전에는 edge가 "depart"로 덮여 입국 시각이 무시됐다
  assert.deepEqual(dayEdge(trip, 0, 1), { edge: "both", arriveAt: "14:10", departAt: "19:30", departMode: "flight" });
  // 입국 23:10: 전에는 00:10으로 되감겨 첫날이 09:00부터 놓였다
  assert.equal(dayEdge({ timeIn: "23:10" }, 0, 2).arriveAt, "23:59"); assert.equal(dayEdge({ timeIn: "22:59" }, 0, 2).arriveAt, "23:59"); assert.equal(dayEdge({ timeIn: "22:58" }, 0, 2).arriveAt, "23:58");
  assert.deepEqual(dayEdge({}, 0, 1), {}); assert.deepEqual(dayEdge({ timeOut: "10:00" }, 0, 2), {});
  // 그날의 끝: 출발 3시간 전과 하루 끝 가운데 이른 쪽. 전에는 하루 끝 18:00에 23:30 출국이면 20:30이었다
  assert.equal(dayEndMin({ edge: "depart", departAt: "23:30", departMode: "flight" }, { dayEnd: "18:00" }), 18 * 60);
  assert.equal(dayEndMin({ edge: "both", arriveAt: "14:10", departAt: "19:30", departMode: "flight" }, {}), 16 * 60 + 30);
  assert.equal(dayEndMin({ edge: "arrive", arriveAt: "14:10" }, {}), 22 * 60);
});

test("이동 구간의 둘째 줄: 첫 이동의 출발지와 노선·대안을 따로 줄로 두고, 줄 수만큼 높이를 잡는다(T-116)", () => {
  // 전에는 "발렌시아에서 출발 · 대안 택시 3분 · 대중교통 12분" 한 줄이라 폭 390px에서 잘렸다
  assert.deepEqual(legSubLines({ route: "", alts: "택시 3분 · 대중교통 12분" }, "발렌시아"), ["발렌시아에서 출발", "대안 택시 3분 · 대중교통 12분"]);
  assert.deepEqual(legSubLines({ route: "C1 → L3", alts: "택시 7분" }, ""), ["C1 → L3 · 대안 택시 7분"]);
  assert.deepEqual(legSubLines({ route: "", alts: "" }, "솔 광장"), ["솔 광장에서 출발"]); assert.deepEqual(legSubLines({ route: "", alts: "" }), []); assert.deepEqual(legSubLines(null), []);
  // 높이: 한 줄 28, 둘째 줄이 있거나 첫 이동이면 46, 셋째 줄까지 64. 링크가 있으면 50 이상
  assert.equal(legMinPx({}, 0), 28); assert.equal(legMinPx({}, 1), 46); assert.equal(legMinPx({}, 0, true), 46); assert.equal(legMinPx({}, 2, true), 64);
  assert.equal(legMinPx({ link: "https://example.invalid" }, 0), 50); assert.equal(legMinPx({ link: "https://example.invalid" }, 1), 50); assert.equal(legMinPx({ link: "https://example.invalid" }, 2), 64);
});

test("만든 뒤 요약: 고른 곳 가운데 날짜에 든 곳과 들지 못한 곳(T-119)", () => {
  const day = (ids) => ({ items: [...ids.map((id) => ({ kind: "place", id })), { kind: "meal", meal: "lunch" }] });
  assert.deepEqual(genSummary({ days: [day(["a", "b"]), day(["c"])], overflow: ["x", "y"] }), { placed: 3, over: 2, text: "고른 5곳 가운데 3곳을 날짜에 넣었습니다. 2곳은 들지 못했습니다." });
  assert.deepEqual(genSummary({ days: [day(["a", "b"])], overflow: [] }), { placed: 2, over: 0, text: "고른 2곳을 모두 날짜에 넣었습니다." });
  assert.equal(genSummary({ days: [day([])] }).text, "날짜에 넣을 장소가 없습니다.");
  assert.equal(genSummary({ days: [day(["a"])], overflow: [{ id: "x", reason: "시간 부족" }, null] }).over, 1); // 이유가 붙은 모양도 센다
  assert.equal(genSummary(null), null);
});

test("날짜 고르기의 날별 정보: 장소 수와 마지막 장소 뒤로 남는 시간(T-119)", () => {
  const day = { items: [{ kind: "place", id: "a", start: 540, end: 660 }, { kind: "meal", meal: "lunch", start: 750, end: 825 }, { kind: "place", id: "b", start: 900, end: 1060 }, { kind: "meal", meal: "dinner", start: 1170, end: 1260 }] };
  assert.deepEqual(dayLoad(day, 22 * 60), { places: 2, end: 1060, free: 260, text: "2곳 · 4시간 20분 남음" }); // 끝은 마지막 장소의 끝(끼니 칸은 세지 않는다, D-084)
  assert.equal(dayLoad(day, 18 * 60).text, "2곳 · 남는 시간 없음"); // 30분이 안 남으면 없다고 적는다
  assert.equal(dayLoad(day, 17 * 60).free, 0);
  assert.deepEqual(dayLoad({ items: [{ kind: "meal", meal: "lunch", start: 750, end: 825 }] }), { places: 0, end: null, free: null, text: "장소 없음" });
  assert.equal(dayLoad(null).text, "장소 없음");
});

test("고른 곳의 일정 속 자리: N일째, 날짜에 못 듦, 일정에 아직 없음(T-119)", () => {
  const it = { days: [{ date: "2027-05-01", items: [{ kind: "place", id: "a" }, { kind: "meal", meal: "lunch" }] }, { date: "2027-05-02", items: [{ kind: "place", id: "b" }] }], overflow: [{ id: "x", reason: "시간 부족" }, "y"] };
  const m = placementMap(it, ["2027-05-01", "2027-05-02"]);
  assert.deepEqual([...m], [["a", { day: 1 }], ["b", { day: 2 }], ["x", { over: true }], ["y", { over: true }]]);
  assert.equal(placementText(m.get("b"), true, true), "2일째"); assert.equal(placementText(m.get("x"), true, true), "날짜에 못 듦");
  assert.equal(placementText(m.get("new"), true, true), "일정에 아직 없음"); // 일정을 만든 뒤 고른 곳
  assert.equal(placementText(m.get("b"), false, true), ""); assert.equal(placementText(undefined, true, false), ""); // 고르지 않은 곳, 일정이 없을 때는 적지 않는다
  assert.equal(placementMap(null, []).size, 0);
});

test("해가 떠 있는 동안을 쓴 곳의 표시 글과 못 든 이유(D-114)", () => {
  const view = { id: "v", lat: 40.4070, lon: -3.7250, cat: ["nature"], ver: true }, mus = { id: "m", lat: 40.41, lon: -3.69, cat: ["museum"], hrs: "10:00-18:00", ver: true };
  assert.equal(flagReason({ kind: "place", flag: "closed_or_short", daylight: true }), "해가 진 뒤까지 이어짐"); assert.equal(flagReason({ kind: "place", flag: "closed_then", daylight: true }), "해가 떠 있지 않은 시간");
  assert.equal(flagReason({ kind: "place", flag: "closed_or_short" }), FLAG_REASON.closed_or_short); assert.equal(flagReason({ kind: "place", flag: null, daylight: true }), "");
  assert.equal(flagReason({ kind: "place", flag: "closed_day", daylight: true }), FLAG_REASON.closed_day); assert.deepEqual(Object.keys(FLAG_REASON_DAYLIGHT), ["closed_or_short", "closed_then"]);
  assert.deepEqual(checkReasons({ kind: "place", flag: "closed_or_short", daylight: true }, view), ["해가 진 뒤까지 이어짐"]);
  assert.deepEqual(checkReasons({ kind: "place", flag: null, daylight: true }, view), []); assert.deepEqual(softReasons({ kind: "place", flag: null, daylight: true }), []);
  // 못 든 이유: 엔진의 "영업시간에 맞는 자리 없음"을 영업시간 글이 없는 자연·해변에는 해에 관한 글로 보인다. 다른 이유와 다른 곳은 그대로
  assert.equal(reasonKo("영업시간에 맞는 자리 없음", view), REASON_DARK); assert.equal(REASON_DARK, "해가 지기 전에 갈 자리 없음");
  assert.equal(reasonKo("영업시간에 맞는 자리 없음", mus), "영업시간에 맞는 자리 없음"); assert.equal(reasonKo("시간 부족", view), "시간 부족");
  assert.equal(reasonKo("영업시간에 맞는 자리 없음", { ...view, hrs: "09:00-14:00" }), "영업시간에 맞는 자리 없음"); // 영업시간 글이 있는 자연은 그 글을 따른 것이다
  assert.equal(reasonKo(undefined, view), ""); assert.equal(reasonKo("영업시간에 맞는 자리 없음", null), "영업시간에 맞는 자리 없음");
  assert.equal(daylightText(view, "2027-12-21"), "08:34~17:51"); assert.equal(daylightText(view, null), ""); assert.equal(daylightText(null, "2027-12-21"), "");
});

test("도시 사이 이동 카드의 자료 안내(D-115): 차량의 뜻, 기차·버스 자료가 없는 구간, 직통 기차가 없는 구간", () => {
  const carC = { mode: "car", min: 64, km: 73, confidence: "computed" }, carE = { mode: "car", min: 70, km: 80, confidence: "estimate", note: "행렬 밖 도시. 직선 추정" };
  const train = { mode: "train", min: 33, perDay: 14, confidence: "computed" }, flight = { mode: "flight", min: 199, confidence: "estimate" }, ferry = { mode: "ferry", min: 300, confidence: "estimate" };
  const view = (best, options) => intercityView({ from: "A", to: "B", leg: { best, alternatives: options.filter((o) => o !== best), options } });
  // 직통 기차가 있는 구간: 차량의 뜻만 적는다
  const a = view(train, [carC, train]); assert.equal(a.gap, ""); assert.deepEqual(a.notes, [CAR_NOTE]);
  // 자료에 직통 기차가 없는 구간(두 곳 모두 자료에 있다)
  const b = view(carC, [carC]); assert.equal(b.gap, "notrain"); assert.deepEqual(b.notes, [CAR_NOTE, GAP_NOTE.notrain]);
  // 기차·버스 자료가 없는 여행지가 낀 구간: 차량이 직선 거리 추정이다. 비행기가 최적안이어도 같다(톨레도 → 세비야 "비행기 199분")
  const c = view(carE, [carE]); assert.equal(c.gap, "nodata"); assert.deepEqual(c.notes, [CAR_NOTE, GAP_NOTE.nodata]);
  const d = view(flight, [carE, flight]); assert.equal(d.gap, "nodata"); assert.deepEqual(d.notes, [CAR_NOTE, GAP_NOTE.nodata]);
  // 기차 값만 붙인 여행지(D-135): 차량은 직선 추정이지만 기차 자료에 있는 곳이다. 직통 기차가 있으면 안내가 없고, 없으면 "직통 기차가 없는 구간"
  const carR = { ...carE, rail: true };
  const f = view(train, [carR, train]); assert.equal(f.gap, ""); assert.deepEqual(f.notes, [CAR_NOTE]);
  const g = view(carR, [carR]); assert.equal(g.gap, "notrain"); assert.deepEqual(g.notes, [CAR_NOTE, GAP_NOTE.notrain]);
  // 바다를 건너는 구간에는 차량이 없다: 안내를 붙이지 않는다
  const e = view(flight, [flight, ferry]); assert.equal(e.gap, ""); assert.deepEqual(e.notes, []);
  assert.ok(CAR_NOTE.includes("자가용·렌터카·택시")); assert.ok(GAP_NOTE.nodata.includes("구글맵 시간표")); assert.ok(GAP_NOTE.notrain.includes("직통 기차가 없는"));
  // 차 없이 다니는 여행의 도로 구간은 "버스 등"이다(D-146): 차량의 뜻 대신 버스 등의 뜻을 적고, 기차 자료 안내는 바탕이 된 차량 값(road)으로 가른다
  const busC = { mode: "bus", min: 70, km: 73, confidence: "estimate", road: "computed" }, busE = { mode: "bus", min: 77, km: 80, confidence: "estimate", road: "estimate" };
  const h = view(train, [busC, train]); assert.equal(h.gap, ""); assert.deepEqual(h.notes, [BUS_NOTE]);
  const i = view(busC, [busC]); assert.equal(i.gap, "notrain"); assert.deepEqual(i.notes, [BUS_NOTE, GAP_NOTE_BUS.notrain]);
  const j = view(busE, [busE]); assert.equal(j.gap, "nodata"); assert.deepEqual(j.notes, [BUS_NOTE, GAP_NOTE_BUS.nodata]);
  const k = view({ ...busE, rail: true }, [{ ...busE, rail: true }]); assert.equal(k.gap, "notrain");
  assert.ok(BUS_NOTE.includes("차량 시간의 1.1배") && BUS_NOTE.includes("구글맵 시간표")); assert.ok(!GAP_NOTE_BUS.nodata.includes("차량")); assert.ok(GAP_NOTE_BUS.notrain.includes("직통 기차가 없는"));
});

test("돌아가는 이동(D-148): 하루 끝에 시작점으로 돌아가는 구간을 마지막 장소 뒤에 두고, 그 뒤가 빈 시간이다", () => {
  const ret = { start: 1198, end: 1223, from: "Q164027", travel: taxi(25, 9000) };
  const segs = daySegments({ ...DAY2, ret }, { end: 22 * 60 });
  assert.deepEqual(segs.slice(-3).map((g) => [g.type, g.t0, g.t1]), [["place", 1018, 1198], ["ret", 1198, 1223], ["free", 1223, 1320]]);
  assert.equal(segs.at(-2).travel, ret.travel);
  assert.deepEqual(daySegments(DAY2, { end: 22 * 60 }).map((g) => g.type).filter((t) => t === "ret"), []); // 값이 없는 날(옛 일정 포함)은 전과 같다
  for (const bad of [{}, { start: 1198 }, { start: 1198, end: 1198, travel: taxi(0, 0) }, { start: 1198, end: 1223 }]) assert.ok(daySegments({ ...DAY2, ret: bad }, { end: 1320 }).every((g) => g.type !== "ret"));
  const v = legView(ret.travel);
  assert.deepEqual(retSubLines(v, "마드리드"), ["돌아가는 이동 · 마드리드까지", `대안 ${v.alts}`]);
  assert.deepEqual(retSubLines({ ...v, alts: "" }, ""), ["돌아가는 이동"]); assert.deepEqual(retSubLines(null), ["돌아가는 이동"]);
});

test("도착·출발 시각을 넣지 않아 온종일로 잡은 날의 안내(D-116)", () => {
  // 개요: 빠진 쪽을 모두 적는다
  assert.equal(edgeNote({}, 15), "첫날과 마지막 날을 온종일로 잡았습니다. 도착·출발 시각을 넣으면 그날 일정을 시각에 맞춥니다.");
  assert.equal(edgeNote({ timeIn: "10:30" }, 15), "마지막 날을 온종일로 잡았습니다. 출발 시각을 넣으면 그날 일정을 시각에 맞춥니다.");
  assert.equal(edgeNote({ timeOut: "18:00" }, 15), "첫날을 온종일로 잡았습니다. 도착 시각을 넣으면 그날 일정을 시각에 맞춥니다.");
  assert.equal(edgeNote({ timeIn: "10:30", timeOut: "18:00" }, 15), ""); assert.equal(edgeNote({}, 0), "");
  // 하루 화면: 첫날과 마지막 날에만
  assert.equal(edgeNote({}, 15, 0), "이 날을 온종일로 잡았습니다. 도착 시각을 넣으면 그날 일정을 시각에 맞춥니다.");
  assert.equal(edgeNote({}, 15, 14), "이 날을 온종일로 잡았습니다. 출발 시각을 넣으면 그날 일정을 시각에 맞춥니다.");
  assert.equal(edgeNote({}, 15, 7), ""); assert.equal(edgeNote({ timeIn: "10:30" }, 15, 0), ""); assert.equal(edgeNote({ timeIn: "10:30" }, 15, 14).includes("출발 시각"), true);
  // 하루 여행: 도착과 출발이 같은 날
  assert.equal(edgeNote({}, 1, 0), "이 날을 온종일로 잡았습니다. 도착·출발 시각을 넣으면 그날 일정을 시각에 맞춥니다."); assert.equal(edgeNote({}, 1), "이 날을 온종일로 잡았습니다. 도착·출발 시각을 넣으면 그날 일정을 시각에 맞춥니다.");
});

test("이동이 긴 날: 도시 안 이동 합계 120분 이상이거나 한 구간 60분 이상이면 알린다. 표시만 한다 (D-127)", () => {
  assert.deepEqual([LONG_TRAVEL_DAY_MIN, LONG_TRAVEL_LEG_MIN], [120, 60]);
  assert.equal(longTravel(DAY2), null); // 합계 35분, 가장 긴 구간 17분
  assert.equal(longTravelText(longTravel(DAY2)), "");
  const names = { Q1140249: "데보드 신전", Q1367970: "산티아고 베르나베우", Q164027: "마드리드 왕궁" };
  const nameOf = (id) => names[id] || "";
  // 한 구간이 길다(측정 2026-12-25: 쿠엥카의 한 구간 148분 같은 날). 합계는 요약(summary)의 값을 쓴다
  const far = { ...DAY2, items: DAY2.items.map((it) => (it.id === "Q1367970" ? { ...it, travel: taxi(75, 62000) } : it)), summary: { ...DAY2.summary, travelMin: 99 } };
  assert.deepEqual(longTravel(far), { total: 99, leg: { id: "Q1367970", min: 75 } });
  assert.equal(longTravelText(longTravel(far), nameOf), "이동이 긴 날 · 도시 안 이동 합계 1시간 39분 · 가장 긴 구간 산티아고 베르나베우까지 1시간 15분. 먼 곳을 빼면 줄어듭니다.");
  assert.equal(longTravelText(longTravel(far)), "이동이 긴 날 · 도시 안 이동 합계 1시간 39분 · 가장 긴 구간 1시간 15분. 먼 곳을 빼면 줄어듭니다."); // 이름을 모르면 시간만
  // 구간은 모두 짧은데 합계가 길다
  const many = { ...DAY2, items: DAY2.items.map((it) => (it.kind === "place" ? { ...it, travel: taxi(45, 30000) } : it)), summary: { ...DAY2.summary, travelMin: 135 } };
  assert.deepEqual(longTravel(many), { total: 135, leg: null });
  assert.equal(longTravelText(longTravel(many), nameOf), "이동이 긴 날 · 도시 안 이동 합계 2시간 15분. 먼 곳을 빼면 줄어듭니다.");
  // 기준 바로 아래와 기준: 합계 119분은 알리지 않고 120분은 알린다. 구간 59분은 알리지 않고 60분은 알린다
  const at = (total, leg) => longTravel({ ...DAY2, items: DAY2.items.map((it) => (it.id === "Q1140249" ? { ...it, travel: taxi(leg, 1000) } : it)), summary: { ...DAY2.summary, travelMin: total } });
  assert.equal(at(119, 59), null); assert.deepEqual(at(120, 59), { total: 120, leg: null }); assert.deepEqual(at(80, 60), { total: 80, leg: { id: "Q1140249", min: 60 } });
  // 장소가 없는 날, 이동일의 도시 사이 이동은 세지 않는다
  assert.equal(longTravel({ items: [] }), null); assert.equal(longTravel(null), null);
  assert.equal(longTravel({ ...DAY2, move: { start: 480, end: 900 }, intercity: { leg: { best: { min: 300 } } } }), null);
});

test("당일치기 날(D-131): 돌아오는 이동 블록, 하루의 끝, 머리 글과 머물 시간이 짧을 때의 알림", () => {
  const nameOf = (id) => ({ mad: "마드리드", seg: "세고비아" })[id] || id;
  const bk = { start: 1100, end: 1185, mode: "train", min: 25, allow: 60, latest: 1235, room: 610 };
  const day = { ...DAY2, cityId: "seg", base: "mad", back: bk, intercityBack: { from: "seg", to: "mad", leg: { best: { mode: "train", min: 25, confidence: "calculated" }, alternatives: [] } } };
  assert.equal(backOf(day), bk); for (const bad of [null, {}, DAY2, { back: {} }, { back: { start: 5, end: 5 } }]) assert.equal(backOf(bad), null);
  // 하루의 끝은 본거지에 돌아온 시각이다
  assert.equal(dayStats(day).end, Math.max(1185, dayStats(DAY2).end));
  // 타임라인의 끝에 돌아오는 이동 블록이 온다(장소 번호는 쓰지 않는다)
  const segs = daySegments(day, { end: 1320 }), i = segs.findIndex((g) => g.type === "back");
  assert.ok(i > 0); assert.equal(segs[i].move, bk); assert.equal(i, segs.length - 1); // 돌아온 뒤의 시간은 빈 시간으로 적지 않는다
  assert.ok(daySegments(DAY2, { end: 1320 }).every((g) => g.type !== "back"));
  // 돌아오는 이동의 글: 그 여행지 → 본거지
  const v = moveView(day, nameOf, { back: true });
  assert.equal(v.route, "세고비아 → 마드리드"); assert.equal(v.range, "18:20–19:45"); assert.equal(v.parts, "기차 25분 + 역을 오가는 여유 1시간"); assert.equal(v.tag, "추정");
  assert.equal(moveView(DAY2, nameOf, { back: true }), null); assert.equal(moveView(day, nameOf), null); // 가는 이동(move)이 없는 입력
  assert.ok(BACK_NOTE.includes("일정을 마치고"));
  // 머리 글
  assert.deepEqual(dayTripView(day, nameOf), { base: "mad", tag: "마드리드에서 당일치기", line: "마드리드에 묵으면서 다녀오는 당일치기입니다. 일정을 마치면 마드리드에 돌아옵니다.", short: "" }); // 돌아와서 먹는 저녁이 없는 날(D-162 전에 만든 일정)
  assert.equal(dayTripView(DAY2, nameOf), null); assert.equal(DAYTRIP_SHORT_MIN, 240);
  // 머물 시간이 4시간에 못 미치면 알린다
  assert.equal(dayTripView({ ...day, back: { ...bk, room: 239 } }, nameOf).short, "세고비아에 머물 수 있는 시간이 약 3시간 59분뿐입니다(오가는 이동을 뺀 시간, 어림값). 당일치기로는 빠듯하니 하루 묵거나 더 가까운 곳에서 다녀오는 쪽을 살펴보세요.");
  assert.equal(dayTripView({ ...day, back: { ...bk, room: 240 } }, nameOf).short, "");
  assert.ok(dayTripView({ ...day, back: { ...bk, room: 0 } }, nameOf).short.startsWith("오가는 이동만으로 하루가 차서 세고비아에 머물 시간이 없습니다"));
});

test("edgeClashView: 마지막 날에 옮겨 와서는 공항으로 제때 떠날 수 없으면 알린다(D-153)", async () => {
  const { edgeClashView } = await import("../../app/src/ui2/daymodel.js");
  const nameOf = (id) => ({ elx: "엘체" }[id] || id);
  // 고정 입력: 점검 실행 R005의 10일째(알리칸테 → 엘체 기차 21분 + 여유 60분, 09:00 출발. 출국 10:30, 공항까지 34분)
  const day = { cityId: "elx", items: [], move: { start: 540, end: 621, mode: "train", min: 21, allow: 60 }, departure: { leave: 446, travel: 34, at: 480, flight: 630, iata: "ALC" } };
  assert.deepEqual(edgeClashView(day, nameOf), { arrive: 621, leave: 446,
    text: "엘체에 닿는 시각(10:21쯤)이 공항으로 떠나야 하는 시각(07:26)보다 늦어 이 일정으로는 비행기를 탈 수 없습니다(어림값). 숙박에서 엘체의 박 수를 늘려 전날에 닿게 하거나 출국 시각을 확인하세요." });
  assert.equal(edgeClashView({ ...day, departure: { ...day.departure, leave: 621 } }, nameOf), null); // 닿는 시각과 떠나는 시각이 같으면 알리지 않는다
  assert.equal(edgeClashView({ ...day, move: undefined }, nameOf), null); assert.equal(edgeClashView({ ...day, departure: undefined }, nameOf), null); assert.equal(edgeClashView(null, nameOf), null);
});

// ── 입국·출국 카드(D-156) ──
import { edgeCardView, EDGE_LINK_LABEL } from "../../app/src/ui2/daymodel.js";
test("입국·출국 카드: 공항과 여행지 사이를 어떻게 가는지, 무엇을 기준으로 한 시간인지, 택시 요금 어림, 구글맵 링크(D-156)", () => {
  const name = (id) => ({ Q5836: "톨레도", Q2807: "마드리드", Q1492: "바르셀로나", Q15684: "세고비아" })[id] || id;
  const mad = { id: "Q166276", iata: "MAD", n: { es: "Aeropuerto Adolfo Suárez Madrid-Barajas" }, city: { id: "Q2807" }, lat: 40.4722, lon: -3.5608 };
  const bcn = { id: "Q56973", iata: "BCN", n: { es: "Aeropuerto Josep Tarradellas Barcelona-El Prat" }, city: { id: "Q1492" }, lat: 41.2969, lon: 2.0783 };
  const tol = { id: "Q5836", n: { es: "Toledo" }, lat: 39.8567, lon: -4.0244 }, barcelona = { id: "Q1492", n: { es: "Barcelona" }, lat: 41.3828, lon: 2.1769 };
  // 사용자 사례(2026-12-26): 18:00 마드리드 공항 도착, 첫 여행지 톨레도까지 도로 어림 1시간 40분
  const d1 = { cityId: "Q5836", arrival: { at: 1080, proc: 60, travel: 100, end: 1240, iata: "MAD", name: "마드리드 바라하스 국제공항", mode: "road", via: null, m: 79000 } };
  const v = edgeCardView(d1, "arrival", name, { airport: mad, city: tol });
  assert.equal(v.title, "입국 · MAD → 톨레도"); assert.equal(v.when, "18:00 도착 → 20:40쯤 톨레도 도착"); assert.equal(v.parts, "입국 절차 1시간 + 시내까지 1시간 40분"); assert.equal(v.tag, "추정");
  assert.equal(v.how, "택시·차량으로 가는 시간의 어림입니다. 대중교통은 더 걸릴 수 있습니다."); assert.equal(v.fare, ""); // 요금표가 없는 구간은 요금을 적지 않는다
  assert.ok(v.link.startsWith("https://www.google.com/maps/dir/?api=1&origin=Aeropuerto") && v.link.endsWith("&travelmode=transit")); assert.equal(v.label, EDGE_LINK_LABEL);
  // 다른 도시를 거쳐 가면 그 단계를 적는다(공항 → 마드리드 시내 → 기차)
  const via = edgeCardView({ cityId: "Q15684", arrival: { ...d1.arrival, travel: 121, end: 1261, mode: "train", via: "Q2807" } }, "arrival", name, { airport: mad, city: { id: "Q15684", n: { es: "Segovia" }, lat: 40.95, lon: -4.12 } });
  assert.equal(via.how, "공항에서 마드리드 시내까지 차량으로 간 뒤 기차로 가는 시간입니다(역을 오가는 여유 포함)."); assert.equal(via.fare, "");
  // 출국: 방향이 반대다. 택시 요금은 공항의 도시로 바로 가는 구간이고 요금표가 있을 때만 적는다(직선 12.6km × 1.27 = 16km: 낮 €29, 밤 €34. 공항 할증 €4.6 포함)
  const taxi = { base_eur: 2.8, per_km_eur: 1.35, per_km_eur_night: 1.66, min_eur: 8.0, airport_eur: 4.6 };
  const dN = { cityId: "Q1492", departure: { leave: 746, travel: 34, at: 780, flight: 930, iata: "BCN", name: "바르셀로나 엘프라트 공항", mode: "road", via: null, m: 12600 } };
  const out = edgeCardView(dN, "departure", name, { airport: bcn, city: barcelona, taxi });
  assert.equal(out.title, "출국 · 바르셀로나 → BCN"); assert.equal(out.when, "12:26쯤 출발 → 13:00 공항 도착 → 15:30 비행기"); assert.equal(out.fare, "택시 요금 약 €29~34(추정, 공항 할증 포함)");
  assert.ok(out.link.includes("origin=Barcelona%2C%20Espa%C3%B1a&destination=Aeropuerto"));
  assert.equal(edgeCardView(dN, "departure", name, { airport: bcn, city: barcelona, taxi, car: true }).fare, ""); // 차 여행에는 택시 요금을 적지 않는다
  assert.equal(edgeCardView(dN, "departure", name, { airport: bcn, city: barcelona, taxi, car: true }).how, "차량으로 가는 시간의 어림입니다."); assert.ok(edgeCardView(dN, "departure", name, { airport: bcn, city: barcelona, car: true }).link.endsWith("driving"));
  assert.equal(edgeCardView({ ...dN, departure: { ...dN.departure, m: undefined } }, "departure", name, { airport: bcn, city: barcelona, taxi }).fare, ""); // 거리 값이 없는 옛 일정은 요금을 적지 않는다
  // 당일치기 날이 마지막 날이면 본거지에서 떠난다. 공항 레코드를 찾지 못하면 링크가 없다. 블록이 없으면 카드도 없다
  assert.equal(edgeCardView({ cityId: "Q15684", base: "Q2807", departure: { ...dN.departure, iata: "MAD" } }, "departure", name).title, "출국 · 마드리드 → MAD");
  assert.equal(edgeCardView(d1, "arrival", name).link, null); assert.equal(edgeCardView({ cityId: "Q5836", items: [] }, "arrival", name), null);
  assert.equal(edgeCardView({ cityId: "Q5836", arrival: { ...d1.arrival, travel: 0, end: 1140 } }, "arrival", name, { airport: mad, city: tol }).how, ""); // 이동 시간이 없으면(공항을 어림하지 못함) 기준 글도 없다
});

// ── 시각을 넣지 않은 첫날·마지막 날의 입국·출국(D-159) ──
import { edgeRough, edgeView as edgeViewOf, EDGE_ROUGH_NOTE, EDGE_STALE_NOTE } from "../../app/src/ui2/daymodel.js";
test("시각을 넣지 않았어도 공항을 골랐으면 걸리는 시간만 든 입국·출국 값을 만든다(D-159)", () => {
  const name = (id) => ({ Q2807: "마드리드", Q1492: "바르셀로나", Q15684: "세고비아" })[id] || id;
  // 사용자 사례(2026-12-26): 입국 공항 마드리드(시내까지 36분, 직선 13.4km), 출국 공항 바르셀로나(공항까지 34분, 직선 12.4km). 출국 시각은 넣지 않았다
  const legIn = { min: 36, m: 13414, mode: "road", via: null, iata: "MAD", name: "마드리드 바라하스 국제공항", confidence: "estimate" };
  const legOut = { min: 34, m: 12436, mode: "road", via: null, iata: "BCN", name: "바르셀로나 엘프라트 공항", confidence: "estimate" };
  const trip = { timeIn: "18:00", timeOut: "", airportIn: "Q166276", airportOut: "Q56973" };
  // 시각을 넣은 쪽은 내지 않는다(그쪽은 일정의 입국·출국 값이 있다). 넣지 않은 쪽만 낸다
  assert.equal(edgeRough(trip, "arrival", legIn), null);
  assert.deepEqual(edgeRough(trip, "departure", legOut), { rough: true, travel: 34, before: 150, iata: "BCN", name: "바르셀로나 엘프라트 공항", mode: "road", via: null, m: 12436 });
  assert.deepEqual(edgeRough({ ...trip, timeIn: "" }, "arrival", legIn), { rough: true, proc: 60, travel: 36, iata: "MAD", name: "마드리드 바라하스 국제공항", mode: "road", via: null, m: 13414 });
  // 공항을 고르지 않았거나, 구간을 어림하지 못했거나, 가까운 공항으로 어림한 값이면 내지 않는다
  assert.equal(edgeRough({ ...trip, airportOut: "" }, "departure", legOut), null);
  assert.equal(edgeRough(trip, "departure", null), null); assert.equal(edgeRough(trip, "departure", { ...legOut, guess: true }), null);
  // 블록의 글: 시각 칸이 비고 걸리는 시간만 적는다
  const dN = { cityId: "Q1492", departure: edgeRough(trip, "departure", legOut) }, d1 = { cityId: "Q2807", arrival: edgeRough({ ...trip, timeIn: "" }, "arrival", legIn) };
  assert.deepEqual(edgeViewOf(dN, "departure", name), { title: "출국 · BCN", range: "", parts: "공항까지 34분 + 출발 2시간 30분 전 공항 도착", tag: "추정", rough: true });
  assert.deepEqual(edgeViewOf(d1, "arrival", name), { title: "입국 · MAD", range: "", parts: "입국 절차 1시간 + 시내까지 36분", tag: "추정", rough: true });
  // 카드의 글: 시각 대신 걸리는 시간을 적고, 일정에 넣은 시간이 아님을 알린다. 기준 글·택시 요금·링크는 시각이 있을 때와 같다
  const bcn = { id: "Q56973", iata: "BCN", n: { es: "Aeropuerto Josep Tarradellas Barcelona-El Prat" }, city: { id: "Q1492" }, lat: 41.2969, lon: 2.0783 }, barcelona = { id: "Q1492", n: { es: "Barcelona" }, lat: 41.3828, lon: 2.1769 };
  const taxi = { base_eur: 2.8, per_km_eur: 1.35, per_km_eur_night: 1.66, min_eur: 8.0, airport_eur: 4.6 };
  const out = edgeCardView(dN, "departure", name, { airport: bcn, city: barcelona, taxi });
  assert.equal(out.title, "출국 · 바르셀로나 → BCN"); assert.equal(out.when, "비행기 출발 약 3시간 4분 전에 바르셀로나에서 출발"); assert.equal(out.parts, "공항까지 34분 + 출발 2시간 30분 전 공항 도착");
  assert.equal(out.note, EDGE_ROUGH_NOTE.departure); assert.equal(out.note, "출발 시각을 넣지 않아 일정에는 반영하지 않은 시간입니다."); assert.equal(out.rough, true);
  assert.equal(out.how, "택시·차량으로 가는 시간의 어림입니다. 대중교통은 더 걸릴 수 있습니다."); assert.equal(out.fare, "택시 요금 약 €29~34(추정, 공항 할증 포함)"); assert.ok(out.link.endsWith("&travelmode=transit"));
  const inn = edgeCardView(d1, "arrival", name);
  assert.equal(inn.title, "입국 · MAD → 마드리드"); assert.equal(inn.when, "도착한 뒤 마드리드까지 약 1시간 36분"); assert.equal(inn.note, "도착 시각을 넣지 않아 일정에는 반영하지 않은 시간입니다.");
  // 다른 도시를 거치는 구간도 같은 글이다. 시각이 있는 카드에는 알림 글이 없다
  assert.equal(edgeViewOf({ cityId: "Q15684", arrival: edgeRough({ ...trip, timeIn: "" }, "arrival", { ...legIn, min: 121, mode: "train", via: "Q2807" }) }, "arrival", name).parts, "입국 절차 1시간 + 시내까지 2시간 1분 · 마드리드 거쳐 기차");
  const timed = edgeCardView({ cityId: "Q1492", departure: { leave: 746, travel: 34, at: 780, flight: 930, iata: "BCN", name: "바르셀로나 엘프라트 공항", mode: "road", via: null, m: 12436 } }, "departure", name);
  assert.equal(timed.note, ""); assert.equal(timed.rough, false);
  // 일정을 만든 뒤에 넣은 시각으로 센 값(stale): 시각은 그대로 적고, 그날 일정이 아직 맞춰지지 않았음을 알린다
  const stale = edgeCardView({ cityId: "Q1492", departure: { leave: 746, travel: 34, at: 780, flight: 930, iata: "BCN", name: "바르셀로나 엘프라트 공항", mode: "road", via: null, m: 12436, stale: true } }, "departure", name);
  assert.equal(stale.when, "12:26쯤 출발 → 13:00 공항 도착 → 15:30 비행기"); assert.equal(stale.note, EDGE_STALE_NOTE); assert.equal(stale.note, "이 시각은 지금 일정에 반영되어 있지 않습니다. 일정을 다시 만들면 이 날 일정을 시각에 맞춥니다.");
});

// ── 당일치기 날에 본거지에 돌아와서 먹는 저녁(D-162) ──
import { backDinnerOf, backDinnerNote, freeLabel as freeLabelOf } from "../../app/src/ui2/daymodel.js";

test("당일치기 날의 저녁(D-162): 돌아오는 이동 뒤에 본거지에서 먹는 저녁 구간, 하루의 끝, 머리 글", () => {
  const nameOf = (id) => ({ mad: "마드리드", seg: "세고비아" })[id] || id;
  const end0 = dayStats(DAY2).end, bk = { start: end0, end: end0 + 85, mode: "train", min: 25, allow: 60, latest: 1235, room: 610 };
  const dn = { start: end0 + 85 + 40, end: end0 + 85 + 130 }; // 돌아온 지 40분 뒤에 시작하는 저녁
  const day = { ...DAY2, cityId: "seg", base: "mad", back: bk, backDinner: dn };
  assert.equal(backDinnerOf(day), dn);
  for (const bad of [null, {}, DAY2, { ...day, base: null }, { ...day, backDinner: null }, { ...day, backDinner: { start: 5, end: 5 } }, { ...day, backDinner: { start: "a", end: 9 } }]) assert.equal(backDinnerOf(bad), null);
  // 타임라인: 돌아오는 이동 → 쉬는 시간(저녁 전) → 저녁. 두 구간에는 home이 붙는다
  const segs = daySegments(day, { end: 1320 }), i = segs.findIndex((g) => g.type === "back");
  assert.deepEqual(segs.slice(i + 1), [{ type: "wait", t0: bk.end, t1: dn.start, rest: true, home: true }, { type: "meal", t0: dn.start, t1: dn.end, meal: "dinner", home: true }]);
  assert.equal(freeLabelOf(segs[i + 1]), "쉬는 시간 40분 · 저녁 전");
  // 돌아오자마자 먹는 날은 쉬는 시간 구간이 없다
  const tight = daySegments({ ...day, backDinner: { start: bk.end, end: bk.end + 90 } }, { end: 1320 });
  assert.deepEqual(tight.slice(-2).map((g) => g.type), ["back", "meal"]); assert.equal(tight[tight.length - 1].t0, bk.end);
  // 돌아와서 먹는 저녁이 없는 날(D-162 전에 만든 일정)은 돌아오는 이동이 마지막 구간이다
  assert.equal(daySegments({ ...day, backDinner: undefined }, { end: 1320 }).slice(-1)[0].type, "back");
  // 하루의 끝은 그 저녁이 끝나는 시각이다
  assert.equal(dayStats(day).end, dn.end); assert.equal(dayStats({ ...day, backDinner: undefined }).end, bk.end);
  // 글
  assert.equal(dayTripView(day, nameOf).line, "마드리드에 묵으면서 다녀오는 당일치기입니다. 일정을 마치면 마드리드에 돌아와 저녁을 먹습니다.");
  assert.equal(backDinnerNote("마드리드"), "마드리드에 돌아와서 · 장소는 정하지 않음"); assert.equal(backDinnerNote(""), "돌아와서 · 장소는 정하지 않음");
  assert.ok(BACK_NOTE.includes("저녁은 돌아온 뒤에 먹는 것으로 잡았습니다"));
});

// --- 들렀다 가는 날(D-163, T-163) ---
import { homeDinnerNote, ONWARD_NOTE, BACK_NOTE as BACK_NOTE_TEXT } from "../../app/src/ui2/daymodel.js";

test("들렀다 가는 날(D-163): 머리 글, 다음 숙박지로 가는 이동, 닿아서 먹는 저녁", () => {
  const nameOf = (id) => ({ mal: "말라가", ner: "네르하", gra: "그라나다" })[id] || id;
  const end0 = dayStats(DAY2).end, bk = { start: end0, end: end0 + 150, mode: "bus", min: 110, allow: 40, latest: 1170, room: 500 }, dn = { start: end0 + 170, end: end0 + 260 };
  const day = { ...DAY2, cityId: "ner", onward: "gra", back: bk, backDinner: dn, intercity: { from: "mal", to: "ner", leg: { best: { mode: "bus", min: 70, confidence: "calculated" }, alternatives: [] } },
    intercityBack: { from: "ner", to: "gra", leg: { best: { mode: "bus", min: 110, confidence: "calculated" }, alternatives: [] } } };
  // 머리 글: 어디에서 떠나 어디에 들렀다가 어디에서 묵는지, 짐, 저녁
  const v = dayTripView(day, nameOf);
  assert.deepEqual(v, { onward: "gra", tag: "그라나다로 가는 길에 들름", short: "",
    line: "말라가에서 출발해 네르하에 들렀다가 그라나다에서 묵는 날입니다. 짐을 가지고 다니는 날이니 맡길 곳을 미리 알아 두세요. 일정을 마치면 그라나다에 가서 저녁을 먹습니다." });
  assert.equal("base" in v, false);
  // 날짜 배분의 그날(일정을 만들기 전)은 intercityFrom에서 떠나는 곳을 읽는다. 떠나는 곳을 모르면 적지 않는다. 닿아서 먹는 저녁이 없는 날은 "갑니다"
  assert.ok(dayTripView({ cityId: "ner", onward: "gra", intercityFrom: "mal" }, nameOf).line.startsWith("말라가에서 출발해 네르하에 들렀다가 그라나다에서 묵는 날입니다."));
  assert.ok(dayTripView({ cityId: "ner", onward: "gra" }, nameOf).line.startsWith("네르하에 들렀다가 그라나다에서 묵는 날입니다."));
  assert.ok(dayTripView({ ...day, backDinner: undefined }, nameOf).line.endsWith("일정을 마치면 그라나다에 갑니다."));
  // 머물 시간이 짧으면 알린다(당일치기 날과 같은 기준)
  assert.equal(dayTripView({ ...day, back: { ...bk, room: 239 } }, nameOf).short, "네르하에 머물 수 있는 시간이 약 3시간 59분뿐입니다(오가는 이동을 뺀 시간, 어림값). 들르기에는 빠듯하니 들르지 않고 바로 가거나 하루 묵는 쪽을 살펴보세요.");
  assert.equal(dayTripView({ ...day, back: { ...bk, room: 240 } }, nameOf).short, "");
  assert.ok(dayTripView({ ...day, back: { ...bk, room: 0 } }, nameOf).short.startsWith("오가는 이동만으로 하루가 차서 네르하에 머물 시간이 없습니다"));
  // 저녁의 이동: 그 여행지 → 다음 숙박지(도시 사이 자료가 없어도 onward로 적는다)
  assert.equal(moveView(day, nameOf, { back: true }).route, "네르하 → 그라나다");
  assert.equal(moveView({ ...day, intercityBack: undefined }, nameOf, { back: true }).route, "네르하 → 그라나다");
  // 닿아서 먹는 저녁: 구간과 글, 하루의 끝
  assert.equal(backDinnerOf(day), dn);
  const segs = daySegments(day, { end: 1320 });
  assert.deepEqual(segs.slice(-3).map((g) => g.type), ["back", "wait", "meal"]); assert.equal(segs[segs.length - 1].home, true);
  assert.equal(homeDinnerNote(day, nameOf), "그라나다에 도착해서 · 장소는 정하지 않음");
  assert.equal(homeDinnerNote({ base: "mal" }, nameOf), "말라가에 돌아와서 · 장소는 정하지 않음"); assert.equal(homeDinnerNote({ base: "mal" }, nameOf), backDinnerNote("말라가"));
  assert.equal(homeDinnerNote({}, nameOf), "돌아와서 · 장소는 정하지 않음");
  assert.equal(dayStats(day).end, dn.end);
  // 이동 카드의 안내 글: 개발용 문구 없이, 돌아오는 날의 글과 다르다
  assert.notEqual(ONWARD_NOTE, BACK_NOTE_TEXT); assert.ok(ONWARD_NOTE.includes("다음 숙박지")); assert.doesNotMatch(ONWARD_NOTE, /E4|D-1|onward/);
});

test("ui2 day: 떠나기 전 구간이 있는 이동일(move.lead)은 그 항목들 뒤에 이동 블록을 둔다. 떠나기 전 빈 시간과 출발 자리 이름(D-165)", () => {
  // 고정 입력의 하루에서 첫 장소를 떠나는 곳(마드리드)의 장소로 두고, 14:30에 떠나 18:32에 도착하는 날로 바꾼다. 도착한 뒤의 두 곳은 360분 민다
  const sh = 360, mv = { start: 870, end: 1112, mode: "train", min: 182, allow: 60, set: true, lead: 2, origin: { lat: 40.4169, lon: -3.7033, name: "솔 근처 숙소" } };
  const items = [DAY2.items[0], DAY2.items[1], ...DAY2.items.slice(2).map((it) => ({ ...it, start: it.start + sh, end: it.end + sh }))];
  const day = { ...DAY2, cityId: "Q1492", origin: { lat: 41.38, lon: 2.17, name: "바르셀로나" }, move: mv, items, intercity: { from: "Q2807", to: "Q1492", leg: { best: { mode: "train", min: 182, confidence: "computed" } } }, summary: { ...DAY2.summary, start: 540 } };
  const segs = daySegments(day, { end: 1320 + sh });
  assert.deepEqual(segs.map((g) => g.type).slice(0, 7), ["leg", "wait", "place", "meal", "wait", "move", "leg"]);
  assert.equal(segs[0].first, true); assert.equal(segs[0].origin, "솔 근처 숙소"); // 떠나기 전 구간의 첫 이동은 떠나는 곳의 출발 자리에서
  const w = segs[4]; assert.deepEqual([w.t0, w.t1, w.depart], [855, 870, true]); assert.equal(freeLabel(w), "떠나기 전 빈 시간 15분");
  const m = segs[5]; assert.deepEqual([m.t0, m.t1], [870, 1112]); assert.equal(m.move, mv);
  assert.equal(segs[6].first, true); assert.equal("origin" in segs[6], false); // 도착한 뒤의 첫 이동은 그날의 시작점(도착한 곳)에서
  assert.deepEqual(segs.filter((g) => g.type === "place").map((g) => g.no), [1, 2, 3]); // 장소 번호는 하루를 이어서 센다
  const v = moveView(day, (id) => ({ Q2807: "마드리드", Q1492: "바르셀로나" })[id] || id);
  assert.equal(v.set, true); assert.equal(v.lead, 2); assert.equal(v.range, "14:30–18:32");
  // 모든 항목이 떠나기 전에 있으면 이동 블록은 그 뒤에 오고, 도착한 뒤 마감까지는 자유 시간이다
  const only = daySegments({ ...day, items: items.slice(0, 2), move: { ...mv, lead: 2 } }, { end: 1320 }).map((g) => g.type);
  assert.deepEqual(only.slice(-3), ["wait", "move", "free"]);
  // lead가 없으면 전처럼 맨 앞이다
  assert.equal(daySegments({ ...day, move: { start: 540, end: 782, mode: "train", min: 182, allow: 60 }, items: DAY2.items.map((it) => ({ ...it, start: it.start + 242, end: it.end + 242 })) })[0].type, "move");
});

test("ui2 day: 떠나는 시각을 옮길 수 있는 범위(legLimits)와 끌어 놓은 시각 맞추기(snapDepart). 돌아오는 시각을 정한 날의 빈 시간(D-165)", () => {
  const mv = { start: 540, end: 838, mode: "train", min: 238, allow: 60 };
  assert.deepEqual(legLimits({ move: mv }, { end: 1320 }), { go: { min: 300, max: 1022, cur: 540, set: false }, back: null });
  assert.deepEqual(legLimits({ items: [] }, { end: 1320 }), { go: null, back: null });
  // 당일치기 날: 가는 이동은 돌아오는 이동이 마감까지 끝나는 시각까지, 돌아오는 이동은 도착한 시각부터 늦어도 떠나야 하는 시각까지
  const trip = { move: { start: 540, end: 630, mode: "train", min: 60, allow: 30 }, back: { start: 1110, end: 1200, mode: "train", min: 60, allow: 30, latest: 1230, room: 600 } };
  assert.deepEqual(legLimits(trip, { end: 1320 }), { go: { min: 300, max: 1140, cur: 540, set: false }, back: { min: 630, max: 1230, cur: 1110, set: false } });
  assert.equal(legLimits({ ...trip, back: { ...trip.back, start: 960, end: 1050, set: true } }, { end: 1320 }).back.set, true);
  // 마감이 이른 날(출국하는 날)처럼 옮길 자리가 없으면 null
  assert.equal(legLimits({ move: { start: 540, end: 838, mode: "train", min: 238, allow: 60 } }, { end: 800 }).go.max, 540);
  assert.equal(legLimits({ move: { start: 300, end: 598, mode: "train", min: 238, allow: 60 } }, { end: 598 }).go, null);
  const lim = { min: 300, max: 1022, cur: 540, set: false };
  assert.equal(DEPART_STEP_MIN, 15);
  assert.equal(snapDepart(667, lim), 660); assert.equal(snapDepart(668, lim), 675); assert.equal(snapDepart(100, lim), 300); assert.equal(snapDepart(2000, lim), 1020); // 15분 단위, 범위 안
  assert.equal(snapDepart(NaN, lim), null); assert.equal(snapDepart(600, null), null);
  assert.equal(snapDepart(700, { min: 631, max: 640 }), 640); // 단위에 맞는 시각이 범위에 없으면 범위 끝으로
  // 돌아오는 시각을 정한 날: 마지막 항목과 돌아오는 이동 사이는 빈 시간으로 적는다
  const d = { ...DAY2, cityId: "Q5836", base: "Q2807", move: { start: 480, end: 570, mode: "train", min: 30, allow: 60 }, back: { start: 1260, end: 1350, mode: "train", min: 30, allow: 60, latest: 1290, room: 690, set: true } };
  const segs = daySegments(d, { end: 1320 }), i = segs.findIndex((g) => g.type === "back");
  assert.deepEqual([segs[i - 1].type, segs[i - 1].t0, segs[i - 1].t1], ["free", 1198, 1260]); assert.equal(segs[i].t0, 1260);
  assert.equal(moveView(d, (id) => id, { back: true }).set, true); assert.equal(moveView(d, (id) => id, { back: true }).lead, 0);
  // 안내 글
  assert.ok(MOVE_NOTE_SET.includes("직접 정한")); assert.ok(moveLeadNote(false).includes("마지막 곳이 끝나는 시각에")); assert.ok(moveLeadNote(true).includes("그 시각 전에"));
  assert.ok(backSetNote(false).includes("돌아온 뒤")); assert.ok(backSetNote(true).includes("도착한 뒤"));
});
