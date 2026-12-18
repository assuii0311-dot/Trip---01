#!/usr/bin/env node
// 추천 제외 표(pipeline/e1/norec.json, E1 4절 18항, D-090)의 검수 대상을 뽑는다.
// 검수 범위: 여행지마다 1등급 장소의 인기 점수(E2 4절 3항) 상위 20곳 + 여행지 소개의 대표 명소(cities의 hl).
// 같은 데이터에 같은 목록을 낸다(여행지는 ID 순, 여행지 안에서는 인기 순, 동률은 ID 순).
// 실행: node scripts/norec_scope.mjs [--top 20] [--out 목록.jsonl]
//   --out이 없으면 요약만 찍는다. 요약에는 표의 "검수한 곳"(reviewed)에 아직 없는 곳의 수가 들어간다(데이터를 다시 만든 뒤 새로 범위에 든 곳).
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { popularity } from "../app/src/engines/e2.js";
import { inDest } from "../app/src/data/dest.js";

const ROOT = new URL("../", import.meta.url);
const gz = (f) => JSON.parse(gunzipSync(readFileSync(new URL("data/" + f, ROOT))).toString("utf8"));
const arg = (name, def) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : def; };
const TOP = Number(arg("--top", 20)), OUT = arg("--out", null);

const tier1 = gz("places_tier1.json.gz"), cities = gz("cities.json.gz");
const destIds = Object.keys(gz("e5/destinations.json.gz").items).sort();
const index = JSON.parse(readFileSync(new URL("data/e5/index.json", ROOT), "utf8")), lines = gz("e5/lines.json.gz").lines || {};
const table = JSON.parse(readFileSync(new URL("pipeline/e1/norec.json", ROOT), "utf8"));
const reviewed = new Set((table.reviewed && table.reviewed.ids) || []), listed = new Set((table.rows || []).map((r) => r.id));
const byId = new Map(tier1.map((p) => [p.id, p]));
const wd = (p, lang) => ((p.desc || []).find((d) => d.src === "wikidata" && d.lang === lang) || {}).text || null;

const rows = [], seen = new Set();
for (const cid of destIds) {
  const c = cities.find((x) => x.id === cid); if (!c) continue;
  const all = tier1.filter((p) => inDest(p, c)), pop = popularity(all);
  const top = [...all].sort((a, b) => pop(b) - pop(a) || String(a.id).localeCompare(String(b.id))).slice(0, TOP);
  const hl = (c.hl || []).map((h) => byId.get(typeof h === "string" ? h : h.id)).filter(Boolean);
  const put = (p, rank) => {
    if (seen.has(p.id)) return; seen.add(p.id);
    rows.push({ dest: cid, dest_name: (c.n && (c.n.ko || c.n.es)) || c.name || cid, rank, id: p.id, ko: p.n.ko || index.names[p.id] || null, local: p.n.local || p.n.es || null, en: p.n.en || null,
      cat: p.cat, her: (p.her || []).length > 0, guide: ((p.src && p.src.wv) || []).length > 0, hrs: p.hrs || null, price: p.price ? p.price.raw || (p.price.free ? "free" : null) : null,
      wd_en: wd(p, "en"), wd_es: wd(p, "es"), line_ko: lines[p.id] || null, web: (p.links && p.links.web) || null });
  };
  top.forEach((p, i) => put(p, i + 1));
  hl.forEach((p) => put(p, "hl"));
}
const fresh = rows.filter((r) => !reviewed.has(r.id));
console.log(JSON.stringify({ top: TOP, destinations: destIds.length, scope: rows.length, reviewed: reviewed.size, not_reviewed: fresh.length, table_rows: listed.size, rows_out_of_scope: [...listed].filter((id) => !seen.has(id)).length }));
if (OUT) writeFileSync(OUT, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
