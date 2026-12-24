import { test } from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { decodeGzipResponse, makeLoader } from "../../app/src/data/loader.js";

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
