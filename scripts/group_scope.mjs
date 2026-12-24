#!/usr/bin/env node
// 한 덩어리 검수 표(pipeline/e1/group.json, E1 4절 20항, D-118)에 넣을 후보를 읽기 위한 목록을 낸다.
// 큰 장소 후보: 머무는 시간 검수 표의 검수한 곳(pipeline/e1/stay.json의 reviewed. 여행지 111곳의 기본 추천 3일·하루 6곳 가운데 사이트링크 30개 이상).
// 안쪽 후보: 큰 장소에서 반경 안에 있고, 그 여행지의 기본 추천 90곳(취향 없음)이나 취향 하나를 골랐을 때의 추천 90곳에 드는 1등급 장소.
// 가깝다고 안쪽 장소인 것은 아니다. 목록을 읽고 사람이 가려 표에 적는다. 같은 데이터에 같은 목록을 낸다.
// 실행: node scripts/group_scope.mjs [--radius 300] [--max 16] [큰 장소 ID ...]
//   ID를 주면 그 큰 장소만 본다(국립공원처럼 넓은 곳은 --radius를 크게 준다). 줄의 "기본"은 기본 추천의 순위, "표"는 이미 표에 적힌 줄이다.
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { recommendForDestination } from "../app/src/engines/e2.js";
import { dwellOf } from "../app/src/engines/e4.js";
import { applyNorec, applyStay, hav } from "../app/src/data/places.js";
import { inDest, destName } from "../app/src/data/dest.js";

const ROOT = new URL("../", import.meta.url);
const gz = (f) => JSON.parse(gunzipSync(readFileSync(new URL("data/" + f, ROOT))).toString("utf8"));
const js = (f) => JSON.parse(readFileSync(new URL(f, ROOT), "utf8"));
const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : def; };
const RADIUS = Number(opt("--radius", 300)), MAX = Number(opt("--max", 16));
const picked = args.filter((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1].startsWith("--")));
const DAYS = 15, DAY_CAPACITY = 6; // 추천 90곳

// 추천 규칙이 표를 쓰기 전의 후보를 본다(group.json은 붙이지 않는다. 이미 적은 줄도 목록에 나오게)
const tier1 = applyStay(applyNorec(gz("places_tier1.json.gz"), js("data/norec.json")), js("data/stay.json"));
const byId = new Map(tier1.map((p) => [p.id, p]));
const dests = gz("cities.json.gz").filter((c) => c.dest && c.dest.rank).sort((a, b) => a.dest.rank - b.dest.rank || String(a.id).localeCompare(String(b.id)));
const tastes = gz("categories.json.gz").categories.map((c) => c.id).filter((c) => !["restaurant", "cafe", "lodging"].includes(c));
const table = new Map((js("pipeline/e1/group.json").rows || []).map((r) => [r.id, r.parent]));
const ids = picked.length ? picked : js("pipeline/e1/stay.json").reviewed.ids;
const name = (p) => [p.n?.ko, p.n?.es || p.n?.local, p.n?.en].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(" / ");
const sl = (p) => (p.pop && p.pop.sl) || 0;
const wd = (p) => ((p.desc || []).find((d) => d.src === "wikidata" && d.lang === "en") || {}).text || "";

const reach = new Map(); // 여행지 ID → Map(장소 ID → {p, def: 기본 추천 순위 또는 null})
function reachOf(c) {
  if (reach.has(c.id)) return reach.get(c.id);
  const ps = tier1.filter((p) => inDest(p, c)), m = new Map();
  const put = (ts, isDef) => recommendForDestination(ps, { tastes: ts, balance: "balance", dayCapacity: DAY_CAPACITY, days: DAYS }).forEach((r, i) => {
    const o = m.get(r.p.id) || { p: r.p, def: null };
    if (isDef) o.def = i + 1;
    m.set(r.p.id, o);
  });
  put([], true);
  for (const t of tastes) put([t], false);
  reach.set(c.id, m);
  return m;
}

let parents = 0, cands = 0;
for (const id of ids) {
  const P = byId.get(id);
  const c = P && dests.find((d) => inDest(P, d));
  if (!P || !c) { console.log(`\n## ${id}: ${P ? "여행지 밖" : "1등급 자료에 없음"}`); continue; }
  const m = reachOf(c);
  const near = [...m.values()].filter((o) => o.p.id !== P.id && hav(o.p.lat, o.p.lon, P.lat, P.lon) <= RADIUS)
    .sort((a, b) => (a.def ?? 9999) - (b.def ?? 9999) || sl(b.p) - sl(a.p) || String(a.p.id).localeCompare(String(b.p.id)));
  parents++; cands += near.length;
  console.log(`\n## ${destName(c)} · ${name(P)} [${P.id}] ${P.cat.join(",")} ${dwellOf(P)}분 sl${sl(P)} 기본 ${m.get(P.id)?.def ?? "-"}위 :: ${wd(P)} (가까운 곳 ${near.length})`);
  for (const o of near.slice(0, MAX)) {
    console.log(`  ${String(Math.round(hav(o.p.lat, o.p.lon, P.lat, P.lon))).padStart(5)}m 기본 ${String(o.def ?? "-").padStart(2)} ${name(o.p)} [${o.p.id}] ${o.p.cat.join(",")} ${dwellOf(o.p)}분 sl${sl(o.p)}${table.get(o.p.id) === P.id ? " 표" : ""}${o.p.norec ? " 추천 제외" : ""} :: ${wd(o.p)}`);
  }
}
console.log(`\n${JSON.stringify({ radius: RADIUS, parents, candidates: cands, table_rows: table.size })}`);
