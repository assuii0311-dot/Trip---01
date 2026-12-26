// 기준 데이터 적재(05-architecture 5절). .json.gz를 DecompressionStream으로 풀고 메모리에 캐시한다.
// IndexedDB 캐시는 묶음 4(저장)에서 붙인다. 지금은 브라우저 HTTP 캐시에 맡긴다.
const mem = new Map();

/** gzip 응답 본문을 JSON으로. 서버가 이미 풀어 보낸 경우(Content-Encoding으로 해제됨)도 처리한다. */
export async function decodeGzipResponse(res) {
  const buf = await res.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const isGzip = bytes.length > 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
  if (!isGzip) return JSON.parse(new TextDecoder().decode(bytes));
  if (typeof DecompressionStream === "undefined") throw new Error("이 브라우저는 압축 데이터를 풀 수 없습니다(DecompressionStream 없음).");
  const ds = new DecompressionStream("gzip");
  const stream = new Blob([bytes]).stream().pipeThrough(ds);
  const text = await new Response(stream).text();
  return JSON.parse(text);
}

export function makeLoader(base = "data/", fetchFn = globalThis.fetch) {
  async function load(name) {
    if (mem.has(name)) return mem.get(name);
    const p = (async () => {
      const res = await fetchFn(base + name, { cache: "default" });
      if (!res.ok) throw new Error(`${name} ${res.status}`);
      return name.endsWith(".gz") ? decodeGzipResponse(res) : res.json();
    })();
    mem.set(name, p);
    try { return await p; } catch (e) { mem.delete(name); throw e; }
  }
  return {
    load,
    attribution: () => load("attribution.json"),
    norec: () => load("norec.json"), // 추천 제외 표(E1 4절 18항, D-090)
    stay: () => load("stay.json"), // 머무는 시간 검수 표(E1 4절 19항, D-098)
    group: () => load("group.json"), // 한 덩어리 검수 표(E1 4절 20항, D-118)
    keep: () => load("keep.json"), // 추천 유지 표(E1 4절 21항, D-120)
    boost: () => load("boost.json"), // 추천 보강 표(E1 4절 22항, D-124)
    e5Names: () => load("e5/names.json"), // 이름과 한 줄 표(E5 4절 14항, D-126)와 지자체 이름(E5 4절 15항, D-130)
    e5Highlights: () => load("e5/highlights.json.gz"), // 장소와 여행지의 매력과 평(E5 4절 16항, D-157)
    areas: () => load("areas.json"), // 지역 이름 표(E1 4절 23항, D-130)
    alias: () => load("alias.json"), // 다른 표기 표(E1 4절 24항, D-137)
    cities: () => load("cities.json.gz"),
    regions: () => load("regions.json.gz"),
    e5Destinations: () => load("e5/destinations.json.gz"),
    e5Index: () => load("e5/index.json"),
    e5Lines: () => load("e5/lines.json.gz"),
    e5PlaceShard: (shard) => load(`e5/places/${shard}.json.gz`).catch(() => ({})),
    categories: () => load("categories.json.gz"),
    airports: () => load("airports.json.gz"),
    tier1: () => load("places_tier1.json.gz"),
    tier2: (cityId) => load(`places_tier2/${cityId}.json.gz`).catch(() => []),
    sourceShard: (shard) => load(`sources/${shard}.json.gz`).catch(() => ({})),
    imageShard: (shard) => load(`images/${shard}.json.gz`).catch(() => ({})), // 대표 사진 표(E1 4절 25항, D-138): 장소 ID → Commons 파일 이름
    clear: () => mem.clear(),
  };
}

/** 도시 파일(2등급)의 장소에도 표를 붙이는 적재기(E5 4절 16항, D-157). apply: 레코드 배열을 받아 새 배열을 돌려주는 함수 */
export function withRows(loader, apply) {
  return { ...loader, tier2: async (cityId) => { const rows = await loader.tier2(cityId); return Array.isArray(rows) ? apply(rows) : rows; } };
}

/**
 * 도시 파일(2등급)을 읽을 때 ids의 장소를 빼는 적재기(E1 4절 22항, D-124). 추천 보강 표가 1등급 목록에 올린 곳이 도시 파일에서 한 번 더 나오지 않게 한다.
 * ids가 비었으면 적재기를 그대로 돌려준다. 다른 함수는 그대로다.
 */
export function withoutPlaces(loader, ids) {
  if (!ids || !ids.size) return loader;
  return { ...loader, tier2: async (cityId) => { const rows = await loader.tier2(cityId); return Array.isArray(rows) ? rows.filter((p) => !ids.has(p.id)) : rows; } };
}
