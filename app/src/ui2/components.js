// 2판 공통 구성 요소(문서 04 2판 5절): 시트, 모드 구분 단추, 날짜 띠, 떠 있는 단추, 태그, 이야기 머리말, 알림 줄, 반짝임.
// 모양·움직임은 기준 시안 B1·B2를 따르고, 글자는 문서 2절에 맞춰 12px 이상으로 올렸다. 모든 단추는 44px 이상이고 글자나 aria-label이 있다.
import { html, useEffect, useRef, useState } from "../lib.js";
import { Icon, SPARK_PATH } from "./icons.js";
import { longDate, shortDate } from "./model.js";

/** 시트 높이 비율. auto의 규칙 높이는 문서 04 4절(개요·장소·숙박·여행 만들기 62%, 하루 일정 내용 맞춤 최대 66%, 장소 펼침 최대 82%) */
export const SHEET_RULE = { base: 0.62, day: 0.66, open: 0.82 };
/** 끌어서 고르는 낮은·높은 단계. 추정: 시안 B1의 끌기 멈춤 값(22%, 90%)을 그대로 쓴다. 기기에서 확인 필요 */
export const SHEET_FRAC = { low: 0.22, high: 0.9 };
const SHEET_MIN = 0.15, SHEET_MAX = 0.94; // 끄는 동안의 한계(추정)
const STEP_ORDER = ["low", "auto", "high"];

export const prefersReducedMotion = () => { try { return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; } };
const viewportH = () => (typeof innerHeight === "number" && innerHeight > 0 ? innerHeight : 844);

// ── 반짝임(문서 04 7절): 작은 4꼭지 별 몇 개가 고른 순간에만 떴다 사라진다(약 1초). 동작 줄이기에서는 띄우지 않는다 ──
// 요소 둘레 네 자리: [상자에 대한 비율 x, y, 별 크기 px, 지연 초](시안 B2)
const SPARK_AT = [[-0.08, 0.05, 12, 0], [1.06, -0.02, 10, 0.08], [0.98, 1.04, 8, 0.16], [0.02, 0.98, 7, 0.12]];
// 시안 B1·B2의 twinkle 곡선
const TWINKLE = [
  { transform: "scale(0) rotate(-90deg)", opacity: 0 },
  { transform: "scale(1.15) rotate(0)", opacity: 1, offset: 0.35 },
  { transform: "scale(.9) rotate(12deg)", opacity: 1, offset: 0.7 },
  { transform: "scale(.3) rotate(40deg)", opacity: 0 },
];
/**
 * 요소 둘레에 반짝임을 한 번 띄운다(장소 추가, 펼침처럼 그 순간에 부르는 곳에서 쓴다). 별은 .ui2 위에 잠깐 붙였다 지운다
 * @param {Element} target
 */
export function sparkle(target, at = SPARK_AT) {
  if (!target || prefersReducedMotion()) return;
  const root = target.closest && target.closest(".ui2"); if (!root) return;
  const r = target.getBoundingClientRect(), rr = root.getBoundingClientRect();
  if (!r.width) return;
  const box = document.createElement("div");
  box.className = "u2-sparks"; box.setAttribute("aria-hidden", "true");
  box.style.cssText = `left:${r.left - rr.left}px;top:${r.top - rr.top}px;width:${r.width}px;height:${r.height}px`;
  for (const [fx, fy, s] of at) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "-10 -10 20 20"); svg.setAttribute("width", s); svg.setAttribute("height", s);
    svg.style.cssText = `left:${(fx * r.width - s / 2).toFixed(1)}px;top:${(fy * r.height - s / 2).toFixed(1)}px`;
    const p = document.createElementNS("http://www.w3.org/2000/svg", "path"); p.setAttribute("d", SPARK_PATH); svg.appendChild(p);
    box.appendChild(svg);
  }
  root.appendChild(box);
  [...box.children].forEach((el, i) => { if (el.animate) el.animate(TWINKLE, { duration: 1000, delay: at[i][3] * 1000, easing: "cubic-bezier(.3,.7,.2,1)", fill: "both" }); });
  setTimeout(() => box.remove(), 1300);
}
/**
 * 요소 안쪽에 붙는 반짝임(날짜 칩처럼 가로로 밀리는 줄 안에서 잘리지 않게 칩 안에 둔다).
 * play가 바뀔 때만 한 번 반짝인다. play가 없으면(처음 그릴 때, 다시 그릴 때) 띄우지 않는다
 */
export function Sparks({ play }) {
  if (!play) return null;
  return html`<span class="u2-isparks" key=${play} aria-hidden="true">
    <svg class="s1" viewBox="-10 -10 20 20"><path d=${SPARK_PATH} /></svg>
    <svg class="s2" viewBox="-10 -10 20 20"><path d=${SPARK_PATH} /></svg>
  </span>`;
}

// ── 그 자리 펼침(T-078 4단계, 문서 04 7절: 펼침·접힘은 높이 바뀜 0.3초) ──
/**
 * 펼침 틀: open이 바뀌면 높이가 0에서 내용 높이로(또는 거꾸로) 0.3초 동안 바뀐다(격자 줄 0fr ↔ 1fr, 시안 B1 .ex).
 * 접히는 동안은 마지막 내용을 그대로 보이고, 다 접히면 내용을 지운다. 동작 줄이기에서는 바로 열고 닫는다.
 * cls: 바깥 상자의 클래스(기본 u2-ex), style: 바깥 상자의 스타일(예: --lift). 안쪽 자르개(u2-fold-clip)는 여백이 없어야 0 높이까지 접힌다
 */
export function Fold({ open = false, cls = "u2-ex", style = null, children }) {
  const [phase, setPhase] = useState(open ? "opening" : "closed"); // closed | opening | open | closing
  const last = useRef(children);
  if (open) last.current = children;
  useEffect(() => {
    if (open) {
      if (prefersReducedMotion()) { setPhase("open"); return; }
      setPhase("opening");
      // 0 높이로 한 번 그린 뒤 펼친다(바로 바꾸면 움직임 없이 열린다)
      let r2 = 0; const r1 = requestAnimationFrame(() => { r2 = requestAnimationFrame(() => setPhase("open")); });
      return () => { cancelAnimationFrame(r1); cancelAnimationFrame(r2); };
    }
    if (prefersReducedMotion()) { setPhase("closed"); return; }
    setPhase((ph) => (ph === "closed" ? ph : "closing"));
    const tm = setTimeout(() => setPhase("closed"), 320);
    return () => clearTimeout(tm);
  }, [open]);
  if (!open && phase === "closed") return null;
  return html`<div class=${cls + (open && phase === "open" ? " is-open" : "")} style=${style}><div class="u2-fold-clip">${open ? children : last.current}</div></div>`;
}

// ── 시트 ──
/**
 * 아래 시트(문서 04 4·5절): 크림 바탕, 위 모서리 22px, 손잡이, 살짝 튀는 등장. 높이 단계는 low·auto·high(nav2 SHEET_STEPS).
 * auto 높이는 frac × 화면 높이이고, fit이면 내용 높이에 맞추되 그 값을 넘지 않는다.
 * 손잡이를 끌면 높이가 따라오고, 놓으면 가까운 단계로 간다(onStep). 손잡이는 키보드로도 움직인다(위·아래 화살표, Home, End, Enter).
 * 시트 높이는 .ui2의 CSS 변수 --sh로 알려 지도 액자·지도 아래 줄·알림이 시트 위에 놓이게 한다.
 * scrollKey가 바뀌면 그 열쇠에서 보던 목록 위치로 돌아간다(문서 03 4.1 모드별 목록 위치. 새로 고치면 처음부터).
 * T-078 9단계: 목록 위치는 밀 때마다 적는다(전에는 열쇠가 바뀐 뒤에 읽어, 새 내용이 짧으면 줄어든 위치가 적혔다). 열쇠가 바뀐 직후 위치를 되돌리는 동안의 밀림은 적지 않는다.
 * wide(넓은 화면 2열·3열, T-078 9단계): 시트는 화면 높이를 다 쓰는 판이라 손잡이와 높이 단계가 없고, --sh는 0이다(지도가 시트에 덮이지 않는다)
 */
export function Sheet({ step = "auto", frac = SHEET_RULE.base, fit = false, onStep, label = "시트", top = null, footer = null, scrollKey = "", wide = false, children }) {
  const el = useRef(null), body = useRef(null), inner = useRef(null);
  const [vh, setVh] = useState(viewportH);
  const [natural, setNatural] = useState(0);
  const scrollMem = useRef(new Map());
  const keyRef = useRef(scrollKey), guard = useRef(0);
  if (keyRef.current !== scrollKey) { keyRef.current = scrollKey; guard.current = Date.now() + 600; } // 새 내용으로 줄어든 위치(브라우저가 맞춘 값)를 옛 열쇠에 적지 않게
  const onScroll = () => { if (Date.now() < guard.current || !body.current) return; scrollMem.current.set(keyRef.current, body.current.scrollTop); };
  useEffect(() => { const on = () => setVh(viewportH()); addEventListener("resize", on); return () => removeEventListener("resize", on); }, []);
  // 내용 맞춤: 손잡이·모드 단추·바닥 단추를 뺀 몫 + 내용 높이
  useEffect(() => {
    if (!fit || !inner.current || !el.current || !body.current) { setNatural(0); return; }
    const measure = () => {
      const s = el.current, b = body.current, i = inner.current; if (!s || !b || !i) return;
      const cs = getComputedStyle(b), pad = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
      setNatural(Math.ceil(s.offsetHeight - b.clientHeight + i.offsetHeight + pad));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure); ro.observe(inner.current); return () => ro.disconnect();
  }, [fit, scrollKey]);
  const autoPx = fit && natural > 0 ? Math.min(frac * vh, natural) : frac * vh;
  const stepPx = { low: SHEET_FRAC.low * vh, auto: autoPx, high: Math.max(SHEET_FRAC.high * vh, autoPx) };
  const px = Math.round(stepPx[step] ?? autoPx);
  const setVar = (v) => { const root = el.current && el.current.closest(".ui2"); if (root) root.style.setProperty("--sh", Math.round(v) + "px"); };
  useEffect(() => { setVar(wide ? 0 : px); }, [px, wide]);
  // 모드별 목록 위치: 그 열쇠에서 보던 위치로 돌아간다. 내용이 아직 짧으면(읽는 중) 몇 프레임 다시 맞춘다
  useEffect(() => {
    const b = body.current; if (!b) return;
    const want = scrollMem.current.get(scrollKey) || 0;
    let n = 0, raf = 0;
    const put = () => { b.scrollTop = want; if (Math.abs(b.scrollTop - want) > 1 && n++ < 20) raf = requestAnimationFrame(put); else guard.current = 0; };
    put();
    return () => cancelAnimationFrame(raf);
  }, [scrollKey]);

  const go = (name) => {
    const target = Math.round(stepPx[name]);
    if (el.current) el.current.style.height = target + "px";
    setVar(target);
    if (name !== step && onStep) onStep(name);
  };
  const drag = useRef(null);
  const onPointerDown = (e) => {
    if (e.button != null && e.button !== 0) return;
    drag.current = { y0: e.clientY, h0: el.current.offsetHeight, moved: false };
    el.current.classList.add("is-drag");
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
  };
  const onPointerMove = (e) => {
    const d = drag.current; if (!d) return;
    const dy = d.y0 - e.clientY; if (Math.abs(dy) > 4) d.moved = true;
    const hNow = Math.min(SHEET_MAX * vh, Math.max(SHEET_MIN * vh, d.h0 + dy));
    el.current.style.height = hNow + "px"; setVar(hNow);
  };
  const onPointerUp = () => {
    const d = drag.current; if (!d) return; drag.current = null;
    el.current.classList.remove("is-drag");
    if (!d.moved) { go(step === "auto" ? "high" : "auto"); return; } // 누르기만 하면 기본 ↔ 높게
    const cur = el.current.offsetHeight;
    const near = STEP_ORDER.reduce((a, b) => (Math.abs(stepPx[b] - cur) < Math.abs(stepPx[a] - cur) ? b : a), "auto");
    go(near);
  };
  const onKeyDown = (e) => {
    const i = STEP_ORDER.indexOf(step);
    const next = e.key === "ArrowUp" ? STEP_ORDER[Math.min(2, i + 1)] : e.key === "ArrowDown" ? STEP_ORDER[Math.max(0, i - 1)] : e.key === "Home" ? "low" : e.key === "End" ? "high" : e.key === "Enter" || e.key === " " ? (step === "auto" ? "high" : "auto") : null;
    if (!next) return; e.preventDefault(); go(next);
  };
  const pct = Math.round((px / vh) * 100);
  return html`<section class=${"u2-sheet" + (wide ? " is-wide" : "")} ref=${el} style=${wide ? {} : { height: px + "px" }} aria-label=${label}>
    ${!wide && html`<div class="u2-grab" role="separator" aria-orientation="horizontal" tabindex="0" aria-label="시트 높이(위·아래 화살표로 바꾸기)" aria-valuemin="15" aria-valuemax="94" aria-valuenow=${pct} aria-valuetext=${`화면의 ${pct}%`}
      onPointerDown=${onPointerDown} onPointerMove=${onPointerMove} onPointerUp=${onPointerUp} onPointerCancel=${onPointerUp} onKeyDown=${onKeyDown}></div>`}
    ${top}
    <div class="u2-scroll" ref=${body} onScroll=${onScroll}><div class="u2-inner" ref=${inner}>${children}</div></div>
    ${footer && html`<div class="u2-sfoot">${footer}</div>`}
  </section>`;
}

// ── 모드 구분 단추 ──
export const MODE_LABEL = [["plan", "일정"], ["places", "장소"], ["stay", "숙박"]];
/**
 * 모드 구분 단추 "일정 · 장소 · 숙박"(문서 04 5절): 세 칸, 둥근 알약 22px, 고른 칸은 파랑으로 채우고 글자는 흰색.
 * mode가 null이면(여행 시트를 열었을 때) 어느 칸도 고르지 않는다. dots: {plan: true}처럼 점을 찍을 칸(문서 03 4.1: 일정을 만든 뒤 바뀐 내용).
 * 왼쪽·오른쪽 화살표로 옆 모드로 간다
 */
export function ModeSwitch({ mode, onMode, dots = {} }) {
  const idx = MODE_LABEL.findIndex(([k]) => k === mode);
  const ref = useRef(null);
  const onKeyDown = (e, i) => {
    const j = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : null;
    if (j == null || j < 0 || j >= MODE_LABEL.length) return;
    e.preventDefault(); onMode(MODE_LABEL[j][0]);
    const b = ref.current && ref.current.querySelectorAll("button")[j]; if (b) b.focus();
  };
  return html`<div class="u2-seg" role="group" aria-label="보기 모드" ref=${ref}>
    <span class=${"u2-seg-ind" + (idx < 0 ? " is-none" : "")} aria-hidden="true" style=${{ transform: `translateX(${Math.max(0, idx) * 100}%)` }}></span>
    ${MODE_LABEL.map(([k, label], i) => html`<button type="button" key=${k} aria-pressed=${k === mode ? "true" : "false"} aria-label=${dots[k] ? `${label}, 바뀐 내용 있음` : undefined} onClick=${() => onMode(k)} onKeyDown=${(e) => onKeyDown(e, i)}>${label}${dots[k] && html`<span class="u2-seg-dot" aria-hidden="true"></span>`}</button>`)}
  </div>`;
}

// ── 날짜 띠 ──
/**
 * 날짜 띠(문서 04 5절): 흰 칩에 큰 날짜 번호와 "5/2 일", 고른 날은 파랑. 칩 위에 도시 이름과 이어지는 금빛 점선. 가로로 밀린다.
 * runs: model.dayRuns의 결과, cityName(cityId): 도시 이름. 고른 칩을 다시 누르면 고름을 푼다(onSelect(null)).
 * flash: 사용자가 날짜를 고른 순간 부모가 바꾸는 값. 있으면 고른 칩 안에서 한 번 반짝인다(뒤로 가기·새로 고침으로 고른 날에는 부모가 비운다).
 * 개요와 하루 화면은 띠를 따로 그리므로 반짝임 여부는 부모(app2)가 들고 있다.
 * wrap(넓은 화면 3열의 왼쪽 열, T-078 9단계): 밀지 않고 줄을 바꿔 모두 보인다(시안 B1 데스크톱). 칩의 data-n은 블록을 끌어 놓을 날짜다(T-078 9단계)
 */
export function DateStrip({ runs = [], cityName = (id) => id, selected = null, onSelect, flash = null, wrap = false }) {
  const ref = useRef(null);
  const mounted = useRef(false);
  // 고른 칩을 띠 가운데로(띠 밖에 있으면 보이게). 처음 그릴 때는 바로, 그 뒤에는 부드럽게
  useEffect(() => {
    const s = ref.current; if (!s) return;
    const chip = s.querySelector('.u2-chip[aria-pressed="true"]');
    if (chip) {
      const left = chip.offsetLeft - s.offsetLeft - (s.clientWidth - chip.offsetWidth) / 2;
      try { s.scrollTo({ left: Math.max(0, left), behavior: prefersReducedMotion() || !mounted.current ? "auto" : "smooth" }); } catch { s.scrollLeft = Math.max(0, left); }
    }
    mounted.current = true;
  }, [selected, runs.length]);
  const pick = (n) => onSelect && onSelect(n === selected ? null : n);
  return html`<div class=${"u2-strip" + (wrap ? " is-wrap" : "")} ref=${ref} role="group" aria-label="날짜">
    ${runs.map((r, gi) => html`<div class=${"u2-grp" + (r.days.length === 1 ? " is-one" : "")} key=${gi + ":" + r.cityId}>
      <div class="u2-band" aria-hidden="true"><span>${cityName(r.cityId)}</span></div>
      <div class="u2-chips">${r.days.map((d) => { const on = d.n === selected; return html`<button type="button" class="u2-chip" key=${d.n} data-n=${d.n} aria-pressed=${on ? "true" : "false"} aria-label=${`${d.n}일차 ${longDate(d.date)} ${cityName(r.cityId)}`} onClick=${() => pick(d.n)}>
        <b>${d.n}</b><small>${shortDate(d.date)}</small>${on && flash && html`<${Sparks} play=${flash} />`}</button>`; })}</div>
    </div>`)}
  </div>`;
}

// ── 떠 있는 단추 ──
/** 왼쪽 위 여행 이름(문서 04 4절): 누르면 여행 만들기·고치기 시트. 열려 있으면 꺾쇠가 위를 본다. ariaLabel: 닫을 수 없는 새 여행 시트처럼 동작이 다를 때의 읽는 이름(T-078 7단계) */
export function TripFab({ label, expanded = false, onClick, ariaLabel = null }) {
  return html`<button type="button" class="u2-fab u2-fab-trip" aria-expanded=${expanded ? "true" : "false"} aria-label=${ariaLabel || `${label}, 여행 만들기·고치기 ${expanded ? "닫기" : "열기"}`} onClick=${onClick}>
    <span class="u2-fab-label">${label}</span><${Icon} name="chevDown" cls="u2-fab-chev" />
  </button>`;
}
/**
 * 오른쪽 위 메뉴(공유, 내보내기, 설정, 데이터 기준일, 출처). 열려 있으면 파랑 바탕의 닫기 단추.
 * badge(T-078 8단계, 저장 상태): "dot"이면 파랑 점(저장 안 된 변경, 대기 제안), "warn"이면 흙빛 점(저장 충돌, 오래됨). badgeText는 읽는 이름에 붙인다
 */
export function MenuFab({ open = false, onClick, badge = null, badgeText = "" }) {
  const extra = !open && badge && badgeText ? ` · ${badgeText}` : "";
  return html`<button type="button" class="u2-fab u2-fab-menu" aria-expanded=${open ? "true" : "false"} aria-label=${open ? "메뉴 닫기" : `메뉴 열기: 공유, 내보내기, 설정, 데이터 기준일, 출처${extra}`} onClick=${onClick}>
    <${Icon} name=${open ? "close" : "menu"} size=${20} />${!open && badge && html`<span class=${"u2-fab-dot" + (badge === "warn" ? " is-warn" : "")} aria-hidden="true"></span>`}
  </button>`;
}
/** 지도 위의 작은 떠 있는 단추(예: 전체 경로) */
export function MapButton({ icon = "chevLeft", label, onClick }) {
  return html`<button type="button" class="u2-mapbtn" onClick=${onClick}><${Icon} name=${icon} size=${18} />${label}</button>`;
}

// ── 태그 ──
const TAG_TEXT = { est: "추정", ref: "참고", calc: "계산", check: "확인 필요" };
/**
 * 표시 태그(문서 04 5절, 9절): 추정·참고·계산은 금빛 옅은 바탕에 금빛 글자, 확인 필요는 흙빛 옅은 바탕에 흙빛 글자와 ⚠.
 * children을 주면 기본 글 대신 쓴다(예: "확인 필요 · 공식 행사 때 임시 휴관")
 */
export function Tag({ kind = "est", children = null }) {
  const check = kind === "check";
  return html`<span class=${"u2-tag " + (check ? "is-check" : "is-gold")}>${check && html`<${Icon} name="alert" size=${13} />`}${children || TAG_TEXT[kind] || kind}</span>`;
}

// ── 이야기 머리말 ──
/**
 * 시트 머리(문서 04 5절): 13px 금빛 머리말("여행 이야기 차례", "N일째 이야기", "가 볼 곳", "머무는 곳 이야기") 아래 22px 제목, 보조 줄, 오른쪽 표시(aside).
 * wideSub이면 오른쪽 표시를 머리말·제목 줄에만 두고 보조 줄은 폭 전체를 쓴다(T-078 6단계: 숙박의 "확인 필요: 기간은 N박"처럼 표시가 길 때 보조 줄이 꺾이지 않게)
 */
export function StoryHead({ eyebrow, title, small = null, sub = null, aside = null, level = 1, wideSub = false }) {
  const T = level === 1 ? "h1" : "h2";
  return html`<header class=${"u2-hd" + (wideSub ? " is-widesub" : "")}>
    ${eyebrow && html`<p class="u2-eb">${eyebrow}</p>`}
    <${T} class="u2-title">${title}${small && html`<small>${small}</small>`}</${T}>
    ${sub && html`<p class="u2-sub">${sub}</p>`}
    ${aside && html`<div class="u2-hd-aside">${aside}</div>`}
  </header>`;
}

// ── 알림 줄 ──
/**
 * 아래에서 잠깐 올라오는 알림(문서 04 5절). notice: {text, undo, action, id}. 되돌릴 수 있는 동작에는 "되돌리기" 단추.
 * 묻는 알림(action: {label, aria, run}. 문서 03 4.7절, D-105)은 그 단추를 "되돌리기" 앞에 두고, 글이 길어 단추를 아랫줄로 내린다.
 * 읽기 프로그램이 알림을 읽도록 감싸개는 늘 있고 내용만 바뀐다
 */
export function Toast({ notice, onClose }) {
  return html`<div class="u2-toastwrap" role="status" aria-live="polite">
    ${notice && html`<div class=${"u2-toast" + (notice.action ? " is-ask" : "")} key=${notice.id}>
      <span class="u2-toast-text">${notice.text}</span>
      ${notice.action && html`<button type="button" class="u2-toast-act" aria-label=${notice.action.aria || notice.action.label} onClick=${() => notice.action.run()}>${notice.action.label}</button>`}
      ${notice.undo && html`<button type="button" class="u2-toast-undo" onClick=${() => notice.undo()}><${Icon} name="undo" size=${15} />되돌리기</button>`}
      <button type="button" class="u2-toast-x" aria-label="알림 닫기" onClick=${onClose}><${Icon} name="close" size=${15} /></button>
    </div>`}
  </div>`;
}

// ── 작은 시트(T-078 3단계): 확인 시트, 메뉴 시트, 제안 보내기 ──
const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
/**
 * 작은 시트 틀: 뒤를 흐리게 덮고 화면 아래에서 올라온다(시트와 같은 크림 바탕, 위 모서리 22px). 열리면 첫 단추로 초점을 옮기고,
 * 닫히면 연 단추로 돌려준다. Esc와 덮개 누르기로 닫는다(onClose). Esc는 여기서 멈춰 앱의 덮개 닫기와 겹치지 않게 한다
 */
function SmallSheet({ label, role = "dialog", onClose, cls = "", children }) {
  const ref = useRef(null);
  useEffect(() => {
    const prev = typeof document !== "undefined" ? document.activeElement : null;
    // 초점을 옮길 때 화면을 밀지 않는다(preventScroll): 올라오는 중인 시트로 초점을 옮기면 브라우저가 앱 틀(.ui2)을 밀어 올린다
    // 처음 초점: data-autofocus가 있으면 그 단추(세 선택지 확인 시트의 "취소"), 없으면 본문의 첫 단추(메뉴 줄, 확인 시트의 "그만두기"), 없으면 시트의 첫 단추
    const el = ref.current; const first = el && (el.querySelector("[data-autofocus]") || (el.querySelector(".u2-small-body") || el).querySelector(FOCUSABLE) || el.querySelector(FOCUSABLE));
    if (first) first.focus({ preventScroll: true }); else if (el) el.focus({ preventScroll: true });
    // 닫히면 연 단추로 초점을 돌린다. 그 단추가 고른 동작 때문에 잠깐 잠겨 있으면(일정을 다시 계산하는 동안) 풀릴 때 돌린다(T-078 9단계, 3초까지)
    return () => {
      if (!prev || typeof prev.focus !== "function") return;
      const lost = () => !document.activeElement || document.activeElement === document.body;
      // 연 단추가 다시 그려져 바뀌었으면(목록이 새로 그려졌을 때) 같은 이름(aria-label)의 단추를 찾는다
      const label = prev.getAttribute && prev.getAttribute("aria-label"), tag = prev.tagName;
      const now = () => (prev.isConnected ? prev : label && typeof CSS !== "undefined" ? document.querySelector(`.ui2 ${tag}[aria-label="${CSS.escape(label)}"]`) : null);
      const back = () => { const el = now(); if (el && !el.disabled) { el.focus({ preventScroll: true }); return true; } return false; };
      if (back()) return;
      let n = 0; const tm = setInterval(() => { if (++n > 30 || !lost() || back()) clearInterval(tm); }, 100);
    };
  }, []);
  const onKeyDown = (e) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); if (onClose) onClose(); return; }
    if (e.key !== "Tab" || !ref.current) return; // 초점이 시트 밖으로 나가지 않게 돈다
    const items = [...ref.current.querySelectorAll(FOCUSABLE)]; if (!items.length) return;
    const i = items.indexOf(document.activeElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); items[items.length - 1].focus(); }
    else if (!e.shiftKey && i === items.length - 1) { e.preventDefault(); items[0].focus(); }
  };
  return html`<div class="u2-dscrim" onClick=${onClose}></div>
    <section class=${"u2-small " + cls} ref=${ref} role=${role} aria-modal="true" aria-label=${label} tabindex="-1" onKeyDown=${onKeyDown}>${children}</section>`;
}

/**
 * 확인 시트(문서 04 5절, T-078 3단계: 브라우저 confirm·alert 대신). 질문과 단추 두 개(그만두기 · 하기). cancel이 null이면 단추 하나(알림).
 * warn이면 질문 줄을 흙빛 ⚠로 보인다(확인이 필요하거나 잘못된 상태에만, 문서 04 3절).
 * alt를 주면 세 번째 선택지(onAlt)를 둔다(T-078 6단계: 대안 적용의 "유지하고 적용 / 배치 풀고 적용 / 취소"). 세 단추는 한 줄에 들지 않아 위에서 아래로 쌓고, 처음 초점은 취소에 둔다
 */
export function ConfirmSheet({ title = null, text, ok = "확인", cancel = "그만두기", alt = null, warn = false, onOk, onCancel, onAlt = null }) {
  return html`<${SmallSheet} label=${title || text} role="alertdialog" onClose=${cancel === null ? onOk : onCancel} cls="u2-confirm">
    ${title && html`<h2 class="u2-small-title">${title}</h2>`}
    ${warn ? html`<p class="u2-warnline"><${Icon} name="alert" size=${16} /><span>${text}</span></p>` : html`<p class="u2-confirm-q">${text}</p>`}
    ${alt ? html`<div class="u2-confirm-row is-stack">
      <button type="button" class="u2-btn is-primary" onClick=${onOk}>${ok}</button>
      <button type="button" class="u2-btn is-quiet" onClick=${onAlt}>${alt}</button>
      ${cancel !== null && html`<button type="button" class="u2-btn is-quiet" data-autofocus="true" onClick=${onCancel}>${cancel}</button>`}
    </div>` : html`<div class="u2-confirm-row">
      ${cancel !== null && html`<button type="button" class="u2-btn is-quiet" onClick=${onCancel}>${cancel}</button>`}
      <button type="button" class="u2-btn is-primary" onClick=${onOk}>${ok}</button>
    </div>`}
  </${SmallSheet}>`;
}

/** 메뉴 시트: 제목(과 작은 보조 줄), 닫기 단추, 줄 목록. 블록 메뉴·날짜 머리 메뉴·날짜 고르기에 쓴다 */
export function MenuSheet({ title, sub = null, label = null, onClose, onBack = null, children }) {
  return html`<${SmallSheet} label=${label || title} onClose=${onClose} cls="u2-menusheet">
    <header class="u2-small-hd">
      ${onBack && html`<button type="button" class="u2-small-x" aria-label="뒤로" onClick=${onBack}><${Icon} name="chevLeft" size=${18} /></button>`}
      <div class="u2-small-ttl"><h2 class="u2-small-title">${title}</h2>${sub && html`<p class="u2-small-sub">${sub}</p>`}</div>
      <button type="button" class="u2-small-x" aria-label="닫기" onClick=${onClose}><${Icon} name="close" size=${18} /></button>
    </header>
    <div class="u2-small-body">${children}</div>
  </${SmallSheet}>`;
}
/** 메뉴 시트의 한 줄(44px 이상): 아이콘, 글, 보조 글, 오른쪽 값 */
export function MenuRow({ icon = null, label, sub = null, value = null, onClick, disabled = false, current = false }) {
  return html`<button type="button" class=${"u2-mrow" + (current ? " is-current" : "")} disabled=${disabled} aria-current=${current ? "true" : undefined} onClick=${onClick}>
    ${icon && html`<${Icon} name=${icon} size=${18} />`}
    <span class="u2-mrow-tx"><span class="u2-mrow-lb">${label}</span>${sub && html`<small>${sub}</small>`}</span>
    ${value != null && html`<span class="u2-mrow-v">${value}</span>`}
  </button>`;
}

/**
 * 제안 보내기 시트(서브 수립자, E7 4절 6항). 1판 components/proposal_sheet.js에서 복사(T-078): 대상과 변경 내용을 보여 주고 메모를 받아 보낸다.
 * 2판: 작은 시트 모양, 날짜는 2판 표기. describe(draft)는 사람이 읽는 한 줄, onSubmit(draft, memo)는 보내기(실패하면 던진다)
 */
export function ProposalSheet({ draft, dates = [], describe, onSubmit, onClose, kindLabel = {}, memoMax = 500 }) {
  const [memo, setMemo] = useState("");
  const [date, setDate] = useState((draft.value && draft.value.date) || "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const withDate = draft.kind === "add"; // 추가 제안은 배치할 날짜를 함께 고를 수 있다
  const current = withDate ? { ...draft, value: { ...draft.value, date: date || undefined } } : draft;
  const needMemo = draft.kind === "memo";
  const send = async () => {
    setBusy(true); setErr(null);
    try { await onSubmit(current, memo); } catch (e) { setErr(e.message || String(e)); setBusy(false); }
  };
  return html`<${SmallSheet} label="제안 보내기" onClose=${onClose} cls="u2-propose">
    <header class="u2-small-hd"><div class="u2-small-ttl"><h2 class="u2-small-title">제안 보내기 <span class="u2-tag is-gold">${kindLabel[draft.kind] || draft.kind}</span></h2></div>
      <button type="button" class="u2-small-x" aria-label="닫기" onClick=${onClose}><${Icon} name="close" size=${18} /></button></header>
    <div class="u2-small-body">
      ${!needMemo && html`<p class="u2-confirm-q">${describe({ ...current, memo })}</p>`}
      ${needMemo && draft.target && draft.target.name && html`<p class="u2-confirm-q">${draft.target.name}에 대한 메모</p>`}
      ${withDate && dates.length > 0 && html`<label class="u2-field"><span>배치할 날짜(선택)</span><select class="u2-input" value=${date} onChange=${(e) => setDate(e.target.value)}><option value="">정하지 않음</option>${dates.map((d, i) => html`<option value=${d}>${i + 1}일째 ${shortDate(d)}</option>`)}</select></label>`}
      <label class="u2-field"><span>${needMemo ? "메모" : "덧붙일 말(선택)"}</span>
        <textarea class="u2-input" rows="3" maxlength=${memoMax} value=${memo} placeholder=${needMemo ? "메인 수립자에게 전할 내용" : "제안하는 이유"} onInput=${(e) => setMemo(e.target.value)}></textarea></label>
      <p class="u2-small-note">제안은 계획과 따로 저장됩니다. 메인 수립자가 승인해야 계획에 반영됩니다.</p>
      ${err && html`<p class="u2-warnline"><${Icon} name="alert" size=${16} /><span>보내지 못했습니다: ${err}</span></p>`}
      <div class="u2-confirm-row">
        <button type="button" class="u2-btn is-quiet" onClick=${onClose}>취소</button>
        <button type="button" class="u2-btn is-primary" disabled=${busy || (needMemo && !memo.trim())} onClick=${send}>${busy ? "보내는 중…" : "제안 보내기"}</button>
      </div>
    </div>
  </${SmallSheet}>`;
}
