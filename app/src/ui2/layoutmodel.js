// 2판 넓은 화면 배치(T-078 9단계). 문서 04 2판 4절: 가로 1024px 이상은 3열(왼쪽 지도·경로·날짜, 가운데 그날 타임라인 또는 모드의 목록, 오른쪽 장소 설명과 비용,
// 모드 구분 단추는 위 가운데), 600~1023px은 2열(왼쪽 지도, 오른쪽 시트 내용). 문서 03 2판 4.2: 장소 설명은 넓은 화면에서 오른쪽 열에만 띄운다.
// 순수 함수만 있다(DOM과 네트워크를 모른다). 테스트는 tests/app/ui2_layout.test.js. 열 너비는 기준 시안 B1의 데스크톱(340px · 나머지 · 420px)을 화면 폭에 맞춰 늘이고 줄인 값이다.

export const WIDE2_MIN = 600; // 이 폭부터 2열
export const WIDE3_MIN = 1024; // 이 폭부터 3열
/** 3열의 가운데 열(타임라인·목록)이 가질 최소 폭. 추정: 폰 시트의 내용 폭(390 − 좌우 여백 32 = 358px)과 비슷하게 둔다 */
export const MID_MIN = 360;

/** 화면 폭에 따른 배치: "phone"(600px 미만, 지도 + 아래 시트), "two"(2열), "three"(3열) */
export function layoutOf(width) {
  const w = Number(width) || 0;
  return w >= WIDE3_MIN ? "three" : w >= WIDE2_MIN ? "two" : "phone";
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * 열의 자리(px, 정수). phone이면 null.
 * two: {layout, pad, gap, panel, map} — 오른쪽 시트 판의 폭(panel)과 왼쪽 지도의 폭(map). 판은 화면 오른쪽에서 pad만큼 띄운다.
 * three: {layout, pad, gap, left, mid, right} — 왼쪽(지도·날짜), 가운데(시트), 오른쪽(장소 설명·비용) 열의 폭. 가운데가 MID_MIN보다 좁아지면 양옆을 줄인다(최소 260·300)
 */
export function columns(width) {
  const w = Math.round(Number(width) || 0), layout = layoutOf(w);
  if (layout === "phone") return null;
  if (layout === "two") {
    const pad = 12, gap = 12;
    const panel = Math.round(clamp(w * 0.46, 340, 460));
    return { layout, pad, gap, panel, map: Math.max(0, w - panel - pad - gap) };
  }
  const pad = w < 1200 ? 16 : 24, gap = w < 1200 ? 12 : 18;
  const avail = w - 2 * pad - 2 * gap;
  let left = clamp(w * 0.27, 280, 420), right = clamp(w * 0.3, 320, 460);
  const short = MID_MIN - (avail - left - right);
  if (short > 0) { // 가운데가 모자라면 양옆에서 폭에 비례해 덜어 낸다
    const room = (left - 260) + (right - 300);
    const k = room > 0 ? Math.min(1, short / room) : 0;
    left -= (left - 260) * k; right -= (right - 300) * k;
  }
  left = Math.round(left); right = Math.round(right);
  return { layout, pad, gap, left, mid: Math.max(0, avail - left - right), right };
}

/**
 * 넓은 화면에서 내용이 놓이는 자리. view: {mode: "plan"|"places"|"stay", trip: 여행 만들기·고치기 시트가 열렸나, hasTrip: 여행(기간과 여행지)이 있나}.
 * 돌려주는 값:
 *  seg: 모드 구분 단추 — "sheet"(시트 맨 위, 폰·2열) | "top"(화면 위 가운데, 3열)
 *  dates: 날짜 띠 — "sheet"(시트 안) | "left"(3열 왼쪽 열, 지도 아래. 일정 모드에서만) | null(그리지 않음)
 *  place: 장소 설명 — "inline"(블록·줄 바로 아래) | "right"(3열 오른쪽 열)
 *  cost: 예상 비용 — "sheet"(개요의 한 줄) | "right"(3열 오른쪽 열)
 *  alts: 숙박 모드의 전체 일정 대안 — "sheet" | "right"(3열 오른쪽 열)
 *  right: 3열의 오른쪽 열을 그리나. trip: 여행 시트를 3열 오른쪽 자리에 두고 지도가 왼쪽·가운데를 함께 쓰나(여행지 고르기 지도를 넓게)
 */
export function slotsFor(layout, { mode = "plan", trip = false, hasTrip = true } = {}) {
  const base = { seg: "sheet", dates: "sheet", place: "inline", cost: "sheet", alts: "sheet", right: false, trip: false };
  if (layout !== "three") return base;
  if (trip || !hasTrip) return { ...base, seg: "top", dates: null, trip: true };
  return { seg: "top", dates: mode === "plan" ? "left" : null, place: "right", cost: "right", alts: mode === "stay" ? "right" : "sheet", right: true, trip: false };
}
