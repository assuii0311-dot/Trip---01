// 내보내기(R-09, R-27, F-13·F-22). 순수 함수. KML·CSV는 Google My Maps 가져오기 형식(poc/gmaps_links.py와 같음), 경로 링크는 경유지 한도 분할.
// 일정표 내보내기(T-111, D-104. docs/03-screen-flow.md 4.6절): CSV에 덧붙이는 열, 구간의 수단을 따르는 경로 링크, 일정표를 글로 옮기기(sheetText), 여행 기간으로 짓는 파일 이름
import { gmapsDirLinks } from "../util/format.js";
import { placeName } from "../data/places.js";

export const MYMAPS_CSV_MAX_ROWS = 2000;
export const MYMAPS_KML_MAX_BYTES = 5_000_000;

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const csvCell = (s) => { const v = String(s ?? ""); return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };

/** KML(장소 목록). 설명에는 범주·도시·날짜를 넣는다 */
export function toKML(places, { name = "Trip01", descOf = () => "" } = {}) {
  const pm = places.map((p) => `<Placemark><name>${esc(placeName(p))}</name><description>${esc(descOf(p))}</description><Point><coordinates>${p.lon.toFixed(6)},${p.lat.toFixed(6)},0</coordinates></Point></Placemark>`).join("");
  return `<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${esc(name)}</name>${pm}</Document></kml>`;
}

/**
 * CSV(장소 목록). 앞의 네 열(name, description, latitude, longitude)은 My Maps가 읽는 열이라 그대로 둔다.
 * cols: 그 뒤에 덧붙이는 열 [{head: 열 이름, of(p) → 값}](D-104: 날짜, 순서, 시작, 끝, 이동 수단). 값이 없으면 빈칸
 */
export function toCSV(places, { descOf = () => "", cols = [] } = {}) {
  const rows = [["name", "description", "latitude", "longitude", ...cols.map((c) => c.head)],
    ...places.map((p) => [placeName(p), descOf(p), p.lat.toFixed(6), p.lon.toFixed(6), ...cols.map((c) => c.of(p))])];
  return rows.map((r) => r.map(csvCell).join(",")).join("\n") + "\n";
}

/** 한도 검사(My Maps: CSV 2,000행, KML 5MB) */
export function checkLimits(places, kmlText) {
  const bytes = new TextEncoder().encode(kmlText).length;
  return { rows: places.length, rowsOk: places.length <= MYMAPS_CSV_MAX_ROWS, kmlBytes: bytes, kmlOk: bytes <= MYMAPS_KML_MAX_BYTES };
}

/** 앱의 이동 수단을 구글맵 경로의 수단(travelmode)으로(D-104): 도보 walking, 대중교통 transit, 택시·차량 driving */
export const GMAPS_MODE = { walk: "walking", transit: "transit", taxi: "driving", car: "driving" };

/**
 * 하루 일정의 경유지 링크. 숙소(origin)에서 출발해 그날 장소를 차례로 잇는다.
 * 구간의 수단을 따른다(D-104): 장소 항목의 travel.mode(앞 장소나 출발점에서 오는 수단)를 구글맵 수단으로 바꾸고, 같은 수단이 이어지는 구간을 한 링크로 묶는다.
 * 한 링크의 경유지는 limit곳까지(모바일 구글맵 3곳). 대중교통은 한 구간에 링크 하나다(경유지 없음. 구글맵의 대중교통 경로가 경유지를 받지 않는다고 본다, 추정).
 * 수단을 모르는 구간(travel이 없는 항목)은 mode를 쓴다.
 * 돌려주는 값: [{from, to, via, url, mode: 구글맵 수단, by: 앱의 수단(walk|transit|taxi|car, 모르면 null)}]
 */
export function dayRouteLinks(dayItems, getPlace, origin, mode = "walking", limit = 3) {
  const pts = [], legs = []; // legs[k]: pts[k]로 오는 구간의 수단
  if (origin && origin.lat != null) { pts.push({ lat: origin.lat, lon: origin.lon, name: origin.name || "숙소" }); legs.push(null); }
  for (const it of dayItems) if (it.kind === "place") {
    const p = getPlace(it.id); if (!p) continue;
    const by = (it.travel && it.travel.mode) || null;
    pts.push({ lat: p.lat, lon: p.lon, name: placeName(p) }); legs.push({ by, gm: GMAPS_MODE[by] || mode });
  }
  const out = [];
  for (let i = 0; i < pts.length - 1;) {
    const { gm, by } = legs[i + 1], max = gm === "transit" ? 1 : limit + 1; // 한 링크에 묶는 구간 수
    let j = i + 1;
    while (j < pts.length - 1 && j - i < max && legs[j + 1].gm === gm) j++;
    for (const l of gmapsDirLinks(pts.slice(i, j + 1), gm, limit)) out.push({ ...l, mode: gm, by });
    i = j;
  }
  return out;
}

/**
 * 일정표를 꾸밈 없는 글로(D-104, 메신저에 붙여 넣는 글). doc: 일정표 값(ui2/menumodel.js sheetDoc이 만든다. 이 함수는 글자만 다룬다)
 *   {title, sub, days: [{head, stat, long: 이동이 긴 날 알림(없으면 ""), rows: [...]}], out: "일정에 넣지 못한 곳 …"(없으면 ""), notes: [안내 문구]}
 *   rows: {type: "move", time, text, note, tag} | {type: "start", time, text} | {type: "leg", text, tag, alt?: 택시 구간의 대안} | {type: "gap", text}
 *       | {type: "meal", time, text, note} | {type: "place", no, time, name, local, dwell, marks: [], hours, checks: [], link}
 * 장소마다 구글맵 링크 한 줄을 넣고 날의 경로 링크는 넣지 않는다. 출처 줄도 넣지 않는다(인쇄용 일정표에만 있다)
 */
export function sheetText(doc) {
  if (!doc) return "";
  const out = [doc.title, doc.sub].filter(Boolean);
  for (const d of doc.days || []) {
    out.push("", `■ ${d.head}`); if (d.stat) out.push(d.stat); if (d.long) out.push(`※ ${d.long}`);
    for (const r of d.rows || []) {
      if (r.type === "move") out.push(`${r.time} ${r.text}${r.note ? ` · ${r.note}` : ""}${r.tag ? ` (${r.tag})` : ""}`);
      else if (r.type === "start") out.push(`${r.time} ${r.text}`);
      else if (r.type === "leg") out.push(`  ↓ ${r.text}${r.tag ? ` (${r.tag})` : ""}${r.alt ? ` · 대안 ${r.alt}` : ""}`);
      else if (r.type === "gap") out.push(`  ${r.text}`);
      else if (r.type === "meal") out.push(`${r.time} ${r.text}${r.note ? ` (${r.note})` : ""}`);
      else if (r.type === "place") {
        out.push(`${r.no}. ${r.time} ${r.name}${r.local ? ` (${r.local})` : ""}${r.dwell ? ` · ${r.dwell}` : ""}`);
        if (r.marks && r.marks.length) out.push(`   ${r.marks.join(" · ")}`);
        if (r.hours) out.push(`   ${r.hours}`);
        if (r.checks && r.checks.length) out.push(`   확인 필요: ${r.checks.join(", ")}`);
        if (r.link) out.push(`   ${r.link}`);
      }
    }
  }
  const tail = [doc.out, ...(doc.notes || []).map((n) => `※ ${n}`)].filter(Boolean);
  if (tail.length) out.push("", ...tail);
  return out.join("\n") + "\n";
}

/** 계획 JSON 내보내기/가져오기(R-09). 가져올 때 형식을 검사한다 */
export function exportPlanJson(plan) {
  return JSON.stringify({ format: "trip01-plan", version: 1, exported: new Date().toISOString(), plan }, null, 1);
}
export function importPlanJson(text) {
  let obj; try { obj = JSON.parse(text); } catch { throw new Error("JSON을 읽을 수 없습니다."); }
  if (!obj || obj.format !== "trip01-plan" || !obj.plan || typeof obj.plan !== "object") throw new Error("Trip01 계획 파일이 아닙니다.");
  const p = obj.plan;
  if (!p.trip || !Array.isArray(p.selection)) throw new Error("계획 내용이 비어 있거나 손상되었습니다.");
  return p;
}

/**
 * 파일 이름. when이 날짜(Date)면 내려받은 날짜로 trip-YYYY-MM-DD.ext(계획 파일).
 * when이 여행 기간({start, end}, "YYYY-MM-DD")이면 trip-시작_끝.ext, 하루면 trip-날짜.ext(D-104: KML·CSV). 기간을 읽지 못하면 오늘 날짜
 */
export function fileName(ext, when = new Date()) {
  const iso = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
  if (when instanceof Date) return `trip-${when.toISOString().slice(0, 10)}.${ext}`;
  if (when && iso(when.start)) return `trip-${when.start}${iso(when.end) && when.end !== when.start ? "_" + when.end : ""}.${ext}`;
  return `trip-${new Date().toISOString().slice(0, 10)}.${ext}`;
}
