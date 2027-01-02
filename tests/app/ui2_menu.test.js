// 2판 메뉴 시트의 순수 함수(T-078 8단계): 묶음 구성, 역할별 보임 여부, 저장 상태, 공유 링크, 출처 표기, 구글맵 파일, 하루 경유지 링크, 제안 목록, 서브 계정 검사,
// 여행 저장소 단추 조건, 동작 결과 문구, 개발용 문구가 화면 글에 없는지
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { GROUP_INFO, menuGroups, roleText, menuAccess, proposalNote, syncStatus, shareUrl, dataDate, stampText, sourceRows, v1CityName, exportView, limitText, MYMAPS_NOTE, dayLinkRows, CSV_COLS, dayHoursText, sheetDoc, lostLine, SHEET_NOTES, sheetNotes, SHEET_TAG_NOTE, SHEET_CHECK_NOTE, SHEET_UNVERIFIED_NOTE, proposalRows, noteRows, subError, repoButtons, versionView, rateText, resultText, APP_NAME, ROLE_HELP, DEV_TEXT } from "../../app/src/ui2/menumodel.js";
import { toKML, toCSV, sheetText } from "../../app/src/engines/export.js";
import { makeProposal, decideProposal } from "../../app/src/engines/e7/proposals.js";
import { GitHubError } from "../../app/src/engines/e7/github.js";

const ATTR = JSON.parse(readFileSync(new URL("../../data/attribution.json", import.meta.url), "utf8")); // 기준 데이터의 출처 표기(2026-11-25)

// 고정 입력: 장소 셋(data/places_tier1.json.gz의 이름·좌표·범주를 줄임)과 도시
const PLACES = {
  Q160112: { id: "Q160112", city: "Q2807", cat: ["museum"], lat: 40.413889, lon: -3.692222, n: { ko: "프라도 미술관", local: "Museo del Prado" } },
  Q427163: { id: "Q427163", city: "Q2807", cat: ["square"], lat: 40.41694, lon: -3.70361, n: { ko: "푸에르타 델 솔", local: "Puerta del Sol" } },
  Q171517: { id: "Q171517", city: "Q2807", cat: ["heritage"], lat: 40.41674, lon: -3.713622, n: { ko: "마드리드 왕궁", local: "Palacio Real de Madrid" } },
  Q5836x: { id: "Q5836x", city: "Q5836", cat: ["religious"], lat: 39.856944, lon: -4.023889, n: { ko: "톨레도 대성당", local: "Catedral de Toledo" } },
};
const CITIES = [{ id: "Q2807", n: { ko: "마드리드", es: "Madrid" } }, { id: "Q5836", n: { es: "Toledo", en: "Toledo" } }];
const getPlace = (id) => PLACES[id];
const PLAN = {
  trip: { start: "2027-05-01", end: "2027-05-02", cities: ["Q2807", "Q5836"] },
  selection: ["Q160112", "Q427163", "Q171517", "Q5836x"], days: {}, lodging: {}, custom: {}, reservations: {},
  itinerary: { days: [
    { date: "2027-05-01", cityId: "Q2807", origin: { lat: 40.417256, lon: -3.704452, name: "Sol" }, items: [{ kind: "place", id: "Q160112" }, { kind: "walk" }, { kind: "place", id: "Q427163" }, { kind: "place", id: "Q171517" }] },
    { date: "2027-05-02", cityId: "Q5836", origin: null, items: [{ kind: "place", id: "Q5836x" }] },
  ] },
};

test("메뉴: 묶음 구성(서브 수립자 묶음은 연결한 메인 수립자에게만, 1판 S8과 같은 조건)", () => {
  assert.deepEqual(menuGroups({ role: "local", connected: false }), ["share", "repo", "data", "about"]);
  assert.deepEqual(menuGroups({ role: "main", connected: true }), ["share", "repo", "subs", "data", "about"]);
  assert.deepEqual(menuGroups({ role: "sub", connected: true }), ["share", "repo", "data", "about"]);
  assert.deepEqual(menuGroups({ role: "viewer", connected: true }), ["share", "repo", "data", "about"]);
  assert.deepEqual(Object.values(GROUP_INFO).map((g) => g.title), ["공유", "여행 저장소", "서브 수립자", "데이터와 출처", "앱 정보"]);
});

test("메뉴: 역할 이름과 역할별 보임 여부(1판 S7·S8의 조건)", () => {
  assert.equal(roleText("main"), "메인 수립자"); assert.equal(roleText("sub"), "서브 수립자"); assert.equal(roleText("viewer"), "공유자(열람)");
  assert.equal(roleText("local"), "연결 전 · 이 기기에서 편집"); // 1판의 "로컬(미연결)"
  const local = menuAccess({ role: "local", connected: false }), main = menuAccess({ role: "main", connected: true });
  const sub = menuAccess({ role: "sub", connected: true }), viewer = menuAccess({ role: "viewer", connected: true });
  // 메인: 편집·저장·승인
  assert.deepEqual(main, { proposals: true, decide: true, memo: false, importPlan: true, save: true, subs: true, restoreMine: true, token: true });
  // 서브: 열람·제안과 자기 제안 상태
  assert.deepEqual(sub, { proposals: true, decide: false, memo: true, importPlan: false, save: false, subs: false, restoreMine: false, token: true });
  // 공유자: 열람
  assert.deepEqual(viewer, { proposals: false, decide: false, memo: false, importPlan: false, save: false, subs: false, restoreMine: false, token: true });
  // 연결 전 기기: 편집과 가져오기, 보존된 내 변경 다시 적용
  assert.deepEqual(local, { proposals: false, decide: false, memo: false, importPlan: true, save: false, subs: false, restoreMine: true, token: true });
  assert.match(proposalNote("viewer"), /^공유자는 계획을 열람만/); assert.match(proposalNote("local"), /^여행 저장소에 연결하면/);
  assert.equal(proposalNote("main"), null); assert.equal(proposalNote("sub"), null);
});

test("메뉴: 저장 상태(메뉴 단추의 점, 머리 한 줄)", () => {
  assert.deepEqual(syncStatus({ connected: false }), { badge: null, state: "off", line: "여행 저장소에 연결하지 않았습니다. 계획은 이 기기에만 저장됩니다.", fab: "" });
  assert.deepEqual(syncStatus({ connected: true, role: "main" }), { badge: null, state: "latest", line: "연결됨 · 메인 수립자 · 최신", fab: "" });
  const d = syncStatus({ connected: true, dirty: true, role: "main" });
  assert.equal(d.badge, "dot"); assert.equal(d.state, "dirty"); assert.equal(d.line, "연결됨 · 메인 수립자 · 저장 안 된 변경"); assert.equal(d.fab, "저장 안 된 변경");
  const s = syncStatus({ connected: true, dirty: true, stale: true, role: "main" });
  assert.equal(s.badge, "warn"); assert.equal(s.state, "stale"); assert.match(s.line, /오래됨/);
  assert.equal(syncStatus({ connected: true, stale: true, conflict: true, role: "main" }).state, "conflict");
  // 메인이 받은 대기 제안은 파랑 점, 서브에게는 붙이지 않는다
  const p = syncStatus({ connected: true, role: "main", pending: 2 });
  assert.equal(p.badge, "dot"); assert.equal(p.line, "연결됨 · 메인 수립자 · 최신 · 제안 2건 대기"); assert.equal(p.fab, "제안 2건 대기");
  assert.equal(syncStatus({ connected: true, role: "sub", pending: 2 }).badge, null);
  assert.equal(syncStatus({ connected: true, role: "viewer" }).line, "연결됨 · 공유자(열람) · 최신");
});

test("메뉴: 공유 링크는 1판과 같은 형식(경로 + ?repo=). 화면 판 값(?ui=)과 Key는 넣지 않는다(받는 사람은 기본 화면인 2판)", () => {
  const loc = { origin: "https://example.github.io", pathname: "/Trip---01/", search: "?ui=1", hash: "#menu" };
  assert.equal(shareUrl({ repo: "someone/trip-2027", key: "correct horse battery" }, loc), "https://example.github.io/Trip---01/?repo=someone%2Ftrip-2027");
  // 1판 S7: `${location.origin}${location.pathname}?repo=${encodeURIComponent(cfg.repo)}`
  const v1 = (cfg) => `${loc.origin}${loc.pathname}?repo=${encodeURIComponent(cfg.repo)}`;
  assert.equal(shareUrl({ repo: "a/b" }, loc), v1({ repo: "a/b" }));
  assert.doesNotMatch(shareUrl({ repo: "a/b", key: "secret key 123" }, loc), /ui=|secret|#/);
  assert.equal(shareUrl({}, loc), null); assert.equal(shareUrl({ repo: "a/b" }, null), null);
});

test("메뉴: 데이터 기준일, 시각 표기(24시간제), 출처 표기 전체", () => {
  assert.equal(dataDate("2026-11-25"), "2026년 11월 25일"); assert.equal(dataDate(ATTR.generated), "2026년 11월 25일"); assert.equal(dataDate(""), "");
  const now = new Date(2026, 10, 29, 20, 0);
  assert.equal(stampText(new Date(2026, 10, 29, 9, 5).toISOString(), now), "11월 29일 09:05");
  assert.equal(stampText(new Date(2025, 0, 2, 23, 59).toISOString(), now), "2025년 1월 2일 23:59");
  assert.equal(stampText(null, now), ""); assert.equal(stampText("x", now), "");
  const rows = sourceRows(ATTR);
  assert.equal(rows.length, ATTR.sources.length);
  assert.deepEqual(rows[0], { name: "OpenStreetMap", license: "ODbL 1.0", text: "© OpenStreetMap contributors", url: "https://www.openstreetmap.org/copyright" });
  assert.ok(rows.some((r) => r.name === "Wikivoyage" && r.license === "CC BY-SA 4.0"));
  assert.ok(rows.some((r) => r.name === "Renfe" && r.license === "CC BY 4.0"));
  assert.ok(rows.some((r) => r.text === "Powered by MITRAMS" && r.url));
  assert.deepEqual(sourceRows(null), []);
});

test("메뉴: 구글맵 파일(KML·CSV)의 내용, 범위와 한도. CSV에는 일정 열이 붙는다(D-104)", () => {
  const cityName = v1CityName(CITIES);
  assert.equal(cityName("Q2807"), "마드리드"); assert.equal(cityName("Q5836"), "Toledo"); assert.equal(cityName("Q9"), "Q9"); // 1판: ko → en → es
  const ex = exportView({ plan: PLAN, getPlace, cityName, scope: "itinerary" });
  assert.equal(ex.dayCount, 4); assert.equal(ex.selCount, 4);
  // 1판 S7과 같은 설명 칸(범주 / 도시 / 날짜)과 이름
  const v1desc = { Q160112: "museum / 마드리드 / 2027-05-01", Q427163: "square / 마드리드 / 2027-05-01", Q171517: "heritage / 마드리드 / 2027-05-01", Q5836x: "religious / Toledo / 2027-05-02" };
  const places = ["Q160112", "Q427163", "Q171517", "Q5836x"].map(getPlace);
  assert.equal(ex.kml, toKML(places, { name: "Trip01 2027-05-01", descOf: (p) => v1desc[p.id] }));
  // CSV: 앞의 네 열은 1판과 같고 그 뒤에 날짜·순서·시작·끝·이동 수단(D-104). 이 고정 입력의 일정에는 시각과 이동이 없어 그 칸은 비어 있다
  assert.deepEqual(CSV_COLS, ["날짜", "순서", "시작", "끝", "이동 수단"]);
  const csv = ex.csv().trim().split("\n"), v1csv = toCSV(places, { descOf: (p) => v1desc[p.id] }).trim().split("\n");
  assert.equal(csv[0], "name,description,latitude,longitude,날짜,순서,시작,끝,이동 수단");
  // 끝 시각은 일정표와 같이 적는다: 자정은 24:00, 자정을 넘으면 "다음 날 00:15"(D-109, D-129)
  const late = exportView({ plan: { trip: { start: "2027-05-01", end: "2027-05-01" }, selection: ["Q160112", "Q427163", "Q171517"], itinerary: { overflow: [], days: [{ date: "2027-05-01", cityId: "Q2807", items: [
    { kind: "place", id: "Q160112", start: 1260, end: 1350, travel: { mode: "walk", min: 10 } }, { kind: "place", id: "Q427163", start: 1350, end: 1440, travel: { mode: "walk", min: 0 } }, { kind: "place", id: "Q171517", start: 1350, end: 1455, travel: { mode: "taxi", min: 10 } }] }] } }, getPlace }).csv().trim().split("\n");
  // 자정을 넘겨 시작하는 곳의 시작 시각도 "다음 날 00:10"(D-133)
  const past = exportView({ plan: { trip: { start: "2027-05-01", end: "2027-05-01" }, selection: ["Q160112"], itinerary: { overflow: [], days: [{ date: "2027-05-01", cityId: "Q2807", items: [{ kind: "place", id: "Q160112", start: 1450, end: 1480, travel: { mode: "walk", min: 10 } }] }] } }, getPlace }).csv().trim().split("\n");
  assert.equal(past[1].split(",").slice(-5).join(","), "2027-05-01,1,다음 날 00:10,다음 날 00:40,도보 10분");
  assert.deepEqual(late.slice(1).map((l) => l.split(",").slice(-5).join(",")), ["2027-05-01,1,21:00,22:30,도보 10분", "2027-05-01,2,22:30,24:00,", "2027-05-01,3,22:30,다음 날 00:15,택시 10분"]);
  assert.deepEqual(csv.slice(1), [`${v1csv[1]},2027-05-01,1,,,`, `${v1csv[2]},2027-05-01,2,,,`, `${v1csv[3]},2027-05-01,3,,,`, `${v1csv[4]},2027-05-02,1,,,`]);
  // 범주 이름을 주면 설명 칸의 범주가 한국어다(KML과 CSV가 같은 설명을 쓴다). 이름을 모르는 범주는 ID 그대로
  const catName = (id) => ({ museum: "박물관·미술관", square: "광장·거리", heritage: "역사 유적" })[id] || id;
  const ko = exportView({ plan: PLAN, getPlace, cityName, catName, scope: "itinerary" });
  assert.match(ko.csv(), /^프라도 미술관,박물관·미술관 \/ 마드리드 \/ 2027-05-01,/m); assert.match(ko.csv(), /^톨레도 대성당,religious \/ Toledo \/ 2027-05-02,/m);
  assert.ok(ko.kml.includes("<description>박물관·미술관 / 마드리드 / 2027-05-01</description>"));
  assert.deepEqual({ rows: ex.lim.rows, rowsOk: ex.lim.rowsOk, kmlOk: ex.lim.kmlOk }, { rows: 4, rowsOk: true, kmlOk: true });
  // 고른 장소 전체: 일정에 없는 장소도 들고, 날짜가 있는 장소는 날짜가 붙는다(1판과 같다)
  const plan2 = { ...PLAN, selection: [...PLAN.selection, "Q999"], itinerary: { days: [PLAN.itinerary.days[0]] } };
  const sel = exportView({ plan: plan2, getPlace, cityName, scope: "selection" });
  assert.equal(sel.places.length, 4); assert.match(sel.csv(), /Catedral de Toledo|톨레도 대성당/);
  assert.match(sel.csv(), /religious \/ Toledo\n|religious \/ Toledo,/);
  assert.match(sel.csv(), /^톨레도 대성당,religious \/ Toledo,39\.856944,-4\.023889,,,,,$/m); // 일정에 없는 장소의 일정 칸은 빈칸
  // 일정이 없으면 "일정 장소"를 골라도 고른 장소 전체
  const none = exportView({ plan: { ...PLAN, itinerary: null }, getPlace, cityName, scope: "itinerary" });
  assert.equal(none.dayCount, 0); assert.equal(none.places.length, 4);
  assert.deepEqual(limitText(ex.lim), { ok: true, text: `지금 4곳 · KML ${Math.round(ex.lim.kmlBytes / 1000)}KB · 한도 안` });
  assert.deepEqual(limitText({ rows: 2500, rowsOk: false, kmlBytes: 1200000, kmlOk: true }), { ok: false, text: "지금 2500곳 · KML 1,200KB · 한도 넘음" });
  assert.equal(MYMAPS_NOTE, 'Google My Maps의 "가져오기"로 KML이나 CSV 파일을 올리면 장소가 한 번에 표시됩니다. 한도는 CSV 2,000줄, KML 5MB입니다.');
});

test("메뉴: 하루 경유지 링크(숙소에서 출발, 경유지 3곳씩, 1판 S7과 같은 링크)", () => {
  const rows = dayLinkRows({ plan: PLAN, getPlace, cityName: (id) => (id === "Q2807" ? "마드리드" : "톨레도") });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].n, 1); assert.equal(rows[0].dateText, "5월 1일(토)"); assert.equal(rows[0].city, "마드리드");
  assert.equal(rows[0].links.length, 1);
  assert.equal(rows[0].links[0].label, "구간 1");
  assert.equal(rows[0].links[0].route, "Sol → 프라도 미술관 → 푸에르타 델 솔 → 마드리드 왕궁");
  assert.match(rows[0].links[0].url, /^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&origin=40\.417256,-3\.704452&destination=40\.416740,-3\.713622&waypoints=.+&travelmode=walking$/);
  assert.deepEqual(rows[1].links, []); // 숙소(출발점)가 없고 장소가 하나면 경로가 없다(1판: "장소 없음")
  assert.deepEqual(dayLinkRows({ plan: { ...PLAN, itinerary: null }, getPlace }), []);
});

// ── 일정표(T-111, D-104. docs/03-screen-flow.md 4.6절) ──
// 고정 입력: 시각과 이동이 든 이틀 일정. 5/1(토) 마드리드, 5/2(일)은 톨레도로 옮기는 날. 영업시간 글은 OSM opening_hours 꼴
const PLACES_T = {
  ...PLACES,
  Q160112: { ...PLACES.Q160112, hrs: "Mo-Sa 10:00-20:00; Su,PH 10:00-19:00" },
  Q171517: { ...PLACES.Q171517, hrs: "미사 시간에는 관람할 수 없음" },
  R1: { id: "R1", city: "Q2807", cat: ["restaurant"], lat: 40.4142, lon: -3.7081, n: { ko: "보틴 (식당)", local: "Sobrino de Botín" }, ver: false },
  Q5836x: { ...PLACES.Q5836x, hrs: "Tu-Su 10:00-18:00; Mo off" },
  Q460889: { id: "Q460889", city: "Q2807", cat: ["museum"], lat: 40.408, lon: -3.694, n: { ko: "소피아 왕비 미술관", local: "Museo Reina Sofía" } },
};
const getPlaceT = (id) => PLACES_T[id];
const PLAN_T = {
  trip: { start: "2027-05-01", end: "2027-05-02", people: 2, cities: ["Q2807", "Q5836"] },
  selection: ["Q160112", "R1", "Q171517", "Q5836x", "Q460889"], days: {}, lodging: {}, custom: {},
  fixed: { R1: "13:00" }, reservations: { R1: "required", Q160112: "recommended", Q171517: "none" },
  itinerary: { overflow: [{ id: "Q460889", reason: "시간 부족" }], days: [
    { date: "2027-05-01", cityId: "Q2807", origin: { lat: 40.417256, lon: -3.704452, name: "솔" }, summary: { places: 3, travelMin: 62, start: 540, end: 1260 }, items: [
      { kind: "place", id: "Q160112", start: 558, end: 738, dwell: 180, travel: { mode: "walk", min: 18, m: 1331, confidence: "estimate" }, flag: null },
      { kind: "place", id: "R1", start: 780, end: 870, dwell: 90, travel: { mode: "walk", min: 27, m: 2011, confidence: "computed" }, flag: "no_hours", meal: "lunch" },
      { kind: "place", id: "Q171517", start: 932, end: 1022, dwell: 90, travel: { mode: "taxi", min: 17, m: 5330, confidence: "estimate" }, flag: null },
      { kind: "meal", meal: "dinner", start: 1170, end: 1260 },
    ] },
    { date: "2027-05-02", cityId: "Q5836", origin: { lat: 39.8581, lon: -4.0226, name: "톨레도" }, move: { start: 540, end: 630, mode: "train", min: 30, allow: 60 }, intercity: { from: "Q2807", to: "Q5836" },
      summary: { places: 1, travelMin: 20, start: 630, end: 740 }, items: [{ kind: "place", id: "Q5836x", start: 650, end: 740, dwell: 90, travel: { mode: "walk", min: 20, m: 1500, confidence: "computed" }, flag: null }] },
  ] },
};
const cityKo = (id) => ({ Q2807: "마드리드", Q5836: "톨레도" })[id] || id;
const cityOf = (id) => CITIES.find((c) => c.id === id) || null;

test("일정표: 그날 영업시간 한 줄(D-104). 읽은 값, 휴무, 계절 표시, 읽지 못한 글은 원문 60자, 글이 없으면 정보 없음", () => {
  assert.equal(dayHoursText({ hrs: "Mo-Sa 10:00-20:00; Su,PH 10:00-19:00" }, "2027-05-01"), "그날 영업 10:00~20:00"); // 토
  assert.equal(dayHoursText({ hrs: "Mo-Sa 10:00-20:00; Su,PH 10:00-19:00" }, "2027-05-02"), "그날 영업 10:00~19:00"); // 일
  assert.equal(dayHoursText({ hrs: "Tu-Su 10:00-18:00" }, "2027-05-03"), "그날 휴무로 읽힘"); // 월: 요일을 적은 글에 없는 요일
  assert.equal(dayHoursText({ hrs: "Mo-Su 13:00-16:00,20:00-23:30" }, "2027-05-01"), "그날 영업 13:00~16:00, 20:00~23:30");
  assert.equal(dayHoursText({ hrs: "summer: 10:00-21:00; winter: 10:00-18:00" }, "2027-05-01"), "그날 영업 10:00~18:00 (계절에 따라 다름)");
  assert.equal(dayHoursText({ hrs: "미사 시간에는 관람할 수 없음" }, "2027-05-01"), "영업시간(원문) 미사 시간에는 관람할 수 없음");
  assert.equal(dayHoursText({ hrs: "가".repeat(61) }, "2027-05-01"), `영업시간(원문) ${"가".repeat(60)}…`);
  assert.equal(dayHoursText({ hrs: "가".repeat(60) }, "2027-05-01"), `영업시간(원문) ${"가".repeat(60)}`);
  assert.equal(dayHoursText({ hrs: "  " }, "2027-05-01"), "영업시간 정보 없음"); assert.equal(dayHoursText({}, "2027-05-01"), "영업시간 정보 없음"); assert.equal(dayHoursText(null, null), "영업시간 정보 없음");
});

test("일정표: 날 머리와 시간 순서의 줄(출발, 이동, 장소, 빈 시간, 끼니 칸, 도시 사이 이동), 표시와 링크(D-104)", () => {
  const doc = sheetDoc({ plan: PLAN_T, getPlace: getPlaceT, cityName: cityKo, cityOf, sources: ["© OpenStreetMap contributors", "Wikidata"] });
  assert.equal(doc.title, "마드리드 외 1곳 · 2일");
  assert.equal(doc.sub, "5월 1일(토) – 2일(일) · 2027년 · 1박 2일 · 2명 · 도시 2곳");
  assert.deepEqual(doc.days.map((d) => [d.n, d.date, d.head, d.stat]), [
    [1, "2027-05-01", "1일째 · 5월 1일(토) · 마드리드", "09:00–21:00 · 장소 3곳 · 이동 1시간 2분"],
    [2, "2027-05-02", "2일째 · 5월 2일(일) · 톨레도", "09:00–12:20 · 장소 1곳 · 이동 20분"], // 이동일의 시작은 이동 블록의 출발 시각
  ]);
  const r = doc.days[0].rows;
  assert.deepEqual(r.map((x) => x.type), ["start", "leg", "place", "leg", "gap", "place", "leg", "gap", "place", "gap", "meal"]);
  assert.deepEqual(r[0], { type: "start", time: "09:00", text: "솔에서 출발" });
  assert.deepEqual(r[1], { type: "leg", text: "도보 18분 · 1.3km", tag: "추정" });
  assert.deepEqual(r[2], { type: "place", no: 1, id: "Q160112", time: "09:18–12:18", name: "프라도 미술관", local: "Museo del Prado", dwell: "3시간", marks: ["예약 권장"],
    hours: "그날 영업 10:00~20:00", checks: [], link: "https://www.google.com/maps/search/?api=1&query=Museo%20del%20Prado%2C%20Madrid" });
  assert.deepEqual(r[3], { type: "leg", text: "도보 27분 · 2.0km", tag: "계산" });
  assert.deepEqual(r[4], { type: "gap", text: "빈 시간 15분" }); // 12:18에 떠나 12:45 도착, 예약 시각 13:00까지. 15분부터 적는다(하루 화면과 같은 기준)
  // 끼니가 된 식당: 끼니 표시, 예약 시각, 예약 필요. 이름 끝의 괄호는 뗀다. 확인 필요 이유(영업시간, 검증)
  assert.deepEqual({ ...r[5], link: null }, { type: "place", no: 2, id: "R1", time: "13:00–14:30", name: "보틴", local: "Sobrino de Botín", dwell: "1시간 30분", marks: ["점심 식사", "예약 13:00", "예약 필요"],
    hours: "영업시간 정보 없음", checks: ["검증되지 않은 장소"], link: null });
  assert.equal(r[5].link, "https://www.google.com/maps/search/?api=1&query=Sobrino%20de%20Bot%C3%ADn%2C%20Madrid");
  assert.deepEqual(r[6], { type: "leg", text: "택시 17분 · 5.3km", tag: "추정" });
  assert.deepEqual(r[7], { type: "gap", text: "빈 시간 45분" }); // 14:30 + 17분 = 14:47, 15:32 시작
  assert.equal(r[8].name, "마드리드 왕궁"); assert.equal(r[8].hours, "영업시간(원문) 미사 시간에는 관람할 수 없음"); assert.deepEqual(r[8].marks, []); // 예약 "불필요"는 적지 않는다
  assert.equal(r[8].link, "https://www.google.com/maps/search/?api=1&query=Palacio%20Real%20de%20Madrid"); // 이름에 도시가 들어 있으면 도시를 다시 붙이지 않는다
  assert.deepEqual(r[9], { type: "gap", text: "쉬는 시간 2시간 28분 · 저녁 전" }); // 17:02에 끝나 저녁 칸 19:30까지. 저녁 앞의 기다림은 쉬는 시간으로 적는다(D-143)
  assert.deepEqual(r[10], { type: "meal", time: "19:30–21:00", text: "저녁", note: "장소는 정하지 않음" });
  // 돌아가는 이동(D-148): 하루 끝에 시작점으로 돌아가는 구간을 그날의 마지막 줄 뒤에 적는다. 어림값이라 늘 추정이다
  const dRet = PLAN_T.itinerary.days[0], retTr = { mode: "taxi", min: 25, m: 9000, confidence: "computed" };
  const withRet = sheetDoc({ plan: { ...PLAN_T, itinerary: { ...PLAN_T.itinerary, days: [{ ...dRet, ret: { start: 1260, end: 1285, from: "Q171517", travel: retTr } }, PLAN_T.itinerary.days[1]] } }, getPlace: getPlaceT, cityName: cityKo, cityOf, sources: [] });
  assert.deepEqual(withRet.days[0].rows.slice(0, 11), r); assert.deepEqual(withRet.days[0].rows.slice(11), [{ type: "leg", text: "돌아가는 이동 · 택시 25분 · 9.0km · 솔까지", tag: "추정" }]);
  // 그날의 구글맵 경로 링크: 수단을 따른다(도보 두 구간을 묶고 택시 구간은 따로)
  assert.deepEqual(doc.days[0].links.map((l) => [l.label, l.mode, l.route]), [["구간 1 · 도보", "도보", "솔 → 프라도 미술관 → 보틴 (식당)"], ["구간 2 · 택시", "택시", "보틴 (식당) → 마드리드 왕궁"]]);
  assert.ok(doc.days[0].links[0].url.endsWith("&travelmode=walking")); assert.ok(doc.days[0].links[1].url.endsWith("&travelmode=driving"));
  // 이동일: 맨 앞에 도시 사이 이동, 그 뒤 도착한 도시의 출발 줄
  const m = doc.days[1].rows;
  assert.deepEqual(m.map((x) => x.type), ["move", "start", "leg", "place"]);
  assert.deepEqual(m[0], { type: "move", time: "09:00–10:30", text: "마드리드 → 톨레도", note: "기차 30분 + 역을 오가는 여유 1시간", tag: "추정" });
  assert.deepEqual(m[1], { type: "start", time: "10:30", text: "톨레도에서 출발" });
  assert.equal(m[3].hours, "그날 영업 10:00~18:00"); assert.equal(m[3].link, "https://www.google.com/maps/search/?api=1&query=Catedral%20de%20Toledo");
  assert.equal(doc.out, "일정에 넣지 못한 곳 1곳: 시간 부족(소피아 왕비 미술관)"); // 이유별로 묶는다(D-108)
  // 아래쪽 안내: 늘 적는 둘 뒤에, 이 일정표에 나온 표시(추정·계산, 확인 필요, 검증되지 않은 장소)의 뜻을 적는다(D-128)
  assert.deepEqual(doc.notes, [...SHEET_NOTES, SHEET_TAG_NOTE, SHEET_CHECK_NOTE, SHEET_UNVERIFIED_NOTE]); assert.equal(SHEET_NOTES.length, 2);
  assert.match(doc.notes[0], /실제 시간표가 아닙니다/); assert.match(doc.notes[1], /영업시간은 참고값/);
  assert.match(SHEET_TAG_NOTE, /"추정"은 거리로 어림한 값이고 "계산"은/); assert.match(SHEET_CHECK_NOTE, /"확인 필요"는 가기 전에/); assert.match(SHEET_UNVERIFIED_NOTE, /"검증되지 않은 장소"는 한 가지 자료에만/);
  // 나오지 않은 표시의 뜻은 적지 않는다
  assert.deepEqual(sheetNotes([]), SHEET_NOTES); assert.deepEqual(sheetNotes([{ rows: [{ type: "start", time: "09:00", text: "출발" }, { type: "place", checks: [] }] }]), SHEET_NOTES);
  assert.deepEqual(sheetNotes([{ rows: [{ type: "leg", text: "도보 5분", tag: "계산" }] }]), [...SHEET_NOTES, SHEET_TAG_NOTE]);
  assert.deepEqual(sheetNotes([{ rows: [{ type: "place", checks: ["쉬는 날일 수 있음"] }] }]), [...SHEET_NOTES, SHEET_CHECK_NOTE]);
  // 택시 구간에 다른 수단의 시간이 있으면 대안으로 적는다. 걷는 구간에는 적지 않는다(D-128)
  const altsOf = (mode) => ({ mode, min: 17, m: 5330, confidence: "estimate", alternatives: [{ mode: "transit", min: 30, confidence: "estimate" }, { mode: "walk", min: 51, m: 5330, confidence: "estimate" }] });
  const withAlt = (mode) => { const d0 = PLAN_T.itinerary.days[0]; return sheetDoc({ plan: { ...PLAN_T, itinerary: { ...PLAN_T.itinerary, days: [{ ...d0, items: d0.items.map((x) => (x.id === "Q171517" ? { ...x, travel: altsOf(mode) } : x)) }] } }, getPlace: getPlaceT, cityName: cityKo, cityOf }).days[0].rows[6]; };
  assert.deepEqual(withAlt("taxi"), { type: "leg", text: "택시 17분 · 5.3km", tag: "추정", alt: "대중교통 30분 · 도보 51분" });
  assert.deepEqual(withAlt("walk"), { type: "leg", text: "도보 17분 · 5.3km", tag: "추정" });
  // 차로 다니는 여행의 차량 구간은 주차 여유를 적는다(D-132)
  const carRow = (() => { const d0 = PLAN_T.itinerary.days[0]; return sheetDoc({ plan: { ...PLAN_T, itinerary: { ...PLAN_T.itinerary, days: [{ ...d0, items: d0.items.map((x) => (x.id === "Q171517" ? { ...x, travel: { ...altsOf("car"), park: 10 } } : x)) }] } }, getPlace: getPlaceT, cityName: cityKo, cityOf }).days[0].rows[6]; })();
  assert.deepEqual(carRow, { type: "leg", text: "차량 17분 · 5.3km(주차 10분 포함)", tag: "추정" });
  // 비행기로 가는 이동일: 이동 줄의 끝에 이용 공항을 적는다(D-128)
  const fly = { ...PLAN_T.itinerary.days[1], move: { start: 540, end: 763, mode: "flight", min: 163, allow: 60 },
    intercity: { from: "Q2807", to: "Q5836", leg: { best: { mode: "flight", min: 163, confidence: "estimate", airports: [{ iata: "MAD", name: "마드리드 바라하스 국제공항" }, { iata: "BCN", name: "바르셀로나 엘프라트 공항" }] }, alternatives: [] } } };
  const flyDoc = sheetDoc({ plan: { ...PLAN_T, itinerary: { ...PLAN_T.itinerary, days: [PLAN_T.itinerary.days[0], fly] } }, getPlace: getPlaceT, cityName: cityKo, cityOf });
  assert.equal(flyDoc.days[1].rows[0].note, "비행기 2시간 43분 + 공항을 오가는 여유 1시간 · 마드리드 바라하스 국제공항(MAD) → 바르셀로나 엘프라트 공항(BCN)");
  assert.equal(doc.sources, "출처: © OpenStreetMap contributors · Wikidata");
  // 글로 옮기면 같은 내용이 그대로 든다(export.js sheetText)
  const text = sheetText(doc);
  for (const line of ["■ 1일째 · 5월 1일(토) · 마드리드", "09:00 솔에서 출발", "  ↓ 도보 18분 · 1.3km (추정)", "1. 09:18–12:18 프라도 미술관 (Museo del Prado) · 3시간", "   점심 식사 · 예약 13:00 · 예약 필요",
    "   확인 필요: 검증되지 않은 장소", "  빈 시간 45분", "19:30–21:00 저녁 (장소는 정하지 않음)", "09:00–10:30 마드리드 → 톨레도 · 기차 30분 + 역을 오가는 여유 1시간 (추정)", "일정에 넣지 못한 곳 1곳: 시간 부족(소피아 왕비 미술관)"])
    assert.ok(text.split("\n").includes(line), line);
  assert.ok(!text.includes("travelmode")); // 날의 경로 링크는 글에 넣지 않는다
});

test("일정표: 일정이 없으면 없다. 시각이 없는 일정·읽지 못한 장소·붙인 여행 이름도 다룬다(D-104)", () => {
  assert.equal(sheetDoc({ plan: { ...PLAN_T, itinerary: null }, getPlace: getPlaceT }), null);
  assert.equal(sheetDoc({ plan: { ...PLAN_T, itinerary: { days: [] } }, getPlace: getPlaceT }), null);
  // 장소가 없는 날은 "장소 없음", 넣지 못한 곳과 출처가 없으면 빈 글
  const empty = sheetDoc({ plan: { ...PLAN_T, trip: { ...PLAN_T.trip, name: "  봄 여행 " }, itinerary: { days: [{ date: "2027-05-01", cityId: "Q2807", origin: null, items: [] }] } }, getPlace: getPlaceT, cityName: cityKo });
  assert.equal(empty.title, "봄 여행"); assert.deepEqual(empty.days[0].rows, []); assert.equal(empty.days[0].stat, "장소 없음"); assert.deepEqual(empty.days[0].links, []);
  // 이동이 긴 날 알림(D-127): 고정 입력의 두 날은 기준(합계 120분, 한 구간 60분) 아래라 빈 글이고, 장소가 없는 날도 빈 글이다
  const base = sheetDoc({ plan: PLAN_T, getPlace: getPlaceT, cityName: cityKo, cityOf });
  assert.deepEqual(base.days.map((d) => d.long), ["", ""]); assert.equal(empty.days[0].long, "");
  // 첫 장소로 가는 구간을 70분으로 바꾸면 그날에 알림이 붙고 장소 이름을 적는다
  const d0 = PLAN_T.itinerary.days[0], k0 = d0.items.findIndex((x) => x.kind === "place");
  const farDay = { ...d0, items: d0.items.map((x, k) => (k === k0 ? { ...x, travel: { ...x.travel, min: 70 } } : x)), summary: { ...(d0.summary || {}), travelMin: 114 } };
  const far = sheetDoc({ plan: { ...PLAN_T, itinerary: { ...PLAN_T.itinerary, days: [farDay, PLAN_T.itinerary.days[1]] } }, getPlace: getPlaceT, cityName: cityKo, cityOf });
  assert.equal(far.days[0].long, "이동이 긴 날 · 도시 안 이동 합계 1시간 54분 · 가장 긴 구간 프라도 미술관까지 1시간 10분. 먼 곳을 빼면 줄어듭니다."); assert.equal(far.days[1].long, "");
  assert.equal(empty.out, ""); assert.equal(empty.sources, "");
  // 장소가 없는 이동일에도 도시 사이 이동은 적는다(차량은 오가는 여유가 없다)
  const moveOnly = sheetDoc({ plan: { ...PLAN_T, itinerary: { days: [{ date: "2027-05-02", cityId: "Q5836", origin: null, move: { start: 540, end: 604, mode: "car", min: 64, allow: 0 }, intercity: { from: "Q2807", to: "Q5836" }, items: [] }] } }, getPlace: getPlaceT, cityName: cityKo });
  assert.deepEqual(moveOnly.days[0].rows, [{ type: "move", time: "09:00–10:04", text: "마드리드 → 톨레도", note: "차량 1시간 4분", tag: "추정" }]);
  assert.equal(moveOnly.days[0].stat, "장소 없음");
  // 읽지 못한 장소(데이터에 없는 ID)는 ID를 이름으로 적고 링크·영업시간이 없다
  const lostPlan = { ...PLAN_T, itinerary: { days: [{ date: "2027-05-01", cityId: "Q2807", origin: null, items: [{ kind: "place", id: "Q0", start: 600, end: 660 }] }] } };
  const lost = sheetDoc({ plan: lostPlan, getPlace: getPlaceT, cityName: cityKo }).days[0].rows;
  assert.deepEqual(lost, [{ type: "place", no: 1, id: "Q0", time: "10:00–11:00", name: "Q0", local: "", dwell: "1시간", marks: [], hours: "", checks: [], link: null }]);
});

test("메뉴: 하루 경유지 링크의 이름에 수단을 붙인다(D-104). 수단을 모르는 구간은 번호만", () => {
  const rows = dayLinkRows({ plan: PLAN_T, getPlace: getPlaceT, cityName: cityKo });
  assert.deepEqual(rows[0].links.map((l) => l.label), ["구간 1 · 도보", "구간 2 · 택시"]);
  assert.deepEqual(rows[1].links.map((l) => [l.label, l.route]), [["구간 1 · 도보", "톨레도 → 톨레도 대성당"]]);
  assert.deepEqual(dayLinkRows({ plan: PLAN, getPlace }).map((d) => d.links.map((l) => [l.label, l.mode])), [[["구간 1", ""]], []]);
  // CSV의 일정 칸: 날짜, 그날의 순서, 시작·끝, 앞에서 오는 수단과 분
  const csv = exportView({ plan: PLAN_T, getPlace: getPlaceT, cityName: cityKo, catName: () => "범주" }).csv().trim().split("\n");
  assert.equal(csv[1], "프라도 미술관,범주 / 마드리드 / 2027-05-01,40.413889,-3.692222,2027-05-01,1,09:18,12:18,도보 18분");
  assert.equal(csv[3], "마드리드 왕궁,범주 / 마드리드 / 2027-05-01,40.416740,-3.713622,2027-05-01,3,15:32,17:02,택시 17분");
  assert.equal(csv[4], "톨레도 대성당,범주 / 톨레도 / 2027-05-02,39.856944,-4.023889,2027-05-02,1,10:50,12:20,도보 20분");
});

test("메뉴: 제안 목록(메인은 전부, 서브는 자기 것만, 대기 먼저·최근 것이 위)과 승인된 메모", () => {
  const now = new Date(2026, 10, 29, 20, 0);
  const a = makeProposal({ author: "subA", kind: "add", target: { placeId: "Q160112", name: "프라도 미술관" }, value: { date: "2027-05-01" }, memo: "꼭 가고 싶어요", base: "c1", now: new Date(2026, 10, 29, 10, 0).toISOString() });
  const b = makeProposal({ author: "subB", kind: "memo", target: {}, memo: "둘째 날은 늦게 시작해요", base: "c1", now: new Date(2026, 10, 29, 11, 0).toISOString() });
  const c = decideProposal(makeProposal({ author: "subA", kind: "remove", target: { placeId: "Q171517", name: "마드리드 왕궁" }, base: "c1", now: new Date(2026, 10, 29, 12, 0).toISOString() }), "approved", "mainU", new Date(2026, 10, 29, 13, 30).toISOString());
  const nameOf = (id) => (PLACES[id] ? PLACES[id].n.ko : null);
  const main = proposalRows({ list: [a, b, c], role: "main", account: "mainU", nameOf, now });
  assert.deepEqual(main.rows.map((r) => r.text), ["둘째 날은 늦게 시작해요", "프라도 미술관 추가 (5/1)", "마드리드 왕궁 삭제"]);
  assert.equal(main.pending, 2);
  assert.deepEqual(main.rows.map((r) => [r.kind, r.statusText]), [["메모", "대기"], ["추가", "대기"], ["삭제", "승인"]]);
  assert.equal(main.rows[1].memo, "꼭 가고 싶어요"); assert.equal(main.rows[0].memo, null); // 메모 제안의 글은 본문에 있다
  assert.equal(main.rows[1].by, "subA · 11월 29일 10:00");
  assert.equal(main.rows[2].decided, "승인: mainU · 11월 29일 13:30");
  const sub = proposalRows({ list: [a, b, c], role: "sub", account: "SUBA", nameOf, now });
  assert.deepEqual(sub.rows.map((r) => r.id), [a.id, c.id]); // 계정은 대소문자를 가리지 않는다
  assert.deepEqual(proposalRows({ list: [a, b], role: "viewer", account: "x" }).rows, []);
  assert.deepEqual(noteRows([{ placeId: "Q160112", text: "오전에 가기", by: "subA" }, { date: "2027-05-02", text: "비 오면 실내", by: "subB" }, { text: "" }], nameOf),
    [{ head: "프라도 미술관", text: "오전에 가기", by: "subA" }, { head: "5월 2일(일)", text: "비 오면 실내", by: "subB" }]);
});

test("메뉴: 서브 수립자 계정 검사(1판 S8과 같은 문구와 순서)", () => {
  assert.equal(subError("", [], "main1"), null); assert.equal(subError("  ", [], "main1"), null);
  assert.equal(subError("bad name!", [], "main1"), "GitHub 계정 이름 형식이 아닙니다.");
  assert.equal(subError("@Main1", [], "main1"), "메인 수립자 계정입니다.");
  assert.equal(subError("Alice", ["alice"], "main1"), "이미 있는 계정입니다.");
  assert.equal(subError("bob-2", ["alice"], "main1"), null);
});

test("메뉴: 여행 저장소 단추 조건(1판 S8과 같다. 저장은 연결한 메인에게만 보인다)", () => {
  const off = repoButtons({ cfg: {}, connected: false, role: "local" });
  assert.deepEqual([off.check.disabled, off.load.disabled, off.init.disabled, off.save.show, off.disconnect.show], [true, true, true, false, false]);
  const bad = repoButtons({ cfg: { repo: "not a repo", key: "short" } });
  assert.match(bad.repoErr, /^형식이 맞지 않습니다/); assert.equal(bad.keyErr, "Key는 12자 이상이어야 합니다.");
  const viewer = repoButtons({ cfg: { repo: "a/b", key: "correct horse battery" }, connected: true, role: "viewer" });
  assert.deepEqual([viewer.check.disabled, viewer.load.disabled, viewer.init.disabled, viewer.save.show, viewer.disconnect.show], [false, false, true, false, true]); // 초기화는 토큰이 있어야
  const main = repoButtons({ cfg: { repo: "https://github.com/a/b", key: "correct horse battery", token: "t" }, connected: true, role: "main" });
  assert.deepEqual([main.load.disabled, main.init.disabled, main.save.show, main.save.disabled], [false, false, true, false]);
  assert.equal(repoButtons({ cfg: { repo: "a/b", key: "correct horse battery", token: "t" }, connected: true, role: "main", busy: true }).save.disabled, true);
  assert.equal(repoButtons({ cfg: { repo: "a/b" }, connected: true, role: "sub" }).save.show, false);
});

test("메뉴: 버전·호출 한도·동작 결과 문구", () => {
  const now = new Date(2026, 10, 29, 20, 0);
  assert.equal(versionView({}), null);
  assert.deepEqual(versionView({ commit: "0123456789abcdef", date: new Date(2026, 10, 29, 14, 3).toISOString(), stale: false }, now), { text: "0123456 · 11월 29일 14:03", latest: true });
  assert.equal(versionView({ commit: "abcdef0123", stale: true }, now).latest, false);
  assert.equal(rateText({ remaining: "59", limit: "60" }), "남은 호출 59/60"); assert.equal(rateText(null), null); assert.equal(rateText({}), null);
  assert.deepEqual(resultText("불러오기", { message: "불러옴: abc1234 · 메인 수립자" }), { ok: true, text: "불러옴: abc1234 · 메인 수립자" });
  assert.deepEqual(resultText("초기화", {}), { ok: true, text: "초기화 완료" });
  assert.deepEqual(resultText("연결 확인", { err: new GitHubError(404, "Not Found") }), { ok: false, text: "연결 확인 실패: 저장소나 파일을 찾지 못했습니다. 주소와 공개 여부, 토큰 권한을 확인하세요. (Not Found)" });
  assert.deepEqual(resultText("저장", { err: new Error("저장은 메인 수립자만 할 수 있습니다.") }), { ok: false, text: "저장 실패: 저장은 메인 수립자만 할 수 있습니다." });
  assert.match(resultText("불러오기", { err: new GitHubError(401, "Bad credentials") }).text, /^불러오기 실패: 토큰이 맞지 않거나 만료되었습니다\. \(Bad credentials\)$/);
});

test("메뉴: 개발용 문구(설계 문서 번호, 묶음 번호, 엔진 이름)와 데이터 통계가 화면 글에 없다", () => {
  // 1판 화면에 있던 개발용 표시는 이 검사에 걸린다
  for (const s of ["여행 저장소 (E7)", "구글맵 일괄 저장 (R-27)", "계획 파일 (R-09)", "암호화된 파일만 올라갑니다(D-011)", "Trip01 v0.1 (묶음 9)"]) assert.match(s, DEV_TEXT, s);
  for (const s of [APP_NAME, ROLE_HELP, MYMAPS_NOTE, roleText("local"), syncStatus({ connected: false }).line, proposalNote("viewer"), proposalNote("local")]) assert.doesNotMatch(s, DEV_TEXT, s);
  assert.equal(APP_NAME, "Trip01"); // 앱 정보는 이름만(판 번호는 근거가 없어 보이지 않는다, D-078 E12)
  // menu.js·menumodel.js의 화면 글(주석을 뺀 소스)에 개발용 표시와 데이터 통계(장소 수·1등급 수·도시 수)가 없다
  const strip = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !/^\s*\/\//.test(l)).map((l) => l.replace(/\s\/\/ .*$/, "")).join("\n");
  for (const f of ["menu.js", "menumodel.js", "sheetdoc.js"]) { // sheetdoc.js: 일정표 화면(T-111)
    const src = strip(readFileSync(new URL(`../../app/src/ui2/${f}`, import.meta.url), "utf8")).replace(/const DEV_TEXT = .*$/m, "");
    assert.doesNotMatch(src, DEV_TEXT, f);
    assert.doesNotMatch(src, /counts\.|1등급|tier1\.length/, f);
  }
});

test("일정표 글의 넣지 못한 곳 줄: 이유별로 묶고, 이유는 처음 나온 순서, 이름은 초과분의 순서(D-108)", () => {
  const names = { a: "프라도 미술관", b: "알람브라", c: "헤네랄리페", d: "보틴 (식당)" };
  const nameOf = (id) => names[id] || "";
  assert.equal(lostLine([{ id: "a", reason: "시간 부족" }, { id: "b", reason: "여행지에 날짜 없음" }, { id: "d", reason: "끼니 칸이 모자람" }, { id: "c", reason: "여행지에 날짜 없음" }], nameOf),
    "일정에 넣지 못한 곳 4곳: 시간 부족(프라도 미술관), 여행지에 날짜 없음(알람브라, 헤네랄리페), 끼니 칸이 모자람(보틴 (식당))");
  // 이유가 없는 옛 항목은 이름만, 이름을 모르는 곳은 세지 않는다. 없으면 빈 글
  assert.equal(lostLine([{ id: "a" }, { id: "zz", reason: "시간 부족" }, { id: "b", reason: "" }], nameOf), "일정에 넣지 못한 곳 2곳: 프라도 미술관, 알람브라");
  assert.equal(lostLine([], nameOf), ""); assert.equal(lostLine(undefined, nameOf), ""); assert.equal(lostLine([{ id: "zz", reason: "시간 부족" }], nameOf), "");
});

test("일정표의 당일치기 날(D-131): 머리에 본거지를 적고, 맨 끝에 돌아오는 이동 줄을 둔다", () => {
  const d0 = PLAN_T.itinerary.days[0], names = { Q2807: "마드리드", Q5836: "톨레도" }, nameOf = (id) => names[id] || id;
  const last = d0.items[d0.items.length - 1], end = last.end;
  const trip = { ...d0, cityId: "Q5836", base: "Q2807", move: { start: 540, end: 604, mode: "car", min: 64, allow: 0 }, intercity: { from: "Q2807", to: "Q5836", leg: { best: { mode: "car", min: 64, confidence: "estimate" }, alternatives: [] } },
    back: { start: end, end: end + 64, mode: "car", min: 64, allow: 0, latest: 1256, room: 200 }, intercityBack: { from: "Q5836", to: "Q2807", leg: { best: { mode: "car", min: 64, confidence: "estimate" }, alternatives: [] } } };
  const doc = sheetDoc({ plan: { ...PLAN_T, itinerary: { ...PLAN_T.itinerary, days: [trip] } }, getPlace: getPlaceT, cityName: nameOf, cityOf });
  const day = doc.days[0], moves = day.rows.filter((r) => r.type === "move");
  assert.ok(day.head.endsWith("톨레도(마드리드에서 당일치기)"), day.head);
  assert.deepEqual(moves.map((r) => r.text), ["마드리드 → 톨레도", "톨레도 → 마드리드"]); assert.equal(day.rows[0], moves[0]); assert.equal(day.rows[day.rows.length - 1], moves[1]);
  assert.equal(moves[1].note, "차량 1시간 4분"); assert.equal(moves[1].tag, "추정");
  assert.ok(day.long.includes("톨레도에 머물 수 있는 시간이 약 3시간 20분뿐입니다")); // 머물 시간이 4시간에 못 미친다
  assert.ok(sheetText(doc).split("\n").some((l) => l.includes("톨레도 → 마드리드 · 차량 1시간 4분 (추정)")));
  // 둔 장소가 없는 당일치기 날에도 오가는 이동 줄을 적는다
  const empty = sheetDoc({ plan: { ...PLAN_T, itinerary: { ...PLAN_T.itinerary, days: [{ ...trip, items: [], back: { ...trip.back, start: 604, end: 668 } }] } }, getPlace: getPlaceT, cityName: nameOf, cityOf });
  assert.deepEqual(empty.days[0].rows.map((r) => [r.type, r.text]), [["move", "마드리드 → 톨레도"], ["move", "톨레도 → 마드리드"]]);
});

test("일정표의 당일치기 날 저녁(D-162): 돌아오는 이동 뒤에 쉬는 시간과 본거지에서 먹는 저녁 줄을 둔다", () => {
  const d0 = PLAN_T.itinerary.days[0], names = { Q2807: "마드리드", Q5836: "톨레도" }, nameOf = (id) => names[id] || id;
  const end = d0.items[d0.items.length - 1].end, home = end + 64;
  const trip = { ...d0, cityId: "Q5836", base: "Q2807", move: { start: 540, end: 604, mode: "car", min: 64, allow: 0 }, intercity: { from: "Q2807", to: "Q5836", leg: { best: { mode: "car", min: 64, confidence: "estimate" }, alternatives: [] } },
    back: { start: end, end: home, mode: "car", min: 64, allow: 0, latest: 1256, room: 652 }, intercityBack: { from: "Q5836", to: "Q2807", leg: { best: { mode: "car", min: 64, confidence: "estimate" }, alternatives: [] } } };
  const docOf = (day) => sheetDoc({ plan: { ...PLAN_T, itinerary: { ...PLAN_T.itinerary, days: [day] } }, getPlace: getPlaceT, cityName: nameOf, cityOf });
  const hm = (t) => (t >= 1440 ? "다음 날 " : "") + String(Math.floor((t % 1440) / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0"); // 자정을 넘는 끝은 "다음 날 00:04"(D-109)
  // 돌아온 지 30분 뒤의 저녁: 돌아오는 이동 → 쉬는 시간 → 저녁
  const doc = docOf({ ...trip, backDinner: { start: home + 30, end: home + 120 } }), rows = doc.days[0].rows, n = rows.length;
  assert.deepEqual(rows.slice(n - 3).map((r) => r.type), ["move", "gap", "meal"]); assert.equal(rows[n - 3].text, "톨레도 → 마드리드");
  assert.equal(rows[n - 2].text, "쉬는 시간 30분 · 저녁 전");
  assert.deepEqual(rows[n - 1], { type: "meal", time: `${hm(home + 30)}–${hm(home + 120)}`, text: "저녁", note: "마드리드에 돌아와서 · 장소는 정하지 않음" });
  assert.equal(rows.filter((r) => r.type === "meal" && r.note.includes("돌아와서")).length, 1); // 타임라인 구간에서 한 번 더 적지 않는다
  assert.ok(sheetText(doc).split("\n").some((l) => l.includes("저녁") && l.includes("마드리드에 돌아와서")));
  // 돌아오자마자 먹는 날은 쉬는 시간 줄이 없다(15분 미만)
  assert.deepEqual(docOf({ ...trip, backDinner: { start: home + 10, end: home + 100 } }).days[0].rows.slice(-2).map((r) => r.type), ["move", "meal"]);
  // 둔 장소가 없는 당일치기 날에도 적는다. 돌아와서 먹는 저녁이 없는 날(D-162 전에 만든 일정)은 돌아오는 이동이 마지막 줄이다
  assert.deepEqual(docOf({ ...trip, items: [], back: { ...trip.back, start: 604, end: 668 }, backDinner: { start: 1200, end: 1290 } }).days[0].rows.map((r) => r.type), ["move", "move", "gap", "meal"]);
  assert.equal(docOf(trip).days[0].rows.slice(-1)[0].type, "move");
});

// --- 들렀다 가는 날(D-163, T-163) ---
test("일정표의 들렀다 가는 날(D-163): 머리에 다음 숙박지를 적고, 끝에 다음 숙박지로 가는 이동과 닿아서 먹는 저녁 줄을 둔다", () => {
  const d0 = PLAN_T.itinerary.days[0], names = { Q2807: "마드리드", Q5836: "톨레도", Q8717: "세비야" }, nameOf = (id) => names[id] || id;
  const end = d0.items[d0.items.length - 1].end, home = end + 64;
  const thru = { ...d0, cityId: "Q5836", onward: "Q8717", move: { start: 540, end: 604, mode: "car", min: 64, allow: 0 }, intercity: { from: "Q2807", to: "Q5836", leg: { best: { mode: "car", min: 64, confidence: "estimate" }, alternatives: [] } },
    back: { start: end, end: home, mode: "car", min: 64, allow: 0, latest: 1256, room: 652 }, intercityBack: { from: "Q5836", to: "Q8717", leg: { best: { mode: "car", min: 64, confidence: "estimate" }, alternatives: [] } }, backDinner: { start: home + 30, end: home + 120 } };
  const doc = sheetDoc({ plan: { ...PLAN_T, itinerary: { ...PLAN_T.itinerary, days: [thru] } }, getPlace: getPlaceT, cityName: nameOf, cityOf });
  const day = doc.days[0], rows = day.rows, n = rows.length, moves = rows.filter((r) => r.type === "move");
  assert.ok(day.head.endsWith("톨레도(세비야로 가는 길에 들름)"), day.head);
  assert.deepEqual(moves.map((r) => r.text), ["마드리드 → 톨레도", "톨레도 → 세비야"]);
  assert.deepEqual(rows.slice(n - 3).map((r) => r.type), ["move", "gap", "meal"]);
  assert.equal(rows[n - 1].note, "세비야에 도착해서 · 장소는 정하지 않음");
  assert.ok(sheetText(doc).split("\n").some((l) => l.includes("저녁") && l.includes("세비야에 도착해서")));
});

test("ui2 menu: 일정표는 떠나기 전에 들르는 곳이 있는 날의 이동 줄을 그 장소들 뒤에 적는다(D-165)", () => {
  // 고정 입력의 2일째(마드리드 → 톨레도)를 떠나기 전에 한 곳을 들르고 11:30에 떠나는 날로 바꾼다
  const d1 = PLAN_T.itinerary.days[1];
  const pre = { kind: "place", id: "Q171517", start: 552, end: 642, dwell: 90, travel: { mode: "walk", min: 12, m: 900, confidence: "computed" }, flag: null };
  const post = { ...d1.items[0], start: 800, end: 890 };
  const day = { ...d1, move: { start: 690, end: 780, mode: "train", min: 30, allow: 60, set: true, lead: 1, origin: { lat: 40.417, lon: -3.704, name: "솔" } }, items: [pre, post], summary: { places: 2, travelMin: 32, start: 540, end: 890 } };
  const doc = sheetDoc({ plan: { ...PLAN_T, itinerary: { ...PLAN_T.itinerary, days: [PLAN_T.itinerary.days[0], day] } }, getPlace: getPlaceT, cityName: cityKo, cityOf, sources: [] });
  const rows = doc.days[1].rows;
  assert.deepEqual(rows.map((r) => r.type), ["start", "leg", "place", "gap", "move", "start", "leg", "place"]);
  assert.equal(rows[0].text, "솔에서 출발"); assert.equal(rows[3].text, "떠나기 전 빈 시간 48분");
  assert.equal(rows[4].time, "11:30–13:00"); assert.ok(rows[4].note.endsWith("떠나는 시각 직접 정함")); assert.equal(rows[5].text, "톨레도에서 출발");
  assert.deepEqual(rows.filter((r) => r.type === "place").map((r) => r.no), [1, 2]);
  // 떠나기 전 구간이 없으면 전처럼 이동 줄이 맨 앞이고, 덧붙는 글이 없다
  const plain = sheetDoc({ plan: PLAN_T, getPlace: getPlaceT, cityName: cityKo, cityOf, sources: [] }).days[1].rows;
  assert.equal(plain[0].type, "move"); assert.equal(plain[0].note.includes("직접 정함"), false);
});
