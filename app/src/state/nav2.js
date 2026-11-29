// 2판 화면 위치(docs/03-screen-flow.md 2판 4.1). 지도 + 시트 한 화면에서 어느 모드·날짜·도시를 보고 있었는지, 어떤 장소를 펼쳤는지,
// 여행 시트나 메뉴를 덮어 열었는지, 시트를 어느 높이로 두었는지를 한곳에 둔다. 순수 함수만 있다. 테스트는 tests/app/nav2.test.js
// 1판의 nav.js(D-036)와 같은 방식이다: 주소(#...)와 기기(localStorage)에 적고, 읽을 때 지금 계획에 맞게 다듬는다.
// 다듬어 빠진 처음 주소의 날짜·도시·펼침은 pendingNav2로 기억했다가 계획을 읽은 뒤 restoreNav2로 되살린다(T-078 4단계).
// 장소 모드의 보기 상태(추천/전체 후보, 검색어, 범주 칩, 추천 기준)는 explore에 둔다(T-078 5단계, 문서 03 4.1). 1판 nav.js의 explore와 같은 자리이고,
// 1판과 달리 범주 칩은 하나만 고른다(cat). 주소에는 넣지 않고 기기에만 적는다(1판과 같다).
// 숙박 모드의 고른 도시(지도가 추천 숙박 구역을 보이는 도시)는 stayCity에 둔다(T-078 6단계, 문서 03 4.1). 장소 모드의 도시(city)와 따로 기억하고,
// 주소(#stay)에는 넣지 않고 기기에만 적는다. 비어 있으면 화면이 첫 여행지를 쓴다.
// 모드별 펼친 설명(opened, T-078 9단계, 문서 03 4.1 "다른 모드에 다녀와도 보던 자리가 남는다"): 일정·장소 모드에서 펼쳐 둔 장소를 모드를 떠날 때 적어 두고,
// 돌아오면 같은 날(일정)·같은 도시(장소)일 때 다시 펼친다(switchMode2). 새로 고치면 남기지 않는다(펼친 설명은 빼고, 기기에 적지 않는다).
// 모드별 목록 위치의 열쇠(listKey2)도 여기서 만든다(시트가 열쇠마다 목록 위치를 기억한다. 새로 고치면 처음부터).
export const NAV2_KEY = "trip01.nav2.v1";
export const MODES = ["plan", "places", "stay"]; // 일정 · 장소 · 숙박
export const OVERLAYS = ["trip", "menu"]; // 여행 만들기·고치기 시트, 메뉴
// 시트 높이 단계. auto는 모드별 규칙 높이(문서 04 4절: 개요·장소·숙박 62%, 하루 일정은 내용에 맞추되 최대 66%, 장소 펼침 최대 82%),
// low는 지도를 넓게 보는 낮은 단계, high는 목록을 넓게 보는 높은 단계다. 비율은 화면 쪽(components.js)이 정한다
export const SHEET_STEPS = ["low", "auto", "high"];
export const EXPLORE_LISTS = ["rec", "all"]; // 장소 모드의 목록: 추천 · 전체 후보
export const BALANCES = ["landmark", "balance", "other"]; // 추천 기준: 대표 명소 중심 · 균형 · 취향 중심(D-049). null이면 여행에 정한 기준을 쓴다

/** 장소 모드의 보기 상태 기본값. balance가 null이면 여행의 추천 기준(trip.foreignBalance)을 쓴다(1판 nav.explore.balance와 같다) */
export function defaultExplore2() {
  return { list: "rec", q: "", cat: null, balance: null };
}

export function defaultNav2() {
  return { mode: "plan", day: null, city: null, place: null, overlay: null, sheet: "auto", explore: defaultExplore2(), stayCity: null, opened: {} };
}

/** 바꿀 부분만 받아 새 상태를 만든다. 주어지지 않은 항목은 그대로 둔다. explore는 그 안의 항목 단위로 합친다(1판 applyNav와 같다) */
export function applyNav2(nav, patch = {}) {
  const next = { ...nav, ...(patch || {}) };
  if (patch && patch.explore) next.explore = { ...((nav && nav.explore) || defaultExplore2()), ...patch.explore };
  if (patch && patch.opened) next.opened = { ...((nav && nav.opened) || {}), ...patch.opened };
  return next;
}

/** 모드별 펼친 설명 한 칸을 다듬는다: {id, day(일정), city(장소)} 또는 null */
function sanitizeOpened(raw, hasPlace) {
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  for (const m of ["plan", "places"]) {
    const o = raw[m];
    if (!o || typeof o !== "object" || typeof o.id !== "string" || !o.id || !hasPlace(o.id)) continue;
    out[m] = { id: o.id, day: Number.isInteger(o.day) ? o.day : null, city: typeof o.city === "string" ? o.city : null };
  }
  return out;
}

/**
 * 모드 바꾸기(모드 구분 단추). 떠나는 모드(일정·장소)에서 펼쳐 둔 장소를 opened에 적고, 가는 모드에 적어 둔 펼침이 같은 날(일정)·같은 도시(장소)의 것이면 되살린다.
 * 같은 모드를 누르면 펼침을 그대로 둔다. 돌려주는 값은 바꿀 부분(applyNav2에 넘긴다): {mode, overlay: null, place, opened}
 */
export function switchMode2(nav, mode) {
  const cur = nav && MODES.includes(nav.mode) ? nav.mode : "plan";
  if (!MODES.includes(mode)) return {};
  if (mode === cur) return { mode, overlay: null };
  const opened = { ...((nav && nav.opened) || {}) };
  if (cur === "plan" || cur === "places") opened[cur] = nav.place ? { id: nav.place, day: cur === "plan" ? nav.day ?? null : null, city: cur === "places" ? nav.city ?? null : null } : null;
  const o = opened[mode];
  const back = !!o && (mode === "plan" ? o.day != null && o.day === (nav.day ?? null) : mode === "places" && o.city != null && o.city === (nav.city ?? null));
  return { mode, overlay: null, place: back ? o.id : null, opened };
}

/**
 * 모드별 목록 위치의 열쇠(시트가 열쇠마다 목록 위치를 기억한다, 문서 03 4.1). 여행 시트는 "trip", 일정은 날짜마다(개요는 "plan:"),
 * 장소는 도시와 목록(추천·전체 후보)마다, 숙박은 하나. day: 지금 보이는 날짜 번호(아직 다듬기 전의 계획이면 화면이 null을 준다)
 */
export function listKey2(nav, { trip = false, day = nav && nav.day } = {}) {
  if (trip) return "trip";
  const mode = nav && MODES.includes(nav.mode) ? nav.mode : "plan";
  if (mode === "plan") return `plan:${day || ""}`;
  if (mode === "places") return `places:${nav.city || ""}:${(nav.explore && nav.explore.list) || "rec"}`;
  return "stay:";
}

/**
 * 장소 모드의 보기 상태를 다듬는다. catIds를 주면(앱 데이터의 범주 ID) 그 밖의 범주는 비운다.
 * 모르는 목록은 추천으로, 검색어는 문자열만, 추천 기준은 세 값 가운데 하나 또는 null
 */
export function sanitizeExplore2(raw, catIds = null) {
  const d = defaultExplore2(), e = raw && typeof raw === "object" ? raw : {};
  return {
    list: EXPLORE_LISTS.includes(e.list) ? e.list : d.list,
    q: typeof e.q === "string" ? e.q : d.q,
    cat: typeof e.cat === "string" && e.cat && (!Array.isArray(catIds) || catIds.includes(e.cat)) ? e.cat : null,
    balance: BALANCES.includes(e.balance) ? e.balance : null,
  };
}

/**
 * 주소. 덮개(여행 시트, 메뉴)가 열려 있으면 #trip, #menu. 그 밖에는 모드별로 #plan(개요), #plan/날짜 번호(하루),
 * #places/도시 ID(도시가 정해지지 않았으면 #places), #stay. 펼친 장소가 있으면 뒤에 /p/장소 ID를 붙인다. 시트 높이는 주소에 넣지 않는다
 */
export function navToHash2(nav) {
  if (OVERLAYS.includes(nav.overlay)) return "#" + nav.overlay;
  let h = MODES.includes(nav.mode) ? nav.mode : "plan";
  if (h === "plan" && Number.isInteger(nav.day) && nav.day >= 1) h += "/" + nav.day;
  if (h === "places" && nav.city) h += "/" + encodeURIComponent(nav.city);
  if (nav.place) h += "/p/" + encodeURIComponent(nav.place);
  return "#" + h;
}

/**
 * 주소에서 화면 위치를 읽는다. 읽을 수 없는 주소(1판 주소 포함)는 null.
 * 돌려주는 값은 바꿀 부분이다: #trip·#menu는 {overlay}만(보던 모드는 그대로), 모드 주소는 {mode, overlay: null, place}와
 * 일정이면 day(개요는 null), 장소이면 주소에 도시가 있을 때만 city. 주소에 없는 도시는 바꾸지 않는다(다른 모드에 다녀와도 남는다)
 */
export function hashToNav2(hash) {
  const raw = String(hash || "").replace(/^#/, "");
  if (!raw) return null;
  if (OVERLAYS.includes(raw)) return { overlay: raw };
  const at = raw.indexOf("/p/");
  let place = null;
  if (at >= 0) { try { place = decodeURIComponent(raw.slice(at + 3)) || null; } catch { place = null; } }
  const [mode, sub, ...extra] = (at >= 0 ? raw.slice(0, at) : raw).split("/");
  if (!MODES.includes(mode) || extra.length) return null;
  const out = { mode, overlay: null, place };
  if (mode === "plan") {
    if (sub === undefined || sub === "") out.day = null;
    else { const n = Number(sub); if (!/^\d+$/.test(sub) || !Number.isInteger(n) || n < 1) return null; out.day = n; }
  } else if (mode === "places") {
    if (sub) { try { out.city = decodeURIComponent(sub); } catch { return null; } }
  } else if (sub) return null; // #stay 뒤에는 /p/ 말고 붙는 것이 없다
  return out;
}

/**
 * 방문 기록에 새로 남길 바뀜인가(문서 03 4.1: 모드나 날짜가 바뀔 때만 남긴다. 뒤로 가기는 직전 모드·날짜).
 * 덮개(여행 시트·메뉴)를 여는 것도 새로 남긴다: 뒤로 가기가 덮개를 닫는다(추정: 폰 브라우저에서 기대하는 동작).
 * 장소 펼침·접힘, 장소 모드의 도시와 보기 상태(explore), 숙박 모드의 고른 도시(stayCity), 시트 높이는 지금 기록을 고쳐 쓴다
 */
export function isNewEntry2(prev, next) {
  if (!prev) return true;
  if (prev.mode !== next.mode) return true;
  if (next.mode === "plan" && (prev.day ?? null) !== (next.day ?? null)) return true;
  if (next.overlay && next.overlay !== prev.overlay) return true;
  return false;
}

/**
 * 저장해 둔 상태나 주소에서 온 값을 지금 계획에 맞게 다듬는다.
 * dayCount: 지금 여행의 날 수(없는 날짜 번호는 개요로), cityIds: 지금 여행지(없는 도시는 비움. 장소 모드의 도시와 숙박 모드의 고른 도시 모두), hasPlace: 그 장소를 지금 열 수 있는가,
 * catIds: 앱 데이터의 범주 ID(장소 모드의 범주 칩. 주지 않으면 범주 이름을 따지지 않는다)
 */
export function sanitizeNav2(raw, { dayCount = 0, cityIds = [], hasPlace = () => false, catIds = null } = {}) {
  const d = defaultNav2(), r = raw && typeof raw === "object" ? raw : {};
  const day = typeof r.day === "number" || (typeof r.day === "string" && /^\d+$/.test(r.day)) ? Number(r.day) : NaN;
  return {
    mode: MODES.includes(r.mode) ? r.mode : d.mode,
    day: Number.isInteger(day) && day >= 1 && day <= dayCount ? day : null,
    city: typeof r.city === "string" && cityIds.includes(r.city) ? r.city : null,
    place: typeof r.place === "string" && r.place && hasPlace(r.place) ? r.place : null,
    overlay: OVERLAYS.includes(r.overlay) ? r.overlay : null,
    sheet: SHEET_STEPS.includes(r.sheet) ? r.sheet : d.sheet,
    explore: sanitizeExplore2(r.explore, catIds),
    stayCity: typeof r.stayCity === "string" && cityIds.includes(r.stayCity) ? r.stayCity : null,
    opened: sanitizeOpened(r.opened, hasPlace),
  };
}

/** 기기에 적어 두는 값. 펼친 장소(모드별 펼침 포함)와 덮개는 적지 않는다(문서 03 4.1: 새로 고쳐도 남되 펼친 설명은 뺀다. 덮개는 주소로만 다시 연다) */
export function saveNav2(storage, nav) {
  try { storage.setItem(NAV2_KEY, JSON.stringify({ ...nav, place: null, overlay: null, opened: {} })); return true; } catch { return false; }
}
export function loadNav2(storage) {
  try { const raw = storage.getItem(NAV2_KEY); return raw ? JSON.parse(raw) : null; } catch { return null; }
}

/**
 * 앱을 열 때의 처음 위치: 기기에 적어 둔 값 위에 주소를 얹고 다듬는다. 주소가 없거나 읽을 수 없으면 기기 값만 쓴다
 */
export function initialNav2(storage, hash, ctx) {
  const saved = sanitizeNav2(loadNav2(storage), ctx);
  const fromHash = hashToNav2(hash);
  return sanitizeNav2(fromHash ? applyNav2(saved, fromHash) : saved, ctx);
}

/**
 * 처음 주소에서 지금은 쓸 수 없어 다듬어 뺀 부분(T-078 4단계). 공유 링크(#plan/2/p/ID)를 계획이 없는 기기에서 열면 계획을 읽기 전이라
 * 날짜가 없는 날로 보여 빠지고, 도시 파일(2등급)에 있는 장소는 그 파일을 읽기 전이라 펼침이 빠진다.
 * fromHash: hashToNav2(처음 주소), nav: 다듬은 처음 위치(initialNav2). 덮개 주소(#trip, #menu)에는 되살릴 것이 없다.
 * 돌려주는 값: {mode, day?, city?, place?}(빠진 것만) 또는 null
 */
export function pendingNav2(fromHash, nav) {
  if (!fromHash || !MODES.includes(fromHash.mode) || !nav) return null;
  const out = {};
  if (fromHash.mode === "plan" && fromHash.day != null && nav.day !== fromHash.day) out.day = fromHash.day;
  if (fromHash.mode === "places" && fromHash.city && nav.city !== fromHash.city) out.city = fromHash.city;
  if (fromHash.place && nav.place !== fromHash.place) out.place = fromHash.place;
  return Object.keys(out).length ? { mode: fromHash.mode, ...out } : null;
}

/**
 * 기억해 둔 부분(pendingNav2)을 지금 계획에 맞춰 되살린다. 모드는 기억한 모드로 맞추고, 덮개와 시트 높이는 그대로 둔다.
 * 돌려주는 값: {nav: 새 위치, rest: 아직 쓸 수 없어 남긴 부분(없으면 null)}
 */
export function restoreNav2(nav, pending, ctx) {
  if (!pending) return { nav, rest: null };
  const patch = { mode: pending.mode };
  if (pending.day != null) patch.day = pending.day;
  if (pending.city) patch.city = pending.city;
  if (pending.place) patch.place = pending.place;
  const next = sanitizeNav2(applyNav2(nav, patch), ctx);
  const rest = {};
  if (pending.day != null && next.day !== pending.day) rest.day = pending.day;
  if (pending.city && next.city !== pending.city) rest.city = pending.city;
  if (pending.place && next.place !== pending.place) rest.place = pending.place;
  return { nav: next, rest: Object.keys(rest).length ? { mode: pending.mode, ...rest } : null };
}
