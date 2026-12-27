// E3 이동 시간 엔진(앱 쪽, docs/engines/E3-travel-time.md 설계 동의 D-025). 사전 계산 조회와 추정만 한다. 순수 함수.
import { hav } from "../data/places.js";

export const PARAMS = {
  walkSpeedKmh: 4.5, walkDetour: 1.24, carDetour: 1.27, cityCarKmh: 22, // 도시 안 차량 속도는 사전 계산 표본 중앙값으로 바꾼다(미측정. 추정 22km/h)
  walkCorrection: 1.12, carCorrection: 1.23, // D-025 (c)
  walkAltMaxMin: 60, // 도보 대안의 상한(4절 7항, D-133, 추정): 걷는 시간이 이 값을 넘는 도보는 대안으로 내지 않는다("대안 도보 3시간 24분")
  walkPreferM: 2500, // 도시 안 구간의 도보 한계(4절 7항): 걷는 길이 이 값 이하면 도보가 최적안. 처음 값 1500(D-023 (e))을 2500으로 올림(D-103, 추정)
  stopRadiusM: 400, waitMin: { 1: 5, 0: 6, 3: 8, 2: 8, 7: 6 }, speedKmh: { 1: 30, 0: 18, 3: 14, 2: 40, 7: 12 }, transferMin: 6, // D-025 (d)
  taxiWaitMin: 2, flightKmh: 700, flightProcMin: 120, ferryKmh: 35, ferryProcMin: 60, // D-025 (f)
  // 도시 간 수단 판정(4절 6·7항, D-097. 250km와 80km/h는 전부터 쓰던 값, 나머지는 추정): 본토 구간의 비행기는 직선 250km 초과일 때만, 공항은 연 이용객 10만 명 이상,
  // 공항까지의 도로 시간(직선 × carDetour ÷ 80km/h)이 한쪽 30분(E4 비행기 여유 60분의 절반, D-096)을 넘으면 넘는 만큼 더한다. 기차는 하루 1회 이상이고 비행기 + 60분 안이면 최적안
  flightMinM: 250000, roadKmh: 80, airportMinPax: 100000, airportNearMin: 30, trainPreferMin: 60, trainPreferPerDay: 1,
  // 공항과 여행지 사이(4절 6항, D-140. 모두 추정): 도로 거리(직선 × carDetour)의 처음 20km는 시속 40km(시내와 공항 진입로), 그 뒤는 시속 80km로 달리고 탈것을 기다리는 10분을 더한다.
  // 직선 60km를 넘으면 그 공항의 도시에서 여행지까지의 도시 간 구간(비행기 제외)을 거치는 값과 견주어 짧은 쪽을 쓴다
  airportSlowKm: 20, airportSlowKmh: 40, airportWaitMin: 10, airportViaM: 60000,
  parkMin: 10, // 차로 다니는 여행(4절 7항, D-132)에서 도시 안 차량 구간마다 더하는 주차 여유(분, 추정)
  busFactor: 1.1, // 차 없이 다니는 여행의 도시 간 도로 구간("버스 등", 4절 5항, D-146): 차량 시간에 곱하는 값(추정. 조사한 10구간의 실제 대중교통은 차량의 0.92~1.59배)
  islandMatrixMinM: 5000, islandMuniMaxM: 15000, // 섬 안 지자체 간 행렬(T-048): 직선 5km 이상 떨어진 구간에만 쓰고, 소속을 모르는 지점은 15km 안의 가장 가까운 지자체로 본다(추정값)
};
const MODE_KO = { walk: "도보", transit: "대중교통", taxi: "택시", car: "차량", bus: "버스 등", train: "기차", flight: "비행기", ferry: "배" };

export function straightWalk(a, b) {
  const d = hav(a.lat, a.lon, b.lat, b.lon) * PARAMS.walkDetour;
  return { min: Math.round(d / 1000 / PARAMS.walkSpeedKmh * 60), m: Math.round(d), confidence: "estimate" };
}
export function straightCar(a, b) {
  const d = hav(a.lat, a.lon, b.lat, b.lon) * PARAMS.carDetour;
  return { min: Math.round(d / 1000 / PARAMS.cityCarKmh * 60), m: Math.round(d), confidence: "estimate" };
}

/** 섬 안 지자체 간 차량 행렬(travel/island_<섬>.json.gz, T-048)의 색인 */
export function makeIslandIndex(file) {
  const index = new Map(file.cities.map((c, i) => [c.id, i]));
  const nearest = (p) => { let bi = null, bd = Infinity; file.cities.forEach((c, i) => { const d = hav(p.lat, p.lon, c.lat, c.lon); if (d < bd) { bd = d; bi = i; } }); return bd <= PARAMS.islandMuniMaxM ? bi : null; };
  return { muniOf(p) { const i = p.city != null ? index.get(p.city) : undefined; return i != null ? i : nearest(p); }, car_min: file.car_min, car_km: file.car_km };
}
/**
 * 섬 안에서 서로 다른 지자체에 있는 두 지점의 차량 시간. 지자체 중심 사이의 사전 계산값이라 지점이 중심에서 멀면 어긋난다(추정으로 표시).
 * 가까운 구간(직선 5km 미만)과 같은 지자체 안, 행렬에 없는 쌍은 null을 돌려주고 호출한 쪽이 직선 추정을 쓴다.
 */
export function islandCar(a, b, island) {
  if (!island || hav(a.lat, a.lon, b.lat, b.lon) < PARAMS.islandMatrixMinM) return null;
  const i = island.muniOf(a), j = island.muniOf(b);
  if (i == null || j == null || i === j) return null;
  const min = island.car_min[i][j], km = island.car_km[i][j];
  return min == null || km == null ? null : { min, m: Math.round(km * 1000), confidence: "estimate", source: "island_matrix" };
}

/** 도시 안 사전 계산 색인(travel/<city>.json.gz) */
export function makeIntraIndex(file) {
  const idx = new Map(file.ids.map((id, i) => [id, i]));
  const pairs = new Map();
  for (const [i, j, t, d] of file.pairs) pairs.set(`${i}|${j}`, { min: t, m: d });
  return { lookup(aId, bId) { const i = idx.get(aId), j = idx.get(bId); if (i == null || j == null) return null; const p = pairs.get(`${Math.min(i, j)}|${Math.max(i, j)}`); return p ? { min: Math.round(p.min), m: p.m, confidence: "computed" } : null; } };
}

/** 도보 시간: 사전 계산 → 직선 추정 */
export function walkTime(a, b, intra) {
  return (intra && intra.lookup(a.id, b.id)) || straightWalk(a, b);
}

/**
 * 대중교통 파일이 있는 도시의 집합(4절 3항, T-106). file은 transit/index.json({format: "trip01-transit-index", cities: [도시 번호...]}).
 * 앱은 이 집합에 있는 도시만 transit/<도시>.json.gz를 요청한다. 파일이 없거나 형식이 다르면 빈 집합(대중교통 파일을 요청하지 않는다)
 */
export function transitCities(file) {
  if (!file || file.format !== "trip01-transit-index" || !Array.isArray(file.cities)) return new Set();
  return new Set(file.cities.filter((id) => typeof id === "string" && id));
}

/** 대중교통 B 추정(E3 4절 3항): 두 지점 400m 안 정류장을 지나는 공통 노선(직통) 또는 1회 환승 */
export function makeTransitIndex(file) {
  if (!file) return null;
  const stops = file.stops; // [lat, lon, name]
  const routesByStop = new Map();
  file.routes.forEach((r, ri) => { for (const seq of r.seq) seq.forEach((s, pos) => { if (!routesByStop.has(s)) routesByStop.set(s, []); routesByStop.get(s).push([ri, pos, seq]); }); });
  // 가까운 정류장은 지점마다 한 번만 찾는다(T-119). 전에는 구간을 계산할 때마다 두 끝점에서 정류장을 모두 훑었다(마드리드는 정류장 24,694개, 15일 일정에서 계산 시간의 대부분).
  // 위도 차이가 반경보다 큰 정류장은 거리 계산 전에 거른다(위도 1도는 약 111km이므로 110km로 나눈 값은 반경보다 넉넉하다). 돌려주는 값은 전과 같다
  const latLim = PARAMS.stopRadiusM / 110000, nearMemo = new Map();
  const scan = (p) => { const out = []; for (let i = 0; i < stops.length; i++) { if (Math.abs(stops[i][0] - p.lat) > latLim) continue; const d = hav(p.lat, p.lon, stops[i][0], stops[i][1]); if (d <= PARAMS.stopRadiusM) out.push([i, d]); } return out; };
  const near = (p) => { const k = p.lat + "," + p.lon; let v = nearMemo.get(k); if (!v) { v = scan(p); nearMemo.set(k, v); } return v; };
  return { stops, routes: file.routes, fares: file.fares || [], near, routesByStop };
}

export function transitEstimate(a, b, tidx) {
  if (!tidx) return null;
  const na = tidx.near(a), nb = tidx.near(b);
  if (!na.length || !nb.length) return null;
  const walk = (m) => Math.round(m / 1000 / PARAMS.walkSpeedKmh * 60);
  let best = null;
  // 직통
  for (const [sa, da] of na) for (const [ra, pa, seqA] of tidx.routesByStop.get(sa) || []) for (const [sb, db] of nb) {
    const pb = seqA.indexOf(sb); if (pb < 0 || pb === pa) continue;
    const r = tidx.routes[ra]; let dist = 0;
    const lo = Math.min(pa, pb), hi = Math.max(pa, pb);
    for (let k = lo; k < hi; k++) dist += hav(tidx.stops[seqA[k]][0], tidx.stops[seqA[k]][1], tidx.stops[seqA[k + 1]][0], tidx.stops[seqA[k + 1]][1]);
    const ride = dist / 1000 / (PARAMS.speedKmh[r.type] ?? 14) * 60;
    const total = walk(da) + (PARAMS.waitMin[r.type] ?? 8) + ride + walk(db);
    if (!best || total < best.min) best = { min: Math.round(total), legs: [{ route: r.name, type: r.type, stops: hi - lo, from: tidx.stops[sa][2], to: tidx.stops[sb][2] }], transfers: 0, confidence: "estimate" };
  }
  if (best) return best;
  // 1회 환승: A 근처 노선의 정류장 중 B 근처 노선과 겹치는 정류장
  const routesB = new Map();
  for (const [sb, db] of nb) for (const [rb, pb, seqB] of tidx.routesByStop.get(sb) || []) seqB.forEach((s, pos) => { if (!routesB.has(s)) routesB.set(s, []); routesB.get(s).push([rb, pos, pb, seqB, db, sb]); });
  for (const [sa, da] of na) for (const [ra, pa, seqA] of tidx.routesByStop.get(sa) || []) seqA.forEach((s, pos) => {
    if (pos === pa || !routesB.has(s)) return;
    for (const [rb, pos2, pb, seqB, db, sb] of routesB.get(s)) {
      if (rb === ra || pos2 === pb) continue;
      const r1 = tidx.routes[ra], r2 = tidx.routes[rb];
      const seg = (seq, i, j) => { let d = 0; for (let k = Math.min(i, j); k < Math.max(i, j); k++) d += hav(tidx.stops[seq[k]][0], tidx.stops[seq[k]][1], tidx.stops[seq[k + 1]][0], tidx.stops[seq[k + 1]][1]); return d; };
      const total = walk(da) + (PARAMS.waitMin[r1.type] ?? 8) + seg(seqA, pa, pos) / 1000 / (PARAMS.speedKmh[r1.type] ?? 14) * 60 + PARAMS.transferMin + (PARAMS.waitMin[r2.type] ?? 8) + seg(seqB, pos2, pb) / 1000 / (PARAMS.speedKmh[r2.type] ?? 14) * 60 + walk(db);
      if (!best || total < best.min) best = { min: Math.round(total), legs: [{ route: r1.name, type: r1.type, stops: Math.abs(pos - pa), from: tidx.stops[sa][2], to: tidx.stops[s][2] }, { route: r2.name, type: r2.type, stops: Math.abs(pb - pos2), from: tidx.stops[s][2], to: tidx.stops[sb][2] }], transfers: 1, confidence: "estimate" };
    }
  });
  return best;
}

export function gmapsTransit(a, b) { return `https://www.google.com/maps/dir/?api=1&origin=${a.lat.toFixed(6)},${a.lon.toFixed(6)}&destination=${b.lat.toFixed(6)},${b.lon.toFixed(6)}&travelmode=transit`; }

/** 구글맵에 넘길 여행지 이름(E3 4절 5항, D-060): "스페인어 이름, España". 없으면 현지 이름, 위키백과 제목, 영어 이름 순이고 모두 없으면 좌표 */
export function gmapsCityQuery(c) {
  const name = c?.n?.es || c?.n?.local || c?.wiki?.es || c?.n?.en;
  return name ? encodeURIComponent(`${name}, España`) : `${c.lat.toFixed(6)},${c.lon.toFixed(6)}`;
}
/** 도시 간 이동의 실제 시간표 확인 링크(D-058, D-060). 이름으로 넘겨 구글맵에 도시 이름으로 뜨게 한다 */
export function gmapsTransitCities(a, b) { return `https://www.google.com/maps/dir/?api=1&origin=${gmapsCityQuery(a)}&destination=${gmapsCityQuery(b)}&travelmode=transit`; }

/** 구글맵에 넘길 공항 이름(D-156): 스페인어 이름, 현지 이름, 영어 이름 순. 모두 없으면 "코드 airport", 그것도 없으면 좌표 */
export function gmapsAirportQuery(a) {
  const name = a?.n?.es || a?.n?.local || a?.n?.en || (a?.iata ? `${a.iata} airport` : "");
  return name ? encodeURIComponent(name) : `${a.lat.toFixed(6)},${a.lon.toFixed(6)}`;
}
/**
 * 공항과 여행지 사이의 실제 경로·시간표 확인 링크(D-156. 사용자가 누를 때만 연다. 값을 받아 오지 않는다, D-058).
 * toAirport: 여행지 → 공항(출국하는 날), car: 차 여행이면 운전 경로. 공항이나 여행지가 없으면 null
 */
export function gmapsAirportLink(airport, city, { toAirport = false, car = false } = {}) {
  if (!airport || !city) return null;
  const a = gmapsAirportQuery(airport), c = gmapsCityQuery(city);
  return `https://www.google.com/maps/dir/?api=1&origin=${toAirport ? c : a}&destination=${toAirport ? a : c}&travelmode=${car ? "driving" : "transit"}`;
}

/** 차로 다니는 여행인가(여행 정보의 이동 방식, D-132). 값이 없거나 다른 값이면 대중교통·택시다 */
export const isCarTrip = (trip) => !!trip && trip.transport === "car";

/**
 * 도시 안 구간의 수단별 선택지와 최적안(E3 4절 7항): 걷는 길이 도보 한계(walkPreferM, D-103) 이하면 도보, 넘으면 가장 빠른 수단. 대안은 나머지 가운데 시간 순 2개.
 * car: 차로 다니는 여행(D-132). 택시 대신 차량(직선 추정 + 주차 여유 parkMin, 선택지의 park에 적는다)을 넣고, 도보 한계를 넘으면 차량이 최적안이다.
 *   도보가 최적안인 구간에서 차량이 도보보다 빠르지 않으면 대안에 넣지 않는다
 */
export function cityLeg(a, b, { intra, tidx, taxi, island, car = false } = {}) {
  const w = walkTime(a, b, intra);
  const options = [{ mode: "walk", min: w.min, m: w.m, confidence: w.confidence }];
  const t = transitEstimate(a, b, tidx);
  if (t) options.push({ mode: "transit", min: t.min, legs: t.legs, transfers: t.transfers, confidence: "estimate", link: gmapsTransit(a, b) });
  const c = islandCar(a, b, island) || straightCar(a, b); // 섬 안의 먼 구간은 지자체 간 사전 계산값(T-048)
  const own = car ? { mode: "car", min: c.min + PARAMS.parkMin, m: c.m, confidence: "estimate", park: PARAMS.parkMin } : null;
  if (own) options.push(own);
  else options.push({ mode: "taxi", min: c.min + PARAMS.taxiWaitMin, m: c.m, confidence: "estimate", fare: taxi ? Math.max(taxi.min_eur, taxi.base_eur + c.m / 1000 * taxi.per_km_eur) : null });
  let best;
  if (w.m <= PARAMS.walkPreferM) best = options[0]; else if (own) best = own; else best = [...options].sort((x, y) => x.min - y.min)[0];
  // 차 여행에서 걷는 것보다 빠르지 않은 차량(가까운 구간은 주차 여유가 더 길다)은 대안으로 내지 않는다(D-132)
  // 걷는 시간이 상한(walkAltMaxMin)을 넘는 도보는 대안으로 내지 않는다(D-133). 선택지(options)에는 남는다
  const alternatives = options.filter((o) => o !== best && !(own && o === own && own.min >= best.min) && !(o.mode === "walk" && o.min > PARAMS.walkAltMaxMin)).sort((x, y) => x.min - y.min).slice(0, 2);
  return { best, alternatives, options };
}

/** 본토와 바다로 떨어져 있어 섬처럼 배나 비행기로 가는 도시(E3 4절 6항, D-097. D-047의 사실): 세우타, 멜리야(레코드 둘) */
const OVERSEAS = { Q5823: "ceuta", Q5831: "melilla", Q24022058: "melilla" };
/** 바다로 나뉜 구역: 섬 여행지(D-030)는 자기 ID, 섬 안의 지자체는 island 필드, 세우타·멜리야는 고정 이름, 본토는 null */
const seaGroup = (c) => (c.kind === "island" ? c.id : c.island || OVERSEAS[c.id] || null);
/** 도로 직선 추정(분): 직선거리 × 우회 계수 ÷ 시속 80km. 행렬 밖 도시의 차량과 공항까지의 접근에 쓴다 */
const roadMin = (m) => m * PARAMS.carDetour / 1000 / PARAMS.roadKmh * 60;
const airportName = (a) => (a.n && (a.n.ko || a.n.es || a.n.local || a.n.en)) || a.iata || "";

/**
 * 공항 목록에 바다 구역을 적는다(E3 4절 6항, D-133): 공항 자료의 지자체(city.id)를 지자체 목록에서 찾아 그 지자체의 구역(섬 ID, "ceuta"·"melilla", 본토는 null)을 sea에 넣는다.
 * 지자체를 찾지 못한 공항은 sea를 넣지 않는다(바다를 건너는 구간의 이용 공항으로 쓰지 않는다). 새 배열을 돌려준다
 */
export function withAirportSea(airports = [], cities = []) {
  const by = new Map((cities || []).map((c) => [c.id, c]));
  return (airports || []).map((a) => { const c = a && a.city && by.get(a.city.id); return c ? { ...a, sea: seaGroup(c) } : a; });
}

/**
 * 가장 가까운 여객 공항(연 이용객 PARAMS.airportMinPax 이상. E3 4절 6항, D-097). 돌려주는 값 {a: 공항, m: 직선거리} 또는 null.
 * sea를 넘기면(null도 값이다: 본토) 그 바다 구역에 있는 공항만 본다(D-133)
 */
export function nearestPaxAirport(c, airports = [], sea) {
  let best = null;
  for (const a of airports || []) {
    if (!a || a.lat == null || a.lon == null || (a.pax || 0) < PARAMS.airportMinPax) continue;
    if (sea !== undefined && a.sea !== sea) continue;
    const m = hav(c.lat, c.lon, a.lat, a.lon);
    if (!best || m < best.m) best = { a, m };
  }
  return best;
}

/** 공항에서 가까운 곳까지의 도로 이동(분, 추정): 처음 airportSlowKm는 느리게, 그 뒤는 roadKmh로, 기다리는 시간을 더한다 */
const airportRoadMin = (m) => { const km = m * PARAMS.carDetour / 1000; return Math.round(PARAMS.airportWaitMin + Math.min(km, PARAMS.airportSlowKm) / PARAMS.airportSlowKmh * 60 + Math.max(0, km - PARAMS.airportSlowKm) / PARAMS.roadKmh * 60); };
/**
 * 공항과 여행지 사이의 이동(4절 6항, D-140). 첫날 입국한 뒤 시내로 들어오는 구간과 마지막 날 공항으로 가는 구간에 쓴다. 값은 모두 추정이다.
 * 가까운 공항은 도로 거리로 어림한다(airportRoadMin). 직선 PARAMS.airportViaM을 넘게 떨어져 있고 공항의 도시(airport.city.id)를 지자체 목록에서 찾으면,
 * 공항 → 그 도시(도로 어림) + 그 도시 → 여행지(도시 간 구간에서 비행기와 배를 뺀 가장 빠른 수단 + 수단별 여유 allow[mode])와 견주어 짧은 쪽을 쓴다. 바다 건너(섬과 본토 사이)면 비행기와 배도 넣어 견준다.
 * airport: {lat, lon, iata, n, city: {id}}, city: 여행지 레코드, inter: 도시 간 자료(없으면 도로 어림만), cities: 지자체 목록, allow: 수단별 여유(분. E4 MOVE_ALLOW_MIN), car: 차 여행
 * 돌려주는 값 {min, m(직선 m), mode: "road" | 거치는 구간의 수단, via: 거치는 도시 id | null, iata, name, confidence: "estimate"} 또는 null(좌표가 없을 때)
 */
export function airportLeg(airport, city, { inter = null, cities = [], airports = [], allow = {}, car = false } = {}) {
  if (!airport || !city || airport.lat == null || airport.lon == null || city.lat == null || city.lon == null) return null;
  const m = hav(airport.lat, airport.lon, city.lat, city.lon);
  const out = { min: airportRoadMin(m), m: Math.round(m), mode: "road", via: null, iata: airport.iata || "", name: airportName(airport), confidence: "estimate" };
  const hubId = airport.city && airport.city.id;
  if (m > PARAMS.airportViaM && inter && hubId && hubId !== city.id) {
    const hub = (cities || []).find((c) => c.id === hubId);
    if (hub && hub.lat != null) {
      try {
        const sameSea = seaGroup(hub) === seaGroup(city); // 바다 건너(섬·본토 사이)면 비행기와 배도 본다. 같은 땅이면 지상 수단만
        const ground = intercityLeg(hub, city, inter, { airports, car }).options.filter((o) => !sameSea || (o.mode !== "flight" && o.mode !== "ferry")).sort((x, y) => x.min + (Number(allow[x.mode]) || 0) - y.min - (Number(allow[y.mode]) || 0))[0];
        if (ground) { const via = airportRoadMin(hav(airport.lat, airport.lon, hub.lat, hub.lon)) + Math.round(ground.min) + (Number(allow[ground.mode]) || 0); if (via < out.min) { out.min = via; out.mode = ground.mode; out.via = hubId; } }
      } catch { /* 도시 간 자료를 읽지 못하면 도로 어림을 쓴다 */ }
    }
  }
  return out;
}

/**
 * 도시 간 구간(사전 계산 행렬 + 기차 + 비행기·배 추정. E3 4절 5~7항).
 * airports: 공항 목록(data.airports). 넘기면 본토 구간의 비행기를 가장 가까운 공항끼리 잇는다(D-097). 넘기지 않으면 두 곳의 좌표를 공항 자리로 본다.
 * 비행기 선택지의 추가 필드: airports [{iata, name}, {iata, name}] (떠나는 쪽, 닿는 쪽), accessExtra(공항이 멀어 더한 분. 0이면 더하지 않음)
 * car: 차로 다니는 여행(D-132). 바다를 건너지 않는 구간은 차량이 최적안이고 기차·비행기는 대안이다.
 * 차 없이 다니는 여행(car가 거짓, D-146)의 도로 구간은 차량 대신 "버스 등"(mode "bus")으로 낸다: 버스 시간표 자료가 없어 차량 시간에 PARAMS.busFactor를 곱한 추정값이다.
 * 그 선택지의 추가 필드: road("computed" | "estimate". 바탕이 된 차량 값의 종류), 차량 값의 rail·note는 그대로 옮긴다
 */
export function intercityLeg(fromCity, toCity, inter, { airports = [], car: byCar = false } = {}) {
  const ia = inter.cities.findIndex((c) => c.id === fromCity.id), ib = inter.cities.findIndex((c) => c.id === toCity.id);
  const options = [];
  const car = ia >= 0 && ib >= 0 ? inter.car_min[ia][ib] : null;
  const dist = hav(fromCity.lat, fromCity.lon, toCity.lat, toCity.lon);
  // 바다를 건너는 구간(서로 다른 섬, 섬과 본토, 세우타·멜리야)은 차량으로 갈 수 없으므로 비행기와 배만 제시한다(D-030, D-097)
  const sea = seaGroup(fromCity) !== seaGroup(toCity);
  if (sea) { /* 차량 없음 */ }
  else if (car != null) options.push({ mode: "car", min: car, km: inter.car_km[ia][ib], confidence: "computed" });
  // 차량 값이 없는 쌍은 직선 추정이다. 두 곳이 모두 표에 있으면(기차 값만 붙인 여행지, D-135) rail을 적어 기차 자료는 있는 구간임을 알린다
  else options.push({ mode: "car", min: Math.round(roadMin(dist)), km: Math.round(dist * PARAMS.carDetour / 1000), confidence: "estimate", note: "행렬 밖 도시. 직선 추정", ...(ia >= 0 && ib >= 0 ? { rail: true } : {}) });
  // 차 없이 다니는 여행(D-146): 도로 구간을 "버스 등"으로 바꿔 낸다. 시간은 차량 값 × busFactor(추정)이고, 정류장을 오가는 여유는 E4가 더한다(MOVE_ALLOW_MIN.bus)
  if (!byCar && options.length && options[0].mode === "car") { const c = options[0]; options[0] = { ...c, mode: "bus", min: Math.round(c.min * PARAMS.busFactor), confidence: "estimate", road: c.confidence, note: `차량 시간의 ${PARAMS.busFactor}배로 어림(버스 시간표 자료 없음)` + (c.note ? `. ${c.note}` : "") }; }
  const tr = ia >= 0 && ib >= 0 ? inter.train_min[ia][ib] : null;
  if (tr != null) options.push({ mode: "train", min: tr, perDay: inter.trains_per_day[ia][ib], confidence: "computed", note: "Renfe 직통 열차 가운데 빠른 편(역 접근 제외). 하루 운행 수는 4주 평균" });
  const airMin = (m) => m / 1000 / PARAMS.flightKmh * 60 + PARAMS.flightProcMin;
  const link = gmapsTransitCities(fromCity, toCity);
  if (sea) {
    // 바다를 건너는 구간: 두 곳 사이의 거리로 추정한다(공항·항구 판정은 하지 않는다)
    // 이용 공항 이름(D-133): 두 끝과 같은 바다 구역에 있는 가장 가까운 여객 공항. 한쪽이라도 없으면 적지 않는다. 시간은 두 곳 사이의 거리로 추정한 값 그대로다
    const A = nearestPaxAirport(fromCity, airports, seaGroup(fromCity)), B = nearestPaxAirport(toCity, airports, seaGroup(toCity));
    options.push({ mode: "flight", min: Math.round(airMin(dist)), confidence: "estimate", link, note: "거리 기반 추정(D-021 ②)",
      ...(A && B && A.a.id !== B.a.id ? { airports: [{ iata: A.a.iata || "", name: airportName(A.a) }, { iata: B.a.iata || "", name: airportName(B.a) }], accessExtra: 0 } : {}) });
    options.push({ mode: "ferry", min: Math.round(dist / 1000 / PARAMS.ferryKmh * 60 + PARAMS.ferryProcMin), confidence: "estimate", link, note: "항로 존재 여부 미확인. 거리 기반 추정" });
  } else if (dist > PARAMS.flightMinM) {
    // 본토 구간의 비행기(D-097): 가장 가까운 공항끼리 잇는다. 두 공항이 같으면 내지 않고, 공항이 멀면 넘는 만큼 더한다. 배는 내지 않는다
    const A = nearestPaxAirport(fromCity, airports), B = nearestPaxAirport(toCity, airports);
    if (!A || !B) options.push({ mode: "flight", min: Math.round(airMin(dist)), confidence: "estimate", link, note: "거리 기반 추정(D-021 ②)" });
    else if (A.a.id !== B.a.id) {
      const extra = Math.max(0, roadMin(A.m) - PARAMS.airportNearMin) + Math.max(0, roadMin(B.m) - PARAMS.airportNearMin);
      options.push({ mode: "flight", min: Math.round(airMin(hav(A.a.lat, A.a.lon, B.a.lat, B.a.lon)) + extra), confidence: "estimate", link, note: "가까운 공항 사이의 거리 기반 추정(D-021 ②, D-097)",
        airports: [{ iata: A.a.iata || "", name: airportName(A.a) }, { iata: B.a.iata || "", name: airportName(B.a) }], accessExtra: Math.round(extra) });
    }
  }
  // 최적안(4절 7항): 시간 최소. 단, 비행기가 가장 짧아도 하루 1회 이상의 직통 기차가 비행기 + 60분 안이면 기차(D-097: 비행기는 추정값이고 공항은 역보다 시내에서 멀다)
  let best = [...options].sort((x, y) => x.min - y.min)[0];
  const train = options.find((o) => o.mode === "train");
  if (best.mode === "flight" && train && (train.perDay || 0) >= PARAMS.trainPreferPerDay && train.min <= best.min + PARAMS.trainPreferMin) best = train;
  // 차로 다니는 여행(D-132): 차량 선택지가 있으면(바다를 건너지 않는 구간) 그것이 최적안
  if (byCar) best = options.find((o) => o.mode === "car") || best;
  // link: 실제 시간표를 확인하는 구글맵 대중교통 경로(E3 4절 5항, D-058). 앱의 값은 계획용 어림값이라 수단과 관계없이 붙인다. 출발·도착은 이름으로 넘긴다(D-060)
  return { best, alternatives: options.filter((o) => o !== best).sort((x, y) => x.min - y.min).slice(0, 2), options, link };
}

/** 기차 값의 뜻을 밝히는 안내(E3 4절 5항, D-058) */
/**
 * 여행지의 기차 교통(E2 4절 6항 본거지 점수의 "교통"에 쓴다, D-161). 도시 간 자료의 직통 열차로 센다.
 * inter: 도시 간 자료({cities, train_min, trains_per_day}), limit: 닿는 도시를 세는 한도(분. 역까지의 이동은 들어 있지 않다).
 * 돌려주는 값: {도시 ID: {trains: 다른 도시로 가는 직통 열차의 하루 운행 수 합, reach: 직통 열차로 limit분 이내에 닿는 도시 수}}. 표에 없는 도시는 들어 있지 않다
 */
export function trainHubs(inter, limit = 120) {
  const cs = (inter && inter.cities) || [], tm = (inter && inter.train_min) || [], tp = (inter && inter.trains_per_day) || [], out = {};
  cs.forEach((c, i) => {
    let trains = 0, reach = 0;
    for (let j = 0; j < cs.length; j++) {
      if (j === i) continue;
      const m = tm[i] ? tm[i][j] : null, n = tp[i] ? Number(tp[i][j]) : 0;
      if (m != null && Number(m) > 0 && Number(m) <= limit) reach++;
      if (n > 0) trains += n;
    }
    out[c.id] = { trains, reach };
  });
  return out;
}
export const TRAIN_NOTE = "기차 시간은 직통 열차 가운데 빠른 편의 값이고 역까지의 이동은 들어 있지 않습니다. 하루 운행 수는 4주 평균입니다.";
export const TIMETABLE_LINK_LABEL = "구글맵에서 실제 시간표 확인 ↗";

export function modeKo(m) { return MODE_KO[m] || m; }

/** 하루 운행 수의 화면 표기(E3 4절 5항, D-055). 값은 4주 평균이라 "약"을 붙인다. 10 이상은 정수, 1 미만은 "하루 1회 미만", 값이 없으면 빈 문자열 */
export function perDayKo(n) {
  if (!(n > 0)) return "";
  if (n < 1) return "하루 1회 미만";
  return `하루 약 ${n >= 10 ? Math.round(n) : Math.round(n * 10) / 10}회`;
}
