// 해 뜨는 시각과 지는 시각(E4 4절 6항, D-114). DOM과 네트워크를 모르는 순수 계산이다.
// 식: NOAA의 태양 위치 근사식(General Solar Position Calculations). 대기 굴절과 해의 반지름을 넣은 천정각 90.833도를 쓴다. 오차는 몇 분 안이다(추정).

const RAD = Math.PI / 180;
/** 카나리아 제도로 보는 경도(도). 본토의 서쪽 끝(갈리시아, 약 -9.3도)과 카나리아의 동쪽 끝(약 -13.3도) 사이의 값이다 */
export const CANARY_LON = -12;

/** 그 달의 마지막 일요일(UTC 날짜의 일) */
const lastSunday = (y, m) => { const d = new Date(Date.UTC(y, m, 0)); return d.getUTCDate() - d.getUTCDay(); };
/**
 * 스페인의 시계가 UTC보다 앞서는 분(그날 낮 기준). 카나리아는 UTC+0(여름 +1), 나머지(본토, 발레아레스, 세우타, 멜리야)는 UTC+1(여름 +2).
 * 여름 시간은 3월 마지막 일요일부터 10월 마지막 일요일 전날까지다(유럽 연합 규칙. 바뀌는 날은 새벽에 바뀌므로 3월의 그 일요일은 여름 시간, 10월의 그 일요일은 겨울 시간으로 본다)
 */
export function spainOffsetMin(lon, iso) {
  const [y, m, d] = String(iso).split("-").map(Number);
  const key = m * 100 + d, summer = key >= 300 + lastSunday(y, 3) && key < 1000 + lastSunday(y, 10);
  return (lon < CANARY_LON ? 0 : 60) + (summer ? 60 : 0);
}

/**
 * 해 뜨는 시각과 지는 시각. lat·lon: 도(동경이 +), iso: "YYYY-MM-DD".
 * 돌려주는 값: {rise, set}(그 지점의 시계 시각, 자정부터의 분. 정수) 또는 null(입력이 잘못됐거나 해가 뜨지 않거나 지지 않는 날)
 */
export function sunTimes(lat, lon, iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
  if (!m || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const y = Number(m[1]), doy = Math.round((Date.UTC(y, Number(m[2]) - 1, Number(m[3])) - Date.UTC(y, 0, 1)) / 86400000) + 1;
  const g = 2 * Math.PI / 365 * (doy - 1); // 한 해 안의 자리(라디안), 낮 12시 기준
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g)); // 균시차(분)
  const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g); // 적위(라디안)
  const c = Math.cos(90.833 * RAD) / (Math.cos(lat * RAD) * Math.cos(dec)) - Math.tan(lat * RAD) * Math.tan(dec);
  if (c < -1 || c > 1) return null;
  const ha = Math.acos(c) / RAD, off = spainOffsetMin(lon, iso);
  return { rise: Math.round(720 - 4 * (lon + ha) - eq + off), set: Math.round(720 - 4 * (lon - ha) - eq + off) };
}
