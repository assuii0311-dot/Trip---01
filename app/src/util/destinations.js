// 여행지 목록 보조(순수 함수, D-030). 목록은 E1이 만든 dest(참고 등급·순위), focus(취향 중심), hl(대표 명소), wv.lead(소개 문장)를 쓴다.
// 등급은 정렬과 참고 표시일 뿐이고, 선택은 사용자가 카드의 요약 정보를 보고 한다.
import { hav } from "../data/places.js";

const norm = (v) => (v || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/** 이름 칸의 값들(ko_src 같은 표시 칸은 이름이 아니다)과 다른 표기(alt. E1 4절 24항, D-137: 찾기에만 쓰는 이름) */
const names = (c) => Object.entries((c && c.n) || {}).filter(([k, v]) => typeof v === "string" && v && !k.endsWith("_src")).map(([, v]) => v).concat(c && Array.isArray(c.alt) ? c.alt : []);
const squash = (v) => norm(v).replace(/\s+/g, "");

/** 여행지 목록: dest가 있는 레코드를 참고 등급 → 순위 순으로 */
export function destinationList(cities) {
  return cities.filter((c) => c.dest).sort((a, b) => a.dest.tier - b.dest.tier || a.dest.rank - b.dest.rank || a.id.localeCompare(b.id));
}

/**
 * 목록 거르기. q: 이름(한·영·서·현지어)과 대표 명소 이름(추천 제외로 뺀 대표 명소 hlx의 이름도 찾는다, D-092), kind: all|city|island,
 * focus: 취향 범주 ID 배열(하나라도 중심이면 통과), region: 자치주 ID.
 */
export function filterDestinations(list, { q = "", kind = "all", focus = [], region = "" } = {}) { // focus: 취향 중심 범주로 거를 때만 넣는다(화면의 거르기는 onlyDestinations)
  const nq = squash(q.trim()); // 띄어쓰기를 가리지 않는다(D-137: "산티아고 데 콤포스텔라", "구엘공원")
  return list.filter((c) => {
    if (kind === "island" && c.kind !== "island") return false;
    if (kind === "city" && c.kind === "island") return false;
    if (region && (c.region?.community || "") !== region) return false;
    if (focus.length && !focus.some((f) => (c.focus || []).includes(f))) return false;
    if (nq) {
      const hay = names(c).concat((c.hl || []).concat(c.hlx || []).flatMap((h) => Object.values(h.n || {}))).map(squash);
      if (!hay.some((v) => v.includes(nq))) return false;
    }
    return true;
  });
}

/** 볼거리 수: 그 지자체의 1등급 장소 수(E1이 지자체 레코드에 적어 둔 값) */
export const sightCount = (c) => (c && c.places && c.places.tier1) || 0;

/**
 * 목록 밖 지자체 검색(D-130): 이름 정확 일치 → 띄어쓰기까지 맞는 곳(D-137) → 인구 순. 볼거리(1등급 장소)가 있거나, 인구 2만 이상이거나, 가이드 문서가 있는 지자체(섬 레코드와 목록에 있는 여행지는 제외).
 * 처음에는 인구 2만 이상이거나 가이드 문서가 있는 곳만 찾았다. 그 기준으로는 1등급 장소의 57%가 있는 지자체 7,744곳을 찾을 수 없었다(문서 10의 사례: 야네스, 포테스, 캉가스데오니스)
 */
export function searchOthers(cities, q, { limit = 10 } = {}) {
  const nq = squash((q || "").trim());
  if (!nq) return [];
  const pool = cities.filter((c) => !c.dest && c.kind !== "island" && (sightCount(c) > 0 || (c.pop || 0) >= 20000 || c.wv?.en));
  const exact = (c) => (names(c).some((v) => squash(v) === nq) ? 1 : 0);
  // 띄어쓰기를 가리지 않으면 낱말 경계를 넘어 걸리는 이름이 생긴다("santa" → "Sant Adrià"). 띄어쓰기까지 맞는 곳을 앞에 둔다(D-137)
  const ns = norm((q || "").trim()), spaced = (c) => (names(c).some((v) => norm(v).includes(ns)) ? 1 : 0);
  return pool.filter((c) => names(c).some((v) => squash(v).includes(nq))).sort((a, b) => exact(b) - exact(a) || spaced(b) - spaced(a) || (b.pop || 0) - (a.pop || 0) || (a.id < b.id ? -1 : 1)).slice(0, limit);
}

export const FAMOUS_SL = 10; // 이름으로 찾는 유명한 장소의 기준(D-130, 추정): 위키백과 언어판 수
export const FIND_MIN_CHARS = 2; // 장소 이름·지역 이름으로 찾기 시작하는 검색어 길이(추정). 한 글자는 너무 많은 이름에 걸린다
const slOf = (p) => (p && p.pop && p.pop.sl) || 0;
/** 검색어의 글자 수(공백 제외). norm은 한글을 자모로 풀어 길이가 달라지므로 원래 글자로 센다 */
const charCount = (q) => [...String(q || "").replace(/\s+/g, "")].length;
/** 유명한 장소(D-130): 1등급 장소 가운데 위키백과 언어판이 FAMOUS_SL개 이상인 곳. 한 번 뽑아 두고 searchByPlace에 넘긴다 */
export const famousPlaces = (tier1 = []) => tier1.filter((p) => slOf(p) >= FAMOUS_SL);
/** 장소가 든 여행지: 그 지자체가 여행지면 그곳, 섬에 속하면 섬 여행지, 아니면 지자체 */
function homeOf(p, byId) {
  const c = byId.get(p.city);
  if (!c) return null;
  if (c.dest || !c.island) return c;
  return byId.get(c.island) || c;
}
/**
 * 장소 이름으로 여행지 찾기(D-130): 검색어가 유명한 장소의 이름에 들어 있으면 그 장소가 있는 여행지(없으면 지자체)를 돌려준다.
 * 한 곳에 맞는 장소가 여럿이면 언어판이 가장 많은 장소 하나만 적는다. 차례는 장소의 언어판 수 순. skip: 이미 다른 결과에 나온 여행지 ID.
 * 돌려주는 값: [{c: 도시 레코드, place: 장소}]
 */
export function searchByPlace(cities, famous, q, { limit = 6, skip = [] } = {}) {
  const nq = squash((q || "").trim());
  if (charCount(q) < FIND_MIN_CHARS) return [];
  const byId = new Map(cities.map((c) => [c.id, c])), out = new Set(skip), best = new Map();
  for (const p of famous || []) {
    if (slOf(p) < FAMOUS_SL || !names(p).some((v) => squash(v).includes(nq))) continue;
    const home = homeOf(p, byId);
    if (!home || out.has(home.id) || !Number.isFinite(home.lat) || !Number.isFinite(home.lon)) continue;
    const cur = best.get(home.id);
    if (!cur || slOf(p) > slOf(cur.place) || (slOf(p) === slOf(cur.place) && p.id < cur.place.id)) best.set(home.id, { c: home, place: p });
  }
  return [...best.values()].sort((a, b) => slOf(b.place) - slOf(a.place) || (a.c.id < b.c.id ? -1 : 1)).slice(0, limit);
}
/**
 * 지역 이름으로 여행지 찾기(D-130): 검색어가 지역 이름 표(E1 4절 23항, data/areas.json)의 이름에 들어 있으면 그 지역의 지자체들을 돌려준다.
 * 띄어쓰기는 가리지 않는다("코스타브라바"). 지자체의 차례는 여행지 목록에 있는 곳(참고 순위 순) → 볼거리가 많은 순.
 * 돌려주는 값: [{id, name, local, cities: [도시 레코드]}]. 표가 없거나 모르는 꼴이면 빈 배열
 */
export function searchAreas(areas, cities, q) {
  const nq = squash((q || "").trim());
  const items = areas && areas.format === "trip01-areas" && Array.isArray(areas.items) ? areas.items : [];
  if (charCount(q) < FIND_MIN_CHARS || !items.length) return [];
  const byId = new Map(cities.map((c) => [c.id, c]));
  const rank = (c) => (c.dest && Number.isFinite(c.dest.rank) ? c.dest.rank : Infinity);
  return items.filter((a) => [a.n && a.n.ko, a.n && a.n.local, ...(a.alt || [])].some((v) => v && squash(v).includes(nq)))
    .map((a) => ({ id: a.id, name: (a.n && (a.n.ko || a.n.local)) || a.id, local: (a.n && a.n.local) || "",
      cities: (a.cities || []).map((id) => byId.get(id)).filter((c) => c && Number.isFinite(c.lat) && Number.isFinite(c.lon)).sort((x, y) => rank(x) - rank(y) || sightCount(y) - sightCount(x) || (x.id < y.id ? -1 : 1)) }))
    .filter((a) => a.cities.length > 0);
}

/**
 * 지방 이름으로 여행지 찾기(D-136): 검색어(두 글자 이상)가 자치 지방의 한국어 이름(ko: {지방 ID: 이름})이나 현지어 이름(regions: regions.json.gz의 목록)에
 * 들어 있으면 그 지방의 여행지(여행지 목록의 곳, 인기순)를 돌려준다. 띄어쓰기·대소문자·강세 부호는 가리지 않는다. kind(도시·섬)로 거른다.
 * 여행지가 많은 지방부터(같으면 이름순). 돌려주는 값: [{id, name, local, region: true, cities: [도시 레코드]}]. 여행지가 없는 지방은 내지 않는다
 */
export function searchRegions(cities, regions, q, { kind = "all", ko = {} } = {}) {
  const nq = squash((q || "").trim());
  if (charCount(q) < FIND_MIN_CHARS) return [];
  const list = filterDestinations(destinationList(cities || []), { kind });
  const byRegion = new Map();
  for (const c of list) {
    const id = c.region && c.region.community;
    if (id) byRegion.set(id, (byRegion.get(id) || []).concat(c));
  }
  const local = new Map((regions || []).filter((r) => r && r.kind === "community").map((r) => [r.id, r.n || {}]));
  const out = [];
  for (const [id, items] of byRegion) {
    const n = local.get(id) || {}, koName = ko[id] || "";
    if (![koName, n.local, n.es, n.en].some((v) => v && squash(v).includes(nq))) continue;
    out.push({ id, name: koName || n.local || n.es || id, local: n.local || n.es || "", region: true, cities: items });
  }
  return out.sort((a, b) => b.cities.length - a.cities.length || a.name.localeCompare(b.name, "ko"));
}

/** 가장 가까운 여객 공항(연 이용객 minPax 이상). 반환 {iata, km} 또는 null */
export function nearestAirport(c, airports, { minPax = 100000 } = {}) {
  if (!c || c.lat == null) return null;
  let best = null;
  for (const a of airports) {
    if ((a.pax || 0) < minPax) continue;
    const d = hav(c.lat, c.lon, a.lat, a.lon);
    if (!best || d < best.d) best = { d, a };
  }
  return best ? { iata: best.a.iata, km: Math.round(best.d / 1000) } : null;
}

/** 자치주 선택지: 목록에 여행지가 있는 자치주만, 여행지 수 내림차순 */
export function regionOptions(list, regions) {
  const count = new Map();
  for (const c of list) { const r = c.region?.community; if (r) count.set(r, (count.get(r) || 0) + 1); }
  const name = (id) => { const r = regions.find((x) => x.id === id); return r ? r.n?.local || r.n?.es || id : id; };
  return [...count.entries()].map(([id, n]) => ({ id, name: name(id), n })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
}

/** 인구 표기: 1만 이상은 "23만 명", 그 밑은 "8,774명" */
export function fmtPop(pop) {
  if (!pop) return "";
  return pop >= 10000 ? `${Math.round(pop / 10000).toLocaleString()}만 명` : `${pop.toLocaleString()}명`;
}

/**
 * 고른 취향과 여행지의 취향 중심 범주(focus, 많아야 둘)의 맞음. 카드의 중심 범주 칩을 강조하는 데만 쓴다(추천 표시는 tasteRanking, D-049).
 * matched: 맞은 범주(중심 순서), weight: 첫째 중심이 맞으면 2, 둘째 중심이 맞으면 1의 합.
 */
export function tasteMatch(c, tastes = []) {
  const focus = c.focus || [];
  const matched = focus.filter((f) => tastes.includes(f));
  return { matched, weight: focus.reduce((s, f, i) => s + (tastes.includes(f) ? (i === 0 ? 2 : 1) : 0), 0) };
}

export const POPULAR_N = 20;   // D-049: 참고 순위 1~20위에 "인기" 표시
export const TASTE_TOP_N = 10; // D-049: 취향 점수 상위 10곳에 "취향 추천"

/** 인기 여행지인가(E2 4절 4-1항): E1 참고 순위가 POPULAR_N 안 */
export const isPopular = (c) => Number.isFinite(c?.dest?.rank) && c.dest.rank <= POPULAR_N;

/**
 * 여행지별 장소 조회수 표. 조회수(en+es)가 있는 1등급 장소만 담는다. 섬은 소속 지자체의 장소를 모은다.
 * 돌려주는 값: Map<여행지 ID, { total, rows: [[범주 배열, 조회수, 장소], ...] }>
 */
export function destViews(cities, tier1) {
  const destOf = new Map();
  for (const c of cities) if (c.dest) for (const m of (c.members && c.members.length ? c.members : [c.id])) destOf.set(m, c.id);
  const out = new Map();
  for (const p of tier1) {
    const d = destOf.get(p.city); if (!d) continue;
    const v = (p.pop?.pv?.en ?? 0) + (p.pop?.pv?.es ?? 0); if (!v) continue;
    let e = out.get(d); if (!e) out.set(d, (e = { total: 0, rows: [] }));
    e.total += v; e.rows.push([p.cat, v, p]);
  }
  return out;
}

/**
 * 여행지의 취향 순위(E2 4절 4-1항, D-049). 고른 취향 범주에 드는 장소의 조회수 합(크기)과 그 여행지 전체에서의 비중을
 * 각각 목록 안 순위 비율(0~1)로 바꿔 평균한다. 높은 순으로 top곳에 top=true. 크기가 0이면 붙이지 않는다. 동점은 참고 순위순.
 * 돌려주는 값: Map<여행지 ID, { score, mass, share, order, top }>. 고른 취향이 없으면 빈 Map.
 */
export function tasteRanking(list, views, tastes = [], top = TASTE_TOP_N) {
  const out = new Map();
  if (!tastes.length || !list.length) return out;
  const sel = new Set(tastes);
  const rows = list.map((c) => {
    const e = views.get(c.id);
    const mass = e ? e.rows.reduce((s, [cat, v]) => s + (cat.some((x) => sel.has(x)) ? v : 0), 0) : 0;
    return { c, mass, share: e && e.total ? mass / e.total : 0 };
  });
  const ratio = (vals) => { const s = [...vals].sort((a, b) => a - b), n = s.length; return (v) => (n <= 1 ? 1 : s.findIndex((x) => x >= v) / (n - 1)); };
  const rm = ratio(rows.map((r) => r.mass)), rs = ratio(rows.map((r) => r.share));
  const rank = (c) => c.dest?.rank ?? 9999;
  rows.map((r) => ({ ...r, score: (rm(r.mass) + rs(r.share)) / 2 }))
    .sort((a, b) => b.score - a.score || rank(a.c) - rank(b.c) || a.c.id.localeCompare(b.c.id))
    .forEach((r, i) => out.set(r.c.id, { score: Math.round(r.score * 1000) / 1000, mass: r.mass, share: r.share, order: i + 1, top: i < top && r.mass > 0 }));
  return out;
}

/**
 * 취향 추천의 이유(E2 4절 4-1항, D-059): 고른 취향 범주 가운데 그 여행지에서 조회수 합이 큰 범주부터 maxCats개,
 * 범주마다 조회수가 큰 장소 maxPlaces곳. 한 장소가 두 범주에 들면 앞 범주에만 넣는다. 동점은 고른 순서와 받은 순서.
 * 추천 제외 표의 장소(p.norec, D-092)는 이름을 내지 않고 그다음 장소를 낸다. 범주의 순서를 정하는 조회수 합에는 그대로 들어간다.
 * view는 destViews의 한 여행지 값. 돌려주는 값: [{ cat, places: [장소, ...] }]. 맞는 장소가 없으면 빈 배열.
 */
export function tasteReasons(view, tastes = [], { maxCats = 2, maxPlaces = 2 } = {}) {
  if (!view || !tastes.length) return [];
  const per = tastes.map((cat, i) => { const rows = view.rows.filter(([cats]) => cats.includes(cat)); return { cat, i, rows, mass: rows.reduce((s, r) => s + r[1], 0) }; })
    .filter((x) => x.mass > 0).sort((a, b) => b.mass - a.mass || a.i - b.i);
  const seen = new Set(), out = [];
  for (const x of per) {
    if (out.length >= maxCats) break;
    const places = x.rows.filter((r) => r[2] && !r[2].norec && !seen.has(r[2])).sort((a, b) => b[1] - a[1]).slice(0, maxPlaces).map((r) => r[2]);
    places.forEach((p) => seen.add(p));
    if (places.length) out.push({ cat: x.cat, places });
  }
  return out;
}

/** 목록 순서: "pop"은 받은 순서(참고 순위), "taste"는 취향 순위순. 취향 순위가 없으면 그대로 */
export function sortDestinations(list, mode = "pop", ranking = new Map()) {
  if (mode !== "taste" || !ranking.size) return list;
  return list.map((c, i) => ({ c, i, o: ranking.get(c.id)?.order ?? 1e9 })).sort((a, b) => a.o - b.o || a.i - b.i).map((x) => x.c);
}

/** 거르기: "pop"은 인기 여행지만, "taste"는 취향 추천만 */
export function onlyDestinations(list, only = "", ranking = new Map()) {
  if (only === "pop") return list.filter(isPopular);
  if (only === "taste") return list.filter((c) => ranking.get(c.id)?.top);
  return list;
}
