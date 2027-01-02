// 2판 지도에 그릴 값을 만드는 순수 함수(T-078 2단계, docs/04-design-rules.md 2판 6절·7절). DOM과 네트워크를 모른다(규칙 11).
// 여행 개요의 경로 모양(묵는 도시, 당일 여행지 가지), 이름표 배치(겹침 피하기), 축척, 지도 밖 장소의 가장자리 자리, 하루 핀, 장면(scene) 만들기.
// T-078 7단계: 여행 만들기·고치기 시트의 여행지 고르기 장면(pickScene).
// 화면 좌표는 지도 상자 왼쪽 위가 (0, 0)인 CSS px다. 테스트는 tests/app/ui2_map.test.js
import { dayRangeText, nightsText } from "./model.js";
import { hav } from "../data/places.js";

// ── 여행 개요의 경로 ──
/**
 * 여행 순서의 경로 모양. rows: [{cityId, nights, count}](여행 순서, model.cityRows의 결과).
 * 묵는 도시(박 수 1 이상)는 경로의 마디가 되고, 박 수가 0인 도시는 앞의 묵는 도시에서 갈라지는 가지(당일 여행지)다(문서 04 6절).
 * 다만 맨 마지막 도시는 박 수가 0이어도 경로의 끝이다(여행이 그 도시에서 끝난다). 맨 앞 도시는 박 수와 상관없이 첫 마디다.
 * 당일치기(D-131): 줄에 본거지(base)가 적혀 있으면 그 도시는 어디에 있든 본거지에서 갈라지는 가지이고, 경로는 묵는 도시끼리 잇는다(마지막 도시여도 가지다).
 * 들렀다 가기(D-163): 줄에 다음 숙박지(onward)가 적혀 있으면 그 도시는 박 수가 0이어도 가지가 아니라 경로의 마디다(앞 숙박지 → 그곳 → 다음 숙박지로 잇는다).
 * 돌려주는 값: stops [{cityId, index, stay, branch}], segs [{from, to, branch, order}](그리는 순서)
 */
export function routePlan(rows = []) {
  const n = rows.length, ids = new Set(rows.map((r) => r.cityId));
  const based = (r) => !!r.base && r.base !== r.cityId && ids.has(r.base); // 본거지가 이 여행에 있는 당일치기 여행지
  const main = rows.map((r, i) => i).filter((i) => !based(rows[i])); // 가지가 아닌 줄(여행 순서)
  const stops = rows.map((r, i) => {
    const stay = Number(r.nights) > 0, k = main.indexOf(i);
    return { cityId: r.cityId, index: i, stay, branch: based(r) || (k > 0 && k < main.length - 1 && !stay && !r.onward) };
  });
  const segs = [];
  let anchor = main.length ? main[0] : 0;
  for (let i = 0; i < n; i++) {
    const s = stops[i];
    if (based(rows[i])) { segs.push({ from: rows[i].base, to: s.cityId, branch: true, order: segs.length }); continue; }
    if (i === anchor) continue;
    segs.push({ from: stops[anchor].cityId, to: s.cityId, branch: s.branch, order: segs.length });
    if (!s.branch) anchor = i;
  }
  return { stops, segs };
}

/**
 * 두 점을 잇는 2차 베지어 곡선(시안 B1). bend는 선 길이에 대한 굽힘 비율(부호가 굽는 쪽).
 * 돌려주는 값: {d(SVG 경로), at(t) → [x, y], normal: [nx, ny](단위 법선), len}
 */
export function curve(a, b, bend = 0) {
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len;
  const c = [(a[0] + b[0]) / 2 + nx * bend * len, (a[1] + b[1]) / 2 + ny * bend * len];
  const at = (t) => { const u = 1 - t; return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]; };
  const f = (v) => (Math.round(v * 10) / 10).toString();
  return { d: `M${f(a[0])} ${f(a[1])}Q${f(c[0])} ${f(c[1])} ${f(b[0])} ${f(b[1])}`, at, normal: [nx, ny], len, c };
}

/**
 * 구간의 굽힘. 큰 경로는 살짝 번갈아 굽히고(0.1), 당일 여행지 가지는 크게(0.3) 굽히되 같은 마디에서 이어지는 다음 경로의 반대쪽으로 굽힌다.
 * a: 출발 점, b: 도착 점, away: 피할 점(다음 경로의 도착, 없으면 null), k: 구간 번호
 */
export function bendFor(a, b, { branch = false, away = null, k = 0 } = {}) {
  if (!branch) return (k % 2 ? -1 : 1) * 0.1;
  if (!away) return 0.3;
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len;
  const side = (away[0] - (a[0] + b[0]) / 2) * nx + (away[1] - (a[1] + b[1]) / 2) * ny;
  return side > 0 ? -0.3 : 0.3;
}

// ── 이름표 배치(문서 04 6절: 이름표끼리, 이름표와 핀이 겹치지 않게. 겹치면 번호만) ──
/**
 * 점 둘레의 이름표 후보 자리(왼쪽 위 꼭짓점). 앞 후보일수록 감점이 적다.
 * gap: 점에서 띄울 거리, right/left: 그쪽만 따로 띄울 거리(깃발이 오른쪽에 있으면 오른쪽을 더 띄운다), dy: 옆 자리의 세로 중심을 점에서 옮길 값, top: 위 자리의 띄울 거리
 */
export function aroundPoint(x, y, w, h, { gap = 8, right = gap, left = gap, top = gap, bottom = gap, dy = 0 } = {}) {
  const cy = y + dy - h / 2;
  return [
    { x: x + right, y: cy, pen: 0, side: "r" },
    { x: x - left - w, y: cy, pen: 1, side: "l" },
    { x: x - w / 2, y: y - top - h, pen: 2, side: "t" },
    { x: x - w / 2, y: y + bottom, pen: 2, side: "b" },
    { x: x + right - 4, y: y - top - h + 6, pen: 3, side: "tr" },
    { x: x - left - w + 4, y: y - top - h + 6, pen: 3, side: "tl" },
    { x: x + right - 4, y: y + bottom - 4, pen: 3, side: "br" },
    { x: x - left - w + 4, y: y + bottom - 4, pen: 3, side: "bl" },
  ].map((c) => ({ ...c, dx: c.x - x, dy: c.y - y }));
}

/**
 * 곡선 위 이름표 후보 자리(이동 시간 이름표). 가운데(t=0.5)를 먼저, 곡선 위와 양옆(법선 방향)으로 비켜 선 자리를 다음으로,
 * 마지막으로 곡선 가운데 점의 오른쪽·왼쪽·위·아래(짧은 구간에서 이름표가 도시 이름과 겹치지 않게).
 * 각 후보는 곡선의 자리 t, 법선 방향 거리 s, 덧붙인 거리 ox·oy를 가진다(지도를 움직이면 곡선의 그 자리를 다시 계산한다, curveLabelPos)
 */
export function onCurve(cv, w, h) {
  const out = [];
  const ts = [0.5, 0.4, 0.6, 0.3, 0.7, 0.22, 0.78];
  const ss = [0, h / 2 + 8, -(h / 2 + 8), h + 12, -(h + 12), 1.5 * h + 18, -(1.5 * h + 18)];
  ts.forEach((t, i) => ss.forEach((s, j) => out.push({ t, s, ox: 0, oy: 0, pen: i * 1.5 + j * 2 })));
  const side = [[w / 2 + 14, 0], [-(w / 2 + 14), 0], [0, -(h / 2 + 12)], [0, h / 2 + 12], [w / 2 + 10, -(h / 2 + 8)], [-(w / 2 + 10), -(h / 2 + 8)], [w / 2 + 10, h / 2 + 8], [-(w / 2 + 10), h / 2 + 8]];
  side.forEach(([ox, oy], k) => out.push({ t: 0.5, s: 0, ox, oy, pen: 8 + k }));
  return out.map((c) => { const [x, y] = curveLabelPos(cv, c, w, h); return { ...c, x, y }; });
}
/** 곡선 후보의 지금 자리(왼쪽 위): 곡선의 t 자리 + 법선 × s + (ox, oy) − 크기의 반 */
export function curveLabelPos(cv, c, w, h) {
  const p = cv.at(c.t);
  return [p[0] + cv.normal[0] * c.s + (c.ox || 0) - w / 2, p[1] + cv.normal[1] * c.s + (c.oy || 0) - h / 2];
}

/** 곡선을 따라 고르게 뽑은 점(이름표가 경로선을 가리지 않게 가벼운 장애물로 쓴다) */
export function curveSamples(cv, n = 9) {
  const out = [];
  for (let i = 1; i <= n; i++) out.push(cv.at(i / (n + 1)));
  return out;
}

const overlap = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));

/**
 * 이름표 배치. 후보 자리마다 감점(후보 순서 + 장애물과 겹친 넓이 × 무게 + 다른 이름표와 겹친 넓이 × 30 + 상자 밖으로 나간 px × 400)을 매겨
 * 가장 낮은 자리를 고른다. 앞에서부터 한 번 놓고, 바뀌는 자리가 없을 때까지 다시 고쳐 놓는다(시안 B2의 방식).
 * optional인 이름표는 가장 좋은 자리의 감점이 hideAt보다 크면 감춘다(핀 이름표: 겹치면 번호만).
 * @param {Array<{id: string, w: number, h: number, cands: Array<{x: number, y: number, pen?: number}>, optional?: boolean}>} items 놓는 순서(앞일수록 먼저)
 * @param {{obstacles?: Array<{x0: number, y0: number, x1: number, y1: number, w?: number, owner?: string}>, bounds?: {x0: number, y0: number, x1: number, y1: number}, hideAt?: number}} opt
 *   obstacles의 owner가 이름표 id와 같으면 그 이름표에는 장애물이 아니다(자기 점)
 * @returns {Array<{id: string, x: number, y: number, hidden: boolean, cand: object}>} items와 같은 순서
 */
export function layoutLabels(items = [], { obstacles = [], bounds = null, hideAt = 60 } = {}) {
  const oob = (r) => (bounds ? Math.max(0, bounds.x0 - r.x0) + Math.max(0, r.x1 - bounds.x1) + Math.max(0, bounds.y0 - r.y0) + Math.max(0, r.y1 - bounds.y1) : 0);
  const rectOf = (it, c) => ({ x0: c.x, y0: c.y, x1: c.x + it.w, y1: c.y + it.h });
  const pick = new Array(items.length).fill(null); // {c, r, v}
  const on = new Array(items.length).fill(false);
  const score = (i, c) => {
    const it = items[i], r = rectOf(it, c);
    let v = (c.pen || 0) + 400 * oob(r);
    for (const o of obstacles) if (o.owner == null || o.owner !== it.id) v += overlap(r, o) * (o.w ?? 1);
    for (let j = 0; j < items.length; j++) if (j !== i && on[j]) v += overlap(r, pick[j].r) * 30;
    return v;
  };
  const best = (i) => {
    let b = null;
    for (const c of items[i].cands || []) { const v = score(i, c); if (!b || v < b.v) b = { c, r: rectOf(items[i], c), v }; }
    return b;
  };
  items.forEach((it, i) => { const b = best(i); pick[i] = b; on[i] = !!b && !(it.optional && b.v > hideAt); });
  // 다시 고쳐 놓기: 바뀌는 자리가 없을 때까지(최대 6번)
  for (let pass = 0; pass < 6; pass++) {
    let moved = false;
    items.forEach((it, i) => { if (!on[i]) return; const b = best(i); if (b && b.c !== pick[i].c && b.v < score(i, pick[i].c) - 0.01) { pick[i] = b; moved = true; } });
    if (!moved) break;
  }
  items.forEach((it, i) => { if (on[i] && it.optional && best(i).v > hideAt) on[i] = false; });
  return items.map((it, i) => (pick[i] ? { id: it.id, x: pick[i].c.x, y: pick[i].c.y, hidden: !on[i], cand: pick[i].c } : { id: it.id, x: 0, y: 0, hidden: true, cand: null }));
}

/**
 * 다른 것을 덮는 이름표 찾기(T-119: 여행지가 많은 개요 지도에서 이동 시간 딱지가 도시 이름을 덮었다).
 * drop의 상자를 앞에서부터 보며, keep의 상자와 겹친 넓이가 작은 쪽 상자 넓이의 ratio를 넘거나 앞서 남긴 drop 상자와 among을 넘게 겹치면 감출 것으로 고른다.
 * @param {Array<{x0: number, y0: number, x1: number, y1: number}>} keep 남길 것(도시 이름표)
 * @param {Array<{id: string, x0: number, y0: number, x1: number, y1: number}>} drop 덮으면 감출 것(이동 시간 딱지). 앞일수록 먼저 남긴다
 * @param {{ratio?: number, among?: number}} opt 추정: 이름표는 10%(모서리가 살짝 닿는 것은 둔다), 딱지끼리는 25%(조금 겹쳐도 둘 다 읽힌다)
 * @returns {Set<string>} 감출 이름표의 id
 */
export function coveringLabels(keep = [], drop = [], { ratio = 0.1, among = 0.25 } = {}) {
  const area = (r) => Math.max(0, r.x1 - r.x0) * Math.max(0, r.y1 - r.y0);
  const hits = (a, b, lim) => { const m = Math.min(area(a), area(b)); return m > 0 && overlap(a, b) > lim * m; };
  const kept = [], out = new Set();
  for (const d of drop) { if (keep.some((k) => hits(d, k, ratio)) || kept.some((k) => hits(d, k, among))) out.add(d.id); else kept.push(d); }
  return out;
}

/**
 * 아주 가까운 점(핀)이 겹치지 않게 몇 px만 벌린다(시안 B1). 점마다 maxShift px까지만 옮겨 위치가 크게 틀리지 않게 한다.
 * points: [[x, y]]. 돌려주는 값: [[dx, dy]](옮길 값)
 */
export function spreadPoints(points = [], gap = 28, maxShift = 10, iters = 40) {
  const xy = points.map((p) => [p[0], p[1]]);
  for (let it = 0; it < iters; it++) {
    let moved = false;
    for (let i = 0; i < xy.length; i++) for (let j = i + 1; j < xy.length; j++) {
      const dx = xy[j][0] - xy[i][0], dy = xy[j][1] - xy[i][1], d = Math.hypot(dx, dy);
      if (d >= gap) continue;
      const ux = d ? dx / d : 1, uy = d ? dy / d : 0, push = (gap - d) / 2 + 0.1;
      xy[i][0] -= ux * push; xy[i][1] -= uy * push; xy[j][0] += ux * push; xy[j][1] += uy * push; moved = true;
    }
    // 제자리에서 maxShift보다 멀리 가지 않게 묶는다
    xy.forEach((p, i) => { const dx = p[0] - points[i][0], dy = p[1] - points[i][1], d = Math.hypot(dx, dy); if (d > maxShift) { p[0] = points[i][0] + dx / d * maxShift; p[1] = points[i][1] + dy / d * maxShift; } });
    if (!moved) break;
  }
  return xy.map((p, i) => [p[0] - points[i][0], p[1] - points[i][1]]);
}

// ── 축척 ──
/** 지도 한 px의 실제 거리(m). MapLibre(타일 512px)의 웹 메르카토르 */
export function metersPerPixel(lat, zoom, tileSize = 512) {
  return (40075016.686 * Math.cos((lat * Math.PI) / 180)) / (tileSize * 2 ** zoom);
}
export const SCALE_STEPS = [10, 20, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000, 500000, 1000000];
/** 축척 막대: maxPx 안에 드는 가장 긴 깔끔한 거리. {m, px, label}("500m", "200km") */
export function scaleBar(mPerPx, maxPx = 96) {
  if (!(mPerPx > 0)) return null;
  let m = SCALE_STEPS[0];
  for (const s of SCALE_STEPS) if (s / mPerPx <= maxPx) m = s;
  return { m, px: Math.round((m / mPerPx) * 10) / 10, label: m >= 1000 ? `${m / 1000}km` : `${m}m` };
}

// ── 지도 밖 장소의 가장자리 이름표 ──
const DIR8 = ["동", "북동", "북", "북서", "서", "남서", "남", "남동"]; // 수학 각(위쪽이 +)을 45°씩
/** 화면 각(라디안, 아래쪽이 +y)을 8방위 한국어로: 위쪽이 북(지도는 돌리지 않는다) */
export function dirKo(angle) {
  return DIR8[((Math.round(-angle / (Math.PI / 4)) % 8) + 8) % 8];
}
/**
 * 상자(보이는 지도) 밖의 점을 상자 가장자리로 옮긴 자리. 상자 가운데에서 그 점으로 가는 선이 가장자리와 만나는 곳이다.
 * 점이 상자 안에 있으면 null. 돌려주는 값: {x, y, angle}(angle은 화면 각)
 */
export function edgePoint(p, rect) {
  const { x0, y0, x1, y1 } = rect;
  if (p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1) return null;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, dx = p.x - cx, dy = p.y - cy;
  const sx = dx ? ((dx > 0 ? x1 : x0) - cx) / dx : Infinity, sy = dy ? ((dy > 0 ? y1 : y0) - cy) / dy : Infinity;
  const s = Math.min(sx, sy);
  return { x: cx + dx * s, y: cy + dy * s, angle: Math.atan2(dy, dx) };
}
/** 가장자리 이름표의 글: "북쪽 직선 4.1km"(거리는 보이는 지도 가운데에서 잰 직선거리, 문서 04 9절 표기) */
export function edgeText(angle, meters) {
  const d = meters < 1000 ? `${Math.round(meters)}m` : `${(meters / 1000).toFixed(1)}km`;
  return `${dirKo(angle)}쪽 직선 ${d}`;
}
/**
 * 가운데에서 radius(m) 안의 점과 밖의 점으로 나눈다(장소 모드: 먼 곳은 가장자리 이름표로 두어 나머지의 축척을 지킨다, 시안 B2).
 * 가운데는 점들의 위도·경도 중앙값. points: [{lat, lon}]
 */
export function splitNearFar(points = [], radius = 2500) {
  if (!points.length) return { center: null, near: [], far: [] };
  const mid = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
  const center = { lat: mid(points.map((p) => p.lat)), lon: mid(points.map((p) => p.lon)) };
  const near = [], far = [];
  for (const p of points) (hav(center.lat, center.lon, p.lat, p.lon) > radius ? far : near).push(p);
  return { center, near, far };
}

/**
 * 장소 모드 지도가 맞출 점(T-078 5단계). 가운데에서 radius 안의 점이 절반 이상이면 그 점들(먼 곳은 가장자리 이름표로, 시안 B2),
 * 아니면(섬처럼 장소가 넓게 흩어진 여행지) 모든 점. 가운데의 한두 곳만 크게 확대되어 나머지가 모두 지도 밖으로 나가지 않게 한다
 */
export function placesFrame(points = [], radius = 2500) {
  const s = splitNearFar(points, radius);
  return s.near.length * 2 >= points.length ? s.near : points;
}

// ── 하루 지도의 핀 ──
/** 지도 핀 이름: 한국어 이름 끝의 괄호 속 다른 이름을 뺀다("국립 소피아 왕비 예술센터(레이나 소피아 국립미술센터)" → 앞부분) */
export function shortName(name) {
  const s = String(name || "").trim();
  const t = s.replace(/\s*\([^()]*\)\s*$/, "").trim();
  return t || s;
}
/**
 * 확인 필요(문서 03 4절, D-021 ①⑤, D-113): 참고 영업시간과 맞지 않는 항목(일정 생성의 flag 가운데 no_hours를 뺀 것), 검증되지 않은 장소, 추천 제외 표의 장소(D-090),
 * 예약 시각을 정한 곳이 그 시각보다 늦게 시작하거나(lateMin) 끝이 하루 마감을 넘는 항목(overMin. E4 4절 2·7항, D-109)
 */
export function needsCheck(item, place) {
  // 영업시간 정보가 없는 것(no_hours)은 손볼 것이 아니어서 세지 않는다(D-113). 블록에 옅은 줄로 따로 보인다(daymodel.softReasons)
  return !!(item && ((item.flag && item.flag !== "no_hours") || item.lateMin > 0 || item.overMin > 0)) || !!(place && place.ver === false) || !!(place && place.norec);
}
/**
 * 그날 일정의 번호 핀(일정 순서). day: 일정 생성 결과의 하루({items}). getPlace(id): 장소 레코드.
 * 번호는 장소 항목의 순서(식사 등은 세지 않는다)라 타임라인의 번호와 같다. 좌표를 모르는 장소는 missing으로 남기고 번호는 센다.
 * 돌려주는 값: [{id, n, lat, lon, name, check} | {id, n, missing: true}]
 */
export function dayPins(day, getPlace, nameOf = (p) => (p.n && (p.n.ko || p.n.local || p.n.es || p.n.en)) || p.name || p.id) {
  const out = [];
  let n = 0;
  for (const it of (day && day.items) || []) {
    if (!it || it.kind !== "place") continue;
    n += 1;
    const p = getPlace(it.id);
    if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lon)) { out.push({ id: it.id, n, missing: true }); continue; }
    out.push({ id: it.id, n, lat: p.lat, lon: p.lon, name: shortName(nameOf(p)), check: needsCheck(it, p) });
  }
  return out;
}

// ── 장면(scene): 지도 구성 요소에 넘기는 값 ──
/** 이동 값의 표시: 계산한 값(사전 계산 행렬)은 "계산", 그 밖(직선 추정, 비행기·배)은 "추정"(문서 04 9절) */
export const legTag = (leg) => (leg && leg.confidence === "computed" ? "계산" : "추정");

/**
 * 여행 개요 지도의 장면. rows: model.cityRows의 결과(여행 순서), cityOf(id): 도시 레코드({lat, lon}),
 * nameOf(id): 한국어 이름, localOf(id): 원어 이름, legOf(from, to): 도시 간 이동({mode, min, confidence}), 자료를 읽는 중이면 undefined, 계산할 수 없으면 null,
 * namesOf(id): 그 도시의 원어 이름들(바탕 지도에서 감출 이름).
 * pending이 참이면 이동 값을 아직 읽는 중이다(지도는 기다렸다가 한 번에 그린다).
 * ghostRows(T-078 9단계): 숙박 모드에서 대안의 경로를 보일 때 견줄 지금 경로(model.cityRows). 주면 ghost: {segs: [{from, to, branch}], cities: [{id, lat, lon}]}를 붙인다
 * (지도는 지금 경로를 옅게, 대안 경로를 진하게 그린다). 지금 경로와 대안의 경로(구간과 당일 가지)가 같으면 붙이지 않는다
 */
export function overviewScene({ rows = [], cityOf, nameOf = (id) => id, localOf = () => "", legOf = () => null, namesOf = () => [], ghostRows = null }) {
  const plan = routePlan(rows);
  const cities = plan.stops.map((s) => {
    const c = cityOf(s.cityId), r = rows[s.index];
    if (!c || !Number.isFinite(c.lat) || !Number.isFinite(c.lon)) return null;
    const meta = r.count ? `${dayRangeText(r.first, r.last)} · ${nightsText(r.nights)}` : "날짜 없음";
    return { id: s.cityId, name: nameOf(s.cityId), local: localOf(s.cityId) || "", lat: c.lat, lon: c.lon, stay: s.stay, branch: s.branch, meta, first: r.first ?? null };
  }).filter(Boolean);
  const has = new Set(cities.map((c) => c.id));
  const segs = plan.segs.filter((g) => has.has(g.from) && has.has(g.to)).map((g) => ({ ...g, leg: legOf(g.from, g.to) }));
  const pending = segs.some((g) => g.leg === undefined);
  const key = "o|" + cities.map((c) => `${c.id}.${c.stay ? 1 : 0}.${c.branch ? 1 : 0}.${c.meta}`).join(",") + "|" + segs.map((g) => (g.leg ? `${g.leg.mode}${g.leg.min}${legTag(g.leg)}` : "-")).join(",");
  // 바탕 지도의 같은 도시 이름(원어)은 감춘다: 우리 이름표와 겹쳐 두 번 보이지 않게
  const hideNames = [...new Set(cities.flatMap((c) => namesOf(c.id) || []).filter(Boolean))];
  const out = { kind: "overview", key, cities, segs, pending, hideNames };
  if (Array.isArray(ghostRows) && ghostRows.length) {
    const g = routePlan(ghostRows);
    const gc = g.stops.map((x) => { const c = cityOf(x.cityId); return c && Number.isFinite(c.lat) && Number.isFinite(c.lon) ? { id: x.cityId, lat: c.lat, lon: c.lon, stay: x.stay } : null; }).filter(Boolean);
    const gh = new Set(gc.map((c) => c.id));
    const gs = g.segs.filter((x) => gh.has(x.from) && gh.has(x.to)).map((x) => ({ from: x.from, to: x.to, branch: x.branch }));
    const sig = (list) => list.map((x) => `${x.from}>${x.to}${x.branch ? "b" : ""}`).join(",");
    if (gs.length && sig(gs) !== sig(segs)) { out.ghost = { segs: gs, cities: gc }; out.key += "|g:" + sig(gs); }
  }
  return out;
}

/**
 * 하루 지도의 장면. n: 날짜 번호, city: {id, name, local, lat, lon}, itineraryDay: 그날 일정(없으면 null), getPlace.
 * 좌표를 모르는 핀이 있으면 missing 수를 알린다(부르는 쪽이 장소 파일을 읽은 뒤 다시 만든다)
 */
export function dayScene({ n, city, itineraryDay = null, getPlace = () => null, nameOf, hideNames = [] }) {
  const all = dayPins(itineraryDay, getPlace, nameOf);
  const pins = all.filter((p) => !p.missing);
  const missing = all.length - pins.length;
  const key = `d|${n}|${city ? city.id : ""}|` + pins.map((p) => `${p.id}.${p.n}.${p.check ? 1 : 0}`).join(",") + `|${missing}`;
  return { kind: "day", key, n, city, pins, missing, hideNames };
}

/**
 * 장소 모드 지도의 장면(T-078 5단계에서 화면에 연결). city: {id, name, lat, lon}, pins: [{id, name, lat, lon, picked, dim}].
 * dim: 고른 범주 칩에 들지 않는 핀(흐리게 보인다, 문서 04 6절·시안 B2). 지도는 가운데에서 2.5km 안의 핀에 맞추고, 화면 밖 핀은 가장자리 이름표로 보인다(map2.js).
 * 고름·흐림이 바뀌어도 핀의 자리가 같으면 지도는 움직이지 않는다(map2.js: 같은 틀이면 다시 맞추지 않는다)
 */
export function placesScene({ city, pins = [] }) {
  const ok = pins.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon)).map((p) => ({ ...p, name: shortName(p.name), dim: !!p.dim }));
  return { kind: "places", key: `p|${city ? city.id : ""}|` + ok.map((p) => `${p.id}.${p.picked ? 1 : 0}${p.dim ? "d" : ""}`).join(","), city, pins: ok };
}

/**
 * 숙박 모드 지도의 장면(T-078 6단계에서 화면에 연결, stay.js useStayView). zones: [{id, name, lat, lon, radius(m), chosen}](cities.json의 districts 좌표,
 * e2.lodgingZones의 추천 구역 최대 3곳과 고른 구역. T-078 8단계: chosen이면 고른 구역으로 그린다), dots: 그 도시에서 고른 장소 [{id, name, lat, lon}].
 * 구역 원은 경계가 아니라 위치 표시다(문서 04 6절). 고른 구역이 바뀌면 열쇠가 바뀌어 다시 그린다
 */
export function stayScene({ city, zones = [], dots = [] }) {
  const z = zones.filter((x) => Number.isFinite(x.lat) && Number.isFinite(x.lon)).map((x) => ({ ...x, radius: x.radius || ZONE_RADIUS_M, chosen: !!x.chosen }));
  const d = dots.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon)).map((p) => ({ ...p, name: shortName(p.name) }));
  return { kind: "stay", key: `s|${city ? city.id : ""}|` + z.map((x) => (x.id || x.name) + (x.chosen ? "*" : "")).join(",") + "|" + d.map((p) => p.id).join(","), city, zones: z, dots: d };
}
/** 숙박 구역 원의 반지름(m). 구역 경계 데이터가 아니라 위치를 보이려는 표시용 크기(추정, 시안 B2와 같은 값) */
export const ZONE_RADIUS_M = 400;

/**
 * 여행지 고르기 지도의 틀 반지름(m): 후보의 가운데(위도·경도 중앙값)에서 이 거리 안의 점에 지도를 맞춘다.
 * 본토와 발레아레스 제도는 들고, 카나리아 제도(마드리드에서 약 1,700km)는 빠진다(그곳은 지도를 움직이거나 "목록에서 찾기"로 고른다). 추정값
 */
export const PICK_FRAME_M = 1200000;
/**
 * 여행지 고르기 지도의 장면(T-078 7단계, 문서 03 2판 4.2·4.4, 문서 04 10절). cands: tripmodel.pickCandidates의 결과,
 * selected: 고른 여행지(고른 순서), taste: 취향에 맞는 도시 ID(옅은 원), readOnly: 고르기 없이 보기만.
 * 점마다 order(고른 순서, 고르지 않았으면 0), taste, pop(참고 순위 1~20위: 조금 크게). route: 고른 순서대로 이을 점(좌표가 있는 곳만).
 * frame: 지도를 맞출 점(PICK_FRAME_M 안). 고르거나 취향을 바꿔도 틀이 같아 지도는 움직이지 않는다.
 * hidePlaces: 바탕 지도의 장소 이름(나라·도시)을 모두 감춘다(후보 도시 점과 이름표만 보인다, 시안 B2)
 */
export function pickScene({ cands = [], selected = [], taste = [], readOnly = false, frameRadius = PICK_FRAME_M } = {}) {
  const order = new Map(selected.map((id, i) => [id, i + 1]));
  const tset = new Set(taste);
  const points = cands.filter((c) => Number.isFinite(c.lat) && Number.isFinite(c.lon)).map((c) => ({ ...c, order: order.get(c.id) || 0, taste: tset.has(c.id) }));
  const has = new Set(points.map((p) => p.id));
  const route = selected.filter((id) => has.has(id));
  const near = splitNearFar(points, frameRadius).near;
  const frame = (near.length ? near : points).map((p) => ({ lat: p.lat, lon: p.lon }));
  const key = `k|${points.length}|${route.join(",")}|${[...tset].join(",")}|${readOnly ? "r" : "w"}`;
  return { kind: "pick", key, points, route, frame, hideNames: [], hidePlaces: true, readOnly: !!readOnly };
}
