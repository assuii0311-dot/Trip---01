// 2판 넓은 화면 배치의 순수 함수(T-078 9단계, 문서 04 2판 4절, 문서 03 2판 4.2)
import { test } from "node:test";
import assert from "node:assert/strict";
import { layoutOf, columns, slotsFor, WIDE2_MIN, WIDE3_MIN, MID_MIN } from "../../app/src/ui2/layoutmodel.js";

test("ui2 layout: 화면 폭에 따른 배치(600px 미만 폰, 600~1023px 2열, 1024px 이상 3열)", () => {
  assert.equal(WIDE2_MIN, 600); assert.equal(WIDE3_MIN, 1024);
  assert.equal(layoutOf(390), "phone"); assert.equal(layoutOf(599), "phone");
  assert.equal(layoutOf(600), "two"); assert.equal(layoutOf(820), "two"); assert.equal(layoutOf(1023), "two");
  assert.equal(layoutOf(1024), "three"); assert.equal(layoutOf(1180), "three"); assert.equal(layoutOf(1440), "three");
  assert.equal(layoutOf(undefined), "phone");
});

test("ui2 layout: 2열의 판과 지도 폭", () => {
  assert.equal(columns(390), null);
  const a = columns(820);
  assert.deepEqual(a, { layout: "two", pad: 12, gap: 12, panel: 377, map: 419 });
  assert.equal(columns(600).panel, 340); // 좁으면 판은 340px
  assert.equal(columns(1023).panel, 460); // 넓어도 460px까지
  for (const w of [600, 700, 844, 1023]) { const c = columns(w); assert.equal(c.map + c.panel + c.pad + c.gap, w); }
});

test("ui2 layout: 3열의 폭(가운데가 MID_MIN보다 좁아지지 않게)", () => {
  for (const w of [1024, 1180, 1280, 1440, 1920]) {
    const c = columns(w);
    assert.equal(c.layout, "three");
    assert.equal(c.left + c.mid + c.right + 2 * c.pad + 2 * c.gap, w, `${w} 합`);
    assert.ok(c.mid >= MID_MIN, `${w} 가운데 ${c.mid}`);
    assert.ok(c.left >= 260 && c.left <= 420 && c.right >= 300 && c.right <= 460, `${w} 양옆 ${c.left} ${c.right}`);
  }
  assert.deepEqual(columns(1280), { layout: "three", pad: 24, gap: 18, left: 346, mid: 466, right: 384 });
  assert.deepEqual(columns(1024), { layout: "three", pad: 16, gap: 12, left: 280, mid: 368, right: 320 });
  assert.equal(columns(1920).left, 420); assert.equal(columns(1920).right, 460); // 아주 넓으면 양옆은 한계에서 멈추고 가운데가 넓어진다
});

test("ui2 layout: 넓은 화면에서 내용의 자리", () => {
  const phone = slotsFor("phone", { mode: "plan" });
  assert.deepEqual(phone, { seg: "sheet", dates: "sheet", place: "inline", cost: "sheet", alts: "sheet", right: false, trip: false });
  assert.deepEqual(slotsFor("two", { mode: "places" }), phone); // 2열은 시트 내용이 오른쪽 판에 그대로(장소 설명은 그 판 안, 곧 오른쪽 열)
  // 3열 일정: 날짜 띠는 왼쪽 열(지도 아래), 장소 설명과 비용은 오른쪽 열(문서 04 4절, 시안 B1 데스크톱)
  assert.deepEqual(slotsFor("three", { mode: "plan" }), { seg: "top", dates: "left", place: "right", cost: "right", alts: "sheet", right: true, trip: false });
  assert.deepEqual(slotsFor("three", { mode: "places" }), { seg: "top", dates: null, place: "right", cost: "right", alts: "sheet", right: true, trip: false });
  assert.deepEqual(slotsFor("three", { mode: "stay" }), { seg: "top", dates: null, place: "right", cost: "right", alts: "right", right: true, trip: false });
  // 여행 시트(새 여행 포함): 오른쪽 자리에 시트, 지도는 왼쪽·가운데를 함께 쓴다
  const trip = slotsFor("three", { mode: "plan", trip: true });
  assert.equal(trip.trip, true); assert.equal(trip.right, false); assert.equal(trip.dates, null); assert.equal(trip.seg, "top");
  assert.equal(slotsFor("three", { mode: "plan", hasTrip: false }).trip, true);
});
