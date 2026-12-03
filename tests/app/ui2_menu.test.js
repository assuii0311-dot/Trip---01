// 2판 메뉴 시트의 순수 함수(T-078 8단계): 묶음 구성, 역할별 보임 여부, 저장 상태, 공유 링크, 출처 표기, 구글맵 파일, 하루 경유지 링크, 제안 목록, 서브 계정 검사,
// 여행 저장소 단추 조건, 동작 결과 문구, 개발용 문구가 화면 글에 없는지
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { GROUP_INFO, menuGroups, roleText, menuAccess, proposalNote, syncStatus, shareUrl, dataDate, stampText, sourceRows, v1CityName, exportView, limitText, MYMAPS_NOTE, dayLinkRows, proposalRows, noteRows, subError, repoButtons, versionView, rateText, resultText, APP_NAME, ROLE_HELP, DEV_TEXT } from "../../app/src/ui2/menumodel.js";
import { toKML, toCSV } from "../../app/src/engines/export.js";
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

test("메뉴: 구글맵 파일(KML·CSV)은 1판과 같은 내용, 범위와 한도", () => {
  const cityName = v1CityName(CITIES);
  assert.equal(cityName("Q2807"), "마드리드"); assert.equal(cityName("Q5836"), "Toledo"); assert.equal(cityName("Q9"), "Q9"); // 1판: ko → en → es
  const ex = exportView({ plan: PLAN, getPlace, cityName, scope: "itinerary" });
  assert.equal(ex.dayCount, 4); assert.equal(ex.selCount, 4);
  // 1판 S7과 같은 설명 칸(범주 / 도시 / 날짜)과 이름
  const v1desc = { Q160112: "museum / 마드리드 / 2027-05-01", Q427163: "square / 마드리드 / 2027-05-01", Q171517: "heritage / 마드리드 / 2027-05-01", Q5836x: "religious / Toledo / 2027-05-02" };
  const places = ["Q160112", "Q427163", "Q171517", "Q5836x"].map(getPlace);
  assert.equal(ex.kml, toKML(places, { name: "Trip01 2027-05-01", descOf: (p) => v1desc[p.id] }));
  assert.equal(ex.csv(), toCSV(places, { descOf: (p) => v1desc[p.id] }));
  assert.deepEqual({ rows: ex.lim.rows, rowsOk: ex.lim.rowsOk, kmlOk: ex.lim.kmlOk }, { rows: 4, rowsOk: true, kmlOk: true });
  // 고른 장소 전체: 일정에 없는 장소도 들고, 날짜가 있는 장소는 날짜가 붙는다(1판과 같다)
  const plan2 = { ...PLAN, selection: [...PLAN.selection, "Q999"], itinerary: { days: [PLAN.itinerary.days[0]] } };
  const sel = exportView({ plan: plan2, getPlace, cityName, scope: "selection" });
  assert.equal(sel.places.length, 4); assert.match(sel.csv(), /Catedral de Toledo|톨레도 대성당/);
  assert.match(sel.csv(), /religious \/ Toledo\n|religious \/ Toledo,/);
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
  for (const f of ["menu.js", "menumodel.js"]) {
    const src = strip(readFileSync(new URL(`../../app/src/ui2/${f}`, import.meta.url), "utf8")).replace(/const DEV_TEXT = .*$/m, "");
    assert.doesNotMatch(src, DEV_TEXT, f);
    assert.doesNotMatch(src, /counts\.|1등급|tier1\.length/, f);
  }
});
