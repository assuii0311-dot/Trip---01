// 영업시간 참고값 읽기(E4 4절 6항, D-099). OSM opening_hours와 Wikivoyage hours 글을 요일·기간별 시간대로 옮긴다.
// DOM과 네트워크를 모르는 순수 함수다. 글은 참고값이라 읽은 결과도 참고값이다(D-021 ①). 읽지 못한 글은 null로 돌려주고 화면은 원문을 그대로 보인다.

/** 요일 이름 → 0(일)~6(토). 영어·스페인어의 이름과 줄임 */
const DAY_WORDS = {
  mon: 1, monday: 1, mondays: 1, lun: 1, lunes: 1,
  tue: 2, tues: 2, tuesday: 2, tuesdays: 2, martes: 2,
  wed: 3, wednesday: 3, wednesdays: 3, mie: 3, "mié": 3, miercoles: 3, "miércoles": 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4, thursdays: 4, jue: 4, jueves: 4,
  fri: 5, friday: 5, fridays: 5, vie: 5, viernes: 5,
  sat: 6, saturday: 6, saturdays: 6, sab: 6, "sáb": 6, sabado: 6, "sábado": 6, sabados: 6, "sábados": 6,
  sun: 0, sunday: 0, sundays: 0, dom: 0, domingo: 0, domingos: 0,
};
/** OSM의 두 글자 요일. 원문에서 대문자로 시작할 때만 요일로 본다(we, tu, su 같은 보통 낱말과 가르기 위해) */
const DAY_CODE2 = { mo: 1, tu: 2, we: 3, th: 4, fr: 5, sa: 6, su: 0 };
/** 스페인어 한 글자 요일(L-V, M-D). 범위로 쓰였거나 바로 뒤에 시각이 올 때만 읽는다 */
const DAY_ES1 = { l: 1, m: 2, x: 3, j: 4, v: 5, s: 6, d: 0 };
const MONTH_WORDS = {
  jan: 1, january: 1, ene: 1, enero: 1, feb: 2, february: 2, febrero: 2, mar: 3, march: 3, marzo: 3, apr: 4, april: 4, abr: 4, abril: 4,
  may: 5, mayo: 5, jun: 6, june: 6, junio: 6, jul: 7, july: 7, julio: 7, aug: 8, august: 8, ago: 8, agosto: 8,
  sep: 9, sept: 9, september: 9, septiembre: 9, setiembre: 9, oct: 10, october: 10, octubre: 10, nov: 11, november: 11, noviembre: 11, dec: 12, december: 12, dic: 12, diciembre: 12,
};
const MONTH_LAST = [0, 31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
/** 날짜로 옮길 수 없는 기간의 이름(계절, 부활절, 성수기). 경우마다 따로 계산해 가장 짧은 시간대를 쓴다(D-099 ②가) */
const SEASON_WORDS = { summer: "summer", verano: "summer", winter: "winter", invierno: "winter", spring: "spring", primavera: "spring", autumn: "autumn", fall: "autumn", "otoño": "autumn", easter: "easter" };
const SEASON_PHRASE = [[/^(?:semana santa|holy week)/, "easter"], [/^(?:high season|temporada alta)/, "high"], [/^(?:low season|temporada baja)/, "low"]];
const DAILY_RE = /^(?:every\s?day|todos los d[ií]as|cada d[ií]a|daily|diario|diariamente)(?![a-zà-ÿ])/;
const WEEKEND_RE = /^(?:fin(?:es)? de semana|weekends?)(?![a-zà-ÿ])/, WEEKDAY_RE = /^(?:d[ií]as? laborables?|laborables|weekdays?)(?![a-zà-ÿ])/;
const HOLIDAY_RE = /^(?:(?:public|bank|national) holidays?|d[ií]as? festivos?|festivos?|feriados?|holidays?)(?![a-zà-ÿ])/;
/** 관람 시간이 아닌 글의 머리말: 매표소, 공연, 미사, 안내 관람, 부속 시설. 다음 구분(; 또는 문장 끝)까지 읽지 않는다 */
const SKIP_RE = /^(?:box office|ticket office|ticket ofc|tickets|call cent(?:re|er)|light show|video mapping|cable car|hours of worship|worship|horario de misas?|misas?|mass(?:es)?|visitas guiadas|guided|tours?|shows?|kitchen)(?![a-zà-ÿ])/;
const CLOSED_WORDS = new Set(["closed", "off", "cerrado", "cerrada", "cerrados", "cerradas", "cierra", "cierran"]);
const EXCEPT_WORDS = new Set(["except", "excepto", "salvo", "excluding"]);
const LIST_WORDS = new Set(["and", "y", "e"]), RANGE_WORDS = new Set(["to", "a", "al", "through", "thru", "hasta", "till", "until"]);
/** 괄호 안에서 뜻 없이 지나가는 낱말(계절만, 쉬는 요일만 적은 괄호를 가려낼 때) */
const FILLER = new Set(["horario", "de", "del", "el", "la", "los", "las", "in", "the", "on", "approx", "from", "desde", "open", "abierto"]);
/** OSM 따옴표 주석이 부속 시설을 가리키면 그 규칙을 버린다 */
const FACILITY_RE = /\b(?:bar|parking|kitchen|cocina|shop|tienda|restaurant|restaurante|caf[eé]|cafeter[ií]a)\b/;
const MAY_VERB = /^may\s+(?:vary|be|change|close|differ|apply|have|not|also)\b/;
/** 요일만 적은 글("Tue-Sun", "Thu mornings", "open on weekends")에서 요일과 함께 올 수 있는 낱말 */
const DAYS_ONLY_WORDS = new Set(["open", "only", "morning", "mornings", "evening", "evenings", "night", "nights", "every", "on", "in", "the", "abierto"]);
/** 다음 시간대를 이보다 오래 기다려야 하면, 지금 열려 있는 시간대에 그대로 넣는다(추정. E4 4절 6항) */
export const HOURS_WAIT_MAX = 90;

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

/** 시각 하나를 읽는다. 돌려주는 값: {min, len, strong(분이나 단위가 붙었는가), pm, h} 또는 null */
function readTime(low, i, allowHHMM = false) {
  const rest = low.slice(i);
  let m = /^(?:noon|midday|mediod[ií]a)(?![a-zà-ÿ])/.exec(rest); if (m) return { min: 720, len: m[0].length, strong: true, h: 12, sfx: "word" };
  m = /^(?:midnight|medianoche)(?![a-zà-ÿ])/.exec(rest); if (m) return { min: 1440, len: m[0].length, strong: true, h: 24, sfx: "word" };
  if (allowHHMM) { m = /^([01]\d|2[0-4])([0-5]\d)(?!\d)/.exec(rest); if (m) return { min: Number(m[1]) * 60 + Number(m[2]), len: m[0].length, strong: true, h: Number(m[1]), sfx: "" }; }
  m = /^(\d{1,2})(?:\s?[:.h]\s?(\d{1,2}))?(?!\d)(?:\s*(a\.?m\.?|p\.?m\.?|horas|hrs?|h)(?![a-zà-ÿ]))?/.exec(rest);
  if (!m) return null;
  let h = Number(m[1]); const mm = m[2] != null ? Number(m[2]) : 0; const sfx = (m[3] || "").replace(/\./g, "");
  if (h > 24 || mm > 59) return null;
  if (sfx === "pm" && h < 12) h += 12; else if (sfx === "am" && h === 12) h = 0;
  return { min: h * 60 + mm, len: m[0].length, strong: m[2] != null || !!sfx, h, sfx };
}

/** 시간대 하나("10:00-14:00", "de 16 a 19 h", "11AM-2PM")를 읽는다. 한쪽에는 분이나 단위가 있어야 한다. 돌려주는 값: {o, c, len} 또는 null */
function readRange(low, i) {
  const a = readTime(low, i); if (!a) return null;
  const sep = /^\s*(?:-|~|to|a las|a|al|till|til|until|hasta)\s*/.exec(low.slice(i + a.len)); if (!sep) return null;
  if (/^[a-zà-ÿ]/.test(sep[0].trim()) && !/^\s/.test(sep[0])) return null; // 낱말 구분(to, a)은 앞에 빈칸이 있어야 한다
  const j = i + a.len + sep[0].length; const b = readTime(low, j, true); if (!b) return null;
  if (!a.strong && !b.strong) return null;
  let o = a.min, c = b.min;
  if (b.sfx === "pm" && !a.sfx && a.h < 12 && a.min + 720 < c) o += 720; // "1-5pm"
  if (a.sfx === "word" && a.min === 1440) o = 0; // 자정부터
  if (o >= 1440) return null;
  if (c <= o) c += 1440; // 자정을 넘는 마감
  if (c - o > 1440) return null;
  return { o, c, len: j + b.len - i };
}

const WORD_RE = /^[a-zà-ÿ]+(?:'[a-zà-ÿ]+)?/;
const monthAt = (low, i) => { const m = WORD_RE.exec(low.slice(i)); return m && MONTH_WORDS[m[0]] ? { m: MONTH_WORDS[m[0]], len: m[0].length, word: m[0] } : null; };

/** 글을 토큰으로 자른다(낱말, 시각, 구분 기호) */
function scan(text) {
  const src = String(text).normalize("NFC").replace(/[\u2010-\u2015\u2212]/g, "-").replace(/\u00a0/g, " ");
  const low = src.toLowerCase(); const out = []; let par = 0;
  const push = (t) => { t.par = par; out.push(t); };
  const pushRS = () => { const l = out[out.length - 1]; if (!(l && l.t === "RS" && l.par === par)) push({ t: "RS" }); }; // 이어진 범위 기호("jul-mid-sep")는 하나로
  let es1 = false; // 스페인어 한 글자 요일 범위(L-V)가 나온 글인가
  for (let i = 0; i < low.length;) {
    const ch = low[i], rest = low.slice(i); let m;
    if (/\s/.test(ch)) { i++; continue; }
    if ((m = /^(?:https?:\/\/|www\.)\S+/.exec(rest))) { i += m[0].length; continue; }
    if (ch === '"') { const e = low.indexOf('"', i + 1); if (e > i) { push({ t: "CMT", text: low.slice(i + 1, e) }); i = e + 1; continue; } i++; continue; }
    if (ch === "(" || ch === "[") { par++; out.push({ t: "PO", par }); i++; continue; }
    if (ch === ")" || ch === "]") { if (par > 0) { out.push({ t: "PC", par }); par--; } i++; continue; }
    if ((m = /^(?:24\s*\/\s*7|24\s*(?:horas|hours|hrs?|h)(?![a-zà-ÿ])|always open|open 24)/.exec(rest))) { push({ t: "TR", o: 0, c: 1440 }); i += m[0].length; continue; }
    if (/\d/.test(ch) || /^(?:noon|midday|midnight|mediod|medianoche)/.test(rest)) {
      const r = readRange(low, i); if (r) { push({ t: "TR", o: r.o, c: r.c }); i += r.len; continue; }
      // "1-31 aug", "25-26 dec": 한 달 안의 날짜 범위
      if ((m = /^(\d{1,2})\s*-\s*(\d{1,2})\s+(?:de\s+)?(?=[a-zà-ÿ])/.exec(rest))) { const mo = monthAt(low, i + m[0].length); if (mo && Number(m[1]) <= 31 && Number(m[2]) <= 31) { push({ t: "MR", a: [mo.m, Number(m[1])], b: [mo.m, Number(m[2])] }); i += m[0].length + mo.len; continue; } }
      // "1 sep", "25 dec", "1 de junio": 날짜가 달 앞에 온다
      if ((m = /^(\d{1,2})(?:st|nd|rd|th)?\s+(?:de\s+)?(?=[a-zà-ÿ])/.exec(rest))) { const mo = monthAt(low, i + m[0].length); if (mo && Number(m[1]) >= 1 && Number(m[1]) <= 31 && !MAY_VERB.test(low.slice(i + m[0].length))) { push({ t: "M", m: mo.m, d: Number(m[1]) }); i += m[0].length + mo.len; continue; } }
      const tm = readTime(low, i); if (tm && tm.strong) { push({ t: "TM" }); i += tm.len; continue; }
      // 분 없는 시각 범위("Mon-Sat 10-13 and 16-19"): 요일이나 시간대 바로 뒤에서만 읽는다(날짜 범위와 헷갈리지 않게)
      if ((m = /^(\d{1,2})\s*-\s*(\d{1,2})(?![:.]?\d)/.exec(rest))) {
        const l = out[out.length - 1], l2 = out[out.length - 2], a = Number(m[1]), b = Number(m[2]);
        const monthNext = /^\s*(?:de\s+)?/.exec(low.slice(i + m[0].length)); const isMonth = !!monthAt(low, i + m[0].length + monthNext[0].length);
        if (!isMonth && a < b && b <= 24 && l && l.par === par && (l.t === "D" || l.t === "TR" || ((l.t === "LS" || l.t === "COMMA") && l2 && l2.t === "TR"))) { push({ t: "TR", o: a * 60, c: b * 60 }); i += m[0].length; continue; }
      }
      m = /^\d+/.exec(rest); push({ t: "NUM" }); i += m[0].length; continue;
    }
    if (/[a-zà-ÿ]/.test(ch)) {
      if (i > 0 && /[a-zà-ÿ\d]/.test(low[i - 1])) { m = WORD_RE.exec(rest); push({ t: "W", w: m[0] }); i += m[0].length; continue; } // 낱말 가운데("5th")
      if ((m = DAILY_RE.exec(rest))) { push({ t: "D", set: ALL_DAYS.slice() }); i += m[0].length; continue; }
      if ((m = WEEKEND_RE.exec(rest))) { push({ t: "D", set: [6, 0] }); i += m[0].length; continue; }
      if ((m = WEEKDAY_RE.exec(rest))) { push({ t: "D", set: [1, 2, 3, 4, 5] }); i += m[0].length; continue; }
      if ((m = HOLIDAY_RE.exec(rest))) { push({ t: "D", set: [], ph: true }); i += m[0].length; continue; }
      if ((m = SKIP_RE.exec(rest))) { push({ t: "SKIP" }); i += m[0].length; continue; }
      const sp = SEASON_PHRASE.find(([re]) => re.test(rest)); if (sp) { push({ t: "SW", name: sp[1] }); i += sp[0].exec(rest)[0].length; continue; }
      // 스페인어 한 글자 요일: "L-V 10:00", "M a D:", "S 11:00", "D y festivos 11:00"
      // 영어 한 글자 요일이 섞인 범위: "M-Sa", "M-F", "Tu-F"
      if ((m = /^m\s*-\s*(sat|sun|fri|thu|wed|sa|su|fr|th|we|f|w)(?![a-zà-ÿ])/.exec(rest)) && src[i] === "M") { const e = { f: 5, w: 3 }[m[1]] ?? DAY_WORDS[m[1]] ?? DAY_CODE2[m[1]]; push({ t: "D", set: dayRange(1, e) }); i += m[0].length; continue; }
      if ((m = /^(tue|wed|thu|tu|we|th|w)\s*-\s*f(?![a-zà-ÿ])/.exec(rest)) && /^[A-Z]/.test(src[i])) { const b0 = { w: 3 }[m[1]] ?? DAY_WORDS[m[1]] ?? DAY_CODE2[m[1]]; push({ t: "D", set: dayRange(b0, 5) }); i += m[0].length; continue; }
      if ((m = /^([lmxjvsd])\s*(?:-|a)\s*([lmxjvsd])(?=\s*[:\d])/.exec(rest)) && /^[LMXJVSD]/.test(src[i])) { es1 = true; push({ t: "D", set: dayRange(DAY_ES1[m[1]], DAY_ES1[m[2]]) }); i += m[0].length; continue; }
      if (es1 && (m = /^([lmxjvsd])(?=\s+(?:y\s+festivos\s+)?\d{1,2}[:.h])/.exec(rest)) && /^[LMXJVSD]/.test(src[i]) && !/[a-zà-ÿ]/.test(low[i + 1] || "")) { push({ t: "D", set: [DAY_ES1[m[1]]] }); i += 1; continue; }
      m = WORD_RE.exec(rest); const w = m[0];
      if (MONTH_WORDS[w] && !(w === "may" && MAY_VERB.test(rest))) {
        let len = w.length, d = null; const after = low.slice(i + len);
        // "sep 1-15": 한 달 안의 날짜 범위
        const r2 = /^\s+(\d{1,2})\s*-\s*(\d{1,2})(?![:.]\d|\d|\s*(?:am|pm|h|hrs?|horas)(?![a-zà-ÿ])|\s*[a-zà-ÿ])/.exec(after);
        if (r2 && Number(r2[1]) <= 31 && Number(r2[2]) <= 31 && Number(r2[1]) <= Number(r2[2])) { push({ t: "MR", a: [MONTH_WORDS[w], Number(r2[1])], b: [MONTH_WORDS[w], Number(r2[2])] }); i += len + r2[0].length; continue; }
        const d2 = /^\s*(\d{1,2})(?:st|nd|rd|th)?(?![:.]\d|\d|\s*(?:am|pm|h|hrs?|horas)(?![a-zà-ÿ]))/.exec(after);
        if (d2 && Number(d2[1]) >= 1 && Number(d2[1]) <= 31) { d = Number(d2[1]); len += d2[0].length; }
        push({ t: "M", m: MONTH_WORDS[w], d, amb: w === "mar" && d == null }); i += len; continue;
      }
      if (DAY_WORDS[w] != null) { push({ t: "D", set: [DAY_WORDS[w]] }); i += w.length; continue; }
      if (w.length === 2 && DAY_CODE2[w] != null && /^[A-Z]/.test(src[i])) { push({ t: "D", set: [DAY_CODE2[w]] }); i += 2; continue; }
      if ((w === "ph" || w === "sh") && /^[A-Z]{2}/.test(src.slice(i))) { push({ t: "D", set: [], ph: true }); i += 2; continue; }
      if (SEASON_WORDS[w]) { push({ t: "SW", name: SEASON_WORDS[w] }); i += w.length; continue; }
      if (CLOSED_WORDS.has(w)) { push({ t: "CLOSED" }); i += w.length; continue; }
      if (EXCEPT_WORDS.has(w)) { push({ t: "EXCEPT" }); i += w.length; continue; }
      if (LIST_WORDS.has(w)) { push({ t: "LS" }); i += w.length; continue; }
      if (RANGE_WORDS.has(w)) { pushRS(); i += w.length; continue; }
      if (w === "mid" || w === "early" || w === "late") { i += w.length; continue; } // "mid-Sep": 날짜를 모르는 꾸밈말은 지나간다
      push({ t: "W", w }); i += w.length; continue;
    }
    if (ch === ";") push({ t: "SEMI" });
    else if (ch === "." && (i + 1 >= low.length || /\s/.test(low[i + 1]))) push({ t: "SEMI" }); // 문장 끝
    else if (ch === ",") push({ t: "COMMA" });
    else if (ch === "-") pushRS();
    else if (ch === "&" || ch === "+") push({ t: "LS" });
    i++;
  }
  return { tokens: out, low };
}

function dayRange(a, b) { const out = [a]; for (let d = a; d !== b;) { d = (d + 1) % 7; out.push(d); } return out; }

/** 토큰을 묶는다: 요일 범위·나열 → DAYS, 달·날짜 범위·나열 → SEASON, 계절 이름 → SEASON(variant) */
function merge(tokens, low) {
  const spanish = /(?:^|[^a-zà-ÿ])(?:lun|lunes|dom|domingos?|s[aá]b|s[aá]bados?|jue|jueves|vie|viernes|mi[eé]|mi[eé]rcoles|martes)(?![a-zà-ÿ])/.test(low);
  // "mar": 옆이 요일이면 화요일(martes), 달이면 3월. 둘 다 아니면 글에 스페인어 요일이 있을 때만 화요일
  const near = (i, dir) => { for (let k = i + dir; k >= 0 && k < tokens.length; k += dir) { const t = tokens[k]; if (t.t === "RS" || t.t === "LS" || t.t === "COMMA") continue; return t.par === tokens[i].par ? t : null; } return null; };
  tokens.forEach((t, i) => {
    if (t.t !== "M" || !t.amb) return;
    const a = near(i, -1), b = near(i, 1); const isDay = (x) => x && x.t === "D" && !x.ph, isMon = (x) => x && (x.t === "M" || x.t === "MR") && !x.amb;
    const adjPrev = tokens[i - 1] && (tokens[i - 1].t === "RS" || tokens[i - 1].t === "LS"), adjNext = tokens[i + 1] && (tokens[i + 1].t === "RS" || tokens[i + 1].t === "LS");
    let day = spanish;
    if ((adjPrev && isMon(a)) || (adjNext && isMon(b)) || isMon(tokens[i - 1]) || isMon(tokens[i + 1])) day = false;
    else if ((adjPrev && isDay(a)) || (adjNext && isDay(b))) day = true;
    if (day) { t.t = "D"; t.set = [2]; delete t.m; }
  });
  const out = []; const same = (a, b) => a && b && a.par === b.par;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.t === "D") {
      const set = new Set(t.set); let ph = !!t.ph, last = t.set.length === 1 ? t.set[0] : null, j = i + 1;
      for (;;) {
        const n = tokens[j], n2 = tokens[j + 1];
        if (n && n.t === "RS" && n2 && n2.t === "D" && n2.set.length === 1 && last != null && same(t, n2)) { for (const d of dayRange(last, n2.set[0])) set.add(d); last = null; j += 2; continue; }
        let k = j; while (tokens[k] && (tokens[k].t === "COMMA" || tokens[k].t === "LS") && same(t, tokens[k])) k++;
        const nx = tokens[k];
        if (nx && nx.t === "D" && same(t, nx) && k - j <= 2) { for (const d of nx.set) set.add(d); ph = ph || !!nx.ph; last = nx.set.length === 1 ? nx.set[0] : null; j = k + 1; continue; }
        break;
      }
      out.push({ t: "DAYS", set, ph, par: t.par }); i = j - 1; continue;
    }
    if (t.t === "M" || t.t === "MR" || t.t === "SW") {
      const ranges = []; const names = []; let j = i, mixed = false;
      for (;;) {
        const a = tokens[j]; if (!a || !same(t, a)) break;
        if (a.t === "MR") { ranges.push([a.a[0], a.a[1], a.b[0], a.b[1]]); j++; }
        else if (a.t === "M" || a.t === "SW") {
          const sep = tokens[j + 1], b = tokens[j + 2];
          if (sep && sep.t === "RS" && b && (b.t === "M" || b.t === "SW") && same(t, b)) {
            if (a.t === "M" && b.t === "M") ranges.push([a.m, a.d ?? 1, b.m, b.d ?? MONTH_LAST[b.m]]);
            else { mixed = true; names.push(`${a.t === "M" ? "m" + a.m : a.name}-${b.t === "M" ? "m" + b.m : b.name}`); } // "easter-sep": 날짜로 옮길 수 없다
            j += 3;
          } else if (a.t === "M") { ranges.push(a.d != null ? [a.m, a.d, a.m, a.d] : [a.m, 1, a.m, MONTH_LAST[a.m]]); j++; }
          else { names.push(a.name); j++; }
        } else break;
        let k = j; while (tokens[k] && (tokens[k].t === "COMMA" || tokens[k].t === "LS" || tokens[k].t === "RS") && same(t, tokens[k])) k++; // "Apr-Jun mid-Sep-Oct"의 남은 범위 기호도 나열로 본다
        const nx = tokens[k];
        if (nx && (nx.t === "M" || nx.t === "MR" || nx.t === "SW") && same(t, nx) && k - j <= 2) { j = k; continue; }
        break;
      }
      // 달과 계절 이름이 함께 오면("summer (jun-sep)" 꼴이 아니라 한 덩어리로) 날짜를 아는 쪽을 쓴다
      if (ranges.length && !mixed) out.push({ t: "SEASON", ranges, par: t.par });
      else out.push({ t: "SEASON", variant: [...new Set(names)].sort().join("+") || "season", par: t.par });
      i = j - 1; continue;
    }
    out.push(t);
  }
  return out;
}

/**
 * 요일만 적은 글: 그 요일에 연다는 것만 알고 시각은 모른다. 적지 않은 요일은 쉬는 날로 본다(주마다 서는 시장 "Thu mornings").
 * 요일과 DAYS_ONLY_WORDS, 날짜로 옮길 수 없는 기간 이름 하나까지만 있는 글이어야 한다. 매일이면 알려 주는 것이 없어 읽지 않는다
 */
function daysOnly(items) {
  const set = new Set(); let season = null, seasons = 0;
  for (const t of items) {
    if (t.par) return null;
    if (t.t === "DAYS") { if (!t.set.size) return null; for (const d of t.set) set.add(d); }
    else if (t.t === "SEASON") { season = t.ranges ? { ranges: t.ranges } : { variant: t.variant }; seasons++; }
    else if (t.t === "COMMA" || t.t === "LS" || t.t === "SEMI" || (t.t === "W" && DAYS_ONLY_WORDS.has(t.w))) continue;
    else return null;
  }
  if (!set.size || set.size === 7 || seasons > 1) return null;
  return { season, days: set, any: true, key: `${seasonKey(season)}|${daysKey(set)}` };
}

const seasonKey = (s) => (!s ? "*" : s.variant ? `v:${s.variant}` : JSON.stringify(s.ranges));
const daysKey = (d) => (!d ? "*" : [...d].sort().join(""));

/**
 * 영업시간 글을 규칙 목록으로 읽는다. 읽은 것이 없으면 null.
 * 돌려주는 값: {rules: [{season: null | {ranges: [[월, 일, 월, 일]...]} | {variant}, days: null | Set(0~6), windows: [[여는 분, 닫는 분]...] | off: true | any: true(여는 날, 시각 모름), key}], variants: [이름...], seasonal: 기간 규칙이 있는가, loose: Set(글에 나왔지만 규칙이 되지 못한 요일)}
 * 규칙은 글에 나온 차례다. 그날에 맞는 규칙 가운데 뒤의 것이 앞의 것을 덮는다(hoursOn).
 */
export function parseOpening(text) {
  if (typeof text !== "string" || !text.trim()) return null;
  const { tokens, low } = scan(text); const items = merge(tokens, low);
  const rules = []; let season = null, days = null, cur = null, seg = 0, daysSeg = -1, trSinceDays = false, daysGlobal = false, epoch = 0;
  let pending = false, pendingSeason = false, skipping = false, closedSeg = -1, bareClosed = false, sawRange = false;
  const phOnly = (d) => !!d && d.size === 0;
  // 시간 뒤에 오는 요일("10:00-19:00 Tue-Sun", "9 a 21:00 de lunes a domingo"): 그 구간에서 요일 없이 만든 규칙 뒤에 요일이 오고 시간대가 더 없으면 그 규칙의 요일이다
  let segRule = null, segDays = false, dangling = null, first = true;
  const postfixDays = () => { if (dangling && pending && !phOnly(dangling.set)) { dangling.rule.days = dangling.set; dangling.rule.key = `${seasonKey(dangling.rule.season)}|${daysKey(dangling.set)}`; } dangling = null; };
  const add = (r) => { r.key = `${seasonKey(r.season)}|${daysKey(r.days)}`; rules.push(r); return r; };
  const setSeason = (s) => {
    const keep = daysGlobal || (days && daysSeg === seg && trSinceDays);
    if (days && !trSinceDays && epoch === 0 && daysSeg === seg) daysGlobal = true; // "Tue-Sun: Apr-Oct …; Nov-Mar …": 요일이 먼저 나와 모든 기간에 걸린다
    if (!keep && !daysGlobal) days = null;
    season = s; epoch++; cur = null; pendingSeason = true;
  };
  /** 쉬는 날을 뒤에서 찾는다("closed Mon", "closed 1 Jan and 25 Dec", "except …"). 다음 구분이나 시간대 앞까지 */
  const lookahead = (i, emit) => {
    let j = i + 1, first = true, d = null; const seasons = [];
    for (; j < items.length; j++) {
      const t = items[j];
      if (t.t === "SEMI" || t.t === "TR" || t.t === "CLOSED" || t.t === "SKIP") break;
      if (t.par) continue; // 괄호 안은 건너뛴다
      if (t.t === "DAYS") { if (first) d = t; first = false; continue; }
      if (t.t === "SEASON") { if (t.ranges) seasons.push(t); first = false; continue; }
      if (t.t === "W" && FILLER.has(t.w)) continue;
      if (t.t === "COMMA" || t.t === "LS" || t.t === "RS" || t.t === "NUM") continue;
      if (t.t === "W" && (t.w === "for" || t.w === "month" || t.w === "of" || t.w === "every" || t.w === "public" || t.w === "todos" || t.w === "todas" || t.w === "all")) continue;
      first = false;
    }
    if (emit) {
      const whole = seasons.filter((s) => s.ranges.every((r) => r[1] === 1 && r[3] === MONTH_LAST[r[2]])), dated = seasons.filter((s) => !whole.includes(s));
      if (d && !phOnly(d.set)) { if (whole.length) for (const s of whole) add({ season: { ranges: s.ranges }, days: d.set, off: true }); else add({ season: null, days: d.set, off: true }); }
      else if (!d) for (const s of whole) add({ season: { ranges: s.ranges }, days: null, off: true });
      for (const s of dated) add({ season: { ranges: s.ranges }, days: null, off: true });
      if (!d && !seasons.length) bareClosed = true;
    }
    return j - 1;
  };
  for (let i = 0; i < items.length; i++) {
    const t = items[i];
    if (t.t === "PO") { // 괄호: 계절만 적은 괄호는 바로 앞 규칙의 기간, 쉬는 요일·기간만 적은 괄호는 쉬는 날. 그 밖은 읽지 않는다
      let j = i + 1; const inner = []; while (j < items.length && !(items[j].t === "PC" && items[j].par === t.par)) { inner.push(items[j]); j++; }
      const mean = inner.filter((x) => !(x.t === "COMMA" || x.t === "LS" || x.t === "RS" || x.t === "PO" || x.t === "PC" || (x.t === "W" && FILLER.has(x.w))));
      const ss = mean.filter((x) => x.t === "SEASON"), ds = mean.filter((x) => x.t === "DAYS"), cl = mean.filter((x) => x.t === "CLOSED");
      const nextTR = items[j + 1] && items[j + 1].t === "TR"; // "(Oct-Jun) 16:00-19:00"처럼 뒤의 시간대에 붙는 괄호는 어느 쪽 기간인지 가를 수 없어 읽지 않는다
      if (!skipping && ss.length === 1 && mean.length === 1 && cur && !cur.off && !nextTR) { cur.season = ss[0].ranges ? { ranges: ss[0].ranges } : { variant: ss[0].variant }; cur.key = `${seasonKey(cur.season)}|${daysKey(cur.days)}`; cur = null; }
      else if (!skipping && cl.length === 1 && mean.length === ss.length + ds.length + 1 && ss.length + ds.length >= 1 && ds.length <= 1 && ss.every((x) => x.ranges)) {
        const d = ds[0] && !phOnly(ds[0].set) ? ds[0].set : null;
        if (ss.length) for (const s of ss) add({ season: { ranges: s.ranges }, days: d, off: true }); else if (d) add({ season: null, days: d, off: true });
      }
      i = j; continue;
    }
    if (t.t === "SEMI") { postfixDays(); seg++; cur = null; skipping = false; pending = false; pendingSeason = false; segRule = null; segDays = false; continue; }
    if (skipping) continue;
    if (t.t === "SKIP") { if (first) return null; skipping = true; cur = null; continue; } // 글 전체가 매표소·공연 시간이면 읽지 않는다
    first = false;
    if (t.t === "SEASON") { setSeason(t.ranges ? { ranges: t.ranges } : { variant: t.variant }); continue; }
    if (t.t === "DAYS") { postfixDays(); dangling = segRule && !segDays && !segRule.days ? { rule: segRule, set: t.set } : null; segDays = true; days = t.set; daysSeg = seg; trSinceDays = false; daysGlobal = false; cur = null; pending = true; continue; }
    if (t.t === "TR") {
      sawRange = true; dangling = null;
      if (!cur) { cur = add({ season, days, windows: [] }); segRule = cur; }
      cur.windows.push([t.o, t.c]); trSinceDays = true; pending = false; pendingSeason = false; continue;
    }
    if (t.t === "CLOSED") {
      closedSeg = seg; cur = null; dangling = null;
      if (pending || pendingSeason) { add({ season, days, off: true }); pending = false; pendingSeason = false; }
      else i = lookahead(i, true);
      continue;
    }
    if (t.t === "EXCEPT") { i = lookahead(i, closedSeg !== seg); continue; } // "closed … except Aug"의 except는 여는 쪽이라 읽지 않는다
    if (t.t === "CMT") { // OSM 따옴표 주석: 계절 이름이면 바로 앞 규칙의 기간, 부속 시설이면 그 규칙을 버린다
      if (!cur) continue;
      const sw = Object.keys(SEASON_WORDS).find((w) => new RegExp(`(?:^|[^a-zà-ÿ])${w}(?![a-zà-ÿ])`).test(t.text)) || (/semana santa/.test(t.text) ? "easter" : null);
      if (sw) { cur.season = { variant: SEASON_WORDS[sw] || sw }; cur.key = `${seasonKey(cur.season)}|${daysKey(cur.days)}`; }
      else if (FACILITY_RE.test(t.text)) rules.splice(rules.indexOf(cur), 1);
      cur = null; continue;
    }
  }
  postfixDays();
  let kept = rules.filter((r) => !phOnly(r.days) && (r.off || r.windows.length));
  // 날짜로 옮길 수 없는 기간의 쉬는 날은 쓰지 않는다(그 기간이 언제인지 모른다)
  kept = kept.filter((r) => !(r.off && r.season && r.season.variant));
  if (!kept.length) {
    if (bareClosed && !sawRange && /^\W*(?:closed|off|cerrado)\W*$/.test(low)) kept = [{ season: null, days: null, off: true, key: "*|*" }];
    else { const only = daysOnly(items); if (!only) return null; kept = [only]; }
  }
  const variants = [...new Set(kept.filter((r) => r.season && r.season.variant).map((r) => r.season.variant))];
  // 글에 나왔지만 규칙이 되지 못한 요일("Sun mass 12:00", "Sun lunch"): 쉬는 날로 미루어 보지 않고 알 수 없음으로 둔다
  const seen = new Set(); for (const t of items) if (t.t === "DAYS") for (const d of t.set) seen.add(d);
  const ruled = new Set(); for (const r of kept) if (r.days) for (const d of r.days) ruled.add(d);
  return { rules: kept, variants, seasonal: kept.some((r) => r.season), loose: new Set([...seen].filter((d) => !ruled.has(d))) };
}

const total = (ws) => ws.reduce((s, [o, c]) => s + (c - o), 0);
function mergeWindows(ws) {
  const s = ws.map((w) => [w[0], w[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]); const out = [];
  for (const w of s) { const l = out[out.length - 1]; if (l && w[0] <= l[1]) l[1] = Math.max(l[1], w[1]); else out.push(w); }
  return out;
}
const overlaps = (a, b) => a.some(([o1, c1]) => b.some(([o2, c2]) => o1 < c2 && o2 < c1));
const inRanges = (ranges, m, d) => ranges.some(([m1, d1, m2, d2]) => { const v = m * 100 + d, a = m1 * 100 + d1, b = m2 * 100 + d2; return a <= b ? v >= a && v <= b : v >= a || v <= b; });

/** "YYYY-MM-DD" → {m, d, wd(0 일 ~ 6 토)}. 못 읽으면 null */
export function dateParts(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || "")); if (!m) return null;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))); if (Number.isNaN(dt.getTime())) return null;
  return { m: Number(m[2]), d: Number(m[3]), wd: dt.getUTCDay() };
}

function evaluate(parsed, dp, variant) {
  let res = null, lastKey = null, approx = false, dayRule = false;
  for (const r of parsed.rules) {
    if (r.season && r.season.variant && r.season.variant !== variant) continue;
    if (r.season && r.season.ranges && !inRanges(r.season.ranges, dp.m, dp.d)) continue;
    if (r.days && !r.off) dayRule = true;
    if (r.days && !r.days.has(dp.wd)) continue;
    if (r.off) { res = { closed: true }; lastKey = r.key; continue; }
    if (r.any) { res = { unknown: true }; lastKey = r.key; continue; }
    if (lastKey === r.key && res && res.windows) {
      // 같은 요일·기간의 규칙이 다시 나왔다: 겹치지 않으면 더하고, 겹치면 서로 다른 경우를 적은 것으로 보아 짧은 쪽을 쓴다
      if (overlaps(res.windows, r.windows)) { approx = true; if (total(mergeWindows(r.windows)) < total(res.windows)) res = { windows: mergeWindows(r.windows) }; }
      else res = { windows: mergeWindows(res.windows.concat(r.windows)) };
    } else res = { windows: mergeWindows(r.windows) };
    lastKey = r.key;
  }
  // 그 기간에 요일을 적은 규칙이 있는데 이 요일은 어디에도 없으면 쉬는 날로 본다("Tue-Sun 10:00-20:00"의 월요일). 글에 나왔지만 읽지 못한 요일은 알 수 없음
  if (!res && dayRule && !(parsed.loose && parsed.loose.has(dp.wd))) return { closed: true, approx, inferred: true };
  return res ? { ...res, approx, ...(approx ? { overlap: true } : {}) } : null;
}

/**
 * 그날의 영업시간. parsed: parseOpening의 결과, iso: "YYYY-MM-DD".
 * 돌려주는 값: {windows: [[여는 분, 닫는 분]...], approx} | {closed: true, approx} | {unknown: true, approx}(여는 날이지만 시각을 모른다) | null(알 수 없음). 닫는 분이 1440을 넘으면 자정을 넘는 마감이다.
 * approx: 날짜로 옮길 수 없는 기간(계절 이름)이나 겹치는 규칙 가운데 가장 짧은 쪽을 골랐다. 겹치는 규칙에서 골랐으면 overlap도 true다(화면의 "계절에 따라 다름"과 "날에 따라 다름").
 * iso가 없으면(날짜를 모르면) 요일·기간을 가리지 않고 글에 처음 나온 시간대 규칙을 돌려준다.
 */
export function hoursOn(parsed, iso) {
  if (!parsed) return null;
  const dp = dateParts(iso);
  if (!dp) { const r = parsed.rules.find((x) => x.windows); return r ? { windows: mergeWindows(r.windows), approx: true } : null; }
  if (!parsed.variants.length) return evaluate(parsed, dp, null);
  // 계절 이름: 이름 없는 경우와 이름마다 따로 계산해 가장 짧은 쪽을 쓴다. 쉬는 날이 하나라도 있으면 쉬는 날로 본다(보수적)
  const cands = [null, ...parsed.variants].map((v) => evaluate(parsed, dp, v)).filter(Boolean);
  if (!cands.length) return null;
  const closed = cands.find((c) => c.closed); if (closed) return { closed: true, approx: true };
  const timed = cands.filter((c) => c.windows); if (!timed.length) return { unknown: true, approx: true };
  const best = timed.reduce((a, b) => (total(b.windows) < total(a.windows) ? b : a));
  return { windows: best.windows, approx: true, ...(best.overlap ? { overlap: true } : {}) };
}

const cache = new WeakMap();
/** 장소의 영업시간 글(p.hrs)을 읽은 결과. 같은 장소는 한 번만 읽는다 */
export function openingOf(p) {
  if (!p || typeof p !== "object") return null;
  if (cache.has(p)) return cache.get(p);
  const v = parseOpening(p.hrs); cache.set(p, v); return v;
}
/** 장소의 그날 영업시간(hoursOn) */
export const openOn = (p, iso) => hoursOn(openingOf(p), iso);

/**
 * 도착 시각(st)과 머무는 시간(dwell)에 맞는 시간대를 고른다(E4 4절 6항).
 * 온전히 드는 가장 이른 시간대에 넣는다(열기 전이면 여는 시각까지 기다린다). 지금 열려 있는데 다 들지 않아 다음 시간대를 HOURS_WAIT_MAX분 넘게 기다려야 하면 그대로 넣는다.
 * 온전히 드는 시간대가 없으면 열려 있는(없으면 그 뒤 가장 이른) 시간대에 넣는다. 돌려주는 값: {start, fits}
 */
export function fitWindow(windows, st, dwell) {
  const ws = windows || []; if (!ws.length) return { start: st, fits: true };
  const openNow = ws.find(([o, c]) => st >= o && st < c);
  const fit = ws.find(([o, c]) => Math.max(st, o) + dwell <= c);
  if (fit) { const start = Math.max(st, fit[0]); if (!(openNow && openNow !== fit && start - st > HOURS_WAIT_MAX)) return { start, fits: true }; }
  if (openNow) return { start: st, fits: false };
  const next = ws.find(([o]) => o > st);
  return next ? { start: next[0], fits: false } : { start: st, fits: false };
}

// ── 한국어 표시 ──
const DAY_KO = ["일", "월", "화", "수", "목", "금", "토"];
const hm = (min) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
/** 분 → "10:00", 자정은 "24:00", 자정을 넘으면 "다음 날 02:00" */
export const timeKo = (min) => (min === 1440 ? "24:00" : min > 1440 ? `다음 날 ${hm(min - 1440)}` : hm(min));
/** 시간대 목록 → "10:00~14:00, 16:00~18:00"(하루 종일이면 "24시간") */
export const windowsKo = (ws) => (ws.length === 1 && ws[0][0] === 0 && ws[0][1] === 1440 ? "24시간" : ws.map(([o, c]) => `${timeKo(o)}~${timeKo(c)}`).join(", "));
const addDays = (iso, n) => { const [y, m, d] = iso.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };

/**
 * 한 주의 영업시간을 한국어 한 줄로("월~토 10:00~20:00 · 일 10:00~19:00", "월 휴무 · 화~일 10:00~20:00"). iso부터 7일의 요일마다 계산해 월요일부터 같은 값끼리 묶는다.
 * 돌려주는 값: {text, note} 또는 null(읽은 것이 없다). note: 기간 규칙이 있으면 "6월 기준", 계절 이름에서 가장 짧은 쪽을 골랐으면 "계절에 따라 다름", 겹치는 규칙에서 골랐으면 "날에 따라 다름"
 */
export function weekKo(parsed, iso) {
  if (!parsed || !dateParts(iso)) return null;
  const byWd = new Array(7).fill(""); let season = false, overlap = false, known = 0;
  for (let k = 0; k < 7; k++) {
    const day = addDays(iso, k), r = hoursOn(parsed, day), wd = dateParts(day).wd;
    if (r) { byWd[wd] = r.closed ? "휴무" : r.unknown ? "여는 날(시간 정보 없음)" : windowsKo(r.windows); overlap = overlap || !!r.overlap; season = season || (!!r.approx && (!r.overlap || parsed.variants.length > 0)); known++; }
  }
  if (!known) return null;
  const order = [1, 2, 3, 4, 5, 6, 0]; const groups = [];
  for (const wd of order) { const l = groups[groups.length - 1]; if (l && l.v === byWd[wd]) l.days.push(wd); else groups.push({ v: byWd[wd], days: [wd] }); }
  const label = (ds) => (ds.length === 7 ? "매일" : ds.length === 1 ? DAY_KO[ds[0]] : ds.length === 2 ? `${DAY_KO[ds[0]]}·${DAY_KO[ds[1]]}` : `${DAY_KO[ds[0]]}~${DAY_KO[ds[ds.length - 1]]}`);
  const text = groups.map((g) => `${label(g.days)} ${g.v || "정보 없음"}`).join(" · ");
  const notes = []; if (parsed.rules.some((r) => r.season && r.season.ranges)) notes.push(`${dateParts(iso).m}월 기준`); if (season) notes.push("계절에 따라 다름"); if (overlap) notes.push("날에 따라 다름");
  return { text, note: notes.join(", ") };
}
