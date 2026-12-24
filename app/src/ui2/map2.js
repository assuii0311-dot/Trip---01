// 2판 지도(T-078 2단계, docs/04-design-rules.md 2판 6절·7절, docs/03-screen-flow.md 2판 2절).
// 바탕 지도는 1판 components/map.js의 방식을 복사했다(T-078): MapLibre GL + OpenFreeMap liberty 벡터 타일, 스타일이나 타일을 읽지 못하면 OSM 래스터로 한 번 바꾼다.
// 새 외부 호출은 없다(규칙 11: tiles.openfreemap.org, 폴백 tile.openstreetmap.org). 2판은 벡터 타일의 색을 mapstyle.js로 바꾼다.
// 지도 위 그림(경로선, 깃발, 핀, 이름표, 숙박 구역 원)은 지도 캔버스 위의 SVG·HTML 층에 그리고, 지도가 움직일 때마다 위도·경도를 화면 좌표로 다시 옮긴다.
// 이 층은 누름을 받지 않는다(지도가 끌기·확대를 받게). 핀·도시를 누르면 지도의 누름 자리에서 가장 가까운 대상을 고른다. 키보드는 각 단추로 오간다.
// 장면(scene, mapmodel.js): overview(여행 개요, 숙박 모드에서 고른 대안의 경로), day(하루), places(장소 모드: T-078 5단계에서 연결), stay(숙박 모드: T-078 6단계에서 연결),
// pick(여행 만들기·고치기 시트의 여행지 고르기: T-078 7단계). pick은 지도 위의 도시 점을 누른 채 이름과 한 줄 소개를 띄우고(가장 가까운 점, 30px 안), 떼면 고르거나 뺀다(문서 04 10절).
// 점 위에서 누른 손가락을 바로 움직이면 지도를 끄는 것으로 보고 고르지 않는다. 잠깐 누르고 있으면 지도 끌기를 멈추고 손가락을 따라 가장 가까운 점이 바뀐다.
/* global maplibregl */
import { html, useEffect, useRef } from "../lib.js";
import { recolorStyle } from "./mapstyle.js";
import { curve, bendFor, aroundPoint, onCurve, curveLabelPos, curveSamples, layoutLabels, coveringLabels, spreadPoints, metersPerPixel, scaleBar, dirKo, edgePoint, edgeText, splitNearFar, placesFrame, legTag } from "./mapmodel.js";
import { ICONS, MODE_ICON } from "./icons.js";
import { prefersReducedMotion, sparkle } from "./components.js";
import { hav } from "../data/places.js";
import { fmtMinutes } from "../util/format.js";
import { modeKo } from "../engines/e3.js";

// --- 1판 components/map.js에서 복사(T-078): 스타일 주소, 폴백 래스터, 출처 ---
const OFM_STYLE = "https://tiles.openfreemap.org/styles/liberty";
const OSM_RASTER_STYLE = {
  version: 8,
  sources: { osm: { type: "raster", tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], tileSize: 256, attribution: "© OpenStreetMap contributors", maxzoom: 19 } },
  // 2판: 크림 바탕 위에 채도를 조금 낮춰 얹는다(문서 04 6절은 폴백의 색을 그대로 둔다고 했다. 채도만 낮췄다)
  layers: [{ id: "bg", type: "background", paint: { "background-color": "#F6F1E6" } }, { id: "osm", type: "raster", source: "osm", paint: { "raster-saturation": -0.45 } }],
};
/** 스타일을 읽기 전의 빈 지도(하늘색) */
const BLANK_STYLE = { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "#E3EDF3" } }] };
/** 지도 출처(문서 04 6절). OpenFreeMap 타일은 OpenMapTiles 스키마라 그 표기도 붙인다(OpenFreeMap 타일 정보의 출처 표기) */
const ATTR = { ofm: "© OpenStreetMap contributors · OpenFreeMap · © OpenMapTiles", osm: "© OpenStreetMap contributors" };
const OSM_COPYRIGHT = "https://www.openstreetmap.org/copyright";
/** 여행이 없을 때 보이는 곳: 스페인 전체 */
const SPAIN = { center: [-3.7, 40.0], zoom: 4.6 };
const ZOOM_MS = 700; // 도시 확대·축소(문서 04 7절: 0.6~0.8초)
/** 펼친 장소의 핀을 둘 칸의 위쪽: 떠 있는 단추(위 여백 16 + 높이 44) 아래 8px. 추정: 노치가 있는 기기는 안전 영역만큼 더 내려가야 하나 여기서는 재지 않는다 */
const FOCUS_TOP = 68;
/** 그 칸의 아래쪽: 시트 위의 지도 아래 줄(전체 경로 단추 44px + 간격 10px)을 비킨다(추정) */
const FOCUS_FOOT = 54;
/** 숙박 모드 지도가 맞출 고른 장소 점의 거리(구역 가운데에서, m). 추정: 걸어서 30분 안팎. 그 밖의 점은 지도를 움직이면 보인다 */
const STAY_NEAR_M = 2500;
/** 장면 종류마다 처음 한 번만 등장 움직임을 보인다(문서 04 7절: 날짜를 바꾸거나 다시 그릴 때 되풀이하지 않는다). 앱을 새로 열면 다시 */
const played = { overview: false, day: false, places: false, stay: false, pick: false };
/** 여행지 고르기(pick): 누른 자리에서 이 거리(px) 안의 가장 가까운 점을 잡는다(문서 04 10절) */
const PICK_HIT = 30;
/** 점 위에서 이만큼(ms) 누르고 있으면 지도 끌기를 멈추고 손가락을 따라 점을 바꾼다. 추정: 끌기와 누르기를 가르는 짧은 시간. 기기에서 확인 필요 */
const PICK_HOLD_MS = 220;

// ── DOM 도구 ──
const SVGNS = "http://www.w3.org/2000/svg";
function el(tag, cls, parent) { const e = document.createElement(tag); if (cls) e.className = cls; if (parent) parent.appendChild(e); return e; }
function sv(tag, attrs = {}, parent) { const e = document.createElementNS(SVGNS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v)); if (parent) parent.appendChild(e); return e; }
/** icons.js의 선 아이콘을 SVG 요소로(지도 층은 Preact 밖에서 그린다) */
function iconEl(name, size = 15) {
  const s = sv("svg", { class: "u2-ic", viewBox: "0 0 24 24", width: size, height: size, "aria-hidden": "true", focusable: "false" });
  for (const x of ICONS[name] || []) {
    if (typeof x === "string") sv("path", { d: x }, s);
    else if (x.c) sv("circle", { cx: x.c[0], cy: x.c[1], r: x.c[2] }, s);
    else if (x.r) sv("rect", { x: x.r[0], y: x.r[1], width: x.r[2], height: x.r[3], rx: x.r[4] || 0 }, s);
    else if (x.e) sv("ellipse", { cx: x.e[0], cy: x.e[1], rx: x.e[2], ry: x.e[3] }, s);
    else sv("path", { d: x.d, ...(x.sw ? { "stroke-width": x.sw } : {}) }, s);
  }
  return s;
}
const delay = (e, s) => e.style.setProperty("--d", `${Math.max(0, s).toFixed(2)}s`);
/** 다 그린 뒤 가림막을 걷는다(마지막 선의 그리기가 끝날 때, 못 받으면 3초 뒤) */
function unmaskWhenDrawn(g, mask, last) {
  let done = false;
  const off = () => { if (done) return; done = true; if (g.isConnected) g.removeAttribute("mask"); mask.remove(); };
  if (last) last.addEventListener("animationend", off, { once: true });
  setTimeout(off, 3000);
}

/**
 * 지도를 만든다. host는 지도 상자(.u2-map). 돌려주는 값: {show(scene), setFocus(id), setBottom(px), destroy()}. MapLibre가 없거나 WebGL을 못 쓰면 null.
 * @param {HTMLElement} host
 * @param {{onPin?: (id: string) => void, onCity?: (id: string) => void, onPick?: (id: string) => void}} cb
 */
export function createTripMap(host, cb = {}) {
  if (typeof maplibregl === "undefined" || !host) return null;
  const gl = el("div", "u2m-gl", host);
  let map;
  try {
    map = new maplibregl.Map({
      container: gl, style: BLANK_STYLE, center: SPAIN.center, zoom: SPAIN.zoom, attributionControl: false,
      dragRotate: false, pitchWithRotate: false, touchPitch: false, maxPitch: 0, renderWorldCopies: false, fadeDuration: prefersReducedMotion() ? 0 : 150, // 동작 줄이기: 이름표·타일이 서서히 나타나지 않게(T-078 9단계)
      locale: { "Map.Title": "지도" },
    });
  } catch { gl.remove(); return null; }
  // 위쪽이 늘 북쪽(나침반 장미): 돌리기를 끈다
  map.touchZoomRotate.disableRotation(); map.keyboard.disableRotation();
  let fallback = false;
  map.setStyle(OFM_STYLE, { diff: false, transformStyle: (_prev, next) => recolorStyle(next) });
  // --- 1판 components/map.js에서 복사(T-078): 스타일·타일을 읽지 못하면 래스터로 한 번 바꾼다 ---
  map.on("error", (e) => {
    if (!fallback && e?.error && /style|tiles|Failed to fetch|40[34]|5\d\d/i.test(String(e.error.message || e.error))) {
      fallback = true;
      map.setStyle(OSM_RASTER_STYLE, { diff: false });
      host.classList.add("is-fallback");
      setAttrText(attr, ATTR.osm);
    }
  });
  // 바탕 지도의 장소 이름 가운데 여행 도시의 이름(원어)을 감춘다(우리 이름표와 두 번 보이지 않게). 스타일을 읽을 때마다 원래 거르개를 적어 둔다
  // 여행지 고르기(pick)는 바탕 지도의 장소 이름(나라·도시)을 모두 감춘다(T-078 7단계: 후보 도시 점과 우리 이름표만, 시안 B2처럼)
  let baseFilters = null, baseVis = {}, hideNames = [], hidePlaces = false;
  const applyHide = () => {
    if (!baseFilters) return;
    const not = ["!", ["any", ["in", ["get", "name"], ["literal", hideNames]], ["in", ["coalesce", ["get", "name_en"], ""], ["literal", hideNames]]]];
    for (const [id, f] of Object.entries(baseFilters)) {
      try { map.setLayoutProperty(id, "visibility", hidePlaces ? "none" : baseVis[id] || "visible"); } catch {}
      try { map.setFilter(id, hideNames.length ? (f ? ["all", f, not] : not) : f); } catch {}
    }
  };
  map.on("style.load", () => {
    baseFilters = {}; baseVis = {};
    for (const l of (map.getStyle() || {}).layers || []) if (l["source-layer"] === "place") { baseFilters[l.id] = l.filter || null; baseVis[l.id] = (l.layout && l.layout.visibility) || "visible"; }
    applyHide();
  });
  // --- 1판 components/map.js에서 복사(T-078): 지도 영역의 두 손가락 동작은 화면 확대가 아니라 지도가 받는다(아이패드 사파리, 문서 03 4.3) ---
  const stop = (e) => e.preventDefault();
  const stopPinch = (e) => { if (e.touches && e.touches.length > 1) e.preventDefault(); };
  for (const ev of ["gesturestart", "gesturechange", "gestureend"]) host.addEventListener(ev, stop, { passive: false });
  host.addEventListener("touchmove", stopPinch, { passive: false });

  /** 출처 글을 span 하나에 넣는다. 글줄 뒤에만 옅은 바탕을 깔아 바탕 지도의 지명과 겹쳐도 읽히게 한다(상자 크기는 그대로) */
  function setAttrText(a, text) { a.textContent = ""; const sp = document.createElement("span"); sp.textContent = text; a.appendChild(sp); a.setAttribute("aria-label", `지도 출처: ${text}`); }

  // 지도 아래 줄 오른쪽: 축척, 숙박 구역 안내, 출처
  const foot = el("div", "u2m-foot", host);
  const note = el("p", "u2m-note", foot); note.hidden = true;
  // 여행지 고르기의 범례(시안 B2 #s1): 고른 곳 · 취향에 맞는 도시. 그 장면에서만 보이고, 그때는 축척을 감춘다(나라 전체라 축척이 뜻이 적다)
  const legend = el("p", "u2m-legend", foot); legend.hidden = true;
  { const item = (cls, text) => { const sp = el("span", cls, legend); const s = sv("svg", { viewBox: "-7 -7 14 14", width: 14, height: 14, "aria-hidden": "true", focusable: "false" }, sp);
      if (cls === "is-sel") sv("circle", { r: 6 }, s); else { sv("circle", { class: "halo", r: 6 }, s); sv("circle", { r: 2.2 }, s); }
      sp.appendChild(document.createTextNode(text)); };
    item("is-sel", "고른 곳"); item("is-taste", "취향에 맞는 도시"); }
  // 숙박 모드의 대안 경로 겹침(T-078 9단계): 지금 경로(옅은 띠) · 이 안(점선 길). 색만으로 뜻을 전하지 않게 글로 적는다(문서 04 3절)
  const ghostLegend = el("p", "u2m-legend u2m-glegend", foot); ghostLegend.hidden = true;
  { const item = (cls, text) => { const sp = el("span", cls, ghostLegend); const s = sv("svg", { viewBox: "0 0 24 10", width: 24, height: 10, "aria-hidden": "true", focusable: "false" }, sp);
      sv("path", { class: "u2m-route " + (cls === "is-now" ? "is-ghost" : "is-train"), d: "M2 5H22" }, s); sp.appendChild(document.createTextNode(text)); };
    item("is-now", "지금 경로"); item("is-alt", "이 안의 경로"); }
  const scale = el("div", "u2m-scale", foot); scale.setAttribute("aria-hidden", "true");
  const scaleText = el("span", "", scale), scaleBarEl = el("i", "", scale);
  const attr = el("a", "u2m-attr", foot);
  attr.href = OSM_COPYRIGHT; attr.target = "_blank"; attr.rel = "noopener"; setAttrText(attr, ATTR.ofm);

  const S = { scene: null, layer: null, fading: [], bottom: 0, userMoved: false, focus: null, layoutZoom: null, pendingLayout: false, edgeKey: "", hot: null, hotType: "mouse", pickSel: null };
  const reduced = prefersReducedMotion();
  const size = () => ({ W: host.clientWidth || 390, H: host.clientHeight || 844 });
  /** 위 단추 아래부터 시트 위까지가 보이는 지도다 */
  const visRect = (inset = 8) => { const { W, H } = size(); return { x0: inset, y0: inset, x1: W - inset, y1: Math.max(inset + 40, H - S.bottom - inset) }; };
  /**
   * 지도 위쪽을 덮는 떠 있는 단추(와 나침반)의 높이(px, 아래 8px까지). 폰·2열은 여행 이름 단추가 지도 위에 있어 FOCUS_TOP(68)이고,
   * 넓은 화면 3열은 단추가 지도 상자 밖(화면 위 줄)에 있고 지도 오른쪽 위의 나침반만 덮는다(T-078 9단계)
   */
  const fabCover = () => {
    const root = host.closest(".ui2"); if (!root) return FOCUS_TOP;
    const hb = host.getBoundingClientRect(); let y = 0;
    // 3열은 나침반이 지도 오른쪽 위에 있다(시안 B1)
    root.querySelectorAll(root.classList.contains("is-w3") ? ".u2-fab, .u2-compass" : ".u2-fab").forEach((e) => { const r = e.getBoundingClientRect(); if (r.width && r.right > hb.left && r.left < hb.right && r.bottom > hb.top && r.top < hb.top + 120) y = Math.max(y, r.bottom - hb.top + 8); });
    return Math.round(y);
  };

  // ── 장면 층 ──
  function newLayer() {
    const root = el("div", "u2m-layer");
    host.insertBefore(root, foot);
    const svgEl = sv("svg", { class: "u2m-svg", "aria-hidden": "true" }, root);
    const defs = sv("defs", {}, svgEl), lines = sv("g", {}, svgEl);
    const marks = el("div", "u2m-marks", root), labs = el("div", "u2m-labels", root);
    return { root, svgEl, defs, lines, marks, labs, points: [], labels: [], paths: [], circles: [], edges: [], far: [], curves: [] };
  }
  function dropLayer(L, fade) {
    if (!L) return;
    if (!fade || reduced) { L.root.remove(); return; }
    L.root.classList.add("is-out"); S.fading.push(L);
    setTimeout(() => { L.root.remove(); S.fading = S.fading.filter((x) => x !== L); }, 320);
  }
  /** 점(도시·핀·구역 점) 하나. 화면 좌표는 move마다 다시 계산한다 */
  function addPoint(L, { id, lat, lon, node, half = 22, hit = 22, hitDy = 0, obst = [], onClick = null, label = "", owner = id }) {
    node.classList.add("u2m-pt");
    if (onClick) {
      node.setAttribute("aria-label", label);
      node.addEventListener("click", (e) => { e.preventDefault(); onClick(); });
    }
    L.marks.appendChild(node);
    const p = { id, lngLat: [lon, lat], el: node, half, hit, hitDy, obst, onClick, owner, off: [0, 0], xy: [0, 0] }; // owner: 이 점의 이름표(자기 점은 장애물로 세지 않는다)
    L.points.push(p); return p;
  }
  /** 이름표 하나. cands(): 지금 화면에서의 후보 자리, pos(cand): 고른 후보의 지금 자리(왼쪽 위) */
  function addLabel(L, { id, node, optional = false, cands, pos, prio = 0, cover = false }) {
    node.classList.add("u2m-lab", "is-wait");
    L.labs.appendChild(node);
    const l = { id, el: node, optional, cover, cands, pos, prio, w: node.offsetWidth + 1, h: node.offsetHeight, cand: null, hidden: false };
    L.labels.push(l); return l;
  }
  const around = (p, opt) => () => aroundPoint(p.xy[0], p.xy[1], 0, 0, opt);

  function reposition(L) {
    if (!L) return;
    for (const p of L.points) { const q = map.project(p.lngLat); p.xy = [q.x + p.off[0], q.y + p.off[1]]; p.el.style.transform = `translate(${Math.round(p.xy[0] - p.half)}px,${Math.round(p.xy[1] - p.half)}px)`; } // 정수 px: 단추 크기가 44px에서 어긋나지 않게
    for (const g of L.paths) { const d = g.d(); for (const e of g.els) e.setAttribute("d", d); }
    if (L.circles.length) {
      const mpp = metersPerPixel(map.getCenter().lat, map.getZoom());
      for (const c of L.circles) { const q = map.project(c.lngLat); c.xy = [q.x, q.y]; c.r = c.radius / mpp; c.el.setAttribute("cx", q.x.toFixed(1)); c.el.setAttribute("cy", q.y.toFixed(1)); c.el.setAttribute("r", c.r.toFixed(1)); }
    }
    for (const l of L.labels) if (l.cand) { const [x, y] = l.pos(l.cand); l.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; }
    if (L === S.layer && L.peek) placePeek();
  }
  /** 막아 둘 자리: 떠 있는 단추, 지도 아래 줄(전체 경로 단추, 나침반, 축척·출처) */
  function uiObstacles() {
    const root = host.closest(".ui2") || document;
    const hb = host.getBoundingClientRect(), out = [];
    root.querySelectorAll(".u2-fab, .u2-foot > *, .u2m-foot > :not([hidden])").forEach((e) => {
      const r = e.getBoundingClientRect(); if (!r.width) return;
      out.push({ x0: r.left - hb.left - 4, y0: r.top - hb.top - 4, x1: r.right - hb.left + 4, y1: r.bottom - hb.top + 4, w: 8 });
    });
    return out;
  }
  /** 이름표를 다시 놓는다(장면을 그린 뒤, 확대·축소가 끝난 뒤) */
  function relayout() {
    const L = S.layer; if (!L) return;
    reposition(L);
    // 가장자리 이름표(장소 모드)를 먼저 놓고 핀 이름표가 그 아래에 깔리지 않게 장애물로 넣는다(T-078 5단계)
    updateEdges(true);
    const obstacles = uiObstacles();
    for (const e of L.edges) if (e.box) obstacles.push({ ...e.box, w: 40 });
    // 점(도시·핀·깃발)은 무겁게: 이름표가 점을 덮지 않게(문서 04 6절)
    for (const p of L.points) for (const o of p.obst) obstacles.push({ x0: p.xy[0] + o[0], y0: p.xy[1] + o[1], x1: p.xy[0] + o[2], y1: p.xy[1] + o[3], w: o[4] ?? 40, owner: p.owner });
    // 경로선은 아주 가벼운 장애물: 같은 값이면 길을 덮지 않는 자리를 고르고, 이름표를 감출 만큼 감점하지는 않는다
    for (const c of L.curves) if (c.cv) for (const q of curveSamples(c.cv, Math.min(24, Math.max(5, Math.round(c.cv.len / 14))))) obstacles.push({ x0: q[0] - 3, y0: q[1] - 3, x1: q[0] + 3, y1: q[1] + 3, w: 0.3 });
    if (L.walk) for (let i = 1; i < L.walk.length; i++) { // 도보 점선도 같게
      const a = L.walk[i - 1].xy, b = L.walk[i].xy, n = Math.min(24, Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 14)));
      for (let k = 1; k < n; k++) { const x = a[0] + (b[0] - a[0]) * k / n, y = a[1] + (b[1] - a[1]) * k / n; obstacles.push({ x0: x - 3, y0: y - 3, x1: x + 3, y1: y + 3, w: 0.3 }); }
    }
    const order = L.labels.map((l, i) => i).sort((a, b) => (L.labels[a].id === S.focus ? -1 : 0) - (L.labels[b].id === S.focus ? -1 : 0) || L.labels[a].prio - L.labels[b].prio || a - b);
    const items = order.map((i) => { const l = L.labels[i]; return { id: l.id, w: l.w, h: l.h, optional: l.optional && l.id !== S.focus, cands: l.cands().map((c) => ({ ...c, x: c.x - (c.side ? anchorShift(c.side, l.w, l.h)[0] : 0), y: c.y - (c.side ? anchorShift(c.side, l.w, l.h)[1] : 0) })) }; });
    const res = layoutLabels(items, { obstacles, bounds: visRect(6), hideAt: 60 });
    // 이동 시간 딱지(cover)는 도시 이름표를 덮거나 앞선 딱지와 많이 겹치면 감춘다(T-119). 지도를 확대해 자리가 나면 다시 보인다
    const rectAt = (r, l) => ({ x0: r.x, y0: r.y, x1: r.x + l.w, y1: r.y + l.h });
    const keepR = [], dropR = [];
    res.forEach((r, k) => { const l = L.labels[order[k]]; if (r.hidden || !r.cand) return; if (l.cover) dropR.push({ id: l.id, ...rectAt(r, l) }); else keepR.push(rectAt(r, l)); });
    const covered = dropR.length ? coveringLabels(keepR, dropR) : new Set();
    res.forEach((r, k) => {
      const l = L.labels[order[k]], hidden = r.hidden || covered.has(l.id);
      l.cand = r.cand; l.hidden = hidden;
      l.el.classList.toggle("is-hidden", hidden); l.el.classList.remove("is-wait");
    });
    reposition(L);
    S.layoutZoom = map.getZoom(); S.pendingLayout = false;
  }
  // aroundPoint의 후보는 이름표 크기 0으로 만든 뒤 여기서 크기만큼 옮긴다(크기는 이름표마다 다르다)
  function anchorShift(side, w, h) {
    switch (side) {
      case "r": return [0, h / 2]; case "l": return [w, h / 2]; case "t": return [w / 2, h]; case "b": return [w / 2, 0];
      case "tr": return [0, h]; case "tl": return [w, h]; case "br": return [0, 0]; case "bl": return [w, 0];
      default: return [0, 0];
    }
  }
  // 고른 후보의 지금 자리: 점 기준 후보는 점에서 같은 거리만큼(크기를 뺀 자리), 곡선 후보는 곡선의 같은 t와 법선 거리
  const posAround = (p, l) => (c) => [p.xy[0] + c.dx - (c.side ? anchorShift(c.side, l.w, l.h)[0] : 0), p.xy[1] + c.dy - (c.side ? anchorShift(c.side, l.w, l.h)[1] : 0)];

  // ── 카메라 ──
  function padding(kind) {
    const { W, H } = size();
    // 위: 떠 있는 단추(16+44) 아래에 깃발·⚠ 높이. 아래: 지도 아래 줄(나침반, 축척·출처) 위
    // 숙박은 지도 아래 줄에 구역 안내 한 줄이 더 있어 그만큼(20px) 더 띄운다(T-078 6단계)
    // 아래: 지도 아래 줄 오른쪽(축척·출처)이 좁은 지도(넓은 화면 3열)에서 세 줄로 높아지면 그만큼 더 띄운다(T-078 9단계. 폰·2열은 지금 값 그대로)
    let top = kind === "overview" ? 96 : kind === "pick" ? 80 : 104, bottom = S.bottom + Math.max(kind === "stay" ? 86 : 66, host.closest(".is-w3") ? foot.offsetHeight + 16 : 0), side = kind === "pick" ? (W < 600 ? 30 : 80) : W < 600 ? 50 : 90;
    top = Math.max(36, top - FOCUS_TOP + fabCover()); // 떠 있는 단추가 지도를 덮지 않으면(3열) 그만큼 덜 띄운다(깃발·⚠ 높이 36px은 남긴다)
    // 보이는 칸이 너무 좁으면 위·아래 여백을 줄인다(시트를 높게 올렸을 때)
    const room = H - top - bottom;
    if (room < 60) { const k = Math.max(0, (H - 60) / (top + bottom)); top = Math.round(top * k); bottom = Math.round(bottom * k); }
    if (W - 2 * side < 80) side = Math.max(0, Math.floor((W - 80) / 2));
    return { top, bottom, left: side, right: side };
  }
  function sceneBounds(scene) {
    const pts = [];
    if (scene.kind === "overview") scene.cities.forEach((c) => pts.push([c.lon, c.lat]));
    else if (scene.kind === "pick") (scene.frame || []).forEach((p) => pts.push([p.lon, p.lat]));
    else if (scene.kind === "day") { (scene.pins.length ? scene.pins : scene.city ? [scene.city] : []).forEach((p) => pts.push([p.lon, p.lat])); }
    else if (scene.kind === "places") { placesFrame(scene.pins || []).forEach((p) => pts.push([p.lon, p.lat])); if (!pts.length && scene.city) pts.push([scene.city.lon, scene.city.lat]); }
    else if (scene.kind === "stay") {
      const zs = scene.zones || [];
      for (const z of zs) { const dLat = (z.radius || 400) / 111320, dLon = dLat / Math.cos((z.lat * Math.PI) / 180); pts.push([z.lon - dLon, z.lat - dLat], [z.lon + dLon, z.lat + dLat]); }
      // 고른 장소 점은 구역 가까이(STAY_NEAR_M 안)만 맞춘다: 먼 곳 몇 개 때문에 구역 원이 작아지지 않게(장소 모드 placesFrame과 같은 생각, T-078 6단계). 구역이 없으면 placesFrame
      const dots = scene.dots || [];
      (zs.length ? dots.filter((p) => zs.some((z) => hav(z.lat, z.lon, p.lat, p.lon) <= STAY_NEAR_M)) : placesFrame(dots)).forEach((p) => pts.push([p.lon, p.lat]));
      if (!pts.length && scene.city) pts.push([scene.city.lon, scene.city.lat]);
    }
    return pts;
  }
  function maxZoom(scene, n) {
    if (scene.kind === "overview") return n > 1 ? 11 : 9;
    if (scene.kind === "pick") return 8;
    if (scene.kind === "day") return scene.pins.length > 1 ? 16 : scene.pins.length ? 14 : 12.5; // 핀이 하나면 둘레가 조금 보이게
    // 숙박: 구역 원이 있으면 원에 맞춘다. 원 없이(박 수 0, 구역 자료 없음) 고른 장소 점만 있으면 조금 멀리, 점도 없으면 도시 둘레(T-078 6단계)
    if (scene.kind === "stay") return (scene.zones || []).length ? 16 : (scene.dots || []).length > 1 ? 15 : 12.5;
    return 16;
  }
  function fit(scene, duration) {
    const pts = sceneBounds(scene);
    S.pendingLayout = true; S.userMoved = false;
    if (!pts.length) { map.jumpTo(SPAIN); return; }
    const b = new maplibregl.LngLatBounds(pts[0], pts[0]); pts.forEach((p) => b.extend(p));
    const opts = { padding: padding(scene.kind), maxZoom: maxZoom(scene, pts.length), duration: reduced ? 0 : duration, essential: true };
    S.flightEnd = performance.now() + opts.duration;
    try { map.fitBounds(b, opts); } catch { map.jumpTo({ center: b.getCenter(), zoom: opts.maxZoom }); }
  }

  // ── 장면 그리기 ──
  /** 여행 개요: 경로선, 깃발·고리, 도시 이름표, 이동 시간 이름표 */
  function buildOverview(L, scene, intro) {
    const byId = new Map(), proj = (c) => { const q = map.project([c.lon, c.lat]); return [q.x, q.y]; };
    // 경로 그리기 순서와 시간(문서 04 7절: 여행 순서대로 선이 그려지고 깃발이 솟고 이름표가 떠오름, 전체 1.5초 안)
    const lens = scene.segs.map((g) => { const a = scene.cities.find((c) => c.id === g.from), b = scene.cities.find((c) => c.id === g.to); return Math.max(1, hav(a.lat, a.lon, b.lat, b.lon)); });
    const total = lens.reduce((s, x) => s + x, 0) || 1, T0 = 0.1, TD = 0.75; // 선은 0.85초까지, 마지막 깃발과 이름표는 1.3초 안에 끝난다
    const arrive = {}; let t = T0;
    if (scene.cities[0]) arrive[scene.cities[0].id] = 0.05;
    const timing = scene.segs.map((g, k) => { const d = Math.max(0.08, (TD * lens[k]) / total); const at = [t, d]; t += d; if (arrive[g.to] == null) arrive[g.to] = at[0] + at[1] - 0.05; return at; });
    // 도시 점
    scene.cities.forEach((c) => {
      const node = el(c.first && cb.onCity ? "button" : "div", "u2m-city" + (c.stay ? " is-stay" : " is-ring"));
      if (node.tagName === "BUTTON") node.type = "button"; else node.setAttribute("aria-hidden", "true");
      const s = sv("svg", { viewBox: "-22 -22 44 44", width: 44, height: 44, "aria-hidden": "true", focusable: "false" }, node);
      if (c.stay) {
        // 리본 깃발(시안 B1): 깃대, 파랑 깃발, 금빛 끝, 크림 받침
        sv("path", { class: "pole", d: "M0 -3V-27" }, s); sv("path", { class: "flag", d: "M1 -27h15.5l-4.6 5.2 4.6 5.2H1z" }, s);
        sv("circle", { class: "fin", cy: -28.5, r: 2 }, s); sv("circle", { class: "base", r: 5 }, s);
      } else sv("circle", { class: "loop", r: 5.5 }, s); // 박 수 0: 점선 고리(깃발 없음)
      if (intro) { node.classList.add("u2m-pop"); delay(node, arrive[c.id] ?? 0.05); }
      const p = addPoint(L, { id: c.id, owner: "c:" + c.id, lat: c.lat, lon: c.lon, node, half: 22, hit: 30, hitDy: c.stay ? -9 : 0,
        obst: c.stay ? [[-8, -8, 8, 8], [-2, -32, 18, -14]] : [[-8, -8, 8, 8]],
        onClick: c.first && cb.onCity ? () => cb.onCity(c.id) : null, label: `${c.name} ${c.meta}, ${c.first}일차 보기` });
      byId.set(c.id, p);
    });
    // 경로선: 굽힘은 화면 모양에만 달려 있으므로 지금 투영으로 정한다
    const pts = Object.fromEntries(scene.cities.map((c) => [c.id, proj(c)]));
    // 지금 경로(숙박 모드에서 대안을 볼 때, T-078 9단계): 대안 경로 아래에 옅은 띠로 깔아 견준다. 이름표·깃발은 대안 쪽만 그린다
    if (scene.ghost) {
      const gg = sv("g", { class: "u2m-ghost" }, L.lines), gp = Object.fromEntries(scene.ghost.cities.map((c) => [c.id, c]));
      scene.ghost.segs.forEach((sg, k) => {
        const a = gp[sg.from], b = gp[sg.to]; if (!a || !b) return;
        const bend = bendFor(proj(a), proj(b), { branch: sg.branch, k });
        const line = sv("path", { class: "u2m-route is-ghost" + (sg.branch ? " is-branch" : "") }, gg);
        L.paths.push({ els: [line], d: () => { const pa = map.project([a.lon, a.lat]), pb = map.project([b.lon, b.lat]); return curve([pa.x, pa.y], [pb.x, pb.y], bend).d; } });
      });
    }
    const mid = `u2m-m${Math.random().toString(36).slice(2, 8)}`;
    const mask = intro ? sv("mask", { id: mid, maskUnits: "userSpaceOnUse", x: -5000, y: -5000, width: 10000, height: 10000 }, L.defs) : null;
    const g = sv("g", intro ? { mask: `url(#${mid})` } : {}, L.lines);
    const segRecs = scene.segs.map((sg, k) => {
      const a = byId.get(sg.from), b = byId.get(sg.to);
      const next = scene.segs.slice(k + 1).find((x) => !x.branch && x.from === sg.from);
      const bend = bendFor(pts[sg.from], pts[sg.to], { branch: sg.branch, away: next ? pts[next.to] : null, k });
      const mode = sg.leg ? sg.leg.mode : "car";
      const cls = mode === "train" ? "is-train" : mode === "flight" || mode === "ferry" ? "is-far" : "is-road";
      const rec = { a, b, bend, cv: null, els: [] };
      L.curves.push(rec);
      const glow = sv("path", { class: "u2m-route is-glow" }, g), line = sv("path", { class: `u2m-route ${cls}${sg.branch ? " is-branch" : ""}` }, g);
      rec.els = [glow, line];
      if (mask) { const mp = sv("path", { class: "u2m-draw", pathLength: 1 }, mask); mp.style.setProperty("--d", `${timing[k][0].toFixed(2)}s`); mp.style.setProperty("--t", `${timing[k][1].toFixed(2)}s`); rec.els.push(mp); }
      L.paths.push({ els: rec.els, d: () => { rec.cv = curve(a.xy, b.xy, bend); return rec.cv.d; } });
      return { sg, rec, k };
    });
    if (mask) unmaskWhenDrawn(g, mask, mask.lastElementChild);
    // 도시 이름표: 한국어 + 작은 원어(문서 04 6절). 날짜 범위와 박 수는 바로 아래 시트의 도시 줄에 있고 지도에서는 깃발·고리로 보인다(단추의 aria-label에는 넣는다)
    scene.cities.forEach((c) => {
      const p = byId.get(c.id);
      const node = el("div", "u2m-clab");
      const nm = el("b", "", node); nm.textContent = c.name;
      if (c.local) { const lo = el("span", "u2-loc", node); lo.textContent = c.local; }
      if (intro) { node.classList.add("u2m-rise"); delay(node, (arrive[c.id] ?? 0.05) + 0.08); }
      const opt = c.stay ? { right: 21, left: 10, top: 34, bottom: 9, dy: -16 } : { right: 11, left: 11, top: 11, bottom: 10, dy: 0 };
      const l = addLabel(L, { id: "c:" + c.id, node, cands: around(p, opt), pos: null, prio: 0 });
      l.pos = posAround(p, l);
    });
    // 이동 시간 이름표: 수단 아이콘, 시간, 계산/추정(문서 04 6절)
    segRecs.forEach(({ sg, rec, k }) => {
      if (!sg.leg) return;
      const a = scene.cities.find((c) => c.id === sg.from), b = scene.cities.find((c) => c.id === sg.to);
      const node = el("div", "u2m-tp");
      node.appendChild(iconEl(MODE_ICON[sg.leg.mode] || "car", 15));
      const tm = el("b", "", node); tm.textContent = fmtMinutes(sg.leg.min);
      const tag = el("span", "u2-tag is-gold", node); tag.textContent = legTag(sg.leg);
      node.setAttribute("role", "note");
      node.setAttribute("aria-label", `${a.name}에서 ${b.name}까지 ${modeKo(sg.leg.mode)} ${fmtMinutes(sg.leg.min)}, ${legTag(sg.leg)}`);
      if (intro) { node.classList.add("u2m-rise"); delay(node, timing[k][0] + timing[k][1] * 0.7); }
      const l = addLabel(L, { id: "t:" + k, node, cover: true, cands: () => (rec.cv ? onCurve(rec.cv, l.w, l.h) : []), pos: (c) => curveLabelPos(rec.cv, c, l.w, l.h), prio: 1 });
    });
  }

  /** 번호 핀 노드(파랑 원, 흰 숫자, 확인 필요면 흙빛 ⚠, 펼친 장소는 금빛 고리) */
  function pinNode(n, check, clickable) {
    const node = el(clickable ? "button" : "div", "u2m-pin");
    if (clickable) node.type = "button"; else node.setAttribute("aria-hidden", "true");
    const s = sv("svg", { viewBox: "-22 -22 44 44", width: 44, height: 44, "aria-hidden": "true", focusable: "false" }, node);
    sv("circle", { class: "ring", r: 18.5 }, s); sv("circle", { class: "pc", r: 12.5 }, s);
    const tx = sv("text", { class: "num", y: 0.5 }, s); tx.textContent = String(n);
    if (check) { const w = sv("g", { class: "warn", transform: "translate(0 -24)" }, s); sv("path", { d: "M0 -6.5 7 5.5h-14z" }, w); sv("path", { d: "M0 -2.2v3.4M0 3.4v.1" }, w); }
    return node;
  }
  /** 하루: 번호 핀과 도보 점선, 핀 이름표(겹치면 번호만). 그날 일정이 없으면 그 도시만 */
  function buildDay(L, scene, intro) {
    if (!scene.pins.length) { buildCityOnly(L, scene.city); return; }
    const n = scene.pins.length, step = Math.min(0.1, 0.6 / Math.max(1, n - 1));
    const pts = scene.pins.map((p) => {
      const node = pinNode(p.n, p.check, !!cb.onPin);
      if (intro) { node.classList.add("u2m-drop"); delay(node, 0.3 + (p.n - 1) * step); }
      return addPoint(L, { id: p.id, lat: p.lat, lon: p.lon, node, half: 22, hit: 22, obst: p.check ? [[-14, -14, 14, 14], [-8, -32, 8, -16]] : [[-14, -14, 14, 14]],
        onClick: cb.onPin ? () => cb.onPin(p.id) : null, label: `${p.n}번 ${p.name}${p.check ? ", 확인 필요" : ""}, 설명 펼치기` });
    });
    // 아주 가까운 핀은 몇 px만 벌린다(확대·축소가 끝날 때 다시 계산)
    L.spread = true; L.walk = pts;
    if (n > 1) {
      // 도보 점선: 장소를 일정 순서대로 잇는다. 처음 보일 때는 가림막으로 순서대로 그려 나간다(점선 모양은 그대로)
      let g = L.lines, mask = null;
      if (intro) { const mid = `u2m-w${Math.random().toString(36).slice(2, 8)}`; mask = sv("mask", { id: mid, maskUnits: "userSpaceOnUse", x: -5000, y: -5000, width: 10000, height: 10000 }, L.defs); g = sv("g", { mask: `url(#${mid})` }, L.lines); }
      const els = [sv("path", { class: "u2m-route is-glow is-thin" }, g), sv("path", { class: "u2m-route is-walk" }, g)];
      if (mask) {
        const mp = sv("path", { class: "u2m-draw", pathLength: 1 }, mask); mp.style.setProperty("--d", "0.35s"); mp.style.setProperty("--t", "0.9s"); els.push(mp);
        unmaskWhenDrawn(g, mask, mp);
      }
      L.paths.push({ els, d: () => "M" + pts.map((p) => `${p.xy[0].toFixed(1)} ${p.xy[1].toFixed(1)}`).join("L") });
    }
    scene.pins.forEach((p, i) => {
      const node = el("div", "u2m-plab"); node.textContent = p.name; node.dataset.id = p.id;
      const l = addLabel(L, { id: p.id, node, optional: true, cands: around(pts[i], { gap: 17 }), pos: null, prio: i });
      l.pos = posAround(pts[i], l);
    });
  }
  /** 그 도시만(일정이 없는 날): 도시 점과 이름 */
  function buildCityOnly(L, city) {
    if (!city) return;
    const node = el("div", "u2m-city is-dot"); node.setAttribute("aria-hidden", "true");
    const s = sv("svg", { viewBox: "-22 -22 44 44", width: 44, height: 44, "aria-hidden": "true" }, node); sv("circle", { class: "dot", r: 6.5 }, s);
    const p = addPoint(L, { id: city.id, owner: "c:" + city.id, lat: city.lat, lon: city.lon, node, obst: [[-9, -9, 9, 9]] });
    const lab = el("div", "u2m-clab"); const b = el("b", "", lab); b.textContent = city.name;
    if (city.local) { const lo = el("span", "u2-loc", lab); lo.textContent = city.local; }
    const l = addLabel(L, { id: "c:" + city.id, node: lab, cands: around(p, { gap: 12 }), pos: null });
    l.pos = posAround(p, l);
  }
  /**
   * 장소 모드(T-078 5단계에서 연결): 후보 핀은 빈 원, 고른 핀은 채운 원 ✓. 고른 범주 칩에 들지 않는 핀(dim)은 흐리게. 지도 밖 장소는 가장자리 이름표.
   * 처음 한 번은 핀이 차례로 놓인다(문서 04 7절)
   */
  function buildPlaces(L, scene, intro) {
    const pins = scene.pins || [];
    pins.forEach((p, i) => {
      const node = el(cb.onPin ? "button" : "div", "u2m-ppin" + (p.picked ? " is-picked" : "") + (p.dim ? " is-dim" : ""));
      if (cb.onPin) node.type = "button"; else node.setAttribute("aria-hidden", "true");
      const s = sv("svg", { viewBox: "-22 -22 44 44", width: 44, height: 44, "aria-hidden": "true", focusable: "false" }, node);
      sv("circle", { class: "ring", r: 15 }, s); sv("circle", { class: "pc", r: 9 }, s); sv("path", { class: "ck", d: "M-4 .3l2.7 2.7 5.3-5.6" }, s);
      if (intro) { node.classList.add("u2m-drop"); delay(node, 0.25 + Math.min(i, 12) * 0.06); }
      const pt = addPoint(L, { id: p.id, lat: p.lat, lon: p.lon, node, hit: 22, obst: [[-11, -11, 11, 11]], onClick: cb.onPin ? () => cb.onPin(p.id) : null, label: `${p.name}, ${p.picked ? "고른 곳" : "후보"}${p.dim ? ", 고른 범주 밖" : ""}, 목록에서 보기` });
      const lab = el("div", "u2m-plab" + (p.picked ? " is-soft" : "") + (p.dim ? " is-dim" : "")); lab.textContent = p.name;
      // 이름표는 아직 고르지 않은 후보부터 둔다(시안 B2). 자리가 모자라면 고른 곳의 이름표를, 그다음 흐린 핀의 이름표를 뺀다
      const l = addLabel(L, { id: p.id, node: lab, optional: true, cands: around(pt, { gap: 13 }), pos: null, prio: (p.dim ? 200 : p.picked ? 100 : 0) + i });
      l.pos = posAround(pt, l);
    });
    L.far = splitNearFar(pins).far; // 가장자리 이름표 후보: 가운데에서 먼 곳(지도를 맞출 때 뺀 곳, 시안 B2). 화면 밖에 있을 때만 보인다
  }
  /**
   * 숙박 모드(T-078 6단계에서 연결): 추천 숙박 구역(옅은 점선 원, 위치 표시), 그 도시에서 고른 장소 점.
   * T-078 8단계: 추천 구역을 최대 3곳 그리고, 고른 구역은 진한 실선 원과 "고른 숙박 구역" 이름표(늘 보인다)로 가른다. 나머지 이름표는 자리가 있을 때만(첫 추천은 고른 구역이 없을 때 늘)
   */
  function buildStay(L, scene, intro) {
    const zs = scene.zones || [], anyChosen = zs.some((z) => z.chosen);
    // 고른 구역을 맨 나중에 그려 다른 원 위에 오게 한다
    zs.map((z, i) => ({ z, i })).sort((a, b) => (a.z.chosen ? 1 : 0) - (b.z.chosen ? 1 : 0) || a.i - b.i).forEach(({ z, i }) => {
      const c = sv("circle", { class: "u2m-zone" + (z.chosen ? " is-chosen" : "") + (intro ? " u2m-zonein" : "") }, L.lines);
      L.circles.push({ el: c, lngLat: [z.lon, z.lat], radius: z.radius || 400, xy: [0, 0], r: 0 });
      const zr = L.circles[L.circles.length - 1];
      // 이름표: 고른 구역은 "고른 숙박 구역" + 이름, 고른 구역이 없을 때의 첫 추천은 "추천 숙박 구역" + 이름, 나머지는 이름만(겹치면 감춘다)
      const must = z.chosen || (!anyChosen && i === 0);
      const node = el("div", "u2m-zlab" + (z.chosen ? " is-chosen" : ""));
      if (must || !z.name) { const b = el("b", "", node); b.textContent = z.chosen ? "고른 숙박 구역" : "추천 숙박 구역"; }
      if (z.name) { const lo = el("span", "u2-loc", node); lo.textContent = z.name; }
      // 이름표는 원 가운데(k 0), 겹치면 원 안의 위·아래(k ±0.5, T-078 8단계: 구역이 여럿일 때 이름표가 제 원 안에 남게), 그다음 원의 위(k −1)·아래(k 1) 바깥
      const zonePos = (k) => [zr.xy[0] - l.w / 2, zr.xy[1] + (k === -1 ? -zr.r - 4 - l.h : k === 1 ? zr.r + 4 : k * zr.r - l.h / 2)];
      const l = addLabel(L, { id: "z:" + (z.id || z.name), node, optional: !must, cands: () => [[0, 0], [-0.5, 1], [0.5, 1.2], [-1, 2], [1, 3]].map(([k, pen]) => { const [x, y] = zonePos(k); return { x, y, k, pen }; }), pos: (q) => zonePos(q.k), prio: must ? 0 : 5 + i });
    });
    (scene.dots || []).forEach((p, i) => {
      const node = el("div", "u2m-sdot"); node.setAttribute("aria-hidden", "true");
      const s = sv("svg", { viewBox: "-22 -22 44 44", width: 44, height: 44 }, node); sv("circle", { r: 5.5 }, s);
      if (intro) { node.classList.add("u2m-drop"); delay(node, 0.3 + Math.min(i, 10) * 0.06); }
      const pt = addPoint(L, { id: p.id, lat: p.lat, lon: p.lon, node, obst: [[-7, -7, 7, 7]] });
      const lab = el("div", "u2m-slab"); lab.textContent = p.name;
      const l = addLabel(L, { id: p.id, node: lab, optional: true, cands: around(pt, { gap: 9 }), pos: null, prio: 10 + i });
      l.pos = posAround(pt, l);
    });
    note.textContent = "구역 원은 위치 표시(경계 아님)"; note.hidden = !(scene.zones || []).length;
  }

  /**
   * 여행지 고르기(T-078 7단계, 시안 B2 #s1): 후보 도시 점(참고 순위 1~20위는 조금 크게), 취향에 맞는 도시는 옅은 원, 고른 곳은 번호 원과 고른 순서의 점선.
   * 점은 누름을 받지 않고(aria-hidden) 지도 층의 누르기 처리(아래)가 가장 가까운 점을 잡는다. 키보드·읽기 프로그램은 시트의 "목록에서 찾기"로 고른다.
   * 이름표는 고른 곳(늘)과 취향에 맞는 곳(자리가 있을 때만). 처음 한 번은 점이 차례로 놓이고, 새로 고른 점은 튀고 반짝이며 그 점까지의 점선이 그려진다(문서 04 7절)
   */
  function buildPick(L, scene, intro) {
    const prev = S.pickSel, sel = scene.route || [];
    const fresh = prev && !reduced ? sel.filter((id) => !prev.includes(id)) : [];
    S.pickSel = sel.slice();
    const lv = (p) => (p.order ? 2 : p.taste ? 1 : 0);
    const pts = scene.points.map((p, i) => ({ p, i })).sort((a, b) => lv(a.p) - lv(b.p) || a.i - b.i).map((x) => x.p); // 고른 점이 위에 오게 나중에 놓는다
    const byId = new Map(), info = new Map(scene.points.map((p) => [p.id, p]));
    pts.forEach((p, i) => {
      const node = el("div", "u2m-cand" + (p.pop ? " is-pop" : "") + (p.taste ? " is-taste" : "") + (p.order ? " is-sel" : ""));
      node.setAttribute("aria-hidden", "true");
      const s = sv("svg", { viewBox: "-22 -22 44 44", width: 44, height: 44, "aria-hidden": "true", focusable: "false" }, node);
      sv("circle", { class: "hot", r: 13 }, s);
      if (p.order) { const g = sv("g", { class: "sd" }, s); sv("circle", { r: 9.5 }, g); const tx = sv("text", { y: 0.5 }, g); tx.textContent = String(p.order); }
      else { if (p.taste) sv("circle", { class: "halo", r: 10 }, s); sv("circle", { class: "cdot", r: p.pop ? 4.2 : 3 }, s); }
      if (intro) { node.classList.add("u2m-pop"); delay(node, 0.1 + (i / Math.max(1, pts.length)) * 0.5); }
      byId.set(p.id, addPoint(L, { id: p.id, owner: "k:" + p.id, lat: p.lat, lon: p.lon, node, half: 22, hit: PICK_HIT,
        obst: p.order ? [[-11, -11, 11, 11]] : p.taste ? [[-9, -9, 9, 9, 12]] : [[-4, -4, 4, 4, 4]] }));
    });
    // 고른 순서의 점선(시안 B2): 새로 고른 점까지의 마지막 구간만 그려 나간다
    const last = sel[sel.length - 1], drawLast = fresh.length === 1 && fresh[0] === last;
    for (let k = 1; k < sel.length; k++) {
      const a = byId.get(sel[k - 1]), b = byId.get(sel[k]); if (!a || !b) continue;
      let g = L.lines, mask = null;
      if (drawLast && k === sel.length - 1) { const mid = `u2m-k${Math.random().toString(36).slice(2, 8)}`; mask = sv("mask", { id: mid, maskUnits: "userSpaceOnUse", x: -5000, y: -5000, width: 10000, height: 10000 }, L.defs); g = sv("g", { mask: `url(#${mid})` }, L.lines); }
      const els = [sv("path", { class: "u2m-route is-glow is-thin" }, g), sv("path", { class: "u2m-route is-pick" }, g)];
      if (mask) { const mp = sv("path", { class: "u2m-draw", pathLength: 1 }, mask); mp.style.setProperty("--d", "0.05s"); mp.style.setProperty("--t", "0.45s"); els.push(mp); unmaskWhenDrawn(g, mask, mp); }
      L.paths.push({ els, d: () => `M${a.xy[0].toFixed(1)} ${a.xy[1].toFixed(1)}L${b.xy[0].toFixed(1)} ${b.xy[1].toFixed(1)}` });
    }
    // 이름표: 고른 곳은 크림 바탕(늘 보인다), 취향에 맞는 곳은 옅은 글(자리가 없으면 감춘다)
    sel.forEach((id, k) => {
      const pt = byId.get(id); if (!pt) return;
      const node = el("div", "u2m-klab is-sel"); node.textContent = info.get(id).name;
      if (intro || fresh.includes(id)) { node.classList.add("u2m-rise"); delay(node, intro ? 0.65 + k * 0.05 : 0.2); }
      const l = addLabel(L, { id: "k:" + id, node, cands: around(pt, { gap: 12 }), pos: null, prio: k });
      l.pos = posAround(pt, l);
    });
    scene.points.filter((p) => p.taste && !p.order).forEach((p, k) => {
      const pt = byId.get(p.id);
      const node = el("div", "u2m-klab"); node.textContent = p.name;
      if (intro) { node.classList.add("u2m-rise"); delay(node, 0.6); }
      const l = addLabel(L, { id: "k:" + p.id, node, optional: true, cands: around(pt, { gap: 10 }), pos: null, prio: 50 + k });
      l.pos = posAround(pt, l);
    });
    L.pick = { byId, info, sel: new Set(sel), flash: fresh.length === 1 ? fresh[0] : null };
  }
  /** 새로 고른 점: 번호 원이 튀고(시안 B2 toggleCity의 곡선) 둘레에 반짝임. 점의 자리를 잡은 뒤(reposition) 부른다 */
  function flashPick(L) {
    const id = L.pick && L.pick.flash; if (!id) return;
    L.pick.flash = null;
    const pt = L.pick.byId.get(id), g = pt && pt.el.querySelector(".sd"); if (!g) return;
    if (g.animate) g.animate([{ transform: "scale(.3)" }, { transform: "scale(1.15)" }, { transform: "scale(1)" }], { duration: 420, easing: "cubic-bezier(.34,1.56,.64,1)" });
    sparkle(g);
  }
  /**
   * 누르는 동안 보이는 이름과 한 줄 소개(문서 03 2판 4.2). type: 누르는 도구(mouse면 "누르면", 손가락이면 "손을 떼면").
   * 고른 곳이면 몇 번째인지와 "뺌"을 적는다. 보기만 하는 역할이면 안내 글을 붙이지 않는다
   */
  function setHot(id, type = S.hotType) {
    const L = S.layer;
    if (S.hot === (id || null) && S.hotType === type) return;
    S.hot = id || null; S.hotType = type;
    if (!L || !L.pick) return;
    L.pick.byId.forEach((pt, k) => pt.el.classList.toggle("is-hot", k === S.hot));
    if (!S.hot) { if (L.peek) { L.peek.remove(); L.peek = null; } return; }
    const p = L.pick.info.get(S.hot); if (!p) return;
    if (!L.peek) L.peek = el("div", "u2m-peek", L.labs);
    L.peek.textContent = "";
    el("b", "", L.peek).textContent = p.name;
    if (p.line) el("span", "", L.peek).textContent = p.line;
    if (!S.scene.readOnly) {
      const act = type === "mouse" ? "누르면" : "손을 떼면";
      el("small", "", L.peek).textContent = p.order ? `${p.order}번째 여행지 · ${act} 뺌` : `${act} 고름`;
    }
    placePeek();
  }
  /** 미리 보기 자리: 점 위(자리가 없으면 아래), 화면 안. 꼬리는 점을 가리킨다 */
  function placePeek() {
    const L = S.layer, pt = L && L.peek && L.pick && L.pick.byId.get(S.hot); if (!pt) return;
    const { W } = size(), w = L.peek.offsetWidth, h = L.peek.offsetHeight, [x, y] = pt.xy;
    const below = y - h - 22 < Math.max(8, fabCover()); // 위쪽 떠 있는 단추 밑으로 들어가지 않게
    const left = Math.min(W - 8 - w, Math.max(8, x - w / 2)), top = below ? y + 20 : y - h - 20;
    L.peek.classList.toggle("is-below", below);
    L.peek.style.transform = `translate(${Math.round(left)}px,${Math.round(top)}px)`;
    L.peek.style.setProperty("--ax", `${(x - left).toFixed(1)}px`);
  }

  // ── 지도 밖 장소의 가장자리 이름표(장소 모드) ──
  const MAX_EDGE = 4;
  function updateEdges(full) {
    const L = S.layer; if (!L || !L.far.length) return;
    // 장소를 펼쳐 둔 동안은 가장자리 이름표를 감춘다: 시트가 82%까지 올라가 지도 칸이 좁고, 펼친 장소의 핀과 이름표를 가린다(T-078 5단계)
    if (S.focus) { L.edges.forEach((e) => e.el.remove()); L.edges = []; S.edgeKey = "focus"; return; }
    const r = visRect(14); r.y0 = Math.max(r.y0, fabCover() + 8); r.y1 = Math.max(r.y0 + 60, r.y1 - 64); // 위 단추 아래부터 지도 아래 줄(나침반·축척·출처) 위까지
    const cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2;
    const all = L.far.map((p) => ({ p, pt: L.points.find((q) => q.id === p.id) })).filter((x) => x.pt).map((x) => ({ ...x, e: edgePoint({ x: x.pt.xy[0], y: x.pt.xy[1] }, r) })).filter((x) => x.e);
    all.sort((a, b) => Math.hypot(a.pt.xy[0] - cx, a.pt.xy[1] - cy) - Math.hypot(b.pt.xy[0] - cx, b.pt.xy[1] - cy));
    // 방위마다 가장 가까운 하나만, 모두 MAX_EDGE개까지
    const seen = new Set(), out = all.filter((x) => { const d = dirKo(x.e.angle); if (seen.has(d)) return false; seen.add(d); return true; });
    const show = out.slice(0, MAX_EDGE);
    const key = show.map((x) => x.p.id).join(",");
    if (full || key !== S.edgeKey) {
      L.edges.forEach((e) => e.el.remove()); L.edges = [];
      const center = map.unproject([cx, cy]);
      show.forEach((x) => {
        const node = el(cb.onPin ? "button" : "div", "u2m-edge" + (x.p.picked ? " is-picked" : "") + (x.p.dim ? " is-dim" : ""), L.labs);
        if (cb.onPin) { node.type = "button"; node.addEventListener("click", () => cb.onPin(x.p.id)); }
        const box = el("span", "", node);
        const arrow = el("span", "u2m-arrow", box); arrow.appendChild(iconEl("chevUp", 14));
        el("span", "u2m-dot", box);
        const nm = el("b", "", box); nm.textContent = x.p.name;
        const sm = el("small", "", box);
        const dist = hav(center.lat, center.lng, x.p.lat, x.p.lon);
        sm.textContent = edgeText(x.e.angle, dist);
        node.setAttribute("aria-label", `${x.p.name}, 지도 밖 ${sm.textContent}${cb.onPin ? ", 목록에서 보기" : ""}`);
        L.edges.push({ id: x.p.id, el: node, arrow, w: node.offsetWidth, h: node.offsetHeight });
      });
      S.edgeKey = key;
    }
    // 자리: 가장자리 점을 가운데로 하되 이름표가 상자 안에 들게, 서로 겹치면 지도 가운데 쪽으로 한 줄씩 비킨다.
    // 두 줄을 넘게 비켜야 하면 그 이름표는 감춘다(지도 가운데의 핀을 덮지 않게, T-078 5단계: 전체 후보에서 세 줄째가 가운데를 덮었다)
    const placed = [];
    L.edges.forEach((ed) => {
      const x = out.find((o) => o.p.id === ed.id); if (!x) return;
      let ex = Math.min(r.x1 - ed.w / 2, Math.max(r.x0 + ed.w / 2, x.e.x)), ey = Math.min(r.y1 - ed.h / 2, Math.max(r.y0 + ed.h / 2, x.e.y));
      const step = (ey > cy ? -1 : 1) * (ed.h + 2);
      let moved = 0;
      for (let guard = 0; guard < placed.length + 1 && placed.some((q) => Math.abs(q[0] - ex) < (q[2] + ed.w) / 2 && Math.abs(q[1] - ey) < ed.h); guard++) { ey += step; moved += 1; }
      ed.el.hidden = moved > 1;
      if (moved > 1) { ed.box = null; return; }
      placed.push([ex, ey, ed.w]);
      ed.box = { x0: ex - ed.w / 2, y0: ey - ed.h / 2, x1: ex + ed.w / 2, y1: ey + ed.h / 2 };
      ed.el.style.transform = `translate(${Math.round(ex - ed.w / 2)}px,${Math.round(ey - ed.h / 2)}px)`; // 정수 px: 단추 높이가 44px에서 어긋나지 않게(점과 같다)
      ed.arrow.style.transform = `rotate(${((x.e.angle * 180) / Math.PI + 90).toFixed(0)}deg)`;
    });
  }

  /**
   * 펼친 장소의 핀을 지도에 보이는 칸(위 단추 아래 FOCUS_TOP ~ 시트 위 지도 아래 줄 위 FOCUS_FOOT)의 가운데로 옮긴다. 확대 정도는 그대로 둔다.
   * 지도 가운데(상자 가운데)와 보이는 칸 가운데의 차이만큼 핀 아래의 점을 새 가운데로 잡는다. 그 핀이 지금 장면에 없으면 false
   */
  function centerFocus(ms) {
    const L = S.layer, p = S.focus && L ? L.points.find((q) => q.id === S.focus) : null;
    if (!p) return false;
    const { H } = size(), top = Math.max(12, fabCover()), bottom = Math.max(top + 24, H - S.bottom - FOCUS_FOOT);
    S.pendingLayout = true; // 옮긴 뒤(moveend) 이름표를 떠 있는 단추·지도 아래 줄을 피해 다시 놓는다
    map.easeTo({ center: map.unproject([p.xy[0], p.xy[1] + H / 2 - (top + bottom) / 2]), duration: reduced ? 0 : ms, essential: true });
    return true;
  }

  function updateScale() {
    const { W } = size(), r = visRect(0);
    const c = map.unproject([W / 2, (r.y0 + r.y1) / 2]);
    const b = scaleBar(metersPerPixel(c.lat, map.getZoom()), 96);
    if (!b) return;
    scaleText.textContent = b.label; scaleBarEl.style.width = b.px + "px";
  }

  // 핀을 아주 가깝게 겹치지 않게 벌리기(하루 지도). 확대·축소가 끝날 때만 다시 계산한다
  // 여행지 고르기(pick)는 고른 곳의 번호 원(지름 19px)끼리만 21px 넘게 벌린다(시안 B2: 마드리드·톨레도처럼 가까운 곳). 후보 점은 제자리에 둔다
  function respread() {
    const L = S.layer; if (!L || !(L.spread || L.pick)) return;
    const pts = L.pick ? L.points.filter((p) => L.pick.sel.has(p.id)) : L.points;
    pts.forEach((p) => { p.off = [0, 0]; });
    reposition(L);
    const off = L.pick ? spreadPoints(pts.map((p) => p.xy), 21, 12) : spreadPoints(pts.map((p) => p.xy), 30, 10);
    pts.forEach((p, i) => { p.off = off[i]; });
  }

  // ── 지도 이벤트 ──
  const onMove = () => { reposition(S.layer); S.fading.forEach(reposition); updateEdges(false); updateScale(); };
  map.on("move", onMove);
  map.on("movestart", (e) => { if (e && e.originalEvent) S.userMoved = true; });
  map.on("moveend", () => {
    if (S.pendingLayout || S.layoutZoom == null || Math.abs(map.getZoom() - S.layoutZoom) > 0.05) { respread(); relayout(); }
    else updateEdges(true);
  });
  map.on("resize", () => { if (S.scene && !S.userMoved) fit(S.scene, 0); else relayout(); });
  // 누름: 누른 자리에서 가장 가까운 도시(30px 안, 문서 04 10절)나 핀(22px 안)
  const nearest = (pt) => {
    const L = S.layer; if (!L) return null;
    let best = null;
    for (const p of L.points) { if (!p.onClick) continue; const d = Math.hypot(p.xy[0] - pt.x, p.xy[1] + p.hitDy - pt.y); if (d <= p.hit && (!best || d < best.d)) best = { p, d }; }
    return best && best.p;
  };
  map.on("click", (e) => { const p = nearest(e.point); if (p) p.onClick(); });
  map.on("mousemove", (e) => { map.getCanvas().style.cursor = nearest(e.point) || (pickOn() && nearestPick(e.point)) ? "pointer" : ""; });

  // ── 여행지 고르기의 누르기(문서 04 10절: 누른 채 이름 확인 → 떼면 고름, 가장 가까운 점 30px) ──
  // 점 위에서 누르면 바로 이름을 띄운다. 그대로 떼면 고른다(누르고 바로 뗀 것도 같다). 손가락을 바로 움직여 지도가 끌리면 고르지 않는다(지도 끌기).
  // PICK_HOLD_MS 동안 누르고 있으면 지도 끌기를 멈추고 손가락을 따라 가장 가까운 점이 바뀐다(빽빽한 곳에서 잘못 누르기를 줄인다, 시안 B2).
  // 두 번째 손가락이 닿으면(두 손가락 확대·축소) 고르지 않는다. 마우스는 누르지 않고 올려 두기만 해도 이름이 뜬다
  const pickOn = () => !!(S.scene && S.scene.kind === "pick" && S.layer && S.layer.pick && typeof cb.onPick === "function");
  function nearestPick(pt) {
    let best = null, bd = PICK_HIT;
    for (const p of (S.layer && S.layer.points) || []) { const d = Math.hypot(p.xy[0] - pt.x, p.xy[1] - pt.y); if (d <= bd) { bd = d; best = p.id; } }
    return best;
  }
  const G = { id: null, hold: false, panned: false, timer: 0, type: "mouse" };
  const localPt = (e) => { const r = host.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const releaseHold = () => { clearTimeout(G.timer); if (G.hold) { try { map.dragPan.enable(); } catch {} } G.hold = false; };
  const onPickDown = (e) => {
    if (!pickOn() || (e.target && e.target.closest && e.target.closest(".u2m-attr, .u2m-edge"))) return;
    if (G.id != null) { G.panned = true; releaseHold(); setHot(null); return; } // 두 번째 손가락
    if (e.button != null && e.button > 0) return;
    const id = nearestPick(localPt(e)); if (!id) return;
    G.id = e.pointerId; G.panned = false; G.hold = false; G.type = e.pointerType || "mouse";
    setHot(id, G.type);
    G.timer = setTimeout(() => { if (G.id == null || G.panned) return; G.hold = true; try { map.dragPan.disable(); } catch {} }, PICK_HOLD_MS);
  };
  const onPickMove = (e) => {
    if (!pickOn()) return;
    if (G.id === e.pointerId) { if (G.hold) setHot(nearestPick(localPt(e)), G.type); return; }
    if (G.id == null && e.pointerType === "mouse" && !e.buttons) setHot(nearestPick(localPt(e)), "mouse");
  };
  const onPickUp = (e) => {
    if (G.id !== e.pointerId) return;
    const id = S.hot, ok = !G.panned;
    releaseHold(); G.id = null;
    if (e.pointerType !== "mouse") setHot(null);
    if (ok && id && pickOn()) cb.onPick(id);
  };
  const onPickCancel = (e) => { if (G.id !== e.pointerId) return; releaseHold(); G.id = null; setHot(null); };
  const onPickLeave = (e) => { if (G.id == null && e.pointerType === "mouse") setHot(null); };
  host.addEventListener("pointerdown", onPickDown, true);
  host.addEventListener("pointermove", onPickMove, true);
  host.addEventListener("pointerup", onPickUp, true);
  host.addEventListener("pointercancel", onPickCancel, true);
  host.addEventListener("pointerleave", onPickLeave);
  // 누른 뒤 지도가 끌리기 시작하면(누르고 바로 움직임) 지도 끌기로 본다
  const onDragStart = () => { if (G.id != null && !G.hold) { G.panned = true; clearTimeout(G.timer); setHot(null); } };
  map.on("dragstart", onDragStart);
  map.on("zoomstart", (e) => { if (e && e.originalEvent) onDragStart(); });

  const api = {
    map,
    /**
     * 장면을 그린다. 같은 장면(key)이면 아무것도 하지 않는다. pending이면 기다린다(다음 장면을 받으면 그린다).
     * opt.bottom: 이 장면과 함께 바뀌는 시트 높이(px). 주면 그 높이로 한 번에 맞춘다(시트가 바뀐 뒤 다시 날지 않게)
     */
    show(scene, opt = {}) {
      if (opt.bottom != null && Number.isFinite(opt.bottom)) S.bottom = Math.max(0, Math.round(opt.bottom));
      if (scene && scene.pending) return;
      const prev = S.scene;
      if (prev && scene && prev.key === scene.key) return;
      S.hot = null; legend.hidden = !scene || scene.kind !== "pick"; ghostLegend.hidden = !scene || !scene.ghost; scale.hidden = !legend.hidden;
      if (!scene) { dropLayer(S.layer, true); S.layer = null; S.scene = null; note.hidden = true; map.jumpTo(SPAIN); updateScale(); return; }
      const frame = (s) => s && s.kind + "|" + sceneBounds(s).map((p) => p.map((v) => v.toFixed(5)).join(",")).join(";");
      const sameFrame = !!prev && frame(prev) === frame(scene);
      const intro = !played[scene.kind] && !reduced;
      const old = S.layer;
      dropLayer(old, !sameFrame);
      note.hidden = true; S.edgeKey = "";
      const L = newLayer(); S.layer = L; S.scene = scene;
      const hn = scene.hideNames || [], hp = !!scene.hidePlaces;
      if (hn.join("|") !== hideNames.join("|") || hp !== hidePlaces) { hideNames = hn; hidePlaces = hp; applyHide(); }
      if (intro) L.root.classList.add("is-intro");
      if (scene.kind === "overview") buildOverview(L, scene, intro);
      else if (scene.kind === "day") buildDay(L, scene, intro);
      else if (scene.kind === "places") buildPlaces(L, scene, intro);
      else if (scene.kind === "stay") buildStay(L, scene, intro);
      else if (scene.kind === "pick") buildPick(L, scene, intro);
      if (scene.kind !== "pick") S.pickSel = null; // 여행지 고르기를 닫았다 다시 열면 새로 고른 것으로 보지 않는다
      played[scene.kind] = true;
      L.points.forEach((p) => p.el.classList.toggle("is-on", p.id === S.focus));
      L.labels.forEach((l) => l.el.classList.toggle("is-on", l.id === S.focus));
      reposition(L);
      if (sameFrame) { if (L.pick) respread(); relayout(); }
      else {
        // 처음 장면은 바로 맞추고, 다음부터는 날아가 확대·축소한다(0.7초). 이름표는 도착한 뒤(moveend) 놓는다
        fit(scene, prev ? ZOOM_MS : 0);
        if (!prev || reduced) { respread(); relayout(); }
        else setTimeout(() => { if (S.layer === L && S.pendingLayout) { respread(); relayout(); } }, ZOOM_MS + 200); // 카메라가 움직이지 않았을 때
      }
      if (L.pick) flashPick(L); // 번호 원을 벌린 뒤(자리가 정해진 뒤) 튀고 반짝인다
      updateScale();
    },
    /** 펼친 장소 강조: 금빛 고리와 이름표(겹쳐도 보인다). 그 핀을 보이는 칸(위 단추 아래 ~ 시트 위)의 가운데로 옮기고(T-078 4단계), 한 번 반짝인다 */
    setFocus(id) {
      if (S.focus === id) return;
      S.focus = id || null;
      const L = S.layer; if (!L) return;
      L.points.forEach((p) => p.el.classList.toggle("is-on", p.id === S.focus));
      L.labels.forEach((l) => l.el.classList.toggle("is-on", l.id === S.focus));
      relayout();
      const p = S.focus && L.points.find((q) => q.id === S.focus);
      if (!p) return;
      // 장면을 바꾸며 날아가는 중이면(모드를 바꿨다 돌아와 펼친 설명이 되살아날 때, T-078 9단계) 도착한 뒤에 옮긴다. 바로 옮기면 날기가 멈춰 확대가 덜 된다
      const wait = (S.flightEnd || 0) - performance.now();
      if (wait > 0) { const want = S.focus; setTimeout(() => { if (S.focus === want) centerFocus(450); }, wait + 60); } else centerFocus(450);
      sparkle(p.el.querySelector("svg") || p.el);
    },
    /** 시트 높이(px). 지도에 보이는 칸이 바뀐다: 사용자가 지도를 움직이지 않았으면 장면을 다시 맞추고, 움직였으면 보던 가운데를 지킨다 */
    setBottom(px) {
      const v = Math.max(0, Math.round(px || 0));
      if (v === S.bottom) return;
      const d = v - S.bottom; S.bottom = v;
      if (!S.scene) { updateScale(); return; }
      // 펼친 장소가 있으면(시트가 82%까지 올라간다) 장면 전체를 다시 맞추지 않고 그 핀을 새 칸의 가운데로(T-078 4단계)
      if (S.focus && centerFocus(450)) return;
      // 여행지 고르기: 시트를 82%로 올려(더 정하기, 목록에서 찾기) 지도 칸이 아주 좁으면 다시 맞추지 않는다(나라 전체가 점처럼 작아지지 않게). 시트가 내려오면 다시 맞춘다
      if (S.scene.kind === "pick" && !S.userMoved && size().H - v - padding("pick").top - 66 < 150) return;
      // 장면을 바꾸며 날아가는 중이면 남은 시간 안에 새 칸으로 다시 맞춘다(전체 0.7초를 넘기지 않게)
      const left = (S.flightEnd || 0) - performance.now();
      if (!S.userMoved) fit(S.scene, reduced ? 0 : left > 0 ? Math.max(200, left) : 450);
      else { map.panBy([0, d / 2], { duration: reduced ? 0 : 450 }); }
    },
    get fallback() { return fallback; },
    destroy() {
      for (const ev of ["gesturestart", "gesturechange", "gestureend"]) host.removeEventListener(ev, stop);
      host.removeEventListener("touchmove", stopPinch);
      host.removeEventListener("pointerdown", onPickDown, true); host.removeEventListener("pointermove", onPickMove, true);
      host.removeEventListener("pointerup", onPickUp, true); host.removeEventListener("pointercancel", onPickCancel, true); host.removeEventListener("pointerleave", onPickLeave);
      clearTimeout(G.timer);
      try { map.remove(); } catch {}
      host.querySelectorAll(".u2m-layer, .u2m-foot, .u2m-gl").forEach((e) => e.remove());
      delete host.__tripMap;
    },
  };
  // 점검용: 화면 찍기 스크립트가 지도 상태를 읽고 장면을 직접 넘길 때 쓴다(앱 동작에는 쓰지 않는다)
  host.__tripMap = { map, state: S, relayout: () => relayout(), api };
  return api;
}

/**
 * 시트 높이(px). 시트(components.js Sheet)가 그릴 때 정한 높이(시트의 style.height, 움직이는 중이면 도착할 높이)를 먼저 읽고,
 * 없으면 .ui2의 --sh를 읽는다
 */
function sheetPx(root) {
  if (!root) return 0;
  const sh = root.querySelector(".u2-sheet"), h = sh ? parseFloat(sh.style.height) : NaN;
  if (Number.isFinite(h)) return h;
  const v = parseFloat(getComputedStyle(root).getPropertyValue("--sh"));
  return Number.isFinite(v) && /px\s*$/.test(getComputedStyle(root).getPropertyValue("--sh")) ? v : 0;
}

/**
 * 지도 구성 요소. scene이 바뀌면(key) 그린다. focus: 강조할 장소 ID. onPin(id)·onCity(id): 핀·도시를 누를 때. onPick(id): 여행지 고르기 지도에서 도시 점을 누르고 뗄 때(T-078 7단계).
 * 시트 높이(--sh)가 바뀌면 지도에 보이는 칸(아래 여백)을 맞춘다.
 */
export function TripMap({ scene = null, focus = null, onPin = null, onCity = null, onPick = null, label = "지도" }) {
  const host = useRef(null), api = useRef(null), cbs = useRef({});
  cbs.current = { onPin, onCity, onPick };
  useEffect(() => {
    const h = host.current; if (!h) return;
    // 콜백은 그릴 때의 값을 읽는다(있으면 핀·도시를 단추로 그린다)
    api.current = createTripMap(h, { get onPin() { return cbs.current.onPin; }, get onCity() { return cbs.current.onCity; }, get onPick() { return cbs.current.onPick; } });
    const a = api.current; if (!a) return;
    const root = h.closest(".ui2");
    let t = null;
    const sync = () => { clearTimeout(t); t = setTimeout(() => a.setBottom(sheetPx(root)), 60); };
    a.setBottom(sheetPx(root));
    const mo = root && typeof MutationObserver !== "undefined" ? new MutationObserver(sync) : null;
    if (mo) mo.observe(root, { attributes: true, attributeFilter: ["style"] });
    return () => { clearTimeout(t); if (mo) mo.disconnect(); a.destroy(); api.current = null; };
  }, []);
  useEffect(() => { if (api.current) api.current.show(scene, { bottom: sheetPx(host.current && host.current.closest(".ui2")) }); }, [scene ? scene.key + (scene.pending ? "?" : "") : ""]);
  useEffect(() => { if (api.current) api.current.setFocus(focus); }, [focus]);
  return html`<div class="u2-map" ref=${host} role="region" aria-label=${label}></div>`;
}
