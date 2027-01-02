// 2판 일정 모드(T-078 3단계). docs/03-screen-flow.md 2판 "일정 모드: 여행 개요"·"일정 모드: 하루"·4절, docs/04-design-rules.md 2판 5절·7절, 기준 시안 B1(#s2, #s3).
// 여행 개요: 확인 필요 칩, 도시 줄(둘째 줄은 그 도시 날들의 대표 장소), 예상 비용 한 줄(누르면 항목별 막대), 날짜에 들지 못한 장소, 일정 만들기.
// 하루: 머리말 "N일째 이야기", 그날 제목, 시각 범위·장소 수·도보 합계, 도시 사이 이동 카드, 시간 비례 타임라인(블록, 이동 막대, 빈 시간, 식사, 확인 필요 줄).
// 블록 메뉴(머무는 시간, 예약 시각, 잠금, 다른 날로 옮기기, 날짜만 풀기(10단계), 빼기)와 날짜 머리 메뉴(이 날·전체 다시 만들기)는 controller의 1판 동작을 쓰고,
// 역할에 따라 1판 S5처럼 막거나(공유자) 제안으로 돌린다(서브). 1판 screens/s5_itinerary.js·components/cost_panel.js에서 복사(T-078)한 곳은 그 자리에 적었다.
// 블록·핀을 누르면 주소에 /p/장소 ID를 붙이고 블록 바로 아래에 장소 설명(placebody.js)을 0.3초 동안 펼친다(T-078 4단계).
// 펼친 설명의 대안 장소를 누르면 같은 자리에서 그 장소 설명으로 바꾸고(돌아가기 단추), 그날 블록에 없는 장소를 주소로 열면 타임라인 위에 따로 펼친다.
// T-078 9단계: 하루 안 순서 바꾸기(블록 메뉴의 "앞으로/뒤로", 타임라인 안 끌어 놓기)와 날짜 띠로 끌어 다른 날로 옮기기(문서 03 4.3, 문서 04 10절).
// 끌기는 블록을 누른 채 움직여 시작한다: 마우스는 누르고 바로 움직이면 끌기, 가만히 누르고 있으면(0.5초) 블록 메뉴. 손가락은 0.5초 가만히 누르면 블록이 들리고(목록 밀기와 부딪치지 않게),
// 그대로 떼면 블록 메뉴, 움직이면 끌기다. 넓은 화면 3열(side)에서는 날짜 띠가 왼쪽 열, 장소 설명과 비용이 오른쪽 열로 가고(app2.js), 이 파일은 그 내용(PlanSide, CostCard)을 준다.
import { html, useEffect, useRef, useState, Fragment } from "../lib.js";
import { StoryHead, DateStrip, Tag, MenuSheet, MenuRow, Fold, sparkle, prefersReducedMotion } from "./components.js";
import { Icon, CityArt, MODE_ICON } from "./icons.js";
import { periodTitle, tripSubline, longDate, nightsText, dayRangeText, localName, onwardLabel } from "./model.js";
import { homeDinnerNote, ONWARD_NOTE, edgeView, edgeCardView, edgeClashView, freeLabel, hhmm, hhmmEnd, hhmmStart, hhmmSpan, dur, dist, checkReasons, softReasons, itinerarySoft, genSummary, dayLoad, reasonKo, edgeNote, mealMark, itineraryChecks, placeLocal, placeTitle, cityLine, dayTitle, dayStats, longTravel, longTravelText, dayEndMin, daySegments, timelineScale, layoutTimeline, legView, intercityView, moveView, MOVE_NOTE, BACK_NOTE, dayTripView, costRows, costSummary, dayPlaceIds, ESTIMATE_NOTE, TIMETABLE_NOTE, legSubLines, retSubLines, legMinPx, legLimits, snapDepart, MOVE_NOTE_SET, moveLeadNote, backSetNote } from "./daymodel.js";
import { toMin } from "../engines/e4.js";
import { TRAIN_NOTE, TIMETABLE_LINK_LABEL } from "../engines/e3.js";
import { TIER_NAME } from "../engines/e6.js";
import { holidayOn } from "../engines/holidays.js";
import { destName, inDest } from "../data/dest.js";
import { PlaceBody } from "./placebody.js";
import { moveItem, stepTarget, dropIndex, dropAction, pinnedDate, unpinView, editNotice, outWhy, crossesMove } from "./ordermodel.js";
import { driftState, paceView } from "./staymodel.js";
import { josa } from "./tripmodel.js";

const MEAL_KO = { lunch: "점심", dinner: "저녁", snack: "간식" }; // 1판 S5에서 복사(T-078)
const DWELL_STEP = 15, DWELL_MIN = 15, DWELL_MAX = 600; // 1판 S5 체류 입력의 범위와 단위(분)
const RESERVE_KO = { required: "예약 필요", recommended: "예약 권장" }; // 1판 S5의 예약 표시

/** 그 날짜의 일정(없으면 null) */
export const itinDayOf = (plan, date) => ((plan && plan.itinerary && plan.itinerary.days) || []).find((d) => d.date === date) || null;
const cityNameOf = (t, id) => { const c = t.cityById(id); return c ? destName(c) : id; };

// ── 일정 모드의 동작과 메뉴 상태 ──
/**
 * 블록 메뉴·날짜 머리 메뉴·날짜 고르기의 상태와 동작. 동작은 controller의 1판 동작(assignPlace, setDwell, toggleLock, toggleSelect, runGenerate)과 2판의 reorderDay·applyEdit를 쓴다.
 * 1판과 달라진 점: 머무는 시간·예약 시각을 바꾸면 일정도 바로 고친다(1판은 값만 바꾸고 "재생성"을 따로 눌렀다).
 * 빼기·머무는 시간·예약 시각·다른 날로 옮기기는 걸린 날만 다시 계산하고 다른 날은 그대로 둔다(controller.applyEdit, T-097, D-094. 전에는 1판 "다른 날로"처럼 전체를 다시 만들었다).
 * 알림에는 수정으로 들어온 곳, 옮겨진 곳, 빠진 곳의 이름을 적는다(ordermodel.editNotice). 날짜만 풀기는 지정만 풀고 일정은 그대로 둔다.
 * 되돌릴 수 있는 동작에는 되돌리기 알림을 띄우고(문서 04 5절), 다시 만들기는 확인 시트를 거친다.
 * deps: {go(patch, opts), ask({title, text, ok, cancel}) → Promise<boolean>, getNav()}
 */
export function usePlanUi(t, deps) {
  const [menu, setMenu] = useState(null); // {kind: "block"|"day"|"move"|"leg", id?, date?, view?, which?}. leg: 이동 블록의 떠나는 시각(D-165)
  const [overFocus, setOverFocus] = useState(0); // 개요의 "날짜에 들지 못한 장소"를 펼쳐 보이라는 신호(누를 때마다 1씩 는다, T-119)
  const tRef = useRef(t); tRef.current = t;
  const dRef = useRef(deps); dRef.current = deps;
  const T = () => tRef.current;
  const nameOf = (id) => placeTitle(T().getPlace(id)) || "장소";
  const dayNo = (date) => T().days.findIndex((d) => d.date === date) + 1;
  const whyOf = (id) => { const pl = T().getPlan(); return reasonKo(((((pl && pl.itinerary) || {}).overflow || []).find((o) => o.id === id) || {}).reason || "", T().getPlace(id)); }; // 날짜에 들지 못한 이유(끼니 칸이 모자람 등, D-100)
  const close = () => setMenu(null);
  const clearPlace = (id) => { if (dRef.current.getNav().place === id) dRef.current.go({ place: null }, { replace: true }); };
  const editOnly = () => { if (T().canEdit) return true; T().deny(); return false; };
  const actions = {
    /** 처음 만들기(1판 "일정 생성") */
    generate: async () => { await T().runGenerate(); T().announceGen(); },
    /** 개요로 가서 "날짜에 들지 못한 장소"를 펼쳐 보인다(빈 날의 안내, 개요 머리의 칩. T-119) */
    showOverflow: () => { setOverFocus((n) => n + 1); dRef.current.go({ mode: "plan", day: null, place: null }); },
    /** 그 여행지의 장소 고르기로 간다(빈 날의 안내, T-119) */
    toPlaces: (cityId) => dRef.current.go({ mode: "places", day: null, place: null, city: cityId || null }),
    editTimes: () => dRef.current.editTimes && dRef.current.editTimes(), // 여행 시트의 "더 정하기"(도착·출발 시각)를 연다(D-116)
    /** 고른 장소가 바뀐 뒤 다시 만들기(1판 일정표의 "일정 다시 만들기") */
    regenDrift: () => T().withUndoAsync(() => `일정을 다시 만들었습니다. ${T().genNote()}`.trim(), () => T().runGenerate()),
    /** 전체 다시 만들기(1판 "전체 재생성") */
    regenAll: async () => {
      close(); if (!editOnly()) return;
      const ok = await dRef.current.ask({ title: "전체 다시 만들기", text: "모든 날의 일정을 다시 만들까요? 잠근 장소와 날짜를 직접 정한 장소는 그 날에 둡니다.", ok: "다시 만들기" });
      if (ok) await T().withUndoAsync(() => `일정을 다시 만들었습니다. ${T().genNote()}`.trim(), () => T().runGenerate());
    },
    /** 이 날 다시 만들기(1판 "이 날 재생성"): 다른 날의 순서는 그대로 둔다 */
    regenDay: async (date) => {
      close(); if (!editOnly()) return;
      const n = dayNo(date);
      const ok = await dRef.current.ask({ title: "이 날 다시 만들기", text: `${n}일째 일정을 다시 만들까요? 다른 날의 순서는 그대로 둡니다.`, ok: "다시 만들기" });
      if (ok) await T().withUndoAsync(`${n}일째를 다시 만들었습니다.`, () => T().runGenerate(date));
    },
    /**
     * 다른 날로 옮기기: 날짜에 넣고 보내는 날과 받는 날만 다시 계산한다(T-097, D-094. 1판 onMoveToDay는 전체를 다시 만들었다). 서브는 제안.
     * 옮긴 곳은 직접 정한 곳이므로 받는 날이 넘치면 자동 배정 장소가 자리를 비키고, 밀려난 곳은 보내는 날의 빈 시간이나 날짜에 들지 못한 장소로 간다. 알림은 계산한 결과대로 쓴다
     */
    moveTo: (id, date) => {
      close(); const t0 = T();
      if (t0.role === "sub") { t0.assignPlace(id, date); return; }
      if (!editOnly()) return;
      const n = dayNo(date); let r = null;
      const text = () => {
        const d = itinDayOf(T().getPlan(), date), landed = !!d && d.items.some((x) => x.kind === "place" && x.id === id);
        const nm = josa(nameOf(id), ["을", "를"]); // 뒤에 붙는 문장(editNotice)과 조사 표기를 맞춘다
        return editNotice(landed ? `${nm} ${n}일째로 옮겼습니다.` : `${nm} ${n}일째에 넣었지만 ${outWhy(whyOf(id))} 날짜에 들지 못한 장소로 남았습니다.`, r, { nameOf, dayNo, whyOf });
      };
      return t0.withUndoAsync(text, async () => { r = await T().applyEdit({ kind: "move", id, date }); });
    },
    /**
     * 고른 곳은 두고 날짜만 풀기(D-078 E19, 1판 S4 "미배치로 ✕" = assignPlace(id, null)). 직접 배치한 날짜 지정만 풀고 일정은 그대로 둔다(T-097, D-094. 전에는 풀면서 전체를 다시 만들었다).
     * 고른 장소에는 남고 날짜는 다음에 일정을 다시 만들 때 일정 생성이 다시 정한다. 서브는 1판처럼 이동 제안(날짜 없음)
     */
    unpin: (id) => {
      close(); const t0 = T();
      if (t0.role === "sub") { t0.assignPlace(id, null); return; }
      if (!editOnly()) return;
      if (!pinnedDate(t0.getPlan().days, id)) return;
      return t0.withUndo(`${nameOf(id)}의 날짜 지정을 풀었습니다. 일정은 그대로이고, 다시 만들 때 날짜를 다시 정합니다.`, () => T().assignPlace(id, null));
    },
    /** 일정에서 빼기: 고른 장소에서 빼고(1판 toggleSelect) 그 장소가 있던 날만 다시 계산한다(T-097, D-094). 남은 곳은 그 날에 두고 빈 시간에는 날짜에 들지 못한 장소를 넣어 본다. 서브는 빼기 제안 */
    remove: (id) => {
      close(); const t0 = T(); const picked = t0.plan.selection.includes(id);
      if (t0.role === "sub") { if (picked) t0.toggleSelect(id); else t0.deny(); return; }
      if (!editOnly()) return;
      clearPlace(id); let r = null;
      return t0.withUndoAsync(() => editNotice(`${josa(nameOf(id), ["을", "를"])} 일정에서 뺐습니다.`, r, { nameOf, dayNo, whyOf }), async () => { r = await T().applyEdit({ kind: "remove", id }); });
    },
    /** 머무는 시간(1판 체류 입력): 그 날의 순서는 그대로 두고 시각만 다시 계산한다(T-097, D-094). 서브는 제안 */
    dwell: (id, min) => {
      close(); const t0 = T();
      if (t0.role === "sub") { t0.setDwell(id, min); return; }
      if (!editOnly()) return;
      let r = null;
      return t0.withUndoAsync(() => editNotice(`${nameOf(id)}의 머무는 시간을 ${dur(min)}으로 바꿨습니다.`, r, { nameOf, dayNo, whyOf, ifOut: "이 순서로는 그 날에 넣을 수 없어 날짜에 들지 못한 장소로 갔습니다." }), async () => { r = await T().applyEdit({ kind: "dwell", id, minutes: min }); });
    },
    /** 예약 시각(1판 예약 시각 입력, 메인만): 그 날만 다시 계산한다(T-097, D-094). 빈 값이면 지운다 */
    fixed: (id, v) => {
      close(); if (!editOnly()) return;
      let r = null;
      return T().withUndoAsync(() => editNotice(v ? `${nameOf(id)}의 예약 시각을 ${v}로 정했습니다.` : `${nameOf(id)}의 예약 시각을 지웠습니다.`, r, { nameOf, dayNo, whyOf, ifOut: "그 시각으로는 그 날에 넣을 수 없어 날짜에 들지 못한 장소로 갔습니다." }), async () => { r = await T().applyEdit({ kind: "fixed", id, at: v || null }); });
    },
    /**
     * 떠나는 시각(D-165): 그 날 이동 블록(which: "go" 가는 이동 | "back" 돌아오는 이동·다음 숙박지로 가는 이동)의 떠나는 시각을 정하거나(at: "HH:MM") 자동으로 되돌린다(at이 빈 값).
     * 그 날만 다시 계산하고(controller.applyEdit) 되돌리기 알림을 띄운다. 알림에는 들어온 곳과 빠진 곳을 적는다. 메인 수립자(와 연결 전 기기)만
     */
    legTime: (date, which, at) => {
      close(); if (!editOnly()) return;
      const n = dayNo(date), d = itinDayOf(T().getPlan(), date), what = which === "back" ? (d && d.onward ? "다음 숙박지로 떠나는 시각" : "돌아오는 시각") : "떠나는 시각"; let r = null;
      return T().withUndoAsync(() => editNotice(at ? `${n}일째 ${what}을 ${at}로 정했습니다.` : `${n}일째 ${what}을 자동으로 되돌렸습니다.`, r, { nameOf, dayNo, whyOf }), async () => { r = await T().applyEdit({ kind: "leg", date, which, at: at || null }); });
    },
    /**
     * 하루 안 순서 바꾸기(T-078 9단계: 블록 메뉴의 앞으로/뒤로, 타임라인 안 끌어 놓기). 메인 수립자(와 연결 전 기기)만(1판 S4의 위로·아래로도 메인만이었다).
     * from·to: 그날 장소의 차례(0부터). 그날 일정만 새 차례로 다시 계산하고(controller.reorderDay) 되돌리기 알림을 띄운다
     */
    reorder: (date, from, to) => {
      close(); if (!editOnly()) return;
      const d = itinDayOf(T().getPlan(), date); if (!d) return;
      const ids = dayPlaceIds(d), order = moveItem(ids, from, to);
      if (order === ids) return;
      const id = ids[from], name = nameOf(id);
      // 떠나기 전 구간이 있는 날(D-165): 이동 블록을 건너는 순서 바꾸기는 하지 않고 까닭을 알린다
      if (crossesMove(d, from, to)) { T().setNotice(`${name}: 교통 블록을 건너서는 옮길 수 없습니다. 떠나는 곳의 장소는 떠나기 전에, 도착한 곳의 장소는 도착한 뒤에 놓입니다.`); return; }
      return T().withUndoAsync(`${name}을(를) ${to + 1}번째로 옮겼습니다.`, () => T().reorderDay(date, order));
    },
    /** 블록 메뉴의 앞으로(dir −1)·뒤로(dir +1) */
    step: (date, id, dir) => {
      const d = itinDayOf(T().getPlan(), date); if (!d) { close(); return; }
      const ids = dayPlaceIds(d), i = ids.indexOf(id), j = stepTarget(ids.length, i, dir);
      if (j == null) { close(); return; }
      return actions.reorder(date, i, j);
    },
    /** 잠금(1판 잠금 단추, 메인만): 다시 만들어도 그 날에 둔다 */
    lock: (id) => {
      close(); if (!editOnly()) return;
      const on = !((T().plan.locks || {})[id]);
      T().withUndo(on ? `${nameOf(id)}을(를) 잠갔습니다. 다시 만들어도 이 날에 둡니다.` : `${nameOf(id)}의 잠금을 풀었습니다.`, () => T().toggleLock(id));
    },
  };
  return { menu, setMenu, close, actions, nameOf, dayNo, overFocus };
}

// ── 여행 개요 ──
// 개요의 도시 줄은 앱을 연 뒤 처음 보일 때만 올라오며 나타난다(문서 04 7절: 날짜를 바꾸거나 다시 그릴 때 되풀이하지 않는다)
let overviewIntroShown = false;
/**
 * 일정 모드의 여행 개요(문서 03 2판): 이야기 머리말, 기간·인원·도시 수, 확인 필요 수, 날짜 띠, 도시 줄, 예상 비용, 날짜에 들지 못한 장소.
 * openPlace(n, id): 그 날로 가서 그 장소를 펼친다(확인 필요 칩). side(넓은 화면 3열, T-078 9단계): 날짜 띠는 왼쪽 열, 예상 비용은 오른쪽 열에 있어 여기서 그리지 않는다
 */
export function Overview({ t, runs, rows, cityName, pickDay, openPlace, pui, side = false }) {
  const [intro] = useState(() => !overviewIntroShown);
  useEffect(() => { overviewIntroShown = true; }, []);
  const plan = t.plan, trip = plan.trip, it = plan.itinerary;
  const itDays = (it && it.days) || [];
  const checks = it ? itineraryChecks(it, t.getPlace) : [];
  const first = checks[0], firstDay = first ? t.days.findIndex((d) => d.date === first.date) + 1 : 0;
  const nChecks = new Set(checks.map((c) => c.id)).size;
  const nSoft = it ? itinerarySoft(it) : 0, sum = genSummary(it); // 옅은 줄: 날짜에 들지 못한 곳(누르면 아래 목록을 펼친다), 영업시간 정보가 없는 곳(T-119, D-113)
  const chip = nChecks > 0 && firstDay > 0 && html`<button type="button" class="u2-chk" aria-label=${`확인 필요 ${nChecks}곳. 첫 장소 보기: ${firstDay}일째 ${placeTitle(t.getPlace(first.id))}`} onClick=${() => openPlace(firstDay, first.id)}>
    <span><${Icon} name="alert" size=${15} />확인 필요 ${nChecks}</span></button>`;
  const picksIn = (cityId) => { const c = t.cityById(cityId); return c ? plan.selection.filter((id) => inDest(t.getPlace(id), c)) : []; };
  const pace = paceView(t.stayOrder || trip.cities || [], t.days.length, t.interLeg, cityName); // 바쁜 계획 알림(D-115). 당일치기 여행지는 옮겨 다니는 곳으로 세지 않는다(D-131)
  // 입국·출국 줄(D-159): 여행의 순서에서 공항과 여행지 사이의 이동이 빠지지 않게 목록의 맨 위와 맨 아래에 둔다. 값은 하루 화면의 카드와 같고 누르면 그날로 간다.
  // 일정이 있으면 일정의 그날 값을, 일정을 만들기 전에는 날짜 배분의 값을 쓴다. 시각을 넣지 않았으면 공항을 골랐을 때 걸리는 시간만 적는다(edgeDayOf)
  const edgeRow = (which, delay) => {
    const n = which === "arrival" ? 1 : t.days.length, bd = t.days[n - 1], d = bd ? edgeDayOf(t, it ? itinDayOf(plan, bd.date) : bd, which, bd) : null;
    const v = d && edgeCardView(d, which, cityName, t.edgeCtxOf ? t.edgeCtxOf(d, which) : {});
    if (!v) return null;
    return html`<li key=${which} style=${{ "--d": `${delay.toFixed(2)}s` }}><button type="button" class="u2-crw has-line is-edge" aria-label=${`${v.title}, ${v.when}, 추정, ${n}일차 보기`} onClick=${() => pickDay(n)}>
      <span class="u2-crw-ic"><${Icon} name="plane" size=${22} /></span><span class="u2-crw-nm"><b>${v.title}</b></span><span class="u2-crw-sm">${v.when}</span><span class="u2-crw-nt">${dayRangeText(n, n)}<${Tag} kind="est" /></span></button></li>`;
  };
  return html`<${StoryHead} eyebrow="여행 이야기 차례" title=${periodTitle(trip.start, trip.end)} sub=${tripSubline({ start: trip.start, end: trip.end, people: trip.people, cityCount: (trip.cities || []).length })} aside=${chip || null} />
    ${!side && html`<${DateStrip} runs=${runs} cityName=${cityName} selected=${null} onSelect=${pickDay} flash=${null} />`}
    ${it && html`<${DriftLine} t=${t} pui=${pui} />`}
    ${pace.warn && html`<p class="u2-warnline u2-pace"><${Icon} name="alert" size=${16} /><span>${pace.warn}</span></p>`}
    ${it && sum && (sum.over > 0 || nSoft > 0) && html`<p class="u2-ovnotes">
      ${sum.over > 0 && html`<button type="button" class="u2-ovjump" onClick=${pui.actions.showOverflow}>날짜에 들지 못한 장소 ${sum.over}곳<${Icon} name="chevDown" size=${14} /></button>`}
      ${nSoft > 0 && html`<span class="u2-ovsoft"><${Icon} name="info" size=${14} />영업시간 정보 없음 ${nSoft}곳 · 가기 전에 확인하세요</span>`}
    </p>`}
    ${it && html`<${EdgeNote} t=${t} pui=${pui} i=${null} />`}
    <ul class=${"u2-cities" + (intro ? " is-intro" : "")} aria-label="도시 차례">
      ${edgeRow("arrival", 0.14)}
      ${rows.map((r, i) => { const c = t.cityById(r.cityId), loc = localName(c), range = dayRangeText(r.first, r.last), nt = !r.count ? "날짜 없음" : r.base ? `${cityName(r.base)}에서 당일치기` : r.onward ? onwardLabel(cityName(r.onward)) : nightsText(r.nights); // 당일치기 여행지(D-131), 들렀다 가는 곳(D-163)
        // 둘째 줄: 데이터에 날 제목이 없으므로 그 도시 날들의 대표 장소 이름을 잇는다(일정이 없으면 그 도시에서 고른 장소)
        const line = cityLine(r.cityId, itDays, t.getPlace, { n: 3, fallbackIds: it ? [] : picksIn(r.cityId) });
        const inner = html`<${CityArt} cityId=${r.cityId} size=${30} /><span class="u2-crw-nm"><b>${cityName(r.cityId)}</b>${loc && html`<span class="u2-loc">${loc}</span>`}</span>${line && html`<span class="u2-crw-sm">${line}</span>`}<span class="u2-crw-nt">${range}<b>${nt}</b></span>`;
        return html`<li key=${r.cityId} style=${{ "--d": `${(0.2 + i * 0.06).toFixed(2)}s` }}>${r.count
          ? html`<button type="button" class=${"u2-crw" + (line ? " has-line" : "")} aria-label=${`${cityName(r.cityId)} ${range} ${nt}${line ? `, ${line}` : ""}, ${r.first}일차 보기`} onClick=${() => pickDay(r.first)}>${inner}</button>`
          : html`<div class=${"u2-crw" + (line ? " has-line" : "")}>${inner}</div>`}</li>`; })}
      ${edgeRow("departure", 0.2 + rows.length * 0.06)}
    </ul>
    ${it ? html`${!side && html`<${CostLine} t=${t} />`}<${OverflowRow} t=${t} pui=${pui} />` : html`<${NoPlanNote} t=${t} />`}`;
}

/** 일정이 아직 없을 때의 안내(1판 S5의 빈 화면 문구를 2판 흐름으로) */
function NoPlanNote({ t }) {
  const n = t.plan.selection.length;
  return html`<p class="u2-note u2-noplan">${t.canEdit
    ? n ? `고른 장소 ${n}곳으로 날짜별 일정을 만듭니다. 아래 "일정 만들기"를 누르세요.` : "아직 고른 장소가 없습니다. 장소 모드에서 가 볼 곳을 고르면 일정을 만들 수 있습니다."
    : "메인 수립자가 일정을 만들어 저장하면 여기에 보입니다."}</p>`;
}

/**
 * 일정을 만든 뒤 고른 장소가 달라졌다는 줄(1판 S5 driftbar). 수립자에게는 "일정 다시 만들기".
 * T-078 6단계: 박 수·여행지 순서·기간이 바뀌어 날짜별 여행지가 달라졌을 때도 보인다(controller.dayDrift. 1판 driftbar는 고른 장소만 봤다)
 * T-078 10단계(D-078 E11): 숙박 구역(그 도시 날들의 출발점)만 바꿨을 때도 보인다(controller.zoneDrift)
 */
function DriftLine({ t, pui }) {
  const d = t.drift, ds = driftState(t);
  if (!ds.any) return null;
  return html`<div class="u2-drift" role="status"><span class="u2-drift-dot" aria-hidden="true"></span>
    <p>일정을 만든 뒤 ${ds.subject} 바뀌었습니다${d.missing.length ? ` · 새로 고른 ${d.missing.length}곳이 일정에 없음` : ""}${d.removed.length ? ` · 뺀 ${d.removed.length}곳이 일정에 남음` : ""}.</p>
    ${t.canEdit ? html`<button type="button" class="u2-btn is-quiet is-sm" disabled=${t.genBusy} onClick=${pui.actions.regenDrift}>${t.genBusy ? "만드는 중…" : "일정 다시 만들기"}</button>` : html`<p class="u2-small-note">메인 수립자가 다시 만들면 반영됩니다.</p>`}</div>`;
}

/**
 * 예상 비용 한 줄(문서 04 5절): "예상 비용 €1,700~2,520 추정"을 누르면 그 자리에서 항목별 범위 막대로 펼친다.
 * 계산은 1판 비용 패널과 같은 E6(controller.estimate). 근거 문구는 1판 cost_panel.js에서 복사(T-078)해 2판 문구로 다듬었다(데이터 건수 같은 통계는 뺐다)
 */
function CostLine({ t, card = false }) {
  const [open0, setOpen] = useState(false);
  const open = card || open0; // 넓은 화면 3열의 오른쪽 열(card)은 늘 펼쳐 둔다(시안 B1 데스크톱의 비용 카드)
  const cost = t.estimate(), sum = costSummary(cost);
  if (!sum) return null;
  const rows = costRows(cost);
  const anyPending = rows.some((r) => r.missing && r.reason === "요금표 입력 전");
  return html`<div class=${"u2-costwrap" + (card ? " is-card" : "")}>
    ${card ? html`<h2 class="u2-cost u2-cost-hd"><${Icon} name="cost" size=${18} /><span class="u2-cost-k">예상 비용</span><b>${sum.text}</b><${Tag} kind="est" /></h2><p class="u2-cost-w">${sum.parts.join("·")} 합계</p>`
    : html`<button type="button" class="u2-cost" aria-expanded=${open ? "true" : "false"} aria-controls="u2-cost-ex" onClick=${() => setOpen(!open)}>
      <span class="u2-cost-k">예상 비용</span><b>${sum.text}</b><${Tag} kind="est" /><span class="u2-cost-w">${sum.parts.join("·")}</span><${Icon} name="chevDown" cls="u2-cost-chev" size=${18} />
    </button>`}
    ${open && html`<div class="u2-cost-ex" id="u2-cost-ex">
      <p class="u2-cost-by">${cost.people}명 · ${TIER_NAME[cost.tier] || cost.tier} 기준</p>
      <div class="u2-crows">${rows.map((r, i) => html`<div class=${"u2-crow" + (r.missing ? " is-missing" : "")} key=${r.key}>
        <span class="u2-crow-k">${r.label}</span>
        <span class="u2-crow-rg" aria-hidden="true">${!r.missing && html`<i style=${{ left: (r.from * 100).toFixed(1) + "%", width: Math.max(1.5, r.width * 100).toFixed(1) + "%", animationDelay: (i * 0.06).toFixed(2) + "s" }}></i>`}</span>
        <span class="u2-crow-v">${r.missing ? html`<small>${r.reason}</small>` : r.text}</span></div>`)}</div>
      <p class="u2-cost-note">근거: 숙박비는 도시별 숙소 가격 분포(Wikivoyage)에 예산 수준·박 수·객실 수(2인 1실)를 곱한 범위, 식비는 도시 식당 가격 분포에 끼니 수와 인원을 곱한 범위, 입장료는 장소에 적힌 값(없으면 전국 분포), 교통비는 1회권 요금과 택시 요금표로 낸 값입니다. 모두 참고값이며 실제와 다를 수 있습니다.</p>
      ${(anyPending || cost.notes.length > 0) && html`<p class="u2-cost-note">${anyPending ? "요금표 입력 전인 항목은 합계에 넣지 않았습니다." : ""}${cost.notes.length ? ` ${cost.notes.join(" · ")}.` : ""}</p>`}
    </div>`}
  </div>`;
}

/** 넓은 화면 3열 오른쪽 열의 예상 비용 카드(T-078 9단계, 문서 04 4절 "오른쪽 장소 설명과 비용"). 일정이 없으면 그리지 않는다 */
export function CostCard({ t }) {
  if (!t.plan.itinerary || !costSummary(t.estimate())) return null;
  return html`<section class="u2-card u2-rcost" aria-label="예상 비용"><${CostLine} t=${t} card=${true} /></section>`;
}

let overSeen = 0; // 따른 마지막 신호(usePlanUi의 overFocus). 개요를 다시 열 때 지난 신호로 또 펼치지 않게 한다
/** 날짜에 들지 못한 장소(초과분, 1판 S5의 초과분 서랍). 있을 때만. 누르면 펼쳐 장소 목록과 "날짜로 옮기기" */
function OverflowRow({ t, pui }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  // 빈 날의 안내나 개요 머리의 칩에서 왔으면 펼치고 보이는 자리로 올린다(T-119). 같은 신호는 한 번만 따른다
  useEffect(() => {
    if (!pui.overFocus || pui.overFocus === overSeen) return; overSeen = pui.overFocus; setOpen(true);
    const tm = setTimeout(() => { const el = ref.current; if (el && el.scrollIntoView) el.scrollIntoView({ block: "start", behavior: prefersReducedMotion() ? "auto" : "smooth" }); }, 120);
    return () => clearTimeout(tm);
  }, [pui.overFocus]);
  const list = ((t.plan.itinerary && t.plan.itinerary.overflow) || []).filter((o) => o && o.id);
  if (!list.length) return null;
  const canMove = t.canEdit || t.role === "sub";
  return html`<div class="u2-overwrap" ref=${ref}>
    <button type="button" class="u2-over" aria-expanded=${open ? "true" : "false"} aria-controls="u2-over-ex" onClick=${() => setOpen(!open)}>
      <span>날짜에 들지 못한 장소</span><b>${list.length}곳</b><${Icon} name="chevDown" cls="u2-cost-chev" size=${18} /></button>
    ${open && html`<ul class="u2-over-list" id="u2-over-ex">${list.map((o) => { const p = t.getPlace(o.id), loc = placeLocal(p);
      return html`<li key=${o.id}><span class="u2-over-nm"><b>${placeTitle(p) || o.id}</b>${loc && html`<span class="u2-loc">${loc}</span>`}<small>${reasonKo(o.reason, p)}</small></span>
        ${canMove && html`<button type="button" class="u2-btn is-quiet is-sm" aria-haspopup="dialog" aria-label=${`${placeTitle(p) || o.id} 날짜로 옮기기`} disabled=${t.genBusy} onClick=${() => pui.setMenu({ kind: "move", id: o.id })}>날짜로 옮기기</button>`}</li>`; })}
      ${t.role === "sub" && html`<li class="u2-over-note">서브 수립자: 날짜를 고르면 제안으로 보내집니다.</li>`}</ul>`}
  </div>`;
}

// ── 하루 ──
/**
 * 장소가 없는 날의 안내(T-119): 전에는 "이 날에 넣은 장소가 없습니다."뿐이었다. 날짜에 들지 못한 장소가 있으면 개요의 그 목록으로,
 * 수립자에게는 그 여행지의 장소 고르기로 가는 단추를 둔다
 */
function EmptyDayNote({ t, pui, cityId, cityName }) {
  const over = ((t.plan.itinerary && t.plan.itinerary.overflow) || []).filter((o) => o && o.id).length;
  return html`<div class="u2-note u2-emptyday">
    <p>이 날에 넣은 장소가 없습니다.${over ? ` 날짜에 들지 못한 장소가 ${over}곳 있습니다. 개요에서 이 날로 옮겨 볼 수 있습니다.` : t.canEdit ? " 장소를 더 고르고 일정을 다시 만들면 채워집니다." : ""}</p>
    ${(over > 0 || t.canEdit) && html`<div class="u2-emptyday-btns">
      ${over > 0 && html`<button type="button" class="u2-btn is-quiet is-sm" onClick=${pui.actions.showOverflow}>들지 못한 장소 보기</button>`}
      ${t.canEdit && cityId && html`<button type="button" class="u2-btn is-quiet is-sm" onClick=${() => pui.actions.toPlaces(cityId)}>${cityName(cityId)}의 장소 고르기</button>`}
    </div>`}
  </div>`;
}

/**
 * 일정 모드의 하루(문서 03 2판): 머리말 "N일째 이야기", 그날 제목(데이터에 없으므로 대표 장소 이름 1~2개), 날짜·도시, 시각 범위·장소 수·도보 합계(추정),
 * 날짜 머리 메뉴, 날짜 띠, 도시 사이 이동 카드, 시간 비례 타임라인. place: 펼친 장소 ID, onToggle(id): 블록을 누를 때,
 * onShow(id): 펼친 설명 안에서 다른 장소를 펼칠 때(대안 장소, 돌아가기), openPlace(n, id): 다른 날로 가서 그 장소를 펼친다.
 * side(넓은 화면 3열, T-078 9단계): 날짜 띠는 왼쪽 열, 펼친 장소 설명은 오른쪽 열(PlanSide)에 있어 여기서는 블록만 고른 모양으로 보인다
 */
export function DayView({ t, n, runs, cityName, pickDay, flash, place, onToggle, onShow, openPlace, pui, side = false }) {
  const bd = t.days[n - 1], date = bd.date;
  const it = itinDayOf(t.plan, date);
  // 펼칠 자리(T-078 4단계): 펼친 장소가 그날 블록에 있으면 그 블록 아래. 없으면(대안 장소를 눌렀을 때) 직전에 펼쳐 둔 블록 아래에서 바꿔 보이고,
  // 그런 블록도 없으면(주소로 바로 열었을 때) 타임라인 위에 따로 펼친다
  const ids = it ? dayPlaceIds(it) : [];
  const anchorRef = useRef({ n: null, id: null });
  let anchor = null;
  if (place && ids.includes(place)) anchor = place;
  else if (place && anchorRef.current.n === n && ids.includes(anchorRef.current.id)) anchor = anchorRef.current.id;
  anchorRef.current = { n, id: anchor };
  const loose = place && !anchor ? place : null;
  const title = it ? dayTitle(it, t.getPlace) : "";
  const cityId = (it && it.cityId) || bd.cityId;
  const st = it && it.items.length ? dayStats(it) : null;
  const menuOk = t.canEdit && !!t.plan.itinerary;
  const more = menuOk && html`<button type="button" class="u2-hd-more" aria-haspopup="dialog" aria-label=${`${n}일째 메뉴: 이 날 다시 만들기, 전체 다시 만들기`} disabled=${t.genBusy} onClick=${() => pui.setMenu({ kind: "day", date })}><${Icon} name="more" size=${22} /></button>`;
  const stats = st && html`<span class="u2-stats"><${Icon} name="clock" size=${15} /><span>${hhmmSpan(st.start, st.end)}</span><span>· 장소 ${st.places}곳</span>${st.walkM > 0 && html`<span>· 도보 ${dist(st.walkM)} ${dur(st.walkMin)}</span>`}<span>· 이동 ${dur(st.travelMin)}</span><${Tag} kind="est" />${st.warn && html`<${Tag} kind="check">이동이 하루의 40%를 넘음</${Tag}>`}</span>`;
  // 펼친 블록이 시트 안에 보이게(확인 필요 칩·지도 핀으로 왔을 때). 시트가 목록 위치를 되돌린 뒤에 움직인다
  useEffect(() => {
    if (!place) return;
    const tm = setTimeout(() => {
      const el = typeof document !== "undefined" && ([...document.querySelectorAll(".ui2 [data-block]")].find((e) => e.getAttribute("data-block") === (anchor || place)) || document.querySelector(".ui2 .u2-ex.is-loose")); if (!el) return;
      const sc = el.closest(".u2-scroll"); if (!sc) return;
      // 설명은 블록 아래로 길게 펼쳐지므로(펼치는 중에는 높이를 아직 모른다) 블록이 시트 위쪽 1/3 밖에 있으면 블록 머리를 시트 위로 올린다
      const r = el.getBoundingClientRect(), sr = sc.getBoundingClientRect();
      // 넓은 화면 3열(side)은 설명이 오른쪽 열에 있어 블록이 보이기만 하면 된다(T-078 9단계)
      const to = side ? (r.top < sr.top + 8 ? sc.scrollTop + r.top - sr.top - 12 : r.bottom > sr.bottom - 8 ? sc.scrollTop + Math.min(r.top - sr.top - 12, r.bottom - sr.bottom + 12) : null)
        : r.top < sr.top + 8 || r.top > sr.top + sr.height / 3 ? sc.scrollTop + r.top - sr.top - 12 : null;
      if (to != null) sc.scrollTo({ top: Math.max(0, to), behavior: prefersReducedMotion() ? "auto" : "smooth" });
    }, 140);
    return () => clearTimeout(tm);
  }, [place, n]);
  const holiday = holidayOn(date); // 전국 공휴일이면 머리 아래에 알린다(표시만, 일정 계산에는 쓰지 않는다. D-114)
  const longMove = it && it.items.length ? longTravelText(longTravel(it), (id) => { const p = t.getPlace(id); return p ? placeTitle(p) : ""; }) : ""; // 이동이 긴 날(표시만. D-127)
  const trip1 = dayTripView(it || bd, cityName); // 당일치기 날(D-131): 어디에 묵으면서 다녀오는지, 머물 시간이 짧으면 알림
  const clash = edgeClashView(it, cityName); // 마지막 날: 옮겨 와서는 공항으로 제때 떠날 수 없으면 알린다(D-153)
  const legLim = it && t.canEdit ? legLimits(it, { end: dayEndMin(bd, t.plan.trip) }) : { go: null, back: null }; // 떠나는 시각을 옮길 수 있는 이동 블록(D-165)
  const legMenu = (w) => (legLim[w] ? () => pui.setMenu({ kind: "leg", date, which: w }) : null);
  const dayIn = edgeDayOf(t, it, "arrival", bd), dayOut = edgeDayOf(t, it, "departure", bd); // 입국·출국 카드에 쓸 그날 값. 시각을 넣지 않았으면 걸리는 시간만 든 값(D-159)
  return html`<${StoryHead} eyebrow=${`${n}일째 이야기`} title=${title || cityName(cityId)} small=${title ? `${longDate(date)} · ${cityName(cityId)}` : longDate(date)} sub=${stats || null} aside=${more || null} />
    ${it && html`<${EdgeNote} t=${t} pui=${pui} i=${n - 1} />`}
    ${holiday && html`<p class="u2-small-note u2-holiday"><${Icon} name="calendar" size=${14} />전국 공휴일(${holiday}) · 문을 닫거나 운영 시간이 다른 곳이 있을 수 있습니다.</p>`}
    ${longMove && html`<p class="u2-small-note u2-holiday u2-longmove"><${Icon} name="clock" size=${14} />${longMove}</p>`}
    ${trip1 && html`<p class="u2-small-note u2-holiday u2-daytrip"><${Icon} name="route" size=${14} />${trip1.line}</p>`}
    ${trip1 && trip1.short && html`<p class="u2-warnline u2-daytrip-short"><${Icon} name="alert" size=${16} /><span>${trip1.short}</span></p>`}
    ${clash && html`<p class="u2-warnline u2-edge-clash"><${Icon} name="alert" size=${16} /><span>${clash.text}</span></p>`}
    ${!side && html`<${DateStrip} runs=${runs} cityName=${cityName} selected=${n} onSelect=${pickDay} flash=${flash} />`}
    ${t.plan.itinerary && html`<${DriftLine} t=${t} pui=${pui} />`}
    ${t.genBusy && html`<p class="u2-busy" role="status">일정을 만드는 중…</p>`}
    ${dayIn && html`<${EdgeCard} t=${t} it=${dayIn} which="arrival" />`}
    ${it && it.intercity && html`<${IntercityCard} t=${t} ic=${it.intercity} mv=${moveView(it, (id) => cityNameOf(t, id))} onTime=${legMenu("go")} />`}
    ${dayOut && html`<${EdgeCard} t=${t} it=${dayOut} which="departure" />`}
    ${!side && html`<${Fold} open=${!!loose} cls="u2-ex is-loose"><${LooseCard} t=${t} id=${loose} n=${n} onShow=${onShow} onClose=${() => onToggle(loose)} openPlace=${openPlace} /></${Fold}>`}
    ${!t.plan.itinerary ? html`<${NoPlanNote} t=${t} />`
      : !it ? html`<p class="u2-note">이 날의 일정이 없습니다. 기간이나 박 수가 바뀌었으면 일정을 다시 만드세요.</p>`
      : !it.items.length ? html`<${EmptyDayNote} t=${t} pui=${pui} cityId=${cityId} cityName=${cityName} />` // 장소가 없는 첫날·마지막 날의 입국·출국은 위의 카드가 알린다(D-156. 전에는 여기에 한 줄을 뒀다)
      : html`<${Timeline} key=${date} t=${t} n=${n} it=${it} bd=${bd} open=${anchor} shown=${place} onToggle=${onToggle} onShow=${onShow} pui=${pui} inline=${!side} />`}
    ${it && it.intercityBack && html`<${IntercityCard} t=${t} ic=${it.intercityBack} mv=${moveView(it, (id) => cityNameOf(t, id), { back: true })} back=${true} onward=${!!it.onward} onTime=${legMenu("back")} />`}
    ${(legLim.go || legLim.back) && html`<p class="u2-small-note u2-rolenote u2-legnote">교통 블록을 누르면 떠나는 시각을 바꿀 수 있습니다. 누른 채 위아래로 움직여도 됩니다.</p>`}
    ${it && it.items.length > 1 && t.canEdit && html`<p class="u2-small-note u2-rolenote">블록을 누른 채 움직이면 순서를 바꾸거나 날짜 띠의 다른 날로 옮길 수 있습니다. 블록 메뉴의 앞으로·뒤로, 다른 날로 옮기기도 같습니다.</p>`}
    ${it && it.items.length > 0 && t.role === "sub" && html`<p class="u2-small-note u2-rolenote">서브 수립자: 블록 메뉴에서 머무는 시간·날짜·빼기를 바꾸거나 블록을 날짜 띠로 끌면 제안으로 보내집니다.</p>`}
    ${it && it.items.length > 0 && t.role === "viewer" && html`<p class="u2-small-note u2-rolenote">열람만 할 수 있습니다.</p>`}`;
}

/** 도착·출발 시각을 넣지 않아 온종일로 잡은 날의 안내와 "시각 넣기"(D-116). i: 그날의 번호(0부터), 개요는 null */
function EdgeNote({ t, pui, i }) {
  const text = edgeNote(t.plan.trip, t.days.length, i);
  if (!text) return null;
  return html`<p class="u2-small-note u2-edgenote"><span>${text}</span>${t.canEdit && html`<button type="button" class="u2-btn is-quiet is-sm" onClick=${pui.actions.editTimes}>시각 넣기</button>`}</p>`;
}

/**
 * 도시 사이 이동 카드(문서 03 2판, 문서 04 5절 이동 막대). 1판 S5의 도시 간 카드에서 복사(T-078): 수단 선택지, 하루 운행 수, 계산/추정,
 * 기차 값의 뜻(TRAIN_NOTE), 추정 안내, 구글맵 실제 시간표 링크(도시 이름 링크, D-058·D-060).
 * 비행기는 이용 공항 두 곳을 적는다(최적안은 이름과 코드 한 줄, 대안은 코드만. E3 4절 6항, D-097)
 */
function IntercityCard({ t, ic, mv = null, back = false, onward = false, onTime = null }) {
  const v = intercityView(ic, t.cityById);
  if (!v) return null;
  const b = v.best;
  // 안내 글: 떠나는 시각을 직접 정한 날과 떠나기 전에 들르는 곳이 있는 날은 글이 다르다(D-165). onTime: 떠나는 시각 메뉴를 연다(메인 수립자, 옮길 자리가 있는 날)
  const note = back ? (mv && mv.set ? backSetNote(onward) : onward ? ONWARD_NOTE : BACK_NOTE) : mv && mv.lead ? moveLeadNote(mv.set) : mv && mv.set ? MOVE_NOTE_SET : MOVE_NOTE;
  return html`<section class=${"u2-xc" + (back ? " is-back" : "")} aria-label=${`${back ? (onward ? "다음 숙박지로 가는 이동" : "돌아오는 이동") : "도시 사이 이동"}: ${cityNameOf(t, v.from)}에서 ${cityNameOf(t, v.to)}`}>
    <p class="u2-xc-hd"><${Icon} name=${MODE_ICON[b.mode] || "route"} size=${20} /><b>${cityNameOf(t, v.from)} → ${cityNameOf(t, v.to)}</b></p>
    <p class="u2-xc-best"><b>${b.label} ${b.time}</b>${b.dist && html`<span> · ${b.dist}</span>`}${b.perDay && html`<span> · ${b.perDay}</span>`}<${Tag} kind=${b.tag === "계산" ? "calc" : "est"} /></p>
    ${b.via && html`<p class="u2-xc-via"><span class="u2-xc-k">공항</span><span>${b.via}${b.far && html`<span class="u2-xc-far">· ${b.far}</span>`}</span></p>`}
    ${v.alts.length > 0 && html`<ul class="u2-xc-alts" aria-label="대안">${v.alts.map((a) => html`<li><span class="u2-xc-k">대안</span><${Icon} name=${MODE_ICON[a.mode] || "route"} size=${15} /><span>${a.label} ${a.time}${a.dist ? ` · ${a.dist}` : ""}${a.perDay ? ` · ${a.perDay}` : ""}${a.viaShort ? ` · ${a.viaShort}` : ""}</span><${Tag} kind=${a.tag === "계산" ? "calc" : "est"} /></li>`)}</ul>`}
    ${mv && html`<p class="u2-xc-when"><b>${mv.depart} 출발 → ${mv.arrive}쯤 도착</b><span>${mv.parts}</span>${mv.set && html`<span class="u2-mv-set">직접 정함</span>`}<${Tag} kind=${mv.tag === "계산" ? "calc" : "est"} /></p>
      <p class="u2-xc-note">${note}</p>
      ${onTime && html`<p class="u2-xc-act"><button type="button" class="u2-btn is-quiet is-sm" aria-haspopup="dialog" disabled=${t.genBusy} onClick=${onTime}>${back && !onward ? "돌아오는 시각 바꾸기" : "떠나는 시각 바꾸기"}</button></p>`}`}
    ${v.hasTrain && html`<p class="u2-xc-note">${TRAIN_NOTE}</p>`}
    ${v.notes.map((n) => html`<p class="u2-xc-note" key=${n}>${n}</p>`)}
    <p class="u2-xc-note is-strong">${v.hasEstimate ? ESTIMATE_NOTE : TIMETABLE_NOTE}</p>
    ${v.link && html`<a class="u2-xc-link" href=${v.link} target="_blank" rel="noopener">${TIMETABLE_LINK_LABEL}</a>`}
  </section>`;
}

/**
 * 입국·출국 카드와 전체 일정의 입국·출국 줄에 쓸 그날 값(D-156, D-159). src: 일정의 그날(전체 일정에서 일정을 만들기 전이면 날짜 배분의 그날), bd: 날짜 배분의 그날(지금 설정으로 센 값).
 * 그날에 입국·출국 값이 있으면 그날을 그대로 돌려준다. 없으면 차례로:
 * 일정을 만든 뒤에 시각을 넣었으면(날짜 배분의 그날에는 값이 있고 여행지가 같다) 그 값에 stale을 붙여 얹은 그날,
 * 그쪽 시각을 넣지 않은 첫날·마지막 날이면 공항을 골랐을 때 걸리는 시간만 든 값(t.edgeRoughOf)을 얹은 그날. 해당이 없으면 null
 */
function edgeDayOf(t, src, which, bd = null) {
  if (!src) return null;
  if (src[which]) return src;
  const same = bd && bd !== src && bd[which] && bd.date === src.date && bd.cityId === src.cityId && (bd.base || null) === (src.base || null);
  const x = same ? { ...bd[which], stale: true } : t.edgeRoughOf ? t.edgeRoughOf(which, src) : null;
  return x ? { date: src.date, cityId: src.cityId, ...(src.base ? { base: src.base } : {}), [which]: x } : null;
}

/**
 * 입국·출국 카드(문서 03, D-156): 첫날에는 공항에서 여행지까지, 마지막 날에는 여행지에서 공항까지 어떻게 가는지 적는다.
 * 시간은 타임라인의 입국·출국 블록과 같은 어림값이다. 무엇을 기준으로 한 시간인지와 택시 요금 어림(요금표가 있는 도시)을 적고, 실제 경로와 시간표는 구글맵 링크로 연다(누를 때만)
 */
function EdgeCard({ t, it, which }) {
  const v = edgeCardView(it, which, (id) => cityNameOf(t, id), t.edgeCtxOf ? t.edgeCtxOf(it, which) : {});
  if (!v) return null;
  return html`<section class="u2-xc u2-xc-edge" aria-label=${v.title}>
    <p class="u2-xc-hd"><${Icon} name="plane" size=${20} /><b>${v.title}</b></p>
    <p class="u2-xc-when"><b>${v.when}</b><span>${v.parts}</span><${Tag} kind="est" /></p>
    ${v.note && html`<p class="u2-xc-note is-strong">${v.note}</p>`}
    ${v.how && html`<p class="u2-xc-note">${v.how}</p>`}
    ${v.fare && html`<p class="u2-xc-note">${v.fare}</p>`}
    ${v.link && html`<a class="u2-xc-link" href=${v.link} target="_blank" rel="noopener noreferrer">${v.label}</a>`}
  </section>`;
}

// 하루 타임라인의 등장 움직임(문서 04 7절): 앱을 연 뒤 처음 그릴 때만 블록이 위에서 아래로 자라고, 날짜를 바꾸면 옆에서 밀려 들어온다.
// 같은 날을 다시 그릴 때(일정 다시 만들기 등)는 움직이지 않는다
let timelineIntroShown = false, lastTimelineDay = null;
const ANIM_MS = 1600; // 가장 긴 등장 움직임이 끝나는 시각(블록 자라기 0.55초 + 차례 지연 최대 0.66초) 뒤

/** 블록에 붙는 표시(1판 S5의 칩): 끼니가 된 식당(점심 식사·저녁 식사, D-100), 잠금, 예약 시각, 예약 필요·권장. item: 그 블록의 일정 항목 */
function metaBits(plan, id, item = null) {
  const out = [];
  if (mealMark(item)) out.push({ icon: "restaurant", text: mealMark(item) });
  if ((plan.locks || {})[id]) out.push({ icon: "lock", text: "잠금" });
  if ((plan.fixed || {})[id]) out.push({ icon: "clock", text: `예약 ${plan.fixed[id]}` });
  const r = (plan.reservations || {})[id];
  if (r && r !== "none" && RESERVE_KO[r]) out.push({ icon: "activity", text: RESERVE_KO[r] });
  return out;
}

// ── 누르기·끌기(T-078 9단계) ──
const LIFT_MS = 520; // 가만히 누르는 시간: 마우스는 블록 메뉴, 손가락은 블록을 들어 올린다(3단계의 길게 누르기와 같은 값)
const DRAG_SLOP = 6; // 이만큼(px) 움직이면 끌기를 시작한다. 추정: 누르기와 끌기를 가르는 작은 값. 기기에서 확인 필요
const SCROLL_SLOP = 8; // 들기 전에 이만큼 움직이면 목록을 미는 것으로 본다(3단계 길게 누르기와 같다)
const EDGE_PX = 48; // 끄는 동안 시트 위·아래 끝에서 이 안이면 저절로 민다. 추정

/**
 * 블록 누르기(3단계 useLongPress에 끌기를 더했다). 마우스·펜: 누르고 바로 움직이면 끌기(onDrag), 가만히 0.5초면 메뉴(onMenu), 오른쪽 누르기도 메뉴.
 * 손가락: 0.5초 가만히 누르면 블록이 들리고(is-lift) 그대로 떼면 메뉴, 움직이면 끌기. 들기 전에 움직이면 목록을 미는 것이라 아무것도 하지 않는다.
 * onDrag가 없으면(공유자) 3단계처럼 길게 누르기는 바로 메뉴다
 */
function useBlockPress(onMenu, onDrag) {
  const s = useRef({ timer: 0, x: 0, y: 0, type: "mouse", fired: false, lifted: false, id: null, el: null });
  const clear = () => { clearTimeout(s.current.timer); s.current.timer = 0; };
  const unlift = () => { const c = s.current; if (c.lifted && c.el) c.el.classList.remove("is-lift"); c.lifted = false; };
  const menu = () => { s.current.fired = true; if (onMenu) onMenu(); };
  const drag = (e) => { const c = s.current; clear(); unlift(); c.fired = true; c.id = null; onDrag(e, c.el); };
  return {
    onPointerDown: (e) => {
      if (e.button != null && e.button !== 0) return;
      const c = s.current; clear(); unlift();
      Object.assign(c, { fired: false, x: e.clientX, y: e.clientY, type: e.pointerType || "mouse", id: e.pointerId, el: e.currentTarget.closest(".u2-tb, .u2-mv") }); // 장소 블록이나 이동 블록(D-165)
      // 마우스는 누른 채 블록 밖으로 빨리 움직여도 움직임을 받게 붙잡는다(손가락은 브라우저가 이미 붙잡는다)
      if (onDrag && c.type !== "touch") { try { e.currentTarget.setPointerCapture(e.pointerId); } catch {} }
      c.timer = setTimeout(() => {
        c.timer = 0;
        if (c.type === "mouse" || !onDrag) { menu(); return; }
        c.lifted = true; if (c.el) c.el.classList.add("is-lift"); // 손가락: 떼면 메뉴, 움직이면 끌기
      }, LIFT_MS);
    },
    onPointerMove: (e) => {
      const c = s.current; if (c.id == null || e.pointerId !== c.id) return;
      const d = Math.hypot(e.clientX - c.x, e.clientY - c.y);
      if (onDrag && d > DRAG_SLOP && (c.lifted || (c.timer && c.type !== "touch" && e.buttons & 1))) { drag(e); return; }
      if (c.timer && d > SCROLL_SLOP) clear(); // 목록을 미는 중
    },
    onPointerUp: () => {
      const c = s.current; clear();
      if (c.lifted) { const tl = c.el && c.el.closest(".u2-tl"); if (tl) tl.dataset.noclick = "1"; unlift(); menu(); } // 손을 뗀 뒤 브라우저가 보내는 누름(click)이 막 연 메뉴의 덮개를 누르지 않게(useTimelineDrag의 touchend)
      c.id = null;
    },
    onPointerCancel: () => { clear(); unlift(); s.current.id = null; },
    // 손가락의 길게 누르기도 오른쪽 누르기(contextmenu)를 부른다(안드로이드). 손가락이면 위의 들기가 맡는다
    onContextMenu: (e) => { e.preventDefault(); if (s.current.type !== "mouse") return; clear(); menu(); },
    consumed: () => { const f = s.current.fired; s.current.fired = false; return f; },
  };
}

/**
 * 타임라인의 끌어 놓기(T-078 9단계). 블록을 끄는 동안 손가락을 따라가는 작은 이름표(.u2-dragghost)를 띄우고, 놓을 자리에 가로 선(타임라인 안: 순서 바꾸기)이나
 * 날짜 칩 강조(날짜 띠: 다른 날로)를 보인다. 시트 위·아래 끝에 가면 시트를 저절로 민다(날짜 띠가 위로 밀려 있어도 닿게). 놓으면 ordermodel.dropAction에 따라 onDrop.
 * 동작 줄이기(문서 04 7절): 이름표와 선은 움직임 없이 바로 그 자리에 놓인다(CSS의 전환을 끈다)
 */
function useTimelineDrag({ tl, ids, n, canReorder, canMove, nameOf, onDrop }) {
  const st = useRef(null);
  const [view, setView] = useState(null); // {id, from, to, over, lineY}
  const live = useRef({ ids, n, canReorder, canMove, onDrop }); live.current = { ids, n, canReorder, canMove, onDrop };
  const end = (commit) => {
    const d = st.current; if (!d) return;
    st.current = null;
    cancelAnimationFrame(d.raf);
    removeEventListener("pointermove", d.onMove); removeEventListener("pointerup", d.onUp); removeEventListener("pointercancel", d.onCancel); removeEventListener("keydown", d.onKey, true);
    d.ghost.remove(); if (d.el) d.el.classList.remove("is-dragging"); if (d.ui) d.ui.classList.remove("is-dnd");
    if (d.chip) d.chip.classList.remove("is-drop");
    setView(null);
    const L = live.current;
    const act = commit ? dropAction({ from: d.from, to: d.to, overDay: d.over, curDay: L.n, canReorder: L.canReorder, canMove: L.canMove }) : null;
    if (act && L.onDrop) L.onDrop(act, d.id);
  };
  const update = () => {
    const d = st.current, root = tl.current; if (!d || !root) return;
    // 이름표 자리: 마우스는 포인터 오른쪽 아래, 손가락은 손가락에 가리지 않게 위쪽
    const gy = d.touch ? d.y - d.rootY - d.ghost.offsetHeight - 24 : d.y - d.rootY + 12;
    d.ghost.style.transform = `translate(${Math.round(Math.max(4, d.x - d.rootX + (d.touch ? -40 : 12)))}px,${Math.round(gy)}px)`;
    // 손가락 아래의 날짜 칩(날짜 띠로 끌기)
    const under = document.elementFromPoint(d.x, d.y), chip = under && under.closest ? under.closest(".u2-chip[data-n]") : null;
    if (chip !== d.chip) { if (d.chip) d.chip.classList.remove("is-drop"); d.chip = chip; if (chip && Number(chip.dataset.n) !== live.current.n && live.current.canMove) chip.classList.add("is-drop"); }
    d.over = chip ? Number(chip.dataset.n) : null;
    // 타임라인 안의 자리: 블록 가운데와 비교(ordermodel.dropIndex). 손가락이 타임라인 밖이면 자리 없음
    const segs = [...root.querySelectorAll(".u2-sg-place")];
    const tr = root.getBoundingClientRect(), inside = d.x >= tr.left - 24 && d.x <= tr.right + 24 && d.y >= tr.top - 24 && d.y <= tr.bottom + 24;
    d.to = !d.over && inside && live.current.canReorder ? dropIndex(segs.map((e) => { const r = e.getBoundingClientRect(); return r.top + r.height / 2; }), d.from, d.y) : null;
    let lineY = null;
    if (d.to != null && d.to !== d.from) {
      const others = segs.filter((_, i) => i !== d.from);
      const ref = others[d.to] || null, last = others[others.length - 1];
      lineY = ref ? ref.offsetTop - 3 : last ? last.offsetTop + last.offsetHeight + 1 : null;
    }
    const hint = d.over != null ? (d.over === live.current.n ? "지금 날" : live.current.canMove ? `${d.over}일째로 옮기기` : "") : d.to != null && d.to !== d.from ? `${d.to + 1}번째로` : live.current.canReorder ? "" : "날짜 띠에 놓으면 다른 날로";
    if (d.hint.textContent !== hint) d.hint.textContent = hint;
    setView((v) => (v && v.to === d.to && v.over === d.over && v.lineY === lineY ? v : { id: d.id, from: d.from, to: d.to, over: d.over, lineY }));
  };
  const tick = () => {
    const d = st.current, root = tl.current; if (!d || !root) return;
    const sc = root.closest(".u2-scroll");
    if (sc) {
      const r = sc.getBoundingClientRect();
      const v = d.y < r.top + EDGE_PX ? -Math.ceil((r.top + EDGE_PX - d.y) / 4) : d.y > r.bottom - EDGE_PX ? Math.ceil((d.y - r.bottom + EDGE_PX) / 4) : 0;
      if (v && d.y >= r.top - 40 && d.y <= r.bottom + 40) { sc.scrollTop += v; update(); }
    }
    d.raf = requestAnimationFrame(tick);
  };
  /** 끌기 시작: e는 시작한 누르기의 포인터 이벤트, el은 블록(.u2-tb) */
  const start = (e, id, el) => {
    const root = tl.current, ui = root && root.closest(".ui2"); if (!root || !ui || st.current) return;
    const from = live.current.ids.indexOf(id); if (from < 0) return;
    const rr = ui.getBoundingClientRect();
    const ghost = document.createElement("div"); ghost.className = "u2-dragghost"; ghost.setAttribute("aria-hidden", "true");
    const b = document.createElement("b"); b.textContent = `${from + 1} ${nameOf(id)}`; ghost.appendChild(b);
    const hint = document.createElement("small"); ghost.appendChild(hint);
    ui.appendChild(ghost);
    if (el) el.classList.add("is-dragging");
    ui.classList.add("is-dnd"); // 끄는 동안 글자가 골라지지 않게
    const d = { id, from, to: from, over: null, chip: null, el, ui, ghost, hint, x: e.clientX, y: e.clientY, rootX: rr.left, rootY: rr.top, pid: e.pointerId, raf: 0, touch: e.pointerType === "touch" };
    d.onMove = (ev) => { if (ev.pointerId !== d.pid) return; d.x = ev.clientX; d.y = ev.clientY; update(); };
    d.onUp = (ev) => { if (ev.pointerId === d.pid) end(true); };
    d.onCancel = (ev) => { if (ev.pointerId === d.pid) end(false); };
    d.onKey = (ev) => { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); end(false); } };
    addEventListener("pointermove", d.onMove); addEventListener("pointerup", d.onUp); addEventListener("pointercancel", d.onCancel); addEventListener("keydown", d.onKey, true);
    st.current = d; update(); d.raf = requestAnimationFrame(tick);
  };
  // 손가락으로 끄는 동안(블록을 든 뒤) 시트가 밀리지 않게 막는다. 처음부터 달아 둬야 브라우저가 이 손가락 움직임을 막을 수 있는 것으로 본다(passive: false)
  useEffect(() => {
    const root = tl.current; if (!root) return;
    const stop = (ev) => { if ((st.current || root.querySelector(".u2-tb.is-lift")) && ev.cancelable) ev.preventDefault(); };
    // 들어 올린 블록을 그대로 떼어 메뉴를 열었으면 이어지는 누름(click)을 막는다(막지 않으면 막 연 메뉴의 덮개가 눌려 닫힌다)
    const noClick = (ev) => { if (root.dataset.noclick) { delete root.dataset.noclick; if (ev.cancelable) ev.preventDefault(); } };
    root.addEventListener("touchmove", stop, { passive: false });
    root.addEventListener("touchend", noClick, { passive: false });
    return () => { root.removeEventListener("touchmove", stop); root.removeEventListener("touchend", noClick); end(false); };
  }, []);
  return { start, view };
}

/**
 * 이동 블록의 떠나는 시각 끌기(D-165, 문서 03 2판 4.3). 이동 블록(가는 이동·돌아오는 이동)을 누른 채 위아래로 움직이면 블록의 위끝이 놓인 자리의 시각을
 * DEPART_STEP_MIN분 단위로, legLimits의 범위 안에서 이름표(.u2-dragghost)에 보이고 그 자리에 가로 선을 긋는다. 놓으면 onDrop(which, "HH:MM"). 지금 시각과 같으면 아무것도 하지 않는다.
 * 자리 → 시각은 타임라인 구간의 높이에 비례해 어림한다(구간마다 높이의 최소·최대가 있어 시간에 정비례하지 않는다). 타임라인 위·아래 밖은 1분의 높이(k)로 잇는다.
 * segs: layoutTimeline의 구간({t0, t1}. 타임라인의 .u2-sg와 같은 순서), limits: legLimits의 값 {go, back}, routeOf(which) → 이름표의 구간 글
 */
function useLegDrag({ tl, segs, k, limits, routeOf, onDrop }) {
  const st = useRef(null);
  const [view, setView] = useState(null); // {which, lineY}
  const live = useRef({ segs, k, limits, onDrop }); live.current = { segs, k, limits, onDrop };
  const end = (commit) => {
    const d = st.current; if (!d) return;
    st.current = null;
    cancelAnimationFrame(d.raf);
    removeEventListener("pointermove", d.onMove); removeEventListener("pointerup", d.onUp); removeEventListener("pointercancel", d.onCancel); removeEventListener("keydown", d.onKey, true);
    d.ghost.remove(); if (d.el) d.el.classList.remove("is-dragging"); if (d.ui) d.ui.classList.remove("is-dnd");
    setView(null);
    if (commit && d.at != null && d.at !== d.lim.cur && live.current.onDrop) live.current.onDrop(d.which, hhmm(d.at));
  };
  /** 타임라인 안의 세로 자리(타임라인 위끝에서 잰 px) → 시각(분) */
  const timeAt = (y) => {
    const root = tl.current, L = live.current, els = root ? [...root.querySelectorAll(":scope > .u2-sg")] : [];
    const n = Math.min(els.length, L.segs.length), per = L.k > 0 ? L.k : 1;
    if (!n) return null;
    if (y < els[0].offsetTop) return L.segs[0].t0 - (els[0].offsetTop - y) / per;
    for (let i = 0; i < n; i++) {
      const top = els[i].offsetTop, h = els[i].offsetHeight, g = L.segs[i];
      if (y < top) return g.t0; // 펼친 설명처럼 구간 사이에 낀 자리
      if (y <= top + h) return g.t0 + (h > 0 ? (y - top) / h : 0) * (g.t1 - g.t0);
    }
    const last = els[n - 1];
    return L.segs[n - 1].t1 + (y - last.offsetTop - last.offsetHeight) / per;
  };
  const update = () => {
    const d = st.current, root = tl.current; if (!d || !root) return;
    const gy = d.touch ? d.y - d.rootY - d.ghost.offsetHeight - 24 : d.y - d.rootY + 12;
    d.ghost.style.transform = `translate(${Math.round(Math.max(4, d.x - d.rootX + (d.touch ? -40 : 12)))}px,${Math.round(gy)}px)`;
    const top = d.y - d.grab - root.getBoundingClientRect().top; // 블록의 위끝이 놓일 자리
    d.at = snapDepart(timeAt(top), d.lim);
    const hint = d.at == null ? "" : d.at === d.lim.cur ? `${hhmm(d.at)} · 지금 시각` : `${hhmm(d.at)}에 떠나기`;
    if (d.hint.textContent !== hint) d.hint.textContent = hint;
    const lineY = Math.round(Math.max(0, Math.min(root.offsetHeight, top)));
    setView((v) => (v && v.which === d.which && v.lineY === lineY ? v : { which: d.which, lineY }));
  };
  const tick = () => {
    const d = st.current, root = tl.current; if (!d || !root) return;
    const sc = root.closest(".u2-scroll");
    if (sc) {
      const r = sc.getBoundingClientRect();
      const v = d.y < r.top + EDGE_PX ? -Math.ceil((r.top + EDGE_PX - d.y) / 4) : d.y > r.bottom - EDGE_PX ? Math.ceil((d.y - r.bottom + EDGE_PX) / 4) : 0;
      if (v && d.y >= r.top - 40 && d.y <= r.bottom + 40) { sc.scrollTop += v; update(); }
    }
    d.raf = requestAnimationFrame(tick);
  };
  /** 끌기 시작: e는 시작한 누르기의 포인터 이벤트, which는 "go"|"back", el은 이동 블록(.u2-mv) */
  const start = (e, which, el) => {
    const root = tl.current, ui = root && root.closest(".ui2"), lim = live.current.limits && live.current.limits[which];
    if (!root || !ui || !lim || st.current) return;
    const rr = ui.getBoundingClientRect();
    const ghost = document.createElement("div"); ghost.className = "u2-dragghost"; ghost.setAttribute("aria-hidden", "true");
    const b = document.createElement("b"); b.textContent = routeOf(which) || "이동"; ghost.appendChild(b);
    const hint = document.createElement("small"); ghost.appendChild(hint);
    ui.appendChild(ghost);
    if (el) el.classList.add("is-dragging");
    ui.classList.add("is-dnd");
    const grab = el ? e.clientY - el.getBoundingClientRect().top : 0;
    const d = { which, lim, at: null, el, ui, ghost, hint, grab, x: e.clientX, y: e.clientY, rootX: rr.left, rootY: rr.top, pid: e.pointerId, raf: 0, touch: e.pointerType === "touch" };
    d.onMove = (ev) => { if (ev.pointerId !== d.pid) return; d.x = ev.clientX; d.y = ev.clientY; update(); };
    d.onUp = (ev) => { if (ev.pointerId === d.pid) end(true); };
    d.onCancel = (ev) => { if (ev.pointerId === d.pid) end(false); };
    d.onKey = (ev) => { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); end(false); } };
    addEventListener("pointermove", d.onMove); addEventListener("pointerup", d.onUp); addEventListener("pointercancel", d.onCancel); addEventListener("keydown", d.onKey, true);
    st.current = d; update(); d.raf = requestAnimationFrame(tick);
  };
  // 손가락으로 끄는 동안(블록을 든 뒤) 시트가 밀리지 않게 막는다(useTimelineDrag와 같다)
  useEffect(() => {
    const root = tl.current; if (!root) return;
    const stop = (ev) => { if ((st.current || root.querySelector(".u2-mv.is-lift")) && ev.cancelable) ev.preventDefault(); };
    root.addEventListener("touchmove", stop, { passive: false });
    return () => { root.removeEventListener("touchmove", stop); end(false); };
  }, []);
  return { start, view };
}

/**
 * 타임라인의 이동 블록(가는 이동·돌아오는 이동. 문서 04 이동 블록). v: daymodel.moveView의 값. onMenu가 있으면(메인 수립자) 누르면 떠나는 시각 메뉴가 열리고,
 * onDrag가 있으면 누른 채 움직여 떠나는 시각을 옮긴다(D-165. 누르기·들기는 장소 블록과 같다: useBlockPress). 없으면 전처럼 글만 보인다
 */
function MoveBlock({ v, bk = false, onward = false, onMenu = null, onDrag = null, busy = false }) {
  const press = useBlockPress(onMenu && (() => !busy && onMenu()), onDrag && !busy ? onDrag : null);
  const label = `${bk ? (onward ? "다음 숙박지로 가는 이동" : "돌아오는 이동") : "도시 사이 이동"}: ${v.route}, ${v.range}${v.set ? ", 떠나는 시각을 직접 정함" : ""}`;
  const body = html`<${Icon} name=${MODE_ICON[v.mode] || "route"} size=${16} /><b>${v.route}</b><span>${v.range}</span><small><span>${v.parts}</span>${v.set && html`<span class="u2-mv-set">직접 정함</span>`}<${Tag} kind=${v.tag === "계산" ? "calc" : "est"} /></small>`;
  if (!onMenu) return html`<div class="u2-mv" role="group" aria-label=${label}>${body}</div>`;
  return html`<button type="button" class=${"u2-mv can-move" + (onDrag ? " can-drag" : "")} aria-haspopup="dialog" aria-label=${`${label}. 누르면 떠나는 시각을 바꿉니다`} disabled=${busy}
    onClick=${() => { if (!press.consumed()) onMenu(); }} onPointerDown=${press.onPointerDown} onPointerMove=${press.onPointerMove} onPointerUp=${press.onPointerUp} onPointerCancel=${press.onPointerCancel} onContextMenu=${press.onContextMenu}>${body}</button>`;
}

/**
 * 시간 비례 타임라인(문서 04 5절, 시안 B1 #s3): 왼쪽 시각 눈금, 머무는 시간에 비례한 블록(최소 44px), 블록 사이 이동 막대, 빈 시간 점선 상자, 식사 칸.
 * 구간과 높이는 순수 함수(daymodel.daySegments, layoutTimeline)가 정한다. 블록을 누르면 펼치고(주소 /p/ID), 메뉴 단추나 길게 누르기로 블록 메뉴를 연다.
 * T-078 9단계: 블록을 끌어 타임라인 안에서 순서를 바꾸거나(메인) 날짜 띠에 놓아 다른 날로 옮긴다(메인, 서브는 제안). inline이 거짓이면(넓은 화면 3열) 설명을 펼치지 않는다(오른쪽 열이 보인다)
 */
function Timeline({ t, n, it, bd, open, shown, onToggle, onShow, pui, inline = true }) {
  const [cls, setCls] = useState(() => (!timelineIntroShown ? "is-grow" : lastTimelineDay != null && n < lastTimelineDay ? "is-prev" : "is-next"));
  useEffect(() => { timelineIntroShown = true; lastTimelineDay = n; const tm = setTimeout(() => setCls(""), ANIM_MS); return () => clearTimeout(tm); }, []);
  const plan = t.plan;
  const menuOk = t.canEdit || t.role === "sub"; // 공유자는 메뉴가 없다(1판 S5: 편집 요소를 숨긴다)
  const canReorder = t.canEdit, canMove = t.canEdit || t.role === "sub"; // 1판 S4: 위로·아래로는 메인, 날짜로 끌기는 메인·서브(제안)
  const ids = dayPlaceIds(it);
  const tl = useRef(null);
  const drag = useTimelineDrag({ tl, ids, n, canReorder, canMove, nameOf: (id) => placeTitle(t.getPlace(id)) || "장소",
    onDrop: (act, id) => (act.kind === "reorder" ? pui.actions.reorder(it.date, act.from, act.to) : act.kind === "move" && t.days[act.day - 1] ? pui.actions.moveTo(id, t.days[act.day - 1].date) : null) });
  const segs = daySegments(it, { end: dayEndMin(bd, plan.trip) });
  const vh = typeof innerHeight === "number" && innerHeight > 0 ? innerHeight : 844;
  const k = timelineScale(segs.length ? segs[segs.length - 1].t1 - segs[0].t0 : 0, vh * 0.66 - 250);
  // 구간마다 글이 들어갈 최소 높이(px): 블록 44px(위아래 2px 띄움 포함 48) + 확인 필요 줄 22 + 표시 줄 20, 두 줄 이동 46, 세 줄 이동(첫 이동의 출발지 + 대안) 64, 링크가 있는 이동 50 이상(legMinPx)
  const legOrigin = (g) => (g.first ? (g.origin != null ? g.origin : (it.origin && it.origin.name) || "") : ""); // 첫 이동의 출발지 이름. 떠나기 전 구간은 떠나는 곳의 출발 자리(D-165)
  const size = (g) => {
    if (g.type === "place") return { min: 48 + (checkReasons(g.item, t.getPlace(g.id)).length ? 22 : 0) + (metaBits(plan, g.id, g.item).length ? 20 : 0) };
    if (g.type === "leg") { const v = legView(g.travel); return { min: legMinPx(v, legSubLines(v, legOrigin(g)).length, !!g.first) }; }
    if (g.type === "ret") { const v = legView(g.travel); return { min: legMinPx(v, retSubLines(v, it.origin && it.origin.name ? it.origin.name : "").length, false) }; } // 돌아가는 이동(D-148): 이동 막대와 같은 높이 규칙
    if (g.type === "meal") return { min: 40 };
    if (g.type === "move" || g.type === "back" || g.type === "arrive" || g.type === "depart") return { min: 64, max: 120 }; // 이동 블록(문서 04): 구간·시각 한 줄과 수단·여유 두 줄이 들어갈 높이, 긴 이동이 하루를 덮지 않게 위를 막는다(추정)
    if (g.type === "wait") return g.t1 - g.t0 >= 15 ? { min: 32, max: 120 } : { min: 0, max: 14 };
    if (g.type === "free") return { min: 36, max: 96 };
    return {};
  };
  const L = layoutTimeline(segs, { k, size });
  // 이동 블록의 떠나는 시각(D-165): 메인 수립자는 이동 블록을 눌러 메뉴를 열거나 누른 채 위아래로 움직여 옮긴다
  const legLim = t.canEdit ? legLimits(it, { end: dayEndMin(bd, plan.trip) }) : { go: null, back: null };
  const legDrag = useLegDrag({ tl, segs: L.segs, k, limits: legLim, routeOf: (w) => { const v = moveView(it, (id) => cityNameOf(t, id), { back: w === "back" }); return v ? v.route : ""; }, onDrop: (w, at) => pui.actions.legTime(it.date, w, at) });
  // 긴 블록은 펼친 설명을 이름 줄 바로 아래(블록 안 빈 자리)부터 보인다(시안 B1 --lift). Block이 글 아래 빈 높이를 재어 알린다
  const [lift, setLift] = useState({ id: null, px: 0, cut: false });
  const onLift = (id, px, cut = false) => setLift((x) => (x.id === id && x.px === px && x.cut === cut ? x : { id, px, cut }));
  let bi = 0, li = 0;
  const ticks = (g) => g.ticks.map((x) => html`<span class="u2-tk" key=${"k" + x.t} style=${{ top: x.y + "px" }}>${hhmm(x.t)}</span><span class="u2-hl" key=${"l" + x.t} style=${{ top: x.y + "px" }}></span>`);
  const dv = drag.view, lv = legDrag.view;
  return html`<div class=${"u2-tl" + (cls ? " " + cls : "") + (dv || lv ? " is-dragmode" : "") + (inline ? "" : " is-side")} ref=${tl} aria-label=${`${n}일째 시간표`}>
    ${L.segs.map((g, gi) => {
      const st = { height: g.h + "px" };
      if (g.type === "place") { const i = bi++; const isOpen = open === g.id;
        // 블록과 그 펼침을 장소 ID로 묶어 둔다: 순서가 바뀌어도 같은 블록(과 그 단추)이 자리만 옮긴다(T-078 9단계: 바꾼 뒤 메뉴 단추로 초점을 돌릴 수 있게)
        return html`<${Fragment} key=${"p" + g.id}><div class="u2-sg u2-sg-place" style=${st} data-block=${g.id}>${ticks(g)}<${Block} t=${t} g=${g} i=${i} open=${isOpen} onToggle=${onToggle} onLift=${inline ? onLift : null} onMenu=${menuOk ? () => pui.setMenu({ kind: "block", id: g.id, date: it.date }) : null}
            onDrag=${canMove ? (e, el) => drag.start(e, g.id, el) : null} busy=${t.genBusy} menuOrder=${canReorder && ids.length > 1} /></div>
          ${inline && html`<${Fold} open=${isOpen} style=${lift.id === g.id && lift.px > 0 ? { "--lift": lift.px + "px" } : null}><${Unfold} t=${t} anchor=${g.id} shown=${(isOpen && shown) || g.id} flag=${g.item.flag || null} names=${lift.id === g.id && lift.cut} onShow=${onShow} /></${Fold}>`}</${Fragment}>`; }
      if (g.type === "leg") { const i = li++; const v = legView(g.travel), origin = legOrigin(g);
        const subs = legSubLines(v, origin || "");
        return html`<div class="u2-sg u2-sg-leg" style=${{ ...st, "--i": Math.min(i, 8) }} key=${"l" + gi}>${ticks(g)}<span class="u2-wb" aria-hidden="true"></span>
          <div class="u2-wl"><${Icon} name=${MODE_ICON[v.mode] || "route"} size=${15} /><span class="u2-wl-main">${v.main}</span><${Tag} kind=${v.tag === "계산" ? "calc" : "est"} />
            ${subs.map((x) => html`<span class="u2-wl-sub">${x}</span>`)}
            ${v.link && html`<a class="u2-wl-link" href=${v.link} target="_blank" rel="noopener" aria-label="구글맵에서 대중교통 경로 보기">구글맵 ↗</a>`}</div></div>`; }
      if (g.type === "ret") { const v = legView(g.travel), subs = retSubLines(v, it.origin && it.origin.name ? it.origin.name : ""); // 하루 끝에 시작점으로 돌아가는 이동(D-148). 어림값이라 늘 추정 표시
        return html`<div class="u2-sg u2-sg-leg u2-sg-ret" style=${{ ...st, "--i": Math.min(li, 8) }} key="ret">${ticks(g)}<span class="u2-wb" aria-hidden="true"></span>
          <div class="u2-wl"><${Icon} name=${MODE_ICON[v.mode] || "route"} size=${15} /><span class="u2-wl-main">${v.main}</span><${Tag} kind="est" />
            ${subs.map((x) => html`<span class="u2-wl-sub">${x}</span>`)}</div></div>`; }
      if (g.type === "move" || g.type === "back") { const bk = g.type === "back", w = bk ? "back" : "go", v = moveView(it, (id) => cityNameOf(t, id), { back: bk }), can = !!legLim[w]; // 당일치기 날은 끝에 돌아오는 이동(D-131). 떠나는 시각은 옮길 수 있다(D-165)
        return html`<div class="u2-sg u2-sg-move" style=${st} key=${bk ? "bk" : "mv"} data-leg=${w}>${ticks(g)}<${MoveBlock} v=${v} bk=${bk} onward=${!!it.onward} busy=${t.genBusy}
          onMenu=${can ? () => pui.setMenu({ kind: "leg", date: it.date, which: w }) : null} onDrag=${can ? (e, el) => legDrag.start(e, w, el) : null} /></div>`; }
      if (g.type === "arrive" || g.type === "depart") { const v = edgeView(it, g.type === "arrive" ? "arrival" : "departure", (id) => cityNameOf(t, id)); // 첫날의 입국 블록, 마지막 날의 출국 블록(D-140)
        return html`<div class="u2-sg u2-sg-move u2-sg-edge" style=${st} key=${g.type}>${ticks(g)}<div class="u2-mv" role="group" aria-label=${`${v.title}, ${v.range}, ${v.parts}`}>
          <${Icon} name="plane" size=${16} /><b>${v.title}</b><span>${v.range}</span><small><span>${v.parts}</span><${Tag} kind="est" /></small></div></div>`; }
      if (g.type === "meal") return html`<div class="u2-sg u2-sg-meal" style=${st} key=${"m" + gi}>${ticks(g)}<div class="u2-ml"><${Icon} name="restaurant" size=${16} /><b>${MEAL_KO[g.meal] || "식사"}</b><span>${hhmmSpan(g.t0, g.t1)}</span><small>${g.home ? homeDinnerNote(it, (id) => cityNameOf(t, id)) : "식사 시간 · 장소는 정하지 않음"}</small></div></div>`;
      if ((g.type === "wait" || g.type === "free") && g.t1 - g.t0 >= 15) return html`<div class=${"u2-sg u2-sg-" + g.type} style=${st} key=${"w" + gi}>${ticks(g)}<div class="u2-fz"><span>${freeLabel(g)}</span></div></div>`;
      return html`<div class="u2-sg" style=${st} key=${"g" + gi}>${ticks(g)}</div>`;
    })}
    ${dv && dv.lineY != null && html`<span class="u2-dropline" style=${{ top: dv.lineY + "px" }} aria-hidden="true"></span>`}
    ${lv && html`<span class="u2-dropline" style=${{ top: lv.lineY + "px" }} aria-hidden="true"></span>`}
  </div>`;
}

/** 타임라인 블록(문서 04 5절): 하늘 옅음 바탕, 왼쪽 파랑 띠, 번호, 이름(한국어·원어), 시각, 머무는 시간, 확인 필요 흙빛 줄과 이유, 표시(잠금·예약) */
function Block({ t, g, i, open, onToggle, onLift, onMenu, onDrag = null, busy, menuOrder = false }) {
  const p = t.getPlace(g.id), item = g.item;
  const box = useRef(null);
  // 펼쳤을 때 글(이름·원어·확인 필요·표시) 아래의 빈 높이를 잰다. 펼친 설명이 그만큼 올라와 덮는다(짧은 블록은 0)
  useEffect(() => {
    if (!open || !onLift || !box.current) return;
    const tb = box.current, main = tb.querySelector(".u2-tb-main"); if (!main) return;
    const bottom = Math.max(...[...main.children].map((c) => c.getBoundingClientRect()).filter((r) => r.height > 0).map((r) => r.bottom));
    const free = Math.floor(tb.getBoundingClientRect().bottom - bottom - 8);
    // 블록에서 이름이나 원어 이름이 잘렸는가(짧은 블록은 원어 줄을 아예 보이지 않는다). 잘렸으면 펼친 설명이 온전한 이름을 보인다(T-116)
    const cutOf = (el) => !el || el.offsetParent === null || el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1;
    const cut = cutOf(main.querySelector(".u2-tb-nm")) || (!!loc && cutOf(main.querySelector(".u2-tb-loc")));
    onLift(g.id, Number.isFinite(free) && free >= 12 ? free : 0, cut);
  }, [open, g.h]);
  const name = p ? placeTitle(p) : "장소 정보를 읽는 중";
  const loc = p ? placeLocal(p) : "";
  // 영업시간 정보가 없는 곳은 흙빛 "확인 필요" 줄이 아니라 표시 줄에 옅게 둔다(D-113)
  const reasons = checkReasons(item, p), meta = [...metaBits(t.plan, g.id, item), ...softReasons(item).map((x) => ({ icon: "info", text: x, soft: true }))];
  const avail = g.h - 4 - (reasons.length ? 22 : 0) - (meta.length ? 20 : 0);
  const size = avail < 60 ? "is-sm" : avail < 96 ? "is-md" : "is-lg";
  const press = useBlockPress(onMenu && (() => !busy && onMenu()), onDrag && !busy ? onDrag : null);
  const label = `${g.no}번 ${name}, ${hhmmStart(g.t0)}부터 ${hhmmEnd(g.t1)}까지 ${dur(g.t1 - g.t0)}${reasons.length ? `, 확인 필요: ${reasons.join(", ")}` : ""}${meta.length ? `, ${meta.map((m) => m.text).join(", ")}` : ""}`;
  const click = (e) => { if (press.consumed()) return; if (!open) sparkle(e.currentTarget.parentElement); onToggle(g.id); };
  const pressProps = onMenu || onDrag ? { onPointerDown: press.onPointerDown, onPointerMove: press.onPointerMove, onPointerUp: press.onPointerUp, onPointerCancel: press.onPointerCancel, onContextMenu: press.onContextMenu } : {};
  return html`<div class=${`u2-tb ${size}${open ? " is-open" : ""}${onMenu ? " has-more" : ""}${onDrag ? " can-drag" : ""}`} ref=${box} style=${{ "--i": Math.min(i, 8) }}>
    <button type="button" class="u2-tb-main" aria-expanded=${open ? "true" : "false"} aria-label=${label} onClick=${click} ...${pressProps}>
      <span class="u2-tb-no" aria-hidden="true">${g.no}</span>
      <span class="u2-tb-nm">${name}</span>
      <span class="u2-tb-t"><b>${hhmm(g.t0)}</b><small>${dur(g.t1 - g.t0)}</small></span>
      ${loc && html`<span class="u2-tb-loc u2-loc" lang="es">${loc}</span>`}
      ${reasons.length > 0 && html`<span class="u2-tb-chk"><${Icon} name="alert" size=${14} /><span>확인 필요 · ${reasons.join(", ")}</span></span>`}
      ${meta.length > 0 && html`<span class="u2-tb-meta">${meta.map((m) => html`<span class=${m.soft ? "is-soft" : null}><${Icon} name=${m.icon} size=${14} />${m.text}</span>`)}</span>`}
    </button>
    ${onMenu && html`<button type="button" class="u2-tb-more" aria-haspopup="dialog" aria-label=${`${name} 메뉴: 머무는 시간, ${menuOrder ? "앞으로·뒤로, " : ""}다른 날로 옮기기, 빼기`} disabled=${busy} onClick=${onMenu}><${Icon} name="more" size=${20} /></button>`}
  </div>`;
}

/**
 * 블록 아래 펼침(T-078 4단계): 그 장소의 설명(PlaceBody). 대안 장소를 눌러 다른 장소를 보이는 중이면(shown ≠ anchor) 위에 돌아가기 단추를 두고
 * 그 장소의 이름 머리를 보인다. 영업시간 표시(flag)는 블록의 장소에만 붙인다. names: 블록에서 이름이 잘렸다(온전한 이름 줄을 보인다, T-116)
 */
function Unfold({ t, anchor, shown, flag, names = false, onShow }) {
  const p = t.getPlace(anchor); if (!p) return null;
  const other = !!shown && shown !== anchor;
  const q = other ? t.getPlace(shown) : p;
  return html`<div class="u2-ex-in" role="region" aria-label=${`${placeTitle(q) || "장소"} 설명`}>
    ${other && html`<button type="button" class="u2-pb-back" onClick=${() => onShow && onShow(anchor)}><${Icon} name="chevLeft" size=${16} /><span>${placeTitle(p)} 설명으로 돌아가기</span></button>`}
    <${PlaceBody} key=${other ? shown : anchor} t=${t} id=${other ? shown : anchor} head=${other} flag=${other ? null : flag} inBlock=${!other} names=${!other && names} onOpen=${onShow} />
  </div>`;
}

/** 그 장소가 일정의 어디에 있는가: {day: 날짜 번호} | {overflow: true} | null */
function whereInPlan(t, id) {
  const it = t.plan.itinerary; if (!it || !id) return null;
  const k = (it.days || []).findIndex((d) => (d.items || []).some((x) => x && x.kind === "place" && x.id === id));
  if (k >= 0) { const n = t.days.findIndex((d) => d.date === it.days[k].date) + 1; return n > 0 ? { day: n } : null; }
  if ((it.overflow || []).some((o) => o && o.id === id)) return { overflow: true };
  return null;
}

/** 그날 블록에 없는 장소를 따로 펼친 판(주소로 바로 열었을 때): 이름 머리, 일정에서의 자리, 닫기 */
function LooseCard({ t, id, n, onShow, onClose, openPlace }) {
  if (!id) return null;
  const p = t.getPlace(id), w = whereInPlan(t, id);
  return html`<div class="u2-ex-in u2-loose" role="region" aria-label=${`${placeTitle(p) || "장소"} 설명`}>
    <div class="u2-loose-hd">
      <p class="u2-loose-k">${w && w.day ? (w.day === n ? "이 날 일정의 장소" : `${w.day}일째 일정의 장소`) : w && w.overflow ? "날짜에 들지 못한 장소" : "이 날 일정에 없는 장소"}</p>
      ${w && w.day && w.day !== n && openPlace && html`<button type="button" class="u2-btn is-quiet is-sm" onClick=${() => openPlace(w.day, id)}>${w.day}일째에서 보기</button>`}
      <button type="button" class="u2-loose-x" aria-label="설명 닫기" onClick=${onClose}><${Icon} name="close" size=${18} /></button>
    </div>
    <${PlaceBody} key=${id} t=${t} id=${id} head=${true} onOpen=${onShow} />
  </div>`;
}

// ── 넓은 화면 3열의 오른쪽 열(T-078 9단계, 문서 03 2판 4.2: 장소 설명은 넓은 화면에서 오른쪽 열에만) ──
/**
 * 일정 모드의 오른쪽 열 장소 설명. n: 보는 날짜 번호(개요면 null), place: 펼친 장소 ID(nav2.place), onShow(id): 대안 장소 보기, onClose(): 접기,
 * openPlace(n, id): 다른 날의 그 장소로. 블록 아래 펼침(Unfold)과 같은 PlaceBody를 이름 머리와 함께 보이고, 대안 장소를 누르면 그 자리에서 바꾸며 돌아가기 단추를 둔다
 */
export function PlanSide({ t, n, place, onShow, onClose, openPlace }) {
  const back = useRef(null); // {from, to}: 대안 장소로 바꿨을 때 돌아갈 장소
  if (back.current && back.current.to !== place) back.current = null;
  const p = place ? t.getPlace(place) : null;
  if (!p) return html`<section class="u2-card u2-rplace is-empty" aria-label="장소 설명"><p class="u2-rhint"><${Icon} name="info" size=${18} />${n ? "블록이나 지도의 번호 핀을 누르면 그 장소의 설명이 여기에 보입니다." : "날짜를 고른 뒤 블록이나 지도의 번호 핀을 누르면 장소 설명이 여기에 보입니다."}</p></section>`;
  const bd = n ? t.days[n - 1] : null, it = bd ? itinDayOf(t.plan, bd.date) : null;
  const item = it ? it.items.find((x) => x.kind === "place" && x.id === place) : null;
  const no = it && item ? dayPlaceIds(it).indexOf(place) + 1 : 0;
  const w = whereInPlan(t, place);
  const where = item ? `${n}일째 · ${no}번 · ${hhmmSpan(item.start, item.end)}` : w && w.day ? `${w.day}일째 일정의 장소` : w && w.overflow ? "날짜에 들지 못한 장소" : "이 날 일정에 없는 장소";
  const from = back.current ? t.getPlace(back.current.from) : null;
  return html`<section class="u2-card u2-rplace" aria-label=${`${placeTitle(p)} 설명`}>
    <div class="u2-rplace-in" key=${place}>
      ${from && html`<button type="button" class="u2-pb-back" onClick=${() => { const b = back.current; back.current = null; onShow(b.from); }}><${Icon} name="chevLeft" size=${16} /><span>${placeTitle(from)} 설명으로 돌아가기</span></button>`}
      <div class="u2-loose-hd"><p class="u2-loose-k">${where}</p>
        ${!item && w && w.day && w.day !== n && openPlace && html`<button type="button" class="u2-btn is-quiet is-sm" onClick=${() => openPlace(w.day, place)}>${w.day}일째에서 보기</button>`}
        <button type="button" class="u2-loose-x" aria-label="설명 닫기" onClick=${onClose}><${Icon} name="close" size=${18} /></button></div>
      <${PlaceBody} key=${place} t=${t} id=${place} head=${true} flag=${item ? item.flag || null : null} onOpen=${(id) => { back.current = { from: back.current ? back.current.from : place, to: id }; onShow(id); }} />
    </div>
  </section>`;
}

// ── 메뉴 시트(앱 틀이 시트 밖에 그린다) ──
/** 일정 모드의 메뉴 시트: 블록 메뉴, 날짜 머리 메뉴, 날짜 고르기(초과분), 이동 블록의 떠나는 시각(D-165) */
export function PlanSheets({ t, pui }) {
  const m = pui.menu; if (!m) return null;
  if (m.kind === "day") return html`<${DayMenu} t=${t} pui=${pui} m=${m} />`;
  if (m.kind === "move") return html`<${MovePicker} t=${t} pui=${pui} id=${m.id} from=${null} onBack=${null} />`;
  if (m.kind === "block") return html`<${BlockMenu} t=${t} pui=${pui} m=${m} />`;
  if (m.kind === "leg") return html`<${LegMenu} key=${m.date + m.which} t=${t} pui=${pui} m=${m} />`;
  return null;
}

/** 날짜 머리 메뉴(문서 03 2판): 이 날 다시 만들기, 전체 다시 만들기(1판 "이 날 재생성", "전체 재생성") */
function DayMenu({ t, pui, m }) {
  const n = pui.dayNo(m.date);
  return html`<${MenuSheet} title=${`${n}일째`} sub=${longDate(m.date)} label=${`${n}일째 메뉴`} onClose=${pui.close}>
    <${MenuRow} icon="redo" label="이 날 다시 만들기" sub="다른 날은 그대로 두고 이 날의 순서와 시각을 다시 계산합니다" disabled=${t.genBusy} onClick=${() => pui.actions.regenDay(m.date)} />
    <${MenuRow} icon="redo" label="전체 다시 만들기" sub="모든 날을 다시 만듭니다. 잠근 장소와 날짜를 정한 장소는 그 날에 둡니다" disabled=${t.genBusy} onClick=${pui.actions.regenAll} />
  </${MenuSheet}>`;
}

/**
 * 블록 메뉴(문서 03 2판): 머무는 시간, 예약 시각, 잠금, 앞으로·뒤로(T-078 9단계, 끌어 놓기의 대체 동작), 다른 날로 옮기기,
 * 고른 곳은 두고 날짜만 풀기(T-078 10단계, D-078 E19: 직접 배치한 장소만 누를 수 있고 잠근 장소는 이유를 보인다), 일정에서 빼기.
 * 서브는 머무는 시간·옮기기·빼기를 제안으로(1판 S5와 같은 범위). 앞으로·뒤로는 메인만(1판 S4의 위로·아래로와 같다. 순서 제안은 1판에도 없다)
 */
function BlockMenu({ t, pui, m }) {
  const p = t.getPlace(m.id), name = placeTitle(p) || "장소";
  const it = itinDayOf(t.plan, m.date), item = it && it.items.find((x) => x.kind === "place" && x.id === m.id);
  const n = pui.dayNo(m.date), sub = item ? `${n}일째 · ${hhmmSpan(item.start, item.end)}` : `${n}일째`;
  const canEdit = t.canEdit, canPropose = t.role === "sub", busy = t.genBusy;
  const view = m.view || "main", back = () => pui.setMenu({ ...m, view: "main" });
  if (view === "dwell") return html`<${DwellView} t=${t} pui=${pui} id=${m.id} name=${name} cur=${item ? item.dwell : Number((t.plan.dwell || {})[m.id]) || 60} propose=${canPropose} onBack=${back} />`;
  if (view === "fixed") return html`<${FixedView} t=${t} pui=${pui} id=${m.id} name=${name} onBack=${back} />`;
  if (view === "move") return html`<${MovePicker} t=${t} pui=${pui} id=${m.id} from=${m.date} onBack=${back} />`;
  const fixed = (t.plan.fixed || {})[m.id], locked = !!(t.plan.locks || {})[m.id];
  const ids = it ? dayPlaceIds(it) : [], idx = ids.indexOf(m.id); // 앞으로·뒤로(T-078 9단계)
  const un = unpinView({ pinned: pinnedDate(t.plan.days, m.id), locked, propose: canPropose, busy }); // 날짜만 풀기(D-078 E19)
  return html`<${MenuSheet} title=${name} sub=${sub} label=${`${name} 메뉴`} onClose=${pui.close}>
    <${MenuRow} icon="clock" label=${canPropose ? "머무는 시간 바꾸기 제안" : "머무는 시간 바꾸기"} value=${item ? dur(item.dwell) : null} disabled=${busy} onClick=${() => pui.setMenu({ ...m, view: "dwell" })} />
    ${canEdit && html`<${MenuRow} icon="calendar" label="예약 시각" sub="그 시각에 시작하게 놓습니다" value=${fixed || "없음"} disabled=${busy} onClick=${() => pui.setMenu({ ...m, view: "fixed" })} />`}
    ${canEdit && html`<${MenuRow} icon="lock" label=${locked ? "잠금 풀기" : "잠그기"} sub=${locked ? "다시 만들 때 다른 날로 옮겨질 수 있습니다" : "다시 만들어도 이 날에 둡니다"} disabled=${busy} onClick=${() => pui.actions.lock(m.id)} />`}
    ${canEdit && ids.length > 1 && html`<${MenuRow} icon="chevUp" label="앞으로 옮기기" sub=${idx > 0 ? `${idx}번째로. 이 날의 시각을 다시 계산합니다` : "맨 앞입니다"} disabled=${busy || idx <= 0} onClick=${() => pui.actions.step(m.date, m.id, -1)} />
      <${MenuRow} icon="chevDown" label="뒤로 옮기기" sub=${idx >= 0 && idx < ids.length - 1 ? `${idx + 2}번째로. 이 날의 시각을 다시 계산합니다` : "맨 뒤입니다"} disabled=${busy || idx < 0 || idx >= ids.length - 1} onClick=${() => pui.actions.step(m.date, m.id, 1)} />`}
    <${MenuRow} icon="calendar" label=${canPropose ? "다른 날로 옮기기 제안" : "다른 날로 옮기기"} disabled=${busy} onClick=${() => pui.setMenu({ ...m, view: "move" })} />
    ${(canEdit || canPropose) && html`<${MenuRow} icon="undo" label=${un.label} sub=${un.sub} disabled=${un.disabled} onClick=${() => pui.actions.unpin(m.id)} />`}
    <${MenuRow} icon="trash" label=${canPropose ? "일정에서 빼기 제안" : "일정에서 빼기"} sub=${canPropose ? "고른 장소에서 빼자고 제안합니다" : "고른 장소에서 빼고 이 날만 다시 계산합니다"} disabled=${busy} onClick=${() => pui.actions.remove(m.id)} />
    ${canPropose && html`<p class="u2-small-note">서브 수립자는 계획을 직접 바꿀 수 없어 제안으로 보내집니다.</p>`}
  </${MenuSheet}>`;
}

/** 머무는 시간: − 값 + (원형 44px, 15분 단위, 15분~10시간: 1판 체류 입력과 같은 범위) */
function DwellView({ t, pui, id, name, cur, propose, onBack }) {
  const [v, setV] = useState(() => Math.min(DWELL_MAX, Math.max(DWELL_MIN, Math.round(cur / DWELL_STEP) * DWELL_STEP || 60)));
  const step = (d) => setV((x) => Math.min(DWELL_MAX, Math.max(DWELL_MIN, x + d)));
  return html`<${MenuSheet} title="머무는 시간" sub=${name} label=${`${name} 머무는 시간`} onClose=${pui.close} onBack=${onBack}>
    <div class="u2-stepper">
      <button type="button" class="u2-round" aria-label="15분 줄이기" disabled=${v <= DWELL_MIN} onClick=${() => step(-DWELL_STEP)}><${Icon} name="minus" size=${20} /></button>
      <output class="u2-stepper-v" aria-live="polite">${dur(v)}</output>
      <button type="button" class="u2-round" aria-label="15분 늘리기" disabled=${v >= DWELL_MAX} onClick=${() => step(DWELL_STEP)}><${Icon} name="plus" size=${20} /></button>
    </div>
    <p class="u2-small-note">지금 ${dur(cur)}. 15분 단위로 바꿉니다. ${propose ? "제안으로 보내집니다." : "바꾸면 이 날의 시각만 다시 계산합니다. 순서와 다른 날은 그대로입니다."}</p>
    <div class="u2-confirm-row"><button type="button" class="u2-btn is-quiet" onClick=${onBack}>뒤로</button>
      <button type="button" class="u2-btn is-primary" disabled=${v === cur || t.genBusy} onClick=${() => pui.actions.dwell(id, v)}>${propose ? "제안하기" : "바꾸기"}</button></div>
  </${MenuSheet}>`;
}

/** 예약 시각(메인만): 시각 입력. 일정 생성은 그 곳이 먼저 자리를 잡아 그 시각에 시작하게 놓는다(E4 4절 7항 fixedAt, D-109) */
function FixedView({ t, pui, id, name, onBack }) {
  const cur = (t.plan.fixed || {})[id] || "";
  const [v, setV] = useState(cur);
  return html`<${MenuSheet} title="예약 시각" sub=${name} label=${`${name} 예약 시각`} onClose=${pui.close} onBack=${onBack}>
    <label class="u2-field"><span>시각</span><input class="u2-input" type="time" value=${v} onInput=${(e) => setV(e.target.value)} /></label>
    <p class="u2-small-note">정하면 그 시각에 시작하게 이 날만 다시 계산합니다. 다른 날은 그대로입니다. 그 시각을 지킬 수 없으면 일정에 "확인 필요"로 알립니다.</p>
    <div class="u2-confirm-row">
      ${cur ? html`<button type="button" class="u2-btn is-quiet" disabled=${t.genBusy} onClick=${() => pui.actions.fixed(id, null)}>예약 시각 지우기</button>` : html`<button type="button" class="u2-btn is-quiet" onClick=${onBack}>뒤로</button>`}
      <button type="button" class="u2-btn is-primary" disabled=${!v || v === cur || t.genBusy} onClick=${() => pui.actions.fixed(id, v)}>정하기</button></div>
  </${MenuSheet}>`;
}

/**
 * 이동 블록의 떠나는 시각(D-165. 이동 블록을 누르거나 이동 카드의 단추로 연다. 끌어 놓기의 대체 동작). m: {kind: "leg", date, which: "go"|"back"}.
 * 시각을 넣거나 30분씩 당기고 미뤄 정한다. 받는 범위는 daymodel.legLimits(가는 이동: 05:00부터 도착이 그날의 마감을 넘지 않는 시각까지, 돌아오는 이동: 도착한 시각부터 늦어도 떠나야 하는 시각까지).
 * 정하면 그 날만 다시 계산한다(controller.applyEdit). 직접 정한 시각이 있으면 "자동으로 되돌리기"로 지운다
 */
function LegMenu({ t, pui, m }) {
  const back = m.which === "back", bd = t.days.find((d) => d.date === m.date) || null, it = itinDayOf(t.plan, m.date);
  const lim = it && bd ? legLimits(it, { end: dayEndMin(bd, t.plan.trip) })[back ? "back" : "go"] : null;
  const v = it ? moveView(it, (id) => cityNameOf(t, id), { back }) : null;
  const cur = lim ? hhmm(lim.cur) : "";
  const [val, setVal] = useState(cur);
  const title = back ? (it && it.onward ? "다음 숙박지로 떠나는 시각" : "돌아오는 시각") : "떠나는 시각";
  const n = pui.dayNo(m.date), sub = v ? `${n}일째 · ${v.route}` : `${n}일째`;
  if (!lim || !v) return html`<${MenuSheet} title=${title} sub=${sub} label=${title} onClose=${pui.close}><p class="u2-small-note">이 날은 떠나는 시각을 옮길 자리가 없습니다.</p></${MenuSheet}>`;
  const mins = /^\d{2}:\d{2}$/.test(val) ? toMin(val) : NaN, ok = Number.isFinite(mins) && mins >= lim.min && mins <= lim.max;
  const shift = (d) => setVal(hhmm(Math.max(lim.min, Math.min(lim.max, (Number.isFinite(mins) ? mins : lim.cur) + d))));
  const range = `${hhmm(lim.min)}부터 ${hhmm(lim.max)}까지 정할 수 있습니다.`;
  return html`<${MenuSheet} title=${title} sub=${sub} label=${`${n}일째 ${title}`} onClose=${pui.close}>
    <label class="u2-field"><span>시각</span><input class="u2-input" type="time" value=${val} min=${hhmm(lim.min)} max=${hhmm(lim.max)} onInput=${(e) => setVal(e.target.value)} /></label>
    <div class="u2-confirm-row u2-leg-step">
      <button type="button" class="u2-btn is-quiet" disabled=${!Number.isFinite(mins) || mins <= lim.min} onClick=${() => shift(-30)}>30분 일찍</button>
      <button type="button" class="u2-btn is-quiet" disabled=${!Number.isFinite(mins) || mins >= lim.max} onClick=${() => shift(30)}>30분 늦게</button></div>
    ${val && !ok && html`<p class="u2-warnline"><${Icon} name="alert" size=${16} /><span>${range}</span></p>`}
    <p class="u2-small-note">${range} ${back
      ? "정하면 이 날 일정의 끝을 그 시각에 맞춰 이 날만 다시 계산합니다. 일찍 떠나면 장소가 날짜에 들지 못할 수 있습니다."
      : "정하면 이 날만 다시 계산합니다. 늦게 떠나면 도착한 곳의 장소가 날짜에 들지 못할 수 있습니다. 떠나는 곳의 장소를 이 날로 옮기면 떠나기 전에 놓입니다."} 지금은 ${lim.set ? "직접 정한 시각" : "자동으로 잡은 시각"}(${cur})입니다.</p>
    <div class="u2-confirm-row">
      ${lim.set ? html`<button type="button" class="u2-btn is-quiet" disabled=${t.genBusy} onClick=${() => pui.actions.legTime(m.date, m.which, null)}>자동으로 되돌리기</button>` : html`<button type="button" class="u2-btn is-quiet" onClick=${pui.close}>닫기</button>`}
      <button type="button" class="u2-btn is-primary" disabled=${!ok || (val === cur && lim.set) || t.genBusy} onClick=${() => pui.actions.legTime(m.date, m.which, val)}>정하기</button></div>
  </${MenuSheet}>`;
}

/** 다른 날로 옮기기(블록 메뉴, 끌어 놓기의 대체 동작) · 날짜로 옮기기(초과분). from: 지금 날짜(없으면 초과분) */
function MovePicker({ t, pui, id, from, onBack }) {
  const p = t.getPlace(id), name = placeTitle(p) || "장소";
  const home = p ? t.days.filter((d) => { const c = t.cityById(d.cityId); return c && inDest(p, c); }).map((d) => d.date) : [];
  const propose = t.role === "sub", hasIt = !!t.plan.itinerary; // 날마다 장소 수와 마지막 장소 뒤로 남는 시간을 적어 빈 날을 고르기 쉽게 한다(T-119)
  return html`<${MenuSheet} title=${from ? "다른 날로 옮기기" : "날짜로 옮기기"} sub=${name} label=${`${name} 날짜 고르기`} onClose=${pui.close} onBack=${onBack}>
    <p class="u2-small-note">${propose ? "날짜를 고르면 제안으로 보내집니다." : `${from ? "옮기면 보내는 날과 받는 날만 다시 계산합니다." : "옮기면 받는 날만 다시 계산합니다."} 같은 도시의 날이 아니면 이동이 길어질 수 있습니다.`}</p>
    <div class="u2-daylist" role="group" aria-label="날짜">${t.days.map((d, i) => html`<${MenuRow} key=${d.date} label=${`${i + 1}일째 · ${longDate(d.date)}`} sub=${`${cityNameOf(t, d.cityId)}${hasIt ? ` · ${dayLoad(itinDayOf(t.plan, d.date), dayEndMin(d, t.plan.trip)).text}` : ""}`} value=${d.date === from ? "지금 날" : home.includes(d.date) ? "같은 도시" : null} current=${d.date === from} disabled=${d.date === from || t.genBusy} onClick=${() => pui.actions.moveTo(id, d.date)} />`)}</div>
  </${MenuSheet}>`;
}
