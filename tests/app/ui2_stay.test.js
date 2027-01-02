// 2판 숙박 모드의 순수 함수(T-078 6단계): 숙박 합계와 기간 일치, 박 수 띠, 숙박 구역, 도시 줄의 구역 글, 일정을 만든 뒤 날짜별 여행지 바뀜, 전체 일정 대안 표기, 대안 경로의 줄
import { test } from "node:test";
import assert from "node:assert/strict";
import { NIGHTS_MIN, NIGHTS_MAX, BALANCE_KO, ALT_ESTIMATE_NOTE, stayWhy, stayTotals, nightBand, stayZone, zoneLine, itineraryDaysDrift, itineraryZoneDrift, itineraryBasis, itinerarySetupDrift, BASIS_MEALS, driftSubject, driftState, altView, altRows, staySubline, zoneChoices, zonePatch, zoneReason, zoneNone, zoneHint, nightsStop, altApply, nightsChangeText, paceView, PACE_MIN_AVG_NIGHTS, PACE_MIN_MOVES, LONG_MOVE_MIN } from "../../app/src/ui2/staymodel.js";
import { lodgingCheck, setLodging, emptyPlan } from "../../app/src/state/plan.js";
import { tripAlternatives, daysToNights, lodgingZones } from "../../app/src/engines/e2.js";
import { cityRows } from "../../app/src/ui2/model.js";
import { mealSlots } from "../../app/src/engines/e4.js";
import { MEALS } from "../../app/src/ui2/tripmodel.js";

// 고정 입력: data/cities.json.gz(2026-11-25 기준)의 마드리드 구역 가운데 숙박 수 상위 6곳(id, 이름, 좌표, 종류, 숙박 수)
const MADRID = { id: "Q2807", lat: 40.416775, lon: -3.70379, n: { ko: "마드리드", local: "Madrid" }, districts: [
  { id: "n7188805010", n: "Sol", lat: 40.417256, lon: -3.704452, kind: "quarter", lodging: 111 },
  { id: "n1862937674", n: "Barrio de las Letras", lat: 40.415269, lon: -3.700892, kind: "neighbourhood", lodging: 92 },
  { id: "n1862926475", n: "Chueca", lat: 40.422742, lon: -3.699327, kind: "neighbourhood", lodging: 83 },
  { id: "n7188805009", n: "Universidad", lat: 40.425426, lon: -3.706023, kind: "quarter", lodging: 67 },
  { id: "n7188805011", n: "Cortes", lat: 40.414779, lon: -3.697584, kind: "quarter", lodging: 53 },
  { id: "n1862923374", n: "Barrio de los Austrias", lat: 40.415344, lon: -3.708234, kind: "neighbourhood", lodging: 42 },
] };
// 고른 장소(data/places_tier1.json.gz의 좌표): 프라도 미술관, 푸에르타 델 솔, 마드리드 왕궁. 먼 곳: 에스타디오 산티아고 베르나베우
const PRADO = { id: "Q160112", lat: 40.413889, lon: -3.692222 }, SOL = { id: "Q427163", lat: 40.41694, lon: -3.70361 }, PALACIO = { id: "Q171517", lat: 40.41674, lon: -3.713622 };
const BERNA = { id: "Q164027", lat: 40.453, lon: -3.688265 };
const ORDER = ["Q2807", "Q5836", "Q5818", "Q8717", "Q8810"]; // 마드리드, 톨레도, 코르도바, 세비야, 그라나다

test("숙박 모드: 상수(1판 숙박 일수 입력의 범위, 추천 기준 이름, 설명 한 줄)", () => {
  assert.equal(NIGHTS_MIN, 0); assert.equal(NIGHTS_MAX, 30);
  assert.deepEqual(BALANCE_KO, { landmark: "대표 명소 중심", balance: "균형", other: "취향 중심" });
  assert.equal(stayWhy(480), "정하지 않은 박 수는 알려진 곳 수에 비례한 제안이고, 고른 곳을 보는 데 날이 더 필요한 곳은 늘립니다(하루 활동 8시간 기준).");
  assert.doesNotMatch(stayWhy(480), /E2|절|D-0/); // 개발용 문구 없음
  // 첫·마지막 여행지의 최소 일수로 제안이 달라진 여행에는 까닭을 한 문장 더한다(D-151)
  assert.equal(stayWhy(480, true), "정하지 않은 박 수는 알려진 곳 수에 비례한 제안이고, 고른 곳을 보는 데 날이 더 필요한 곳은 늘립니다(하루 활동 8시간 기준). 입국한 날이나 출국하는 날 하루만으로는 볼 시간이 없는 첫·마지막 여행지에는 하루를 더 두었습니다.");
  assert.equal(stayWhy(480, false), stayWhy(480));
  assert.equal(stayWhy(), "정하지 않은 박 수는 알려진 곳 수에 비례한 제안이고, 고른 곳을 보는 데 날이 더 필요한 곳은 늘립니다."); assert.doesNotMatch(stayWhy(480), /곳씩/); // 강도는 곳 수가 아니라 시간이다(D-141)
  assert.match(ALT_ESTIMATE_NOTE, /^추정이 붙은 시간은/);
});

test("숙박 모드: 숙박 합계와 기간 일치(1판 lodgingCheck의 2판 판)", () => {
  const nights = { Q2807: 3, Q5836: 2, Q5818: 2, Q8717: 2, Q8810: 0 };
  assert.deepEqual(stayTotals(ORDER, (id) => nights[id], 10), { nights: 9, need: 9, ok: true });
  assert.deepEqual(stayTotals(ORDER, (id) => (id === "Q2807" ? 4 : nights[id]), 10), { nights: 10, need: 9, ok: false });
  assert.deepEqual(stayTotals(ORDER, (id) => (id === "Q2807" ? 2 : nights[id]), 10), { nights: 8, need: 9, ok: false });
  assert.deepEqual(stayTotals([], () => 1, 1), { nights: 0, need: 0, ok: true }); // 당일 여행
  assert.deepEqual(stayTotals(["a"], () => "x", 0), { nights: 0, need: 0, ok: true }); // 읽을 수 없는 값은 0
  // 모든 여행지의 박 수를 정했으면 1판 lodgingCheck와 같다
  let p = { ...emptyPlan(), trip: { ...emptyPlan().trip, start: "2027-05-01", end: "2027-05-10", cities: ORDER } };
  for (const id of ORDER) p = setLodging(p, id, { nights: nights[id] });
  const c1 = lodgingCheck(p), c2 = stayTotals(ORDER, (id) => p.lodging[id].nights, 10);
  assert.deepEqual([c2.nights, c2.need, c2.ok], [c1.nights, c1.total, c1.ok]);
  // 1판은 정하지 않은 여행지를 0으로 더했다(2판은 화면의 제안 값을 더한다)
  const q = setLodging({ ...p, lodging: {} }, "Q2807", { nights: 4 });
  assert.deepEqual(lodgingCheck(q), { nights: 4, total: 9, ok: false });
});

test("숙박 모드: 박 수 띠(한 칸이 하룻밤, 도시별 묶음, 넘친 칸, 빈 칸)", () => {
  const n = { a: 3, b: 0, c: 2 };
  assert.deepEqual(nightBand(["a", "b", "c"], (id) => n[id], 5), [
    { cityId: "a", cells: [{ key: "a:0", over: false }, { key: "a:1", over: false }, { key: "a:2", over: false }] },
    { cityId: "c", cells: [{ key: "c:0", over: false }, { key: "c:1", over: false }] },
  ]); // 박 수 0인 도시는 칸이 없다
  // 기간보다 많으면 넘친 칸(뒤에서부터)
  const over = nightBand(["a", "c"], (id) => n[id], 4);
  assert.deepEqual(over.flatMap((g) => g.cells.map((x) => x.over)), [false, false, false, false, true]);
  // 모자라면 끝에 빈 칸 묶음
  const short = nightBand(["a"], (id) => n[id], 5);
  assert.equal(short.length, 2); assert.equal(short[1].cityId, null);
  assert.deepEqual(short[1].cells, [{ key: "empty:3", empty: true }, { key: "empty:4", empty: true }]);
  // 박 수를 늘려도 앞에 있던 칸의 key는 그대로다(새 칸만 자란다)
  const before = nightBand(["a", "c"], (id) => n[id], 5).flatMap((g) => g.cells.map((x) => x.key));
  const after = nightBand(["a", "c"], (id) => (id === "a" ? 4 : n[id]), 5).flatMap((g) => g.cells.map((x) => x.key));
  assert.deepEqual(after.filter((k) => !before.includes(k)), ["a:3"]);
  assert.deepEqual(nightBand([], () => 1, 0), []);
});

test("숙박 모드: 숙박 구역(1판 S4의 추천 1위, 골라 둔 구역, 구역이 없을 때)", () => {
  // 고른 장소 셋의 가운데(중앙값)에서 1.5km 안, 숙박 수 순 1위 = Sol(시안 B2의 마드리드 추천 숙박 구역)
  assert.deepEqual(stayZone(MADRID, [PRADO, SOL, PALACIO]), { zone: { id: "n7188805010", name: "Sol", lat: 40.417256, lon: -3.704452 }, chosen: false, why: null });
  // 고른 장소가 없으면 도시 중심에서
  assert.equal(stayZone(MADRID, []).zone.name, "Sol");
  // 1판 S4에서 구역을 골라 두었으면 그 구역(일정 생성의 출발점이다)
  const l = { zone: "n1862926475", zoneName: "Chueca", zoneLat: 40.422742, zoneLon: -3.699327, nights: 3 };
  assert.deepEqual(stayZone(MADRID, [PRADO], l), { zone: { id: "n1862926475", name: "Chueca", lat: 40.422742, lon: -3.699327 }, chosen: true, why: null });
  assert.equal(stayZone(MADRID, [PRADO], { zone: "n7188805011" }).zone.name, "Cortes"); // 좌표·이름을 적지 않았으면 구역 자료에서
  // 고른 곳 가까이(1.5km)에 구역이 없으면 "far", 구역 자료가 없으면 "data"
  assert.deepEqual(stayZone(MADRID, [BERNA]), { zone: null, chosen: false, why: "far" });
  assert.deepEqual(stayZone({ id: "x", lat: 40, lon: -3, districts: [] }, [PRADO]), { zone: null, chosen: false, why: "data" });
  assert.deepEqual(stayZone(null, []), { zone: null, chosen: false, why: "data" });
  // 좌표가 없는 고른 장소는 가운데 계산에서 뺀다
  assert.equal(stayZone(MADRID, [PRADO, SOL, PALACIO, { id: "x" }]).zone.name, "Sol");
});

test("숙박 모드: 숙박 구역 고르기(T-078 8단계: 1판 S4의 추천 구역 칩과 같은 목록·차례, 고르면 1판과 같은 값을 적는다)", () => {
  const c = zoneChoices(MADRID, [PRADO, SOL, PALACIO]);
  // 1판 S4: lodgingZones(도시, 그 여행지에서 고른 장소)의 최대 3곳, 숙박 수 순
  assert.deepEqual(c.zones.map((z) => z.id), lodgingZones(MADRID, [PRADO, SOL, PALACIO]).zones.map((z) => z.id));
  assert.deepEqual(c.zones.map((z) => [z.name, z.lodging, z.dist, z.chosen]), [["Sol", 111, 92, false], ["Barrio de las Letras", 92, 282, false], ["Chueca", 83, 760, false]]);
  assert.equal(c.focus, "picks"); assert.equal(c.why, null); assert.equal(c.chosenId, null);
  assert.equal(zoneChoices(MADRID, []).focus, "center"); // 고른 장소가 없으면 도시 중심에서
  // 고르면 1판 칩의 onSetLodging과 같은 값: {zone, zoneName, zoneLat, zoneLon}(구역 자료의 이름·좌표)
  const v1patch = (zz) => ({ zone: zz.id, zoneName: zz.name, zoneLat: MADRID.districts.find((d) => d.id === zz.id).lat, zoneLon: MADRID.districts.find((d) => d.id === zz.id).lon });
  for (const zz of lodgingZones(MADRID, [PRADO, SOL, PALACIO]).zones) assert.deepEqual(zonePatch(MADRID, zz.id), v1patch(zz));
  assert.equal(zonePatch(MADRID, "nope"), null); assert.equal(zonePatch(null, "n7188805010"), null);
  // 적은 뒤의 계획: 박 수는 그대로 두고 구역만 바뀐다(일정 생성은 zoneLat이 있으면 그 구역에서 하루를 시작한다)
  let p = setLodging(emptyPlan(), "Q2807", { nights: 3 });
  p = setLodging(p, "Q2807", zonePatch(MADRID, "n1862937674"));
  assert.deepEqual(p.lodging.Q2807, { nights: 3, zone: "n1862937674", zoneName: "Barrio de las Letras", zoneLat: 40.415269, zoneLon: -3.700892 });
  const after = zoneChoices(MADRID, [PRADO, SOL, PALACIO], p.lodging.Q2807);
  assert.deepEqual(after.zones.map((z) => z.chosen), [false, true, false]); assert.equal(after.chosenId, "n1862937674");
  // 골라 둔 구역이 고른 장소가 바뀌어 지금 목록 밖이면 끝에 붙인다
  const out = zoneChoices(MADRID, [PRADO], { zone: "n1862923374", zoneName: "Barrio de los Austrias", zoneLat: 40.415344, zoneLon: -3.708234 });
  assert.equal(out.zones.length, 4); assert.deepEqual(out.zones[3], { id: "n1862923374", name: "Barrio de los Austrias", lat: 40.415344, lon: -3.708234, lodging: 42, dist: null, chosen: true, extra: true });
  // 구역이 없을 때의 이유(1판 S4: "구역 데이터 없음. 도시 중심 반경 1km")
  assert.deepEqual(zoneChoices(MADRID, [BERNA]).zones, []); assert.equal(zoneChoices(MADRID, [BERNA]).why, "far");
  assert.equal(zoneChoices({ id: "x", lat: 40, lon: -3, districts: [] }, [PRADO]).why, "data");
  assert.equal(zoneNone("data"), "구역 데이터 없음. 도시 중심 반경 1km");
  assert.equal(zoneNone("far"), "고른 곳 1.5km 안에 구역 데이터 없음. 도시 중심 반경 1km");
  // 근거 한 줄(1판 칩의 "숙박 N곳 · 추천 장소 중심에서 Xm")
  assert.deepEqual(c.zones.map((z) => zoneReason(z, c.focus)), ["숙소 111곳 · 고른 곳 가운데에서 92m", "숙소 92곳 · 고른 곳 가운데에서 282m", "숙소 83곳 · 고른 곳 가운데에서 760m"]);
  assert.equal(zoneReason({ lodging: 5, dist: 1234 }, "center"), "숙소 5곳 · 도시 중심에서 1.2km");
  assert.equal(zoneReason(out.zones[3]), "고른 장소가 바뀌어 지금은 추천 밖");
  assert.match(zoneHint(false), /고르지 않으면 도시 중심에서 시작합니다/); assert.match(zoneHint(true, true), /다시 만들 때 반영/);
});

test("숙박 모드: 도시 줄의 구역 글", () => {
  const z = stayZone(MADRID, [PRADO, SOL, PALACIO]);
  assert.deepEqual(zoneLine(3, z), { label: "추천 구역", name: "Sol", pin: true, map: false });
  assert.deepEqual(zoneLine(0, z), { label: "숙박 없음", name: null, pin: false });
  assert.deepEqual(zoneLine(2, { zone: { id: "z", name: "Chueca" }, chosen: true }), { label: "고른 구역", name: "Chueca", pin: true, map: false });
  assert.deepEqual(zoneLine(2, { zone: { id: "z", name: null }, chosen: false }), { label: "추천 구역", name: null, pin: true, map: true }); // 이름 없는 구역은 지도에서 보기
  assert.deepEqual(zoneLine(1, { zone: null, why: "far" }), { label: "가까운 추천 구역 없음", name: null, pin: false });
  assert.deepEqual(zoneLine(1, { zone: null, why: "data" }), { label: "추천 구역 자료 없음", name: null, pin: false });
});

test("숙박 모드: 일정을 만든 뒤 날짜별 여행지(박 수·순서·기간)가 바뀌었는가(문서 03 4.1의 점)", () => {
  const days = [["2027-05-01", "Q2807"], ["2027-05-02", "Q2807"], ["2027-05-03", "Q5836"], ["2027-05-04", "Q8717"]].map(([date, cityId]) => ({ date, cityId }));
  const it = { days: days.map((d) => ({ ...d, items: [] })), overflow: [] };
  assert.equal(itineraryDaysDrift(null, days), false); // 일정이 없으면 점이 없다
  assert.equal(itineraryDaysDrift(it, days), false);
  // 마드리드 1박 늘림: 3일째가 톨레도에서 마드리드로
  assert.equal(itineraryDaysDrift(it, days.map((d, i) => (i === 2 ? { ...d, cityId: "Q2807" } : d))), true);
  // 순서 바꾸기
  assert.equal(itineraryDaysDrift(it, days.map((d, i) => (i === 2 ? { ...d, cityId: "Q8717" } : i === 3 ? { ...d, cityId: "Q5836" } : d))), true);
  // 기간이 바뀜(날 수, 날짜)
  assert.equal(itineraryDaysDrift(it, days.slice(0, 3)), true);
  assert.equal(itineraryDaysDrift(it, days.map((d) => ({ ...d, date: d.date.replace("05-0", "06-0") }))), true);
  // 박 수를 바꿨다가 되돌리면 점이 없다(날짜 배분이 같다)
  assert.equal(itineraryDaysDrift(it, days.map((d) => ({ ...d }))), false);
  assert.equal(itineraryDaysDrift({}, days), false);
});

test("숙박 모드: 숙박 구역만 바꿨을 때도 점을 찍는다(D-078 E11, 구역은 그 도시 날들의 출발점)", () => {
  // 고정 입력: 마드리드 중심(cities.json.gz)과 추천 구역 Sol·Chueca(위 MADRID.districts)의 좌표. 일정 생성은 고른 구역에서 하루를 시작한다(controller.buildDays origin)
  const center = { lat: MADRID.lat, lon: MADRID.lon, name: "마드리드" };
  const sol = MADRID.districts[0], chueca = MADRID.districts[2];
  const at = (z) => ({ lat: z.lat, lon: z.lon, name: z.n });
  const days = [["2027-05-01", "Q2807", center], ["2027-05-02", "Q2807", center], ["2027-05-03", "Q5836", { lat: 39.8567, lon: -4.0244, name: "톨레도" }]].map(([date, cityId, origin]) => ({ date, cityId, origin }));
  const it = { days: days.map((d) => ({ ...d, items: [] })), overflow: [] };
  assert.equal(itineraryZoneDrift(it, days), false);
  assert.equal(itineraryZoneDrift(null, days), false);
  // 마드리드 구역을 Sol로 고름: 마드리드 날의 출발점이 바뀐다(날짜별 여행지는 그대로)
  const solDays = days.map((d) => (d.cityId === "Q2807" ? { ...d, origin: at(sol) } : d));
  assert.equal(itineraryDaysDrift(it, solDays), false);
  assert.equal(itineraryZoneDrift(it, solDays), true);
  // Sol로 만든 일정에서 Chueca로 바꿈 → 점, 다시 Sol로 되돌림 → 점 없음
  const itSol = { days: solDays.map((d) => ({ ...d, items: [] })) };
  assert.equal(itineraryZoneDrift(itSol, days.map((d) => (d.cityId === "Q2807" ? { ...d, origin: at(chueca) } : d))), true);
  assert.equal(itineraryZoneDrift(itSol, solDays.map((d) => ({ ...d, origin: { ...d.origin } }))), false);
  // 출발점이 없는 예전 일정, 좌표를 읽을 수 없는 날은 견주지 않는다. 여행지가 바뀐 날은 itineraryDaysDrift가 본다
  assert.equal(itineraryZoneDrift({ days: days.map((d) => ({ date: d.date, cityId: d.cityId, items: [] })) }, solDays), false);
  assert.equal(itineraryZoneDrift(it, days.map((d) => ({ ...d, origin: { lat: undefined, lon: undefined } }))), false);
  assert.equal(itineraryZoneDrift(it, days.map((d, i) => (i === 0 ? { ...d, cityId: "Q8717", origin: at(sol) } : d))), false);
});

test("일정을 만든 뒤 바뀐 것의 묶음과 문구(문서 03 4.1의 점, DriftLine)", () => {
  assert.deepEqual(driftState({ drift: { missing: [], removed: [] }, dayDrift: false, zoneDrift: false }), { picks: false, days: false, zone: false, move: false, edge: false, hours: false, meals: false, any: false, subject: "" });
  // 이동 방식을 바꿨을 때(D-132)
  assert.deepEqual(driftState({ drift: { missing: [], removed: [] }, moveDrift: true }), { picks: false, days: false, zone: false, move: true, edge: false, hours: false, meals: false, any: true, subject: "이동 방식이" });
  assert.equal(driftSubject({ picks: true, move: true }), "고른 장소와 이동 방식이"); assert.equal(driftSubject({ picks: true, days: true, zone: true, move: true }), "고른 장소, 날짜별 여행지(박 수·순서), 숙박 구역과 이동 방식이"); assert.equal(driftSubject({ zone: true, move: true }), "숙박 구역과 이동 방식이");
  assert.equal(driftState({ drift: { missing: ["a"], removed: [] } }).subject, "고른 장소가");
  assert.equal(driftState({ drift: { missing: [], removed: [] }, zoneDrift: true }).subject, "숙박 구역이");
  assert.equal(driftState({ drift: { missing: [], removed: [] }, zoneDrift: true }).any, true);
  assert.equal(driftSubject({ picks: true, days: true }), "고른 장소와 날짜별 여행지(박 수·순서)가"); // 6단계 문구와 같다
  assert.equal(driftSubject({ days: true, zone: true }), "날짜별 여행지(박 수·순서)와 숙박 구역이");
  assert.equal(driftSubject({ picks: true, days: true, zone: true }), "고른 장소, 날짜별 여행지(박 수·순서)와 숙박 구역이");
  assert.equal(driftState(null).any, false);
  // 여행 설정을 바꿨을 때(D-160)
  assert.deepEqual(driftState({ drift: { missing: [], removed: [] }, setupDrift: { edge: true, hours: false, meals: false } }), { picks: false, days: false, zone: false, move: false, edge: true, hours: false, meals: false, any: true, subject: "입국·출국(공항·시각)이" });
  assert.equal(driftSubject({ hours: true }), "하루 시작·마감 시각이"); assert.equal(driftSubject({ meals: true }), "식사가");
  assert.equal(driftSubject({ edge: true, hours: true }), "입국·출국(공항·시각)과 하루 시작·마감 시각이"); assert.equal(driftSubject({ hours: true, meals: true }), "하루 시작·마감 시각과 식사가");
  assert.equal(driftSubject({ picks: true, edge: true }), "고른 장소와 입국·출국(공항·시각)이"); assert.equal(driftSubject({ move: true, edge: true, meals: true }), "이동 방식, 입국·출국(공항·시각)과 식사가");
  assert.equal(driftSubject({ picks: true, days: true, zone: true, move: true, edge: true, hours: true, meals: true }), "고른 장소, 날짜별 여행지(박 수·순서), 숙박 구역, 이동 방식, 입국·출국(공항·시각), 하루 시작·마감 시각과 식사가");
  assert.equal(driftSubject(null), ""); assert.equal(driftSubject(), "");
});

test("일정을 만들 때 쓴 여행 설정을 적어 두고, 뒤에 바뀌면 알린다(D-160)", () => {
  const trip = { timeIn: "18:00", airportIn: "Q166276", timeOut: "", airportOut: "Q56973", dayStart: "09:00", dayEnd: "22:00", meals: ["normal", "drink"] };
  // 적어 두는 값: 빈 값은 ""로, 하루 시간이 없으면 생성이 쓰는 기본값으로, 식사는 일정이 읽는 값만
  assert.deepEqual(itineraryBasis(trip), { timeIn: "18:00", airportIn: "Q166276", timeOut: "", airportOut: "Q56973", dayStart: "09:00", dayEnd: "22:00", meals: [] });
  assert.deepEqual(itineraryBasis({}), { timeIn: "", airportIn: "", timeOut: "", airportOut: "", dayStart: "09:00", dayEnd: "22:00", meals: [] });
  assert.deepEqual(itineraryBasis({ meals: ["snack", "normal", "light"], dayStart: "", dayEnd: "20:30" }).meals, ["light", "snack"]); assert.equal(itineraryBasis({ dayStart: "", dayEnd: "20:30" }).dayEnd, "20:30");
  assert.deepEqual(itineraryBasis(null), itineraryBasis({}));
  // 일정이 읽는 식사 값은 엔진(e4.mealSlots)이 실제로 다르게 다루는 값과 같아야 한다: 하나라도 어긋나면 알림이 빠지거나 잘못 뜬다
  for (const [k] of MEALS) assert.equal(JSON.stringify(mealSlots([k])) !== JSON.stringify(mealSlots([])), BASIS_MEALS.includes(k), k);
  const none = { edge: false, hours: false, meals: false };
  const it = { days: [{ date: "2027-04-30", cityId: "Q2807", items: [] }, { date: "2027-05-01", cityId: "Q1492", items: [] }], basis: itineraryBasis(trip) };
  assert.deepEqual(itinerarySetupDrift(null, trip, []), none); assert.deepEqual(itinerarySetupDrift({}, trip, []), none);
  assert.deepEqual(itinerarySetupDrift(it, trip, []), none);
  // 일정에 쓰이지 않는 값(식사의 "보통"·"반주", 강도, 예산)은 바꿔도 알리지 않는다
  assert.deepEqual(itinerarySetupDrift(it, { ...trip, meals: ["drink"], pace: "tight", budget: "high" }, []), none);
  // 입국·출국: 시각을 넣거나 바꾸거나 지웠을 때, 공항을 바꾸거나 지웠을 때
  assert.deepEqual(itinerarySetupDrift(it, { ...trip, timeOut: "15:30" }, []), { ...none, edge: true });
  assert.deepEqual(itinerarySetupDrift(it, { ...trip, timeIn: "19:10" }, []), { ...none, edge: true });
  assert.deepEqual(itinerarySetupDrift(it, { ...trip, timeIn: "" }, []), { ...none, edge: true });
  assert.deepEqual(itinerarySetupDrift(it, { ...trip, airportIn: "Q56973" }, []), { ...none, edge: true });
  assert.deepEqual(itinerarySetupDrift(it, { ...trip, airportOut: null }, []), { ...none, edge: true });
  // 하루 시작·마감 시각과 식사
  assert.deepEqual(itinerarySetupDrift(it, { ...trip, dayEnd: "21:00" }, []), { ...none, hours: true });
  assert.deepEqual(itinerarySetupDrift(it, { ...trip, dayStart: "10:00", meals: ["light"] }, []), { ...none, hours: true, meals: true });
  assert.deepEqual(itinerarySetupDrift(it, { ...trip, meals: ["normal", "snack"] }, []), { ...none, meals: true });
  assert.deepEqual(itinerarySetupDrift(it, { ...trip, dayStart: "" }, []), none); // 지운 값은 기본값 09:00으로 읽는다
  // 되돌리면 알림이 사라진다
  assert.deepEqual(itinerarySetupDrift(it, { ...trip }, []), none);

  // basis가 없는 일정(전에 만든 일정): 일정의 날에 붙은 입국·출국 값과 지금의 날짜 배분이 만든 값의 시각·공항을 견준다
  const arr = { at: 1080, proc: 60, travel: 40, end: 1180, iata: "MAD", name: "마드리드 바라하스", mode: "road", via: null };
  const dep = { leave: 746, travel: 34, at: 780, flight: 930, iata: "BCN", name: "바르셀로나 엘프라트", mode: "road", via: null };
  const old = (a, d) => ({ days: [{ date: "2027-04-30", cityId: "Q2807", items: [], ...(a ? { arrival: a } : {}) }, { date: "2027-05-01", cityId: "Q1492", items: [], ...(d ? { departure: d } : {}) }] });
  const now = (a, d) => [{ date: "2027-04-30", cityId: "Q2807", ...(a ? { arrival: a } : {}) }, { date: "2027-05-01", cityId: "Q1492", ...(d ? { departure: d } : {}) }];
  assert.deepEqual(itinerarySetupDrift(old(arr, dep), trip, now(arr, dep)), none);
  assert.deepEqual(itinerarySetupDrift(old(arr, dep), trip, now({ ...arr, travel: 55, end: 1195, mode: "train", via: "Q2807" }, { ...dep, travel: 20, leave: 760 })), none); // 걸리는 시간과 수단은 견주지 않는다
  assert.deepEqual(itinerarySetupDrift(old(arr, null), trip, now(arr, dep)), { ...none, edge: true }); // 일정을 만든 뒤 출국 시각을 넣었다
  assert.deepEqual(itinerarySetupDrift(old(arr, dep), trip, now(arr, null)), { ...none, edge: true }); // 출국 시각을 지웠다
  assert.deepEqual(itinerarySetupDrift(old(arr, dep), trip, now(arr, { ...dep, flight: 1020, at: 870, leave: 836 })), { ...none, edge: true }); // 출국 시각을 바꿨다
  assert.deepEqual(itinerarySetupDrift(old(arr, dep), trip, now({ ...arr, iata: "BCN" }, dep)), { ...none, edge: true }); // 입국 공항을 바꿨다
  assert.deepEqual(itinerarySetupDrift(old({ ...arr, guess: true }, dep), trip, now(arr, dep)), { ...none, edge: true }); // 어림하던 공항을 골랐다
  assert.deepEqual(itinerarySetupDrift(old(arr, dep), trip, now({ ...arr, iata: "TOJ", guess: true }, dep)), none); // 지금 공항을 고르지 않았으면 공항은 견주지 않는다
  assert.deepEqual(itinerarySetupDrift(old(null, null), trip, now(null, null)), none);
  assert.deepEqual(itinerarySetupDrift(old(arr, dep), trip, []), none); // 날짜 배분이 없으면 견주지 않는다
  // 하루 시간과 식사는 basis가 없으면 알 수 없으므로 알리지 않는다
  assert.deepEqual(itinerarySetupDrift(old(arr, dep), { ...trip, dayEnd: "20:00", meals: ["light"] }, now(arr, dep)), none);
});

// 대안: 마드리드 → 세비야 → 그라나다, 6일. 구간 분은 고정값(마드리드→세비야 250분 기차 계산, 세비야→그라나다 180분 차 추정, 그 밖은 직선 비례)
const C = {
  Q2807: { id: "Q2807", lat: 40.416775, lon: -3.70379, dest: { rank: 2 } },
  Q8717: { id: "Q8717", lat: 37.3891, lon: -5.9845, dest: { rank: 6 } },
  Q8810: { id: "Q8810", lat: 37.17734, lon: -3.598557, dest: { rank: 7 } },
  Q5818: { id: "Q5818", lat: 37.8882, lon: -4.7794, dest: { rank: 15 } }, // 코르도바: 마드리드→세비야 길 가까이(들를 만한 곳)
};
const LEG = { "Q2807>Q8717": { mode: "train", min: 250 }, "Q8717>Q8810": { mode: "car", min: 180, estimate: true }, "Q2807>Q8810": { mode: "train", min: 200 }, "Q8810>Q8717": { mode: "car", min: 180, estimate: true } };
const NAME = { Q2807: "마드리드", Q8717: "세비야", Q8810: "그라나다", Q5818: "코르도바" };
const ALTS = tripAlternatives({ order: ["Q2807", "Q8717", "Q8810"], totalDays: 6, picked: { Q2807: 9 }, known: { Q2807: 30, Q8717: 10, Q8810: 10 }, tasteKnown: { Q2807: 5, Q8717: 9, Q8810: 2 }, tastes: ["museum"],
  leg: (a, b) => LEG[`${a}>${b}`] || null, dayCapacity: 4, destinations: Object.values(C), cityOf: (id) => C[id] });

test("숙박 모드: 전체 일정 대안의 화면 값(1판 trip_alts.js의 표기를 2판으로)", () => {
  assert.deepEqual(ALTS.map((a) => a.key), ["base", "move", "landmark", "taste"]);
  const v = altView(ALTS[0], (id) => NAME[id]);
  assert.equal(v.title, "기본안"); assert.equal(v.base, true); assert.equal(v.same, false);
  // 순서와 박 수(일수의 마지막 여행지는 떠나는 날이 있어 하루 적다, e2.daysToNights)
  assert.deepEqual(v.stops.map((s) => [s.name, s.days, s.nights, s.text]), ALTS[0].order.map((id) => [NAME[id], ALTS[0].days[id], daysToNights(ALTS[0].order, ALTS[0].days)[id], daysToNights(ALTS[0].order, ALTS[0].days)[id] ? `${daysToNights(ALTS[0].order, ALTS[0].days)[id]}박` : "당일"]));
  // 구간: 수단, 시간, 계산/추정
  assert.deepEqual(v.legs.map((l) => [l.fromName, l.toName, l.label, l.time, l.tag]), [["마드리드", "세비야", "기차", "4시간 10분", "계산"], ["세비야", "그라나다", "차량", "3시간", "추정"]]);
  assert.equal(v.total, "7시간 10분"); assert.equal(v.estimates, 1); assert.equal(v.balance, "균형");
  // 4시간이 넘는 구간과 들를 만한 곳(코르도바)
  assert.deepEqual(v.long.map((l) => [l.fromName, l.toName, l.time, l.stops.map((s) => s.name)]), [["마드리드", "세비야", "4시간 10분", ["코르도바"]]]);
  // 고른 장소가 일수보다 많은 여행지: 마드리드 9곳 고름, 하루 4곳 × 일수
  const ov = ALTS[0].overPicked.Q2807;
  assert.deepEqual(v.over, ov ? [{ id: "Q2807", name: "마드리드", n: ov, text: `마드리드 ${ov}곳 초과` }] : []); assert.equal(v.overTitle, "고른 장소가 일수보다 많은 여행지");
  // 넘침을 시간으로 잰 안(overDays, D-150): "N일 모자람"으로 적고 제목이 바뀐다. 곳 수 기준의 안은 전과 같은 글이다
  const od = altView({ ...ALTS[0], overDays: { Q2807: 2 }, overPicked: {} }, (id) => NAME[id]);
  assert.deepEqual(od.over, [{ id: "Q2807", name: "마드리드", n: 2, text: "마드리드 2일 모자람" }]); assert.equal(od.overTitle, "고른 장소를 다 보기에 날이 모자란 여행지(하루 활동 시간 기준)");
  const oc = altView({ ...ALTS[0], overPicked: { Q2807: 3 } }, (id) => NAME[id]);
  assert.deepEqual(oc.over, [{ id: "Q2807", name: "마드리드", n: 3, text: "마드리드 3곳 초과" }]); assert.equal(oc.overTitle, "고른 장소가 일수보다 많은 여행지");
  assert.deepEqual(altView({ ...ALTS[0], overDays: {}, overPicked: {} }, (id) => NAME[id]).over, []);
  // 이동 최소안: 마드리드 → 그라나다 → 세비야(200 + 180분)
  const m = altView(ALTS[1], (id) => NAME[id]);
  assert.deepEqual(m.stops.map((s) => s.name), ["마드리드", "그라나다", "세비야"]);
  assert.equal(m.total, "6시간 20분"); assert.equal(m.long.length, 0); assert.equal(m.base, false);
  assert.equal(altView(ALTS[3], (id) => NAME[id]).balance, "취향 중심");
  // 계산할 수 없는 구간(수단 없음)
  const odd = altView({ key: "x", title: "x", order: ["a", "b"], days: { a: 1, b: 1 }, nights: { a: 1, b: 0 }, legs: [{ from: "a", to: "b", mode: null, min: 0, estimate: true }], travelMin: 0, longLegs: [], overPicked: {}, balance: "zz" });
  assert.deepEqual(odd.legs.map((l) => [l.label, l.time, l.tag]), [["이동", "0분", "추정"]]);
  assert.equal(odd.balance, "zz");
});

test("숙박 모드: 대안의 경로를 지도에 그릴 줄(cityRows와 같은 모양)", () => {
  const a = { order: ["a", "b", "c"], days: { a: 3, b: 0, c: 2 }, nights: { a: 3, b: 0, c: 1 } };
  assert.deepEqual(altRows(a), [
    { cityId: "a", first: 1, last: 3, count: 3, nights: 3 },
    { cityId: "b", first: null, last: null, count: 0, nights: 0 },
    { cityId: "c", first: 4, last: 5, count: 2, nights: 1 },
  ]);
  // 지금 계획과 같은 박 수면 개요의 도시 줄과 같은 날 번호
  const days = [1, 2, 3].map(() => ({ cityId: "a" })).concat([4, 5].map(() => ({ cityId: "c" })));
  const rows = cityRows(["a", "c"], days, (id) => ({ a: 3, c: 1 })[id]);
  assert.deepEqual(altRows({ order: ["a", "c"], days: { a: 3, c: 2 }, nights: { a: 3, c: 1 } }), rows);
});

test("숙박 모드: 머리의 보조 줄", () => {
  assert.equal(staySubline("5월 1일(토) – 10일(월)", 10), "5월 1일(토) – 10일(월) · 9박 10일");
  assert.equal(staySubline("5월 1일(토)", 1), "5월 1일(토) · 당일");
  assert.equal(staySubline("", 0), "");
});

test("박 수 단추가 듣지 않는 이유: 당일(0박)에서는 줄이기, 30박에서는 늘리기가 멈춘다(T-116)", () => {
  assert.equal(nightsStop(0, -1), "당일(0박)이라 더 줄일 수 없습니다."); assert.equal(nightsStop(1, -1), ""); assert.equal(nightsStop(0, 1), "");
  assert.equal(nightsStop(NIGHTS_MAX, 1), "한 여행지는 30박까지 정할 수 있습니다."); assert.equal(nightsStop(NIGHTS_MAX - 1, 1), ""); assert.equal(nightsStop(NIGHTS_MAX, -1), "");
});

test("숙박 모드: 지금과 같은 대안은 적용할 것이 없고, 추천 기준만 다르면 그것만 바꾼다(T-119)", () => {
  const base = { key: "base", order: ["a", "b"], balance: "balance" }, sameMove = { key: "move", same: true, balance: "balance" }, sameLand = { key: "landmark", same: true, balance: "landmark" }, other = { key: "move", same: false, balance: "balance" };
  assert.equal(altApply(base), "none"); // 기본안은 지금의 순서와 박 수다
  assert.equal(altApply(sameMove), "none"); assert.equal(altApply(sameMove, "landmark"), "balance"); // 순서와 박 수가 같으면 추천 기준만 견준다
  assert.equal(altApply(sameLand), "balance"); assert.equal(altApply(sameLand, "landmark"), "none");
  assert.equal(altApply(other), "all"); assert.equal(altApply(other, "landmark"), "all");
  assert.equal(altApply(null), "none");
  // 화면 값: 기본안은 none, 나머지는 e2가 준 same과 지금의 추천 기준으로 정한다
  assert.equal(altView(ALTS[0], (id) => NAME[id]).apply, "none");
  for (const a of ALTS.slice(1)) assert.equal(altView(a, (id) => NAME[id], "balance").apply, a.same ? (a.balance === "balance" ? "none" : "balance") : "all");
});

test("숙박 모드: 박 수를 바꾸면 함께 달라진 여행지를 알린다(T-119)", () => {
  const name = (id) => NAME[id];
  // 마드리드를 줄이자 박 수를 정하지 않은 그라나다가 늘었다
  assert.equal(nightsChangeText("Q2807", { Q2807: 3, Q8717: 1, Q8810: 1 }, { Q2807: 2, Q8717: 1, Q8810: 2 }, name), "마드리드 3박 → 2박. 박 수를 정하지 않은 그라나다(1박 → 2박)도 기간에 맞춰 바뀌었습니다.");
  // 여러 곳이 달라지면 모두 적는다. 0박은 "당일"
  assert.equal(nightsChangeText("Q8717", { Q2807: 3, Q8717: 1, Q8810: 1 }, { Q2807: 2, Q8717: 3, Q8810: 0 }, name), "세비야 1박 → 3박. 박 수를 정하지 않은 마드리드(3박 → 2박), 그라나다(1박 → 당일)도 기간에 맞춰 바뀌었습니다.");
  // 다른 곳이 그대로면(기간과 어긋난 채로 둔다) 알리지 않는다. 바꾼 곳이 그대로여도 알리지 않는다
  assert.equal(nightsChangeText("Q2807", { Q2807: 3, Q8717: 1 }, { Q2807: 2, Q8717: 1 }, name), "");
  assert.equal(nightsChangeText("Q2807", { Q2807: 3, Q8717: 1 }, { Q2807: 3, Q8717: 2 }, name), "");
  // 그 사이에 새로 들어온 여행지는 견줄 값이 없어 적지 않는다
  assert.equal(nightsChangeText("Q2807", { Q2807: 3 }, { Q2807: 2, Q8717: 1 }, name), "");
});

test("바쁜 계획 알림(D-115): 한 곳에 평균 2박이 안 되고 옮기는 날이 3번 이상이면 알린다", () => {
  assert.deepEqual([PACE_MIN_AVG_NIGHTS, PACE_MIN_MOVES, LONG_MOVE_MIN], [2, 3, 240]);
  const order = (n) => Array.from({ length: n }, (_, i) => "c" + i), name = (id) => id.toUpperCase();
  const train = () => ({ mode: "train", min: 76 }); // 기차 76분 + 역을 오가는 여유 60분 = 136분
  // 15일에 15곳: 평균 0.9박, 옮기는 날 14번, 이동 합계 14 × 136분 = 1,904분 ≈ 32시간
  const a = paceView(order(15), 15, train, name);
  assert.equal(a.moves, 14); assert.equal(a.totalMin, 1904); assert.deepEqual(a.long, []); assert.equal(a.note, "");
  assert.equal(a.warn, "15일에 여행지 15곳이면 한 곳에 평균 0.9박입니다. 도시를 옮기는 날이 14번이라 그만큼 구경할 시간이 줄어듭니다. 도시 사이 이동만 약 32시간입니다(어림값).");
  // 15일에 8곳(14박 ÷ 8 = 1.75박)은 알리고, 7곳(2.0박)은 알리지 않는다
  assert.ok(paceView(order(8), 15, train, name).warn.startsWith("15일에 여행지 8곳이면 한 곳에 평균 1.8박입니다.")); assert.equal(paceView(order(7), 15, train, name).warn, "");
  // 짧은 여행: 3일에 2곳, 5일에 3곳은 옮기는 날이 3번이 안 돼 알리지 않는다. 7일에 4곳(1.5박, 3번)은 알린다
  assert.equal(paceView(order(2), 3, train, name).warn, ""); assert.equal(paceView(order(3), 5, train, name).warn, ""); assert.ok(paceView(order(4), 7, train, name).warn.includes("평균 1.5박"));
  // 날짜를 정하지 않았으면(날 수 0) 알리지 않는다. 여행지가 없어도 같다
  assert.equal(paceView(order(8), 0, train, name).warn, ""); assert.deepEqual(paceView([], 15, train, name), { moves: 0, avgNights: 0, totalMin: null, long: [], warn: "", note: "" });
  // 구간을 모르면(자료를 읽는 중 undefined, 계산할 수 없음 null) 합계를 적지 않는다
  const b = paceView(order(8), 15, (x, y) => (y === "c3" ? undefined : train()), name); assert.equal(b.totalMin, null); assert.ok(b.warn.endsWith("그만큼 구경할 시간이 줄어듭니다."));
  assert.equal(paceView(order(8), 15, () => null, name).totalMin, null);
});

test("바쁜 계획 알림(D-115): 4시간 넘는 이동은 여유를 넣어 세고 긴 것부터 2곳까지 적는다", () => {
  const name = (id) => ({ a: "세비야", b: "바르셀로나", c: "마드리드", d: "빌바오", e: "그라나다" })[id] || id;
  const legs = { "a>b": { mode: "train", min: 327 }, "b>c": { mode: "train", min: 150 }, "c>d": { mode: "car", min: 240 }, "d>e": { mode: "flight", min: 185 } };
  const v = paceView(["a", "b", "c", "d", "e"], 15, (x, y) => legs[x + ">" + y], name);
  // 기차·비행기는 여유 60분을 더한다(387, 210, 245분). 차량은 더하지 않는다(240분)
  assert.deepEqual(v.long, [{ from: "a", to: "b", min: 387 }, { from: "d", to: "e", min: 245 }, { from: "c", to: "d", min: 240 }]); assert.equal(v.totalMin, 387 + 210 + 240 + 245);
  assert.ok(v.note.startsWith("4시간 넘게 걸리는 이동이 3번 있습니다: 세비야 → 바르셀로나 6시간 27분, 빌바오 → 그라나다 4시간 5분 등.")); assert.ok(v.note.endsWith("그날은 도착한 뒤의 일정이 짧아집니다."));
  assert.equal(v.warn, ""); // 5곳 15일은 평균 2.8박이라 바쁜 계획이 아니다
  const one = paceView(["b", "c"], 4, () => ({ mode: "train", min: 190 }), name); assert.ok(one.note.startsWith("4시간 넘게 걸리는 이동이 1번 있습니다: 바르셀로나 → 마드리드 4시간 10분.")); assert.equal(paceView(["b", "c"], 4, () => ({ mode: "train", min: 150 }), name).note, "");
});

test("숙박 모드의 당일치기(D-131): 줄 글, 대안의 줄, 박 수를 바꾼 뒤의 알림", () => {
  assert.deepEqual(zoneLine(0, null, "마드리드"), { label: "마드리드에서 당일치기", name: null, pin: false, warn: false });
  assert.deepEqual(zoneLine(0, null, "마드리드", false), { label: "다녀올 날이 없음 · 마드리드의 박 수를 늘리세요", name: null, pin: false, warn: true });
  assert.deepEqual(zoneLine(0, null), { label: "숙박 없음", name: null, pin: false }); // 본거지가 없는 0박은 전과 같다
  // 대안의 줄: 당일치기 여행지에는 본거지를 적고(지도에서 가지), 글은 "당일치기"
  const a = { key: "move", order: ["M", "T", "V"], days: { M: 3, T: 0, V: 2 }, nights: { M: 3, T: 0, V: 1 }, dayTrips: { T: "M" }, legs: [], travelMin: 0 };
  assert.deepEqual(altRows(a), [{ cityId: "M", first: 1, last: 3, count: 3, nights: 3 }, { cityId: "T", first: null, last: null, count: 0, nights: 0, base: "M" }, { cityId: "V", first: 4, last: 5, count: 2, nights: 1 }]);
  assert.deepEqual(altView(a, (id) => id).stops.map((x) => x.text), ["3박", "당일치기", "1박"]);
  // 박 수를 0으로 내려 당일치기가 됐을 때의 알림
  const nameOf = (id) => ({ M: "마드리드", T: "톨레도", V: "세비야" })[id];
  assert.equal(nightsChangeText("T", { M: 3, T: 1, V: 1 }, { M: 4, T: 0, V: 1 }, nameOf, "마드리드"), "톨레도 1박 → 당일치기. 마드리드에 묵으면서 하루 다녀옵니다. 박 수를 정하지 않은 마드리드(3박 → 4박)도 기간에 맞춰 바뀌었습니다.");
  assert.equal(nightsChangeText("T", { M: 4, T: 1 }, { M: 4, T: 0 }, nameOf, "마드리드"), "톨레도 1박 → 당일치기. 마드리드에 묵으면서 하루 다녀옵니다.");
  assert.equal(nightsChangeText("T", { M: 4, T: 0 }, { M: 4, T: 0 }, nameOf, "마드리드"), ""); // 바뀐 것이 없으면 빈 글
  assert.equal(nightsChangeText("T", { M: 4, T: 0 }, { M: 3, T: 1 }, nameOf, ""), "톨레도 당일 → 1박. 박 수를 정하지 않은 마드리드(4박 → 3박)도 기간에 맞춰 바뀌었습니다."); // 묵는 여행지로 되돌리면 전과 같은 글
});

test("edgeShortNotes: 하루뿐이라 볼 시간이 없는 첫·마지막 여행지를 숙박 모드에 알린다(D-151)", async () => {
  const { edgeShortNotes } = await import("../../app/src/ui2/staymodel.js");
  const nameOf = (id) => ({ ovd: "오비에도", mad: "마드리드", elx: "엘체" }[id] || id), order = ["ovd", "mad", "elx"];
  assert.deepEqual(edgeShortNotes([], order, null, nameOf), []); assert.deepEqual(edgeShortNotes(undefined, order, null, nameOf), []);
  assert.deepEqual(edgeShortNotes(["elx"], order, null, nameOf), [{ id: "elx", where: "last", text: "엘체: 옮겨 와서 바로 출국하는 날 하루뿐이라 볼 시간이 거의 없습니다. 박 수를 1박 이상으로 늘리면 전날에 닿습니다." }]);
  // 그날 옮겨 와서는 공항으로 떠날 수 없는 마지막 여행지(edgeMust)는 더 세게 적는다
  assert.deepEqual(edgeShortNotes(["elx", "ovd"], order, "elx", nameOf), [
    { id: "ovd", where: "first", text: "오비에도: 입국한 날 하루뿐이라 볼 시간이 거의 없습니다. 박 수를 2박 이상으로 늘리면 다음 날을 온종일 씁니다." },
    { id: "elx", where: "last", text: "엘체: 출국하는 날에 옮겨 와서는 비행기를 탈 수 없습니다(어림값). 박 수를 1박 이상으로 늘려 전날에 닿게 하거나 출국 시각을 확인하세요." }]);
  assert.deepEqual(edgeShortNotes(["mad"], order, null, nameOf), []); // 가운데 여행지는 알리지 않는다
});

// ── 묵는 곳과 박 수의 까닭 글(D-161) ──
import { stayReasons, edgeShortNotes } from "../../app/src/ui2/staymodel.js";
test("stayWhy: 자동으로 잡은 당일치기가 있으면 기준과 되돌리는 방법을 더한다(D-161)", () => {
  const more = " 숙소를 덜 옮기도록, 편도 2시간 안에 더 유명하고 교통과 숙소가 좋은 여행지가 있는 곳은 그곳에 묵으면서 당일치기로 다녀오게 잡았습니다. 묵으려면 그 여행지의 박 수를 늘리세요.";
  assert.equal(stayWhy(480, false, true), stayWhy(480) + more); assert.equal(stayWhy(480, true, true), stayWhy(480, true) + more);
  assert.equal(stayWhy(480, false, false), stayWhy(480)); assert.doesNotMatch(stayWhy(480, true, true), /E2|D-1|점수/); // 개발용 문구 없음
});
test("stayReasons: 도시 줄마다 왜 묵는지(또는 왜 당일치기인지)와 왜 그 박 수인지(D-161)", () => {
  // 사용자가 겪은 경우를 줄였다(2026-12-27 화면 값): 16일, 시체스는 0박으로 직접 정함, 세고비아·네르하는 자동 당일치기
  const NAME = { mad: "마드리드", seg: "세고비아", ron: "론다", sev: "세비야", cor: "코르도바", mal: "말라가", ner: "네르하", sit: "시체스", bcn: "바르셀로나" };
  const a = { order: ["mad", "seg", "ron", "sev", "cor", "mal", "ner", "sit", "bcn"], stayOrder: ["mad", "ron", "sev", "cor", "mal", "bcn"],
    tripPlan: { bases: { seg: "mad", ner: "mal", sit: "bcn" }, auto: { seg: true, ner: true }, tight: {}, peer: { cor: "sev" },
      legs: { seg: { mode: "train", min: 25, allow: 60, total: 85 }, ner: { mode: "bus", min: 51, allow: 60, total: 111 }, sit: { mode: "train", min: 31, allow: 60, total: 91 } },
      why: { mad: "far", ron: "far", sev: "far", cor: "peer", mal: "far", bcn: "far" } },
    days: { mad: 4, ron: 1, sev: 2, cor: 2, mal: 3, bcn: 4 }, need: { mad: 0, ron: 0, sev: 0, cor: 2, mal: 0, bcn: 0 }, plain: { mad: 4, ron: 1, sev: 3, cor: 1, mal: 3, bcn: 4 },
    fixed: {}, tripCount: { mad: 1, ron: 0, sev: 0, cor: 0, mal: 1, bcn: 1 }, edgeMin: { mad: 2, bcn: 2 }, known: { mad: 121, ron: 16, sev: 45, cor: 26, mal: 32, bcn: 97 } };
  const r = stayReasons(a, (id) => NAME[id]);
  assert.equal(r.mad, "세고비아를 다녀오는 본거지 · 알려진 곳이 많아(121곳) 길게 · 당일치기 1일 포함");
  assert.equal(r.seg, "마드리드에서 기차 25분이라 묵지 않고 다녀옴 · 묵으려면 박 수를 늘리세요");
  assert.equal(r.ron, "편도 2시간 안에 더 큰 본거지가 없어 묵음 · 알려진 곳 수(16곳)에 맞춘 하루");
  assert.equal(r.sev, "편도 2시간 안에 더 큰 본거지가 없어 묵음 · 알려진 곳이 많아(45곳) 길게");
  assert.equal(r.cor, "세비야와 가깝지만 규모가 비슷해 따로 묵음 · 고른 곳을 보는 데 2일 필요"); // 알려진 곳 수로는 하루였을 곳이 고른 곳 때문에 이틀
  assert.equal(r.ner, "말라가에서 버스 등 51분이라 묵지 않고 다녀옴 · 묵으려면 박 수를 늘리세요");
  assert.equal(r.sit, "당일치기로 직접 정함 · 바르셀로나에서 기차 31분");
  assert.equal(r.bcn, "시체스를 다녀오는 본거지 · 알려진 곳이 많아(97곳) 길게 · 당일치기 1일 포함");
  for (const v of Object.values(r)) assert.doesNotMatch(v, /undefined|null|NaN|E2|D-1/);
  // 박 수를 직접 정한 곳, 섬, 고른 곳이 하루에 들지 않는 곳, 본거지의 날이 모자란 곳
  const b = stayReasons({ order: ["mad", "seg", "tol", "ibz"], stayOrder: ["mad", "seg", "tol", "ibz"], tripPlan: { bases: {}, why: { mad: "fixed", seg: "picks", tol: "noday", ibz: "island" }, peer: { seg: "mad", tol: "mad" } },
    days: { mad: 3, seg: 2, tol: 1, ibz: 2 }, need: { seg: 2 }, plain: { mad: 3, seg: 1, tol: 1, ibz: 2 }, fixed: { mad: 3 }, known: { seg: 12, tol: 30 } }, (id) => ({ mad: "마드리드", seg: "세고비아", tol: "톨레도", ibz: "이비사" })[id]);
  assert.equal(b.mad, "박 수를 직접 정함"); assert.equal(b.seg, "고른 곳이 당일치기 하루에 들지 않아 묵음 · 고른 곳을 보는 데 2일 필요");
  assert.equal(b.tol, "마드리드에서 다녀올 날이 없어 묵음 · 알려진 곳 수(30곳)에 맞춘 하루"); assert.equal(b.ibz, "섬이라 묵음 · 남는 날을 더 받음");
  // 첫·마지막 여행지가 최소 일수 때문에 하루를 더 받았으면 그 까닭을 적는다(D-151)
  const e = stayReasons({ order: ["tol", "mad"], stayOrder: ["tol", "mad"], tripPlan: { bases: {}, why: { tol: "peer", mad: "far" }, peer: {} }, days: { tol: 2, mad: 2 }, plain: { tol: 1, mad: 3 }, edgeMin: { tol: 2, mad: 2 }, known: { tol: 30, mad: 121 } }, (id) => id);
  assert.equal(e.tol, "입국한 날을 빼고 볼 하루를 더함"); assert.equal(e.mad, "편도 2시간 안에 더 큰 본거지가 없어 묵음 · 알려진 곳이 많아(121곳) 길게");
  assert.equal(stayReasons({ order: ["a", "b"], stayOrder: ["a", "b"], days: { a: 1, b: 2 }, plain: { a: 2, b: 1 }, edgeMin: { a: 2, b: 2 } }).b, "출국하는 날을 빼고 볼 하루를 더함");
  // 한도를 넘는 곳을 0박으로 정했으면 가장 가까운 묵는 곳과 그 시간을 적는다. 구간을 모르면 시간은 적지 않는다
  const t = stayReasons({ order: ["mad", "gir", "x"], stayOrder: ["mad"], tripPlan: { bases: { gir: "mad", x: "mad" }, auto: {}, tight: { gir: true }, legs: { gir: { mode: "train", min: 220 } }, why: {} } }, (id) => ({ mad: "마드리드", gir: "지로나", x: "엑스" })[id]);
  assert.equal(t.gir, "당일치기로 직접 정함 · 가장 가까운 묵는 곳 마드리드에서도 기차 3시간 40분"); assert.equal(t.x, "당일치기로 직접 정함");
  assert.equal(t.mad, "지로나, 엑스를 다녀오는 본거지"); // 묵는 곳이 하나면 박 수의 까닭은 적지 않는다
  // 다녀오는 곳이 셋 이상이면 둘만 적는다. 여행지가 하나뿐이거나 값이 없으면 적지 않는다
  assert.equal(stayReasons({ order: ["m", "a", "b", "c"], stayOrder: ["m"], tripPlan: { bases: { a: "m", b: "m", c: "m" }, auto: { a: true, b: true, c: true }, legs: {} } }).m, "a, b 외 1곳을 다녀오는 본거지");
  assert.deepEqual(stayReasons({ order: ["mad"], stayOrder: ["mad"], tripPlan: { bases: {}, why: { mad: "far" } }, days: { mad: 5 }, known: { mad: 121 } }), {}); assert.deepEqual(stayReasons(), {});
  // 하루만 받은 마지막 여행지는 0박이다: "묵음" 대신 "따로 들름"으로 적는다
  const z = stayReasons({ order: ["mad", "seg", "tol"], stayOrder: ["mad", "tol"], tripPlan: { bases: { seg: "mad" }, auto: { seg: true }, legs: {}, why: { mad: "far", tol: "noday" }, peer: { tol: "mad" } },
    days: { mad: 2, tol: 1 }, plain: { mad: 2, tol: 1 }, tripCount: { mad: 1 }, known: { mad: 121, tol: 44 }, nights: { mad: 2, seg: 0, tol: 0 } }, (id) => ({ mad: "마드리드", seg: "세고비아", tol: "톨레도" })[id]);
  assert.equal(z.tol, "마드리드에서 다녀올 날이 없어 따로 들름 · 알려진 곳 수(44곳)에 맞춘 하루");
  // 첫·마지막 여행지가 최소 일수를 받지 못했으면(남는 날이 없다) 하루를 더했다고 적지 않는다
  assert.equal(stayReasons({ order: ["mad", "seg", "tol"], stayOrder: ["mad", "tol"], tripPlan: { bases: { seg: "mad" }, auto: { seg: true }, legs: {}, why: { mad: "far" } }, days: { mad: 2, tol: 1 }, plain: { mad: 2, tol: 1 }, tripCount: { mad: 1 }, edgeMin: { mad: 2 }, known: { mad: 121 } }, (id) => id).mad,
    "seg를 다녀오는 본거지 · 남는 날이 없어 하루뿐 · 당일치기 1일 포함");
  for (const [w, text] of [["far", "편도 2시간 안에 더 큰 본거지가 없어 따로 들름"], ["peer", "a와 가깝지만 규모가 비슷해 따로 들름"], ["picks", "고른 곳이 당일치기 하루에 들지 않아 따로 들름"], ["island", "섬이라 따로 들름"]])
    assert.equal(stayReasons({ order: ["a", "b"], stayOrder: ["a", "b"], tripPlan: { bases: {}, why: { b: w }, peer: { b: "a" } }, nights: { a: 1, b: 0 }, fixed: { b: 1 } }).b, text + " · 박 수를 직접 정함", w);
});
test("edgeShortNotes: 당일치기가 딸린 본거지는 당일치기 날의 밤만큼 더한 박 수를 적는다(D-161)", () => {
  const order = ["mad", "tol"], nameOf = (id) => ({ mad: "마드리드", tol: "톨레도" })[id];
  assert.equal(edgeShortNotes(["mad"], order, null, nameOf, { mad: 1 })[0].text, "마드리드: 입국한 날 하루뿐이라 볼 시간이 거의 없습니다. 박 수를 3박 이상으로 늘리면 하루를 온종일 더 씁니다.");
  assert.equal(edgeShortNotes(["mad"], order, null, nameOf, { mad: 0 })[0].text, edgeShortNotes(["mad"], order, null, nameOf)[0].text);
  assert.equal(edgeShortNotes(["tol"], order, null, nameOf, { tol: 2 })[0].text, "톨레도: 옮겨 와서 바로 출국하는 날 하루뿐이라 볼 시간이 거의 없습니다. 박 수를 3박 이상으로 늘리면 전날에 닿습니다.");
  assert.match(edgeShortNotes(["tol"], order, "tol", nameOf, { tol: 1 })[0].text, /박 수를 2박 이상으로 늘려 전날에 닿게 하거나/);
});

// --- 당일치기의 다녀오는 날과 들렀다 가기(D-163, T-163) ---
import { tripDayChoices, tripDayStop, onwardChoice, onwardStop } from "../../app/src/ui2/staymodel.js";
import { allotDays as allotDaysOf, onwardTrips as onwardTripsOf } from "../../app/src/engines/e2.js";

test("tripDayChoices(D-163): 본거지에 묵는 날의 단추. 도착하는 날과 마지막 날은 고를 수 없고, 다른 당일치기의 날은 맞바꾼다", () => {
  const dated = (a) => a.map((d, i) => ({ date: `2027-05-0${i + 1}`, ...d }));
  // 마드리드 3박 + 세고비아 당일, 그 뒤 톨레도 2일: 마드리드에 묵는 날은 1~3일째
  const days = dated(allotDaysOf(["mad", "seg", "tol"], 5, (id) => ({ mad: 3, tol: 2 })[id], { seg: "mad" }));
  assert.deepEqual(tripDayChoices(days, "mad", "seg"), [{ k: 1, n: 1, date: "2027-05-01", state: "first" }, { k: 2, n: 2, date: "2027-05-02", state: "free" }, { k: 3, n: 3, date: "2027-05-03", state: "on" }]);
  // 고른 값(k)을 숙박 값에 적으면 그날로 간다(엔진과 같은 번호)
  const moved = dated(allotDaysOf(["mad", "seg", "tol"], 5, (id) => ({ mad: 3, tol: 2 })[id], { seg: "mad" }, { tripDay: { seg: 2 } }));
  assert.deepEqual(tripDayChoices(moved, "mad", "seg").map((c) => c.state), ["first", "on", "free"]);
  // 본거지가 마지막 묵는 여행지: 여행의 마지막 날은 고를 수 없다. 다른 당일치기가 쓰는 날에는 그 여행지를 적는다
  const two = dated(allotDaysOf(["mad", "seg", "tol"], 6, () => 5, { seg: "mad", tol: "mad" }));
  assert.deepEqual(tripDayChoices(two, "mad", "seg").map((c) => [c.k, c.state, c.by || null]), [[1, "first", null], [2, "free", null], [3, "free", null], [4, "on", null], [5, "other", "tol"], [6, "last", null]]);
  // 들렀다 가는 날로 시작하는 숙박지: 그날이 첫째 날이다(고를 수 없다)
  const o = ["cor", "tol", "mad", "seg"], b = { tol: "mad", seg: "mad" };
  const thru = dated(allotDaysOf(o, 6, (id) => ({ cor: 2, mad: 4 })[id], b, { onward: onwardTripsOf(o, b, { tol: true }) }));
  assert.deepEqual(tripDayChoices(thru, "mad", "seg").map((c) => [c.k, c.n, c.state]), [[1, 3, "first"], [2, 4, "free"], [3, 5, "on"], [4, 6, "last"]]);
  assert.deepEqual(tripDayChoices([], "mad", "seg"), []); assert.deepEqual(tripDayChoices(days, null, "seg"), []);
  // 고를 수 없는 까닭
  assert.equal(tripDayStop({ state: "first" }, "마드리드"), "마드리드에 도착하는 날에는 다녀올 수 없습니다."); assert.equal(tripDayStop({ state: "last" }, "마드리드"), "여행의 마지막 날에는 다녀올 수 없습니다.");
  for (const st of ["free", "on", "other"]) assert.equal(tripDayStop({ state: st }, "마드리드"), ""); assert.equal(tripDayStop(null), "");
});

test("onwardChoice·onwardStop(D-163): 들렀다 가기를 고를 수 있는지와 고를 수 없는 까닭", () => {
  const nameOf = (id) => ({ mal: "말라가", ner: "네르하", fri: "프리힐리아나", gra: "그라나다" })[id] || id;
  assert.deepEqual(onwardChoice(["mal", "ner", "gra"], { ner: "mal" }, {}, "ner"), { from: "mal", to: "gra", on: false });
  assert.deepEqual(onwardChoice(["mal", "ner", "gra"], { ner: "mal" }, { ner: { from: "mal", to: "gra" } }, "ner"), { from: "mal", to: "gra", on: true });
  assert.deepEqual(onwardChoice(["ner", "mal", "gra"], { ner: "mal" }, {}, "ner"), { why: "nofrom" });
  assert.deepEqual(onwardChoice(["mal", "gra", "ner"], { ner: "mal" }, {}, "ner"), { why: "noto" });
  const taken = onwardChoice(["mal", "ner", "fri", "gra"], { ner: "mal", fri: "mal" }, { ner: { from: "mal", to: "gra" } }, "fri");
  assert.deepEqual(taken, { why: "taken", by: "ner", to: "gra" });
  // 화면의 판단은 엔진의 조건과 같다
  for (const [o, b, id] of [[["mal", "ner", "gra"], { ner: "mal" }, "ner"], [["ner", "mal", "gra"], { ner: "mal" }, "ner"], [["mal", "gra", "ner"], { ner: "mal" }, "ner"]])
    assert.equal(!onwardChoice(o, b, {}, id).why, id in onwardTripsOf(o, b, { [id]: true }));
  assert.equal(onwardStop({ from: "mal", to: "gra", on: false }, nameOf), ""); assert.equal(onwardStop(null), "");
  assert.equal(onwardStop({ why: "nofrom" }, nameOf), "앞에 묵는 여행지가 없어 가는 길에 들를 수 없습니다.");
  assert.equal(onwardStop({ why: "noto" }, nameOf), "뒤에 묵는 여행지가 없어 가는 길에 들를 수 없습니다. 순서에서 묵는 여행지 사이로 옮기면 됩니다.");
  assert.equal(onwardStop(taken, nameOf), "같은 날 네르하에 들르기로 되어 있습니다(한 날에 한 곳).");
});

test("들렀다 가는 곳의 줄 글과 까닭 글(D-163): zoneLine, stayReasons, 일정과 견주기", () => {
  assert.deepEqual(zoneLine(0, null, "말라가", true, "그라나다"), { label: "그라나다로 가는 길에 들름", name: null, pin: false, warn: false });
  assert.deepEqual(zoneLine(0, null, "말라가", false, "그라나다"), { label: "들를 날이 없음 · 그라나다의 박 수를 늘리세요", name: null, pin: false, warn: true });
  assert.deepEqual(zoneLine(0, null, "말라가", true), { label: "말라가에서 당일치기", name: null, pin: false, warn: false }); // 전과 같다
  const NAME = { mal: "말라가", ron: "론다", ner: "네르하", gra: "그라나다" };
  const a = { order: ["mal", "ron", "ner", "gra"], stayOrder: ["mal", "gra"], tripPlan: { bases: { ron: "mal", ner: "mal" }, auto: {}, tight: {}, peer: {}, legs: { ron: { mode: "train", min: 110 }, ner: { mode: "bus", min: 70 } }, why: { mal: "far", gra: "far" } },
    days: { mal: 4, gra: 4 }, need: {}, plain: { mal: 4, gra: 4 }, fixed: {}, tripCount: { mal: 1, gra: 1 }, edgeMin: {}, known: { mal: 32, gra: 40 },
    pass: { ner: { from: "mal", to: "gra" } }, passLegs: { ner: { in: { mode: "bus", min: 70 }, out: { mode: "bus", min: 110 } } } };
  const r = stayReasons(a, (id) => NAME[id]);
  assert.equal(r.ner, "말라가에서 그라나다로 가는 길에 들르도록 정함 · 말라가에서 버스 등 1시간 10분 · 그라나다까지 버스 등 1시간 50분");
  assert.equal(r.ron, "당일치기로 직접 정함 · 말라가에서 기차 1시간 50분");
  assert.equal(r.mal, "론다를 다녀오는 본거지 · 알려진 곳이 많아(32곳) 길게 · 당일치기 1일 포함"); // 들렀다 가는 곳은 본거지의 글에 넣지 않는다
  assert.equal(r.gra, "편도 2시간 안에 더 큰 본거지가 없어 묵음 · 알려진 곳이 많아(40곳) 길게 · 네르하에 들렀다 오는 날 1일 포함");
  assert.equal(stayReasons({ ...a, passLegs: {} }, (id) => NAME[id]).ner, "말라가에서 그라나다로 가는 길에 들르도록 정함");
  // pass가 없으면 전과 같다(네르하는 돌아오는 당일치기)
  const old = stayReasons({ ...a, pass: undefined, passLegs: undefined, tripCount: { mal: 2, gra: 0 } }, (id) => NAME[id]);
  assert.equal(old.ner, "당일치기로 직접 정함 · 말라가에서 버스 등 1시간 10분"); assert.equal(old.mal, "론다, 네르하를 다녀오는 본거지 · 알려진 곳이 많아(32곳) 길게 · 당일치기 2일 포함");
  // 일정을 만든 뒤: 날짜와 여행지가 같아도 그날 밤을 묵는 곳이 다르면 바뀐 것이다
  const it = { days: [{ date: "d1", cityId: "mal" }, { date: "d2", cityId: "ner", base: "mal" }, { date: "d3", cityId: "gra" }] };
  assert.equal(itineraryDaysDrift(it, [{ date: "d1", cityId: "mal" }, { date: "d2", cityId: "ner", base: "mal" }, { date: "d3", cityId: "gra" }]), false);
  assert.equal(itineraryDaysDrift(it, [{ date: "d1", cityId: "mal" }, { date: "d2", cityId: "ner", onward: "gra" }, { date: "d3", cityId: "gra" }]), true);
  const it2 = { days: [{ date: "d1", cityId: "mal" }, { date: "d2", cityId: "ner", onward: "gra" }, { date: "d3", cityId: "gra" }] };
  assert.equal(itineraryDaysDrift(it2, [{ date: "d1", cityId: "mal" }, { date: "d2", cityId: "ner", onward: "gra" }, { date: "d3", cityId: "gra" }]), false);
  assert.equal(itineraryDaysDrift(it2, it.days), true);
});
