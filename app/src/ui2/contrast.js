// 글자와 바탕의 명도 대비(T-078 9단계, 문서 04 2판 3절·10절: 글자 대비 4.5:1 이상). WCAG 2.x의 상대 휘도와 대비 비율 계산식이다.
// 순수 함수만 있다. 앱 화면은 이 모듈을 쓰지 않고, 화면 점검 스크립트(브라우저에서 계산한 색을 넘긴다)와 tests/app/ui2_contrast.test.js(2판 색 짝 확인)가 쓴다.

/** "#RRGGBB", "#RGB", "rgb(r, g, b)", "rgba(r, g, b, a)", "transparent" → {r, g, b, a}(r·g·b 0~255, a 0~1). 읽을 수 없으면 null */
export function parseColor(s) {
  const t = String(s || "").trim().toLowerCase();
  if (t === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
  let m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(t);
  if (m) { const h = m[1].length === 3 ? m[1].split("").map((c) => c + c).join("") : m[1]; return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: 1 }; }
  m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(t);
  if (!m) return null;
  const a = m[4] == null ? 1 : m[4].endsWith("%") ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
  return { r: +m[1], g: +m[2], b: +m[3], a: Math.max(0, Math.min(1, a)) };
}

/** 반투명한 앞 색(fg)을 바탕(bg, 불투명)에 겹친 색. alpha를 주면 fg의 알파에 곱한다(요소의 opacity) */
export function blend(fg, bg, alpha = 1) {
  const a = Math.max(0, Math.min(1, (fg.a ?? 1) * alpha));
  return { r: fg.r * a + bg.r * (1 - a), g: fg.g * a + bg.g * (1 - a), b: fg.b * a + bg.b * (1 - a), a: 1 };
}

/** 상대 휘도(WCAG 2.x) */
export function luminance({ r, g, b }) {
  const f = (v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

/** 대비 비율(1~21). 두 색은 불투명해야 한다(반투명이면 먼저 blend) */
export function contrastRatio(a, b) {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** 큰 글자(WCAG: 18pt = 24px 이상, 또는 14pt ≈ 18.66px 이상이면서 굵게 700 이상)인가 */
export const isLargeText = (px, weight = 400) => px >= 24 || (px >= 18.66 && Number(weight) >= 700);

/** 그 글자에 필요한 대비(AA): 큰 글자 3, 그 밖에 4.5 */
export const contrastNeed = (px, weight = 400) => (isLargeText(px, weight) ? 3 : 4.5);
