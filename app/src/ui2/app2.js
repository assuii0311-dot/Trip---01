// 2판 앱 틀(T-078 1단계): 위는 지도 자리, 떠 있는 두 단추(여행 이름, 메뉴), 아래 시트와 모드 구분 단추. docs/03-screen-flow.md(2판), docs/04-design-rules.md(2판).
// 주소 체계(nav2)를 모드·날짜·펼침·덮개와 맞추고, 뒤로 가기는 직전 모드·날짜로 간다.
// 1단계: 일정 모드의 여행 개요(머리, 날짜 띠, 도시 줄)와 날짜를 고른 상태의 머리·날짜 띠.
// 2단계: 지도(map2.js). 여행 개요는 전체 경로, 날짜를 고르면 그날 도시로 확대한 번호 핀과 도보 경로. 장소·숙박 모드의 지도는 다음 단계에서 연결한다(지금은 전체 경로).
// 하루 타임라인, 장소·숙박 모드, 여행 시트, 메뉴의 내용은 다음 단계에서 채운다(지금은 제목과 "준비 중").
import { html, useEffect, useRef, useState } from "../lib.js";
import { useTripController } from "./controller.js";
import { applyNav2, navToHash2, hashToNav2, isNewEntry2, sanitizeNav2, saveNav2, initialNav2 } from "../state/nav2.js";
import { Sheet, SHEET_RULE, ModeSwitch, DateStrip, TripFab, MenuFab, MapButton, StoryHead, Toast } from "./components.js";
import { Icon, CityArt, CompassRose } from "./icons.js";
import { dayRuns, cityRows, periodTitle, tripSubline, tripLabel, longDate, nightsText, dayRangeText } from "./model.js";
import { TripMap } from "./map2.js";
import { overviewScene, dayScene } from "./mapmodel.js";
import { destName } from "../data/dest.js";
import { placeName } from "../data/places.js";

/** 1판 화면 주소(?ui=2를 뺀다. 공유 링크의 ?repo= 같은 다른 값은 남긴다) */
const v1Href = () => { try { const u = new URL(location.href); u.searchParams.delete("ui"); return u.pathname + u.search; } catch { return "./"; } };

/** 원어 이름(문서 04 2절 명칭 병기): 현지어, 스페인어와 다르면 "현지 명칭 · 스페인어". 한국어 이름과 같으면 비운다 */
function localName(c) {
  const n = (c && c.n) || {};
  const local = n.local || n.es || n.en || "";
  const both = n.es && local && n.es !== local ? `${local} · ${n.es}` : local;
  return both && both !== destName(c) ? both : "";
}

// 개요의 도시 줄은 앱을 연 뒤 처음 보일 때만 올라오며 나타난다(문서 04 7절: 날짜를 바꾸거나 다시 그릴 때 되풀이하지 않는다)
let overviewIntroShown = false;
/** 일정 모드의 여행 개요: 이야기 머리말, 기간·인원·도시 수, 날짜 띠, 도시 줄(도시 그림, 이름·원어, 날짜 범위, 박 수) */
function Overview({ t, trip, cityIds, runs, rows, cityName, pickDay, flash }) {
  const [intro] = useState(() => !overviewIntroShown);
  useEffect(() => { overviewIntroShown = true; }, []);
  return html`<${StoryHead} eyebrow="여행 이야기 차례" title=${periodTitle(trip.start, trip.end)} sub=${tripSubline({ start: trip.start, end: trip.end, people: trip.people, cityCount: cityIds.length })} />
    <${DateStrip} runs=${runs} cityName=${cityName} selected=${null} onSelect=${pickDay} flash=${flash} />
    <ul class=${"u2-cities" + (intro ? " is-intro" : "")} aria-label="도시 차례">
      ${rows.map((r, i) => { const c = t.cityById(r.cityId), loc = localName(c), range = dayRangeText(r.first, r.last), nt = r.count ? nightsText(r.nights) : "날짜 없음";
        const inner = html`<${CityArt} cityId=${r.cityId} size=${30} /><span class="u2-crw-nm"><b>${cityName(r.cityId)}</b>${loc && html`<span class="u2-loc">${loc}</span>`}</span><span class="u2-crw-nt">${range}<b>${nt}</b></span>`;
        return html`<li key=${r.cityId} style=${{ "--d": `${(0.2 + i * 0.06).toFixed(2)}s` }}>${r.count
          ? html`<button type="button" class="u2-crw" aria-label=${`${cityName(r.cityId)} ${range} ${nt}, ${r.first}일차 보기`} onClick=${() => pickDay(r.first)}>${inner}</button>`
          : html`<div class="u2-crw">${inner}</div>`}</li>`; })}
    </ul>`;
}

export function App2({ data, loader }) {
  const goRef = useRef(null);
  const t = useTripController(data, loader, {
    onGenerated: () => goRef.current && goRef.current({ mode: "plan", overlay: null }), // 1판: 일정표 탭
    onNeedKey: () => goRef.current && goRef.current({ overlay: "menu" }, { replace: true }), // 1판: 설정 탭. 2판에서 설정은 메뉴 안에 있다
  });
  const plan = t.plan, trip = plan.trip;
  const cityIds = trip.cities || [];
  const dayCount = t.days.length;
  const hasTrip = cityIds.length > 0 && dayCount > 0;
  const ctx = { dayCount, cityIds, hasPlace: (id) => !!t.getPlace(id) };
  const ctxRef = useRef(ctx); ctxRef.current = ctx;

  // --- 화면 위치: 주소(#...)와 기기(nav2)에 적는다 ---
  const [nav, setNavState] = useState(() => initialNav2(localStorage, location.hash, ctx));
  const navRef = useRef(nav); navRef.current = nav;
  const overlayPushed = useRef(false); // 이 화면에서 덮개를 열며 방문 기록을 남겼는가(닫을 때 뒤로 가기로 지운다)
  const commit = (next, how) => {
    navRef.current = next; setNavState(next); saveNav2(localStorage, next);
    const h = navToHash2(next);
    if (how && h !== location.hash) { try { history[how](null, "", location.pathname + location.search + h); } catch {} }
  };
  /** 화면 위치를 바꾼다. 모드·날짜가 바뀌거나 덮개를 열 때만 방문 기록에 남긴다(nav2.isNewEntry2) */
  const go = (patch, { replace = false } = {}) => {
    const cur = navRef.current;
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
      overlayPushed.current = false; setDayFlash(null);
      commit(sanitizeNav2(applyNav2(navRef.current, p), ctxRef.current), null);
    };
    const onKey = (e) => { if (e.key === "Escape" && navRef.current.overlay) { e.preventDefault(); closeOverlay(); } };
    addEventListener("popstate", onPop); addEventListener("keydown", onKey);
    return () => { removeEventListener("popstate", onPop); removeEventListener("keydown", onKey); };
  }, []);
  // 여행지나 기간이 바뀌어 보던 날짜·도시가 없어졌으면 다듬는다
  useEffect(() => {
    const cur = navRef.current, next = sanitizeNav2(cur, ctxRef.current);
    if (navToHash2(next) !== navToHash2(cur) || next.city !== cur.city) commit(next, "replaceState");
  }, [cityIds.join(","), dayCount]);
  // 장소 모드는 도시가 있어야 한다: 고른 도시가 없으면 첫 여행지
  useEffect(() => { if (nav.mode === "places" && !nav.city && cityIds.length && !nav.overlay) go({ city: cityIds[0] }, { replace: true }); }, [nav.mode, nav.city, nav.overlay, cityIds.join(",")]);

  // --- 화면에 보일 값 ---
  const cityName = (id) => { const c = t.cityById(id); return c ? destName(c) : id; };
  const names = cityIds.map(cityName);
  const label = tripLabel(names, trip.start && trip.end ? dayCount : 0);
  const runs = dayRuns(t.days);
  const rows = cityRows(cityIds, t.days, t.nightsOf);
  const drifted = t.drift.missing.length + t.drift.removed.length > 0; // 일정을 만든 뒤 고른 장소가 달라졌다(문서 03 4.1의 점)
  const overlay = nav.overlay;
  // 날짜를 고른 순간의 반짝임(문서 04 7절). 사용자가 고를 때만 값을 바꾸고, 뒤로 가기로 바뀐 날에는 비운다
  const [dayFlash, setDayFlash] = useState(null);
  const flashSeq = useRef(0);
  const pickDay = (n) => { if (n) { flashSeq.current += 1; setDayFlash(flashSeq.current); } else setDayFlash(null); go({ mode: "plan", day: n, place: null }); };
  const day = nav.day && t.days[nav.day - 1] ? nav.day : null; // 계획이 막 바뀌어 아직 다듬기 전이면 개요로 본다
  /** 모드 단추: 덮개가 열린 채 지금 모드를 누르면 덮개만 닫는다 */
  const onMode = (k) => (overlay && k === nav.mode ? closeOverlay() : go({ mode: k, overlay: null, place: null }));

  // --- 지도 장면(2단계): 일정 모드에서 날짜를 고르면 그날 지도, 그 밖에는 여행 개요(전체 경로) ---
  // 식당·카페처럼 도시 파일(2등급)에 있는 장소는 그 도시 파일을 읽어야 좌표를 안다. 읽는 동안은 지도를 기다리게 한다
  const [tier2Done, setTier2Done] = useState(() => new Set());
  /** 바탕 지도에서 감출 그 도시의 원어 이름들 */
  const baseNames = (id) => { const n = (t.cityById(id) || {}).n || {}; return [n.local, n.es, n.en, n.ca, n.eu, n.gl].filter(Boolean); };
  let mapScene = null;
  if (hasTrip) {
    const dd = nav.mode === "plan" && day ? t.days[day - 1] : null;
    if (dd) {
      const c = t.cityById(dd.cityId);
      const it = (plan.itinerary && plan.itinerary.days || []).find((x) => x.date === dd.date) || null;
      mapScene = dayScene({ n: day, city: c ? { id: c.id, name: destName(c), local: localName(c), lat: c.lat, lon: c.lon } : null, itineraryDay: it, getPlace: t.getPlace, nameOf: placeName, hideNames: baseNames(dd.cityId) });
      if (mapScene.missing && !tier2Done.has(dd.cityId)) mapScene.pending = true;
    } else {
      mapScene = overviewScene({ rows, cityOf: t.cityById, nameOf: cityName, localOf: (id) => localName(t.cityById(id)), legOf: t.interLeg, namesOf: baseNames });
    }
  }
  const missingCity = mapScene && mapScene.kind === "day" && mapScene.missing && !tier2Done.has(t.days[day - 1].cityId) ? t.days[day - 1].cityId : null;
  useEffect(() => {
    if (!missingCity) return;
    let live = true;
    t.loader.tier2(missingCity).catch(() => {}).then(() => { if (live) setTier2Done((s) => new Set([...s, missingCity])); });
    return () => { live = false; };
  }, [missingCity]);
  /** 개요 지도에서 도시를 누르면 그 도시의 첫날로 */
  const onMapCity = (id) => { const r = rows.find((x) => x.cityId === id); if (r && r.first) pickDay(r.first); };

  // --- 시트 내용 ---
  let sheetLabel = "여행 일정", frac = SHEET_RULE.base, fit = false, body;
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
    const d = t.days[day - 1];
    frac = SHEET_RULE.day; fit = true; sheetLabel = `${day}일째 일정`;
    body = html`<${StoryHead} eyebrow=${`${day}일째 이야기`} title=${longDate(d.date)} small=${cityName(d.cityId)} />
      <${DateStrip} runs=${runs} cityName=${cityName} selected=${day} onSelect=${pickDay} flash=${dayFlash} />
      <p class="u2-soon">하루 일정은 준비 중입니다.</p>`;
  } else if (nav.mode === "plan") {
    body = html`<${Overview} t=${t} trip=${trip} cityIds=${cityIds} runs=${runs} rows=${rows} cityName=${cityName} pickDay=${pickDay} flash=${null} />`;
  } else if (nav.mode === "places") {
    sheetLabel = "장소";
    const c = nav.city ? t.cityById(nav.city) : null, loc = localName(c);
    body = html`<${StoryHead} eyebrow="가 볼 곳" title=${html`${c ? destName(c) : "장소"}${loc && html`<span class="u2-loc">${loc}</span>`}`} />
      <p class="u2-soon">장소 고르기는 준비 중입니다.</p>`;
  } else {
    sheetLabel = "숙박";
    body = html`<${StoryHead} eyebrow="머무는 곳 이야기" title="숙박" />
      <p class="u2-soon">숙박 계획은 준비 중입니다.</p>`;
  }
  const scrollKey = !hasTrip ? "new" : overlay === "trip" ? "trip" : `${nav.mode}:${nav.mode === "plan" ? day || "" : nav.mode === "places" ? nav.city || "" : ""}`;

  // 메뉴가 열리면 제목으로 초점을 옮긴다(키보드·읽기 프로그램)
  const menuHead = useRef(null);
  useEffect(() => { if (overlay === "menu" && menuHead.current) menuHead.current.focus(); }, [overlay]);

  return html`<div class="ui2">
    <${TripMap} scene=${mapScene} onCity=${onMapCity} label=${mapScene && mapScene.kind === "day" ? `지도: ${day}일째 장소` : "지도: 여행 경로"} />
    <div class="u2-frame" aria-hidden="true"></div>
    <div class="u2-foot">
      ${hasTrip && nav.mode === "plan" && day && !overlay && html`<${MapButton} icon="chevLeft" label="전체 경로" onClick=${() => pickDay(null)} />`}
      <${CompassRose} />
    </div>

    <${TripFab} label=${label} expanded=${overlay === "trip" || !hasTrip} onClick=${() => (!hasTrip ? null : overlay === "trip" ? closeOverlay() : go({ overlay: "trip", place: null }))} />
    <${MenuFab} open=${overlay === "menu"} onClick=${() => (overlay === "menu" ? closeOverlay() : go({ overlay: "menu" }))} />

    <${Sheet} step=${nav.sheet} frac=${frac} fit=${fit} label=${sheetLabel} scrollKey=${scrollKey} onStep=${(s) => go({ sheet: s }, { replace: true })}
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

    <${Toast} notice=${t.notice} onClose=${t.clearNotice} />
  </div>`;
}
