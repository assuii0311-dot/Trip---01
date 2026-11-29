// 2판 아이콘(문서 04 2판 0절: 단색 선 아이콘 SVG, 이모지는 쓰지 않는다). 선 색은 currentColor라 글자색을 따른다.
// 모양은 기준 시안 B1·B2(poc/ui_samples)의 SVG를 가져오고, 시안에 없는 것(범주 12개, 비행기·배·버스·지하철 등)은 같은 굵기(1.7)와 끝 모양으로 새로 그렸다.
// 나침반 장미와 반짝임 별은 장식이라 정해진 색(금빛·파랑·크림)을 쓴다(문서 04 6절·8절).
import { h } from "../lib.js";

// 모양 기술: 문자열은 path d, {c:[cx,cy,r]} 원, {r:[x,y,w,h,rx]} 사각형, {e:[cx,cy,rx,ry]} 타원. sw는 그 모양만의 선 굵기
const P = (d, extra = {}) => ({ d, ...extra });
/** 24×24 선 아이콘 */
export const ICONS = {
  // 틀과 이동
  menu: ["M4.5 7h15M4.5 12h15M4.5 17h15"],
  close: ["M6.5 6.5l11 11M17.5 6.5l-11 11"],
  chevDown: ["M6.5 9.5 12 15l5.5-5.5"],
  chevUp: ["M6.5 14.5 12 9l5.5 5.5"],
  chevLeft: ["M14.5 5.5 8 12l6.5 6.5"],
  chevRight: ["M9.5 6 15.5 12l-6 6"],
  plus: ["M12 5.5v13M5.5 12h13"],
  minus: ["M5.5 12h13"],
  check: ["M5.5 12.5l4.2 4.2 8.8-9.4"],
  alert: ["M12 3.8 2.6 20h18.8z", "M12 10v4.6M12 17.3v.2"],
  clock: [{ c: [12, 12, 8.5] }, "M12 7.5V12l3 2"],
  calendar: [{ r: [4, 5.5, 16, 14, 2.5] }, "M4 10h16M8.5 3.5v4M15.5 3.5v4"],
  person: [{ c: [12, 8, 3.5] }, "M5 20.5c0-3.9 3.1-7 7-7s7 3.1 7 7"],
  pin: ["M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z", { c: [12, 10, 2.4] }],
  route: [{ c: [6, 6, 2.2] }, { c: [18, 18, 2.2] }, "M8.2 6H15a3 3 0 0 1 0 6H9a3 3 0 0 0 0 6h6.8"],
  search: [{ c: [11, 11, 6] }, "M15.5 15.5 20 20"],
  flag: ["M6.5 21V3.8", "M6.5 4.5h11l-2.6 3.8 2.6 3.7h-11"],
  undo: ["M9 14 4.5 9.5 9 5", "M4.5 9.5H15a5 5 0 0 1 0 10h-3"],
  redo: ["M19.5 12a7.5 7.5 0 1 1-2.2-5.3", "M19.5 4.5v4h-4"], // 다시 만들기
  more: [P("M5.5 12h.01M12 12h.01M18.5 12h.01", { sw: 2.8 })], // 블록·날짜 머리 메뉴(T-078 3단계)
  lock: [{ r: [5, 10.5, 14, 10, 2.2] }, "M8.5 10.5V7.8a3.5 3.5 0 0 1 7 0v2.7", "M12 14.5v2"], // 잠금
  trash: ["M4.5 7h15M9.5 7V4.8h5V7M6.5 7l1 13h9l1-13", "M10.2 11v5.5M13.8 11v5.5"], // 일정에서 빼기
  // 이동 수단
  walk: [{ c: [13, 4.5, 1.8] }, "M10 21l2.4-6.4L10 12l1.2-4.6 3.4 2.8 2.9.8M11.2 7.4 7.6 9.4 6.6 13M12.4 14.6l3 2.2.9 4.2"],
  train: [{ r: [6, 3, 12, 13, 3.5] }, "M6 10h12M9 16l-2.5 4.5M15 16l2.5 4.5M7.6 19h8.8", P("M9.5 13h.01M14.5 13h.01", { sw: 2.4 })],
  car: ["M5 17H3.5v-4.5L6 7h12l2.5 5.5V17H19M9 17h6M3.5 12.5h17", { c: [7, 17, 2] }, { c: [17, 17, 2] }],
  plane: ["M12 3c.9 0 1.5.8 1.5 2v4.5l7 4v1.8l-7-2v4.2l2.2 1.7V21L12 20l-3.7 1v-1.8l2.2-1.7v-4.2l-7 2v-1.8l7-4V5c0-1.2.6-2 1.5-2z"],
  ship: ["M3.5 15.5h17l-2.4 4.5H5.9z", "M6 15.5V11h12v4.5", "M9 11V7.5h6V11", "M12 7.5V4"],
  bus: [{ r: [5, 3.5, 14, 14, 2.5] }, "M5 8h14M5 12.5h14M7.5 17.5V20M16.5 17.5V20", P("M8.5 15h.01M15.5 15h.01", { sw: 2.4 })],
  metro: ["M3 21h18", "M4.5 21v-8.5a7.5 7.5 0 0 1 15 0V21", { r: [8.5, 10.5, 7, 8, 2] }, "M8.5 14.5h7", P("M10.5 16.5h.01M13.5 16.5h.01", { sw: 2.2 })],
  // 공유·메뉴
  share: [{ c: [18, 5.5, 2.5] }, { c: [6, 12, 2.5] }, { c: [18, 18.5, 2.5] }, "M8.2 10.8l7.6-4.1M8.2 13.2l7.6 4.1"],
  export: ["M12 15V4M7.5 8.5 12 4l4.5 4.5", "M5 13.5V19a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-5.5"],
  link: ["M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2", "M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2"],
  settings: ["M4 7h9M17 7h3M4 17h3M11 17h9", { c: [15, 7, 2] }, { c: [9, 17, 2] }],
  data: [{ e: [12, 6, 7, 2.8] }, "M5 6v12c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8V6M5 12c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8"],
  book: ["M12 6.5C10 5 7 4.6 3.5 5v13c3.5-.4 6.5 0 8.5 1.5 2-1.5 5-1.9 8.5-1.5V5C17 4.6 14 5 12 6.5zM12 6.5v13"], // 출처
  sound: ["M4 9.5h3.5L12 5.5v13l-4.5-4H4z", "M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.7 7.7 0 0 1 0 11"],
  cost: [{ r: [3.5, 6, 17, 12, 2.5] }, "M3.5 10h17M7 14.5h4"],
  download: ["M12 4v11M7.5 10.5 12 15l4.5-4.5", "M5 13.5V19a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-5.5"], // 내려받기(T-078 8단계, export의 반대 방향. 가져오기는 export)
  info: [{ c: [12, 12, 8.5] }, "M12 11v5.5", P("M12 7.8v.01", { sw: 2.4 })], // 앱 정보(T-078 8단계)
  // 범주 12개(data/categories.json.gz의 id와 같다)
  heritage: ["M4 9.5 12 5l8 4.5", "M5 9.5h14M6.5 9.5V17M10 9.5V17M14 9.5V17M17.5 9.5V17M4.5 17h15M3.5 19.5h17"], // 유적·기념물: 기둥과 박공
  religious: ["M12 2.8v4.4M10.2 4.6h3.6", "M6.5 20.5v-9L12 7.5l5.5 4v9", "M10.4 20.5v-3a1.6 1.6 0 0 1 3.2 0v3", "M4.5 20.5h15"], // 종교 건축: 십자가와 아치 문
  museum: [{ r: [4, 5, 16, 13.5, 1.5] }, "M7 15.5l3.5-4 2.6 3 2-2 2 3", { c: [15.5, 9, 1.3] }], // 박물관·미술관: 액자 속 그림
  nature: ["M2.8 19.5 9.5 8.5l3.8 6.2", "M11.4 11.4 14.2 7.5l7 12H2.8"], // 자연·전망: 산
  park: ["M12 3.5a4.6 4.6 0 0 1 4.4 6A3.6 3.6 0 0 1 14 16H10a3.6 3.6 0 0 1-2.4-6.5A4.6 4.6 0 0 1 12 3.5z", "M12 20.5V12.5M12 15.5l2.2-1.8", "M7.5 20.5h9"], // 공원·정원: 나무
  beach: ["M4 11.5a8 7 0 0 1 16 0c-1.3-1-2.7-1-4 0-1.3-1-2.7-1-4 0-1.3-1-2.7-1-4 0-1.3-1-2.7-1-4 0z", "M12 11.5V18", "M3 20.5c1.5 0 1.5-1 3-1s1.5 1 3 1 1.5-1 3-1 1.5 1 3 1 1.5-1 3-1 1.5 1 3 1"], // 해변: 파라솔과 물결
  square: ["M4 14.5h16", "M5.5 14.5c0 2.6 2.9 4.5 6.5 4.5s6.5-1.9 6.5-4.5", "M12 14.5V7", "M12 7c-1.4-2.3-3.7-2.8-5.3-1.8M12 7c1.4-2.3 3.7-2.8 5.3-1.8M12 7V4", "M8 21h8"], // 광장·거리: 분수
  market: ["M5.5 8h13l-1 12.5h-11z", "M9 8V6.5a3 3 0 0 1 6 0V8"], // 시장·쇼핑: 장바구니
  restaurant: ["M7 3.5v5a2 2 0 0 0 4 0v-5M9 3.5v17", "M16.5 20.5v-17c-2 1.2-3 3.6-3 6.5v3h3"], // 식당: 포크와 나이프
  cafe: ["M5 9h11v4.5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z", "M16 10.5h1.3a2.5 2.5 0 0 1 0 5H15.4", "M9 3.5c-.8 1 .8 2 0 3M12.5 3.5c-.8 1 .8 2 0 3", "M4.5 21h12"], // 카페·바: 잔
  lodging: ["M3.5 18.5V6.5M3.5 14.5h17v4", "M20.5 14.5V12a2.5 2.5 0 0 0-2.5-2.5h-7v5", { c: [7, 11.5, 1.8] }], // 숙박: 침대
  activity: ["M4 7.5h16v3a1.8 1.8 0 0 0 0 3.6v3H4v-3a1.8 1.8 0 0 0 0-3.6z", "M14.5 8.2v1.6M14.5 11.4v1.2M14.5 14.2v1.6"], // 체험·공연: 표
};
export const CATEGORY_ICON_IDS = ["heritage", "religious", "museum", "nature", "park", "beach", "square", "market", "restaurant", "cafe", "lodging", "activity"];
/** 이동 수단 이름(엔진 값) → 아이콘 */
export const MODE_ICON = { walk: "walk", train: "train", rail: "train", car: "car", taxi: "car", drive: "car", flight: "plane", plane: "plane", ferry: "ship", ship: "ship", bus: "bus", metro: "metro", subway: "metro", transit: "bus" };

/**
 * 도시 그림(문서 04 8절: 개요의 도시 줄, 단색 선화, 32×32). 소재는 그 도시의 데이터에 있는 장소에서 가져왔다(시안 B1·B2와 같은 그림).
 * 그림이 없는 도시는 공통 그림(도시 점)을 쓴다.
 */
export const CITY_DRAWINGS = {
  // 해: 푸에르타 델 솔(Q427163, '태양의 문')
  sun: [{ c: [16, 16, 5.6] }, "M16 3.5v4M16 24.5v4M3.5 16h4M24.5 16h4M7.2 7.2l2.8 2.8M22 22l2.8 2.8M7.2 24.8 10 22M22 10l2.8-2.8"],
  // 첨탑: 톨레도 대성당(Q1123180)
  spire: ["M12 29V15.2h8V29M9 29h14", "M12.8 15.2v-3.8h6.4v3.8", "M13.7 11.4 16 2.4l2.3 9", "M14.2 8.9h3.6M14.9 6h2.2", "M14.6 22.4v-2.6a1.4 1.4 0 0 1 2.8 0v2.6z"],
  // 아치 줄: 코르도바 메스키타(Q33200)의 두 겹 아치
  arcade: ["M2.5 28.5h27M4 28.5V22M12 28.5V22M20 28.5V22M28 28.5V22M2.8 22h2.4M10.8 22h2.4M18.8 22h2.4M26.8 22h2.4", "M5.25 22A3.9 3.9 0 1 1 10.75 22M13.25 22A3.9 3.9 0 1 1 18.75 22M21.25 22A3.9 3.9 0 1 1 26.75 22", "M4 17.5V11M12 17.5V11M20 17.5V11M28 17.5V11", "M4 11a4 4 0 0 1 8 0a4 4 0 0 1 8 0a4 4 0 0 1 8 0", "M8 7v1.8M5.17 8.17l1.27 1.27M10.83 8.17l-1.27 1.27M16 7v1.8M13.17 8.17l1.27 1.27M18.83 8.17l-1.27 1.27M24 7v1.8M21.17 8.17l1.27 1.27M26.83 8.17l-1.27 1.27"],
  // 탑: 세비야 대성당(Q231606)의 종탑
  tower: ["M11.5 29V14h9v15M9.5 29h13", "M12.6 14v-4.4h6.8V14", "M14 9.6V6.8h4v2.8M16 6.8V4.4", { c: [16, 3.4, 1] }, "M14.6 13.8v-1.6a1.4 1.4 0 0 1 2.8 0v1.6M14.4 18.2v2.6M17.6 18.2v2.6M14.4 23.6v2.6M17.6 23.6v2.6"],
  // 요새: 그라나다 알람브라(Q47476, 궁전과 요새의 복합 단지)의 탑과 총안 성벽
  fort: ["M2.5 28.5h27", "M4 28.5V6.5h3V9h3V6.5h3V28.5M22 28.5V11.5h2.4V14h2.4v-2.5h2.4V28.5", "M13 17.5h1.8V15h2.6v2.5h2.6V15H22", "M8.5 14.5v3.5M25.6 18.5v3"],
  // 공통 그림: 도시 점
  dot: [{ c: [16, 16, 3.2] }, P("M16 7.5a8.5 8.5 0 1 1 0 17a8.5 8.5 0 1 1 0-17", { dash: "2.2 3" })],
};
/** 여행지 ID → 도시 그림. 근거 장소는 data/places_tier1.json.gz에서 확인(2026-11-29): 각 장소의 city가 그 도시다 */
export const CITY_ART = { Q2807: "sun", Q5836: "spire", Q5818: "arcade", Q8717: "tower", Q8810: "fort" };

function shapes(list) {
  return list.map((s, i) => {
    if (typeof s === "string") return h("path", { key: i, d: s });
    if (s.c) return h("circle", { key: i, cx: s.c[0], cy: s.c[1], r: s.c[2] });
    if (s.r) return h("rect", { key: i, x: s.r[0], y: s.r[1], width: s.r[2], height: s.r[3], rx: s.r[4] || 0 });
    if (s.e) return h("ellipse", { key: i, cx: s.e[0], cy: s.e[1], rx: s.e[2], ry: s.e[3] });
    return h("path", { key: i, d: s.d, ...(s.sw ? { "stroke-width": s.sw } : {}), ...(s.dash ? { "stroke-dasharray": s.dash } : {}) });
  });
}

/**
 * 선 아이콘. 글자 옆에 붙는 장식이라 기본은 aria-hidden이다. 아이콘만 있는 단추는 단추에 aria-label을 단다(문서 04 10절).
 * @param {{name: string, size?: number, cls?: string, title?: string}} props
 */
export function Icon({ name, size = 16, cls = "", title }) {
  const list = ICONS[name];
  if (!list) return null;
  return h("svg", { class: "u2-ic" + (cls ? " " + cls : ""), viewBox: "0 0 24 24", width: size, height: size, "aria-hidden": title ? undefined : "true", role: title ? "img" : undefined, "aria-label": title || undefined, focusable: "false" }, shapes(list));
}

/** 도시 그림(32×32 선화). cityId에 그림이 없으면 공통 그림 */
export function CityArt({ cityId, size = 28 }) {
  const key = CITY_ART[cityId] || "dot";
  return h("svg", { class: "u2-art", viewBox: "0 0 32 32", width: size, height: size, "aria-hidden": "true", focusable: "false" }, shapes(CITY_DRAWINGS[key]));
}

/** 반짝임 별(끝이 넷인 작은 별, 시안 B1·B2). 채운 금빛 */
export const SPARK_PATH = "M0-10Q1.8-1.8 10 0Q1.8 1.8 0 10Q-1.8 1.8-10 0Q-1.8-1.8 0-10Z";
export function SparkStar({ size = 12 }) {
  return h("svg", { class: "u2-spark", viewBox: "-10 -10 20 20", width: size, height: size, "aria-hidden": "true", focusable: "false" }, h("path", { d: SPARK_PATH }));
}

/**
 * 나침반 장미(문서 04 6절: 48px, 지도 아래 줄 왼쪽). 금빛 고리 + 파랑·크림 바늘 + 대각선 짧은 금빛 끝(시안 B1).
 * 위쪽이 북쪽이라는 뜻을 글자(북)와 aria-label로 함께 전한다
 */
export function CompassRose({ size = 48 }) {
  const diag = [0, 1, 2, 3].map((i) => h("path", { key: "d" + i, class: "ps", d: "M0 -13 2.6 -2.6 0 0 -2.6 -2.6z", transform: `rotate(${45 + i * 90})` }));
  const main = [0, 1, 2, 3].map((i) => h("g", { key: "m" + i, transform: `rotate(${i * 90})` }, h("path", { class: "pl", d: "M0 -23 -3.6 -3.6 0 0z" }), h("path", { class: "pd", d: "M0 -23 3.6 -3.6 0 0z" })));
  return h("div", { class: "u2-compass", role: "img", "aria-label": "위쪽이 북쪽" },
    h("svg", { viewBox: "-32 -32 64 64", width: size, height: size, "aria-hidden": "true", focusable: "false" },
      h("g", { class: "spin" }, h("circle", { class: "dots", r: 24 }), h("circle", { class: "ring", r: 18.5 }), diag, main, h("circle", { class: "hub", r: 2 })),
      h("text", { y: -27.5 }, "북")));
}
