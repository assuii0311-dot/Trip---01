// 2판 앱 틀(T-078 1단계): 위는 지도 자리, 떠 있는 두 단추(여행 이름, 메뉴), 아래 시트와 모드 구분 단추. docs/03-screen-flow.md(2판), docs/04-design-rules.md(2판).
// 주소 체계(nav2)를 모드·날짜·펼침·덮개와 맞추고, 뒤로 가기는 직전 모드·날짜로 간다.
// 1단계: 일정 모드의 여행 개요(머리, 날짜 띠, 도시 줄)와 날짜를 고른 상태의 머리·날짜 띠.
// 2단계: 지도(map2.js). 여행 개요는 전체 경로, 날짜를 고르면 그날 도시로 확대한 번호 핀과 도보 경로. 장소 모드는 5단계, 숙박 모드는 6단계에서 연결했다.
// 3단계: 일정 모드(plan.js). 여행 개요(확인 필요 칩, 도시 줄의 대표 장소, 예상 비용, 날짜에 들지 못한 장소, 일정 만들기)와 하루(시간 비례 타임라인,
// 도시 사이 이동 카드, 블록 메뉴, 날짜 머리 메뉴). 블록·지도 핀을 누르면 주소에 /p/장소 ID를 붙이고 지도 핀을 강조한다. 확인 시트가 브라우저 confirm·alert를 대신한다.
// 4단계: 장소 설명 펼침(placebody.js). 블록·핀을 누르면 블록 바로 아래로 설명을 0.3초 동안 펼치고, 시트는 내용에 맞추되 최대 82%, 지도는 그 핀을 보이는 칸 가운데로.
// 공유 링크(#plan/2/p/ID)를 계획이 없는 기기에서 열면 계획을 읽은 뒤 처음 주소의 날짜와 펼침을 되살린다(nav2.pendingNav2·restoreNav2).
// 5단계: 장소 모드(places.js). 도시 고르기, 범주 칩, 추천(인기·취향)·전체 후보, 장소 줄의 + / ✓, 직접 추가, 맨 아래 "일정 만들기".
// 지도는 그 도시의 후보·고른 핀(범주 칩에 들지 않는 핀은 흐리게), 핀을 누르면 목록의 그 줄을 펼친다. 보기 상태(추천/전체, 검색어, 범주 칩, 추천 기준)는 nav2.explore에 기억한다.
// 6단계: 숙박 모드(stay.js). 숙박 합계와 기간 일치, 박 수 띠, 도시 줄(순서 ▲▼, 추천 구역, 박 수 − +), 전체 일정 대안, 맨 아래 "일정 다시 만들기".
// 지도는 고른 도시(nav2.stayCity, 처음은 첫 여행지)의 추천 숙박 구역 원과 고른 장소 점, 대안의 머리를 누르면 그 안의 경로(개요 지도).
// 일정을 만든 뒤 박 수·순서가 바뀌어도 일정 모드 칸과 "일정 다시 만들기"에 점을 찍는다(controller.dayDrift).
// 7단계: 여행 만들기·고치기 시트(trip.js). 기간(달력 띠), 인원, 취향, 여행지(지도의 도시 점을 누른 채 확인 → 떼면 고름, 목록에서 찾기), 더 정하기(공항·여행 형태),
// 취향에 맞는 도시, 맨 아래 "일정 만들기"(처음)·"일정 다시 만들기"(고치기). 여행이 없으면(처음 쓰는 사람) 앱을 열 때 이 시트가 지도 위에 열린 채 시작하고
// 왼쪽 위 단추는 "새 여행"이다. 만들기를 누를 때까지는 시트를 닫지 않는다. 다 만들면 일정 모드 개요로 간다. 지도는 여행지 고르기(mapmodel.pickScene).
// 8단계: 메뉴 시트(menu.js). 오른쪽 위 메뉴 단추에서 내려오는 판 한 장에 묶음 머리(공유, 여행 저장소, 서브 수립자, 데이터와 출처, 앱 정보)를 두고 그 자리에서 펼친다.
// 1판 S7 공유·S8 설정의 기능을 옮겼다. 저장 상태(저장 안 된 변경, 오래됨, 충돌, 메인의 대기 제안)는 메뉴 단추의 점과 메뉴 머리의 한 줄로 보인다(menumodel.syncStatus).
// 공유 링크로 열었는데 Key가 없으면 메뉴를 열고 여행 저장소 묶음을 펼친다. 브라우저 확인 창은 쓰지 않는다(모두 확인 시트).
// 9단계: 넓은 화면 배치(layoutmodel.js, 문서 04 4절). 600px 미만은 지금과 같고, 600~1023px은 2열(왼쪽 지도, 오른쪽 시트 판), 1024px 이상은 3열(왼쪽 지도와 일정 모드의 날짜 띠,
// 가운데 시트, 오른쪽 장소 설명·비용(숙박 모드는 전체 일정 대안), 모드 구분 단추는 화면 위 가운데). 여행 시트는 3열에서 오른쪽 자리에 두고 지도가 왼쪽·가운데를 함께 쓴다.
// 작은 시트(확인·메뉴)는 넓은 화면에서 가운데 카드로 뜬다(CSS). 키보드: 덮개를 닫으면 연 단추로 초점을 돌리고, 메뉴가 열린 동안 Tab은 메뉴 단추와 메뉴 판 안에서만 돈다.
// 모드를 바꿔도 펼친 설명이 남는다(nav2.switchMode2). 하루 안 순서 바꾸기·끌어 놓기는 plan.js.
// 10단계(D-078): 2판이 기본 화면이다(main.js. 1판 화면 코드는 T-083에서 지웠다). 여행 이름(trip.name, 비우면 자동 이름), 고른 장소가 없을 때 "장소 고르러 가기"(여행 시트·개요·숙박 모드 → 장소 모드),
// 숙박 구역만 바꿔도 "일정 다시 만들기" 점(controller.zoneDrift). 뒤로 가기는 여행 시트·메뉴를 닫고(덮개), 고른 날짜를 다시 누르면 개요로 간다(DateStrip, 문서 03 4.1).
import { html, useEffect, useMemo, useRef, useState } from "../lib.js";
import { useTripController } from "./controller.js";
import { applyNav2, navToHash2, hashToNav2, isNewEntry2, sanitizeNav2, saveNav2, initialNav2, pendingNav2, restoreNav2, switchMode2, listKey2 } from "../state/nav2.js";
import { Sheet, SHEET_RULE, ModeSwitch, TripFab, MenuFab, MapButton, Toast, ConfirmSheet, ProposalSheet, DateStrip } from "./components.js";
import { layoutOf, columns, slotsFor } from "./layoutmodel.js";
import { Icon, CompassRose } from "./icons.js";
import { dayRuns, cityRows, tripLabel, localName } from "./model.js";
import { TripMap } from "./map2.js";
import { overviewScene, dayScene } from "./mapmodel.js";
import { Overview, DayView, PlanSheets, usePlanUi, itinDayOf, PlanSide, CostCard } from "./plan.js";
import { usePlacesView, PlacesView, PlacesFooter, PlacesSide } from "./places.js";
import { useStayView, StayView, StaySide } from "./stay.js";
import { altRows, driftState } from "./staymodel.js";
import { useTripView, TripSheet, TripFooter } from "./trip.js";
import { tripAction, ACTION_LABEL } from "./tripmodel.js";
import { destName } from "../data/dest.js";
import { placeName } from "../data/places.js";
import { KIND_LABEL, MEMO_MAX } from "../engines/e7/proposals.js";
import { MenuPanel, sheetDocOf } from "./menu.js";
import { SheetDoc } from "./sheetdoc.js";
import { syncStatus, stampText } from "./menumodel.js";

/** 키보드 초점을 받을 수 있는 것(메뉴 판의 Tab 돌기) */
const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const viewW = () => (typeof innerWidth === "number" && innerWidth > 0 ? innerWidth : 390);

/**
 * 저장 충돌(흙빛 경고와 선택지, 8단계). T-078 9단계(문서 04 10절): 열리면 첫 단추로 초점을 옮기고 Tab은 이 상자 안에서만 돈다.
 * 고를 때까지 닫지 않는다(Esc로 닫지 않는다: 둘 가운데 하나를 골라야 저장을 이어 간다)
 */
function ConflictDialog({ t }) {
  const ref = useRef(null);
  useEffect(() => { const b = ref.current && ref.current.querySelector("button"); if (b) b.focus({ preventScroll: true }); }, []);
  const onKeyDown = (e) => {
    if (e.key !== "Tab" || !ref.current) return;
    const items = [...ref.current.querySelectorAll(FOCUSABLE)]; if (!items.length) return;
    const i = items.indexOf(document.activeElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); items[items.length - 1].focus(); } else if (!e.shiftKey && i === items.length - 1) { e.preventDefault(); items[0].focus(); }
  };
  return html`<section class="u2-dialog" ref=${ref} role="dialog" aria-modal="true" aria-labelledby="u2-conflict-title" onKeyDown=${onKeyDown}>
    <h2 id="u2-conflict-title">저장 충돌</h2>
    <p class="u2-warnline"><${Icon} name="alert" size=${16} /><span>다른 기기에서 먼저 저장했습니다${t.conflict.date ? ` (${stampText(t.conflict.date)})` : ""}. 어떻게 할까요?</span></p>
    <div class="u2-actions">
      <button type="button" class="u2-btn is-primary" onClick=${t.conflictLoadLatest}>최신 불러오기(내 변경은 기기에 보존)</button>
      <button type="button" class="u2-btn is-quiet" onClick=${t.conflictOverwrite}>덮어쓰기</button>
    </div>
  </section>`;
}


export function App2({ data, loader }) {
  const goRef = useRef(null);
  const [menuGroup, setMenuGroup] = useState(null); // 메뉴에서 펼친 묶음(T-078 8단계). 메뉴를 닫으면 접는다
  const [docOpen, setDocOpen] = useState(false); // 일정표 화면(T-111, D-104. sheetdoc.js). 메뉴의 "일정표 보기"로 열고, 주소는 바꾸지 않는다
  // 확인 시트(T-078 3단계: 브라우저 confirm·alert 대신). ask()는 질문을 띄우고 고른 답(참·거짓)을 돌려준다
  // alt를 주면 세 번째 선택지(답은 "alt", T-078 6단계 대안 적용의 "배치 풀고 적용")
  const [dialog, setDialog] = useState(null);
  const ask = (o) => new Promise((resolve) => setDialog({ ok: "확인", cancel: "그만두기", ...o, resolve }));
  const answer = (v) => { const d = dialog; setDialog(null); if (d && d.resolve) d.resolve(v); };
  const puiRef = useRef(null); // 일정 모드의 동작(아래 usePlanUi). 컨트롤러의 알림 단추가 개요의 목록을 펼칠 때 쓴다(T-119)
  const t = useTripController(data, loader, {
    // 1판: 일정표 탭. 장소 모드에서 만들었으면 펼친 장소를 접고 일정 모드로 간다(T-078 5단계)
    onGenerated: () => goRef.current && goRef.current({ mode: "plan", overlay: null, ...(navRef.current && navRef.current.mode !== "plan" ? { place: null } : {}) }),
    onShowOverflow: () => puiRef.current && puiRef.current.actions.showOverflow(), // 만든 뒤 알림의 "보기"(T-119): 개요의 날짜에 들지 못한 장소를 펼친다
    // 1판: 화면에서 따로 고른 추천 기준을 지워 안의 기준이 쓰이게 한다(1판 app.js applyAlt의 go({explore: {balance: null}}))
    onAltApplied: () => goRef.current && goRef.current({ explore: { balance: null } }, { replace: true, auto: true }),
    onNeedKey: () => { setMenuGroup("repo"); if (goRef.current) goRef.current({ overlay: "menu" }, { replace: true }); }, // 1판: 설정 탭. 2판에서 설정은 메뉴의 여행 저장소 묶음에 있다
    onAlert: (text) => setDialog({ title: "일정을 만들지 못했습니다", text, ok: "확인", cancel: null, warn: true }), // 1판: alert
    confirm: (o) => ask(o), // 1판의 브라우저 확인 창 대신 확인 시트: 여행지 빼기(T-078 7단계), 고른 장소 지우기·덮어쓰기(T-078 8단계)
  });
  const plan = t.plan, trip = plan.trip;
  const cityIds = trip.cities || [];
  const dayCount = t.days.length;
  const hasTrip = cityIds.length > 0 && dayCount > 0;
  // 새 여행(T-078 7단계): 앱을 열 때 여행(기간과 여행지)이 없으면 여행 만들기 시트로 시작하고, "일정 만들기"를 누를 때까지 그 시트를 둔다
  const [newTrip, setNewTrip] = useState(() => !hasTrip);
  const forced = newTrip || !hasTrip; // 여행 시트를 닫을 수 없는 상태(뒤에 보일 여행이 없거나 만드는 중)
  const forcedRef = useRef(forced); forcedRef.current = forced;
  const catIds = useMemo(() => (data.categories || []).map((c) => c.id), [data.categories]);
  const ctx = { dayCount, cityIds, hasPlace: (id) => !!t.getPlace(id), catIds };
  const ctxRef = useRef(ctx); ctxRef.current = ctx;

  // --- 화면 위치: 주소(#...)와 기기(nav2)에 적는다 ---
  const [nav, setNavState] = useState(() => initialNav2(localStorage, location.hash, ctx));
  const navRef = useRef(nav); navRef.current = nav;
  // 처음 주소에서 지금은 쓸 수 없어 빠진 날짜·도시·펼침(계획이나 도시 파일을 읽기 전). 읽은 뒤 되살리고, 사용자가 다른 곳으로 가면 잊는다
  const pendingRef = useRef(undefined);
  if (pendingRef.current === undefined) pendingRef.current = pendingNav2(hashToNav2(location.hash), nav);
  const overlayPushed = useRef(false); // 이 화면에서 덮개를 열며 방문 기록을 남겼는가(닫을 때 뒤로 가기로 지운다)
  const afterPop = useRef(null); // 뒤로 가기로 덮개를 닫은 뒤 이어서 옮길 자리(여행 시트의 "일정 만들기" → 개요)
  const commit = (next, how) => {
    navRef.current = next; setNavState(next); saveNav2(localStorage, next);
    const h = navToHash2(next);
    if (how && h !== location.hash) { try { history[how](null, "", location.pathname + location.search + h); } catch {} }
  };
  /**
   * 화면 위치를 바꾼다. 모드·날짜가 바뀌거나 덮개를 열 때만 방문 기록에 남긴다(nav2.isNewEntry2).
   * 모드·날짜·도시·펼침을 바꾸면 처음 주소에서 되살릴 값을 잊는다(사용자가 고른 자리가 먼저다). auto: 앱이 스스로 맞추는 바뀜(잊지 않는다)
   */
  const go = (patch, { replace = false, auto = false } = {}) => {
    const cur = navRef.current;
    if (!auto && patch && ["mode", "day", "city", "place"].some((k) => k in patch)) pendingRef.current = null;
    const next = sanitizeNav2(applyNav2(cur, patch), ctxRef.current);
    const push = !replace && isNewEntry2(cur, next);
    overlayPushed.current = !!next.overlay && (push ? next.overlay !== cur.overlay : overlayPushed.current);
    commit(next, push ? "pushState" : "replaceState");
  };
  goRef.current = go;
  /** 덮개 닫기: 열 때 남긴 방문 기록이 있으면 뒤로 가기로 닫아 기록이 쌓이지 않게 한다 */
  const closeOverlay = () => {
    if (!navRef.current.overlay) return;
    if (overlayPushed.current) { overlayPushed.current = false; history.back(); }
    else go({ overlay: null }, { replace: true });
  };
  useEffect(() => {
    try { history.replaceState(null, "", location.pathname + location.search + navToHash2(navRef.current)); } catch {}
    const onPop = () => {
      const p = hashToNav2(location.hash); if (!p) return;
      overlayPushed.current = false; setDayFlash(null); pendingRef.current = null;
      commit(sanitizeNav2(applyNav2(navRef.current, p), ctxRef.current), null);
      if (afterPop.current) { const a = afterPop.current; afterPop.current = null; go(a); }
    };
    // Esc는 덮개를 닫는다. 새 여행을 만드는 중의 여행 시트는 닫지 않는다
    // 메뉴가 열린 동안 Tab은 메뉴 단추(닫기)와 메뉴 판 안에서만 돈다(T-078 9단계, 문서 04 10절). 작은 시트가 위에 떠 있으면 그 시트가 맡는다
    const onKey = (e) => {
      if (e.key === "Escape" && navRef.current.overlay && !(forcedRef.current && navRef.current.overlay === "trip")) { e.preventDefault(); closeOverlay(); return; }
      if (e.key !== "Tab" || navRef.current.overlay !== "menu" || document.querySelector(".ui2 .u2-small")) return;
      const fab = document.querySelector(".ui2 .u2-fab-menu"), panel = document.querySelector(".ui2 .u2-menu");
      if (!fab || !panel) return;
      const items = [fab, ...panel.querySelectorAll(FOCUSABLE)].filter((x) => x.getClientRects().length > 0);
      const i = items.indexOf(document.activeElement);
      e.preventDefault();
      items[i < 0 ? (e.shiftKey ? items.length - 1 : 0) : (i + (e.shiftKey ? -1 : 1) + items.length) % items.length].focus();
    };
    addEventListener("popstate", onPop); addEventListener("keydown", onKey);
    return () => { removeEventListener("popstate", onPop); removeEventListener("keydown", onKey); };
  }, []);
  // 여행지나 기간이 바뀌어 보던 날짜·도시가 없어졌으면 다듬는다
  useEffect(() => {
    const cur = navRef.current, next = sanitizeNav2(cur, ctxRef.current);
    if (navToHash2(next) !== navToHash2(cur) || next.city !== cur.city || next.stayCity !== cur.stayCity) commit(next, "replaceState");
  }, [cityIds.join(","), dayCount]);
  // 장소 모드는 도시가 있어야 한다: 고른 도시가 없으면 첫 여행지
  useEffect(() => { if (nav.mode === "places" && !nav.city && cityIds.length && !nav.overlay) go({ city: cityIds[0] }, { replace: true, auto: true }); }, [nav.mode, nav.city, nav.overlay, cityIds.join(",")]);

  // --- 화면에 보일 값 ---
  const cityName = (id) => { const c = t.cityById(id); return c ? destName(c) : id; };
  const names = cityIds.map(cityName);
  const label = tripLabel(names, trip.start && trip.end ? dayCount : 0, trip.name); // 붙인 이름이 있으면 그 이름, 없으면 자동 이름(D-078 E1)
  const runs = dayRuns(t.days);
  const rows = cityRows(cityIds, t.days, t.nightsOf, t.dayTrips, t.passTrips); // 당일치기 여행지의 줄에는 본거지가, 들렀다 가는 곳의 줄에는 다음 숙박지가 적힌다(D-131, D-163)
  // 일정을 만든 뒤 고른 장소, 날짜별 여행지(박 수·순서), 숙박 구역(D-078 E11)이 달라졌다(문서 03 4.1의 점)
  const drifted = driftState(t).any;
  const overlay = nav.overlay;
  const tripOpen = overlay === "trip" || forced; // 여행 만들기·고치기 시트(덮개). 새 여행을 만드는 중이면 메뉴를 열어도 그 아래에 둔다
  // 넓은 화면 배치(T-078 9단계): 화면 폭으로 폰·2열·3열을 고르고, 내용의 자리(slots)를 정한다
  const [vw, setVw] = useState(viewW);
  useEffect(() => { const on = () => setVw(viewW()); addEventListener("resize", on); return () => removeEventListener("resize", on); }, []);
  const layout = layoutOf(vw), cols = columns(vw), wide = layout !== "phone";
  const slots = slotsFor(layout, { mode: nav.mode, trip: tripOpen, hasTrip });
  const colVars = !cols ? {} : cols.layout === "three" ? { "--pad": cols.pad + "px", "--gap": cols.gap + "px", "--lw": cols.left + "px", "--mw": cols.mid + "px", "--rw": cols.right + "px" } : { "--pad": cols.pad + "px", "--gap": cols.gap + "px", "--pw": cols.panel + "px" };
  // 여행 시트(T-078 7단계): 시트·지도(여행지 고르기)·맨 아래 단추가 같이 쓰는 값
  const tv = useTripView({ t, cities: data.cities, active: tripOpen });
  // 새 여행을 만드는 중에는 여행 시트를 닫지 않는다(덮개가 비면 다시 연다)
  // 지금 위치(navRef)로 본다: 같은 때 앱을 열며 메뉴를 연 경우(공유 링크에 Key가 없을 때, T-078 8단계) 그린 때의 값(nav)은 아직 덮개가 없어 메뉴를 여행 시트로 덮어썼다
  useEffect(() => { if (forced && !navRef.current.overlay) go({ overlay: "trip", place: null }, { replace: true, auto: true }); }, [forced, nav.overlay]);
  // 저장소에서 계획을 읽어 와(공유 링크) 여행이 생기면 새 여행이 아니다: 시트를 닫고 그 여행을 본다. 이 시트에서 사용자가 고친 것이 있으면(만드는 중) 그대로 둔다
  useEffect(() => {
    if (!(newTrip && hasTrip && !tv.edited.current)) return;
    setNewTrip(false);
    if (navRef.current.overlay === "trip") go({ overlay: null }, { replace: true, auto: true });
  }, [hasTrip]);
  /** 여행 시트를 닫고 patch 자리로 간다. 시트를 열며 방문 기록을 남겼으면 뒤로 가기로 닫은 뒤 옮긴다(기록이 쌓이지 않게) */
  const leaveTrip = (patch) => {
    if (overlayPushed.current && navRef.current.overlay === "trip") { overlayPushed.current = false; afterPop.current = patch; history.back(); }
    else go({ ...patch, overlay: null }, { replace: true });
  };
  /**
   * 여행 시트 맨 아래 "일정 만들기"·"일정 다시 만들기"(문서 03 3절·4.3): 입력을 확인하고(1판 S1의 검증) 일정 모드 개요로 간다.
   * 일정이 있으면 다시 만들고(되돌리기 알림, 장소·숙박 모드의 "일정 다시 만들기"와 같다), 일정이 없고 고른 장소가 있으면 만든다(1판 "일정 생성").
   * 고른 장소가 없으면(새 여행) 단추가 "장소 고르러 가기"이고 장소 모드로 보낸다(D-078 E8, 1판 S1의 "장소 고르러 가기"). 도시는 보던 도시(여행지에 있으면), 없으면 첫 여행지
   */
  const makeTrip = async () => {
    if (!t.canEdit) { t.deny(); return; }
    if (t.genBusy || !tv.check()) return;
    const act = tripAction({ hasItinerary: !!t.getPlan().itinerary, selectionCount: t.getPlan().selection.length });
    setNewTrip(false);
    if (act === "pick") {
      const dests = t.getPlan().trip.cities || [], cur = navRef.current.city;
      leaveTrip({ mode: "places", day: null, place: null, city: cur && dests.includes(cur) ? cur : dests[0] || null });
      t.notify("여행을 만들었습니다. 가 볼 곳을 고른 뒤 맨 아래 \"일정 만들기\"를 누르세요.");
      return;
    }
    leaveTrip({ mode: "plan", day: null, place: null });
    if (act === "regen") await t.withUndoAsync(() => `일정을 다시 만들었습니다. ${t.genNote()}`.trim(), () => t.runGenerate());
    else { await t.runGenerate(); t.announceGen(); }
  };
  /** 고른 장소가 없을 때의 "장소 고르러 가기"(D-078 E8): 일정 모드 개요·숙박 모드의 맨 아래 단추. 모드 구분 단추의 "장소"와 같다(모드마다 기억한 자리) */
  const toPlaces = () => go(switchMode2(navRef.current, "places"));
  /** 새 여행을 만드는 중에 왼쪽 위 "새 여행"을 누르면 시트 맨 위로(닫을 수 없다, 시안 B2) */
  const tripTop = () => { const sc = typeof document !== "undefined" && document.querySelector(".ui2 .u2-sheet .u2-scroll"); if (sc) try { sc.scrollTo({ top: 0, behavior: "smooth" }); } catch { sc.scrollTop = 0; } };
  // 날짜를 고른 순간의 반짝임(문서 04 7절). 사용자가 고를 때만 값을 바꾸고, 뒤로 가기로 바뀐 날에는 비운다
  const [dayFlash, setDayFlash] = useState(null);
  const flashSeq = useRef(0);
  const pickDay = (n) => { if (n) { flashSeq.current += 1; setDayFlash(flashSeq.current); } else setDayFlash(null); go({ mode: "plan", day: n, place: null }); };
  /** 그 날로 가서 장소를 펼친다(개요의 확인 필요 칩) */
  const openPlace = (n, id) => { flashSeq.current += 1; setDayFlash(flashSeq.current); go({ mode: "plan", day: n, place: id }); };
  /**
   * 블록·지도 핀: 주소에 /p/장소 ID를 붙이거나 뗀다(펼침은 방문 기록을 고쳐 쓴다, nav2.isNewEntry2).
   * 시트를 낮게 내려 두었으면 펼칠 때 기본 높이로 올린다(낮은 시트에서는 펼친 설명이 보이지 않는다)
   */
  const togglePlace = (id) => { const cur = navRef.current, open = cur.place !== id; go({ place: open ? id : null, ...(open && cur.sheet === "low" ? { sheet: "auto" } : {}) }); };
  /** 펼친 설명 안에서 다른 장소를 펼친다(대안 장소, 돌아가기). 같은 장소면 그대로 둔다 */
  const showPlace = (id) => { if (id && navRef.current.place !== id) go({ place: id }); };
  // 일정 모드의 메뉴 시트와 동작(plan.js)
  const editTimesRef = useRef(null); // 여행 시트를 "더 정하기"를 펼친 채로 연다(일정의 "시각 넣기", D-116). 여행 시트의 상태(tv)는 아래에서 만든다
  const pui = usePlanUi(t, { go: (...a) => goRef.current(...a), ask, getNav: () => navRef.current, editTimes: () => editTimesRef.current && editTimesRef.current() });
  editTimesRef.current = () => { go({ overlay: "trip", place: null, ...(navRef.current.sheet === "low" ? { sheet: "auto" } : {}) }); tv.setMore(true); setTimeout(() => { const el = document.getElementById("u2-more"); if (el && el.scrollIntoView) el.scrollIntoView({ block: "start" }); }, 350); };
  puiRef.current = pui;
  const day = nav.day && t.days[nav.day - 1] ? nav.day : null; // 계획이 막 바뀌어 아직 다듬기 전이면 개요로 본다
  /** 모드 단추: 덮개가 열린 채 지금 모드를 누르면 덮개만 닫는다 */
  const onMode = (k) => (overlay && k === nav.mode ? closeOverlay() : go(switchMode2(navRef.current, k))); // 펼친 설명은 모드마다 기억했다가 돌아오면 되살린다(T-078 9단계)

  // --- 지도 장면(2단계): 일정 모드에서 날짜를 고르면 그날 지도, 그 밖에는 여행 개요(전체 경로) ---
  // 식당·카페처럼 도시 파일(2등급)에 있는 장소는 그 도시 파일을 읽어야 좌표를 안다. 읽는 동안은 지도를 기다리게 한다
  const [tier2Done, setTier2Done] = useState(() => new Set());
  /** 바탕 지도에서 감출 그 도시의 원어 이름들 */
  const baseNames = (id) => { const n = (t.cityById(id) || {}).n || {}; return [n.local, n.es, n.en, n.ca, n.eu, n.gl].filter(Boolean); };
  // 장소 모드(T-078 5단계): 시트와 지도가 같이 쓰는 값. 도시 파일(2등급)을 읽으면 처음 주소의 펼침을 되살릴 수 있게 알린다
  const pv = usePlacesView({ t, tier1: data.tier1, cityId: nav.city, explore: nav.explore || {}, active: hasTrip && !tripOpen && nav.mode === "places",
    onLoaded: (id) => setTier2Done((s) => (s.has(id) ? s : new Set([...s, id]))) });
  // 숙박 모드(T-078 6단계): 고른 도시(nav2.stayCity, 없거나 여행지에서 빠졌으면 첫 여행지)의 숙박 구역과 대안의 경로
  const stayCityId = nav.stayCity && cityIds.includes(nav.stayCity) ? nav.stayCity : cityIds[0] || null;
  const sv = useStayView({ t, cityId: stayCityId, active: hasTrip && !tripOpen && nav.mode === "stay", tier2Ready: !!stayCityId && tier2Done.has(stayCityId) });
  let mapScene = null;
  if (tripOpen) mapScene = tv.scene; // 여행 시트: 여행지 고르기 지도(T-078 7단계)
  else if (hasTrip) {
    const dd = nav.mode === "plan" && day ? t.days[day - 1] : null;
    if (nav.mode === "places" && pv.active) {
      mapScene = { ...pv.scene, hideNames: baseNames(nav.city) }; // 바탕 지도의 같은 도시 이름은 감춘다(가장자리 이름표·핀 이름표와 겹치지 않게)
    } else if (nav.mode === "stay" && sv.active) {
      // 대안의 머리를 누르면 그 안의 경로(여행 순서·박 수·이동 시간)를 개요 지도로, 아니면 고른 도시의 추천 숙박 구역
      // T-078 9단계: 지금 경로(rows)를 옅게 겹쳐 견준다(mapmodel ghostRows)
      mapScene = sv.previewAlt
        ? overviewScene({ rows: altRows(sv.previewAlt), cityOf: t.cityById, nameOf: cityName, localOf: (id) => localName(t.cityById(id)), legOf: t.interLeg, namesOf: baseNames, ghostRows: rows })
        : { ...sv.scene, hideNames: baseNames(sv.cityId) };
    } else if (dd) {
      const c = t.cityById(dd.cityId);
      const it = itinDayOf(plan, dd.date);
      mapScene = dayScene({ n: day, city: c ? { id: c.id, name: destName(c), local: localName(c), lat: c.lat, lon: c.lon } : null, itineraryDay: it, getPlace: t.getPlace, nameOf: placeName, hideNames: baseNames(dd.cityId) });
      if (mapScene.missing && !tier2Done.has(dd.cityId)) mapScene.pending = true;
    } else {
      mapScene = overviewScene({ rows, cityOf: t.cityById, nameOf: cityName, localOf: (id) => localName(t.cityById(id)), legOf: t.interLeg, namesOf: baseNames });
    }
  }
  // 도시 파일을 읽어야 하는 도시: 하루 지도의 좌표를 모르는 핀, 숙박 모드에서 정보를 읽지 못한 고른 장소(고른 도시의 파일만 읽는다)
  const missingCity = mapScene && mapScene.kind === "day" && mapScene.missing && !tier2Done.has(t.days[day - 1].cityId) ? t.days[day - 1].cityId
    : nav.mode === "stay" && sv.active && sv.needTier2 ? sv.cityId : null;
  useEffect(() => {
    if (!missingCity) return;
    let live = true;
    t.loader.tier2(missingCity).catch(() => {}).then(() => { if (live) setTier2Done((s) => new Set([...s, missingCity])); });
    return () => { live = false; };
  }, [missingCity]);
  // 처음 주소의 날짜·도시·펼침 되살리기(T-078 4단계, 3단계 보고의 "공유 링크의 날짜·펼침이 사라짐"): 계획을 읽었거나(날짜 수·여행지가 바뀜)
  // 도시 파일을 읽어(2등급 장소) 그 값을 쓸 수 있게 되면 바꾼다. 아직 못 쓰는 부분은 남겨 두고 다음에 다시 본다
  useEffect(() => {
    const pend = pendingRef.current; if (!pend || !hasTrip) return;
    const cur = navRef.current, r = restoreNav2(cur, pend, ctxRef.current);
    pendingRef.current = r.rest;
    if (navToHash2(r.nav) !== navToHash2(cur) || r.nav.city !== cur.city || r.nav.mode !== cur.mode) commit(r.nav, "replaceState");
  }, [cityIds.join(","), dayCount, tier2Done.size, hasTrip]);
  /** 개요 지도에서 도시를 누르면 그 도시의 첫날로 */
  const onMapCity = (id) => { const r = rows.find((x) => x.cityId === id); if (r && r.first) pickDay(r.first); };
  /**
   * 지도 핀: 그 장소를 펼친다(일정 모드는 블록, 장소 모드는 목록의 줄. 시트가 그 줄로 옮긴다).
   * 장소 모드에서 고른 범주 칩에 들지 않아 흐린 핀을 누르면 범주 칩을 풀고 펼친다(시안 B2 togglePlace)
   */
  const onMapPin = (id) => {
    const cur = navRef.current, ex = cur.explore || {};
    if (cur.mode === "places" && ex.cat && cur.place !== id) {
      const p = t.getPlace(id);
      if (p && !(p.cat || []).includes(ex.cat)) { go({ explore: { cat: null }, place: id, ...(cur.sheet === "low" ? { sheet: "auto" } : {}) }); return; }
    }
    togglePlace(id);
  };

  // --- 시트 내용 ---
  let sheetLabel = "여행 일정", frac = SHEET_RULE.base, fit = false, body, footer = null;
  if (tripOpen) {
    // 여행 만들기·고치기(T-078 7단계): 시트는 62%, "더 정하기"를 펼치거나 "목록에서 찾기"를 누르면 82%(문서 04 4절, 펼침 최대 82%. T-086: "목록에서 찾기"는 맨 아래 "모든 여행지"로 내려간다)
    sheetLabel = newTrip ? "새 여행 만들기" : "여행 고치기"; frac = tv.more || tv.find ? SHEET_RULE.open : SHEET_RULE.base;
    body = html`<${TripSheet} t=${t} v=${tv} airports=${data.airports || []} cities=${data.cities} regions=${data.regions || []} newTrip=${newTrip} ask=${ask} />`;
    if (t.canEdit) footer = html`<${TripFooter} t=${t} v=${tv} onMake=${makeTrip} />`;
  } else if (nav.mode === "plan" && day) {
    // 하루 일정은 내용에 맞추되 최대 66%, 장소를 펼치면 내용에 맞추되 최대 82%(문서 04 4절). 접으면 66%로 돌아간다
    frac = nav.place ? SHEET_RULE.open : SHEET_RULE.day; fit = true; sheetLabel = `${day}일째 일정`;
    body = html`<${DayView} t=${t} n=${day} runs=${runs} cityName=${cityName} pickDay=${pickDay} flash=${dayFlash} place=${nav.place} onToggle=${togglePlace} onShow=${showPlace} openPlace=${openPlace} pui=${pui} side=${slots.right} />`;
  } else if (nav.mode === "plan") {
    body = html`<${Overview} t=${t} runs=${runs} rows=${rows} cityName=${cityName} pickDay=${pickDay} openPlace=${openPlace} pui=${pui} side=${slots.right} />`;
  } else if (nav.mode === "places") {
    // 장소 모드(T-078 5단계): 시트는 62%, 장소를 펼치면 82%(문서 04 4절. 목록이 길어 내용 맞춤은 쓰지 않는다)
    sheetLabel = "장소"; frac = nav.place ? SHEET_RULE.open : SHEET_RULE.base;
    body = html`<${PlacesView} t=${t} nav=${nav} v=${pv} go=${go} onToggle=${togglePlace} onShow=${showPlace} ask=${ask} cityRows=${rows} cityName=${cityName} side=${slots.right} />`;
  } else {
    // 숙박 모드(T-078 6단계): 시트는 62%(문서 04 4절)
    sheetLabel = "숙박";
    body = html`<${StayView} t=${t} sv=${sv} go=${go} ask=${ask} cityName=${cityName} side=${slots.right} />`;
  }
  // 일정이 아직 없으면 시트 맨 아래에 "일정 만들기" 하나(문서 04 4절: 아래 고정 단추는 시트 안 맨 아래에 하나만). 1판 S5의 "일정 생성"
  // 고른 장소도 없으면 "장소 고르러 가기"(D-078 E8)로 장소 모드에 보낸다
  if (hasTrip && !tripOpen && !overlay && nav.mode === "plan" && !plan.itinerary && t.canEdit) {
    footer = plan.selection.length === 0
      ? html`<button type="button" class="u2-btn is-primary u2-btn-wide" onClick=${toPlaces}><${Icon} name="pin" size=${18} />${ACTION_LABEL.pick}</button>`
      : html`<button type="button" class="u2-btn is-primary u2-btn-wide" disabled=${t.genBusy} onClick=${pui.actions.generate}>${t.genBusy ? "만드는 중…" : ACTION_LABEL.generate}</button>`;
  }
  // 장소 모드의 맨 아래: "일정 만들기" 또는 "일정 다시 만들기"(문서 03 4.3. 1판 S3의 "일정 만들기 ▶"). 고를 때까지는 누를 수 없다
  if (hasTrip && !tripOpen && !overlay && nav.mode === "places" && t.canEdit) footer = html`<${PlacesFooter} t=${t} pui=${pui} />`;
  // 숙박 모드의 맨 아래: "일정 다시 만들기"(문서 03 4.3. 일정이 없으면 "일정 만들기", 고른 장소도 없으면 "장소 고르러 가기"). 장소 모드와 같은 단추(바뀐 내용이 있으면 점)
  if (hasTrip && !tripOpen && !overlay && nav.mode === "stay" && t.canEdit) footer = html`<${PlacesFooter} t=${t} pui=${pui} onPick=${toPlaces} />`;
  const scrollKey = listKey2(nav, { trip: tripOpen, day }); // 모드별 목록 위치의 열쇠(nav2, T-078 9단계에서 옮김)

  // 메뉴가 열리면 제목으로 초점을 옮긴다(키보드·읽기 프로그램). 닫으면 펼친 묶음을 접는다(다음에 열 때 묶음 머리만 보인다)
  const menuHead = useRef(null);
  const prevOverlay = useRef(overlay);
  useEffect(() => {
    if (overlay === "menu" && menuHead.current) menuHead.current.focus({ preventScroll: true });
    if (prevOverlay.current === "menu" && overlay !== "menu") { setMenuGroup(null); setDocOpen(false); } // 닫힐 때만(열면서 고른 묶음은 지우지 않는다: Key가 없을 때의 여행 저장소). 메뉴에서 연 일정표도 같이 닫는다(뒤로 가기)
    // 덮개를 닫으면 초점을 연 단추로 돌려준다(T-078 9단계, 문서 04 10절). 닫힌 덮개 안에 있던 초점은 사라져 문서 맨 앞으로 갔다
    const lost = typeof document !== "undefined" && (!document.activeElement || document.activeElement === document.body || !document.activeElement.isConnected);
    if (lost && prevOverlay.current && prevOverlay.current !== overlay) {
      const b = document.querySelector(prevOverlay.current === "menu" ? ".ui2 .u2-fab-menu" : ".ui2 .u2-fab-trip");
      if (b) b.focus({ preventScroll: true });
    }
    prevOverlay.current = overlay;
  }, [overlay]);
  // 저장 상태(T-078 8단계): 메뉴 단추의 점(파랑: 저장 안 된 변경·대기 제안, 흙빛: 충돌·오래됨)
  const sstat = syncStatus({ connected: !!t.sync.connected, dirty: !!t.sync.dirty, stale: !!t.sync.stale, conflict: !!t.conflict, role: t.role, pending: t.pendingCount || 0 });

  const modeSwitch = hasTrip && !newTrip && html`<${ModeSwitch} mode=${tripOpen ? null : nav.mode} dots=${{ plan: drifted }} onMode=${onMode} />`;
  const mapLabel = mapScene && mapScene.kind === "pick" ? `지도: 여행지 고르기. 도시 점을 누른 채 이름을 보고 떼면 고릅니다. 시트의 "목록에서 찾기"로도 고를 수 있습니다` : mapScene && mapScene.kind === "day" ? `지도: ${day}일째 장소` : mapScene && mapScene.kind === "places" ? `지도: ${pv.city ? destName(pv.city) : ""} 가 볼 곳` : mapScene && mapScene.kind === "stay" ? `지도: ${cityName(sv.cityId)} 추천 숙박 구역` : nav.mode === "stay" && sv.previewAlt ? `지도: ${sv.previewAlt.title}의 경로와 지금 경로` : "지도: 여행 경로";
  const closePlace = () => go({ place: null });
  // 넓은 화면 3열의 오른쪽 열(T-078 9단계): 일정·장소 모드는 펼친 장소 설명(문서 03 4.2), 숙박 모드는 전체 일정 대안. 아래에 예상 비용
  const rightCol = slots.right && hasTrip && html`<aside class="u2-rcol" aria-label=${nav.mode === "stay" ? "전체 일정 대안과 예상 비용" : "장소 설명과 예상 비용"}>
    ${nav.mode === "plan" ? html`<${PlanSide} t=${t} n=${day} place=${nav.place} onShow=${showPlace} onClose=${closePlace} openPlace=${openPlace} />`
      : nav.mode === "places" ? html`<${PlacesSide} t=${t} id=${nav.place} onShow=${showPlace} onClose=${closePlace} />`
      : html`<${StaySide} t=${t} sv=${sv} ask=${ask} cityName=${cityName} />`}
    <${CostCard} t=${t} />
  </aside>`;
  const sheetDocNow = docOpen ? sheetDocOf(t, data) : null; // 일정이 없어지면 null이 되어 화면도 사라진다
  const rootCls = "ui2" + (overlay === "menu" ? " is-menu" : "") + (layout === "two" ? " is-w2" : layout === "three" ? " is-w3" : "") + (slots.trip ? " is-tripwide" : "") + (footer ? " has-foot" : "") + (slots.dates === "left" && hasTrip ? " has-ldates" : "");

  // 차례(키보드 Tab과 읽기 프로그램): 위 단추 → 모드 구분 → 시트 → 오른쪽 열 → 날짜 띠(3열) → 지도. 지도는 핀이 많아 맨 뒤에 둔다(T-078 9단계).
  // 겹침은 z-index가 정하므로 그리는 차례를 바꿔도 모양은 같다
  return html`<div class=${rootCls} style=${colVars}>
    <${TripFab} label=${newTrip ? "새 여행" : label} expanded=${tripOpen} ariaLabel=${forced ? (newTrip ? "새 여행 만들기, 시트 맨 위로" : "여행 만들기, 시트 맨 위로") : null}
      onClick=${() => (forced ? (overlay === "menu" ? closeOverlay() : tripTop()) : overlay === "trip" ? closeOverlay() : go({ overlay: "trip", place: null, ...(navRef.current.sheet === "low" ? { sheet: "auto" } : {}) }))} />
    ${slots.seg === "top" && modeSwitch && html`<div class="u2-topseg">${modeSwitch}</div>`}
    <${MenuFab} open=${overlay === "menu"} badge=${sstat.badge} badgeText=${sstat.fab} onClick=${() => (overlay === "menu" ? closeOverlay() : go({ overlay: "menu" }))} />

    <${Sheet} step=${nav.sheet} frac=${frac} fit=${fit && !wide} wide=${wide} label=${sheetLabel} scrollKey=${scrollKey} footer=${footer} onStep=${(s) => go({ sheet: s }, { replace: true })}
      top=${slots.seg === "sheet" ? modeSwitch : null}>
      ${body}
    </${Sheet}>
    ${rightCol}

    <div class="u2-lcol">
      ${slots.dates === "left" && hasTrip && html`<section class="u2-ldates" aria-label="날짜 고르기">
        <p class="u2-cap"><${Icon} name="calendar" size=${16} />날짜</p>
        <${DateStrip} runs=${runs} cityName=${cityName} selected=${day} onSelect=${pickDay} flash=${dayFlash} wrap=${true} /></section>`}
      <div class="u2-mapbox">
        <${TripMap} scene=${mapScene} onCity=${nav.mode === "stay" ? null : onMapCity} onPin=${onMapPin} onPick=${tripOpen ? tv.onPick : null} focus=${mapScene && (mapScene.kind === "day" || mapScene.kind === "places") ? nav.place : null} label=${mapLabel} />
        <div class="u2-frame" aria-hidden="true"></div>
        <div class=${"u2-foot" + (hasTrip && nav.place && !overlay && !wide && ((nav.mode === "plan" && day) || nav.mode === "places") ? " is-tight" : "")}>
          ${hasTrip && nav.mode === "plan" && day && !overlay && html`<${MapButton} icon="chevLeft" label="전체 경로" onClick=${() => pickDay(null)} />`}
          <${CompassRose} />
        </div>
      </div>
    </div>

    ${overlay === "menu" && html`<div class="u2-scrim" onClick=${closeOverlay}></div>
      <${MenuPanel} t=${t} data=${data} open=${menuGroup} setOpen=${setMenuGroup} ask=${ask} headRef=${menuHead} onClose=${closeOverlay} onSheet=${() => setDocOpen(true)} />`}
    ${sheetDocNow && html`<${SheetDoc} doc=${sheetDocNow} onClose=${() => setDocOpen(false)} />`}

    ${t.conflict && html`<${ConflictDialog} t=${t} />`}

    <${PlanSheets} t=${t} pui=${pui} />
    ${t.proposalDraft && html`<${ProposalSheet} draft=${t.proposalDraft} dates=${t.dates} describe=${t.describe} onSubmit=${t.submitProposal} onClose=${() => t.setProposalDraft(null)} kindLabel=${KIND_LABEL} memoMax=${MEMO_MAX} />`}
    ${dialog && html`<${ConfirmSheet} title=${dialog.title || null} text=${dialog.text} ok=${dialog.ok} cancel=${dialog.cancel} alt=${dialog.alt || null} warn=${!!dialog.warn} onOk=${() => answer(true)} onCancel=${() => answer(false)} onAlt=${() => answer("alt")} />`}

    <${Toast} notice=${t.notice} onClose=${t.clearNotice} />
  </div>`;
}
