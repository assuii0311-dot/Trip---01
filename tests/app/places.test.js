import { test } from "node:test";
import assert from "node:assert/strict";
import { hav, filterPlaces, sortByProminence, isForeignLandmark, placeName, altNames, firstSentences, applyPlaceKo, applyPlaceNames, hasPlaceKoShard, applyNorec, applyStay, norecNote, norecShort, NOREC_LEAD, NOREC_SHORT } from "../../app/src/data/places.js";

const P = [
  { id: "Q160112", city: "Q2807", tier: 1, cat: ["museum"], n: { local: "Museo del Prado", es: "Museo del Prado", en: "Museo del Prado", ko: "프라도 미술관" }, pop: { sl: 80, pv: { en: 14055, es: 8710 }, en_share: 0.617 }, lat: 40.4139, lon: -3.6922 },
  { id: "osm:n1", city: "Q2807", tier: 2, cat: ["cafe"], n: { local: "Café Pepe" }, pop: { sl: 0, pv: null, en_share: null }, ver: false, lat: 40.42, lon: -3.70 },
  { id: "Q5", city: "Q1492", tier: 1, cat: ["religious"], n: { local: "Sagrada Família", ca: "Sagrada Família", es: "Sagrada Familia", en: "Sagrada Família", ko: "사그라다 파밀리아" }, pop: { sl: 120, pv: { en: 90000, es: 30000 }, en_share: 0.75 }, lat: 41.4036, lon: 2.1744 },
];

test("hav: 솔 광장↔프라도 약 1.05km", () => { const d = hav(40.4168, -3.7038, 40.4138, -3.6921); assert.ok(d > 950 && d < 1150); });
test("filterPlaces: 도시·범주·검색(악센트 무시)", () => {
  assert.equal(filterPlaces(P, { cityId: "Q2807" }).length, 2);
  assert.equal(filterPlaces(P, { cats: ["cafe"] })[0].id, "osm:n1");
  assert.equal(filterPlaces(P, { query: "sagrada familia" })[0].id, "Q5");
  assert.equal(filterPlaces(P, { query: "프라도" })[0].id, "Q160112");
  assert.equal(filterPlaces(P, { tier: 1 }).length, 2);
});
test("sortByProminence: 사이트링크 내림차순, 결정적", () => { assert.deepEqual(sortByProminence(P).map((p) => p.id), ["Q5", "Q160112", "osm:n1"]); });
test("isForeignLandmark: 영어 비중 0.5·사이트링크 10 (D-025)", () => { assert.ok(isForeignLandmark(P[0])); assert.ok(!isForeignLandmark(P[1])); assert.ok(!isForeignLandmark({ pop: { sl: 5, en_share: 0.9 } })); });
test("placeName/altNames: 한국어 우선, 카탈루냐어 지역은 현지 · 스페인어 병기 (D-021 ⑥)", () => {
  assert.equal(placeName(P[0]), "프라도 미술관"); assert.equal(altNames(P[0]), "Museo del Prado");
  assert.equal(placeName(P[2]), "사그라다 파밀리아"); assert.equal(altNames(P[2]), "Sagrada Família · Sagrada Familia");
  assert.equal(placeName(P[1]), "Café Pepe"); assert.equal(altNames(P[1]), "");
});
test("firstSentences: 앞 두 문장", () => { assert.equal(firstSentences("One. Two! Three?"), "One. Two!"); assert.equal(firstSentences(""), ""); });
test("applyPlaceKo: 한국어 이름이 없는 장소에만 생성 이름을 붙이고 입력은 바꾸지 않는다 (D-033)", () => {
  const index = { names: { "osm:n1": "카페 페페", Q160112: "프라도 국립 미술관" }, place_shards: ["00", "a3"] };
  const out = applyPlaceKo(P, index);
  assert.equal(placeName(out[1]), "카페 페페"); assert.equal(out[1].n.ko_src, "generated"); assert.equal(altNames(out[1]), "Café Pepe");
  assert.equal(placeName(out[0]), "프라도 미술관"); assert.equal(out[0], P[0]); assert.equal(out[2], P[2]);
  assert.equal(P[1].n.ko, undefined);
  assert.deepEqual(applyPlaceKo(P, null), P);
  assert.ok(hasPlaceKoShard(index, "a3")); assert.ok(!hasPlaceKoShard(index, "ff")); assert.ok(!hasPlaceKoShard(null, "00")); assert.ok(!hasPlaceKoShard({}, "00"));
});

test("applyPlaceKo: 색인의 이름 보정은 기준 데이터의 한국어 이름을 바꾼다 (D-064)", () => {
  // 고정 입력: 2026-11-22 내보내기의 name_fixes 모양(표기 사전과 다른 기준 이름 4곳)을 축약
  const L = [{ id: "Q1122701", n: { local: "Montjuïc", ko: "몬주이크" } }, { id: "Q160112", n: { local: "Museo del Prado", ko: "프라도 미술관" } }, { id: "osm:n1", n: { local: "Café Pepe" } }];
  const index = { names: { "osm:n1": "카페 페페" }, name_fixes: { Q1122701: "몬주익", "osm:n1": "카페" }, place_shards: [] };
  const out = applyPlaceKo(L, index);
  assert.equal(placeName(out[0]), "몬주익"); assert.equal(out[0].n.ko_src, "fixed"); assert.equal(out[0].n.local, "Montjuïc"); assert.equal(L[0].n.ko, "몬주이크"); // 입력은 바꾸지 않는다
  assert.equal(out[1], L[1]); // 보정이 없는 장소는 그대로
  assert.equal(placeName(out[2]), "카페 페페"); assert.equal(out[2].n.ko_src, "generated"); // 한국어 이름이 없던 장소는 보정 대상이 아니다(생성 이름을 쓴다)
  assert.equal(applyPlaceKo(L, { names: {}, name_fixes: { Q1122701: "몬주이크" } })[0], L[0]); // 같은 이름이면 바꾸지 않는다
  assert.deepEqual(applyPlaceKo(L, { names: {} }), L); // 보정이 없는 예전 색인
});

import { placeLine } from "../../app/src/data/places.js";
test("한 줄 설명: 한국어 생성 설명의 첫 문장이 먼저, 없으면 Wikidata 설명 (D-039)", () => {
  const lines = { lines: { Q160112: "프라도 미술관은 마드리드에 있는 미술관이다." } };
  const out = applyPlaceKo(P, { names: { "osm:n1": "카페 페페" } }, lines);
  assert.equal(out[0].line, "프라도 미술관은 마드리드에 있는 미술관이다."); assert.equal(out[0].n.ko, "프라도 미술관"); assert.equal(out[1].n.ko, "카페 페페"); assert.equal(out[1].line, undefined); assert.equal(out[2], P[2]);
  assert.deepEqual(placeLine(out[0]), { text: "프라도 미술관은 마드리드에 있는 미술관이다.", lang: "ko" });
  assert.deepEqual(placeLine({ desc: [{ src: "wikidata", lang: "es", text: "museo" }, { src: "wikidata", lang: "en", text: "museum in Madrid" }] }), { text: "museum in Madrid", lang: "en" });
  assert.deepEqual(placeLine({ desc: [{ src: "wikidata", lang: "en", text: "museum" }, { src: "wikidata", lang: "ko", text: "미술관" }] }), { text: "미술관", lang: "ko" });
  assert.equal(placeLine({ desc: [{ src: "wikivoyage", lang: "en", page: "Madrid", idx: 1 }] }), null); assert.equal(placeLine({}), null);
});

test("applyNorec: 추천 제외 표의 장소에만 norec을 붙이고 입력은 바꾸지 않는다 (D-090)", () => {
  const file = { format: "trip01-norec", version: 1, generated: "2026-12-18", items: {
    Q160112: { kind: "closed", note: "스페인 왕실의 사저", basis: "자료" }, // 고정 입력의 ID를 빌린 표(실제 표의 줄이 아니다)
    Q5: { kind: "not_sight", note: "언어 규범 기관", basis: "추정" },
    "osm:n1": { kind: "ask", note: "모르는 종류", basis: "자료" },
    Q999: { kind: "gone", note: "목록에 없는 곳", basis: "자료" } } };
  const before = JSON.stringify(P);
  const out = applyNorec(P, file);
  assert.deepEqual(out[0].norec, { kind: "closed", note: "스페인 왕실의 사저", basis: "자료" });
  assert.deepEqual(out[2].norec, { kind: "not_sight", note: "언어 규범 기관", basis: "추정" });
  assert.equal(out[1], P[1]); assert.equal(out[1].norec, undefined); // 모르는 종류는 붙이지 않는다
  assert.equal(JSON.stringify(P), before); assert.notEqual(out[0], P[0]);
  assert.equal(out[0].n.ko, "프라도 미술관"); // 다른 칸은 그대로
  // 표가 없거나 형식이 다르면 아무 곳도 바꾸지 않는다(같은 배열)
  assert.equal(applyNorec(P, null), P); assert.equal(applyNorec(P, { format: "other", items: file.items }), P); assert.equal(applyNorec(P, { format: "trip01-norec" }), P);
  assert.equal(applyNorec(P, { format: "trip01-norec", items: {} }).every((p, i) => p === P[i]), true);
});
test("applyStay: 머무는 시간 검수 표의 장소에만 stay(분)를 붙이고 입력은 바꾸지 않는다 (D-098)", () => {
  const file = { format: "trip01-stay", version: 1, generated: "2026-12-20", items: { Q160112: 150, Q5: 120, "osm:n1": 0, Q999: 60 } };
  const before = JSON.stringify(P), out = applyStay(P, file);
  assert.equal(out[0].stay, 150); assert.equal(out[2].stay, 120); assert.equal(out[0].n.ko, "프라도 미술관"); // 다른 칸은 그대로
  assert.equal(out[1], P[1]); assert.equal(out[1].stay, undefined); // 0은 붙이지 않는다
  assert.equal(JSON.stringify(P), before); assert.notEqual(out, P); assert.notEqual(out[0], P[0]);
  // 양의 정수가 아닌 값은 붙이지 않는다
  for (const bad of [-30, 1.5, "120", null, true, NaN]) assert.equal(applyStay(P, { ...file, items: { Q160112: bad } })[0], P[0], String(bad));
  // 표가 없거나 형식이 다르면 그대로 돌려준다(규칙의 값만 쓴다)
  assert.equal(applyStay(P, null), P); assert.equal(applyStay(P, { format: "trip01-norec", items: file.items }), P); assert.equal(applyStay(P, { format: "trip01-stay" }), P);
  assert.equal(applyStay(P, { format: "trip01-stay", items: {} }).every((p, i) => p === P[i]), true);
  // 추천 제외 표와 함께 붙여도 서로의 칸을 건드리지 않는다
  const both = applyStay(applyNorec(P, { format: "trip01-norec", version: 1, items: { Q160112: { kind: "closed", note: "시험", basis: "자료" } } }), file);
  assert.equal(both[0].stay, 150); assert.equal(both[0].norec.kind, "closed");
});

test("norecNote/norecShort: 상세의 사유 한 줄과 목록·일정의 짧은 말, 근거가 추정이면 (추정) (D-090)", () => {
  assert.deepEqual(Object.keys(NOREC_LEAD), ["closed", "not_sight", "not_single", "gone"]); assert.deepEqual(Object.keys(NOREC_SHORT), Object.keys(NOREC_LEAD));
  assert.equal(norecNote({ norec: { kind: "closed", note: "스페인 왕실의 사저", basis: "자료" } }), "일반 관람이 안 되는 곳입니다 · 스페인 왕실의 사저");
  assert.equal(norecNote({ norec: { kind: "not_sight", note: "언어 규범 기관", basis: "추정" } }), "볼거리로 운영하는 곳이 아닙니다 · 언어 규범 기관 (추정)");
  assert.equal(norecNote({ norec: { kind: "gone", note: "", basis: "자료" } }), "지금은 없는 곳입니다");
  assert.equal(norecNote(P[0]), ""); assert.equal(norecNote(null), ""); assert.equal(norecNote({ norec: { kind: "ask" } }), "");
  assert.equal(norecShort({ norec: { kind: "closed" } }), "일반 관람 불가"); assert.equal(norecShort({ norec: { kind: "not_sight" } }), "볼거리가 아님"); assert.equal(norecShort({ norec: { kind: "gone" } }), "지금은 없는 곳");
  assert.equal(norecShort(P[0]), ""); assert.equal(norecShort(undefined), "");
});
test("한 곳이 아닌 이름(not_single): 제외 장소로 붙고 볼거리가 아닌 곳과 말을 따로 쓴다 (D-093)", () => {
  const camino = { id: "Q41150", n: { ko: "산티아고 순례길" } };
  const file = { format: "trip01-norec", version: 1, items: { Q41150: { kind: "not_single", note: "순례길 전체", basis: "자료" } } };
  const [out] = applyNorec([camino], file);
  assert.deepEqual(out.norec, { kind: "not_single", note: "순례길 전체", basis: "자료" });
  assert.equal(norecNote(out), "한 곳을 가리키는 이름이 아닙니다 · 순례길 전체"); assert.equal(norecShort(out), "한 곳이 아님");
  // 볼거리가 아닌 곳의 말("볼거리가 아님")과 겹치지 않는다
  assert.notEqual(NOREC_SHORT.not_single, NOREC_SHORT.not_sight); assert.notEqual(NOREC_LEAD.not_single, NOREC_LEAD.not_sight);
  assert.equal(new Set(Object.values(NOREC_SHORT)).size, 4); assert.equal(new Set(Object.values(NOREC_LEAD)).size, 4);
});

// ── 한 덩어리 검수 표(E1 4절 20항, D-118) ──
import { applyGroup, partsView, withView, partNote } from "../../app/src/data/places.js";

test("applyGroup: 안쪽 장소에 큰 장소를, 큰 장소에 안쪽 장소들을 붙인다. 입력은 바꾸지 않는다 (D-118)", () => {
  const P = (id, ko, sl) => ({ id, n: { ko, local: ko }, lat: 0, lon: 0, cat: ["heritage"], pop: { sl } });
  const list = [P("Q47476", "알람브라", 96), P("Q525811", "헤네랄리페", 47), P("Q3361204", "나사리 궁전", 4), P("Q2046808", "카를로스 5세 궁전", 18), P("Q576339", "알바이신", 41)];
  const file = { format: "trip01-group", version: 1, items: { Q2046808: "Q47476", Q3361204: "Q47476", Q525811: "Q47476", Q999: "Q47476", Q576339: "Q998" } };
  const before = JSON.stringify(list), out = applyGroup(list, file), get = (id) => out.find((p) => p.id === id);
  assert.equal(JSON.stringify(list), before);
  assert.deepEqual(get("Q525811").part, { id: "Q47476", name: "알람브라" });
  assert.deepEqual(get("Q47476").parts, [{ id: "Q525811", name: "헤네랄리페" }, { id: "Q2046808", name: "카를로스 5세 궁전" }, { id: "Q3361204", name: "나사리 궁전" }]); // 널리 알려진 순
  assert.equal(get("Q47476").part, undefined); assert.equal(get("Q525811").parts, undefined);
  assert.equal(get("Q576339"), list[4]); // 큰 장소가 목록에 없는 줄은 붙이지 않는다(레코드도 그대로)
  // 표가 없거나 다른 파일이면 그대로 둔다
  assert.equal(applyGroup(list, null), list); assert.equal(applyGroup(list, { format: "other", items: {} }), list); assert.equal(applyGroup(list, { format: "trip01-group", items: {} }), list);
  // 두 겹(큰 장소가 다른 줄의 안쪽 장소)과 자기 자신을 가리키는 줄은 붙이지 않는다
  const nested = applyGroup(list, { format: "trip01-group", items: { Q525811: "Q47476", Q3361204: "Q525811", Q576339: "Q576339" } });
  assert.equal(nested.find((p) => p.id === "Q3361204").part, undefined); assert.equal(nested.find((p) => p.id === "Q576339").part, undefined);
  assert.deepEqual(nested.find((p) => p.id === "Q47476").parts.map((x) => x.id), ["Q525811"]);
});

test("partsView·partNote: 큰 장소의 안에서 볼 것과 안쪽 장소의 안내 (D-118)", () => {
  const big = { id: "A", parts: ["가", "나", "다", "라", "마", "바", "사", "아"].map((name, i) => ({ id: "c" + i, name })) };
  assert.deepEqual(partsView(big), { names: ["가", "나", "다", "라", "마", "바"], more: 2 });
  assert.deepEqual(partsView(big, 8), { names: ["가", "나", "다", "라", "마", "바", "사", "아"], more: 0 });
  assert.equal(partsView({ id: "B" }), null); assert.equal(partsView({ id: "B", parts: [] }), null); assert.equal(partsView(null), null);
  assert.equal(partNote({ id: "c", part: { id: "A", name: "알람브라" } }), "알람브라 안에 있는 곳입니다. 추천에는 알람브라만 나옵니다.");
  assert.equal(partNote({ id: "c" }), ""); assert.equal(partNote(null), "");
});

test("applyGroup·withView·partNote: 함께 보는 곳(언덕과 그 위의 성)은 따로 적고 말을 달리한다 (D-119)", () => {
  const P = (id, ko, sl) => ({ id, n: { ko, local: ko }, lat: 0, lon: 0, cat: ["heritage"], pop: { sl } });
  const list = [P("Q429562", "산타 바르바라성", 16), P("Q1123457", "베나칸틸산", 11), P("Q47476", "알람브라", 96), P("Q525811", "헤네랄리페", 47)];
  const out = applyGroup(list, { format: "trip01-group", version: 1, items: { Q1123457: "Q429562", Q525811: "Q47476" }, with: ["Q1123457"] }), get = (id) => out.find((p) => p.id === id);
  assert.deepEqual(get("Q1123457").part, { id: "Q429562", name: "산타 바르바라성", rel: "with" });
  assert.deepEqual(get("Q429562").parts, [{ id: "Q1123457", name: "베나칸틸산", rel: "with" }]);
  assert.deepEqual(get("Q525811").part, { id: "Q47476", name: "알람브라" }); // with 목록에 없는 줄은 그대로(안에 있는 곳)
  assert.deepEqual(withView(get("Q429562")), { names: ["베나칸틸산"], more: 0 }); assert.equal(partsView(get("Q429562")), null);
  assert.deepEqual(partsView(get("Q47476")), { names: ["헤네랄리페"], more: 0 }); assert.equal(withView(get("Q47476")), null); assert.equal(withView(null), null);
  assert.equal(partNote(get("Q1123457")), "산타 바르바라성에 가면 함께 보는 곳입니다. 추천에는 산타 바르바라성만 나옵니다.");
  assert.equal(partNote(get("Q525811")), "알람브라 안에 있는 곳입니다. 추천에는 알람브라만 나옵니다.");
  // with 목록이 없는 옛 파일은 모두 안에 있는 곳으로 읽는다
  assert.equal(applyGroup(list, { format: "trip01-group", items: { Q1123457: "Q429562" } }).find((p) => p.id === "Q1123457").part.rel, undefined);
});

// ── 추천 유지 표(E1 4절 21항, D-120) ──
import { applyKeep } from "../../app/src/data/places.js";

test("applyKeep: 표의 장소에 reckeep을 붙인다. 입력은 바꾸지 않는다 (D-120)", () => {
  const P = (id, es) => ({ id, n: { es, local: es }, lat: 0, lon: 0, cat: ["heritage"], pop: { sl: 10 } });
  const list = [P("Q1102684", "Estación del Norte"), P("Q801520", "estación de Toledo"), P("Q3394097", "estación de Donostia/San Sebastián")];
  const before = JSON.stringify(list), out = applyKeep(list, { format: "trip01-keep", version: 1, items: ["Q1102684", "Q801520", "Q999"] });
  assert.equal(JSON.stringify(list), before);
  assert.deepEqual(out.map((p) => p.reckeep), [true, true, undefined]); assert.equal(out[2], list[2]); // 표에 없는 곳은 레코드도 그대로
  // 표가 없거나 다른 파일이거나 비었으면 그대로 둔다
  assert.equal(applyKeep(list, null), list); assert.equal(applyKeep(list, { format: "other", items: ["Q1102684"] }), list); assert.equal(applyKeep(list, { format: "trip01-keep", items: [] }), list); assert.equal(applyKeep(list, { format: "trip01-keep", items: { Q1102684: true } }), list);
});

// ── 추천 보강 표(E1 4절 22항, D-124) ──
import { applyBoost, boostAdded } from "../../app/src/data/places.js";
import { popularity, recommendForDestination as recForDest } from "../../app/src/engines/e2.js";

test("applyBoost: 표의 장소에 관심도를 넣고 2등급에서 올린 곳을 목록에 더한다. 입력은 바꾸지 않는다 (D-124)", () => {
  const P = (id, es, extra = {}) => ({ id, n: { es, local: es, ko_src: null }, lat: 0, lon: 0, cat: ["heritage"], pop: { sl: 0, pv: null, en_share: null }, tier: 1, ver: true, ...extra });
  const list = [P("Q2807a", "Museo", { pop: { sl: 100, pv: { en: 5000, es: 5000, ko: 10 }, en_share: 0.5 } }), P("osm:n1", "Gran Vía", { n: { es: "Gran Vía", local: "Gran Vía", ko: "그란 비아", ko_src: "generated" } }), P("osm:n2", "Otro")];
  const concha = P("osm:w9", "Playa de La Concha", { tier: 2, ver: false, cat: ["beach"] });
  const file = { format: "trip01-boost", version: 1, items: { "osm:n1": { wd: "Q1324163", pop: { sl: 28, pv: { en: 2743, es: 2194, ko: 4 }, en_share: 0.556 }, ko: "그란비아" }, "osm:w9": { wd: "Q2720154", pop: { sl: 26, pv: { en: 0, es: 0, ko: 0 }, en_share: null }, ko: "라콘차 해변" } }, add: [concha] };
  const before = JSON.stringify([list, file]), out = applyBoost(list, file);
  assert.equal(JSON.stringify([list, file]), before);
  assert.deepEqual(out.map((p) => p.id), ["Q2807a", "osm:n1", "osm:n2", "osm:w9"]); // 올린 곳은 끝에 붙는다
  assert.equal(out[0], list[0]); assert.equal(out[2], list[2]); // 표에 없는 곳은 레코드도 그대로
  assert.deepEqual(out[1].pop, { sl: 28, pv: { en: 2743, es: 2194, ko: 4 }, en_share: 0.556 });
  assert.deepEqual(out[1].n, list[1].n); // 한국어 이름이 이미 있으면 바꾸지 않는다(생성 이름과 장소 설명의 이름이 어긋나지 않게)
  assert.deepEqual([out[3].tier, out[3].ver, out[3].n.ko, out[3].n.ko_src, out[3].pop.sl], [1, true, "라콘차 해변", "wikidata", 26]); // 등급 1, 검증되지 않은 장소가 아님, 항목의 한국어 라벨
  assert.equal(concha.tier, 2); // 표의 레코드는 그대로다
  // 관심도가 생기면 인기 점수가 오른다. 추천 함수는 등급 1만 볼거리로 쓰므로 올린 곳이 추천에 든다
  const pop = popularity(out); assert.ok(pop(out[1]) > 0.5 && pop(list[1]) === 0);
  assert.deepEqual(recForDest(out, { tastes: [], limit: 3 }).map((r) => r.p.id), ["Q2807a", "osm:n1", "osm:w9"]);
  // 같은 ID가 이미 1등급에 있으면 더하지 않는다(관심도는 넣는다)
  const dup = applyBoost([...list, P("osm:w9", "Playa de La Concha")], file); assert.equal(dup.length, 4); assert.equal(dup[3].pop.sl, 26);
  // 표가 없거나 다른 파일이거나 걸리는 곳이 없으면 그대로 둔다
  assert.equal(applyBoost(list, null), list); assert.equal(applyBoost(list, { format: "trip01-keep", items: { "osm:n1": { pop: { sl: 1 } } } }), list); assert.equal(applyBoost(list, { format: "trip01-boost", items: {}, add: [] }), list); assert.equal(applyBoost(list, { format: "trip01-boost", items: { Q999: { pop: { sl: 3 } } } }), list);
  // 관심도가 빠진 줄은 건너뛴다
  assert.equal(applyBoost(list, { format: "trip01-boost", items: { "osm:n1": { wd: "Q1" } } })[1], list[1]);
});

test("boostAdded: 2등급에서 올린 장소의 ID 집합 (D-124)", () => {
  assert.deepEqual([...boostAdded({ format: "trip01-boost", items: {}, add: [{ id: "osm:w9" }, { n: {} }, null, { id: "osm:w3" }] })], ["osm:w9", "osm:w3"]);
  assert.equal(boostAdded(null).size, 0); assert.equal(boostAdded({ format: "trip01-keep", add: [{ id: "x" }] }).size, 0); assert.equal(boostAdded({ format: "trip01-boost", items: {} }).size, 0);
});

test("applyPlaceNames: 한국어 이름이 없는 곳에만 이름을, 한 줄 설명이 없는 곳에만 한 줄을 붙인다. 입력은 바꾸지 않는다 (D-126)", () => {
  // 고정 입력: data/e5/names.json(2026-12-25)의 두 줄과 그 장소 레코드(data/places_tier1.json.gz)에서 필요한 칸만 옮겼다
  const ANAGA = { id: "Q23988942", n: { local: "Montañas de Anaga", ko_src: null }, desc: [{ src: "wikidata", lang: "es", text: "montaña de España" }, { src: "wikidata", lang: "en", text: "mountain in Spain" }] };
  const SANTIAGO = { id: "Q59211008", n: { local: "iglesia de Santiago (Albarracín)", ko_src: null }, desc: [] };
  const file = { format: "trip01-e5-names", version: 1, generated: "2026-12-25", license: "CC0 1.0",
    names: { Q23988942: "아나가산맥", Q59211008: "알바라신 산티아고 성당", [P[0].id]: "다른 이름" }, lines: { Q23988942: "아나가산맥은 테네리페섬에 있다.", [P[0].id]: "다른 이름은 다른 곳이다." } };
  const out = applyPlaceNames([ANAGA, SANTIAGO, P[0]], file);
  assert.equal(placeName(out[0]), "아나가산맥"); assert.equal(out[0].n.ko_src, "generated"); assert.equal(altNames(out[0]), "Montañas de Anaga");
  assert.equal(out[0].line, "아나가산맥은 테네리페섬에 있다."); assert.equal(out[0].line_src, "wikidata");
  assert.deepEqual(placeLine(out[0]), { text: "아나가산맥은 테네리페섬에 있다.", lang: "ko" }); // 목록 줄에는 원문(montaña de España) 대신 한국어 한 줄
  assert.equal(placeName(out[1]), "알바라신 산티아고 성당"); assert.equal(out[1].line, undefined); assert.equal(placeLine(out[1]), null); // 한 줄이 없는 곳은 이름만
  assert.equal(out[2], P[0]); assert.equal(placeName(out[2]), "프라도 미술관"); // 이미 한국어 이름이 있는 곳은 이름도 한 줄도 붙이지 않는다
  assert.equal(ANAGA.n.ko, undefined); assert.equal(ANAGA.line, undefined);
  // 이미 한 줄 설명이 있거나 한국어 Wikidata 설명이 있으면 이름만 붙이고 한 줄은 그대로 둔다
  const kept = applyPlaceNames([{ ...ANAGA, line: "아나가산맥은 테네리페섬 북동쪽의 산지다." }], file)[0];
  assert.equal(kept.n.ko, "아나가산맥"); assert.equal(kept.line, "아나가산맥은 테네리페섬 북동쪽의 산지다."); assert.equal(kept.line_src, undefined);
  const koDesc = applyPlaceNames([{ ...ANAGA, desc: [{ src: "wikidata", lang: "ko", text: "테네리페섬의 산지" }] }], file)[0];
  assert.equal(koDesc.n.ko, "아나가산맥"); assert.equal(koDesc.line, undefined); assert.deepEqual(placeLine(koDesc), { text: "테네리페섬의 산지", lang: "ko" });
  // 표에 없는 곳, 파일이 없거나 형식이 다를 때는 그대로다
  const other = { id: "Q1", n: { local: "X", ko_src: null } };
  assert.equal(applyPlaceNames([other], file)[0], other);
  const list = [ANAGA, SANTIAGO];
  assert.equal(applyPlaceNames(list, null), list); assert.equal(applyPlaceNames(list, { format: "trip01-norec", names: file.names }), list);
  assert.deepEqual(applyPlaceNames(list, { format: "trip01-e5-names" }), list);
});
