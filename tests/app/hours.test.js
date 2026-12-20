import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseOpening, hoursOn, openOn, fitWindow, weekKo, windowsKo, timeKo, dateParts, HOURS_WAIT_MAX } from "../../app/src/engines/hours.js";

// 2027-06-01은 화요일. 06-05 토, 06-06 일, 06-07 월
const on = (txt, iso) => hoursOn(parseOpening(txt), iso);
const wk = (txt, iso = "2027-06-01") => { const w = weekKo(parseOpening(txt), iso); return w ? (w.note ? `${w.text} (${w.note})` : w.text) : null; };
const W = (txt, iso) => { const r = on(txt, iso); return r && r.windows ? r.windows : r; };

test("요일별 시간대: 일요일 마감이 다르고, 적지 않은 요일은 쉬는 날이다(D-099)", () => {
  const prado = "Mon-Sat 10:00-20:00, Sun 10:00-19:00";
  assert.deepEqual(W(prado, "2027-06-06"), [[600, 1140]]); assert.deepEqual(W(prado, "2027-06-07"), [[600, 1200]]);
  assert.equal(wk(prado), "월~토 10:00~20:00 · 일 10:00~19:00");
  assert.equal(on("Tue-Sun 10:00-20:00", "2027-06-07").closed, true); assert.deepEqual(W("Tue-Sun 10:00-20:00", "2027-06-08"), [[600, 1200]]);
  assert.equal(wk("Tue-Sun 10:00-20:00"), "월 휴무 · 화~일 10:00~20:00");
  assert.equal(wk("10:00-19:00 Tue-Sun"), "월 휴무 · 화~일 10:00~19:00"); // 시간 뒤에 오는 요일
  assert.equal(wk("Mon closed; Tue-Sun 09:30-18:30"), "월 휴무 · 화~일 09:30~18:30");
  assert.equal(wk("De martes a domingo de 10:00 a 20:00. Cerrado los lunes"), "월 휴무 · 화~일 10:00~20:00"); // 스페인어
  assert.equal(wk("L-V 10:00-14:00 y 17:00-20:00, S 10:00-14:00"), "월~금 10:00~14:00, 17:00~20:00 · 토 10:00~14:00 · 일 휴무"); // 스페인어 한 글자 요일
  // 날짜를 모르면 요일을 가리지 않고 글의 첫 시간대
  assert.deepEqual(hoursOn(parseOpening(prado), null), { windows: [[600, 1200]], approx: true });
});

test("하루에 여러 시간대, 분 없는 시각, OSM 꼴, 자정을 넘는 마감, 24시간", () => {
  assert.deepEqual(W("Mon–Sat 10–13 and 16–19, Sun 16–19", "2027-06-05"), [[600, 780], [960, 1140]]); assert.deepEqual(W("Mon–Sat 10–13 and 16–19, Sun 16–19", "2027-06-06"), [[960, 1140]]);
  const osm = "Mo-Fr 10:00-14:00,16:00-20:00; Sa 10:00-14:00; Su off";
  assert.deepEqual(W(osm, "2027-06-04"), [[600, 840], [960, 1200]]); assert.deepEqual(W(osm, "2027-06-05"), [[600, 840]]); assert.equal(on(osm, "2027-06-06").closed, true);
  assert.deepEqual(W("Mon-Sat 20:00-02:00", "2027-06-05"), [[1200, 1560]]); assert.equal(wk("Mon-Sat 20:00-02:00"), "월~토 20:00~다음 날 02:00 · 일 휴무");
  assert.deepEqual(W("24/7", "2027-06-01"), [[0, 1440]]); assert.equal(wk("24/7"), "매일 24시간");
  assert.equal(windowsKo([[600, 840], [960, 1440]]), "10:00~14:00, 16:00~24:00"); assert.equal(timeKo(1500), "다음 날 01:00");
});

test("달·날짜 범위와 쉬는 날짜, 계절 이름은 가장 짧은 쪽(D-099 ②가)", () => {
  const mon = "Apr-Sep: 10:00-20:00; Oct-Mar: 10:00-18:00";
  assert.deepEqual(W(mon, "2027-06-01"), [[600, 1200]]); assert.deepEqual(W(mon, "2027-01-11"), [[600, 1080]]);
  assert.equal(wk(mon), "매일 10:00~20:00 (6월 기준)"); assert.equal(wk(mon, "2027-01-11"), "매일 10:00~18:00 (1월 기준)");
  const xmas = "Daily 10:00-18:00, closed 1 Jan and 25 Dec";
  assert.equal(on(xmas, "2027-12-25").closed, true); assert.equal(on(xmas, "2027-01-01").closed, true); assert.deepEqual(W(xmas, "2027-12-24"), [[600, 1080]]);
  const osm = "Tu-Su 10:00-14:00; PH 10:00-14:00; Jan 1 off"; // 공휴일 규칙(PH)은 읽지 않는다
  assert.equal(on(osm, "2027-01-01").closed, true); assert.equal(on(osm, "2027-01-04").closed, true); assert.deepEqual(W(osm, "2027-01-05"), [[600, 840]]);
  const season = "Summer: daily 10:00-21:00; winter: daily 10:00-18:00";
  assert.deepEqual(on(season, "2027-06-01"), { windows: [[600, 1080]], approx: true }); assert.equal(wk(season), "매일 10:00~18:00 (계절에 따라 다름)");
  // 같은 기간에 겹치는 시간대를 둘 적은 글(경기가 있는 날): 짧은 쪽을 쓰고 "날에 따라 다름"
  const bull = "Nov-Apr 09:30-19:00, May and Oct 09:30-20:00, Jun-Sep 09:30-23:00; on bull fighting days 09:30-15:00";
  assert.deepEqual(on(bull, "2027-06-01"), { windows: [[570, 900]], approx: true, overlap: true }); assert.equal(wk(bull), "매일 09:30~15:00 (6월 기준, 날에 따라 다름)"); assert.equal(wk(bull, "2027-01-11"), "매일 09:30~19:00 (1월 기준)");
  // 여행하는 달에 맞는 기간이 글에 없으면 알 수 없음
  assert.equal(on("Jul-Aug: daily 10:00-21:00", "2027-06-01"), null); assert.deepEqual(W("Jul-Aug: daily 10:00-21:00", "2027-07-01"), [[600, 1260]]);
});

test("읽지 않는 글: 매표소·공연, 시각 하나, 예약제. 읽지 못한 요일은 쉬는 날로 보지 않는다", () => {
  for (const t of ["Box office: Tue-Sat 17:30-20:30", "Light show Fri-Sun 19:00-23:00", "Daily 09:30-sunset", "By appointment", "opens 13:00", "09:00+", "Daily", "", "   "]) assert.equal(parseOpening(t), null, t);
  assert.equal(parseOpening(null), null); assert.equal(parseOpening(undefined), null); assert.equal(hoursOn(null, "2027-06-01"), null);
  // 글머리가 매표소면 뒤에 이어진 말(매표소의 쉬는 날)도 읽지 않는다. 글 가운데의 매표소·주방 시간만 건너뛴다
  assert.equal(parseOpening("Ticket office: Mon 16:00-18:00, Tue-Fri 10:00-17:00; closed Sat in July"), null);
  assert.equal(wk("Exhibitions: Tue-Thu 10:00-22:00, Fri-Sun 10:00-23:30; box office: Tue-Sun 10:00-14:00"), "월 휴무 · 화~목 10:00~22:00 · 금~일 10:00~23:30");
  const mass = "Mon-Fri 10:30-16:00, Sat 10:00-14:00, Sun mass 12:00-13:00";
  assert.equal(on(mass, "2027-06-06"), null); assert.deepEqual(W(mass, "2027-06-05"), [[600, 840]]); // 일요일은 미사 시간만 있어 알 수 없음
  assert.equal(wk(mass), "월~금 10:30~16:00 · 토 10:00~14:00 · 일 정보 없음");
  assert.equal(on("closed", "2027-06-01").closed, true);
});

test("요일만 적은 글: 그 요일에 여는 것만 알고, 적지 않은 요일은 쉬는 날이다", () => {
  assert.deepEqual(on("Thu mornings", "2027-06-03"), { unknown: true, approx: false }); assert.equal(on("Thu mornings", "2027-06-04").closed, true);
  assert.equal(wk("Thu mornings"), "월~수 휴무 · 목 여는 날(시간 정보 없음) · 금~일 휴무");
  assert.equal(on("open on weekends", "2027-06-05").unknown, true); assert.equal(on("open on weekends", "2027-06-02").closed, true);
  assert.equal(parseOpening("Mon Wed 12:30 by prior appt"), null); // 시각이 섞인 글은 요일만 적은 글이 아니다
});

test("openOn: 장소의 글을 한 번만 읽고 그날의 영업시간을 준다", () => {
  const p = { id: "x", hrs: "Tue-Sun 10:00-20:00" };
  assert.equal(openOn(p, "2027-06-07").closed, true); assert.deepEqual(openOn(p, "2027-06-08").windows, [[600, 1200]]);
  assert.equal(openOn({ id: "y" }, "2027-06-07"), null); assert.equal(openOn(null, "2027-06-07"), null);
  assert.deepEqual(dateParts("2027-06-06"), { m: 6, d: 6, wd: 0 }); assert.equal(dateParts("6월 6일"), null);
});

test("fitWindow: 온전히 드는 가장 이른 시간대, 오래 기다려야 하면 그대로(E4 4절 6항)", () => {
  const ws = [[600, 840], [960, 1140]]; // 10:00~14:00, 16:00~19:00
  assert.deepEqual(fitWindow(ws, 540, 60), { start: 600, fits: true }); // 열기 전: 여는 시각까지 기다린다
  assert.deepEqual(fitWindow(ws, 620, 60), { start: 620, fits: true });
  assert.deepEqual(fitWindow(ws, 760, 60), { start: 760, fits: true }); // 12:40 + 60분 = 13:40
  assert.deepEqual(fitWindow(ws, 870, 60), { start: 960, fits: true }); // 낮 휴식에 닿으면 오후 시간대까지 기다린다
  assert.deepEqual(fitWindow(ws, 790, 60), { start: 790, fits: false }); // 열려 있고 다음 시간대까지 170분: 기다리지 않는다
  assert.deepEqual(fitWindow([[600, 840], [870, 1140]], 790, 60), { start: 870, fits: true }); // 80분은 기다린다
  assert.equal(HOURS_WAIT_MAX, 90);
  assert.deepEqual(fitWindow(ws, 1100, 60), { start: 1100, fits: false }); // 마감을 넘긴다
  assert.deepEqual(fitWindow(ws, 1200, 60), { start: 1200, fits: false }); // 모두 닫은 뒤
  assert.deepEqual(fitWindow([], 500, 60), { start: 500, fits: true });
});

// 고정 입력: 기본 추천에 든 실제 글 360개(tests/app/fixtures/hours360.json의 note)
const FX = JSON.parse(readFileSync(new URL("./fixtures/hours360.json", import.meta.url), "utf8"));
test("실제 글 360개: 오류 없이 읽고, 읽은 수와 쉬는 날 수가 그대로다", () => {
  assert.equal(FX.texts.length, 360);
  let read = 0, none = 0, seasonal = 0, monShut = 0, sunDiff = 0, split = 0;
  for (const x of FX.texts) {
    const p = parseOpening(x.hrs); if (!p) { none++; continue; }
    read++; if (p.seasonal) seasonal++;
    const mon = hoursOn(p, "2027-06-07"), sat = hoursOn(p, "2027-06-05"), sun = hoursOn(p, "2027-06-06");
    if (mon && mon.closed) monShut++;
    if (JSON.stringify(sat) !== JSON.stringify(sun)) sunDiff++;
    if (sat && sat.windows && sat.windows.length > 1) split++;
    for (const r of [mon, sat, sun]) if (r && r.windows) for (const [o, c] of r.windows) assert.ok(o >= 0 && o < 1440 && c > o && c - o <= 1440, x.hrs);
  }
  assert.deepEqual({ read, none, seasonal, monShut, sunDiff, split }, FX.expect);
  assert.deepEqual(FX.texts.map((x) => weekKo(parseOpening(x.hrs), "2027-06-01")), FX.texts.map((x) => weekKo(parseOpening(x.hrs), "2027-06-01"))); // 같은 입력에 같은 결과
});
