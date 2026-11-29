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
// 여행 시트, 메뉴의 내용은 다음 단계에서 채운다(지금은 제목과 "준비 중").
import { html, useEffect, useMemo, useRef, useState } from "../lib.js";
import { useTripController } from "./controller.js";
import { applyNav2, navToHash2, hashToNav2, isNewEntry2, sanitizeNav2, saveNav2, initialNav2, pendingNav2, restoreNav2 } from "../state/nav2.js";
import { Sheet, SHEET_RULE, ModeSwitch, TripFab, MenuFab, MapButton, StoryHead, Toast, ConfirmSheet, ProposalSheet } from "./components.js";
import { Icon, CompassRose } from "./icons.js";
import { dayRuns, cityRows, periodTitle, tripLabel, localName } from "./model.js";
import { TripMap } from "./map2.js";
import { overviewScene, dayScene } from "./mapmodel.js";
import { Overview, DayView, PlanSheets, usePlanUi, itinDayOf } from "./plan.js";
import { usePlacesView, PlacesView, PlacesFooter } from "./places.js";
import { useStayView, StayView } from "./stay.js";
import { altRows } from "./staymodel.js";
import { destName } from "../data/dest.js";
import { placeName } from "../data/places.js";
import { KIND_LABEL, MEMO_MAX } from "../engines/e7/proposals.js";

/** 1판 화면 주소(?ui=2를 뺀다. 공유 링크의 ?repo= 같은 다른 값은 남긴다) */
const v1Href = () => { try { const u = new URL(location.href); u.searchParams.delete("ui"); return u.pathname + u.search; } catch { return "./"; } };

export function App2({ data, loader }) {
  const goRef = useRef(null);
  // 확인 시트(T-078 3단계: 브라우저 confirm·alert 대신). ask()는 질문을 띄우고 고른 답(참·거짓)을 돌려준다
  // alt를 주면 세 번째 선택지(답은 "alt", T-078 6단계 대안 적용의 "배치 풀고 적용")
  const [dialog, setDialog] = useState(null);
  const ask = (o) => new Promise((resolve) => setDialog({ ok: "확인", cancel: "그만두기", ...o, resolve }));
  const answer = (v) => { const d = dialog; setDialog(null); if (d && d.resolve) d.resolve(v); };
  const t = useTripController(data, loader, {
    // 1판: 일정표 탭. 장소 모드에서 만들었으면 펼친 장소를 접고 일정 모드로 간다(T-078 5단계)
    onGenerated: () => goRef.current && goRef.current({ mode: "plan", overlay: null, ...(navRef.current && navRef.current.mode !== "plan" ? { place: null } : {}) }),
    // 1판: 화면에서 따로 고른 추천 기준을 지워 안의 기준이 쓰이게 한다(1판 app.js applyAlt의 go({explore: {balance: null}}))
    onAltApplied: () => goRef.current && goRef.current({ explore: { balance: null } }, { replace: true, auto: true }),
    onNeedKey: () => goRef.current && goRef.current({ overlay: "menu" }, { replace: true }), // 1판: 설정 탭. 2판에서 설정은 메뉴 안에 있다
    onAlert: (text) => setDialog({ title: "일정을 만들지 못했습니다", text, ok: "확인", cancel: null, warn: true }), // 1판: alert
  });
  const plan = t.plan, trip = plan.trip;
  const cityIds = trip.cities || [];
  const dayCount = t.days.length;
  const hasTrip = cityIds.length > 0 && dayCount > 0;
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
    };
    const onKey = (e) => { if (e.key === "Escape" && navRef.current.overlay) { e.preventDefault(); closeOverlay(); } };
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
  const label = tripLabel(names, trip.start && trip.end ? dayCount : 0);
  const runs = dayRuns(t.days);
  const rows = cityRows(cityIds, t.days, t.nightsOf);
  const drifted = t.drift.missing.length + t.drift.removed.length > 0 || t.dayDrift; // 일정을 만든 뒤 고른 장소나 날짜별 여행지(박 수·순서)가 달라졌다(문서 03 4.1의 점)
  const overlay = nav.overlay;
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
  const pui = usePlanUi(t, { go: (...a) => goRef.current(...a), ask, getNav: () => navRef.current });
  const day = nav.day && t.days[nav.day - 1] ? nav.day : null; // 계획이 막 바뀌어 아직 다듬기 전이면 개요로 본다
  /** 모드 단추: 덮개가 열린 채 지금 모드를 누르면 덮개만 닫는다 */
  const onMode = (k) => (overlay && k === nav.mode ? closeOverlay() : go({ mode: k, overlay: null, place: null }));

  // --- 지도 장면(2단계): 일정 모드에서 날짜를 고르면 그날 지도, 그 밖에는 여행 개요(전체 경로) ---
  // 식당·카페처럼 도시 파일(2등급)에 있는 장소는 그 도시 파일을 읽어야 좌표를 안다. 읽는 동안은 지도를 기다리게 한다
  const [tier2Done, setTier2Done] = useState(() => new Set());
  /** 바탕 지도에서 감출 그 도시의 원어 이름들 */
  const baseNames = (id) => { const n = (t.cityById(id) || {}).n || {}; return [n.local, n.es, n.en, n.ca, n.eu, n.gl].filter(Boolean); };
  // 장소 모드(T-078 5단계): 시트와 지도가 같이 쓰는 값. 도시 파일(2등급)을 읽으면 처음 주소의 펼침을 되살릴 수 있게 알린다
  const pv = usePlacesView({ t, tier1: data.tier1, cityId: nav.city, explore: nav.explore || {}, active: hasTrip && nav.mode === "places",
    onLoaded: (id) => setTier2Done((s) => (s.has(id) ? s : new Set([...s, id]))) });
  // 숙박 모드(T-078 6단계): 고른 도시(nav2.stayCity, 없거나 여행지에서 빠졌으면 첫 여행지)의 숙박 구역과 대안의 경로
  const stayCityId = nav.stayCity && cityIds.includes(nav.stayCity) ? nav.stayCity : cityIds[0] || null;
  const sv = useStayView({ t, cityId: stayCityId, active: hasTrip && nav.mode === "stay", tier2Ready: !!stayCityId && tier2Done.has(stayCityId) });
  let mapScene = null;
  if (hasTrip) {
    const dd = nav.mode === "plan" && day ? t.days[day - 1] : null;
    if (nav.mode === "places" && pv.active) {
      mapScene = { ...pv.scene, hideNames: baseNames(nav.city) }; // 바탕 지도의 같은 도시 이름은 감춘다(가장자리 이름표·핀 이름표와 겹치지 않게)
    } else if (nav.mode === "stay" && sv.active) {
      // 대안의 머리를 누르면 그 안의 경로(여행 순서·박 수·이동 시간)를 개요 지도로, 아니면 고른 도시의 추천 숙박 구역
      mapScene = sv.previewAlt
        ? overviewScene({ rows: altRows(sv.previewAlt), cityOf: t.cityById, nameOf: cityName, localOf: (id) => localName(t.cityById(id)), legOf: t.interLeg, namesOf: baseNames })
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
  if (!hasTrip) {
    sheetLabel = "새 여행";
    body = html`<${StoryHead} eyebrow="새 여행" title="여행이 아직 없습니다" />
      <p class="u2-note">1판에서 여행(기간과 여행지)을 만든 뒤 ?ui=2로 보세요. 이 화면의 여행 만들기는 준비 중입니다.</p>
      <div class="u2-actions"><a class="u2-btn is-primary" href=${v1Href()}>1판에서 여행 만들기</a></div>`;
  } else if (overlay === "trip") {
    sheetLabel = "여행 만들기·고치기";
    body = html`<${StoryHead} title="여행 고치기" sub=${`${periodTitle(trip.start, trip.end)} · ${names.join(" › ")}`} />
      <p class="u2-soon">여행 만들기·고치기는 준비 중입니다. 지금은 1판에서 고칠 수 있습니다.</p>
      <div class="u2-actions"><a class="u2-btn is-quiet" href=${v1Href()}>1판에서 고치기</a></div>`;
  } else if (nav.mode === "plan" && day) {
    // 하루 일정은 내용에 맞추되 최대 66%, 장소를 펼치면 내용에 맞추되 최대 82%(문서 04 4절). 접으면 66%로 돌아간다
    frac = nav.place ? SHEET_RULE.open : SHEET_RULE.day; fit = true; sheetLabel = `${day}일째 일정`;
    body = html`<${DayView} t=${t} n=${day} runs=${runs} cityName=${cityName} pickDay=${pickDay} flash=${dayFlash} place=${nav.place} onToggle=${togglePlace} onShow=${showPlace} openPlace=${openPlace} pui=${pui} />`;
  } else if (nav.mode === "plan") {
    body = html`<${Overview} t=${t} runs=${runs} rows=${rows} cityName=${cityName} pickDay=${pickDay} openPlace=${openPlace} pui=${pui} />`;
  } else if (nav.mode === "places") {
    // 장소 모드(T-078 5단계): 시트는 62%, 장소를 펼치면 82%(문서 04 4절. 목록이 길어 내용 맞춤은 쓰지 않는다)
    sheetLabel = "장소"; frac = nav.place ? SHEET_RULE.open : SHEET_RULE.base;
    body = html`<${PlacesView} t=${t} nav=${nav} v=${pv} go=${go} onToggle=${togglePlace} onShow=${showPlace} ask=${ask} cityRows=${rows} cityName=${cityName} />`;
  } else {
    // 숙박 모드(T-078 6단계): 시트는 62%(문서 04 4절)
    sheetLabel = "숙박";
    body = html`<${StayView} t=${t} sv=${sv} go=${go} ask=${ask} cityName=${cityName} />`;
  }
  // 일정이 아직 없으면 시트 맨 아래에 "일정 만들기" 하나(문서 04 4절: 아래 고정 단추는 시트 안 맨 아래에 하나만). 1판 S5의 "일정 생성"
  if (hasTrip && !overlay && nav.mode === "plan" && !plan.itinerary && t.canEdit) {
    footer = html`<button type="button" class="u2-btn is-primary u2-btn-wide" disabled=${t.genBusy || plan.selection.length === 0} onClick=${pui.actions.generate}>${t.genBusy ? "만드는 중…" : "일정 만들기"}</button>`;
  }
  // 장소 모드의 맨 아래: "일정 만들기" 또는 "일정 다시 만들기"(문서 03 4.3. 1판 S3의 "일정 만들기 ▶")
  if (hasTrip && !overlay && nav.mode === "places" && t.canEdit) footer = html`<${PlacesFooter} t=${t} pui=${pui} />`;
  // 숙박 모드의 맨 아래: "일정 다시 만들기"(문서 03 4.3. 일정이 없으면 "일정 만들기"). 장소 모드와 같은 단추(바뀐 내용이 있으면 점)
  if (hasTrip && !overlay && nav.mode === "stay" && t.canEdit) footer = html`<${PlacesFooter} t=${t} pui=${pui} />`;
  const exList = (nav.explore && nav.explore.list) || "rec";
  const scrollKey = !hasTrip ? "new" : overlay === "trip" ? "trip" : `${nav.mode}:${nav.mode === "plan" ? day || "" : nav.mode === "places" ? `${nav.city || ""}:${exList}` : ""}`;

  // 메뉴가 열리면 제목으로 초점을 옮긴다(키보드·읽기 프로그램)
  const menuHead = useRef(null);
  useEffect(() => { if (overlay === "menu" && menuHead.current) menuHead.current.focus(); }, [overlay]);

  return html`<div class="ui2">
    <${TripMap} scene=${mapScene} onCity=${nav.mode === "stay" ? null : onMapCity} onPin=${onMapPin} focus=${mapScene && (mapScene.kind === "day" || mapScene.kind === "places") ? nav.place : null}
      label=${mapScene && mapScene.kind === "day" ? `지도: ${day}일째 장소` : mapScene && mapScene.kind === "places" ? `지도: ${pv.city ? destName(pv.city) : ""} 가 볼 곳` : mapScene && mapScene.kind === "stay" ? `지도: ${cityName(sv.cityId)} 추천 숙박 구역` : nav.mode === "stay" && sv.previewAlt ? `지도: ${sv.previewAlt.title}의 경로` : "지도: 여행 경로"} />
    <div class="u2-frame" aria-hidden="true"></div>
    <div class=${"u2-foot" + (hasTrip && nav.place && !overlay && ((nav.mode === "plan" && day) || nav.mode === "places") ? " is-tight" : "")}>
      ${hasTrip && nav.mode === "plan" && day && !overlay && html`<${MapButton} icon="chevLeft" label="전체 경로" onClick=${() => pickDay(null)} />`}
      <${CompassRose} />
    </div>

    <${TripFab} label=${label} expanded=${overlay === "trip" || !hasTrip} onClick=${() => (!hasTrip ? null : overlay === "trip" ? closeOverlay() : go({ overlay: "trip", place: null }))} />
    <${MenuFab} open=${overlay === "menu"} onClick=${() => (overlay === "menu" ? closeOverlay() : go({ overlay: "menu" }))} />

    <${Sheet} step=${nav.sheet} frac=${frac} fit=${fit} label=${sheetLabel} scrollKey=${scrollKey} footer=${footer} onStep=${(s) => go({ sheet: s }, { replace: true })}
      top=${hasTrip && html`<${ModeSwitch} mode=${overlay === "trip" ? null : nav.mode} dots=${{ plan: drifted }} onMode=${onMode} />`}>
      ${body}
    </${Sheet}>

    ${overlay === "menu" && html`<div class="u2-scrim" onClick=${closeOverlay}></div>
      <section class="u2-menu" aria-label="메뉴">
        <h2 tabindex="-1" ref=${menuHead}>메뉴</h2>
        <p class="u2-soon">공유, 내보내기, 설정, 데이터 기준일, 출처는 준비 중입니다. 지금은 1판에서 쓸 수 있습니다.</p>
        <div class="u2-actions"><a class="u2-btn is-quiet" href=${v1Href()}>1판 열기</a></div>
      </section>`}

    ${t.conflict && html`<section class="u2-dialog" role="dialog" aria-modal="true" aria-label="저장 충돌">
      <h2>저장 충돌</h2>
      <p class="u2-warnline"><${Icon} name="alert" size=${16} /><span>다른 기기에서 먼저 저장했습니다${t.conflict.date ? ` (${new Date(t.conflict.date).toLocaleString("ko-KR")})` : ""}. 어떻게 할까요?</span></p>
      <div class="u2-actions">
        <button type="button" class="u2-btn is-primary" onClick=${t.conflictLoadLatest}>최신 불러오기(내 변경은 기기에 보존)</button>
        <button type="button" class="u2-btn is-quiet" onClick=${t.conflictOverwrite}>덮어쓰기</button>
      </div>
    </section>`}

    <${PlanSheets} t=${t} pui=${pui} />
    ${t.proposalDraft && html`<${ProposalSheet} draft=${t.proposalDraft} dates=${t.dates} describe=${t.describe} onSubmit=${t.submitProposal} onClose=${() => t.setProposalDraft(null)} kindLabel=${KIND_LABEL} memoMax=${MEMO_MAX} />`}
    ${dialog && html`<${ConfirmSheet} title=${dialog.title || null} text=${dialog.text} ok=${dialog.ok} cancel=${dialog.cancel} alt=${dialog.alt || null} warn=${!!dialog.warn} onOk=${() => answer(true)} onCancel=${() => answer(false)} onAlt=${() => answer("alt")} />`}

    <${Toast} notice=${t.notice} onClose=${t.clearNotice} />
  </div>`;
}
