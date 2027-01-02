// 2판 숙박 모드에 보일 값을 만드는 순수 함수(T-078 6단계). DOM과 네트워크를 모른다(규칙 11). 테스트는 tests/app/ui2_stay.test.js
// docs/03-screen-flow.md 2판 "숙박 모드"·4.1·4.5, docs/04-design-rules.md 2판 5절(박 수 조절, 도시 줄)·6절(숙박 모드 지도)·9절(표기).
// 1판에서 복사(T-078)한 계산: state/plan.js lodgingCheck(박 수 합계와 기간), screens/s4_arrange.js의 숙박 구역(e2.lodgingZones, 고른 장소 중심),
// components/trip_alts.js의 전체 일정 대안 표기(순서와 일수, 구간, 이동 시간 합, 4시간 넘는 구간과 들를 만한 곳, 일수보다 많이 고른 여행지).
// T-078 8단계: 숙박 구역 고르기(1판 S4의 추천 구역 칩, 최대 3곳 → setLodging)를 되살렸다(zoneChoices, zonePatch, zoneReason, zoneNone, zoneHint).
import { lodgingZones } from "../engines/e2.js";
import { modeKo } from "../engines/e3.js";
import { MOVE_ALLOW_MIN } from "../engines/e4.js";
import { fmtMinutes, fmtDistance } from "../util/format.js";
import { nightsText, towardKo, onwardLabel } from "./model.js";

/** 박 수의 범위. 1판 S4 숙박 일수 입력과 같다(min 0, max 30) */
export const NIGHTS_MIN = 0, NIGHTS_MAX = 30;
/** 박 수 단추가 듣지 않는 이유(T-116): 줄이기(dir -1)는 당일(0박)에서, 늘리기(dir 1)는 30박에서 멈춘다. 멈추지 않으면 "" */
export const nightsStop = (n, dir) => (dir < 0 && Number(n) <= NIGHTS_MIN ? "당일(0박)이라 더 줄일 수 없습니다." : dir > 0 && Number(n) >= NIGHTS_MAX ? `한 여행지는 ${NIGHTS_MAX}박까지 정할 수 있습니다.` : "");
/** 추천 기준 이름(1판 trip_alts.js의 BALANCE_KO) */
export const BALANCE_KO = { landmark: "대표 명소 중심", balance: "균형", other: "취향 중심" };
/** 대안의 추정 시간 안내(1판 trip_alts.js의 ESTIMATE_NOTE를 2판 태그 표기에 맞춤. 문서 03 4절: 대안에도 적는다) */
export const ALT_ESTIMATE_NOTE = "추정이 붙은 시간은 거리로 어림한 값이며 실제 시간표가 아닙니다. 운행 여부와 시간을 직접 확인하세요.";
/**
 * 1판 S4 숙박 탭의 제안 일수 설명을 한 줄로(개발용 문구 없이). 강도의 하루 활동 시간(activeMin, 분. D-141)을 받는다. 숫자가 아니면(전의 하루 곳 수) 시간 없이 적는다.
 * edge: 이 여행에서 첫·마지막 여행지의 최소 일수(D-151) 때문에 제안 박 수가 달라졌으면 그 까닭을 한 문장 더한다.
 * auto: 자동으로 당일치기로 잡은 여행지가 있으면(D-161) 그 기준과 되돌리는 방법을 한 문장씩 더한다
 */
export const stayWhy = (activeMin = 0, edge = false, auto = false) => `정하지 않은 박 수는 알려진 곳 수에 비례한 제안이고, 고른 곳을 보는 데 날이 더 필요한 곳은 늘립니다${activeMin >= 60 ? `(하루 활동 ${fmtMinutes(activeMin)} 기준)` : ""}.`
  + (edge ? " 입국한 날이나 출국하는 날 하루만으로는 볼 시간이 없는 첫·마지막 여행지에는 하루를 더 두었습니다." : "")
  + (auto ? " 숙소를 덜 옮기도록, 편도 2시간 안에 더 유명하고 교통과 숙소가 좋은 여행지가 있는 곳은 그곳에 묵으면서 당일치기로 다녀오게 잡았습니다. 묵으려면 그 여행지의 박 수를 늘리세요." : "");

/** 이름 여럿을 짧게: 둘까지는 모두, 그보다 많으면 "세고비아, 톨레도 외 1곳" */
const nameList = (names = []) => (names.length <= 2 ? names.join(", ") : `${names.slice(0, 2).join(", ")} 외 ${names.length - 2}곳`);
/** 받침에 따라 조사를 고른다(tripmodel.josa와 같은 규칙. 한글로 끝나지 않으면 받침 없는 쪽) */
const particle = (word, withB, withoutB) => { const c = String(word || "").charCodeAt(String(word || "").length - 1); return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? withB : withoutB; };
/**
 * 도시 줄의 까닭 글(D-161): 왜 그곳에 묵는지(또는 왜 당일치기인지)와 왜 그 박 수인지를 짧게 한 줄로("세고비아를 다녀오는 본거지 · 알려진 곳이 많아(121곳) 길게 · 당일치기 1일 포함").
 * 박 수의 까닭은 제안이 그렇게 나온 가장 큰 까닭 하나만 적는다: 고른 곳에 필요한 날 > 입국·출국하는 날의 하루 > 알려진 곳 수. 여행지가 하나뿐이면 적지 않는다.
 * a: { order: 여행 순서, stayOrder: 묵는 여행지 순서, tripPlan: e2.dayTripPlan의 값({bases, auto, legs, tight, why, peer}),
 *      days: 묵는 여행지별 일수(당일치기 날 포함), need: 고른 곳에 필요한 일수, plain: 알려진 곳 수로만 나눈 일수, fixed: {일수를 정한 여행지: 일수},
 *      tripCount: {본거지: 당일치기 수}, edgeMin: {첫·마지막 여행지: 최소 일수}, known: {여행지: 알려진 곳 수},
 *      nights: {여행지: 박 수}(하루만 받은 마지막 여행지는 0박이다: 그때는 "묵음" 대신 "따로 들름"으로 적는다) }
 * 들렀다 가기(D-163): pass({들렀다 가는 곳: {from: 앞 숙박지, to: 다음 숙박지}}, e2.onwardTrips의 값), passLegs({들렀다 가는 곳: {in: 앞 숙박지에서 오는 구간, out: 다음 숙박지로 가는 구간}}).
 *   들렀다 가는 곳은 "말라가에서 그라나다로 가는 길에 들르도록 정함 · 말라가에서 버스 등 1시간 10분 · 그라나다까지 버스 등 1시간 50분", 다음 숙박지에는 "네르하에 들렀다 오는 날 1일 포함"을 더한다.
 *   tripCount는 돌아오는 당일치기와 들렀다 가는 곳을 합친 수다(그 여행지의 날에 얹힌 날 수)
 * nameOf(id): 여행지 이름, legText(leg): 구간 글("기차 25분"). 돌려주는 값: {여행지: 글}(적을 것이 없는 여행지는 들어 있지 않다)
 */
export function stayReasons(a = {}, nameOf = (id) => id, legText = (l) => `${modeKo(l.mode)} ${fmtMinutes(l.min)}`) {
  const order = a.order || [], stays = a.stayOrder || order, tp = a.tripPlan || {}, bases = tp.bases || {}, auto = tp.auto || {}, legs = tp.legs || {}, tight = tp.tight || {}, why = tp.why || {}, peer = tp.peer || {};
  const days = a.days || {}, need = a.need || {}, plain = a.plain || {}, fixed = a.fixed || {}, tripCount = a.tripCount || {}, edgeMin = a.edgeMin || {}, known = a.known || {}, nights = a.nights || {};
  const pass = a.pass || {}, passLegs = a.passLegs || {};
  const out = {};
  for (const id of order) {
    const base = bases[id];
    if (base != null && pass[id]) { // 들렀다 가는 곳(D-163)
      const fn = nameOf(pass[id].from), tn = nameOf(pass[id].to), pl = passLegs[id] || {};
      out[id] = [`${fn}에서 ${towardKo(tn)} 가는 길에 들르도록 정함`, pl.in ? `${fn}에서 ${legText(pl.in)}` : "", pl.out ? `${tn}까지 ${legText(pl.out)}` : ""].filter(Boolean).join(" · ");
      continue;
    }
    if (base != null) { // 당일치기 여행지
      const bn = nameOf(base), l = legs[id] ? legText(legs[id]) : "";
      out[id] = auto[id] ? `${bn}에서 ${l}이라 묵지 않고 다녀옴 · 묵으려면 박 수를 늘리세요`
        : ["당일치기로 직접 정함", l ? (tight[id] ? `가장 가까운 묵는 곳 ${bn}에서도 ${l}` : `${bn}에서 ${l}`) : ""].filter(Boolean).join(" · ");
      continue;
    }
    if (!stays.includes(id)) continue;
    const stops = order.filter((x) => pass[x] && pass[x].to === id).map(nameOf); // 이 여행지로 오는 길에 들르는 곳(D-163)
    const parts = [], trips = order.filter((x) => bases[x] === id && !pass[x]).map(nameOf), k = fixed[id] == null ? num(tripCount[id]) : 0, pn = peer[id] != null ? nameOf(peer[id]) : "";
    const stop = nights[id] != null && Number(nights[id]) === 0, sleep = stop ? "따로 들름" : "묵음", apart = stop ? "따로 들름" : "따로 묵음"; // 0박인 마지막 여행지는 자지 않는다
    // 왜 여기에 묵는가
    if (trips.length) parts.push(`${nameList(trips)}${particle(trips.length <= 2 ? trips[trips.length - 1] : "곳", "을", "를")} 다녀오는 본거지`);
    else if (why[id] === "island") parts.push(`섬이라 ${sleep}`);
    else if (why[id] === "far" && order.length > 1) parts.push(`편도 2시간 안에 더 큰 본거지가 없어 ${sleep}`);
    else if (why[id] === "peer" && pn) parts.push(`${pn}${particle(pn, "과", "와")} 가깝지만 규모가 비슷해 ${apart}`);
    else if (why[id] === "picks") parts.push(`고른 곳이 당일치기 하루에 들지 않아 ${sleep}`);
    else if (why[id] === "noday" && pn) parts.push(`${pn}에서 다녀올 날이 없어 ${sleep}`);
    // 왜 그 박 수인가
    if (fixed[id] != null) parts.push("박 수를 직접 정함");
    else if (stays.length > 1) {
      const own = Math.max(0, num(days[id]) - k), po = Math.max(0, num(plain[id]) - k), kn = num(known[id]), nd = num(need[id]), em = num(edgeMin[id]);
      if (nd > 0 && nd >= own && nd > po) parts.push(`고른 곳을 보는 데 ${nd}일 필요`);
      else if (em > 0 && own < em) parts.push("남는 날이 없어 하루뿐"); // 최소 일수를 받지 못했다(화면의 흙빛 줄이 따로 알린다, edgeShortNotes)
      else if (em > 0 && own === em && po < em) parts.push(id === stays[0] ? "입국한 날을 빼고 볼 하루를 더함" : "출국하는 날을 빼고 볼 하루를 더함");
      else if (own >= 2) parts.push(kn > 0 ? `알려진 곳이 많아(${kn}곳) 길게` : "남는 날을 더 받음");
      else if (own === 1) parts.push(kn > 0 ? `알려진 곳 수(${kn}곳)에 맞춘 하루` : "하루");
      if (k - stops.length > 0) parts.push(`당일치기 ${k - stops.length}일 포함`);
    }
    if (stops.length) parts.push(`${nameList(stops)}에 들렀다 오는 날 ${stops.length}일 포함`);
    if (parts.length) out[id] = parts.join(" · ");
  }
  return out;
}

const num = (v) => Math.max(0, Number(v) || 0);
const dur = (min) => fmtMinutes(Math.max(0, Math.round(Number(min) || 0)));

/**
 * 숙박 합계와 기간 일치(1판 state/plan.js lodgingCheck의 2판 판). 1판은 숙박 탭에서 정한 값만 더했고(정하지 않은 여행지는 0),
 * 2판은 화면의 박 수(정한 값, 없으면 제안 값 = controller.nightsOf)를 더한다. 기간의 박 수는 1판처럼 날 수 − 1.
 * @returns {{nights: number, need: number, ok: boolean}}
 */
export function stayTotals(order = [], nightsOf = () => 0, dayCount = 0) {
  const nights = order.reduce((s, id) => s + num(nightsOf(id)), 0);
  const need = Math.max(0, (Number(dayCount) || 0) - 1);
  return { nights, need, ok: nights === need };
}

/**
 * 박 수 띠(문서 04 5절): 한 칸이 하룻밤, 도시별로 묶는다(박 수 0인 도시는 칸이 없다). 기간(need)보다 넘친 칸은 over(흙빛).
 * 모자라면 끝에 빈 칸 묶음(cityId null)을 둔다. 칸의 key는 "도시:몇째 밤"이라 박 수를 바꿔도 남은 칸은 그대로다(새 칸만 자란다).
 * @returns {Array<{cityId: string|null, cells: Array<{key: string, over?: boolean, empty?: boolean}>}>}
 */
export function nightBand(order = [], nightsOf = () => 0, need = 0) {
  const groups = [];
  let idx = 0;
  for (const id of order) {
    const n = num(nightsOf(id)); if (!n) continue;
    const cells = [];
    for (let i = 0; i < n; i++, idx++) cells.push({ key: `${id}:${i}`, over: idx >= need });
    groups.push({ cityId: id, cells });
  }
  if (idx < need) {
    const cells = [];
    for (let i = idx; i < need; i++) cells.push({ key: `empty:${i}`, empty: true });
    groups.push({ cityId: null, cells });
  }
  return groups;
}

/**
 * 그 여행지의 숙박 구역(도시 줄과 지도의 원). 1판 S4에서 복사(T-078): 그 여행지에서 고른 장소의 중앙값에서 1.5km 안(섬은 거리 제한 없음),
 * 숙박 수 순(e2.lodgingZones)의 1위. 1판 S4에서 구역을 골라 두었으면(lodging.zone) 그 구역을 쓴다(일정 생성의 출발점이 그 구역이다).
 * city: 도시 레코드(districts), picks: 그 여행지에서 고른 장소({lat, lon}), lodging: plan.lodging[도시].
 * 돌려주는 값: {zone: {id, name, lat, lon} | null, chosen, why}. why는 구역이 없을 때 "far"(고른 곳 가까이에 없음) 또는 "data"(구역 자료 없음)
 */
export function stayZone(city, picks = [], lodging = {}) {
  if (!city) return { zone: null, chosen: false, why: "data" };
  const ds = city.districts || [];
  const l = lodging || {};
  if (l.zone) {
    const d = ds.find((x) => x.id === l.zone);
    const lat = Number.isFinite(l.zoneLat) ? l.zoneLat : d && d.lat, lon = Number.isFinite(l.zoneLon) ? l.zoneLon : d && d.lon;
    if (Number.isFinite(lat) && Number.isFinite(lon)) return { zone: { id: l.zone, name: l.zoneName || (d && d.n) || null, lat, lon }, chosen: true, why: null };
  }
  const pts = (picks || []).filter((p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lon));
  const top = lodgingZones(city, pts).zones[0];
  const d = top && ds.find((x) => x.id === top.id);
  if (d) return { zone: { id: d.id, name: top.name || null, lat: d.lat, lon: d.lon }, chosen: false, why: null };
  return { zone: null, chosen: false, why: ds.length ? "far" : "data" };
}

/**
 * 숙박 구역 고르기(T-078 8단계, 1판 S4 숙박 탭의 추천 구역 칩에서 복사): 그 여행지에서 고른 장소(없으면 도시 중심)의 중앙값에서 1.5km 안(섬은 거리 제한 없음),
 * 숙박 수 순 최대 3곳(e2.lodgingZones, 1판과 같은 목록과 차례). 골라 둔 구역(lodging.zone)은 chosen이고, 고른 장소가 바뀌어 지금 목록 밖이면 끝에 붙인다(extra).
 * city: 도시 레코드(districts), picks: 그 여행지에서 고른 장소({lat, lon}), lodging: plan.lodging[도시].
 * 돌려주는 값: {zones: [{id, name, lat, lon, lodging, dist, chosen, extra}], chosenId, focus: "picks"|"center", why: null|"far"|"data"}
 * why는 목록이 비었을 때의 이유: "far"(구역 자료는 있으나 1.5km 안에 없음), "data"(그 도시에 구역 자료가 없음)
 */
export function zoneChoices(city, picks = [], lodging = {}) {
  if (!city) return { zones: [], chosenId: null, focus: "center", why: "data" };
  const ds = city.districts || [], l = lodging || {};
  const pts = (picks || []).filter((p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lon));
  const zones = lodgingZones(city, pts).zones.map((z) => {
    const d = ds.find((x) => x.id === z.id) || {};
    return { id: z.id, name: z.name || null, lat: d.lat, lon: d.lon, lodging: z.lodging, dist: z.dist, chosen: !!l.zone && l.zone === z.id, extra: false };
  }).filter((z) => Number.isFinite(z.lat) && Number.isFinite(z.lon));
  if (l.zone && !zones.some((z) => z.chosen)) {
    const sz = stayZone(city, pts, l);
    const d = ds.find((x) => x.id === l.zone);
    if (sz.chosen) zones.push({ ...sz.zone, lodging: d ? d.lodging : null, dist: null, chosen: true, extra: true });
  }
  return { zones, chosenId: l.zone || null, focus: pts.length ? "picks" : "center", why: zones.length ? null : ds.length ? "far" : "data" };
}

/**
 * 구역을 고를 때 계획에 적을 값(1판 S4 칩의 onSetLodging과 같은 값): {zone, zoneName, zoneLat, zoneLon}. 일정 생성은 zoneLat이 있으면 그 구역에서 하루를 시작한다(controller.buildDays).
 * 구역 자료에 없는 ID면 null
 */
export function zonePatch(city, zoneId) {
  const d = ((city && city.districts) || []).find((x) => x.id === zoneId);
  return d ? { zone: zoneId, zoneName: d.n, zoneLat: d.lat, zoneLon: d.lon } : null;
}

/** 구역 줄의 근거 한 줄(1판 칩의 title "숙박 N곳 · 추천 장소 중심에서 Xm"을 2판 말로). 지금 목록 밖인 고른 구역은 그 사실만 */
export function zoneReason(z, focus = "picks") {
  if (!z) return "";
  if (z.extra) return "고른 장소가 바뀌어 지금은 추천 밖";
  const where = focus === "picks" ? "고른 곳 가운데" : "도시 중심";
  return [Number.isFinite(z.lodging) ? `숙소 ${z.lodging}곳` : "", Number.isFinite(z.dist) ? `${where}에서 ${fmtDistance(Math.max(0, z.dist))}` : ""].filter(Boolean).join(" · ");
}
/** 구역이 없을 때의 이유(1판 S4의 "구역 데이터 없음. 도시 중심 반경 1km"). why: zoneChoices의 why */
export function zoneNone(why) {
  return why === "far" ? "고른 곳 1.5km 안에 구역 데이터 없음. 도시 중심 반경 1km" : "구역 데이터 없음. 도시 중심 반경 1km";
}
/** 고르기 안내: 고른 구역이 일정의 출발점이 된다(1판 app.js buildDays의 origin). hasItinerary: 일정을 이미 만들었는가 */
export function zoneHint(chosen, hasItinerary = false) {
  if (chosen) return hasItinerary ? "고른 구역에서 하루를 시작합니다. 바꾸면 일정을 다시 만들 때 반영됩니다." : "고른 구역에서 하루를 시작하게 일정을 만듭니다.";
  return "구역을 고르면 그곳에서 하루를 시작하게 일정을 만듭니다. 고르지 않으면 도시 중심에서 시작합니다.";
}

/**
 * 도시 줄 둘째 줄의 숙박 구역 글. nights가 0이면 숙박 없음. baseName(본거지 이름)을 주면 당일치기 여행지의 글이다(D-131). hasDay가 거짓이면 본거지의 날이 모자라 날짜를 받지 못한 것이다(warn).
 * onwardName(다음 숙박지 이름)을 주면 들렀다 가는 곳의 글이다(D-163): "그라나다로 가는 길에 들름". 다음 숙박지의 날이 모자라 날짜를 받지 못했으면 "들를 날이 없음 · 그라나다의 박 수를 늘리세요"(warn).
 * 돌려주는 값: {label, name}(name은 원어 구역 이름, 없으면 null). pin이 참이면 앞에 위치 아이콘을 둔다
 */
export function zoneLine(nights, sz, baseName = "", hasDay = true, onwardName = "") {
  if (onwardName) return { label: hasDay ? onwardLabel(onwardName) : `들를 날이 없음 · ${onwardName}의 박 수를 늘리세요`, name: null, pin: false, warn: !hasDay }; // 들렀다 가는 곳(D-163)
  if (baseName) return { label: hasDay ? `${baseName}에서 당일치기` : `다녀올 날이 없음 · ${baseName}의 박 수를 늘리세요`, name: null, pin: false, warn: !hasDay }; // 당일치기 여행지(D-131)
  if (!(Number(nights) > 0)) return { label: "숙박 없음", name: null, pin: false };
  if (sz && sz.zone) return { label: sz.chosen ? "고른 구역" : "추천 구역", name: sz.zone.name || null, pin: true, map: !sz.zone.name };
  if (sz && sz.why === "far") return { label: "가까운 추천 구역 없음", name: null, pin: false };
  return { label: "추천 구역 자료 없음", name: null, pin: false };
}

/**
 * 당일치기의 다녀오는 날 고르기(문서 03 5절, D-163): 본거지에 묵는 날을 단추로 늘어놓을 값.
 * days: 날짜 배분([{date, cityId, base?, onward?}], controller.days), base: 본거지, cityId: 그 당일치기 여행지.
 * 돌려주는 값: [{k: 본거지에 묵는 날 가운데 몇째 날(1부터. 숙박 값 tripDay에 적는 값), n: 여행 몇째 날, date,
 *   state: "on"(지금 다녀오는 날) | "free"(고를 수 있는 날) | "first"(본거지에 도착하는 날) | "last"(여행의 마지막 날) | "other"(다른 당일치기가 쓰는 날. 고르면 맞바꾼다), by?: 그 날을 쓰는 여행지}]
 */
export function tripDayChoices(days = [], base = null, cityId = null) {
  const sleepOf = (d) => d.onward || d.base || d.cityId, out = [];
  (days || []).forEach((d, i) => {
    if (!d || base == null || sleepOf(d) !== base) return;
    const k = out.length + 1;
    const state = d.cityId === cityId ? "on" : k === 1 ? "first" : i === days.length - 1 ? "last" : d.cityId !== base ? "other" : "free";
    out.push({ k, n: i + 1, date: d.date, state, ...(state === "other" ? { by: d.cityId } : {}) });
  });
  return out;
}
/** 다녀오는 날 단추를 고를 수 없는 까닭(D-163). c: tripDayChoices의 한 칸, baseName: 본거지 이름. 고를 수 있으면 "" */
export function tripDayStop(c, baseName = "") {
  if (!c) return "";
  if (c.state === "first") return `${baseName ? baseName + "에 " : ""}도착하는 날에는 다녀올 수 없습니다.`;
  if (c.state === "last") return "여행의 마지막 날에는 다녀올 수 없습니다.";
  return "";
}
/**
 * 들렀다 가기를 고를 수 있는가(문서 03 5절, D-163. E2 4절 6항의 조건과 같다).
 * order: 여행 순서, bases: 당일치기 여행지({여행지: 본거지}), pass: 지금 들렀다 가는 곳(e2.onwardTrips의 값), cityId: 그 당일치기 여행지.
 * 돌려주는 값: {from: 앞 숙박지, to: 다음 숙박지, on: 지금 들렀다 가는 중인가} 또는 고를 수 없을 때 {why: "nofrom" | "noto" | "taken", by?: 같은 날 들르는 곳, to?}
 */
export function onwardChoice(order = [], bases = {}, pass = {}, cityId = null) {
  if (pass && pass[cityId]) return { ...pass[cityId], on: true };
  const p = order.indexOf(cityId), stay = (id) => !(id in (bases || {}));
  let from = null, to = null;
  for (let i = p - 1; i >= 0 && from == null; i--) if (stay(order[i])) from = order[i];
  for (let i = p + 1; p >= 0 && i < order.length && to == null; i++) if (stay(order[i])) to = order[i];
  if (from == null) return { why: "nofrom" };
  if (to == null) return { why: "noto" };
  const by = Object.keys(pass || {}).find((x) => pass[x] && pass[x].to === to);
  return by ? { why: "taken", by, to } : { from, to, on: false };
}
/** 들렀다 가기를 고를 수 없는 까닭의 글(D-163). c: onwardChoice의 값, nameOf(id) → 이름. 고를 수 있으면 "" */
export function onwardStop(c, nameOf = (id) => id) {
  if (!c || !c.why) return "";
  if (c.why === "nofrom") return "앞에 묵는 여행지가 없어 가는 길에 들를 수 없습니다.";
  if (c.why === "noto") return "뒤에 묵는 여행지가 없어 가는 길에 들를 수 없습니다. 순서에서 묵는 여행지 사이로 옮기면 됩니다.";
  return `같은 날 ${nameOf(c.by)}에 들르기로 되어 있습니다(한 날에 한 곳).`;
}

/**
 * 일정을 만든 뒤 날짜별 여행지(박 수·여행지 순서·기간)가 바뀌었는가(문서 03 4.1의 점, T-078 6단계).
 * 1판 itineraryDrift(state/plan.js)는 고른 장소만 본다. 이 함수는 만든 일정의 날짜별 여행지와 지금 날짜 배분(controller.days)을 견준다.
 * itinerary: plan.itinerary(없으면 거짓), days: [{date, cityId, onward?}]
 * 들렀다 가기(D-163): 날짜와 여행지가 같아도 그날 밤을 묵는 다음 숙박지(onward)가 다르면 바뀐 것이다(본거지로 돌아오던 날이 다음 숙박지로 가는 날이 됐거나 그 반대)
 */
export function itineraryDaysDrift(itinerary, days = []) {
  if (!itinerary || !Array.isArray(itinerary.days)) return false;
  const a = itinerary.days, b = days || [];
  if (a.length !== b.length) return true;
  return a.some((d, i) => !d || !b[i] || d.date !== b[i].date || d.cityId !== b[i].cityId || (d.onward || null) !== (b[i].onward || null));
}

/** 두 좌표가 같은 곳인가(숫자로 읽을 수 없으면 판단하지 않는다: null) */
const sameSpot = (a, b) => {
  const la = Number(a && a.lat), lo = Number(a && a.lon), lb = Number(b && b.lat), mb = Number(b && b.lon);
  if (!a || !b || a.lat == null || b.lat == null || ![la, lo, lb, mb].every(Number.isFinite)) return null;
  return Math.abs(la - lb) < 1e-7 && Math.abs(lo - mb) < 1e-7;
};
/**
 * 일정을 만든 뒤 숙박 구역(하루의 출발점)이 바뀌었는가(문서 03 4.1의 점, D-078 E11).
 * 일정 생성은 그 도시 날들을 고른 숙박 구역(없으면 도시 중심)에서 시작한다(controller.buildDays의 origin → E4 placeDay). 만든 일정의 날에도 그 출발점(origin)이 남는다.
 * 같은 날짜·같은 여행지인 날 가운데 출발점 좌표가 달라진 날이 있으면 참. 날짜별 여행지가 바뀐 것은 itineraryDaysDrift가 본다.
 * 출발점이 없거나 좌표를 읽을 수 없는 날(예전 일정)은 견주지 않는다. itinerary: plan.itinerary, days: [{date, cityId, origin: {lat, lon}}]
 */
export function itineraryZoneDrift(itinerary, days = []) {
  if (!itinerary || !Array.isArray(itinerary.days)) return false;
  const now = new Map((days || []).filter(Boolean).map((d) => [d.date, d]));
  return itinerary.days.some((d) => {
    const b = d && now.get(d.date);
    return !!b && b.cityId === d.cityId && sameSpot(d.origin, b.origin) === false;
  });
}

/** 일정이 읽는 식사 값(e4.mealSlots): "가볍게"는 끼니의 길이를 줄이고 "간식 포함"은 간식 칸을 넣는다. "보통"과 "반주"는 일정에 쓰이지 않는다 */
export const BASIS_MEALS = ["light", "snack"];
/**
 * 일정을 만들 때 쓴 여행 설정(D-160). 일정에 적어 두고(itinerary.basis) 뒤에 설정이 바뀌었는지 견준다(itinerarySetupDrift).
 * 입국·출국의 시각과 공항(첫날·마지막 날의 시간과 여행지 순서에 쓰인다), 하루 시작·마감 시각(없으면 09:00, 22:00), 식사(일정이 읽는 값만).
 * 일정 생성이 읽는 여행 설정을 늘리면 여기에도 넣는다. 이동 방식은 itinerary.transport가 따로 적는다(D-132).
 */
export function itineraryBasis(trip = {}) {
  const t = trip || {}, meals = Array.isArray(t.meals) ? t.meals : [];
  return { timeIn: t.timeIn || "", airportIn: t.airportIn || "", timeOut: t.timeOut || "", airportOut: t.airportOut || "", dayStart: t.dayStart || "09:00", dayEnd: t.dayEnd || "22:00", meals: BASIS_MEALS.filter((k) => meals.includes(k)) };
}
/**
 * basis가 없는 일정의 입국·출국 값 하나를 지금의 날짜 배분이 만든 값과 견준다. was: 일정의 날에 붙은 값, now: 날짜 배분의 값, key: "at"(입국 시각) | "flight"(출국 시각).
 * 한쪽에만 있으면 시각을 새로 넣었거나 지운 것이다. 공항은 지금 고른 공항이 있을 때만 견준다(고르지 않아 어림한 값은 guess 표시가 없던 때의 일정과 구분할 수 없다).
 */
const edgeChanged = (was, now, key) => {
  if (!was || !now) return !!was !== !!now;
  if (was[key] !== now[key]) return true;
  return !now.guess && (!!was.guess || (was.iata || "") !== (now.iata || ""));
};
/**
 * 일정을 만든 뒤 여행 설정이 바뀌었는가(문서 03 4.1의 점, D-160). 돌려주는 값 {edge: 입국·출국의 공항·시각, hours: 하루 시작·마감 시각, meals: 식사}.
 * 일정에 적어 둔 값(itinerary.basis)과 지금의 여행 설정을 견준다.
 * basis가 없는 일정(이 값을 적기 전에 만든 일정)은 입국·출국만 본다: 일정의 첫날·마지막 날에 붙은 입국·출국 값(D-140)과 지금의 날짜 배분(days, controller.buildDays)이 만든 값의
 * 시각과 공항을 견준다. 걸리는 시간은 자료를 읽는 때에 따라 달라질 수 있어 견주지 않는다. 하루 시간과 식사는 알 수 없으므로 바뀌지 않은 것으로 둔다.
 * itinerary: plan.itinerary(없으면 모두 거짓), trip: plan.trip, days: [{arrival?, departure?}]
 */
export function itinerarySetupDrift(itinerary, trip = {}, days = []) {
  const none = { edge: false, hours: false, meals: false };
  if (!itinerary || !Array.isArray(itinerary.days)) return none;
  if (itinerary.basis) {
    const was = itineraryBasis(itinerary.basis), now = itineraryBasis(trip);
    return { edge: ["timeIn", "airportIn", "timeOut", "airportOut"].some((k) => was[k] !== now[k]), hours: was.dayStart !== now.dayStart || was.dayEnd !== now.dayEnd, meals: was.meals.join() !== now.meals.join() };
  }
  const a = itinerary.days, b = days || [];
  if (!a.length || !b.length) return none;
  const first = a[0] || {}, last = a[a.length - 1] || {}, first1 = b[0] || {}, last1 = b[b.length - 1] || {};
  return { ...none, edge: edgeChanged(first.arrival, first1.arrival, "at") || edgeChanged(last.departure, last1.departure, "flight") };
}

/** 점을 찍은 까닭의 낱말과 그 낱말이 받침으로 끝나는가(조사 "이/가", "과/와"를 고른다). 적힌 순서가 문구의 순서다 */
const DRIFT_WORDS = [["picks", "고른 장소", false], ["days", "날짜별 여행지(박 수·순서)", false], ["zone", "숙박 구역", true], ["move", "이동 방식", true], ["edge", "입국·출국(공항·시각)", true], ["hours", "하루 시작·마감 시각", true], ["meals", "식사", false]];
/** 점을 찍은 까닭의 주어(DriftLine 문구): "고른 장소가", "고른 장소와 숙박 구역이", "고른 장소, 날짜별 여행지(박 수·순서)와 숙박 구역이", "입국·출국(공항·시각)이" */
export function driftSubject(flags = {}) {
  const items = DRIFT_WORDS.filter(([k]) => flags && flags[k]);
  if (!items.length) return "";
  const [, last, final] = items[items.length - 1], mark = final ? "이" : "가";
  if (items.length === 1) return last + mark;
  const prevFinal = items[items.length - 2][2]; // 끝에서 둘째 낱말의 받침에 맞춘다("숙박 구역과 이동 방식이")
  return `${items.slice(0, -1).map((x) => x[1]).join(", ")}${prevFinal ? "과" : "와"} ${last}${mark}`;
}
/**
 * 일정을 만든 뒤 바뀐 것(문서 03 4.1: 일정 모드 칸과 "일정 다시 만들기"의 점). src: controller의 값 {drift: {missing, removed}, dayDrift, zoneDrift, moveDrift, setupDrift: {edge, hours, meals}}.
 * 돌려주는 값: {picks: 고른 장소, days: 날짜별 여행지, zone: 숙박 구역(D-078 E11), move: 이동 방식(D-132), edge: 입국·출국의 공항·시각, hours: 하루 시작·마감 시각, meals: 식사(D-160), any, subject: DriftLine 문구의 주어}
 */
export function driftState(src = {}) {
  const d = (src && src.drift) || {}, s = (src && src.setupDrift) || {};
  const flags = { picks: (d.missing || []).length + (d.removed || []).length > 0, days: !!(src && src.dayDrift), zone: !!(src && src.zoneDrift), move: !!(src && src.moveDrift), edge: !!s.edge, hours: !!s.hours, meals: !!s.meals };
  return { ...flags, any: Object.values(flags).some(Boolean), subject: driftSubject(flags) };
}

/**
 * 안을 적용하면 무엇이 바뀌는가(T-119): "all" 순서·박 수·추천 기준 / "balance" 순서와 박 수가 지금과 같아 추천 기준만 / "none" 바뀌는 것이 없음(기본안, 또는 지금과 같은 안).
 * a: e2.tripAlternatives의 한 안, current: 지금의 추천 기준(trip.foreignBalance, 없으면 "balance")
 */
export const altApply = (a, current = "balance") => (!a || a.key === "base" ? "none" : !a.same ? "all" : (a.balance || "balance") !== (current || "balance") ? "balance" : "none");

/**
 * 박 수를 바꾼 뒤의 알림 글(T-119): 박 수를 정하지 않은 다른 여행지가 기간에 맞춰 함께 달라졌으면 어디가 얼마나 바뀌었는지 적는다. 달라진 곳이 없으면 빈 글.
 * cityId: 박 수를 바꾼 여행지, before·after: {여행지 ID: 박 수}, nameOf(id): 여행지 이름, baseName: 바꾼 여행지가 당일치기가 됐을 때 그 본거지의 이름(D-131. 아니면 "")
 */
export function nightsChangeText(cityId, before = {}, after = {}, nameOf = (id) => id, baseName = "") {
  const others = Object.keys(after).filter((id) => id !== cityId && id in before && num(before[id]) !== num(after[id]));
  if (num(before[cityId]) === num(after[cityId])) return "";
  // 당일치기로 바꿨을 때(D-131): 어디에 묵으면서 다녀오는지 알린다
  const trip = baseName && num(after[cityId]) === 0 ? `${nameOf(cityId)}${num(before[cityId]) > 0 ? ` ${nightsText(num(before[cityId]))} → 당일치기` : " 당일치기"}. ${baseName}에 묵으면서 하루 다녀옵니다.` : "";
  if (trip) return others.length ? `${trip} 박 수를 정하지 않은 ${others.map((id) => `${nameOf(id)}(${nightsText(num(before[id]))} → ${nightsText(num(after[id]))})`).join(", ")}도 기간에 맞춰 바뀌었습니다.` : trip;
  if (!others.length) return "";
  return `${nameOf(cityId)} ${nightsText(num(before[cityId]))} → ${nightsText(num(after[cityId]))}. 박 수를 정하지 않은 ${others.map((id) => `${nameOf(id)}(${nightsText(num(before[id]))} → ${nightsText(num(after[id]))})`).join(", ")}도 기간에 맞춰 바뀌었습니다.`;
}

/**
 * 전체 일정 대안 한 안의 화면 값(1판 components/trip_alts.js에서 복사(T-078)해 2판 표기로): 순서와 박 수, 구간별 수단·시간·계산/추정,
 * 이동 시간 합, 4시간 넘는 구간과 들를 만한 곳, 고른 장소를 다 보기에 날이 모자란 여행지(over, overTitle. D-150). a: e2.tripAlternatives의 한 안, nameOf(id): 여행지 이름
 */
export function altView(a, nameOf = (id) => id, current = "balance") {
  const nights = a.nights || {};
  return {
    key: a.key, title: a.title, basis: a.basis, base: a.key === "base", same: !!a.same, apply: altApply(a, current),
    stops: (a.order || []).map((id) => ({ id, name: nameOf(id), nights: num(nights[id]), text: (a.dayTrips || {})[id] ? "당일치기" : nightsText(num(nights[id])), days: num((a.days || {})[id]) })), // 당일치기 여행지(D-131)
    legs: (a.legs || []).map((l) => ({ from: l.from, to: l.to, fromName: nameOf(l.from), toName: nameOf(l.to), mode: l.mode || null, label: l.mode ? modeKo(l.mode) : "이동", time: dur(l.min), tag: l.estimate ? "추정" : "계산" })),
    total: dur(a.travelMin), estimates: Number(a.estimateLegs) || 0, balance: BALANCE_KO[a.balance] || a.balance || "",
    long: (a.longLegs || []).map((l) => ({ from: l.from, to: l.to, fromName: nameOf(l.from), toName: nameOf(l.to), time: dur(l.min), stops: (l.stopovers || []).map((id) => ({ id, name: nameOf(id) })) })),
    // 넘침(D-150): 시간 기준(overDays. 고른 곳에 필요한 날이 그 안의 날보다 많다)이 있으면 그것, 없으면 전처럼 곳 수 기준
    over: a.overDays ? Object.entries(a.overDays).map(([id, n]) => ({ id, name: nameOf(id), n: Number(n) || 0, text: `${nameOf(id)} ${Number(n) || 0}일 모자람` }))
      : Object.entries(a.overPicked || {}).map(([id, n]) => ({ id, name: nameOf(id), n: Number(n) || 0, text: `${nameOf(id)} ${Number(n) || 0}곳 초과` })),
    overTitle: a.overDays ? "고른 장소를 다 보기에 날이 모자란 여행지(하루 활동 시간 기준)" : "고른 장소가 일수보다 많은 여행지",
  };
}

/**
 * 안의 경로를 지도에 그릴 줄(model.cityRows와 같은 모양, mapmodel.overviewScene에 넘긴다): 여행 순서대로 날 번호를 이어 붙이고 박 수는 안의 값.
 * a: e2.tripAlternatives의 한 안
 */
export function altRows(a) {
  let n = 1;
  const trips = a.dayTrips || {}; // 당일치기 여행지 → 본거지(D-131). 그 줄은 지도에서 본거지의 가지가 된다(날 번호는 본거지의 날에 들어 있어 따로 적지 않는다)
  return (a.order || []).map((id) => {
    const c = num((a.days || {})[id]);
    const r = { cityId: id, first: c ? n : null, last: c ? n + c - 1 : null, count: c, nights: num((a.nights || {})[id]), ...(trips[id] ? { base: trips[id] } : {}) };
    n += c;
    return r;
  });
}

/**
 * 받은 날이 하루뿐이라 볼 시간이 거의 없는 첫·마지막 여행지의 알림(D-151). 남는 날이 없거나 박 수를 직접 정해 2일을 주지 못했을 때다.
 * short: e2.stayDays가 돌려준 여행지 목록(short), order: 묵는 여행지 순서, must: 그날 옮겨 와서는 공항으로 떠날 수 없는 마지막 여행지(edgeMust), nameOf(id) → 이름.
 * tripCount: {본거지: 당일치기 수}(D-161). 당일치기 날의 밤도 본거지의 박 수에 들어 있으므로 늘릴 박 수에 그만큼 더해 적는다(일수를 직접 정한 본거지도 같다).
 * 돌려주는 값: [{id, where: "first" | "last", text}](여행 순서대로). 없으면 빈 배열
 */
export function edgeShortNotes(short = [], order = [], must = null, nameOf = (id) => id, tripCount = {}) {
  const first = order[0], last = order[order.length - 1], set = new Set(short || []), k = (id) => Math.max(0, Number(tripCount && tripCount[id]) || 0);
  return order.filter((id) => set.has(id) && (id === first || id === last)).map((id) => (id === last
    ? { id, where: "last", text: must === id
      ? `${nameOf(id)}: 출국하는 날에 옮겨 와서는 비행기를 탈 수 없습니다(어림값). 박 수를 ${1 + k(id)}박 이상으로 늘려 전날에 닿게 하거나 출국 시각을 확인하세요.`
      : `${nameOf(id)}: 옮겨 와서 바로 출국하는 날 하루뿐이라 볼 시간이 거의 없습니다. 박 수를 ${1 + k(id)}박 이상으로 늘리면 전날에 닿습니다.` }
    : { id, where: "first", text: `${nameOf(id)}: 입국한 날 하루뿐이라 볼 시간이 거의 없습니다. 박 수를 ${2 + k(id)}박 이상으로 늘리면 ${k(id) ? "하루를 온종일 더 씁니다" : "다음 날을 온종일 씁니다"}.` }));
}
/** 숙박 모드 머리의 보조 줄: "5월 1일(토) – 10일(월) · 9박 10일"(하루면 "당일"). period는 model.periodTitle의 결과 */
export function staySubline(period, dayCount = 0) {
  const n = Number(dayCount) || 0;
  const len = n > 1 ? `${n - 1}박 ${n}일` : n === 1 ? "당일" : "";
  return [period, len].filter(Boolean).join(" · ");
}

/** 바쁜 계획 알림의 기준(D-115). 모두 추정값이다: 한 곳에 평균 2박 미만, 도시를 옮기는 날 3번 이상, 긴 이동은 역·공항을 오가는 여유를 넣어 4시간 이상 */
export const PACE_MIN_AVG_NIGHTS = 2, PACE_MIN_MOVES = 3, LONG_MOVE_MIN = 240;
/**
 * 바쁜 계획 알림(D-115, 50건 검증 T7): 여행지 수와 날 수, 도시 사이 이동 시간으로 만든다. 알림만 하고 계획은 바꾸지 않는다.
 * order: 여행지 차례, dayCount: 여행 날 수, legOf(a, b): 도시 사이 이동({mode, min}. 자료를 읽는 중이면 undefined, 계산할 수 없으면 null), nameOf(id): 여행지 이름.
 * 이동 시간은 일정의 이동 블록과 같이 역·공항·항구를 오가는 여유(E4 MOVE_ALLOW_MIN)를 더한 값이다.
 * @returns {{moves: number, avgNights: number, totalMin: number|null, long: Array<{from: string, to: string, min: number}>, warn: string, note: string}}
 *   warn: 흙빛 줄(없으면 ""), note: 긴 이동을 적는 옅은 줄(없으면 ""), totalMin: 구간을 모두 알 때만 합계
 */
export function paceView(order = [], dayCount = 0, legOf = () => null, nameOf = (id) => id) {
  const n = order.length, moves = Math.max(0, n - 1), days = Math.max(0, Number(dayCount) || 0), nights = Math.max(0, days - 1);
  const legs = []; let unknown = false;
  for (let i = 1; i < n; i++) { const l = legOf(order[i - 1], order[i]); if (l && Number.isFinite(l.min) && l.min > 0) legs.push({ from: order[i - 1], to: order[i], min: Math.round(l.min) + (MOVE_ALLOW_MIN[l.mode] ?? 0) }); else unknown = true; }
  const totalMin = moves > 0 && !unknown ? legs.reduce((a, l) => a + l.min, 0) : null;
  const long = legs.filter((l) => l.min >= LONG_MOVE_MIN).sort((a, b) => b.min - a.min);
  const avgNights = n > 0 ? nights / n : 0;
  const rushed = days > 0 && moves >= PACE_MIN_MOVES && avgNights < PACE_MIN_AVG_NIGHTS;
  const warn = !rushed ? "" : `${days}일에 여행지 ${n}곳이면 한 곳에 평균 ${avgNights.toFixed(1)}박입니다. 도시를 옮기는 날이 ${moves}번이라 그만큼 구경할 시간이 줄어듭니다.`
    + (totalMin ? ` 도시 사이 이동만 약 ${Math.round(totalMin / 60)}시간입니다(어림값).` : "");
  const note = !long.length ? "" : `4시간 넘게 걸리는 이동이 ${long.length}번 있습니다: ${long.slice(0, 2).map((l) => `${nameOf(l.from)} → ${nameOf(l.to)} ${fmtMinutes(l.min)}`).join(", ")}${long.length > 2 ? " 등" : ""}. 역·공항을 오가는 여유를 넣은 어림값이고, 그날은 도착한 뒤의 일정이 짧아집니다.`;
  return { moves, avgNights, totalMin, long, warn, note };
}
