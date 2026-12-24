// 해 뜨는 시각·지는 시각과 스페인 전국 공휴일(D-114)
import { test } from "node:test";
import assert from "node:assert/strict";
import { sunTimes, spainOffsetMin, CANARY_LON } from "../../app/src/engines/sun.js";
import { easter, holidayOn, FIXED_HOLIDAYS } from "../../app/src/engines/holidays.js";

const hm = (s) => { const [h, m] = s.split(":").map(Number); return h * 60 + m; };
const near = (got, want, tol = 3) => assert.ok(Math.abs(got - hm(want)) <= tol, `${got}분, 기대 ${want}(${hm(want)}분)`);

test("해 뜨는 시각·지는 시각: 마드리드의 하지와 동지(timeanddate.com의 2027년 표와 3분 안)", () => {
  const dec = sunTimes(40.4168, -3.7038, "2027-12-21"); near(dec.rise, "08:34"); near(dec.set, "17:51");
  const jun = sunTimes(40.4168, -3.7038, "2027-06-21"); near(jun.rise, "06:44"); near(jun.set, "21:48");
  assert.ok(Number.isInteger(dec.rise) && Number.isInteger(dec.set));
});

test("해 뜨는 시각·지는 시각: 시간대와 여름 시간", () => {
  // 본토는 UTC+1(여름 +2), 카나리아는 UTC+0(여름 +1). 여름 시간은 3월 마지막 일요일부터 10월 마지막 일요일 전날까지
  assert.equal(spainOffsetMin(-3.7, "2027-01-15"), 60); assert.equal(spainOffsetMin(-3.7, "2027-07-15"), 120);
  assert.equal(spainOffsetMin(-15.4, "2027-01-15"), 0); assert.equal(spainOffsetMin(-15.4, "2027-07-15"), 60);
  assert.equal(spainOffsetMin(-3.7, "2027-03-27"), 60); assert.equal(spainOffsetMin(-3.7, "2027-03-28"), 120); // 2027년 3월 28일이 마지막 일요일
  assert.equal(spainOffsetMin(-3.7, "2027-10-30"), 120); assert.equal(spainOffsetMin(-3.7, "2027-10-31"), 60); // 2027년 10월 31일이 마지막 일요일
  assert.ok(CANARY_LON < -9.3 && CANARY_LON > -13.3); // 갈리시아의 서쪽 끝과 카나리아의 동쪽 끝 사이
  // 같은 날 같은 위도면 서쪽일수록 늦게 뜬다(경도 1도에 4분). 시간대가 같을 때
  const a = sunTimes(40, -3, "2027-04-10"), b = sunTimes(40, -8, "2027-04-10"); assert.ok(Math.abs((b.rise - a.rise) - 20) <= 1 && Math.abs((b.set - a.set) - 20) <= 1);
  // 카나리아(라스팔마스): 겨울에도 본토 북부보다 낮이 길다
  const lp = sunTimes(28.1235, -15.4363, "2027-12-21"), co = sunTimes(43.3623, -8.4115, "2027-12-21");
  assert.ok(lp.set - lp.rise > co.set - co.rise + 60); assert.ok(lp.rise > 7 * 60 && lp.rise < 8 * 60 + 15 && lp.set > 17 * 60 + 45 && lp.set < 18 * 60 + 30);
});

test("해 뜨는 시각·지는 시각: 잘못된 입력과 해가 지지 않는 곳", () => {
  assert.equal(sunTimes(40, -3, "2027-13"), null); assert.equal(sunTimes(NaN, -3, "2027-06-21"), null); assert.equal(sunTimes(40, undefined, "2027-06-21"), null); assert.equal(sunTimes(40, -3, null), null);
  assert.equal(sunTimes(80, 0, "2027-06-21"), null); // 백야
});

test("전국 공휴일: 날짜가 같은 9일과 성금요일", () => {
  assert.equal(Object.keys(FIXED_HOLIDAYS).length, 9);
  for (const [md, name] of Object.entries(FIXED_HOLIDAYS)) assert.equal(holidayOn(`2027-${md}`), name);
  // 부활절: 2024-03-31, 2025-04-20, 2026-04-05, 2027-03-28, 2028-04-16(그레고리 계산법)
  assert.deepEqual([2024, 2025, 2026, 2027, 2028].map(easter), ["2024-03-31", "2025-04-20", "2026-04-05", "2027-03-28", "2028-04-16"]);
  assert.equal(holidayOn("2027-03-26"), "성금요일"); assert.equal(holidayOn("2026-04-03"), "성금요일"); assert.equal(holidayOn("2024-03-29"), "성금요일");
  // 자치주마다 다른 날은 넣지 않는다: 성목요일, 부활절 월요일
  assert.equal(holidayOn("2027-03-25"), null); assert.equal(holidayOn("2027-03-29"), null);
  assert.equal(holidayOn("2027-05-02"), null); assert.equal(holidayOn(""), null); assert.equal(holidayOn(null), null); assert.equal(holidayOn("2027-5-1"), null);
});
