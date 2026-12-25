// 일정표 화면(T-111, D-104. docs/03-screen-flow.md 4.6절, docs/04-wireframes.md 보완 요약 6).
// 화면 전체를 덮는 일정표 한 장과 머리의 단추(인쇄·PDF 저장, 글로 복사, 닫기). 보일 값은 menumodel.sheetDoc이, 글은 engines/export.js sheetText가 만든다.
// 인쇄는 브라우저의 인쇄(window.print)를 부른다. PDF 파일을 앱이 직접 만들지 않는다(브라우저의 "PDF로 저장"을 쓴다).
// 이 화면이 열려 있는 동안 <html>에 is-docprint를 붙여 둔다. styles/ui2.css의 @media print가 그때만 일정표 말고는 모두 숨긴다(지도, 시트, 단추).
// 주소는 바꾸지 않는다(확인 시트와 같다). 닫기 단추나 Esc로 닫으면 연 단추(메뉴의 "일정표 보기")로 초점이 돌아간다.
import { html, useEffect, useRef, useState } from "../lib.js";
import { Icon } from "./icons.js";
import { Tag } from "./components.js";
import { sheetText } from "../engines/export.js";

const FOCUSABLE = 'button:not([disabled]), a[href], textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const PRINT_CLASS = "is-docprint";

/** 일정표를 글로 클립보드에 넣는다. 돌려주는 값: 넣었는가(권한이 없거나 브라우저가 막으면 false) */
export async function copySheet(doc) {
  try { await navigator.clipboard.writeText(sheetText(doc)); return true; } catch { return false; }
}

/** 일정표의 한 줄. r: menumodel.sheetDoc의 rows 항목 */
function Row({ r }) {
  const tag = r.tag ? html`<${Tag} kind=${r.tag === "계산" ? "calc" : "est"} />` : null;
  if (r.type === "move") return html`<li class="u2-doc-row is-move"><span class="u2-doc-t">${r.time}</span><div class="u2-doc-b"><b>${r.text}</b><p class="u2-doc-x">${r.note} ${tag}</p></div></li>`;
  if (r.type === "start") return html`<li class="u2-doc-row is-start"><span class="u2-doc-t">${r.time}</span><div class="u2-doc-b">${r.text}</div></li>`;
  if (r.type === "leg") return html`<li class="u2-doc-row is-leg"><span class="u2-doc-t" aria-hidden="true"></span><div class="u2-doc-b"><span aria-hidden="true">↓ </span>${r.text} ${tag}${r.alt && html`<span class="u2-doc-alt"> · 대안 ${r.alt}</span>`}</div></li>`;
  if (r.type === "gap") return html`<li class="u2-doc-row is-gap"><span class="u2-doc-t" aria-hidden="true"></span><div class="u2-doc-b">${r.text}</div></li>`;
  if (r.type === "meal") return html`<li class="u2-doc-row is-meal"><span class="u2-doc-t">${r.time}</span><div class="u2-doc-b"><b>${r.text}</b><span class="u2-doc-x"> · ${r.note}</span></div></li>`;
  // 머무는 시간은 시각 아래에 둔다(좁은 화면에서 이름이 길어도 줄이 밀리지 않는다)
  return html`<li class="u2-doc-row is-place"><span class="u2-doc-t">${r.time}<small class="u2-doc-dw">${r.dwell}</small></span><div class="u2-doc-b">
    <p class="u2-doc-nm"><span class="u2-doc-no">${r.no}</span><b>${r.name}</b>${r.local && html` <span class="u2-doc-lo" lang="es">${r.local}</span>`}</p>
    ${r.marks.length > 0 && html`<p class="u2-doc-mk">${r.marks.join(" · ")}</p>`}
    <p class="u2-doc-x">${r.hours}${r.link && html` · <a href=${r.link} target="_blank" rel="noopener" aria-label=${`${r.name}, 구글맵에서 열기`}>구글맵</a>`}</p>
    ${r.checks.length > 0 && html`<p class="u2-doc-ck"><${Icon} name="alert" size=${14} />확인 필요: ${r.checks.join(", ")}</p>`}
  </div></li>`;
}

/**
 * 일정표 화면. doc: menumodel.sheetDoc의 값(일정이 있을 때만 연다), onClose
 */
export function SheetDoc({ doc, onClose }) {
  const ref = useRef(null);
  const [msg, setMsg] = useState(null); // 복사 결과 {ok, text}. 복사하지 못하면 글을 골라 복사할 칸을 보인다
  const title0 = useRef(null); // 인쇄하는 동안 바꿔 둔 문서 제목의 원래 값
  const restoreTitle = () => { if (title0.current != null) { document.title = title0.current; title0.current = null; } };
  const closeRef = useRef(onClose); closeRef.current = onClose;
  useEffect(() => {
    const prev = document.activeElement, root = document.documentElement;
    root.classList.add(PRINT_CLASS);
    if (ref.current) ref.current.focus({ preventScroll: true });
    // 인쇄하는 동안 머리의 단추 줄이 숨겨져 누른 단추의 초점이 사라진다. 인쇄가 끝나면 초점을 일정표로 돌린다
    const afterPrint = () => { restoreTitle(); if (ref.current && !ref.current.contains(document.activeElement)) ref.current.focus({ preventScroll: true }); };
    // Esc와 Tab은 이 화면이 열려 있는 동안 창 수준에서 먼저 받는다(capture). 초점이 일정표 밖(인쇄 뒤의 body)에 있어도 Esc는 일정표만 닫고,
    // 아래에 열려 있는 메뉴의 키 처리(app2.js: Esc로 메뉴 닫기, Tab을 메뉴 안에서 돌리기)로 넘어가지 않는다. 초점은 일정표 안에서만 돈다
    const onKey = (e) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeRef.current(); return; }
      if (e.key !== "Tab" || !ref.current) return;
      e.stopPropagation();
      const items = [...ref.current.querySelectorAll(FOCUSABLE)].filter((x) => x.getClientRects().length > 0); if (!items.length) { e.preventDefault(); return; }
      const i = items.indexOf(document.activeElement);
      if (!ref.current.contains(document.activeElement)) { e.preventDefault(); items[e.shiftKey ? items.length - 1 : 0].focus(); }
      else if (e.shiftKey && i <= 0) { e.preventDefault(); items[items.length - 1].focus(); }
      else if (!e.shiftKey && i === items.length - 1) { e.preventDefault(); items[0].focus(); }
    };
    addEventListener("afterprint", afterPrint); addEventListener("keydown", onKey, true);
    return () => {
      root.classList.remove(PRINT_CLASS); removeEventListener("afterprint", afterPrint); removeEventListener("keydown", onKey, true); restoreTitle();
      if (prev && prev.isConnected && typeof prev.focus === "function") prev.focus({ preventScroll: true });
    };
  }, []);
  /** 인쇄: 저장되는 PDF의 이름이 되도록 문서 제목을 잠깐 "여행 이름 일정표"로 바꾼다(인쇄가 끝나거나 화면을 닫으면 되돌린다) */
  const doPrint = () => {
    if (title0.current == null) title0.current = document.title;
    document.title = `${doc.title} 일정표`;
    try { window.print(); } catch { restoreTitle(); }
  };
  const doCopy = async () => setMsg((await copySheet(doc)) ? { ok: true, text: "일정표를 글로 복사했습니다. 메신저에 붙여 넣으세요." } : { ok: false, text: "복사하지 못했습니다. 아래 글을 직접 골라 복사하세요." });
  return html`<section class="u2-doc" ref=${ref} role="dialog" aria-modal="true" aria-label="일정표" tabindex="-1">
    <header class="u2-doc-bar">
      <p class="u2-doc-ttl">일정표</p>
      <div class="u2-doc-acts">
        <button type="button" class="u2-btn is-primary is-sm" onClick=${doPrint}><${Icon} name="download" size=${16} />인쇄·PDF 저장</button>
        <button type="button" class="u2-btn is-quiet is-sm" onClick=${doCopy}><${Icon} name="link" size=${16} />글로 복사</button>
      </div>
      <button type="button" class="u2-small-x u2-doc-close" aria-label="일정표 닫기" onClick=${onClose}><${Icon} name="close" size=${20} /></button>
    </header>
    <div class="u2-doc-scroll">
      ${msg && (msg.ok ? html`<p class="u2-mnote u2-doc-msg" role="status">${msg.text}</p>` : html`<p class="u2-warnline u2-doc-msg" role="alert"><${Icon} name="alert" size=${16} /><span>${msg.text}</span></p>`)}
      ${msg && !msg.ok && html`<textarea class="u2-input u2-doc-raw" readonly rows="8" aria-label="일정표 글" onFocus=${(e) => e.currentTarget.select()}>${sheetText(doc)}</textarea>`}
      <article class="u2-doc-page">
        <h2 class="u2-doc-h1">${doc.title}</h2>
        ${doc.sub && html`<p class="u2-doc-sub">${doc.sub}</p>`}
        ${doc.days.map((d) => html`<section class="u2-doc-day" key=${d.date}>
          <h3 class="u2-doc-h2">${d.head}</h3>
          <p class="u2-doc-stat">${d.stat}</p>
          ${d.long && html`<p class="u2-doc-ck u2-doc-long"><${Icon} name="clock" size=${14} />${d.long}</p>`}
          ${d.rows.length > 0 && html`<ol class="u2-doc-rows">${d.rows.map((r, k) => html`<${Row} r=${r} key=${k} />`)}</ol>`}
          ${d.links.length > 0 && html`<p class="u2-doc-links"><span>구글맵 경로</span>${d.links.map((l) => html`<a href=${l.url} target="_blank" rel="noopener" key=${l.url} aria-label=${`${d.n}일째 ${l.label}: ${l.route}, 구글맵에서 열기`}>${l.label}</a>`)}</p>`}
        </section>`)}
        <footer class="u2-doc-foot">
          ${doc.out && html`<p class="u2-doc-out">${doc.out}</p>`}
          ${doc.notes.map((n, k) => html`<p key=${k}>${n}</p>`)}
          ${doc.sources && html`<p>${doc.sources}</p>`}
        </footer>
      </article>
    </div>
  </section>`;
}
