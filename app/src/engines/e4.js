// E4 일정 생성 엔진(docs/engines/E4-itinerary.md, 설계 동의 D-025, 체류·마감 규칙 D-024·D-084, 날 고르기와 저녁 범위 D-089, 이동일 D-096, 종류별 체류 시간 D-098, 요일별 영업시간 D-099). 순수 함수.
import { hav } from "../data/places.js";
import { openOn, fitWindow } from "./hours.js";

export const DWELL_MIN = { museum: 180, heritage: 135, religious: 70, square: 45, nature: 70, park: 90, beach: 180, market: 90, restaurant: 135, cafe: 70, activity: 180, lodging: 0 }; // 범주별 기본값(D-024). 종류를 가르지 못한 곳에 쓴다(D-098)
// 식사 슬롯(D-025 (b)). 저녁은 범위(from~until) 안에 통째로 들어가게 두고, 자리가 같으면 prefer에 가까운 시작을 고른다(D-089)
export const MEAL = { lunch: { min: 75, from: "12:30", to: "14:30" }, dinner: { min: 90, from: "18:00", until: "22:00", prefer: "19:30" } };
export const TRAVEL_SHARE_MAX = 0.4; // D-025 (d)
export const EDGE_BUFFER_MIN = { flight: 180, train: 60 }; // D-025 (c)
// 이동일의 수단별 여유(분. 추정, D-096. 4절 3항): 떠나는 곳에서 역·공항·항구까지 가는 시간과 도착한 뒤 시내로 들어오는 시간을 합친 값. 차량은 문에서 문까지라 0
export const MOVE_ALLOW_MIN = { train: 60, flight: 60, ferry: 60, car: 0 };

export const toMin = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };
export const toHHMM = (min) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(Math.round(min % 60)).padStart(2, "0")}`;

/**
 * 이동일의 이동 블록(4절 3항, D-096). leg: E3 도시 간 구간의 수단 하나({mode, min}. 보통 가장 빠른 수단).
 * 반환 {mode, min, allow}: 이동 시간과 수단별 여유(분). generate의 days[].move로 넘긴다. 시간을 읽지 못하면 null
 */
export function moveBlock(leg) {
  const min = leg ? Number(leg.min) : NaN;
  if (!Number.isFinite(min) || min <= 0) return null;
  return { mode: leg.mode, min: Math.round(min), allow: MOVE_ALLOW_MIN[leg.mode] ?? 0 };
}

// ── 장소 종류별 체류 시간(4절 1항 (다), D-098). 값은 모두 추정 ──
/** 종류별 체류 시간(분, 추정). 20: 스쳐 보는 곳, 30: 겉을 보는 곳, 45: 광장·거리·성당, 60: 수도원, 75: 대성당·유적·동굴, 90: 성·궁전·공원·경기장, 180: 박물관 */
export const STAY_KIND_MIN = {
  gate: 20, statue: 20, fountain: 20, bridge: 20, lighthouse: 20, station: 20, megalith: 20,
  building: 30, tower: 30, viewpoint: 30, theatre: 30, aqueduct: 30, walls: 30, port: 30, cemetery: 30,
  square: 45, street: 45, bullring: 45, church: 45, mosque: 45,
  monastery: 60,
  cathedral: 75, archaeology: 75, cave: 75,
  castle: 90, palace: 90, park: 90, stadium: 90,
  museum: 180,
};
/** Wikidata 영어 설명 머리말의 낱말 → 종류. 위에서부터 먼저 걸리는 것을 쓴다(구체적인 것이 앞). building은 이름보다 뒤에 본다 */
export const STAY_DESC = [
  ["bullring", /bullring|bullfighting/], ["lighthouse", /lighthouse/], ["station", /railway station|train station|metro station/],
  ["megalith", /dolmen|megalith|menhir|tholos|talayot|\btaula\b|naveta/], ["aqueduct", /aqueduct/], ["bridge", /bridge|viaduct/], ["fountain", /fountain/],
  ["gate", /city gate|triumphal arch|\bgate\b|\barch\b/], ["statue", /statue|sculpture|memorial|obelisk/],
  ["stadium", /stadium/], ["cathedral", /cathedral|basilica/],
  ["monastery", /monastery|convent|abbey|charterhouse|collegiate|priory/], ["mosque", /mosque|synagogue/], ["church", /church|chapel|hermitage|shrine|oratory|temple/],
  ["walls", /city walls?|town walls?|defensive walls?|\bwalls\b/], ["castle", /castle|fortress|fortification|citadel|alcazaba|\bfort\b|bastion/], ["palace", /palace|royal residence|alc[aá]zar/],
  ["museum", /museum|art gallery|art centre|art center/],
  ["archaeology", /archaeological|roman theatre|roman theater|amphitheat|ruins|ancient city|roman villa|necropolis|roman circus|roman forum|\bcastro\b|rock art/],
  ["cave", /\bcaves?\b/], ["viewpoint", /viewpoint|observation deck|lookout/], ["tower", /watchtower|\btower\b/], ["cemetery", /cemetery/], ["port", /\bport\b|harbou?r|marina/],
  ["square", /\bsquare\b|\bplaza\b/], ["street", /street|thoroughfare|avenue|promenade|boulevard|neighbou?rhood|\bquarter\b/],
  ["park", /\bpark\b|garden/], ["theatre", /theatre|theater|opera house|concert hall|auditorium/],
  ["building", /building|\bhouse\b|skyscraper|town hall|city hall|library|hotel|hospital|university|school|casino|\bbank\b|pavilion|residence|factory|\bmill\b/],
];
/** 이름(소문자)의 첫 낱말 → 종류. 카스티야어·카탈루냐어·갈리시아어·바스크어 꼴. 위에서부터 먼저 걸리는 것을 쓴다 */
export const STAY_NAME = [
  ["lighthouse", /^(faro|far)\b/], ["station", /^(estaci[óo]n?)\b/],
  ["megalith", /^(dolmen|paradolmen|menhir|tholos|taula|talaiot|naveta)\b/], ["aqueduct", /^(acueducto|aqüeducte|acueduto)/], ["bridge", /^(puente|pont|ponte|viaducto|zubi)\b/], ["fountain", /^(fuente|font|fonte)\b/],
  ["gate", /^(puerta|porta|portal|arco|arc|portalet)\b/], ["statue", /^(monumento|monument) (a|al|als|ao|aos)\b|^(estatua|estàtua|escultura)\b/],
  ["stadium", /^(estadio|estadi)\b/], ["cathedral", /bas[ií]lica/],
  ["monastery", /^(real )?(monasterio|monestir|mosteiro|convento|convent|cartuja|cartoixa|abad[ií]a|colegiata|col·legiata)\b/], ["mosque", /^(mezquita|sinagoga)\b/],
  ["church", /^(iglesia|església|igrexa|eliza|parroquia|capilla|capella|ermita|oratorio|santuario|santuari|templo|temple)\b/],
  ["walls", /^(muralla|murallas|muralles|murada|muros)\b/], ["castle", /^(castillo|castell|castelo|alcazaba|fortaleza|fuerte|fort|ciudadela|ciutadella|baluarte|bater[ií]a)\b/], ["palace", /^(real )?(palacio|palau|pazo|alc[aá]zar|reales alc[aá]zares)\b/],
  ["archaeology", /^(yacimiento|jaciment|ruinas|ruínas|teatro romano|teatre romà|anfiteatro|amfiteatre|necr[óo]polis|villa romana|vil·la romana|castro|foro|f[òo]rum|circo romano|ciudad romana|ciutat romana|poblat|poblado)\b/],
  ["cave", /^(cueva|cuevas|cova|coves)\b/], ["viewpoint", /^(mirador|miradoiro)\b/], ["tower", /^(torre|torres|torreón|dorre)\b/], ["cemetery", /^(cementerio|cementiri)\b/], ["port", /^(puerto|port)\b/],
  ["square", /^(plaza|plaça|praza|plazuela|plazoleta)\b/], ["street", /^(calle|carrer|rúa|paseo|passeig|avenida|avinguda|rambla|gran vía|barrio|barri)\b/],
  ["park", /^(parque|parc|jard[ií]n|jardines|jard[ií]|jardins|alameda)\b/], ["theatre", /^(gran )?(teatro|teatre|auditorio|auditori)\b/],
  ["building", /^(casa|ayuntamiento|ajuntament|concello|edificio|edifici|biblioteca|hotel|universidad|universitat|pabell[óo]n|lonja|llotja|hospital|colegio|escola|escuela|f[áa]brica|farinera|banco|casino|c[íi]rculo|ateneo|ateneu)\b/],
];
const STAY_BULL = /plaza de toros|plaça de toros|plaça de bous|praza de touros/, STAY_MUSEUM = /\b(museo|museu|museoa)\b/, STAY_CATHEDRAL = /catedral|katedrala|^(la )?seu\b/;
// 넓은 자연 구역과 놀이공원은 종류를 가르지 않는다(공원·정원 90분으로 잡히지 않게. 범주값을 쓴다)
const STAY_WILD = /national park|natural park|nature park|nature reserve|protected area|marine park|theme park|amusement park|water park|biosphere/, STAY_WILD_NAME = /^(parque|parc) (nacional|natural)\b|^(reserva|paraje|paratge|monumento) natural\b/;
// 설명 머리말이 자연 지형이면 이름 낱말로 종류를 잡지 않는다(산 이름 "Torre Cerredo"가 탑이 되지 않게). "hill fort"와 "island and hermitage"처럼 다른 것을 함께 적은 머리말은 지형으로 보지 않는다
const STAY_LAND = /^(?:[a-z-]+ ){0,2}(?:mountain|mountain pass|mountain range|peak|summit|volcano|massif|hill(?! ?fort)|lake|lagoon|reservoir|island|islet|river|waterfall|valley|cape|headland)s?$/;
const STAY_LOOKOUT = /^(mirador|miradoiro)\b/;
const STAY_CATS = ["heritage", "religious", "square", "park", "nature", "activity"], STAY_NOT_CATS = ["museum", "restaurant", "cafe", "lodging", "market", "beach"];
/** 설명 머리말: 첫 전치사나 쉼표 앞까지(소문자). "square in Madrid, Spain" → "square" */
export const descHead = (text) => String(text || "").toLowerCase().split(/\s(?:in|at|near|on|of|from|located|situated|designed|built|dedicated|over|across|between|along)\s|[,(;]/)[0].trim();
const kindCache = new WeakMap(); // 같은 장소 레코드를 여러 번 묻는다(결과는 레코드만으로 정해진다)
/**
 * 장소의 종류(4절 1항 (다), D-098). 이름과 Wikidata 영어 설명의 낱말로 가른다. 가르지 못하면 null.
 * p: {cat: [범주], n: {local, es, en}, desc: [{src: "wikidata", lang: "en", text}]}
 */
export function stayKind(p) {
  if (!p || typeof p !== "object") return null;
  if (kindCache.has(p)) return kindCache.get(p);
  const k = stayKindRaw(p); kindCache.set(p, k); return k;
}
function stayKindRaw(p) {
  const cat = Array.isArray(p.cat) ? p.cat : [];
  if (cat.some((c) => STAY_NOT_CATS.includes(c)) || !cat.some((c) => STAY_CATS.includes(c))) return null;
  const n = p.n || {}, names = [n.local, n.es, n.en].filter((x) => typeof x === "string" && x).map((x) => x.toLowerCase());
  const wd = (Array.isArray(p.desc) ? p.desc : []).find((d) => d && d.src === "wikidata" && d.lang === "en" && typeof d.text === "string");
  const head = descHead(wd ? wd.text : "");
  if (STAY_LAND.test(head)) return names.some((x) => STAY_LOOKOUT.test(x)) ? "viewpoint" : null; // 산·호수 등. 전망대 이름만 전망대로 둔다
  if (names.some((x) => STAY_BULL.test(x))) return "bullring";
  if (names.some((x) => STAY_MUSEUM.test(x))) return "museum";
  if (names.some((x) => STAY_CATHEDRAL.test(x))) return "cathedral";
  if (STAY_WILD.test(head) || names.some((x) => STAY_WILD_NAME.test(x))) return null;
  let byDesc = null;
  for (const [k, re] of STAY_DESC) if (re.test(head)) { byDesc = k; break; }
  if (byDesc && byDesc !== "building") return byDesc;
  for (const [k, re] of STAY_NAME) if (names.some((x) => re.test(x))) return k;
  return byDesc;
}

/** 체류 시간 기본값(4절 1항): 사용자가 정한 값 → 검수 표의 값(p.stay, E1 4절 19항) → 종류별 값 → 범주별 기본값의 최댓값 */
export function dwellOf(p, overrides = {}) {
  if (overrides[p.id] != null) return overrides[p.id];
  if (Number.isFinite(p.stay) && p.stay > 0) return p.stay;
  const k = stayKind(p);
  if (k) return STAY_KIND_MIN[k];
  return Math.max(...p.cat.map((c) => DWELL_MIN[c] ?? 60));
}

/** 식사 슬롯 길이(분). 식사 형태 가안: 가볍게 -15, 간식 포함 +30(16시 전후). 저녁 슬롯은 범위(from~until)와 선호 시작(prefer)을 갖는다(D-089) */
export function mealSlots(meals = []) {
  const light = meals.includes("light") ? -15 : 0;
  const slots = [{ kind: "lunch", min: MEAL.lunch.min + light, from: toMin(MEAL.lunch.from), to: toMin(MEAL.lunch.to) }, { kind: "dinner", min: MEAL.dinner.min + light, from: toMin(MEAL.dinner.from), until: toMin(MEAL.dinner.until), prefer: toMin(MEAL.dinner.prefer) }];
  if (meals.includes("snack")) slots.push({ kind: "snack", min: 30, from: toMin("15:30"), to: toMin("17:00") });
  return slots;
}

/** 결정적 k-means(씨앗 고정: 경도 순 초기 중심). 반환: 묶음별 인덱스 배열 */
export function clusterPlaces(places, k) {
  if (k <= 1 || places.length <= 1) return [places.map((_, i) => i)];
  k = Math.min(k, places.length);
  const sorted = [...places.keys()].sort((a, b) => places[a].lon - places[b].lon || places[a].lat - places[b].lat);
  let centers = Array.from({ length: k }, (_, c) => { const p = places[sorted[Math.floor(c * (sorted.length - 1) / (k - 1 || 1))]]; return [p.lat, p.lon]; });
  let assign = new Array(places.length).fill(0);
  for (let iter = 0; iter < 20; iter++) {
    const next = places.map((p) => { let bi = 0, bd = Infinity; centers.forEach(([la, lo], ci) => { const d = hav(p.lat, p.lon, la, lo); if (d < bd - 1e-9) { bd = d; bi = ci; } }); return bi; });
    if (next.every((v, i) => v === assign[i])) break;
    assign = next;
    centers = centers.map(([la, lo], ci) => { const m = places.filter((_, i) => assign[i] === ci); return m.length ? [m.reduce((s, p) => s + p.lat, 0) / m.length, m.reduce((s, p) => s + p.lon, 0) / m.length] : [la, lo]; });
  }
  const groups = Array.from({ length: k }, () => []);
  assign.forEach((c, i) => groups[c].push(i));
  return groups.filter((g) => g.length);
}

/**
 * 한 여행지의 장소를 그 여행지의 날짜들에 나눈다(배치 화면의 "자동 배정", 묶음 13).
 * 좌표로 묶고(clusterPlaces) 서쪽 묶음부터 날짜 순으로 놓는다(generate와 같은 규칙). 하루 capacity곳을 넘는 묶음은
 * 중심에서 먼 장소부터, 자리가 남은 가장 가까운 묶음으로 옮긴다. 어디에도 자리가 없으면 rest(미배치)로 돌려준다.
 * 쉬는 날의 묶음에 든 장소는 자리가 남은 가장 가까운 여는 날의 묶음으로 옮긴다(4절 6항, D-099. 옮길 곳이 없으면 그대로 둔다). shutOn(p, date): 그날이 쉬는 날인가.
 * 하루 안의 순서는 묶음 중심에서 가까운 곳부터 이어 가는 최근접 순서다.
 */
export function spreadOverDays(places, dates, capacity = 6, shutOn = shutDay) {
  if (!dates.length || !places.length) return { byDate: {}, rest: places.map((p) => p.id) };
  const cen = (g) => [g.reduce((s, p) => s + p.lat, 0) / g.length, g.reduce((s, p) => s + p.lon, 0) / g.length];
  const groups = clusterPlaces(places, dates.length).map((g) => g.map((i) => places[i]));
  groups.sort((a, b) => cen(a)[1] - cen(b)[1] || cen(a)[0] - cen(b)[0] || (a[0].id < b[0].id ? -1 : 1));
  while (groups.length < dates.length) groups.push([]);
  const rest = [];
  for (let guard = places.length * 2; guard > 0; guard--) {
    const gi = groups.findIndex((g) => g.length > capacity); if (gi < 0) break;
    const g = groups[gi]; const [la, lo] = cen(g);
    let fi = 0, fd = -1; g.forEach((p, i) => { const d = hav(p.lat, p.lon, la, lo); if (d > fd || (d === fd && p.id < g[fi].id)) { fd = d; fi = i; } });
    const [p] = g.splice(fi, 1);
    let ti = -1, td = Infinity;
    groups.forEach((h, i) => { if (i === gi || h.length >= capacity) return; const d = h.length ? hav(p.lat, p.lon, ...cen(h)) : 1e12; if (d < td) { td = d; ti = i; } });
    if (ti < 0) rest.push(p.id); else groups[ti].push(p);
  }
  groups.forEach((g, gi) => {
    for (const p of g.slice()) {
      if (!shutOn(p, dates[gi])) continue;
      let ti = -1, td = Infinity;
      groups.forEach((h, i) => { if (i === gi || h.length >= capacity || shutOn(p, dates[i])) return; const d = h.length ? hav(p.lat, p.lon, ...cen(h)) : 1e12; if (d < td) { td = d; ti = i; } });
      if (ti >= 0) { g.splice(g.indexOf(p), 1); groups[ti].push(p); }
    }
  });
  const byDate = {};
  groups.forEach((g, i) => {
    if (!g.length) return;
    const [la, lo] = cen(g);
    byDate[dates[i]] = orderRoute(g, { lat: la, lon: lo }, (a, b) => hav(a.lat, a.lon, b.lat, b.lon)).map((k) => g[k].id);
  });
  return { byDate, rest };
}

export const TWO_OPT_MAX_PASSES = 50; // 순서 다듬기(2-opt)의 반복 상한(T-052). 추정: 보통 10번 안에 멈춘다

/** 같은 구간의 이동 계산을 한 번만 하게 감싼다(T-052). 열쇠는 장소 id, 없으면 좌표 */
export function memoTravel(travel) {
  const cache = new Map(); const k = (x) => x.id ?? `${x.lat},${x.lon}`;
  return (a, b) => { const key = `${k(a)}>${k(b)}`; let v = cache.get(key); if (v === undefined) { v = travel(a, b); cache.set(key, v); } return v; };
}

/** 최근접 이웃 + 2-opt. start는 {lat, lon}. travel(a,b)는 분. 같은 구간은 한 번만 계산하고 2-opt는 TWO_OPT_MAX_PASSES번까지 돈다 */
export function orderRoute(places, start, travel) {
  if (places.length <= 1) return [...places.keys()];
  const n = places.length; const seen = new Map(); // 구간(출발 -1 = start, 도착) → 분
  const tv = (i, j) => { const key = (i + 1) * (n + 1) + j; let v = seen.get(key); if (v === undefined) { v = travel(i < 0 ? start : places[i], places[j]); seen.set(key, v); } return v; };
  let order = []; const left = new Set(places.keys()); let cur = start;
  while (left.size) { let bi = null, bd = Infinity; for (const i of left) { const d = hav(cur.lat, cur.lon, places[i].lat, places[i].lon); if (d < bd) { bd = d; bi = i; } } order.push(bi); left.delete(bi); cur = places[bi]; }
  const cost = (o) => o.reduce((s, i, k) => s + tv(k === 0 ? -1 : o[k - 1], i), 0);
  let improved = true, c0 = cost(order);
  for (let pass = 0; improved && pass < TWO_OPT_MAX_PASSES; pass++) { improved = false; for (let i = 0; i < order.length - 1; i++) for (let j = i + 1; j < order.length; j++) { const o2 = order.slice(0, i).concat(order.slice(i, j + 1).reverse(), order.slice(j + 1)); const c2 = cost(o2); if (c2 < c0 - 0.5) { order = o2; c0 = c2; improved = true; } } }
  return order;
}

/** 그날이 그 장소의 쉬는 날인가(영업시간 참고값, 4절 6항·D-099). 참고값이 없거나 읽지 못하면 false */
export function shutDay(p, date) { const h = openOn(p, date); return !!(h && h.closed); }
/** 그날의 영업시간(hours.js hoursOn의 결과, 또는 {open, close} 한 쌍)을 하루 배치가 쓰는 꼴로: {closed: true} | {windows} | null(모른다) */
const dayHours = (h) => (!h || h.unknown ? null : h.closed ? { closed: true } : Array.isArray(h.windows) ? (h.windows.length ? { windows: h.windows } : null) : h.open != null && h.close != null ? { windows: [[h.open, h.close]] } : null);

/**
 * 하루 일정 배치(E4 4절 2·6·7항). 마감은 장소의 끝 시각(시작 + 체류) 기준, 예약 시각을 정한 장소만 시작 시각 기준(D-084, D-024 (2) 개정).
 * 저녁(D-089): 저녁 범위 안에 저녁 칸을 하나 두고 장소는 그 시간을 뺀 나머지에 넣는다. 저녁을 둘 자리(순서의 각 장소 앞, 마지막 장소 뒤)를
 * 모두 배치해 보고 4절 6항의 기준으로 하나를 고른다. 점심·간식은 전처럼 다음 장소 앞에서 슬롯 시각이 지났을 때 넣는다.
 * 영업시간(D-099): 그날(date)의 시간대 가운데 머무는 시간이 온전히 드는 가장 이른 시간대에 넣는다(hours.js fitWindow). 쉬는 날이면 keep인 장소(사용자가 그날에 둔 곳)는 두고
 * closed_day를 붙이고, 나머지는 그날에 들지 못한 장소로 돌려준다. date가 없으면 요일을 가리지 않고 글의 첫 시간대를 쓴다.
 * @param {object} opt {start, end(HHMM), date?("YYYY-MM-DD"), places:[{p, dwell, fixedAt?, keep?}], origin:{lat,lon,name}, travel(a,b)→{min, mode...}, meals:[], hoursOf?(p)→그날의 영업시간, order?:[places의 인덱스]}
 * 반환 {items:[...], overflow:[placeIds], summary}. items[].flag: null | "no_hours" | "closed_or_short" | "closed_day"
 */
export function placeDay({ start, end, date = null, places, origin, travel, meals = [], hoursOf = (p) => openOn(p, date), order }) {
  const s0 = toMin(start), e0 = toMin(end);
  const slots = mealSlots(meals); const din = slots.find((sl) => sl.kind === "dinner"); const others = slots.filter((sl) => sl.kind !== "dinner");
  // 저녁 칸은 dFrom 이후에 시작하고 dLast까지는 시작해야 저녁 범위와 하루 마감 안에 끝난다. 그럴 수 없는 날(일찍 끝나는 날)은 저녁 칸을 두지 않는다
  const dFrom = din ? Math.max(din.from, s0) : 0, dLast = din ? Math.min(din.until, e0) - din.min : -1;
  const dinnerDay = !!din && dLast >= dFrom;
  const seq = order || orderRoute(places.map((x) => x.p), origin, (a, b) => travel(a, b).min);
  /** 저녁 칸을 seq의 k번째 장소 앞에 두고(k = seq.length면 마지막 장소 뒤, k = -1이면 저녁 칸 없이) 하루를 배치해 본다 */
  const sim = (k) => {
    const used = new Set(); const items = []; const overflow = [];
    let t = s0, cur = origin, travelTotal = 0, walkM = 0, idle = 0, closed = 0, fixedOut = 0, fixedLate = 0, placed = 0, both = 0, dStart = null, dBlock = false;
    const putDinner = () => { if (!dinnerDay || used.has("dinner")) return; const ds = Math.max(t, dFrom); if (ds > dLast) return; idle += ds - t; items.push({ kind: "meal", meal: "dinner", start: ds, end: ds + din.min }); t = ds + din.min; used.add("dinner"); dStart = ds; dBlock = true; };
    seq.forEach((idx, i) => {
      const { p, dwell, fixedAt, keep } = places[idx]; const eats = p.cat.includes("restaurant");
      if (i === k) putDinner();
      const hrs = dayHours(hoursOf(p));
      if (hrs && hrs.closed && !keep) { overflow.push(p.id); return; } // 쉬는 날: 사용자가 그날에 둔 곳이 아니면 그날에 넣지 않는다(D-099)
      // 점심·간식 슬롯: 다음 항목 전에 슬롯 시각이 지나면 삽입
      for (const sl of others) { if (!used.has(sl.kind) && t >= sl.from && t <= sl.to + 60 && t + sl.min <= e0 && !eats) { items.push({ kind: "meal", meal: sl.kind, start: t, end: t + sl.min }); t += sl.min; used.add(sl.kind); } }
      const tr = travel(cur, p);
      let st = t + tr.min; const arrive = st;
      if (fixedAt != null) st = Math.max(st, fixedAt);
      let flag = null;
      if (!hrs) flag = "no_hours"; else if (hrs.closed) flag = "closed_day"; else { const f = fitWindow(hrs.windows, st, dwell); st = f.start; if (!f.fits) flag = "closed_or_short"; }
      if ((fixedAt != null ? st : st + dwell) > e0) { overflow.push(p.id); if (fixedAt != null) fixedOut++; return; } // 마감은 끝 시각 기준(고정 항목은 시작 시각 기준, D-084)
      if (eats) {
        for (const sl of others) if (!used.has(sl.kind) && st >= sl.from - 30 && st <= sl.to + 60) used.add(sl.kind);
        if (dinnerDay && st >= dFrom - 30 && st <= dLast + 60) { if (dBlock) both = 1; else if (!used.has("dinner")) { used.add("dinner"); dStart = st; } } // 저녁 시간대의 식당 장소가 저녁이다
      }
      idle += st - arrive; if (flag === "closed_or_short") closed++;
      if (fixedAt != null && arrive > fixedAt) fixedLate += arrive - fixedAt; // 예약 시각보다 늦게 시작하는 시간
      items.push({ kind: "place", id: p.id, start: st, end: st + dwell, dwell, travel: tr, flag, fixed: fixedAt != null });
      travelTotal += tr.min; walkM += tr.mode === "walk" ? (tr.m || 0) : 0; t = st + dwell; cur = p; placed++;
    });
    if (k === seq.length && placed) putDinner();
    // 고르는 기준(4절 6항, 작을수록 좋다): 예약 시각 장소가 빠지지 않는다 → 예약 시각에 늦지 않는다 → 장소가 하나라도 놓인다 → 저녁이 있다 → 저녁 칸과 저녁 시간대 식당이 함께 있지 않다
    // → 들지 못한 장소가 적다 → 영업 마감을 넘기는 장소가 적다 → 빈 시간이 적다 → 저녁 시작이 선호 시각에 가깝다 → 앞자리
    const key = [fixedOut, fixedLate, placed ? 0 : 1, dinnerDay && !used.has("dinner") ? 1 : 0, both, overflow.length, closed, idle, dStart == null ? 0 : Math.abs(dStart - din.prefer), k < 0 ? seq.length + 1 : k];
    return { items, overflow, t, travelTotal, walkM, placed, key };
  };
  let best = sim(-1);
  if (dinnerDay) for (let k = 0; k <= seq.length; k++) { const r = sim(k); for (let i = 0; i < r.key.length; i++) { if (r.key[i] !== best.key[i]) { if (r.key[i] < best.key[i]) best = r; break; } } }
  let { items, t } = best; const { overflow, travelTotal, walkM, placed } = best;
  if (!placed && items.some((i) => i.meal === "dinner")) { items = items.filter((i) => i.meal !== "dinner"); t = items.length ? items[items.length - 1].end : s0; } // 장소가 없는 날에는 저녁 칸을 두지 않는다
  // 안전장치(T-081, E4 4절 9항): 고정된 순서(order)에 들지 않은 장소는 버리지 않고 초과분으로 돌린다
  if (order) { const inOrder = new Set(order); places.forEach((x, i) => { if (!inOrder.has(i)) overflow.push(x.p.id); }); }
  const dayLen = Math.max(1, e0 - s0);
  return { items, overflow, summary: { places: placed, travelMin: travelTotal, walkM, start: s0, end: t, travelShare: Math.round(travelTotal / dayLen * 100) / 100, warn: travelTotal / dayLen > TRAVEL_SHARE_MAX } };
}

/**
 * 전체 일정 생성(E4 4절). days: [{date, cityId, origin, edge?, arriveAt?, departAt?, departMode?, lockedOrder?:[id...], move?:{mode, min, allow}}]
 * move가 있는 날(이동일, 4절 3항·D-096)은 그날의 시작 시각에 떠나 이동 블록(min + allow분)이 끝난 뒤에 일정을 시작한다. 시작이 마감보다 늦으면 그날에는 장소를 넣지 않는다.
 * assigned: 날짜별로 사용자가 배치한 장소 id 목록(그 날에 둔다). 나머지 도시 장소(자동 배정 장소)는 좌표로 묶어 날짜에 나눈 뒤 하루 배치를 해 보며 날을 고른다(4절 4·8항, D-089):
 * 넘치는 날의 장소를 가까운 날로 옮기고 → 점수가 낮은 것부터 빼고 → 뺀 곳을 점수가 높은 것부터 다시 넣고 → 빠진 곳보다 점수가 낮은 곳과 맞바꾼다.
 * scoreOf(p): E2 인기 점수(없으면 모두 0, 동률은 ID 순).
 * lockedOrder가 있는 날(순서가 고정된 날, "이 날 다시 만들기"의 다른 날)에는 장소를 나눠 넣지도 옮겨 넣지도 않는다.
 * 그 도시에 순서가 고정되지 않은 날(열린 날)이 없으면 나머지 장소는 초과분이 된다(4절 9항, T-081).
 * 쉬는 날(4절 6항, D-099): 자동 배정 장소가 놓인 날에 쉬면 그 장소가 쉬지 않는 가장 가까운 열린 날로 먼저 옮긴다. 여는 날이 없으면 초과분("쉬는 날")이 되고, 예약 시각을 정한 곳만 그 날에 둔다.
 * 사용자가 그날에 둔 장소는 쉬는 날이어도 그대로 둔다(항목의 flag가 closed_day).
 * 반환 {days:[{date, cityId, origin, items, overflow:[그날에 두려다 다른 날이나 초과분으로 간 장소 id], summary, move?:{start, end(분), mode, min, allow}}], overflow:[{id, reason}]}
 */
export function generate({ days, placesByCity, assigned = {}, dwellOverrides = {}, fixed = {}, travelFor, meals, dayStart, dayEnd, scoreOf = () => 0 }) {
  const memo = {}; const tf = (cid) => (memo[cid] ||= memoTravel(travelFor(cid))); // 날 고르기가 같은 날을 여러 번 다시 배치하며 같은 구간을 다시 묻는다(T-052)
  const all = placesByCity.__all;
  const byCityDays = {}; days.forEach((d, i) => { (byCityDays[d.cityId] ||= []).push(i); });
  const planned = new Set(Object.values(assigned).flat());
  const dwell = (p) => dwellOf(p, dwellOverrides);
  const scores = new Map(); const score = (p) => { let v = scores.get(p.id); if (v === undefined) { v = Number(scoreOf(p)); if (!Number.isFinite(v)) v = 0; scores.set(p.id, v); } return v; };
  const rank = (a, b) => score(b) - score(a) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0); // 점수가 높은 것 먼저, 같으면 ID 순(4절 10항)
  const win = days.map((d) => { // 그날의 시작·마감
    let start = dayStart, end = dayEnd, move = null;
    if (d.edge === "arrive" && d.arriveAt) start = toHHMM(Math.max(toMin(dayStart), toMin(d.arriveAt)));
    if (d.edge === "depart" && d.departAt) end = toHHMM(Math.max(toMin(dayStart), toMin(d.departAt) - (EDGE_BUFFER_MIN[d.departMode] ?? 60)));
    // 이동일(4절 3항, D-096): 그날의 시작 시각에 떠나 이동 블록이 끝난 뒤에 시작한다. 시작이 마감보다 늦으면 마감에 맞춰 그날을 비운다
    const mm = d.move ? Math.round(Number(d.move.min)) : NaN;
    if (Number.isFinite(mm) && mm > 0) {
      const al = Number(d.move.allow) > 0 ? Math.round(Number(d.move.allow)) : 0, s0 = toMin(start), e0 = toMin(end);
      move = { start: s0, end: s0 + mm + al, mode: d.move.mode, min: mm, allow: al };
      if (e0 >= s0) start = move.end >= e0 ? end : toHHMM(move.end);
    }
    return { start, end, len: toMin(end) - toMin(start), move };
  });
  const pinned = days.map((d) => (assigned[d.date] || []).map((id) => all.get(id)).filter(Boolean)); // 사용자가 그날에 둔 장소(순서가 고정된 날은 그 순서의 장소)
  const auto = days.map(() => []); // 자동 배정 장소
  const listOf = (di) => pinned[di].concat(auto[di]);
  const forced = new Set(); // 쉬는 날이어도 그 날에 두는 자동 배정 장소(예약 시각을 정했고 여는 날이 없다)
  const run = (di, list) => { const d = days[di]; const pin = new Set(pinned[di].map((p) => p.id)); return placeDay({ start: win[di].start, end: win[di].end, date: d.date, places: list.map((p) => ({ p, dwell: dwell(p), fixedAt: fixed[p.id] ? toMin(fixed[p.id]) : null, keep: pin.has(p.id) || forced.has(p.id) })), origin: d.origin, travel: tf(d.cityId), meals, order: d.lockedOrder ? d.lockedOrder.map((id) => list.findIndex((p) => p.id === id)).filter((i) => i >= 0) : undefined }); };
  const res = new Array(days.length); const first = new Array(days.length); const overflow = [];
  const room = (di) => win[di].len - res[di].items.reduce((sum, it) => sum + (it.end - it.start), 0); // 남은 시간(식사 슬롯 포함 항목 길이를 뺀 값)
  const center = (di) => { const l = listOf(di); return l.length ? [l.reduce((sum, q) => sum + q.lat, 0) / l.length, l.reduce((sum, q) => sum + q.lon, 0) / l.length] : [days[di].origin.lat, days[di].origin.lon]; };
  for (const [cityId, idxs] of Object.entries(byCityDays)) {
    const free = (placesByCity[cityId] || []).filter((p) => !planned.has(p.id));
    const open = idxs.filter((i) => !days[i].lockedOrder); // 열린 날(순서가 고정되지 않은 날, T-081). 전체 다시 만들기에서는 idxs와 같다
    let pool = []; // 날에서 뺀 장소
    if (!open.length) pool.push(...free);
    else {
      // (가) 초기 묶음: 묶음 중심 경도 순 ↔ 날짜 순(결정적)
      const groups = clusterPlaces(free, open.length);
      groups.sort((a, b) => (a.reduce((sum, i) => sum + free[i].lon, 0) / a.length) - (b.reduce((sum, i) => sum + free[i].lon, 0) / b.length));
      groups.forEach((g, gi) => { auto[open[gi % open.length]].push(...g.map((i) => free[i])); });
      // 쉬는 날(4절 6항, D-099): 놓인 날에 쉬는 자동 배정 장소를, 그 장소가 쉬지 않는 가장 가까운 열린 날로 옮긴다. 여는 날이 없으면 뺀다(예약 시각을 정한 곳은 둔다)
      for (const di of open) for (const p of auto[di].slice()) {
        if (!shutDay(p, days[di].date)) continue;
        const c = open.filter((to) => to !== di && !shutDay(p, days[to].date)).map((to) => ({ to, d: hav(p.lat, p.lon, ...center(to)) })).sort((a, b) => a.d - b.d || a.to - b.to);
        if (!c.length && fixed[p.id]) { forced.add(p.id); continue; }
        auto[di] = auto[di].filter((q) => q !== p);
        if (c.length) auto[c[0].to].push(p); else pool.push(p);
      }
    }
    for (const di of idxs) { first[di] = listOf(di).map((p) => p.id); res[di] = run(di, listOf(di)); }
    // (나) 넘치는 날의 자동 배정 장소를, 받아도 넘치지 않는 가장 가까운 열린 날로 옮긴다
    const stuck = new Set();
    for (let guard = free.length * open.length + 1; guard > 0; guard--) {
      const from = open.find((di) => res[di].overflow.length && auto[di].length && !stuck.has(di)); if (from == null) break;
      const cands = [];
      for (const p of auto[from]) { if (fixed[p.id]) continue; for (const to of open) { if (to === from || room(to) < dwell(p)) continue; cands.push({ p, to, d: hav(p.lat, p.lon, ...center(to)) }); } }
      cands.sort((a, b) => a.d - b.d || a.to - b.to || rank(a.p, b.p));
      let moved = false;
      for (const { p, to } of cands) { const r = run(to, listOf(to).concat([p])); if (!r.overflow.length) { auto[to].push(p); res[to] = r; auto[from] = auto[from].filter((q) => q !== p); res[from] = run(from, listOf(from)); moved = true; break; } }
      if (!moved) stuck.add(from);
    }
    // (다) 그래도 넘치는 날은 자동 배정 장소를 점수가 낮은 것부터 뺀다(예약 시각을 정한 곳은 나중에). 자동 배정 장소가 없으면 그날 들지 못한 장소를 뺀다(8항)
    for (const di of idxs) {
      // 지름길: 예약 시각이 없는 장소의 체류 시간 합이 그날 길이보다 길면 배치해 보지 않아도 넘친다. 아래 되풀이와 같은 순서로 빼되 배치만 건너뛴다(장소가 아주 많을 때의 시간, T-052)
      if (res[di].overflow.length) { const need = () => listOf(di).reduce((sum, p) => sum + (fixed[p.id] ? 0 : dwell(p)), 0); let cut = false;
        for (let plain = auto[di].filter((p) => !fixed[p.id]).sort(rank); plain.length && need() > win[di].len;) { const v = plain.pop(); auto[di] = auto[di].filter((p) => p !== v); pool.push(v); cut = true; }
        if (cut) res[di] = run(di, listOf(di)); }
      while (res[di].overflow.length && auto[di].length) { const plain = auto[di].filter((p) => !fixed[p.id]); const c = (plain.length ? plain : auto[di]).slice().sort(rank); const v = c[c.length - 1]; auto[di] = auto[di].filter((p) => p !== v); pool.push(v); res[di] = run(di, listOf(di)); }
      while (res[di].overflow.length) { const out = new Set(res[di].overflow); pool.push(...pinned[di].filter((p) => out.has(p.id))); pinned[di] = pinned[di].filter((p) => !out.has(p.id)); res[di] = run(di, listOf(di)); }
    }
    // (라) 뺀 장소를 점수가 높은 것부터, 가까운 열린 날부터 넣어 본다(그날이 넘치지 않을 때만). 더 들어가는 곳이 없을 때까지
    const tryFill = (p) => {
      const c = open.map((di) => ({ di, d: hav(p.lat, p.lon, ...center(di)) })).sort((a, b) => a.d - b.d || a.di - b.di);
      for (const { di } of c) { const r = run(di, listOf(di).concat([p])); if (!r.overflow.length) { auto[di].push(p); res[di] = r; return true; } }
      return false;
    };
    const fillAll = (list) => { let rest = [...new Set(list)].sort(rank); for (let again = true; again;) { again = false; const next = []; for (const p of rest) { if (tryFill(p)) again = true; else next.push(p); } rest = next; } return rest; };
    let rest = fillAll(pool);
    // (마) 빠진 곳보다 점수가 낮은 자동 배정 장소가 일정에 있으면 맞바꿔 본다(빠진 곳은 점수가 높은 것부터, 일정의 곳은 점수가 낮은 것부터)
    for (let guard = (free.length + 1) * (free.length + 1), swapped = true; swapped && rest.length && guard > 0; guard--) {
      swapped = false;
      for (const p of rest) {
        const lower = open.flatMap((di) => auto[di].filter((q) => !fixed[q.id] && score(q) < score(p)).map((q) => ({ q, di }))).sort((a, b) => rank(b.q, a.q));
        for (const { q, di } of lower) { const r = run(di, listOf(di).filter((x) => x !== q).concat([p])); if (!r.overflow.length) { auto[di] = auto[di].filter((x) => x !== q).concat([p]); res[di] = r; rest = rest.filter((x) => x !== p).concat([q]); swapped = true; break; } }
        if (swapped) break;
      }
      if (swapped) rest = fillAll(rest);
    }
    const shutAll = (p) => open.length > 0 && open.every((di) => shutDay(p, days[di].date)); // 그 여행지의 열린 날 모두가 쉬는 날이다
    overflow.push(...rest.sort(rank).map((p) => ({ id: p.id, reason: shutAll(p) ? "쉬는 날" : "시간 부족" })));
  }
  const out = days.map((d, di) => { const now = new Set(listOf(di).map((p) => p.id)); return { date: d.date, cityId: d.cityId, origin: d.origin, ...res[di], overflow: first[di].filter((id) => !now.has(id)), ...(win[di].move ? { move: win[di].move } : {}) }; });
  return { days: out, overflow };
}

const KEEP_TRIES = 64; // 머무는 시간을 늘려 넘친 날에서 뺄 곳의 조합을 살피는 상한(E4 4절 9항, D-095). 자동 배정된 다른 곳이 6곳 이하면 모든 조합이 63개 이하다

/**
 * 수정 뒤 걸린 날만 다시 계산한다(E4 4절 9항 "수정 뒤 다시 계산의 세부 규칙", D-094). 지난 일정(prev)의 다른 날은 항목과 시각을 그대로 둔다.
 * edit: {kind: "remove"|"dwell"|"fixed", id} | {kind: "move", id, date}. 수정을 반영한 뒤의 계획 값을 넘긴다.
 *  - prev: 지난 일정 {days, overflow}. days: 지금의 날 목록(generate의 days와 같은 꼴. 걸린 날의 도시·출발지·시작과 마감, 이동일의 이동 블록(move)을 여기서 읽는다)
 *  - selection: 고른 장소 id. assigned: 사용자가 날짜를 정한 장소 {날짜: [id]}(잠근 장소는 있던 날에 더해서 넘긴다). getPlace(id), destOf(p) → 여행지 id
 *  - dwellOverrides, fixed, travelFor, meals, dayStart, dayEnd, scoreOf: generate와 같다
 * 걸린 날: 빼기·머무는 시간·예약 시각은 그 장소가 있던 날, 옮기기는 받는 날과 보내는 날. 그 장소가 날짜에 없었으면(초과분, 새로 담은 곳) 옮기기의 받는 날 말고는 걸린 날이 없다.
 * 반환 {itinerary, changed: [다시 계산한 날짜], entered: [{id, date}], moved: [{id, from, to}], lost: [id], landed}
 *  - entered: 지난 초과분에서 날짜에 든 곳, moved: 다른 날로 옮겨진 곳, lost: 날짜에 있다가 초과분으로 간 곳. 셋 다 수정한 곳 자신은 뺀다
 *  - landed: 옮기기에서는 옮긴 곳이 받는 날에 들었는가. 머무는 시간·예약 시각에서는 바꾼 곳이 그 날에 남았는가(들지 못해 초과분으로 가면 false). 빼기와 날짜에 없던 곳은 null
 * 머무는 시간은 그 날의 순서를 지킨다. 늘려서 넘치면 바꾼 곳을 두고 자동 배정된 다른 곳을 가장 적게, 점수가 낮은 것부터 뺀다(D-095, 아래 keepOrder)
 */
export function regenerateEdit(edit, { prev, days, selection, assigned = {}, getPlace, destOf = (p) => p.city, dwellOverrides = {}, fixed = {}, travelFor, meals, dayStart, dayEnd, scoreOf = () => 0 }) {
  const x = edit.id, sel = new Set(selection);
  const idsOf = (d) => ((d && d.items) || []).filter((it) => it.kind === "place").map((it) => it.id);
  const prevDay = (date) => prev.days.find((d) => d.date === date) || null;
  const src = prev.days.find((d) => idsOf(d).includes(x)) || null, s = src ? src.date : null;
  const members = (date) => idsOf(prevDay(date)).filter((id) => id !== x && sel.has(id)); // 그 날에 있던 곳 가운데 수정한 곳을 빼고 지금도 고른 곳
  const cityOf = (date) => (days.find((d) => d.date === date) || {}).cityId;
  const prevOver = (prev.overflow || []).map((o) => o.id);
  const candOf = (ids, cityId) => [...new Set(ids)].filter((id) => { const p = getPlace(id); return !!p && id !== x && sel.has(id) && (destOf(p) || p.city) === cityId; });
  /** 하루만 배치한다. ids: 그날의 후보, pins: 그날에 지키는 곳(자동 배정 장소가 먼저 자리를 비킨다), order: 순서까지 고정 */
  const runDay = (date, ids, { pins = [], order = null } = {}) => {
    const d0 = days.find((d) => d.date === date); if (!d0) throw new Error(`날짜를 찾지 못했습니다: ${date}`);
    const places = ids.map((id) => getPlace(id)); if (places.some((p) => !p)) throw new Error("장소 정보를 읽지 못했습니다");
    const day = { ...d0 }; delete day.lockedOrder; if (order) day.lockedOrder = order;
    const r = generate({ days: [day], placesByCity: { __all: new Map(places.map((p) => [p.id, p])), [d0.cityId]: places }, assigned: { [date]: order || pins }, dwellOverrides, fixed, travelFor, meals, dayStart, dayEnd, scoreOf });
    return { day: r.days[0], kept: idsOf(r.days[0]) };
  };
  /** 빈 시간이 생긴 날: 남은 곳(keep)은 지키고 후보(cands)를 점수가 높은 것부터 넣어 본다. 들어온 곳이 없거나 남은 곳이 빠지면 남은 곳의 순서를 그대로 둔 결과를 쓴다 */
  const refill = (date, keep, cands) => {
    const base = runDay(date, keep, { order: keep }); if (!cands.length) return base;
    const r = runDay(date, keep.concat(cands), { pins: keep });
    return r.kept.length > keep.length && keep.every((id) => r.kept.includes(id)) ? r : base;
  };
  /**
   * 순서를 지킨 채 하루를 다시 놓는다(머무는 시간, D-095). 모두 들면 그대로 쓴다. 넘치면 바꾼 곳(x)과 사용자가 그 날에 둔 곳(assigned)은 두고,
   * 자동 배정된 다른 곳에서 뺄 조합을 수가 적은 것부터, 같으면 점수의 합이 낮은 것부터(같으면 ID 순) 살펴 남은 곳이 모두 드는 첫 조합을 뺀다.
   * 어떤 조합으로도 모두 들지 못하거나 살핀 조합이 KEEP_TRIES개를 넘으면 순서대로 놓고 들지 못한 곳이 빠진 결과(base)를 쓴다(바꾼 곳 자신이 빠질 수 있다)
   */
  const keepOrder = (date, order) => {
    const base = runDay(date, order, { order }); if (base.kept.length === order.length) return base;
    const held = new Set(assigned[date] || []), free = order.filter((id) => id !== x && !held.has(id));
    const score = (id) => { const v = Number(scoreOf(getPlace(id))); return Number.isFinite(v) ? v : 0; };
    let tries = 0;
    for (let k = 1; k <= free.length; k++) {
      const combos = []; const pick = (from, acc) => { if (acc.length === k) { combos.push(acc); return; } for (let i = from; i <= free.length - (k - acc.length); i++) pick(i + 1, acc.concat([free[i]])); }; pick(0, []);
      const rows = combos.map((ids) => ({ ids, sum: ids.reduce((t, id) => t + score(id), 0), key: [...ids].sort().join("|") })).sort((a, b) => a.sum - b.sum || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
      for (const { ids } of rows) {
        if (++tries > KEEP_TRIES) return base;
        const rest = order.filter((id) => !ids.includes(id)), r = runDay(date, rest, { order: rest });
        if (r.kept.length === rest.length) return r;
      }
    }
    return base;
  };
  const replaced = new Map(); let landed = null;
  if (edit.kind === "remove") { if (s) replaced.set(s, refill(s, members(s), candOf(prevOver, cityOf(s))).day); }
  else if (edit.kind === "dwell") { if (s) replaced.set(s, keepOrder(s, idsOf(src).filter((id) => sel.has(id))).day); }
  else if (edit.kind === "fixed") { if (s) { const mem = idsOf(src).filter((id) => sel.has(id)); replaced.set(s, runDay(s, mem, { pins: (assigned[s] || []).filter((id) => mem.includes(id)) }).day); } }
  else if (edit.kind === "move") {
    const t = edit.date;
    if (t && t === s) landed = true;
    else if (t) {
      const mem = members(t); const rt = runDay(t, mem.concat([x]), { pins: [...new Set((assigned[t] || []).filter((id) => mem.includes(id)).concat([x]))] });
      replaced.set(t, rt.day); landed = rt.kept.includes(x);
      if (s) replaced.set(s, refill(s, members(s), candOf(mem.filter((id) => !rt.kept.includes(id)).concat(prevOver), cityOf(s))).day); // 받는 날에서 밀려난 곳을 보내는 날의 빈 시간에 넣어 본다
    }
  } else throw new Error(`모르는 수정 종류: ${edit.kind}`);
  const newDays = prev.days.map((d) => { const nd = replaced.get(d.date); return nd ? { ...nd, ...(d.intercity ? { intercity: d.intercity } : {}) } : d; });
  const now = new Map(), was = new Map();
  for (const d of newDays) for (const id of idsOf(d)) now.set(id, d.date);
  for (const d of prev.days) for (const id of idsOf(d)) was.set(id, d.date);
  if ((edit.kind === "dwell" || edit.kind === "fixed") && s) landed = now.has(x); // 바꾼 곳 자신이 그 날에 들지 못하면 false(초과분으로 간다)
  // 초과분: 지난 초과분에 걸린 날에서 빠진 곳을 더하고 날짜에 든 곳과 뺀 곳을 지운다. 순서는 8항(도시가 일정에 나오는 순, 도시 안에서는 점수가 높은 순, 같으면 ID 순)
  const dropped = [...was.keys()].filter((id) => !now.has(id) && sel.has(id));
  const over = [...new Set(prevOver.concat(dropped, edit.kind === "move" && landed === false ? [x] : []))].filter((id) => !now.has(id) && !(edit.kind === "remove" && id === x));
  const cityIdx = new Map(); newDays.forEach((d) => { if (!cityIdx.has(d.cityId)) cityIdx.set(d.cityId, cityIdx.size); });
  const keys = new Map(over.map((id) => { const p = getPlace(id); const c = p ? cityIdx.get(destOf(p) || p.city) : undefined; let v = p ? Number(scoreOf(p)) : 0; if (!Number.isFinite(v)) v = 0; return [id, { c: c === undefined ? cityIdx.size : c, v }]; }));
  over.sort((a, b) => keys.get(a).c - keys.get(b).c || keys.get(b).v - keys.get(a).v || (a < b ? -1 : a > b ? 1 : 0));
  const reason = new Map((prev.overflow || []).map((o) => [o.id, o.reason]));
  return {
    itinerary: { ...prev, days: newDays, overflow: over.map((id) => ({ id, reason: reason.get(id) || "시간 부족" })) },
    changed: [...replaced.keys()],
    entered: [...now].filter(([id]) => id !== x && !was.has(id)).map(([id, date]) => ({ id, date })),
    moved: [...now].filter(([id, date]) => id !== x && was.has(id) && was.get(id) !== date).map(([id, date]) => ({ id, from: was.get(id), to: date })),
    lost: dropped.filter((id) => id !== x),
    landed,
  };
}
