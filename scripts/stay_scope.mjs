#!/usr/bin/env node
// 머무는 시간 검수 표(pipeline/e1/stay.json, E1 4절 19항, D-098)의 검수 대상을 뽑는다.
// 검수 범위: 여행지 111곳의 기본 추천(취향 없음, 3일, 하루 6곳)에 드는 1등급 장소 가운데 사이트링크가 30개 이상인 곳.
// 같은 데이터에 같은 목록을 낸다(사이트링크가 많은 순, 동률은 ID 순).
// 실행: node scripts/stay_scope.mjs [--min-sl 30] [--out 목록.jsonl]
//   --out이 없으면 요약만 찍는다. 요약에는 표의 "검수한 곳"(reviewed)에 아직 없는 곳의 수가 들어간다(데이터를 다시 만든 뒤 새로 범위에 든 곳).
//   목록의 rule은 검수 표를 빼고 규칙만으로 낸 값(종류별 값 또는 범주별 기본값), table은 표의 값이다.
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { recommendForDestination } from "../app/src/engines/e2.js";
import { dwellOf, stayKind } from "../app/src/engines/e4.js";
import { applyNorec } from "../app/src/data/places.js";
import { inDest } from "../app/src/data/dest.js";

const ROOT = new URL("../", import.meta.url);
const gz = (f) => JSON.parse(gunzipSync(readFileSync(new URL("data/" + f, ROOT))).toString("utf8"));
const arg = (name, def) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : def; };
const MIN_SL = Number(arg("--min-sl", 30)), OUT = arg("--out", null);
const DAYS = 3, DAY_CAPACITY = 6;

const tier1 = applyNorec(gz("places_tier1.json.gz"), JSON.parse(readFileSync(new URL("data/norec.json", ROOT), "utf8")));
const cities = gz("cities.json.gz");
const dests = cities.filter((c) => c.dest && c.dest.rank).sort((a, b) => a.dest.rank - b.dest.rank || String(a.id).localeCompare(String(b.id)));
const table = JSON.parse(readFileSync(new URL("pipeline/e1/stay.json", ROOT), "utf8"));
const reviewed = new Set((table.reviewed && table.reviewed.ids) || []), listed = new Map((table.rows || []).map((r) => [r.id, r.min]));
const wd = (p) => ((p.desc || []).find((d) => d.src === "wikidata" && d.lang === "en") || {}).text || null;

const seen = new Map();
for (const c of dests) {
  const ps = tier1.filter((p) => inDest(p, c));
  for (const r of recommendForDestination(ps, { tastes: [], balance: "balance", dayCapacity: DAY_CAPACITY, days: DAYS })) {
    if (((r.p.pop && r.p.pop.sl) || 0) >= MIN_SL && !seen.has(r.p.id)) seen.set(r.p.id, { p: r.p, c });
  }
}
const rows = [...seen.values()].sort((a, b) => b.p.pop.sl - a.p.pop.sl || String(a.p.id).localeCompare(String(b.p.id)))
  .map(({ p, c }) => ({ id: p.id, ko: p.n.ko || null, local: p.n.local || p.n.es || null, en: p.n.en || null, dest: c.id, dest_name: (c.n && (c.n.ko || c.n.es)) || c.name || c.id,
    sl: p.pop.sl, cat: p.cat, kind: stayKind(p), rule: dwellOf(p), table: listed.has(p.id) ? listed.get(p.id) : null, wd_en: wd(p) }));
const fresh = rows.filter((r) => !reviewed.has(r.id));
console.log(JSON.stringify({ min_sl: MIN_SL, days: DAYS, day_capacity: DAY_CAPACITY, destinations: dests.length, scope: rows.length, reviewed: reviewed.size, not_reviewed: fresh.length, table_rows: listed.size, rows_out_of_scope: [...listed.keys()].filter((id) => !seen.has(id)).length }));
if (OUT) writeFileSync(OUT, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
