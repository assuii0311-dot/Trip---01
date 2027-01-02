// E4 일정 생성 엔진(docs/engines/E4-itinerary.md, 설계 동의 D-025, 체류·마감 규칙 D-024·D-084, 날 고르기와 저녁 범위 D-089, 이동일 D-096, 종류별 체류 시간 D-098, 요일별 영업시간 D-099). 순수 함수.
import { hav } from "../data/places.js";
import { openOn, fitWindow } from "./hours.js";
import { sunTimes } from "./sun.js";

export const DWELL_MIN = { museum: 180, heritage: 135, religious: 70, square: 45, nature: 70, park: 90, beach: 180, market: 90, restaurant: 135, cafe: 70, activity: 180, lodging: 0 }; // 범주별 기본값(D-024). 종류를 가르지 못한 곳에 쓴다(D-098)
// 식사 슬롯(D-025 (b)). 저녁은 범위(from~until) 안에 통째로 들어가게 두고, 자리가 같으면 prefer에 가까운 시작을 고른다(D-089).
// 시각은 스페인의 끼니 시간에 맞춘다(D-143, 추정): 점심은 13:00~15:00에 시작하고 저녁은 20:00~22:00이다. 하루 마감이 일러 저녁이 그 범위에 들지 못하는 날은 DINNER_EARLY까지 당긴다(dinnerFrom).
// 20:00 이후로는 저녁이 들 자리가 없는 날(예약 시각에 막힌 날)에도 DINNER_EARLY부터 둘 수 있다(placeDay의 이른 저녁)
export const MEAL = { lunch: { min: 75, from: "13:00", to: "15:00" }, dinner: { min: 90, from: "20:00", until: "22:00", prefer: "20:00" } };
export const DINNER_EARLY = 1080; // 저녁을 당길 수 있는 가장 이른 시작(분, 18:00. D-089가 정한 범위의 시작)
/** 그날 저녁 칸이 시작할 수 있는 가장 이른 시각(분, D-143). 보통은 din.from(20:00)이다. 마감(e0, 분)이 일러 그 시각에는 저녁이 들지 못하면, 들 수 있는 가장 늦은 시작까지 당기되 DINNER_EARLY보다 이르게는 당기지 않는다 */
export const dinnerFrom = (din, e0) => Math.min(din.from, Math.max(DINNER_EARLY, Math.min(din.until, e0) - din.min));
export const TRAVEL_SHARE_MAX = 0.4; // D-025 (d)
export const EDGE_BUFFER_MIN = { flight: 180, train: 60 }; // D-025 (c)
// 이동일의 수단별 여유(분. 추정, D-096. 4절 3항): 떠나는 곳에서 역·공항·항구·정류장까지 가는 시간과 도착한 뒤 시내로 들어오는 시간을 합친 값. 차량은 문에서 문까지라 0.
// bus는 차 없이 다니는 여행의 도로 구간("버스 등", E3 4절 5항, D-146)이다
export const MOVE_ALLOW_MIN = { train: 60, flight: 60, ferry: 60, bus: 60, car: 0 };

export const toMin = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };
export const toHHMM = (min) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(Math.round(min % 60)).padStart(2, "0")}`;

/**
 * 이동일의 이동 블록(4절 3항, D-096). leg: E3 도시 간 구간의 수단 하나({mode, min}. 보통 E3 도시 간 최적안, D-097).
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
  ["stadium", /stadium|\barena\b|velodrome/], ["cathedral", /cathedral|basilica/],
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

/**
 * 알려진 정도에 따른 머무는 시간(4절 1항 (라), D-142. 값은 모두 추정). [사이트링크 수의 아래 경계, 분]을 큰 것부터 적는다.
 * 박물관: 사이트링크 50개 이상 180분, 20개 이상 120분, 8개 이상 90분, 그 밖 60분. 종류를 가르지 못한 유적·기념물: 30개 이상 120분, 10개 이상 75분, 그 밖 45분.
 * 근거: 공개 자료의 방문 시간 조사 100곳(docs/12-itinerary-audit.md)에서 검수 표에 없는 박물관 10곳이 모두 180분이었고 조사 값의 가운데는 평균 142분(하한 126~상한 159)이었다
 */
export const STAY_FAME_MIN = { museum: [[50, 180], [20, 120], [8, 90], [0, 60]], heritage: [[30, 120], [10, 75], [0, 45]] };
/** 알려진 정도로 고른 머무는 시간. 사이트링크 수를 모르는 곳(직접 추가한 장소, 값이 없는 입력)은 null: 전의 값(박물관 180분, 범주 기본값)을 쓴다 */
const fameMin = (key, p) => { const sl = p && p.cv !== "user" && p.pop && typeof p.pop.sl === "number" && Number.isFinite(p.pop.sl) ? p.pop.sl : null; return sl == null ? null : (STAY_FAME_MIN[key].find(([th]) => sl >= th) || STAY_FAME_MIN[key][STAY_FAME_MIN[key].length - 1])[1]; };

/** 체류 시간 기본값(4절 1항): 사용자가 정한 값 → 검수 표의 값(p.stay, E1 4절 19항) → 종류별 값 → 범주별 기본값의 최댓값. 박물관과 종류를 가르지 못한 유적은 알려진 정도로 값을 고른다(D-142) */
export function dwellOf(p, overrides = {}) {
  if (overrides[p.id] != null) return overrides[p.id];
  if (Number.isFinite(p.stay) && p.stay > 0) return p.stay;
  const k = stayKind(p);
  if (k) return (k === "museum" ? fameMin("museum", p) : null) ?? STAY_KIND_MIN[k];
  return Math.max(...p.cat.map((c) => (STAY_FAME_MIN[c] ? fameMin(c, p) : null) ?? DWELL_MIN[c] ?? 60));
}

/** 식사 슬롯 길이(분). 식사 형태 가안: 가볍게 -15, 간식 포함 +30(16시 전후). 저녁 슬롯은 범위(from~until)와 선호 시작(prefer)을 갖는다(D-089) */
export function mealSlots(meals = []) {
  const light = meals.includes("light") ? -15 : 0;
  const slots = [{ kind: "lunch", min: MEAL.lunch.min + light, from: toMin(MEAL.lunch.from), to: toMin(MEAL.lunch.to) }, { kind: "dinner", min: MEAL.dinner.min + light, from: toMin(MEAL.dinner.from), until: toMin(MEAL.dinner.until), prefer: toMin(MEAL.dinner.prefer) }];
  if (meals.includes("snack")) slots.push({ kind: "snack", min: 30, from: toMin("15:30"), to: toMin("17:00") });
  return slots;
}

/**
 * 창 [start, end](분)에 들어갈 끼니 칸의 합(분, D-141): 칸의 범위(점심 13:00~15:00 시작, 저녁은 당길 수 있는 18:00부터 22:00까지, D-143)와 창이 그 칸의 길이만큼 겹칠 때만 센다. 그날의 활동 예산에서 끼니를 뺄 때 쓴다.
 * noDinner가 참이면 저녁 칸을 세지 않는다(당일치기 날: 저녁은 본거지에 돌아와서 먹는다, D-162)
 */
export function mealLoad(start, end, meals = [], noDinner = false) {
  return mealSlots(meals).reduce((s, m) => { if (noDinner && m.kind === "dinner") return s; const hi = m.until != null ? m.until : m.to + m.min, lo = m.until != null ? Math.min(m.from, DINNER_EARLY) : m.from; return s + (Math.min(end, hi) - Math.max(start, lo) >= m.min ? m.min : 0); }, 0);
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
/** 해가 떠 있는 동안을 영업시간처럼 쓰는 범주(4절 6항, D-114): 자연, 해변 */
export const DAYLIGHT_CATS = ["nature", "beach"];
/** 영업시간 참고값이 없을 때 해가 떠 있는 동안을 쓰는 곳인가(범주만 본다) */
export const isOutdoor = (p) => !!p && Array.isArray(p.cat) && p.cat.some((c) => DAYLIGHT_CATS.includes(c));
/**
 * 그날의 영업시간(4절 6항). 참고값(hours.js openOn)이 있으면 그것, 없거나 그날의 시각을 읽지 못한 자연·해변은 그 지점의 해 뜨는 시각~지는 시각({windows, daylight: true}. D-114).
 * 날짜나 좌표가 없으면 참고값 그대로(없으면 null)
 */
export function hoursFor(p, date) {
  const h = openOn(p, date);
  if ((h && !h.unknown) || !date || !isOutdoor(p)) return h;
  const s = sunTimes(p.lat, p.lon, date);
  return s && s.set > s.rise ? { windows: [[s.rise, s.set]], daylight: true } : h;
}
/** 그날의 영업시간(hours.js hoursOn의 결과, 또는 {open, close} 한 쌍)을 하루 배치가 쓰는 꼴로: {closed: true} | {windows, daylight?} | null(모른다) */
const dayHours = (h) => (!h || h.unknown ? null : h.closed ? { closed: true } : Array.isArray(h.windows) ? (h.windows.length ? { windows: h.windows, ...(h.daylight ? { daylight: true } : {}) } : null) : h.open != null && h.close != null ? { windows: [[h.open, h.close]] } : null);

export const LUNCH_LATE_MAX = 60; // 점심이 점심 시간대의 끝(15:00)을 넘겨 시작할 수 있는 한도(분). D-100 전의 "60분 뒤까지"를 그대로 쓴다
export const LUNCH_WAIT_MAX = 120; // 장소를 정하지 않은 점심 칸 앞에서 기다릴 수 있는 한도(분, 추정). 뒤에 장소가 남은 자리에만 쓴다: 오전을 비우고 점심부터 시작하는 하루를 막는다(4절 6항). 점심이 13:00부터라(D-143) 90분에서 120분으로 늘렸다: 11:00 뒤에 끝난 장소 다음에 점심 칸을 둘 수 있는 것은 전과 같다
// 다음 장소가 끼니 없이도 그보다 오래 기다려야 하는 곳(늦게 여는 곳, 예약 시각)이면 그 기다림까지는 둔다
const EAT_TRY = { free: 2, locked: 4 }; // 끼니가 될 수 있는지 살피는 식당 수(4절 6항). 하루의 끼니는 둘이고, 순서가 고정된 날은 순서의 앞에서 넷까지 살핀다

/** 식당인가(범주에 식당이 든 곳). 식당은 끼니 칸의 자리에만 놓이고 그 끼니가 된다(4절 2·6항, D-100) */
export const BALANCE_GAP_MIN = 120; // 날 사이 고르기(4절 4항 (바), D-101): 두 날의 남는 시간 차이가 이 값 이상일 때만 옮겨 본다(분, 추정)
export const BALANCE_TRAVEL_MAX = 20; // 고르기에서 한 번 옮길 때 두 날의 이동 시간 합이 늘어도 되는 한도(분, 추정)
export const isEatery = (p) => !!p && Array.isArray(p.cat) && p.cat.includes("restaurant");
export const REASON_NO_DAY = "여행지에 날짜 없음"; // 초과분의 이유(4절 8항, D-108): 날짜를 하나도 받지 못한 여행지의 고른 곳
export const REASON_HOURS = "영업시간에 맞는 자리 없음"; // 초과분의 이유(4절 6·8항, D-110): 그날 영업이 끝난 뒤에 닿아 빠졌고 다른 열린 날에도 들지 못한 곳
/**
 * 영업시간 참고값이 없는 실내 장소에 쓰는 시간대(분, 추정. 4절 6항, D-147): 10:00~19:00.
 * 실제 영업시간이 아니므로 이 시간대 때문에 장소를 빼거나 기다리게 하지 않는다. 두 곳에서만 쓴다:
 * (1) 하루 배치가 끼니 자리를 고를 때 이런 곳이 19:00을 넘겨 끝나는 일이 적은 하루를 고른다(placeDay의 고르는 기준).
 * (2) 늦은 출발(generate, D-141)이 이런 곳이 10:00 전에 시작하는 날의 시작을 늦춰 본다. 놓인 곳이 달라지면 늦추지 않는다
 */
export const ASSUME_OPEN = [600, 1140];
const IN_KINDS = new Set(["bullring", "church", "mosque", "monastery", "cathedral", "archaeology", "cave", "castle", "palace", "stadium", "museum"]); // 안에 들어가 보는 종류(종류별 체류 시간이 45분 이상인 곳 가운데 광장·거리·공원을 뺀 것)
const IN_CATS = ["museum", "heritage", "religious", "activity"], OWN_HOURS_CATS = ["market", "restaurant", "cafe"]; // 종류를 가르지 못한 곳은 범주로 본다. 시장·식당·카페는 여닫는 시각이 저마다 달라 뺀다
/** 영업시간 참고값이 없을 때 ASSUME_OPEN을 쓰는 곳인가(D-147): 안에 들어가 보는 곳. 겉을 보는 건물·탑·다리·문·동상과 광장·거리·공원·자연·해변, 시장·식당·카페는 아니다 */
export function assumesHours(p) {
  if (!p || !Array.isArray(p.cat) || p.cat.some((c) => OWN_HOURS_CATS.includes(c))) return false;
  const k = stayKind(p);
  return k ? IN_KINDS.has(k) : p.cat.some((c) => IN_CATS.includes(c));
}
export const HOURS_PULL_MAX = 3; // 영업이 끝난 뒤에 닿는 곳을 한 날에 앞자리로 옮겨 보는 횟수의 상한(4절 6항, D-110. 추정)

/** 그날에 둘 수 있는 끼니 칸(4절 2항): 점심은 점심 시간대 안에 시작해 마감 전에 끝낼 수 있을 때, 저녁은 저녁 범위와 마감 안에 들 때. start·end는 HHMM. noDinner가 참이면(당일치기 날, D-162) 저녁 칸을 두지 않는다. noLunch가 참이면(떠나기 전 구간에서 점심을 먹은 날, D-165) 점심 칸을 두지 않는다 */
export function mealRoom({ start, end, meals = [], noDinner = false, noLunch = false }) {
  const s0 = toMin(start), e0 = toMin(end); const slots = mealSlots(meals);
  const lun = slots.find((sl) => sl.kind === "lunch"), din = slots.find((sl) => sl.kind === "dinner");
  return { lunch: !noLunch && Math.min(lun.to, e0 - lun.min) >= Math.max(lun.from, s0), dinner: !noDinner && Math.min(din.until, e0) - din.min >= Math.max(Math.min(din.from, DINNER_EARLY), s0) }; // 저녁은 당길 수 있는 시각(18:00)부터 범위의 끝까지 들 자리가 있으면 둔다(D-143)
}

/**
 * 하루 일정 배치(E4 4절 2·6·7항). 마감은 장소의 끝 시각(시작 + 체류) 기준, 예약 시각을 정한 장소만 시작 시각 기준(D-084, D-024 (2) 개정).
 * 끼니(저녁 D-089, 점심과 식당 D-100): 점심 칸과 저녁 칸을 둘 자리(순서의 각 장소 앞, 마지막 장소 뒤)의 조합마다 하루를 배치해 보고 4절 6항의 기준으로 하나를 고른다.
 * 식당(isEatery)은 끼니 칸의 자리에만 놓이고 그 끼니가 된다(항목에 meal: "lunch" | "dinner"). 하루에 점심 하나, 저녁 하나까지이고 끼니가 되지 못한 식당은 그날에 들지 못한 장소로 돌려준다.
 * 순서가 고정된 날(order)에는 식당이 그 순서의 자리에서 끼니가 된다. 간식 칸은 전처럼 다음 장소 앞에서 그 시간대에 닿았을 때 넣는다.
 * 영업시간(D-099): 그날(date)의 시간대 가운데 머무는 시간이 온전히 드는 가장 이른 시간대에 넣는다(hours.js fitWindow). 쉬는 날이면 keep인 장소(사용자가 그날에 둔 곳)는 두고
 * closed_day를 붙이고, 나머지는 그날에 들지 못한 장소로 돌려준다. date가 없으면 요일을 가리지 않고 글의 첫 시간대를 쓴다.
 * @param {object} opt {start, end(HHMM), date?("YYYY-MM-DD"), places:[{p, dwell, fixedAt?, keep?}], origin:{lat,lon,name}, travel(a,b)→{min, mode...}, meals:[], hoursOf?(p)→그날의 영업시간, order?:[places의 인덱스]}
 * 예약 시각을 정한 장소(7항, D-109): 순서는 예약 시각을 정하지 않은 장소로 만들고, 예약 시각을 정한 장소를 예약 시각이 이른 것부터 하나씩 고르는 기준이 가장 좋은 자리에 끼운다(순서가 고정된 날은 그 순서).
 * 닿은 시각과 예약 시각 가운데 늦은 쪽에 시작하고 영업시간에 맞춰 옮기지 않는다. 그 시각에 열려 있지 않으면 closed_then, 늦게 시작하면 항목에 lateMin(분), 끝이 하루 마감을 넘으면 overMin(분)을 적는다.
 * 영업이 끝난 뒤에 닿는 곳(6항, D-110): 놓이는 시각에 그날의 영업이 이미 끝났으면 keep이 아닌 장소(자동 배정)는 놓지 않고, 그 곳을 순서의 앞자리로 옮겨 본다(고르는 기준이 나아질 때만, HOURS_PULL_MAX번까지.
 * 순서가 고정된 날에는 하지 않는다). 그래도 들지 못하면 그날에 들지 못한 장소로 돌려주고 afterHours에도 적는다. keep인 장소는 놓고 closed_then을 붙인다.
 * 영업시간 참고값이 없는 자연·해변은 해가 떠 있는 동안을 영업시간처럼 쓴다(hoursFor, D-114). 그렇게 놓인 항목에는 daylight: true가 붙는다.
 * noDinner가 참이면(당일치기 날, 4절 3항·D-162) 그날에 저녁 칸을 두지 않고, 예약 시각을 정하지 않은 식당은 저녁이 되지 못한다(점심만 된다). 저녁은 본거지에 돌아와서 먹는다.
 * noLunch가 참이면(떠나기 전 구간에서 점심을 먹은 날의 도착한 뒤 구간, 4절 3항·D-165) 점심 칸을 두지 않고, 예약 시각을 정하지 않은 식당은 점심이 되지 못한다.
 * 반환 {items:[...], overflow:[placeIds], afterHours:[overflow 가운데 영업이 끝난 뒤에 닿아 들지 못한 곳], summary}. items[].flag: null | "no_hours" | "closed_or_short" | "closed_then" | "closed_day". 끼니가 된 식당 항목에는 meal이 붙는다
 */
export function placeDay({ start, end, date = null, places, origin, travel, meals = [], hoursOf = (p) => hoursFor(p, date), order, noDinner = false, noLunch = false }) {
  const s0 = toMin(start), e0 = toMin(end);
  const slots = mealSlots(meals); const lun = slots.find((sl) => sl.kind === "lunch"), din = slots.find((sl) => sl.kind === "dinner"); const others = slots.filter((sl) => sl !== lun && sl !== din);
  // 점심 칸은 lFrom 이후에 시작하고 lLast까지는 시작해야 점심 시간대와 하루 마감 안에 든다. 저녁 칸은 dFrom 이후, dLast까지. 그럴 수 없는 날에는 그 칸을 두지 않는다(2항)
  const lFrom = Math.max(lun.from, s0), lLast = Math.min(lun.to, e0 - lun.min); const lunchDay = !noLunch && lLast >= lFrom;
  // 저녁은 dFrom(보통 20:00. 마감이 이른 날은 당긴 시각, D-143) 이후에 시작한다. 그렇게는 저녁이 들지 못하는 날에만 dFromEarly(18:00)부터 둔다(이른 저녁, solve의 둘째 살핌)
  const dLast = Math.min(din.until, e0) - din.min, dFrom = Math.max(dinnerFrom(din, e0), s0), dFromEarly = Math.max(Math.min(din.from, DINNER_EARLY), s0); const dinnerDay = !noDinner && dLast >= dFromEarly;
  const mid = (lun.to + din.from) / 2; // 예약 시각을 정한 식당이 점심인지 저녁인지 가르는 시각(17:30)
  const hrs = places.map((x) => dayHours(hoursOf(x.p))); const eat = places.map((x) => isEatery(x.p));
  const soft = places.map((x, i) => !hrs[i] && x.fixedAt == null && assumesHours(x.p)); // 영업시간 참고값이 없는 실내 장소(D-147). 예약 시각을 정한 곳은 세지 않는다
  const shut = (i) => !!(hrs[i] && hrs[i].closed) && !places[i].keep; // 쉬는 날: 사용자가 그날에 둔 곳이 아니면 그날에 넣지 않는다(D-099)
  const all = places.map((_, i) => i), reg = all.filter((i) => !eat[i]);
  const openAt = (h, at) => h.windows.some(([o, c]) => at >= o && at < c); // 그 시각에 열려 있는가(그날의 영업시간 참고값)
  const less = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i]; return false; }; // 고르는 기준(6항)의 사전식 비교: a가 더 좋은가
  /** 순서(seq: places의 인덱스) 하나에 대해 끼니 자리의 조합을 모두 해 보고 6항의 기준으로 가장 좋은 하루를 돌려준다 */
  const solve = (seq) => {
    const n = seq.length;
    const cand = (order ? seq : all).filter((i) => eat[i] && !shut(i)).slice(0, order ? EAT_TRY.locked : EAT_TRY.free); // 끼니가 될 수 있는지 살피는 식당
    const canRole = (i, role) => { const fx = places[i].fixedAt; return fx != null ? (role === "lunch") === (fx < mid) : role === "lunch" ? lunchDay : dinnerDay; };
    /**
     * 하루를 한 번 배치해 본다. L·D: 점심·저녁이 되는 식당(places의 인덱스, 없으면 -1). lj·dk: 점심·저녁을 seq의 몇 번째 장소 앞에 두는가(n이면 마지막 장소 뒤, -1이면 두지 않는다).
     * 순서가 고정된 날의 식당은 순서의 제자리에서 끼니가 되므로 L·D가 식당이면 lj·dk는 -1이다. tb를 주면 자리마다 닿는 시각(tb[i])과 그 자리의 장소 앞에서 기다린 시간(tb.gap[i])을 적는다.
     * slack: 점심 칸 앞에서 기다려도 되는 시간(뒤에 장소가 남은 자리). early: 저녁을 18:00부터 둘 수 있다(이른 저녁). 끼니를 그 자리에 둘 수 없으면 null
     */
    const sim = (L, D, lj, dk, tb = null, slack = LUNCH_WAIT_MAX, early = false) => {
      const dF = early ? dFromEarly : dFrom;
      const used = new Set(); const items = []; const overflow = []; const after = []; // after: 놓이는 시각에 그날 영업이 끝나 있던 곳(places의 인덱스. 식당과 예약 시각을 정한 곳은 뺀다)
      let t = s0, cur = origin, travelTotal = 0, walkM = 0, idle = 0, closed = 0, softLate = 0, fixedOut = 0, fixedLate = 0, placed = 0, eatOut = 0, lunchLate = 0, lunchWait = 0, waited = 0, dStart = null, lunchDone = false, dinnerDone = false;
      /** 장소 하나를 놓는다. role: 끼니가 되는 식당이면 "lunch" | "dinner". 마감을 넘기거나 끼니 시간에 맞지 않으면 놓지 않고 false */
      const put = (i, role) => {
        const { p, dwell, fixedAt } = places[i]; const h = hrs[i];
        const tr = travel(cur, p);
        let st = t + tr.min; const arrive = st;
        if (fixedAt != null) st = Math.max(st, fixedAt); else if (role) st = Math.max(st, role === "lunch" ? lun.from : dF); // 식당은 끼니 시간대가 시작할 때까지 기다린다
        let flag = null;
        if (!h) flag = "no_hours"; else if (h.closed) flag = "closed_day";
        else if (fixedAt != null) { if (!openAt(h, st)) flag = "closed_then"; else if (!h.windows.some(([o, c]) => st >= o && st + dwell <= c)) flag = "closed_or_short"; } // 예약 시각을 정한 곳은 영업시간에 맞춰 옮기지 않는다(7항, D-109)
        else { const f = fitWindow(h.windows, st, dwell); st = f.start; if (!f.fits) flag = openAt(h, st) ? "closed_or_short" : "closed_then"; } // 온전히 들지 않는다: 열려 있으면 마감을 넘기는 것이고, 닫혀 있으면 그날 영업이 끝난 뒤다(fitWindow는 뒤에 남은 시간대가 있으면 그 여는 시각으로 옮긴다)
        // 그날 영업이 끝난 뒤에 닿는 곳(6항, D-110): 자동 배정 장소는 놓지 않는다. 식당도 끼니를 시작하는 시각에 열려 있어야 그 끼니가 된다(D-100). 사용자가 그날에 둔 곳과 예약 시각을 정한 곳은 표시와 함께 둔다
        if (flag === "closed_then" && fixedAt == null) { if (!role) after.push(i); if (!places[i].keep) return false; }
        // 마감은 끝 시각 기준(고정 항목은 시작 시각 기준, D-084). 저녁이 된 식당은 저녁 칸이 시작할 수 있는 시각(dLast)까지 시작하면 놓는다(D-143):
        // 식당은 저녁 칸(90분)보다 오래 머물고 저녁은 20:00부터라, 끝 시각으로 보면 하루 마감 22:00에 저녁 식당이 들 자리가 없다. 식사가 마감을 넘겨 끝날 수 있고 표시는 붙이지 않는다(규칙에서 나오는 값이다)
        const dinEat = role === "dinner" && fixedAt == null;
        if (dinEat ? st > dLast : (fixedAt != null ? st : st + dwell) > e0) return false;
        if (role === "lunch" && fixedAt == null) { if (st > lun.to + LUNCH_LATE_MAX) return false; lunchLate = Math.max(0, st - lun.to); }
        waited = st - arrive; idle += waited; if (flag === "closed_or_short" || flag === "closed_then") closed++;
        if (soft[i] && st + dwell > ASSUME_OPEN[1]) softLate++; // 19:00을 넘겨 끝난다: 빼지는 않고, 끼니 자리를 고를 때 이런 곳이 적은 하루를 고른다(D-147)
        const lateMin = fixedAt != null && arrive > fixedAt ? arrive - fixedAt : 0; fixedLate += lateMin; // 예약 시각보다 늦게 시작하는 시간
        const overMin = fixedAt != null && st + dwell > e0 ? st + dwell - e0 : 0; // 예약 시각을 정한 곳의 끝이 하루 마감을 넘기는 시간(2항)
        items.push({ kind: "place", id: p.id, start: st, end: st + dwell, dwell, travel: tr, flag, fixed: fixedAt != null, ...(role ? { meal: role } : {}), ...(lateMin ? { lateMin } : {}), ...(overMin ? { overMin } : {}), ...(h && h.daylight ? { daylight: true } : {}) }); // daylight: 해가 떠 있는 동안을 영업시간처럼 쓴 곳(D-114)
        travelTotal += tr.min; walkM += tr.mode === "walk" ? (tr.m || 0) : 0; t = st + dwell; cur = p; placed++;
        if (role === "lunch") { lunchDone = true; lunchWait = st - arrive; } else if (role === "dinner") { dinnerDone = true; dStart = st; }
        return true;
      };
      const out = (i) => { overflow.push(places[i].p.id); if (eat[i]) eatOut++; if (places[i].fixedAt != null) fixedOut++; };
      const lunch = (more) => { // 점심: 식당 L이거나 장소를 정하지 않은 점심 칸. 점심은 저녁보다 앞이다. more: 이 자리 뒤에 장소가 남았는가
        if (dinnerDone) return false;
        if (L >= 0) return put(L, "lunch");
        const ls = Math.max(t, lFrom); if (ls > lun.to + LUNCH_LATE_MAX || ls + lun.min > e0) return false;
        if (more && ls - t > slack) return false; // 뒤에 장소가 있는데 점심을 오래 기다리는 자리에는 두지 않는다
        lunchLate = Math.max(0, ls - lun.to); lunchWait = ls - t; idle += ls - t; items.push({ kind: "meal", meal: "lunch", start: ls, end: ls + lun.min }); t = ls + lun.min; lunchDone = true; return true;
      };
      const dinner = () => { // 저녁: 식당 D이거나 장소를 정하지 않은 저녁 칸
        if (D >= 0) return put(D, "dinner");
        const ds = Math.max(t, dF); if (ds > dLast) return false;
        idle += ds - t; items.push({ kind: "meal", meal: "dinner", start: ds, end: ds + din.min }); t = ds + din.min; dinnerDone = true; dStart = ds; return true;
      };
      for (let i = 0; i <= n; i++) {
        if (tb) { tb[i] = t; tb.gap[i] = 0; }
        if (i === lj && !lunch(i < n)) return null;
        if (i === dk && !dinner()) return null;
        if (i === n) break;
        const idx = seq[i];
        if (eat[idx]) { // 순서가 고정된 날의 식당: 그 자리에서 끼니가 되거나, 끼니가 되지 못해 그날에 들지 못한다
          if (idx === L) { if (dinnerDone || !put(idx, "lunch")) return null; } else if (idx === D) { if (!put(idx, "dinner")) return null; } else { out(idx); continue; }
          if (tb) tb.gap[i] = waited;
          continue;
        }
        if (shut(idx)) { overflow.push(places[idx].p.id); continue; }
        // 간식 칸: 다음 장소 앞에서 그 시간대에 닿았으면 넣는다
        for (const sl of others) { if (!used.has(sl.kind) && t >= sl.from && t <= sl.to + 60 && t + sl.min <= e0) { items.push({ kind: "meal", meal: sl.kind, start: t, end: t + sl.min }); t += sl.min; used.add(sl.kind); } }
        if (!put(idx, null)) { overflow.push(places[idx].p.id); if (places[idx].fixedAt != null) fixedOut++; } else if (tb) tb.gap[i] = waited;
      }
      if (!order) for (const i of all) if (eat[i] && i !== L && i !== D) out(i); // 끼니가 되지 못한 식당(순서가 고정된 날은 위에서 셌다)
      // 고르는 기준(4절 6항, 작을수록 좋다): 예약 시각 장소가 빠지지 않는다 → 예약 시각에 늦지 않는다 → 장소가 하나라도 놓인다 → 점심이 있다 → 저녁이 있다 → 점심이 시간대를 넘긴 시간이 짧다
      // → 끼니가 되지 못한 식당이 적다 → 들지 못한 장소가 적다 → 영업 마감을 넘기는 장소가 적다 → 영업시간을 모르는 실내 장소가 19:00을 넘겨 끝나는 일이 적다(D-147) → 빈 시간과 이동 시간의 합이 적다 → 점심을 기다리는 시간이 짧다 → 이동 시간이 짧다
      // → 저녁 시작이 선호 시각에 가깝다 → 점심이 앞자리 → 저녁이 앞자리
      const key = [fixedOut, fixedLate, placed ? 0 : 1, lunchDay && !lunchDone ? 1 : 0, dinnerDay && !dinnerDone ? 1 : 0, lunchLate, eatOut, overflow.length, closed, softLate, idle + travelTotal, lunchWait, travelTotal, dStart == null ? 0 : Math.abs(dStart - din.prefer), lj < 0 ? n + 1 : lj, dk < 0 ? n + 1 : dk];
      return { items, overflow, t, travelTotal, walkM, placed, key, after };
    };
    /** 살펴보는 점심 자리(4절 6항): 끼니 없이 놓았을 때 닿는 시각(tb)이 점심 시간대보다 이른 마지막 자리부터 시간대의 끝을 처음 넘기는 자리까지 */
    const lunchSpots = (tb) => { let a = 0, b = n; for (let j = 0; j <= n; j++) if (tb[j] < lFrom) a = j; for (let j = a; j <= n; j++) if (tb[j] > lun.to) { b = j; break; } const spots = []; for (let j = a; j <= b; j++) spots.push(j); return spots; };
    const everySpot = Array.from({ length: n + 1 }, (_, k) => k);
    let best = null;
    const take = (r) => { if (!r) return; if (!best) { best = r; return; } for (let i = 0; i < r.key.length; i++) { if (r.key[i] !== best.key[i]) { if (r.key[i] < best.key[i]) best = r; return; } } };
    const table = () => { const tb = new Array(n + 1); tb.gap = new Array(n + 1).fill(0); return tb; };
    const tb0 = table(); const none = sim(-1, -1, -1, -1, tb0); take(none); // 끼니도 식당도 없이 놓은 하루(순서가 고정된 날의 식당은 들지 못한 장소가 된다)
    const roles = [-1, ...cand];
    // 끼니 자리의 조합을 모두 해 본다. 저녁은 보통 20:00부터이고(early가 거짓), 그렇게 고른 하루에 저녁이 없을 때만 18:00부터 두는 조합(early가 참)을 한 번 더 살핀다(D-143)
    for (const early of [false, true]) {
    if (early && !(dinnerDay && best.key[4] === 1 && dFromEarly < dFrom)) break;
    for (const L of roles) for (const D of roles) {
      if (L >= 0 && (L === D || !canRole(L, "lunch"))) continue;
      if (D >= 0 && !canRole(D, "dinner")) continue;
      let tb = tb0;
      if (order && (L >= 0 || D >= 0)) { tb = table(); const dry = sim(L, D, -1, -1, tb, LUNCH_WAIT_MAX, early); if (!dry) continue; take(dry); } // 순서가 고정된 날: 식당이 제자리에서 끼니가 된 하루
      const fixedL = order && L >= 0, fixedD = order && D >= 0; // 자리가 순서로 정해진 끼니
      const ljs = fixedL ? [-1] : L >= 0 ? (places[L].fixedAt != null ? everySpot : lunchSpots(tb)) : lunchDay ? [-1, ...lunchSpots(tb)] : [-1]; // 예약 시각을 정한 식당은 모든 자리를 살핀다(늦지 않는 자리)
      const dks = fixedD ? [-1] : D >= 0 ? everySpot : dinnerDay ? [-1, ...everySpot] : [-1];
      for (const lj of ljs) for (const dk of dks) {
        if (lj < 0 && dk < 0) continue; // 위에서 해 봤다(none, dry)
        if (lj >= 0 && dk >= 0 && dk < lj) continue; // 점심은 저녁보다 앞자리
        take(sim(L, D, lj, dk, null, lj >= 0 ? Math.max(LUNCH_WAIT_MAX, tb.gap[lj]) : LUNCH_WAIT_MAX, early));
      }
    }
    }
    return best;
  };
  // 순서(5·7항): 고정된 순서가 없으면 식당과 예약 시각을 정한 장소를 뺀 장소로 정한다(식당은 끼니 칸의 자리에 끼운다).
  // 예약 시각을 정한 장소는 예약 시각이 이른 것부터 하나씩, 고르는 기준이 가장 좋은 자리(같으면 앞자리)에 끼운다(D-109)
  const fx = order ? [] : reg.filter((i) => places[i].fixedAt != null).sort((a, b) => places[a].fixedAt - places[b].fixedAt || a - b);
  const plain = fx.length ? reg.filter((i) => places[i].fixedAt == null) : reg;
  let seq = order || orderRoute(plain.map((i) => places[i].p), origin, (a, b) => travel(a, b).min).map((k) => plain[k]);
  let best = null;
  for (const f of fx) { let bs = null, br = null; for (let j = 0; j <= seq.length; j++) { const sq = seq.slice(0, j).concat([f], seq.slice(j)); const r = solve(sq); if (!br || less(r.key, br.key)) { br = r; bs = sq; } } seq = bs; best = br; }
  if (!best) best = solve(seq);
  // 영업이 끝난 뒤에 닿는 곳을 순서의 앞자리로 옮겨 본다(6항, D-110): 고르는 기준이 나아지는 자리가 있을 때만, 그 가운데 가장 좋은 자리로(같으면 먼저 살핀 것). 순서가 고정된 날에는 하지 않는다
  if (!order) for (let guard = HOURS_PULL_MAX; guard > 0 && best.after.length; guard--) {
    let bs = null, br = null;
    for (const idx of best.after) {
      const pos = seq.indexOf(idx); if (pos <= 0) continue; const rest = seq.filter((q) => q !== idx);
      for (let j = 0; j < pos; j++) { const sq = rest.slice(0, j).concat([idx], rest.slice(j)); const r = solve(sq); if (less(r.key, (br || best).key)) { br = r; bs = sq; } }
    }
    if (!br) break; seq = bs; best = br;
  }
  let { items, t } = best; const { overflow, travelTotal, walkM, placed } = best;
  if (!placed && items.length) { items = []; t = s0; } // 장소가 없는 날에는 끼니 칸을 두지 않는다
  // 안전장치(T-081, E4 4절 9항): 고정된 순서(order)에 들지 않은 장소는 버리지 않고 초과분으로 돌린다
  if (order) { const inOrder = new Set(order); places.forEach((x, i) => { if (!inOrder.has(i)) overflow.push(x.p.id); }); }
  const dayLen = Math.max(1, e0 - s0);
  const afterHours = best.after.filter((i) => !places[i].keep).map((i) => places[i].p.id);
  return { items, overflow, afterHours, summary: { places: placed, travelMin: travelTotal, walkM, start: s0, end: t, travelShare: Math.round(travelTotal / dayLen * 100) / 100, warn: travelTotal / dayLen > TRAVEL_SHARE_MAX } };
}

/**
 * 그날의 창(4절 3항): 하루 시작·마감에 첫날의 도착 시각, 마지막 날의 출발 여유, 이동일의 이동 블록을 반영한다. 일정 만들기(generate)와 추천 수(E2 4절 4항, D-116)가 같은 값을 쓴다.
 * d: {edge?, arriveAt?, departAt?, departMode?, move?: {mode, min, allow, at?, set?}, back?: {mode, min, allow, at?, set?}}, dayStart·dayEnd: "HH:MM"
 * 떠나는 시각(4절 3항, D-165): move.at(분)이 있으면 그날의 시작 시각이 아니라 그 시각에 떠난다(하루 시작보다 이르게 닿으면 하루 시작부터 놓는다). back.at(분)이 있으면 그 시각에 돌아오는 이동을 떠난다
 * (늦어도 떠나야 하는 시각보다 늦은 값은 그 시각으로, 도착보다 이른 값은 도착 시각으로 읽는다). set이 참이면 사용자가 정한 시각이고 돌려주는 블록에 set: true가 붙는다.
 * 당일치기 날(4절 3항, D-131)은 돌아오는 이동(back)이 있다: 그 이동(시간 + 여유)이 그날의 마감까지 끝나도록 마감을 그만큼 당긴다. 당긴 마감이 시작보다 이르면 그날은 빈다.
 * 반환 {start, end("HH:MM"), len(분. 이동 블록 뒤부터 마감까지), move: {start, end, mode, min, allow, set?} | null, back: {min, allow, mode, latest(분. 늦어도 떠나야 하는 시각), at?(분. 정한 떠나는 시각), set?} | null}
 */
export function dayWindow(d, dayStart, dayEnd) {
  let start = dayStart, end = dayEnd, move = null, back = null;
  // 첫날·마지막 날(4절 3항, D-025 (c), D-111): edge "both"는 기간이 하루인 여행(도착과 출발을 모두 적용). 출발 기준 마감은 하루 마감보다 늦어지지 않는다. 시작이 마감보다 늦으면 그날은 빈다
  if ((d.edge === "arrive" || d.edge === "both") && d.arriveAt) start = toHHMM(Math.max(toMin(dayStart), toMin(d.arriveAt)));
  // departBuffer(분): 공항에 닿아야 하는 여유와 공항까지의 이동을 더한 값(D-140). 없으면 전처럼 수단별 여유
  if ((d.edge === "depart" || d.edge === "both") && d.departAt) end = toHHMM(Math.max(toMin(dayStart), Math.min(toMin(dayEnd), toMin(d.departAt) - (Number.isFinite(d.departBuffer) ? d.departBuffer : EDGE_BUFFER_MIN[d.departMode] ?? 60))));
  // 이동일(4절 3항, D-096): 그날의 시작 시각에 떠나 이동 블록이 끝난 뒤에 시작한다. 시작이 마감보다 늦으면 마감에 맞춰 그날을 비운다
  const mm = d.move ? Math.round(Number(d.move.min)) : NaN;
  if (Number.isFinite(mm) && mm > 0) {
    const al = Number(d.move.allow) > 0 ? Math.round(Number(d.move.allow)) : 0, s0 = toMin(start), e0 = toMin(end);
    const at = Number.isFinite(d.move.at) ? Math.round(d.move.at) : null, dep = at != null ? at : s0; // 떠나는 시각을 정한 날(D-165)은 그 시각에 떠난다
    move = { start: dep, end: dep + mm + al, mode: d.move.mode, min: mm, allow: al, ...(at != null && d.move.set ? { set: true } : {}) };
    if (e0 >= s0) start = move.end >= e0 ? end : toHHMM(Math.max(move.end, s0));
  }
  // 당일치기 날의 돌아오는 이동(D-131): 마감에서 이동 시간과 여유를 뺀 시각까지만 그 여행지에 머문다
  const bm = d.back ? Math.round(Number(d.back.min)) : NaN;
  if (Number.isFinite(bm) && bm > 0) {
    const al = Number(d.back.allow) > 0 ? Math.round(Number(d.back.allow)) : 0, s0 = toMin(start), e0 = toMin(end);
    const latest = Math.max(s0, e0 - bm - al);
    const at = Number.isFinite(d.back.at) ? Math.max(s0, Math.min(latest, Math.round(d.back.at))) : null; // 돌아오는 시각을 정한 날(D-165): 도착한 뒤부터 늦어도 떠나야 하는 시각까지
    back = { min: bm, allow: al, mode: d.back.mode, latest, ...(at != null ? { at, ...(d.back.set ? { set: true } : {}) } : {}) };
    if (e0 >= s0) end = toHHMM(at != null ? at : latest);
  }
  return { start, end, len: toMin(end) - toMin(start), move, back };
}

/** 가는 이동 블록의 떠나는 시각으로 받는 가장 이른 시각(분, 추정. 4절 3항, D-165): 05:00 */
export const DEPART_EARLIEST = 300;
/**
 * 가는 이동 블록의 떠나는 시각이 들 수 있는 범위(4절 3항, D-165). d·dayStart·dayEnd는 dayWindow와 같다(d.move가 있어야 한다).
 * 반환 {start: 이동을 빼고 본 그날의 시작(분), min: 받는 가장 이른 시각(DEPART_EARLIEST와 그날의 시작 가운데 이른 쪽), max: 도착이 그날의 마감(돌아오는 이동이 있으면 늦어도 떠나야 하는 시각)을
 *   넘지 않는 가장 늦은 출발 시각, len: 이동 블록의 길이(이동 시간 + 여유)}. 이동 블록이 없으면 null. max가 min보다 이르면 옮길 자리가 없는 날이다
 */
export function departLimits(d, dayStart, dayEnd) {
  const mm = d && d.move ? Math.round(Number(d.move.min)) : NaN; if (!(Number.isFinite(mm) && mm > 0)) return null;
  const { move: _m, back: _b, ...rest } = d; const w = dayWindow(rest, dayStart, dayEnd), s0 = toMin(w.start), e0 = toMin(w.end);
  const len = mm + (Number(d.move.allow) > 0 ? Math.round(Number(d.move.allow)) : 0);
  const bm = d.back ? Math.round(Number(d.back.min)) : NaN, bl = Number.isFinite(bm) && bm > 0 ? bm + (Number(d.back.allow) > 0 ? Math.round(Number(d.back.allow)) : 0) : 0;
  return { start: s0, min: Math.min(DEPART_EARLIEST, s0), max: e0 - bl - len, len };
}
/** 당일치기 여행지에 머무는 시간이 이보다 짧으면 알린다(D-131, 추정): 4시간 */
export const DAYTRIP_MIN_STAY = 240;
/**
 * 당일치기 날에 본거지에 돌아와서 먹는 저녁(4절 3항, D-162). arrive: 본거지에 닿는 시각(분), dayStart·dayEnd: 여행의 하루 시작·마감("HH:MM"), meals: 끼니 설정.
 * 닿은 시각과 그 여행의 저녁이 시작하는 시각(보통 20:00, 하루 마감이 이르면 당긴 시각. dinnerFrom) 가운데 늦은 쪽에 시작한다. 늦게 돌아온 날은 하루 마감을 넘겨 끝날 수 있다(늦은 저녁).
 * 하루 마감이 일러 묵는 날에도 저녁 칸을 두지 않는 여행(mealRoom)이면 null
 */
export function backDinner(arrive, dayStart, dayEnd, meals = []) {
  if (!Number.isFinite(arrive) || !mealRoom({ start: dayStart, end: dayEnd, meals }).dinner) return null;
  const din = mealSlots(meals).find((sl) => sl.kind === "dinner"), start = Math.max(Math.round(arrive), dinnerFrom(din, toMin(dayEnd)));
  return { start, end: start + din.min };
}
/**
 * 당일치기 날의 출력(4절 3항, D-131): 본거지(base)와 돌아오는 이동 블록(back). 돌아오는 이동은 그날의 마지막 항목이 끝난 뒤에 떠난다(항목이 없으면 그날의 시작에).
 * room은 그 여행지에 머물 수 있는 시간(도착한 뒤부터 늦어도 떠나야 하는 시각까지, 분)이다.
 * 돌아온 뒤의 저녁(backDinner, D-162): 그날 현지에서 저녁을 먹지 않았고(예약 시각을 정한 식당이 저녁이 된 날이 아니다) 그날 출국하지 않으면 적는다. dayStart·dayEnd·meals: 여행의 하루 시작·마감과 끼니 설정.
 * 들렀다 가는 날(D-163): 본거지 대신 그날 밤을 묵는 다음 숙박지(onward)를 적는다. back은 다음 숙박지로 가는 이동, backDinner는 다음 숙박지에 닿아서 먹는 저녁이다(계산은 같다)
 * 돌아오는 시각을 정한 날(win.back.at, D-165)은 마지막 항목이 일찍 끝나도 그 시각에 떠나고, room은 그 시각까지로 센다. 사용자가 정한 시각이면 back에 set: true가 붙는다
 */
function backOf(d, win, res, { dayStart, dayEnd, meals } = {}) {
  const out = d.base ? { base: d.base } : d.onward ? { onward: d.onward } : {};
  if (!win.back) return out;
  const at = Number.isFinite(win.back.at) ? win.back.at : null;
  const s0 = toMin(win.start), end = res && res.summary && Number.isFinite(res.summary.end) ? Math.max(s0, res.summary.end) : s0, start = at != null ? Math.max(s0, at) : Math.min(end, Math.max(s0, win.back.latest));
  const back = { start, end: start + win.back.min + win.back.allow, mode: win.back.mode, min: win.back.min, allow: win.back.allow, latest: win.back.latest, room: Math.max(0, (at != null ? at : win.back.latest) - s0), ...(win.back.set ? { set: true } : {}) };
  const ate = ((res && res.items) || []).some((it) => it && it.meal === "dinner"), leaves = d.edge === "depart" || d.edge === "both";
  const dinner = !ate && !leaves && dayStart && dayEnd ? backDinner(back.end, dayStart, dayEnd, meals) : null;
  return { ...out, back, ...(dinner ? { backDinner: dinner } : {}) };
}

/**
 * 전체 일정 생성(E4 4절). days: [{date, cityId, origin, edge?: "arrive"|"depart"|"both"(하루 여행, D-111), arriveAt?, departAt?, departMode?, lockedOrder?:[id...], move?:{mode, min, allow}}]
 * move가 있는 날(이동일, 4절 3항·D-096)은 그날의 시작 시각에 떠나 이동 블록(min + allow분)이 끝난 뒤에 일정을 시작한다. 시작이 마감보다 늦으면 그날에는 장소를 넣지 않는다.
 * 당일치기 날(4절 3항, D-131)은 base(본거지)와 back(돌아오는 이동 {mode, min, allow})이 더 있다: 가는 이동(move)이 끝난 뒤에 시작하고, 돌아오는 이동이 하루 마감까지 끝나도록 마감을 당긴다.
 * 당일치기 날에는 현지에 저녁 칸을 두지 않고(D-162), 돌아온 뒤 본거지에서 먹는 저녁(backDinner)을 그날에 적는다.
 * assigned: 날짜별로 사용자가 배치한 장소 id 목록(그 날에 둔다. days에 없는 날짜의 목록은 읽지 않는다, D-129). 나머지 도시 장소(자동 배정 장소)는 좌표로 묶어 날짜에 나눈 뒤 하루 배치를 해 보며 날을 고른다(4절 4·8항, D-089):
 * 넘치는 날의 장소를 가까운 날로 옮기고 → 점수가 낮은 것부터 빼고 → 뺀 곳을 점수가 높은 것부터 다시 넣고 → 빠진 곳보다 점수가 낮은 곳과 맞바꾼다.
 * 끝으로 날 사이를 고른다(4절 4항 (바), D-101): 남는 시간이 적은 날의 자동 배정 장소를 남는 시간이 많은 날로, 받는 날에 가까운 것부터 옮긴다(차이 BALANCE_GAP_MIN분 이상, 이동 증가 BALANCE_TRAVEL_MAX분 이하).
 * 그 뒤에 한 덩어리를 모은다(4절 4항 (사), D-121): 큰 장소와 그 안쪽 장소(장소 레코드의 part)가 서로 다른 날에 놓였으면 자동 배정인 쪽을 다른 쪽의 날로 옮기거나 그날의 다른 곳과 맞바꾼다(두 날이 넘치지 않고 운영 시간 표시가 늘지 않을 때).
 * scoreOf(p): E2 인기 점수(없으면 모두 0, 동률은 ID 순).
 * lockedOrder가 있는 날(순서가 고정된 날, "이 날 다시 만들기"의 다른 날)에는 장소를 나눠 넣지도 옮겨 넣지도 않는다.
 * 그 도시에 순서가 고정되지 않은 날(열린 날)이 없으면 나머지 장소는 초과분이 된다(4절 9항, T-081).
 * 쉬는 날(4절 6항, D-099): 자동 배정 장소가 놓인 날에 쉬면 그 장소가 쉬지 않는 가장 가까운 열린 날로 먼저 옮긴다. 여는 날이 없으면 초과분("쉬는 날")이 되고, 예약 시각을 정한 곳만 그 날에 둔다.
 * 사용자가 그날에 둔 장소는 쉬는 날이어도 그대로 둔다(항목의 flag가 closed_day).
 * 식당(4절 4항, D-100): 날마다 식당이 끼니 칸보다 많으면 자동 배정 식당을 점수가 낮은 것부터 끼니 칸이 빈 가장 가까운 열린 날로 옮긴다. 하루 배치에서 끼니가 되지 못한 식당은
 * 다른 장소를 비키게 하지 않고 그 식당을 뺀다. 끝내 들지 못한 식당의 이유는 그 여행지의 열린 날에 빈 끼니 칸이 없으면 "끼니 칸이 모자람", 있으면 "시간 부족"이다.
 * 영업이 끝난 뒤에 닿는 곳(4절 6항, D-110): 하루 배치가 놓지 않고 들지 못한 장소로 돌려주므로 시간이 모자란 곳과 같이 위의 날 고르기를 거친다. 끝내 들지 못한 곳은, 마지막 일정의 어느 열린 날에 더해도
 * 그날 영업이 끝난 뒤에 닿으면 이유가 "영업시간에 맞는 자리 없음"이고 아니면 "시간 부족"이다.
 * 날짜를 받지 못한 여행지(4절 8항, D-108): placesByCity에는 있는데 days에 그 여행지의 날이 하나도 없으면, 사용자가 다른 날에 두지 않은 그 여행지의 곳은 모두 초과분("여행지에 날짜 없음")이 된다.
 * 떠나는 시각(4절 3항, D-165): move.at(분)·back.at(분)과 set이 있는 날은 그 시각에 떠난다(dayWindow). 그런 날과 떠나기 전 구간이 있는 날은 늦은 출발(lateStart)을 하지 않는다.
 * 떠나기 전 구간(4절 3항, D-165): move.from(떠나는 곳의 여행지 id)이 있는 날에 사용자가 둔 장소 가운데 destOf(p)가 떠나는 곳인 장소는 이동 블록 앞에 놓는다(출발 자리 move.origin, 이동은 travelFor(move.from). 없으면 그날의 값).
 * 시각을 정하지 않은 날은 마지막 떠나기 전 장소가 끝나면 떠난다. 창에 들지 못한 곳은 초과분("시간 부족")이 된다. 이 구간에서 먹은 끼니는 도착한 뒤에 다시 두지 않는다.
 * destOf(p): 장소의 여행지 id(기본은 p.city).
 * 반환 {days:[{date, cityId, origin, items(떠나기 전 구간의 항목이 앞에 온다), overflow:[그날에 두려다 다른 날이나 초과분으로 간 장소 id], summary, move?:{start, end(분), mode, min, allow, set?, lead?(앞에 오는 항목 수), origin?(떠나는 곳의 출발 자리)},
 *   base?: 본거지 id, onward?: 들렀다 가는 날에 그날 밤을 묵는 다음 숙박지 id(D-163), back?:{start, end(분), mode, min, allow, latest, room, set?}, backDinner?:{start, end(분)}}], overflow:[{id, reason}]}
 */
export function generate({ days, placesByCity, assigned = {}, dwellOverrides = {}, fixed = {}, travelFor, meals, dayStart, dayEnd, scoreOf = () => 0, lateStart = 0, destOf = (p) => p.city }) {
  const memo = {}; const tf = (cid) => (memo[cid] ||= memoTravel(travelFor(cid))); // 날 고르기가 같은 날을 여러 번 다시 배치하며 같은 구간을 다시 묻는다(T-052)
  const all = placesByCity.__all;
  const byCityDays = {}; days.forEach((d, i) => { (byCityDays[d.cityId] ||= []).push(i); });
  // 사용자가 날짜에 둔 장소. 이번 일정에 없는 날짜의 배치(기간을 바꿔 없어진 날)는 없는 것으로 본다: 그 장소는 자동 배정 장소가 된다(4절 4항, D-129)
  const dateSet = new Set(days.map((d) => d.date));
  const planned = new Set(Object.entries(assigned).flatMap(([date, ids]) => (dateSet.has(date) ? ids || [] : [])));
  const dwell = (p) => dwellOf(p, dwellOverrides);
  const scores = new Map(); const score = (p) => { let v = scores.get(p.id); if (v === undefined) { v = Number(scoreOf(p)); if (!Number.isFinite(v)) v = 0; scores.set(p.id, v); } return v; };
  const rank = (a, b) => score(b) - score(a) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0); // 점수가 높은 것 먼저, 같으면 ID 순(4절 10항)
  const win = days.map((d) => dayWindow(d, dayStart, dayEnd)); // 그날의 시작·마감
  const pinned = days.map((d) => (assigned[d.date] || []).map((id) => all.get(id)).filter(Boolean)); // 사용자가 그날에 둔 장소(순서가 고정된 날은 그 순서의 장소)
  const auto = days.map(() => []); // 자동 배정 장소
  const listOf = (di) => pinned[di].concat(auto[di]);
  const forced = new Set(); // 쉬는 날이어도 그 날에 두는 자동 배정 장소(예약 시각을 정했고 여는 날이 없다)
  // 떠나기 전 구간(4절 3항, D-165): 이동 블록이 있는 날에 사용자가 둔 장소 가운데 떠나는 곳(move.from)의 장소를 먼저 이동 블록 앞에 놓고, 그날의 나머지(pinned)에서 뺀다.
  // 창은 하루 시작부터, 떠나는 시각을 정한 날은 그 시각까지, 정하지 않은 날은 도착이 마감을 넘지 않는 가장 늦은 출발 시각까지(departLimits). 정하지 않은 날은 마지막 장소가 끝나면 떠난다(그 뒤의 끼니 칸은 버린다).
  // 들지 못한 곳은 초과분이 된다(preLost). 이 구간에서 먹은 끼니(ate)는 도착한 뒤의 구간에 다시 두지 않는다. 그날의 창(win)은 정해진 떠나는 시각으로 다시 잡는다
  const pre = days.map(() => null), ate = days.map(() => ({ lunch: false, dinner: false })), preLost = [];
  days.forEach((d, di) => {
    const mv = d.move, lim = mv && mv.from ? departLimits(d, dayStart, dayEnd) : null; if (!lim) return;
    const list = pinned[di].filter((p) => (destOf(p) || p.city) === mv.from); if (!list.length) return;
    pinned[di] = pinned[di].filter((p) => !list.includes(p));
    const set = !!mv.set && Number.isFinite(mv.at), until = set ? Math.round(mv.at) : lim.max;
    const r = until > lim.start
      ? placeDay({ start: toHHMM(lim.start), end: toHHMM(until), date: d.date, places: list.map((p) => ({ p, dwell: dwell(p), fixedAt: fixed[p.id] ? toMin(fixed[p.id]) : null, keep: true })), origin: mv.origin || d.origin, travel: travelFor(mv.from) ? tf(mv.from) : tf(d.cityId), meals,
        order: d.lockedOrder ? d.lockedOrder.map((id) => list.findIndex((p) => p.id === id)).filter((i) => i >= 0) : undefined })
      : { items: [], overflow: list.map((p) => p.id), afterHours: [], summary: { places: 0, travelMin: 0, walkM: 0 } };
    let items = r.items;
    if (!set) { let k = items.length; while (k > 0 && items[k - 1].kind !== "place") k--; items = items.slice(0, k); }
    const put = new Set(items.filter((it) => it.kind === "place").map((it) => it.id)), late = new Set(r.afterHours || []);
    const lost = list.filter((p) => !put.has(p.id)).map((p) => p.id);
    for (const id of lost) preLost.push({ id, reason: late.has(id) ? REASON_HOURS : "시간 부족" });
    const dep = set ? Math.round(mv.at) : items.length ? items[items.length - 1].end : null; // 떠나는 시각. 놓인 곳이 없고 시각도 정하지 않았으면 그날의 시작에 떠난다
    ate[di] = { lunch: items.some((it) => it.meal === "lunch"), dinner: items.some((it) => it.meal === "dinner") };
    pre[di] = { items, lost, start: lim.start, dep: dep != null ? dep : lim.start, places: put.size, travelMin: r.summary.travelMin || 0, walkM: r.summary.walkM || 0 };
    if (dep != null) win[di] = dayWindow({ ...d, move: { ...mv, at: dep } }, dayStart, dayEnd);
  });
  const run = (di, list, w = win[di]) => { const d = days[di]; const pin = new Set(pinned[di].map((p) => p.id)); return placeDay({ start: w.start, end: w.end, date: d.date, places: list.map((p) => ({ p, dwell: dwell(p), fixedAt: fixed[p.id] ? toMin(fixed[p.id]) : null, keep: pin.has(p.id) || forced.has(p.id) })), origin: d.origin, travel: tf(d.cityId), meals, noDinner: !!w.back || ate[di].dinner, noLunch: ate[di].lunch, order: d.lockedOrder ? d.lockedOrder.map((id) => list.findIndex((p) => p.id === id)).filter((i) => i >= 0) : undefined }); };
  const res = new Array(days.length); const first = new Array(days.length); const overflow = [];
  const room = (di) => win[di].len - res[di].items.reduce((sum, it) => sum + (it.end - it.start), 0); // 남은 시간(식사 슬롯 포함 항목 길이를 뺀 값)
  const slotsOf = (di) => { const m = mealRoom({ start: win[di].start, end: win[di].end, meals, noDinner: !!win[di].back || ate[di].dinner, noLunch: ate[di].lunch }); return (m.lunch ? 1 : 0) + (m.dinner ? 1 : 0); }; // 그날의 끼니 칸 수(4절 2항)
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
      // (가-2) 식당과 끼니 칸(4절 4항, D-100): 식당이 그날의 끼니 칸보다 많으면 자동 배정 식당을 점수가 낮은 것부터(예약 시각을 정한 식당은 나중에) 끼니 칸이 비고 쉬지 않는 가장 가까운 열린 날로 옮긴다. 없으면 뺀다
      const eats = (di) => listOf(di).filter(isEatery).length;
      for (const di of open) for (let guard = auto[di].length; guard > 0 && eats(di) > slotsOf(di); guard--) {
        const v = auto[di].filter(isEatery).sort((a, b) => (fixed[a.id] ? 1 : 0) - (fixed[b.id] ? 1 : 0) || rank(b, a))[0]; if (!v) break;
        const c = open.filter((to) => to !== di && eats(to) < slotsOf(to) && !shutDay(v, days[to].date)).map((to) => ({ to, d: hav(v.lat, v.lon, ...center(to)) })).sort((a, b) => a.d - b.d || a.to - b.to);
        auto[di] = auto[di].filter((q) => q !== v);
        if (c.length) auto[c[0].to].push(v); else pool.push(v);
      }
    }
    // 끼니가 되지 못한 식당(4절 4항, D-100): 다른 장소를 비키게 하지 않고 그 식당을 그날에서 뺀다(사용자가 그날에 둔 식당도 같다). 뺀 식당은 (라)를 거친다
    const shedEats = (di) => { for (let guard = listOf(di).length; guard > 0; guard--) { const lost = new Set(res[di].overflow); const e = listOf(di).filter((p) => lost.has(p.id) && isEatery(p)); if (!e.length) break; auto[di] = auto[di].filter((p) => !e.includes(p)); pinned[di] = pinned[di].filter((p) => !e.includes(p)); pool.push(...e); res[di] = run(di, listOf(di)); } };
    for (const di of idxs) { first[di] = listOf(di).map((p) => p.id); res[di] = run(di, listOf(di)); shedEats(di); }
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
        if (cut) { res[di] = run(di, listOf(di)); shedEats(di); } }
      while (res[di].overflow.length && auto[di].length) { const plain = auto[di].filter((p) => !fixed[p.id]); const c = (plain.length ? plain : auto[di]).slice().sort(rank); const v = c[c.length - 1]; auto[di] = auto[di].filter((p) => p !== v); pool.push(v); res[di] = run(di, listOf(di)); shedEats(di); }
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
    const warn = (r) => r.items.filter((it) => it.kind === "place" && (it.flag === "closed_day" || it.flag === "closed_or_short" || it.flag === "closed_then")).length; // 운영 시간 표시가 붙은 곳의 수((바)와 (사)가 함께 쓴다)
    const mealsIn = (r) => r.items.filter((it) => it.kind === "meal" || it.meal).length; // 끼니의 수(끼니 칸과 끼니가 된 식당). (바)는 두 날의 끼니가 줄어드는 옮기기를 하지 않는다(D-143)
    // (바) 날 사이 고르기(4절 4항, D-101): 남는 시간이 적은 날의 자동 배정 장소를 남는 시간이 많은 날로, 받는 날에 가까운 것부터 옮겨 본다
    if (open.length > 1) {
      const spare = (di, r) => win[di].len - r.items.reduce((sum, it) => sum + (it.end - it.start) + (it.kind === "place" ? it.travel.min : 0), 0); // 남는 시간(기다리는 시간은 남는 시간에 든다)
      const eatsOn = (di) => listOf(di).filter(isEatery).length;
      const dead = new Set(); // 옮길 장소가 없던 (보내는 날 > 받는 날) 쌍. 두 날이 그대로인 동안은 다시 보지 않는다
      for (let guard = free.length * open.length + 1; guard > 0; guard--) {
        const pairs = [];
        for (const h of open) for (const l of open) { if (h === l || dead.has(`${h}>${l}`)) continue; const gap = spare(l, res[l]) - spare(h, res[h]); if (gap >= BALANCE_GAP_MIN) pairs.push({ h, l, gap }); }
        pairs.sort((a, b) => b.gap - a.gap || a.h - b.h || a.l - b.l);
        let moved = false;
        for (const { h, l, gap } of pairs) {
          const sh = spare(h, res[h]), cl = center(l), eatFree = eatsOn(l) < slotsOf(l);
          const cands = auto[h].filter((p) => !fixed[p.id] && !shutDay(p, days[l].date) && (!isEatery(p) || eatFree))
            .map((p) => ({ p, d: hav(p.lat, p.lon, ...cl) })).sort((a, b) => a.d - b.d || rank(a.p, b.p));
          for (const { p } of cands) {
            const rl = run(l, listOf(l).concat([p])); if (rl.overflow.length) continue; // ① 받는 날이 넘치지 않는다
            const rh = run(h, listOf(h).filter((q) => q !== p)); if (rh.overflow.length) continue; // ① 보내는 날도 넘치지 않는다
            const nh = spare(h, rh), nl = spare(l, rl);
            if (Math.min(nh, nl) <= sh) continue; // ② 빠듯한 쪽이 느슨해진다
            if (Math.abs(nl - nh) >= gap) continue; // ③ 두 날의 차이가 준다
            if (rl.summary.travelMin + rh.summary.travelMin - res[l].summary.travelMin - res[h].summary.travelMin > BALANCE_TRAVEL_MAX) continue; // ④ 이동이 한도보다 많이 늘지 않는다
            if (warn(rl) + warn(rh) > warn(res[l]) + warn(res[h])) continue; // ⑤ 운영 시간 표시가 늘지 않는다
            if (mealsIn(rl) + mealsIn(rh) < mealsIn(res[l]) + mealsIn(res[h])) continue; // ⑥ 끼니가 줄지 않는다(받은 날의 점심 칸이 긴 장소에 밀려 사라지는 옮기기, D-143)
            auto[h] = auto[h].filter((q) => q !== p); auto[l].push(p); res[h] = rh; res[l] = rl; moved = true;
            for (const k of [...dead]) { const [a, b] = k.split(">").map(Number); if (a === h || a === l || b === h || b === l) dead.delete(k); }
            break;
          }
          if (moved) break;
          dead.add(`${h}>${l}`);
        }
        if (!moved) break;
      }
      rest = fillAll(rest); // 가벼워진 날에 들어갈 수 있는 초과분을 한 번 더 넣어 본다
    }
    // (사) 한 덩어리 모으기(4절 4항, D-121): 큰 장소와 그 안쪽 장소(한 덩어리 검수 표의 part)가 서로 다른 날에 놓였으면 같은 날로 모아 본다
    if (open.length > 1) {
      const at = (id) => { for (const di of idxs) { const p = listOf(di).find((q) => q.id === id); if (p) return { di, p, free: open.includes(di) && auto[di].includes(p) && !fixed[p.id] && !isEatery(p) }; } return null; };
      const shift = (p, from, to) => {
        if (!open.includes(to) || shutDay(p, days[to].date)) return false; // ② 받는 날이 열린 날이고 그 곳의 쉬는 날이 아니다(쉬는 날은 ④에도 걸리지만 해 보기 전에 거른다)
        const rt = run(to, listOf(to).concat([p])); if (rt.overflow.length) return false; // ③ 받는 날이 넘치지 않는다
        const rf = run(from, listOf(from).filter((q) => q !== p)); if (rf.overflow.length) return false; // ③ 보내는 날도 넘치지 않는다
        if (warn(rt) + warn(rf) > warn(res[to]) + warn(res[from])) return false; // ④ 운영 시간 표시가 늘지 않는다
        auto[from] = auto[from].filter((q) => q !== p); auto[to].push(p); res[from] = rf; res[to] = rt; return true;
      };
      const kids = idxs.flatMap((di) => listOf(di)).filter((p) => p.part && p.part.id).sort(rank); // 안쪽 장소: 점수가 높은 것부터
      const tied = (q, di) => listOf(di).some((x) => x !== q && ((x.part && x.part.id === q.id) || (q.part && q.part.id === x.id))); // 그날에 제 짝(큰 장소나 안쪽 장소)이 있는 곳
      // 받는 날이 차 있으면 그날의 다른 자동 배정 장소 하나와 맞바꿔 본다(보내는 날의 중심에 가까운 것부터, 같으면 점수가 낮은 것부터)
      const swap = (p, from, to) => {
        if (!open.includes(to) || shutDay(p, days[to].date)) return false;
        const cf = center(from);
        const cands = auto[to].filter((q) => !fixed[q.id] && !isEatery(q) && !tied(q, to) && !(q.part && q.part.id === p.id) && !(p.part && p.part.id === q.id) && !shutDay(q, days[from].date))
          .map((q) => ({ q, d: hav(q.lat, q.lon, ...cf) })).sort((x, y) => x.d - y.d || rank(y.q, x.q));
        for (const { q } of cands) {
          const rt = run(to, listOf(to).filter((x) => x !== q).concat([p])); if (rt.overflow.length) continue;
          const rf = run(from, listOf(from).filter((x) => x !== p).concat([q])); if (rf.overflow.length) continue;
          if (warn(rt) + warn(rf) > warn(res[to]) + warn(res[from])) continue;
          auto[from] = auto[from].filter((x) => x !== p).concat([q]); auto[to] = auto[to].filter((x) => x !== q).concat([p]); res[from] = rf; res[to] = rt; return true;
        }
        return false;
      };
      let joined = false;
      for (const c of kids) {
        const a = at(c.id), b = at(c.part.id); if (!a || !b || a.di === b.di) continue;
        const held = kids.some((k) => k !== c && k.part.id === c.part.id && (at(k.id) || {}).di === b.di); // 큰 장소 곁에 이미 다른 안쪽 장소가 있으면 큰 장소는 옮기지 않는다
        if (a.free && shift(c, a.di, b.di)) { joined = true; continue; } // 안쪽 장소를 큰 장소의 날로
        if (b.free && !held && shift(b.p, b.di, a.di)) { joined = true; continue; } // 큰 장소를 안쪽 장소의 날로
        if (a.free && swap(c, a.di, b.di)) { joined = true; continue; } // 안쪽 장소를 큰 장소의 날의 다른 곳과 맞바꾼다
        if (b.free && !held && swap(b.p, b.di, a.di)) joined = true; // 큰 장소를 안쪽 장소의 날의 다른 곳과 맞바꾼다
      }
      if (joined) rest = fillAll(rest); // 가벼워진 날에 들어갈 수 있는 초과분을 한 번 더 넣어 본다
    }
    const shutAll = (p) => open.length > 0 && open.every((di) => shutDay(p, days[di].date)); // 그 여행지의 열린 날 모두가 쉬는 날이다
    // 영업시간에 맞는 자리 없음(6·8항, D-110): 마지막 일정의 어느 열린 날에 더해도 그 곳이 그날 영업이 끝난 뒤에 닿는다(쉬는 날은 건너뛴다). 식당은 끼니 규칙의 이유를 따른다
    const lateAll = (p) => !isEatery(p) && open.length > 0 && open.every((di) => shutDay(p, days[di].date) || run(di, listOf(di).concat([p])).afterHours.includes(p.id));
    const mealFree = open.some((di) => slotsOf(di) > res[di].items.filter((it) => it.kind === "place" && it.meal).length); // 식당이 차지하지 않은 끼니 칸이 남은 열린 날이 있다
    overflow.push(...rest.sort(rank).map((p) => ({ id: p.id, reason: shutAll(p) ? "쉬는 날" : isEatery(p) && open.length > 0 && !mealFree ? "끼니 칸이 모자람" : lateAll(p) ? REASON_HOURS : "시간 부족" })));
  }
  overflow.push(...preLost); // 떠나기 전 구간에 들지 못한 곳(D-165): 날이 있는 여행지의 초과분 뒤에, 날짜 순으로
  // 날짜를 받지 못한 여행지의 고른 곳(4절 8항, D-108): 놓을 날이 없으므로 초과분에 이유와 함께 남긴다. 날이 있는 여행지의 초과분 뒤에, 입력의 여행지 순서대로, 여행지 안에서는 점수가 높은 순
  for (const [cityId, list] of Object.entries(placesByCity)) {
    if (cityId === "__all" || byCityDays[cityId] || !Array.isArray(list)) continue;
    overflow.push(...list.filter((p) => !planned.has(p.id)).sort(rank).map((p) => ({ id: p.id, reason: REASON_NO_DAY })));
  }
  // 늦은 출발(4절 6항, D-141): 하루가 덜 차서 항목 사이에 뜬 시간이 생긴 날은 그날의 시작(이동일은 떠나는 시각)을 LATE_START_STEP분씩, lateStart분까지 늦춰 다시 놓아 본다.
  // 놓인 장소가 같고, 끼니가 줄지 않고, 영업시간 표시와 예약 시각에 늦는 시간이 늘지 않으면서 뜬 시간이 LATE_START_GAIN분 넘게 주는 가장 이른 시작을 쓴다.
  // 뜬 시간이 늘지 않으면서 저녁 시작이 선호 시각(20:00, D-143)에 더 가까워지는 시작이 있으면 그쪽을 쓴다.
  // 영업시간을 모르는 실내 장소(assumesHours, D-147)가 10:00 전에 시작하는 날도 늦춰 본다: 그런 곳이 줄고 뜬 시간이 늘지 않으면 쓴다. 19:00을 넘겨 끝나는 그런 곳이 늘면 쓰지 않는다.
  // 이동일은 떠나는 시각이 늦어질수록 도착이 늦어지므로 LATE_START_MOVE_MAX분까지만 늦춘다(D-145).
  // 도착 시각이 시작을 정하는 첫날은 늦추지 않는다. 사용자가 떠나는 시각이나 돌아오는 시각을 정한 날과 떠나기 전 구간이 있는 날도 늦추지 않는다(D-165). lateStart가 0이면(기본값) 하지 않는다
  if (lateStart > 0) {
    const gapsOf = (r, w) => { let g = 0, t = toMin(w.start); for (const it of r.items) { g += Math.max(0, it.start - t - ((it.kind === "place" && it.travel && it.travel.min) || 0)); t = it.end; } return g; }; // 시작부터 항목 사이에 뜬 시간(이동 시간은 뺀다)
    const dinPrefer = mealSlots(meals || []).find((sl) => sl.kind === "dinner").prefer;
    const dinnerOff = (r) => { const d = r.items.find((it) => it.meal === "dinner"); return d ? Math.abs(d.start - dinPrefer) : 0; }; // 저녁 시작이 선호 시각에서 떨어진 정도(분)
    const softIds = (di) => new Set(listOf(di).filter(assumesHours).map((p) => p.id));
    const shape = (r, sf) => { const sp = r.items.filter((it) => it.kind === "place" && it.flag === "no_hours" && !it.fixed && sf.has(it.id)); // 영업시간을 모르는 실내 장소(D-147)
      return { ids: r.items.filter((it) => it.kind === "place").map((it) => it.id).sort().join(","), meals: r.items.filter((it) => it.kind === "meal" || it.meal).length,
        closed: r.items.filter((it) => it.flag === "closed_or_short" || it.flag === "closed_then").length, late: r.items.reduce((a, it) => a + (it.lateMin || 0) + (it.overMin || 0), 0),
        early: sp.filter((it) => it.start < ASSUME_OPEN[0]).length, after: sp.filter((it) => it.end > ASSUME_OPEN[1]).length }; };
    const legSet = (x) => !!(x && x.set && Number.isFinite(x.at));
    for (let di = 0; di < days.length; di++) {
      if (!res[di].items.length) continue;
      if (pre[di] || legSet(days[di].move) || legSet(days[di].back)) continue;
      const sf = softIds(di), a = shape(res[di], sf); let bestG = gapsOf(res[di], win[di]), bestD = dinnerOff(res[di]), bestE = a.early;
      if (bestG < LATE_START_STEP && !bestE) continue;
      let pick = null;
      const cap = win[di].move ? Math.min(lateStart, LATE_START_MOVE_MAX) : lateStart;
      for (let s = LATE_START_STEP; s <= cap; s += LATE_START_STEP) {
        const w = dayWindow(days[di], toHHMM(toMin(dayStart) + s), dayEnd);
        if (w.start === win[di].start || toMin(w.start) >= toMin(w.end)) continue;
        const r = run(di, listOf(di), w), b = shape(r, sf), g = gapsOf(r, w);
        if (b.ids !== a.ids || b.meals < a.meals || b.closed > a.closed || b.late > a.late || b.after > a.after || b.early > bestE) continue;
        const dOff = dinnerOff(r);
        // 뜬 시간이 LATE_START_GAIN분 넘게 준다 / 뜬 시간이 늘지 않으면서 실내 장소의 이른 시작이 준다(D-147) / 뜬 시간이 같으면 저녁 시작이 선호 시각에 가까운 쪽
        if (g <= bestG - LATE_START_GAIN || (g <= bestG && b.early < bestE) || (g <= bestG && dOff < bestD)) { pick = { r, w }; bestG = Math.min(bestG, g); bestD = dOff; bestE = b.early; }
      }
      if (pick) { res[di] = pick.r; win[di] = pick.w; }
    }
  }
  // 돌아가는 이동(4절 3항, D-148): 그날의 마지막 장소에서 그날의 시작점(origin)까지가 도보가 아니고 RETURN_MIN분 이상이면 마지막 항목 뒤에 붙인다(추정).
  // 알리는 블록이다: 놓인 장소와 시각을 바꾸지 않고 하루 마감도 보지 않는다. 당일치기 날(돌아오는 이동이 따로 있다)과 마지막 날(출국 블록이 뒤따른다)에는 붙이지 않는다
  const retOf = (d, di, r) => {
    if (win[di].back || d.edge === "depart" || d.edge === "both" || !r.items.length || !d.origin || d.origin.lat == null || d.origin.lon == null) return {};
    const last = [...r.items].reverse().find((it) => it.kind === "place"), p = last && listOf(di).find((q) => q.id === last.id);
    if (!p) return {};
    const tr = tf(d.cityId)(p, d.origin), min = tr ? Math.round(Number(tr.min)) : NaN;
    if (!Number.isFinite(min) || min < RETURN_MIN || tr.mode === "walk") return {};
    const start = r.items[r.items.length - 1].end;
    return { ret: { start, end: start + min, from: p.id, travel: tr } }; // travel: 그 구간의 E3 값(항목의 travel과 같은 꼴)
  };
  // 떠나기 전 구간이 있는 날(D-165): 그 구간의 항목을 앞에 두고 하루 요약을 두 구간의 합으로 적는다. 이동 블록에 앞에 오는 항목 수(lead)와 떠나는 곳의 출발 자리(origin)를 적는다
  const joined = (pr, r0, w) => { const b = r0.summary, travelMin = pr.travelMin + b.travelMin, len = Math.max(1, Math.max(0, pr.dep - pr.start) + Math.max(0, toMin(w.end) - toMin(w.start)));
    return { ...r0, items: pr.items.concat(r0.items), summary: { ...b, places: pr.places + b.places, travelMin, walkM: pr.walkM + b.walkM, start: pr.start, travelShare: Math.round(travelMin / len * 100) / 100, warn: travelMin / len > TRAVEL_SHARE_MAX } }; };
  const out = days.map((d, di) => { const now = new Set(listOf(di).map((p) => p.id)); const { afterHours: _a, ...r0 } = res[di]; const pr = pre[di], lead = pr ? pr.items.length : 0, r1 = lead ? joined(pr, r0, win[di]) : r0;
    const mv = win[di].move ? { move: lead ? { ...win[di].move, lead, ...(d.move.origin ? { origin: d.move.origin } : {}) } : win[di].move } : {};
    return { date: d.date, cityId: d.cityId, origin: d.origin, ...r1, overflow: (pr ? pr.lost : []).concat(first[di].filter((id) => !now.has(id))), ...mv, ...backOf(d, win[di], { summary: r0.summary, items: r1.items }, { dayStart, dayEnd, meals }), ...retOf(d, di, r0) }; });
  return { days: out, overflow };
}

/** 하루를 다시 계산해도 그대로 두는 값: 그날의 도시 사이 이동 카드(intercity), 당일치기 날의 돌아오는 이동 카드(intercityBack, D-131), 첫날의 입국 블록(arrival)과 마지막 날의 출국 블록(departure, D-140) */
export const keepLegs = (d) => ({ ...(d && d.intercity ? { intercity: d.intercity } : {}), ...(d && d.intercityBack ? { intercityBack: d.intercityBack } : {}), ...(d && d.arrival ? { arrival: d.arrival } : {}), ...(d && d.departure ? { departure: d.departure } : {}) });
/** 입국 뒤 시내로 나오기까지의 절차 시간(분, 추정. D-111)과 출국편 출발 전에 공항에 닿아 있어야 하는 시간(분, 추정. D-140: 국제선 2시간 30분) */
export const ARRIVE_PROC_MIN = 60, AIRPORT_BEFORE_MIN = 150;
/**
 * 늦은 출발(4절 6항, D-141. 값은 모두 추정): 덜 찬 날의 시작을 늦추는 한도(분), 늦춰 보는 간격(분), 늦춘 시작을 쓰려면 줄어야 하는 뜬 시간(분).
 * 한도 120분은 하루 시작이 09:00이면 11:00까지다. 그보다 늦게 나서는 하루는 만들지 않는다
 */
export const LATE_START_MAX = 120, LATE_START_STEP = 30, LATE_START_GAIN = 15;
/** 이동일(도시 사이 이동 블록이 있는 날)에 떠나는 시각을 늦추는 한도(분, 추정. D-145): 1시간. 더 늦추면 낮에 도착하는 날이 줄어든다 */
export const LATE_START_MOVE_MAX = 60;
/** 돌아가는 이동 블록을 붙이는 기준(분, 추정. 4절 3항, D-148): 그날의 마지막 장소에서 시작점까지가 도보가 아니고 이 값 이상일 때 */
export const RETURN_MIN = 20;

const KEEP_TRIES = 64; // 머무는 시간을 늘려 넘친 날에서 뺄 곳의 조합을 살피는 상한(E4 4절 9항, D-095). 자동 배정된 다른 곳이 6곳 이하면 모든 조합이 63개 이하다

/**
 * 수정 뒤 걸린 날만 다시 계산한다(E4 4절 9항 "수정 뒤 다시 계산의 세부 규칙", D-094). 지난 일정(prev)의 다른 날은 항목과 시각을 그대로 둔다.
 * edit: {kind: "remove"|"dwell"|"fixed", id} | {kind: "move", id, date} | {kind: "leg", date}(그 날의 떠나는 시각을 바꿨다, D-165. 바꾼 값은 days의 move.at·back.at으로 넘긴다). 수정을 반영한 뒤의 계획 값을 넘긴다.
 *  - prev: 지난 일정 {days, overflow}. days: 지금의 날 목록(generate의 days와 같은 꼴. 걸린 날의 도시·출발지·시작과 마감, 이동일의 이동 블록(move)을 여기서 읽는다)
 *  - selection: 고른 장소 id. assigned: 사용자가 날짜를 정한 장소 {날짜: [id]}(잠근 장소는 있던 날에 더해서 넘긴다). getPlace(id), destOf(p) → 여행지 id
 *  - dwellOverrides, fixed, travelFor, meals, dayStart, dayEnd, scoreOf: generate와 같다
 * 걸린 날: 빼기·머무는 시간·예약 시각은 그 장소가 있던 날, 옮기기는 받는 날과 보내는 날, 떠나는 시각은 그 날. 그 장소가 날짜에 없었으면(초과분, 새로 담은 곳) 옮기기의 받는 날 말고는 걸린 날이 없다.
 * 반환 {itinerary, changed: [다시 계산한 날짜], entered: [{id, date}], moved: [{id, from, to}], lost: [id], landed}
 *  - entered: 지난 초과분에서 날짜에 든 곳, moved: 다른 날로 옮겨진 곳, lost: 날짜에 있다가 초과분으로 간 곳. 셋 다 수정한 곳 자신은 뺀다
 *  - landed: 옮기기에서는 옮긴 곳이 받는 날에 들었는가. 머무는 시간·예약 시각에서는 바꾼 곳이 그 날에 남았는가(들지 못해 초과분으로 가면 false). 빼기와 날짜에 없던 곳은 null
 * 떠나는 시각(D-165): 그 날에 있던 곳만으로 다시 놓는다. 창이 줄어 들지 못하는 곳은 자동 배정 장소부터 빠진다. 빠진 곳이 없으면 그 도시의 지난 초과분을 넣어 본다(그 날에 있던 곳이 모두 남을 때만 쓴다).
 * 떠나는 곳(days의 move.from)의 장소는 어느 수정에서나 그 날의 곳으로 지킨다(떠나기 전 구간에 놓인다).
 * 머무는 시간은 그 날의 순서를 지킨다. 늘려서 넘치면 바꾼 곳을 두고 자동 배정된 다른 곳을 가장 적게, 점수가 낮은 것부터 뺀다(D-095, 아래 keepOrder)
 * 새로 빠진 곳의 이유는 "시간 부족"이고, 걸린 날의 끼니 칸이 모자라 들지 못한 식당만 "끼니 칸이 모자람"(D-100), 걸린 날에서 영업이 끝난 뒤에 닿아 들지 못한 곳만 "영업시간에 맞는 자리 없음"이다(D-110)
 */
export function regenerateEdit(edit, { prev, days, selection, assigned = {}, getPlace, destOf = (p) => p.city, dwellOverrides = {}, fixed = {}, travelFor, meals, dayStart, dayEnd, scoreOf = () => 0, lateStart = 0 }) {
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
    const fromId = d0.move && d0.move.from, lead = fromId ? places.filter((p) => (destOf(p) || p.city) === fromId).map((p) => p.id) : []; // 떠나는 곳의 장소(D-165)
    const r = generate({ days: [day], placesByCity: { __all: new Map(places.map((p) => [p.id, p])), [d0.cityId]: places }, assigned: { [date]: order || [...new Set(pins.concat(lead))] }, dwellOverrides, fixed, travelFor, meals, dayStart, dayEnd, scoreOf, lateStart, destOf });
    return { day: r.days[0], kept: idsOf(r.days[0]), why: r.overflow };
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
  const full = new Set(); // 걸린 날의 끼니 칸이 모자라 그 날에 들지 못한 식당(4절 8·9항, D-100). 그 날에 있던 곳과 수정한 곳만 본다(빈 시간에 넣어 본 후보는 있던 날의 이유를 따른다)
  const late = new Set(); // 걸린 날에서 그날 영업이 끝난 뒤에 닿아 들지 못한 곳(4절 6·8항, D-110). full과 같은 범위만 본다
  const put = (date, res) => { replaced.set(date, res.day); const mine = new Set(idsOf(prevDay(date)).concat([x])); for (const o of res.why) { if (!mine.has(o.id)) continue; if (o.reason === "끼니 칸이 모자람") full.add(o.id); else if (o.reason === REASON_HOURS) late.add(o.id); } };
  if (edit.kind === "remove") { if (s) put(s, refill(s, members(s), candOf(prevOver, cityOf(s)))); }
  else if (edit.kind === "dwell") { if (s) put(s, keepOrder(s, idsOf(src).filter((id) => sel.has(id)))); }
  else if (edit.kind === "fixed") { if (s) { const mem = idsOf(src).filter((id) => sel.has(id)); put(s, runDay(s, mem, { pins: (assigned[s] || []).filter((id) => mem.includes(id)) })); } }
  else if (edit.kind === "move") {
    const t = edit.date;
    if (t && t === s) landed = true;
    else if (t) {
      const mem = members(t); const rt = runDay(t, mem.concat([x]), { pins: [...new Set((assigned[t] || []).filter((id) => mem.includes(id)).concat([x]))] });
      put(t, rt); landed = rt.kept.includes(x);
      if (s) put(s, refill(s, members(s), candOf(mem.filter((id) => !rt.kept.includes(id)).concat(prevOver), cityOf(s)))); // 받는 날에서 밀려난 곳을 보내는 날의 빈 시간에 넣어 본다
    }
  } else if (edit.kind === "leg") {
    const t = edit.date, was0 = t ? prevDay(t) : null;
    if (was0) {
      const mem = idsOf(was0).filter((id) => sel.has(id));
      const r1 = runDay(t, mem, { pins: (assigned[t] || []).filter((id) => mem.includes(id)) });
      const cands = r1.kept.length === mem.length ? candOf(prevOver, cityOf(t)) : [];
      const r2 = cands.length ? runDay(t, r1.kept.concat(cands), { pins: r1.kept }) : null;
      put(t, r2 && r2.kept.length > r1.kept.length && r1.kept.every((id) => r2.kept.includes(id)) ? r2 : r1);
    }
  } else throw new Error(`모르는 수정 종류: ${edit.kind}`);
  const newDays = prev.days.map((d) => { const nd = replaced.get(d.date); return nd ? { ...nd, ...keepLegs(d) } : d; });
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
    itinerary: { ...prev, days: newDays, overflow: over.map((id) => ({ id, reason: reason.get(id) || (full.has(id) ? "끼니 칸이 모자람" : late.has(id) ? REASON_HOURS : "시간 부족") })) },
    changed: [...replaced.keys()],
    entered: [...now].filter(([id]) => id !== x && !was.has(id)).map(([id, date]) => ({ id, date })),
    moved: [...now].filter(([id, date]) => id !== x && was.has(id) && was.get(id) !== date).map(([id, date]) => ({ id, from: was.get(id), to: date })),
    lost: dropped.filter((id) => id !== x),
    landed,
  };
}
