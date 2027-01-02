import { test } from "node:test";
import assert from "node:assert/strict";
import { dateParts, shortDate, longDate, periodTitle, nightsText, dayRangeText, dayRuns, cityRows, tripLabel, tripSubline, tripName, TRIP_NAME_MAX } from "../../app/src/ui2/model.js";
import { emptyPlan, migrate } from "../../app/src/state/plan.js";
import { exportPlanJson, importPlanJson } from "../../app/src/engines/export.js";

test("ui2 model: 날짜 표기(문서 04 9절)", () => {
  assert.deepEqual(dateParts("2027-05-01"), { y: 2027, m: 5, d: 1, dow: "토" });
  assert.equal(dateParts("2027-02-30"), null); assert.equal(dateParts("5/1"), null); assert.equal(dateParts(undefined), null);
  assert.equal(shortDate("2027-05-02"), "5/2 일"); assert.equal(shortDate("x"), "");
  assert.equal(longDate("2027-05-10"), "5월 10일(월)");
  assert.equal(periodTitle("2027-05-01", "2027-05-10"), "5월 1일(토) – 10일(월)");
  assert.equal(periodTitle("2027-05-30", "2027-06-02"), "5월 30일(일) – 6월 2일(수)");
  assert.equal(periodTitle("2027-12-30", "2028-01-02"), "2027년 12월 30일(목) – 2028년 1월 2일(일)");
  assert.equal(periodTitle("2027-05-01", "2027-05-01"), "5월 1일(토)");
  assert.equal(periodTitle("", "2027-05-01"), "");
  assert.equal(nightsText(3), "3박"); assert.equal(nightsText(0), "당일"); assert.equal(nightsText(undefined), "당일");
  assert.equal(dayRangeText(1, 3), "1–3일"); assert.equal(dayRangeText(3, 3), "3일"); assert.equal(dayRangeText(null, null), "");
});

// 마드리드 3 · 톨레도 1(당일) · 코르도바 1 · 세비야 3 · 그라나다 2 = 10일(일정 생성의 날짜 배분과 같은 모양)
const ORDER = ["Q2807", "Q5836", "Q5818", "Q8717", "Q8810"];
const DAYS = ["Q2807", "Q2807", "Q2807", "Q5836", "Q5818", "Q8717", "Q8717", "Q8717", "Q8810", "Q8810"].map((cityId, i) => ({ date: `2027-05-${String(i + 1).padStart(2, "0")}`, cityId }));
const NIGHTS = { Q2807: 3, Q5836: 0, Q5818: 1, Q8717: 3, Q8810: 2 };

test("ui2 model: 날짜 띠의 도시 묶음", () => {
  const runs = dayRuns(DAYS);
  assert.deepEqual(runs.map((r) => [r.cityId, r.days.map((d) => d.n)]), [["Q2807", [1, 2, 3]], ["Q5836", [4]], ["Q5818", [5]], ["Q8717", [6, 7, 8]], ["Q8810", [9, 10]]]);
  assert.equal(runs[1].days[0].date, "2027-05-04");
  assert.deepEqual(dayRuns([]), []);
  // 같은 도시가 떨어져 다시 나오면 따로 묶는다
  assert.deepEqual(dayRuns([{ date: "a", cityId: "A" }, { date: "b", cityId: "B" }, { date: "c", cityId: "A" }]).map((r) => r.cityId), ["A", "B", "A"]);
});

test("ui2 model: 개요의 도시 줄(날짜 범위와 박 수)", () => {
  const rows = cityRows(ORDER, DAYS, (id) => NIGHTS[id]);
  assert.deepEqual(rows.map((r) => [r.cityId, r.first, r.last, r.count, r.nights]), [
    ["Q2807", 1, 3, 3, 3], ["Q5836", 4, 4, 1, 0], ["Q5818", 5, 5, 1, 1], ["Q8717", 6, 8, 3, 3], ["Q8810", 9, 10, 2, 1],
  ]); // 마지막 여행지는 떠나는 날을 뺀다: 9박 10일
  assert.equal(rows.reduce((s, r) => s + r.nights, 0), 8 + 0); // 톨레도를 당일로 둔 이 표본은 박 수 합이 8(그라나다 1박)
  // 정한 박 수보다 날이 모자라면 날 수까지만
  assert.equal(cityRows(["A", "B"], [{ cityId: "A" }, { cityId: "A" }, { cityId: "B" }], () => 5)[0].nights, 2);
  // 날을 받지 못한 여행지
  assert.deepEqual(cityRows(["A", "B"], [{ cityId: "A" }], () => 1), [{ cityId: "A", first: 1, last: 1, count: 1, nights: 0 }, { cityId: "B", first: null, last: null, count: 0, nights: 0 }]);
  assert.deepEqual(cityRows([], []), []);
});

test("ui2 model: 여행 이름과 보조 줄", () => {
  assert.equal(tripLabel([], 0), "새 여행");
  assert.equal(tripLabel(["마드리드"], 4), "마드리드 4일");
  assert.equal(tripLabel(["마드리드", "톨레도", "코르도바", "세비야", "그라나다"], 10), "마드리드 외 4곳 · 10일");
  assert.equal(tripLabel(["마드리드", "톨레도"], 0), "마드리드 외 1곳");
  assert.equal(tripSubline({ start: "2027-05-01", end: "2027-05-10", people: 2, cityCount: 5 }), "2027년 · 9박 10일 · 2명 · 도시 5곳");
  assert.equal(tripSubline({ start: "2027-05-01", end: "2027-05-01", people: 1, cityCount: 1 }), "2027년 · 당일 · 1명 · 도시 1곳");
  assert.equal(tripSubline({ start: "2027-12-30", end: "2028-01-02", people: 2, cityCount: 0 }), "2027~2028년 · 3박 4일 · 2명");
  assert.equal(tripSubline({ start: "", end: "", people: 2, cityCount: 3 }), "2명 · 도시 3곳");
});

test("ui2 model: 여행 이름 칸(D-078 E1): 붙인 이름이 먼저, 비우면 자동 이름", () => {
  const five = ["마드리드", "톨레도", "코르도바", "세비야", "그라나다"];
  assert.equal(tripLabel(five, 10, "엄마와 스페인"), "엄마와 스페인");
  assert.equal(tripLabel(five, 10, ""), "마드리드 외 4곳 · 10일");
  assert.equal(tripLabel(five, 10, "   "), "마드리드 외 4곳 · 10일"); // 공백만이면 비운 것
  assert.equal(tripLabel(five, 10, undefined), "마드리드 외 4곳 · 10일"); // 이름 항목이 없는 예전 계획
  assert.equal(tripLabel(five, 10, 42), "마드리드 외 4곳 · 10일"); // 문자열이 아니면 쓰지 않는다
  assert.equal(tripLabel([], 0, "봄 여행"), "봄 여행"); // 여행지를 고르기 전에도 이름이 있으면 그 이름
  assert.equal(tripName("  봄\n여행   둘째 주 "), "봄 여행 둘째 주");
  assert.equal(tripName("가".repeat(TRIP_NAME_MAX + 5)).length, TRIP_NAME_MAX);
  assert.equal(tripName(null), "");
});

test("ui2 model: 여행 이름 칸은 예전 저장 데이터·계획 파일과 함께 쓴다(D-078 E1)", () => {
  // 이름이 없는 예전 계획: 읽어도 이름 항목이 생기지 않고 자동 이름을 쓴다
  const old = migrate({ trip: { start: "2027-05-01", end: "2027-05-10", cities: ["Q2807"], people: 2 }, selection: [] });
  assert.equal(old.trip.name, undefined);
  assert.equal(tripLabel(["마드리드"], 10, old.trip.name), "마드리드 10일");
  // 이름이 있는 계획: 기기 저장(migrate)과 계획 파일 내보내기·가져오기에서 그대로 남는다
  const p = { ...emptyPlan(), trip: { ...emptyPlan().trip, name: "엄마와 스페인" } };
  assert.equal(migrate(JSON.parse(JSON.stringify(p))).trip.name, "엄마와 스페인");
  assert.equal(importPlanJson(exportPlanJson(p)).trip.name, "엄마와 스페인");
});

test("ui2 model: 당일치기 날의 밤은 본거지에서 잔다 — 본거지의 박 수에 넣고, 당일치기 여행지의 줄에는 본거지를 적는다 (D-131)", () => {
  // 5일: 마드리드, 마드리드, 세고비아(마드리드에서), 톨레도(마드리드에서), 마드리드
  const days = [{ cityId: "M" }, { cityId: "M" }, { cityId: "S", base: "M" }, { cityId: "T", base: "M" }, { cityId: "M" }];
  const rows = cityRows(["M", "S", "T"], days, (id) => (id === "M" ? 4 : 0));
  assert.deepEqual(rows, [
    { cityId: "M", first: 1, last: 5, count: 3, nights: 4 }, // 자기 날 3 + 당일치기 날 2 = 5일을 자고 마지막 날은 떠난다
    { cityId: "S", first: 3, last: 3, count: 1, nights: 0, base: "M" }, { cityId: "T", first: 4, last: 4, count: 1, nights: 0, base: "M" },
  ]);
  assert.equal(rows.reduce((a, r) => a + r.nights, 0), 4); // 4박 5일
  // 본거지가 마지막 묵는 곳이 아닐 때: 마드리드 3박(당일치기 날 포함), 세비야 2박
  const d2 = [{ cityId: "M" }, { cityId: "M" }, { cityId: "S", base: "M" }, { cityId: "V" }, { cityId: "V" }, { cityId: "V" }];
  assert.deepEqual(cityRows(["M", "S", "V"], d2, (id) => ({ M: 3, S: 0, V: 2 })[id]).map((r) => [r.cityId, r.nights, r.base || null]), [["M", 3, null], ["S", 0, "M"], ["V", 2, null]]);
  // 날짜를 받지 못한 당일치기 여행지에도 본거지를 적는다(bases)
  assert.deepEqual(cityRows(["M", "S"], [{ cityId: "M" }, { cityId: "M" }], () => 1, { S: "M" })[1], { cityId: "S", first: null, last: null, count: 0, nights: 0, base: "M" });
});

// --- 들렀다 가기(D-163, T-163) ---
import { towardKo, onwardLabel } from "../../app/src/ui2/model.js";

test("towardKo·onwardLabel(D-163): 받침이 없거나 ㄹ 받침이면 '로', 그 밖의 받침은 '으로'", () => {
  assert.equal(towardKo("그라나다"), "그라나다로"); assert.equal(towardKo("마드리드"), "마드리드로"); assert.equal(towardKo("테루엘"), "테루엘로");
  assert.equal(towardKo("레온"), "레온으로"); assert.equal(towardKo("산세바스티안"), "산세바스티안으로"); assert.equal(towardKo("Q1"), "Q1(으)로"); assert.equal(towardKo(""), "(으)로");
  assert.equal(onwardLabel("그라나다"), "그라나다로 가는 길에 들름"); assert.equal(onwardLabel("레온"), "레온으로 가는 길에 들름");
});

test("cityRows의 들렀다 가는 곳(D-163): 그날 밤은 다음 숙박지의 박 수에 들고, 줄에는 base 대신 onward와 from을 적는다", () => {
  // 말라가 2박, 네르하(들렀다 가기), 그라나다: 3일째에 네르하를 보고 그라나다에서 잔다
  const days = [{ cityId: "L" }, { cityId: "L" }, { cityId: "N", onward: "G" }, { cityId: "G" }, { cityId: "G" }], pass = { N: { from: "L", to: "G" } };
  const rows = cityRows(["L", "N", "G"], days, (id) => ({ L: 2, N: 0, G: 3 })[id], { N: "L" }, pass);
  assert.deepEqual(rows[0], { cityId: "L", first: 1, last: 2, count: 2, nights: 2 });
  assert.deepEqual(rows[1], { cityId: "N", first: 3, last: 3, count: 1, nights: 0, onward: "G", from: "L" }); // 본거지(base)는 적지 않는다
  assert.deepEqual(rows[2], { cityId: "G", first: 4, last: 5, count: 2, nights: 2 }); // 마지막 여행지: 그날 밤(3일째)과 4일째 밤
  // 다음 숙박지가 마지막이 아니면 정한 박 수(들렀다 간 날의 밤 포함)를 넘지 않게 센다
  const d2 = [...days, { cityId: "C" }];
  assert.equal(cityRows(["L", "N", "G", "C"], d2, (id) => ({ L: 2, N: 0, G: 3, C: 1 })[id], { N: "L" }, pass)[2].nights, 3);
  // 날짜를 받지 못한 들렀다 가는 곳에도 적는다. pass를 주지 않으면 전과 같다
  assert.deepEqual(cityRows(["L", "N", "G"], [{ cityId: "L" }, { cityId: "G" }], () => 1, { N: "L" }, pass)[1], { cityId: "N", first: null, last: null, count: 0, nights: 0, onward: "G", from: "L" });
  assert.deepEqual(cityRows(["L", "N", "G"], [{ cityId: "L" }, { cityId: "G" }], () => 1, { N: "L" })[1], { cityId: "N", first: null, last: null, count: 0, nights: 0, base: "L" });
  // 본거지의 날 사이에 놓인 당일치기(다녀오는 날을 고른 경우): 본거지의 줄은 처음과 끝 날을 잇는다
  const mid = cityRows(["M", "S"], [{ cityId: "M" }, { cityId: "S", base: "M" }, { cityId: "M" }, { cityId: "M" }], () => 3, { S: "M" });
  assert.deepEqual(mid.map((r) => [r.cityId, r.first, r.last, r.count, r.nights, r.base || null]), [["M", 1, 4, 3, 3, null], ["S", 2, 2, 1, 0, "M"]]);
  assert.deepEqual(dayRuns([{ date: "a", cityId: "M" }, { date: "b", cityId: "S", base: "M" }, { date: "c", cityId: "M" }]).map((r) => [r.cityId, r.days.map((d) => d.n)]), [["M", [1]], ["S", [2]], ["M", [3]]]);
});
