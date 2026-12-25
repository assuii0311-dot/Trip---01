import { test } from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { decodeGzipResponse, makeLoader, withoutPlaces } from "../../app/src/data/loader.js";

test("decodeGzipResponse: gzip과 평문 모두 JSON으로", async () => {
  const obj = { a: 1, 이름: "프라도" };
  const gz = gzipSync(Buffer.from(JSON.stringify(obj)));
  assert.deepEqual(await decodeGzipResponse(new Response(gz)), obj);
  assert.deepEqual(await decodeGzipResponse(new Response(JSON.stringify(obj))), obj);
});
test("makeLoader: 메모리 캐시와 404 처리", async () => {
  let calls = 0;
  const fetchFn = async (url) => { calls++; if (url.endsWith("missing.json.gz")) return new Response("x", { status: 404 }); return new Response(gzipSync(Buffer.from(JSON.stringify([{ id: url }])))); };
  const L = makeLoader("data/", fetchFn);
  L.clear();
  const a = await L.load("cities.json.gz"); const b = await L.load("cities.json.gz");
  assert.equal(calls, 1); assert.equal(a, b);
  assert.deepEqual(await L.tier2("missing"), []);
  assert.deepEqual(await L.e5PlaceShard("missing"), {}); // 설명 샤드가 없으면 빈 객체(E5)
  await assert.rejects(L.load("missing.json.gz"));
});

test("makeLoader: 추천 제외 표는 압축하지 않은 norec.json을 읽고, 없으면 실패한다(부르는 쪽이 없는 것으로 다룬다, D-090)", async () => {
  const seen = [];
  const file = { format: "trip01-norec", version: 1, generated: null, items: {} };
  const L = makeLoader("data/", async (url) => { seen.push(url); return new Response(JSON.stringify(file)); });
  L.clear();
  assert.deepEqual(await L.norec(), file); assert.deepEqual(seen, ["data/norec.json"]);
  const L2 = makeLoader("data/", async () => new Response("x", { status: 404 }));
  L2.clear();
  await assert.rejects(L2.norec());
  assert.equal(await L2.norec().catch(() => null), null);
});

test("makeLoader: 머무는 시간 검수 표는 압축하지 않은 stay.json을 읽고, 없으면 실패한다(부르는 쪽이 없는 것으로 다룬다, D-098)", async () => {
  const seen = [];
  const file = { format: "trip01-stay", version: 1, generated: "2026-12-20", items: { Q48435: 120 } };
  const L = makeLoader("data/", async (url) => { seen.push(url); return new Response(JSON.stringify(file)); });
  L.clear();
  assert.deepEqual(await L.stay(), file); assert.deepEqual(seen, ["data/stay.json"]);
  const L2 = makeLoader("data/", async () => new Response("x", { status: 404 }));
  L2.clear();
  await assert.rejects(L2.stay());
  assert.equal(await L2.stay().catch(() => null), null);
});

test("makeLoader: 한 덩어리 검수 표는 압축하지 않은 group.json을 읽고, 없으면 실패한다(부르는 쪽이 없는 것으로 다룬다, D-118)", async () => {
  const seen = [];
  const file = { format: "trip01-group", version: 1, generated: "2026-12-24", items: { Q525811: "Q47476" } };
  const L = makeLoader("data/", async (url) => { seen.push(url); return new Response(JSON.stringify(file)); });
  L.clear();
  assert.deepEqual(await L.group(), file); assert.deepEqual(seen, ["data/group.json"]);
  const L2 = makeLoader("data/", async () => new Response("x", { status: 404 }));
  L2.clear();
  await assert.rejects(L2.group());
  assert.equal(await L2.group().catch(() => null), null);
});

test("makeLoader: 추천 유지 표는 압축하지 않은 keep.json을 읽고, 없으면 실패한다(부르는 쪽이 없는 것으로 다룬다, D-120)", async () => {
  const seen = [];
  const file = { format: "trip01-keep", version: 1, generated: "2026-12-24", items: ["Q1102684"] };
  const L = makeLoader("data/", async (url) => { seen.push(url); return new Response(JSON.stringify(file)); });
  L.clear();
  assert.deepEqual(await L.keep(), file); assert.deepEqual(seen, ["data/keep.json"]);
  const L2 = makeLoader("data/", async () => new Response("x", { status: 404 }));
  L2.clear();
  await assert.rejects(L2.keep());
  assert.equal(await L2.keep().catch(() => null), null);
});

test("makeLoader: 추천 보강 표는 압축하지 않은 boost.json을 읽고, 없으면 실패한다(부르는 쪽이 없는 것으로 다룬다, D-124)", async () => {
  const seen = [];
  const file = { format: "trip01-boost", version: 1, generated: "2026-12-24", items: { "osm:n1": { wd: "Q1", pop: { sl: 3, pv: { en: 1, es: 1, ko: 0 }, en_share: 0.5 } } }, add: [] };
  const L = makeLoader("data/", async (url) => { seen.push(url); return new Response(JSON.stringify(file)); });
  L.clear();
  assert.deepEqual(await L.boost(), file); assert.deepEqual(seen, ["data/boost.json"]);
  const L2 = makeLoader("data/", async () => new Response("x", { status: 404 }));
  L2.clear();
  await assert.rejects(L2.boost());
  assert.equal(await L2.boost().catch(() => null), null);
});

test("withoutPlaces: 도시 파일을 읽을 때 1등급 목록에 올린 곳을 뺀다. 다른 함수는 그대로다 (D-124)", async () => {
  const rows = [{ id: "osm:w9" }, { id: "osm:n5" }];
  const base = { tier2: async (c) => (c === "Q1" ? rows : c === "bad" ? null : []), tier1: () => "t1" };
  const L = withoutPlaces(base, new Set(["osm:w9"]));
  assert.deepEqual(await L.tier2("Q1"), [{ id: "osm:n5" }]); assert.equal(rows.length, 2); // 원본 배열은 그대로
  assert.deepEqual(await L.tier2("Q2"), []); assert.equal(await L.tier2("bad"), null); assert.equal(L.tier1(), "t1");
  assert.equal(withoutPlaces(base, new Set()), base); assert.equal(withoutPlaces(base, null), base); // 뺄 곳이 없으면 적재기를 그대로 쓴다
});

test("makeLoader: 이름과 한 줄 표는 압축하지 않은 e5/names.json을 읽고, 없으면 실패한다(부르는 쪽이 없는 것으로 다룬다, D-126)", async () => {
  const seen = [];
  const file = { format: "trip01-e5-names", version: 1, generated: "2026-12-25", license: "CC0 1.0", names: { Q23988942: "아나가산맥" }, lines: { Q23988942: "아나가산맥은 테네리페섬에 있다." } };
  const L = makeLoader("data/", async (url) => { seen.push(url); return new Response(JSON.stringify(file)); });
  L.clear();
  assert.deepEqual(await L.e5Names(), file); assert.deepEqual(seen, ["data/e5/names.json"]);
  const L2 = makeLoader("data/", async () => new Response("x", { status: 404 }));
  L2.clear();
  await assert.rejects(L2.e5Names());
  assert.equal(await L2.e5Names().catch(() => null), null);
});

test("makeLoader: 지역 이름 표는 압축하지 않은 areas.json을 읽고, 없으면 실패한다(부르는 쪽이 없는 것으로 다룬다, D-130)", async () => {
  const seen = [];
  const file = { format: "trip01-areas", version: 1, generated: "2026-12-25", items: [{ id: "costa-brava", n: { ko: "코스타 브라바", local: "Costa Brava" }, alt: [], cities: ["Q11263"] }] };
  const L = makeLoader("data/", async (url) => { seen.push(url); return new Response(JSON.stringify(file)); });
  L.clear();
  assert.deepEqual(await L.areas(), file); assert.deepEqual(seen, ["data/areas.json"]);
  const L2 = makeLoader("data/", async () => new Response("x", { status: 404 }));
  L2.clear();
  await assert.rejects(L2.areas());
  assert.equal(await L2.areas().catch(() => null), null);
});

test("makeLoader: 다른 표기 표는 압축하지 않은 alias.json을 읽고, 없으면 실패한다(부르는 쪽이 없는 것으로 다룬다, D-137)", async () => {
  const seen = [];
  const file = { format: "trip01-alias", version: 1, generated: "2026-12-25", cities: { Q8717: ["세비아"] }, places: { Q47476: ["알함브라"] } };
  const L = makeLoader("data/", async (url) => { seen.push(url); return new Response(JSON.stringify(file)); });
  L.clear();
  assert.deepEqual(await L.alias(), file); assert.deepEqual(seen, ["data/alias.json"]);
  const L2 = makeLoader("data/", async () => new Response("x", { status: 404 }));
  L2.clear();
  assert.equal(await L2.alias().catch(() => null), null);
});

test("makeLoader: 대표 사진 표는 조각 파일 images/<조각>.json.gz를 읽고, 없으면 빈 표를 준다(D-138)", async () => {
  const seen = [];
  const L = makeLoader("data/", async (url) => { seen.push(url); return new Response(JSON.stringify({ Q47476: ["Alhambra detail.jpg", "Jebulon", "CC0"] })); });
  L.clear();
  assert.deepEqual(await L.imageShard("3f"), { Q47476: ["Alhambra detail.jpg", "Jebulon", "CC0"] }); assert.deepEqual(seen, ["data/images/3f.json.gz"]);
  const L2 = makeLoader("data/", async () => new Response("x", { status: 404 }));
  L2.clear();
  assert.deepEqual(await L2.imageShard("3f"), {});
});
