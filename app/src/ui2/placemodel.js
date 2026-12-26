// 2판 장소 설명 펼침에 보일 값을 만드는 순수 함수(T-078 4단계, docs/03-screen-flow.md 2판 "장소 설명(펼침)", docs/04-design-rules.md 2판 5절·9절).
// 1판 screens/s6_detail.js의 내용(명칭 병기, 분류, 검증, 영업시간·가격, 예약 제안, 출처 표기, 구글맵 링크, 대안 장소)을 2판 문구로 옮겼다(1판에서 복사, T-078).
// 1판과 달라진 점: 데이터 통계(사이트링크·조회수, 대안 점수, 좌표 출처와 신뢰도)는 보이지 않고, 엔진 규칙 문구("OSM reservation=required", "규칙에 해당 없음")는 사람이 읽는 말로 바꿨다.
// 출처 표기 두 줄(생성 설명 줄, 출처 줄)은 1판과 같은 문구와 링크다. DOM과 네트워크를 모른다(규칙 11). 테스트는 tests/app/ui2_place.test.js
import { placeName, altNames, isForeignLandmark, firstSentences } from "../data/places.js";
import { gmapsCoord, gmapsPlace } from "../util/format.js";
import { placeLocal, placeTitle, dist, FLAG_REASON, FLAG_REASON_DAYLIGHT, daylightText } from "./daymodel.js";
import { openingOf, weekKo } from "../engines/hours.js";

/** 원문이 이 글자 수보다 길면 두 줄로 접고 "원문 전체" 단추를 둔다. 추정: 폰 펼침 폭(약 280px)의 14px 글자 두 줄 */
export const ORIG_LONG = 90;

// ── 이름 ──
/**
 * 명칭 병기(문서 04 2절, D-021 ⑥). title: 화면 이름(괄호 속 다른 이름을 뺀 한국어, 없으면 현지어), full: 괄호까지 든 한국어 이름(title과 다를 때만),
 * local: 블록·줄에 쓰는 원어(현지 명칭, 지역 언어면 "현지 명칭 · 스페인어"), alt: 1판 상세의 병기(원어 / 영어), extra: local에 없는 병기가 있을 때의 alt,
 * generated: 한글 표기를 생성했는가(E5, D-032 4항 "한글 표기 생성")
 */
export function nameView(p) {
  if (!p) return { title: "", full: "", local: "", alt: "", extra: "", generated: false };
  const title = placeTitle(p), full = placeName(p), local = placeLocal(p), alt = altNames(p);
  return { title, full: full !== title ? full : "", local, alt, extra: alt && alt !== local ? alt : "", generated: !!(p.n && p.n.ko_src === "generated") };
}

/**
 * 블록 아래 펼침의 이름 줄(T-116). 블록은 높이가 시간에 묶여 있어 긴 이름과 원어 이름을 말줄임표로 자른다.
 * cut(블록에서 잘렸다)이면 맨 위에 온전한 이름(name)과 원어·영어 이름(loc: 병기가 있으면 병기, 없으면 원어 이름)을 줄바꿈해 보이고, 겹치는 원어 줄(full, alt)은 비운다.
 * 잘리지 않았으면 전과 같다: 원어 줄에 블록에 없는 것만(한국어 이름이 없는 장소는 원래 이름을 다시).
 * nv: nameView의 결과. 반환: {name, loc, full: 원어 줄 앞의 온전한 이름, alt: 원어 줄}
 */
export function unfoldNames(nv, cut = false) {
  if (!cut) return { name: "", loc: "", full: nv.full, alt: nv.local ? nv.extra : [nv.title, nv.alt].filter(Boolean).join(" / ") };
  return { name: nv.full || nv.title, loc: nv.alt || nv.local, full: "", alt: "" };
}

// ── 분류 ──
/**
 * 분류 줄(1판 상세의 칩: 해외 대표 명소, 범주, 유산 지정). categories: 앱 데이터의 범주 목록({id, ko}).
 * 돌려주는 값: {icon: 첫 범주 ID, items: ["박물관·미술관", "유산 지정"]}
 */
export function categoryView(p, categories = []) {
  if (!p) return { icon: null, items: [] };
  const name = (id) => ((categories || []).find((c) => c.id === id) || {}).ko || id;
  const items = [];
  if (isForeignLandmark(p)) items.push("해외 대표 명소");
  for (const c of p.cat || []) items.push(name(c));
  if (p.her && p.her.length) items.push("유산 지정");
  return { icon: (p.cat || [])[0] || null, items };
}

// ── 검증 ──
/** 출처 대조(1판 상세의 칩 일치·불일치·단일 출처·사용자 추가, E1 crossval_status). warn: 흙빛으로 보일 것(불일치) */
const CV_TEXT = { match: "출처 대조 일치", mismatch: "출처 대조 불일치", single: "단일 출처", user: "직접 추가한 장소" };
export function verifyView(p) {
  const cv = p && CV_TEXT[p.cv] ? p.cv : "single";
  return { cv: CV_TEXT[cv], warn: cv === "mismatch", unverified: !!(p && p.ver === false) };
}
/**
 * 펼침 위쪽에 보일 확인 필요 이유(문서 03 4절, D-021 ⑤): 검증되지 않은 장소. 블록 안에서 펼칠 때는 블록이 이미 보이므로 화면 쪽이 빼고 쓴다.
 * 영업시간에 관한 이유(일정 생성의 flag)는 영업시간 줄에 붙인다(hoursView)
 */
export function topChecks(p) {
  return p && p.ver === false ? ["검증되지 않은 장소"] : [];
}

// ── 영업시간·가격(문서 04 5절, 9절: 데이터 기재 시점이 불명한 값에는 "참고") ──
const SRC_NAME = { wikivoyage: "Wikivoyage", osm: "OpenStreetMap" };
/**
 * 영업시간 줄. 원문을 그대로 작게 보이고, 일정 엔진이 읽은 요일별 시간을 한국어 한 줄로 그 위에 둔다(E4 4절 6항 "영업시간 읽기", D-099. hours.js weekKo).
 * flag: 그 일정 항목의 영업시간 표시(no_hours, closed_or_short, closed_day). 정보가 없거나 flag가 있으면 check에 흙빛 확인 필요 이유를 둔다(1판: "정보 없음 · 확인 필요").
 * date: 요약의 기준 날짜("YYYY-MM-DD". hoursDate). 그날부터 7일의 요일을 계산한다. 없거나 글을 읽지 못하면 요약이 없다(ko가 "").
 * soft(D-113): check가 손볼 것이 아닌 알림(영업시간 정보가 없거나 일정 시각에 반영하지 못함)이면 참. 화면은 흙빛 "확인 필요" 대신 옅은 글로 보인다.
 * daylight: 그 일정 항목이 해가 떠 있는 동안을 영업시간처럼 쓴 곳인가(D-114). 참이면 값에 sun("08:34~17:51")이 붙는다.
 * 돌려주는 값: {none, text, src, long, check, soft, ko, note, sun?}. ko: "월 휴무 · 화~일 10:00~20:00", note: "6월 기준", "계절에 따라 다름"
 */
export function hoursView(p, flag = null, date = null, daylight = false) {
  const v = hoursBase(p, flag, date);
  // 해가 떠 있는 동안을 영업시간처럼 쓴 곳(일정 항목의 daylight. 영업시간 참고값이 없는 자연·해변, D-114): 표시 글을 해에 관한 글로 바꾸고 그 시간(sun, 계산값)을 함께 준다
  return daylight ? { ...v, check: FLAG_REASON_DAYLIGHT[flag] || "", soft: false, sun: daylightText(p, date) } : v;
}
function hoursBase(p, flag, date) {
  const hrs = p && typeof p.hrs === "string" ? p.hrs.trim() : "";
  if (!hrs) return { none: true, text: "", src: "", long: false, check: flag === "closed_or_short" ? FLAG_REASON.closed_or_short : "정보 없음", soft: flag !== "closed_or_short", ko: "", note: "" };
  // 원문은 있지만 일정 엔진이 그날의 시각을 읽지 못한 경우(매표소·공연 시간만 적은 글, 시각 하나만 적은 글, 요일만 적은 글)는 no_hours가 붙는다
  const check = FLAG_REASON[flag] && flag !== "no_hours" ? FLAG_REASON[flag] : flag === "no_hours" ? "일정 시각에 반영하지 못함" : flag ? "영업시간 확인 필요" : "";
  const wk = date ? weekKo(openingOf(p), date) : null;
  return { none: false, text: hrs, src: SRC_NAME[p.hrs_src] || "", long: hrs.length > ORIG_LONG, check, soft: flag === "no_hours", ko: wk ? wk.text : "", note: wk ? wk.note : "" };
}
/**
 * 영업시간 요약의 기준 날짜: 그 장소가 일정에 놓인 날, 없으면 여행 첫날, 그것도 없으면 오늘(today).
 * itinerary: 일정 생성 결과(없어도 된다), id: 장소 ID, tripStart·today: "YYYY-MM-DD"
 */
export function hoursDate(itinerary, id, tripStart, today) {
  const d = ((itinerary && itinerary.days) || []).find((x) => (x.items || []).some((it) => it && it.kind === "place" && it.id === id));
  const ok = (v) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  return (d && ok(d.date)) || ok(tripStart) || ok(today);
}
/** 유로 값: 정수면 "€15", 소수가 있으면 "€7.50"(원문 값을 반올림해 바꾸지 않는다) */
export function eurValue(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return "";
  return Number.isInteger(n) ? `€${n}` : `€${n.toFixed(2)}`;
}
const FEE_TAG = /^fee\s*=\s*(yes|no)$/i; // OSM 태그 그대로 적힌 값(사람이 읽는 원문이 아니다)
const FREE_WORD = /^(free|gratis|gratuito|gratuita|entrada libre|entrada gratuita)\.?$/i;
/**
 * 가격 줄(1판: 무료 · €값 · 원문, 그리고 출처). value: 굵게 보일 값(무료, €15, 유료(금액 정보 없음)), orig: 원문(값과 같거나 태그면 비움),
 * tier: 가격 수준(저가·중가·고가), src: 출처 이름. 원문만 있고 금액을 못 읽었으면 value 없이 orig만.
 * 돌려주는 값: {none, value, tier, orig, src, long}
 */
export function priceView(p) {
  const pr = p && p.price;
  if (!pr) return { none: true, value: "", tier: "", orig: "", src: "", long: false };
  const raw = typeof pr.raw === "string" ? pr.raw.trim() : "", tag = FEE_TAG.test(raw);
  let value = "";
  if (pr.free) value = "무료";
  else if (pr.eur != null && Number.isFinite(Number(pr.eur))) value = eurValue(pr.eur);
  else if (tag) value = "유료(금액 정보 없음)";
  const orig = !raw || tag || raw === value || (pr.free && FREE_WORD.test(raw)) ? "" : raw;
  return { none: false, value, tier: pr.tier || "", orig, src: SRC_NAME[pr.src] || "", long: orig.length > ORIG_LONG };
}

// ── 예약(1판 상세의 예약 칸: 제안과 확정) ──
/** 확정 값(1판 select의 선택지와 같은 값) */
export const RESERVE_CHOICES = [["", "미확정"], ["required", "예약 필요"], ["recommended", "예약 권장"], ["none", "불필요"]];
/** E2 reservationHint의 이유 문구 → 화면 문구(엔진 규칙 이름과 OSM 태그를 보이지 않는다) */
const HINT_REASON = {
  "OSM reservation=required": "OpenStreetMap에 예약이 필요하다고 적혀 있습니다.",
  "유료 입장이고 박물관·유적이며 유산 지정 또는 조회수 상위": "유료 입장인 박물관·유적이고, 문화유산으로 지정되었거나 인기 있는 곳입니다.",
  "고가 식당": "고가 식당입니다.",
  "규칙에 해당 없음": "예약이 필요하다는 자료가 없습니다.",
};
const HINT_LABEL = { required: "예약 필요", recommended: "예약 권장", none: "예약 불필요" };
/**
 * 예약 제안과 확정. hint: E2 reservationHint(p)의 결과, confirmed: 계획에 확정한 값(reservations[id]).
 * 돌려주는 값: {level, label, reason, confirmed: 확정 값(""이면 미확정), confirmedLabel}
 */
export function reserveView(hint, confirmed = null) {
  const level = hint && HINT_LABEL[hint.level] ? hint.level : "none";
  const reason = (hint && (HINT_REASON[hint.reason] || hint.reason)) || HINT_REASON["규칙에 해당 없음"];
  const c = RESERVE_CHOICES.some(([k]) => k && k === confirmed) ? confirmed : "";
  return { level, label: HINT_LABEL[level], reason, confirmed: c, confirmedLabel: (RESERVE_CHOICES.find(([k]) => k === c) || RESERVE_CHOICES[0])[1] };
}

// ── 설명 ──
/** 생성 설명(E5)의 요약·상세. 상세는 첫 단락과 나머지(그 자리 "더 보기") */
export function descView(ko) {
  if (!ko) return null;
  const detail = (ko.detail || []).filter((x) => typeof x === "string" && x.trim());
  return { summary: ko.summary || "", first: detail[0] || "", rest: detail.slice(1), confidence: ko.confidence || "" };
}
/** 듣기로 읽을 글: 이름, 매력과 평(E5 4절 16항, D-157. 있을 때), 요약, 상세 전부 */
export const speechParts = (p, ko) => {
  const c = charmView(p);
  return [placeName(p) + ".", ...(c ? [c.title + ".", c.text, c.say, c.tip] : []), ...(ko ? [ko.summary, ...(ko.detail || [])] : [])].filter(Boolean);
};
/**
 * 매력과 평(E5 4절 16항, D-157)의 화면 값. 장소와 여행지에 같이 쓴다. 없으면 null.
 * links는 같은 글 이름이 길게 늘어서지 않게 사이트 이름(주소의 호스트)으로 보인다. label은 누름 이름(글 제목)이다
 */
export function charmView(r) {
  const c = r && r.charm;
  if (!c || !c.title || !c.text) return null;
  const links = (c.links || []).map((l) => ({ url: l.url, label: l.label, site: (/^https?:\/\/(?:www\.)?([^/:]+)/.exec(l.url) || [, l.url])[1] }));
  return { title: c.title, text: c.text, say: c.say || "", tip: c.tip || "", links, date: c.date || "" };
}
/**
 * 한국어 생성 설명이 없을 때 보일 글: Wikidata 설명을 옮긴 한 줄(이름과 한 줄 표, E5 4절 14항·D-126. 장소 레코드의 line_src가 "wikidata")이 있으면 그것,
 * 없으면 원문(1판과 같은 차례): Wikivoyage 원문 앞 두 문장, 없으면 Wikidata 설명(한국어 → 영어 → 스페인어 순으로 1판은 한국어·영어만 봤다).
 * src: 원문 샤드에서 읽은 {en: {text, page}, es: {...}} 또는 {none: true}. 돌려주는 값: {text, lang, note} 또는 null(보일 글이 없음)
 */
export function fallbackView(p, src) {
  if (p && p.line && p.line_src === "wikidata") return { text: p.line, lang: "ko", note: "Wikidata 설명을 한국어로 옮긴 한 줄입니다(생성). 자세한 설명은 아직 없습니다." };
  if (src && !src.none && (src.en || src.es)) {
    const s = src.en || src.es;
    return { text: firstSentences(s.text, 2), lang: src.en ? "en" : "es", note: `한국어 설명이 아직 없습니다. 위는 ${src.en ? "영문" : "스페인어"} Wikivoyage 원문 앞부분입니다.` };
  }
  const wd = (p && p.desc ? p.desc : []).filter((d) => d.src === "wikidata" && d.text);
  const d = wd.find((x) => x.lang === "ko") || wd.find((x) => x.lang === "en");
  if (!d) return null;
  return { text: d.text, lang: d.lang, note: d.lang === "ko" ? "Wikidata 설명입니다. 자세한 한국어 설명은 아직 없습니다." : "한국어 설명이 아직 없습니다. 위는 Wikidata 설명 원문입니다." };
}

// ── 출처 표기(문서 04 9절, D-021 ⑦). 1판 상세와 같은 문구와 링크 ──
/**
 * 생성 설명 줄(1판: "생성 설명(날짜) · 글 출처 N종 · 링크들, Wikidata 설명. 출처 표기 글").
 * 돌려주는 값: {lead, links: [{label, url}], wikidata, tail} — 화면은 lead + 링크(쉼표로) + (", ")"Wikidata 설명" + tail 차례로 잇는다
 */
export function genNoteView(ko) {
  if (!ko) return null;
  const sources = ko.sources || [];
  return {
    lead: `생성 설명(${ko.generated || "날짜 없음"}) · 글 출처 ${ko.source_count}종 · `,
    links: sources.filter((s) => s.url).map((s) => ({ label: `${s.lang}.${s.kind} · ${s.title}`, url: s.url })),
    wikidata: sources.some((s) => s.kind === "wikidata"),
    tail: `. ${ko.attribution || ""}`,
  };
}
/**
 * 출처 줄(1판: "출처: Wikidata(CC0) · © OpenStreetMap contributors(ODbL) · Wikivoyage(CC BY-SA 4.0) · 문서 이름" + 위키백과·웹사이트 링크).
 * wvPage: 원문 샤드에서 찾은 영문 Wikivoyage 문서 이름(1판과 같이 있을 때만 붙인다). 돌려주는 값: {text, links: [{label, url}]}. 출처가 하나도 없으면 text는 빈 문자열
 */
export function baseSourceView(p, wvPage = null) {
  const s = (p && p.src) || {}, l = (p && p.links) || {};
  const parts = (s.wd ? ["Wikidata(CC0)"] : []).concat(s.osm && s.osm.length ? ["© OpenStreetMap contributors(ODbL)"] : [], s.wv && s.wv.length ? [`Wikivoyage(CC BY-SA 4.0)${wvPage ? ` · ${wvPage}` : ""}`] : []);
  const links = [];
  if (l.enwiki) links.push({ label: "en.wikipedia", url: "https://en.wikipedia.org/wiki/" + encodeURIComponent(l.enwiki) });
  if (l.kowiki) links.push({ label: "ko.wikipedia", url: "https://ko.wikipedia.org/wiki/" + encodeURIComponent(l.kowiki) });
  if (l.web) links.push({ label: "웹사이트", url: l.web });
  return { text: parts.length || links.length ? `출처: ${parts.join(" · ")}` : "", links };
}

/** 데이터 라이선스 원문 주소(data/LICENSE-DATA.md와 같은 주소, D-025). 누를 때만 여는 링크다(앱이 부르는 외부 호출이 아니다) */
export const LICENSES = {
  cc0: { label: "CC0 1.0", url: "https://creativecommons.org/publicdomain/zero/1.0/" },
  odbl: { label: "ODbL 1.0", url: "https://opendatacommons.org/licenses/odbl/1-0/" },
  bysa: { label: "CC BY-SA 4.0", url: "https://creativecommons.org/licenses/by-sa/4.0/" },
};
/**
 * 펼친 장소 설명의 라이선스 링크(D-078 E5, 문서 04 9절). 그 장소 설명에 쓰인 데이터의 라이선스만, CC0 → ODbL → CC BY-SA 차례로 한 번씩.
 * Wikidata(src.wd) → CC0 1.0, OpenStreetMap(src.osm) → ODbL 1.0, Wikivoyage(src.wv, Wikivoyage 영업시간·가격 참고값, 원문 앞부분) → CC BY-SA 4.0,
 * 한국어 생성 설명(ko, 위키백과·위키보야지를 바탕으로 만든 글) → CC BY-SA 4.0. fallbackWv: 한국어 설명 대신 Wikivoyage 원문 앞부분을 보이는가.
 * 돌려주는 값: [{key, label, url}]
 */
export function licenseLinks(p, { ko = null, fallbackWv = false } = {}) {
  const s = (p && p.src) || {};
  const wvRef = (p && p.hrs_src === "wikivoyage") || (p && p.price && p.price.src === "wikivoyage");
  const keys = [s.wd && "cc0", s.osm && s.osm.length && "odbl", ((s.wv && s.wv.length) || wvRef || fallbackWv || ko) && "bysa"].filter(Boolean);
  return keys.map((k) => ({ key: k, ...LICENSES[k] }));
}

// ── 대표 사진(D-138): 장소 설명을 펼칠 때 Wikimedia Commons에서 불러오는 사진 한 장 ──
/** 불러오는 축소본의 폭(픽셀). Commons가 만들어 두는 크기의 하나다. 추정: 330은 넓은 화면에서 흐리고, 960은 한 장이 200KB 안팎이라 500으로 정했다(실측 1장 57KB) */
export const PHOTO_WIDTH = 500;
const PHOTO_EXT = /\.(jpe?g|png|webp|gif)$/i;
/**
 * entry: 사진 표(data/images/, E1 4절 25항)의 값 [Commons 파일 이름, 저작자, 라이선스 이름]. 파일 이름만 든 글도 받는다. title: 장소 이름(대체 글에 쓴다).
 * 돌려주는 값: {src: 사진 주소(Commons가 안내하는 Special:Redirect/file에 폭을 붙인 것), page: 파일 설명 페이지(저작자와 라이선스가 있다), alt,
 *   credit: 출처 줄에 적을 "저작자 · 라이선스"(둘 다 없으면 빈 글)}
 * 파일 이름이 없거나 사진 형식이 아니거나 제목에 쓸 수 없는 글자가 있으면 null
 */
export function photoView(entry, title = "") {
  const [file, artist, license] = Array.isArray(entry) ? entry : [entry, "", ""];
  const name = typeof file === "string" ? file.trim() : "";
  if (!name || !PHOTO_EXT.test(name) || /[\u0000-\u001f<>[\]{}|#]/.test(name)) return null;
  const enc = encodeURIComponent(name.replace(/ /g, "_"));
  const credit = [artist, license].map((v) => (typeof v === "string" ? v.trim() : "")).filter(Boolean).join(" · ");
  return { src: `https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/${enc}&width=${PHOTO_WIDTH}`, page: `https://commons.wikimedia.org/wiki/File:${enc}`, alt: title ? `${title} 사진` : "장소 사진", credit };
}

// ── 구글맵 링크 2개(1판과 같은 형식, D-035. 사용자가 열 때만 나가는 링크) ──
/**
 * cityName: 장소가 든 도시의 원어 이름(1판: es → local → en). 돌려주는 값: {place: 이름 검색 링크(이름이 없으면 null), coord: 좌표 링크(좌표가 없으면 null)}
 */
export function mapLinks(p, cityName = "") {
  if (!p) return { place: null, coord: null };
  const n = p.n || {};
  const okCoord = Number.isFinite(p.lat) && Number.isFinite(p.lon);
  return { place: gmapsPlace(n.local || placeName(p), cityName), coord: okCoord ? gmapsCoord(p.lat, p.lon) : null };
}
/** 1판 app.js에서 복사(T-078): 구글맵 검색에 붙이는 도시 이름 */
export const cityQueryName = (c) => (c ? (c.n && (c.n.es || c.n.local || c.n.en)) || "" : "");

// ── 대안 장소(1판: 같은 범주, 2km 안. 점수는 보이지 않는다) ──
/** alts: E2 placeAlternatives의 결과 [{p, dist}]. 돌려주는 값: [{id, title, local, icon, dist}] */
export function altRows(alts = []) {
  return (alts || []).filter((a) => a && a.p).map((a) => ({ id: a.p.id, title: placeTitle(a.p), local: placeLocal(a.p), icon: (a.p.cat || [])[0] || null, dist: Number.isFinite(a.dist) ? dist(a.dist) : "" }));
}
