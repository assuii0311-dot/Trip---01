// E2 추천 엔진(docs/engines/E2-recommendation.md, 설계 동의 D-025. 인기 점수와 추천의 두 묶음은 D-049).
// 순수 함수만 둔다. 입력은 E1 기준 데이터와 여행 입력, 출력은 설계 문서 3절의 구조.
import { hav, isForeignLandmark, placeLine } from "../data/places.js";
import { stayKind, dwellOf, dayWindow, mealLoad, toMin, ARRIVE_PROC_MIN, AIRPORT_BEFORE_MIN } from "./e4.js";

export const W_SELECTED = 1.0, W_UNSELECTED = 0.3; // D-025 (f). 화면의 선호 표시에만 쓴다(D-049)
export const LANDMARK_TH = { share: 0.5, sitelinks: 10 }; // D-025 (d)
export const BUNDLE_SHARE = { landmark: 0.75, balance: 0.5, other: 0.25 }; // D-049: 추천 가운데 대표 명소 묶음의 몫(제안값)
export const RUN_MAX = 3; // 같은 첫 범주가 이어질 수 있는 수

/**
 * 여행 강도(4절 4항, D-116): 하루에 넣는 곳 수. 추천 수(4항)와 고른 장소에 필요한 일수(6항)에만 쓴다. 일정 만들기(E4)의 규칙은 바꾸지 않는다.
 * 값은 모두 추정이다. 14박 15일 계획 50건(docs/11-plan50-verification.md)에서 하루 6곳으로 추천을 모두 담으면 31%가 날짜에 들지 못했다
 */
export const PACE_CAPACITY = { relaxed: 4, normal: 5, packed: 6 };
/** 새 여행의 강도. 강도 값이 없는 저장된 여행은 지금까지의 값(빡빡, 6곳. D-098)이다 */
export const PACE_NEW = "normal", PACE_LEGACY = "packed";
/** 그 여행의 강도("relaxed" | "normal" | "packed") */
export const paceOf = (trip) => (trip && PACE_CAPACITY[trip.pace] ? trip.pace : PACE_LEGACY);
/** 그 여행의 하루 수용 수 */
export const dayCapacityOf = (trip) => PACE_CAPACITY[paceOf(trip)];
/**
 * 여행지별 추천 수(4절 4항, D-116): 날마다 쓸 수 있는 시간의 비율을 여행지별로 더해 하루 수용 수를 곱한다(반올림, 여행지마다 1곳 이상).
 * days: [{cityId, usable: 그날 쓸 수 있는 시간(분)}], full: 하루 길이(분). 온종일 쓰는 날만 있으면 하루 수용 수 × 일수와 같다
 * @returns {Object<string, number>} 여행지 id → 추천 수
 */
export function recCounts(days = [], { dayCapacity = 6, full = 780 } = {}) {
  const share = {};
  for (const d of days) { if (!d || !d.cityId) continue; const u = Number(d.usable); share[d.cityId] = (share[d.cityId] || 0) + (full > 0 && Number.isFinite(u) ? Math.max(0, Math.min(1, u / full)) : 1); }
  return Object.fromEntries(Object.entries(share).map(([id, s]) => [id, Math.max(1, Math.round(dayCapacity * s + 1e-9))]));
}

/**
 * 여행 강도의 하루 활동 시간(4절 4항, D-141): 하루에 관람(머무는 시간)과 시내 이동에 쓰는 시간(분). 끼니와 도시 사이 이동은 들어 있지 않다.
 * 추천으로 담는 양과 고른 장소에 필요한 일수를 이 시간으로 정한다. 값은 모두 추정이다(여유 6시간·보통 8시간·빡빡 10시간. 하루 09:00~22:00에서 끼니 2시간 45분을 빼면 10시간 15분이 남는다).
 * 점검 120건(docs/12-itinerary-audit.md)에서 곳 수로 정하던 때 같은 강도의 온종일인 날이 5.3~12.7시간으로 벌어졌다
 */
export const PACE_ACTIVE_MIN = { relaxed: 360, normal: 480, packed: 600 };
/** 추천의 양을 시간으로 잴 때 한 곳마다 더하는 시내 이동(분, 추정. 점검 120건에서 놓인 4,000곳의 평균 10.8분. 처음 값 15분은 하루를 덜 채웠다, D-144) */
export const REC_TRAVEL_MIN = 11;
/** 추천이 예산을 넘겨도 되는 시간(분, 추정): 마지막 한 곳이 예산을 이만큼까지 넘기면 담는다(예산에 못 미치게만 고르면 날마다 한 곳쯤 덜 찬다) */
export const REC_OVER_MIN = 30;
/** 추천 수의 상한: 온종일인 하루에 이 수를 넘겨 추천하지 않는다(추정. 스쳐 보는 곳만으로 하루를 채우지 않게) */
export const REC_MAX_PER_DAY = 10;
/** 그 여행의 하루 활동 시간(분) */
export const dayActiveOf = (trip) => PACE_ACTIVE_MIN[paceOf(trip)];
/**
 * 그날의 활동 예산(분, D-141): 강도의 하루 활동 시간에서 그날 도시 사이를 옮기는 시간(문에서 문까지)을 빼고, 그날 쓸 수 있는 시간에서 끼니를 뺀 값을 넘지 않게 한다.
 * active: 강도의 하루 활동 시간, usable: 그날의 창 길이(분. e4.dayWindow의 len), mealMin: 그날 끼니 칸의 합(분), moveMin: 그날의 도시 사이 이동(분. 없으면 0)
 */
export function dayBudget({ active, usable, mealMin = 0, moveMin = 0 }) {
  const a = Number(active) || 0, u = Number(usable) || 0;
  return Math.max(0, Math.round(Math.min(a - Math.max(0, Number(moveMin) || 0), u - Math.max(0, Number(mealMin) || 0))));
}
/**
 * 날 하나의 쓸 수 있는 시간과 활동 예산(D-141). 추천 예산, 고른 곳에 필요한 일수, 고른 곳이 당일치기 하루에 드는가를 모두 이 계산으로 센다.
 * d: e4.dayWindow가 읽는 그날의 값({edge?, arriveAt?, departAt?, departMode?, departBuffer?, move?: {mode, min, allow}, back?: {mode, min, allow}}),
 * active: 강도의 하루 활동 시간(분), dayStart·dayEnd: "HH:MM", meals: 끼니 설정.
 * 이동일은 그날 옮겨 오는 이동(문에서 문까지: 이동 시간 + 수단별 여유)을 활동 시간에서 뺀다.
 * 당일치기 날(back이 있는 날, D-162)도 가는 이동만 뺀다: 돌아오는 이동은 볼 것을 다 본 뒤의 일이라 빼지 않는다(그 전에는 왕복을 모두 빼서 현지에 머무는 시간보다 볼 곳이 훨씬 적었다, D-141).
 * 저녁은 본거지에 돌아와서 먹으므로 그날의 끼니에서 저녁 칸을 세지 않는다(e4.mealLoad의 noDinner).
 * 돌려주는 값: {usable: 그날 쓸 수 있는 시간(분. 창의 길이), budget: 활동 예산(분)}
 */
export function dayRow(d, { active = PACE_ACTIVE_MIN.normal, dayStart = "09:00", dayEnd = "22:00", meals = [] } = {}) {
  const day = d || {}, w = dayWindow(day, dayStart, dayEnd), mv = day.move ? (Number(day.move.min) || 0) + (Number(day.move.allow) || 0) : 0;
  return { usable: w.len, budget: dayBudget({ active, usable: w.len, mealMin: w.len > 0 ? mealLoad(toMin(w.start), toMin(w.end), meals, !!w.back) : 0, moveMin: mv }) };
}
/** 장소 하나가 하루에서 쓰는 시간(분): 머무는 시간 + 한 곳마다의 시내 이동. dwell: 사용자가 정한 머무는 시간 {id: 분} */
export const placeLoad = (p, dwell = {}) => dwellOf(p, dwell) + REC_TRAVEL_MIN;
/** 첫·마지막 여행지가 받은 날에 적어도 있어야 하는 볼 시간(분, D-151. 추정): 입국한 날뿐이거나 옮겨 와서 출국하는 날뿐인 여행지는 그날 쓸 수 있는 시간이 이보다 짧으면 2일을 받는다 */
export const MIN_VISIT_MIN = 180;
/**
 * 여행지가 n일을 받을 때의 활동 예산 합(분, D-152). cap: {one: 하루만 받을 때의 그 하루, first: 2일 이상일 때의 첫 날(입국한 날이나 옮겨 온 날),
 * full: 온종일, last: 2일 이상일 때의 마지막 날(마지막 여행지는 출국하는 날, 나머지는 온종일)}. edgeDays가 만든다
 */
export function destCapacity(cap, n) {
  const k = Math.max(0, Math.floor(Number(n) || 0));
  if (!cap || k <= 0) return 0;
  return k === 1 ? cap.one : cap.first + (k - 2) * cap.full + cap.last;
}
/**
 * 고른 곳을 담는 데 필요한 일수(D-152, D-141을 고침): 그 여행지가 받는 날들의 활동 예산 합(destCapacity)에 넘김 한도(REC_OVER_MIN)를 더한 값이
 * 고른 곳의 부담(load: 머무는 시간 + 시내 이동의 합, 분) 이상이 되는 가장 적은 일수. 그 전에는 모든 날을 온종일로 세어 부담 ÷ 하루 활동 시간이었다.
 * 고른 곳이 한 곳이면 1일이다(추천은 예산이 모자라도 한 곳은 담는다. 한 곳 때문에 날을 늘리지 않는다). 고른 곳이 없으면 0.
 * 온종일의 예산이 0이면(하루 창이 끼니보다 짧다) 전처럼 부담 ÷ 하루 활동 시간(cap.active, 올림)이다
 */
export function needDaysOf(load, cap, { count = null } = {}) {
  const m = Math.max(0, Number(load) || 0);
  if (!(m > 0)) return 0;
  if (count != null && Number(count) <= 1) return 1;
  if (!cap || !(cap.full > 0)) return Math.ceil(m / Math.max(1, Number(cap && cap.active) || PACE_ACTIVE_MIN.normal));
  if (destCapacity(cap, 1) + REC_OVER_MIN >= m) return 1;
  const two = destCapacity(cap, 2) + REC_OVER_MIN;
  return two >= m ? 2 : 2 + Math.ceil((m - two) / cap.full);
}
/**
 * 묵는 여행지마다 받는 날의 활동 예산과, 그 순서에서 고른 곳에 필요한 일수·첫과 마지막 여행지의 최소 일수(4절 6항, D-151, D-152).
 * 날짜 배분은 순서대로 날짜를 쓰므로(allotDays) 첫 여행지의 첫 날은 입국한 날, 다른 여행지의 첫 날은 앞 여행지에서 옮겨 온 날, 마지막 여행지의 마지막 날은 출국하는 날이다.
 * order: 묵는 여행지 순서, loads: {여행지: 고른 곳의 부담(분)}, counts: {여행지: 고른 곳 수}, active: 강도의 하루 활동 시간(분), dayStart·dayEnd: "HH:MM", meals: 끼니 설정,
 * edgeIn: 입국한 날의 값({edge: "arrive", arriveAt}. 입국 시각이 없으면 null), edgeOut: 출국하는 날의 값({edge: "depart", departAt, departMode, departBuffer}. 출국 시각이 없으면 null),
 * edgeBoth: 하루에 입국과 출국을 다 하는 날의 값(여행지가 한 곳이고 하루만 받을 때. 없으면 null), moveOf(i): order[i]로 옮겨 오는 이동 블록({mode, min, allow}. 첫 여행지와 모르는 구간은 null).
 * 하루의 창과 예산은 dayRow로 센다(추천 예산과 같은 계산).
 * 돌려주는 값: { cap: {여행지: {one, first, full, last, active}}, window: {여행지: 하루만 받을 때 그날 쓸 수 있는 시간(분)},
 *   needDays: {여행지: 필요한 일수}(고른 곳이 있는 여행지만), edgeMin: {여행지: 2}(여행지가 2곳 이상일 때, 하루만 받으면 쓸 수 있는 시간이 MIN_VISIT_MIN에 못 미치는 첫·마지막 여행지),
 *   edgeMust: 그날 옮겨 와서는 공항으로 떠날 수 없는 마지막 여행지(쓸 수 있는 시간이 0. 없으면 null) }
 */
export function edgeDays({ order = [], loads = {}, counts = {}, active = PACE_ACTIVE_MIN.normal, dayStart = "09:00", dayEnd = "22:00", meals = [], edgeIn = null, edgeOut = null, edgeBoth = null, moveOf = () => null, minVisit = MIN_VISIT_MIN } = {}) {
  const n = order.length, cap = {}, window = {}, needDays = {}, edgeMin = {};
  const row = (d) => dayRow(d, { active, dayStart, dayEnd, meals });
  const full = row({});
  order.forEach((id, i) => {
    const mv = i > 0 ? moveOf(i) : null, move = mv && Number(mv.min) > 0 ? { move: mv } : {}, head = i === 0, tail = i === n - 1;
    const first = row({ ...(head && edgeIn ? edgeIn : {}), ...move });
    const last = tail && edgeOut ? row({ ...edgeOut }) : full;
    const one = row({ ...(head && tail && edgeBoth ? edgeBoth : head && edgeIn ? edgeIn : tail && edgeOut ? edgeOut : {}), ...move });
    cap[id] = { one: one.budget, first: first.budget, full: full.budget, last: last.budget, active };
    window[id] = one.usable;
    if (Number(loads[id]) > 0) needDays[id] = needDaysOf(loads[id], cap[id], { count: counts[id] ?? null });
  });
  let edgeMust = null;
  if (n >= 2) {
    const F = order[0], L = order[n - 1];
    if (edgeIn && window[F] < minVisit) edgeMin[F] = 2;
    if (edgeOut && window[L] < minVisit) { edgeMin[L] = 2; if (!(window[L] > 0)) edgeMust = L; }
  }
  return { cap, window, needDays, edgeMin, edgeMust };
}

/** 선호 분석(R-05): 범주 가중치와 프로필 문장. budget·dayCapacity는 E6·E4 값과 맞춘다(하루 수용 수 기본 6곳, D-098). */
export function profile(trip, categories, dayCapacity = 6, activeMin = null) {
  const sel = new Set(trip.tastes || []);
  const weights = Object.fromEntries(categories.map((c) => [c.id, sel.size === 0 ? W_SELECTED : sel.has(c.id) ? W_SELECTED : W_UNSELECTED]));
  const names = categories.filter((c) => sel.has(c.id)).map((c) => c.ko);
  const budget = { low: "저가", mid: "중가", high: "고가" }[trip.budget] || "중가";
  const sentence = `${names.length ? names.slice(0, 3).join("·") + " 중심" : "모든 범주 고르게"}, ${budget}, ${activeMin > 0 ? `하루 활동 ${Math.floor(activeMin / 60)}시간${activeMin % 60 ? ` ${activeMin % 60}분` : ""} 안팎` : `하루 ${dayCapacity}곳 안팎`}`; // activeMin: 강도의 하루 활동 시간(D-141)
  return { weights, sentence, budget, dayCapacity, tastes: [...sel] };
}

const views = (p) => (p.pop?.pv?.en ?? 0) + (p.pop?.pv?.es ?? 0);

/**
 * 인기 점수(E2 4절 3항, D-049): 사이트링크 수와 월 조회수(en+es)의 ln(1+x)를 후보 안 최댓값으로 나눠 평균(0~1).
 * 백분위가 아니라 실제 크기를 쓰므로 장소가 많은 도시에서도 상위권이 동점이 되지 않는다.
 */
export function popularity(places) {
  let maxSl = 0, maxPv = 0; // 후보가 수만 곳일 수 있어 펼침 인자 대신 돌면서 센다
  for (const p of places) { maxSl = Math.max(maxSl, p.pop?.sl ?? 0); maxPv = Math.max(maxPv, views(p)); }
  const mSl = Math.log1p(maxSl), mPv = Math.log1p(maxPv);
  return (p) => ((mSl ? Math.log1p(p.pop?.sl ?? 0) / mSl : 0) + (mPv ? Math.log1p(views(p)) / mPv : 0)) / 2;
}

/** 다양성 제한(E2 4절 4항): 같은 첫 범주가 RUN_MAX곳 이어지면 다음 곳을 미뤘다가 다른 범주가 나온 뒤 다시 끼운다. 앞에서 n곳 */
export function diversify(sorted, n, runMax = RUN_MAX) {
  const out = [], wait = [];
  let last = null, run = 0;
  const push = (s) => { const c = s.p.cat[0]; run = c === last ? run + 1 : 1; last = c; out.push(s); };
  const blocked = (s) => s.p.cat[0] === last && run >= runMax;
  for (const s of sorted) {
    if (out.length >= n) break;
    if (blocked(s)) { wait.push(s); continue; }
    push(s);
    while (wait.length && out.length < n && !blocked(wait[0])) push(wait.shift());
  }
  for (const s of wait) { if (out.length >= n) break; out.push(s); } // 한 범주뿐이면 그대로 잇는다
  return out;
}

/**
 * 취향 추천에서 먼저 채우는 곳(E2 4절 4항, D-105): 한국어 이름과 한국어 설명이 있고 검증된 곳.
 * 한국어 이름은 기준 데이터나 E5 생성 이름(n.ko), 한국어 설명은 목록 줄에 한국어로 보이는 글(placeLine: E5 한 줄 설명이나 Wikidata 한국어 설명), 검증은 E1의 ver(거짓이 아님)
 */
export function readyForTaste(p) {
  if (!p || !(p.n && p.n.ko) || p.ver === false) return false;
  const ln = placeLine(p);
  return !!ln && ln.lang === "ko";
}

/**
 * 범주가 숙박뿐인 곳인가(4절 4항, D-122). 호텔·캠핑장처럼 묵는 곳이고 볼거리가 아니므로 숙박 취향을 고르지 않았으면 추천하지 않는다.
 * 숙박과 다른 범주를 함께 가진 곳(유적인 파라도르 등)은 여기에 들지 않는다. 목록과 검색, 직접 담기는 이 규칙을 쓰지 않는다
 */
export const lodgingOnly = (p) => !!p && Array.isArray(p.cat) && p.cat.length > 0 && p.cat.every((c) => c === "lodging");

/** 종류로 추천 후보에서 빼는 곳(4절 4항, D-117). 종류는 E4의 stayKind. true는 언제나 빼고, 문자열은 그 취향을 고르지 않았을 때 뺀다 */
export const REC_SKIP_KIND = { station: true, cemetery: true, stadium: "activity" };
/**
 * 그 장소를 종류 때문에 추천 후보에서 빼는가. tastes: 고른 취향(배열이나 Set). 목록과 검색, 직접 담기는 이 규칙을 쓰지 않는다.
 * 추천 유지 표의 장소(reckeep, E1 4절 21항, D-120)는 종류와 상관없이 빼지 않는다.
 */
export function recSkip(p, tastes = []) {
  if (p && p.reckeep) return false;
  const rule = REC_SKIP_KIND[stayKind(p)];
  if (!rule) return false;
  return rule === true || !(tastes instanceof Set ? tastes.has(rule) : tastes.includes(rule));
}

/**
 * 추천 목록(R-06, E2 4절 4항, D-049): 대표 명소 묶음(취향과 무관, 인기 점수순)과 취향 추천 묶음(고른 취향 범주, 인기 점수순).
 * 수는 dayCapacity×days. 대표 명소의 몫은 BUNDLE_SHARE[balance](올림), 취향을 고르지 않았으면 전부 대표 명소.
 * 묶음에 드는 곳은 점수로 정하고, 같은 범주가 이어지지 않게 하는 제한(diversify)은 묶음 안의 순서에만 쓴다.
 * 돌려주는 배열은 대표 명소가 앞, 취향 추천이 뒤다. 각 항목: { p, score, bundle: "top"|"taste", reasons, match, her, landmark }
 * 추천 제외 표의 장소(p.norec, D-090)는 후보에서 뺀다. 인기 점수의 기준은 빼기 전의 후보로 구해 다른 장소의 점수가 달라지지 않게 한다.
 * 종류가 기차역·묘지인 곳은 후보에서 빼고, 경기장은 "체험·공연" 취향을 골랐을 때만 후보다(recSkip, D-117). 추천 유지 표의 장소는 빼지 않는다(D-120).
 * 한 덩어리 검수 표의 안쪽 장소(p.part, D-118)는 그 큰 장소가 같은 후보 안에 있으면 뺀다(큰 장소 하나만 추천한다).
 * 식당(범주에 식당이 든 곳)은 식당 취향을 골랐을 때만 후보다(4절 4항, D-100). 일정에서 식당은 끼니 칸에만 놓이므로 고르지 않은 식당이 끼니를 차지하지 않게 한다.
 * 취향 추천 묶음은 한국어 이름·설명이 있고 검증된 곳(readyForTaste)을 인기 점수순으로 먼저 채우고, 모자랄 때만 나머지를 인기 점수순으로 채운다(D-105). 점수와 다른 묶음은 그대로다.
 */
export function recommend(places, { tastes = [], balance = "balance", dayCapacity = 6, days = 1, limit } = {}) {
  const pop = popularity(places), sel = new Set(tastes);
  const eats = sel.has("restaurant"), stays = sel.has("lodging"), ids = new Set(places.map((p) => p.id));
  const scored = places.filter((p) => !p.norec && !(p.part && ids.has(p.part.id)) && !recSkip(p, sel) && (eats || !p.cat.includes("restaurant")) && (stays || !lodgingOnly(p))).map((p) => ({ p, raw: pop(p), match: p.cat.some((c) => sel.has(c)), her: p.her && p.her.length ? 1 : 0, landmark: isForeignLandmark(p, LANDMARK_TH) }))
    .sort((a, b) => b.raw - a.raw || String(a.p.id).localeCompare(String(b.p.id)));
  const n = Math.min(scored.length, limit ?? dayCapacity * Math.max(1, days));
  const nTop = sel.size ? Math.ceil(n * (BUNDLE_SHARE[balance] ?? BUNDLE_SHARE.balance)) : n;
  // 묶음에 드는 곳은 인기 점수로 정하고, 다양성 제한은 묶음 안의 순서에만 쓴다(덜 알려진 곳이 범주가 다르다는 이유로 끼어들지 않게)
  const top = diversify(scored.slice(0, nTop), nTop);
  const used = new Set(top.map((s) => s.p.id));
  // 취향 추천: 이름과 설명을 읽고 고를 수 있는 곳을 먼저 채운다(D-105). 두 무리 안의 순서는 인기 점수순 그대로다
  const cands = scored.filter((s) => s.match && !used.has(s.p.id)).map((s) => ({ ...s, ready: readyForTaste(s.p) }));
  const taste = diversify([...cands.filter((s) => s.ready), ...cands.filter((s) => !s.ready)].slice(0, n - top.length), n - top.length);
  for (const s of taste) used.add(s.p.id);
  const fill = top.length + taste.length < n ? scored.filter((s) => !used.has(s.p.id)).slice(0, n - top.length - taste.length) : []; // 취향에 맞는 곳이 모자라면 인기순으로 채운다
  const item = (bundle) => ({ p, raw, match, her, landmark }) => ({ p, score: Math.round(raw * 1000) / 1000, bundle, match, her, landmark,
    reasons: [bundle === "top" ? "대표 명소" : "취향 일치", ...(bundle === "top" && match && sel.size ? ["취향 일치"] : []), ...(her ? ["유산 지정"] : [])].slice(0, 2) });
  return [...top.map(item("top")), ...fill.map(item("top")), ...taste.map(item("taste"))];
}

/** 추천에 넣을 수 있는 2등급 범주(식당·카페·시장). 1등급은 모두 후보다 */
export const RECOMMEND_TIER2_CATS = ["restaurant", "cafe", "market"];

/**
 * 여행지 하나의 추천 목록. 탐색 화면과 요약 화면이 같은 목록을 쓰도록 후보 고르기를 한곳에 둔다(D-039).
 * 2등급(식당·카페·시장)은 그 범주의 취향을 골랐을 때만 후보다(E2 4절 4항, D-125). 2등급은 관심도가 0이라 ID 순으로 놓이므로,
 * 고르지 않았는데도 넣으면 추천 목록의 끝이 동네 가게와 술집으로 채워진다. 목록의 "전체"와 검색, 직접 담기는 그대로다.
 */
export function recommendForDestination(places, opts = {}) {
  const sel = new Set(opts.tastes || []);
  return recommend(places.filter((p) => p.tier === 1 || p.cat.some((c) => RECOMMEND_TIER2_CATS.includes(c) && sel.has(c))), opts);
}

/**
 * 시간에 맞춘 추천(4절 4항, D-141): 추천한 곳들의 머무는 시간과 시내 이동의 합이 그 여행지의 활동 예산(budgetMin, REC_OVER_MIN분까지 넘겨도 된다)에 드는 가장 많은 수만큼 추천한다.
 * 곳 수를 바꿔 가며 recommendForDestination을 다시 불러, 합이 예산에 드는 가장 큰 수를 둘로 나눠 찾는다(묶음 몫과 다양성 규칙이 수에 따라 달라지므로 긴 목록을 자르지 않는다. 수가 늘면 합도 는다고 본다).
 * 박물관처럼 오래 머무는 곳이 많으면 수가 줄고, 광장·문처럼 스쳐 보는 곳이 많으면 는다. 적어도 1곳, 많아도 max곳(없으면 예산 ÷ 30분).
 * opts: recommendForDestination과 같다(limit은 쓰지 않는다). dwell: 사용자가 정한 머무는 시간. 돌려주는 값은 recommendForDestination과 같은 꼴
 */
export function recommendByTime(places, opts = {}, { budgetMin = 0, max = null, dwell = {} } = {}) {
  const cap = Math.max(1, Math.min(places.length, max != null ? Math.round(max) : Math.ceil(Math.max(0, budgetMin) / 30)));
  let best = recommendForDestination(places, { ...opts, limit: 1 }), lo = 1, hi = cap;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2), r = recommendForDestination(places, { ...opts, limit: mid });
    if (r.length < mid) { hi = Math.max(lo, r.length); if (r.length <= lo) break; continue; } // 후보가 더 없다
    if (r.reduce((s, x) => s + placeLoad(x.p, dwell), 0) <= budgetMin + REC_OVER_MIN) { lo = mid; best = r; } else hi = mid - 1;
  }
  return best;
}

/** 도시 수준 대안(R-06): 대표 명소 중심 세트와 취향 중심 세트 */
export function cityAlternatives(places, opts) {
  return { landmark: recommend(places, { ...opts, balance: "landmark" }), other: recommend(places, { ...opts, balance: "other" }) };
}

/** 장소 수준 대안: 같은 상위 범주, 2km 안, 인기 점수 상위 2개. 추천 제외 표의 장소(q.norec, D-090), 큰 장소 안의 곳(q.part, D-118), 종류로 빼는 곳(D-117. 경기장은 그 장소의 범주에 체험·공연이 있을 때만 낸다)은 내지 않는다 */
export function placeAlternatives(p, places) {
  const pop = popularity(places);
  return places.filter((q) => q.id !== p.id && !q.norec && !q.part && !recSkip(q, p.cat) && q.cat.some((c) => p.cat.includes(c)) && hav(p.lat, p.lon, q.lat, q.lon) <= 2000)
    .map((q) => ({ p: q, score: Math.round(pop(q) * 1000) / 1000, raw: pop(q), dist: hav(p.lat, p.lon, q.lat, q.lon) }))
    .sort((a, b) => b.raw - a.raw || a.dist - b.dist || String(a.p.id).localeCompare(String(b.p.id))).slice(0, 2);
}

export const KNOWN_TH = 0.5;     // 알려진 곳: 인기 점수가 이 값 이상(D-051, 제안값)
export const LONG_LEG_MIN = 240; // 이보다 긴 도시 간 구간에 경고와 "들를 만한 곳"(E2 4절 5항)
export const STOPOVER = { detour: 1.15, minM: 30000, max: 3 }; // 들를 만한 곳: 에움 비율, 양쪽에서 떨어진 거리, 보이는 수(제안값)
export const PERMUTE_MAX = 8;    // 여행지가 이 수까지면 모든 순서를 견준다

/** 알려진 곳의 수(E2 4절 6항). places는 여행지 하나의 1등급 장소. tastes를 주면 그 범주에 드는 곳만 센다 */
export function knownCount(places, tastes = null) {
  const pop = popularity(places), sel = tastes ? new Set(tastes) : null;
  let n = 0;
  for (const p of places) if (pop(p) >= KNOWN_TH && (!sel || p.cat.some((c) => sel.has(c)))) n++;
  return n;
}

/** amount를 무게에 비례한 정수로 나눈다(가장 큰 나머지 방식, 동률은 앞 순서). 무게 합이 0이면 고르게. tie: {id: 값}을 주면 나머지가 같을 때 값이 큰 쪽이 먼저 받는다(D-155) */
export function shareOut(ids, weights, amount, tie = null) {
  const n = ids.length; if (!n || amount <= 0) return Object.fromEntries(ids.map((id) => [id, 0]));
  const w = ids.map((id) => Math.max(0, Number(weights[id]) || 0)), sum = w.reduce((a, b) => a + b, 0);
  const raw = w.map((v) => (sum > 0 ? (v / sum) * amount : amount / n)), out = raw.map(Math.floor);
  let left = amount - out.reduce((a, b) => a + b, 0);
  const t = ids.map((id) => (tie ? Number(tie[id]) || 0 : 0));
  raw.map((v, i) => [v - Math.floor(v), i]).sort((a, b) => b[0] - a[0] || t[b[1]] - t[a[1]] || a[1] - b[1]).forEach(([, i]) => { if (left > 0) { out[i]++; left--; } });
  return Object.fromEntries(ids.map((id, i) => [id, out[i]]));
}

/** 날을 나눈다: 여행지마다 1일을 먼저 주고 남은 날을 무게에 비례해 나눈다. 날이 여행지 수보다 적으면 앞에서부터 1일씩. tie: 나머지가 같을 때 먼저 받는 순서를 정하는 값(shareOut) */
export function splitDays(ids, weights, total, tie = null) {
  const n = ids.length; if (!n) return {};
  if (total <= n) return Object.fromEntries(ids.map((id, i) => [id, i < total ? 1 : 0]));
  const extra = shareOut(ids, weights, total - n, tie);
  return Object.fromEntries(ids.map((id) => [id, 1 + extra[id]]));
}

/**
 * 여행지별 기본 일수(E2 4절 6항, D-051, D-053). 알려진 곳 수로 먼저 나누고, 고른 장소가 그 일수에 들어가지 않는 여행지만 늘린다.
 * 늘린 만큼은 여유가 있는 여행지에서 줄인다: 하루씩, 받은 날에 견주어 알려진 곳이 가장 적은 여행지부터(D-155). 고른 장소는 일수를 늘리기만 하고 줄이지 않는다(고르는 도중에 추천 목록이 짧아지지 않게).
 * order: 여행지 순서, picked: {여행지: 고른 장소 수}, known: {여행지: 알려진 곳 수}, fixed: {여행지: 사용자가 정한 일수}.
 * min: {여행지: 적어도 받아야 하는 일수}(D-131: 당일치기를 다녀오는 본거지는 당일치기 수만큼 날이 더 있어야 한다). 고른 장소에 필요한 일수와 견주어 큰 쪽을 쓴다. 없으면 전과 같다.
 * edgeMin: {여행지: 적어도 받아야 하는 일수}(D-151: 입국한 날뿐이거나 옮겨 와서 출국하는 날뿐이면 볼 시간이 없는 첫·마지막 여행지는 2일. edgeDays가 만든다).
 *   다 주지 못하면 마지막 여행지만 준다. edgeMin에 든 여행지에서는 그 일수 아래로 날을 빼지 않는다. 다만 edgeMust(이동이 끝나기 전에 공항으로 떠나야 하는 마지막 여행지)가
 *   그래도 날을 받지 못하면 edgeMin에 든 다른 여행지에서도 뺀다(비행기를 탈 수 있어야 한다). 그래도 안 되면 edgeMin이 없을 때와 같다. 일수를 정한(fixed) 여행지는 건드리지 않는다
 * 돌려주는 값: { days: {여행지: 일수}(합은 totalDays), need: {여행지: 고른 장소에 필요한 일수}, over: 고른 장소가 일정보다 많은가, short: [edgeMin만큼 받지 못한 여행지] }
 * 고른 장소에 필요한 일수는 needDays를 주면 그 값(시간 기준, D-141·D-152), 아니면 곳 수 ÷ dayCapacity다
 */
export function defaultDays({ order, totalDays, picked = {}, known = {}, fixed = {}, dayCapacity = 6, min = {}, needDays = null, edgeMin = {}, edgeMust = null }) {
  const days = {}, free = [];
  let remain = totalDays;
  for (const id of order) { if (fixed[id] != null) { days[id] = Math.max(0, Number(fixed[id]) || 0); remain -= days[id]; } else free.push(id); }
  remain = Math.max(0, remain);
  // needDays: {여행지: 고른 장소에 필요한 일수}(D-141: 고른 곳의 머무는 시간과 시내 이동의 합을 그 여행지가 받는 날의 활동 예산으로 센다, D-152). 주지 않은 여행지는 전처럼 곳 수 ÷ 하루 수용 수
  const need = Object.fromEntries(order.map((id) => [id, needDays && needDays[id] != null ? Math.max(0, Math.ceil(Number(needDays[id]) || 0)) : (picked[id] || 0) > 0 ? Math.ceil(picked[id] / dayCapacity) : 0]));
  const edge = Object.fromEntries(order.map((id) => [id, Math.max(0, Number(edgeMin && edgeMin[id]) || 0)]));
  const wantOf = (em) => Object.fromEntries(order.map((id) => [id, Math.max(need[id], Math.max(0, Number(min[id]) || 0), em[id] || 0)])); // 받아야 하는 일수(고른 장소, 당일치기 자리, 첫·마지막 여행지의 볼 시간)
  const base = splitDays(free, known, remain); // 알려진 곳 수에 비례(여행지마다 1일 보장)
  /** want만큼 늘리고, 늘린 만큼을 keep(지켜야 하는 일수) 위의 여유에서 줄인다. 여유가 모자라면 null */
  const fit = (want, keep) => {
    const short = free.filter((id) => want[id] > base[id]), deficit = short.reduce((s, id) => s + want[id] - base[id], 0);
    if (!deficit) return { ...base };
    const rest = free.filter((id) => !short.includes(id));
    const slack = Object.fromEntries(rest.map((id) => [id, Math.max(0, base[id] - Math.max(keep[id], 1))])); // 줄여도 되는 날. 1일은 남긴다
    if (rest.reduce((s, id) => s + slack[id], 0) < deficit) return null;
    // 하루씩, 지금 받은 날에 견주어 알려진 곳이 가장 적은 여행지에서 줄인다(D-155). 같으면 날이 더 많은 곳, 그래도 같으면 순서상 앞쪽
    const cut = Object.fromEntries(rest.map((id) => [id, 0])), out = {};
    for (let k = 0; k < deficit; k++) {
      let pick = null, pv = Infinity, pd = -1;
      for (const id of rest) { const d = base[id] - cut[id]; if (slack[id] - cut[id] <= 0) continue; const v = (Number(known[id]) || 0) / d; if (v < pv - 1e-9 || (Math.abs(v - pv) <= 1e-9 && d > pd)) { pick = id; pv = v; pd = d; } }
      cut[pick]++;
    }
    for (const id of short) out[id] = want[id];
    for (const id of rest) out[id] = base[id] - cut[id];
    return out;
  };
  const plain = wantOf({}), all = wantOf(edge), tail = order[order.length - 1], last = free.includes(tail) ? tail : null; // 여행의 마지막 여행지(일수를 정했으면 건드리지 않는다)
  const tries = [];
  if (free.some((id) => edge[id] > 0)) {
    tries.push([all, all]);
    if (last != null && edge[last] > 0) tries.push([wantOf({ [last]: edge[last] }), all]); // 마지막 여행지만(다른 가장자리 여행지의 날은 지킨다)
    if (last != null && edgeMust === last && edge[last] > 0) tries.push([wantOf({ [last]: edge[last] }), wantOf({ [last]: edge[last] })]); // 비행기를 탈 수 없으면 첫 여행지에서도 뺀다
  }
  tries.push([plain, plain]);
  let got = null;
  for (const [want, keep] of tries) { got = fit(want, keep); if (got) break; }
  // 여유를 다 모아도 모자라면 필요한 일수에 비례해 나눈다(가장자리 최소 일수는 넣지 않는다). 필요한 일수가 같아 한쪽만 받을 수 있으면 알려진 곳이 많은 여행지가 먼저 받는다(D-155. 전에는 순서상 앞쪽)
  Object.assign(days, got || splitDays(free, Object.fromEntries(free.map((id) => [id, plain[id] || 1])), remain, known));
  return { days, need, over: order.some((id) => need[id] > (days[id] || 0)), short: order.filter((id) => edge[id] > (days[id] || 0)) };
}

/**
 * 당일치기가 있는 여행의 묵는 여행지별 일수(4절 6항, D-131). 당일치기 하루는 전체 기간에서 먼저 떼어 그 본거지에 주고, 남은 날을 묵는 여행지에 defaultDays로 나눈다
 * (당일치기를 더해도 다른 여행지의 몫은 "여행지가 하루씩 차지한 것"과 같게 남는다). order: 묵는 여행지(여행 순서), tripCount: {본거지: 당일치기 수}, 나머지는 defaultDays와 같다.
 * 일수를 정한(fixed) 본거지는 정한 일수 안에서 다녀온다(날을 더 받지 않는다). 마지막 묵는 여행지가 본거지면 자기 날이 2일(도착한 날과 여행의 마지막 날)은 있어야
 * 당일치기 날이 그 사이에 들어가므로 최소 2일을 준다. 당일치기가 없으면 defaultDays와 같은 값이다.
 * 들렀다 가는 날(D-163): passCount({다음 숙박지: 들렀다 가는 곳 수})의 하루도 기간에서 먼저 떼어 그 숙박지에 준다(그날 밤부터 그곳에 묵는다).
 * 들렀다 가는 날은 그 숙박지의 첫날이라 사이에 낄 날이 필요 없으므로, 마지막 묵는 여행지의 최소 2일은 돌아오는 당일치기(tripCount)가 있을 때만 준다.
 * 돌려주는 값: defaultDays와 같은 꼴. days는 당일치기 날을 더한 일수(합은 totalDays), need와 over, short(D-151)는 자기 날(당일치기 날을 뺀 날)을 기준으로 본다
 */
export function stayDays({ order, totalDays, fixed = {}, tripCount = {}, passCount = {}, min = {}, ...rest }) {
  const back = (id) => (fixed[id] == null ? Math.max(0, Number(tripCount[id]) || 0) : 0); // 본거지로 돌아오는 당일치기
  const k = (id) => back(id) + (fixed[id] == null ? Math.max(0, Number(passCount[id]) || 0) : 0);
  const reserve = order.reduce((s, id) => s + k(id), 0);
  if (!reserve) return defaultDays({ order, totalDays, fixed, min, ...rest });
  const last = order[order.length - 1];
  const r = defaultDays({ order, totalDays: Math.max(0, totalDays - reserve), fixed, min: { ...min, ...(back(last) ? { [last]: Math.max(2, Number(min[last]) || 0) } : {}) }, ...rest });
  return { ...r, days: Object.fromEntries(order.map((id) => [id, (r.days[id] || 0) + k(id)])) };
}

/** 일수를 숙박 일수로: 일정은 여행지마다 숙박 일수만큼 날짜를 쓰고 마지막 여행지가 남은 날을 쓰므로, 마지막만 하루 적다 */
export function daysToNights(order, days) {
  return Object.fromEntries(order.map((id, i) => [id, Math.max(0, (days[id] || 0) - (i === order.length - 1 ? 1 : 0))]));
}

/** 박 수를 0으로 직접 정했는가(숙박 모드의 "당일치기(0박)"). 정하지 않은 값(null, 빈 글)과 제안 박 수 0은 아니다 */
export const isZeroNights = (v) => v != null && v !== "" && Number(v) === 0;
/**
 * 순서만으로 정하는 당일치기 여행지와 본거지(E2 4절 6항, D-131). 도시 간 자료를 읽기 전이거나 구간을 알 수 없을 때만 쓴다. 자료가 있으면 dayTripPlan이 정한다(D-161).
 * 박 수를 0으로 직접 정한 여행지는 다른 여행지에 묵으면서 하루 다녀오는 곳이다.
 * 본거지는 여행 순서에서 그 앞의 가장 가까운 묵는 여행지(0박으로 정하지 않은 곳)이고, 앞에 없으면 뒤의 가장 가까운 묵는 여행지다.
 * 묵는 여행지가 하나도 없으면(모두 0박) 당일치기는 없다(전과 같이 여행지마다 하루를 쓴다).
 * order: 여행 순서, lodging: {여행지: {nights}}. 돌려주는 값: {당일치기 여행지: 본거지}
 */
export function dayTripBases(order = [], lodging = {}) {
  const zero = (id) => { const l = lodging && lodging[id]; return !!l && isZeroNights(l.nights); };
  const first = order.find((id) => !zero(id));
  if (first === undefined) return {};
  const out = {}; let prev = null;
  for (const id of order) { if (zero(id)) out[id] = prev ?? first; else prev = id; }
  return out;
}
/**
 * 들렀다 가는 당일치기(4절 6항, D-163): 본거지로 돌아오지 않고, 앞 숙박지를 떠나는 날에 들러서 보고 다음 숙박지로 가서 자는 곳.
 * order: 여행 순서, bases: 당일치기 여행지({여행지: 본거지}. dayTripPlan이나 dayTripBases의 값), flags: {여행지: 들렀다 가기로 정했는가}(숙박 값의 onward).
 * 앞·다음 숙박지는 여행 순서에서 그 여행지의 앞과 뒤에 있는 가장 가까운 묵는 여행지다. 둘 다 있어야 하고, 같은 다음 숙박지로 들렀다 가는 곳은 하나뿐이다(순서가 앞선 곳).
 * 조건에 맞지 않는 곳은 들어 있지 않다(전처럼 본거지에서 다녀온다). 돌려주는 값: {여행지: {from: 앞 숙박지, to: 다음 숙박지}}
 */
export function onwardTrips(order = [], bases = {}, flags = {}) {
  const out = {}, used = new Set(), stay = (id) => !(id in bases);
  order.forEach((id, p) => {
    if (stay(id) || !flags || !flags[id]) return;
    let from = null, to = null;
    for (let i = p - 1; i >= 0 && from == null; i--) if (stay(order[i])) from = order[i];
    for (let i = p + 1; i < order.length && to == null; i++) if (stay(order[i])) to = order[i];
    if (from == null || to == null || used.has(to)) return;
    used.add(to); out[id] = { from, to };
  });
  return out;
}
/**
 * 날짜별 여행지(E4 4절 3항, D-131). 묵는 여행지는 박 수만큼 날짜를 차례로 쓰고 마지막 묵는 여행지가 남은 날을 쓴다(박 수 0도 하루를 쓴다. 전과 같다).
 * 당일치기 여행지는 본거지의 날 가운데 하루를 쓴다: 본거지에서 아침을 맞고 그날 밤에도 본거지에서 자는 날(본거지의 첫날과 여행의 마지막 날을 뺀 날)의 뒤쪽부터, 여행 순서대로.
 * 그런 날이 모자라면 앞선 당일치기부터 넣고 나머지는 날짜를 받지 못한다.
 * n: 여행의 날 수, order: 여행 순서, nightsOf(id): 박 수, bases: dayTripBases의 값. 돌려주는 값: [{cityId, base?: 본거지, onward?: 그날 밤을 묵는 다음 숙박지}] (길이 n)
 * 다녀오는 날 고르기(D-163): tripDay({당일치기 여행지: 본거지에 묵는 날 가운데 몇째 날, 1부터})를 주면 그날에 둔다. 둘 수 없는 날(본거지의 첫날, 여행의 마지막 날, 구간 밖)이거나
 * 순서가 앞선 곳이 이미 받은 날이면 고르지 않은 것으로 센다. 날을 고른 곳을 먼저 두고, 나머지는 남은 날의 뒤쪽부터 전과 같이 둔다.
 * 들렀다 가기(D-163): onward(onwardTrips의 값)에 든 여행지는 다음 숙박지가 받은 날 가운데 첫날을 쓴다(그날 밤부터 다음 숙박지에 묵는다). 다음 숙박지의 날이 하루뿐이면 날짜를 받지 못한다.
 * tripDay와 onward를 주지 않으면 전과 같은 값이다
 */
export function allotDays(order = [], n = 0, nightsOf = () => 1, bases = {}, { tripDay = {}, onward = {} } = {}) {
  const stays = order.filter((id) => !(id in bases)), out = [];
  if (!(n > 0) || !stays.length) return out;
  let ci = 0, left = Number(nightsOf(stays[0]));
  for (let i = 0; i < n; i++) { out.push({ cityId: stays[Math.min(ci, stays.length - 1)] }); left--; if (left <= 0 && ci < stays.length - 1) { ci++; left = Number(nightsOf(stays[ci])); } }
  const own = out.map((d) => d.cityId), blockOf = (s) => own.reduce((a, id, i) => { if (id === s) a.push(i); return a; }, []); // 묵는 여행지만 놓았을 때 그 여행지가 받은 날
  const pass = (id) => (id in bases && onward && onward[id]) || null;
  for (const id of order) { // 들렀다 가는 곳: 다음 숙박지의 첫날(그 숙박지를 볼 날이 하루는 남아야 한다)
    const o = pass(id); if (!o) continue;
    const b = blockOf(o.to); if (b.length >= 2 && b[0] > 0 && !out[b[0]].onward) out[b[0]] = { cityId: id, onward: o.to };
  }
  for (const s of stays) {
    const trips = order.filter((id) => bases[id] === s && !pass(id)); if (!trips.length) continue;
    const block = blockOf(s), free = block.slice(1).filter((i) => i !== n - 1);
    const put = new Map(), used = new Set();
    for (const id of trips) { const k = Number(tripDay && tripDay[id]), i = Number.isInteger(k) && k >= 1 ? block[k - 1] : undefined; if (i !== undefined && free.includes(i) && !used.has(i)) { put.set(id, i); used.add(i); } } // 날을 고른 곳
    const rest = trips.filter((id) => !put.has(id)), open = free.filter((i) => !used.has(i)), slots = open.slice(Math.max(0, open.length - rest.length));
    slots.forEach((i, k) => { put.set(rest[k], i); });
    for (const [id, i] of put) out[i] = { cityId: id, base: s };
  }
  return out;
}

/** 당일치기로 다녀오는 편도의 한도(분, 추정. D-161): 본거지에서 그 여행지까지 이동 + 역·정류장을 오가는 여유. 넣은 뒤의 묻기(tripmodel.DAYTRIP_ASK_MIN)와 같은 값이다 */
export const DAYTRIP_MAX_MIN = 120;
/** 본거지로 삼는 점수 차(추정, D-161): 가까운 묵는 여행지의 본거지 점수가 이만큼 높아야 그곳에 묵으면서 다녀온다. 그보다 작으면 비슷한 크기의 여행지로 보고 따로 묵는다 */
export const BASE_GAP = 0.1;
/**
 * 고른 곳이 당일치기 하루에 드는가(D-161). load: 그 여행지에서 고른 곳의 부담(머무는 시간 + 시내 이동의 합, 분), count: 고른 곳 수,
 * budget: 오가는 이동을 뺀 그날의 활동 예산(분, dayBudget). 추천과 같이 넘김 한도(REC_OVER_MIN)까지는 든다고 본다. 고른 곳이 없거나 한 곳이면 든다(needDaysOf와 같다)
 */
export const fitsDayTrip = (load, count, budget) => !(Number(load) > 0) || (count != null && Number(count) <= 1) || (Number(budget) || 0) + REC_OVER_MIN >= Number(load);
/**
 * 본거지 점수(4절 6항, D-161): 그 여행지가 묵으면서 주변을 다녀오는 곳으로 얼마나 알맞은가(0~1). 세 값을 같은 무게로 평균한다(무게는 추정).
 *   유명함(fame): 여행지 목록 안에서 인기 순위(rank)가 몇째인가(첫째가 1, 꼴찌가 0). 순위 값은 여행지가 아닌 도시까지 매긴 값이라 자리로 센다(순위가 같으면 같은 자리).
 *   교통(hub): 직통 열차의 하루 운행 수(절반) + 직통 열차로 2시간 안에 닿는 도시 수(4분의 1) + 그 도시 공항의 한 해 승객 수(4분의 1).
 *   숙박(stay): 중심 3km 안의 숙소 수(절반) + 인구(절반).
 * 운행 수, 승객 수, 숙소 수, 인구는 로그(log1p)로 줄인 뒤 목록에서 가장 큰 값으로 나눈다(큰 도시 몇 곳이 나머지를 0 가까이로 누르지 않게).
 * rows: 여행지 목록 전체 [{id, rank, trains, reach, pax, lodging, pop}](값이 없으면 0으로 센다. 목록 전체를 넘겨야 값이 여행마다 달라지지 않는다).
 * 돌려주는 값: {여행지: {score, fame, hub, stay}}(소수 셋째 자리까지)
 */
export function baseScores(rows = []) {
  const list = (rows || []).filter((r) => r && r.id != null);
  const num = (v) => Math.max(0, Number(v) || 0), lg = (v) => Math.log1p(num(v));
  const top = (f) => list.reduce((m, r) => Math.max(m, f(r)), 0), part = (v, m) => (m > 0 ? v / m : 0), r3 = (v) => Math.round(v * 1000) / 1000;
  const ranks = list.map((r) => num(r.rank)).filter((v) => v >= 1).sort((a, b) => a - b), place = new Map();
  ranks.forEach((v, i) => { if (!place.has(v)) place.set(v, i); }); // 순위 값 → 목록 안에서의 자리(0부터)
  const M = { trains: top((r) => lg(r.trains)), reach: top((r) => num(r.reach)), pax: top((r) => lg(r.pax)), lodging: top((r) => lg(r.lodging)), pop: top((r) => lg(r.pop)) };
  const out = {};
  for (const r of list) {
    const at = place.get(num(r.rank));
    const fame = at == null ? 0 : ranks.length > 1 ? 1 - at / (ranks.length - 1) : 1;
    const hub = 0.5 * part(lg(r.trains), M.trains) + 0.25 * part(num(r.reach), M.reach) + 0.25 * part(lg(r.pax), M.pax);
    const stay = 0.5 * part(lg(r.lodging), M.lodging) + 0.5 * part(lg(r.pop), M.pop);
    out[r.id] = { score: r3((fame + hub + stay) / 3), fame: r3(fame), hub: r3(hub), stay: r3(stay) };
  }
  return out;
}
/**
 * 당일치기 여행지와 본거지(4절 6항, D-161. D-131의 본거지 규칙을 고쳤다). 숙소를 옮기는 횟수를 줄이려고 가까운 여행지는 더 알맞은 곳에 묵으면서 하루 다녀오게 잡는다.
 * (가) 박 수를 정하지 않은 여행지: 편도(이동 + 여유)가 limit분 이내이고 비행기·배가 아닌 구간으로 닿는 묵는 여행지 가운데, 본거지 점수가 gap 이상 높은 곳이 있으면 당일치기다(auto).
 *      본거지는 그 가운데 점수가 가장 높은 곳(같으면 가까운 곳, 그래도 같으면 순서가 앞선 곳). 점수가 높은 여행지부터 차례로 정하므로 본거지는 늘 묵는 여행지다.
 *      섬 여행지는 당일치기로 잡지 않고 본거지로 삼지도 않는다. 고른 곳이 그 하루에 들지 않으면(roomy가 거짓) 묵는다.
 * (나) 박 수를 1 이상으로 정한 여행지는 묵는다. 박 수를 0으로 정한 여행지는 당일치기다: 본거지는 limit분 이내로 닿는 묵는 여행지 가운데 점수가 가장 높은 곳이고,
 *      그런 곳이 없으면 가장 가까운 묵는 여행지다(tight: 당일치기로는 먼 곳). 구간을 하나도 알 수 없으면 전처럼 순서에서 앞의 묵는 여행지다.
 * (다) fits를 주면 날짜를 받지 못하는 자동 당일치기를 점수가 낮은 곳부터 묵는 여행지로 돌리고 다시 정한다(본거지의 날이 모자라는 짧은 여행).
 * order: 여행 순서, lodging: {여행지: {nights}}, score(id): 본거지 점수(모르면 null), oneWay(a, b): a에서 b까지의 편도 {mode, min, allow}(모르면 null),
 * island(id): 섬 여행지인가, roomy(id, base, leg): 고른 곳이 당일치기 하루에 드는가, fits(bases): 그 배분에서 날짜를 받지 못하는 당일치기 여행지 목록.
 * score나 oneWay가 없으면(도시 간 자료를 읽기 전) 0박으로 정한 여행지만 dayTripBases로 정한다.
 * 돌려주는 값: { bases: {당일치기 여행지: 본거지}, auto: {자동으로 잡은 당일치기 여행지: true}, legs: {당일치기 여행지: {mode, min, allow, total}}, tight: {편도 한도를 넘는 당일치기 여행지: true},
 *   why: {묵는 여행지: 묵는 까닭 "fixed"(박 수를 정함) | "island"(섬) | "far"(한도 안에 점수가 더 높은 묵는 여행지가 없음) | "peer"(있지만 점수 차가 작음) | "picks"(고른 곳이 하루에 들지 않음) | "noday"(본거지의 날이 모자람)},
 *   peer: {묵는 여행지: 당일치기였다면 본거지였을 곳}(why가 peer·picks·noday일 때) }
 */
export function dayTripPlan({ order = [], lodging = {}, score = null, oneWay = null, island = () => false, roomy = () => true, fits = null, limit = DAYTRIP_MAX_MIN, gap = BASE_GAP } = {}) {
  const setN = (id) => { const l = lodging && lodging[id], v = l ? l.nights : null; return v != null && v !== "" ? Number(v) : null; };
  const zero = (id) => setN(id) === 0, fixed = (id) => setN(id) > 0;
  const empty = { bases: {}, auto: {}, legs: {}, tight: {}, why: {}, peer: {} };
  if (!order.some((id) => !zero(id))) return empty;
  if (typeof score !== "function" || typeof oneWay !== "function") return { ...empty, bases: dayTripBases(order, lodging) };
  const at = new Map(order.map((id, i) => [id, i])), memo = new Map();
  const sc = (id) => { const v = score(id); return v != null && Number.isFinite(Number(v)) ? Number(v) : null; };
  const leg = (a, b) => {
    const k = a + ">" + b;
    if (!memo.has(k)) {
      const l = oneWay(a, b), min = l ? Number(l.min) : NaN; let v = null;
      if (Number.isFinite(min) && min > 0) { const allow = Number(l.allow) > 0 ? Number(l.allow) : 0; v = { mode: l.mode, min: Math.round(min), allow, total: Math.round(min) + allow, ground: l.mode !== "flight" && l.mode !== "ferry" }; }
      memo.set(k, v);
    }
    return memo.get(k);
  };
  const high = (a, b) => (sc(b) ?? -1) - (sc(a) ?? -1); // 점수가 높은 순
  const zeros = order.filter(zero), free = order.filter((id) => !zero(id) && !fixed(id)).sort((a, b) => high(a, b) || at.get(a) - at.get(b)), denied = new Set();
  for (;;) {
    const stays = order.filter(fixed), bases = {}, auto = {}, legs = {}, tight = {}, peer = {}, why = Object.fromEntries(stays.map((id) => [id, "fixed"]));
    const within = (d, pool) => pool.map((b) => ({ b, l: leg(b, d) })).filter((x) => x.l && x.l.ground && x.l.total <= limit).sort((x, y) => high(x.b, y.b) || x.l.total - y.l.total || at.get(x.b) - at.get(y.b));
    for (const d of free) {
      const s = sc(d);
      if (island(d)) { stays.push(d); why[d] = "island"; continue; }
      if (s == null) { stays.push(d); continue; }
      const top = within(d, stays.filter((b) => !island(b) && sc(b) != null && sc(b) > s))[0];
      if (!top) { stays.push(d); why[d] = "far"; continue; }
      const stop = sc(top.b) - s < gap - 1e-9 ? "peer" : !roomy(d, top.b, top.l) ? "picks" : denied.has(d) ? "noday" : null;
      if (stop) { stays.push(d); why[d] = stop; peer[d] = top.b; continue; }
      bases[d] = top.b; auto[d] = true; legs[d] = top.l;
    }
    const stayOrder = order.filter((id) => !zero(id) && !auto[id]), prev = zeros.length ? dayTripBases(stayOrder.concat(zeros).sort((a, b) => at.get(a) - at.get(b)), lodging) : {};
    for (const d of zeros) {
      const top = within(d, stayOrder)[0];
      if (top) { bases[d] = top.b; legs[d] = top.l; continue; }
      const near = stayOrder.map((b) => ({ b, l: leg(b, d) })).filter((x) => x.l).sort((x, y) => x.l.total - y.l.total || at.get(x.b) - at.get(y.b))[0];
      if (near) { bases[d] = near.b; legs[d] = near.l; tight[d] = true; } else bases[d] = prev[d]; // 구간을 모르면 순서에서 앞의 묵는 여행지(D-131)
    }
    const out = { bases: Object.fromEntries(order.filter((id) => bases[id] != null).map((id) => [id, bases[id]])), auto, legs, tight, why, peer };
    if (typeof fits !== "function" || !Object.keys(auto).length) return out;
    const miss = (fits(out.bases) || []).filter((id) => auto[id]);
    if (!miss.length) return out;
    denied.add(miss.sort((a, b) => high(b, a) || at.get(b) - at.get(a))[0]); // 날짜를 받지 못한 곳 가운데 점수가 가장 낮은 곳(같으면 순서가 뒤인 곳)을 묵는 여행지로 돌린다
  }
}

const ORDER_PIN_COST = 1e7; // 처음·마지막에 묶은 여행지가 그 자리에 없는 순서에 더하는 값(분). 실제 이동 합보다 훨씬 크다
export const ORDER_EXACT_MAX = 13; // 양끝을 정하지 않는 순서 찾기에서 모든 경우를 따지는 여행지 수의 상한(부분집합 2^13개. 추정: 그보다 많으면 가까운 곳부터 잇고 다듬는다)
/**
 * 들어오는 곳과 나가는 곳까지 넣은 가장 짧은 여행지 순서(4절 5항, D-139). 첫 여행지도 마지막 여행지도 정해 두지 않는다.
 * legMin(a, b): 두 여행지 사이의 분, startCost(id): 들어오는 공항에서 그 여행지까지의 분, endCost(id): 그 여행지에서 나가는 공항까지의 분(없으면 0).
 * 여행지가 ORDER_EXACT_MAX곳 이하면 모든 경우를 따져(부분집합마다 가장 짧은 값을 적어 가는 방법) 가장 짧은 순서를 찾고, 넘으면 가까운 곳부터 잇고 두 구간 바꾸기와 한 곳 옮기기로 다듬는다.
 * 원래 순서보다 짧아지지 않으면 원래 순서를 그대로 돌려준다.
 * first, last(D-154): 처음과 마지막에 두는 여행지. 주면 그 여행지를 그 자리에 묶고 나머지를 가장 짧게 잇는다(원래 순서가 묶음에 어긋나면 짧아지지 않아도 바꾼다).
 * order에 없는 값은 무시하고, 둘이 같은 여행지면 last를 무시한다
 */
export function routeOrder(order, legMin, { startCost = () => 0, endCost = () => 0, first = null, last = null } = {}) {
  const n = order.length; if (n <= 1) return [...order];
  const fi = first != null ? order.indexOf(first) : -1, li0 = last != null ? order.indexOf(last) : -1, li = li0 === fi ? -1 : li0;
  // 묶은 자리에 어긋나는 순서에는 큰 값을 더한다(어떤 이동 합보다 크다). 이동 합 자체는 routeCost로 센다
  const L = order.map((a) => order.map((b) => (a === b ? 0 : Number(legMin(a, b)) || 0))), S = order.map((id, i) => (Number(startCost(id)) || 0) + (fi >= 0 && i !== fi ? ORDER_PIN_COST : 0)), E = order.map((id, i) => (Number(endCost(id)) || 0) + (li >= 0 && i !== li ? ORDER_PIN_COST : 0));
  const cost = (o) => S[o[0]] + o.slice(1).reduce((s, j, k) => s + L[o[k]][j], 0) + E[o[o.length - 1]];
  const base = order.map((_, i) => i), c0 = cost(base);
  let best = base, bc = c0;
  if (n <= ORDER_EXACT_MAX) {
    const full = (1 << n) - 1, dp = new Float64Array((full + 1) * n).fill(Infinity), from = new Int8Array((full + 1) * n).fill(-1);
    for (let i = 0; i < n; i++) dp[(1 << i) * n + i] = S[i];
    for (let m = 1; m <= full; m++) for (let j = 0; j < n; j++) {
      const v = dp[m * n + j]; if (!(m & (1 << j)) || v === Infinity) continue;
      for (let k = 0; k < n; k++) { if (m & (1 << k)) continue; const m2 = m | (1 << k), c = v + L[j][k]; if (c < dp[m2 * n + k] - 1e-9) { dp[m2 * n + k] = c; from[m2 * n + k] = j; } }
    }
    let end = 0, ec = Infinity; for (let j = 0; j < n; j++) { const c = dp[full * n + j] + E[j]; if (c < ec - 1e-9) { ec = c; end = j; } }
    const o = []; for (let m = full, j = end; j >= 0;) { o.push(j); const pj = from[m * n + j]; m &= ~(1 << j); j = pj; }
    o.reverse(); if (o.length === n && ec < bc - 1e-9) { best = o; bc = ec; }
  } else {
    let s = 0; for (let i = 1; i < n; i++) if (S[i] < S[s] - 1e-9) s = i;
    let cur = [s]; const left = new Set(base); left.delete(s);
    while (left.size) { let bi = -1; for (const i of left) if (bi < 0 || L[cur[cur.length - 1]][i] < L[cur[cur.length - 1]][bi] - 1e-9) bi = i; cur.push(bi); left.delete(bi); }
    let cc = cost(cur);
    for (let pass = 0, improved = true; improved && pass < 50; pass++) {
      improved = false;
      for (let i = 0; i < n - 1; i++) for (let j = i + 1; j < n; j++) { const cand = [...cur.slice(0, i), ...cur.slice(i, j + 1).reverse(), ...cur.slice(j + 1)], c = cost(cand); if (c < cc - 1e-9) { cur = cand; cc = c; improved = true; } }
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { if (i === j) continue; const cand = [...cur]; const [x] = cand.splice(i, 1); cand.splice(j, 0, x); const c = cost(cand); if (c < cc - 1e-9) { cur = cand; cc = c; improved = true; } }
    }
    if (cc < bc - 1e-9) { best = cur; bc = cc; }
  }
  return best.map((i) => order[i]);
}
/** 순서 하나의 이동 시간 합(분): 들어오는 공항 → 첫 여행지, 여행지 사이, 마지막 여행지 → 나가는 공항. routeOrder와 같은 값을 쓴다 */
export function routeCost(order, legMin, { startCost = () => 0, endCost = () => 0 } = {}) {
  if (!order.length) return 0;
  return (Number(startCost(order[0])) || 0) + order.slice(1).reduce((s, id, i) => s + (Number(legMin(order[i], id)) || 0), 0) + (Number(endCost(order[order.length - 1])) || 0);
}

export const EARLY_LEAVE_MIN = 7 * 60; // 출국하는 날 여행지를 떠나기에 너무 이른 시각(분, 추정. D-154): 이보다 일찍 떠나야 하면 공항이 있는 도시에서 끝내는 쪽을 본다
/**
 * 처음과 마지막에 묶을 여행지(4절 5항, D-154). 공항이 있는 도시가 묵는 여행지에 있으면 입국 공항의 도시에서 시작하고 출국 공항의 도시에서 끝낸다.
 * 입국·출국 공항이 같은 도시(왕복)면 그 도시에서 시작한다. 다만 그렇게 두면 마지막 여행지에서 출국하는 날 EARLY_LEAVE_MIN보다 일찍 떠나야 하고,
 * 반대로 그 도시에서 끝내게 두었을 때 첫 여행지에 하루 마감(dayEnd) 전에 닿을 수 있으면 그 도시에서 끝낸다. 입국·출국 시각을 하나라도 모르면 시작에 둔다.
 * stays: 묵는 여행지 순서, cityIn·cityOut: 입국·출국 공항의 도시(고르지 않았으면 null), legMin·startCost·endCost: routeOrder와 같은 값,
 * timeIn·timeOut·dayEnd: "HH:MM"(없으면 null), procMin: 입국 절차(분), beforeMin: 출발 전 공항에 닿아 있어야 하는 시간(분).
 * 돌려주는 값 {first, last, round: 왕복인가, swap: 왕복인데 끝에 둔 경우}
 */
export function orderAnchors({ stays = [], cityIn = null, cityOut = null, legMin = () => 0, startCost = () => 0, endCost = () => 0, timeIn = null, timeOut = null, dayEnd = "22:00", procMin = ARRIVE_PROC_MIN, beforeMin = AIRPORT_BEFORE_MIN } = {}) {
  const has = (id) => id != null && stays.includes(id), a = has(cityIn) ? cityIn : null, b = has(cityOut) ? cityOut : null;
  if (stays.length < 2 || (!a && !b)) return { first: null, last: null, round: false, swap: false };
  if (a !== b) return { first: a, last: b, round: false, swap: false };
  if (timeIn && timeOut) {
    const ends = { startCost, endCost }, headFirst = routeOrder(stays, legMin, { ...ends, first: a }), tail = headFirst[headFirst.length - 1];
    const leave = toMin(timeOut) - beforeMin - (Number(endCost(tail)) || 0); // 그 도시에서 시작할 때 마지막 여행지를 떠나야 하는 시각
    if (leave < EARLY_LEAVE_MIN) {
      const tailLast = routeOrder(stays, legMin, { ...ends, last: a }), head = tailLast[0];
      const arrive = toMin(timeIn) + procMin + (Number(startCost(head)) || 0); // 그 도시에서 끝낼 때 첫 여행지에 닿는 시각
      if (arrive <= toMin(dayEnd || "22:00")) return { first: null, last: a, round: true, swap: true };
    }
  }
  return { first: a, last: null, round: true, swap: false };
}

/**
 * 이동 시간 합이 가장 작은 여행지 순서. legMin(a, b): 두 여행지 사이의 분. 같으면 원래 순서를 지킨다.
 * ends({startCost, endCost})를 주면 들어오는 공항과 나가는 공항까지 넣어 양끝을 정하지 않고 찾는다(routeOrder, D-139). 주지 않으면 전처럼 첫 여행지를 그대로 둔다
 */
export function shortestOrder(order, legMin, ends = null) {
  if (ends) return routeOrder(order, legMin, ends);
  const n = order.length; if (n <= 2) return [...order];
  const cost = (o) => { let s = 0; for (let i = 1; i < o.length; i++) s += legMin(o[i - 1], o[i]); return s; };
  let best = [...order], bc = cost(best);
  const first = order[0], rest = order.slice(1);
  if (n <= PERMUTE_MAX) {
    const walk = (left, acc) => {
      if (!left.length) { const o = [first, ...acc], c = cost(o); if (c < bc - 1e-9) { bc = c; best = o; } return; }
      for (let i = 0; i < left.length; i++) walk([...left.slice(0, i), ...left.slice(i + 1)], [...acc, left[i]]);
    };
    walk(rest, []);
    return best;
  }
  // 여행지가 많으면 가까운 곳부터 잇고(nearest neighbour) 두 구간 바꾸기(2-opt)로 다듬는다
  const o = [first], left = [...rest];
  while (left.length) { let bi = 0; for (let i = 1; i < left.length; i++) if (legMin(o[o.length - 1], left[i]) < legMin(o[o.length - 1], left[bi]) - 1e-9) bi = i; o.push(left.splice(bi, 1)[0]); }
  let cur = o, cc = cost(cur);
  for (let pass = 0, improved = true; improved && pass < 50; pass++) {
    improved = false;
    for (let i = 1; i < n - 1; i++) for (let j = i + 1; j < n; j++) {
      const cand = [...cur.slice(0, i), ...cur.slice(i, j + 1).reverse(), ...cur.slice(j + 1)], c = cost(cand);
      if (c < cc - 1e-9) { cur = cand; cc = c; improved = true; }
    }
  }
  return cc < bc - 1e-9 ? cur : best;
}

/** 들를 만한 곳(E2 4절 5항): 두 여행지를 잇는 길 가까이 있는 다른 여행지. 섬이 끼면 없다. 참고 순위순 */
export function stopovers(a, b, destinations, exclude = []) {
  if (!a || !b || a.kind === "island" || b.kind === "island") return [];
  const ex = new Set(exclude), d = hav(a.lat, a.lon, b.lat, b.lon);
  return destinations.filter((c) => c.dest && c.kind !== "island" && !ex.has(c.id) && c.id !== a.id && c.id !== b.id)
    .map((c) => ({ c, da: hav(a.lat, a.lon, c.lat, c.lon), db: hav(c.lat, c.lon, b.lat, b.lon) }))
    .filter((x) => x.da > STOPOVER.minM && x.db > STOPOVER.minM && x.da + x.db <= d * STOPOVER.detour)
    .sort((x, y) => (x.c.dest.rank ?? 9999) - (y.c.dest.rank ?? 9999) || x.c.id.localeCompare(y.c.id)).slice(0, STOPOVER.max).map((x) => x.c);
}

/**
 * 전체 일정 대안(R-06, E2 4절 5항, D-051). 안 하나는 기준 하나와 그 기준에 맞춘 순서·일수·추천 기준의 조합이다.
 * leg(a, b): 두 여행지 사이의 이동(E3 도시 간 최적안, D-097) { mode, min, estimate }. cityOf(id): 여행지 레코드(들를 만한 곳에 쓴다).
 * 돌려주는 값: [{ key, title, basis, order, days, nights, balance, legs, travelMin, estimateLegs, longLegs, overPicked, overDays?, same }]. 여행지가 한 곳이면 빈 배열.
 * overDays(needDays를 줬을 때만, D-150): {여행지: 고른 곳에 필요한 일수에서 그 안이 준 날을 뺀 값(1 이상)}. 이때 overPicked는 빈 객체다
 * 당일치기(D-131): dayTrips({당일치기 여행지: 본거지}, dayTripBases의 값)가 있으면 묵는 여행지만으로 순서와 일수를 정하고, 당일치기 여행지는 본거지 바로 뒤에 둔다(일수 0, 박 수 0).
 * 구간(legs)과 이동 시간 합은 묵는 여행지 사이만 센다(당일치기 왕복은 모든 안에서 같다). known·picked·fixed는 묵는 여행지의 값이다. 본거지의 일수에는 당일치기 날이 들어 있다(stayDays).
 * 묵는 여행지가 한 곳이면 빈 배열.
 * hosts({들렀다 가는 곳: 그날 밤을 묵는 다음 숙박지}, onwardTrips의 to. D-163): 그 하루는 본거지가 아니라 그 숙박지의 일수에 얹어 센다(지금 순서의 값이다. 순서가 다른 안에서도 같은 숙박지에 얹는다)
 * edgeOf(묵는 여행지 순서) → {needDays, edgeMin, edgeMust}(edgeDays의 값, D-151·D-152): 주면 안마다 그 안의 순서로 필요한 일수와 첫·마지막 여행지의 최소 일수를 다시 센다
 * (순서가 달라지면 입국한 날과 출국하는 날을 받는 여행지가 달라진다). 이때 이동 최소안의 일수도 그 순서로 다시 나눈다. 주지 않으면 전과 같다(needDays를 모든 안에 쓴다)
 */
export function tripAlternatives({ order: order0, totalDays, picked = {}, known = {}, tasteKnown = {}, fixed = {}, tastes = [], leg, dayCapacity = 6, destinations = [], cityOf = () => null, dayTrips = {}, hosts = {}, ends = null, needDays: needDays0 = null, edgeOf = null }) {
  const order = order0.filter((id) => !(id in dayTrips)), trips = order0.filter((id) => id in dayTrips);
  if (order.length < 2) return [];
  const spread = (o) => (trips.length ? o.flatMap((id) => [id, ...trips.filter((d) => dayTrips[d] === id)]) : o); // 당일치기 여행지를 본거지 바로 뒤에
  const tripCount = Object.fromEntries(order.map((id) => [id, trips.filter((d) => hosts[d] == null && dayTrips[d] === id).length])); // 본거지로 돌아오는 당일치기
  const passCount = Object.fromEntries(order.map((id) => [id, trips.filter((d) => hosts[d] === id).length])); // 들렀다 가는 곳(D-163): 그날 밤을 묵는 다음 숙박지에 얹는다
  const own = (id, days) => Math.max(0, (days[id] || 0) - (fixed[id] == null ? tripCount[id] + passCount[id] : 0)); // 당일치기 날과 들렀다 가는 날을 뺀 자기 날
  const memo = new Map();
  const legC = (a, b) => { const k = a + ">" + b; if (!memo.has(k)) memo.set(k, leg(a, b) || { mode: null, min: 0, estimate: true }); return memo.get(k); };
  const make = (key, title, basis, o, days, balance, needDays = needDays0) => {
    const legs = o.slice(1).map((id, i) => { const l = legC(o[i], id); return { from: o[i], to: id, mode: l.mode, min: l.min, estimate: !!l.estimate }; });
    const longLegs = legs.filter((l) => l.min > LONG_LEG_MIN).map((l) => ({ ...l, stopovers: stopovers(cityOf(l.from), cityOf(l.to), destinations, o).map((c) => c.id) }));
    // 넘침(D-150): needDays를 주면 시간 기준이다. 고른 곳에 필요한 일수(D-141)가 그 안이 준 날보다 많은 여행지와 모자라는 날 수(overDays). 주지 않으면 전처럼 곳 수 기준(overPicked)
    const overDays = needDays ? Object.fromEntries(o.map((id) => [id, Math.max(0, Math.ceil(Number(needDays[id]) || 0) - own(id, days))]).filter(([, v]) => v > 0)) : null;
    const overPicked = needDays ? {} : Object.fromEntries(o.map((id) => [id, Math.max(0, (picked[id] || 0) - own(id, days) * dayCapacity)]).filter(([, v]) => v > 0));
    const zero = Object.fromEntries(trips.map((id) => [id, 0]));
    return { key, title, basis, order: key === "base" ? order0 : spread(o), days: { ...days, ...zero }, nights: { ...daysToNights(o, days), ...zero }, balance, legs, travelMin: legs.reduce((s, l) => s + l.min, 0), estimateLegs: legs.filter((l) => l.estimate).length, longLegs, overPicked, ...(overDays ? { overDays } : {}), ...(trips.length ? { dayTrips: { ...dayTrips } } : {}) };
  };
  const edgeArgs = (e) => (e ? { edgeMin: e.edgeMin || {}, edgeMust: e.edgeMust ?? null } : {});
  const eBase = edgeOf ? edgeOf(order) : null, needBase = eBase ? eBase.needDays || {} : needDays0; // 고른 순서에서의 필요한 일수와 가장자리 최소 일수
  const baseDays = stayDays({ order, totalDays, picked, known, fixed, dayCapacity, tripCount, passCount, needDays: needBase, ...edgeArgs(eBase) }).days;
  const short = shortestOrder(order, (a, b) => legC(a, b).min, ends); // ends: 들어오는 공항과 나가는 공항까지의 분(D-139). 없으면 첫 여행지를 그대로 둔다
  const eShort = edgeOf ? edgeOf(short) : null, needShort = eShort ? eShort.needDays || {} : needDays0; // 이동이 가장 짧은 순서에서의 값
  const moveDays = eShort ? stayDays({ order: short, totalDays, picked, known, fixed, dayCapacity, tripCount, passCount, needDays: needShort, ...edgeArgs(eShort) }).days : baseDays;
  const byWeight = (w) => stayDays({ order: short, totalDays, known: w, tripCount, passCount, ...edgeArgs(eShort) }).days; // 무게에 비례(당일치기가 없으면 splitDays와 같다)
  const out = [
    make("base", "기본안", "고른 순서와 기본 일수", order, baseDays, "balance", needBase),
    make("move", "이동 최소안", "도시 간 이동 시간을 줄인다", short, moveDays, "balance", needShort),
    make("landmark", "대표 명소안", "알려진 곳이 많은 여행지에 더 머문다", short, byWeight(known), "landmark", needShort),
  ];
  if (tastes.length) out.push(make("taste", "취향안", "고른 취향에 맞는 곳이 많은 여행지에 더 머문다", short, byWeight(tasteKnown), "other", needShort));
  const sig = (a) => a.order.join(",") + "|" + a.order.map((id) => a.days[id]).join(",");
  return out.map((a, i) => ({ ...a, same: i > 0 && sig(a) === sig(out[0]) }));
}

/** 숙박 구역(R-10): 선택·추천 장소의 중앙값 좌표에서 1.5km 안 구역 중 숙박 수 상위 3 */
export function lodgingZones(city, focusPlaces) {
  const pts = focusPlaces.length ? focusPlaces : [{ lat: city.lat, lon: city.lon }];
  const med = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
  const lat = med(pts.map((p) => p.lat)), lon = med(pts.map((p) => p.lon));
  // 섬 여행지(D-030)는 장소가 섬 전체에 흩어져 있으므로 거리 제한 없이 숙박이 많은 구역을 제안한다
  const island = city.kind === "island";
  const zones = (city.districts || []).map((d) => ({ ...d, dist: hav(lat, lon, d.lat, d.lon) })).filter((d) => island ? d.lodging > 0 : d.dist <= 1500)
    .sort((a, b) => b.lodging - a.lodging || a.dist - b.dist).slice(0, 3)
    .map((d) => ({ id: d.id, name: d.n, kind: d.kind, lodging: d.lodging, dist: Math.round(d.dist), reason: `숙박 ${d.lodging}곳 · 추천 장소 중심에서 ${d.dist >= 1000 ? (d.dist / 1000).toFixed(1) + "km" : Math.round(d.dist) + "m"}` }));
  return { center: { lat, lon }, zones, fallback: zones.length === 0 ? { lat: city.lat, lon: city.lon, radius: 1000, reason: "구역 데이터 없음. 도시 중심 반경 1km" } : null };
}

export const PV_TOP_SHARE = 0.1; // 예약 권장 규칙의 "조회수 상위 10%"(4절 7항, D-025 (e))
export const PV_TOP_MIN_COUNT = 10; // 조회수가 있는 곳이 이보다 적은 여행지에서는 조회수 조건을 쓰지 않는다(D-112. 추정)
/**
 * 예약 권장 규칙의 조회수 경계값(4절 7항, D-112): 장소들(한 여행지의 1등급) 가운데 월 조회수(영어 + 스페인어)가 있는 곳의 상위 10% 경계값.
 * 상위 10%의 곳 수는 내림한다(10~19곳이면 1곳, 20~29곳이면 2곳). 조회수가 있는 곳이 10곳 미만이면 0(조건을 쓰지 않는다)
 */
export function pvTop10Of(places) {
  const v = (places || []).map((p) => (p.pop?.pv?.en ?? 0) + (p.pop?.pv?.es ?? 0)).filter((x) => x > 0).sort((a, b) => b - a);
  return v.length < PV_TOP_MIN_COUNT ? 0 : v[Math.floor(v.length * PV_TOP_SHARE) - 1];
}
/** 예약 필요 여부(R-18, E2 4절 7항): 클로드 제안 규칙. 사용자가 확정한다. pvTop10: 그 여행지의 조회수 경계값(pvTop10Of. 0이면 조회수 조건을 쓰지 않는다) */
export function reservationHint(p, { pvTop10 = 0 } = {}) {
  const paid = p.price && !p.price.free && (p.price.eur ?? 0) > 0;
  const kind = (c) => p.cat.includes(c);
  const views = (p.pop?.pv?.en ?? 0) + (p.pop?.pv?.es ?? 0);
  if (p.osm_tags?.reservation === "required") return { level: "required", label: "예약 필요", reason: "OSM reservation=required" };
  if (paid && (kind("museum") || kind("heritage")) && ((p.her && p.her.length) || (pvTop10 && views >= pvTop10))) return { level: "recommended", label: "예약 권장", reason: "유료 입장이고 박물관·유적이며 유산 지정 또는 조회수 상위" };
  if (kind("restaurant") && p.price?.tier === "고가") return { level: "recommended", label: "예약 권장", reason: "고가 식당" };
  return { level: "none", label: "불필요(추정)", reason: "규칙에 해당 없음" };
}
