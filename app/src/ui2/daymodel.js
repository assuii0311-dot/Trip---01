// 2판 일정 모드에 보일 값을 만드는 순수 함수(T-078 3단계, docs/03-screen-flow.md 2판 "일정 모드", docs/04-design-rules.md 2판 5절·9절).
// 하루 타임라인의 구간(블록, 이동 막대, 빈 시간, 식사)과 높이 배치, 확인 필요 이유, 날·도시의 대표 장소 이름, 비용 막대, 도시 사이 이동 카드 값.
// DOM과 네트워크를 모른다(규칙 11). 테스트는 tests/app/ui2_day.test.js
import { toHHMM, toMin, EDGE_BUFFER_MIN, REASON_HOURS, isOutdoor, ARRIVE_PROC_MIN, AIRPORT_BEFORE_MIN, DEPART_EARLIEST } from "../engines/e4.js";
import { modeKo, perDayKo, gmapsTransitCities, gmapsAirportLink, PARAMS as E3_PARAMS } from "../engines/e3.js";
import { timeKo, openingOf } from "../engines/hours.js";
import { sunTimes } from "../engines/sun.js";
import { fmtDistance, fmtMinutes } from "../util/format.js";
import { sortByProminence, placeName, norecShort } from "../data/places.js";
import { needsCheck, shortName } from "./mapmodel.js";
import { onwardLabel } from "./model.js";

// ── 표기(문서 04 9절) ──
/** 시각 "09:15". 24시를 넘으면 엔진(toHHMM)과 같이 0시부터 다시 센다 */
export const hhmm = (min) => toHHMM(Math.max(0, Math.round(min)));
/** 끝 시각 "12:15". 자정은 "24:00", 자정을 넘으면 "다음 날 00:15"(예약 시각을 정한 곳이 밤늦게 끝날 때, E4 4절 2항·D-109) */
export const hhmmEnd = (min) => timeKo(Math.max(0, Math.round(min)));
/** 시작 시각. 자정을 넘으면 "다음 날 00:10"("00:10"만 적으면 그날 새벽으로 읽힌다, D-133) */
export const hhmmStart = (min) => (Math.round(min) >= 1440 ? `다음 날 ${hhmm(min - 1440)}` : hhmm(min));
/** 시각 범위 "09:00–10:30". 끝이 자정을 넘으면 "23:30–다음 날 00:15"(D-109), 시작도 자정을 넘으면 "다음 날 00:10–00:40"(D-133) */
export const hhmmSpan = (a, b) => (Math.round(a) >= 1440 ? `다음 날 ${hhmm(a - 1440)}–${hhmm(b - 1440)}` : `${hhmm(a)}–${hhmmEnd(b)}`);
/** 걸리는 시간 "12분", "1시간 20분", "2시간" */
export const dur = (min) => fmtMinutes(Math.max(0, Math.round(min)));
/** 거리 "850m", "1.2km" */
export const dist = (m) => fmtDistance(Math.max(0, m));
/** 금액 "€1,700"(소수점 없음) */
export const eur = (v) => `€${Math.round(v).toLocaleString("en-US")}`;
/** 금액 범위 "€1,700~2,520". 같으면 "€15" */
export const eurRange = (a, b) => (Math.round(a) === Math.round(b) ? eur(a) : `${eur(a)}~${Math.round(b).toLocaleString("en-US")}`);

// ── 확인 필요(문서 03 4절, D-021 ①⑤) ──
/**
 * 일정 생성의 영업시간 표시(flag)가 뜻하는 이유. 1판 S5의 FLAG 문구("영업시간 확인 필요(정보 없음)", "(참고값과 불일치)")를 블록 한 줄에 드는 짧은 이유로 옮겼다.
 * closed_or_short는 E4가 머무는 시간을 그날의 참고 영업시간 안에 다 넣지 못했을 때, closed_day는 사용자가 둔 날이 참고 영업시간의 쉬는 날일 때 붙인다(e4 placeDay, E4 4절 6항·D-099).
 * closed_then은 놓인 시각에 참고 영업시간이 닫혀 있을 때다: 예약 시각을 정한 곳(D-109)과 사용자가 그날에 둔 곳(D-110)에만 붙는다(자동 배정 장소는 그런 자리에 놓이지 않는다)
 */
export const FLAG_REASON = { no_hours: "영업시간 정보 없음", closed_or_short: "마감을 넘길 수 있음", closed_then: "그 시간에는 닫혀 있음", closed_day: "쉬는 날일 수 있음" };
/**
 * 해가 떠 있는 동안을 영업시간처럼 쓴 곳(일정 항목의 daylight, E4 4절 6항·D-114)의 표시 글: 영업시간 참고값이 없는 자연·해변.
 * closed_or_short는 머무는 동안 해가 지고, closed_then은 놓인 시각에 해가 떠 있지 않다(사용자가 그날에 둔 곳과 예약 시각을 정한 곳에만 붙는다)
 */
export const FLAG_REASON_DAYLIGHT = { closed_or_short: "해가 진 뒤까지 이어짐", closed_then: "해가 떠 있지 않은 시간" };
/** 일정 항목의 영업시간 표시 글(daylight 항목은 해에 관한 글로) */
export const flagReason = (item) => (item && item.flag ? (item.daylight && FLAG_REASON_DAYLIGHT[item.flag]) || FLAG_REASON[item.flag] || "영업시간 확인 필요" : "");
/** 초과분의 이유 "영업시간에 맞는 자리 없음"을 해가 떠 있는 동안을 쓰는 곳(영업시간 글의 시간대를 읽지 못한 자연·해변)에는 이 글로 보인다(D-114) */
export const REASON_DARK = "해가 지기 전에 갈 자리 없음";
const usesDaylight = (p) => { if (!isOutdoor(p)) return false; const o = openingOf(p); return !(o && Array.isArray(o.rules) && o.rules.some((r) => r && (r.windows || r.closed))); };
/** 날짜에 들지 못한 이유의 화면 글. reason: 일정의 overflow[].reason, place: 장소 레코드 */
export const reasonKo = (reason, place) => (reason === REASON_HOURS && usesDaylight(place) ? REASON_DARK : reason || "");
/** 해가 떠 있는 시간의 글 "08:34~17:51"(그 장소의 좌표와 날짜. 계산값). 구할 수 없으면 빈 글 */
export function daylightText(place, date) { const s = place && date ? sunTimes(place.lat, place.lon, date) : null; return s ? `${toHHMM(s.rise)}~${toHHMM(s.set)}` : ""; }
/** 예약 시각을 정한 곳의 확인 필요 이유(E4 4절 2·7항, D-109): 예약 시각보다 늦게 시작(lateMin분), 끝이 하루 마감을 넘김(overMin분). 없으면 빈 목록 */
export function fixedReasons(item) {
  const out = [];
  if (item && item.lateMin > 0) out.push(`예약 시각보다 ${fmtMinutes(Math.round(item.lateMin))} 늦음`);
  if (item && item.overMin > 0) out.push("하루 마감을 넘김");
  return out;
}
/** 끼니가 된 식당(E4 4절 2·6항, D-100)의 블록 표시 글: 일정 항목의 meal이 "lunch"면 "점심 식사", "dinner"면 "저녁 식사". 끼니 칸(kind가 "meal")과 다른 장소는 빈 문자열 */
export const MEAL_MARK = { lunch: "점심 식사", dinner: "저녁 식사" };
export const mealMark = (item) => (item && item.kind === "place" && MEAL_MARK[item.meal]) || "";
/**
 * 확인 필요 이유 목록(없으면 빈 목록). item: 일정 항목, place: 장소 레코드.
 * 손볼 것만 담는다(D-113): 영업시간 정보가 없는 것(no_hours)은 사용자가 고칠 수 없는 알림이라 여기서 빼고 softReasons로 따로 옅게 보인다
 */
export function checkReasons(item, place) {
  if (!needsCheck(item, place)) return [];
  const out = [];
  if (norecShort(place)) out.push(norecShort(place)); // 추천 제외 표의 장소(D-090): 직접 담아 일정에 든 곳에 먼저 알린다
  if (item && item.flag && item.flag !== "no_hours") out.push(flagReason(item));
  out.push(...fixedReasons(item));
  if (place && place.ver === false) out.push("검증되지 않은 장소");
  return out;
}
/**
 * 날짜 고르기 시트의 날별 정보(T-119): 그날 장소 수, 마지막 장소가 끝나는 시각, 그 뒤 하루 마감까지 남는 시간(분).
 * day: 일정의 그날(없으면 장소 없음), endMin: 그날의 마감(분. dayEndMin). 돌려주는 값: {places, end, free, text}. text는 한 줄에 들게 장소 수와 남는 시간만 적는다("4곳 · 2시간 51분 남음")
 */
export function dayLoad(day, endMin = 22 * 60) {
  const ps = ((day && day.items) || []).filter((it) => it && it.kind === "place");
  if (!ps.length) return { places: 0, end: null, free: null, text: "장소 없음" };
  const end = Math.max(...ps.map((it) => it.end).filter(Number.isFinite)), ok = Number.isFinite(end), free = ok ? Math.max(0, Math.round(endMin - end)) : null;
  return { places: ps.length, end: ok ? end : null, free, text: `${ps.length}곳${ok ? ` · ${free >= 30 ? `${dur(free)} 남음` : "남는 시간 없음"}` : ""}` };
}
/**
 * 고른 곳이 일정의 어디에 있는가(T-119, 장소 목록의 줄 표시). dates: 여행의 날짜 차례(["YYYY-MM-DD"]).
 * 돌려주는 값: Map(장소 id → {day: N일째} | {over: true}). 일정이 없으면 빈 Map
 */
export function placementMap(itinerary, dates = []) {
  const out = new Map(); if (!itinerary) return out;
  for (const d of itinerary.days || []) { const n = dates.indexOf(d.date) + 1; for (const it of d.items || []) if (it && it.kind === "place" && it.id && n > 0) out.set(it.id, { day: n }); }
  for (const o of itinerary.overflow || []) { const id = o && typeof o === "object" ? o.id : o; if (id && !out.has(id)) out.set(id, { over: true }); }
  return out;
}
/** 장소 줄에 보일 글: "3일째", "날짜에 못 듦", 일정을 만든 뒤 고른 곳은 "일정에 아직 없음". 일정이 없거나 고르지 않은 곳은 빈 글 */
export const placementText = (w, picked, hasItinerary) => (!picked || !hasItinerary ? "" : !w ? "일정에 아직 없음" : w.over ? "날짜에 못 듦" : `${w.day}일째`);
/** 옅게 보이는 알림(D-113): 영업시간 정보가 없어 일정 시각에 반영하지 못한 곳. 확인 필요 수에 세지 않는다. 없으면 빈 목록 */
export const softReasons = (item) => (item && item.kind === "place" && item.flag === "no_hours" ? [FLAG_REASON.no_hours] : []);
/** 일정에서 영업시간 정보가 없는 곳의 수(D-113, 개요의 옅은 줄) */
export function itinerarySoft(itinerary) {
  const ids = new Set();
  for (const d of (itinerary && itinerary.days) || []) for (const it of d.items || []) if (softReasons(it).length) ids.add(it.id);
  return ids.size;
}
/**
 * 일정을 만든 뒤의 요약(T-119): 고른 곳 가운데 날짜에 든 곳과 들지 못한 곳의 수, 알림 글.
 * 돌려주는 값: {placed, over, text}. 일정이 없으면 null
 */
export function genSummary(itinerary) {
  if (!itinerary) return null;
  const ids = new Set();
  for (const d of itinerary.days || []) for (const it of d.items || []) if (it && it.kind === "place" && it.id) ids.add(it.id);
  const over = new Set((itinerary.overflow || []).map((o) => (o && typeof o === "object" ? o.id : o)).filter(Boolean)).size, placed = ids.size, all = placed + over;
  const text = !all ? "날짜에 넣을 장소가 없습니다." : !over ? `고른 ${all}곳을 모두 날짜에 넣었습니다.` : `고른 ${all}곳 가운데 ${placed}곳을 날짜에 넣었습니다. ${over}곳은 들지 못했습니다.`;
  return { placed, over, text };
}
/**
 * 일정 전체의 확인 필요 장소(날짜 순, 그날 순서). itinerary: 일정 생성 결과, getPlace(id).
 * 돌려주는 값: [{date, id, reasons}]
 */
export function itineraryChecks(itinerary, getPlace = () => null) {
  const out = [];
  for (const d of (itinerary && itinerary.days) || []) for (const it of d.items || []) {
    if (!it || it.kind !== "place") continue;
    const r = checkReasons(it, getPlace(it.id));
    if (r.length) out.push({ date: d.date, id: it.id, reasons: r });
  }
  return out;
}

// ── 이름 ──
/** 장소의 원어 이름(문서 04 2절 명칭 병기). 바스크어·카탈루냐어·갈리시아어가 있으면 "현지 명칭 · 스페인어". 한국어 이름과 같으면 빈 문자열 */
export function placeLocal(p) {
  const n = (p && p.n) || {};
  const regional = n.ca || n.eu || n.gl;
  const s = regional && n.local ? `${n.local}${n.es && n.es !== n.local ? " · " + n.es : ""}` : n.local || n.es || n.en || "";
  return s && s !== placeName(p || {}) ? s : "";
}
/** 화면에 쓰는 장소 이름: 한국어(없으면 현지어) 끝의 괄호 속 다른 이름을 뺀 것 */
export const placeTitle = (p) => (p ? shortName(placeName(p)) : "");
/**
 * 대표 장소 이름 n개: 장소 가운데 알려진 정도(sortByProminence: 사이트링크, 조회수)가 높은 n곳을 골라 원래 순서(일정 순서)대로 돌려준다.
 * 정보를 읽지 못한 장소는 건너뛴다. 데이터에 날 제목이 없으므로 이름을 지어내지 않고 장소 이름으로 대신한다
 */
export function pickNames(ids = [], getPlace = () => null, n = 3) {
  const seen = new Set(), list = [];
  ids.forEach((id, i) => { if (seen.has(id)) return; seen.add(id); const p = getPlace(id); if (p) list.push({ p, i }); });
  const top = new Set(sortByProminence(list.map((x) => x.p)).slice(0, n).map((p) => p.id));
  return list.filter((x) => top.has(x.p.id)).sort((a, b) => a.i - b.i).map((x) => placeTitle(x.p));
}
/** 하루의 장소 ID(일정 순서) */
export const dayPlaceIds = (day) => ((day && day.items) || []).filter((it) => it && it.kind === "place").map((it) => it.id);
/**
 * 그날 제목(문서 03 2판 "그날 제목"): 데이터에 날 제목이 없으므로 그날 대표 장소 이름 1~2개를 잇는다.
 * 둘을 이은 글이 maxLen자를 넘으면 가장 알려진 하나만 쓴다. 장소가 없으면 빈 문자열
 */
export function dayTitle(day, getPlace = () => null, { max = 2, maxLen = 16 } = {}) {
  const ids = dayPlaceIds(day), names = pickNames(ids, getPlace, max);
  if (names.length > 1 && names.join(" · ").length > maxLen) return pickNames(ids, getPlace, 1)[0];
  return names.join(" · ");
}
/**
 * 개요 도시 줄의 둘째 줄: 그 도시 날들의 대표 장소 이름 2~3개. itinDays: 일정의 날들(그 도시의 날만 쓴다).
 * 일정이 없으면 fallbackIds(그 여행지에서 고른 장소)에서 고른다. 이을 글이 없으면 빈 문자열
 */
export function cityLine(cityId, itinDays = [], getPlace = () => null, { n = 3, fallbackIds = [] } = {}) {
  const ids = itinDays.filter((d) => d && d.cityId === cityId).flatMap(dayPlaceIds);
  return pickNames(ids.length ? ids : fallbackIds, getPlace, n).join(" · ");
}

// ── 하루 요약 ──
/** 그날의 이동 블록(E4 generate가 이동일에 적는 day.move = {start, end(분), mode, min, allow}). 없거나 읽지 못하면 null */
export function moveOf(day) {
  const m = day && day.move;
  return m && Number.isFinite(m.start) && Number.isFinite(m.end) && m.end > m.start ? m : null;
}
/** 당일치기 날의 돌아오는 이동 블록(E4 generate가 당일치기 날에 적는 day.back = {start, end(분), mode, min, allow, latest, room}, D-131). 없거나 읽지 못하면 null */
export function backOf(day) {
  const m = day && day.back;
  return m && Number.isFinite(m.start) && Number.isFinite(m.end) && m.end > m.start ? m : null;
}
/**
 * 당일치기 날에 본거지에 돌아와서 먹는 저녁(E4 generate가 적는 day.backDinner = {start, end(분)}, D-162). 없거나 읽지 못하면 null.
 * 이 결정 전에 만든 일정에는 없다(그 일정의 당일치기 날은 저녁 칸이 현지에 놓여 있다)
 */
export function backDinnerOf(day) {
  const m = day && (day.base || day.onward) && day.backDinner; // 들렀다 가는 날(D-163)은 다음 숙박지에 닿아서 먹는 저녁이다
  return m && Number.isFinite(m.start) && Number.isFinite(m.end) && m.end > m.start ? m : null;
}
/** 돌아와서 먹는 저녁 칸의 글(D-162): "마드리드에 돌아와서 · 장소는 정하지 않음". base: 본거지 이름. onward가 참이면 들렀다 가는 날(D-163)의 글 "그라나다에 도착해서 · 장소는 정하지 않음"(base: 다음 숙박지 이름) */
export const backDinnerNote = (base, onward = false) => `${base ? base + "에 " : ""}${onward ? "도착해서" : "돌아와서"} · 장소는 정하지 않음`;
/** 그날의 저녁 칸 글: 당일치기 날은 본거지, 들렀다 가는 날은 다음 숙박지 이름으로 쓴다. day: 일정 하루, cityName(id) → 이름 */
export const homeDinnerNote = (day, cityName = (id) => id) => (day && day.onward ? backDinnerNote(cityName(day.onward), true) : backDinnerNote(day && day.base ? cityName(day.base) : ""));
/** 당일치기 여행지에 머물 수 있는 시간이 이보다 짧으면 알린다(E4 DAYTRIP_MIN_STAY와 같은 값, D-131. 추정) */
export const DAYTRIP_SHORT_MIN = 240;
/**
 * 당일치기 날의 머리 글(D-131). day: 일정 하루({base: 본거지, cityId, back: {room}}), cityName(id) → 여행지 이름.
 * 돌려주는 값: 당일치기 날이 아니면 null. 맞으면 {base, line: "마드리드에 묵으면서 다녀오는 당일치기입니다. 일정을 마치면 마드리드에 돌아와 저녁을 먹습니다."(돌아와서 먹는 저녁이 없는 날은 "…돌아옵니다."),
 *   short: 머물 수 있는 시간이 DAYTRIP_SHORT_MIN분에 못 미칠 때의 알림(없으면 ""), tag: 일정표 머리의 괄호 글("마드리드에서 당일치기")}
 * 들렀다 가는 날(day.onward, D-163): {onward, line: "말라가에서 출발해 네르하에 들렀다가 그라나다에서 묵는 날입니다. 짐을 가지고 다니는 날이니 맡길 곳을 미리 알아 두세요. 일정을 마치면 그라나다에 가서 저녁을 먹습니다.",
 *   short, tag: "그라나다로 가는 길에 들름"}. 떠나는 곳은 그날의 도시 사이 이동(day.intercity.from)이나 날짜 배분의 값(day.intercityFrom)에서 읽는다(없으면 적지 않는다)
 */
export function dayTripView(day, cityName = (id) => id) {
  if (!day || (!day.base && !day.onward)) return null;
  if (day.onward) {
    const to = cityName(day.onward), here = cityName(day.cityId), fromId = (day.intercity && day.intercity.from) || day.intercityFrom || null, bk = backOf(day), room = bk && Number.isFinite(bk.room) ? bk.room : null;
    const short = room != null && room < DAYTRIP_SHORT_MIN
      ? (room > 0 ? `${here}에 머물 수 있는 시간이 약 ${fmtMinutes(room)}뿐입니다(오가는 이동을 뺀 시간, 어림값). 들르기에는 빠듯하니 들르지 않고 바로 가거나 하루 묵는 쪽을 살펴보세요.`
        : `오가는 이동만으로 하루가 차서 ${here}에 머물 시간이 없습니다(어림값). 들르지 않고 바로 가거나 하루 묵는 쪽을 살펴보세요.`) : "";
    return { onward: day.onward, tag: onwardLabel(to), short,
      line: `${fromId ? cityName(fromId) + "에서 출발해 " : ""}${here}에 들렀다가 ${to}에서 묵는 날입니다. 짐을 가지고 다니는 날이니 맡길 곳을 미리 알아 두세요. 일정을 마치면 ${to}에 ${backDinnerOf(day) ? "가서 저녁을 먹습니다" : "갑니다"}.` };
  }
  const base = cityName(day.base), here = cityName(day.cityId), bk = backOf(day), room = bk && Number.isFinite(bk.room) ? bk.room : null;
  const short = room != null && room < DAYTRIP_SHORT_MIN
    ? (room > 0 ? `${here}에 머물 수 있는 시간이 약 ${fmtMinutes(room)}뿐입니다(오가는 이동을 뺀 시간, 어림값). 당일치기로는 빠듯하니 하루 묵거나 더 가까운 곳에서 다녀오는 쪽을 살펴보세요.`
      : `오가는 이동만으로 하루가 차서 ${here}에 머물 시간이 없습니다(어림값). 당일치기 대신 하루 묵는 쪽을 살펴보세요.`) : "";
  return { base: day.base, tag: `${base}에서 당일치기`, line: `${base}에 묵으면서 다녀오는 당일치기입니다. 일정을 마치면 ${base}에 ${backDinnerOf(day) ? "돌아와 저녁을 먹습니다" : "돌아옵니다"}.`, short };
}
/**
 * 마지막 날에 옮겨 와서 출국할 때, 이동이 끝나는 시각이 공항으로 떠나야 하는 시각보다 늦으면 알린다(D-153). 그 전에는 두 블록이 경고 없이 같이 나왔다.
 * day: 일정 하루({move: {start, end}, departure: {leave, flight}, cityId}), cityName(id) → 여행지 이름.
 * 돌려주는 값: 겹치지 않으면 null. 겹치면 {arrive: 이동이 끝나는 시각(분), leave: 떠나야 하는 시각(분), text: 화면에 적는 글}. 시각은 모두 어림값이다
 */
export function edgeClashView(day, cityName = (id) => id) {
  const m = moveOf(day), dp = day && day.departure;
  if (!m || !dp || !Number.isFinite(dp.leave) || !(m.end > dp.leave)) return null;
  const here = cityName(day.cityId), clock = (t) => hhmm(Math.max(0, Math.min(24 * 60 - 1, t)));
  return { arrive: m.end, leave: dp.leave,
    text: `${here}에 닿는 시각(${clock(m.end)}쯤)이 공항으로 떠나야 하는 시각(${clock(dp.leave)})보다 늦어 이 일정으로는 비행기를 탈 수 없습니다(어림값). 숙박에서 ${here}의 박 수를 늘려 전날에 닿게 하거나 출국 시각을 확인하세요.` };
}
/**
 * 하루 머리의 요약(문서 03: 시각 범위·장소 수·도보 합계). 시각은 일정 생성 요약(summary)의 시작(출발)과 끝,
 * 도보는 걷는 이동만 더한다(미터와 분). travelMin은 모든 이동 시간의 합, warn은 이동이 하루의 40%를 넘는가(E4).
 * 이동일(day.move, E4 4절 3항·D-096)의 시작은 이동 블록의 출발 시각이다. 당일치기 날(day.back, D-131)의 끝은 본거지에 돌아온 시각이고,
 * 돌아와서 먹는 저녁(day.backDinner, D-162)이 있으면 그 저녁이 끝나는 시각이다(묵는 날의 끝이 저녁 칸의 끝인 것과 같다). travelMin과 warn은 도시 안 이동만 본다
 */
export function dayStats(day) {
  const items = (day && day.items) || [], s = (day && day.summary) || {};
  const places = items.filter((it) => it && it.kind === "place");
  const walks = places.map((it) => it.travel).filter((t) => t && t.mode === "walk" && t.min > 0);
  const first = items[0], last = items[items.length - 1];
  const start0 = Number.isFinite(s.start) ? s.start : first ? first.start - ((first.travel && first.travel.min) || 0) : null;
  const mv = moveOf(day), start = mv ? (start0 == null ? mv.start : Math.min(mv.start, start0)) : start0;
  const end0 = Number.isFinite(s.end) ? s.end : last ? last.end : null;
  const bk = backOf(day), dn = bk ? backDinnerOf(day) : null, end1 = bk ? (end0 == null ? bk.end : Math.max(bk.end, end0)) : end0; // 당일치기 날의 끝은 본거지에 돌아온 시각(D-131)
  const end = dn ? Math.max(end1, dn.end) : end1; // 돌아와서 먹는 저녁까지(D-162)
  return {
    start, end, places: places.length,
    walkM: walks.reduce((a, t) => a + (t.m || 0), 0), walkMin: walks.reduce((a, t) => a + t.min, 0),
    travelMin: Number.isFinite(s.travelMin) ? s.travelMin : places.reduce((a, it) => a + ((it.travel && it.travel.min) || 0), 0),
    share: Number.isFinite(s.travelShare) ? s.travelShare : null, warn: !!s.warn,
  };
}
/** 이동이 긴 날로 알리는 기준(D-127, 추정): 도시 안 이동 합계 120분 이상, 또는 한 구간 60분 이상 */
export const LONG_TRAVEL_DAY_MIN = 120, LONG_TRAVEL_LEG_MIN = 60;
/**
 * 이동이 긴 날인가(D-127). 장소로 가는 도시 안 이동의 합계(dayStats의 travelMin)가 LONG_TRAVEL_DAY_MIN 이상이거나 한 구간이 LONG_TRAVEL_LEG_MIN 이상이면
 * {total: 합계(분), leg: {id: 닿는 장소, min} | null(기준을 넘는 구간이 없을 때)}, 아니면 null. 도시 사이 이동(이동일)은 세지 않는다. 알리기만 하고 일정은 바꾸지 않는다
 */
export function longTravel(day) {
  const places = ((day && day.items) || []).filter((it) => it && it.kind === "place");
  if (!places.length) return null;
  const total = dayStats(day).travelMin;
  const top = places.reduce((a, it) => { const m = (it.travel && it.travel.min) || 0; return !a || m > a.min ? { id: it.id, min: m } : a; }, null);
  const leg = top && top.min >= LONG_TRAVEL_LEG_MIN ? top : null;
  return total >= LONG_TRAVEL_DAY_MIN || leg ? { total, leg } : null;
}
/** 이동이 긴 날 알림의 글(하루 화면의 머리 아래, 일정표의 날 머리 아래). lt: longTravel의 값, nameOf(id): 장소 이름. 알릴 것이 없으면 "" */
export function longTravelText(lt, nameOf = () => "") {
  if (!lt) return "";
  const nm = lt.leg ? nameOf(lt.leg.id) || "" : "";
  return `이동이 긴 날 · 도시 안 이동 합계 ${dur(lt.total)}${lt.leg ? ` · 가장 긴 구간 ${nm ? `${nm}까지 ` : ""}${dur(lt.leg.min)}` : ""}. 먼 곳을 빼면 줄어듭니다.`;
}
/**
 * 그날 일정의 끝 시각(분): 일정 생성이 쓴 하루 끝(trip.dayEnd, 기본 22:00). 떠나는 날은 출발 시각에서 공항·역 여유를 뺀 값과 하루 끝 가운데 이른 쪽(e4 generate와 같은 계산, D-111).
 * bd: 날짜 배분(controller.buildDays)의 그날({edge, departAt, departMode})
 */
export function dayEndMin(bd, trip = {}) {
  const start = toMin(trip.dayStart || "09:00"), end = toMin(trip.dayEnd || "22:00");
  if (bd && (bd.edge === "depart" || bd.edge === "both") && bd.departAt) return Math.max(start, Math.min(end, toMin(bd.departAt) - (Number.isFinite(bd.departBuffer) ? bd.departBuffer : EDGE_BUFFER_MIN[bd.departMode] ?? 60))); // departBuffer: 공항까지의 이동 + 공항에 닿아 있어야 하는 시간(D-140)
  return end;
}
/**
 * 이동 구간의 둘째 줄들(T-116): 첫 이동의 "…에서 출발"과 노선·대안을 따로 줄로 둔다(한 줄에 이으면 폭 390px 화면에서 잘렸다).
 * v: legView의 결과({route, alts}), originName: 그날 첫 이동의 출발지 이름(아니면 ""). 반환: 줄 글의 배열(0~2개)
 */
export function legSubLines(v, originName = "") {
  const rest = [v && v.route, v && v.park, v && v.alts ? `대안 ${v.alts}` : ""].filter(Boolean).join(" · ");
  return [originName ? `${originName}에서 출발` : "", rest].filter(Boolean);
}
/** 돌아가는 이동 구간(D-148)의 아랫줄: 어디로 돌아가는지와 경로·대안. originName: 그날의 시작점 이름(숙박 구역이나 여행지) */
export function retSubLines(v, originName = "") {
  const rest = [v && v.route, v && v.park, v && v.alts ? `대안 ${v.alts}` : ""].filter(Boolean).join(" · ");
  return [originName ? `돌아가는 이동 · ${originName}까지` : "돌아가는 이동", rest].filter(Boolean);
}
/** 이동 구간의 글이 들어갈 최소 높이(px): 한 줄 28, 둘째 줄이 있거나 첫 이동이면 46, 셋째 줄까지면 64. 구글맵 링크가 있으면 50 이상 */
export function legMinPx(v, lines = 0, first = false) {
  const base = lines >= 2 ? 64 : lines === 1 || first ? 46 : 28;
  return v && v.link ? Math.max(50, base) : base;
}
export const ARRIVE_ALLOW_MIN = ARRIVE_PROC_MIN; // 입국 시각에 더하는 입국 절차 시간(분, 추정. E4 4절 3항, D-111)
/** 입국·출국 값에 옮겨 적는 공항 구간의 값. guess: 공항을 고르지 않아 가까운 공항으로 어림했다(D-150). m: 공항과 여행지의 직선거리(택시 요금 어림에 쓴다, D-156) */
const edgeInfo = (x) => ({ iata: x.iata || "", name: x.name || "", mode: x.mode || "road", via: x.via || null, ...(x.m > 0 ? { m: Math.round(x.m) } : {}), ...(x.guess ? { guess: true } : {}) });
/**
 * 첫날·마지막 날에 일정 생성으로 넘기는 도착·출발 값(E4 4절 3항, D-111, D-140). i: 날짜 번호(0부터), n: 날 수.
 * 첫날은 입국 시각 + 입국 절차 60분 + 공항에서 여행지까지의 이동(arrive.min)부터다. 그 값이 자정을 넘으면 23:59로 넘겨 첫날을 비운다(되감겨 00시대가 되면 도착 시각이 무시된다).
 * 마지막 날은 출국 시각(비행기 기준. 화면은 공항만 받는다)에서 공항에 닿아 있어야 하는 시간(AIRPORT_BEFORE_MIN)과 공항까지의 이동(depart.min)을 뺀 때까지다. 기간이 하루면 둘 다 적용하고 edge는 "both"다.
 * arrive, depart: 공항과 여행지 사이의 이동(e3.airportLeg의 값 {min, iata, name, mode, via}). 주지 않으면 전과 같다(입국 + 60분, 출국 3시간 전. 블록 없음).
 * 반환: {edge?: "arrive"|"depart"|"both", arriveAt?, departAt?, departMode?, departBuffer?, arrival?, departure?}(해당이 없으면 빈 객체).
 *   arrival: {at: 입국 시각(분), proc: 입국 절차(분), travel: 시내까지(분), end: 여행지에 닿는 시각(분), iata, name, mode, via, m?: 직선거리(m)} — 첫날 맨 앞의 입국 블록
 *   departure: {leave: 여행지를 떠나는 시각(분), travel: 공항까지(분), at: 공항에 닿는 시각(분), flight: 출국 시각(분), iata, name, mode, via, m?} — 마지막 날 맨 뒤의 출국 블록
 */
export function dayEdge(trip = {}, i, n, { arrive = null, depart = null } = {}) {
  const out = {}, info = edgeInfo;
  if (i === 0 && trip.timeIn) {
    const at = toMin(trip.timeIn), tr = arrive && arrive.min > 0 ? Math.round(arrive.min) : 0, end = Math.min(at + ARRIVE_ALLOW_MIN + tr, 23 * 60 + 59);
    out.edge = "arrive"; out.arriveAt = toHHMM(end);
    if (arrive) out.arrival = { at, proc: ARRIVE_ALLOW_MIN, travel: tr, end, ...info(arrive) };
  }
  if (i === n - 1 && trip.timeOut) {
    out.edge = out.edge ? "both" : "depart"; out.departAt = trip.timeOut; out.departMode = "flight";
    if (depart) { const flight = toMin(trip.timeOut), tr = depart.min > 0 ? Math.round(depart.min) : 0; out.departBuffer = AIRPORT_BEFORE_MIN + tr; out.departure = { leave: flight - AIRPORT_BEFORE_MIN - tr, travel: tr, at: flight - AIRPORT_BEFORE_MIN, flight, ...info(depart) }; }
  }
  return out;
}
/**
 * 시각을 넣지 않은 첫날·마지막 날의 입국·출국 값(E3 4절 6항, D-159): 공항을 골랐으면 걸리는 시간만 든 값을 만든다. 시각이 없으므로 일정에는 넣지 않고 화면에만 적는다.
 * trip: {timeIn, timeOut, airportIn, airportOut}, which: "arrival" | "departure", leg: 공항과 여행지 사이의 이동(e3.airportLeg의 값 {min, iata, name, mode, via, m}).
 * 돌려주는 값: 입국 {rough: true, proc: 입국 절차(분), travel: 시내까지(분), iata, name, mode, via, m?} | 출국 {rough: true, travel: 공항까지(분), before: 출발 전에 공항에 닿아 있어야 하는 시간(분), iata, …}
 * 또는 null(그쪽 시각을 넣었을 때, 공항을 고르지 않았을 때, 구간을 어림하지 못했거나 가까운 공항으로 어림한 값일 때)
 */
export function edgeRough(trip = {}, which, leg = null) {
  const out = which === "departure";
  if (out ? trip.timeOut || !trip.airportOut : trip.timeIn || !trip.airportIn) return null;
  if (!leg || leg.guess || !(leg.min >= 0)) return null;
  const travel = Math.round(leg.min), info = edgeInfo(leg);
  return out ? { rough: true, travel, before: AIRPORT_BEFORE_MIN, ...info } : { rough: true, proc: ARRIVE_ALLOW_MIN, travel, ...info };
}

/**
 * 입국·출국 블록의 글(D-140). day: 일정의 그날(arrival, departure), cityName(id): 여행지 이름. which: "arrival" | "departure". 블록이 없으면 null.
 * 돌려주는 값 {title: "입국 · MAD", range: "14:00–15:36", parts: "입국 절차 1시간 + 시내까지 36분", tag: "추정", t0, t1}. 시각이 하루를 벗어나면(자정 전 출발 등) 0~24시로 자른다.
 * 공항을 고르지 않아 가까운 공항으로 어림한 블록(x.guess)은 parts 끝에 EDGE_GUESS_NOTE를 붙인다(D-150).
 * 시각을 넣지 않아 걸리는 시간만 든 값(x.rough, edgeRough)은 range가 ""이고 t0·t1이 없으며 rough가 true다(D-159)
 */
export const EDGE_GUESS_NOTE = "(가까운 공항으로 어림)";
export function edgeView(day, which, cityName = (id) => id) {
  const x = day && day[which]; if (!x) return null;
  const ap = x.iata || x.name || "공항", clock = (t) => hhmm(Math.max(0, Math.min(24 * 60 - 1, t)));
  const via = !x.via ? "" : x.mode === "car" || x.mode === "bus" ? ` · ${modeKo(x.mode)}` : ` · ${cityName(x.via)} 거쳐 ${modeKo(x.mode)}`; // 차량과 버스 등은 거쳐 가는 곳을 적지 않는다(같은 길이다)
  const guess = x.guess ? ` ${EDGE_GUESS_NOTE}` : "";
  const title = `${which === "arrival" ? "입국" : "출국"} · ${ap}`;
  const parts = which === "arrival" ? `입국 절차 ${dur(x.proc)}` + (x.travel > 0 ? ` + 시내까지 ${dur(x.travel)}${via}` : "") + guess
    : (x.travel > 0 ? `공항까지 ${dur(x.travel)}${via} + ` : "") + `출발 ${dur(x.rough ? x.before : x.flight - x.at)} 전 공항 도착` + guess;
  if (x.rough) return { title, range: "", parts, tag: "추정", rough: true };
  return which === "arrival" ? { title, range: `${clock(x.at)}–${clock(x.end)}`, parts, tag: "추정", t0: x.at, t1: x.end } : { title, range: `${clock(x.leave)}–${clock(x.flight)}`, parts, tag: "추정", t0: x.leave, t1: x.flight };
}

export const EDGE_LINK_LABEL = "구글맵에서 경로·시간표 확인 ↗";
/** 시각을 넣지 않아 걸리는 시간만 적은 입국·출국 카드에 붙이는 글(D-159): 일정에 넣은 시간이 아님을 알린다 */
export const EDGE_ROUGH_NOTE = { arrival: "도착 시각을 넣지 않아 일정에는 반영하지 않은 시간입니다.", departure: "출발 시각을 넣지 않아 일정에는 반영하지 않은 시간입니다." };
/** 일정의 그날에는 없고 지금 설정으로 센 입국·출국 값을 적은 카드에 붙이는 글(D-159. 값의 stale): 일정을 만든 뒤에 시각을 넣었거나 입국·출국 값을 적기 전에 만든 일정이라 그날의 일정이 이 시각에 맞춰져 있지 않다 */
export const EDGE_STALE_NOTE = "이 시각은 지금 일정에 반영되어 있지 않습니다. 일정을 다시 만들면 이 날 일정을 시각에 맞춥니다.";
/**
 * 입국·출국 카드의 글(D-156): 하루 화면 위쪽에 공항과 여행지 사이를 어떻게 가는지 적는다. 시간은 블록과 같은 어림값이고, 실제 경로와 시간표는 구글맵 링크로 본다(누를 때만 연다).
 * day: 일정의 그날, which: "arrival" | "departure", cityName(id): 여행지 이름.
 * ctx: {airport: 공항 레코드(없으면 링크 없음), city: 그 구간의 여행지 레코드, car: 차 여행, taxi: 공항의 도시가 그 여행지일 때 그 도시의 택시 요금표(없으면 null)}
 * 돌려주는 값 {key, title: "입국 · MAD → 마드리드", parts, tag: "추정", when: "18:00 도착 → 19:36쯤 마드리드 도착", how: 무엇을 기준으로 한 시간인지, fare: 택시 요금 어림 | "", link, label, note, rough} 또는 null(블록이 없을 때).
 * 시각을 넣지 않아 걸리는 시간만 든 값(edgeRough, D-159)이면 when이 "도착한 뒤 마드리드까지 약 1시간 36분"(출국은 "비행기 출발 약 3시간 4분 전에 바르셀로나에서 출발")이고 note에 EDGE_ROUGH_NOTE를 적는다.
 * 일정을 만든 뒤에 넣은 시각으로 센 값(x.stale)이면 note에 EDGE_STALE_NOTE를 적는다. 전체 일정 화면의 입국·출국 줄도 이 값의 title과 when을 쓴다
 */
export function edgeCardView(day, which, cityName = (id) => id, { airport = null, city = null, car = false, taxi = null } = {}) {
  const v = edgeView(day, which, cityName); if (!v) return null;
  const x = day[which], out = which === "departure", ap = x.iata || x.name || "공항", name = city ? cityName(city.id) : cityName(day.base || day.cityId);
  const clock = (t) => hhmm(Math.max(0, Math.min(24 * 60 - 1, t)));
  const when = x.rough ? (out ? `비행기 출발 약 ${dur(x.travel + x.before)} 전에 ${name}에서 출발` : `도착한 뒤 ${name}까지 약 ${dur(x.proc + x.travel)}`)
    : out ? `${clock(x.leave)}쯤 출발 → ${clock(x.at)} 공항 도착 → ${clock(x.flight)} 비행기` : `${clock(x.at)} 도착 → ${clock(x.end)}쯤 ${name} 도착`;
  let how = "";
  if (x.travel > 0) {
    if (x.via && x.mode !== "car" && x.mode !== "bus") how = out ? `${cityName(x.via)}까지 ${modeKo(x.mode)}로 간 뒤 공항까지 차량으로 가는 시간입니다(역을 오가는 여유 포함).` : `공항에서 ${cityName(x.via)} 시내까지 차량으로 간 뒤 ${modeKo(x.mode)}로 가는 시간입니다(역을 오가는 여유 포함).`;
    else if (car || x.mode === "car") how = "차량으로 가는 시간의 어림입니다.";
    else if (x.mode === "bus") how = "버스 등으로 가는 시간의 어림입니다(버스 시간표 자료가 없습니다).";
    else how = "택시·차량으로 가는 시간의 어림입니다. 대중교통은 더 걸릴 수 있습니다.";
  }
  // 택시 요금(추정): 공항에서 바로 가는 구간이고 그 도시의 요금표가 있을 때만. 직선거리 × 우회 계수에 기본요금·km당 요금(낮~밤)과 공항 할증을 더한다
  let fare = "";
  if (taxi && !car && !x.via && x.mode === "road" && x.m > 0 && Number(taxi.per_km_eur) > 0) {
    const km = x.m * E3_PARAMS.carDetour / 1000, add = Number(taxi.airport_eur) || 0, f = (per) => Math.round(Math.max(Number(taxi.min_eur) || 0, (Number(taxi.base_eur) || 0) + km * per) + add);
    const lo = f(Number(taxi.per_km_eur)), hi = f(Number(taxi.per_km_eur_night) || Number(taxi.per_km_eur));
    fare = `택시 요금 약 €${lo}${hi > lo ? `~${hi}` : ""}(추정${add > 0 ? ", 공항 할증 포함" : ""})`;
  }
  return { key: which, title: out ? `출국 · ${name} → ${ap}` : `입국 · ${ap} → ${name}`, parts: v.parts, tag: v.tag, when, how, fare, link: gmapsAirportLink(airport, city, { toAirport: out, car }), label: EDGE_LINK_LABEL, note: x.rough ? EDGE_ROUGH_NOTE[which] : x.stale ? EDGE_STALE_NOTE : "", rough: !!x.rough };
}

/**
 * 도착·출발 시각을 넣지 않아 온종일로 잡은 날의 안내(D-116, 50건 검증 T13). trip: {timeIn, timeOut}, n: 날 수, i: 그날의 번호(0부터. 개요는 null).
 * 개요(i가 null)는 빠진 쪽을 모두 적고, 하루 화면은 그날이 첫날이나 마지막 날일 때만 적는다. 돌려주는 값: 글(없으면 "")
 */
export function edgeNote(trip = {}, n = 0, i = null) {
  if (!(n > 0)) return "";
  const noIn = !trip.timeIn && (i == null || i === 0), noOut = !trip.timeOut && (i == null || i === n - 1);
  if (!noIn && !noOut) return "";
  const which = noIn && noOut ? (n === 1 ? "이 날" : i == null ? "첫날과 마지막 날" : "이 날") : noIn ? (i == null ? "첫날" : "이 날") : i == null ? "마지막 날" : "이 날";
  const what = noIn && noOut ? "도착·출발 시각" : noIn ? "도착 시각" : "출발 시각";
  return `${which}을 온종일로 잡았습니다. ${what}을 넣으면 그날 일정을 시각에 맞춥니다.`;
}

// ── 타임라인 구간 ──
/**
 * 그날 일정을 시간 구간으로 나눈다(문서 04 5절: 블록, 이동 막대, 빈 시간). 일정 생성의 순서 그대로다:
 * 장소마다 앞 장소(첫 장소는 출발지)에서의 이동(leg) → 기다림(wait: 영업 시작·예약 시각까지) → 머묾(place). 식사 칸(meal)은 그 자리에.
 * end를 주면 마지막 항목 뒤부터 end까지를 빈 시간(free)으로 둔다. 1분이 안 되는 틈은 버린다.
 * 이동일(day.move)은 맨 앞에 이동 블록(move) 구간을 둔다(E4 4절 3항, D-096). 그 뒤 구간은 도착 시각부터 이어진다.
 * 첫날은 맨 앞에 입국 블록(arrive: 입국 시각~여행지에 닿는 시각), 마지막 날은 맨 뒤에 출국 블록(depart: 여행지를 떠나는 시각~출국 시각)을 둔다(day.arrival, day.departure. D-140).
 * 저녁(저녁 칸이나 저녁이 된 식당) 앞에서 기다리는 구간은 wait에 rest: true를 붙인다(저녁이 20:00부터라 생기는 쉬는 시간, D-143).
 * 돌아가는 이동(day.ret, D-148)은 마지막 항목 뒤에 ret 구간으로 둔다. 그 뒤부터 end까지가 빈 시간(free)이다.
 * 당일치기 날(D-131)은 돌아오는 이동(back) 뒤에, 본거지에 돌아와서 먹는 저녁(day.backDinner, D-162)을 meal 구간(home: true)으로 둔다. 돌아온 시각과 저녁 사이의 틈은 쉬는 시간(wait, rest: true)이다.
 * 떠나기 전 구간이 있는 날(day.move.lead = 이동 블록 앞에 오는 항목 수, D-165)은 그 항목들을 먼저 두고 이동 블록을 그 뒤에 둔다. 그 구간의 첫 이동에는 떠나는 곳의 출발 자리 이름(origin)이 붙고,
 * 마지막 항목과 떠나는 시각 사이의 틈은 wait에 depart: true를 붙인다(떠나기 전 빈 시간). 이동 블록 뒤의 첫 이동은 다시 first다(도착한 곳에서 출발).
 * 돌아오는 시각을 정한 날(D-165)은 마지막 항목과 돌아오는 이동 사이의 틈을 free로 둔다.
 * 돌려주는 값: [{type: "arrive"|"move"|"leg"|"wait"|"place"|"meal"|"ret"|"free"|"back"|"depart", t0, t1, ...}]. place에는 id·no(장소 번호, 지도 핀과 같다)·item, leg와 ret에는 travel, leg에는 first·to(떠나기 전 구간의 첫 이동에는 origin도), move에는 move,
 *   돌아와서 먹는 저녁(meal)과 그 앞의 쉬는 시간(wait)에는 home: true
 */
export function daySegments(day, { end = null } = {}) {
  const items = ((day && day.items) || []).filter(Boolean);
  if (!items.length) return [];
  const st = dayStats(day);
  let t = Number.isFinite(st.start) ? Math.min(st.start, items[0].start) : items[0].start;
  const out = [];
  const gap = (a, b, rest = false) => { if (b - a >= 1) out.push({ type: "wait", t0: a, t1: b, ...(rest ? { rest: true } : {}) }); };
  // 첫날: 입국해서 여행지에 닿기까지(D-140). 그 뒤 구간은 닿은 시각부터 이어진다
  const arr = day && day.arrival;
  if (arr && Number.isFinite(arr.at) && Number.isFinite(arr.end) && arr.end > arr.at) { out.push({ type: "arrive", t0: arr.at, t1: arr.end, arrival: arr }); t = Math.max(t, arr.end); }
  const mv = moveOf(day), lead = mv && Number.isFinite(mv.lead) && mv.lead > 0 ? Math.min(Math.round(mv.lead), items.length) : 0; // 떠나기 전 구간의 항목 수(D-165)
  let no = 0, firstPlace = true;
  const putMove = () => { if (lead && mv.start - t >= 1) out.push({ type: "wait", t0: t, t1: mv.start, depart: true }); out.push({ type: "move", t0: mv.start, t1: mv.end, move: mv }); t = Math.max(t, mv.end); firstPlace = true; };
  if (mv && !lead) putMove();
  const leadOrigin = lead && mv.origin && mv.origin.name ? mv.origin.name : "";
  for (let idx = 0; idx < items.length; idx++) {
    const it = items[idx];
    if (lead && idx === lead) putMove();
    if (it.kind === "meal") { gap(t, it.start, it.meal === "dinner"); out.push({ type: "meal", t0: Math.max(t, it.start), t1: it.end, meal: it.meal }); t = Math.max(t, it.end); continue; }
    if (it.kind !== "place") continue;
    const tr = it.travel || null, tm = tr && tr.min > 0 ? tr.min : 0;
    if (tm > 0) { const t1 = Math.max(t, Math.min(t + tm, it.start)); out.push({ type: "leg", t0: t, t1, travel: tr, first: firstPlace, to: it.id, ...(idx < lead && firstPlace ? { origin: leadOrigin } : {}) }); t = t1; }
    gap(t, it.start, it.meal === "dinner");
    no += 1; firstPlace = false;
    const s = Math.max(t, it.start);
    out.push({ type: "place", t0: s, t1: Math.max(s, it.end), id: it.id, no, item: it });
    t = Math.max(t, it.end);
  }
  if (lead && lead >= items.length) putMove(); // 도착한 뒤의 항목이 없는 날
  // 돌아가는 이동(D-148): 마지막 장소에서 그날의 시작점까지. 일정 생성이 붙였을 때만 있다
  const rt = day && day.ret;
  if (rt && rt.travel && Number.isFinite(rt.start) && Number.isFinite(rt.end) && rt.end > rt.start) { const a = Math.max(t, rt.start), b = a + (rt.end - rt.start); out.push({ type: "ret", t0: a, t1: b, travel: rt.travel }); t = b; }
  const bk = backOf(day);
  // 당일치기 날: 본거지로 돌아오는 이동(D-131). 돌아온 뒤의 시간은 그 여행지에서 쓸 수 없으므로 빈 시간으로 적지 않는다
  if (bk) {
    if (bk.start - t >= 1) out.push({ type: "free", t0: t, t1: bk.start }); // 돌아오는 시각을 정한 날: 떠나기 전에 남는 시간(D-165)
    const b1 = Math.max(t, bk.end); out.push({ type: "back", t0: Math.max(t, bk.start), t1: b1, move: bk });
    const dn = backDinnerOf(day); // 돌아와서 먹는 저녁(D-162)
    if (dn) { const s = Math.max(b1, dn.start); if (s - b1 >= 1) out.push({ type: "wait", t0: b1, t1: s, rest: true, home: true }); out.push({ type: "meal", t0: s, t1: s + (dn.end - dn.start), meal: "dinner", home: true }); }
    return out;
  }
  // 마지막 날: 여행지를 떠나 공항에 닿고 출국하기까지(D-140). 떠나는 시각까지 남는 시간은 빈 시간으로 둔다
  const dep = day && day.departure;
  if (dep && Number.isFinite(dep.leave) && Number.isFinite(dep.flight) && dep.flight > dep.leave) {
    const leave = Math.max(t, dep.leave);
    if (leave - t >= 1) out.push({ type: "free", t0: t, t1: leave });
    out.push({ type: "depart", t0: leave, t1: Math.max(leave, dep.flight), departure: dep });
    return out;
  }
  if (Number.isFinite(end) && end - t >= 1) out.push({ type: "free", t0: t, t1: end });
  return out;
}

/** 한가한 시간으로 적는 가장 짧은 길이(분, 추정): 이보다 짧은 틈은 "빈 시간"으로만 적는다 */
export const FREE_NOTE_MIN = 60;
/**
 * 타임라인의 빈 구간에 적는 글(D-141). 하루 끝에 남는 시간(free)은 "자유 시간"으로, 사이에 뜬 시간(wait)은 "빈 시간"으로 적고,
 * FREE_NOTE_MIN분 이상이면 무엇을 하는 시간인지 덧붙인다(강도의 하루 활동 시간을 넘겨 채우지 않으므로 남는 시간은 쉬는 시간이다). g: daySegments의 wait·free 구간.
 * 저녁 앞에서 기다리는 구간(g.rest)은 "쉬는 시간 … · 저녁 전"으로 적는다(D-143). 떠나기 전 구간의 끝과 떠나는 시각 사이(g.depart)는 "떠나기 전 빈 시간 …"으로 적는다(D-165)
 */
export function freeLabel(g) {
  const d = g.t1 - g.t0;
  if (g.depart) return `떠나기 전 빈 시간 ${dur(d)}`;
  if (g.rest) return `쉬는 시간 ${dur(d)} · 저녁 전`;
  if (g.type === "free") return `자유 시간 ${dur(d)}${d >= FREE_NOTE_MIN ? " · 쉬거나 주변 산책" : ""}`;
  return `빈 시간 ${dur(d)}${d >= FREE_NOTE_MIN ? " · 쉬어 가기" : ""}`;
}

/** 타임라인 1분의 높이(px). 시트에 쓸 수 있는 높이(avail)에 하루가 들어가게 하되 lo~hi 사이로(추정: 시안 B1의 0.58~1.3을 폰 글자 크기에 맞춰 좁힘) */
export function timelineScale(spanMin, availPx, { lo = 0.6, hi = 1.1 } = {}) {
  if (!(spanMin > 0) || !(availPx > 0)) return lo;
  return Math.min(hi, Math.max(lo, availPx / spanMin));
}

/**
 * 구간의 높이와 시각 눈금(문서 04 5절: 높이는 시간에 비례하되 최소 44px).
 * 높이 = 걸린 분 × k를 구간마다 size(seg)의 {min, max} 안으로 맞춘다. 블록·이동 글자가 들어갈 최소 높이 때문에 눈금 간격은 고르지 않을 수 있고,
 * 눈금은 그 시각이 든 구간 안에서 비례 자리에 둔다(구간 사이에서 시각이 어긋나지 않는다). 앞 눈금과 tickGap px보다 가까운 눈금은 뺀다.
 * 돌려주는 값: {segs: [{...seg, y, h, ticks: [{t, y}]}], ticks: [{t, y}](전체 기준 y), height}. 구간 안 눈금의 y는 그 구간 위쪽 기준이다
 */
export function layoutTimeline(segs = [], { k = 0.6, size = () => ({}), tickGap = 16 } = {}) {
  let y = 0;
  const out = segs.map((s) => {
    const d = Math.max(0, s.t1 - s.t0), lim = size(s) || {};
    const min = Number.isFinite(lim.min) ? lim.min : 0, max = Number.isFinite(lim.max) ? lim.max : Infinity;
    const h = Math.round(Math.min(Math.max(d * k, min), Math.max(min, max)) * 10) / 10;
    const r = { ...s, y: Math.round(y * 10) / 10, h, ticks: [] };
    y += h;
    return r;
  });
  const ticks = [];
  if (out.length) {
    const start = out[0].t0, end = out[out.length - 1].t1;
    let lastY = -Infinity;
    for (let T = Math.ceil(start / 60) * 60; T <= end; T += 60) {
      const s = out.find((g) => g.t0 <= T && T < g.t1) || (T === end ? out[out.length - 1] : null);
      if (!s) continue;
      const ry = s.t1 > s.t0 ? ((T - s.t0) / (s.t1 - s.t0)) * s.h : 0;
      const gy = Math.round((s.y + ry) * 10) / 10;
      if (gy - lastY < tickGap) continue;
      lastY = gy;
      s.ticks.push({ t: T, y: Math.round(ry * 10) / 10 });
      ticks.push({ t: T, y: gy });
    }
  }
  return { segs: out, ticks, height: Math.round(y * 10) / 10 };
}

// ── 이동 글자 ──
/** 이동 값의 표시: 사전 계산 값은 "계산", 그 밖(직선 추정, 대중교통 추정)은 "추정"(문서 04 9절) */
export const confTag = (x) => (x && x.confidence === "computed" ? "계산" : "추정");
/**
 * 블록 사이 이동 막대의 글(문서 04 5절 "도보 11분 · 900m" + 계산/추정). 1판 S5의 이동 줄과 같은 내용:
 * 수단·시간·거리, 대중교통 노선, 대안(수단과 시간), 대중교통이면 구글맵 경로 링크
 */
export function legView(tr) {
  if (!tr) return null;
  const main = `${modeKo(tr.mode)} ${dur(tr.min)}${tr.m ? ` · ${dist(tr.m)}` : ""}`;
  const route = Array.isArray(tr.legs) && tr.legs.length ? tr.legs.map((l) => l.route).filter(Boolean).join(" → ") : "";
  const alts = (tr.alternatives || []).map((a) => `${modeKo(a.mode)} ${dur(a.min)}`).join(" · ");
  return { mode: tr.mode, main, tag: confTag(tr), route, alts, link: tr.link || null, park: tr.mode === "car" && tr.park > 0 ? `주차 ${tr.park}분 포함` : "" }; // park: 차로 다니는 여행의 차량 구간(E3 4절 7항, D-132)
}

// ── 도시 사이 이동 카드 ──
/** 1판 trip_alts.js에서 복사(T-078): 추정 시간 안내 */
export const ESTIMATE_NOTE = "(추정)이 붙은 시간은 거리로 어림한 값이며 실제 시간표가 아닙니다. 운행 여부와 시간을 직접 확인하세요.";
/** 시간표가 아닌 값 모두에 붙이는 안내(문서 03 4절, D-051) */
export const TIMETABLE_NOTE = "앱의 이동 시간은 계획용 값이며 실제 시간표가 아닙니다. 운행 여부와 시간을 직접 확인하세요.";
/**
 * 도시 사이 이동 카드(문서 03 2판 "일정 모드: 하루"). ic: 일정 하루의 intercity({from, to, leg: {best, alternatives, options, link}}), cityOf(id).
 * 링크는 1판 S5와 같이 도시를 찾으면 늘 도시 이름 링크(gmapsTransitCities, D-058·D-060)로 다시 만들고, 못 찾으면 저장된 링크를 쓴다.
 * gap: 이 구간의 대중교통 자료가 어떤가(D-115, D-135). "nodata"(기차·버스 자료가 없는 곳이 낀 구간: 차량이 직선 거리 추정이고 rail 표시가 없다), "notrain"(자료에 직통 기차가 없다), ""(직통 기차가 있거나 바다를 건너는 구간).
 * notes: 카드에 적을 자료 안내 글(carNote, gapNote. 없으면 빈 배열).
 * 돌려주는 값: {from, to, best, alts, hasTrain, hasEstimate, link, gap, notes}. best·alts의 항목은 {mode, label, min, km, perDay, tag, via, viaShort, far}(뒤의 셋은 이용 공항을 아는 비행기만, 아니면 빈 문자열)
 */
// 비행기의 이용 공항(E3 4절 6항, D-097): 공항 하나의 표시 "마드리드 바라하스 국제공항(MAD)", 두 공항을 다 아는 비행기 선택지의 공항 쌍(아니면 null)
const apLabel = (a) => `${a.name || a.iata || ""}${a.name && a.iata ? `(${a.iata})` : ""}`;
const viaOf = (o) => (o && o.mode === "flight" && Array.isArray(o.airports) && o.airports.length === 2 && o.airports.every((a) => a && (a.name || a.iata)) ? o.airports : null);
export function intercityView(ic, cityOf = () => null) {
  if (!ic || !ic.leg || !ic.leg.best) return null;
  // via "마드리드 바라하스 국제공항(MAD) → 바르셀로나 엘프라트 공항(BCN)", viaShort "MAD → BCN", far "공항이 멀어 45분을 더한 값"
  const opt = (o) => {
    const v = viaOf(o);
    return { mode: o.mode, label: modeKo(o.mode), min: o.min, time: dur(o.min), km: o.km ?? null, dist: o.km ? dist(o.km * 1000) : "", perDay: perDayKo(o.perDay), tag: confTag(o),
      via: v ? `${apLabel(v[0])} → ${apLabel(v[1])}` : "", viaShort: v ? v.map((a) => a.iata || a.name).join(" → ") : "", far: v && o.accessExtra > 0 ? `공항이 멀어 ${dur(o.accessExtra)}을 더한 값` : "" };
  };
  const options = ic.leg.options && ic.leg.options.length ? ic.leg.options : [ic.leg.best, ...(ic.leg.alternatives || [])];
  const a = cityOf(ic.from), b = cityOf(ic.to);
  // 도로 구간: 차로 다니는 여행은 차량, 차 없이 다니는 여행은 "버스 등"(차량 시간에서 어림한 값, D-146)
  const car = options.find((o) => o.mode === "car" || o.mode === "bus"), hasTrain = options.some((o) => o.mode === "train"), bus = !!car && car.mode === "bus";
  // 도로 구간이 없으면 바다를 건너는 구간이다. 직통 기차가 있으면 안내가 없다. 없으면 두 곳이 기차 자료에 있는지로 가른다(차량이 직선 추정이어도 rail이 있으면 자료에 있는 곳이다, D-135). 버스 등은 바탕이 된 차량 값(road)으로 본다
  const gap = !car || hasTrain ? "" : (car.road || car.confidence) === "estimate" && !car.rail ? "nodata" : "notrain";
  return {
    gap, notes: [car ? (bus ? BUS_NOTE : CAR_NOTE) : "", (bus ? GAP_NOTE_BUS : GAP_NOTE)[gap] || ""].filter(Boolean),
    from: ic.from, to: ic.to, best: opt(ic.leg.best),
    alts: options.filter((o) => o !== ic.leg.best && !(o.mode === ic.leg.best.mode && o.min === ic.leg.best.min)).sort((x, y) => x.min - y.min).map(opt),
    hasTrain: options.some((o) => o.mode === "train"), hasEstimate: options.some((o) => o.confidence === "estimate"),
    link: a && b ? gmapsTransitCities(a, b) : ic.leg.link || ic.leg.best.link || null,
  };
}

/** 차량 값의 뜻(D-115, 50건 검증 T6: 차 없이 다니는 사람에게 "차량"의 뜻이 분명하지 않다) */
export const CAR_NOTE = "차량은 자가용·렌터카·택시로 직접 가는 시간입니다.";
/** 대중교통 자료가 없는 구간의 안내(D-115). 도시 간 자료에는 Renfe 직통 기차만 있고 버스는 없다(E3 4절 5항) */
export const GAP_NOTE = {
  nodata: "이 구간은 기차·버스 자료가 없어 기차·버스 시간을 보이지 못합니다. 실제로는 다닐 수 있으니 구글맵 시간표에서 확인하세요.",
  notrain: "자료에 직통 기차가 없는 구간입니다. 버스 자료는 없어, 갈아타는 기차나 버스는 구글맵 시간표에서 확인하세요.",
};
/** 버스 등의 뜻(D-146): 차 없이 다니는 여행의 도로 구간. 버스 시간표 자료가 없어 차량 시간에서 어림한다 */
export const BUS_NOTE = `버스 등은 시간표 자료가 없어 차량 시간의 ${E3_PARAMS.busFactor}배로 어림한 값입니다. 실제 수단과 시간은 구글맵 시간표에서 확인하세요.`;
/** 버스 등으로 적은 구간의 기차 자료 안내(D-146). GAP_NOTE와 같은 갈래다 */
export const GAP_NOTE_BUS = {
  nodata: "기차 자료가 없는 곳이 낀 구간이라 기차 시간은 보이지 못합니다.",
  notrain: "자료에 직통 기차가 없는 구간입니다. 갈아타는 기차는 구글맵 시간표에서 확인하세요.",
};
/** 이동 블록의 여유가 뜻하는 것(E4 4절 3항, D-096, D-146): 떠나는 곳에서 역·공항·항구·정류장까지와 도착한 뒤 시내까지 */
export const MOVE_ALLOW_KO = { train: "역을 오가는 여유", flight: "공항을 오가는 여유", ferry: "항구를 오가는 여유", bus: "정류장을 오가는 여유" };
/** 이동일 안내(이동 카드): 출발 시각과 그날 일정의 시작. 떠나는 시각은 하루 시작 시각이고, 그날 일정에 뜬 시간이 줄면 1시간까지 늦춘다(E4 LATE_START_MOVE_MAX, D-145) */
export const MOVE_NOTE = "이 날 일정은 도착한 뒤에 시작합니다. 떠나는 시각은 하루 시작 시각이며, 도착한 뒤의 일정에 빈 시간이 줄면 1시간까지 늦춥니다. 여유는 어림값입니다.";
/** 떠나는 시각을 직접 정한 날의 안내(이동 카드, D-165) */
export const MOVE_NOTE_SET = "떠나는 시각을 직접 정한 날입니다. 도착한 곳의 일정은 도착한 뒤에 시작합니다. 여유는 어림값입니다.";
/** 떠나기 전에 들르는 곳이 있는 날의 안내(이동 카드, D-165). set: 떠나는 시각을 직접 정했는가 */
export const moveLeadNote = (set = false) => (set ? "떠나는 시각을 직접 정한 날입니다. 떠나는 곳의 장소는 그 시각 전에 놓았습니다. 여유는 어림값입니다." : "떠나는 곳의 장소를 먼저 보고, 마지막 곳이 끝나는 시각에 떠나는 것으로 잡았습니다. 여유는 어림값입니다.");
/** 돌아오는 시각을 직접 정한 날의 안내(이동 카드, D-165). onward: 들렀다 가는 날(다음 숙박지로 간다) */
export const backSetNote = (onward = false) => `떠나는 시각을 직접 정한 날입니다. 이 날 일정의 끝을 그 시각에 맞췄습니다. 저녁은 ${onward ? "도착한" : "돌아온"} 뒤에 먹는 것으로 잡았습니다. 여유는 어림값입니다.`;
/** 이동 블록의 떠나는 시각을 끌어 옮길 때의 단위(분, 추정. D-165) */
export const DEPART_STEP_MIN = 15;
/**
 * 이동 블록의 떠나는 시각을 옮길 수 있는 범위(E4 4절 3항 "떠나는 시각을 정한 이동", D-165. e4.departLimits와 같은 계산을 일정의 그날 값으로 한다).
 * day: 일정 하루({move, back}), end: 그날의 마감(분. dayEndMin).
 * 돌려주는 값: {go: 가는 이동 {min, max, cur, set} | null, back: 돌아오는 이동 {min, max, cur, set} | null}.
 *  - go: 05:00부터 도착이 그날의 마감(돌아오는 이동이 있으면 그 이동이 마감까지 끝나는 시각)을 넘지 않는 시각까지
 *  - back: 도착한 시각부터 늦어도 떠나야 하는 시각(latest)까지
 * 옮길 자리가 없으면(max가 min보다 이르다) null
 */
export function legLimits(day, { end = 22 * 60 } = {}) {
  const mv = moveOf(day), bk = backOf(day);
  if (!mv) return { go: null, back: null };
  const len = mv.end - mv.start, bl = bk ? bk.end - bk.start : 0;
  const go = { min: Math.min(DEPART_EARLIEST, mv.start), max: Math.max(end - bl - len, mv.start), cur: mv.start, set: !!mv.set };
  const back = bk && Number.isFinite(bk.latest) ? { min: Math.min(mv.end, bk.start), max: Math.max(bk.latest, bk.start), cur: bk.start, set: !!bk.set } : null;
  return { go: go.max > go.min ? go : null, back: back && back.max > back.min ? back : null };
}
/** 끌어 놓은 시각을 DEPART_STEP_MIN 단위로 맞추고 범위 안으로 넣는다(D-165). lim: legLimits의 go나 back */
export function snapDepart(min, lim, step = DEPART_STEP_MIN) {
  if (!lim || !Number.isFinite(min)) return null;
  const lo = Math.ceil(lim.min / step) * step, hi = Math.floor(lim.max / step) * step;
  if (hi < lo) return Math.max(lim.min, Math.min(lim.max, Math.round(min)));
  return Math.max(lo, Math.min(hi, Math.round(min / step) * step));
}
/** 당일치기 날의 돌아오는 이동 안내(이동 카드, D-131) */
export const BACK_NOTE = "이 날 일정을 마치고 떠나는 것으로 봅니다. 하루 마감 시각까지 돌아오도록 이 날 일정의 끝을 당겼습니다. 저녁은 돌아온 뒤에 먹는 것으로 잡았습니다. 여유는 어림값입니다.";
/** 들렀다 가는 날의 다음 숙박지로 가는 이동 안내(이동 카드, D-163) */
export const ONWARD_NOTE = "이 날 일정을 마치고 떠나는 것으로 봅니다. 하루 마감 시각까지 다음 숙박지에 닿도록 이 날 일정의 끝을 당겼습니다. 저녁은 도착한 뒤에 먹는 것으로 잡았습니다. 여유는 어림값입니다.";
/**
 * 이동일의 이동 블록 표시(타임라인 맨 앞의 블록과 이동 카드의 시각 줄. 문서 03 2판 "일정 모드: 하루", 문서 04 이동 블록, D-096).
 * day: 일정 하루({move: {start, end, mode, min, allow}, intercity?: {from, to}, cityId}), cityName(id) → 여행지 이름
 * 돌려주는 값: {mode, from, to, route: "마드리드 → 바르셀로나", depart: "09:00", arrive: "13:02", range: "09:00–13:02",
 *   parts: "기차 3시간 2분 + 역을 오가는 여유 1시간", total: 분, tag: "추정"|"계산",
 *   set: 떠나는 시각을 사용자가 정했는가(D-165), lead: 이동 블록 앞에 오는 항목 수(떠나기 전 구간, D-165),
 *   via: 비행기로 가는 날의 이용 공항 "마드리드 바라하스 국제공항(MAD) → 바르셀로나 엘프라트 공항(BCN)"(도시 간 구간의 비행기 선택지에 두 공항이 있을 때. 아니면 "". 일정표에 쓴다, D-128)}. 이동 블록이 없으면 null.
 * 자정을 넘는 시각은 "다음 날 01:20"으로 적는다. 여유가 들어가면 어림값이라 늘 "추정"이고, 여유가 없으면(차량) 도시 간 구간의 계산/추정을 따른다.
 * back이 참이면 당일치기 날의 돌아오는 이동(day.back, day.intercityBack, D-131)을 같은 꼴로 돌려준다(그 여행지 → 본거지. 들렀다 가는 날은 그 여행지 → 다음 숙박지, D-163)
 */
export function moveView(day, cityName = (id) => id, { back = false } = {}) {
  const m = back ? backOf(day) : moveOf(day);
  if (!m) return null;
  const ic = (day && (back ? day.intercityBack : day.intercity)) || null, best = ic && ic.leg && ic.leg.best;
  const allow = Number.isFinite(m.allow) && m.allow > 0 ? m.allow : 0, min = Number.isFinite(m.min) && m.min > 0 ? m.min : m.end - m.start - allow;
  const clock = (t) => (t >= 1440 ? "다음 날 " : "") + hhmm(t);
  const from = back ? cityName((ic && ic.from) || day.cityId) : ic && ic.from ? cityName(ic.from) : "", to = cityName((ic && ic.to) || (back ? day.base || day.onward : day.cityId));
  const leg = (ic && ic.leg) || null, ap = m.mode === "flight" && leg ? viaOf([leg.best, ...(leg.alternatives || []), ...(leg.options || [])].find((o) => viaOf(o))) : null;
  return {
    mode: m.mode, from, to, route: from ? `${from} → ${to}` : `${to}까지 이동`,
    depart: clock(m.start), arrive: clock(m.end), range: `${clock(m.start)}–${clock(m.end)}`,
    parts: `${modeKo(m.mode)} ${dur(min)}` + (allow ? ` + ${MOVE_ALLOW_KO[m.mode] || "오가는 여유"} ${dur(allow)}` : ""),
    total: m.end - m.start, tag: !allow && best && best.mode === m.mode ? confTag(best) : "추정",
    set: !!m.set, lead: !back && Number.isFinite(m.lead) && m.lead > 0 ? m.lead : 0,
    via: ap ? `${apLabel(ap[0])} → ${apLabel(ap[1])}` : "",
  };
}

// ── 비용 막대 ──
/** 비용 항목(1판 비용 패널과 같은 다섯 항목, 같은 순서) */
export const COST_KEYS = [["lodging", "숙박"], ["transit", "대중교통"], ["taxi", "택시"], ["entry", "입장"], ["meals", "식비"]];
/**
 * 항목별 범위 막대(문서 04 5절 비용). cost: e6 estimateCost의 결과. 막대는 모든 항목의 최댓값을 폭 1로 둔 비율이다(from, width는 0~1).
 * 값이 없는 항목은 missing과 이유(1판 패널의 "—", "입력 전")를 둔다: 숙박은 박 수를 정하지 않았을 때, 교통은 이용이 없거나 요금표가 없을 때
 */
export function costRows(cost) {
  if (!cost || !cost.total) return [];
  const t = cost.total;
  const ok = (v) => v && Number.isFinite(v.min) && Number.isFinite(v.max);
  const top = Math.max(1, ...COST_KEYS.map(([k]) => (ok(t[k]) ? t[k].max : 0)));
  const used = (k) => (cost.days || []).some((d) => d[k]);
  const pending = (k) => (cost.days || []).some((d) => d[k] && d[k].confidence === "none");
  return COST_KEYS.map(([key, label]) => {
    if (ok(t[key])) return { key, label, min: t[key].min, max: t[key].max, from: t[key].min / top, width: Math.max(0, t[key].max - t[key].min) / top, text: eurRange(t[key].min, t[key].max) };
    const reason = key === "lodging" ? "박 수를 정하면 더함" : pending(key) ? "요금표 입력 전" : used(key) ? "자료 없음" : "이용 없음";
    return { key, label, missing: true, reason, text: "—" };
  });
}
/** 비용 한 줄에 쓰는 합계와 든 항목 이름 */
export function costSummary(cost) {
  if (!cost || !cost.grand || !Number.isFinite(cost.grand.min)) return null;
  const rows = costRows(cost);
  return { min: cost.grand.min, max: cost.grand.max, text: eurRange(cost.grand.min, cost.grand.max), parts: rows.filter((r) => !r.missing).map((r) => r.label) };
}
