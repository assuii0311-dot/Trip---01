// 2판 여행 만들기·고치기 시트에 보일 값을 만드는 순수 함수(T-078 7단계). docs/03-screen-flow.md 2판 "여행 만들기·고치기 시트"·4.2~4.4, docs/04-design-rules.md 2판 5절·10절.
// 달력 띠(주 단위 줄, 두 번 눌러 범위), 기간 글, 여행지 후보(지도의 도시 점), 취향에 맞는 도시와 이유, "모든 여행지" 목록의 검색과 지역 묶음, "더 정하기"의 요약 줄, 맨 아래 단추의 동작.
// 1판에서 복사(T-078): screens/s1_input.js의 예산·식사 선택지와 기본값, 여행지 목록·검색(util/destinations.js의 함수를 그대로 쓴다), 취향 추천 이유의 글(D-059).
// DOM과 네트워크를 모른다(규칙 11). 테스트는 tests/app/ui2_trip.test.js
import { destinationList, filterDestinations, searchOthers, searchByPlace, searchAreas, searchRegions, tasteReasons, isPopular } from "../util/destinations.js";
import { destName, isIsland } from "../data/dest.js";
import { placeName } from "../data/places.js";
import { dateParts, periodTitle, localName } from "./model.js";
import { cityIntro } from "./placesmodel.js";
import { LICENSES, charmView } from "./placemodel.js";
import { validateTrip } from "../state/store.js";
import { PACE_ACTIVE_MIN, paceOf } from "../engines/e2.js";
import { isCarTrip, PARAMS as E3_PARAMS } from "../engines/e3.js";

/** 기간 한도(일). state/store.js validateTrip과 같은 값(1~30일) */
export const MAX_DAYS = 30;
/** 달력에 그리는 주 수(추정: 1년 남짓이면 여행 계획에 충분하다. 고른 기간이 더 뒤면 그 주까지 늘린다) */
export const CAL_WEEKS = 56;
/** 1판 S1에서 복사(T-078): 예산 수준과 식사 형태의 선택지 */
export const BUDGET = [["low", "저가"], ["mid", "중가"], ["high", "고가"]];
export const MEALS = [["light", "가볍게"], ["normal", "보통"], ["drink", "반주"], ["snack", "간식 포함"]];
/** 식사의 양: "가볍게"와 "보통"은 하나만 고른다(D-123). 일정(e4.mealSlots)과 비용(e6)은 "가볍게"가 있으면 그것만 읽고 "보통"은 읽지 않는다 */
export const MEAL_SIZE = ["light", "normal"];
/** 그 여행의 식사 값. 예전에 둘 다 골라 저장한 여행은 엔진이 읽는 대로 "가볍게"만 남겨 보인다(저장된 값은 바꾸지 않는다). 다른 값과 순서는 그대로다 */
export function mealsOf(trip = {}) {
  const m = trip && Array.isArray(trip.meals) ? trip.meals : [];
  return m.includes("light") && m.includes("normal") ? m.filter((k) => k !== "normal") : m;
}
/** 식사 단추를 누른 뒤의 값. 양("가볍게"·"보통")은 누른 쪽만 남는다(이미 고른 쪽을 다시 누르면 그대로다). 반주와 간식은 켜고 끈다 */
export function toggleMeal(meals, k) {
  const cur = mealsOf({ meals });
  if (MEAL_SIZE.includes(k)) return cur.includes(k) ? cur : [...cur.filter((x) => !MEAL_SIZE.includes(x)), k];
  return cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k];
}
/** 여행 강도(E2 4절 4항, D-116, D-141): 하루에 관람과 시내 이동에 쓰는 시간. 추천하는 양과 여행지별 날 수 제안에 쓴다 */
export const PACE = [["relaxed", "여유"], ["normal", "보통"], ["packed", "빡빡"]];
export const PACE_HINT = "강도는 하루에 관람과 시내 이동에 쓰는 시간입니다(식사와 도시 사이 이동은 따로). 오래 머무는 곳이 많으면 추천하는 곳 수가 줄고, 잠깐 보는 곳이 많으면 늡니다. 이미 고른 장소는 그대로이고, 일정에는 시간이 되는 만큼 넣습니다.";
/** 시간 글 "7시간 30분" → 강도 단추에 맞게 짧게 "7.5시간" */
const paceHours = (min) => `${Number.isInteger(min / 60) ? min / 60 : (min / 60).toFixed(1)}시간`;
/** 강도 단추의 글 "보통 7.5시간" */
export const paceLabel = (k) => `${(PACE.find(([x]) => x === k) || [null, k])[1]} ${paceHours(PACE_ACTIVE_MIN[k] || 0)}`;
/** 이동 방식(E3 4절 7항, D-132): 값이 없는 여행은 대중교통·택시다 */
export const TRANSPORT = [["transit", "대중교통·택시"], ["car", "차(렌터카·자가용)"]];
export const transportOf = (trip) => (isCarTrip(trip) ? "car" : "transit");
export const TRANSPORT_HINT = `차를 고르면 도시 사이는 차량을 먼저 보이고, 도시 안의 먼 구간은 택시 대신 차량과 주차 여유 ${E3_PARAMS.parkMin}분(어림값)으로 잡습니다. 렌터카·연료·통행료·주차비는 예상 비용에 넣지 않습니다.`;
/** "모든 여행지" 목록의 종류 거르기(1판 S1의 전체·도시·섬) */
export const DEST_KINDS = [["all", "전체"], ["city", "도시"], ["island", "섬"]];
/**
 * 자치 지방(regions.json.gz의 community)의 한글 이름(T-086, D-087). 기준 데이터에는 현지어 이름만 있다.
 * 장소 설명(places_ko.jsonl, 2026-12-07)에서 가장 많이 쓰인 꼴을 따랐다. 발렌시아주(4회)/발렌시아 지방(3회), 무르시아 지방(5회)/무르시아주(1회)는 쓰임이 적어 기준이 약하다(추정).
 * 여행지가 있는 17곳만 적었다. 없는 곳은 현지어 이름으로 보인다
 */
export const REGION_KO = {
  Q5705: "카탈루냐", Q5783: "안달루시아", Q5720: "발렌시아주", Q5813: "카나리아 제도", Q5739: "카스티야 이 레온", Q3908: "갈리시아",
  Q4040: "아라곤", Q5756: "마드리드 자치주", Q3995: "바스크 지방", Q107356467: "발레아레스 제도", Q3934: "아스투리아스", Q5777: "에스트레마두라",
  Q3946: "칸타브리아", Q5748: "카스티야라만차", Q5727: "라 리오하", Q4018: "나바라", Q5772: "무르시아 지방",
};

const DAY_MS = 86400000;
const utc = (iso) => { const p = dateParts(iso); return p ? Date.UTC(p.y, p.m - 1, p.d) : NaN; };
const isoOf = (t) => new Date(t).toISOString().slice(0, 10);

/** 날짜 더하기(UTC로 계산해 시간대와 무관). 읽을 수 없으면 "" */
export function addDays(iso, n) { const t = utc(iso); return Number.isFinite(t) ? isoOf(t + n * DAY_MS) : ""; }
/** b − a(일). 읽을 수 없으면 NaN */
export function dayDiff(a, b) { return Math.round((utc(b) - utc(a)) / DAY_MS); }
/** 그 날이 든 주의 일요일(달력 줄은 일요일부터, 시안 B2) */
export function weekStart(iso) { const t = utc(iso); if (!Number.isFinite(t)) return ""; return isoOf(t - new Date(t).getUTCDay() * DAY_MS); }
/** 기기의 오늘(지역 시각 기준) "YYYY-MM-DD" */
export function localToday(now = new Date()) {
  const p = (v) => String(v).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

/**
 * 달력 띠의 주 줄(문서 03 2판: 달력 띠, 위아래로 다른 주). today·start·pending 가운데 가장 이른 날의 주부터 weeks주,
 * 고른 끝날이 그보다 뒤면 그 주와 한 주를 더 그린다. 돌려주는 값: [[일요일 … 토요일 "YYYY-MM-DD"] …]
 */
export function calendarWeeks({ today, start = "", end = "", pending = "", weeks = CAL_WEEKS } = {}) {
  const from = [today, start, pending].filter((x) => dateParts(x)).sort()[0];
  if (!from) return [];
  const first = weekStart(from);
  const lastNeed = [end, start, pending].filter((x) => dateParts(x)).sort().pop();
  const need = lastNeed ? Math.floor(dayDiff(first, weekStart(lastNeed)) / 7) + 2 : 0;
  const n = Math.max(weeks, need);
  const out = [];
  for (let w = 0; w < n; w++) { const row = []; for (let k = 0; k < 7; k++) row.push(addDays(first, w * 7 + k)); out.push(row); }
  return out;
}
/** 그 날이 든 주 줄의 번호(없으면 −1) */
export function weekIndexOf(weeks, iso) {
  if (!weeks.length || !dateParts(iso)) return -1;
  const i = Math.floor(dayDiff(weeks[0][0], iso) / 7);
  return i >= 0 && i < weeks.length ? i : -1;
}
/** 달력 칸의 읽는 이름: "2027년 5월 1일 토요일" */
export function dateLabel(iso) {
  const p = dateParts(iso);
  return p ? `${p.y}년 ${p.m}월 ${p.d}일 ${p.dow}요일` : "";
}
/** 주 줄의 달을 대표하는 날: 그 줄에서 달이 시작하면(1일) 그 날, 아니면 줄의 첫날(일요일) */
export function rowMonthDay(row = []) {
  return row.find((d) => /-01$/.test(d)) || row[0] || "";
}
/** 달력 머리의 달 표시: 올해면 "12월", 다른 해면 "27년 1월"(기간 줄의 왼쪽 작은 글, 지금 보이는 주의 달) */
export function monthCaption(iso, today) {
  const p = dateParts(iso), t = dateParts(today);
  if (!p) return "";
  return t && t.y === p.y ? `${p.m}월` : `${String(p.y).slice(-2)}년 ${p.m}월`;
}

/**
 * 달력 날짜 누르기(문서 03 4.7절, D-105. 그 전에는 시안 B2대로 늘 두 번 눌러 범위를 골랐다).
 * sel: {start, end, pending, again}. start·end는 계획의 기간, pending은 첫날만 고른 상태(계획에는 아직 쓰지 않는다), again은 "기간 다시 고르기"를 누른 상태.
 * - 첫날만 고른 동안: 첫날과 같거나 뒤를 누르면 범위를 정한다(같은 날이면 당일). 첫날보다 앞을 누르면 그 날이 새 첫날이다.
 * - 기간이 있고 다시 고르는 중이 아니면: 한 번 눌러 가까운 쪽 끝을 그 날로 옮긴다. 기간 앞은 첫날, 뒤는 끝날이 늘어나고,
 *   기간 안은 가까운 쪽 끝(거리가 같으면 끝날)이 옮겨진다. 첫날이나 끝날 자체를 누르면 바뀌지 않는다(range null, moved null).
 * - 기간이 없거나 다시 고르는 중이면: 첫 누름은 pending(첫날).
 * 범위가 max일을 넘으면 정하지 않고 error "long"(고르던 것은 그대로 둔다).
 * 돌려주는 값: {pending, range: {start, end} | null, error: null | "long", moved: null | "start" | "end" | "both"}(moved: 한 번 눌러 옮긴 끝. 차례로 골라 정한 범위는 "both")
 */
export function pickDay(sel = {}, iso, max = MAX_DAYS) {
  const p = sel.pending || "";
  if (!dateParts(iso)) return { pending: p, range: null, error: null, moved: null };
  if (p) {
    if (iso < p) return { pending: iso, range: null, error: null, moved: null };
    if (dayDiff(p, iso) + 1 > max) return { pending: p, range: null, error: "long", moved: null };
    return { pending: "", range: { start: p, end: iso }, error: null, moved: "both" };
  }
  const s = sel.start || "", e = sel.end || "";
  if (sel.again || !dateParts(s) || !dateParts(e) || e < s) return { pending: iso, range: null, error: null, moved: null };
  const moved = iso < s ? "start" : iso > e ? "end" : dayDiff(s, iso) < dayDiff(iso, e) ? "start" : "end";
  const range = moved === "start" ? { start: iso, end: e } : { start: s, end: iso };
  if (range.start === s && range.end === e) return { pending: "", range: null, error: null, moved: null };
  if (dayDiff(range.start, range.end) + 1 > max) return { pending: "", range: null, error: "long", moved: null };
  return { pending: "", range, error: null, moved };
}
/** 기간이 바뀐 뒤의 알림 글(문서 03 4.7절): "끝날을 바꿨습니다: 6월 9일(수) · 4박 5일". moved: pickDay의 값(차례로 골라 정했으면 "both") */
export function periodChangeText(range = {}, moved = "both") {
  const nd = nightsDays(range.start, range.end);
  if (!nd) return "";
  if (moved === "start" || moved === "end") return `${moved === "start" ? "첫날" : "끝날"}을 바꿨습니다: ${periodTitle(range[moved], range[moved])} · ${nd}`;
  return `기간을 바꿨습니다: ${periodTitle(range.start, range.end)} · ${nd}`;
}
/** 달력 아래 안내 줄(문서 03 4.7절): 기간이 있을 때의 한 번 누르기 안내, 다시 고르는 중의 안내. 기간이 없으면 빈 문자열 */
export const CAL_NOTE = { move: "날짜를 누르면 첫날과 끝날 가운데 가까운 쪽이 그 날로 바뀝니다.", again: "\"기간 다시 고르기\"를 눌렀습니다. 첫날과 끝날을 차례로 누르세요." };
export function calendarNote({ start = "", end = "", again = false } = {}) {
  if (!(dateParts(start) && dateParts(end) && end >= start)) return "";
  return again ? CAL_NOTE.again : CAL_NOTE.move;
}
/** 달력의 읽는 이름(읽기 프로그램): 기간이 있고 다시 고르는 중이 아니면 한 번 누르기 안내 */
export function calendarLabel({ start = "", end = "", again = false, pending = "" } = {}) {
  const one = !again && !pending && dateParts(start) && dateParts(end) && end >= start;
  return `달력, 위아래로 밀어 다른 주. ${one ? "날짜를 누르면 첫날과 끝날 가운데 가까운 쪽이 그 날로 바뀝니다" : "첫날과 끝날을 차례로 누릅니다"}`;
}
/** 기간이 30일을 넘을 때의 안내(달력 아래). first: 첫날만 고른 상태에서 넘쳤는가 */
export function longPeriodText(first = true, max = MAX_DAYS) {
  return first ? `기간은 ${max}일까지입니다. 첫날에서 ${max}일 안의 날을 끝날로 고르세요.` : `기간은 ${max}일까지입니다. 더 가까운 날을 누르거나 "기간 다시 고르기"로 첫날부터 다시 고르세요.`;
}
/** 여행지를 넣은 뒤 그 여행지의 추천을 담을지 묻는가(문서 03 4.7절, D-105): 고른 장소나 일정이 있는 여행에서만. 새 여행은 맨 아래 "장소 고르러 가기"가 안내한다 */
export function offersRecs({ selectionCount = 0, hasItinerary = false } = {}) {
  return selectionCount > 0 || !!hasItinerary;
}
/** 묻는 알림의 글: 방금 띄운 "N번째 여행지로 고름 · 톨레도" 뒤에 붙인다. 앞 글이 문장으로 끝났으면(당일치기로 잡았다는 알림, D-161) 마침표를 겹쳐 찍지 않는다 */
export function offerText(base, n) {
  return `${String(base).replace(/\.$/, "")}. 추천 ${n}곳을 담을까요?`;
}
/** 추천을 담은 뒤의 알림 글. 일정이 있으면 다시 만들어야 들어간다는 것을 알린다 */
export function offerDoneText(name, n, hasItinerary = false) {
  return `${name} 추천 ${n}곳을 담았습니다.${hasItinerary ? " \"일정 다시 만들기\"를 누르면 일정에 들어갑니다." : ""}`;
}
/** 당일치기로 다녀올지 묻는 기준(D-131, 추정): 이미 고른 묵는 여행지에서 편도(이동 + 역·공항을 오가는 여유) 120분 이내. 자동으로 잡는 기준(e2.DAYTRIP_MAX_MIN, D-161)과 같은 값이다 */
export const DAYTRIP_ASK_MIN = 120;
/**
 * 그 여행지를 어느 여행지에서 당일치기로 다녀올 만한가(D-131). stays: 이미 고른 묵는 여행지(여행 순서), oneWay(id): 그 여행지에서 새 여행지까지 편도 분
 * ({mode, min, allow}. 계산할 수 없으면 null). 편도(min + allow)가 limit분 이내인 곳 가운데 가장 가까운 곳(같으면 여행 순서가 앞선 곳). 없으면 null.
 * score(id)를 주면(본거지 점수, D-161) 그 가운데 점수가 가장 높은 곳을 고르고, 점수가 같거나 없을 때만 가까운 곳을 고른다(넣은 뒤에 잡히는 본거지와 같게).
 * 돌려주는 값: {base, mode, min, allow, total}
 */
export function dayTripOffer(stays = [], oneWay = () => null, limit = DAYTRIP_ASK_MIN, score = null) {
  const sc = (id) => { const v = typeof score === "function" ? score(id) : null; return v != null && Number.isFinite(Number(v)) ? Number(v) : -1; };
  let best = null;
  for (const id of stays) {
    const l = oneWay(id); if (!l || !Number.isFinite(l.min) || !(l.min > 0)) continue;
    const allow = Number(l.allow) > 0 ? Number(l.allow) : 0, total = Math.round(l.min) + allow;
    if (total <= limit && (!best || sc(id) > sc(best.base) || (sc(id) === sc(best.base) && total < best.total))) best = { base: id, mode: l.mode, min: Math.round(l.min), allow, total };
  }
  return best;
}
/** "당일치기로 갈 만한 곳" 묶음이 처음 보이는 줄 수(D-134, 추정). 더 있으면 "N곳 모두 보기"로 펼친다 */
export const DAYTRIP_CAND_SHOWN = 6;
/**
 * 당일치기로 갈 만한 곳(D-134): 여행지 목록의 도시 가운데 아직 고르지 않았고, 묵는 여행지에서 편도(이동 + 여유) limit분 이내인 곳. 인기순(dest.rank).
 * dests: 여행지 목록(도시 레코드), picked: 이미 고른 여행지 ID, stays: 묵는 여행지 ID(여행 순서), oneWay(baseId, dest): 편도 {mode, min, allow} 또는 null(비행기·배는 null로 넘긴다).
 * 섬 여행지와 섬 안의 곳은 넣지 않는다. score(id): 본거지 점수(D-161). 주면 닿는 묵는 여행지 가운데 점수가 높은 곳을 본거지로 적는다. 돌려주는 값: [{id, base, mode, min, allow, total}]
 */
export function dayTripCandidates({ dests = [], picked = [], stays = [], oneWay = () => null, limit = DAYTRIP_ASK_MIN, score = null } = {}) {
  if (!stays.length) return [];
  const taken = new Set(picked), out = [];
  for (const c of dests) {
    if (!c || !c.dest || taken.has(c.id) || c.kind === "island" || c.island) continue;
    const hit = dayTripOffer(stays, (id) => oneWay(id, c), limit, score);
    if (hit) out.push({ id: c.id, rank: c.dest.rank || 1e9, ...hit });
  }
  return out.sort((a, b) => a.rank - b.rank || a.total - b.total || (a.id < b.id ? -1 : 1)).map(({ rank, ...x }) => x);
}
/** 후보 줄의 표시 글: "마드리드에서 기차 25분 + 여유 1시간"(하루 화면의 이동 줄과 같은 꼴). 여유가 없는 수단은 앞부분만. leg: "기차 25분", allow: 역·공항을 오가는 여유의 글(없으면 "") */
export function dayTripCandNote(baseName, leg, allow = "") {
  return `${baseName}에서 ${leg}${allow ? ` + 여유 ${allow}` : ""}`;
}
export const DAYTRIP_CAND_NOTE = "고른 여행지에 묵으면서 편도 2시간 안에 다녀올 수 있는 곳입니다(어림값). 넣으면 더 큰 여행지에 묵으면서 다녀오는 당일치기로 잡거나, 그렇게 할지 묻습니다.";
/**
 * 당일치기를 묻는 알림의 글: 방금 띄운 "N번째 여행지로 고름 · 세고비아" 뒤에 붙인다. leg: "기차 25분"(수단과 시간), total: 여유를 넣은 편도 분의 글("1시간 25분").
 * 여유가 없는 수단(차량)은 total을 비워 넘긴다: 같은 시간을 두 번 적지 않고 "차량 36분(편도)"로 적는다(D-133)
 */
export function dayTripAskText(base, baseName, leg, total = "") {
  const how = total ? `${leg}(역·공항을 오가는 여유를 넣어 편도 약 ${total})` : `${leg}(편도)`;
  return `${base}. ${baseName}에서 ${how}입니다. ${baseName}에 묵으면서 당일치기로 다녀올까요?`;
}
/**
 * 넣은 여행지를 자동으로 당일치기로 잡았다는 알림 글(D-161): 방금 띄운 "N번째 여행지로 고름 · 세고비아" 뒤에 붙인다. leg: "기차 25분". "묵기로" 단추와 함께 띄운다
 */
export function dayTripAutoText(base, baseName, leg) {
  return `${base}. ${baseName}에서 ${leg}이라 ${baseName}에 묵으면서 다녀오는 당일치기로 잡았습니다.`;
}
/** 넣은 여행지가 본거지가 되어 이미 고른 여행지가 당일치기로 바뀌었다는 알림 글(D-161). name: 넣은 여행지, trips: 당일치기로 바뀐 여행지 이름들 */
export function dayTripHubText(base, name, trips = []) {
  const list = trips.join(", ");
  return `${base}. 가까운 ${josa(list, ["은", "는"])} ${name}에 묵으면서 다녀오는 당일치기로 바뀌었습니다. 숙박에서 박 수를 늘리면 묵는 여행지로 돌아갑니다.`;
}
/** 자동으로 잡힌 당일치기를 "묵기로" 바꾼 뒤의 알림 글(D-161) */
export function stayDoneText(name, hasItinerary = false) {
  return `${name}에서 1박 하도록 정했습니다. 숙박에서 박 수를 바꿀 수 있습니다.${hasItinerary ? " \"일정 다시 만들기\"를 누르면 일정에 들어갑니다." : ""}`;
}
/** 당일치기로 바꾼 뒤의 알림 글 */
export function dayTripDoneText(name, baseName, hasItinerary = false) {
  return `${josa(name, ["을", "를"])} ${baseName}에 묵으면서 다녀오는 당일치기로 정했습니다. 숙박 모드에서 박 수를 늘리면 묵는 여행지로 바뀝니다.${hasItinerary ? " \"일정 다시 만들기\"를 누르면 일정에 들어갑니다." : ""}`;
}
/**
 * 일정을 만들 때 여행지 순서를 맞췄다는 알림 글(D-139, D-154). r: {save: 줄어든 이동(분), pins: 공항 도시의 자리 때문에 바꿨으면 {first, last, round, swap}, 아니면 null},
 * nameOf(id): 여행지 이름, fmt(분): 시간 글. 공항 도시 때문에 바꾼 순서는 이동이 늘 수도 있으므로 줄어든 시간을 적지 않고 이유를 적는다
 */
export function orderNoteText(r, nameOf = (id) => id, fmt = (m) => `${m}분`) {
  const keep = "숙박에서 순서를 직접 바꾸면 그 순서를 지킵니다", p = r && r.pins;
  if (!p || (p.first == null && p.last == null)) return `여행지 순서를 이동이 짧게 맞췄습니다(이동 ${fmt(Math.max(0, Math.round((r && r.save) || 0)))} 줄어듦. ${keep}).`;
  const a = p.first != null ? nameOf(p.first) : "", b = p.last != null ? nameOf(p.last) : "";
  const why = p.round ? (p.swap ? `출국 비행기가 일러 공항이 있는 ${b}에서 끝납니다` : `공항이 있는 ${a}에서 시작합니다`)
    : a && b ? `입국 공항이 있는 ${a}에서 시작하고 출국 공항이 있는 ${b}에서 끝납니다` : a ? `입국 공항이 있는 ${a}에서 시작합니다` : `출국 공항이 있는 ${b}에서 끝납니다`;
  return `여행지 순서를 맞췄습니다: ${why}(${keep}).`;
}
/** 여행지를 넣을 때의 알림 끝에 붙이는 글(D-139, D-154): 순서가 바뀌었으면 그 이유. pins: 공항 도시의 자리 때문에 바꿨으면 그 값(orderAnchors), 아니면 null */
export function orderShortNote(moved, pins = null) {
  return !moved ? "" : pins && (pins.first != null || pins.last != null) ? " · 공항이 있는 도시에 맞춰 순서를 맞춤" : " · 이동이 짧게 순서를 맞춤";
}
/** 첫날만 고른 동안 맨 아래 단추를 막는 이유(문서 03 4.3·4.7절, D-105. 막을 때는 이유를 보인다: D-083 2) */
export const PERIOD_HINT = "달력에서 끝날을 고르면 누를 수 있습니다.";
export function periodHint({ pending = "" } = {}) {
  return pending ? PERIOD_HINT : "";
}

/** "9박 10일"(하루면 "당일"). 기간이 없거나 거꾸로면 "" */
export function nightsDays(start, end) {
  const n = dayDiff(start, end) + 1;
  if (!(n >= 1)) return "";
  return n > 1 ? `${n - 1}박 ${n}일` : "당일";
}

/**
 * 기간 줄의 글(시안 B2 "5월 1일(토) – 10일(월) 9박 10일"). 첫날만 골랐으면 "5월 3일(월) –"과 "끝날을 고르세요",
 * 아무것도 없으면 제목 없이 "첫날과 끝날을 고르세요". "기간 다시 고르기"를 누른 뒤 첫날을 누르기 전이면 예전 기간과 "새 첫날을 고르세요"(D-105).
 * 돌려주는 값: {title, sub}
 */
export function periodText({ start = "", end = "", pending = "", again = false } = {}) {
  if (pending && dateParts(pending)) return { title: `${periodTitle(pending, pending)} –`, sub: "끝날을 고르세요" };
  if (dateParts(start) && dateParts(end) && end >= start) return { title: periodTitle(start, end), sub: again ? "새 첫날을 고르세요" : nightsDays(start, end) };
  return { title: "", sub: "첫날과 끝날을 고르세요" };
}

/**
 * 받침에 맞는 조사(을/를, 이/가, 와/과, 은/는, 으로/로). 한글로 끝나지 않으면 "을(를)"처럼 둘 다 적는다(1판 문구와 같은 방식).
 * pair: [받침 있을 때, 없을 때]
 */
export function josa(word, [withB, withoutB]) {
  const s = String(word || "");
  const c = s.charCodeAt(s.length - 1);
  if (!(c >= 0xac00 && c <= 0xd7a3)) return `${s}${withB}(${withoutB})`;
  const jong = (c - 0xac00) % 28;
  if (withB === "으로" && jong === 8) return `${s}로`; // ㄹ 받침은 "로"
  return s + (jong ? withB : withoutB);
}

/** 여행지 후보 한 곳의 지도·목록 표시 값 */
function candOf(c) {
  return { id: c.id, name: destName(c), local: localName(c), line: cityIntro(c), lat: c.lat, lon: c.lon, pop: isPopular(c), island: isIsland(c), listed: !!c.dest };
}
/**
 * 지도의 여행지 후보(도시 점): 1판 여행지 목록(util/destinations.destinationList, 참고 등급 → 순위 순)과,
 * 목록 밖에서 이름으로 찾아 고른 지자체(1판 S1 "목록 밖 지자체"). 좌표가 없는 곳은 뺀다.
 * 돌려주는 값: [{id, name, local, line, lat, lon, pop, island, listed}]
 */
export function pickCandidates(cities = [], selected = []) {
  const list = destinationList(cities);
  const have = new Set(list.map((c) => c.id));
  const extra = selected.filter((id) => !have.has(id)).map((id) => cities.find((c) => c.id === id)).filter(Boolean);
  return [...list, ...extra].filter((c) => Number.isFinite(c.lat) && Number.isFinite(c.lon)).map(candOf);
}

/** 취향에 맞는 도시 ID(util/destinations.tasteRanking의 top, 취향 순서대로). D-049: 가장 잘 맞는 10곳 */
export function tasteTopIds(ranking) {
  return [...(ranking || new Map()).entries()].filter(([, r]) => r && r.top).sort((a, b) => a[1].order - b[1].order).map(([id]) => id);
}

/**
 * 취향 추천 이유 한 줄(1판 S1 카드의 "취향 추천 이유"와 같은 글, D-059): "유적·기념물 — 알카사르, 톨레도 대성당 · 박물관·미술관 — …".
 * reasons: util/destinations.tasteReasons의 결과, catName(id): 범주 이름
 */
export function reasonText(reasons = [], catName = (id) => id) {
  return reasons.map((w) => `${catName(w.cat)} — ${w.places.map(placeName).join(", ")}`).join(" · ");
}

/**
 * 시트 아래 "취향에 맞는 도시" 줄(문서 03 4.4, D-049): 그 10곳과 이유 한 줄. ranking: tasteRanking, views: destViews, cityById(id), catName(id).
 * 돌려주는 값: [{id, name, local, reason}](취향 순서)
 */
export function tasteCityRows({ ranking, views = new Map(), tastes = [], cityById = () => null, catName = (id) => id } = {}) {
  return tasteTopIds(ranking).map((id) => {
    const c = cityById(id);
    return { id, name: c ? destName(c) : id, local: c ? localName(c) : "", reason: reasonText(tasteReasons(views.get(id), tastes), catName) };
  });
}

/**
 * "모든 여행지" 목록(1판 S1 여행지 목록·검색과 같은 결과): 여행지 목록을 이름·대표 명소로 거르고(filterDestinations, 인기순 그대로),
 * 검색어가 있으면 세 가지를 더 찾는다(D-130): 지역 이름(searchAreas), 유명한 장소 이름(searchByPlace), 목록 밖 지자체 이름(searchOthers).
 * 같은 곳이 두 번 나오지 않게 한다: 장소로 찾은 곳은 목록에 이미 나온 여행지를 빼고, 목록 밖 지자체는 장소로 찾은 곳을 뺀다(지역의 지자체는 따로 묶어 보이므로 겹쳐도 둔다).
 * famous: 유명한 장소 목록(util/destinations.famousPlaces), areas: 지역 이름 표(data/areas.json), regions: 지방 목록(regions.json.gz).
 * 지방 이름(D-136): regions를 넘기면 검색어가 자치 지방 이름과 맞을 때 그 지방의 여행지 묶음을 areas의 앞에 둔다(region: true. searchRegions).
 * 돌려주는 값: {list: [도시 레코드], areas: [{id, name, local, cities[, region]}], viaPlace: [{c, place}], others: [도시 레코드]}
 */
export function destSearch(cities = [], { q = "", kind = "all", famous = [], areas = null, regions = null } = {}) {
  const list = filterDestinations(destinationList(cities), { q, kind });
  if (!(q || "").trim()) return { list, areas: [], viaPlace: [], others: [] };
  const viaPlace = searchByPlace(cities, famous, q, { skip: list.map((c) => c.id) });
  const seen = new Set(viaPlace.map((x) => x.c.id));
  const byRegion = regions ? searchRegions(cities, regions, q, { kind, ko: REGION_KO }) : [];
  return { list, areas: [...byRegion, ...searchAreas(areas, cities, q)], viaPlace, others: searchOthers(cities, q).filter((c) => !seen.has(c.id)) };
}

/**
 * "모든 여행지" 목록의 지역 묶음(T-086, D-087): 여행지를 자치 지방(region.community)별로 묶는다.
 * 묶음은 여행지가 많은 지방부터(같으면 한글 이름 가나다순), 묶음 안은 받은 순서(destSearch의 인기순) 그대로.
 * 지방이 없는 여행지는 맨 뒤 "그 밖" 묶음. regions: regions.json.gz의 목록(한글 이름이 REGION_KO에 없을 때 현지어 이름을 쓴다).
 * 돌려주는 값: [{id, name, items}]
 */
export function destGroups(list = [], regions = []) {
  const by = new Map();
  for (const c of list) {
    const id = c.region?.community || "";
    if (!by.has(id)) by.set(id, []);
    by.get(id).push(c);
  }
  const nameOf = (id) => {
    if (!id) return "그 밖";
    if (REGION_KO[id]) return REGION_KO[id];
    const r = (regions || []).find((x) => x.id === id);
    return (r && (r.n?.ko || r.n?.local || r.n?.es)) || id;
  };
  return [...by.entries()].map(([id, items]) => ({ id, name: nameOf(id), items }))
    .sort((a, b) => (!a.id) - (!b.id) || b.items.length - a.items.length || a.name.localeCompare(b.name, "ko"));
}

/** 출처 주소의 위키 종류(en.wikivoyage.org → "wikivoyage"). 위키가 아니면 "웹" */
const wikiKind = (url) => ((/^https?:\/\/[a-z-]+\.(wiki[a-z]+)\.org\//.exec(url || "") || [])[1]) || "웹";

/**
 * 여행지 설명 펼침(T-087, D-088): 여행지 줄(모든 여행지·취향에 맞는 도시)을 누르면 그 자리 아래에 보이는 내용.
 * c: 도시 레코드(data/dest.js가 E5 여행지 소개를 c.ko로 붙인 것). getPlace(id): 1등급 장소(main.js applyPlaceKo로 한국어 이름이 붙은 것).
 * - summary: 한국어 여행지 소개 전문(E5). 줄에는 첫 문장만 보인다(placesmodel.cityIntro)
 * - highlights: 대표 명소 이름(c.hl, 데이터 순서). 장소 데이터의 이름(placeName: 한국어 → 원어) → c.hl의 이름(한국어 → 원어 → 영어). 같은 이름은 한 번
 * - food: 대표 음식(E5)
 * - gen: 생성 설명 표기 {date, confidence, links: [{label, url}]}(소개·음식의 글 출처. 장소 설명의 genNoteView와 같은 꼴). 소개가 없으면 null
 * - wiki: 위키백과 링크(한국어 → 영어, 누를 때만 여는 링크, D-083). 장소 설명의 baseSourceView와 같은 주소 꼴
 * - license: 한국어 생성 글(위키보야지·위키백과 바탕)이 있으면 CC BY-SA 4.0 원문 링크(D-078 E5), 없으면 null
 * - empty: 보일 것이 없으면 참(줄을 펼칠 수 없게 한다)
 * 인구·공항 거리 칸은 두지 않는다(D-078 E18. 인구는 소개 글 안에만 있다)
 */
export function destDetail(c, getPlace = () => null) {
  if (!c) return null;
  const ko = c.ko || {};
  const text = (s) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim() : "");
  const summary = text(ko.summary), food = text(ko.food);
  const highlights = [];
  for (const h of c.hl || []) {
    const p = h && h.id ? getPlace(h.id) : null, n = (h && h.n) || {};
    const pn = p ? placeName(p) : "";
    const nm = (pn && pn !== p.id ? pn : "") || n.ko || n.local || n.en || "";
    if (nm && !highlights.includes(nm)) highlights.push(nm);
  }
  const links = (ko.sources || []).filter((s) => s && s.url).map((s) => ({ label: `${s.lang || ""}.${wikiKind(s.url)} · ${s.title || s.url}`, url: s.url }));
  const gen = summary || food ? { date: ko.generated || "", confidence: ko.confidence || "", links } : null;
  const w = c.wiki || {};
  const wiki = [["ko", w.ko], ["en", w.en]].filter(([, title]) => title).map(([lang, title]) => ({ label: `${lang}.wikipedia`, url: `https://${lang}.wikipedia.org/wiki/` + encodeURIComponent(title) }));
  const license = gen ? { key: "bysa", ...LICENSES.bysa } : null;
  const charm = charmView(c); // 매력과 평(E5 4절 16항, D-157)
  return { charm, summary, highlights, food, gen, wiki, license, empty: !charm && !summary && !highlights.length && !food };
}

/** 공항 짧은 표기: 코드(없으면 영문 도시명, 목록에 없는 값은 그 값) */
export function airportShort(id, airports = []) {
  if (!id) return "";
  const a = airports.find((x) => x.id === id);
  return a ? a.iata || (a.city && a.city.en) || (a.n && a.n.en) || id : String(id);
}

/**
 * "더 정하기" 접힌 줄의 요약(시안 B2): "공항 정하지 않음 · 예산 중가 · 하루 09:00~22:00 · 보통 5곳 · 식사 보통"(강도는 D-116).
 * 공항이나 시각을 정했으면 "입국 MAD 10:30 · 출국 BCN 18:00"
 */
export function moreSummary(trip = {}, airports = []) {
  const side = (k, id, tm) => { const code = airportShort(id, airports); return code || tm ? `${k} ${[code, tm].filter(Boolean).join(" ")}` : ""; };
  const ap = [side("입국", trip.airportIn, trip.timeIn), side("출국", trip.airportOut, trip.timeOut)].filter(Boolean);
  const budget = (BUDGET.find(([k]) => k === trip.budget) || [null, trip.budget || "정하지 않음"])[1];
  const meals = mealsOf(trip).map((m) => (MEALS.find(([k]) => k === m) || [null, m])[1]);
  return [ap.length ? ap.join(" · ") : "공항 정하지 않음", `예산 ${budget}`, `하루 ${trip.dayStart || "?"}~${trip.dayEnd || "?"}`, paceLabel(paceOf(trip)), isCarTrip(trip) ? "차로 이동" : "", `식사 ${meals.length ? meals.join("·") : "정하지 않음"}`].filter(Boolean).join(" · ");
}

/**
 * 입력 확인(1판 store.validateTrip 그대로, 문구만 2판 화면에 맞춤): {period?, cities?, people?, day?}
 */
export function tripErrors(trip = {}) {
  const e = validateTrip(trip);
  if (e.period && (!trip.start || !trip.end)) e.period = "달력에서 첫날과 끝날을 고르세요.";
  if (e.cities) e.cities = "지도나 목록에서 여행지를 하나 이상 고르세요.";
  return e;
}

/**
 * 맨 아래 단추의 동작(문서 03 4.3): 일정이 있으면 "다시 만들기"(regen), 일정이 없고 고른 장소가 있으면 "만들기"(generate),
 * 고른 장소가 없으면 "장소 고르러 가기"(pick: 장소 모드로 보낸다. D-078 E8, 1판 S1의 "장소 고르러 가기"와 같은 이름).
 * 여행 시트, 일정 모드 개요, 숙박 모드의 맨 아래 단추가 쓴다(장소 모드는 고를 때까지 "일정 만들기"를 누를 수 없게 둔다)
 */
export function tripAction({ hasItinerary = false, selectionCount = 0 } = {}) {
  return hasItinerary ? "regen" : selectionCount > 0 ? "generate" : "pick";
}
/** 맨 아래 단추의 이름(tripAction의 값마다) */
export const ACTION_LABEL = { regen: "일정 다시 만들기", generate: "일정 만들기", pick: "장소 고르러 가기" };
/** 장소 모드에서 고른 곳이 없어 맨 아래 단추를 누를 수 없을 때 단추 위에 보이는 이유(D-083 2. 막을 때는 이유를 보인다) */
export const PICK_HINT = "장소를 1곳 이상 고르면 일정을 만들 수 있습니다.";
/** 장소 모드 맨 아래 단추 위의 안내 줄: 고른 곳이 0곳이면 PICK_HINT, 아니면 빈 문자열(D-083 2) */
export function pickHint({ selectionCount = 0 } = {}) {
  return selectionCount > 0 ? "" : PICK_HINT;
}
/**
 * 날짜를 받지 못한 여행지에서 고른 곳이 있을 때 맨 아래 단추 위에 보이는 안내(D-108). 만들기는 막지 않는다: 그 곳들은 일정의 "날짜에 들지 못한 장소"에 "여행지에 날짜 없음"으로 남는다.
 * rows: [{name, days(그 여행지가 받은 날 수), picked(그 여행지에서 고른 곳 수)}](여행 순서). 해당하는 여행지가 없으면 빈 문자열. 여행지가 셋 이상이면 첫 곳과 수만 적는다
 */
export function noDayHint(rows = []) {
  const out = (rows || []).filter((r) => r && !(r.days > 0) && r.picked > 0);
  if (!out.length) return "";
  const n = out.reduce((sum, r) => sum + r.picked, 0);
  const names = out.length <= 2 ? out.map((r) => r.name).join(", ") : `${out[0].name} 등 ${out.length}곳`;
  return `날짜가 없는 여행지: ${names}. 여기서 고른 ${n}곳은 일정에 들지 않습니다. 숙박에서 박 수를 나누거나 기간을 늘리세요.`;
}
