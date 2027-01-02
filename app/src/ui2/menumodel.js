// 2판 메뉴 시트에 보일 값을 만드는 순수 함수(T-078 8단계). DOM과 네트워크를 모른다(규칙 11). 테스트는 tests/app/ui2_menu.test.js
// docs/03-screen-flow.md 2판 2절 "메뉴 시트"(공유, 설정, 데이터 기준일, 출처 표기 전체, 앱 정보)·3절(역할), docs/04-design-rules.md 2판 1절(개발용 문구 없음)·9절(표기, 출처 표기).
// 1판에서 복사(T-078): screens/s7_share.js(공유 링크, 제안 목록, 승인된 메모, 구글맵 KML·CSV, 하루 경유지 링크, 계획 파일)와 screens/s8_settings.js(여행 저장소의 단추 조건,
// 상태·역할·수립자·버전·호출 한도, 서브 수립자 계정 검사, 출처 표기, 앱 정보)의 계산과 역할 조건. 화면 문구는 2판에 맞춰 개발용 표시(설계 문서 번호, 묶음 번호, 데이터 통계 수치)를 뺐다.
import { ROLE_LABEL, isLogin, normLogin } from "../engines/e7/roles.js";
import { parseRepo } from "../engines/e7/sync.js";
import { validateKey } from "../engines/e7/crypto.js";
import { describeProposal, sortProposals, visibleProposals, STATUS_LABEL, KIND_LABEL } from "../engines/e7/proposals.js";
import { toKML, toCSV, checkLimits, dayRouteLinks, MYMAPS_CSV_MAX_ROWS, MYMAPS_KML_MAX_BYTES } from "../engines/export.js";
import { modeKo } from "../engines/e3.js";
import { openOn, openingOf, windowsKo } from "../engines/hours.js";
import { longDate, periodTitle, tripSubline, tripLabel } from "./model.js";
import { backDinnerOf, homeDinnerNote, edgeView, hhmm, hhmmEnd, hhmmStart, hhmmSpan, dur, daySegments, dayStats, longTravel, longTravelText, legView, moveView, moveOf, backOf, dayTripView, mealMark, checkReasons, reasonKo, placeTitle, placeLocal, TIMETABLE_NOTE } from "./daymodel.js";
import { mapLinks, cityQueryName } from "./placemodel.js";

/** 메뉴의 묶음(문서 03 2판 메뉴 시트 줄). 서브 수립자 묶음은 저장소에 연결한 메인 수립자에게만 있다(1판 S8과 같은 조건) */
export const GROUP_INFO = {
  share: { title: "공유", icon: "share" },
  repo: { title: "여행 저장소", icon: "settings" },
  subs: { title: "서브 수립자", icon: "person" },
  data: { title: "데이터와 출처", icon: "book" },
  about: { title: "앱 정보", icon: "info" },
};
/** 보이는 묶음의 차례. role: E7 역할(main·sub·viewer·local), connected: 여행 저장소에 연결했는가 */
export function menuGroups({ role = "local", connected = false } = {}) {
  return ["share", "repo", ...(connected && role === "main" ? ["subs"] : []), "data", "about"];
}

/** 역할 이름. 1판의 "로컬(미연결)"은 사용자 말로 바꾼다 */
export function roleText(role) {
  if (role === "local" || !ROLE_LABEL[role]) return "연결 전 · 이 기기에서 편집";
  return ROLE_LABEL[role];
}

/**
 * 역할별로 보이거나 쓸 수 있는 것(1판 S7·S8의 조건을 그대로 옮김).
 * proposals: 제안 목록(메인·서브), decide: 승인·거절(메인), memo: 메모 제안 쓰기(서브), importPlan: 계획 파일 가져오기(메인·연결 전),
 * save: 저장 단추(연결한 메인. 1판은 모두에게 보이고 메인 말고는 잠갔다), subs: 서브 수립자 묶음(연결한 메인),
 * restoreMine: 보존된 내 변경 다시 적용(연결 전이거나 메인. 1판은 그 밖에는 잠갔다), token: 토큰 칸(모든 역할에 보인다. 입력은 수립자만 한다는 안내를 붙인다)
 */
export function menuAccess({ role = "local", connected = false } = {}) {
  return {
    proposals: role === "main" || role === "sub",
    decide: role === "main",
    memo: role === "sub",
    importPlan: role === "main" || role === "local",
    save: !!connected && role === "main",
    subs: !!connected && role === "main",
    restoreMine: !connected || role === "main",
    token: true,
  };
}

/** 제안 목록을 볼 수 없는 역할의 안내(1판 S7) */
export function proposalNote(role) {
  if (role === "viewer") return "공유자는 계획을 열람만 합니다. 제안은 서브 수립자가 보내고 메인 수립자가 승인합니다.";
  if (role === "local") return "여행 저장소에 연결하면 서브 수립자의 제안을 여기서 받고 승인할 수 있습니다.";
  return null;
}

/**
 * 저장 상태(메뉴 단추의 점과 메뉴 머리의 한 줄, 1판 머리의 버전 칩을 2판으로).
 * 돌려주는 값: {badge: null | "dot"(파랑: 저장 안 된 변경, 메인이 받은 대기 제안) | "warn"(흙빛: 저장 충돌, 오래됨), line, state, fab(메뉴 단추의 읽는 이름에 붙일 말)}.
 * state: "off"(연결 안 됨) | "conflict" | "stale" | "dirty" | "latest"
 */
export function syncStatus({ connected = false, dirty = false, stale = false, conflict = false, role = "local", pending = 0 } = {}) {
  if (!connected) return { badge: null, state: "off", line: "여행 저장소에 연결하지 않았습니다. 계획은 이 기기에만 저장됩니다.", fab: "" };
  const who = roleText(role);
  const wait = role === "main" && pending > 0 ? `제안 ${pending}건 대기` : "";
  let state = "latest", text = "최신";
  if (conflict) { state = "conflict"; text = "저장 충돌"; }
  else if (stale) { state = "stale"; text = "오래됨: 다른 기기에서 저장한 새 버전이 있습니다"; }
  else if (dirty) { state = "dirty"; text = "저장 안 된 변경"; }
  const badge = state === "conflict" || state === "stale" ? "warn" : state === "dirty" || wait ? "dot" : null;
  const line = ["연결됨", who, text, wait].filter(Boolean).join(" · ");
  const fab = [state === "conflict" ? "저장 충돌" : state === "stale" ? "새 버전 있음" : state === "dirty" ? "저장 안 된 변경" : "", wait].filter(Boolean).join(", ");
  return { badge, state, line, fab };
}

/**
 * 공유 링크(1판 S7과 같은 형식): 앱 주소(경로까지) + ?repo=저장소. 화면 판 매개변수(?ui=)와 Key는 넣지 않는다(받는 사람은 기본 화면인 2판으로 연다, T-078 10단계).
 * loc: {origin, pathname}. 저장소가 없으면 null
 */
export function shareUrl(cfg, loc) {
  const repo = cfg && cfg.repo;
  if (!repo || !loc) return null;
  return `${loc.origin}${loc.pathname}?repo=${encodeURIComponent(repo)}`;
}

/** 데이터 기준일 "2026년 11월 25일". 읽을 수 없으면 받은 값 그대로 */
export function dataDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
  return m ? `${+m[1]}년 ${+m[2]}월 ${+m[3]}일` : String(iso || "");
}

/** 시각 표기(문서 04 9절: 24시간제). 올해가 아니면 앞에 해를 붙인다. now: 견줄 지금(테스트용). 읽을 수 없으면 빈 글 */
export function stampText(iso, now = new Date()) {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return "";
  const p2 = (n) => String(n).padStart(2, "0");
  const y = d.getFullYear() !== now.getFullYear() ? `${d.getFullYear()}년 ` : "";
  return `${y}${d.getMonth() + 1}월 ${d.getDate()}일 ${p2(d.getHours())}:${p2(d.getMinutes())}`;
}

/** 출처 표기 전체(data/attribution.json의 sources): [{name, license, text, url}]. 1판 S8과 같은 항목 */
export function sourceRows(attribution) {
  return ((attribution && attribution.sources) || []).filter((s) => s && s.source).map((s) => ({ name: s.source, license: s.license || "", text: s.text || "", url: s.url || null }));
}

/** 1판 S7의 도시 이름(내보내기 파일의 설명 칸에 쓴다. 1판과 같은 파일이 나오게 1판 함수를 그대로 쓴다) */
export const v1CityName = (cities = []) => (id) => { const c = cities.find((x) => x.id === id); return c ? c.n.ko || c.n.en || c.n.es : id; };

/** CSV에 덧붙이는 열의 이름(D-104, 문서 03 4.6절). My Maps에서는 장소 정보 칸의 이름으로 보인다 */
export const CSV_COLS = ["날짜", "순서", "시작", "끝", "이동 수단"];
/**
 * 구글맵에 장소 한꺼번에 저장(1판 S7 "구글맵 일괄 저장"에서 복사): Google My Maps가 읽는 KML·CSV.
 * scope "itinerary"(일정에 든 장소, 일정이 없으면 고른 장소 전체) | "selection"(고른 장소 전체).
 * 설명 칸은 "범주 / 도시 / 날짜"이고 범주는 catName(범주 ID → 한국어 이름)으로 적는다(D-104. 이름을 모르면 ID 그대로).
 * CSV에는 일정의 날짜, 그날의 순서(지도 핀과 같은 번호), 시작·끝 시각, 앞 장소나 출발점에서 오는 수단과 분을 덧붙인다(D-104). 일정에 없는 장소는 빈칸.
 * 끝 시각은 일정표와 같이 적는다: 자정은 "24:00", 자정을 넘으면 "다음 날 00:15"(D-109. "00:15"만 적으면 그날 새벽으로 읽힌다, D-129)
 * 돌려주는 값: {dayCount, selCount, places, kml, csv(), lim: {rows, rowsOk, kmlBytes, kmlOk}}
 */
export function exportView({ plan, getPlace, cityName = (id) => id, catName = (id) => id, scope = "itinerary" }) {
  const dayPlaces = ((plan.itinerary && plan.itinerary.days) || []).flatMap((d) => d.items.filter((i) => i.kind === "place").map((i, k) => ({ p: getPlace(i.id), date: d.date, no: k + 1, item: i }))).filter((x) => x.p);
  const selPlaces = (plan.selection || []).map((id) => getPlace(id)).filter(Boolean);
  const places = scope === "itinerary" && dayPlaces.length ? dayPlaces.map((x) => x.p) : selPlaces;
  const at = new Map(dayPlaces.map((x) => [x.p.id, x]));
  const descOf = (p) => [p.cat && p.cat[0] && catName(p.cat[0]), cityName(p.city), (at.get(p.id) || {}).date].filter(Boolean).join(" / ");
  const clock = (v) => (Number.isFinite(v) ? hhmmStart(v) : ""); // 자정을 넘겨 시작하면 "다음 날 00:10"(D-133)
  const vals = (p) => { const x = at.get(p.id); if (!x) return ["", "", "", "", ""]; const tr = x.item.travel;
    return [x.date || "", String(x.no), clock(x.item.start), Number.isFinite(x.item.end) ? hhmmEnd(x.item.end) : "", tr && tr.min > 0 ? `${modeKo(tr.mode)} ${dur(tr.min)}` : ""]; };
  const cols = CSV_COLS.map((head, k) => ({ head, of: (p) => vals(p)[k] }));
  const kml = toKML(places, { name: `Trip01 ${(plan.trip && plan.trip.start) || ""}`, descOf });
  return { dayCount: dayPlaces.length, selCount: selPlaces.length, places, kml, csv: () => toCSV(places, { descOf, cols }), lim: checkLimits(places, kml) };
}
/** 구글맵 파일 한도 안내(1판 S7 문구를 2판 말로). ok가 거짓이면 흙빛으로 보인다 */
export function limitText(lim) {
  const ok = !!(lim && lim.rowsOk && lim.kmlOk);
  const kb = lim ? Math.round(lim.kmlBytes / 1000) : 0;
  return { ok, text: `지금 ${lim ? lim.rows : 0}곳 · KML ${kb.toLocaleString("en-US")}KB · ${ok ? "한도 안" : "한도 넘음"}` };
}
export const MYMAPS_NOTE = `Google My Maps의 "가져오기"로 KML이나 CSV 파일을 올리면 장소가 한 번에 표시됩니다. 한도는 CSV ${MYMAPS_CSV_MAX_ROWS.toLocaleString("en-US")}줄, KML ${MYMAPS_KML_MAX_BYTES / 1e6}MB입니다.`;

/**
 * 하루 경유지 링크(1판 S7에서 복사): 날짜마다 숙소(일정의 출발점)에서 그날 장소를 차례로 잇는 구글맵 경로.
 * 구간의 수단을 따른다(D-104, export.js dayRouteLinks): 같은 수단이 이어지는 구간을 한 링크로 묶고 경유지는 모바일 구글맵의 한도로 3곳까지, 대중교통은 한 구간에 링크 하나.
 * 돌려주는 값: [{n, date, dateText, city, links: [{label: "구간 1 · 도보", mode: "도보"(수단을 모르면 ""), route, url}]}]. 일정이 없으면 빈 목록
 */
export function dayLinkRows({ plan, getPlace, cityName = (id) => id }) {
  return ((plan.itinerary && plan.itinerary.days) || []).map((d, i) => ({
    n: i + 1, date: d.date, dateText: longDate(d.date), city: cityName(d.cityId),
    links: dayRouteLinks(d.items, getPlace, d.origin || null).map((l, k) => { const mode = l.by ? modeKo(l.by) : "";
      return { label: `구간 ${k + 1}${mode ? ` · ${mode}` : ""}`, mode, route: [l.from.name, ...l.via.map((v) => v.name), l.to.name].join(" → "), url: l.url }; }),
  }));
}

// ── 일정표(T-111, D-104. 문서 03 4.6절) ──
/** 일정표의 안내 문구(글과 인쇄에 같이 쓴다) */
export const SHEET_NOTES = [TIMETABLE_NOTE, "영업시간은 참고값입니다. 가기 전에 확인하세요."];
/** 일정표에 쓰인 표시의 뜻(D-128). 그 표시가 일정표에 나올 때만 아래쪽 안내에 덧붙인다 */
export const SHEET_TAG_NOTE = "이동 시간 뒤의 \"추정\"은 거리로 어림한 값이고 \"계산\"은 길이나 열차 시간표로 미리 계산한 값입니다.";
export const SHEET_CHECK_NOTE = "\"확인 필요\"는 가기 전에 직접 확인할 것을 적은 줄입니다.";
export const SHEET_UNVERIFIED_NOTE = "\"검증되지 않은 장소\"는 한 가지 자료에만 있어, 지금도 있는 곳인지 다른 자료로 확인하지 못한 곳입니다.";
/** 일정표 아래쪽 안내: 늘 적는 둘(SHEET_NOTES)과, 날들의 줄에 나온 표시의 뜻. days: sheetDoc이 만든 날 목록 */
export function sheetNotes(days = []) {
  const rows = (days || []).flatMap((d) => (d && d.rows) || []);
  const checks = rows.flatMap((r) => (r.type === "place" && r.checks) || []);
  return [...SHEET_NOTES, ...(rows.some((r) => r.tag) ? [SHEET_TAG_NOTE] : []), ...(checks.length ? [SHEET_CHECK_NOTE] : []), ...(checks.includes("검증되지 않은 장소") ? [SHEET_UNVERIFIED_NOTE] : [])];
}
const RESERVE_MARK = { required: "예약 필요", recommended: "예약 권장" }; // plan.js의 블록 표시와 같은 글
const MEAL_SLOT_KO = { lunch: "점심", dinner: "저녁", snack: "간식" }; // plan.js의 끼니 칸과 같은 글
const RAW_HOURS_MAX = 60; // 읽지 못한 영업시간 글은 이 글자 수까지만 보인다
/**
 * 그날의 영업시간 한 줄(일정표). 일정 엔진이 그 날짜로 읽은 값이다(E4 4절 6항, D-099. hours.js openOn).
 * "그날 영업 10:00~20:00", "그날 휴무로 읽힘", "그날 여는 날(시간 정보 없음)". 계절 이름이나 겹치는 규칙에서 고른 값에는 "(계절에 따라 다름)", "(날에 따라 다름)"을 붙인다(placemodel.hoursView의 note와 같은 말).
 * 읽지 못한 글은 "영업시간(원문) …"으로 60자까지, 글이 없으면 "영업시간 정보 없음"
 */
export function dayHoursText(p, date) {
  const raw = p && typeof p.hrs === "string" ? p.hrs.trim() : "";
  if (!raw) return "영업시간 정보 없음";
  const r = date ? openOn(p, date) : null;
  if (r) {
    const parsed = openingOf(p), notes = [];
    if (r.approx && (!r.overlap || (parsed && parsed.variants.length > 0))) notes.push("계절에 따라 다름");
    if (r.overlap) notes.push("날에 따라 다름");
    const note = notes.length ? ` (${notes.join(", ")})` : "";
    if (r.windows) return `그날 영업 ${windowsKo(r.windows)}${note}`;
    if (r.closed) return `그날 휴무로 읽힘${note}`;
    if (r.unknown) return "그날 여는 날(시간 정보 없음)";
  }
  const cs = [...raw];
  return `영업시간(원문) ${cs.length > RAW_HOURS_MAX ? cs.slice(0, RAW_HOURS_MAX).join("") + "…" : raw}`;
}
/**
 * 일정표 글의 "일정에 넣지 못한 곳" 줄(D-104, D-108): 초과분을 이유별로 묶어 적는다. 이유의 차례는 초과분에 처음 나온 순서, 이름의 차례는 초과분의 순서.
 * overflow: [{id, reason}], nameOf(id): 장소 이름(없으면 "" → 그 곳은 뺀다). 예: "일정에 넣지 못한 곳 3곳: 시간 부족(A), 여행지에 날짜 없음(B, C)". 없으면 ""
 */
export function lostLine(overflow = [], nameOf = () => "") {
  const groups = new Map(); let n = 0;
  for (const o of overflow || []) { const name = o && o.id ? nameOf(o.id) : ""; if (!name) continue; const k = (o.reason || "").trim(); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(name); n++; }
  if (!n) return "";
  return `일정에 넣지 못한 곳 ${n}곳: ${[...groups].map(([k, names]) => (k ? `${k}(${names.join(", ")})` : names.join(", "))).join(", ")}`;
}

/**
 * 일정표에 보일 값(문서 03 4.6절). 화면(sheetdoc.js)과 글(export.js sheetText)이 같은 값을 쓴다.
 * plan: 계획(trip, itinerary, fixed, reservations), getPlace(id), cityName(id): 여행지 이름, cityOf(id): 여행지 레코드(구글맵 검색에 붙일 원어 이름), sources: 출처 문구 목록
 * 돌려주는 값: 일정이 없으면 null. 있으면
 *   {title, sub, days: [{n, date, head: "1일째 · 6월 5일(토) · 마드리드", stat: "09:00–19:20 · 장소 5곳 · 이동 1시간 28분", long: 이동이 긴 날 알림(D-127, 없으면 ""), rows, links}], out, notes, sources}
 *   당일치기 날(D-131)은 head에 "세고비아(마드리드에서 당일치기)"를 적고, rows의 맨 끝에 본거지로 돌아오는 이동 줄(type "move")을 둔다. 머물 시간이 짧으면 long에 그 알림을 잇는다
 *   rows(시간 순서): {type: "move", time, text, note, tag}(이동일의 도시 사이 이동. 비행기면 note 끝에 이용 공항을 적는다, D-128) | {type: "start", time, text: "솔에서 출발"}
 *     | {type: "leg", text: "도보 18분 · 1.3km", tag: "추정"|"계산", alt?: "대중교통 30분 · 도보 51분"(택시 구간에 대안이 있을 때만, D-128)}
 *     | {type: "gap", text: "빈 시간 36분"}(15분 이상, 하루 화면과 같은 기준) | {type: "meal", time, text: "점심", note}(당일치기 날은 돌아오는 이동 뒤에 본거지에서 먹는 저녁, D-162)
 *     | {type: "place", no(지도 핀과 같은 번호), id, time, name, local, dwell, marks: [끼니, 예약 시각, 예약 필요·권장], hours, checks: [확인 필요 이유], link(구글맵: 이름 검색, 이름이 없으면 좌표)}
 *   links: 그날의 구글맵 경로 링크(dayLinkRows의 links), out: "일정에 넣지 못한 곳 2곳: 시간 부족(…)"(이유별로 묶는다, lostLine. 없으면 ""), sources: "출처: …"(없으면 "")
 */
export function sheetDoc({ plan, getPlace, cityName = (id) => id, cityOf = () => null, sources = [] }) {
  const itin = plan && plan.itinerary, days = (itin && itin.days) || [];
  if (!days.length) return null;
  const trip = plan.trip || {}, cities = trip.cities || [];
  const linkRows = dayLinkRows({ plan, getPlace, cityName });
  const span = hhmmSpan; // 끝이 자정을 넘으면 "다음 날 00:15"(D-109), 시작도 넘으면 "다음 날 00:10–00:40"(D-133)
  const outDays = days.map((d, i) => {
    const st = dayStats(d), rows = [];
    // 이동일의 도시 사이 이동은 맨 앞에 둔다. 그날 둔 장소가 없어도 적는다(daySegments는 항목이 없는 날에 구간을 내지 않는다)
    { const v = edgeView(d, "arrival", cityName); if (v) rows.push({ type: "move", time: v.range, text: v.title, note: v.parts, tag: v.tag }); } // 첫날의 입국(D-140)
    // 떠나기 전에 들르는 곳이 있는 날(move.lead, D-165)은 이동을 그 장소들 뒤의 제자리에 적는다
    const mvRow = () => { const v = moveView(d, cityName); rows.push({ type: "move", time: v.range, text: v.route, note: [v.parts, v.via, v.set ? "떠나는 시각 직접 정함" : ""].filter(Boolean).join(" · "), tag: v.tag }); };
    const lead = moveOf(d) && moveOf(d).lead > 0 && (d.items || []).length > 0;
    if (moveOf(d) && !lead) mvRow();
    for (const g of daySegments(d)) {
      if (g.type === "move") { if (lead) mvRow(); continue; }
      if (g.type === "back" || g.home) continue; // 돌아오는 이동과 그 뒤의 저녁(home)은 맨 끝에 따로 적는다
      if (g.type === "leg") {
        if (g.first) { const on = g.origin != null ? g.origin : d.origin && d.origin.name; rows.push({ type: "start", time: hhmmStart(g.t0), text: on ? `${on}에서 출발` : "출발" }); } // 떠나기 전 구간은 떠나는 곳의 출발 자리(D-165)
        const v = legView(g.travel); rows.push({ type: "leg", text: v.park ? `${v.main}(${v.park})` : v.main, tag: v.tag, ...(v.mode === "taxi" && v.alts ? { alt: v.alts } : {}) }); // 택시 구간은 다른 수단의 시간도 적는다(D-128). 차 여행의 차량 구간은 주차 여유를 적는다(D-132)
      } else if (g.type === "ret") { const v = legView(g.travel); rows.push({ type: "leg", text: `돌아가는 이동 · ${v.main}` + (d.origin && d.origin.name ? ` · ${d.origin.name}까지` : ""), tag: "추정" }); } // 하루 끝에 시작점으로 돌아가는 이동(D-148)
      else if (g.type === "wait") { if (g.t1 - g.t0 >= 15) rows.push({ type: "gap", text: g.depart ? `떠나기 전 빈 시간 ${dur(g.t1 - g.t0)}` : g.rest ? `쉬는 시간 ${dur(g.t1 - g.t0)} · 저녁 전` : `빈 시간 ${dur(g.t1 - g.t0)}` }); } // 저녁 앞의 기다림은 쉬는 시간(D-143)
      else if (g.type === "meal") rows.push({ type: "meal", time: span(g.t0, g.t1), text: MEAL_SLOT_KO[g.meal] || "식사", note: "장소는 정하지 않음" });
      else if (g.type === "place") {
        const p = getPlace(g.id), it = g.item, marks = [];
        if (mealMark(it)) marks.push(mealMark(it));
        if ((plan.fixed || {})[g.id]) marks.push(`예약 ${plan.fixed[g.id]}`);
        const rv = (plan.reservations || {})[g.id]; if (RESERVE_MARK[rv]) marks.push(RESERVE_MARK[rv]);
        const ml = p ? mapLinks(p, cityQueryName(cityOf(p.city))) : { place: null, coord: null };
        rows.push({ type: "place", no: g.no, id: g.id, time: span(g.t0, g.t1), name: p ? placeTitle(p) : g.id, local: p ? placeLocal(p) : "", dwell: dur(g.t1 - g.t0),
          marks, hours: p ? dayHoursText(p, d.date) : "", checks: checkReasons(it, p), link: ml.place || ml.coord || null });
      }
    }
    // 당일치기 날(D-131): 본거지로 돌아오는 이동은 맨 끝에 둔다. 그날 둔 장소가 없어도 적는다
    if (backOf(d)) { const v = moveView(d, cityName, { back: true }); rows.push({ type: "move", time: v.range, text: v.route, note: [v.parts, v.via, v.set ? "떠나는 시각 직접 정함" : ""].filter(Boolean).join(" · "), tag: v.tag });
      const dn = backDinnerOf(d); // 돌아와서 먹는 저녁(D-162): 돌아온 시각과 저녁 사이가 15분 이상이면 쉬는 시간도 적는다(하루 화면과 같은 기준)
      if (dn) { const rest = dn.start - backOf(d).end; if (rest >= 15) rows.push({ type: "gap", text: `쉬는 시간 ${dur(rest)} · 저녁 전` }); rows.push({ type: "meal", time: span(dn.start, dn.end), text: MEAL_SLOT_KO.dinner, note: homeDinnerNote(d, cityName) }); } }
    { const v = edgeView(d, "departure", cityName); if (v) rows.push({ type: "move", time: v.range, text: v.title, note: v.parts, tag: v.tag }); } // 마지막 날의 출국(D-140)
    const stat = st.places ? [Number.isFinite(st.start) && Number.isFinite(st.end) ? span(st.start, st.end) : "", `장소 ${st.places}곳`, st.travelMin > 0 ? `이동 ${dur(st.travelMin)}` : ""].filter(Boolean).join(" · ") : "장소 없음"; // 이동 합계는 도시 안 이동만(dayStats)
    const dt = dayTripView(d, cityName);
    return { n: i + 1, date: d.date, head: [`${i + 1}일째`, longDate(d.date), dt ? `${cityName(d.cityId)}(${dt.tag})` : cityName(d.cityId)].filter(Boolean).join(" · "), stat,
      long: [longTravelText(longTravel(d), (id) => { const p = getPlace(id); return p ? placeTitle(p) : ""; }), dt ? dt.short : ""].filter(Boolean).join(" "), rows, links: (linkRows[i] || {}).links || [] };
  });
  return {
    title: tripLabel(cities.map(cityName), days.length, trip.name),
    sub: [periodTitle(trip.start, trip.end), tripSubline({ start: trip.start, end: trip.end, people: trip.people, cityCount: cities.length })].filter(Boolean).join(" · "),
    days: outDays, out: lostLine(((itin && itin.overflow) || []).map((o) => (o && o.id ? { ...o, reason: reasonKo(o.reason, getPlace(o.id)) } : o)), (id) => { const p = getPlace(id); return p ? placeTitle(p) : ""; }),
    notes: sheetNotes(outDays), sources: sources.length ? `출처: ${sources.join(" · ")}` : "",
  };
}

/**
 * 제안 목록(1판 S7에서 복사): 메인은 전부, 서브는 자기 것만, 대기 먼저·최근 것이 위. nameOf(id): 장소 이름, dayOf(id): 지금 배치된 날짜.
 * 돌려주는 값: {rows: [{id, text, kind, status, statusText, by, memo, decided, pending, p}], pending: 대기 수}
 */
export function proposalRows({ list = [], role, account, nameOf = () => null, dayOf = () => null, now = new Date() }) {
  const rows = sortProposals(visibleProposals(list, role, account)).map((p) => ({
    id: p.id, p, text: describeProposal(p, nameOf, dayOf), kind: KIND_LABEL[p.kind] || p.kind, status: p.status, statusText: STATUS_LABEL[p.status] || p.status,
    by: [p.author, stampText(p.created, now)].filter(Boolean).join(" · "),
    memo: p.memo && p.kind !== "memo" ? p.memo : null,
    decided: p.decided ? `${STATUS_LABEL[p.status] || ""}: ${[p.decided.by, stampText(p.decided.at, now), p.decided.note].filter(Boolean).join(" · ")}` : null,
    pending: p.status === "pending",
  }));
  return { rows, pending: rows.filter((r) => r.pending).length };
}

/** 승인된 메모 제안(1판 S7 "메모"): [{head: 장소 이름 또는 날짜 또는 null, text, by}] */
export function noteRows(notes = [], nameOf = () => null) {
  return (notes || []).filter((n) => n && n.text).map((n) => ({ head: (n.placeId && nameOf(n.placeId)) || (n.date ? longDate(n.date) : null), text: n.text, by: n.by || "" }));
}

/** 서브 수립자 계정 입력 검사(1판 S8과 같은 문구와 순서). 빈 입력은 null */
export function subError(input, subs = [], main = null) {
  const v = String(input || "").trim();
  if (!v) return null;
  if (!isLogin(v)) return "GitHub 계정 이름 형식이 아닙니다.";
  if (normLogin(v) === normLogin(main)) return "메인 수립자 계정입니다.";
  if ((subs || []).some((s) => normLogin(s) === normLogin(v))) return "이미 있는 계정입니다.";
  return null;
}

/**
 * 여행 저장소 단추(1판 S8과 같은 조건). cfg: {repo, key, token}, busy: 다른 동작을 하는 중.
 * 돌려주는 값: {repoErr, keyErr, check, load, init, save, disconnect} — 단추마다 {show, disabled}
 */
export function repoButtons({ cfg = {}, connected = false, role = "local", busy = false } = {}) {
  const repo = parseRepo(cfg.repo);
  const keyErr = cfg.key ? validateKey(cfg.key) : null;
  const b = !!busy;
  return {
    repoErr: cfg.repo && !repo ? "형식이 맞지 않습니다. 예: 계정/저장소" : null,
    keyErr,
    check: { show: true, disabled: !repo || b },
    load: { show: true, disabled: !repo || !cfg.key || !!keyErr || b },
    init: { show: true, disabled: !repo || !cfg.key || !!keyErr || !cfg.token || b },
    save: { show: !!connected && role === "main", disabled: !connected || role !== "main" || b },
    disconnect: { show: !!connected, disabled: b },
  };
}

/** 버전(마지막으로 읽거나 저장한 커밋): "abc1234 · 11월 29일 14:03", 최신 여부. 커밋이 없으면 null */
export function versionView(sync = {}, now = new Date()) {
  if (!sync.commit) return null;
  return { text: [String(sync.commit).slice(0, 7), stampText(sync.date, now)].filter(Boolean).join(" · "), latest: !sync.stale };
}
/** GitHub 호출 한도(1판 S8 "API 한도"를 사용자 말로). 모르면 null */
export function rateText(rate) {
  return rate && rate.remaining != null ? `남은 호출 ${rate.remaining}/${rate.limit}` : null;
}

/**
 * 동작 결과 한 줄(1판 S8의 "○○ 완료"·"○○ 실패: 이유"). GitHub 응답의 영문 이유는 상태 번호로 사용자 말을 앞에 붙인다(원문은 괄호에 남긴다).
 * err가 없으면 성공: message가 있으면 그 글, 없으면 "label 완료"
 */
export function resultText(label, { message = null, err = null } = {}) {
  if (!err) return { ok: true, text: message || `${label} 완료` };
  const raw = (err && err.message) || String(err);
  const st = err && err.status;
  const hint = st === 401 ? "토큰이 맞지 않거나 만료되었습니다." : st === 403 ? "권한이 없거나 GitHub 호출 한도를 넘었습니다." : st === 404 ? "저장소나 파일을 찾지 못했습니다. 주소와 공개 여부, 토큰 권한을 확인하세요." : st === 409 ? "다른 기기에서 먼저 저장했습니다." : st === 422 ? "GitHub가 요청을 받지 않았습니다." : null;
  return { ok: false, text: `${label} 실패: ${hint ? `${hint} (${raw})` : raw}` };
}

/** 앱 정보(1판 S8에서 개발용 묶음 번호를 뺐다). 판 번호(1판의 "v0.1")는 근거가 확인되지 않아 이름만 둔다(D-078 E12) */
export const APP_NAME = "Trip01";
export const ROLE_HELP = "메인 수립자는 편집·저장·승인, 서브 수립자는 열람과 제안을 하고, 공유자는 열람만 합니다.";
/** 화면에 보이면 안 되는 개발용 표시(테스트와 점검용): 설계 문서 번호 (E7)·(R-27)·(R-09)·(D-011), 묶음 번호, 엔진 이름 */
export const DEV_TEXT = /\((?:E\d|R-\d+|D-\d+|F-\d+|P-\d+)\)|묶음\s*\d|\bE[1-7]\b|\bR-\d+\b|\bD-\d{3}\b/;
