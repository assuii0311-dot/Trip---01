// 2판 여행 만들기·고치기 시트(T-078 7단계). docs/03-screen-flow.md 2판 "여행 만들기·고치기 시트"·3절·4.2~4.4, docs/04-design-rules.md 2판 4·5·7·10절, 기준 시안 B2(#s1 새 여행, #edit 고치기).
// 한 시트에: 기간(달력 띠: 두 번 눌러 범위, 위아래로 다른 주, "9박 10일"), 인원(− +), 취향(범주 칩 12개를 두 줄로 접기, "N개 고름", 누른 채 있으면 뜻과 예시),
// 여행지(고른 순서 "마드리드 › 톨레도 › …", 옆의 "목록에서 찾기"를 누르면 시트 맨 아래 "모든 여행지" 목록으로 내려간다), "더 정하기"(접힘: 입국·출국 공항과 시각, 예산·하루 시작과 마감·식사),
// 시트 아래 "취향에 맞는 도시"(가장 잘 맞는 10곳과 이유 한 줄, D-049·D-059), 고치기에서는 고른 장소 모두 지우기, 맨 끝에 늘 펼친 "모든 여행지"(자치 지방별 묶음과 검색, T-086·D-087).
// 두 목록의 여행지 줄은 이름·소개를 누르면 그 자리 아래에 여행지 설명(소개 전문·대표 명소·대표 음식·출처, T-087·D-088)이 펼쳐진다.
// 맨 아래 단추는 app2가 둔다(TripFooter).
// 지도: 여행지 후보 도시 점(참고 순위 1~20위는 조금 크게), 취향에 맞는 10곳은 옅은 원, 고른 곳은 번호와 고른 순서의 점선(mapmodel.pickScene, map2.js의 pick).
// 점을 누른 채 이름과 한 줄 소개를 보고, 떼면 고르거나 뺀다. 고르면 "되돌리기" 알림, 빼면 그 여행지의 고른 장소·날짜 배치·숙박 설정도 빠진다는 확인 시트(controller.removeDest).
// 1판에서 복사(T-078): screens/s1_input.js의 입력 항목·기본값·검증(state/store.js validateTrip), 여행지 고르기(목록에 넣기, 빼기는 app.js removeDest), 취향 추천(util/destinations.js tasteRanking·tasteReasons),
// 여행지 목록·검색(filterDestinations, searchOthers), 공항 검색(util/airports.js searchAirports: 고른 여행지 근처 먼저), 예산·하루·식사 선택지, 고른 장소 모두 지우기(app.js clearPicks("all")).
// 1판처럼 입력하는 대로 계획에 적는다(계획 데이터 형식은 그대로). 달력은 끝날까지 골라야 적는다. 역할도 1판과 같다: 메인 수립자(와 연결 전 기기)만 고치고, 서브·공유자는 보기만 한다.
import { html, useEffect, useMemo, useRef, useState } from "../lib.js";
import { Fold, Sparks, sparkle, prefersReducedMotion } from "./components.js";
import { Icon } from "./icons.js";
import { Charm } from "./placebody.js";
import { pickScene } from "./mapmodel.js";
import { orderShortNote, BUDGET, MEALS, mealsOf, toggleMeal, PACE, PACE_HINT, paceLabel, TRANSPORT, TRANSPORT_HINT, transportOf, DEST_KINDS, calendarWeeks, weekIndexOf, monthCaption, rowMonthDay, pickDay, periodText, periodChangeText, calendarNote, calendarLabel, longPeriodText, periodHint, pickCandidates, tasteTopIds, tasteCityRows, destSearch, destGroups, DAYTRIP_CAND_SHOWN, DAYTRIP_CAND_NOTE, dayTripCandNote, destDetail, moreSummary, tripErrors, tripAction, ACTION_LABEL, localToday, dateLabel } from "./tripmodel.js";
import { cityIntro } from "./placesmodel.js";
import { localName, tripLabel, TRIP_NAME_MAX } from "./model.js";
import { driftState } from "./staymodel.js";
import { destinationList, tasteRanking, isPopular, sightCount } from "../util/destinations.js";
import { airportLabel, airportSub, searchAirports } from "../util/airports.js";
import { destName, isIsland } from "../data/dest.js";
import { placeName } from "../data/places.js";
import { paceOf } from "../engines/e2.js";
import { modeKo } from "../engines/e3.js";
import { fmtMinutes } from "../util/format.js";

const ROW_H = 44; // 달력 한 줄(주)의 높이(px). CSS .u2-cal-row와 같은 값

/**
 * 여행 시트의 값(시트·지도·맨 아래 단추가 같이 쓴다). app2가 늘 부르고(훅 차례), active일 때만 지도 장면을 만든다.
 * t: controller, cities: 기준 데이터의 도시(data.cities), active: 시트가 열려 있는가.
 * 돌려주는 값: {active, ro, ranking, topIds, scene, more, setMore, find, setFind, showErr, errors, edited, toggleCity, addCity, onPick, upd, check,
 *   pending, setPending, again, setAgain, setPeriod}(달력의 고르는 중 상태와 기간 바꾸기. 문서 03 4.7절, D-105)
 */
export function useTripView({ t, cities = [], active = false }) {
  const trip = t.plan.trip;
  const tastes = trip.tastes || [];
  const sel = trip.cities || [];
  const ro = !t.canEdit;
  const list = useMemo(() => destinationList(cities), [cities]);
  // 취향 추천(1판 S1과 같은 계산: 여행지 목록 전체에서 순위, 상위 10곳, D-049)
  const ranking = useMemo(() => (active && tastes.length ? tasteRanking(list, t.dViews || new Map(), tastes) : new Map()), [active, list, t.dViews, tastes.join(",")]);
  const topIds = useMemo(() => tasteTopIds(ranking), [ranking]);
  const cands = useMemo(() => (active ? pickCandidates(cities, sel) : []), [active, cities, sel.join(",")]);
  const [more, setMore] = useState(false);
  const [find, setFind] = useState(false);
  const [showErr, setShowErr] = useState(false);
  // 달력에서 고르는 중인 상태(문서 03 4.7절, D-105): pending은 첫날만 고른 날(계획에는 아직 쓰지 않는다), again은 "기간 다시 고르기"를 누른 상태.
  // 맨 아래 단추가 고르다 만 기간으로 일정을 만들지 않게 막아야 해서 달력 밖(여기)에 둔다
  const [pending, setPending] = useState("");
  const [again, setAgain] = useState(false);
  const edited = useRef(false); // 이 시트에서 사용자가 무엇이든 바꿨는가(새 여행을 만드는 중인지, 저장소에서 계획을 읽어 왔는지 가른다)
  useEffect(() => { if (!active) { setMore(false); setFind(false); setShowErr(false); setPending(""); setAgain(false); } }, [active]);
  const scene = active ? pickScene({ cands, selected: sel, taste: topIds, readOnly: ro }) : null;

  /** 여행 입력 바꾸기(1판 S1의 upd). 보기만 하는 역할이면 막는다(controller.setPlan이 알림을 띄운다) */
  const upd = (patch) => { if (ro) { t.deny(); return; } edited.current = true; t.setPlan((p) => ({ ...p, trip: { ...p.trip, ...patch } })); };
  /**
   * 기간 바꾸기(달력). 예전 기간이 있었으면 바뀐 내용과 "되돌리기"를 알린다(문서 03 4.7절, D-105). 새 여행에서 처음 고를 때는 알림이 없다.
   * moved: tripmodel.pickDay의 값(한 번 눌러 옮긴 끝, 차례로 골랐으면 "both")
   */
  const setPeriod = (range, moved = "both") => {
    if (ro) { t.deny(); return; }
    const cur = t.getPlan().trip;
    if (cur.start === range.start && cur.end === range.end) return;
    const apply = () => t.setPlan((p) => ({ ...p, trip: { ...p.trip, start: range.start, end: range.end } }));
    edited.current = true;
    if (cur.start && cur.end) t.withUndo(periodChangeText(range, moved), apply); else apply();
  };
  /** 여행지 고르기(1판 S1 toggleCity의 넣기): 고른 순서 끝에 붙이고 "되돌리기" 알림. 고른 장소나 일정이 있는 여행이면 그 여행지의 추천을 담을지 묻는다(controller.offerRecs, D-105) */
  const addCity = (id) => {
    if (ro) { t.deny(); return; }
    const cur = t.getPlan().trip.cities || []; if (cur.includes(id)) return;
    const c = t.cityById(id), name = c ? destName(c) : id;
    edited.current = true;
    // 순서를 직접 정하지 않은 여행은 넣은 뒤 이동이 짧은 순서로 맞춘다(controller.withCity, D-139). 알림에는 맞춘 뒤의 차례를 적는다
    const info = {}, next = t.withCity ? t.withCity(t.getPlan(), id, info) : { ...t.getPlan(), trip: { ...t.getPlan().trip, cities: [...cur, id] } };
    const at = next.trip.cities.indexOf(id) + 1, moved = next.trip.cities.filter((x) => x !== id).join(",") !== cur.join(",") || at !== cur.length + 1;
    const n0 = t.withUndo(`${at}번째 여행지로 고름 · ${name}${orderShortNote(moved && !info.tidy, info.pins)}`, () => t.setPlan((p) => (t.withCity ? t.withCity(p, id) : { ...p, trip: { ...p.trip, cities: [...(p.trip.cities || []), id] } })));
    // 가까이에 더 큰 묵는 여행지가 있어 당일치기로 잡혔으면 그 사실을 알리고(D-161), 비슷한 크기의 묵는 여행지가 가까우면 당일치기로 다녀올지 묻는다(D-131).
    // 묻지 않았을 때만 추천을 담을지 묻는다(알림은 한 번에 하나다). 알리기만 했으면 그 알림에 이어서 묻는다
    if (n0) Promise.resolve(t.offerDayTrip ? t.offerDayTrip(id, n0) : false).then((r) => { if (r !== true) t.offerRecs(id, r || n0); });
  };
  /** 고르기·빼기. 빼기는 controller.removeDest(그 여행지의 고른 장소·날짜 배치·숙박 설정도 빼고, 있으면 확인 시트) */
  const toggleCity = (id) => {
    if (ro) { t.deny(); return; }
    if ((t.getPlan().trip.cities || []).includes(id)) { edited.current = true; return t.removeDest(id); }
    addCity(id);
  };
  /**
   * 맨 아래 단추를 누르기 전 입력 확인(1판 S1의 "다음"과 같은 검증). 빠진 것이 있으면 그 줄에 흙빛 안내를 띄우고 그 줄로 옮긴다.
   * 하루 시각 오류만 있으면 "더 정하기"를 펼친다. 돌려주는 값: 만들 수 있으면 참
   */
  const check = () => {
    const e = tripErrors(t.getPlan().trip);
    // 달력에서 첫날만 고른 동안은 만들지 않는다(단추도 막혀 있다. 문서 03 4.7절, D-105): 기간 줄로 옮겨 "끝날을 고르세요"를 보게 한다
    const keys = pending ? ["period"] : ["period", "people", "cities", "day"].filter((k) => e[k]);
    if (!keys.length) { setShowErr(false); return true; }
    if (!pending) setShowErr(true);
    if (!pending && e.day) setMore(true);
    setTimeout(() => {
      const el = typeof document !== "undefined" && document.querySelector(`.ui2 [data-row="${keys[0]}"]`); if (!el) return;
      const sc = el.closest(".u2-scroll"); if (!sc) return;
      sc.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - 8), behavior: prefersReducedMotion() ? "auto" : "smooth" });
    }, 80);
    return false;
  };
  return { active, ro, ranking, topIds, scene, more, setMore, find, setFind, showErr, errors: tripErrors(trip), edited, toggleCity, addCity, onPick: toggleCity, upd, check, pending, setPending, again, setAgain, setPeriod };
}

/**
 * 시트 맨 아래 단추(문서 03 4.3): 일정이 있으면 "일정 다시 만들기"(바뀐 내용이 있으면 점), 없으면 "일정 만들기",
 * 고른 장소도 없으면 "장소 고르러 가기"(D-078 E8). onMake는 app2가 준다(입력 확인 → 일정 모드 개요, 또는 장소 모드로).
 * v: useTripView의 값. 달력에서 첫날만 고른 동안은 누를 수 없고 단추 위에 그 이유를 보인다(문서 03 4.7절, D-105)
 */
export function TripFooter({ t, v = null, onMake }) {
  const act = tripAction({ hasItinerary: !!t.plan.itinerary, selectionCount: t.plan.selection.length });
  const regen = act === "regen", drift = driftState(t).any; // 고른 장소·날짜별 여행지·숙박 구역(D-078 E11)이 바뀌었다
  const label = ACTION_LABEL[act];
  const hint = periodHint({ pending: v ? v.pending : "" });
  return html`${hint && html`<p class="u2-sfoot-note" id="u2-per-hint">${hint}</p>`}<button type="button" class="u2-btn is-primary u2-btn-wide" disabled=${t.genBusy || !!hint} aria-describedby=${hint ? "u2-per-hint" : undefined} aria-label=${`${label}${regen && drift ? ", 일정을 만든 뒤 바뀐 내용 있음" : ""}`} onClick=${onMake}>
    ${regen && !t.genBusy && html`<${Icon} name="redo" size=${18} />`}${t.genBusy ? "만드는 중…" : label}${regen && drift && !t.genBusy && html`<span class="u2-btn-dot" aria-hidden="true"></span>`}</button>`;
}

/**
 * 여행 만들기·고치기 시트 내용. v: useTripView의 값, airports: 공항 목록(data.airports), cities: data.cities, newTrip: 새 여행을 만드는 중인가, ask: 확인 시트
 */
export function TripSheet({ t, v, airports = [], cities = [], regions = [], newTrip = false, ask }) {
  const trip = t.plan.trip, ro = v.ro, err = v.errors, showErr = v.showErr;
  const sel = trip.cities || [];
  const names = sel.map((id) => { const c = t.cityById(id); return c ? destName(c) : id; });
  const tastes = trip.tastes || [];
  const n = t.plan.selection.length;
  // 여행 이름 칸(D-078 E1): 비우면 왼쪽 위 단추에 보일 자동 이름("마드리드 외 4곳 · 10일")을 칸 안 안내 글로 보인다
  const auto = tripLabel(names, trip.start && trip.end ? t.days.length : 0);
  /**
   * 고른 장소를 모두 지운다(문서 03 2판 4.3: 전체는 여행 고치기 시트). 선택한 여행지에 속하지 않는 장소(여행지를 빼기 전에 고른 곳)만 지울 수도 있다(1판 S2·S4의 "지우기").
   * controller.clearPicks(1판 app.js에서 복사): 확인 시트와 되돌리기 알림(T-078 8단계)
   */
  const clearAll = async (which = "all") => { if (ro) { t.deny(); return; } if (await t.clearPicks(which)) v.edited.current = true; };
  const orphan = !newTrip && !ro ? t.picksOf(null).length : 0;
  return html`<h1 class="u2-vh">${newTrip ? "새 여행 만들기" : "여행 고치기"}</h1>
    ${ro && html`<p class="u2-small-note u2-rolenote">${t.role === "sub" ? "서브 수립자는 여행을 볼 수만 있습니다. 메인 수립자만 기간·여행지·취향을 고칠 수 있습니다." : "열람만 할 수 있습니다. 메인 수립자만 여행을 고칠 수 있습니다."}</p>`}
    <${Calendar} trip=${trip} ro=${ro} v=${v} onRange=${v.setPeriod} />
    ${showErr && err.period && html`<p class="u2-warnline u2-ferr"><${Icon} name="alert" size=${16} /><span>${err.period}</span></p>`}
    <div class="u2-frow" data-row="people"><span class="u2-lb">인원</span>
      <span class="u2-step u2-fstep">
        <button type="button" class="u2-round" aria-label="인원 줄이기" disabled=${ro || trip.people <= 1} onClick=${() => v.upd({ people: Math.max(1, Number(trip.people) - 1) })}><${Icon} name="minus" size=${18} /></button>
        <b class="u2-fv-n" aria-live="polite">${trip.people}명</b>
        <button type="button" class="u2-round" aria-label="인원 늘리기" disabled=${ro || trip.people >= 20} onClick=${() => v.upd({ people: Math.min(20, Number(trip.people) + 1) })}><${Icon} name="plus" size=${18} /></button>
      </span></div>
    <${TasteRow} categories=${t.categories || []} tastes=${tastes} ro=${ro} onToggle=${(id) => v.upd({ tastes: tastes.includes(id) ? tastes.filter((x) => x !== id) : [...tastes, id] })} />
    <div class="u2-frow u2-rtw" data-row="cities"><span class="u2-lb">여행지${sel.length > 0 && html`<small>${sel.length}곳</small>`}</span>
      <button type="button" class="u2-find" aria-controls="u2-finder" onClick=${() => goFinder(v)}><span><${Icon} name="search" size=${15} />목록에서 찾기</span></button>
      <div class="u2-rt" aria-label=${sel.length ? `고른 여행지 ${sel.length}곳, 순서대로: ${names.join(", ")}` : "고른 여행지 없음"}>
        ${sel.length ? names.map((nm, i) => html`<span class="u2-rt-c" key=${sel[i]}>${i > 0 && html`<${Icon} name="chevRight" size=${12} />`}${nm}</span>`) : html`<span class="u2-ph">지도의 도시 점을 누른 채 이름을 보고, 떼면 고릅니다</span>`}
      </div>
    </div>
    ${showErr && err.cities && html`<p class="u2-warnline u2-ferr"><${Icon} name="alert" size=${16} /><span>${err.cities}</span></p>`}
    <div class="u2-frow u2-rname" data-row="name"><label class="u2-lb" for="u2-tname">이름</label>
      <input id="u2-tname" class="u2-input" type="text" maxlength=${TRIP_NAME_MAX} autocomplete="off" enterkeyhint="done" value=${trip.name || ""} placeholder=${auto} readOnly=${ro}
        aria-describedby="u2-tname-note" onInput=${(e) => v.upd({ name: e.currentTarget.value })} /></div>
    <p class="u2-small-note u2-fnote" id="u2-tname-note">${sel.length ? `비우면 "${auto}"로 보입니다.` : "비우면 여행지와 일수로 이름을 붙입니다."}</p>
    <button type="button" class="u2-morebtn" aria-expanded=${v.more ? "true" : "false"} aria-controls="u2-more" data-row="more" onClick=${() => v.setMore(!v.more)}>
      <span><b>더 정하기<span>공항 · 여행 형태</span></b><small>${moreSummary(trip, airports)}</small></span><${Icon} name="chevDown" cls="u2-morebtn-chev" size=${18} /></button>
    <${Fold} open=${v.more} cls="u2-ex u2-morefold"><${MoreForm} t=${t} v=${v} airports=${airports} cities=${cities} /></${Fold}>
    ${tastes.length > 0 && html`<${TasteCities} t=${t} v=${v} />`}
    ${!newTrip && !ro && (n > 0 || orphan > 0) && html`<div class="u2-clears">
      ${n > 0 && html`<button type="button" class="u2-btn is-quiet is-sm u2-clearall" onClick=${() => clearAll("all")}><${Icon} name="trash" size=${16} />고른 장소 ${n}곳 모두 지우기</button>`}
      ${orphan > 0 && html`<button type="button" class="u2-btn is-quiet is-sm u2-clearorphan" onClick=${() => clearAll("orphan")}><${Icon} name="trash" size=${16} />여행지 밖에서 고른 ${orphan}곳 지우기</button>`}
    </div>`}
    <${DestFinder} t=${t} v=${v} cities=${cities} regions=${regions} />`;
}

/**
 * "목록에서 찾기" 단추(T-086): 시트를 펼침 높이로 올리고(v.find, app2가 82%로) 맨 아래 "모든 여행지"의 검색 칸으로 옮긴다.
 * 검색 칸에 초점을 먼저 두고(누른 동작 안에서 해야 휴대폰 글자판이 뜬다) 목록 머리가 보이게 민다
 */
function goFinder(v) {
  v.setFind(true);
  const box = typeof document !== "undefined" ? document.getElementById("u2-finder") : null;
  if (!box) return;
  const input = box.querySelector("input[type=search]");
  if (input) { try { input.focus({ preventScroll: true }); } catch { input.focus(); } }
  const go = () => box.scrollIntoView({ block: "start", behavior: prefersReducedMotion() ? "auto" : "smooth" });
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(go); else go();
}

// ── 기간: 달력 띠 ──
/**
 * 달력 띠(문서 03 2판, 시안 B2): 요일 머리, 주 줄을 위아래로 민다(세 줄이 보이고 줄마다 멈춘다).
 * 누르기(문서 03 4.7절, D-105. tripmodel.pickDay): 기간이 없으면 두 번 눌러 범위를 고르고(첫날 → 끝날), 기간이 있으면 한 번 눌러 가까운 쪽 끝을 옮긴다.
 * 달력 아래 "기간 다시 고르기"를 누르면 기간이 있어도 첫날부터 차례로 고른다("그만두기"로 예전 기간에 머문다).
 * 첫날만 고른 동안은 계획에 적지 않고(v.pending. 맨 아래 단추가 막힌다), 기간이 정해지면 계획을 바꾸고 옮긴 끝에 반짝임(문서 04 7절). 기간 줄 왼쪽 작은 글은 지금 보이는 주의 달.
 * 키보드: 한 칸만 Tab으로 들어가고 화살표(←→ 하루, ↑↓ 한 주)로 옮긴다
 */
function Calendar({ trip, ro, v, onRange }) {
  const today = useMemo(() => localToday(), []);
  const { pending, setPending, again, setAgain } = v;
  const [warn, setWarn] = useState(null);
  const [flash, setFlash] = useState(0);
  const [flashAt, setFlashAt] = useState("end"); // 반짝임을 보일 끝(한 번 눌러 첫날을 옮겼으면 첫날)
  const [focusDay, setFocusDay] = useState("");
  const [topRow, setTopRow] = useState(0);
  // 달력의 첫 주는 처음 열 때 정한다(오늘과 여행 첫날 가운데 이른 날). 고르는 동안 줄이 밀리지 않게 한다
  const from0 = useRef("");
  if (!from0.current || (trip.start && trip.start < from0.current)) from0.current = [today, trip.start].filter(Boolean).sort()[0];
  const weeks = useMemo(() => calendarWeeks({ today: from0.current, end: trip.end }), [from0.current, trip.end]);
  const body = useRef(null);
  const anchor = pending || trip.start || today;
  // 처음 열 때 첫날(없으면 오늘)의 주가 맨 위에 오게
  useEffect(() => { const b = body.current; if (!b) return; const i = Math.max(0, weekIndexOf(weeks, trip.start || today)); b.scrollTop = i * ROW_H; setTopRow(i); }, []);
  const onScroll = (e) => { const i = Math.round(e.currentTarget.scrollTop / ROW_H); if (i !== topRow) setTopRow(i); };
  const pick = (iso) => {
    if (ro) return;
    const r = pickDay({ start: trip.start, end: trip.end, pending, again }, iso);
    setWarn(r.error === "long" ? longPeriodText(!!pending) : null);
    setPending(r.pending); setFocusDay(iso);
    if (r.range) { onRange(r.range, r.moved); setFlashAt(r.moved === "start" ? "start" : "end"); setFlash((f) => f + 1); setAgain(false); }
  };
  /** "기간 다시 고르기"와 "그만두기": 고르던 첫날을 지우고 상태만 바꾼다(계획의 기간은 끝날을 고를 때까지 그대로다) */
  const redo = (on) => { setAgain(on); setPending(""); setWarn(null); };
  const start = pending || trip.start || "", end = pending ? "" : trip.end || "";
  const p = periodText({ start: trip.start, end: trip.end, pending, again });
  const note = ro ? "" : calendarNote({ start: trip.start, end: trip.end, again });
  const tabDay = focusDay || anchor;
  const onKey = (e) => {
    const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key]; if (!d) return;
    const cur = e.target && e.target.getAttribute && e.target.getAttribute("data-day"); if (!cur) return;
    e.preventDefault();
    const next = weeks.flat()[weeks.flat().indexOf(cur) + d]; if (!next) return;
    setFocusDay(next);
    requestAnimationFrame(() => { const el = body.current && body.current.querySelector(`[data-day="${next}"]`); if (el) { el.focus({ preventScroll: true }); el.scrollIntoView({ block: "nearest" }); } });
  };
  const grid = useMemo(() => weeks.map((row, w) => html`<div class="u2-cal-row" key=${row[0]} role="presentation">${row.map((iso, k) => {
    const d = Number(iso.slice(8, 10)), m = Number(iso.slice(5, 7));
    const isS = !!start && iso === start, isE = !!end && iso === end, inR = !!start && !!end && iso >= start && iso <= end;
    const cls = "u2-dy" + (inR ? " is-in" : "") + (isS ? " is-s" : "") + (isE ? " is-e" : "") + (iso === today ? " is-today" : "") + (iso < today ? " is-past" : "");
    return html`<button type="button" class=${cls} key=${iso} data-day=${iso} tabindex=${iso === tabDay ? 0 : -1} disabled=${ro} aria-pressed=${isS || isE ? "true" : "false"}
      aria-label=${`${dateLabel(iso)}${isS && isE ? ", 당일 여행" : isS ? ", 첫날" : isE ? ", 끝날" : ""}${iso === today ? ", 오늘" : ""}`} onClick=${() => pick(iso)}>
      <span class="u2-dn">${d}${(d === 1 || (w === 0 && k === 0)) && html`<small>${m}월</small>`}</span>${(flashAt === "start" ? isS : isE) && flash > 0 && html`<${Sparks} play=${flash} />`}</button>`;
  })}</div>`), [weeks, start, end, today, tabDay, ro, flash, flashAt, pending, again]); // 칸의 누르기(pick)가 고르는 중 상태(pending, again)를 읽으므로 바뀌면 다시 그린다
  const capIso = rowMonthDay(weeks[Math.min(weeks.length - 1, Math.max(0, topRow))]);
  return html`<div class="u2-frow u2-per" data-row="period"><span class="u2-lb">기간<small>${capIso ? monthCaption(capIso, today) : ""}</small></span>
      <span class="u2-fv" aria-live="polite">${p.title && html`<b>${p.title}</b>`}<span class=${"u2-mu" + (p.title ? "" : " is-ph")}>${p.sub}</span></span></div>
    <div class="u2-cal">
      <div class="u2-cal-wk" aria-hidden="true">${[..."일월화수목금토"].map((x) => html`<span key=${x}>${x}</span>`)}</div>
      <div class="u2-cal-body" ref=${body} role="group" aria-label=${calendarLabel({ start: trip.start, end: trip.end, again, pending })} onScroll=${onScroll} onKeyDown=${onKey}>${grid}</div>
    </div>
    ${note && html`<div class="u2-calnote"><p>${note}</p>
      <button type="button" class="u2-btn is-quiet is-sm" onClick=${() => redo(!again)}>${again ? "그만두기" : "기간 다시 고르기"}</button></div>`}
    ${warn && html`<p class="u2-warnline u2-ferr"><${Icon} name="alert" size=${16} /><span>${warn}</span></p>`}`;
}

// ── 취향: 범주 칩 12개, 두 줄 접기 ──
/**
 * 취향 칩(문서 04 5절: 여행 만들기의 취향 칩은 두 줄 접기). 앞 절반과 뒤 절반을 두 줄로 두고 함께 가로로 민다(시안 B2: 한 번에 6~7개).
 * 누른 채 있으면 범주의 뜻과 예시가 칩 줄 아래에 뜬다(문서 03 4.3). 그렇게 누른 뒤 떼면 고르지 않는다. 마우스는 title로도 보인다
 */
function TasteRow({ categories = [], tastes = [], ro, onToggle }) {
  const [tip, setTip] = useState(null);
  const hold = useRef({ timer: 0, fired: false, hide: 0 });
  useEffect(() => () => { clearTimeout(hold.current.timer); clearTimeout(hold.current.hide); }, []);
  const half = Math.ceil(categories.length / 2);
  const desc = (c) => `${c.desc || ""}${(c.examples || []).length ? `${c.desc ? ". " : ""}예: ${c.examples.slice(0, 3).map((e) => e.n).join(", ")}` : ""}`;
  const down = (c) => () => { clearTimeout(hold.current.timer); clearTimeout(hold.current.hide); hold.current.fired = false; hold.current.timer = setTimeout(() => { hold.current.fired = true; setTip(c.id); }, 450); };
  const up = () => { clearTimeout(hold.current.timer); if (hold.current.fired) { clearTimeout(hold.current.hide); hold.current.hide = setTimeout(() => setTip(null), 2500); } };
  const chip = (c) => { const on = tastes.includes(c.id);
    return html`<button type="button" class="u2-tc" key=${c.id} aria-pressed=${on ? "true" : "false"} disabled=${ro} title=${desc(c) || undefined}
      onPointerDown=${down(c)} onPointerUp=${up} onPointerCancel=${up} onPointerLeave=${up} onContextMenu=${(e) => e.preventDefault()}
      onClick=${(e) => { if (hold.current.fired) { hold.current.fired = false; return; } onToggle(c.id); if (!on) sparkle(e.currentTarget.querySelector("span"), [[0.95, 0.05, 9, 0], [0.04, 0.95, 6, 0.1]]); }}>
      <span><${Icon} name=${on ? "check" : c.id} size=${15} />${c.ko}</span></button>`; };
  const tc = tip && categories.find((c) => c.id === tip);
  return html`<div class="u2-frow u2-tst" data-row="tastes"><span class="u2-lb">취향${tastes.length > 0 && html`<small>${tastes.length}개 고름</small>`}</span>
      <div class="u2-hs2" role="group" aria-label=${`취향 범주 ${categories.length}개, 옆으로 밀어 더 보기. 누른 채 있으면 뜻과 예시`} onScroll=${(e) => e.currentTarget.classList.toggle("is-scrolled", e.currentTarget.scrollLeft > 2)}>
        <div class="u2-hs2-r">${categories.slice(0, half).map(chip)}</div><div class="u2-hs2-r">${categories.slice(half).map(chip)}</div>
      </div></div>
    ${tc && html`<p class="u2-tip" role="status"><b>${tc.ko}</b> ${desc(tc)}</p>`}`;
}

// ── 여행지: 모든 여행지 ──
/**
 * "모든 여행지"(T-086, D-087): 시트 맨 끝에 늘 펼쳐 둔 여행지 전체 목록. 어떤 여행지가 있는지 모르는 사람도 훑어보고 고르게 한다.
 * 검색어가 없으면 자치 지방별로 묶는다(tripmodel.destGroups: 여행지가 많은 지방부터, 묶음 안은 인기순). 검색어가 있으면 1판 S1과 같은 결과를 인기순 한 줄로
 * (tripmodel.destSearch: filterDestinations, 목록 밖 지자체 searchOthers). 종류(전체·도시·섬)로 거른다. "더 보기" 없이 모두 보인다.
 * 줄: 이름·원어, 한 줄 소개(한국어 여행지 소개의 첫 문장), 표시(인기 · 취향에 맞는 도시 · 섬), 오른쪽 고르기(+)·뺌(✓). 고른 곳은 고른 순서 번호.
 * 줄의 이름·소개를 누르면 그 자리 아래에 여행지 설명이 펼쳐진다(T-087, D-088. 한 목록에서 한 곳씩)
 * 검색어가 있으면 세 묶음이 더 나온다(D-130): 지역 이름으로 찾은 곳(코스타 브라바 → 그 지역의 지자체들), 장소 이름으로 찾은 곳(몬세라트 → 그 장소가 있는 곳),
 * 목록 밖 지자체(볼거리가 있는 모든 지자체). 목록 밖 줄에는 "볼거리 ○곳"을, 장소로 찾은 줄에는 "찾은 장소: ○○"를 적는다
 */
function DestFinder({ t, v, cities, regions }) {
  const [q, setQ] = useState(""), [kind, setKind] = useState("all"), [openId, setOpenId] = useState(null);
  const r = useMemo(() => destSearch(cities, { q, kind, famous: t.famous, areas: t.areas, regions }), [cities, q, kind, t.famous, t.areas, regions]);
  const searching = !!q.trim();
  const groups = useMemo(() => (searching ? [] : destGroups(r.list, regions)), [r, regions, searching]);
  const top = new Set(v.topIds);
  // row는 여행지 하나만 받아 부른다(T-119): Array.map에 그대로 넘기면 순번이 둘째 인자로 들어가 묶음의 첫 줄만 빼고 모두 "취향에 맞는 도시"가 붙었다
  const row = (c, isTop = top.has(c.id), note = "") => html`<${DestRow} key=${c.id} t=${t} v=${v} c=${c} top=${isTop} note=${note} open=${openId === c.id} onOpen=${setOpenId} />`;
  const found = r.list.length + r.areas.length + r.viaPlace.length + r.others.length;
  // 당일치기로 갈 만한 곳(D-134): 검색하지 않을 때, 종류가 "섬"이 아닐 때만. 처음에는 6곳, 누르면 모두
  const [allCands, setAllCands] = useState(false);
  const cands = !searching && kind !== "island" ? (t.tripCands || []).map((x) => ({ x, c: t.cityById(x.id), b: t.cityById(x.base) })).filter((o) => o.c && o.b) : [];
  const shownCands = allCands ? cands : cands.slice(0, DAYTRIP_CAND_SHOWN);
  const candNote = ({ x, b }) => dayTripCandNote(destName(b), `${modeKo(x.mode)} ${fmtMinutes(x.min)}`, x.allow > 0 ? fmtMinutes(x.allow) : "");
  return html`<section class="u2-finder" id="u2-finder" aria-label="모든 여행지">
    <h2 class="u2-pgt">모든 여행지<small>${r.list.length ? `${r.list.length.toLocaleString("ko-KR")}곳 · ${searching ? "인기순" : "지역별"}` : ""}</small></h2>
    <label class="u2-search"><${Icon} name="search" size=${18} />
      <input type="search" class="u2-search-in" placeholder="도시·섬 이름, 대표 명소" aria-label="여행지 검색(도시·섬 이름, 대표 명소)" enterkeyhint="search" value=${q} onInput=${(e) => setQ(e.currentTarget.value)} />
      ${q && html`<button type="button" class="u2-search-x" aria-label="검색어 지우기" onClick=${() => setQ("")}><${Icon} name="close" size=${16} /></button>`}</label>
    <div class="u2-lseg u2-kseg" role="group" aria-label="종류">${DEST_KINDS.map(([k, label]) => html`<button type="button" key=${k} aria-pressed=${kind === k ? "true" : "false"} onClick=${() => setKind(k)}><span>${label}</span></button>`)}</div>
    ${!found && html`<p class="u2-find-n">조건에 맞는 여행지가 없습니다.</p>`}
    ${cands.length > 0 && html`<section class="u2-rg u2-find-trip" aria-label=${`당일치기로 갈 만한 곳 ${cands.length}곳`}>
      <h3 class="u2-rg-h">당일치기로 갈 만한 곳<small>${cands.length}곳 · 인기순</small></h3>
      <p class="u2-small-note">${DAYTRIP_CAND_NOTE}</p>
      <ul class="u2-dl">${shownCands.map((o) => row(o.c, top.has(o.c.id), candNote(o)))}</ul>
      ${cands.length > DAYTRIP_CAND_SHOWN && html`<button type="button" class="u2-btn is-quiet is-sm u2-find-more" aria-expanded=${allCands ? "true" : "false"} onClick=${() => setAllCands(!allCands)}>${allCands ? "접기" : `${cands.length}곳 모두 보기`}</button>`}</section>`}
    ${searching ? html`<ul class="u2-dl">${r.list.map((c) => row(c))}</ul>`
      : groups.map((g) => html`<section class="u2-rg" key=${g.id || "etc"} aria-label=${`${g.name} ${g.items.length}곳`}>
        <h3 class="u2-rg-h">${g.name}<small>${g.items.length}곳</small></h3>
        <ul class="u2-dl">${g.items.map((c) => row(c))}</ul></section>`)}
    ${r.areas.map((a) => html`<section class=${`u2-find-others u2-find-area${a.region ? " u2-find-region" : ""}`} key=${a.id} aria-label=${`${a.name} ${a.region ? "" : "지역 "}${a.cities.length}곳`}><h3 class="u2-pgt">${a.name}<small>${a.region ? "" : "지역 · "}${a.cities.length}곳</small></h3>
      <p class="u2-small-note">${a.name}${a.local && a.local !== a.name ? `(${a.local})` : ""}${a.region ? "에 있는 여행지입니다." : "에 드는 곳으로 자료에 적힌 지자체입니다. 이 지역의 모든 곳이 들어 있지는 않습니다."}</p>
      <ul class="u2-dl">${a.cities.map((c) => row(c, false))}</ul></section>`)}
    ${r.viaPlace.length > 0 && html`<section class="u2-find-others u2-find-place" aria-label="장소 이름으로 찾은 곳"><h3 class="u2-pgt">장소 이름으로 찾은 곳<small>${r.viaPlace.length}곳</small></h3>
      <p class="u2-small-note">검색어가 이름에 든 장소가 있는 곳입니다.</p>
      <ul class="u2-dl">${r.viaPlace.map((x) => row(x.c, false, `찾은 장소: ${placeName(x.place)}`))}</ul></section>`}
    ${r.others.length > 0 && html`<section class="u2-find-others" aria-label="목록 밖 지자체"><h3 class="u2-pgt">목록 밖 지자체<small>${r.others.length}곳</small></h3>
      <p class="u2-small-note">여행지 목록에는 없지만 이름으로 찾은 곳입니다. 섬에 속한 곳은 섬 여행지에 포함되어 있고, 그 밖의 곳은 데이터가 적을 수 있습니다.</p>
      <ul class="u2-dl">${r.others.map((c) => row(c, false))}</ul></section>`}
  </section>`;
}

/** 여행지 줄 하나(모든 여행지). 이름·소개를 누르면 그 자리 아래에 여행지 설명(T-087). 보일 설명이 없으면 누를 수 없다 */
function DestRow({ t, v, c, top, note = "", open = false, onOpen = null }) {
  const ref = useRef(null);
  const order = (t.plan.trip.cities || []).indexOf(c.id) + 1, on = order > 0;
  const name = destName(c), loc = localName(c), line = cityIntro(c);
  const inIsland = !c.dest && c.island ? t.cityById(c.island) : null;
  // 목록 밖 지자체에는 볼거리(1등급 장소) 수를 적는다(D-130): 작은 지자체는 고르기 전에 볼 것이 얼마나 있는지 알 수 있어야 한다
  const tags = [note, isPopular(c) ? "인기" : "", top ? "취향에 맞는 도시" : "", isIsland(c) ? "섬" : "", !c.dest ? (inIsland ? `${destName(inIsland)}에 포함` : "목록 밖") : "", !c.dest && !inIsland && sightCount(c) > 0 ? `볼거리 ${sightCount(c).toLocaleString("ko-KR")}곳` : ""].filter(Boolean);
  const press = () => { const was = on; v.toggleCity(c.id); popAdd(ref.current, !was); };
  return html`<${DestLine} c=${c} t=${t} on=${on} order=${order} name=${name} open=${open} onOpen=${onOpen}
    text=${html`<span class="u2-dr-nm"><b>${name}</b>${loc && html`<span class="u2-loc">${loc}</span>`}</span>
      ${line && html`<span class="u2-dr-ln">${line}</span>`}
      ${tags.length > 0 && html`<span class="u2-dr-tg">${tags.join(" · ")}</span>`}`}
    add=${!v.ro && html`<button type="button" class="u2-add" ref=${ref} aria-pressed=${on ? "true" : "false"} aria-label=${`${name} ${on ? `${order}번째 여행지, 빼기` : "여행지로 고르기"}`} onClick=${press}><i><${Icon} name=${on ? "check" : "plus"} size=${18} /></i></button>`} />`;
}
/**
 * 여행지 줄의 틀(모든 여행지·취향에 맞는 도시 공통, T-087): 왼쪽 표시(고른 순서), 가운데 글(누르면 펼침), 오른쪽 고르기 단추, 그 아래 펼친 설명.
 * 설명(tripmodel.destDetail)이 비면 글은 누를 수 없는 칸으로 둔다
 */
function DestLine({ c, t, on, order, name, open, onOpen, text, add }) {
  const d = onOpen && c ? destDetail(c, t.getPlace) : null;
  const can = !!d && !d.empty;
  const mk = html`<span class="u2-dr-mk" aria-hidden="true">${on ? order : ""}</span>`;
  return html`<li class=${"u2-dr" + (on ? " is-on" : "") + (can && open ? " is-open" : "")}>
    <div class="u2-drr">
      ${can ? html`<button type="button" class="u2-drb" aria-expanded=${open ? "true" : "false"} aria-label=${`${name} 설명 ${open ? "접기" : "펼치기"}`} onClick=${() => onOpen(open ? null : c.id)}>
          ${mk}<span class="u2-dr-tx">${text}</span><${Icon} name="chevDown" cls="u2-drb-chev" size=${16} /></button>`
        : html`<div class="u2-drb">${mk}<span class="u2-dr-tx">${text}</span></div>`}
      ${add}
    </div>
    ${can && html`<${Fold} open=${open} cls="u2-ex u2-dex"><${DestBody} name=${name} d=${d} /></${Fold}>`}
  </li>`;
}
/**
 * 펼친 여행지 설명(T-087, D-088): 한국어 소개 전문, 대표 명소, 대표 음식, 아래에 생성 설명 표기·글 출처, 위키백과 링크, 라이선스 링크(장소 설명의 출처 줄과 같은 꼴, 문서 04 9절).
 * 링크는 누를 때만 연다(D-083)
 */
function DestBody({ name, d }) {
  return html`<div class="u2-ex-in" role="region" aria-label=${`${name} 설명`}><div class="u2-pb u2-db">
    ${d.charm && html`<${Charm} v=${d.charm} />`}
    ${d.summary && html`<p class=${d.charm ? "u2-pb-dtl" : "u2-pb-sum"}>${d.summary}</p>`}
    ${(d.highlights.length > 0 || d.food) && html`<dl class="u2-pb-facts">
      ${d.highlights.length > 0 && html`<div class="u2-pb-fact"><dt>대표 명소</dt><dd>${d.highlights.join(" · ")}</dd></div>`}
      ${d.food && html`<div class="u2-pb-fact"><dt>대표 음식</dt><dd>${d.food}</dd></div>`}
    </dl>`}
    ${d.gen && html`<p class="u2-pb-src">생성 설명(${d.gen.date || "날짜 없음"})${d.gen.confidence ? ` · 설명 신뢰도 ${d.gen.confidence}` : ""}${d.gen.links.length > 0 ? " · 글 출처 " : ""}${d.gen.links.map((l, i) => html`${i > 0 ? ", " : ""}<a key=${l.url} href=${l.url} target="_blank" rel="noopener">${l.label}</a>`)}</p>`}
    ${d.wiki.length > 0 && html`<p class="u2-pb-src">위키백과 ${d.wiki.map((l, i) => html`${i > 0 ? " · " : ""}<a key=${l.url} href=${l.url} target="_blank" rel="noopener">${l.label}</a>`)}</p>`}
    ${d.license && html`<p class="u2-pb-src u2-pb-lic">라이선스: <a href=${d.license.url} target="_blank" rel="noopener license" aria-label=${`${d.license.label} 라이선스 전문(새 창)`}>${d.license.label}</a></p>`}
  </div></div>`;
}
/** + → ✓ 튐과 반짝임(시안 B2 toggleAdd. 장소 모드의 고르기와 같다). 빼기는 확인 시트를 거칠 수 있어 튀지 않는다 */
function popAdd(btn, added) {
  if (!btn || !added || prefersReducedMotion()) return;
  const dot = btn.querySelector("i") || btn;
  if (dot.animate) dot.animate([{ transform: "scale(.7)" }, { transform: "scale(1.15)" }, { transform: "scale(1)" }], { duration: 420, easing: "cubic-bezier(.34,1.56,.64,1)" });
  sparkle(dot);
}

// ── 취향에 맞는 도시 ──
/** 시트 아래 "취향에 맞는 도시"(문서 03 4.4, D-049·D-059): 가장 잘 맞는 10곳(취향 순서)과 이유 한 줄(고른 취향 범주별 대표 장소 이름. 1판 S1 카드의 "취향 추천 이유"와 같은 글) */
function TasteCities({ t, v }) {
  const cat = (id) => ((t.categories || []).find((c) => c.id === id) || {}).ko || id;
  const rows = tasteCityRows({ ranking: v.ranking, views: t.dViews || new Map(), tastes: t.plan.trip.tastes || [], cityById: t.cityById, catName: cat });
  const [openId, setOpenId] = useState(null);
  return html`<section class="u2-tcs" aria-label="취향에 맞는 도시">
    <h2 class="u2-pgt">취향에 맞는 도시<small>${rows.length ? `고른 취향에 가장 잘 맞는 ${rows.length}곳 · 지도의 옅은 원` : ""}</small></h2>
    ${rows.length ? html`<ul class="u2-dl">${rows.map((r) => html`<${TasteCityRow} key=${r.id} t=${t} v=${v} r=${r} open=${openId === r.id} onOpen=${setOpenId} />`)}</ul>` : html`<p class="u2-small-note">고른 취향에 드는 알려진 장소가 있는 여행지가 없습니다.</p>`}
  </section>`;
}
/** 취향에 맞는 도시 줄 하나. 이름·이유를 누르면 그 자리 아래에 여행지 설명(T-087) */
function TasteCityRow({ t, v, r, open = false, onOpen = null }) {
  const ref = useRef(null);
  const order = (t.plan.trip.cities || []).indexOf(r.id) + 1, on = order > 0;
  return html`<${DestLine} c=${t.cityById(r.id)} t=${t} on=${on} order=${order} name=${r.name} open=${open} onOpen=${onOpen}
    text=${html`<span class="u2-dr-nm"><b>${r.name}</b>${r.local && html`<span class="u2-loc">${r.local}</span>`}</span>
      ${r.reason && html`<span class="u2-dr-ln is-why" title=${r.reason}>${r.reason}</span>`}`}
    add=${!v.ro && html`<button type="button" class="u2-add" ref=${ref} aria-pressed=${on ? "true" : "false"} aria-label=${`${r.name} ${on ? `${order}번째 여행지, 빼기` : "여행지로 고르기"}${r.reason ? `. 이유: ${r.reason}` : ""}`} onClick=${() => { v.toggleCity(r.id); popAdd(ref.current, !on); }}><i><${Icon} name=${on ? "check" : "plus"} size=${18} /></i></button>`} />`;
}

// ── 더 정하기: 공항과 여행 형태 ──
/** "더 정하기"를 펼친 내용(1판 S1 3단계와 같은 항목과 기본값): 입국·출국 공항과 시각, 예산, 하루 시작·마감, 식사 */
function MoreForm({ t, v, airports, cities }) {
  const trip = t.plan.trip, ro = v.ro, upd = v.upd, err = v.errors;
  const meals = mealsOf(trip);
  const opt = (on, label, onClick, key) => html`<button type="button" class="u2-tc is-opt" key=${key} aria-pressed=${on ? "true" : "false"} disabled=${ro} onClick=${onClick}><span>${on && html`<${Icon} name="check" size=${14} />`}${label}</span></button>`;
  return html`<div class="u2-m2" id="u2-more">
    <h3>공항</h3>
    <${AirportField} label="입국" sub="첫날 도착" value=${trip.airportIn} time=${trip.timeIn} airports=${airports} cities=${cities} cityIds=${trip.cities} ro=${ro} onPick=${(id) => upd({ airportIn: id })} onTime=${(x) => upd({ timeIn: x })} />
    <${AirportField} label="출국" sub="마지막 날" value=${trip.airportOut} time=${trip.timeOut} airports=${airports} cities=${cities} cityIds=${trip.cities} ro=${ro} onPick=${(id) => upd({ airportOut: id })} onTime=${(x) => upd({ timeOut: x })} />
    <p class="u2-hint">고른 여행지 근처 공항을 먼저 보입니다. 시각을 적으면 첫날은 입국 절차 1시간과 공항에서 시내까지의 이동 뒤부터, 마지막 날은 공항까지의 이동과 출발 2시간 30분 전 공항 도착에 맞춰 일정을 잡습니다(이동 시간은 추정). 시각만 적고 공항을 고르지 않으면 첫 여행지와 마지막 여행지에서 가장 가까운 공항으로 어림합니다.</p>
    <h3>여행 형태</h3>
    <div class="u2-fr3"><span class="u2-lb">예산</span><div class="u2-opts" role="group" aria-label="예산 수준">${BUDGET.map(([k, label]) => opt(trip.budget === k, label, () => upd({ budget: k }), k))}</div></div>
    <div class="u2-fr3" data-row="day"><span class="u2-lb">하루</span><div class="u2-opts u2-times">
      <input type="time" class="u2-input u2-time" aria-label="하루 시작 시각" value=${trip.dayStart} disabled=${ro} onInput=${(e) => upd({ dayStart: e.currentTarget.value })} />
      <span aria-hidden="true">~</span>
      <input type="time" class="u2-input u2-time" aria-label="하루 마감 시각" value=${trip.dayEnd} disabled=${ro} onInput=${(e) => upd({ dayEnd: e.currentTarget.value })} /></div></div>
    ${err.day && html`<p class="u2-warnline u2-ferr"><${Icon} name="alert" size=${16} /><span>${err.day}</span></p>`}
    <p class="u2-hint">일정은 마감 시각 전에 끝나게 짭니다. 예약 시각을 정한 곳은 마감 전에 시작하면 넣습니다.</p>
    <div class="u2-fr3" data-row="pace"><span class="u2-lb">강도<small>하루 활동</small></span><div class="u2-opts" role="group" aria-label="여행 강도: 하루에 관람과 시내 이동에 쓰는 시간">${PACE.map(([k]) => opt(paceOf(trip) === k, paceLabel(k), () => upd({ pace: k }), k))}</div></div>
    <p class="u2-hint">${PACE_HINT}</p>
    <div class="u2-fr3" data-row="transport"><span class="u2-lb">이동<small>방식</small></span><div class="u2-opts" role="group" aria-label="이동 방식: 대중교통과 택시, 또는 차">${TRANSPORT.map(([k, label]) => opt(transportOf(trip) === k, label, () => upd({ transport: k }), k))}</div></div>
    <p class="u2-hint">${TRANSPORT_HINT}</p>
    <div class="u2-fr3"><span class="u2-lb">식사<small>양 하나만</small></span><div class="u2-opts" role="group" aria-label="식사 형태. 가볍게와 보통은 하나만 고르고, 반주와 간식은 함께 고를 수 있음">${MEALS.map(([k, label]) => opt(meals.includes(k), label, () => upd({ meals: toggleMeal(trip.meals || [], k) }), k))}</div></div>
  </div>`;
}

/**
 * 공항 고르기(1판 S1 AirportPick에서 복사, T-078, D-029): 영문 도시명 기준 표기, 도시명·코드·공항명 검색, 고른 여행지 근처 공항을 먼저 제안.
 * 2판: 시트 모양의 검색 상자와 결과 줄, 고른 공항은 지우기 단추가 있는 알약(첫 줄 "Madrid (MAD)", 둘째 줄 공항 영문명), 시각 입력. 검색 상자에 초점이 있거나 검색어가 있을 때 결과를 보인다(1판과 같다)
 */
function AirportField({ label, sub, value, time, airports, cities, cityIds, ro, onPick, onTime }) {
  const [q, setQ] = useState(""), [open, setOpen] = useState(false);
  const blur = useRef(0);
  useEffect(() => () => clearTimeout(blur.current), []);
  const sel = airports.find((a) => a.id === value);
  const hits = !ro && !value && (open || q) ? searchAirports(airports, q, { cities, cityIds, limit: 6 }) : [];
  return html`<div class="u2-ap">
    <div class="u2-fr2"><span class="u2-lb">${label}<small>${sub}</small></span>
      ${value ? html`<span class="u2-apsel" title=${sel ? airportLabel(sel) : value}><span class="u2-apsel-tx">${sel ? html`<b>${(sel.city && sel.city.en) || (sel.n && sel.n.en) || sel.iata}${sel.iata ? ` (${sel.iata})` : ""}</b><small>${(sel.n && (sel.n.en || sel.n.local)) || ""}</small>` : html`<b>${value}</b><small>목록에 없음</small>`}</span>
          ${!ro && html`<button type="button" class="u2-apsel-x" aria-label=${`${label} 공항 지우기`} onClick=${() => onPick(null)}><${Icon} name="close" size=${16} /></button>`}</span>`
        : html`<label class="u2-search u2-apq"><${Icon} name="search" size=${16} /><input type="search" class="u2-search-in" placeholder="공항 검색" aria-label=${`${label} 공항 검색(도시 영문명, 코드, 공항 이름)`} disabled=${ro} value=${q}
            onInput=${(e) => { setQ(e.currentTarget.value); setOpen(true); }} onFocus=${() => { clearTimeout(blur.current); setOpen(true); }} onBlur=${() => { blur.current = setTimeout(() => setOpen(false), 250); }}
            onKeyDown=${(e) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); e.currentTarget.blur(); } }} /></label>`}
      <input type="time" class="u2-input u2-time" aria-label=${`${label} 시각`} value=${time} disabled=${ro} onInput=${(e) => onTime(e.currentTarget.value)} />
    </div>
    ${hits.length > 0 && html`<ul class="u2-aplist" aria-label=${`${label} 공항 후보`}>${hits.map((a) => html`<li key=${a.id}><button type="button" class="u2-aprow" onMouseDown=${(e) => e.preventDefault()} onClick=${() => { onPick(a.id); setQ(""); setOpen(false); }}>
      <b>${airportLabel(a)}</b>${airportSub(a) && html`<small>${airportSub(a)}</small>`}</button></li>`)}</ul>`}
  </div>`;
}
