// 여행지(도시 또는 섬) 보조(순수 함수). 섬은 members(소속 지자체 ID)를 가진 도시 모양 레코드다(D-030, E1 4절 14항).
// 장소의 city는 항상 지자체 ID이므로, 섬을 고른 여행에서는 "그 지자체가 속한 여행지"를 이 모듈로 찾는다.

import { NOREC_LEAD } from "./places.js";

export const isIsland = (c) => !!c && c.kind === "island";

/** 여행지가 포함하는 지자체 ID 목록(도시는 자기 자신) */
export const memberIds = (c) => (c ? (c.members && c.members.length ? c.members : [c.id]) : []);

/** 장소가 여행지 안에 있는가 */
export const inDest = (p, c) => !!c && !!p && (p.city === c.id || (!!c.members && c.members.includes(p.city)));

/** 표시 이름: 한국어 → 영어 → 스페인어 → 현지어 */
export const destName = (c) => (c ? c.n?.ko || c.n?.en || c.n?.es || c.n?.local || c.id : "");

/**
 * 장소 → 여행지 ID 함수를 만든다. 여행 도시 목록에 그 지자체가 직접 있으면 그 지자체,
 * 없으면 그 지자체를 포함하는 섬(목록에서 앞선 것), 둘 다 아니면 null.
 */
export function makeDestOf(cities, tripCityIds) {
  const exact = new Set(tripCityIds);
  const via = new Map();
  for (const id of tripCityIds) {
    const c = cities.find((x) => x.id === id);
    for (const m of (c && c.members) || []) if (!via.has(m)) via.set(m, id);
  }
  return (p) => (p && exact.has(p.city) ? p.city : (p && via.get(p.city)) || null);
}

/**
 * E5가 만든 여행지 한국어 소개를 도시 레코드에 붙인다(E5 4절 8항, D-032). 새 배열을 돌려주고 입력은 바꾸지 않는다.
 * 붙는 필드: ko{summary, sources, confidence, generated, food}. food는 대표 음식 한 줄(E5 4절 12항, D-046)이고 출처에 음식 이름이 없는 여행지에는 없다.
 * 한국어 이름이 없는 여행지는 생성한 이름을 n.ko에 넣고 n.ko_src를 "generated"로 표시한다.
 */
export function applyDestinationKo(cities, e5) {
  const items = (e5 && e5.items) || {};
  return cities.map((c) => {
    const it = items[c.id];
    if (!it) return c;
    const n = !c.n?.ko && it.name_ko ? { ...c.n, ko: it.name_ko, ko_src: "generated" } : c.n;
    return { ...c, n, ko: { summary: it.summary, sources: it.sources || [], confidence: it.confidence, generated: it.generated, food: it.food || null } };
  });
}

/**
 * 지자체 이름 표(E5 4절 15항, D-130. data/e5/names.json의 cities)를 한국어 이름이 없는 지자체에 붙인다. 새 배열을 돌려주고 입력은 바꾸지 않는다.
 * 붙인 이름은 n.ko에 넣고 n.ko_src를 "generated"로 표시한다. 이미 한국어 이름이 있는 곳(기준 데이터, 여행지 소개의 생성 이름)은 그대로 둔다. 표가 없거나 모르는 꼴이면 그대로 돌려준다
 */
export function applyCityNames(cities, file) {
  const map = file && file.format === "trip01-e5-names" && file.cities && typeof file.cities === "object" ? file.cities : null;
  if (!map) return cities;
  return cities.map((c) => (c && !(c.n && c.n.ko) && typeof map[c.id] === "string" && map[c.id] ? { ...c, n: { ...c.n, ko: map[c.id], ko_src: "generated" } } : c));
}

/**
 * 다른 표기 표(E1 4절 24항, D-137. data/alias.json)의 표기를 레코드의 alt에 붙인다. 새 배열을 돌려주고 입력은 바꾸지 않는다.
 * key: "cities"(지자체·섬 여행지) 또는 "places"(1등급 장소). alt는 여행지 찾기가 이름을 견줄 때만 쓰고 화면에는 보이지 않는다.
 * 표가 없거나 모르는 꼴이면, 또는 그 종류의 칸이 없으면 그대로 돌려준다
 */
export function applyAlias(list, file, key) {
  const map = file && file.format === "trip01-alias" && file[key] && typeof file[key] === "object" ? file[key] : null;
  if (!map) return list;
  return list.map((r) => {
    const alt = r && Array.isArray(map[r.id]) ? map[r.id].filter((v) => typeof v === "string" && v.trim()) : [];
    return alt.length ? { ...r, alt } : r;
  });
}

/**
 * 추천 제외 표(E1 4절 18항, data/norec.json)에 따라 여행지의 대표 명소를 바꿔 끼운다(E2 4절 4-1항, D-092). 새 배열을 돌려주고 입력은 바꾸지 않는다.
 * 대표 명소(c.hl)에 제외 장소가 든 도시만 바뀐다. hl은 E1이 같은 규칙으로 다시 고른 목록(file.hl[도시 ID])이고, 그 목록이 없으면 제외 장소만 뺀 것이다.
 * 뺀 항목은 hlx에 남긴다. 화면에는 보이지 않고 여행지 검색이 그 이름으로도 찾는 데만 쓴다. 표가 없거나 모르는 종류면 그대로 둔다.
 */
export function applyNorecHl(cities, file) {
  const items = file && file.format === "trip01-norec" && file.items && typeof file.items === "object" ? file.items : null;
  if (!items) return cities;
  const out = (h) => !!(h && items[h.id] && NOREC_LEAD[items[h.id].kind]);
  const fixes = file.hl && typeof file.hl === "object" ? file.hl : {};
  return cities.map((c) => {
    const gone = (c.hl || []).filter(out);
    if (!gone.length) return c;
    const next = Array.isArray(fixes[c.id]) ? fixes[c.id] : c.hl;
    return { ...c, hl: next.filter((h) => h && !out(h)), hlx: gone };
  });
}
