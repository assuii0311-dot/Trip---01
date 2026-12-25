#!/usr/bin/env node
// 이름과 한 줄(E5 4절 14항, D-126)의 대상을 낸다: 여행지마다 기본 추천(취향 없음) 상위 N곳에 드는데 한국어 이름이 없는 장소.
// 후보와 표는 화면과 같다: 그 여행지의 1등급 + 소속 지자체 도시 파일의 2등급, 표는 앱과 같은 순서(한국어 이름 → 보강 → 이름과 한 줄 → 제외 → 머무는 시간 → 한 덩어리 → 유지).
//   이미 내보낸 이름과 한 줄(data/e5/names.json)을 붙인 뒤에 세므로, 만든 곳은 대상에서 빠진다(다시 돌리면 남은 곳만 나온다).
// 한 곳이 여러 여행지의 추천에 들면 참고 순위가 앞선 여행지에 한 번만 넣는다. 순서는 여행지 참고 순위 → 그 여행지의 추천 순위.
// need_line: 한 줄을 만들 곳인가. Wikidata 설명(영어·스페인어)이 있고 한국어로 보이는 한 줄(생성 요약의 첫 문장, Wikidata 한국어 설명)이 없을 때다.
// --famous N(D-130): 여행지 찾기가 이름으로 찾는 유명한 장소(1등급, 위키백과 언어판 N개 이상) 가운데 한국어 이름이 없는 곳도 대상에 넣는다(추천 대상 뒤에, 언어판이 많은 순).
// --cities <디렉터리>(E5 4절 15항, D-130): 지자체 이름의 대상을 묶음으로 쓴다. 한국어 이름이 없는 지자체(여행지·섬 제외) 가운데
//   (가) 전에는 이름으로 찾을 수 없었고(인구 2만 미만, 영문 가이드 문서 없음) 유명한 장소(--famous의 N, 기본 10)가 있는 곳, (나) 지역 이름 표(data/areas.json)에 든 곳, (다) --extra로 준 ID(쉼표로 나눔).
//   묶음의 한 지자체: {id, names: {local, es, en, …}, community: 자치 지방의 원어 이름, pop}
// 파일을 바꾸지 않는다(--chunks·--cities를 주면 그 디렉터리에만 묶음 파일을 쓴다).
// 실행: node scripts/names_scope.mjs [--top 30] [--famous 10] [--list] [--chunks <묶음 디렉터리> [--size 40]] [--cities <묶음 디렉터리> [--extra Q1,Q2]]
import { readFileSync, existsSync, mkdirSync, writeFileSync, readdirSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { recommendForDestination } from "../app/src/engines/e2.js";
import { applyBoost, boostAdded, applyNorec, applyStay, applyGroup, applyKeep, applyPlaceKo, applyPlaceNames, placeLine } from "../app/src/data/places.js";
import { inDest, destName, memberIds, applyDestinationKo, applyCityNames } from "../app/src/data/dest.js";

const ROOT = new URL("../", import.meta.url);
const gz = (f) => JSON.parse(gunzipSync(readFileSync(new URL("data/" + f, ROOT))).toString("utf8"));
const js = (f) => JSON.parse(readFileSync(new URL(f, ROOT), "utf8"));
const opt = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const TOP = Number(opt("--top", 30)), SIZE = Number(opt("--size", 40)), CHUNKS = opt("--chunks", null), FAMOUS = Number(opt("--famous", 0)), CITY_CHUNKS = opt("--cities", null), EXTRA = String(opt("--extra", "")).split(",").filter(Boolean);
const boost = js("data/boost.json"), names = existsSync(new URL("data/e5/names.json", ROOT)) ? js("data/e5/names.json") : null;
const named = applyPlaceNames(applyBoost(applyPlaceKo(gz("places_tier1.json.gz"), js("data/e5/index.json"), gz("e5/lines.json.gz")), boost), names);
const tier1 = applyKeep(applyGroup(applyStay(applyNorec(named, js("data/norec.json")), js("data/stay.json")), js("data/group.json")), js("data/keep.json"));
// 지자체 이름은 앱과 같이 붙인다(여행지 설명의 한국어 이름 → 지자체 이름 표). 묶음의 city가 한국어여야 흔한 이름 앞에 붙일 수 있다
const cities = applyCityNames(applyDestinationKo(gz("cities.json.gz"), gz("e5/destinations.json.gz")), names), cityById = new Map(cities.map((c) => [c.id, c]));
const dests = cities.filter((c) => c.dest && c.dest.rank).sort((a, b) => a.dest.rank - b.dest.rank);
const tier2file = (id) => (existsSync(new URL(`data/places_tier2/${id}.json.gz`, ROOT)) ? gz(`places_tier2/${id}.json.gz`) : []);
const added = boostAdded(boost);
const tier2of = (c) => memberIds(c).filter((m) => ((cityById.get(m) || {}).places?.tier2 ?? 1) > 0).flatMap(tier2file).filter((p) => !added.has(p.id));
const HERITAGE = { Q23712: "bic", Q9259: "unesco" }; // 스페인 문화재, 유네스코 세계유산(pipeline/e5/places.py와 같다)

const seen = new Set(), rows = [];
const wikidataOf = (p) => (p.desc || []).filter((d) => d.src === "wikidata" && d.text).map((d) => ({ lang: d.lang, text: d.text }));
const rowOf = (p, cityName) => { const wd = wikidataOf(p), line = placeLine(p); return { id: p.id, names: Object.fromEntries(Object.entries(p.n || {}).filter(([k, v]) => v && k !== "ko_src")), cat: p.cat, city: cityName,
  heritage: [...new Set((p.her || []).map((h) => HERITAGE[h]).filter(Boolean))].sort(), wikidata: wd.filter((d) => d.lang === "en" || d.lang === "es"),
  need_line: wd.some((d) => d.lang === "en" || d.lang === "es") && !(line && line.lang === "ko") }; };
const slOf = (p) => (p.pop && p.pop.sl) || 0;
let slots = 0, noName = 0;
for (const c of dests) {
  const recs = recommendForDestination(tier1.filter((p) => inDest(p, c)).concat(tier2of(c)), { tastes: [], limit: TOP });
  slots += recs.length;
  recs.forEach((r, i) => {
    const p = r.p;
    if (p.n && p.n.ko) return;
    noName++;
    if (seen.has(p.id)) return;
    seen.add(p.id);
    rows.push({ dest: destName(c), rank: i + 1, ...rowOf(p, destName(c)) });
  });
}
// 유명한 장소(D-130): 그 장소가 든 여행지(없으면 지자체)의 이름을 city로 적는다
const homeOf = (p) => { const c = cityById.get(p.city); const isl = c && c.island ? cityById.get(c.island) : null; return c ? destName(c.dest || !isl ? c : isl) : ""; };
const famous = FAMOUS > 0 ? tier1.filter((p) => slOf(p) >= FAMOUS) : [];
const famousNoName = famous.filter((p) => !(p.n && p.n.ko)).sort((a, b) => slOf(b) - slOf(a) || (a.id < b.id ? -1 : 1));
for (const p of famousNoName) { if (seen.has(p.id)) continue; seen.add(p.id); rows.push({ dest: homeOf(p), rank: 0, ...rowOf(p, homeOf(p)) }); }
const summary = { top: TOP, destinations: dests.length, slots, slots_without_ko_name: noName, places: rows.length, need_line: rows.filter((r) => r.need_line).length, name_only: rows.filter((r) => !r.need_line).length };
if (FAMOUS > 0) summary.famous = { min_languages: FAMOUS, places: famous.length, without_ko_name: famousNoName.length };
// 지자체 이름의 대상(E5 4절 15항, D-130)
if (CITY_CHUNKS) {
  const regions = gz("regions.json.gz"), regionName = new Map(regions.map((r) => [r.id, (r.n && (r.n.local || r.n.es)) || r.id]));
  const cityNames = (names && names.cities) || {};
  const oldFindable = (c) => !!c.dest || c.kind === "island" || (c.pop || 0) >= 20000 || !!(c.wv && c.wv.en);
  const famousCities = new Set(tier1.filter((p) => slOf(p) >= (FAMOUS || 10)).map((p) => p.city));
  const areas = existsSync(new URL("data/areas.json", ROOT)) ? js("data/areas.json") : { items: [] };
  const areaCities = new Set((areas.items || []).flatMap((a) => a.cities || []));
  const why = (c) => (EXTRA.includes(c.id) ? "extra" : areaCities.has(c.id) ? "area" : !oldFindable(c) && famousCities.has(c.id) ? "famous" : "");
  const want = cities.filter((c) => !c.dest && c.kind !== "island" && !(c.n && c.n.ko) && !cityNames[c.id] && why(c)).sort((a, b) => (b.pop || 0) - (a.pop || 0) || (a.id < b.id ? -1 : 1));
  mkdirSync(CITY_CHUNKS, { recursive: true });
  const old = readdirSync(CITY_CHUNKS).filter((f) => /^city_\d+\.json$/.test(f)).sort();
  const taken = new Set(old.flatMap((f) => JSON.parse(readFileSync(`${CITY_CHUNKS}/${f}`, "utf8")).map((x) => x.id)));
  const start = old.length ? Math.max(...old.map((f) => Number(f.match(/\d+/)[0]))) : 0;
  const todo = want.filter((c) => !taken.has(c.id));
  let n = 0;
  for (let i = 0; i < todo.length; i += SIZE) { n++; writeFileSync(`${CITY_CHUNKS}/city_${String(start + n).padStart(3, "0")}.json`, JSON.stringify(todo.slice(i, i + SIZE).map((c) => ({ id: c.id,
    names: Object.fromEntries(Object.entries(c.n || {}).filter(([k, v]) => v && k !== "ko_src")), community: regionName.get(c.region && c.region.community) || "", pop: c.pop || 0 })), null, 1) + "\n"); }
  summary.cities = { dir: CITY_CHUNKS, want: want.length, by: { famous: want.filter((c) => why(c) === "famous").length, area: want.filter((c) => why(c) === "area").length, extra: want.filter((c) => why(c) === "extra").length }, new: n, places: todo.length, already: taken.size };
}
if (CHUNKS) {
  mkdirSync(CHUNKS, { recursive: true });
  const old = readdirSync(CHUNKS).filter((f) => /^chunk_\d+\.json$/.test(f)).sort();
  const taken = new Set(old.flatMap((f) => JSON.parse(readFileSync(`${CHUNKS}/${f}`, "utf8")).map((x) => x.id)));
  const start = old.length ? Math.max(...old.map((f) => Number(f.match(/\d+/)[0]))) : 0;
  const todo = rows.filter((r) => !taken.has(r.id));
  let n = 0;
  for (let i = 0; i < todo.length; i += SIZE) { n++; writeFileSync(`${CHUNKS}/chunk_${String(start + n).padStart(3, "0")}.json`, JSON.stringify(todo.slice(i, i + SIZE).map(({ dest, rank, ...r }) => r), null, 1) + "\n"); }
  summary.chunks = { dir: CHUNKS, new: n, from: start + 1, places: todo.length, already: taken.size };
}
if (process.argv.includes("--list")) for (const r of rows) console.log(`${r.dest}\t${r.rank}\t${r.id}\t${r.names.local || ""}\t${r.need_line ? (r.wikidata.find((d) => d.lang === "en") || r.wikidata[0]).text : "(설명 없음)"}`);
console.log(JSON.stringify(summary));
