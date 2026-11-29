import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultNav2, applyNav2, navToHash2, hashToNav2, isNewEntry2, sanitizeNav2, saveNav2, loadNav2, initialNav2, pendingNav2, restoreNav2, switchMode2, listKey2, NAV2_KEY, MODES, SHEET_STEPS, defaultExplore2, sanitizeExplore2, EXPLORE_LISTS, BALANCES } from "../../app/src/state/nav2.js";

const memStorage = () => { const mem = new Map(); return { mem, getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, v) }; };
const CTX = { dayCount: 10, cityIds: ["Q2807", "Q5836", "Q8717"], hasPlace: (id) => ["Q160112", "osm:n1308942334"].includes(id) };
const EX0 = { list: "rec", q: "", cat: null, balance: null }; // 장소 모드 보기 상태의 기본값(T-078 5단계)

test("nav2: 기본값", () => {
  assert.deepEqual(defaultNav2(), { mode: "plan", day: null, city: null, place: null, overlay: null, sheet: "auto", explore: EX0, stayCity: null, opened: {} });
  assert.deepEqual(defaultExplore2(), EX0);
  assert.deepEqual(MODES, ["plan", "places", "stay"]);
  assert.deepEqual(SHEET_STEPS, ["low", "auto", "high"]);
  assert.equal(navToHash2(defaultNav2()), "#plan");
});

test("nav2: 주소 만들기", () => {
  const n = defaultNav2();
  assert.equal(navToHash2(applyNav2(n, { day: 2 })), "#plan/2");
  assert.equal(navToHash2(applyNav2(n, { mode: "places", city: "Q2807" })), "#places/Q2807");
  assert.equal(navToHash2(applyNav2(n, { mode: "places" })), "#places"); // 도시가 정해지지 않았으면 도시 없이
  assert.equal(navToHash2(applyNav2(n, { mode: "stay", day: 3, city: "Q2807" })), "#stay"); // 숙박 주소에는 날짜·도시가 없다
  assert.equal(navToHash2(applyNav2(n, { mode: "places", city: "Q2807", day: 4 })), "#places/Q2807"); // 장소 주소에는 날짜가 없다
  assert.equal(navToHash2(applyNav2(n, { day: 2, place: "osm:n1308942334" })), "#plan/2/p/osm%3An1308942334");
  assert.equal(navToHash2(applyNav2(n, { mode: "places", city: "Q2807", place: "Q160112" })), "#places/Q2807/p/Q160112");
  assert.equal(navToHash2(applyNav2(n, { mode: "stay", place: "Q160112" })), "#stay/p/Q160112");
  // 덮개가 열려 있으면 덮개 주소만
  assert.equal(navToHash2(applyNav2(n, { day: 2, place: "Q1", overlay: "trip" })), "#trip");
  assert.equal(navToHash2(applyNav2(n, { mode: "stay", overlay: "menu" })), "#menu");
  // 잘못된 값은 주소에 넣지 않는다
  assert.equal(navToHash2(applyNav2(n, { mode: "x", day: 0 })), "#plan");
  assert.equal(navToHash2(applyNav2(n, { day: 1.5 })), "#plan");
});

test("nav2: 주소 읽기", () => {
  assert.deepEqual(hashToNav2("#plan"), { mode: "plan", overlay: null, place: null, day: null });
  assert.deepEqual(hashToNav2("#plan/2"), { mode: "plan", overlay: null, place: null, day: 2 });
  assert.deepEqual(hashToNav2("plan/10/p/Q160112"), { mode: "plan", overlay: null, place: "Q160112", day: 10 });
  assert.deepEqual(hashToNav2("#plan/p/Q1"), { mode: "plan", overlay: null, place: "Q1", day: null });
  assert.deepEqual(hashToNav2("#places/Q2807"), { mode: "places", overlay: null, place: null, city: "Q2807" });
  assert.deepEqual(hashToNav2("#places"), { mode: "places", overlay: null, place: null }); // 도시 없는 주소는 도시를 바꾸지 않는다
  assert.deepEqual(hashToNav2("#places/Q2807/p/osm%3An1308942334"), { mode: "places", overlay: null, place: "osm:n1308942334", city: "Q2807" });
  assert.deepEqual(hashToNav2("#places/p/Q1"), { mode: "places", overlay: null, place: "Q1" });
  assert.deepEqual(hashToNav2("#stay"), { mode: "stay", overlay: null, place: null });
  assert.deepEqual(hashToNav2("#stay/p/Q1"), { mode: "stay", overlay: null, place: "Q1" });
  assert.deepEqual(hashToNav2("#trip"), { overlay: "trip" }); // 덮개는 보던 모드를 바꾸지 않는다
  assert.deepEqual(hashToNav2("#menu"), { overlay: "menu" });
  // 읽을 수 없는 주소
  for (const h of ["", "#", undefined, null, "#nowhere", "#plan/0", "#plan/-1", "#plan/x", "#plan/2.5", "#plan/2/3", "#stay/Q2807", "#trip/x", "#input/1", "#explore/explore", "#plan/itinerary", "#places/%E0%A4%A"]) {
    assert.equal(hashToNav2(h), null, String(h));
  }
  // 펼친 장소 ID가 깨졌으면 펼침만 버린다
  assert.deepEqual(hashToNav2("#plan/2/p/%E0%A4%A"), { mode: "plan", overlay: null, place: null, day: 2 });
});

test("nav2: 만든 주소를 읽으면 같은 화면이 된다", () => {
  const n = applyNav2(defaultNav2(), { city: "Q8717", sheet: "high" });
  for (const patch of [{ mode: "plan", day: null }, { mode: "plan", day: 7 }, { mode: "plan", day: 3, place: "Q160112" }, { mode: "places", city: "Q2807" }, { mode: "places", city: "Q2807", place: "osm:n1308942334" }, { mode: "stay" }, { mode: "stay", place: "Q1" }, { overlay: "trip" }, { overlay: "menu" }]) {
    const a = applyNav2(n, patch);
    const b = applyNav2(n, hashToNav2(navToHash2(a)));
    assert.equal(navToHash2(b), navToHash2(a), JSON.stringify(patch));
  }
  // 덮개를 닫는 주소(직전 모드 주소)로 돌아가면 덮개가 닫히고 모드·날짜는 그대로다
  const open = applyNav2(n, { mode: "plan", day: 2, overlay: "menu" });
  const back = applyNav2(open, hashToNav2("#plan/2"));
  assert.equal(back.overlay, null); assert.equal(back.day, 2); assert.equal(back.sheet, "high");
});

test("nav2: 다른 모드에 다녀와도 고른 날·도시·시트 높이가 남는다", () => {
  let n = applyNav2(defaultNav2(), { day: 4, sheet: "low" });
  n = applyNav2(n, hashToNav2("#places/Q5836"));
  assert.equal(n.mode, "places"); assert.equal(n.city, "Q5836"); assert.equal(n.day, 4); assert.equal(n.sheet, "low");
  n = applyNav2(n, hashToNav2("#stay"));
  n = applyNav2(n, { mode: "plan" });
  assert.equal(navToHash2(n), "#plan/4"); assert.equal(n.city, "Q5836");
  n = applyNav2(n, hashToNav2("#places")); // 도시 없는 장소 주소는 기억한 도시를 쓴다
  assert.equal(navToHash2(n), "#places/Q5836");
});

test("nav2: 방문 기록에 남기는 바뀜", () => {
  const n = defaultNav2();
  assert.equal(isNewEntry2(null, n), true);
  assert.equal(isNewEntry2(n, applyNav2(n, { mode: "places" })), true); // 모드
  assert.equal(isNewEntry2(n, applyNav2(n, { day: 2 })), true); // 날짜
  assert.equal(isNewEntry2(applyNav2(n, { day: 2 }), applyNav2(n, { day: null })), true); // 하루 → 개요
  assert.equal(isNewEntry2(n, applyNav2(n, { overlay: "menu" })), true); // 덮개 열기
  assert.equal(isNewEntry2(applyNav2(n, { overlay: "menu" }), applyNav2(n, { overlay: "trip" })), true);
  assert.equal(isNewEntry2(applyNav2(n, { overlay: "menu" }), n), false); // 덮개 닫기는 고쳐 쓴다
  assert.equal(isNewEntry2(n, applyNav2(n, { place: "Q1" })), false); // 펼침
  assert.equal(isNewEntry2(applyNav2(n, { place: "Q1" }), n), false); // 접힘
  assert.equal(isNewEntry2(applyNav2(n, { mode: "places", city: "Q1" }), applyNav2(n, { mode: "places", city: "Q2" })), false); // 장소 모드의 도시
  assert.equal(isNewEntry2(n, applyNav2(n, { sheet: "high" })), false); // 시트 높이
  assert.equal(isNewEntry2(applyNav2(n, { mode: "stay", day: 2 }), applyNav2(n, { mode: "stay", day: 3 })), false); // 일정 모드가 아닐 때 날짜는 보이지 않는다
});

test("nav2: 저장해 둔 값이나 주소를 지금 계획에 맞게 다듬는다", () => {
  const raw = { mode: "places", day: 7, city: "Q8717", place: "Q160112", overlay: "menu", sheet: "high", extra: 1 };
  assert.deepEqual(sanitizeNav2(raw, CTX), { mode: "places", day: 7, city: "Q8717", place: "Q160112", overlay: "menu", sheet: "high", explore: EX0, stayCity: null, opened: {} });
  // 없는 날짜, 여행에서 빠진 도시, 열 수 없는 장소는 거른다
  const moved = sanitizeNav2(raw, { dayCount: 5, cityIds: ["Q2807"], hasPlace: () => false });
  assert.equal(moved.day, null); assert.equal(moved.city, null); assert.equal(moved.place, null); assert.equal(moved.mode, "places"); assert.equal(moved.sheet, "high");
  assert.equal(sanitizeNav2({ day: 10 }, CTX).day, 10); assert.equal(sanitizeNav2({ day: 11 }, CTX).day, null); assert.equal(sanitizeNav2({ day: 0 }, CTX).day, null);
  assert.equal(sanitizeNav2({ day: "3" }, CTX).day, 3); // 문자열 숫자도 받는다(기기에 적힌 값)
  assert.equal(sanitizeNav2({ day: 2.5 }, CTX).day, null); assert.equal(sanitizeNav2({ day: true }, CTX).day, null);
  // 여행이 없으면(날짜 0) 날짜도 없다
  assert.equal(sanitizeNav2({ day: 1 }).day, null);
  // 엉뚱한 값은 기본값으로
  assert.deepEqual(sanitizeNav2({ mode: "input", day: "x", city: 3, place: "", overlay: "settings", sheet: "full" }, CTX), defaultNav2());
  assert.deepEqual(sanitizeNav2(null, CTX), defaultNav2());
  assert.deepEqual(sanitizeNav2("broken"), defaultNav2());
});

test("nav2: 기기에 적고 읽기. 펼친 장소와 덮개는 적지 않는다", () => {
  const s = memStorage();
  assert.equal(loadNav2(s), null);
  assert.ok(saveNav2(s, applyNav2(defaultNav2(), { mode: "places", city: "Q2807", day: 3, place: "Q160112", overlay: "menu", sheet: "low" })));
  assert.ok(s.mem.has(NAV2_KEY));
  assert.deepEqual(loadNav2(s), { mode: "places", day: 3, city: "Q2807", place: null, overlay: null, sheet: "low", explore: EX0, stayCity: null, opened: {} });
  s.mem.set(NAV2_KEY, "{broken"); assert.equal(loadNav2(s), null);
  assert.equal(saveNav2({ setItem() { throw new Error("full"); } }, defaultNav2()), false);
  assert.equal(loadNav2({ getItem() { throw new Error("denied"); } }), null);
});

test("nav2: 앱을 열 때의 처음 위치(기기 값 + 주소)", () => {
  const s = memStorage();
  assert.deepEqual(initialNav2(s, "", CTX), defaultNav2()); // 아무것도 없으면 기본값
  saveNav2(s, applyNav2(defaultNav2(), { mode: "stay", day: 2, city: "Q2807", sheet: "high" }));
  assert.deepEqual(initialNav2(s, "", CTX), { mode: "stay", day: 2, city: "Q2807", place: null, overlay: null, sheet: "high", explore: EX0, stayCity: null, opened: {} }); // 주소가 없으면 기기 값
  assert.deepEqual(initialNav2(s, "#input/1", CTX), { mode: "stay", day: 2, city: "Q2807", place: null, overlay: null, sheet: "high", explore: EX0, stayCity: null, opened: {} }); // 1판 주소는 무시
  assert.deepEqual(initialNav2(s, "#plan/5/p/Q160112", CTX), { mode: "plan", day: 5, city: "Q2807", place: "Q160112", overlay: null, sheet: "high", explore: EX0, stayCity: null, opened: {} }); // 주소가 이긴다
  assert.deepEqual(initialNav2(s, "#places/Q9999", CTX), { mode: "places", day: 2, city: null, place: null, overlay: null, sheet: "high", explore: EX0, stayCity: null, opened: {} }); // 여행에 없는 도시
  assert.deepEqual(initialNav2(s, "#plan/12", CTX), { mode: "plan", day: null, city: "Q2807", place: null, overlay: null, sheet: "high", explore: EX0, stayCity: null, opened: {} }); // 없는 날짜는 개요
  assert.equal(initialNav2(s, "#menu", CTX).overlay, "menu"); assert.equal(initialNav2(s, "#menu", CTX).mode, "stay");
});

test("nav2: 처음 주소에서 빠진 날짜·펼침을 기억했다가 계획을 읽은 뒤 되살린다(T-078 4단계)", () => {
  // 계획이 없는 기기에서 공유 링크를 열었다: 날짜가 없어 개요로 다듬어졌다
  const empty = { dayCount: 0, cityIds: [], hasPlace: (id) => id === "Q160112" };
  const h = hashToNav2("#plan/2/p/Q160112");
  const first = initialNav2(memStorage(), "#plan/2/p/Q160112", empty);
  assert.equal(first.day, null); assert.equal(first.place, "Q160112"); // 1등급 장소는 계획 없이도 안다
  const pend = pendingNav2(h, first);
  assert.deepEqual(pend, { mode: "plan", day: 2 });
  // 계획을 읽은 뒤
  const r = restoreNav2(first, pend, CTX);
  assert.equal(r.nav.day, 2); assert.equal(r.nav.place, "Q160112"); assert.equal(r.rest, null);
  assert.equal(navToHash2(r.nav), "#plan/2/p/Q160112");
  // 도시 파일(2등급)의 장소는 그 파일을 읽기 전에는 모른다: 날짜만 먼저 되살리고 펼침은 남긴다
  const p2 = pendingNav2(hashToNav2("#plan/2/p/osm:n9"), initialNav2(memStorage(), "#plan/2/p/osm:n9", empty));
  assert.deepEqual(p2, { mode: "plan", day: 2, place: "osm:n9" });
  const r1 = restoreNav2(defaultNav2(), p2, CTX);
  assert.equal(r1.nav.day, 2); assert.equal(r1.nav.place, null); assert.deepEqual(r1.rest, { mode: "plan", place: "osm:n9" });
  const r2 = restoreNav2(r1.nav, r1.rest, { ...CTX, hasPlace: (id) => id === "osm:n9" });
  assert.equal(r2.nav.place, "osm:n9"); assert.equal(r2.rest, null);
  // 장소 모드의 도시
  const p3 = pendingNav2(hashToNav2("#places/Q5836"), sanitizeNav2(applyNav2(defaultNav2(), { mode: "places", city: "Q5836" }), empty));
  assert.deepEqual(p3, { mode: "places", city: "Q5836" });
  assert.equal(restoreNav2(defaultNav2(), p3, CTX).nav.city, "Q5836");
  // 덮개와 시트 높이는 그대로 둔다
  const withMenu = applyNav2(defaultNav2(), { overlay: "menu", sheet: "high" });
  const r3 = restoreNav2(withMenu, pend, CTX);
  assert.equal(r3.nav.overlay, "menu"); assert.equal(r3.nav.sheet, "high"); assert.equal(r3.nav.day, 2);
  // 빠진 것이 없거나 덮개 주소면 기억할 것이 없다
  assert.equal(pendingNav2(hashToNav2("#plan/2"), sanitizeNav2(applyNav2(defaultNav2(), { day: 2 }), CTX)), null);
  assert.equal(pendingNav2(hashToNav2("#menu"), defaultNav2()), null);
  assert.equal(pendingNav2(null, defaultNav2()), null);
  assert.deepEqual(restoreNav2(defaultNav2(), null, CTX), { nav: defaultNav2(), rest: null });
  // 계획을 읽어도 그 날짜가 없으면 남겨 둔다(다른 여행을 읽는 중일 수 있다)
  assert.deepEqual(restoreNav2(defaultNav2(), { mode: "plan", day: 12 }, CTX).rest, { mode: "plan", day: 12 });
});

test("nav2: 장소 모드의 보기 상태(추천/전체, 검색어, 범주 칩, 추천 기준)를 기억한다(T-078 5단계, 문서 03 4.1)", () => {
  assert.deepEqual(EXPLORE_LISTS, ["rec", "all"]);
  assert.deepEqual(BALANCES, ["landmark", "balance", "other"]);
  // 바꾼 항목만 합친다(1판 applyNav의 explore와 같다)
  let n = applyNav2(defaultNav2(), { mode: "places", city: "Q2807" });
  n = applyNav2(n, { explore: { list: "all" } });
  n = applyNav2(n, { explore: { q: "prado" } });
  n = applyNav2(n, { explore: { cat: "museum" } });
  assert.deepEqual(n.explore, { list: "all", q: "prado", cat: "museum", balance: null });
  n = applyNav2(n, { explore: { balance: "landmark", cat: null } });
  assert.deepEqual(n.explore, { list: "all", q: "prado", cat: null, balance: "landmark" });
  // 보기 상태가 없던 값(1단계에서 적어 둔 기기 값) 위에도 합쳐진다
  assert.deepEqual(applyNav2({ mode: "places" }, { explore: { q: "x" } }).explore, { ...EX0, q: "x" });
  // 주소에는 넣지 않는다(1판과 같다). 방문 기록도 고쳐 쓴다
  assert.equal(navToHash2(n), "#places/Q2807");
  assert.equal(isNewEntry2(applyNav2(defaultNav2(), { mode: "places", city: "Q2807" }), n), false);
  // 다른 모드에 다녀와도, 도시를 바꿔도 남는다
  n = applyNav2(n, hashToNav2("#plan/3"));
  n = applyNav2(n, hashToNav2("#places/Q5836"));
  assert.equal(n.city, "Q5836"); assert.deepEqual(n.explore, { list: "all", q: "prado", cat: null, balance: "landmark" });
  // 새로 고쳐도 남는다(기기에 적는다)
  const s = memStorage();
  saveNav2(s, applyNav2(n, { explore: { cat: "museum" } }));
  assert.deepEqual(initialNav2(s, "#places/Q2807", { ...CTX, catIds: ["museum", "heritage"] }).explore, { list: "all", q: "prado", cat: "museum", balance: "landmark" });
});

test("nav2: 장소 모드의 보기 상태 다듬기", () => {
  assert.deepEqual(sanitizeExplore2(undefined), EX0);
  assert.deepEqual(sanitizeExplore2("broken"), EX0);
  assert.deepEqual(sanitizeExplore2({ list: "all", q: "sol", cat: "square", balance: "other" }), { list: "all", q: "sol", cat: "square", balance: "other" });
  // 모르는 목록·추천 기준, 문자열이 아닌 검색어, 빈 범주는 기본값으로
  assert.deepEqual(sanitizeExplore2({ list: "summary", q: 3, cat: "", balance: "max" }), EX0);
  assert.equal(sanitizeExplore2({ cats: ["museum"] }).cat, null); // 1판 형식(여러 범주)은 읽지 않는다
  // 범주 ID 목록을 주면 그 밖의 범주는 비운다
  assert.equal(sanitizeExplore2({ cat: "castle" }, ["heritage", "museum"]).cat, null);
  assert.equal(sanitizeExplore2({ cat: "museum" }, ["heritage", "museum"]).cat, "museum");
  assert.equal(sanitizeNav2({ explore: { cat: "castle" } }, { ...CTX, catIds: ["museum"] }).explore.cat, null);
  assert.equal(sanitizeNav2({ explore: { cat: "castle" } }, CTX).explore.cat, "castle"); // 범주 목록을 주지 않으면 따지지 않는다
});

test("nav2: 숙박 모드의 고른 도시를 기억한다(T-078 6단계, 문서 03 4.1)", () => {
  // 장소 모드의 도시와 따로 기억하고, 다른 모드에 다녀와도 남는다
  let n = applyNav2(defaultNav2(), { mode: "places", city: "Q2807" });
  n = applyNav2(n, { mode: "stay", stayCity: "Q8717" });
  assert.equal(n.stayCity, "Q8717"); assert.equal(n.city, "Q2807");
  n = applyNav2(n, hashToNav2("#plan/3"));
  n = applyNav2(n, hashToNav2("#stay"));
  assert.equal(n.mode, "stay"); assert.equal(n.stayCity, "Q8717"); assert.equal(n.city, "Q2807");
  // 주소에는 넣지 않는다(문서 03 4.1: 숙박 모드는 #stay)
  assert.equal(navToHash2(n), "#stay");
  assert.equal(navToHash2(applyNav2(n, { place: "Q160112" })), "#stay/p/Q160112");
  // 고른 도시를 바꾸는 것은 방문 기록에 새로 남기지 않는다(같은 모드 안의 바뀜)
  assert.equal(isNewEntry2(n, applyNav2(n, { stayCity: "Q5836" })), false);
  assert.equal(isNewEntry2(applyNav2(n, { mode: "plan" }), n), true);
  // 다듬기: 지금 여행지에 없는 도시, 문자열이 아닌 값은 비운다(화면은 첫 여행지를 쓴다)
  assert.equal(sanitizeNav2({ mode: "stay", stayCity: "Q8717" }, CTX).stayCity, "Q8717");
  assert.equal(sanitizeNav2({ mode: "stay", stayCity: "Q9999" }, CTX).stayCity, null);
  assert.equal(sanitizeNav2({ mode: "stay", stayCity: 3 }, CTX).stayCity, null);
  assert.equal(sanitizeNav2({ mode: "stay", stayCity: "Q8717" }, { ...CTX, cityIds: ["Q2807"] }).stayCity, null); // 여행지에서 빠지면
  // 기기에 적고, 앱을 다시 열면(주소 #stay) 되살린다
  const s = memStorage();
  saveNav2(s, applyNav2(n, { overlay: "menu", place: "Q1" }));
  assert.equal(loadNav2(s).stayCity, "Q8717");
  const back = initialNav2(s, "#stay", CTX);
  assert.equal(back.mode, "stay"); assert.equal(back.stayCity, "Q8717"); assert.equal(back.city, "Q2807");
  // 처음 주소에서 되살릴 것에는 들지 않는다(주소에 없으므로)
  assert.equal(pendingNav2(hashToNav2("#stay"), back), null);
});


test("nav2: 모드를 바꿔도 펼친 설명이 남는다(T-078 9단계, 문서 03 4.1)", () => {
  const go = (n, patch) => sanitizeNav2(applyNav2(n, patch), CTX);
  // 2일째 블록을 펼친 채 장소 모드로 갔다가 돌아온다
  let n = go(defaultNav2(), { day: 2, place: "Q160112" });
  n = go(n, switchMode2(n, "places"));
  assert.equal(n.mode, "places"); assert.equal(n.place, null); assert.deepEqual(n.opened.plan, { id: "Q160112", day: 2, city: null });
  assert.equal(navToHash2(n), "#places");
  n = go(n, { city: "Q2807" });
  n = go(n, switchMode2(n, "plan"));
  assert.equal(n.mode, "plan"); assert.equal(n.day, 2); assert.equal(n.place, "Q160112"); assert.equal(navToHash2(n), "#plan/2/p/Q160112");
  // 장소 모드의 펼침도 같은 도시면 되살린다. 다른 도시로 바뀌었으면 펼치지 않는다
  n = go(n, { mode: "places", place: "osm:n1308942334" });
  n = go(n, switchMode2(n, "stay"));
  assert.equal(n.place, null); assert.deepEqual(n.opened.places, { id: "osm:n1308942334", day: null, city: "Q2807" });
  assert.equal(go(n, switchMode2(n, "places")).place, "osm:n1308942334");
  assert.equal(go(go(n, { city: "Q8717" }), switchMode2(go(n, { city: "Q8717" }), "places")).place, null);
  // 일정 모드에서 날짜가 달라졌으면(개요로 돌아갔으면) 펼치지 않는다
  const m = go(defaultNav2(), { day: 3, place: "Q160112" });
  const away = go(m, switchMode2(m, "stay"));
  assert.equal(go(go(away, { day: null }), switchMode2(go(away, { day: null }), "plan")).place, null);
  // 펼치지 않고 떠나면 그 모드의 기억을 지운다
  const shut = go(go(n, { mode: "plan", day: 2, place: null }), {});
  const left = go(shut, switchMode2(shut, "places"));
  assert.equal(left.opened.plan, undefined);
  // 같은 모드를 누르면 펼침을 그대로 둔다. 모르는 모드는 바꾸지 않는다
  assert.deepEqual(switchMode2(go(defaultNav2(), { day: 2, place: "Q160112" }), "plan"), { mode: "plan", overlay: null });
  assert.deepEqual(switchMode2(defaultNav2(), "input"), {});
  // 열 수 없는 장소의 기억은 다듬을 때 빠지고, 기기에는 적지 않는다
  assert.deepEqual(sanitizeNav2({ opened: { plan: { id: "Q404", day: 2 }, places: { id: "Q160112", city: "Q2807" }, stay: { id: "Q160112" } } }, CTX).opened, { places: { id: "Q160112", day: null, city: "Q2807" } });
  const s = memStorage(); saveNav2(s, n);
  assert.deepEqual(loadNav2(s).opened, {});
});

test("nav2: 모드별 목록 위치의 열쇠(문서 03 4.1)", () => {
  const n = defaultNav2();
  assert.equal(listKey2(n), "plan:");
  assert.equal(listKey2(applyNav2(n, { day: 3 })), "plan:3");
  assert.equal(listKey2(applyNav2(n, { day: 3 }), { day: null }), "plan:"); // 아직 다듬기 전의 날짜는 화면이 비운다
  assert.equal(listKey2(applyNav2(n, { mode: "places", city: "Q2807" })), "places:Q2807:rec");
  assert.equal(listKey2(applyNav2(n, { mode: "places", city: "Q2807", explore: { list: "all" } })), "places:Q2807:all");
  assert.equal(listKey2(applyNav2(n, { mode: "stay", stayCity: "Q2807" })), "stay:"); // 숙박은 목록 하나
  assert.equal(listKey2(applyNav2(n, { mode: "stay" }), { trip: true }), "trip");
});
