// 2판 지도의 벡터 타일 색 바꾸기(T-078 2단계, docs/04-design-rules.md 2판 3절·6절). DOM과 네트워크를 모르는 순수 함수다(규칙 11).
// OpenFreeMap liberty 스타일을 읽은 뒤 레이어 종류별로 칠하기 값을 바꿔 하늘·크림 계열의 은은한 지도로 만든다:
// 땅 크림, 물 하늘, 길 옅은 선, 건물 아주 옅게, 글자 보조색, 공원·숲은 크림과 하늘 사이의 옅은 색.
// 무채색과 바탕(하늘·크림) 외의 색은 쓰지 않는다(문서 04 3절). 색이 정해진 그림(스프라이트)을 쓰는 레이어(장소 아이콘, 도로 번호판, 일방통행 화살표)는 감춘다.
// 레이어는 이름이 아니라 종류(type)와 원본 레이어(source-layer)로 가려서, 스타일이 조금 바뀌어도 모든 색이 아래 값 안에 든다. 테스트는 tests/app/ui2_map.test.js

/** 지도 색. 바탕 계열(크림·하늘)과 무채색만 쓴다. 값은 문서 04 3절의 색에서 고르거나 그 사이를 섞은 옅은 값이다(섞은 값은 추정으로 정함, 화면에서 확인) */
export const MAP_COLORS = {
  land: "#F6F1E6",        // 땅: 크림(시트 #FBF7EE보다 조금 짙게 해 시트와 구별된다)
  landSoft: "#F1EBDF",    // 주거지·학교·병원: 크림과 구분 단추 바탕(#F2EAD9) 사이
  sand: "#F2EAD9",        // 모래: 구분 단추 바탕
  green: "#ECEFE8",       // 공원·숲·풀밭·묘지·운동장: 크림과 하늘 사이(크림 #FBF7EE와 하늘 #E3EDF3을 섞은 값)
  ice: "#E8F0F5",         // 얼음·습지: 하늘 옅음
  water: "#D3E2EB",       // 물: 하늘(#E3EDF3)과 격자(#CBDBE5) 사이. 땅(크림) 위에서 보이게 하늘보다 조금 짙게
  waterLine: "#C0D4E0",   // 강·개울 선: 물보다 조금 짙게(가는 선이 보이게)
  waterText: "#5C7385",   // 물 이름 글자: 하늘 계열의 짙은 값(대비 4.5:1 이상, 물 위)
  road: "#FFFFFF",        // 길: 흰 선(크림 위 옅은 선)
  roadCase: "#E7DDC9",    // 길 테두리: 선
  roadCaseMajor: "#DCCFB4", // 큰길 테두리: 진한 선
  rail: "#D8CDB8",        // 철도: 진한 선과 같은 계열
  aeroway: "#EEE7DA",     // 공항 터
  building: "#EEE7DA",    // 건물: 아주 옅게
  buildingLine: "#E2D7C2",
  boundary: "#C9BFAD",    // 나라 경계: 옅은 회갈색
  boundarySoft: "#DCCFB4", // 지역 경계
  text: "#5E646B",        // 글자: 보조색
  halo: "#FBF7EE",        // 글자 테두리: 크림
};

const C = MAP_COLORS;
/** 색이 정해진 그림을 쓰는 레이어(장소 아이콘, 도로 번호판, 공항 아이콘, 일방통행 화살표)는 감춘다(문서 04 3절의 세 계열 규칙) */
const HIDE_SOURCE_LAYERS = new Set(["poi", "aerodrome_label"]);
const MAJOR = /motorway|trunk|primary|secondary|tertiary/;

const hidden = (layer) => ({ ...layer, layout: { ...(layer.layout || {}), visibility: "none" } });
/** 칠하기 값 가운데 바꿀 것만 바꾸고 무늬(pattern)는 뺀다. 무늬 그림에는 원래 색이 들어 있다 */
function paint(layer, values, drop = []) {
  const p = { ...(layer.paint || {}) };
  for (const k of drop) delete p[k];
  return { ...layer, paint: { ...p, ...values } };
}

/**
 * 레이어 하나의 색을 바꾼다. 새 레이어를 돌려주고 입력은 바꾸지 않는다.
 * @param {object} layer MapLibre 스타일 레이어
 */
export function recolorLayer(layer) {
  if (!layer || typeof layer !== "object") return layer;
  const t = layer.type, sl = layer["source-layer"] || "", id = String(layer.id || "");
  const layout = layer.layout || {};
  if (t === "background") return paint(layer, { "background-color": C.land }, ["background-pattern"]);
  if (t === "raster") return paint(layer, { "raster-saturation": -1, "raster-opacity": ["interpolate", ["linear"], ["zoom"], 0, 0.3, 6, 0.06] }); // 지형 음영(작은 축척): 회색으로 아주 옅게
  if (t === "hillshade") return paint(layer, { "hillshade-shadow-color": C.text, "hillshade-highlight-color": C.halo, "hillshade-accent-color": C.text, "hillshade-exaggeration": 0.15 });
  if (HIDE_SOURCE_LAYERS.has(sl)) return hidden(layer);
  if (t === "symbol") {
    // 그림만 있는 기호(일방통행 화살표, 도로 번호판)는 감춘다. 번호판은 그림 위에 글자가 놓여 그림 없이 읽기 어렵다
    if (layout["icon-image"] != null && (layout["text-field"] == null || sl === "transportation_name" && /shield/.test(id))) return hidden(layer);
    const water = sl === "water_name" || sl === "waterway";
    const v = { "text-color": water ? C.waterText : C.text, "text-halo-color": C.halo, "text-halo-width": 1.2, "text-halo-blur": 0.4 };
    if (layout["icon-image"] != null) v["icon-opacity"] = 0; // 마을·도시 이름 옆의 검은 점은 지우고 이름만 둔다
    if (sl === "place" && /country|state/.test(id)) v["text-opacity"] = 0.6; // 나라·지역 이름은 더 옅게(여행 경로 이름표가 앞에 보이게)
    return paint(layer, v);
  }
  if (t === "fill-extrusion") return paint(layer, { "fill-extrusion-color": C.building, "fill-extrusion-opacity": 0.45 }, ["fill-extrusion-pattern"]);
  if (t === "fill") {
    let color = C.landSoft, opacity = 0.7;
    if (sl === "water") { color = C.water; opacity = 1; }
    else if (sl === "park") { color = C.green; opacity = 0.9; }
    else if (sl === "landcover") {
      if (/sand/.test(id)) { color = C.sand; opacity = 0.8; }
      else if (/ice|glacier|wetland/.test(id)) { color = C.ice; opacity = 0.8; }
      else { color = C.green; opacity = 0.7; }
    } else if (sl === "landuse") {
      if (/residential|suburb|neighbourhood/.test(id)) { color = C.landSoft; opacity = ["interpolate", ["linear"], ["zoom"], 9, 0.5, 13, 0.8]; }
      else if (/cemetery|pitch|track|park|grass|wood|stadium|garden/.test(id)) { color = C.green; opacity = 0.8; }
      else { color = C.landSoft; opacity = 0.7; }
    } else if (sl === "building") { color = C.building; opacity = 0.6; }
    else if (sl === "aeroway") { color = C.aeroway; opacity = 0.8; }
    else if (sl === "transportation") { color = C.landSoft; opacity = 0.6; } // 보행자 광장(원래 무늬)
    const v = { "fill-color": color, "fill-opacity": opacity };
    if (sl === "building") v["fill-outline-color"] = C.buildingLine;
    else if ("fill-outline-color" in (layer.paint || {})) v["fill-outline-color"] = color;
    return paint(layer, v, ["fill-pattern"]);
  }
  if (t === "line") {
    if (sl === "waterway") return paint(layer, { "line-color": C.waterLine }, ["line-pattern"]);
    if (sl === "park") return hidden(layer); // 공원 테두리 점선(원래 초록)
    if (sl === "boundary") return paint(layer, { "line-color": /_2$|country|disputed/.test(id) ? C.boundary : C.boundarySoft }, ["line-pattern"]);
    if (sl === "aeroway") return paint(layer, { "line-color": C.roadCase }, ["line-pattern"]);
    if (sl === "transportation") {
      let color = C.road;
      if (/rail/.test(id)) color = C.rail;
      else if (/casing/.test(id)) color = MAJOR.test(id) ? C.roadCaseMajor : C.roadCase;
      const v = { "line-color": color };
      if (/^tunnel/.test(id) && !("line-opacity" in (layer.paint || {}))) v["line-opacity"] = 0.6; // 굴은 더 옅게
      return paint(layer, v, ["line-pattern", "line-gradient"]);
    }
    return paint(layer, { "line-color": C.roadCase }, ["line-pattern", "line-gradient"]);
  }
  if (t === "circle") return paint(layer, { "circle-color": C.roadCase, "circle-stroke-color": C.halo });
  if (t === "heatmap") return hidden(layer);
  return layer;
}

/**
 * 스타일 전체의 색을 바꾼다(MapLibre setStyle의 transformStyle에서 부른다). 레이어 순서와 출처(source)는 그대로다.
 * @param {object} style MapLibre 스타일 문서
 */
export function recolorStyle(style) {
  if (!style || !Array.isArray(style.layers)) return style;
  return { ...style, layers: style.layers.map(recolorLayer) };
}

/** 칠하기 값에서 색 문자열을 모두 모은다(시험용: 바꾼 스타일의 색이 MAP_COLORS 안에 드는지 본다) */
export function paintColors(style) {
  const out = new Set();
  const visit = (v) => { if (typeof v === "string") { if (/^(#|rgb|hsl)/i.test(v)) out.add(v.toUpperCase()); } else if (Array.isArray(v)) v.forEach(visit); };
  for (const l of (style && style.layers) || []) {
    if (l.layout && l.layout.visibility === "none") continue;
    for (const [k, v] of Object.entries(l.paint || {})) if (/color$/.test(k)) visit(v);
  }
  return [...out];
}
