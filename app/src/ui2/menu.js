// 2판 메뉴 시트(T-078 8단계). docs/03-screen-flow.md 2판 2절 "메뉴 시트"·3절, docs/04-design-rules.md 2판 4·5·9절, 기준 시안 B2(#s7: 오른쪽 위 메뉴 단추에서 내려오는 판).
// 한 장 안에 묶음 머리 다섯(공유, 여행 저장소, 서브 수립자, 데이터와 출처, 앱 정보)을 두고 그 자리에서 펼친다(Fold, 한 번에 하나). 새 화면을 겹쳐 열지 않는다.
// 머리 아래에 저장 상태 한 줄(연결됨·역할·저장 안 된 변경·오래됨·대기 제안)과, 저장할 것이 있으면 메인 수립자의 "저장" 단추.
// 1판에서 복사(T-078): screens/s7_share.js(공유 링크, 제안 목록·승인·거절·메모 제안, 승인된 메모, 구글맵 KML·CSV, 하루 경유지 링크, 계획 파일 내려받기·가져오기),
// screens/s8_settings.js(저장소·Key·토큰, 연결 확인·불러오기·초기화·저장·연결 해제, 상태·역할·수립자·버전·호출 한도, 보존된 내 변경, 서브 수립자, 출처 표기, 앱 정보).
// 역할 조건은 1판과 같다(menumodel.menuAccess·repoButtons). 브라우저 확인 창 대신 확인 시트(ask)를 쓴다(초기화, 보존된 내 변경 다시 적용·버리기).
// 바뀐 문구: 설계 문서 번호((E7), (R-27), (R-09), (D-011)), 묶음 번호, 데이터 통계 수치(장소 N곳·1등급 N곳·도시 N곳)는 보이지 않는다. 데이터 기준일과 출처 표기(출처·라이선스·문구·링크)는 보인다.
import { html, useEffect, useRef, useState } from "../lib.js";
import { Fold, Tag } from "./components.js";
import { Icon } from "./icons.js";
import { GROUP_INFO, menuGroups, menuAccess, roleText, proposalNote, syncStatus, shareUrl, dataDate, sourceRows, v1CityName, exportView, limitText, MYMAPS_NOTE, dayLinkRows, sheetDoc, proposalRows, noteRows, subError, repoButtons, versionView, rateText, resultText, APP_NAME, ROLE_HELP } from "./menumodel.js";
import { exportPlanJson, importPlanJson, fileName } from "../engines/export.js";
import { placeName } from "../data/places.js";
import { destName } from "../data/dest.js";
import { copySheet } from "./sheetdoc.js";

/**
 * 일정표에 보일 값(T-111, D-104. menumodel.sheetDoc)을 지금 계획으로 만든다. 일정이 없으면 null. 메뉴의 "글로 복사"와 일정표 화면(app2.js)이 같이 쓴다.
 * t: controller, data: 기준 데이터(출처 표기)
 */
export function sheetDocOf(t, data) {
  const cityName = (id) => { const c = t.cityById(id); return c ? destName(c) : id; };
  return sheetDoc({ plan: t.plan, getPlace: t.getPlace, cityName, cityOf: t.cityById, sources: sourceRows(data && data.attribution).map((s) => s.text || s.name).filter(Boolean) });
}

/** 파일 내려받기(1판 S7 download에서 복사): 기기 안에서 만든 글을 파일로 저장한다(외부 요청 없음) */
function download(name, text, type) {
  const blob = new Blob([text], { type }); const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** 동작 한 번(1판 S7·S8의 run): 바쁜 표시, 끝나면 결과 한 줄(성공은 보조색, 실패는 흙빛) */
function useRun() {
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState(null);
  const run = async (label, fn) => {
    setBusy(label); setMsg(null);
    try { const m = await fn(); setMsg(resultText(label, { message: m })); } catch (e) { setMsg(resultText(label, { err: e })); } finally { setBusy(null); }
  };
  return { busy, msg, setMsg, run };
}
const Msg = ({ msg }) => (msg ? (msg.ok ? html`<p class="u2-mnote" role="status">${msg.text}</p>` : html`<p class="u2-warnline u2-mwarn" role="alert"><${Icon} name="alert" size=${16} /><span>${msg.text}</span></p>`) : null);

/**
 * 메뉴 시트. t: controller, data: 기준 데이터(출처 표기, 도시), open: 펼친 묶음 키(없으면 null), setOpen, ask: 확인 시트, headRef: 제목(열릴 때 초점)
 */
export function MenuPanel({ t, data, open, setOpen, ask, headRef, onClose = null, onSheet = null }) {
  const st = t.sync || {};
  const role = t.role, connected = !!st.connected;
  const acc = menuAccess({ role, connected });
  const status = syncStatus({ connected, dirty: !!st.dirty, stale: !!st.stale, conflict: !!t.conflict, role, pending: t.pendingCount || 0 });
  const groups = menuGroups({ role, connected });
  const save = useRun();
  const panel = useRef(null);
  // 묶음을 펼치면 그 머리가 판 맨 위(붙어 있는 제목 아래)에 오게 한다(판 안에서만 움직인다). 앞서 펼친 묶음이 접히는 동안(0.3초)에도 머리가 그 자리에 있게 매 프레임 맞춘다
  useEffect(() => {
    if (!open || !panel.current) return;
    const p = panel.current, t0 = typeof performance !== "undefined" ? performance.now() : 0;
    let raf = 0;
    const pin = () => {
      const hd = p.querySelector(`[data-mg="${open}"]`), head = p.querySelector(".u2-menu-hd");
      if (hd) p.scrollTop = Math.max(0, Math.min(hd.offsetTop - (head ? head.offsetHeight : 0) - 4, p.scrollHeight - p.clientHeight));
      if (performance.now() - t0 < 420) raf = requestAnimationFrame(pin);
    };
    raf = requestAnimationFrame(pin);
    return () => cancelAnimationFrame(raf);
  }, [open]);
  const summary = {
    share: acc.proposals ? "제안 · 링크 · 구글맵 파일 · 계획 파일" : "링크 · 구글맵 파일 · 경로 링크 · 계획 파일",
    repo: connected ? roleText(role) : "저장소 · Key · 토큰 · 역할 · 버전",
    subs: `${((st.roles && st.roles.sub) || []).length}명`,
    data: "기준일 · 출처 표기",
    about: "버전과 역할 안내",
  };
  const value = {
    share: acc.decide && t.pendingCount > 0 ? html`<span class="u2-mg-badge">제안 ${t.pendingCount}</span>` : null,
    repo: connected ? html`<span class=${"u2-mg-state" + (status.badge === "warn" ? " is-warn" : "")}>${status.state === "dirty" ? "저장 안 됨" : status.state === "stale" ? "오래됨" : status.state === "conflict" ? "충돌" : "연결됨"}</span>` : null,
    data: html`<span class="u2-mg-v">${dataDate(data.attribution && data.attribution.generated)}</span>`,
  };
  // T-078 9단계(문서 04 10절): 뒤를 덮는 판이라 대화 상자(aria-modal)로 알린다. 닫기는 위의 메뉴 단추(X)가 맡고, 판 밖으로 나갈 수 없는 읽기 프로그램을 위해
  // 판 안에도 "메뉴 닫기"를 둔다(평소에는 숨기고 키보드 초점이 오면 보인다). Tab은 메뉴 단추와 이 판 안에서만 돈다(app2.js)
  return html`<section class="u2-menu" ref=${panel} role="dialog" aria-modal="true" aria-labelledby="u2-menu-title">
    <div class="u2-menu-hd">
      <h2 tabindex="-1" ref=${headRef} id="u2-menu-title">메뉴</h2>
      ${onClose && html`<button type="button" class="u2-menu-x" onClick=${onClose}><${Icon} name="close" size=${16} />메뉴 닫기</button>`}
      <div class=${"u2-sync" + (status.badge === "warn" ? " is-warn" : status.badge ? " is-dot" : "")} role="status">
        <${Icon} name=${status.badge === "warn" ? "alert" : status.state === "dirty" ? "export" : connected ? "check" : "data"} size=${16} />
        <span>${status.line}</span>
        ${acc.save && (st.dirty || st.stale) && html`<button type="button" class="u2-btn is-primary is-sm u2-sync-save" disabled=${!!save.busy} onClick=${() => save.run("저장", t.onSave)}>${save.busy ? "저장 중…" : "저장"}</button>`}
      </div>
      <${Msg} msg=${save.msg} />
    </div>
    ${groups.map((k) => html`<section class=${"u2-mg" + (open === k ? " is-open" : "")} key=${k} aria-label=${GROUP_INFO[k].title}>
      <button type="button" class="u2-mg-hd" data-mg=${k} aria-expanded=${open === k ? "true" : "false"} aria-controls=${"u2-mg-" + k} onClick=${() => setOpen(open === k ? null : k)}>
        <${Icon} name=${GROUP_INFO[k].icon} size=${19} />
        <span class="u2-mg-tx"><b>${GROUP_INFO[k].title}</b><small>${summary[k]}</small></span>
        ${value[k]}
        <${Icon} name="chevDown" cls="u2-mg-chev" size=${18} />
      </button>
      <${Fold} open=${open === k} cls="u2-ex u2-mgfold"><div class="u2-mg-body" id=${"u2-mg-" + k}>
        ${k === "share" ? html`<${ShareBody} t=${t} data=${data} acc=${acc} setOpen=${setOpen} onSheet=${onSheet} />`
          : k === "repo" ? html`<${RepoBody} t=${t} acc=${acc} ask=${ask} />`
          : k === "subs" ? html`<${SubsBody} t=${t} />`
          : k === "data" ? html`<${DataBody} data=${data} e5Index=${t.e5Index} />`
          : html`<${AboutBody} />`}
      </div></${Fold}>
    </section>`)}
  </section>`;
}

// ── 공유(1판 S7) ──
function ShareBody({ t, data, acc, setOpen, onSheet = null }) {
  const plan = t.plan;
  const [scope, setScope] = useState("itinerary");
  const [copy, setCopy] = useState(null);
  const [sheetMsg, setSheetMsg] = useState(null); // 일정표 글 복사의 결과
  const hasItin = !!(plan.itinerary && (plan.itinerary.days || []).length);
  const catName = (id) => ((data.categories || []).find((c) => c.id === id) || {}).ko || id; // 내보내는 파일의 설명 칸에 쓰는 범주 이름(D-104)
  const period = plan.trip || {}; // KML·CSV 파일 이름에 넣는 여행 기간(D-104)
  const file = useRun();
  const url = shareUrl(t.cfg, typeof location !== "undefined" ? location : null);
  const cityName = v1CityName(data.cities);
  const ex = exportView({ plan, getPlace: t.getPlace, cityName, catName, scope });
  const lim = limitText(ex.lim);
  const days = dayLinkRows({ plan, getPlace: t.getPlace, cityName: (id) => { const c = t.cityById(id); return c ? destName(c) : id; } });
  const doCopy = async () => {
    try { await navigator.clipboard.writeText(url); setCopy({ ok: true, text: "링크를 복사했습니다." }); }
    catch { setCopy({ ok: false, text: "복사하지 못했습니다. 위 칸의 링크를 직접 골라 복사하세요." }); }
  };
  /** 일정표를 글로 복사(D-104). 복사하지 못하면 일정표 화면에서 글을 골라 복사하게 알린다 */
  const doCopySheet = async () => {
    const doc = sheetDocOf(t, data);
    setSheetMsg(doc && (await copySheet(doc)) ? { ok: true, text: "일정표를 글로 복사했습니다. 메신저에 붙여 넣으세요." } : { ok: false, text: "복사하지 못했습니다. \"일정표 보기\"를 열어 글을 직접 골라 복사하세요." });
  };
  /** 계획 파일 가져오기(1판 S7 onFile): 형식을 검사하고 지금 계획을 바꾼다. 2판: 되돌리기 알림 */
  const onFile = async (e) => {
    const f = e.currentTarget.files[0]; const input = e.currentTarget; if (!f) return;
    file.setMsg(null);
    try {
      const p = importPlanJson(await f.text());
      t.withUndo(`계획 파일을 가져왔습니다. 고른 장소 ${p.selection.length}곳.`, () => t.importPlan(p));
      file.setMsg({ ok: true, text: `가져옴: 고른 장소 ${p.selection.length}곳` });
    } catch (err) { file.setMsg({ ok: false, text: `가져오기 실패: ${err.message || err}` }); }
    input.value = "";
  };
  return html`
    <h3 class="u2-mh3">일정표</h3>
    <p class="u2-mnote">${hasItin ? "날짜별 시각, 이동, 영업시간, 구글맵 링크를 한 장에 모읍니다. 인쇄하거나 PDF로 저장하고, 글로 복사해 메신저에 붙일 수 있습니다." : "일정을 만들면 일정표를 내보낼 수 있습니다."}</p>
    <div class="u2-mbtns">
      <button type="button" class="u2-btn is-quiet is-sm" disabled=${!hasItin || !onSheet} onClick=${onSheet}><${Icon} name="calendar" size=${16} />일정표 보기</button>
      <button type="button" class="u2-btn is-quiet is-sm" disabled=${!hasItin} onClick=${doCopySheet}><${Icon} name="link" size=${16} />글로 복사</button>
    </div>
    <${Msg} msg=${sheetMsg} />

    <h3 class="u2-mh3">공유 링크</h3>
    ${url ? html`<p class="u2-mnote">받는 사람은 이 링크를 열고 Key를 따로 입력합니다. Key는 링크에 넣지 않습니다.</p>
      <div class="u2-linkrow"><input class="u2-input u2-linkin" readonly value=${url} aria-label="공유 링크" onFocus=${(e) => e.currentTarget.select()} />
        <button type="button" class="u2-btn is-quiet is-sm" onClick=${doCopy}><${Icon} name="link" size=${16} />복사</button></div>
      <${Msg} msg=${copy} />`
    : html`<p class="u2-mnote">여행 저장소를 연결하면 공유 링크가 생깁니다.</p>
      <button type="button" class="u2-btn is-quiet is-sm" onClick=${() => setOpen("repo")}><${Icon} name="settings" size=${16} />여행 저장소 열기</button>`}

    <${Proposals} t=${t} acc=${acc} />
    <${Notes} t=${t} />

    <h3 class="u2-mh3">구글맵에 장소 저장</h3>
    <div class="u2-lseg u2-mseg" role="group" aria-label="저장할 장소">
      <button type="button" aria-pressed=${scope === "itinerary" ? "true" : "false"} onClick=${() => setScope("itinerary")}><span>일정 장소 ${ex.dayCount}</span></button>
      <button type="button" aria-pressed=${scope === "selection" ? "true" : "false"} onClick=${() => setScope("selection")}><span>고른 장소 ${ex.selCount}</span></button>
    </div>
    <p class="u2-mnote">${MYMAPS_NOTE}</p>
    <p class=${"u2-mlim" + (lim.ok ? "" : " is-warn")}><${Icon} name=${lim.ok ? "check" : "alert"} size=${15} />${lim.text}</p>
    <div class="u2-mbtns">
      <button type="button" class="u2-btn is-quiet is-sm" disabled=${!ex.places.length || !ex.lim.kmlOk} onClick=${() => download(fileName("kml", period), ex.kml, "application/vnd.google-earth.kml+xml")}><${Icon} name="download" size=${16} />KML 내려받기</button>
      <button type="button" class="u2-btn is-quiet is-sm" disabled=${!ex.places.length || !ex.lim.rowsOk} onClick=${() => download(fileName("csv", period), ex.csv(), "text/csv")}><${Icon} name="download" size=${16} />CSV 내려받기</button>
    </div>

    <h3 class="u2-mh3">하루 경유지 링크</h3>
    ${!plan.itinerary ? html`<p class="u2-mnote">일정을 만들면 날짜별 구글맵 경로 링크가 생깁니다. 구간의 수단을 따르고 경유지는 모바일 구글맵에 맞춰 3곳까지 묶습니다.</p>`
      : html`<p class="u2-mnote">숙소(일정의 출발점)에서 그날 장소를 차례로 잇는 구글맵 경로입니다. 구간의 수단(도보, 대중교통, 운전)을 따르고, 수단이 같은 구간은 경유지 3곳까지 묶습니다.</p>
        <ul class="u2-dlinks">${days.map((d) => html`<li key=${d.date}><p class="u2-dl-hd"><b>${d.n}일째</b> ${d.dateText} · ${d.city}</p>
          ${d.links.length === 0 ? html`<p class="u2-mnote">장소 없음</p>` : d.links.map((l) => html`<a class="u2-dlink" href=${l.url} target="_blank" rel="noopener" aria-label=${`${d.n}일째 ${l.label}: ${l.route}, 구글맵에서 열기`}>
            <span class="u2-dl-k">${l.label}</span><span class="u2-dl-r">${l.route}</span><${Icon} name="chevRight" size=${16} /></a>`)}</li>`)}</ul>`}

    <h3 class="u2-mh3">계획 파일</h3>
    <div class="u2-mbtns">
      <button type="button" class="u2-btn is-quiet is-sm" onClick=${() => download(fileName("json"), exportPlanJson(plan), "application/json")}><${Icon} name="download" size=${16} />계획 파일 내려받기</button>
      ${acc.importPlan && html`<label class="u2-btn is-quiet is-sm u2-filebtn"><${Icon} name="export" size=${16} />가져오기<input type="file" accept="application/json,.json" onChange=${onFile} /></label>`}
    </div>
    <p class="u2-mnote">암호화하지 않은 JSON 파일입니다.${acc.importPlan ? " 가져오면 지금 계획을 바꾸고 이 기기에 저장합니다. 연결한 여행 저장소에는 저장해야 반영됩니다." : ""}</p>
    <${Msg} msg=${file.msg} />`;
}

/** 제안(1판 S7 Proposals): 메인은 전체 목록과 승인·거절, 서브는 자기 제안의 상태와 메모 제안, 그 밖의 역할은 안내만 */
function Proposals({ t, acc }) {
  const r = useRun();
  const [act, setAct] = useState(null);
  const note = proposalNote(t.role);
  if (!acc.proposals) return html`<h3 class="u2-mh3">제안</h3><p class="u2-mnote">${note}</p>`;
  const nameOf = (id) => { const p = t.getPlace(id); return p ? placeName(p) : null; };
  const pr = proposalRows({ list: t.proposals.list, role: t.role, account: t.sync.account, nameOf, dayOf: t.dayOfPlace });
  const decide = (p, status) => { setAct(p.id); r.run(status === "approved" ? "승인" : "거절", () => t.onDecide(p, status)).finally(() => setAct(null)); };
  return html`<div class="u2-mh3 u2-mh3-row"><h3>제안</h3>
      ${pr.pending > 0 ? html`<span class="u2-mg-badge">${pr.pending}건 대기</span>` : html`<span class="u2-mh3-sm">대기 없음</span>`}
      <button type="button" class="u2-btn is-quiet is-sm u2-mh3-btn" disabled=${!!r.busy} onClick=${() => r.run("새로 고침", () => t.refreshProposals())}>새로 고침</button></div>
    ${acc.memo && html`<p class="u2-mnote">장소의 선택, 날짜, 머무는 시간을 바꾸면 제안으로 보내집니다. 그 밖의 의견은 메모로 보내세요.</p>
      <button type="button" class="u2-btn is-quiet is-sm" aria-haspopup="dialog" onClick=${() => t.propose("memo")}>메모 제안 쓰기</button>`}
    ${!t.proposals.loaded ? html`<p class="u2-mnote">제안을 읽는 중…</p>` : pr.rows.length === 0 ? html`<p class="u2-mnote">${acc.decide ? "받은 제안이 없습니다." : "보낸 제안이 없습니다."}</p>`
      : html`<ul class="u2-props">${pr.rows.map((x) => html`<li key=${x.id} class=${"u2-prop is-" + x.status}>
          <p class="u2-prop-t">${x.text}</p>
          <p class="u2-prop-m"><span class="u2-prop-k">${x.kind}</span><span class=${"u2-prop-s is-" + x.status}>${x.status === "approved" ? html`<${Icon} name="check" size=${13} />` : null}${x.statusText}</span><span>${x.by}</span></p>
          ${x.memo && html`<p class="u2-prop-memo">“${x.memo}”</p>`}
          ${x.decided && html`<p class="u2-mnote">${x.decided}</p>`}
          ${acc.decide && x.pending && html`<div class="u2-mbtns">
            <button type="button" class="u2-btn is-primary is-sm" disabled=${!!r.busy} onClick=${() => decide(x.p, "approved")}>${act === x.id && r.busy === "승인" ? "처리 중…" : "승인"}</button>
            <button type="button" class="u2-btn is-quiet is-sm" disabled=${!!r.busy} onClick=${() => decide(x.p, "rejected")}>거절</button></div>`}
        </li>`)}</ul>`}
    ${t.proposals.unreadable > 0 && html`<p class="u2-mnote">읽지 못한 제안 파일 ${t.proposals.unreadable}개(Key가 다르거나 손상됨).</p>`}
    <${Msg} msg=${r.msg} />`;
}

/** 승인된 메모 제안(1판 S7 "메모") */
function Notes({ t }) {
  const rows = noteRows(t.plan.notes || [], (id) => { const p = t.getPlace(id); return p ? placeName(p) : null; });
  if (!rows.length) return null;
  return html`<h3 class="u2-mh3">메모<small>승인된 메모 제안</small></h3>
    <ul class="u2-mnotes">${rows.map((n, i) => html`<li key=${i}>${n.head && html`<b>${n.head}</b>: `}${n.text}${n.by && html` <span class="u2-mh3-sm">— ${n.by}</span>`}</li>`)}</ul>`;
}

// ── 여행 저장소(1판 S8) ──
function RepoBody({ t, acc, ask }) {
  const cfg = t.cfg || {}, st = t.sync || {};
  const r = useRun();
  const b = repoButtons({ cfg, connected: !!st.connected, role: t.role, busy: !!r.busy });
  const subs = (st.roles && st.roles.sub) || [];
  const ver = versionView(st), rate = rateText(st.rate);
  const set = (k) => (e) => t.setCfg({ ...cfg, [k]: e.currentTarget.value });
  const init = async () => {
    const ok = await ask({ title: "저장소 초기화", text: "저장소를 초기화합니다. 기존 계획 파일이 있으면 덮어씁니다.", ok: "초기화", warn: true });
    if (ok) r.run("초기화", t.onInit);
  };
  const restore = async () => { if (await ask({ title: "보존된 내 변경 다시 적용", text: "보존한 내 변경으로 지금 계획을 바꿉니다.", ok: "다시 적용" })) t.onRestoreMine(); };
  const drop = async () => { if (await ask({ title: "보존된 내 변경 버리기", text: "보존한 내 변경을 지웁니다.", ok: "버리기" })) t.onDropMine(); };
  return html`
    <p class="u2-mnote">여행마다 공개 GitHub 저장소 하나를 씁니다. 저장소에는 Key로 암호화한 파일만 올라갑니다. Key와 토큰은 이 기기에만 저장됩니다.</p>
    <label class="u2-field"><span>저장소(계정/저장소 이름)</span><input class="u2-input" value=${cfg.repo || ""} placeholder="예: 계정/trip-2027-es" autocomplete="off" autocapitalize="off" spellcheck="false" onInput=${set("repo")} /></label>
    ${b.repoErr && html`<p class="u2-warnline u2-mwarn"><${Icon} name="alert" size=${16} /><span>${b.repoErr}</span></p>`}
    <label class="u2-field"><span>Key(비밀 문구, 12자 이상)</span><input class="u2-input" type="password" value=${cfg.key || ""} autocomplete="off" onInput=${set("key")} /></label>
    ${b.keyErr && html`<p class="u2-warnline u2-mwarn"><${Icon} name="alert" size=${16} /><span>${b.keyErr}</span></p>`}
    ${acc.token && html`<label class="u2-field"><span>개인 접근 토큰 · 수립자만</span><input class="u2-input" type="password" value=${cfg.token || ""} placeholder="공유자는 비워 둡니다" autocomplete="off" onInput=${set("token")} /></label>
      <p class="u2-mnote">토큰은 이 저장소 하나에 Contents 쓰기 권한으로, 만료는 90일을 권합니다.</p>`}
    <div class="u2-mbtns">
      <button type="button" class="u2-btn is-primary is-sm" disabled=${b.load.disabled} onClick=${() => r.run("불러오기", () => t.onLoad())}>불러오기</button>
      ${b.save.show && html`<button type="button" class="u2-btn is-primary is-sm" disabled=${b.save.disabled} onClick=${() => r.run("저장", t.onSave)}>저장</button>`}
      <button type="button" class="u2-btn is-quiet is-sm" disabled=${b.check.disabled} onClick=${() => r.run("연결 확인", t.onCheck)}>연결 확인</button>
      <button type="button" class="u2-btn is-quiet is-sm" disabled=${b.init.disabled} onClick=${init}>초기화(첫 저장)</button>
      ${b.disconnect.show && html`<button type="button" class="u2-btn is-quiet is-sm" disabled=${b.disconnect.disabled} onClick=${t.onDisconnect}>연결 해제</button>`}
    </div>
    ${r.busy && html`<p class="u2-mnote u2-busy" role="status">${r.busy} 중…</p>`}
    <${Msg} msg=${r.msg} />
    <dl class="u2-kv">
      <div><dt>상태</dt><dd>${st.connected ? html`<span class="u2-kv-ok"><${Icon} name="check" size=${14} />연결됨</span>` : "연결 안 됨"}${st.dirty && html` · <span class="u2-kv-dirty">저장 안 된 변경</span>`}</dd></div>
      <div><dt>역할</dt><dd>${roleText(t.role)}${st.account ? ` (${st.account})` : ""}${st.connected && cfg.token && !st.account && html` <${Tag} kind="check">토큰으로 계정 확인 실패</${Tag}>`}</dd></div>
      ${st.connected && html`<div><dt>수립자</dt><dd>메인 ${(st.roles && st.roles.main) || "기록 없음"}${subs.length ? ` · 서브 ${subs.join(", ")}` : " · 서브 없음"}</dd></div>`}
      <div><dt>버전</dt><dd>${ver ? html`${ver.text} · ${ver.latest ? html`<span class="u2-kv-ok"><${Icon} name="check" size=${14} />최신</span>` : html`<${Tag} kind="check">오래됨</${Tag}>`}` : "—"}</dd></div>
      <div><dt>GitHub 호출</dt><dd>${rate || "—"}</dd></div>
    </dl>
    ${t.hasMine && html`<div class="u2-mine">
      <p class="u2-mine-t">보존된 내 변경</p>
      <p class="u2-mnote">저장 충돌 때 "최신 불러오기"를 골라 기기에 남겨 둔 내 계획입니다. 다시 적용하면 지금 계획을 덮어쓰고, 저장해야 저장소에 반영됩니다.</p>
      <div class="u2-mbtns"><button type="button" class="u2-btn is-quiet is-sm" disabled=${!acc.restoreMine} onClick=${restore}>다시 적용</button><button type="button" class="u2-btn is-quiet is-sm" onClick=${drop}>버리기</button></div>
    </div>`}`;
}

// ── 서브 수립자(1판 S8, 연결한 메인 수립자만) ──
function SubsBody({ t }) {
  const st = t.sync || {};
  const subs = (st.roles && st.roles.sub) || [];
  const [newSub, setNewSub] = useState("");
  const r = useRun();
  const err = subError(newSub, subs, st.roles && st.roles.main);
  return html`
    <p class="u2-mnote">서브 수립자는 계획을 열람하고 제안을 보냅니다. 여기에 GitHub 계정을 적고, GitHub에서도 그 계정을 이 저장소의 공동 작업자로 추가해야 제안을 올릴 수 있습니다. 서브 수립자는 자기 토큰을 여행 저장소 칸에 입력합니다.</p>
    ${subs.length === 0 ? html`<p class="u2-mnote">등록된 서브 수립자가 없습니다.</p>` : html`<ul class="u2-subs">${subs.map((s) => html`<li key=${s}><span>${s}</span>
      <button type="button" class="u2-small-x" aria-label=${`${s} 빼기`} disabled=${!!r.busy} onClick=${() => r.run("역할 변경", () => t.onSetSubs(subs.filter((x) => x !== s)))}><${Icon} name="close" size=${16} /></button></li>`)}</ul>`}
    <div class="u2-linkrow"><input class="u2-input" value=${newSub} placeholder="GitHub 계정 이름" aria-label="서브 수립자 계정" autocomplete="off" autocapitalize="off" spellcheck="false" onInput=${(e) => setNewSub(e.currentTarget.value)} />
      <button type="button" class="u2-btn is-quiet is-sm" disabled=${!newSub.trim() || !!err || !!r.busy} onClick=${() => r.run("역할 변경", async () => { const m = await t.onSetSubs([...subs, newSub.trim()]); setNewSub(""); return m; })}><${Icon} name="plus" size=${16} />추가</button></div>
    ${err && html`<p class="u2-warnline u2-mwarn"><${Icon} name="alert" size=${16} /><span>${err}</span></p>`}
    ${r.busy && html`<p class="u2-mnote u2-busy" role="status">${r.busy} 중…</p>`}
    <${Msg} msg=${r.msg} />`;
}

// ── 데이터와 출처(1판 S8 출처 표기. 문서 04 9절: 펼친 장소 설명과 같은 문구) ──
function DataBody({ data, e5Index }) {
  const att = data.attribution || {};
  const rows = sourceRows(att);
  return html`
    <dl class="u2-kv"><div><dt>데이터 기준일</dt><dd><b>${dataDate(att.generated)}</b> · 장소·도시·영업시간·가격 자료를 만든 날</dd></div></dl>
    <h3 class="u2-mh3">출처 표기</h3>
    <ul class="u2-srcs">${rows.map((s) => { const inner = html`<b>${s.name}</b><span>${s.license}</span><span>${s.text}</span>`;
      return html`<li key=${s.name}>${s.url ? html`<a class="u2-src" href=${s.url} target="_blank" rel="noopener">${inner}</a>` : html`<div class="u2-src">${inner}</div>`}</li>`; })}</ul>
    ${e5Index && html`<p class="u2-mnote">한국어 장소 설명은 위키백과·위키보야지 글과 Wikidata를 바탕으로 만든 생성 설명입니다(${e5Index.license || "CC BY-SA 4.0"}, ${dataDate(e5Index.generated)} 생성). 장소마다 펼친 설명 아래에 출처를 적었습니다.</p>`}
    <p class="u2-mnote">지도: © OpenStreetMap contributors · OpenFreeMap · © OpenMapTiles</p>
    <a class="u2-mlink" href="data/LICENSE-DATA.md" target="_blank" rel="noopener">데이터 라이선스 전문 보기<${Icon} name="chevRight" size=${16} /></a>`;
}

// ── 앱 정보(1판 S8, 개발용 묶음 번호를 뺐다). 1판 화면과 "예전 화면 열기" 링크는 T-083에서 지웠다 ──
function AboutBody() {
  return html`<p class="u2-mnote"><b>${APP_NAME}</b> · 여행 계획 앱</p>
    <p class="u2-mnote">${ROLE_HELP}</p>`;
}
