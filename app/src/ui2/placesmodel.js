// 2판 장소 모드에 보일 값을 만드는 순수 함수(T-078 5단계). docs/03-screen-flow.md 2판 "장소 모드"·4.2·4.4, docs/04-design-rules.md 2판 5절(장소 줄, 범주 칩)·6절(장소 모드 지도).
// 1판에서 복사(T-078): screens/s3_explore.js의 추천 두 묶음 나누기(대표 명소·취향 추천), 전체 후보의 거르기·정렬·표시 수(상위 300), 카드의 표시(해외 대표 명소, 범주, 영업시간, 검증),
// screens/s4_arrange.js의 직접 추가 입력 확인. 2판에서 바뀐 것: 묶음 이름은 "인기"와 "취향: 범주 이름", 점수·순위·데이터 통계(1등급·2등급 수)는 보이지 않고 근거를 말로 보인다(문서 03 4.4).
// 범주 칩은 하나만 고른다(1판은 여럿). DOM과 네트워크를 모른다(규칙 11). 테스트는 tests/app/ui2_places.test.js
import { placeLine, isForeignLandmark, filterPlaces, norecShort, hav } from "../data/places.js";
import { inDest } from "../data/dest.js";
import { placeTitle, placeLocal } from "./daymodel.js";
import { dayRangeText } from "./model.js";

/** 전체 후보의 표시 수: 알려진 순 앞 300곳(1판 S3와 같다) */
export const ALL_LIMIT = 300;
/** 지도에 놓는 후보 핀 수(고른 곳은 따로 모두 놓는다). 추정: 폰 지도에서 핀·이름표가 읽히고 그리기가 늦지 않은 정도. 기기에서 확인 필요 */
export const PIN_LIMIT = 40;
/** 추천 기준(D-049: 인기 묶음의 몫 3/4, 절반, 1/4). 1판 S3의 구분 단추와 같은 값과 이름 */
export const BALANCE_LABEL = [["landmark", "대표 명소 중심"], ["balance", "균형"], ["other", "취향 중심"]];

/** 시트 머리말(문서 04 5절): 그 도시의 날짜 범위가 있으면 "1–3일째 이야기 · 가 볼 곳", 없으면 "가 볼 곳". row: model.cityRows의 한 줄 */
export function placesEyebrow(row) {
  const r = row && row.count ? dayRangeText(row.first, row.last) : "";
  return r ? `${r}째 이야기 · 가 볼 곳` : "가 볼 곳";
}

/**
 * 도시 소개 한 줄(도시 고르기 목록): 앱의 한국어 여행지 소개(E5, c.ko.summary)의 첫 문장. 소개가 없으면 빈 문자열(영문 원문은 쓰지 않는다).
 * 문장 끝은 마침표·물음표·느낌표 뒤의 빈칸이나 글 끝이다(소수점 "3.5"에서는 자르지 않는다)
 */
export function cityIntro(c) {
  if (c && c.charm && c.charm.title) return c.charm.title; // 매력 한 줄(E5 4절 16항, D-154)이 있으면 먼저
  const s = c && c.ko && typeof c.ko.summary === "string" ? c.ko.summary.replace(/\s+/g, " ").trim() : "";
  if (!s) return "";
  const m = s.match(/^.*?[.!?](?=\s|$)/);
  return (m ? m[0] : s).trim();
}

/** 범주 칩을 고르지 않았거나(null) 장소가 그 범주에 들면 참(1판 filterPlaces의 범주 조건과 같다: 범주가 여럿인 장소는 그중 하나만 맞아도 든다) */
export const matchesCat = (p, cat) => !cat || ((p && p.cat) || []).includes(cat);

/**
 * 범주 칩(문서 04 5절: 단색 선 아이콘 + 범주 이름 + 수). places: 칩으로 거르기 전의 목록. categories: 앱 데이터의 범주({id, ko, desc}).
 * 앱 데이터의 범주 순서대로, 목록에 없는 범주(수 0)는 빼되 고른 범주는 남긴다. 돌려주는 값: [{id, ko, n, desc}]
 */
export function categoryChips(places = [], categories = [], selected = null) {
  const n = Object.fromEntries((categories || []).map((c) => [c.id, 0]));
  for (const p of places) for (const c of new Set((p && p.cat) || [])) if (c in n) n[c] += 1;
  return (categories || []).filter((c) => n[c.id] > 0 || c.id === selected).map((c) => ({ id: c.id, ko: c.ko, n: n[c.id], desc: c.desc || "" }));
}

/** 확인 필요 이유(문서 03 4절, D-021 ①⑤: 모든 모드에서 같은 표시). 1판 S3 카드의 "⚠ 영업시간"·"◌ 검증 안 됨"과 같은 조건 */
export function rowChecks(p) {
  if (!p) return [];
  const out = [];
  if (!(typeof p.hrs === "string" && p.hrs.trim())) out.push("영업시간 정보 없음");
  if (p.ver === false) out.push("검증되지 않은 장소");
  return out;
}
/**
 * 장소 모드 목록 줄의 확인 필요(D-078 E7): rowChecks에서 "영업시간 정보 없음"을 뺀다. 마드리드 1등급의 약 85%에 붙어 목록 줄이 모두 흙빛이 되므로
 * 영업시간은 펼친 설명(placemodel.hoursView)과 하루 타임라인(daymodel.checkReasons)에서만 알린다. 검증되지 않은 장소는 줄에도 보인다.
 * 추천 제외 표의 장소(D-090)는 짧은 말("일반 관람 불가")을 맨 앞에 둔다. 자동 추천에는 없고 전체 후보와 고른 곳에만 나온다
 */
export function listChecks(p) {
  return [...(norecShort(p) ? [norecShort(p)] : []), ...rowChecks(p).filter((x) => x !== "영업시간 정보 없음")];
}

const catNames = (ids, categories) => ids.map((id) => ((categories || []).find((c) => c.id === id) || {}).ko || id);

/**
 * 추천 두 묶음(문서 03 4.4, D-049). recs: E2 recommendForDestination의 결과(대표 명소 묶음이 앞, 취향 추천이 뒤).
 * 1판의 "대표 명소"(bundle top, 취향이 모자라 인기순으로 채운 곳 포함)는 "인기", "취향 추천"(bundle taste)은 "취향: 범주 이름"이다.
 * 줄마다 근거를 말로 둔다: 인기 줄은 "인기"(고른 취향에도 들면 "취향: 범주", 유산 지정이면 "유산 지정"), 취향 줄은 "취향: 범주"(와 "유산 지정"). 점수는 넘기지 않는다.
 * tasteTitle: 취향 묶음 머리("취향: 유적·기념물, 박물관·미술관"). 고른 취향 가운데 취향 줄에 든 범주만, 앱 데이터의 범주 순서대로
 */
export function recGroups(recs = [], { tastes = [], categories = [] } = {}) {
  const sel = new Set(tastes || []);
  const tasteOf = (p) => catNames(((p && p.cat) || []).filter((c) => sel.has(c)), categories);
  const pop = [], taste = [];
  for (const r of recs || []) {
    if (!r || !r.p) continue;
    const her = !!(r.her || (r.p.her && r.p.her.length));
    const t = tasteOf(r.p);
    if (r.bundle === "taste") taste.push({ id: r.p.id, p: r.p, why: [`취향: ${t.join(", ")}`, ...(her ? ["유산 지정"] : [])] });
    else pop.push({ id: r.p.id, p: r.p, why: ["인기", ...(sel.size && t.length ? [`취향: ${t.join(", ")}`] : []), ...(her ? ["유산 지정"] : [])] });
  }
  const inTaste = (categories || []).filter((c) => sel.has(c.id) && taste.some((x) => (x.p.cat || []).includes(c.id))).map((c) => c.ko);
  const names = inTaste.length ? inTaste : catNames([...sel], categories);
  return { pop, taste, tasteTitle: `취향: ${names.join(", ")}` };
}

/** 전체 후보 줄의 근거(1판 S3 전체 후보 카드의 표시: 범주 두 개, 해외 대표 명소, 유산 지정). 직접 추가한 장소는 "직접 추가" */
export function allWhy(p, categories = []) {
  if (!p) return [];
  if (p.cv === "user") return ["직접 추가"];
  return [...catNames(((p.cat || [])).slice(0, 2), categories), ...(isForeignLandmark(p) ? ["해외 대표 명소"] : []), ...(p.her && p.her.length ? ["유산 지정"] : [])];
}

/** 여행지 중심에서 먼 곳으로 표시하는 기준(D-127, 추정): 직선 30km 이상 */
export const FAR_FROM_CENTER_M = 30000;
/**
 * 중심에서 먼 곳의 표시(D-127): 여행지 중심(도시 좌표)에서 직선으로 FAR_FROM_CENTER_M 이상 떨어진 곳이면 "중심에서 약 44km", 아니면 "".
 * 섬 여행지는 섬 전체가 범위라 표시하지 않는다. 거리는 직선이고 길을 따라가는 거리가 아니다. 좌표를 모르면 ""
 */
export function farText(p, city) {
  if (!p || !city || city.kind === "island" || ![p.lat, p.lon, city.lat, city.lon].every(Number.isFinite)) return "";
  const m = hav(city.lat, city.lon, p.lat, p.lon);
  return m >= FAR_FROM_CENTER_M ? `중심에서 약 ${Math.round(m / 1000)}km` : "";
}

/**
 * 장소 줄 하나(문서 04 5절: 이름·원어, 한 줄 설명, 근거, 확인 필요). line: 한국어 생성 설명의 첫 문장, 없으면 Wikidata 설명 원문(문서 03 4.2, 1판 placeLine).
 * city: 보고 있는 여행지 레코드(중심에서 먼 곳의 표시에 쓴다. 없으면 표시하지 않는다)
 * 돌려주는 값: {id, p, title, local, line: {text, lang} | null, why: [], checks: [], far: "중심에서 약 44km" | ""}
 */
export function rowView(p, why = [], city = null) {
  return { id: p.id, p, title: placeTitle(p), local: placeLocal(p), line: placeLine(p), why: why.filter(Boolean), checks: listChecks(p), far: farText(p, city) };
}

/**
 * "그 밖에 고른 곳": 이 도시에서 고른 곳 가운데 목록(listed)에 없는 곳(전체 후보에서 고른 곳, 직접 추가한 곳). query가 있으면 그 이름에 맞는 곳만.
 * sticky: 이 보기에서 앞서 보인 줄(빼도 그 자리에서 바로 사라지지 않고 + 로 남는다). 앞서 보인 차례를 지키고 새로 고른 곳을 뒤에 붙인다.
 * getPlace(id): 장소 레코드(모르면 undefined), city: 여행지 레코드(섬이면 소속 지자체 포함, inDest)
 */
export function extraIds({ selection = [], listed = new Set(), getPlace = () => null, city = null, query = "", sticky = [] } = {}) {
  const out = [], seen = new Set();
  for (const id of [...sticky, ...selection]) {
    if (seen.has(id)) continue; seen.add(id);
    if (listed.has(id)) continue;
    const p = getPlace(id);
    if (!p || !inDest(p, city)) continue;
    if (query && query.trim() && !filterPlaces([p], { query }).length) continue;
    out.push(id);
  }
  return out;
}

/**
 * 장소 모드 지도의 핀(문서 04 6절: 후보는 빈 원, 고른 곳은 채운 원 ✓, 범주 칩에 들지 않는 핀은 흐리게).
 * main: 목록의 장소(보이는 차례), context: 범주로 거르기 전의 목록(전체 후보에서 흐리게 둘레를 보일 때), extra: 그 밖에 고른 곳.
 * main·context는 앞 limit곳까지, extra는 모두. 같은 장소는 한 번만. 좌표가 없는 장소는 뺀다.
 * 돌려주는 값: mapmodel.placesScene의 pins [{id, name, lat, lon, picked, dim}]
 */
export function pinsOf({ main = [], context = [], extra = [], cat = null, picked = new Set(), limit = PIN_LIMIT } = {}) {
  const out = [], seen = new Set();
  const add = (p) => {
    if (!p || seen.has(p.id)) return; seen.add(p.id);
    if (!Number.isFinite(p.lat) || !Number.isFinite(p.lon)) return;
    out.push({ id: p.id, name: placeTitle(p), lat: p.lat, lon: p.lon, picked: picked.has(p.id), dim: !matchesCat(p, cat) });
  };
  main.slice(0, limit).forEach(add);
  context.slice(0, limit).forEach(add);
  extra.forEach(add);
  return out;
}

/** 이 도시에서 고른 곳의 수(고른 곳 N). 정보를 읽지 못한 장소는 세지 않는다(1판 picksOf와 같다) */
export function pickedCount(selection = [], getPlace = () => null, city = null) {
  let n = 0;
  for (const id of selection) { const p = getPlace(id); if (p && inDest(p, city)) n += 1; }
  return n;
}

/**
 * 직접 추가 입력 확인(1판 S4 직접 추가와 같은 조건: 이름이 있고 위도·경도가 숫자로 읽힌다. 범위는 따지지 않는다).
 * 1판과 다른 점: 빈칸만 있는 이름은 받지 않는다(1판은 받아서 빈 이름이 됐다). 돌려주는 값: {ok, value: {name, lat, lon} | null}
 */
export function parseCustom({ name = "", lat = "", lon = "" } = {}) {
  const n = String(name || "").trim(), a = parseFloat(lat), b = parseFloat(lon);
  if (!n || Number.isNaN(a) || Number.isNaN(b)) return { ok: false, value: null };
  return { ok: true, value: { name: n, lat: a, lon: b } };
}

/** 전체 후보 묶음 머리의 보조 글: 다 보이면 "N곳", 앞부분만 보이면 "N곳 가운데 알려진 순 300곳" */
export function allCountText(total, shown) {
  const f = (v) => Number(v || 0).toLocaleString("ko-KR");
  return total > shown ? `${f(total)}곳 가운데 알려진 순 ${f(shown)}곳` : `${f(total)}곳`;
}
