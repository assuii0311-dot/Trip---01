// 장소 데이터의 순수 함수들(검색, 필터, 거리). 테스트는 tests/app/places.test.js
export function hav(lat1, lon1, lat2, lon2) {
  const p = Math.PI / 180, dLat = (lat2 - lat1) * p, dLon = (lon2 - lon1) * p;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * p) * Math.cos(lat2 * p) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(Math.min(1, a)));
}

export function normalize(s) {
  return (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** 해외 대표 명소 구분(E2 4절 2항, D-025): 영어 조회 비중 0.5 이상이고 사이트링크 10 이상 */
export function isForeignLandmark(p, th = { share: 0.5, sitelinks: 10 }) {
  const pop = p.pop || {};
  return (pop.en_share ?? 0) >= th.share && (pop.sl ?? 0) >= th.sitelinks;
}

export function placeName(p) {
  const n = p.n || {};
  return n.ko || n.local || n.es || n.en || p.id;
}

/** 병기 명칭(D-021 ⑥): 한국어가 있으면 현지어/영어를 보조로. 바스크·카탈루냐·갈리시아 명칭이 있으면 현지 명칭 · 스페인어 */
export function altNames(p) {
  const n = p.n || {};
  const local = n.ca || n.eu || n.gl ? `${n.local}${n.es && n.es !== n.local ? " · " + n.es : ""}` : n.local;
  const parts = [];
  if (local && local !== placeName(p)) parts.push(local);
  if (n.en && n.en !== local && n.en !== placeName(p) && n.en !== n.local) parts.push(n.en);
  return parts.join(" / ");
}

export function filterPlaces(places, { cityId, cats, query, tier } = {}) {
  const q = normalize(query);
  return places.filter((p) => {
    if (cityId && p.city !== cityId) return false;
    if (tier && p.tier !== tier) return false;
    if (cats && cats.length && !p.cat.some((c) => cats.includes(c))) return false;
    if (q) {
      const hay = Object.values(p.n || {}).filter((v) => typeof v === "string").map(normalize).join(" ");
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

/** 기본 정렬: 대표성(사이트링크, 영어 조회) 내림차순 */
export function sortByProminence(places) {
  return [...places].sort((a, b) => ((b.pop?.sl ?? 0) - (a.pop?.sl ?? 0)) || (((b.pop?.pv?.en ?? 0) + (b.pop?.pv?.es ?? 0)) - ((a.pop?.pv?.en ?? 0) + (a.pop?.pv?.es ?? 0))) || String(a.id).localeCompare(String(b.id)));
}

/**
 * E5 색인의 생성 이름을 장소에 붙인다(E5 4절 4항·9항, D-033). 새 배열을 돌려주고 입력은 바꾸지 않는다.
 * 한국어 이름이 이미 있는 장소는 그대로 둔다. 붙인 이름은 n.ko_src를 "generated"로 표시한다.
 * 색인의 name_fixes(E5 4절 13항, D-064)는 기준 데이터의 한국어 이름을 표기 사전에 맞춘 것이다. 있으면 그 이름으로 바꾸고 n.ko_src를 "fixed"로 표시한다.
 */
export function applyPlaceKo(places, index, lines = null) {
  const names = (index && index.names) || {}, fixes = (index && index.name_fixes) || {}, ln = (lines && lines.lines) || {};
  return places.map((p) => {
    const fixed = p.n?.ko && fixes[p.id] && fixes[p.id] !== p.n.ko ? fixes[p.id] : null;
    const name = names[p.id] && !p.n?.ko ? names[p.id] : null, line = ln[p.id] || null;
    if (!name && !fixed && !line) return p;
    return { ...p, ...(name ? { n: { ...p.n, ko: name, ko_src: "generated" } } : fixed ? { n: { ...p.n, ko: fixed, ko_src: "fixed" } } : {}), ...(line ? { line } : {}) };
  });
}

/** 추천 제외 사유(E2 4절 4항, D-090): 종류별 머리말(상세)과 짧은 말(목록 줄, 일정 칸의 "확인 필요"). not_single은 한 곳이 아닌 이름(순례길 전체, 여러 곳을 묶은 이름 등. D-093) */
export const NOREC_LEAD = { closed: "일반 관람이 안 되는 곳입니다", not_sight: "볼거리로 운영하는 곳이 아닙니다", not_single: "한 곳을 가리키는 이름이 아닙니다", gone: "지금은 없는 곳입니다" };
export const NOREC_SHORT = { closed: "일반 관람 불가", not_sight: "볼거리가 아님", not_single: "한 곳이 아님", gone: "지금은 없는 곳" };

/**
 * 추천 제외 표(E1 4절 18항, data/norec.json)를 장소에 붙인다. 새 배열을 돌려주고 입력은 바꾸지 않는다.
 * 표에 있는 장소만 norec: {kind, note, basis}를 단 새 레코드가 된다. 표가 없거나 모르는 종류면 그대로 둔다(아무 곳도 빼지 않는다).
 */
export function applyNorec(places, file) {
  const items = file && file.format === "trip01-norec" && file.items && typeof file.items === "object" ? file.items : null;
  if (!items) return places;
  return places.map((p) => {
    const x = items[p.id];
    return x && NOREC_LEAD[x.kind] ? { ...p, norec: { kind: x.kind, note: typeof x.note === "string" ? x.note : "", basis: x.basis === "추정" ? "추정" : "자료" } } : p;
  });
}

/**
 * 머무는 시간 검수 표(E1 4절 19항, data/stay.json, D-098)를 장소에 붙인다. 새 배열을 돌려주고 입력은 바꾸지 않는다.
 * 표에 있는 장소만 stay(분)를 단 새 레코드가 된다. 일정 엔진은 이 값을 종류별 값과 범주별 기본값보다 먼저 쓴다(E4 4절 1항 (나)).
 * 표가 없거나 값이 양의 정수가 아니면 그대로 둔다(규칙의 값만 쓴다).
 */
export function applyStay(places, file) {
  const items = file && file.format === "trip01-stay" && file.items && typeof file.items === "object" ? file.items : null;
  if (!items) return places;
  return places.map((p) => {
    const m = items[p.id];
    return Number.isInteger(m) && m > 0 ? { ...p, stay: m } : p;
  });
}

/**
 * 추천 보강 표(E1 4절 22항, data/boost.json, D-124)를 1등급 장소 목록에 붙인다. 새 배열을 돌려주고 입력은 바꾸지 않는다.
 * - items: Wikidata 연결이 없어 관심도가 0인 장소에, 사람이 확인한 Wikidata 항목의 관심도(pop: 사이트링크 수와 조회수)를 넣는다.
 *   통합 생성의 규칙과 같게, 관심도가 생긴 곳은 "검증되지 않은 장소"가 아니다(ver). 한국어 이름이 없는 곳에는 그 항목의 한국어 라벨(ko)을 붙인다(n.ko_src는 "wikidata").
 * - add: 2등급 도시 파일에 있던 장소의 레코드다. 목록 끝에 더한다(같은 ID가 이미 있으면 더하지 않는다).
 * 한국어 이름을 붙인 뒤(applyPlaceKo)에 부른다(생성 이름이 있는 곳의 이름은 바꾸지 않는다). 표가 없거나 다른 파일이면 그대로 둔다.
 */
export function applyBoost(places, file) {
  const items = file && file.format === "trip01-boost" && file.items && typeof file.items === "object" ? file.items : null;
  if (!items) return places;
  const have = new Set(places.map((p) => p.id));
  const add = (Array.isArray(file.add) ? file.add : []).filter((p) => p && p.id && !have.has(p.id));
  if (!add.length && !places.some((p) => items[p.id])) return places;
  const put = (p) => {
    const b = items[p.id];
    if (!b || !b.pop) return p;
    const named = b.ko && !(p.n && p.n.ko) ? { n: { ...p.n, ko: b.ko, ko_src: "wikidata" } } : {};
    return { ...p, ...named, pop: b.pop, ver: p.ver || b.pop.sl > 0 || !!b.pop.pv };
  };
  return places.map(put).concat(add.map((p) => put({ ...p, tier: 1 })));
}

/**
 * 이름과 한 줄 표(E5 4절 14항, data/e5/names.json, D-126)를 장소에 붙인다. 새 배열을 돌려주고 입력은 바꾸지 않는다.
 * 글 출처가 없어 생성 설명을 만들지 못하는 추천 장소에, 원어 이름을 옮긴 한국어 이름과 Wikidata 설명을 옮긴 한 줄을 붙인다.
 * - names: 한국어 이름이 없는 곳에만 붙인다(n.ko_src는 "generated"). 이미 한국어 이름이 있으면 그 장소에는 이름도 한 줄도 붙이지 않는다(한 줄이 표의 이름으로 시작하기 때문이다).
 * - lines: 한 줄 설명(line)도 Wikidata 한국어 설명도 없는 곳에만 붙이고 line_src를 "wikidata"로 표시한다(상세 화면이 생성 설명과 구별해 보인다).
 * 한국어 이름(applyPlaceKo)과 보강 표(applyBoost)를 붙인 뒤에 부른다. 표가 없거나 다른 파일이면 그대로 둔다.
 */
export function applyPlaceNames(places, file) {
  if (!file || file.format !== "trip01-e5-names") return places;
  const names = file.names || {}, lines = file.lines || {};
  return places.map((p) => {
    const name = names[p.id] || null, line = lines[p.id] || null;
    if ((!name && !line) || (p.n && p.n.ko)) return p;
    const useLine = line && !p.line && !(p.desc || []).some((d) => d.src === "wikidata" && d.lang === "ko" && d.text);
    if (!name && !useLine) return p;
    return { ...p, ...(name ? { n: { ...p.n, ko: name, ko_src: "generated" } } : {}), ...(useLine ? { line, line_src: "wikidata" } : {}) };
  });
}

/**
 * 매력과 평 표(E5 4절 16항, data/e5/highlights.json.gz, D-154)를 레코드(장소나 여행지)에 붙인다. 새 배열을 돌려주고 입력은 바꾸지 않는다.
 * 붙는 필드 charm: {title 매력 한 줄, text 매력, say 다녀온 사람들의 평, tip 팁, links [{url, label}] 읽은 글, app 생성 설명도 바탕으로 썼는가, date 만든 날짜}
 * 표에 이름(n)이 있고 레코드에 한국어 이름이 없으면 그 이름을 붙인다(n.ko_src는 "generated"). 표가 없거나 모르는 꼴이면 그대로 둔다
 */
export function applyHighlights(rows, file) {
  const items = file && file.format === "trip01-e5-highlights" && file.items && typeof file.items === "object" ? file.items : null;
  if (!items) return rows;
  const src = Array.isArray(file.sources) ? file.sources : [];
  return rows.map((r) => {
    const x = r && items[r.id];
    if (!x || !x.t || !x.c) return r;
    const links = (x.u || []).map((i) => src[i]).filter((s) => Array.isArray(s) && /^https?:\/\//.test(s[0] || "")).map(([url, label]) => ({ url, label: label || url }));
    const named = x.n && !(r.n && r.n.ko) ? { n: { ...r.n, ko: x.n, ko_src: "generated" } } : {};
    return { ...r, ...named, charm: { title: x.t, text: x.c, say: x.s || "", tip: x.p || "", links, app: !!x.app, date: file.generated || "" } };
  });
}

/** 추천 보강 표가 2등급에서 올린 장소의 ID 집합. 도시 파일을 읽을 때 같은 곳이 두 번 나오지 않게 빼는 데 쓴다(loader.withoutPlaces) */
export function boostAdded(file) {
  return new Set(file && file.format === "trip01-boost" && Array.isArray(file.add) ? file.add.filter((p) => p && p.id).map((p) => p.id) : []);
}

/**
 * 추천 유지 표(E1 4절 21항, data/keep.json, D-120)를 장소에 붙인다. 새 배열을 돌려주고 입력은 바꾸지 않는다.
 * 표에 있는 장소만 reckeep: true를 단 새 레코드가 된다. 추천 엔진은 이 표시가 있는 곳을 종류(기차역·묘지·경기장)로 빼지 않는다(E2 4절 4항).
 * 표가 없거나 다른 파일이면 그대로 둔다(종류 규칙만 쓴다).
 */
export function applyKeep(places, file) {
  const ids = file && file.format === "trip01-keep" && Array.isArray(file.items) && file.items.length ? new Set(file.items) : null;
  if (!ids) return places;
  return places.map((p) => (ids.has(p.id) ? { ...p, reckeep: true } : p));
}

/**
 * 한 덩어리 검수 표(E1 4절 20항, data/group.json, D-118)를 장소에 붙인다. 새 배열을 돌려주고 입력은 바꾸지 않는다.
 * 안쪽 장소는 part: {id, name}(큰 장소), 큰 장소는 parts: [{id, name}](안쪽 장소들. 널리 알려진 순)를 단 새 레코드가 된다.
 * 표의 with 목록에 든 안쪽 장소(함께 보는 곳, D-119: 언덕과 그 위의 성)는 part와 parts의 항목에 rel: "with"가 더 붙는다.
 * 안쪽 장소와 큰 장소가 둘 다 목록에 있을 때만 붙이고, 큰 장소가 다른 줄의 안쪽 장소인 줄(두 겹)은 붙이지 않는다. 표가 없으면 그대로 둔다(아무 곳도 묶지 않는다).
 * 이름은 붙일 때의 이름이므로 한국어 이름을 붙인 뒤(applyPlaceKo)에 부른다.
 */
export function applyGroup(places, file) {
  const items = file && file.format === "trip01-group" && file.items && typeof file.items === "object" ? file.items : null;
  if (!items) return places;
  const byId = new Map(places.map((p) => [p.id, p])), kids = new Map(), partOf = new Map();
  for (const [id, parent] of Object.entries(items)) {
    if (typeof parent !== "string" || id === parent || !byId.has(id) || !byId.has(parent) || items[parent] !== undefined) continue;
    if (!kids.has(parent)) kids.set(parent, []);
    kids.get(parent).push(byId.get(id)); partOf.set(id, parent);
  }
  if (!partOf.size) return places;
  const together = new Set(Array.isArray(file.with) ? file.with : []); // 함께 보는 곳(D-119)
  const ref = (p, kid) => ({ id: p.id, name: placeName(p), ...(together.has(kid) ? { rel: "with" } : {}) });
  return places.map((p) => (partOf.has(p.id) ? { ...p, part: ref(byId.get(partOf.get(p.id)), p.id) } : kids.has(p.id) ? { ...p, parts: sortByProminence(kids.get(p.id)).map((k) => ref(k, k.id)) } : p));
}

const namesView = (list, max) => (list.length ? { names: list.slice(0, max).map((x) => x.name), more: Math.max(0, list.length - max) } : null);
/** 큰 장소의 "안에서 볼 것"에 적을 이름들: {names: 앞에서 max개, more: 남은 수}. 안쪽 장소가 없으면 null. 함께 보는 곳(rel "with")은 withView가 낸다 */
export function partsView(p, max = 6) {
  return namesView((p && Array.isArray(p.parts) ? p.parts : []).filter((x) => x.rel !== "with"), max);
}
/** 큰 장소의 "함께 보는 곳"에 적을 이름들(D-119: 언덕과 그 위의 성): partsView와 같은 꼴. 없으면 null */
export function withView(p, max = 6) {
  return namesView((p && Array.isArray(p.parts) ? p.parts : []).filter((x) => x.rel === "with"), max);
}

/**
 * 안쪽 장소의 안내 한 줄("알람브라 안에 있는 곳입니다. 추천에는 알람브라만 나옵니다."). 안쪽 장소가 아니면 빈 문자열.
 * 함께 보는 곳(D-119)은 "산타 바르바라성에 가면 함께 보는 곳입니다. 추천에는 산타 바르바라성만 나옵니다."
 */
export const partNote = (p) => (p && p.part && p.part.name ? `${p.part.name}${p.part.rel === "with" ? "에 가면 함께 보는" : " 안에 있는"} 곳입니다. 추천에는 ${p.part.name}만 나옵니다.` : "");

/** 추천 제외 장소의 짧은 말("일반 관람 불가"). 제외 장소가 아니면 빈 문자열 */
export const norecShort = (p) => (p && p.norec ? NOREC_SHORT[p.norec.kind] || "" : "");

/** 추천 제외 장소의 사유 한 줄("일반 관람이 안 되는 곳입니다 · 스페인 왕실의 사저"). 근거가 추정이면 끝에 "(추정)". 제외 장소가 아니면 빈 문자열 */
export function norecNote(p) {
  const x = p && p.norec;
  if (!x || !NOREC_LEAD[x.kind]) return "";
  return `${NOREC_LEAD[x.kind]}${x.note ? ` · ${x.note}` : ""}${x.basis === "추정" ? " (추정)" : ""}`;
}

/**
 * 목록 카드의 한 줄 설명(D-039). 한국어 생성 설명의 첫 문장이 있으면 그것, 없으면 Wikidata 설명(한국어 → 영어 → 스페인어).
 * 반환 {text, lang} 또는 null. lang이 ko가 아니면 화면에서 원문임을 흐리게 보인다.
 */
export function placeLine(p) {
  if (p.charm && p.charm.title) return { text: p.charm.title, lang: "ko" }; // 매력 한 줄(E5 4절 16항, D-154)이 있으면 먼저
  if (p.line) return { text: p.line, lang: "ko" };
  const wd = (p.desc || []).filter((d) => d.src === "wikidata" && d.text);
  for (const lang of ["ko", "en", "es"]) { const d = wd.find((x) => x.lang === lang); if (d) return { text: d.text, lang }; }
  return null;
}

/** 그 샤드에 한국어 설명 파일이 있는가(색인에 없는 샤드는 요청하지 않는다) */
export const hasPlaceKoShard = (index, shard) => !!index && (index.place_shards || []).includes(shard);

/** 설명 출처의 영어 원문 앞 두 문장(E5 미생성 시 표시) */
export function firstSentences(text, n = 2) {
  if (!text) return "";
  const parts = text.replace(/\s+/g, " ").match(/[^.!?]+[.!?]+(\s|$)/g) || [text];
  return parts.slice(0, n).join("").trim();
}
