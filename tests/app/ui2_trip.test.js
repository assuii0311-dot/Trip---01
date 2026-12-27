// 2판 여행 만들기·고치기 시트의 순수 함수(T-078 7단계): 달력 띠, 두 번 눌러 범위, 기간 글, 조사, 여행지 후보, 취향에 맞는 도시와 이유,
// 모든 여행지 목록(1판 S1과 같은 검색 결과, 자치 지방 묶음 T-086), 여행지 설명 펼침(T-087), 더 정하기 요약, 입력 확인, 맨 아래 단추의 동작, 여행지 고르기 지도 장면
import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_DAYS, BUDGET, MEALS, addDays, dayDiff, weekStart, localToday, calendarWeeks, weekIndexOf, rowMonthDay, monthCaption, dateLabel, pickDay, nightsDays, periodText, josa,
  pickCandidates, tasteTopIds, reasonText, tasteCityRows, destSearch, destGroups, destDetail, REGION_KO, airportShort, moreSummary, PACE, PACE_HINT, paceLabel, TRANSPORT, TRANSPORT_HINT, transportOf, tripErrors, tripAction, ACTION_LABEL, pickHint, PICK_HINT, noDayHint,
  periodChangeText, calendarNote, calendarLabel, CAL_NOTE, longPeriodText, periodHint, PERIOD_HINT, offersRecs, offerText, offerDoneText, dayTripOffer, dayTripAskText, dayTripDoneText, DAYTRIP_ASK_MIN, dayTripCandidates, dayTripCandNote, DAYTRIP_CAND_SHOWN, DAYTRIP_CAND_NOTE } from "../../app/src/ui2/tripmodel.js";
import { pickScene, PICK_FRAME_M } from "../../app/src/ui2/mapmodel.js";
import { destinationList, filterDestinations, searchOthers, tasteRanking, destViews, tasteReasons } from "../../app/src/util/destinations.js";
import { emptyTrip, validateTrip } from "../../app/src/state/store.js";

// 고정 입력: data/cities.json.gz(2026-11-25 기준)의 여행지에서 필요한 칸만 옮겼다(소개는 data/e5 여행지 소개의 앞 문장)
const MADRID = { id: "Q2807", n: { ko: "마드리드", local: "Madrid", es: "Madrid", en: "Madrid" }, lat: 40.4167, lon: -3.7033, dest: { tier: 1, rank: 2 }, ko: { summary: "마드리드는 스페인의 수도이자 가장 큰 도시다. 대로와 광장이 있다." } };
const TOLEDO = { id: "Q5836", n: { ko: "톨레도", local: "Toledo", es: "Toledo", en: "Toledo" }, lat: 39.8567, lon: -4.0244, dest: { tier: 2, rank: 21 }, ko: { summary: "톨레도는 카스티야라만차에 있는 역사 도시다." } };
const SEGOVIA = { id: "Q15681", n: { ko: "세고비아", local: "Segovia", es: "Segovia" }, lat: 40.948, lon: -4.118, dest: { tier: 2, rank: 30 } };
const TENERIFE = { id: "Q40846", kind: "island", members: ["Qlaguna"], n: { ko: "테네리페섬", en: "Tenerife" }, lat: 28.466667, lon: -16.25, dest: { tier: 1, rank: 4 } };
const MALLORCA = { id: "Q8828", kind: "island", members: ["Q8826"], n: { ko: "마요르카섬", en: "Mallorca" }, lat: 39.566667, lon: 2.649722, dest: { tier: 1, rank: 3 } };
const LAGUNA = { id: "Qlaguna", n: { es: "San Cristóbal de La Laguna", en: "La Laguna" }, lat: 28.48, lon: -16.31, pop: 158000, island: "Q40846", wv: { en: "La Laguna" } };
const ALCALA = { id: "Q190547", n: { ko: "알칼라데에나레스", es: "Alcalá de Henares" }, lat: 40.48, lon: -3.36, pop: 195000, wv: { en: "Alcalá de Henares" } };
const CITIES = [MADRID, TOLEDO, SEGOVIA, TENERIFE, MALLORCA, LAGUNA, ALCALA];
// 1등급 장소(조회수 en+es가 있는 곳만 취향 계산에 든다)
const P = (id, city, cat, en, ko) => ({ id, city, cat, n: { ko }, pop: { pv: { en, es: 0 } } });
const TIER1 = [P("Q160112", "Q2807", ["museum"], 12000, "프라도 미술관"), P("Q171517", "Q2807", ["museum", "heritage"], 15000, "마드리드 왕궁"), P("Q427163", "Q2807", ["square"], 4000, "푸에르타 델 솔"),
  P("Q1123180", "Q5836", ["religious"], 6000, "톨레도 대성당"), P("Q1474290", "Q5836", ["heritage"], 5000, "톨레도 알카사르"), P("Qseg1", "Q15681", ["heritage"], 9000, "세고비아 수로"),
  P("Qten1", "Qlaguna", ["nature"], 7000, "테이데 국립공원"), P("Qmal1", "Q8826", ["beach"], 3000, "해변")];
const CATS = { heritage: "유적·기념물", museum: "박물관·미술관", religious: "종교 건축", square: "광장·거리" };
const catName = (id) => CATS[id] || id;

test("상수: 기간 한도는 1판 검증과 같고, 예산·식사 선택지는 1판 S1과 같다", () => {
  assert.equal(MAX_DAYS, 30);
  assert.ok(validateTrip({ ...emptyTrip(), start: "2027-05-01", end: "2027-05-30", cities: ["Q2807"] }).period === undefined);
  assert.ok(validateTrip({ ...emptyTrip(), start: "2027-05-01", end: "2027-05-31", cities: ["Q2807"] }).period);
  assert.deepEqual(BUDGET, [["low", "저가"], ["mid", "중가"], ["high", "고가"]]);
  assert.deepEqual(MEALS.map(([k]) => k), ["light", "normal", "drink", "snack"]);
});

test("날짜 계산: 더하기·차이·주의 일요일·오늘(지역 시각)", () => {
  assert.equal(addDays("2027-04-30", 1), "2027-05-01");
  assert.equal(addDays("2027-12-31", 1), "2028-01-01");
  assert.equal(addDays("x", 1), "");
  assert.equal(dayDiff("2027-05-01", "2027-05-10"), 9);
  assert.equal(weekStart("2027-05-01"), "2027-04-25"); // 토요일 → 그 주 일요일
  assert.equal(weekStart("2026-11-29"), "2026-11-29"); // 일요일은 그대로
  assert.equal(localToday(new Date(2026, 10, 29, 23, 30)), "2026-11-29");
});

test("달력 띠: 오늘과 첫날 가운데 이른 날의 주부터, 끝날이 뒤면 그 주까지 늘린다", () => {
  const w = calendarWeeks({ today: "2026-11-29", weeks: 4 });
  assert.equal(w.length, 4);
  assert.deepEqual(w[0], ["2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"]);
  assert.equal(calendarWeeks({ today: "2026-11-29", start: "2026-10-01", weeks: 4 })[0][0], "2026-09-27");
  const far = calendarWeeks({ today: "2026-11-29", end: "2028-03-01", weeks: 4 });
  assert.ok(weekIndexOf(far, "2028-03-01") >= 0);
  assert.equal(weekIndexOf(far, "2026-12-02"), 0);
  assert.equal(weekIndexOf(w, "2030-01-01"), -1);
  assert.deepEqual(calendarWeeks({ today: "" }), []);
});

test("달 표시: 줄에서 달이 시작하면 그 달, 올해가 아니면 연도 두 자리", () => {
  assert.equal(rowMonthDay(["2027-04-25", "2027-04-26", "2027-04-27", "2027-04-28", "2027-04-29", "2027-04-30", "2027-05-01"]), "2027-05-01");
  assert.equal(rowMonthDay(["2027-05-02", "2027-05-03"]), "2027-05-02");
  assert.equal(monthCaption("2026-12-01", "2026-11-29"), "12월");
  assert.equal(monthCaption("2027-05-01", "2026-11-29"), "27년 5월");
  assert.equal(dateLabel("2027-05-01"), "2027년 5월 1일 토요일");
});

test("두 번 눌러 범위(기간이 없을 때): 첫 누름은 첫날(계획에 안 적음), 둘째가 범위, 앞날을 누르면 새 첫날, 30일 넘으면 막음", () => {
  assert.deepEqual(pickDay({}, "2027-05-01"), { pending: "2027-05-01", range: null, error: null, moved: null });
  assert.deepEqual(pickDay({ pending: "2027-05-01" }, "2027-05-10"), { pending: "", range: { start: "2027-05-01", end: "2027-05-10" }, error: null, moved: "both" });
  assert.deepEqual(pickDay({ pending: "2027-05-01" }, "2027-05-01").range, { start: "2027-05-01", end: "2027-05-01" }); // 같은 날이면 당일
  assert.deepEqual(pickDay({ pending: "2027-05-10" }, "2027-05-03"), { pending: "2027-05-03", range: null, error: null, moved: null });
  assert.deepEqual(pickDay({ pending: "2027-05-01" }, "2027-05-30").range, { start: "2027-05-01", end: "2027-05-30" }); // 30일
  assert.deepEqual(pickDay({ pending: "2027-05-01" }, "2027-05-31"), { pending: "2027-05-01", range: null, error: "long", moved: null });
  assert.equal(pickDay({ pending: "2027-05-01" }, "bad").pending, "2027-05-01");
  // 기간이 거꾸로이거나 한쪽만 있으면 기간이 없는 것으로 본다
  assert.equal(pickDay({ start: "2027-05-10", end: "2027-05-01" }, "2027-05-05").pending, "2027-05-05");
  assert.equal(pickDay({ start: "2027-05-10" }, "2027-05-12").pending, "2027-05-12");
});

test("한 번 눌러 끝 옮기기(기간이 있을 때, D-105): 앞은 첫날, 뒤는 끝날, 안은 가까운 쪽(같으면 끝날). 다시 고르기는 첫날부터", () => {
  const P = { start: "2027-06-05", end: "2027-06-12" }; // 토 ~ 토(8일)
  const one = (iso, sel = P) => pickDay(sel, iso);
  // 기간 밖: 그쪽 끝이 그 날까지 늘어난다
  assert.deepEqual(one("2027-06-15"), { pending: "", range: { start: "2027-06-05", end: "2027-06-15" }, error: null, moved: "end" });
  assert.deepEqual(one("2027-06-01"), { pending: "", range: { start: "2027-06-01", end: "2027-06-12" }, error: null, moved: "start" });
  // 기간 안: 가까운 쪽 끝. 첫날에서 2일·끝날에서 5일이면 첫날, 4일·3일이면 끝날
  assert.deepEqual(one("2027-06-07"), { pending: "", range: { start: "2027-06-07", end: "2027-06-12" }, error: null, moved: "start" });
  assert.deepEqual(one("2027-06-09"), { pending: "", range: { start: "2027-06-05", end: "2027-06-09" }, error: null, moved: "end" });
  // 거리가 같으면 끝날(6월 5일 ~ 11일의 가운데 8일)
  assert.deepEqual(pickDay({ start: "2027-06-05", end: "2027-06-11" }, "2027-06-08").range, { start: "2027-06-05", end: "2027-06-08" });
  assert.equal(pickDay({ start: "2027-06-05", end: "2027-06-11" }, "2027-06-08").moved, "end");
  // 첫날이나 끝날 자체를 누르면 바뀌지 않는다(알림도 없다)
  assert.deepEqual(one("2027-06-05"), { pending: "", range: null, error: null, moved: null });
  assert.deepEqual(one("2027-06-12"), { pending: "", range: null, error: null, moved: null });
  assert.deepEqual(pickDay({ start: "2027-06-05", end: "2027-06-05" }, "2027-06-05"), { pending: "", range: null, error: null, moved: null });
  // 당일 여행에서 다음 날을 누르면 끝날이 늘어난다
  assert.deepEqual(pickDay({ start: "2027-06-05", end: "2027-06-05" }, "2027-06-06").range, { start: "2027-06-05", end: "2027-06-06" });
  // 30일을 넘으면 바꾸지 않는다(6월 5일 + 29일 = 7월 4일까지)
  assert.deepEqual(one("2027-07-04").range, { start: "2027-06-05", end: "2027-07-04" });
  assert.deepEqual(one("2027-07-05"), { pending: "", range: null, error: "long", moved: null });
  assert.deepEqual(one("2027-05-13"), { pending: "", range: null, error: "long", moved: null });
  assert.deepEqual(one("bad"), { pending: "", range: null, error: null, moved: null });
  // "기간 다시 고르기": 기간이 있어도 첫 누름은 첫날, 둘째 누름이 범위("both")
  assert.deepEqual(pickDay({ ...P, again: true }, "2027-06-09"), { pending: "2027-06-09", range: null, error: null, moved: null });
  assert.deepEqual(pickDay({ ...P, again: true, pending: "2027-06-09" }, "2027-06-10"), { pending: "", range: { start: "2027-06-09", end: "2027-06-10" }, error: null, moved: "both" });
  // 알림 글: 옮긴 끝과 새 기간의 길이
  assert.equal(periodChangeText({ start: "2027-06-05", end: "2027-06-09" }, "end"), "끝날을 바꿨습니다: 6월 9일(수) · 4박 5일");
  assert.equal(periodChangeText({ start: "2027-06-04", end: "2027-06-07" }, "start"), "첫날을 바꿨습니다: 6월 4일(금) · 3박 4일");
  assert.equal(periodChangeText({ start: "2027-06-09", end: "2027-06-12" }, "both"), "기간을 바꿨습니다: 6월 9일(수) – 12일(토) · 3박 4일");
  assert.equal(periodChangeText({ start: "2027-06-09", end: "2027-06-09" }), "기간을 바꿨습니다: 6월 9일(수) · 당일");
  assert.equal(periodChangeText({}), "");
});

test("달력 아래 안내와 맨 아래 단추 막기(D-105): 기간이 있을 때만 안내, 첫날만 고른 동안은 이유를 보인다", () => {
  const P = { start: "2027-06-05", end: "2027-06-12" };
  assert.equal(calendarNote(P), CAL_NOTE.move);
  assert.equal(calendarNote({ ...P, again: true }), CAL_NOTE.again);
  assert.equal(calendarNote({}), "");
  assert.equal(calendarNote({ start: "2027-06-05" }), "");
  assert.match(CAL_NOTE.move, /가까운 쪽/);
  assert.match(CAL_NOTE.again, /첫날과 끝날을 차례로/);
  assert.match(calendarLabel(P), /가까운 쪽이 그 날로 바뀝니다$/);
  assert.match(calendarLabel({ ...P, again: true }), /첫날과 끝날을 차례로 누릅니다$/);
  assert.match(calendarLabel({ ...P, pending: "2027-06-09" }), /차례로 누릅니다$/);
  assert.match(calendarLabel({}), /차례로 누릅니다$/);
  assert.equal(periodHint({ pending: "2027-06-09" }), PERIOD_HINT);
  assert.equal(periodHint({ pending: "" }), "");
  assert.equal(periodHint(), "");
  assert.match(PERIOD_HINT, /끝날을 고르면/);
  assert.equal(longPeriodText(true), "기간은 30일까지입니다. 첫날에서 30일 안의 날을 끝날로 고르세요.");
  assert.match(longPeriodText(false), /기간 다시 고르기/);
});

test("여행지를 넣은 뒤 추천 담기를 묻는 조건과 글(D-105): 고른 장소나 일정이 있는 여행에서만", () => {
  assert.equal(offersRecs({ selectionCount: 0, hasItinerary: false }), false); // 새 여행은 "장소 고르러 가기"가 안내한다
  assert.equal(offersRecs({ selectionCount: 3, hasItinerary: false }), true);
  assert.equal(offersRecs({ selectionCount: 0, hasItinerary: true }), true);
  assert.equal(offersRecs(), false);
  assert.equal(offerText("2번째 여행지로 고름 · 톨레도", 6), "2번째 여행지로 고름 · 톨레도. 추천 6곳을 담을까요?");
  assert.equal(offerDoneText("톨레도", 6, true), "톨레도 추천 6곳을 담았습니다. \"일정 다시 만들기\"를 누르면 일정에 들어갑니다.");
  assert.equal(offerDoneText("톨레도", 6, false), "톨레도 추천 6곳을 담았습니다.");
});

test("기간 글: 범위, 첫날만, 없음. 박·일 표기", () => {
  assert.equal(nightsDays("2027-05-01", "2027-05-10"), "9박 10일");
  assert.equal(nightsDays("2027-05-01", "2027-05-01"), "당일");
  assert.equal(nightsDays("2027-05-10", "2027-05-01"), "");
  assert.deepEqual(periodText({ start: "2027-05-01", end: "2027-05-10" }), { title: "5월 1일(토) – 10일(월)", sub: "9박 10일" });
  assert.deepEqual(periodText({ start: "2027-05-01", end: "2027-05-10", pending: "2027-06-03" }), { title: "6월 3일(목) –", sub: "끝날을 고르세요" });
  assert.deepEqual(periodText({}), { title: "", sub: "첫날과 끝날을 고르세요" });
  // "기간 다시 고르기"를 누른 뒤(D-105): 첫날을 누르기 전에는 예전 기간과 "새 첫날을 고르세요", 누른 뒤에는 그 첫날과 "끝날을 고르세요"
  assert.deepEqual(periodText({ start: "2027-05-01", end: "2027-05-10", again: true }), { title: "5월 1일(토) – 10일(월)", sub: "새 첫날을 고르세요" });
  assert.deepEqual(periodText({ start: "2027-05-01", end: "2027-05-10", again: true, pending: "2027-06-03" }), { title: "6월 3일(목) –", sub: "끝날을 고르세요" });
  assert.deepEqual(periodText({ again: true }), { title: "", sub: "첫날과 끝날을 고르세요" });
});

test("조사: 받침에 맞게, 한글이 아니면 둘 다", () => {
  assert.equal(josa("마드리드", ["을", "를"]), "마드리드를");
  assert.equal(josa("테네리페섬", ["을", "를"]), "테네리페섬을");
  assert.equal(josa("세비야", ["과", "와"]), "세비야와");
  assert.equal(josa("서울", ["으로", "로"]), "서울로");
  assert.equal(josa("Q123", ["을", "를"]), "Q123을(를)");
});

test("여행지 후보: 1판 여행지 목록 순서, 목록 밖에서 고른 지자체를 덧붙임, 한 줄 소개와 인기 표시", () => {
  const c = pickCandidates(CITIES, ["Q2807", "Q190547"]);
  assert.deepEqual(c.map((x) => x.id), [...destinationList(CITIES).map((x) => x.id), "Q190547"]);
  const m = c.find((x) => x.id === "Q2807");
  assert.equal(m.line, "마드리드는 스페인의 수도이자 가장 큰 도시다.");
  assert.equal(m.pop, true);
  assert.equal(c.find((x) => x.id === "Q15681").pop, false); // 참고 순위 30위
  assert.equal(c.find((x) => x.id === "Q40846").island, true);
  assert.equal(c.find((x) => x.id === "Q190547").listed, false);
});

test("취향에 맞는 도시: tasteRanking의 상위(취향 순서)와 1판과 같은 이유 글(D-059)", () => {
  const list = destinationList(CITIES), views = destViews(CITIES, TIER1), tastes = ["heritage", "museum"];
  const ranking = tasteRanking(list, views, tastes);
  const ids = tasteTopIds(ranking);
  assert.ok(ids.length > 0 && ids.length <= 10);
  assert.equal(ids[0], [...ranking.entries()].find(([, r]) => r.order === 1)[0]);
  assert.ok(!ids.includes("Q40846")); // 고른 취향에 드는 장소가 없으면(크기 0) 붙지 않는다
  const rows = tasteCityRows({ ranking, views, tastes, cityById: (id) => CITIES.find((c) => c.id === id), catName });
  const mad = rows.find((r) => r.id === "Q2807");
  // 1판 S1 카드: `${catName(w.cat)} — ${w.places.map(placeName).join(", ")}`를 " · "로 잇는다
  const want = tasteReasons(views.get("Q2807"), tastes).map((w) => `${catName(w.cat)} — ${w.places.map((p) => p.n.ko).join(", ")}`).join(" · ");
  assert.equal(mad.reason, want);
  assert.equal(mad.reason, "박물관·미술관 — 마드리드 왕궁, 프라도 미술관");
  assert.equal(mad.name, "마드리드");
  assert.equal(reasonText([], catName), "");
  assert.deepEqual(tasteTopIds(new Map()), []);
});

test("모든 여행지 검색: 1판 S1의 filterDestinations·searchOthers와 같은 결과", () => {
  for (const [q, kind] of [["", "all"], ["", "island"], ["", "city"], ["toledo", "all"], ["테네", "all"], ["alcal", "all"]]) {
    const r = destSearch(CITIES, { q, kind });
    assert.deepEqual(r.list.map((c) => c.id), filterDestinations(destinationList(CITIES), { q, kind }).map((c) => c.id));
    assert.deepEqual(r.others.map((c) => c.id), q ? searchOthers(CITIES, q).map((c) => c.id) : []);
  }
  assert.deepEqual(destSearch(CITIES, { kind: "island" }).list.map((c) => c.id), ["Q8828", "Q40846"]);
  assert.deepEqual(destSearch(CITIES, { q: "alcal" }).others.map((c) => c.id), ["Q190547"]);
});
test("모든 여행지 검색(D-130): 지역 이름, 장소 이름, 목록 밖 지자체를 겹치지 않게 함께 찾는다", () => {
  // 고정 입력: 문서 10의 사례(몬세라트, 코스타 브라바)를 기준 데이터(2026-12-25)에서 축약
  const extra = [{ id: "Q16704", n: { local: "Monistrol de Montserrat", ko: "모니스트롤데몬세라트", ko_src: "generated" }, lat: 41.609444, lon: 1.841944, pop: 3250, wv: { en: null }, places: { tier1: 58 } },
    { id: "Q16698", n: { local: "Marganell" }, lat: 41.640556, lon: 1.790752, pop: 309, wv: { en: null }, places: { tier1: 16 } },
    { id: "Q15626", n: { local: "Olesa de Montserrat" }, lat: 41.545, lon: 1.894, pop: 24966, wv: { en: null }, places: { tier1: 55 } }];
  const all = [...CITIES, ...extra];
  const famous = [{ id: "Q732115", n: { local: "Macizo de Montserrat", ko: "몬세라트" }, city: "Q16698", pop: { sl: 46 } }, { id: "Q771935", n: { local: "Monestir de Montserrat", ko: "몬세라트 수도원" }, city: "Q16704", pop: { sl: 38 } }];
  const areas = { format: "trip01-areas", version: 1, items: [{ id: "montserrat-area", n: { ko: "몬세라트 지역", local: "Montserrat" }, alt: [], cities: ["Q16704", "Q15626"] }] };
  const r = destSearch(all, { q: "montserrat", famous, areas });
  assert.deepEqual(r.list, []);
  assert.deepEqual(r.viaPlace.map((x) => [x.c.id, x.place.id]), [["Q16698", "Q732115"], ["Q16704", "Q771935"]]);
  assert.deepEqual(r.others.map((c) => c.id), ["Q15626"]); // 장소로 찾은 모니스트롤은 목록 밖 지자체에서 뺀다
  assert.deepEqual(r.areas.map((a) => [a.id, a.cities.map((c) => c.id)]), [["montserrat-area", ["Q16704", "Q15626"]]]); // 지역 묶음은 따로 보이므로 겹쳐도 둔다
  const ko = destSearch(all, { q: "몬세라트", famous, areas });
  assert.deepEqual(ko.viaPlace.map((x) => x.c.id), ["Q16698", "Q16704"]); assert.deepEqual(ko.others, []);
  assert.deepEqual(destSearch(all, { q: "", famous, areas }), { list: destSearch(all).list, areas: [], viaPlace: [], others: [] }); // 검색어가 없으면 목록만
  assert.deepEqual(destSearch(all, { q: "montserrat" }).viaPlace, []); assert.deepEqual(destSearch(all, { q: "montserrat" }).areas, []); // 표를 넘기지 않으면 지금까지와 같다
  // 지방 이름(D-136): 지방 목록을 넘기면 지방 묶음이 지역 묶음 앞에 온다. 넘기지 않으면 지금까지와 같다
  const inMadrid = all.map((c) => (c.id === "Q2807" || c.id === "Q5836" ? { ...c, region: { community: c.id === "Q2807" ? "Q5756" : "Q5748" } } : c));
  const regs = [{ id: "Q5756", kind: "community", n: { local: "Comunidad de Madrid" } }, { id: "Q5748", kind: "community", n: { local: "Castilla-La Mancha" } }];
  const viaRegion = destSearch(inMadrid, { q: "라만차", famous, areas, regions: regs });
  assert.deepEqual(viaRegion.areas.map((a) => [a.id, a.name, a.region, a.cities.map((c) => c.id)]), [["Q5748", REGION_KO.Q5748, true, ["Q5836"]]]); assert.deepEqual(viaRegion.list, []);
  const both = destSearch(inMadrid, { q: "마드리드", regions: regs }); assert.deepEqual(both.list.map((c) => c.id), ["Q2807"]); assert.deepEqual(both.areas.map((a) => a.name), ["마드리드 자치주"]); // 도시 줄 아래에 지방 묶음도
  assert.deepEqual(destSearch(inMadrid, { q: "라만차", famous, areas }).areas, []); assert.deepEqual(destSearch(inMadrid, { q: "", regions: regs }).areas, []);
  // 목록에 이미 나온 여행지는 장소로 다시 내지 않는다
  const mad = destSearch(all, { q: "madrid", famous: [{ id: "Qp", n: { local: "Madrid Río" }, city: "Q2807", pop: { sl: 20 } }] });
  assert.ok(mad.list.some((c) => c.id === "Q2807")); assert.deepEqual(mad.viaPlace, []);
});

test("모든 여행지의 지역 묶음(T-086, D-087): 여행지가 많은 지방부터, 묶음 안은 받은 순서, 이름은 한글 표 → 현지어 → 그 밖", () => {
  // 고정 입력: data/cities.json.gz의 region.community(Q2807 마드리드·Q5836 톨레도 등)를 옮겼다. Qx는 표에 없는 지방을 흉내 낸 값
  const R = (c, community) => ({ ...c, region: community ? { community } : undefined });
  const list = [R(MADRID, "Q5756"), R(TENERIFE, "Q5813"), R(MALLORCA, "Q107356467"), R(TOLEDO, "Q5748"), R(SEGOVIA, "Q5739"), R(ALCALA, "Q5756"), R(LAGUNA, "Qx"), R({ id: "Qnone", n: {} }, "")];
  const regions = [{ id: "Qx", kind: "community", n: { local: "Melilla" } }];
  const g = destGroups(list, regions);
  assert.deepEqual(g.map((x) => [x.name, x.items.map((c) => c.id)]), [
    ["마드리드 자치주", ["Q2807", "Q190547"]], // 2곳이라 먼저, 받은 순서 그대로
    ["발레아레스 제도", ["Q8828"]], ["카나리아 제도", ["Q40846"]], ["카스티야 이 레온", ["Q15681"]], ["카스티야라만차", ["Q5836"]], ["Melilla", ["Qlaguna"]], // 1곳씩은 이름순(한글 정렬에서 로마자는 한글 뒤)
    ["그 밖", ["Qnone"]], // 지방이 없으면 맨 뒤
  ]);
  assert.deepEqual(destGroups([], regions), []);
  // 표: 여행지가 있는 17개 지방(data/cities.json.gz 2026-11-25, 여행지 111곳 모두 지방 정보가 있다)
  assert.equal(Object.keys(REGION_KO).length, 17);
  assert.equal(REGION_KO.Q5705, "카탈루냐");
});

// 고정 입력(T-087): data/cities.json.gz의 톨레도(대표 명소 hl·위키백과 wiki)와 data/e5/destinations.json.gz의 톨레도 소개(2026-11-14 생성).
// 대표 명소의 장소 데이터 이름은 places_tier1 + E5 이름(data/e5/index.json names)을 붙인 값(main.js applyPlaceKo)
const TOLEDO_FULL = {
  id: "Q5836", n: { ko: "톨레도", local: "Toledo", es: "Toledo", en: "Toledo" }, dest: { tier: 2, rank: 21 },
  hl: [{ id: "Q1123180", n: { ko: "톨레도 대성당", en: "Toledo Cathedral", local: "catedral de Toledo" } },
    { id: "Q1568115", n: { en: "Synagogue of Santa María la Blanca", local: "Sinagoga de Santa María la Blanca" } },
    { id: "Q3848124", n: { ko: "엘 그레코 박물관", en: "El Greco Museum", local: "Museo del Greco" } }],
  wiki: { es: "Toledo", en: "Toledo, Spain", ko: "톨레도" },
  ko: { summary: "톨레도는 카스티야라만차에 있는 역사 도시로 타호강(Tagus) 위 언덕에 자리하며 1986년 유네스코 세계유산이 됐다. 기원전 192년 무렵 로마가 점령한 뒤 서고트와 이슬람 통치를 거쳐 1085년 재정복됐다. 1500년대 중반 왕실이 마드리드로 옮기기 전까지 스페인 제국의 수도였다.",
    sources: [{ title: "Toledo", lang: "en", url: "https://en.wikivoyage.org/wiki/Toledo", license: "CC BY-SA 4.0" }], confidence: "보통", generated: "2026-11-14", food: "마사판(아몬드 과자)" },
};
const TOLEDO_PLACES = new Map([
  ["Q1123180", { id: "Q1123180", n: { ko: "톨레도 대성당", local: "catedral de Toledo", en: "Toledo Cathedral" } }],
  ["Q1568115", { id: "Q1568115", n: { ko: "산타 마리아 라 블랑카 시너고그", local: "Sinagoga de Santa María la Blanca", ko_src: "generated" } }],
  ["Q3848124", { id: "Q3848124", n: { ko: "엘 그레코 박물관", local: "Museo del Greco" } }],
]);

test("여행지 설명 펼침(T-087, D-088): 소개 전문, 대표 명소(장소 데이터의 한국어 이름 → 대표 명소의 원어), 음식, 생성 설명 표기, 위키백과, 라이선스", () => {
  const d = destDetail(TOLEDO_FULL, (id) => TOLEDO_PLACES.get(id) || null);
  assert.equal(d.summary, TOLEDO_FULL.ko.summary); // 줄의 한 줄 소개(첫 문장)와 달리 전문
  assert.deepEqual(d.highlights, ["톨레도 대성당", "산타 마리아 라 블랑카 시너고그", "엘 그레코 박물관"]);
  assert.equal(d.food, "마사판(아몬드 과자)");
  assert.deepEqual(d.gen, { date: "2026-11-14", confidence: "보통", links: [{ label: "en.wikivoyage · Toledo", url: "https://en.wikivoyage.org/wiki/Toledo" }] });
  assert.deepEqual(d.wiki, [
    { label: "ko.wikipedia", url: "https://ko.wikipedia.org/wiki/%ED%86%A8%EB%A0%88%EB%8F%84" },
    { label: "en.wikipedia", url: "https://en.wikipedia.org/wiki/Toledo%2C%20Spain" },
  ]);
  assert.deepEqual(d.license, { key: "bysa", label: "CC BY-SA 4.0", url: "https://creativecommons.org/licenses/by-sa/4.0/" });
  assert.equal(d.empty, false);
  // 장소 데이터가 없으면 대표 명소의 이름(한국어 → 원어), 같은 이름은 한 번
  const noPlaces = destDetail({ ...TOLEDO_FULL, hl: [...TOLEDO_FULL.hl, TOLEDO_FULL.hl[0]] });
  assert.deepEqual(noPlaces.highlights, ["톨레도 대성당", "Sinagoga de Santa María la Blanca", "엘 그레코 박물관"]);
  // 음식·위키백과가 없는 곳, 위키백과 글 출처가 더 있는 곳(루고: 음식 줄의 출처가 es.wikipedia)
  const lugo = destDetail({ id: "Q11125", hl: [], ko: { summary: "루고는 갈리시아의 도시다.", generated: "2026-11-14",
    sources: [{ title: "Lugo", lang: "en", url: "https://en.wikivoyage.org/wiki/Lugo" }, { title: "Lugo", lang: "es", url: "https://es.wikipedia.org/wiki/Lugo", for: "food" }] } });
  assert.equal(lugo.food, "");
  assert.deepEqual(lugo.wiki, []);
  assert.deepEqual(lugo.gen.links.map((l) => l.label), ["en.wikivoyage · Lugo", "es.wikipedia · Lugo"]);
  assert.equal(lugo.gen.confidence, "");
  // 소개도 대표 명소도 음식도 없으면 펼칠 것이 없다(목록 밖 지자체 등). 라이선스·생성 표기도 없다
  const bare = destDetail({ id: "Qx", n: { es: "X" }, wiki: { en: "X" } });
  assert.equal(bare.empty, true);
  assert.equal(bare.gen, null);
  assert.equal(bare.license, null);
  assert.equal(destDetail(null), null);
});

test("더 정하기 요약: 공항 없음과 기본 여행 형태, 공항·시각을 정한 뒤", () => {
  assert.equal(moreSummary(emptyTrip(), []), "공항 정하지 않음 · 예산 중가 · 하루 09:00~22:00 · 보통 8시간 · 식사 보통");
  // 이동 방식(D-132): 차를 고른 여행만 요약에 적는다. 값이 없거나 다른 값이면 대중교통·택시
  assert.equal(moreSummary({ ...emptyTrip(), transport: "car" }, []), "공항 정하지 않음 · 예산 중가 · 하루 09:00~22:00 · 보통 8시간 · 차로 이동 · 식사 보통");
  assert.equal(moreSummary({ ...emptyTrip(), transport: "transit" }, []), moreSummary(emptyTrip(), []));
  assert.equal(transportOf(emptyTrip()), "transit"); assert.equal(transportOf({ transport: "car" }), "car"); assert.equal(transportOf({ transport: "bus" }), "transit"); assert.equal(transportOf(null), "transit");
  assert.deepEqual(TRANSPORT.map(([k]) => k), ["transit", "car"]); assert.ok(TRANSPORT_HINT.includes("주차 여유 10분") && TRANSPORT_HINT.includes("렌터카·연료·통행료·주차비"));
  const ap = [{ id: "Q166276", iata: "MAD" }, { id: "Q1142", iata: "BCN" }];
  const t = { ...emptyTrip(), airportIn: "Q166276", timeIn: "10:30", airportOut: "Q1142", budget: "high", meals: ["normal", "drink"], dayStart: "08:30" };
  assert.equal(moreSummary(t, ap), "입국 MAD 10:30 · 출국 BCN · 예산 고가 · 하루 08:30~22:00 · 보통 8시간 · 식사 보통·반주");
  assert.equal(moreSummary({ ...emptyTrip(), timeOut: "18:00", meals: [] }, ap), "출국 18:00 · 예산 중가 · 하루 09:00~22:00 · 보통 8시간 · 식사 정하지 않음");
  // 여행 강도(D-116): 값이 없는 저장된 여행은 빡빡(6곳)으로 읽는다
  const { pace: _p, ...old } = emptyTrip(); assert.ok(moreSummary(old, ap).includes(" · 빡빡 10시간 · ")); assert.ok(moreSummary({ ...emptyTrip(), pace: "relaxed" }, ap).includes(" · 여유 6시간 · "));
  assert.deepEqual(PACE.map(([k]) => paceLabel(k)), ["여유 6시간", "보통 8시간", "빡빡 10시간"]); assert.ok(PACE_HINT.includes("관람과 시내 이동에 쓰는 시간")); // 강도는 하루 활동 시간이다(D-141)
  assert.equal(airportShort("XYZ", ap), "XYZ"); // 목록에 없는 값
  assert.equal(airportShort(null, ap), "");
});

test("입력 확인: 1판 validateTrip과 같은 조건, 기간·여행지 문구만 2판", () => {
  const e = tripErrors(emptyTrip());
  assert.deepEqual(Object.keys(e).sort(), Object.keys(validateTrip(emptyTrip())).sort());
  assert.equal(e.period, "달력에서 첫날과 끝날을 고르세요.");
  assert.equal(e.cities, "지도나 목록에서 여행지를 하나 이상 고르세요.");
  const long = tripErrors({ ...emptyTrip(), start: "2027-05-01", end: "2027-06-15", cities: ["Q2807"] });
  assert.equal(long.period, validateTrip({ ...emptyTrip(), start: "2027-05-01", end: "2027-06-15" }).period);
  assert.equal(tripErrors({ ...emptyTrip(), start: "2027-05-01", end: "2027-05-03", cities: ["Q2807"], dayStart: "22:00", dayEnd: "09:00" }).day, "마감 시각은 시작 시각보다 늦어야 합니다.");
  assert.deepEqual(tripErrors({ ...emptyTrip(), start: "2027-05-01", end: "2027-05-03", cities: ["Q2807"] }), {});
});

test("맨 아래 단추: 일정이 있으면 다시 만들기, 고른 장소가 있으면 만들기, 없으면 장소 고르러 가기(D-078 E8)", () => {
  assert.equal(tripAction({ hasItinerary: true, selectionCount: 0 }), "regen");
  assert.equal(tripAction({ hasItinerary: false, selectionCount: 3 }), "generate");
  assert.equal(tripAction({ hasItinerary: false, selectionCount: 0 }), "pick");
  assert.equal(tripAction(), "pick");
  assert.deepEqual(["regen", "generate", "pick"].map((k) => ACTION_LABEL[k]), ["일정 다시 만들기", "일정 만들기", "장소 고르러 가기"]);
});

test("장소 모드 맨 아래 안내 줄: 고른 곳이 0곳이면 누를 수 없는 이유를 보이고, 1곳 이상이면 보이지 않는다(D-083 2)", () => {
  assert.equal(pickHint({ selectionCount: 0 }), PICK_HINT);
  assert.equal(pickHint(), PICK_HINT);
  assert.equal(pickHint({ selectionCount: 1 }), "");
  assert.equal(PICK_HINT, "장소를 1곳 이상 고르면 일정을 만들 수 있습니다.");
});

test("여행지 고르기 지도 장면: 고른 순서 번호, 취향 원, 먼 섬은 틀에서 빼고, 고르거나 취향을 바꾸면 열쇠가 바뀐다", () => {
  const cands = pickCandidates(CITIES, []);
  const s = pickScene({ cands, selected: ["Q5836", "Q2807"], taste: ["Q15681"] });
  assert.equal(s.kind, "pick");
  assert.deepEqual(s.route, ["Q5836", "Q2807"]);
  assert.equal(s.points.find((p) => p.id === "Q5836").order, 1);
  assert.equal(s.points.find((p) => p.id === "Q2807").order, 2);
  assert.equal(s.points.find((p) => p.id === "Q15681").order, 0);
  assert.equal(s.points.find((p) => p.id === "Q15681").taste, true);
  assert.equal(s.hidePlaces, true);
  // 틀: 본토와 마요르카는 들고 테네리페(약 1,700km)는 빠진다
  assert.equal(s.frame.length, cands.length - 1);
  assert.ok(!s.frame.some((p) => p.lat < 30));
  assert.ok(PICK_FRAME_M > 600000 && PICK_FRAME_M < 1700000);
  const s2 = pickScene({ cands, selected: ["Q5836", "Q2807", "Q15681"], taste: ["Q15681"] });
  assert.notEqual(s.key, s2.key);
  assert.deepEqual(s.frame, s2.frame); // 고르기를 바꿔도 지도 틀은 같다(지도가 움직이지 않는다)
  assert.notEqual(s.key, pickScene({ cands, selected: ["Q5836", "Q2807"], taste: [] }).key);
  assert.equal(pickScene({ cands, selected: ["Qnone"] }).route.length, 0); // 좌표 없는(후보에 없는) 곳은 잇지 않는다
  assert.equal(pickScene({ cands, readOnly: true }).readOnly, true);
});

// 고정 입력(D-092): data/cities.json.gz의 산티아고데콤포스텔라 대표 명소와 data/norec.json의 해당 줄(2026-12-18 내보냄). 장소 이름은 main.js applyPlaceKo를 거친 값
test("여행지 설명의 대표 명소: 추천 제외 장소는 보이지 않고 다시 고른 곳이 든다 (D-092)", async () => {
  const { applyNorecHl } = await import("../../app/src/data/dest.js");
  const hl = (id, n) => ({ id, n });
  const santiago = { id: "Q14314", n: { ko: "산티아고데콤포스텔라" }, hl: [hl("Q41150", { ko: "산티아고 순례길" }), hl("Q205136", { ko: "산티아고데콤포스텔라 대성당" }), hl("Q155443", { en: "Hospital de los Reyes Católicos" })] };
  const file = { format: "trip01-norec", version: 1, items: { Q41150: { kind: "not_single", note: "순례길 전체", basis: "자료" } },
    hl: { Q14314: [santiago.hl[1], santiago.hl[2], hl("Q1568704", { en: "Monte do Gozo", local: "Monte do Gozo" })] } };
  const places = new Map([["Q155443", { id: "Q155443", n: { ko: "레예스 카톨리코스 병원", ko_src: "generated" } }], ["Q1568704", { id: "Q1568704", n: { ko: "몬테 도 고소", ko_src: "generated" } }]]);
  const get = (id) => places.get(id) || null;
  assert.deepEqual(destDetail(santiago, get).highlights, ["산티아고 순례길", "산티아고데콤포스텔라 대성당", "레예스 카톨리코스 병원"]); // 표를 붙이기 전
  assert.deepEqual(destDetail(applyNorecHl([santiago], file)[0], get).highlights, ["산티아고데콤포스텔라 대성당", "레예스 카톨리코스 병원", "몬테 도 고소"]);
});

test("맨 아래 안내 줄: 날짜를 받지 못한 여행지에서 고른 곳이 있으면 여행지 이름과 곳 수를 알린다(D-108)", () => {
  // 고정 입력: 모의 검증(T-115)의 라이브 재현과 같은 꼴(3일에 여행지 4곳, 6곳씩 고름. 넷째 여행지는 날이 없다)
  const rows = [{ name: "발렌시아", days: 1, picked: 6 }, { name: "알리칸테", days: 1, picked: 6 }, { name: "무르시아", days: 1, picked: 6 }, { name: "그라나다", days: 0, picked: 6 }];
  assert.equal(noDayHint(rows), "날짜가 없는 여행지: 그라나다. 여기서 고른 6곳은 일정에 들지 않습니다. 숙박에서 박 수를 나누거나 기간을 늘리세요.");
  // 날이 없어도 고른 곳이 없으면 알리지 않는다. 모든 여행지에 날이 있으면 빈 글
  assert.equal(noDayHint([{ name: "발렌시아", days: 2, picked: 6 }, { name: "그라나다", days: 0, picked: 0 }]), "");
  assert.equal(noDayHint(rows.slice(0, 3)), ""); assert.equal(noDayHint(), ""); assert.equal(noDayHint([null]), "");
  // 둘이면 둘 다, 셋 이상이면 첫 곳과 수. 곳 수는 합
  assert.match(noDayHint([{ name: "가", days: 1, picked: 1 }, { name: "나", days: 0, picked: 2 }, { name: "다", days: 0, picked: 3 }]), /^날짜가 없는 여행지: 나, 다\. 여기서 고른 5곳은/);
  assert.match(noDayHint([{ name: "나", days: 0, picked: 2 }, { name: "다", days: 0, picked: 3 }, { name: "라", picked: 1 }]), /^날짜가 없는 여행지: 나 등 3곳\. 여기서 고른 6곳은/);
});

// ── 식사의 양은 하나만(D-123) ──
import { MEAL_SIZE, mealsOf, toggleMeal } from "../../app/src/ui2/tripmodel.js";
import { mealSlots } from "../../app/src/engines/e4.js";
test("식사: 가볍게와 보통은 하나만 남고, 반주와 간식은 켜고 끈다. 예전에 둘 다 고른 여행은 가볍게로 읽는다 (D-123)", () => {
  assert.deepEqual(MEAL_SIZE, ["light", "normal"]);
  // 양: 누른 쪽만 남는다. 이미 고른 쪽을 다시 누르면 그대로다
  assert.deepEqual(toggleMeal(["normal"], "light"), ["light"]); assert.deepEqual(toggleMeal(["light", "drink"], "normal"), ["drink", "normal"]);
  assert.deepEqual(toggleMeal(["normal", "snack"], "normal"), ["normal", "snack"]); assert.deepEqual(toggleMeal([], "light"), ["light"]);
  // 반주와 간식: 켜고 끈다. 양은 건드리지 않는다
  assert.deepEqual(toggleMeal(["normal"], "drink"), ["normal", "drink"]); assert.deepEqual(toggleMeal(["normal", "drink", "snack"], "drink"), ["normal", "snack"]); assert.deepEqual(toggleMeal(["snack"], "snack"), []);
  // 입력은 바꾸지 않는다
  const m = ["normal", "drink"]; toggleMeal(m, "light"); assert.deepEqual(m, ["normal", "drink"]);
  // 예전에 둘 다 골라 저장한 여행: 엔진이 읽는 대로 가볍게만 남겨 보인다
  assert.deepEqual(mealsOf({ meals: ["light", "normal", "snack"] }), ["light", "snack"]); assert.deepEqual(mealsOf({ meals: ["normal", "light"] }), ["light"]);
  assert.deepEqual(mealsOf({ meals: ["normal"] }), ["normal"]); assert.deepEqual(mealsOf({}), []); assert.deepEqual(mealsOf(), []); assert.deepEqual(mealsOf({ meals: "x" }), []);
  assert.deepEqual(toggleMeal(["light", "normal"], "drink"), ["light", "drink"]); assert.deepEqual(toggleMeal(["light", "normal"], "normal"), ["normal"]);
  assert.ok(moreSummary({ ...emptyTrip(), meals: ["normal", "light", "drink"] }, []).endsWith("식사 가볍게·반주"));
  // 엔진도 둘 다 있으면 가볍게로 읽는다(끼니가 15분 짧다). 그래서 보이는 값과 계산이 같다
  const len = (meals) => mealSlots(meals).map((s) => s.min);
  assert.deepEqual(len(["light", "normal"]), len(["light"])); assert.notDeepEqual(len(["light"]), len(["normal"])); assert.deepEqual(len([]), len(["normal"]));
});

test("당일치기 묻기(D-131): 이미 고른 묵는 여행지에서 편도(이동 + 여유) 120분 이내인 가장 가까운 곳", () => {
  assert.equal(DAYTRIP_ASK_MIN, 120);
  const legs = { mad: { mode: "train", min: 25, allow: 60 }, ava: { mode: "car", min: 60, allow: 0 }, bcn: { mode: "train", min: 170, allow: 60 } };
  assert.deepEqual(dayTripOffer(["bcn", "mad", "ava"], (id) => legs[id]), { base: "ava", mode: "car", min: 60, allow: 0, total: 60 }); // 여유를 넣은 편도가 가장 짧은 곳
  assert.deepEqual(dayTripOffer(["bcn", "mad"], (id) => legs[id]), { base: "mad", mode: "train", min: 25, allow: 60, total: 85 });
  assert.equal(dayTripOffer(["bcn"], (id) => legs[id]), null); // 120분을 넘는다
  assert.equal(dayTripOffer(["x"], () => ({ mode: "train", min: 61, allow: 60 })), null); assert.equal(dayTripOffer(["x"], () => ({ mode: "train", min: 60, allow: 60 })).total, 120); // 경계
  assert.equal(dayTripOffer(["x"], () => null), null); assert.equal(dayTripOffer([], () => legs.mad), null);
  assert.equal(dayTripAskText("2번째 여행지로 고름 · 세고비아", "마드리드", "기차 25분", "1시간 25분"),
    "2번째 여행지로 고름 · 세고비아. 마드리드에서 기차 25분(역·공항을 오가는 여유를 넣어 편도 약 1시간 25분)입니다. 마드리드에 묵으면서 당일치기로 다녀올까요?");
  // 여유가 없는 수단(차량)은 같은 시간을 두 번 적지 않는다(D-133)
  assert.equal(dayTripAskText("2번째 여행지로 고름 · 모니스트롤데몬세라트", "바르셀로나", "차량 36분"), "2번째 여행지로 고름 · 모니스트롤데몬세라트. 바르셀로나에서 차량 36분(편도)입니다. 바르셀로나에 묵으면서 당일치기로 다녀올까요?");
  assert.equal(dayTripDoneText("세고비아", "마드리드"), "세고비아를 마드리드에 묵으면서 다녀오는 당일치기로 정했습니다. 숙박 모드에서 박 수를 늘리면 묵는 여행지로 바뀝니다.");
  assert.ok(dayTripDoneText("톨레도", "마드리드", true).endsWith("\"일정 다시 만들기\"를 누르면 일정에 들어갑니다."));
});

import { dayTripAutoText, dayTripHubText, stayDoneText } from "../../app/src/ui2/tripmodel.js";
test("당일치기 본거지와 알림 글(D-161): 닿는 묵는 여행지 가운데 본거지 점수가 가장 높은 곳", () => {
  // 코르도바(편도 40분, 0.757)보다 먼 세비야(110분, 0.84)가 본거지다. 점수를 주지 않으면 전처럼 가장 가까운 곳
  const legs = { cor: { mode: "car", min: 40, allow: 0 }, sev: { mode: "car", min: 110, allow: 0 }, mad: { mode: "train", min: 150, allow: 60 } }, sc = { cor: 0.757, sev: 0.84, mad: 0.997 };
  assert.equal(dayTripOffer(["cor", "sev", "mad"], (id) => legs[id], 120, (id) => sc[id]).base, "sev"); assert.equal(dayTripOffer(["cor", "sev", "mad"], (id) => legs[id]).base, "cor");
  assert.equal(dayTripOffer(["sev", "cor"], (id) => legs[id], 120, () => 0.5).base, "cor"); assert.equal(dayTripOffer(["cor", "sev"], (id) => legs[id], 120, () => null).base, "cor"); // 점수가 같거나 없으면 가까운 곳
  assert.equal(dayTripOffer(["mad"], (id) => legs[id], 120, (id) => sc[id]), null); // 점수가 높아도 한도를 넘으면 아니다
  // 근교 후보의 본거지도 같은 규칙으로 적는다
  const dests = [{ id: "x", dest: { rank: 9 } }], oneWay = (id) => legs[id];
  assert.equal(dayTripCandidates({ dests, picked: ["cor", "sev"], stays: ["cor", "sev"], oneWay, score: (id) => sc[id] })[0].base, "sev");
  assert.equal(dayTripCandidates({ dests, picked: ["cor", "sev"], stays: ["cor", "sev"], oneWay })[0].base, "cor");
  assert.equal(DAYTRIP_CAND_NOTE, "고른 여행지에 묵으면서 편도 2시간 안에 다녀올 수 있는 곳입니다(어림값). 넣으면 더 큰 여행지에 묵으면서 다녀오는 당일치기로 잡거나, 그렇게 할지 묻습니다.");
  // 넣자마자 당일치기로 잡았을 때, 넣은 곳이 본거지가 되었을 때, "묵기로"를 눌렀을 때의 글
  assert.equal(dayTripAutoText("2번째 여행지로 고름 · 세고비아", "마드리드", "기차 25분"), "2번째 여행지로 고름 · 세고비아. 마드리드에서 기차 25분이라 마드리드에 묵으면서 다녀오는 당일치기로 잡았습니다.");
  assert.equal(dayTripHubText("1번째 여행지로 고름 · 마드리드", "마드리드", ["세고비아", "톨레도"]), "1번째 여행지로 고름 · 마드리드. 가까운 세고비아, 톨레도는 마드리드에 묵으면서 다녀오는 당일치기로 바뀌었습니다. 숙박에서 박 수를 늘리면 묵는 여행지로 돌아갑니다.");
  assert.match(dayTripHubText("b", "말라가", ["마르베야", "네르하"]), /가까운 마르베야, 네르하는 말라가에/); assert.match(dayTripHubText("b", "바르셀로나", ["시체스"]), /가까운 시체스는 /); assert.match(dayTripHubText("b", "알리칸테", ["베니도름"]), /가까운 베니도름은 /);
  // 당일치기로 잡았다는 알림에 이어 추천 담기를 물을 때 마침표가 겹치지 않는다
  assert.equal(offerText(dayTripAutoText("2번째 여행지로 고름 · 세고비아", "마드리드", "기차 25분"), 4), "2번째 여행지로 고름 · 세고비아. 마드리드에서 기차 25분이라 마드리드에 묵으면서 다녀오는 당일치기로 잡았습니다. 추천 4곳을 담을까요?");
  assert.equal(offerText("2번째 여행지로 고름 · 톨레도", 5), "2번째 여행지로 고름 · 톨레도. 추천 5곳을 담을까요?");
  assert.equal(stayDoneText("세고비아"), "세고비아에서 1박 하도록 정했습니다. 숙박에서 박 수를 바꿀 수 있습니다.");
  assert.ok(stayDoneText("세고비아", true).endsWith("\"일정 다시 만들기\"를 누르면 일정에 들어갑니다."));
});

test("dayTripCandidates: 묵는 여행지에서 편도 120분 이내인 여행지 목록의 도시를 인기순으로(D-134)", () => {
  const d = (id, rank, extra = {}) => ({ id, dest: { rank }, ...extra });
  const dests = [d("tol", 21), d("seg", 39), d("val", 26), d("far", 5), d("mad", 1), d("isl", 3, { kind: "island" }), d("in", 8, { island: "isl" }), { id: "nodest" }];
  const legs = { tol: { mode: "car", min: 64, allow: 0 }, seg: { mode: "train", min: 25, allow: 60 }, val: { mode: "train", min: 54, allow: 60 }, far: { mode: "train", min: 150, allow: 60 }, isl: { mode: "car", min: 10, allow: 0 }, in: { mode: "car", min: 10, allow: 0 }, nodest: { mode: "car", min: 10, allow: 0 } };
  const oneWay = (base, c) => (base === "mad" ? legs[c.id] || null : base === "bcn" && c.id === "tol" ? { mode: "car", min: 30, allow: 0 } : null);
  const r = dayTripCandidates({ dests, picked: ["mad"], stays: ["mad"], oneWay });
  assert.deepEqual(r, [{ id: "tol", base: "mad", mode: "car", min: 64, allow: 0, total: 64 }, { id: "val", base: "mad", mode: "train", min: 54, allow: 60, total: 114 }, { id: "seg", base: "mad", mode: "train", min: 25, allow: 60, total: 85 }]); // 인기순(21, 26, 39위). 먼 곳·섬·섬 안의 곳·목록 밖은 빠진다
  assert.deepEqual(dayTripCandidates({ dests, picked: ["mad", "seg"], stays: ["mad"], oneWay }).map((x) => x.id), ["tol", "val"]); // 이미 고른 곳은 빠진다
  assert.deepEqual(dayTripCandidates({ dests, picked: ["mad", "bcn"], stays: ["mad", "bcn"], oneWay })[0], { id: "tol", base: "bcn", mode: "car", min: 30, allow: 0, total: 30 }); // 가장 가까운 묵는 여행지가 본거지
  assert.deepEqual(dayTripCandidates({ dests, picked: ["mad"], stays: [], oneWay }), []); assert.deepEqual(dayTripCandidates({ dests, picked: [], stays: ["mad"], oneWay: () => null }), []);
  assert.equal(dayTripCandidates({ dests, picked: ["mad"], stays: ["mad"], oneWay, limit: 70 }).length, 1);
  assert.equal(dayTripCandNote("마드리드", "기차 25분", "1시간"), "마드리드에서 기차 25분 + 여유 1시간"); assert.equal(dayTripCandNote("마드리드", "차량 1시간 4분"), "마드리드에서 차량 1시간 4분");
  assert.equal(DAYTRIP_CAND_SHOWN, 6); assert.ok(DAYTRIP_CAND_NOTE.includes("편도 2시간") && DAYTRIP_ASK_MIN === 120);
});

// ── 여행지 순서를 맞췄다는 알림 글(D-139, D-154) ──
import { orderNoteText, orderShortNote } from "../../app/src/ui2/tripmodel.js";
test("순서 알림 글: 이동이 줄어 바꾼 순서는 줄어든 시간을, 공항 도시 때문에 바꾼 순서는 이유를 적는다(D-154)", () => {
  const name = (id) => ({ mad: "마드리드", bcn: "바르셀로나", vlc: "발렌시아" })[id], fmt = (m) => `${Math.floor(m / 60)}시간 ${m % 60}분`;
  assert.equal(orderNoteText({ save: 544, pins: null }, name, fmt), "여행지 순서를 이동이 짧게 맞췄습니다(이동 9시간 4분 줄어듦. 숙박에서 순서를 직접 바꾸면 그 순서를 지킵니다).");
  assert.equal(orderNoteText({ save: -37, pins: { first: "mad", last: "bcn", round: false, swap: false } }, name, fmt), "여행지 순서를 맞췄습니다: 입국 공항이 있는 마드리드에서 시작하고 출국 공항이 있는 바르셀로나에서 끝납니다(숙박에서 순서를 직접 바꾸면 그 순서를 지킵니다).");
  assert.ok(orderNoteText({ save: 10, pins: { first: "mad", last: null, round: false, swap: false } }, name).includes("입국 공항이 있는 마드리드에서 시작합니다("));
  assert.ok(orderNoteText({ save: 10, pins: { first: null, last: "bcn", round: false, swap: false } }, name).includes("출국 공항이 있는 바르셀로나에서 끝납니다("));
  assert.ok(orderNoteText({ save: 0, pins: { first: "vlc", last: null, round: true, swap: false } }, name).includes("공항이 있는 발렌시아에서 시작합니다(")); // 왕복
  assert.ok(orderNoteText({ save: 0, pins: { first: null, last: "vlc", round: true, swap: true } }, name).includes("출국 비행기가 일러 공항이 있는 발렌시아에서 끝납니다("));
  assert.ok(!orderNoteText({ save: -37, pins: { first: "mad", last: null, round: false, swap: false } }, name).includes("줄어듦")); // 늘어난 이동을 "줄어듦"으로 적지 않는다
  // 여행지를 넣을 때의 알림 끝 글: 순서가 그대로면 없음, 바뀌었으면 이유
  assert.equal(orderShortNote(false, { first: "mad", last: null }), ""); assert.equal(orderShortNote(true, null), " · 이동이 짧게 순서를 맞춤");
  assert.equal(orderShortNote(true, { first: "mad", last: null }), " · 공항이 있는 도시에 맞춰 순서를 맞춤"); assert.equal(orderShortNote(true, { first: null, last: null }), " · 이동이 짧게 순서를 맞춤");
});
