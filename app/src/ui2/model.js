// 2판 화면에 보일 값을 만드는 순수 함수(날짜 표기, 날짜 띠의 도시 묶음, 개요의 도시 줄). DOM과 네트워크를 모른다(규칙 11).
// 테스트는 tests/app/ui2_model.test.js. 표기는 docs/04-design-rules.md(2판) 9절을 따른다.
import { destName } from "../data/dest.js";

export const DOW_KO = "일월화수목금토";

/** "YYYY-MM-DD" → {y, m, d, dow}. 읽을 수 없으면 null. 시간대와 무관하게 UTC로 계산한다 */
export function dateParts(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
  if (!m) return null;
  const t = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (Number.isNaN(t.getTime()) || t.getUTCDate() !== +m[3]) return null;
  return { y: +m[1], m: +m[2], d: +m[3], dow: DOW_KO[t.getUTCDay()] };
}

/** 날짜 칩의 작은 글자: "5/1 토" */
export function shortDate(iso) {
  const p = dateParts(iso); return p ? `${p.m}/${p.d} ${p.dow}` : "";
}

/** "5월 1일(토)" */
export function longDate(iso) {
  const p = dateParts(iso); return p ? `${p.m}월 ${p.d}일(${p.dow})` : "";
}

/** 여행 기간 제목: 같은 달이면 "5월 1일(토) – 10일(월)", 달이 다르면 "5월 30일(일) – 6월 2일(수)", 하루면 "5월 1일(토)" */
export function periodTitle(start, end) {
  const a = dateParts(start), b = dateParts(end);
  if (!a || !b) return "";
  if (start === end) return longDate(start);
  if (a.y === b.y && a.m === b.m) return `${longDate(start)} – ${b.d}일(${b.dow})`;
  if (a.y === b.y) return `${longDate(start)} – ${longDate(end)}`;
  return `${a.y}년 ${longDate(start)} – ${b.y}년 ${longDate(end)}`;
}

/** 박 수: 0이면 "당일" */
export const nightsText = (n) => (Number(n) > 0 ? `${Number(n)}박` : "당일");

/** "○○로" / "○○으로"(받침이 없거나 ㄹ 받침이면 "로"). 한글로 끝나지 않으면 "(으)로"를 붙인다 */
export function towardKo(word) {
  const s = String(word || ""), c = s.charCodeAt(s.length - 1);
  if (!(c >= 0xac00 && c <= 0xd7a3)) return `${s}(으)로`;
  const jong = (c - 0xac00) % 28;
  return s + (jong && jong !== 8 ? "으로" : "로");
}
/** 들렀다 가는 곳의 줄 글(D-163): "그라나다로 가는 길에 들름". to: 그날 밤을 묵는 다음 숙박지 이름 */
export const onwardLabel = (to) => `${towardKo(to)} 가는 길에 들름`;

/** 날짜 범위(여행 몇째 날): "1–3일", 하루면 "3일" */
export const dayRangeText = (first, last) => (first == null ? "" : first === last ? `${first}일` : `${first}–${last}일`);

/**
 * 날짜 띠의 묶음: 같은 여행지가 이어지는 날끼리 묶는다(칩 위에 도시 이름과 점선).
 * days: [{date, cityId}](날짜 순, 일정 생성과 같은 날짜 배분). 돌려주는 값: [{cityId, days: [{n, date}]}], n은 여행 몇째 날(1부터)
 */
export function dayRuns(days = []) {
  const out = [];
  days.forEach((d, i) => {
    const last = out[out.length - 1];
    const item = { n: i + 1, date: d.date };
    if (last && last.cityId === d.cityId) last.days.push(item); else out.push({ cityId: d.cityId, days: [item] });
  });
  return out;
}

/**
 * 개요의 도시 줄(여행 순서대로): {cityId, first, last, count, nights, base?}.
 * first·last는 그 여행지에 배분된 날의 번호(없으면 null), count는 날 수.
 * 박 수: 마지막 날이 든 여행지는 날 수 − 1(떠나는 날), 그 밖에는 정한 박 수(nightsOf)와 날 수 가운데 작은 값. 0이면 당일이다.
 * 일정 생성의 날짜 배분(1판 app.js buildDays)은 박 수가 0인 여행지에도 하루를 준다.
 * 당일치기(D-131): 날에 본거지(d.base)가 적혀 있으면 그 날 밤은 본거지에서 잔다. 본거지의 박 수는 자기 날과 당일치기 날을 합쳐 세고, 당일치기 여행지의 줄에는 base(본거지)를 적는다(박 수 0).
 * bases({당일치기 여행지: 본거지})를 주면 날짜를 받지 못한 당일치기 여행지의 줄에도 base를 적는다.
 * 들렀다 가기(D-163): 날에 다음 숙박지(d.onward)가 적혀 있으면 그 날 밤은 다음 숙박지에서 잔다(다음 숙박지의 박 수에 든다). 들렀다 가는 곳의 줄에는 base 대신
 * onward(다음 숙박지)와 from(앞 숙박지)을 적는다. pass({들렀다 가는 곳: {from, to}}, e2.onwardTrips의 값)를 주면 날짜를 받지 못한 곳의 줄에도 적는다
 */
export function cityRows(order = [], days = [], nightsOf = () => 1, bases = {}, pass = {}) {
  const sleepOf = (d) => d.onward || d.base || d.cityId; // 그날 밤을 보내는 곳
  const lastCity = days.length ? sleepOf(days[days.length - 1]) : null;
  return order.map((cityId) => {
    const ns = []; let slept = 0, base = bases[cityId] || null, onward = (pass[cityId] && pass[cityId].to) || null;
    days.forEach((d, i) => { if (d.cityId === cityId) { ns.push(i + 1); if (d.base) base = d.base; if (d.onward) onward = d.onward; } if (sleepOf(d) === cityId) slept++; });
    const count = ns.length;
    const nights = !slept ? 0 : cityId === lastCity ? slept - 1 : Math.max(0, Math.min(Number(nightsOf(cityId)) || 0, slept));
    const from = onward ? (pass[cityId] && pass[cityId].from) || null : null;
    return { cityId, first: count ? ns[0] : null, last: count ? ns[count - 1] : null, count, nights, ...(onward ? { onward, ...(from ? { from } : {}) } : base ? { base } : {}) };
  });
}

/** 여행 이름 칸의 최대 글자 수(D-078 E1). 추정: 폰 떠 있는 단추에 한 줄로 들고 넘치면 말줄임으로 자르므로 넉넉히 40자 */
export const TRIP_NAME_MAX = 40;
/**
 * 계획의 여행 이름(trip.name, D-078 E1)을 화면에 쓸 꼴로: 앞뒤 공백을 떼고 줄바꿈·연속 공백을 한 칸으로, TRIP_NAME_MAX자까지.
 * 이름 항목이 없는 예전 계획·공유 계획이나 문자열이 아닌 값은 빈 문자열(자동 이름을 쓴다)
 */
export function tripName(v) {
  if (typeof v !== "string") return "";
  return [...v.replace(/\s+/g, " ").trim()].slice(0, TRIP_NAME_MAX).join("").trim();
}
/**
 * 떠 있는 단추의 여행 이름. 사용자가 여행 시트에서 붙인 이름(name)이 있으면 그 이름, 없으면(비우면) 여행지와 일수로 만든 자동 이름
 * "마드리드 외 4곳 · 10일"(D-078 E1. 데이터에 없는 이름은 짓지 않는다)
 */
export function tripLabel(names = [], dayCount = 0, name = "") {
  const own = tripName(name);
  if (own) return own;
  if (!names.length) return "새 여행";
  const head = names.length > 1 ? `${names[0]} 외 ${names.length - 1}곳` : names[0];
  return dayCount > 0 ? `${head}${names.length > 1 ? " · " : " "}${dayCount}일` : head;
}

/** 개요 머리의 보조 줄: "2027년 · 9박 10일 · 2명 · 도시 5곳" */
export function tripSubline({ start, end, people, cityCount = 0 }) {
  const a = dateParts(start), b = dateParts(end);
  const parts = [];
  if (a && b) {
    const n = Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86400000) + 1;
    parts.push(a.y === b.y ? `${a.y}년` : `${a.y}~${b.y}년`);
    if (n >= 1) parts.push(n > 1 ? `${n - 1}박 ${n}일` : "당일");
  }
  if (Number(people) > 0) parts.push(`${Number(people)}명`);
  if (cityCount > 0) parts.push(`도시 ${cityCount}곳`);
  return parts.join(" · ");
}

/** 여행지의 원어 이름(문서 04 2절 명칭 병기): 현지어, 스페인어와 다르면 "현지 명칭 · 스페인어". 한국어 이름과 같으면 비운다(1단계 app2.js에서 옮김, T-078 3단계) */
export function localName(c) {
  const n = (c && c.n) || {};
  const local = n.local || n.es || n.en || "";
  const both = n.es && local && n.es !== local ? `${local} · ${n.es}` : local;
  return both && both !== destName(c) ? both : "";
}
