// 2판 장소 모드(T-078 5단계). docs/03-screen-flow.md 2판 "장소 모드"·4.1~4.4, docs/04-design-rules.md 2판 5절(장소 줄, 범주 칩, 알림)·6절(장소 모드 지도)·7절, 기준 시안 B2(#s5).
// 시트: 머리말("1–3일째 이야기 · 가 볼 곳"), 도시 고르기(도시 이름 단추 → 그 자리에 도시 목록과 도시 소개 한 줄, 이 도시에서 고른 곳 모두 지우기), 고른 곳 수, "추천 / 전체 후보",
// 범주 칩 한 줄(앱 데이터의 범주 이름과 수, 단색 아이콘), 추천의 두 묶음("인기", "취향: 범주 이름")과 추천 기준, 그 밖에 고른 곳, 장소 줄(이름·원어·한 줄 설명·근거, 오른쪽 + / ✓),
// 전체 후보의 이름 검색, 추천 모두 담기, 직접 추가. 줄을 누르면 그 줄 아래에 장소 설명(placebody.js)을 펼치고 그 안에 + / ✓ 단추를 둔다(주소 #places/도시 ID/p/장소 ID).
// 지도: 그 도시의 후보 핀(빈 원)과 고른 핀(채운 원 ✓), 범주 칩에 들지 않는 핀은 흐리게(mapmodel.placesScene, map2.js). 핀을 누르면 목록의 그 줄을 펼치고 그 줄로 옮긴다(app2.js).
// 1판에서 복사(T-078): screens/s3_explore.js의 추천 계산(E2 recommendForDestination: 하루 6곳 × 그 여행지의 일수(D-098), 추천 기준의 몫), 2등급 장소(도시 파일) 읽기,
// 전체 후보(이름 검색, 범주, 알려진 순 300곳), 고르기(서브 수립자는 넣기·빼기 제안, 공유자는 보기만), 이 여행지에서 고른 곳 지우기(app.js clearPicks),
// screens/s2_summary.js의 "추천 N곳 모두 담기", screens/s4_arrange.js의 직접 추가. 화면의 모양과 문구는 2판에 맞췄다(점수·순위·1등급/2등급 수는 보이지 않는다).
import { html, useEffect, useMemo, useRef, useState } from "../lib.js";
import { StoryHead, Fold, sparkle, prefersReducedMotion } from "./components.js";
import { Icon, CityArt } from "./icons.js";
import { localName, dayRangeText } from "./model.js";
import { placesScene } from "./mapmodel.js";
import { placeTitle, placementMap, placementText } from "./daymodel.js";
import { PlaceBody } from "./placebody.js";
import { ALL_LIMIT, BALANCE_LABEL, placesEyebrow, cityIntro, matchesCat, categoryChips, recGroups, allWhy, rowView, extraIds, pinsOf, pickedCount, parseCustom, allCountText } from "./placesmodel.js";
import { tripAction, ACTION_LABEL, pickHint, noDayHint } from "./tripmodel.js";
import { driftState } from "./staymodel.js";
import { recommendForDestination, recommendByTime } from "../engines/e2.js";
import { filterPlaces, sortByProminence } from "../data/places.js";
import { inDest, destName } from "../data/dest.js";

// 목록 줄은 앱을 연 뒤 장소 모드를 처음 볼 때만 차례로 올라온다(문서 04 7절: 다시 그릴 때 되풀이하지 않는다)
let placesIntroShown = false;
const INTRO_MS = 1600; // 마지막 줄의 올라오기(지연 0.75초 + 0.55초)가 끝난 뒤 움직임 표시를 거둔다

/**
 * 장소 모드의 값(시트와 지도가 같이 쓴다). app2가 늘 부르고(훅 차례), active일 때만 도시 파일을 읽고 계산한다.
 * t: controller, tier1: 1등급 장소 전체(data.tier1), cityId: 보는 도시, explore: nav2의 장소 모드 보기 상태, onLoaded(cityId): 도시 파일을 읽은 뒤(처음 주소의 펼침 되살리기).
 * 돌려주는 값: {active, city, cityId, loading, list, q, cat, balance, groups, chips, total, pickedN, recN, restRec, rowIds, scene}
 */
export function usePlacesView({ t, tier1 = [], cityId = null, explore = {}, active = false, onLoaded = null }) {
  // 1판에서 복사(T-078): S3의 2등급 장소 읽기(loader.tier2 → 도시 파일. 섬은 소속 지자체 파일을 합친다, controller.loader)
  const [t2, setT2] = useState({});
  const cbRef = useRef(onLoaded); cbRef.current = onLoaded;
  const have = !!(cityId && t2[cityId]);
  useEffect(() => {
    if (!active || !cityId || have) return;
    let live = true;
    Promise.resolve().then(() => t.loader.tier2(cityId)).catch(() => []).then((rows) => {
      if (!live) return;
      setT2((m) => ({ ...m, [cityId]: Array.isArray(rows) ? rows : [] }));
      if (cbRef.current) cbRef.current(cityId);
    });
    return () => { live = false; };
  }, [active, cityId, have]);

  const city = active && cityId ? t.cityById(cityId) || null : null;
  const rows2 = city ? t2[cityId] : null;
  const loading = !!city && !rows2;
  // 1판에서 복사(T-078): S3의 후보 = 그 여행지(섬이면 소속 지자체 포함)의 1등급 + 도시 파일의 2등급
  const all = useMemo(() => (city && rows2 ? tier1.filter((p) => inDest(p, city)).concat(rows2) : []), [city && city.id, rows2, tier1]);
  const prof = t.prof, tasteKey = prof.tastes.join(",");
  // 추천 수 = 하루 수용 × 이 여행지의 일수(E2 4절 4항, D-049). 1판 S3와 같은 값(recDays → nights → 1)
  const days = (cityId && (t.recDays[cityId] || t.nights[cityId])) || 1;
  const balance = explore.balance || t.plan.trip.foreignBalance || "balance";
  // 추천하는 양은 그 여행지 날들의 활동 예산(강도의 하루 활동 시간, 이동일·첫날·마지막 날은 줄어든다)에 드는 만큼이다(controller.recPlan, e2.recommendByTime. D-141)
  const rp = cityId && t.recPlan ? t.recPlan(cityId) : null, dwellSet = t.plan.dwell || null;
  const recs = useMemo(() => (!all.length ? [] : rp ? recommendByTime(all, { tastes: prof.tastes, dayCapacity: prof.dayCapacity, days, balance }, { budgetMin: rp.budgetMin, max: rp.max, dwell: dwellSet || {} })
    : recommendForDestination(all, { tastes: prof.tastes, dayCapacity: prof.dayCapacity, days, balance })), [all, tasteKey, prof.dayCapacity, days, rp && rp.budgetMin, rp && rp.max, balance, dwellSet]);
  const list = explore.list === "all" ? "all" : "rec", q = explore.q || "", cat = explore.cat || null;
  // 1판에서 복사(T-078): S3 전체 후보 = 알려진 순(사이트링크, 조회수) 정렬, 이름 검색. 범주는 아래에서 거른다(거른 뒤 정렬과 같은 차례)
  const sortedAll = useMemo(() => (list === "all" && all.length ? sortByProminence(filterPlaces(all, { query: q })) : []), [all, list, q]);

  // "그 밖에 고른 곳"의 줄은 이 보기(도시·목록·검색어)에서 한 번 보이면 빼도 바로 사라지지 않는다(누른 자리에서 줄이 없어지지 않게)
  const sticky = useRef({ key: "", ids: [] });
  const skey = `${cityId}|${list}|${list === "all" ? q : ""}`;
  if (sticky.current.key !== skey) sticky.current = { key: skey, ids: [] };
  const sel = t.plan.selection, picked = new Set(sel), getPlace = t.getPlace, cats = t.categories;

  let groups = [], main = [], context = [], extras = [], chipsBase = [];
  if (city && !loading) {
    if (list === "rec") {
      const g = recGroups(recs, { tastes: prof.tastes, categories: cats });
      const ex = extraIds({ selection: sel, listed: new Set(recs.map((r) => r.p.id)), getPlace, city, sticky: sticky.current.ids });
      sticky.current.ids = ex;
      extras = ex.map(getPlace).filter(Boolean);
      const keep = (r) => matchesCat(r.p, cat);
      groups = [
        { key: "pop", title: "인기", note: "취향과 무관하게 이 도시에서 가장 알려진 곳", rows: g.pop.filter(keep).map((r) => rowView(r.p, r.why, city)) },
        { key: "taste", title: g.tasteTitle, note: "고른 취향에 드는 곳, 알려진 순", rows: g.taste.filter(keep).map((r) => rowView(r.p, r.why, city)) },
      ];
      main = recs.map((r) => r.p); chipsBase = [...main, ...extras];
    } else {
      const shown = sortedAll.filter((p) => matchesCat(p, cat)).slice(0, ALL_LIMIT);
      const nMatch = cat ? sortedAll.reduce((n, p) => n + (matchesCat(p, cat) ? 1 : 0), 0) : sortedAll.length;
      const ex = extraIds({ selection: sel, listed: new Set(shown.map((p) => p.id)), getPlace, city, query: q, sticky: sticky.current.ids });
      sticky.current.ids = ex;
      extras = ex.map(getPlace).filter(Boolean);
      groups = [{ key: "all", title: "전체 후보", small: allCountText(nMatch, shown.length), rows: shown.map((p) => rowView(p, allWhy(p, cats), city)) }];
      main = shown; context = sortedAll;
      const inAll = new Set(sortedAll.map((p) => p.id));
      chipsBase = sortedAll.concat(extras.filter((p) => !inAll.has(p.id)));
    }
    groups.push({ key: "extra", title: "그 밖에 고른 곳", note: "목록에 없는, 이 도시에서 고른 곳", rows: extras.filter((p) => matchesCat(p, cat)).map((p) => rowView(p, allWhy(p, cats), city)) });
  }
  // 칩의 수는 칩으로 거르기 전의 목록(추천 + 그 밖에 고른 곳, 전체 후보는 검색에 맞는 모든 곳)에서 센다
  const chips = useMemo(() => categoryChips(chipsBase, cats, cat), [list, loading, list === "all" ? sortedAll : recs, extras.map((p) => p.id).join(","), cat, cats]);
  const pins = city && !loading ? pinsOf({ main, context, extra: extras, cat, picked }) : [];
  const scene = city ? { ...placesScene({ city: { id: city.id, name: destName(city), lat: city.lat, lon: city.lon }, pins }), pending: loading } : null;
  return {
    active: !!city, city, cityId: city ? city.id : null, loading, list, q, cat, balance, groups, chips, total: chipsBase.length,
    pickedN: city ? pickedCount(sel, getPlace, city) : 0, recN: recs.length, restRec: recs.filter((r) => !picked.has(r.p.id)).map((r) => r.p.id),
    rowIds: groups.flatMap((g) => g.rows.map((r) => r.id)), scene,
  };
}

/**
 * 고르기·빼기(1판 S3의 + / ✓): 메인(과 연결 전 기기)은 바로 바꾸고 "되돌리기" 알림, ✓로 바뀌면 단추가 한 번 튀고 반짝인다(문서 04 5절·7절).
 * 서브 수립자는 1판처럼 넣기·빼기 제안 시트(controller.toggleSelect), 공유자는 막는다(단추를 보이지 않는다)
 */
function usePick(t) {
  const tRef = useRef(t); tRef.current = t;
  return (id, el) => {
    const t0 = tRef.current;
    if (t0.role === "viewer") { t0.deny(); return; }
    if (t0.role === "sub") { t0.toggleSelect(id); return; }
    const was = t0.getPlan().selection.includes(id);
    const name = placeTitle(t0.getPlace(id)) || "장소";
    t0.withUndo(was ? `고른 곳에서 뺌 · ${name}` : `고른 곳에 넣음 · ${name}`, () => t0.toggleSelect(id));
    const dot = el && (el.querySelector("i") || el);
    if (!dot || prefersReducedMotion()) return;
    // + → ✓ 튐(시안 B2 toggleAdd의 곡선)
    if (dot.animate) dot.animate([{ transform: "scale(.7)" }, { transform: "scale(1.15)" }, { transform: "scale(1)" }], { duration: 420, easing: "cubic-bezier(.34,1.56,.64,1)" });
    if (!was) sparkle(dot);
  };
}

/** 넣기·빼기 단추의 글(서브 수립자는 제안) */
const pickLabel = (role, picked) => (role === "sub" ? (picked ? "빼기 제안" : "넣기 제안") : picked ? "고른 곳에서 빼기" : "고른 곳에 넣기");

/**
 * 장소 모드 시트 내용.
 * nav: 지금 화면 위치(nav2), v: usePlacesView의 값, go: 화면 위치 바꾸기, onToggle(id): 줄 펼침·접힘(주소 /p/ID), onShow(id): 펼친 설명 안에서 다른 장소(대안 장소),
 * ask: 확인 시트, cityRows: model.cityRows(여행 순서, 날짜 범위), cityName(id).
 * side(넓은 화면 3열, T-078 9단계): 펼친 장소 설명은 오른쪽 열(PlacesSide)에 있어 줄 아래로 펼치지 않고 줄만 고른 모양으로 보인다
 */
export function PlacesView({ t, nav, v, go, onToggle, onShow, ask, cityRows = [], cityName = (id) => id, side = false }) {
  const [cityOpen, setCityOpen] = useState(false);
  const [intro, setIntro] = useState(() => !placesIntroShown);
  useEffect(() => {
    if (!intro || v.loading) return;
    placesIntroShown = true;
    const tm = setTimeout(() => setIntro(false), INTRO_MS);
    return () => clearTimeout(tm);
  }, [intro, v.loading]);
  useEffect(() => { setCityOpen(false); }, [v.cityId]);
  const pick = usePick(t);
  const canPick = t.role !== "viewer";
  const c = v.city;
  const place = nav.place;

  // 펼칠 자리(4단계 일정 모드와 같은 방식): 펼친 장소가 목록에 있으면 그 줄 아래. 없으면(대안 장소를 눌렀을 때) 직전에 펼친 줄 아래에서 바꿔 보이고,
  // 그런 줄도 없으면(주소로 바로 열었거나 범주 칩에 가려졌을 때) 목록 위에 따로 펼친다
  const anchorRef = useRef({ key: null, id: null });
  const akey = `${v.cityId}|${v.list}`;
  let anchor = null;
  if (place && v.rowIds.includes(place)) anchor = place;
  else if (place && anchorRef.current.key === akey && v.rowIds.includes(anchorRef.current.id)) anchor = anchorRef.current.id;
  if (!v.loading) anchorRef.current = { key: akey, id: anchor };
  const loose = place && !anchor && !v.loading && t.getPlace(place) ? place : null;

  // 펼친 줄이 시트 안에 보이게(지도 핀이나 주소로 왔을 때). 시트가 목록 위치를 되돌린 뒤에 움직인다(4단계 DayView와 같다)
  useEffect(() => {
    if (!place || v.loading) return;
    const tm = setTimeout(() => {
      const want = anchor || place;
      const el = typeof document !== "undefined" && ([...document.querySelectorAll(".ui2 [data-prow]")].find((e) => e.getAttribute("data-prow") === want) || document.querySelector(".ui2 .u2-pex.is-loose")); if (!el) return;
      const sc = el.closest(".u2-scroll"); if (!sc) return;
      // 자리는 배치 값(offsetTop)으로 잰다: 처음 올라오는 줄은 움직이는 중이라 화면 자리(getBoundingClientRect)가 끝 자리와 다르다
      let top = 0; for (let e = el; e && e !== sc; e = e.offsetParent) { top += e.offsetTop; if (e.offsetParent && !sc.contains(e.offsetParent)) break; }
      const rel = top - sc.scrollTop;
      // 넓은 화면 3열(side)은 설명이 오른쪽 열에 있어 줄이 보이기만 하면 된다(T-078 9단계)
      const to = side ? (rel < 8 ? top - 12 : rel + el.offsetHeight > sc.clientHeight - 8 ? Math.min(top - 12, top + el.offsetHeight - sc.clientHeight + 12) : null) : rel < 8 || rel > sc.clientHeight / 3 ? top - 12 : null;
      if (to != null) sc.scrollTo({ top: Math.max(0, to), behavior: prefersReducedMotion() ? "auto" : "smooth" });
    }, 140);
    return () => clearTimeout(tm);
  }, [place, v.loading]);

  // 고른 범주 칩이 칩 줄 밖에 있으면 보이게(기억해 둔 칩으로 돌아왔을 때)
  const catsRef = useRef(null);
  useEffect(() => {
    const s = catsRef.current; if (!s) return;
    const on = s.querySelector('.u2-cat[aria-pressed="true"]'); if (!on) return;
    // 칩 줄 안의 자리(칩 줄의 왼쪽 여백 16px, 오른쪽 흐림 28px를 비킨다). 가려진 만큼만 민다
    const left = on.getBoundingClientRect().left - s.getBoundingClientRect().left + s.scrollLeft, right = left + on.offsetWidth;
    let to = null;
    if (left < s.scrollLeft + 16) to = left - 16; else if (right > s.scrollLeft + s.clientWidth - 30) to = right - s.clientWidth + 30;
    if (to != null) { const v = Math.max(0, to); try { s.scrollTo({ left: v, behavior: prefersReducedMotion() ? "auto" : "smooth" }); } catch { s.scrollLeft = v; } }
  }, [v.cat, v.cityId, v.list, v.loading]);

  const dateKey = t.days.map((d) => d.date).join(",");
  const where = useMemo(() => placementMap(t.plan.itinerary, dateKey ? dateKey.split(",") : []), [t.plan.itinerary, dateKey]); // 고른 곳의 일정 속 자리(T-119)
  if (!c) return html`<${StoryHead} eyebrow="가 볼 곳" title="장소" /><p class="u2-note">도시를 고르는 중…</p>`;

  const row = cityRows.find((r) => r.cityId === c.id);
  const loc = localName(c);
  const setEx = (patch, extra = {}) => go({ explore: patch, ...extra });
  const onCat = (k) => { const p = place ? t.getPlace(place) : null; setEx({ cat: k }, place && p && !matchesCat(p, k) ? { place: null } : {}); };
  /** 이 여행지에서 고른 장소를 모두 지운다(문서 03 2판 4.3: 도시별은 장소 모드의 도시 머리 메뉴). controller.clearPicks(1판 app.js에서 복사): 확인 시트와 되돌리기 알림(T-078 8단계) */
  const clearCity = async () => { if (await t.clearPicks(c.id)) setCityOpen(false); };
  /** 1판 S2의 "추천 N곳 모두 담기"(addMany)에서 복사(T-078). 2판: 되돌리기 알림 */
  const addAll = () => { const ids = v.restRec; if (!ids.length) return; t.withUndo(`추천 ${ids.length}곳을 담았습니다.`, () => t.addMany(ids)); };
  const empty = !v.loading && v.rowIds.length === 0;

  let k = 0; // 줄 차례(올라오기 지연)
  return html`<${StoryHead} eyebrow=${placesEyebrow(row)}
      title=${html`<button type="button" class="u2-cityb" aria-expanded=${cityOpen ? "true" : "false"} aria-controls="u2-citylist" aria-label=${`도시 바꾸기, 지금 ${destName(c)}`} onClick=${() => setCityOpen(!cityOpen)}>
        <span class="u2-cityb-nm">${destName(c)}</span>${loc && html`<span class="u2-loc">${loc}</span>`}<${Icon} name="chevDown" cls="u2-cityb-chev" size=${18} /></button>`}
      aside=${html`<p class="u2-pcount" aria-label=${`고른 곳 ${v.pickedN}곳, 추천 ${v.recN}곳`}>고른 곳 <b>${v.pickedN}</b> / 추천 ${v.recN}</p>`} />
    <${Fold} open=${cityOpen} cls="u2-ex u2-cityfold"><div class="u2-citylist" id="u2-citylist" role="group" aria-label="도시 고르기">
      ${(t.plan.trip.cities || []).map((id) => { const cc = t.cityById(id); if (!cc) return null; const on = id === c.id, r = cityRows.find((x) => x.cityId === id), lo = localName(cc), intro1 = cityIntro(cc), n = pickedCount(t.plan.selection, t.getPlace, cc);
        return html`<button type="button" key=${id} class=${"u2-cityrow" + (on ? " is-current" : "")} aria-current=${on ? "true" : undefined} onClick=${() => { setCityOpen(false); if (!on) go({ city: id, place: null }); }}>
          <${CityArt} cityId=${id} size=${28} />
          <span class="u2-cityrow-tx"><span class="u2-cityrow-nm"><b>${destName(cc)}</b>${lo && html`<span class="u2-loc">${lo}</span>`}</span>${intro1 && html`<span class="u2-cityrow-in">${intro1}</span>`}</span>
          <span class="u2-cityrow-n">${r && r.count ? `${dayRangeText(r.first, r.last)}째` : "날짜 없음"}<small>고른 곳 ${n}</small></span>
        </button>`; })}
      ${t.canEdit && v.pickedN > 0 && html`<button type="button" class="u2-btn is-quiet is-sm u2-clearcity" onClick=${clearCity}><${Icon} name="trash" size=${16} />${destName(c)}에서 고른 곳 모두 지우기</button>`}
    </div></${Fold}>

    <div class="u2-lseg" role="group" aria-label="목록">
      ${[["rec", "추천"], ["all", "전체 후보"]].map(([key, label]) => html`<button type="button" key=${key} aria-pressed=${v.list === key ? "true" : "false"} onClick=${() => v.list !== key && setEx({ list: key }, { place: null })}><span>${label}</span></button>`)}
    </div>
    ${v.list === "all" && html`<label class="u2-search"><${Icon} name="search" size=${18} />
      <input type="search" class="u2-search-in" placeholder="장소 이름 검색" aria-label="장소 이름 검색" enterkeyhint="search" value=${v.q} onInput=${(e) => setEx({ q: e.currentTarget.value })} />
      ${v.q && html`<button type="button" class="u2-search-x" aria-label="검색어 지우기" onClick=${() => setEx({ q: "" })}><${Icon} name="close" size=${16} /></button>`}</label>`}
    <div class="u2-cats" ref=${catsRef} role="group" aria-label="범주, 옆으로 밀어 더 보기">
      <button type="button" class="u2-cat" aria-pressed=${!v.cat ? "true" : "false"} aria-label=${`전체 ${v.total}곳`} onClick=${() => onCat(null)}><span>${!v.cat && html`<${Icon} name="check" size=${15} />`}전체 <small>${v.total.toLocaleString("ko-KR")}</small></span></button>
      ${v.chips.map((x) => { const on = v.cat === x.id; return html`<button type="button" class="u2-cat" key=${x.id} aria-pressed=${on ? "true" : "false"} title=${x.desc || undefined} aria-label=${`${x.ko} ${x.n}곳`} onClick=${() => onCat(on ? null : x.id)}><span><${Icon} name=${on ? "check" : x.id} size=${15} />${x.ko} <small>${x.n.toLocaleString("ko-KR")}</small></span></button>`; })}
    </div>
    ${v.list === "rec" && t.prof.tastes.length > 0 && html`<div class="u2-bal" role="group" aria-label="추천 기준: 인기와 취향 묶음의 몫">
      <span class="u2-bal-k" aria-hidden="true">추천 기준</span>
      ${BALANCE_LABEL.map(([key, label]) => html`<button type="button" key=${key} aria-pressed=${v.balance === key ? "true" : "false"} onClick=${() => setEx({ balance: key })}><span>${label}</span></button>`)}
    </div>`}

    ${v.loading ? html`<p class="u2-note u2-pwait" role="status">이 도시의 장소를 읽는 중…</p>` : html`
      ${!side && html`<${Fold} open=${!!loose} cls="u2-ex u2-pex is-loose"><${LooseCard} t=${t} id=${loose} onShow=${onShow} onClose=${() => onToggle(loose)} canPick=${canPick} onPick=${pick} /></${Fold}>`}
      <div class=${"u2-pgroups" + (intro ? " is-intro" : "")}>
        ${v.groups.filter((g) => g.rows.length).map((g) => html`<section class="u2-pgrp" key=${g.key} aria-label=${g.title}>
          <h2 class="u2-pgt" title=${g.note || undefined}>${g.title}<small>${g.small || `${g.rows.length}곳`}</small></h2>
          <ul class="u2-pl">${g.rows.map((r) => { const i = k++; const isOpen = anchor === r.id;
            return html`<${PlaceRow} key=${r.id} t=${t} r=${r} i=${i} where=${where.get(r.id) || null} open=${isOpen} shown=${isOpen ? place : null} picked=${t.plan.selection.includes(r.id)} canPick=${canPick} onToggle=${onToggle} onShow=${onShow} onPick=${pick} inline=${!side} />`; })}</ul>
        </section>`)}
      </div>
      ${empty && html`<div class="u2-pempty"><p class="u2-note">${v.q || v.cat ? "조건에 맞는 장소가 없습니다." : v.list === "rec" ? "추천할 장소가 없습니다." : "이 도시의 장소 정보가 없습니다."}</p>
        ${(v.q || v.cat) && html`<button type="button" class="u2-btn is-quiet is-sm" onClick=${() => setEx({ q: "", cat: null })}>조건 지우기</button>`}</div>`}
      ${v.list === "rec" && t.canEdit && html`<div class="u2-addrow">${v.restRec.length > 0 && html`<button type="button" class="u2-btn is-quiet is-sm u2-addall" onClick=${addAll}><${Icon} name="plus" size=${16} />추천 ${v.restRec.length}곳 모두 담기</button>`}
        ${(t.plan.trip.cities || []).length > 1 && html`<button type="button" class="u2-btn is-quiet is-sm u2-addall u2-addtrip" disabled=${t.recBusy} onClick=${() => t.addAllRecs()}><${Icon} name="plus" size=${16} />${t.recBusy ? "추천을 모으는 중…" : `여행지 ${(t.plan.trip.cities || []).length}곳의 추천 한 번에 담기`}</button>`}</div>`}
      ${t.canEdit && html`<${CustomAdd} t=${t} city=${c} />`}
      ${t.role === "sub" && html`<p class="u2-small-note u2-rolenote">서브 수립자: + / ✓를 누르면 넣기·빼기 제안을 보냅니다. 메인 수립자가 승인하면 계획에 반영됩니다.</p>`}
      ${t.role === "viewer" && html`<p class="u2-small-note u2-rolenote">열람만 할 수 있습니다.</p>`}`}`;
}

/** 장소 줄(문서 04 5절): 왼쪽 고름 표시, 이름(한국어·원어), 한 줄 설명, 근거와 확인 필요, 오른쪽 + / ✓ 원형 단추(누름 칸 44px). 누르면 아래로 장소 설명을 펼친다 */
function PlaceRow({ t, r, i, open, shown, picked, canPick, onToggle, onShow, onPick, inline = true, where = null }) {
  const addRef = useRef(null);
  const name = r.title || "장소";
  const wt = placementText(where, picked, !!t.plan.itinerary); // 고른 곳이 일정의 며칠째에 있는가, 날짜에 들지 못했는가(T-119)
  return html`<li class=${"u2-pr" + (picked ? " is-on" : "") + (open ? " is-open" : "")} data-prow=${r.id} style=${{ "--d": `${(0.2 + Math.min(i, 11) * 0.05).toFixed(2)}s` }}>
    <div class="u2-prr">
      <button type="button" class="u2-pm" aria-expanded=${open ? "true" : "false"} onClick=${(e) => { if (!open) sparkle(e.currentTarget.querySelector(".u2-pm-mk")); onToggle(r.id); }}>
        <span class="u2-pm-mk" aria-hidden="true"></span>
        <span class="u2-pm-tx">
          <span class="u2-pm-nm"><b>${name}</b>${r.local && html`<span class="u2-loc" lang="es">${r.local}</span>`}</span>
          ${r.line && html`<span class=${"u2-pm-ln" + (r.line.lang === "ko" ? "" : " is-orig")} lang=${r.line.lang}>${r.line.text}</span>`}
          ${(r.why.length > 0 || r.checks.length > 0 || picked || r.far) && html`<span class="u2-pm-why">${picked && html`<span class="u2-vh">고른 곳. </span>`}${wt && html`<span class=${"u2-pm-day" + (where && where.day ? "" : " is-out")}>${wt}</span>`}${r.why.length > 0 && html`<span class="u2-pm-rs">${r.why.join(" · ")}</span>`}${r.far && html`<span class="u2-pm-far">${r.far}</span>`}${r.checks.length > 0 && html`<span class="u2-pm-chk"><${Icon} name="alert" size=${13} />확인 필요 · ${r.checks.join(", ")}</span>`}</span>`}
        </span>
      </button>
      ${canPick && html`<button type="button" class="u2-add" ref=${addRef} aria-pressed=${picked ? "true" : "false"} aria-label=${`${name} ${pickLabel(t.role, picked)}`} onClick=${() => onPick(r.id, addRef.current)}><i><${Icon} name=${picked ? "check" : "plus"} size=${18} /></i></button>`}
    </div>
    ${inline && html`<${Fold} open=${open} cls="u2-ex u2-pex"><${RowUnfold} t=${t} anchor=${r.id} shown=${shown || r.id} canPick=${canPick} onShow=${onShow} onPick=${onPick} /></${Fold}>`}
  </li>`;
}

/** 펼친 설명 안의 넣기·빼기 단추(placebody의 children 자리). 고른 곳이면 파랑 바탕 ✓ "고른 곳", 아니면 + "고른 곳에 넣기" */
function PickButton({ t, id, onPick }) {
  const ref = useRef(null);
  const picked = t.plan.selection.includes(id), sub = t.role === "sub";
  return html`<div class="u2-pex-pick"><button type="button" ref=${ref} class=${"u2-btn is-sm " + (picked ? "is-primary" : "is-quiet")} aria-pressed=${picked ? "true" : "false"} aria-label=${`${placeTitle(t.getPlace(id)) || "장소"} ${pickLabel(t.role, picked)}`} onClick=${() => onPick(id, ref.current)}>
    <i class="u2-pex-ic"><${Icon} name=${picked ? "check" : "plus"} size=${16} /></i>${picked ? (sub ? "고른 곳 · 빼기 제안" : "고른 곳") : sub ? "넣기 제안" : "고른 곳에 넣기"}</button></div>`;
}

/** 줄 아래 펼침: 그 장소의 설명. 대안 장소를 눌러 다른 장소를 보이는 중이면 위에 돌아가기 단추와 그 장소의 이름 머리(4단계 일정 모드의 Unfold와 같다) */
function RowUnfold({ t, anchor, shown, canPick, onShow, onPick }) {
  const other = !!shown && shown !== anchor;
  const id = other ? shown : anchor;
  const p = t.getPlace(anchor), q = t.getPlace(id);
  return html`<div class="u2-ex-in" role="region" aria-label=${`${placeTitle(q) || "장소"} 설명`}>
    ${other && html`<button type="button" class="u2-pb-back" onClick=${() => onShow && onShow(anchor)}><${Icon} name="chevLeft" size=${16} /><span>${placeTitle(p)} 설명으로 돌아가기</span></button>`}
    <${PlaceBody} key=${id} t=${t} id=${id} head=${other} inBlock=${!other} onOpen=${onShow}>${canPick && html`<${PickButton} t=${t} id=${id} onPick=${onPick} />`}</${PlaceBody}>
  </div>`;
}

/** 목록에 없는 장소를 따로 펼친 판(주소로 바로 열었거나 범주 칩에 가려졌을 때): 이름 머리, 닫기, 넣기·빼기 */
function LooseCard({ t, id, onShow, onClose, canPick, onPick }) {
  if (!id || !t.getPlace(id)) return null;
  const p = t.getPlace(id);
  return html`<div class="u2-ex-in u2-loose" role="region" aria-label=${`${placeTitle(p) || "장소"} 설명`}>
    <div class="u2-loose-hd">
      <p class="u2-loose-k">${t.plan.selection.includes(id) ? "고른 곳 · 지금 목록에 없음" : "지금 목록에 없는 장소"}</p>
      <button type="button" class="u2-loose-x" aria-label="설명 닫기" onClick=${onClose}><${Icon} name="close" size=${18} /></button>
    </div>
    <${PlaceBody} key=${id} t=${t} id=${id} head=${true} onOpen=${onShow}>${canPick && html`<${PickButton} t=${t} id=${id} onPick=${onPick} />`}</${PlaceBody}>
  </div>`;
}

/**
 * 넓은 화면 3열 오른쪽 열의 장소 설명(T-078 9단계, 문서 03 2판 4.2). id: 펼친 장소(nav2.place), onShow(id): 대안 장소, onClose(): 접기.
 * 줄 아래 펼침(RowUnfold)과 같은 내용(이름 머리, 설명, 넣기·빼기)이고, 대안 장소를 누르면 그 자리에서 바꾸며 돌아가기 단추를 둔다
 */
export function PlacesSide({ t, id, onShow, onClose }) {
  const pick = usePick(t);
  const back = useRef(null);
  if (back.current && back.current.to !== id) back.current = null;
  const p = id ? t.getPlace(id) : null;
  if (!p) return html`<section class="u2-card u2-rplace is-empty" aria-label="장소 설명"><p class="u2-rhint"><${Icon} name="info" size=${18} />장소 줄이나 지도의 핀을 누르면 그 장소의 설명이 여기에 보입니다.</p></section>`;
  const from = back.current ? t.getPlace(back.current.from) : null;
  const picked = t.plan.selection.includes(id);
  return html`<section class="u2-card u2-rplace" aria-label=${`${placeTitle(p)} 설명`}>
    <div class="u2-rplace-in" key=${id}>
      ${from && html`<button type="button" class="u2-pb-back" onClick=${() => { const b = back.current; back.current = null; onShow(b.from); }}><${Icon} name="chevLeft" size=${16} /><span>${placeTitle(from)} 설명으로 돌아가기</span></button>`}
      <div class="u2-loose-hd"><p class="u2-loose-k">${picked ? "고른 곳" : "후보"}</p>
        <button type="button" class="u2-loose-x" aria-label="설명 닫기" onClick=${onClose}><${Icon} name="close" size=${18} /></button></div>
      <${PlaceBody} key=${id} t=${t} id=${id} head=${true} onOpen=${(x) => { back.current = { from: back.current ? back.current.from : id, to: x }; onShow(x); }}>${t.role !== "viewer" && html`<${PickButton} t=${t} id=${id} onPick=${pick} />`}</${PlaceBody}>
    </div>
  </section>`;
}

/**
 * 직접 추가(1판 S4 직접 추가에서 복사, T-078): 이름·위도·경도로 장소를 만들어 고른 곳에 넣는다(state/plan.addCustomPlace, "사용자 추가").
 * 2판에서 바뀐 것: 여행지는 지금 보는 도시(1판은 따로 골랐다), 넣은 뒤 되돌리기 알림. 메인 수립자(와 연결 전 기기)만 보인다(1판과 같다)
 */
function CustomAdd({ t, city }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: "", lat: "", lon: "" });
  const r = parseCustom(f);
  const add = () => {
    if (!r.ok) return;
    const x = r.value;
    t.withUndo(`직접 추가 · ${x.name}`, () => t.addCustom({ name: x.name, lat: x.lat, lon: x.lon, cityId: city.id }));
    setF({ name: "", lat: "", lon: "" });
  };
  const set = (k) => (e) => setF({ ...f, [k]: e.currentTarget.value });
  return html`<section class="u2-custom" aria-label="직접 추가">
    <button type="button" class="u2-custom-hd" aria-expanded=${open ? "true" : "false"} aria-controls="u2-custom-body" onClick=${() => setOpen(!open)}>
      <${Icon} name="pin" size=${18} /><span>직접 추가<small>목록에 없는 곳을 이름과 좌표로 넣기</small></span><${Icon} name="chevDown" cls="u2-custom-chev" size=${18} /></button>
    <${Fold} open=${open} cls="u2-ex u2-customfold"><div class="u2-custom-body" id="u2-custom-body">
      <label class="u2-field"><span>이름</span><input class="u2-input" value=${f.name} autocomplete="off" onInput=${set("name")} /></label>
      <div class="u2-custom-ll">
        <label class="u2-field"><span>위도</span><input class="u2-input" inputmode="decimal" autocomplete="off" value=${f.lat} onInput=${set("lat")} /></label>
        <label class="u2-field"><span>경도</span><input class="u2-input" inputmode="decimal" autocomplete="off" value=${f.lon} onInput=${set("lon")} /></label>
      </div>
      <p class="u2-small-note">좌표는 구글맵에서 길게 눌러 복사할 수 있습니다. ${destName(city)}의 고른 곳에 넣습니다.</p>
      <button type="button" class="u2-btn is-primary is-sm" disabled=${!r.ok} onClick=${add}><${Icon} name="plus" size=${16} />추가</button>
    </div></${Fold}>
  </section>`;
}

/**
 * 장소 모드 시트 맨 아래 단추(문서 03 4.3, 문서 04 4절): 일정이 없으면 "일정 만들기", 있으면 "일정 다시 만들기"(고른 장소가 바뀌었으면 점, 문서 03 4.1).
 * 만들면 일정 모드로 간다(app2의 onGenerated). 다시 만들기는 되돌리기 알림을 띄운다(3단계 regenDrift). 메인 수립자(와 연결 전 기기)만 부른다.
 * onPick(숙박 모드, D-078 E8): 일정도 고른 장소도 없으면 "장소 고르러 가기"로 바꾸고 누르면 장소 모드로 간다. 장소 모드는 onPick 없이 "일정 만들기"를 누를 수 없게 두고,
 * 고른 곳이 0곳이면 단추 위에 그 이유 한 줄을 보인다(D-083 2). 날짜를 받지 못한 여행지에서 고른 곳이 있으면 두 모드 모두 단추 위에 알린다(막지는 않는다, D-108)
 */
export function PlacesFooter({ t, pui, onPick = null }) {
  // 점: 일정을 만든 뒤 고른 장소, 날짜별 여행지(박 수·순서, T-078 6단계 controller.dayDrift), 숙박 구역(D-078 E11 controller.zoneDrift)이 바뀌었다(문서 03 4.1).
  // 숙박 모드의 맨 아래도 이 단추를 쓴다
  const has = !!t.plan.itinerary, drift = driftState(t).any, n = t.plan.selection.length;
  const act = tripAction({ hasItinerary: has, selectionCount: n });
  if (act === "pick" && onPick) return html`<button type="button" class="u2-btn is-primary u2-btn-wide" onClick=${onPick}><${Icon} name="pin" size=${18} />${ACTION_LABEL.pick}</button>`;
  const label = has ? ACTION_LABEL.regen : ACTION_LABEL.generate;
  const hint = onPick ? "" : pickHint({ selectionCount: n }); // 장소 모드만(숙박 모드는 onPick이 있다)
  const noDay = n > 0 ? noDayHint((t.plan.trip.cities || []).map((id) => { const c = t.cityById(id); return c ? { name: destName(c), days: (t.days || []).filter((d) => d.cityId === id).length, picked: pickedCount(t.plan.selection, t.getPlace, c) } : null; })) : "";
  return html`${hint && html`<p class="u2-sfoot-note" id="u2-pick-hint">${hint}</p>`}${noDay && html`<p class="u2-sfoot-note is-warn" id="u2-noday-hint"><${Icon} name="alert" size=${15} /><span>${noDay}</span></p>`}<button type="button" class="u2-btn is-primary u2-btn-wide" disabled=${t.genBusy || n === 0} aria-label=${`${label}, 고른 곳 ${n}곳${has && drift ? ", 일정을 만든 뒤 바뀐 내용 있음" : ""}`} aria-describedby=${hint ? "u2-pick-hint" : noDay ? "u2-noday-hint" : undefined} onClick=${has ? pui.actions.regenDrift : pui.actions.generate}>
    ${t.genBusy ? "만드는 중…" : label}${has && drift && !t.genBusy && html`<span class="u2-btn-dot" aria-hidden="true"></span>`}</button>`;
}
