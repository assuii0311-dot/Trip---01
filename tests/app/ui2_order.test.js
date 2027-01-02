// 2판 하루 안 순서 바꾸기·끌어 놓기의 순수 함수(T-078 9단계). 1판 S4의 위로·아래로(state/plan.js moveInDay)와 결과 계획을 견준다
import { test } from "node:test";
import assert from "node:assert/strict";
import { moveItem, stepTarget, dropIndex, dropAction, reorderPinned, mergeDay, pinnedDate, unpinView, editNotice, outWhy, crossesMove } from "../../app/src/ui2/ordermodel.js";
import { moveInDay, assignDay } from "../../app/src/state/plan.js";

// 고정 입력: 1판으로 만든 마드리드 여행(T-078 2단계 plan.json)의 2일차 장소 ID
const A = "Q1140249", B = "Q1367970", C = "Q164027", D = "Q460889";
const DATE = "2027-05-02";

test("ui2 order: 목록 안에서 옮기기", () => {
  assert.deepEqual(moveItem([A, B, C], 1, 0), [B, A, C]);
  assert.deepEqual(moveItem([A, B, C], 0, 2), [B, C, A]);
  assert.deepEqual(moveItem([A, B, C], 2, 0), [C, A, B]);
  const same = [A, B, C];
  assert.equal(moveItem(same, 1, 1), same); assert.equal(moveItem(same, -1, 0), same); assert.equal(moveItem(same, 0, 3), same); assert.equal(moveItem(same, 0.5, 1), same);
  assert.deepEqual(moveItem(null, 0, 1), []);
});

test("ui2 order: 블록 메뉴의 앞으로·뒤로가 갈 자리", () => {
  assert.equal(stepTarget(3, 1, -1), 0); assert.equal(stepTarget(3, 1, 1), 2);
  assert.equal(stepTarget(3, 0, -1), null); assert.equal(stepTarget(3, 2, 1), null); // 맨 앞·맨 뒤
  assert.equal(stepTarget(1, 0, 1), null); assert.equal(stepTarget(3, 5, -1), null);
});

test("ui2 order: 끌어 놓을 자리(블록 가운데와 손가락 자리)", () => {
  const centers = [100, 220, 300, 420]; // 블록 네 개의 가운데
  assert.equal(dropIndex(centers, 1, 90), 0); // 맨 위로
  assert.equal(dropIndex(centers, 1, 150), 1); // 제자리(첫 블록 아래, 셋째 블록 위)
  assert.equal(dropIndex(centers, 1, 350), 2); // 셋째와 넷째 사이
  assert.equal(dropIndex(centers, 1, 500), 3); // 맨 아래
  assert.equal(dropIndex(centers, 3, 50), 0); assert.equal(dropIndex(centers, 0, 1000), 3);
  assert.equal(dropIndex([], 0, 10), 0);
});

test("ui2 order: 놓았을 때 할 일(역할과 날짜 칩)", () => {
  // 메인: 타임라인 안은 순서 바꾸기, 날짜 칩은 다른 날로
  assert.deepEqual(dropAction({ from: 1, to: 0, canReorder: true, canMove: true }), { kind: "reorder", from: 1, to: 0 });
  assert.deepEqual(dropAction({ from: 1, to: 0, overDay: 4, curDay: 2, canReorder: true, canMove: true }), { kind: "move", day: 4 });
  assert.equal(dropAction({ from: 1, to: 1, canReorder: true, canMove: true }), null); // 제자리
  assert.equal(dropAction({ from: 1, to: 0, overDay: 2, curDay: 2, canReorder: true, canMove: true }), null); // 지금 날의 칩
  // 서브(1판 S4: 위로·아래로가 없고 날짜로 끌면 제안): 타임라인 안은 아무것도 하지 않고, 날짜 칩은 옮기기(제안은 controller가 만든다)
  assert.equal(dropAction({ from: 1, to: 0, canReorder: false, canMove: true }), null);
  assert.deepEqual(dropAction({ from: 1, overDay: 3, curDay: 2, canReorder: false, canMove: true }), { kind: "move", day: 3 });
  // 공유자: 아무것도 없다
  assert.equal(dropAction({ from: 1, to: 0, overDay: 3, curDay: 2 }), null);
});

test("ui2 order: 그날 배치의 차례 = 1판 위로·아래로(moveInDay)와 같은 결과 계획", () => {
  // 그날 장소를 모두 직접 배치해 두었고 일정 순서가 배치와 같을 때: 2판에서 일정 순서를 바꾼 결과와 1판 S4의 위로·아래로 결과가 같다
  const plan = { selection: [A, B, C], days: { [DATE]: [A, B, C], "2027-05-03": [D] } };
  for (const [from, to] of [[1, 0], [0, 1], [2, 1], [1, 2]]) {
    const v1 = moveInDay(plan, DATE, from, to);
    const v2 = { ...plan, days: reorderPinned(plan.days, DATE, moveItem(plan.days[DATE], from, to)) };
    assert.deepEqual(v2, v1, `${from}→${to}`);
  }
  // 끌어서 두 칸 옮기기는 1판에서 위로를 두 번 누른 것과 같다
  const twice = moveInDay(moveInDay(plan, DATE, 2, 1), DATE, 1, 0);
  assert.deepEqual(reorderPinned(plan.days, DATE, moveItem([A, B, C], 2, 0)), twice.days);
});

test("ui2 order: 그날 배치에 없는 장소는 새로 배치하지 않고, 배치에만 있는 장소는 제자리", () => {
  // 일정 [B, A, C]에서 C를 맨 앞으로. 직접 배치한 것은 A·C와 시간이 모자라 빠진 D
  const days = { [DATE]: [A, D, C] };
  const next = reorderPinned(days, DATE, [C, B, A]);
  assert.deepEqual(next, { [DATE]: [C, D, A] }); // A·C가 차지하던 자리(0, 2)에 새 차례(C, A), D는 제자리. B는 넣지 않는다
  assert.equal(reorderPinned(days, DATE, [A, B, C]), days); // 배치의 차례가 그대로면 원래 객체
  const none = {}; assert.equal(reorderPinned(none, DATE, [A, B]), none);
});

test("ui2 order: 하루만 다시 계산한 결과를 일정에 넣기", () => {
  const it = {
    days: [{ date: "2027-05-01", items: [] }, { date: DATE, items: [{ kind: "place", id: A }, { kind: "place", id: B }], intercity: { from: "X", to: "Y" } }],
    overflow: [{ id: D, reason: "시간 부족" }], generated: "2026-11-29T00:00:00Z",
  };
  const newDay = { date: DATE, cityId: "Q2807", items: [{ kind: "place", id: B }], overflow: [A], summary: { places: 1 } };
  const out = mergeDay(it, DATE, newDay);
  assert.deepEqual(out.days[0], it.days[0]); // 다른 날은 그대로
  assert.deepEqual(out.days[1], { ...newDay, intercity: { from: "X", to: "Y" } }); // 도시 사이 이동은 남긴다
  assert.deepEqual(out.overflow, [{ id: D, reason: "시간 부족" }, { id: A, reason: "시간 부족" }]); // 새로 빠진 곳은 날짜에 들지 못한 장소로
  assert.equal(out.generated, it.generated);
  // 이미 overflow에 있던 곳이 그날에 들어가면 overflow에서 뺀다
  const back = mergeDay(out, DATE, { date: DATE, items: [{ kind: "place", id: A }, { kind: "place", id: B }], overflow: [] });
  assert.deepEqual(back.overflow, [{ id: D, reason: "시간 부족" }]);
  assert.equal(mergeDay(null, DATE, newDay), null);
});

test("ui2 order: 고른 곳은 두고 날짜만 풀기(D-078 E19) = 1판 S4 \"미배치로\"(assignDay(id, null))", () => {
  const days = { [DATE]: [A, B], "2027-05-03": [C] };
  assert.equal(pinnedDate(days, A), DATE);
  assert.equal(pinnedDate(days, C), "2027-05-03");
  assert.equal(pinnedDate(days, D), null); // 일정 생성이 날짜를 정한 장소
  assert.equal(pinnedDate(null, A), null);
  // 직접 배치한 장소만 누를 수 있다. 잠근 장소는 이유를 보이고 누를 수 없다(잠금은 다시 만들어도 그 날에 둔다)
  assert.deepEqual(unpinView({ pinned: DATE }), { label: "고른 곳은 두고 날짜만 풀기", sub: "고른 장소에 두고 날짜 지정만 풉니다. 일정은 그대로입니다", disabled: false });
  assert.equal(unpinView({ pinned: DATE, busy: true }).disabled, true);
  assert.equal(unpinView({ pinned: null }).disabled, true);
  assert.match(unpinView({ pinned: null }).sub, /직접 정하지 않은/);
  assert.equal(unpinView({ pinned: DATE, locked: true }).disabled, true);
  assert.match(unpinView({ pinned: DATE, locked: true }).sub, /잠금을 풀어야/);
  // 서브 수립자는 제안(1판 S4에서도 서브의 미배치로는 이동 제안이었다)
  assert.equal(unpinView({ pinned: DATE, propose: true }).label, "날짜만 풀기 제안");
  assert.equal(unpinView({ pinned: DATE, propose: true }).disabled, false);
  // 풀고 난 계획은 1판 미배치로와 같다: 고른 장소(selection)는 그대로, 그 날 배치에서만 빠진다
  const plan = { selection: [A, B, C], days };
  const after = assignDay(plan, A, null);
  assert.deepEqual(after.selection, [A, B, C]);
  assert.deepEqual(after.days, { [DATE]: [B], "2027-05-03": [C] });
  assert.equal(pinnedDate(after.days, A), null);
});

test("ui2 order: 수정 뒤 알림 글에 들어온 곳, 옮겨진 곳, 빠진 곳의 이름을 적는다(T-097, D-094)", () => {
  const NAME = { [A]: "데보드 신전", [B]: "몽클로아 궁", [C]: "베르나베우", [D]: "레이나 소피아", E: "Palacio de la Zarzuela" };
  const o = { nameOf: (id) => NAME[id] || id, dayNo: (date) => Number(date.slice(-2)) };
  const none = { entered: [], moved: [], lost: [], landed: null };
  assert.equal(editNotice("뺐습니다.", null, o), "뺐습니다."); // 일정을 통째로 다시 만든 경우(돌려준 값 없음)
  assert.equal(editNotice("뺐습니다.", none, o), "뺐습니다.");
  assert.equal(editNotice("뺐습니다.", { ...none, entered: [{ id: A, date: "2027-05-01" }] }, o), "뺐습니다. 1일째의 빈 시간에 데보드 신전이 들어왔습니다.");
  assert.equal(editNotice("옮겼습니다.", { ...none, landed: true, moved: [{ id: D, from: "2027-05-03", to: "2027-05-01" }] }, o), "옮겼습니다. 레이나 소피아는 1일째로 옮겨졌습니다.");
  assert.equal(editNotice("옮겼습니다.", { ...none, landed: true, entered: [{ id: A, date: "2027-05-01" }], lost: [B] }, o), "옮겼습니다. 1일째의 빈 시간에 데보드 신전이 들어왔습니다. 몽클로아 궁은 시간이 모자라 날짜에 들지 못한 장소로 갔습니다.");
  // 한글로 끝나지 않는 이름은 조사를 둘 다 적고, 세 곳부터는 "외 N곳"
  assert.equal(editNotice("바꿨습니다.", { ...none, landed: true, lost: ["E"] }, o), "바꿨습니다. Palacio de la Zarzuela은(는) 시간이 모자라 날짜에 들지 못한 장소로 갔습니다.");
  assert.equal(editNotice("바꿨습니다.", { ...none, landed: true, lost: [A, B, C, D] }, o), "바꿨습니다. 데보드 신전, 몽클로아 궁 외 2곳은 시간이 모자라 날짜에 들지 못한 장소로 갔습니다.");
  // 수정한 곳 자신이 들지 못했을 때의 글은 landed가 false일 때만 붙는다
  assert.equal(editNotice("바꿨습니다.", { ...none, landed: false }, { ...o, ifOut: "그 날에 들지 못했습니다." }), "바꿨습니다. 그 날에 들지 못했습니다.");
  assert.equal(editNotice("바꿨습니다.", { ...none, landed: true }, { ...o, ifOut: "그 날에 들지 못했습니다." }), "바꿨습니다.");
  // 들어온 곳이 두 날에 걸치면 날마다 한 문장
  assert.equal(editNotice("옮겼습니다.", { ...none, entered: [{ id: A, date: "2027-05-01" }, { id: B, date: "2027-05-02" }, { id: C, date: "2027-05-01" }] }, o), "옮겼습니다. 1일째의 빈 시간에 데보드 신전, 베르나베우가 들어왔습니다. 2일째의 빈 시간에 몽클로아 궁이 들어왔습니다.");
});

test("ui2 order: 끼니 칸이 모자라 빠진 식당은 알림 글에 그 이유로 적는다(D-100)", () => {
  assert.equal(outWhy("끼니 칸이 모자람"), "그날의 끼니 칸이 차서"); assert.equal(outWhy("해가 지기 전에 갈 자리 없음"), "해가 지기 전에 갈 자리가 없어"); assert.equal(outWhy("영업시간에 맞는 자리 없음"), "영업시간에 맞는 자리가 없어"); assert.equal(outWhy("시간 부족"), "시간이 모자라"); assert.equal(outWhy(""), "시간이 모자라"); assert.equal(outWhy(undefined), "시간이 모자라");
  const NAME = { R1: "보틴", R2: "카사 루시오", P1: "데보드 신전" }; const WHY = { R1: "끼니 칸이 모자람", R2: "끼니 칸이 모자람", P1: "시간 부족" };
  const o = { nameOf: (id) => NAME[id] || id, dayNo: (date) => Number(date.slice(-2)), whyOf: (id) => WHY[id] || "" };
  const none = { entered: [], moved: [], lost: [], landed: true };
  assert.equal(editNotice("옮겼습니다.", { ...none, lost: ["R1"] }, o), "옮겼습니다. 보틴은 그날의 끼니 칸이 차서 날짜에 들지 못한 장소로 갔습니다.");
  // 이유가 다른 곳은 이유마다 한 문장(빠진 순서대로)
  assert.equal(editNotice("옮겼습니다.", { ...none, lost: ["P1", "R1", "R2"] }, o), "옮겼습니다. 데보드 신전은 시간이 모자라 날짜에 들지 못한 장소로 갔습니다. 보틴, 카사 루시오는 그날의 끼니 칸이 차서 날짜에 들지 못한 장소로 갔습니다.");
  // whyOf를 주지 않으면 전과 같다
  assert.equal(editNotice("옮겼습니다.", { ...none, lost: ["R1"] }, { nameOf: o.nameOf, dayNo: o.dayNo }), "옮겼습니다. 보틴은 시간이 모자라 날짜에 들지 못한 장소로 갔습니다.");
});

test("crossesMove: 떠나기 전 구간이 있는 날은 이동 블록을 건너는 순서 바꾸기를 가려낸다(D-165)", () => {
  const pl = (id) => ({ kind: "place", id }), meal = { kind: "meal", meal: "lunch" };
  // 이동 블록 앞에 장소 2곳과 점심(lead 3), 뒤에 장소 2곳
  const day = { move: { start: 870, end: 1112, lead: 3 }, items: [pl("a1"), meal, pl("a2"), pl("b1"), pl("b2")] };
  assert.equal(crossesMove(day, 0, 1), false); assert.equal(crossesMove(day, 2, 3), false); // 같은 쪽 안에서
  assert.equal(crossesMove(day, 1, 2), true); assert.equal(crossesMove(day, 2, 0), true); assert.equal(crossesMove(day, 3, 1), true); // 건넌다
  // 그런 구간이 없는 날은 늘 false
  assert.equal(crossesMove({ move: { start: 540, end: 782 }, items: day.items }, 0, 3), false);
  assert.equal(crossesMove({ items: day.items }, 0, 3), false); assert.equal(crossesMove(null, 0, 1), false);
  assert.equal(crossesMove({ move: { lead: 1 }, items: [meal, pl("b1"), pl("b2")] }, 0, 1), false); // 앞에 장소가 없다
  assert.equal(crossesMove(day, 0, null), false);
});
