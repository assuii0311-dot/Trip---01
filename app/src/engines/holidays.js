// 스페인 전국 공휴일(D-114). DOM과 네트워크를 모르는 순수 계산이다. 일정에는 쓰지 않고 날의 머리에 알리는 데만 쓴다.
// 넣은 날: 해마다 날짜가 같은 9일과 성금요일. 자치주·도시마다 다른 공휴일(성목요일, 부활절 월요일, 지역 축일)과 일요일과 겹친 공휴일의 대체일은 넣지 않는다(자치주가 정한다).

/** 날짜가 같은 전국 공휴일: "MM-DD" → 이름 */
export const FIXED_HOLIDAYS = {
  "01-01": "새해 첫날", "01-06": "주현절", "05-01": "노동절", "08-15": "성모 승천 대축일", "10-12": "스페인 국경일",
  "11-01": "모든 성인의 날", "12-06": "헌법의 날", "12-08": "원죄 없는 잉태 대축일", "12-25": "성탄절",
};

/** 그 해의 부활절(그레고리력, 이름 없는 그레고리 계산법). 돌려주는 값: "YYYY-MM-DD" */
export function easter(year) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** 그날이 전국 공휴일이면 이름, 아니면 null. iso: "YYYY-MM-DD" */
export function holidayOn(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || "")); if (!m) return null;
  const fixed = FIXED_HOLIDAYS[`${m[2]}-${m[3]}`]; if (fixed) return fixed;
  const [ey, em, ed] = easter(Number(m[1])).split("-").map(Number);
  const gf = new Date(Date.UTC(ey, em - 1, ed - 2)).toISOString().slice(0, 10); // 성금요일 = 부활절 이틀 전
  return iso === gf ? "성금요일" : null;
}
