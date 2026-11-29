// 글자와 바탕의 명도 대비(T-078 9단계, 문서 04 2판 3절: 글자 대비 4.5:1 이상). 2판 색(app/styles/ui2.css의 디자인 변수 = 문서 04 3절 표)의 글자·바탕 짝을 확인한다
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseColor, blend, luminance, contrastRatio, isLargeText, contrastNeed } from "../../app/src/ui2/contrast.js";

test("ui2 contrast: 색 읽기와 겹치기", () => {
  assert.deepEqual(parseColor("#41627C"), { r: 65, g: 98, b: 124, a: 1 });
  assert.deepEqual(parseColor("#fff"), { r: 255, g: 255, b: 255, a: 1 });
  assert.deepEqual(parseColor("rgb(43, 48, 54)"), { r: 43, g: 48, b: 54, a: 1 });
  assert.deepEqual(parseColor("rgba(43, 48, 54, 0.28)"), { r: 43, g: 48, b: 54, a: 0.28 });
  assert.deepEqual(parseColor("rgb(43 48 54 / 50%)"), { r: 43, g: 48, b: 54, a: 0.5 });
  assert.deepEqual(parseColor("transparent"), { r: 0, g: 0, b: 0, a: 0 });
  assert.equal(parseColor("var(--blue)"), null); assert.equal(parseColor(""), null);
  assert.deepEqual(blend({ r: 0, g: 0, b: 0, a: 0.5 }, { r: 255, g: 255, b: 255 }), { r: 127.5, g: 127.5, b: 127.5, a: 1 });
  assert.deepEqual(blend({ r: 0, g: 0, b: 0, a: 1 }, { r: 255, g: 255, b: 255 }, 0.5), { r: 127.5, g: 127.5, b: 127.5, a: 1 }); // 요소의 opacity
});

test("ui2 contrast: WCAG 계산식", () => {
  assert.equal(luminance({ r: 255, g: 255, b: 255 }), 1); assert.equal(luminance({ r: 0, g: 0, b: 0 }), 0);
  assert.equal(contrastRatio({ r: 0, g: 0, b: 0 }, { r: 255, g: 255, b: 255 }), 21);
  assert.ok(Math.abs(contrastRatio(parseColor("#777777"), parseColor("#ffffff")) - 4.48) < 0.01); // 잘 알려진 값: #777은 흰 바탕에서 4.48
  assert.equal(isLargeText(24), true); assert.equal(isLargeText(22, 700), true); assert.equal(isLargeText(22, 600), false); assert.equal(isLargeText(17, 700), false);
  assert.equal(contrastNeed(15), 4.5); assert.equal(contrastNeed(22, 700), 3);
});

test("ui2 contrast: 2판 색의 글자·바탕 짝이 4.5:1 이상(문서 04 3절)", () => {
  // ui2.css의 디자인 변수 값을 읽는다(문서 04 3절 표와 같아야 한다)
  const css = readFileSync(new URL("../../app/styles/ui2.css", import.meta.url), "utf8");
  const v = (name) => { const m = new RegExp(`--${name}:\\s*(#[0-9A-Fa-f]{3,6})`).exec(css); assert.ok(m, name); return parseColor(m[1]); };
  const pairs = [
    ["ink", "cream"], ["ink", "cream-2"], ["ink", "sky-tint"], ["ink", "sky"],
    ["ink-2", "cream"], ["ink-2", "cream-2"], ["ink-2", "sky-tint"], ["ink-2", "sky"],
    ["blue", "cream"], ["blue", "cream-2"], ["blue", "sky-tint"],
    ["on-blue", "blue"], ["on-blue-2", "blue"],
    ["gold-ink", "gold-tint"], ["gold-ink", "cream"],
    ["warn", "warn-tint"], ["warn", "cream"],
  ];
  const low = pairs.map(([f, b]) => [f, b, contrastRatio(v(f), v(b))]).filter(([, , r]) => r < 4.5);
  assert.deepEqual(low.map(([f, b, r]) => `${f}/${b} ${r.toFixed(2)}`), []);
  // 금빛 #C9A55E는 글자에 쓰지 않는다(문서 04 3절: 대비 부족) — 크림 바탕에서 4.5 미만인지 확인해 둔다
  assert.ok(contrastRatio(v("gold"), v("cream")) < 3);
});
