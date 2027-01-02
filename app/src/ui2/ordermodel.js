// 2판 하루 안 순서 바꾸기와 끌어 놓기의 순수 함수(T-078 9단계). DOM과 네트워크를 모른다(규칙 11). 테스트는 tests/app/ui2_order.test.js
// 문서 03 2판 4.3(날짜 배치는 블록 메뉴의 "다른 날로 옮기기"와 끌어 놓기(타임라인 안·날짜 띠로)로 고친다),
// 문서 04 2판 10절(끌어 놓기에는 대체 동작: 블록 메뉴의 "다른 날로 옮기기", "앞으로/뒤로").
import { josa } from "./tripmodel.js";
import { keepLegs } from "../engines/e4.js";

/**
 * 떠나기 전 구간이 있는 날(day.move.lead, E4 4절 3항·D-165)에서 장소를 from번째에서 to번째로 옮기면 이동 블록을 건너는가(장소만 센 0부터의 자리).
 * 떠나는 곳의 장소는 이동 블록 앞에, 도착한 곳의 장소는 뒤에만 놓이므로 건너는 순서 바꾸기는 하지 않는다. 그런 구간이 없는 날은 늘 false
 */
export function crossesMove(day, from, to) {
  const lead = day && day.move && Number.isFinite(day.move.lead) ? day.move.lead : 0;
  if (!(lead > 0) || !Number.isInteger(from) || !Number.isInteger(to)) return false;
  const n = (day.items || []).slice(0, lead).filter((it) => it.kind === "place").length; // 이동 블록 앞에 놓인 장소 수
  return n > 0 && from < n !== to < n;
}

/** 목록에서 from 자리의 항목을 꺼내 to 자리에 넣은 새 목록. 자리가 목록 밖이거나 같으면 원래 목록을 그대로 돌려준다(1판 state/plan.js moveInDay와 같은 규칙) */
export function moveItem(list = [], from, to) {
  const a = Array.isArray(list) ? list : [];
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from >= a.length || to >= a.length || from === to) return a;
  const out = a.slice(); const [x] = out.splice(from, 1); out.splice(to, 0, x);
  return out;
}

/** 블록 메뉴의 "앞으로"(dir −1)·"뒤로"(dir +1): n곳 가운데 i번째(0부터)가 갈 자리. 갈 수 없으면 null */
export function stepTarget(n, i, dir) {
  const j = i + (dir < 0 ? -1 : 1);
  return Number.isInteger(i) && i >= 0 && i < n && j >= 0 && j < n ? j : null;
}

/**
 * 끄는 블록을 놓을 자리(새 목록에서의 차례, 0부터). centers: 타임라인 블록 가운데의 세로 자리(일정 순서), from: 끄는 블록의 차례, y: 손가락(포인터)의 세로 자리.
 * 끄는 블록을 뺀 나머지 가운데 가운데가 y보다 위에 있는 블록 수가 곧 새 차례다
 */
export function dropIndex(centers = [], from, y) {
  let n = 0;
  centers.forEach((c, i) => { if (i !== from && Number.isFinite(c) && c < y) n += 1; });
  return n;
}

/**
 * 끌기를 놓았을 때 할 일. from·to: 타임라인 안의 차례(to는 dropIndex), overDay: 손가락 아래 날짜 칩의 날짜 번호(없으면 null), curDay: 지금 보는 날짜 번호,
 * canReorder: 하루 안 순서를 바꿀 수 있는가(메인 수립자와 연결 전 기기. 1판 S4의 위로·아래로도 메인만), canMove: 다른 날로 옮길 수 있는가(메인, 서브는 제안).
 * 돌려주는 값: {kind: "move", day} | {kind: "reorder", from, to} | null(아무것도 하지 않음)
 */
export function dropAction({ from, to = null, overDay = null, curDay = null, canReorder = false, canMove = false } = {}) {
  if (overDay != null) return canMove && overDay !== curDay ? { kind: "move", day: overDay } : null;
  if (to == null || !canReorder || to === from) return null;
  return { kind: "reorder", from, to };
}

/**
 * 그날 직접 배치한 장소(plan.days[date], 1판 S4의 날짜 열)의 차례를 새 일정 순서(order)에 맞춘다. order에 있는 장소가 차지하던 자리에 order의 차례대로 다시 넣고,
 * order에 없는 장소(시간이 모자라 날짜에 들지 못했지만 그날에 배치해 둔 곳)는 제자리에 둔다. 직접 배치하지 않은 장소를 새로 배치하지는 않는다.
 * 그날 배치가 일정 순서와 같은 장소들이면 1판의 위로·아래로(moveInDay)와 같은 결과다. 바뀐 것이 없으면 원래 객체를 돌려준다
 */
export function reorderPinned(days = {}, date, order = []) {
  const pinned = (days && days[date]) || [];
  if (!pinned.length) return days;
  const rank = new Map(order.map((id, i) => [id, i]));
  const sorted = pinned.filter((id) => rank.has(id)).sort((a, b) => rank.get(a) - rank.get(b));
  let k = 0;
  const next = pinned.map((id) => (rank.has(id) ? sorted[k++] : id));
  return next.every((id, i) => id === pinned[i]) ? days : { ...days, [date]: next };
}

/** 장소를 직접 배치한 날짜(plan.days에서 그 장소가 든 날). 없으면 null(일정 생성이 날짜를 정한 장소) */
export function pinnedDate(days = {}, id) {
  for (const [date, ids] of Object.entries(days || {})) if (Array.isArray(ids) && ids.includes(id)) return date;
  return null;
}
/**
 * 블록 메뉴의 "고른 곳은 두고 날짜만 풀기"(D-078 E19, 1판 S4의 "미배치로 ✕") 줄. 1판처럼 직접 배치한 장소(plan.days)만 풀 수 있다.
 * pinned: 직접 배치한 날짜(pinnedDate), locked: 잠근 장소(다시 만들어도 그 날에 둔다. 날짜만 풀어도 그 날에 남으므로 먼저 잠금을 풀게 한다. 1판의 잠금은 일정표에, 미배치로는 배치 화면에 따로 있었다),
 * propose: 서브 수립자(제안으로 보낸다), busy: 일정을 만드는 중. 돌려주는 값: {label, sub, disabled}
 */
export function unpinView({ pinned = null, locked = false, propose = false, busy = false } = {}) {
  const label = propose ? "날짜만 풀기 제안" : "고른 곳은 두고 날짜만 풀기";
  if (!pinned) return { label, sub: "날짜를 직접 정하지 않은 장소입니다. 일정을 만들 때 날짜가 정해집니다", disabled: true };
  if (locked) return { label, sub: propose ? "잠근 장소입니다. 메인 수립자가 잠금을 풀어야 날짜를 풀 수 있습니다" : "잠근 장소입니다. 잠금을 풀어야 날짜를 풀 수 있습니다", disabled: true };
  return { label, sub: propose ? "고른 장소에 두고 날짜 지정만 풀자고 제안합니다" : "고른 장소에 두고 날짜 지정만 풉니다. 일정은 그대로입니다", disabled: !!busy };
}

/**
 * 하루만 다시 계산한 일정(newDay: E4 generate가 그날 하루로 만든 결과)을 전체 일정에 넣는다. 그날의 도시 사이 이동(intercity, 당일치기 날은 돌아오는 이동 intercityBack도)은 그대로 두고,
 * 새로 시간이 모자라 빠진 장소는 날짜에 들지 못한 장소(overflow)에 "시간 부족"으로 더한다. 다른 날과 이미 있던 overflow는 그대로다
 */
export function mergeDay(itinerary, date, newDay) {
  if (!itinerary || !newDay) return itinerary;
  const days = (itinerary.days || []).map((d) => (d.date === date ? { ...newDay, ...keepLegs(d) } : d));
  const placed = new Set(((newDay.items || []).filter((x) => x && x.kind === "place")).map((x) => x.id));
  const over = (itinerary.overflow || []).filter((o) => o && !placed.has(o.id));
  const have = new Set(over.map((o) => o.id));
  for (const id of newDay.overflow || []) if (!have.has(id)) { over.push({ id, reason: "시간 부족" }); have.add(id); }
  return { ...itinerary, days, overflow: over };
}

/** 날짜에 들지 못한 이유(E4 4절 8항)를 알림 글의 앞말로: "끼니 칸이 모자람"(식당이 그날의 끼니 칸보다 많다, D-100)은 "그날의 끼니 칸이 차서", "영업시간에 맞는 자리 없음"(그날 영업이 끝난 뒤에만 닿는다, D-110)은 "영업시간에 맞는 자리가 없어", 그 밖에는 "시간이 모자라" */
export const outWhy = (reason) => (reason === "끼니 칸이 모자람" ? "그날의 끼니 칸이 차서" : reason === "영업시간에 맞는 자리 없음" ? "영업시간에 맞는 자리가 없어" : reason === "해가 지기 전에 갈 자리 없음" ? "해가 지기 전에 갈 자리가 없어" : "시간이 모자라"); // 뒤의 것은 daymodel.reasonKo가 자연·해변에 바꿔 준 글(D-114)

/**
 * 수정 뒤 알림 글(T-097, D-094. 문서 03 2판 4.3: 알림에 수정으로 들어온 곳, 옮겨진 곳, 빠진 곳의 이름을 적는다).
 * head: 한 일(예: "…을(를) 일정에서 뺐습니다."), r: controller.applyEdit이 돌려준 값 {entered: [{id, date}], moved: [{id, from, to}], lost: [id], landed}(없으면 head만),
 * nameOf(id), dayNo(date), ifOut: 수정한 곳 자신이 날짜에 들지 못했을 때(landed가 false) 덧붙일 글,
 * whyOf(id): 빠진 곳이 날짜에 들지 못한 이유(일정의 overflow[].reason. 없으면 시간 부족으로 적는다, D-100).
 * 이름은 두 곳까지 적고 나머지는 "외 N곳"으로 줄인다
 */
export function editNotice(head, r, { nameOf = (id) => id, dayNo = () => 0, ifOut = "", whyOf = () => "" } = {}) {
  if (!r) return head;
  const names = (ids) => { const a = ids.map(nameOf); return a.length > 2 ? `${a.slice(0, 2).join(", ")} 외 ${a.length - 2}곳` : a.join(", "); };
  const group = (rows, key) => { const m = new Map(); for (const x of rows || []) { const k = x[key]; if (!m.has(k)) m.set(k, []); m.get(k).push(x.id); } return [...m]; };
  const out = [head];
  if (r.landed === false && ifOut) out.push(ifOut);
  for (const [date, ids] of group(r.entered, "date")) out.push(`${dayNo(date)}일째의 빈 시간에 ${josa(names(ids), ["이", "가"])} 들어왔습니다.`);
  for (const [date, ids] of group(r.moved, "to")) out.push(`${josa(names(ids), ["은", "는"])} ${dayNo(date)}일째로 옮겨졌습니다.`);
  for (const [why, ids] of group((r.lost || []).map((id) => ({ id, why: outWhy(whyOf(id)) })), "why")) out.push(`${josa(names(ids), ["은", "는"])} ${why} 날짜에 들지 못한 장소로 갔습니다.`);
  return out.join(" ");
}
