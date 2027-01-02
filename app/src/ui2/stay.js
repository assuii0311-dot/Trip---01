// 2판 숙박 모드(T-078 6단계). docs/03-screen-flow.md 2판 "숙박 모드"·4.1·4.5, docs/04-design-rules.md 2판 5절(박 수 조절, 도시 줄, 태그)·6절(숙박 모드 지도)·7절(박 수 띠 자라기, 반짝임), 기준 시안 B2(#s6).
// 시트: 머리말 "머무는 곳 이야기", 숙박 합계 "숙박 N박"과 기간 일치 표시, 박 수 띠, 제안 박 수 설명 한 줄, 도시 줄(순서 ▲▼, 이름·원어, 날짜 범위, 추천 구역, 박 수 − 수 +),
// 전체 일정 대안("다른 안 보기"를 누르면 그 자리에서 펼침), 맨 아래 "일정 다시 만들기"(app2가 장소 모드와 같은 단추를 둔다).
// 지도: 고른 도시(처음은 첫 여행지)의 추천 숙박 구역(옅은 점선 원)과 그 도시에서 고른 장소 점(mapmodel.stayScene). 도시 줄을 누르면 지도가 그 도시로 간다.
// 대안을 펼쳐 안의 머리를 누르면 지도에 그 안의 경로를 보인다(app2가 mapmodel.overviewScene으로 그린다. T-078 9단계: 지금 경로를 옅게 겹쳐 견준다).
// 넓은 화면 3열(T-078 9단계)에서는 전체 일정 대안이 오른쪽 열(StaySide)로 가고, 늘 펼쳐 둔다.
// 1판에서 복사(T-078): screens/s4_arrange.js 숙박 탭(박 수 입력 → setLodging, 순서 ▲▼ → moveCity, 추천 구역 e2.lodgingZones, 제안 일수 설명, 고른 장소가 일정보다 많다는 경고),
// components/trip_alts.js(전체 일정 대안, 배치가 있으면 유지할지 묻기, 들를 만한 곳 → 여행지에 추가), app.js의 moveDest·applyAlt·addDest(controller에 복사되어 있다).
// 역할(1판과 같다): 메인 수립자(와 연결 전 기기)만 박 수·순서를 바꾸고 대안을 적용한다. 서브 수립자는 바꿀 수 없어 메모 제안을 보낼 수 있고, 공유자는 보기만 한다.
// T-078 8단계: 숙박 구역 고르기(1판 S4의 추천 구역 칩). 고른 도시 줄 아래에 추천 구역(최대 3곳)을 펼치고, 고르면 setLodging으로 계획에 적는다(일정이 그 구역에서 하루를 시작).
// 지도는 그 도시의 추천 구역을 모두 원으로 그리고 고른 구역은 진한 실선 원과 "고른 숙박 구역" 이름표로 가른다.
import { html, useEffect, useRef, useState } from "../lib.js";
import { StoryHead, Fold, Tag, sparkle } from "./components.js";
import { Icon, MODE_ICON } from "./icons.js";
import { periodTitle, localName, dayRangeText, nightsText, cityRows, longDate, towardKo } from "./model.js";
import { stayScene } from "./mapmodel.js";
import { placeTitle, TIMETABLE_NOTE } from "./daymodel.js";
import { NIGHTS_MIN, NIGHTS_MAX, nightsStop, ALT_ESTIMATE_NOTE, stayWhy, stayTotals, nightBand, stayZone, zoneLine, altView, altApply, nightsChangeText, paceView, BALANCE_KO, staySubline, edgeShortNotes, zoneChoices, zonePatch, zoneReason, zoneNone, zoneHint, stayReasons, tripDayChoices, tripDayStop, onwardChoice, onwardStop } from "./staymodel.js";
import { destName, inDest } from "../data/dest.js";

// 도시 줄은 앱을 연 뒤 숙박 모드를 처음 볼 때만 차례로 올라오고, 박 수 띠는 그때만 모든 칸이 차례로 자란다(문서 04 7절: 다시 그릴 때 되풀이하지 않는다)
let stayIntroShown = false;

/**
 * 숙박 모드의 값(시트와 지도가 같이 쓴다). app2가 늘 부르고(훅 차례), active일 때만 지도 장면을 만든다.
 * t: controller, cityId: 고른 도시(nav2.stayCity, 없으면 첫 여행지), active: 숙박 모드를 보고 있는가,
 * tier2Ready: 고른 도시의 도시 파일(2등급)을 읽었는가(식당·카페처럼 그 파일에 있는 고른 장소는 읽어야 좌표를 안다. app2가 읽는다).
 * 돌려주는 값: {active, cityId, altOpen, setAltOpen, preview, setPreview, previewAlt, scene, needTier2, picksOf, zoneOf, choicesOf}
 */
export function useStayView({ t, cityId = null, active = false, tier2Ready = false }) {
  const [altOpen, setAltOpenS] = useState(false);
  const [preview, setPreview] = useState(null); // 지도에 경로를 보이는 안(key)
  useEffect(() => { if (!active) setPreview(null); }, [active]); // 다른 모드에 다녀오면 숙박 구역 지도로 돌아온다
  /** 대안 펼침. 접으면 지도의 안 경로도 거둔다 */
  const setAltOpen = (v) => { setAltOpenS(!!v); if (!v) setPreview(null); };
  const sel = t.plan.selection;
  /** 그 여행지에서 고른 장소(1판 S4: 선택 가운데 그 여행지에 드는 곳, 섬은 소속 지자체 포함). 정보를 읽지 못한 장소(읽지 않은 도시 파일의 장소)는 빠진다 */
  const picksOf = (cid) => { const c = t.cityById(cid); return c ? sel.map((id) => t.getPlace(id)).filter((p) => p && inDest(p, c)) : []; };
  /** 그 여행지의 숙박 구역(staymodel.stayZone: 1판 S4의 추천 1위, 1판에서 골라 둔 구역이 있으면 그 구역) */
  const zoneOf = (cid) => stayZone(t.cityById(cid), picksOf(cid), (t.plan.lodging || {})[cid]);
  /** 그 여행지의 숙박 구역 고르기 목록(staymodel.zoneChoices: 1판 S4의 추천 구역 칩 최대 3곳과 골라 둔 구역) */
  const choicesOf = (cid) => zoneChoices(t.cityById(cid), picksOf(cid), (t.plan.lodging || {})[cid]);
  const city = active && cityId ? t.cityById(cityId) || null : null;
  const previewAlt = city && preview ? (t.tripAlts || []).find((a) => a.key === preview) || null : null;
  const unresolved = !!city && sel.some((id) => !t.getPlace(id));
  let scene = null;
  if (city && !previewAlt) {
    // 숙박이 있는 도시만 구역 원을 그린다(박 수 0은 숙박 없음). 추천 구역(최대 3곳)을 모두 그리고 고른 구역은 chosen(T-078 8단계).
    // 고른 장소 점은 구역이 왜 거기인지 보인다(구역은 고른 곳의 가운데에서 가깝다)
    const zs = t.nightsOf(city.id) > 0 ? choicesOf(city.id).zones.map((z) => ({ id: z.id, name: z.name, lat: z.lat, lon: z.lon, chosen: z.chosen })) : [];
    scene = stayScene({ city: { id: city.id, name: destName(city), lat: city.lat, lon: city.lon }, zones: zs, dots: picksOf(city.id).map((p) => ({ id: p.id, name: placeTitle(p), lat: p.lat, lon: p.lon })) });
    if (unresolved && !tier2Ready) scene.pending = true; // 도시 파일을 읽는 동안 지도는 기다렸다가 한 번에 그린다
  }
  return { active: !!city, cityId: city ? city.id : null, altOpen, setAltOpen, preview: previewAlt ? preview : null, setPreview, previewAlt, scene, needTier2: unresolved && !tier2Ready, picksOf, zoneOf, choicesOf };
}

/**
 * 숙박 모드 시트(문서 03 2판 "숙박 모드"). sv: useStayView의 값, go: 화면 위치 바꾸기(nav2), ask: 확인 시트, cityName(id): 여행지 이름
 */
export function StayView({ t, sv, go, ask, cityName, side = false }) {
  const [intro] = useState(() => !stayIntroShown);
  useEffect(() => { stayIntroShown = true; }, []);
  const plan = t.plan, trip = plan.trip, order = trip.cities || [];
  const dayCount = t.days.length;
  const tot = stayTotals(order, t.nightsOf, dayCount);
  const pace = paceView(t.stayOrder || order, dayCount, t.interLeg, cityName); // 바쁜 계획 알림과 긴 이동(D-115). 당일치기 여행지는 옮겨 다니는 곳으로 세지 않는다(D-131)
  const rows = cityRows(order, t.days, t.nightsOf, t.dayTrips, t.passTrips); // 날짜 범위(일정 생성과 같은 날짜 배분). 들렀다 가는 곳의 줄에는 다음 숙박지가 적힌다(D-163)
  const edgeNotes = edgeShortNotes(t.dayPlan && t.dayPlan.short, t.stayOrder || order, t.edgeMust, cityName, t.tripCount); // 하루뿐이라 볼 시간이 없는 첫·마지막 여행지(D-151)
  // 묵는 곳과 박 수를 그렇게 잡은 까닭(D-161): 도시 줄마다 한 줄. 왜 묵는지(또는 왜 당일치기인지), 왜 그 박 수인지
  const tp = t.tripPlan || {}, reasons = stayReasons({ order, stayOrder: t.stayOrder || order, tripPlan: tp, days: (t.dayPlan && t.dayPlan.days) || {}, need: (t.dayPlan && t.dayPlan.need) || {}, plain: t.plainDays || {}, fixed: t.fixedDays || {}, tripCount: t.tripCount || {}, pass: t.passTrips || {}, passLegs: Object.fromEntries(Object.entries(t.passTrips || {}).map(([id, o]) => [id, { in: t.interLeg(o.from, id), out: t.interLeg(id, o.to) }])), edgeMin: t.edgeMin || {}, known: t.knownBy || {}, nights: Object.fromEntries(order.map((id) => [id, t.nightsOf(id)])) }, cityName);
  // 박 수를 바꾸면 박 수를 정하지 않은 다른 여행지가 기간에 맞춰 함께 달라진다. 바꾸기 전 값을 적어 두었다가 다시 그린 뒤 어디가 바뀌었는지 알린다(T-119, staymodel.nightsChangeText)
  const nightsSig = order.map((id) => t.nightsOf(id)).join(","), pend = useRef(null);
  useEffect(() => { const p = pend.current; if (!p || p.sig === nightsSig) return; pend.current = null;
    const base = (t.dayTrips || {})[p.cityId];
    const text = nightsChangeText(p.cityId, p.before, Object.fromEntries(order.map((id) => [id, t.nightsOf(id)])), cityName, base ? cityName(base) : ""); if (text) t.setNotice(text); });
  const noteNights = (cityId) => { pend.current = cityId ? { cityId, sig: nightsSig, before: Object.fromEntries(order.map((id) => [id, t.nightsOf(id)])) } : null; };
  // 기간과 박 수가 맞아지는 순간 기간 일치 표시에 반짝임 한 번(문서 04 7절). 처음 그릴 때는 띄우지 않는다
  const chipRef = useRef(null), okRef = useRef(null);
  useEffect(() => { if (okRef.current === false && tot.ok) sparkle(chipRef.current); okRef.current = tot.ok; }, [tot.ok]);
  const chip = html`<div class=${"u2-chk is-static" + (tot.ok ? " is-ok" : "")} role="status">
    <span ref=${chipRef}>${tot.ok ? html`<${Icon} name="check" size=${15} />기간과 맞음` : html`<${Icon} name="alert" size=${15} />확인 필요: 기간은 ${tot.need}박`}</span></div>`;
  return html`<${StoryHead} eyebrow="머무는 곳 이야기" title=${`숙박 ${tot.nights}박`} sub=${staySubline(periodTitle(trip.start, trip.end), dayCount)} aside=${chip} wideSub=${true} />
    <${NightBand} t=${t} order=${order} need=${tot.need} intro=${intro} cityName=${cityName} nights=${tot.nights} />
    <p class="u2-stay-why">${stayWhy(t.activeMin, t.edgeApplied, Object.keys(tp.auto || {}).length > 0)}</p>
    ${pace.warn && html`<p class="u2-warnline u2-pace"><${Icon} name="alert" size=${16} /><span>${pace.warn}</span></p>`}
    ${pace.note && html`<p class="u2-small-note u2-pace-note">${pace.note}</p>`}
    ${t.dayPlan && t.dayPlan.over && html`<p class="u2-warnline u2-stay-over"><${Icon} name="alert" size=${16} /><span>고른 장소를 다 보기에는 날이 모자랍니다. 넘치는 장소는 일정을 만들 때 날짜에 들지 못한 장소로 남습니다.</span></p>`}
    ${edgeNotes.map((x) => html`<p class="u2-warnline u2-stay-edge" key=${x.id}><${Icon} name="alert" size=${16} /><span>${x.text}</span></p>`)}
    <ul class=${"u2-sl" + (intro ? " is-intro" : "")} aria-label="여행지별 숙박">
      ${rows.map((r, i) => html`<${StayRow} key=${r.cityId} t=${t} sv=${sv} go=${go} r=${r} i=${i} count=${order.length} cityName=${cityName} onNights=${noteNights} why=${reasons[r.cityId] || ""} />`)}
    </ul>
    ${t.role === "sub" && html`<div class="u2-stay-role"><p class="u2-small-note">서브 수립자: 박 수·순서·대안은 메인 수립자가 바꿉니다. 바꾸고 싶은 점은 메모로 제안할 수 있습니다.</p>
      <button type="button" class="u2-btn is-quiet is-sm" aria-haspopup="dialog" onClick=${() => t.propose("memo")}>메모 제안 보내기</button></div>`}
    ${t.role === "viewer" && html`<p class="u2-small-note u2-rolenote">열람만 할 수 있습니다.</p>`}
    ${!side && html`<${AltSection} t=${t} sv=${sv} ask=${ask} cityName=${cityName} />`}`;
}

/**
 * 박 수 띠(문서 04 5절): 한 칸이 하룻밤, 도시별로 묶음, 넘친 칸은 흙빛, 모자라면 빈 칸. 위에 도시 이름(겹치면 띠 아래로 내린다, 시안 B2 fixBand).
 * 칸은 새로 생길 때만 왼쪽에서 자란다(문서 04 7절 블록·막대 자라기). 앱을 연 뒤 처음 볼 때는 모든 칸이 차례로 자란다
 */
function NightBand({ t, order, need, intro, cityName, nights }) {
  const groups = nightBand(order, t.nightsOf, need);
  const keys = groups.flatMap((g) => g.cells.map((c) => c.key));
  const st = useRef(null);
  if (!st.current) st.current = { seen: new Set(intro ? [] : keys), grow: new Map(), first: true };
  const s = st.current;
  let k = 0;
  for (const key of keys) { if (!s.seen.has(key)) { s.seen.add(key); s.grow.set(key, s.first ? Math.min(k, 20) * 0.04 + 0.25 : 0); } k++; }
  for (const key of [...s.seen]) if (!keys.includes(key)) s.seen.delete(key); // 줄였다가 다시 늘리면 그 칸은 다시 자란다
  s.first = false;
  const ref = useRef(null);
  // 도시 이름이 옆 이름과 겹치면 띠 아래 줄로 내린다. 마지막 이름이 띠 밖으로 나가면 오른쪽에 맞춘다(그릴 때마다 다시 잰다)
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const gs = [...el.querySelectorAll(".u2-nb-g")];
    gs.forEach((g) => g.classList.remove("is-lo", "is-end"));
    const lab = (g) => g.firstElementChild.getBoundingClientRect();
    const last = gs[gs.length - 1];
    if (last && lab(last).right > el.getBoundingClientRect().right + 0.5) last.classList.add("is-end");
    let hi = -Infinity, lo = -Infinity;
    for (const g of gs) {
      const r = lab(g);
      if (r.left >= hi + 4) hi = r.right;
      else if (r.left >= lo + 4) { g.classList.add("is-lo"); lo = r.right; }
      else hi = r.right;
    }
    el.classList.toggle("has-lo", gs.some((g) => g.classList.contains("is-lo")));
  });
  if (!groups.length) return null;
  return html`<div class="u2-nb" ref=${ref} role="img" aria-label=${`박 수 띠: 숙박 ${nights}박, 기간 ${need}박`}>
    ${groups.map((g) => html`<div class="u2-nb-g" key=${g.cityId || "empty"} style=${{ flex: g.cells.length }} aria-hidden="true">
      <span>${g.cityId ? cityName(g.cityId) : "빈 박"}</span>
      <div class="u2-nb-cs">${g.cells.map((c) => html`<i key=${c.key} class=${"u2-nb-c" + (c.over ? " is-over" : "") + (c.empty ? " is-empty" : "") + (s.grow.has(c.key) ? " is-grow" : "")} style=${s.grow.get(c.key) ? { "--d": `${s.grow.get(c.key).toFixed(2)}s` } : null}></i>`)}</div>
    </div>`)}
  </div>`;
}

/**
 * 도시 줄(문서 04 5절, 시안 B2): 순서 ▲▼(메인 수립자, 여행지가 둘 이상), 이름·원어, 숙박 구역, 박 수 − 수 +(원형 44px). 날짜 범위는 박 수 아래에 작게 둔다
 * (시안은 이름 옆이었으나 ▲▼ 칸과 44px 단추를 두면 폰 폭에서 구역 이름이 잘려 옮겼다).
 * 줄을 누르면 지도가 그 도시의 숙박 구역으로 간다(nav2.stayCity). 박 수를 바꾸면 1판 숙박 탭의 숙박 일수 입력처럼 그 여행지의 박 수만 정한다(setLodging).
 * why: 그곳에 묵는(또는 당일치기로 다녀오는) 까닭과 박 수의 까닭 한 줄(D-161, staymodel.stayReasons). 줄 아래에 작게 적는다.
 * 당일치기 여행지의 줄(D-163): 까닭 글 아래에 "다녀오는 날·방식 바꾸기" 단추(메인 수립자). 줄을 고르면 줄 아래에 다녀오는 방식과 다녀오는 날을 정하는 칸(TripPicker)이 열린다
 */
function StayRow({ t, sv, go, r, i, count, cityName, onNights = () => {}, why = "" }) {
  const c = t.cityById(r.cityId), name = cityName(r.cityId), loc = localName(c);
  const n = t.nightsOf(r.cityId), on = r.cityId === sv.cityId;
  const zl = zoneLine(n, n > 0 ? sv.zoneOf(r.cityId) : null, r.base ? cityName(r.base) : "", r.count > 0, r.onward ? cityName(r.onward) : ""); // 당일치기 여행지는 본거지를, 들렀다 가는 곳은 다음 숙박지를 적는다(D-131, D-163)
  const isTrip = !!(r.base || r.onward); // 당일치기 여행지(들렀다 가는 곳 포함)
  const nText = nightsText(n); // 당일치기도 박 수 칸은 "당일"이다(칸이 좁다). 어디에서 다녀오는지는 둘째 줄에 적는다
  const range = r.count ? dayRangeText(r.first, r.last) : "날짜 없음";
  const canEdit = t.canEdit, ord = canEdit && count > 1;
  const zoneText = `${zl.label}${zl.name ? ` ${zl.name}` : ""}`;
  const pick = () => { sv.setPreview(null); if (!on) go({ stayCity: r.cityId }, { replace: true }); };
  const setN = (v) => { if (!t.canEdit) { t.deny(); return; } const nv = Math.max(NIGHTS_MIN, Math.min(NIGHTS_MAX, v)); if (nv !== Number(n)) onNights(r.cityId); t.setLodging(r.cityId, { nights: nv }); };
  // 더 줄이거나 늘릴 수 없을 때(T-116): 단추를 흐리게 두되 누르면 이유를 알린다(전에는 이유 없이 눌리지 않았다)
  const stopDown = nightsStop(n, -1), stopUp = nightsStop(n, 1);
  return html`<li class=${"u2-sr" + (on ? " is-on" : "") + (ord ? " has-ord" : "")} style=${{ "--d": `${(0.2 + i * 0.06).toFixed(2)}s` }}>
    ${ord && html`<span class="u2-sr-ord">
      <button type="button" class="u2-sr-mv" aria-label=${`${name} 순서 앞으로`} disabled=${i === 0} onClick=${() => { onNights(null); t.moveDest(r.cityId, -1); }}><${Icon} name="chevUp" size=${20} /></button>
      <button type="button" class="u2-sr-mv" aria-label=${`${name} 순서 뒤로`} disabled=${i === count - 1} onClick=${() => { onNights(null); t.moveDest(r.cityId, 1); }}><${Icon} name="chevDown" size=${20} /></button>
    </span>`}
    <button type="button" class="u2-srm" aria-pressed=${on ? "true" : "false"} aria-label=${`${name} ${range} ${nText}, ${zoneText}, 지도에서 보기`} onClick=${pick}>
      ${!ord && html`<span class=${"u2-sr-dot" + (n > 0 ? "" : " is-day")} aria-hidden="true"></span>`}
      <span class="u2-sr-tx">
        <span class="u2-sr-nm"><b>${name}</b>${loc && html`<span class="u2-loc">${loc}</span>`}</span>
        <span class=${"u2-sr-sb" + (zl.warn ? " is-warn" : "") + (isTrip ? " is-trip" : "")}>${zl.pin && html`<${Icon} name="pin" size=${14} />`}<span class="u2-sr-zl">${zl.label}${zl.map ? " · 지도에서 보기" : ""}</span>${zl.name && html`<span class="u2-loc">${zl.name}</span>`}</span>
      </span>
    </button>
    ${canEdit ? html`<span class="u2-step" role="group" aria-label=${`${name} 박 수`}>
      <button type="button" class="u2-round" aria-label=${`${name} 1박 줄이기${stopDown ? `: ${stopDown}` : ""}`} aria-disabled=${stopDown ? "true" : null} title=${stopDown || null} onClick=${() => (stopDown ? t.setNotice(stopDown) : setN(n - 1))}><${Icon} name="minus" size=${18} /></button>
      <span class="u2-sr-n"><b>${nText}</b><small>${range}</small></span>
      <button type="button" class="u2-round" aria-label=${`${name} 1박 늘리기${stopUp ? `: ${stopUp}` : ""}`} aria-disabled=${stopUp ? "true" : null} title=${stopUp || null} onClick=${() => (stopUp ? t.setNotice(stopUp) : setN(n + 1))}><${Icon} name="plus" size=${18} /></button>
    </span>` : html`<span class="u2-sr-n"><b>${nText}</b><small>${range}</small></span>`}
    ${why && html`<p class="u2-sr-why">${why}</p>`}
    ${isTrip && canEdit && !on && html`<button type="button" class="u2-sr-opt" aria-label=${`${name} 다녀오는 날과 방식 바꾸기`} onClick=${pick}><${Icon} name="calendar" size=${14} />다녀오는 날·방식 바꾸기</button>`}
    <${Fold} open=${on && n > 0} cls="u2-ex u2-zfold"><${ZonePicker} t=${t} sv=${sv} cityId=${r.cityId} name=${name} /></${Fold}>
    <${Fold} open=${on && isTrip} cls="u2-ex u2-zfold"><${TripPicker} t=${t} cityId=${r.cityId} name=${name} cityName=${cityName} /></${Fold}>
  </li>`;
}

/**
 * 당일치기 정하기(문서 03 5절, D-163): 고른 당일치기 여행지 줄 아래에 다녀오는 방식(본거지에서 다녀오기 / 다음 숙박지로 가는 길에 들르기)과 다녀오는 날을 정하는 칸.
 * 메인 수립자(와 연결 전 기기)가 누르면 숙박 값에 적고(setLodging: nights 0, onward, tripDay) "되돌리기" 알림. 서브 수립자·공유자는 보기만 한다.
 * 다른 당일치기가 쓰는 날을 고르면 두 곳의 날을 맞바꾼다. 들렀다 가는 곳은 날을 고르지 않는다(앞 숙박지를 떠나는 날이다)
 */
function TripPicker({ t, cityId, name, cityName }) {
  const order = (t.plan.trip && t.plan.trip.cities) || [], bases = t.dayTrips || {}, base = bases[cityId] || null, baseName = base ? cityName(base) : "";
  const oc = onwardChoice(order, bases, t.passTrips || {}, cityId), thru = !!oc.on, stop = onwardStop(oc, cityName);
  const day = (t.days || []).findIndex((d) => d.cityId === cityId); // 지금 받은 날(없으면 -1)
  const choices = thru || !base ? [] : tripDayChoices(t.days, base, cityId), mine = choices.find((c) => c.state === "on") || null;
  const setMode = (onward) => {
    if (!t.canEdit) { t.deny(); return; }
    if (onward === thru) return;
    if (onward && stop) { t.setNotice(stop); return; }
    t.withUndo(onward ? `${name}: ${cityName(oc.from)}에서 떠나는 날에 들르고 그날 밤부터 ${cityName(oc.to)}에 묵습니다.` : `${name}: ${baseName}에 묵으면서 다녀옵니다.`, () => t.setLodging(cityId, { nights: 0, onward }));
  };
  const setDay = (c) => {
    if (!t.canEdit) { t.deny(); return; }
    if (c.state === "on") return;
    const why = tripDayStop(c, baseName); if (why) { t.setNotice(why); return; }
    t.withUndo(`${name}: ${c.n}일째에 다녀옵니다.${c.state === "other" ? ` ${cityName(c.by)}의 날과 맞바꿨습니다.` : ""}`, () => {
      t.setLodging(cityId, { nights: 0, tripDay: c.k });
      if (c.state === "other" && c.by) t.setLodging(c.by, { tripDay: mine ? mine.k : null }); // 맞바꾼다(내 날이 없었으면 그 여행지는 남은 날로 간다)
    });
  };
  const modeRow = (onward, label, note, off) => {
    const onNow = onward === thru;
    const inner = html`<span class=${"u2-zr-mk" + (onNow ? " is-on" : "")} aria-hidden="true">${onNow && html`<${Icon} name="check" size=${14} />`}</span><span class="u2-zr-tx"><b>${label}</b><small>${note}</small></span>`;
    return html`<li>${t.canEdit
      ? html`<button type="button" class=${"u2-zr" + (onNow ? " is-on" : "") + (off ? " is-off" : "")} role="radio" aria-checked=${onNow ? "true" : "false"} aria-disabled=${off ? "true" : null} aria-label=${`${label}, ${note}`} onClick=${() => setMode(onward)}>${inner}</button>`
      : html`<div class=${"u2-zr is-ro" + (onNow ? " is-on" : "")}>${inner}</div>`}</li>`;
  };
  const toName = oc.to ? cityName(oc.to) : "";
  return html`<div class="u2-zp u2-tp" role="group" aria-label=${`${name} 당일치기 정하기`}>
    <p class="u2-zp-hd">다녀오는 방식</p>
    <ul class="u2-zl" role="radiogroup" aria-label=${`${name} 다녀오는 방식`}>
      ${modeRow(false, baseName ? `${baseName}에서 다녀오기` : "묵는 곳에서 다녀오기", baseName ? `${baseName}에 묵으면서 하루 다녀오고, ${towardKo(baseName)} 돌아옵니다.` : "묵는 곳에서 하루 다녀옵니다.", false)}
      ${modeRow(true, oc.from && toName ? `${cityName(oc.from)} → ${toName} 가는 길에 들르기` : "다음 숙박지로 가는 길에 들르기", stop || `${cityName(oc.from)}에서 떠나는 날에 들르고, 돌아가지 않고 그날 밤부터 ${toName}에 묵습니다.`, !!stop)}
    </ul>
    ${thru ? html`<p class="u2-zp-note">${day >= 0 ? `${cityName(oc.from)}에서 떠나는 ${day + 1}일째(${longDate(t.days[day].date)})에 들르고, 그날 밤부터 ${toName}에 묵습니다.` : `${toName}의 날이 하루뿐이라 들를 날이 없습니다. ${toName}의 박 수를 늘리세요.`} 짐을 가지고 다니는 날입니다.</p>`
      : html`<p class="u2-zp-hd u2-tp-hd2">다녀오는 날</p>
        ${choices.length === 0 ? html`<p class="u2-zp-none">다녀올 수 있는 날이 없습니다. ${baseName ? `${baseName}의 박 수를 늘리세요.` : ""}</p>` : html`<ul class="u2-tp-days" aria-label=${`${name} 다녀오는 날`}>${choices.map((c) => {
          const off = c.state === "first" || c.state === "last", sub = c.state === "first" ? "도착하는 날" : c.state === "last" ? "마지막 날" : c.state === "other" ? cityName(c.by) : longDate(c.date);
          const inner = html`<b>${c.n}일째</b><small>${sub}</small>`;
          return html`<li key=${c.k}>${t.canEdit
            ? html`<button type="button" class=${"u2-tp-day" + (c.state === "on" ? " is-on" : "") + (off ? " is-off" : "")} aria-pressed=${c.state === "on" ? "true" : "false"} aria-disabled=${off ? "true" : null}
                aria-label=${`${c.n}일째 ${longDate(c.date)}${c.state === "on" ? ", 지금 다녀오는 날" : off ? `, ${sub}, 고를 수 없음` : c.state === "other" ? `, ${sub}의 날과 맞바꾸기` : ", 이 날에 다녀오기"}`} onClick=${() => setDay(c)}>${inner}</button>`
            : html`<div class=${"u2-tp-day is-ro" + (c.state === "on" ? " is-on" : "") + (off ? " is-off" : "")}>${inner}</div>`}</li>`;
        })}</ul>`}
        <p class="u2-zp-note">${mine ? `${baseName}에 묵는 날 가운데 고릅니다. 다른 당일치기가 쓰는 날을 고르면 서로 맞바꿉니다.` : `${baseName}에 묵는 날 가운데 고릅니다.`}${t.canEdit ? "" : " 날과 방식은 메인 수립자가 정합니다."}</p>`}
    ${thru && !t.canEdit && html`<p class="u2-zp-note">날과 방식은 메인 수립자가 정합니다.</p>`}
  </div>`;
}

/**
 * 숙박 구역 고르기(T-078 8단계, 1판 S4 숙박 탭의 추천 구역 칩에서 복사): 고른 도시 줄 아래에 추천 구역(최대 3곳, 숙박 수 순)과 근거 한 줄.
 * 메인 수립자(와 연결 전 기기)가 누르면 그 구역을 계획에 적고(setLodging, 1판과 같은 값) "되돌리기" 알림. 고른 구역은 ✓와 "고른 구역", 지도에서는 진한 실선 원.
 * 구역이 없으면 1판처럼 이유를 보인다. 서브 수립자·공유자는 보기만 한다(1판은 칩을 잠갔다)
 */
function ZonePicker({ t, sv, cityId, name }) {
  const city = t.cityById(cityId);
  const ch = sv.choicesOf(cityId);
  const hasIt = !!t.plan.itinerary;
  const choose = (z) => {
    if (!t.canEdit) { t.deny(); return; }
    if (z.chosen) return;
    const patch = zonePatch(city, z.id); if (!patch) return;
    t.withUndo(`${name} 숙박 구역: ${z.name || "고른 구역"}. ${hasIt ? "일정을 다시 만들면 이 구역에서 하루를 시작합니다." : "일정을 만들면 이 구역에서 하루를 시작합니다."}`, () => t.setLodging(cityId, patch));
  };
  return html`<div class="u2-zp" role="group" aria-label=${`${name} 숙박 구역 고르기`}>
    <p class="u2-zp-hd">숙박 구역 고르기</p>
    ${ch.zones.length === 0 ? html`<p class="u2-zp-none">${zoneNone(ch.why)}</p><p class="u2-zp-note">일정은 도시 중심에서 시작합니다.</p>` : html`
      <ul class="u2-zl">${ch.zones.map((z) => {
        const why = zoneReason(z, ch.focus), label = z.name || "이름 없는 구역";
        const inner = html`<span class=${"u2-zr-mk" + (z.chosen ? " is-on" : "")} aria-hidden="true">${z.chosen && html`<${Icon} name="check" size=${14} />`}</span>
          <span class="u2-zr-tx"><b lang="es">${label}</b><small>${why}</small></span>
          ${z.chosen && html`<span class="u2-zr-tag">고른 구역</span>`}`;
        return html`<li key=${z.id}>${t.canEdit
          ? html`<button type="button" class=${"u2-zr" + (z.chosen ? " is-on" : "")} aria-pressed=${z.chosen ? "true" : "false"} aria-label=${`${label}, ${why}${z.chosen ? ", 고른 구역" : ", 이 구역 고르기"}`} onClick=${() => choose(z)}>${inner}</button>`
          : html`<div class=${"u2-zr is-ro" + (z.chosen ? " is-on" : "")}>${inner}</div>`}</li>`;
      })}</ul>
      <p class="u2-zp-note">${zoneHint(!!ch.chosenId, hasIt)}${t.canEdit ? "" : " 구역은 메인 수립자가 고릅니다."}</p>`}
  </div>`;
}

/**
 * 전체 일정 대안(문서 03 4.5, 1판 components/trip_alts.js에서 복사(T-078)): "다른 안 보기"를 누르면 그 자리에서 펼친다.
 * 안마다 순서·박 수, 구간별 수단과 시간(계산/추정), 이동 시간 합, 4시간 넘는 구간의 흙빛 경고와 들를 만한 곳(누르면 여행지에 추가), 고른 장소가 일수보다 많은 여행지.
 * "이 안 적용"(메인 수립자만): 날짜에 배치한 장소가 있으면 확인 시트로 "유지하고 적용 / 배치 풀고 적용 / 취소"를 묻는다(1판 TripAlts의 altask). 적용과 여행지 추가는 되돌릴 수 있다.
 * 안의 머리를 누르면 지도에 그 안의 경로를 보인다(다시 누르면 숙박 구역 지도로). 여행지가 한 곳이면 안내 문구만
 */
function AltSection({ t, sv, ask, cityName, card = false }) {
  const order = t.plan.trip.cities || [];
  if (order.length < 2) return html`<p class="u2-note u2-alt-none">여행지를 둘 이상 고르면 순서와 박 수를 바꾼 안을 견줄 수 있습니다.</p>`;
  const open = card || sv.altOpen, alts = t.tripAlts; // 넓은 화면 3열의 오른쪽 열(card)은 늘 펼쳐 둔다(T-078 9단계)
  const assigned = Object.values(t.plan.days || {}).flat().length; // 1판 app.js의 assignedCount
  const cur = t.plan.trip.foreignBalance || "balance"; // 지금의 추천 기준: 순서와 박 수가 지금과 같은 안은 이것만 견준다(T-119)
  const kinds = alts ? alts.map((a) => a.title).join(" · ") : `기본안 · 이동 최소안 · 대표 명소안${t.prof.tastes.length ? " · 취향안" : ""}`;
  const apply = async (a) => {
    if (!t.canEdit) { t.deny(); return; }
    const how = altApply(a, cur); if (how === "none") return; // 지금과 같은 안(T-119)
    let keep = true;
    if (assigned > 0 && how === "all") {
      const r = await ask({ title: `${a.title} 적용`, text: `날짜에 배치한 장소 ${assigned}곳이 있습니다. 배치를 유지할까요? 적용하면 여행지 순서, 박 수, 추천 기준이 함께 바뀝니다.`, ok: "유지하고 적용", alt: "배치 풀고 적용", cancel: "취소" });
      if (!r) return;
      keep = r !== "alt";
    }
    sv.setPreview(null);
    t.withUndo(how === "balance" ? `추천 기준을 "${BALANCE_KO[a.balance] || a.balance}"(으)로 바꿨습니다. 순서와 박 수는 지금과 같습니다.` : `${a.title}을 적용했습니다.${keep ? "" : " 날짜 배치를 풀었습니다. 일정을 다시 만드세요."}`, () => t.applyAlt(a, keep)); // 알림 글은 controller.applyAlt와 같다
  };
  const addStop = (id) => t.withUndo(`${cityName(id)}을(를) 여행지에 추가했습니다.`, () => t.addDest(id));
  const anyEst = !!alts && alts.some((a) => a.estimateLegs > 0);
  const body = html`<div class="u2-alts-in" id="u2-alts-ex">
      ${!alts ? html`<p class="u2-alt-intro">도시 사이 이동 시간을 읽는 중…</p>` : html`
        <p class="u2-alt-intro">같은 여행지를 기준만 바꿔 짠 안입니다. 적용하면 여행지 순서, 박 수, 추천 기준이 함께 바뀝니다. 안의 이름을 누르면 지도에 그 경로를 보입니다.</p>
        ${alts.map((a) => html`<${AltCard} key=${a.key} v=${altView(a, cityName, cur)} on=${sv.preview === a.key} canEdit=${t.canEdit}
          onPreview=${() => sv.setPreview(sv.preview === a.key ? null : a.key)} onApply=${() => apply(a)} onAddStop=${addStop} />`)}
        <p class="u2-alt-note">${anyEst ? ALT_ESTIMATE_NOTE : TIMETABLE_NOTE}</p>`}
    </div>`;
  if (card) return html`<section class="u2-alts is-card" aria-label="전체 일정 대안">
    <h2 class="u2-altbtn u2-alts-hd"><${Icon} name="route" size=${20} /><span><b>전체 일정 대안</b><small>${kinds}</small></span></h2>${body}</section>`;
  return html`<section class="u2-alts" aria-label="전체 일정 대안">
    <button type="button" class="u2-altbtn" aria-expanded=${open ? "true" : "false"} aria-controls="u2-alts-ex" onClick=${() => sv.setAltOpen(!open)}>
      <${Icon} name="route" size=${20} /><span><b>다른 안 보기</b><small>${kinds}</small></span><${Icon} name="chevDown" cls="u2-cost-chev" size=${18} />
    </button>
    <${Fold} open=${open} cls="u2-ex u2-altfold">${body}</${Fold}>
  </section>`;
}

/** 넓은 화면 3열 오른쪽 열의 전체 일정 대안 카드(T-078 9단계): 가운데 열의 도시 줄·박 수와 왼쪽 지도의 경로를 함께 보며 안을 견준다 */
export function StaySide({ t, sv, ask, cityName }) {
  return html`<section class="u2-card u2-rplace u2-ralts" aria-label="전체 일정 대안"><div class="u2-rplace-in"><${AltSection} t=${t} sv=${sv} ask=${ask} cityName=${cityName} card=${true} /></div></section>`;
}

/** 대안 한 안(1판 TripAlts의 altcard를 2판 모양으로). v: staymodel.altView의 값 */
function AltCard({ v, on, canEdit, onPreview, onApply, onAddStop }) {
  return html`<article class=${"u2-alt" + (on ? " is-on" : "")} data-alt=${v.key} aria-label=${v.title}>
    <button type="button" class="u2-alt-hd" aria-pressed=${on ? "true" : "false"} aria-label=${`${v.title}, ${v.basis}. ${on ? "지도에서 이 안의 경로 감추기" : "지도에 이 안의 경로 보기"}`} onClick=${onPreview}>
      <span class="u2-alt-tt"><b>${v.title}</b><small>${v.basis}</small></span>
      ${v.base ? html`<span class="u2-alt-badge is-now">지금</span>` : v.same ? html`<span class="u2-alt-badge">기본안과 같음</span>` : null}
      <span class="u2-alt-map"><${Icon} name="route" size=${16} />${on ? "지도에 보는 중" : "지도"}</span>
    </button>
    <p class="u2-alt-route">${v.stops.map((s, i) => html`${i > 0 && html`<span class="u2-alt-arr" aria-hidden="true">›</span>`}<span class="u2-alt-stop">${s.name} <b>${s.text}</b></span>`)}</p>
    <ul class="u2-alt-legs" aria-label="구간별 이동">${v.legs.map((l, i) => html`<li key=${i}><${Icon} name=${MODE_ICON[l.mode] || "route"} size=${15} /><span>${l.fromName} → ${l.toName}</span><b>${l.label} ${l.time}</b><${Tag} kind=${l.tag === "계산" ? "calc" : "est"} /></li>`)}</ul>
    <p class="u2-alt-sum">이동 시간 합 <b>${v.total}</b> · 추천 기준 ${v.balance}</p>
    ${v.long.map((l, i) => html`<div class="u2-alt-long" key=${i}>
      <p class="u2-warnline"><${Icon} name="alert" size=${16} /><span>${l.fromName} → ${l.toName} 구간이 4시간을 넘습니다(${l.time}).</span></p>
      ${l.stops.length > 0 && html`<div class="u2-alt-stops"><span>들를 만한 곳</span>${l.stops.map((s) => (canEdit
        ? html`<button type="button" class="u2-alt-stopbtn" key=${s.id} aria-label=${`${s.name} 여행지에 추가`} onClick=${() => onAddStop(s.id)}><span><${Icon} name="plus" size=${14} />${s.name}</span></button>`
        : html`<span class="u2-alt-stopnm" key=${s.id}>${s.name}</span>`))}</div>`}
    </div>`)}
    ${v.over.length > 0 && html`<p class="u2-warnline"><${Icon} name="alert" size=${16} /><span>${v.overTitle}: ${v.over.map((o) => o.text).join(", ")}</span></p>`}
    ${canEdit && v.apply === "all" && html`<button type="button" class="u2-btn is-quiet is-sm u2-alt-apply" onClick=${onApply}>이 안 적용</button>`}
    ${canEdit && v.apply === "balance" && html`<button type="button" class="u2-btn is-quiet is-sm u2-alt-apply" aria-label=${`${v.title}: 추천 기준만 ${v.balance}(으)로 적용`} onClick=${onApply}>추천 기준만 적용</button>`}
    ${canEdit && !v.base && v.apply === "none" && html`<p class="u2-small-note u2-alt-same">지금 일정과 같아 적용할 것이 없습니다.</p>`}
  </article>`;
}
