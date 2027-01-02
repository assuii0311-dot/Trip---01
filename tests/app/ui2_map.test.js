// 2판 지도의 순수 함수(T-078 2단계): 벡터 타일 색 바꾸기(mapstyle.js), 경로 모양·이름표 배치·축척·가장자리 이름표·하루 핀·장면(mapmodel.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import { recolorStyle, recolorLayer, paintColors, MAP_COLORS } from "../../app/src/ui2/mapstyle.js";
import { routePlan, curve, bendFor, aroundPoint, onCurve, curveLabelPos, curveSamples, layoutLabels, coveringLabels, spreadPoints, metersPerPixel, scaleBar, dirKo, edgePoint, edgeText, splitNearFar, placesFrame, shortName, needsCheck, dayPins, legTag, overviewScene, dayScene, placesScene, stayScene, ZONE_RADIUS_M } from "../../app/src/ui2/mapmodel.js";

// OpenFreeMap liberty 스타일(2026-11-29 받음)의 레이어 모양을 줄여 옮긴 표본. 색 값은 원본 그대로다
const STYLE = {
  version: 8,
  sources: { openmaptiles: { type: "vector", url: "https://tiles.openfreemap.org/planet" }, ne2_shaded: { type: "raster", tiles: ["https://tiles.openfreemap.org/natural_earth/ne2sr/{z}/{x}/{y}.png"] } },
  layers: [
    { id: "background", type: "background", paint: { "background-color": "#f8f4f0" } },
    { id: "natural_earth", type: "raster", source: "ne2_shaded", paint: { "raster-opacity": 0.6 } },
    { id: "park", type: "fill", source: "openmaptiles", "source-layer": "park", paint: { "fill-color": "#d8e8c8", "fill-opacity": 0.7, "fill-outline-color": "rgba(95, 208, 100, 1)" } },
    { id: "park_outline", type: "line", source: "openmaptiles", "source-layer": "park", paint: { "line-color": "rgba(228, 241, 215, 1)" } },
    { id: "landuse_residential", type: "fill", source: "openmaptiles", "source-layer": "landuse", paint: { "fill-color": ["interpolate", ["linear"], ["zoom"], 9, "hsla(0,3%,85%,0.84)", 12, "hsla(35,57%,88%,0.49)"] } },
    { id: "landcover_wetland", type: "fill", source: "openmaptiles", "source-layer": "landcover", paint: { "fill-pattern": "wetland_bg_11", "fill-opacity": 0.8 } },
    { id: "landcover_sand", type: "fill", source: "openmaptiles", "source-layer": "landcover", paint: { "fill-color": "rgba(247, 239, 195, 1)" } },
    { id: "landuse_hospital", type: "fill", source: "openmaptiles", "source-layer": "landuse", paint: { "fill-color": "#fde" } },
    { id: "waterway_river", type: "line", source: "openmaptiles", "source-layer": "waterway", paint: { "line-color": "#a0c8f0" } },
    { id: "water", type: "fill", source: "openmaptiles", "source-layer": "water", paint: { "fill-color": "rgb(158,189,255)" } },
    { id: "tunnel_motorway", type: "line", source: "openmaptiles", "source-layer": "transportation", paint: { "line-color": "#ffdaa6" } },
    { id: "road_area_pattern", type: "fill", source: "openmaptiles", "source-layer": "transportation", paint: { "fill-pattern": "pedestrian_polygon" } },
    { id: "road_motorway_casing", type: "line", source: "openmaptiles", "source-layer": "transportation", paint: { "line-color": "#e9ac77" } },
    { id: "road_minor_casing", type: "line", source: "openmaptiles", "source-layer": "transportation", paint: { "line-color": "#cfcdca", "line-opacity": 1 } },
    { id: "road_motorway", type: "line", source: "openmaptiles", "source-layer": "transportation", paint: { "line-color": ["interpolate", ["linear"], ["zoom"], 5, "hsl(26,87%,62%)", 6, "#fc8"] } },
    { id: "road_major_rail", type: "line", source: "openmaptiles", "source-layer": "transportation", paint: { "line-color": "#bbb" } },
    { id: "road_one_way_arrow", type: "symbol", source: "openmaptiles", "source-layer": "transportation", layout: { "icon-image": "arrow" }, paint: {} },
    { id: "building", type: "fill", source: "openmaptiles", "source-layer": "building", paint: { "fill-color": "hsl(35,8%,85%)" } },
    { id: "building-3d", type: "fill-extrusion", source: "openmaptiles", "source-layer": "building", paint: { "fill-extrusion-color": "hsl(35,8%,85%)" } },
    { id: "boundary_2", type: "line", source: "openmaptiles", "source-layer": "boundary", paint: { "line-color": "hsl(248,1%,41%)" } },
    { id: "water_name_point_label", type: "symbol", source: "openmaptiles", "source-layer": "water_name", layout: { "text-field": "{name}" }, paint: { "text-color": "#495e91", "text-halo-color": "rgba(255,255,255,0.7)" } },
    { id: "poi_r1", type: "symbol", source: "openmaptiles", "source-layer": "poi", layout: { "icon-image": "{class}", "text-field": "{name}" }, paint: { "text-color": "#666" } },
    { id: "highway-shield-non-us", type: "symbol", source: "openmaptiles", "source-layer": "transportation_name", layout: { "icon-image": "road_{ref_length}", "text-field": "{ref}" }, paint: {} },
    { id: "highway-name-major", type: "symbol", source: "openmaptiles", "source-layer": "transportation_name", layout: { "text-field": "{name}" }, paint: { "text-color": "#666" } },
    { id: "label_city", type: "symbol", source: "openmaptiles", "source-layer": "place", layout: { "icon-image": ["step", ["zoom"], "circle_11_black", 9, ""], "text-field": "{name}" }, paint: { "text-color": "#000", "text-halo-color": "#fff" } },
    { id: "label_country_1", type: "symbol", source: "openmaptiles", "source-layer": "place", layout: { "text-field": "{name}" }, paint: { "text-color": "#000" } },
  ],
};
const byId = (s) => Object.fromEntries(s.layers.map((l) => [l.id, l]));

test("지도 색: 바탕 크림, 물 하늘, 길 흰 선, 건물 옅게, 글자 보조색(문서 04 6절)", () => {
  const before = JSON.stringify(STYLE);
  const r = recolorStyle(STYLE), L = byId(r);
  assert.equal(JSON.stringify(STYLE), before, "입력을 바꾸지 않는다");
  assert.equal(r.layers.length, STYLE.layers.length); assert.deepEqual(r.sources, STYLE.sources);
  assert.equal(L.background.paint["background-color"], MAP_COLORS.land);
  assert.equal(L.water.paint["fill-color"], MAP_COLORS.water);
  assert.equal(L.waterway_river.paint["line-color"], MAP_COLORS.waterLine);
  assert.equal(L.park.paint["fill-color"], MAP_COLORS.green);
  assert.equal(L.landcover_sand.paint["fill-color"], MAP_COLORS.sand);
  assert.equal(L.road_motorway.paint["line-color"], MAP_COLORS.road);
  assert.equal(L.road_motorway_casing.paint["line-color"], MAP_COLORS.roadCaseMajor);
  assert.equal(L.road_minor_casing.paint["line-color"], MAP_COLORS.roadCase);
  assert.equal(L.road_major_rail.paint["line-color"], MAP_COLORS.rail);
  assert.equal(L.tunnel_motorway.paint["line-opacity"], 0.6);
  assert.equal(L.building.paint["fill-color"], MAP_COLORS.building);
  assert.equal(L["building-3d"].paint["fill-extrusion-color"], MAP_COLORS.building);
  assert.equal(L["highway-name-major"].paint["text-color"], MAP_COLORS.text);
  assert.equal(L["highway-name-major"].paint["text-halo-color"], MAP_COLORS.halo);
  assert.equal(L.water_name_point_label.paint["text-color"], MAP_COLORS.waterText);
  assert.equal(L.natural_earth.paint["raster-saturation"], -1);
  // 도시 이름 옆의 검은 점은 지우고 이름은 둔다. 나라 이름은 옅게
  assert.equal(L.label_city.paint["icon-opacity"], 0); assert.notEqual(L.label_city.layout.visibility, "none");
  assert.equal(L.label_country_1.paint["text-opacity"], 0.6);
});

test("지도 색: 색이 든 그림(장소 아이콘, 번호판, 화살표)은 감추고 무늬는 뺀다. 남은 색은 모두 정해진 값", () => {
  const r = recolorStyle(STYLE), L = byId(r);
  for (const id of ["poi_r1", "highway-shield-non-us", "road_one_way_arrow", "park_outline"]) assert.equal(L[id].layout.visibility, "none", id);
  assert.equal(L.landcover_wetland.paint["fill-pattern"], undefined); assert.equal(L.landcover_wetland.paint["fill-color"], MAP_COLORS.ice);
  assert.equal(L.road_area_pattern.paint["fill-pattern"], undefined);
  const allowed = new Set(Object.values(MAP_COLORS).map((c) => c.toUpperCase()));
  const used = paintColors(r);
  assert.ok(used.length >= 10);
  assert.deepEqual(used.filter((c) => !allowed.has(c)), [], "정해진 색 밖의 색이 없다(무채색과 하늘·크림 계열, 문서 04 3절)");
  assert.ok(paintColors(STYLE).some((c) => !allowed.has(c)), "원본에는 다른 색이 있었다");
  // 잘못된 입력은 그대로
  assert.equal(recolorStyle(null), null); assert.equal(recolorLayer(undefined), undefined);
});

// 마드리드 3 · 톨레도 2 · 코르도바 2 · 세비야 2 · 그라나다(마지막 날) 0: 1판으로 만든 여행(2026-11-29)의 날짜 배분
const ROWS = [
  { cityId: "Q2807", nights: 3, count: 3, first: 1, last: 3 }, { cityId: "Q5836", nights: 2, count: 2, first: 4, last: 5 },
  { cityId: "Q5818", nights: 2, count: 2, first: 6, last: 7 }, { cityId: "Q8717", nights: 2, count: 2, first: 8, last: 9 },
  { cityId: "Q8810", nights: 0, count: 1, first: 10, last: 10 },
];
const CITY = { Q2807: { lat: 40.416944, lon: -3.703333 }, Q5836: { lat: 39.866667, lon: -4.033333 }, Q5818: { lat: 37.89, lon: -4.78 }, Q8717: { lat: 37.388611, lon: -5.995 }, Q8810: { lat: 37.175, lon: -3.6 } };

test("경로 모양: 묵는 도시는 마디, 박 수 0인 도시는 앞 마디에서 갈라지는 가지, 마지막 도시는 박 수 0이어도 경로의 끝", () => {
  const a = routePlan(ROWS);
  assert.deepEqual(a.segs.map((s) => [s.from, s.to, s.branch]), [["Q2807", "Q5836", false], ["Q5836", "Q5818", false], ["Q5818", "Q8717", false], ["Q8717", "Q8810", false]]);
  assert.deepEqual(a.stops.map((s) => s.stay), [true, true, true, true, false]);
  // 톨레도가 당일(0박)이면 마드리드에서 갈라지고, 코르도바로는 마드리드에서 간다
  const b = routePlan([{ cityId: "M", nights: 3 }, { cityId: "T", nights: 0 }, { cityId: "C", nights: 1 }, { cityId: "S", nights: 0 }, { cityId: "G", nights: 2 }]);
  assert.deepEqual(b.segs.map((s) => [s.from, s.to, s.branch]), [["M", "T", true], ["M", "C", false], ["C", "S", true], ["C", "G", false]]);
  assert.deepEqual(b.stops.map((s) => s.branch), [false, true, false, true, false]);
  // 첫 도시는 박 수와 상관없이 첫 마디
  assert.deepEqual(routePlan([{ cityId: "A", nights: 0 }, { cityId: "B", nights: 2 }]).segs.map((s) => [s.from, s.to, s.branch]), [["A", "B", false]]);
  // 당일치기(D-131): 본거지가 적힌 줄은 어디에 있든 본거지에서 갈라지는 가지다. 마지막 도시여도 경로의 끝이 아니다
  const c = routePlan([{ cityId: "M", nights: 4 }, { cityId: "S", nights: 0, base: "M" }, { cityId: "T", nights: 0, base: "M" }]);
  assert.deepEqual(c.segs.map((s) => [s.from, s.to, s.branch]), [["M", "S", true], ["M", "T", true]]); assert.deepEqual(c.stops.map((s) => s.branch), [false, true, true]);
  const d = routePlan([{ cityId: "T", nights: 0, base: "M" }, { cityId: "M", nights: 2 }, { cityId: "V", nights: 2 }, { cityId: "C", nights: 0, base: "V" }]);
  assert.deepEqual(d.segs.map((s) => [s.from, s.to, s.branch]), [["M", "T", true], ["M", "V", false], ["V", "C", true]]); // 맨 앞의 당일치기도 뒤의 본거지에서 갈라진다
  assert.deepEqual(routePlan([{ cityId: "A", nights: 1 }, { cityId: "B", nights: 0, base: "X" }]).segs.map((s) => [s.from, s.to, s.branch]), [["A", "B", false]]); // 본거지가 여행에 없으면 전과 같다
  assert.deepEqual(routePlan([]), { stops: [], segs: [] });
  assert.deepEqual(routePlan([{ cityId: "A", nights: 2 }]).segs, []);
});

test("곡선과 굽힘: 끝점을 지나고, 당일 가지는 다음 경로의 반대쪽으로 굽는다", () => {
  const cv = curve([0, 0], [100, 0], 0.2);
  assert.deepEqual(cv.at(0), [0, 0]); assert.deepEqual(cv.at(1), [100, 0]);
  assert.ok(Math.abs(cv.at(0.5)[1] - 10) < 1e-9, "가운데는 굽힘의 반만큼 비켜 있다"); // 2차 베지어의 가운데 = 조절점 거리의 반
  assert.match(cv.d, /^M0 0Q50 20 100 0$/);
  assert.equal(bendFor([0, 0], [100, 0], { k: 0 }), 0.1); assert.equal(bendFor([0, 0], [100, 0], { k: 1 }), -0.1);
  // 법선(0, 1) 쪽(아래)에 다음 도착점이 있으면 위로(음수) 굽힌다
  assert.equal(bendFor([0, 0], [100, 0], { branch: true, away: [50, 80] }), -0.3);
  assert.equal(bendFor([0, 0], [100, 0], { branch: true, away: [50, -80] }), 0.3);
  assert.equal(curveSamples(cv, 4).length, 4);
});

test("이름표 후보: 점 둘레 8자리(오른쪽 먼저), 곡선 위·옆 자리", () => {
  const c = aroundPoint(100, 100, 40, 20, { gap: 10 });
  assert.equal(c.length, 8); assert.deepEqual([c[0].x, c[0].y, c[0].side], [110, 90, "r"]); assert.deepEqual([c[1].x, c[1].side], [50, "l"]);
  assert.ok(c.every((k, i) => i === 0 || k.pen >= c[i - 1].pen));
  const cv = curve([0, 100], [200, 100], 0);
  const oc = onCurve(cv, 60, 20);
  assert.deepEqual([oc[0].x, oc[0].y], [70, 90], "가운데가 첫 후보");
  for (const k of oc) assert.deepEqual(curveLabelPos(cv, k, 60, 20), [k.x, k.y]);
  assert.ok(oc.some((k) => k.ox > 0) && oc.some((k) => k.ox < 0), "곡선 가운데의 옆 자리도 있다");
});

const ov = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
test("이름표 배치: 서로 겹치지 않고 장애물·상자 밖을 피한다. 자리가 없으면 optional은 감춘다", () => {
  // 가까운 두 점(20px)의 이름표가 같은 자리를 다투면 다른 쪽으로 간다
  const items = [{ x: 100, y: 100 }, { x: 100, y: 112 }].map((p, i) => ({ id: "p" + i, w: 60, h: 16, cands: aroundPoint(p.x, p.y, 60, 16, { gap: 14 }) }));
  const r = layoutLabels(items, { bounds: { x0: 0, y0: 0, x1: 400, y1: 300 } });
  assert.equal(ov({ ...r[0], w: 60, h: 16 }, { ...r[1], w: 60, h: 16 }), 0);
  assert.ok(r.every((x) => !x.hidden));
  // 오른쪽에 장애물(떠 있는 단추)이 있으면 왼쪽으로
  const one = [{ id: "a", w: 60, h: 16, cands: aroundPoint(200, 100, 60, 16, { gap: 10 }) }];
  const r2 = layoutLabels(one, { obstacles: [{ x0: 205, y0: 80, x1: 300, y1: 120, w: 8 }] });
  assert.equal(r2[0].cand.side, "l");
  // 상자 오른쪽 끝의 점은 왼쪽으로
  const r3 = layoutLabels([{ id: "b", w: 60, h: 16, cands: aroundPoint(380, 100, 60, 16) }], { bounds: { x0: 0, y0: 0, x1: 390, y1: 300 } });
  assert.ok(r3[0].x + 60 <= 390);
  // 둘레가 모두 막히면 optional 이름표는 감추고(번호만), 꼭 보일 이름표는 그래도 놓는다
  const wall = [{ x0: 0, y0: 0, x1: 400, y1: 300, w: 8 }];
  const r4 = layoutLabels([{ id: "o", optional: true, w: 60, h: 16, cands: aroundPoint(200, 150, 60, 16) }, { id: "m", w: 60, h: 16, cands: aroundPoint(100, 150, 60, 16) }], { obstacles: wall });
  assert.equal(r4[0].hidden, true); assert.equal(r4[1].hidden, false);
  // 자기 점(owner)은 장애물이 아니다
  const r5 = layoutLabels([{ id: "o", optional: true, w: 10, h: 10, cands: [{ x: 0, y: 0, pen: 0 }] }], { obstacles: [{ x0: 0, y0: 0, x1: 10, y1: 10, owner: "o" }] });
  assert.equal(r5[0].hidden, false);
  assert.deepEqual(layoutLabels([]), []);
});

test("가까운 핀 벌리기: 간격을 맞추되 maxShift를 넘지 않는다", () => {
  const off = spreadPoints([[100, 100], [104, 100], [300, 300]], 28, 10);
  assert.equal(off.length, 3); assert.deepEqual(off[2], [0, 0], "먼 점은 그대로");
  for (const o of off) assert.ok(Math.hypot(o[0], o[1]) <= 10 + 1e-9);
  const a = [100 + off[0][0], 100 + off[0][1]], b = [104 + off[1][0], 100 + off[1][1]];
  assert.ok(Math.hypot(b[0] - a[0], b[1] - a[1]) >= 23.9, "각각 10px까지 벌어진다");
  assert.deepEqual(spreadPoints([]), []);
});

test("축척: 지도 한 px의 거리와 깔끔한 막대 길이(문서 04 9절 표기)", () => {
  assert.ok(Math.abs(metersPerPixel(0, 0) - 78271.517) < 0.01);
  assert.ok(Math.abs(metersPerPixel(60, 1) - 78271.517 / 4) < 0.01);
  assert.deepEqual(scaleBar(10), { m: 500, px: 50, label: "500m" });
  assert.deepEqual(scaleBar(2000, 100), { m: 200000, px: 100, label: "200km" });
  assert.equal(scaleBar(1).label, "50m"); assert.equal(scaleBar(0), null);
});

test("지도 밖 장소: 가장자리 자리, 8방위, 직선거리 글", () => {
  const rect = { x0: 0, y0: 0, x1: 200, y1: 100 };
  assert.equal(edgePoint({ x: 50, y: 50 }, rect), null);
  const up = edgePoint({ x: 100, y: -300 }, rect);
  assert.deepEqual([up.x, up.y], [100, 0]); assert.equal(dirKo(up.angle), "북");
  const right = edgePoint({ x: 600, y: 50 }, rect); assert.deepEqual([right.x, right.y], [200, 50]); assert.equal(dirKo(right.angle), "동");
  assert.equal(dirKo(Math.atan2(1, -1)), "남서"); assert.equal(dirKo(Math.atan2(-1, 1)), "북동");
  assert.equal(edgeText(up.angle, 4120), "북쪽 직선 4.1km"); assert.equal(edgeText(right.angle, 850), "동쪽 직선 850m");
  // 가운데(중앙값)에서 2.5km 밖은 먼 곳: 마드리드 중심 장소 넷 + 베르나베우(북쪽 약 4km)
  const pts = [{ id: "sol", lat: 40.4169, lon: -3.7035 }, { id: "mayor", lat: 40.4155, lon: -3.7074 }, { id: "prado", lat: 40.4138, lon: -3.6921 }, { id: "palacio", lat: 40.4179, lon: -3.7143 }, { id: "bernabeu", lat: 40.4531, lon: -3.6883 }];
  const s = splitNearFar(pts, 2500);
  assert.deepEqual(s.far.map((p) => p.id), ["bernabeu"]); assert.equal(s.near.length, 4);
  assert.deepEqual(splitNearFar([]), { center: null, near: [], far: [] });
});

test("하루 핀: 일정 순서의 번호(식사는 세지 않음), 확인 필요, 괄호 속 다른 이름 빼기", () => {
  assert.equal(shortName("국립 소피아 왕비 예술센터(레이나 소피아 국립미술센터)"), "국립 소피아 왕비 예술센터");
  assert.equal(shortName("(괄호만)"), "(괄호만)"); assert.equal(shortName(" 프라도 미술관 "), "프라도 미술관");
  assert.equal(needsCheck({ flag: "no_hours" }, { ver: true }), false); assert.equal(needsCheck({ flag: "closed_or_short" }, { ver: true }), true); assert.equal(needsCheck({ flag: "no_hours", lateMin: 5 }, { ver: true }), true); // 영업시간 정보가 없는 것만으로는 확인 필요가 아니다(D-113)
  assert.equal(needsCheck({ flag: null }, { ver: false }), true); assert.equal(needsCheck({ flag: null }, {}), false);
  assert.equal(needsCheck({ flag: null }, { ver: true, norec: { kind: "closed" } }), true); // 추천 제외 표의 장소(D-090)
  // 1판으로 만든 여행의 3일차(마드리드) 일정 모양
  const day = { items: [{ kind: "place", id: "Q1140634", flag: "no_hours" }, { kind: "meal", meal: "lunch" }, { kind: "place", id: "Q460889", flag: null }, { kind: "place", id: "user:x", flag: null }, { kind: "place", id: "Q171517", flag: "closed_or_short" }] };
  const P = { Q1140634: { n: { ko: "푸에르타 데 알칼라" }, lat: 40.42, lon: -3.6887 }, Q460889: { n: { ko: "국립 소피아 왕비 예술센터(레이나 소피아 국립미술센터)" }, lat: 40.408, lon: -3.6946 }, Q171517: { n: { local: "Palacio Real de Madrid" }, lat: 40.418, lon: -3.7143, ver: true } };
  const pins = dayPins(day, (id) => P[id]);
  assert.deepEqual(pins.map((p) => [p.n, p.id, p.missing || false]), [[1, "Q1140634", false], [2, "Q460889", false], [3, "user:x", true], [4, "Q171517", false]]);
  assert.deepEqual(pins.filter((p) => !p.missing).map((p) => [p.name, p.check]), [["푸에르타 데 알칼라", false], ["국립 소피아 왕비 예술센터", false], ["Palacio Real de Madrid", true]]);
  assert.deepEqual(dayPins(null, () => null), []);
  const sc = dayScene({ n: 3, city: { id: "Q2807", name: "마드리드", lat: 40.4, lon: -3.7 }, itineraryDay: day, getPlace: (id) => P[id], hideNames: ["Madrid"] });
  assert.equal(sc.kind, "day"); assert.equal(sc.pins.length, 3); assert.equal(sc.missing, 1); assert.deepEqual(sc.hideNames, ["Madrid"]);
  const empty = dayScene({ n: 4, city: { id: "Q5836" }, itineraryDay: null });
  assert.equal(empty.pins.length, 0); assert.notEqual(empty.key, sc.key);
});

test("개요 장면: 도시 점·박 수·이동 값(계산/추정). 이동 자료를 읽는 중이면 기다린다", () => {
  const legs = { "Q2807>Q5836": { mode: "car", min: 64, confidence: "estimate" }, "Q5836>Q5818": { mode: "flight", min: 140, confidence: "estimate" }, "Q5818>Q8717": { mode: "train", min: 52, confidence: "computed" }, "Q8717>Q8810": { mode: "train", min: 157, confidence: "computed" } };
  const args = { rows: ROWS, cityOf: (id) => CITY[id], nameOf: (id) => ({ Q2807: "마드리드" }[id] || id), localOf: (id) => (id === "Q2807" ? "Madrid" : ""), namesOf: (id) => (id === "Q2807" ? ["Madrid"] : []) };
  const loading = overviewScene({ ...args, legOf: () => undefined });
  assert.equal(loading.pending, true);
  const s = overviewScene({ ...args, legOf: (a, b) => legs[`${a}>${b}`] });
  assert.equal(s.pending, false); assert.equal(s.kind, "overview");
  assert.deepEqual(s.cities.map((c) => [c.id, c.stay, c.meta]), [["Q2807", true, "1–3일 · 3박"], ["Q5836", true, "4–5일 · 2박"], ["Q5818", true, "6–7일 · 2박"], ["Q8717", true, "8–9일 · 2박"], ["Q8810", false, "10일 · 당일"]]);
  assert.deepEqual(s.segs.map((g) => legTag(g.leg)), ["추정", "추정", "계산", "계산"]);
  assert.deepEqual(s.hideNames, ["Madrid"]);
  assert.notEqual(s.key, loading.key);
  // 계산할 수 없는 구간(null)은 이름표 없이 선만
  const none = overviewScene({ ...args, legOf: () => null });
  assert.equal(none.pending, false); assert.ok(none.segs.every((g) => g.leg === null));
  // 좌표를 모르는 도시는 빼고, 그 도시로 가는 구간도 뺀다
  const miss = overviewScene({ ...args, cityOf: (id) => (id === "Q5818" ? null : CITY[id]), legOf: () => null });
  assert.equal(miss.cities.length, 4); assert.ok(miss.segs.every((g) => g.from !== "Q5818" && g.to !== "Q5818"));
  assert.equal(legTag(null), "추정");
});

test("개요 장면: 숙박 모드의 대안 경로에 지금 경로를 옅게 겹친다(T-078 9단계)", () => {
  const args = { cityOf: (id) => CITY[id], legOf: () => null };
  // 대안: 그라나다와 세비야의 순서를 바꾼 안. 지금 경로(ROWS)를 ghost로 붙인다
  const alt = [ROWS[0], ROWS[1], ROWS[2], { ...ROWS[4], nights: 2 }, { ...ROWS[3], nights: 0 }];
  const s = overviewScene({ ...args, rows: alt, ghostRows: ROWS });
  assert.deepEqual(s.ghost.segs.map((g) => `${g.from}>${g.to}`), ROWS.slice(1).map((r, i) => `${ROWS[i].cityId}>${r.cityId}`));
  assert.deepEqual(s.ghost.cities.map((c) => c.id), ROWS.map((r) => r.cityId));
  assert.ok(s.ghost.cities.every((c) => Number.isFinite(c.lat) && Number.isFinite(c.lon)));
  // 열쇠가 바뀐다(지도가 다시 그린다). 겹침 없는 대안 장면과 다르다
  assert.notEqual(s.key, overviewScene({ ...args, rows: alt }).key);
  assert.equal(overviewScene({ ...args, rows: alt }).ghost, undefined);
  // 지금 경로와 같은 안(기본안이 지금과 같을 때)은 겹치지 않는다
  assert.equal(overviewScene({ ...args, rows: ROWS, ghostRows: ROWS }).ghost, undefined);
  // 좌표를 모르는 도시는 겹침에서도 뺀다
  const miss = overviewScene({ ...args, rows: alt, ghostRows: ROWS, cityOf: (id) => (id === "Q5818" ? null : CITY[id]) });
  assert.ok(miss.ghost.segs.every((g) => g.from !== "Q5818" && g.to !== "Q5818"));
});

test("장소·숙박 장면(다음 단계에서 연결): 좌표 없는 것은 빼고, 구역 반지름 기본값", () => {
  const p = placesScene({ city: { id: "Q2807" }, pins: [{ id: "a", name: "프라도 미술관(국립 프라도 미술관)", lat: 40.41, lon: -3.69, picked: true }, { id: "b", name: "x", lat: NaN, lon: 1 }] });
  assert.equal(p.kind, "places"); assert.deepEqual(p.pins.map((x) => [x.id, x.name]), [["a", "프라도 미술관"]]);
  // 범주 칩에 들지 않는 핀은 dim(T-078 5단계). 고름·흐림이 바뀌면 장면 열쇠가 바뀐다(지도가 다시 그린다)
  const pin = { id: "a", name: "프라도 미술관", lat: 40.41, lon: -3.69 };
  const k0 = placesScene({ city: { id: "Q2807" }, pins: [pin] }), k1 = placesScene({ city: { id: "Q2807" }, pins: [{ ...pin, dim: true }] }), k2 = placesScene({ city: { id: "Q2807" }, pins: [{ ...pin, picked: true }] });
  assert.equal(k0.pins[0].dim, false); assert.equal(k1.pins[0].dim, true);
  assert.equal(new Set([k0.key, k1.key, k2.key]).size, 3);
  const s = stayScene({ city: { id: "Q2807" }, zones: [{ id: "n7188805010", name: "Sol", lat: 40.417256, lon: -3.704452 }, { id: "z", lat: null, lon: 1 }], dots: [{ id: "a", name: "솔", lat: 40.4169, lon: -3.7035 }] });
  assert.equal(s.kind, "stay"); assert.equal(s.zones.length, 1); assert.equal(s.zones[0].radius, ZONE_RADIUS_M); assert.equal(s.dots.length, 1);
  assert.notEqual(s.key, stayScene({ city: { id: "Q2807" }, zones: [] }).key);
  // T-078 8단계: 추천 구역 여러 곳과 고른 구역. 고른 구역이 바뀌면 열쇠가 바뀐다(다시 그린다)
  const Z = [{ id: "a", lat: 40.41, lon: -3.70 }, { id: "b", lat: 40.42, lon: -3.69 }];
  const s1 = stayScene({ city: { id: "Q2807" }, zones: Z }), s2 = stayScene({ city: { id: "Q2807" }, zones: [Z[0], { ...Z[1], chosen: true }] });
  assert.deepEqual(s1.zones.map((z) => z.chosen), [false, false]); assert.deepEqual(s2.zones.map((z) => z.chosen), [false, true]);
  assert.notEqual(s1.key, s2.key);
});

test("장소 모드 지도가 맞출 점: 가운데 2.5km 안이 절반 이상이면 그 점들, 아니면 모두(T-078 5단계: 섬)", () => {
  const near = [{ lat: 40.4138, lon: -3.6922 }, { lat: 40.4167, lon: -3.7036 }, { lat: 40.4181, lon: -3.7144 }];
  const far = { lat: 40.453, lon: -3.6883 }; // 베르나베우: 가운데(중앙값)에서 약 4km
  assert.deepEqual(placesFrame([...near, far]), near);
  // 섬처럼 흩어진 점(그란카나리아섬 범위 안에서 꾸민 좌표): 가운데 가까운 점이 절반이 안 되면 모두에 맞춘다
  const isle = [{ lat: 27.76, lon: -15.57 }, { lat: 27.96, lon: -15.57 }, { lat: 28.1, lon: -15.42 }, { lat: 27.99, lon: -15.64 }, { lat: 27.84, lon: -15.44 }];
  assert.deepEqual(placesFrame(isle), isle);
  assert.deepEqual(placesFrame([]), []);
});

test("덮는 이름표 찾기: 도시 이름을 덮거나 앞선 딱지와 많이 겹치는 이동 시간 딱지(T-119)", () => {
  const box = (x, y, w = 100, h = 26) => ({ x0: x, y0: y, x1: x + w, y1: y + h });
  const names = [box(0, 0, 80, 20)];
  // 이름표와 10% 넘게 겹치면 감춘다(작은 쪽 넓이 기준: 이름표 80×20 = 1600의 10% = 160)
  assert.deepEqual([...coveringLabels(names, [{ id: "a", ...box(70, 0) }])], ["a"]); // 10×20 = 200 겹침
  assert.deepEqual([...coveringLabels(names, [{ id: "a", ...box(75, 0) }])], []); // 5×20 = 100 겹침: 모서리가 닿는 정도는 둔다
  assert.deepEqual([...coveringLabels(names, [{ id: "a", ...box(200, 200) }])], []);
  // 딱지끼리는 25% 넘게 겹칠 때 뒤의 것을 감춘다. 감춘 딱지는 다음 딱지를 가리지 않는다
  const legs = [{ id: "a", ...box(200, 100) }, { id: "b", ...box(240, 100) }, { id: "c", ...box(330, 100) }];
  assert.deepEqual([...coveringLabels([], legs)], ["b"]); // b는 a와 60% 겹침, c는 a와 떨어져 있고 감춘 b와의 겹침은 세지 않는다
  assert.deepEqual([...coveringLabels([], [legs[0], { id: "b", ...box(280, 100) }])], []); // 20% 겹침은 둘 다 둔다
  assert.deepEqual([...coveringLabels()], []);
});

// --- 들렀다 가기(D-163, T-163) ---
test("routePlan의 들렀다 가는 곳(D-163): 박 수가 0이어도 가지가 아니라 경로의 마디다", () => {
  const rows = [{ cityId: "L", nights: 2 }, { cityId: "N", nights: 0, onward: "G", from: "L" }, { cityId: "G", nights: 2 }];
  const a = routePlan(rows);
  assert.deepEqual(a.stops.map((s) => [s.cityId, s.stay, s.branch]), [["L", true, false], ["N", false, false], ["G", true, false]]);
  assert.deepEqual(a.segs.map((s) => [s.from, s.to, s.branch]), [["L", "N", false], ["N", "G", false]]);
  // 같은 줄에 onward가 없으면 전처럼 앞 숙박지의 가지다(0박인 가운데 도시)
  assert.deepEqual(routePlan(rows.map(({ onward: _o, from: _f, ...r }) => r)).segs.map((s) => [s.from, s.to, s.branch]), [["L", "N", true], ["L", "G", false]]);
  // 돌아오는 당일치기와 함께
  const b = routePlan([{ cityId: "L", nights: 3 }, { cityId: "R", nights: 0, base: "L" }, { cityId: "N", nights: 0, onward: "G" }, { cityId: "G", nights: 2 }]);
  assert.deepEqual(b.segs.map((s) => [s.from, s.to, s.branch]), [["L", "R", true], ["L", "N", false], ["N", "G", false]]);
});
