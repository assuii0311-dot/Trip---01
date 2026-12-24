#!/usr/bin/env node
// 추천 유지 표(pipeline/e1/keep.json, E1 4절 21항, D-120)의 검수 범위를 낸다.
// 범위: 여행지 111곳마다, 종류 규칙(E2 4절 4항, D-117)이 언제나 빼는 곳(기차역·묘지) 가운데 규칙이 없다면 기본 추천(취향 없음) 상위 N곳에 들 곳.
// 규칙이 없을 때의 순위는 그 곳들에 추천 유지 표시(reckeep)를 붙여 추천을 내어 구한다. 파일을 바꾸지 않는다.
// 실행: node scripts/keep_scope.mjs [--top 30]
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { recommendForDestination, REC_SKIP_KIND } from "../app/src/engines/e2.js";
import { stayKind } from "../app/src/engines/e4.js";
import { applyNorec, applyStay, applyGroup, applyPlaceKo, placeName } from "../app/src/data/places.js";
import { inDest, destName } from "../app/src/data/dest.js";

const ROOT = new URL("../", import.meta.url);
const gz = (f) => JSON.parse(gunzipSync(readFileSync(new URL("data/" + f, ROOT))).toString("utf8"));
const js = (f) => JSON.parse(readFileSync(new URL(f, ROOT), "utf8"));
const arg = (name, def) => { const i = process.argv.indexOf(name); return i > 0 ? Number(process.argv[i + 1]) : def; };
const top = arg("--top", 30);
const tier1 = applyGroup(applyStay(applyNorec(applyPlaceKo(gz("places_tier1.json.gz"), js("data/e5/index.json"), gz("e5/lines.json.gz")), js("data/norec.json")), js("data/stay.json")), js("data/group.json"));
const dests = gz("cities.json.gz").filter((c) => c.dest && c.dest.rank).sort((a, b) => a.dest.rank - b.dest.rank);
const table = new Set((js("pipeline/e1/keep.json").rows || []).map((r) => r.id));
const always = (p) => REC_SKIP_KIND[stayKind(p)] === true;
const scope = [];
for (const c of dests) {
  const list = tier1.filter((p) => inDest(p, c));
  if (!list.some(always)) continue;
  const rec = recommendForDestination(list.map((p) => (always(p) ? { ...p, reckeep: true } : p)), { tastes: [], limit: top }).map((r) => r.p);
  rec.forEach((p, i) => { if (always(p)) scope.push({ dest: destName(c), rank: i + 1, id: p.id, kind: stayKind(p), name: placeName(p), sl: (p.pop && p.pop.sl) || 0, her: p.her || [], in_table: table.has(p.id) }); });
}
for (const r of scope) console.log(JSON.stringify(r));
const inScope = new Set(scope.map((r) => r.id));
console.log(JSON.stringify({ top, destinations: dests.length, scope: scope.length, stations: scope.filter((r) => r.kind === "station").length, cemeteries: scope.filter((r) => r.kind === "cemetery").length, bic: scope.filter((r) => r.her.includes("Q23712")).length, table_rows: table.size, rows_out_of_scope: [...table].filter((id) => !inScope.has(id)).length }));
