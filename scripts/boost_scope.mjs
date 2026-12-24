#!/usr/bin/env node
// 추천 보강 표(pipeline/e1/boost.json, E1 4절 22항, D-124)의 검수 범위와 표의 줄이 추천에서 놓이는 자리를 낸다.
// 범위: 여행지 111곳의 1등급 볼거리(식당·카페·숙박 범주가 없는 곳) 가운데 Wikivoyage에 실렸는데 사이트링크가 0인 곳.
//   안내서에 실릴 만큼 알려졌어도 Wikidata 연결이 없어 관심도가 0이라 추천 순위에 오르지 못하는 곳이다. 전부를 표에 넣는다는 뜻이 아니라 줄 후보를 찾을 때 읽는 목록이다.
// 표의 줄: 앱과 같은 순서로 표들을 붙인 뒤(보강 → 제외 → 머무는 시간 → 한 덩어리 → 유지) 그 여행지의 기본 추천(취향 없음)에서 몇 위인지 적는다.
//   후보는 화면과 같다: 그 여행지의 1등급 + 소속 지자체 도시 파일의 2등급(1등급 목록에 올린 곳은 뺀다). rank_before는 보강 표를 붙이지 않았을 때의 자리다(2등급에만 있던 곳은 null).
//   큰 장소 안의 곳(한 덩어리 표)은 추천에 따로 나오지 않으므로 rank가 null이고 part에 큰 장소 이름이 있다.
// 파일을 바꾸지 않는다. 실행: node scripts/boost_scope.mjs [--list]   (--list: 범위의 곳을 한 줄씩 낸다)
import { readFileSync, existsSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { recommendForDestination } from "../app/src/engines/e2.js";
import { applyBoost, boostAdded, applyNorec, applyStay, applyGroup, applyKeep, applyPlaceKo, placeName } from "../app/src/data/places.js";
import { inDest, destName, memberIds } from "../app/src/data/dest.js";

const ROOT = new URL("../", import.meta.url);
const gz = (f) => JSON.parse(gunzipSync(readFileSync(new URL("data/" + f, ROOT))).toString("utf8"));
const js = (f) => JSON.parse(readFileSync(new URL(f, ROOT), "utf8"));
const raw = gz("places_tier1.json.gz"), boost = js("data/boost.json");
const named = applyPlaceKo(raw, js("data/e5/index.json"), gz("e5/lines.json.gz"));
const tables = (list) => applyKeep(applyGroup(applyStay(applyNorec(list, js("data/norec.json")), js("data/stay.json")), js("data/group.json")), js("data/keep.json"));
const tier1 = tables(applyBoost(named, boost)), tier1before = tables(named);
const cities = gz("cities.json.gz"), cityById = new Map(cities.map((c) => [c.id, c]));
const dests = cities.filter((c) => c.dest && c.dest.rank).sort((a, b) => a.dest.rank - b.dest.rank);
// 화면과 같은 2등급 읽기(controller의 도시 파일 읽기): 소속 지자체마다 파일을 읽고, 2등급이 없는 지자체는 파일도 없다
const tier2file = (id) => (existsSync(new URL(`data/places_tier2/${id}.json.gz`, ROOT)) ? gz(`places_tier2/${id}.json.gz`) : []);
const tier2of = (c) => memberIds(c).filter((m) => ((cityById.get(m) || {}).places?.tier2 ?? 1) > 0).flatMap(tier2file);
const added = boostAdded(boost);
const rows = js("pipeline/e1/boost.json").rows || [], inTable = new Set(rows.map((r) => r.id));
const NOT_SIGHT = ["restaurant", "cafe", "lodging"];
const sight = (p) => !p.cat.some((c) => NOT_SIGHT.includes(c));
const listed = (p) => !!(p.src && Array.isArray(p.src.wv) && p.src.wv.length);
const noPop = (p) => !((p.pop && p.pop.sl) || 0);

let sights = 0, zero = 0, scope = 0, covered = 0;
const per = [];
for (const c of dests) {
  const list = raw.filter((p) => inDest(p, c) && sight(p));
  const z = list.filter(noPop), s = z.filter(listed);
  sights += list.length; zero += z.length; scope += s.length; covered += s.filter((p) => inTable.has(p.id)).length;
  if (s.length) per.push({ dest: destName(c), scope: s.length, in_table: s.filter((p) => inTable.has(p.id)).length });
  if (process.argv.includes("--list")) for (const p of s) console.log(JSON.stringify({ dest: destName(c), id: p.id, name: placeName(p), cat: p.cat, wv: p.src.wv.map((w) => `${w.lang}:${w.page}:${w.idx}`), in_table: inTable.has(p.id) }));
}
for (const r of per) console.log(JSON.stringify(r));

// 표의 줄이 추천에서 놓이는 자리
const byId = new Map(tier1.map((p) => [p.id, p]));
for (const r of rows) {
  const p = byId.get(r.id);
  if (!p) { console.log(JSON.stringify({ row: r.id, name: r.name, missing: true })); continue; }
  const c = dests.find((d) => inDest(p, d));
  const rows2 = c ? tier2of(c) : [];
  const rankIn = (t1, t2) => { const i = c ? recommendForDestination(t1.filter((q) => inDest(q, c)).concat(t2), { tastes: [], limit: 100000 }).findIndex((x) => x.p.id === p.id) : -1; return i < 0 ? null : i + 1; };
  console.log(JSON.stringify({ row: r.id, name: placeName(p), dest: c ? destName(c) : null, from_tier2: !!r.tier2, sl: p.pop.sl, pv: p.pop.pv, rank_before: rankIn(tier1before, rows2), rank: rankIn(tier1, rows2.filter((q) => !added.has(q.id))), part: p.part ? p.part.name : null, norec: !!p.norec }));
}
console.log(JSON.stringify({ destinations: dests.length, sights, zero_pop: zero, scope, scope_in_table: covered, table_rows: rows.length, rows_from_tier2: rows.filter((r) => r.tier2).length, added: (boost.add || []).length }));
