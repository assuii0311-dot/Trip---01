// 2판 일정 모드(T-078 3단계). docs/03-screen-flow.md 2판 "일정 모드: 여행 개요"·"일정 모드: 하루"·4절, docs/04-design-rules.md 2판 5절·7절, 기준 시안 B1(#s2, #s3).
// 여행 개요: 확인 필요 칩, 도시 줄(둘째 줄은 그 도시 날들의 대표 장소), 예상 비용 한 줄(누르면 항목별 막대), 날짜에 들지 못한 장소, 일정 만들기.
// 하루: 머리말 "N일째 이야기", 그날 제목, 시각 범위·장소 수·도보 합계, 도시 사이 이동 카드, 시간 비례 타임라인(블록, 이동 막대, 빈 시간, 식사, 확인 필요 줄).
// 블록 메뉴(머무는 시간, 예약 시각, 잠금, 다른 날로 옮기기, 빼기)와 날짜 머리 메뉴(이 날·전체 다시 만들기)는 controller의 1판 동작을 쓰고,
// 역할에 따라 1판 S5처럼 막거나(공유자) 제안으로 돌린다(서브). 1판 screens/s5_itinerary.js·components/cost_panel.js에서 복사(T-078)한 곳은 그 자리에 적었다.
// 블록·핀을 누르면 주소에 /p/장소 ID를 붙이고 블록 바로 아래에 장소 설명(placebody.js)을 0.3초 동안 펼친다(T-078 4단계).
// 펼친 설명의 대안 장소를 누르면 같은 자리에서 그 장소 설명으로 바꾸고(돌아가기 단추), 그날 블록에 없는 장소를 주소로 열면 타임라인 위에 따로 펼친다.
import { html, useEffect, useRef, useState } from "../lib.js";
import { StoryHead, DateStrip, Tag, MenuSheet, MenuRow, Fold, sparkle, prefersReducedMotion } from "./components.js";
import { Icon, CityArt, MODE_ICON } from "./icons.js";
import { periodTitle, tripSubline, longDate, nightsText, dayRangeText, localName } from "./model.js";
import { hhmm, dur, dist, checkReasons, itineraryChecks, placeLocal, placeTitle, cityLine, dayTitle, dayStats, dayEndMin, daySegments, timelineScale, layoutTimeline, legView, intercityView, costRows, costSummary, dayPlaceIds, ESTIMATE_NOTE, TIMETABLE_NOTE } from "./daymodel.js";
import { TRAIN_NOTE, TIMETABLE_LINK_LABEL } from "../engines/e3.js";
import { TIER_NAME } from "../engines/e6.js";
import { destName, inDest } from "../data/dest.js";
import { PlaceBody } from "./placebody.js";

const MEAL_KO = { lunch: "점심", dinner: "저녁", snack: "간식" }; // 1판 S5에서 복사(T-078)
const DWELL_STEP = 15, DWELL_MIN = 15, DWELL_MAX = 600; // 1판 S5 체류 입력의 범위와 단위(분)
const RESERVE_KO = { required: "예약 필요", recommended: "예약 권장" }; // 1판 S5의 예약 표시

/** 그 날짜의 일정(없으면 null) */
export const itinDayOf = (plan, date) => ((plan && plan.itinerary && plan.itinerary.days) || []).find((d) => d.date === date) || null;
const cityNameOf = (t, id) => { const c = t.cityById(id); return c ? destName(c) : id; };

// ── 일정 모드의 동작과 메뉴 상태 ──
/**
 * 블록 메뉴·날짜 머리 메뉴·날짜 고르기의 상태와 동작. 동작은 controller의 1판 동작(assignPlace, setDwell, setFixed, toggleLock, toggleSelect, runGenerate)을 쓴다.
 * 1판과 달라진 점: 머무는 시간·예약 시각을 바꾸면 일정을 다시 만든다(1판은 값만 바꾸고 "재생성"을 따로 눌렀다). 다시 만드는 방식은 1판 "다른 날로"(onMoveToDay)와 같은 전체 다시 만들기다.
 * 되돌릴 수 있는 동작에는 되돌리기 알림을 띄우고(문서 04 5절), 다시 만들기는 확인 시트를 거친다.
 * deps: {go(patch, opts), ask({title, text, ok, cancel}) → Promise<boolean>, getNav()}
 */
export function usePlanUi(t, deps) {
  const [menu, setMenu] = useState(null); // {kind: "block"|"day"|"move", id?, date?, view?}
  const tRef = useRef(t); tRef.current = t;
  const dRef = useRef(deps); dRef.current = deps;
  const T = () => tRef.current;
  const nameOf = (id) => placeTitle(T().getPlace(id)) || "장소";
  const dayNo = (date) => T().days.findIndex((d) => d.date === date) + 1;
  const close = () => setMenu(null);
  const clearPlace = (id) => { if (dRef.current.getNav().place === id) dRef.current.go({ place: null }, { replace: true }); };
  const editOnly = () => { if (T().canEdit) return true; T().deny(); return false; };
  const actions = {
    /** 처음 만들기(1판 "일정 생성") */
    generate: () => T().runGenerate(),
    /** 고른 장소가 바뀐 뒤 다시 만들기(1판 일정표의 "일정 다시 만들기") */
    regenDrift: () => T().withUndoAsync("일정을 다시 만들었습니다.", () => T().runGenerate()),
    /** 전체 다시 만들기(1판 "전체 재생성") */
    regenAll: async () => {
      close(); if (!editOnly()) return;
      const ok = await dRef.current.ask({ title: "전체 다시 만들기", text: "모든 날의 일정을 다시 만들까요? 잠근 장소와 날짜를 직접 정한 장소는 그 날에 둡니다.", ok: "다시 만들기" });
      if (ok) await T().withUndoAsync("일정을 다시 만들었습니다.", () => T().runGenerate());
    },
    /** 이 날 다시 만들기(1판 "이 날 재생성"): 다른 날의 순서는 그대로 둔다 */
    regenDay: async (date) => {
      close(); if (!editOnly()) return;
      const n = dayNo(date);
      const ok = await dRef.current.ask({ title: "이 날 다시 만들기", text: `${n}일째 일정을 다시 만들까요? 다른 날의 순서는 그대로 둡니다.`, ok: "다시 만들기" });
      if (ok) await T().withUndoAsync(`${n}일째를 다시 만들었습니다.`, () => T().runGenerate(date));
    },
    /**
     * 다른 날로 옮기기(1판 onMoveToDay: 날짜에 넣고 전체 다시 만들기). 서브는 제안.
     * 그 날에 시간이 모자라면 일정 생성이 그 장소(또는 그 날의 다른 장소)를 날짜에 들지 못한 장소로 남긴다(1판과 같다). 알림은 다시 만든 결과대로 쓴다
     */
    moveTo: (id, date) => {
      close(); const t0 = T();
      if (t0.role === "sub") { t0.assignPlace(id, date); return; }
      if (!editOnly()) return;
      const n = dayNo(date);
      const text = () => {
        const d = itinDayOf(T().getPlan(), date), landed = !!d && d.items.some((x) => x.kind === "place" && x.id === id);
        return landed ? `${nameOf(id)}을(를) ${n}일째로 옮기고 일정을 다시 만들었습니다.` : `${nameOf(id)}을(를) ${n}일째에 넣었지만 시간이 모자라 날짜에 들지 못한 장소로 남았습니다.`;
      };
      return t0.withUndoAsync(text, async () => { T().assignPlace(id, date); await T().runGenerate(); });
    },
    /** 일정에서 빼기: 고른 장소에서 빼고(1판 toggleSelect) 일정을 다시 만든다. 서브는 빼기 제안 */
    remove: (id) => {
      close(); const t0 = T(); const picked = t0.plan.selection.includes(id);
      if (t0.role === "sub") { if (picked) t0.toggleSelect(id); else t0.deny(); return; }
      if (!editOnly()) return;
      clearPlace(id);
      return t0.withUndoAsync(`${nameOf(id)}을(를) 일정에서 뺐습니다.`, async () => { if (picked) T().toggleSelect(id); await T().runGenerate(); });
    },
    /** 머무는 시간(1판 체류 입력). 서브는 제안 */
    dwell: (id, min) => {
      close(); const t0 = T();
      if (t0.role === "sub") { t0.setDwell(id, min); return; }
      if (!editOnly()) return;
      return t0.withUndoAsync(`${nameOf(id)}의 머무는 시간을 ${dur(min)}으로 바꾸고 일정을 다시 만들었습니다.`, async () => { T().setDwell(id, min); await T().runGenerate(); });
    },
    /** 예약 시각(1판 예약 시각 입력, 메인만). 빈 값이면 지운다 */
    fixed: (id, v) => {
      close(); if (!editOnly()) return;
      return T().withUndoAsync(v ? `${nameOf(id)}의 예약 시각을 ${v}로 정하고 일정을 다시 만들었습니다.` : `${nameOf(id)}의 예약 시각을 지우고 일정을 다시 만들었습니다.`, async () => { T().setFixed(id, v || null); await T().runGenerate(); });
    },
    /** 잠금(1판 잠금 단추, 메인만): 다시 만들어도 그 날에 둔다 */
    lock: (id) => {
      close(); if (!editOnly()) return;
      const on = !((T().plan.locks || {})[id]);
      T().withUndo(on ? `${nameOf(id)}을(를) 잠갔습니다. 다시 만들어도 이 날에 둡니다.` : `${nameOf(id)}의 잠금을 풀었습니다.`, () => T().toggleLock(id));
    },
  };
  return { menu, setMenu, close, actions, nameOf, dayNo };
}

// ── 여행 개요 ──
// 개요의 도시 줄은 앱을 연 뒤 처음 보일 때만 올라오며 나타난다(문서 04 7절: 날짜를 바꾸거나 다시 그릴 때 되풀이하지 않는다)
let overviewIntroShown = false;
/**
 * 일정 모드의 여행 개요(문서 03 2판): 이야기 머리말, 기간·인원·도시 수, 확인 필요 수, 날짜 띠, 도시 줄, 예상 비용, 날짜에 들지 못한 장소.
 * openPlace(n, id): 그 날로 가서 그 장소를 펼친다(확인 필요 칩)
 */
export function Overview({ t, runs, rows, cityName, pickDay, openPlace, pui }) {
  const [intro] = useState(() => !overviewIntroShown);
  useEffect(() => { overviewIntroShown = true; }, []);
  const plan = t.plan, trip = plan.trip, it = plan.itinerary;
  const itDays = (it && it.days) || [];
  const checks = it ? itineraryChecks(it, t.getPlace) : [];
  const first = checks[0], firstDay = first ? t.days.findIndex((d) => d.date === first.date) + 1 : 0;
  const nChecks = new Set(checks.map((c) => c.id)).size;
  const chip = nChecks > 0 && firstDay > 0 && html`<button type="button" class="u2-chk" aria-label=${`확인 필요 ${nChecks}곳. 첫 장소 보기: ${firstDay}일째 ${placeTitle(t.getPlace(first.id))}`} onClick=${() => openPlace(firstDay, first.id)}>
    <span><${Icon} name="alert" size=${15} />확인 필요 ${nChecks}</span></button>`;
  const picksIn = (cityId) => { const c = t.cityById(cityId); return c ? plan.selection.filter((id) => inDest(t.getPlace(id), c)) : []; };
  return html`<${StoryHead} eyebrow="여행 이야기 차례" title=${periodTitle(trip.start, trip.end)} sub=${tripSubline({ start: trip.start, end: trip.end, people: trip.people, cityCount: (trip.cities || []).length })} aside=${chip || null} />
    <${DateStrip} runs=${runs} cityName=${cityName} selected=${null} onSelect=${pickDay} flash=${null} />
    ${it && html`<${DriftLine} t=${t} pui=${pui} />`}
    <ul class=${"u2-cities" + (intro ? " is-intro" : "")} aria-label="도시 차례">
      ${rows.map((r, i) => { const c = t.cityById(r.cityId), loc = localName(c), range = dayRangeText(r.first, r.last), nt = r.count ? nightsText(r.nights) : "날짜 없음";
        // 둘째 줄: 데이터에 날 제목이 없으므로 그 도시 날들의 대표 장소 이름을 잇는다(일정이 없으면 그 도시에서 고른 장소)
        const line = cityLine(r.cityId, itDays, t.getPlace, { n: 3, fallbackIds: it ? [] : picksIn(r.cityId) });
        const inner = html`<${CityArt} cityId=${r.cityId} size=${30} /><span class="u2-crw-nm"><b>${cityName(r.cityId)}</b>${loc && html`<span class="u2-loc">${loc}</span>`}</span>${line && html`<span class="u2-crw-sm">${line}</span>`}<span class="u2-crw-nt">${range}<b>${nt}</b></span>`;
        return html`<li key=${r.cityId} style=${{ "--d": `${(0.2 + i * 0.06).toFixed(2)}s` }}>${r.count
          ? html`<button type="button" class=${"u2-crw" + (line ? " has-line" : "")} aria-label=${`${cityName(r.cityId)} ${range} ${nt}${line ? `, ${line}` : ""}, ${r.first}일차 보기`} onClick=${() => pickDay(r.first)}>${inner}</button>`
          : html`<div class=${"u2-crw" + (line ? " has-line" : "")}>${inner}</div>`}</li>`; })}
    </ul>
    ${it ? html`<${CostLine} t=${t} /><${OverflowRow} t=${t} pui=${pui} />` : html`<${NoPlanNote} t=${t} />`}`;
}

/** 일정이 아직 없을 때의 안내(1판 S5의 빈 화면 문구를 2판 흐름으로) */
function NoPlanNote({ t }) {
  const n = t.plan.selection.length;
  return html`<p class="u2-note u2-noplan">${t.canEdit
    ? n ? `고른 장소 ${n}곳으로 날짜별 일정을 만듭니다. 아래 "일정 만들기"를 누르세요.` : "아직 고른 장소가 없습니다. 장소 모드에서 가 볼 곳을 고르면 일정을 만들 수 있습니다."
    : "메인 수립자가 일정을 만들어 저장하면 여기에 보입니다."}</p>`;
}

/**
 * 일정을 만든 뒤 고른 장소가 달라졌다는 줄(1판 S5 driftbar). 수립자에게는 "일정 다시 만들기".
 * T-078 6단계: 박 수·여행지 순서·기간이 바뀌어 날짜별 여행지가 달라졌을 때도 보인다(controller.dayDrift. 1판 driftbar는 고른 장소만 봤다)
 */
function DriftLine({ t, pui }) {
  const d = t.drift, picks = d.missing.length + d.removed.length > 0, days = !!t.dayDrift;
  if (!picks && !days) return null;
  const what = picks && days ? "고른 장소와 날짜별 여행지(박 수·순서)가" : picks ? "고른 장소가" : "날짜별 여행지(박 수·순서)가";
  return html`<div class="u2-drift" role="status"><span class="u2-drift-dot" aria-hidden="true"></span>
    <p>일정을 만든 뒤 ${what} 바뀌었습니다${d.missing.length ? ` · 새로 고른 ${d.missing.length}곳이 일정에 없음` : ""}${d.removed.length ? ` · 뺀 ${d.removed.length}곳이 일정에 남음` : ""}.</p>
    ${t.canEdit ? html`<button type="button" class="u2-btn is-quiet is-sm" disabled=${t.genBusy} onClick=${pui.actions.regenDrift}>${t.genBusy ? "만드는 중…" : "일정 다시 만들기"}</button>` : html`<p class="u2-small-note">메인 수립자가 다시 만들면 반영됩니다.</p>`}</div>`;
}

/**
 * 예상 비용 한 줄(문서 04 5절): "예상 비용 €1,700~2,520 추정"을 누르면 그 자리에서 항목별 범위 막대로 펼친다.
 * 계산은 1판 비용 패널과 같은 E6(controller.estimate). 근거 문구는 1판 cost_panel.js에서 복사(T-078)해 2판 문구로 다듬었다(데이터 건수 같은 통계는 뺐다)
 */
function CostLine({ t }) {
  const [open, setOpen] = useState(false);
  const cost = t.estimate(), sum = costSummary(cost);
  if (!sum) return null;
  const rows = costRows(cost);
  const anyPending = rows.some((r) => r.missing && r.reason === "요금표 입력 전");
  return html`<div class="u2-costwrap">
    <button type="button" class="u2-cost" aria-expanded=${open ? "true" : "false"} aria-controls="u2-cost-ex" onClick=${() => setOpen(!open)}>
      <span class="u2-cost-k">예상 비용</span><b>${sum.text}</b><${Tag} kind="est" /><span class="u2-cost-w">${sum.parts.join("·")}</span><${Icon} name="chevDown" cls="u2-cost-chev" size=${18} />
    </button>
    ${open && html`<div class="u2-cost-ex" id="u2-cost-ex">
      <p class="u2-cost-by">${cost.people}명 · ${TIER_NAME[cost.tier] || cost.tier} 기준</p>
      <div class="u2-crows">${rows.map((r, i) => html`<div class=${"u2-crow" + (r.missing ? " is-missing" : "")} key=${r.key}>
        <span class="u2-crow-k">${r.label}</span>
        <span class="u2-crow-rg" aria-hidden="true">${!r.missing && html`<i style=${{ left: (r.from * 100).toFixed(1) + "%", width: Math.max(1.5, r.width * 100).toFixed(1) + "%", animationDelay: (i * 0.06).toFixed(2) + "s" }}></i>`}</span>
        <span class="u2-crow-v">${r.missing ? html`<small>${r.reason}</small>` : r.text}</span></div>`)}</div>
      <p class="u2-cost-note">근거: 숙박비는 도시별 숙소 가격 분포(Wikivoyage)에 예산 수준·박 수·객실 수(2인 1실)를 곱한 범위, 식비는 도시 식당 가격 분포에 끼니 수와 인원을 곱한 범위, 입장료는 장소에 적힌 값(없으면 전국 분포), 교통비는 1회권 요금과 택시 요금표로 낸 값입니다. 모두 참고값이며 실제와 다를 수 있습니다.</p>
      ${(anyPending || cost.notes.length > 0) && html`<p class="u2-cost-note">${anyPending ? "요금표 입력 전인 항목은 합계에 넣지 않았습니다." : ""}${cost.notes.length ? ` ${cost.notes.join(" · ")}.` : ""}</p>`}
    </div>`}
  </div>`;
}

/** 날짜에 들지 못한 장소(초과분, 1판 S5의 초과분 서랍). 있을 때만. 누르면 펼쳐 장소 목록과 "날짜로 옮기기" */
function OverflowRow({ t, pui }) {
  const [open, setOpen] = useState(false);
  const list = ((t.plan.itinerary && t.plan.itinerary.overflow) || []).filter((o) => o && o.id);
  if (!list.length) return null;
  const canMove = t.canEdit || t.role === "sub";
  return html`<div class="u2-overwrap">
    <button type="button" class="u2-over" aria-expanded=${open ? "true" : "false"} aria-controls="u2-over-ex" onClick=${() => setOpen(!open)}>
      <span>날짜에 들지 못한 장소</span><b>${list.length}곳</b><${Icon} name="chevDown" cls="u2-cost-chev" size=${18} /></button>
    ${open && html`<ul class="u2-over-list" id="u2-over-ex">${list.map((o) => { const p = t.getPlace(o.id), loc = placeLocal(p);
      return html`<li key=${o.id}><span class="u2-over-nm"><b>${placeTitle(p) || o.id}</b>${loc && html`<span class="u2-loc">${loc}</span>`}<small>${o.reason || ""}</small></span>
        ${canMove && html`<button type="button" class="u2-btn is-quiet is-sm" aria-haspopup="dialog" aria-label=${`${placeTitle(p) || o.id} 날짜로 옮기기`} disabled=${t.genBusy} onClick=${() => pui.setMenu({ kind: "move", id: o.id })}>날짜로 옮기기</button>`}</li>`; })}
      ${t.role === "sub" && html`<li class="u2-over-note">서브 수립자: 날짜를 고르면 제안으로 보내집니다.</li>`}</ul>`}
  </div>`;
}

// ── 하루 ──
/**
 * 일정 모드의 하루(문서 03 2판): 머리말 "N일째 이야기", 그날 제목(데이터에 없으므로 대표 장소 이름 1~2개), 날짜·도시, 시각 범위·장소 수·도보 합계(추정),
 * 날짜 머리 메뉴, 날짜 띠, 도시 사이 이동 카드, 시간 비례 타임라인. place: 펼친 장소 ID, onToggle(id): 블록을 누를 때,
 * onShow(id): 펼친 설명 안에서 다른 장소를 펼칠 때(대안 장소, 돌아가기), openPlace(n, id): 다른 날로 가서 그 장소를 펼친다
 */
export function DayView({ t, n, runs, cityName, pickDay, flash, place, onToggle, onShow, openPlace, pui }) {
  const bd = t.days[n - 1], date = bd.date;
  const it = itinDayOf(t.plan, date);
  // 펼칠 자리(T-078 4단계): 펼친 장소가 그날 블록에 있으면 그 블록 아래. 없으면(대안 장소를 눌렀을 때) 직전에 펼쳐 둔 블록 아래에서 바꿔 보이고,
  // 그런 블록도 없으면(주소로 바로 열었을 때) 타임라인 위에 따로 펼친다
  const ids = it ? dayPlaceIds(it) : [];
  const anchorRef = useRef({ n: null, id: null });
  let anchor = null;
  if (place && ids.includes(place)) anchor = place;
  else if (place && anchorRef.current.n === n && ids.includes(anchorRef.current.id)) anchor = anchorRef.current.id;
  anchorRef.current = { n, id: anchor };
  const loose = place && !anchor ? place : null;
  const title = it ? dayTitle(it, t.getPlace) : "";
  const cityId = (it && it.cityId) || bd.cityId;
  const st = it && it.items.length ? dayStats(it) : null;
  const menuOk = t.canEdit && !!t.plan.itinerary;
  const more = menuOk && html`<button type="button" class="u2-hd-more" aria-haspopup="dialog" aria-label=${`${n}일째 메뉴: 이 날 다시 만들기, 전체 다시 만들기`} disabled=${t.genBusy} onClick=${() => pui.setMenu({ kind: "day", date })}><${Icon} name="more" size=${22} /></button>`;
  const stats = st && html`<span class="u2-stats"><${Icon} name="clock" size=${15} /><span>${hhmm(st.start)}–${hhmm(st.end)}</span><span>· 장소 ${st.places}곳</span>${st.walkM > 0 && html`<span>· 도보 ${dist(st.walkM)} ${dur(st.walkMin)}</span>`}<span>· 이동 ${dur(st.travelMin)}</span><${Tag} kind="est" />${st.warn && html`<${Tag} kind="check">이동이 하루의 40%를 넘음</${Tag}>`}</span>`;
  // 펼친 블록이 시트 안에 보이게(확인 필요 칩·지도 핀으로 왔을 때). 시트가 목록 위치를 되돌린 뒤에 움직인다
  useEffect(() => {
    if (!place) return;
    const tm = setTimeout(() => {
      const el = typeof document !== "undefined" && ([...document.querySelectorAll(".ui2 [data-block]")].find((e) => e.getAttribute("data-block") === (anchor || place)) || document.querySelector(".ui2 .u2-ex.is-loose")); if (!el) return;
      const sc = el.closest(".u2-scroll"); if (!sc) return;
      // 설명은 블록 아래로 길게 펼쳐지므로(펼치는 중에는 높이를 아직 모른다) 블록이 시트 위쪽 1/3 밖에 있으면 블록 머리를 시트 위로 올린다
      const r = el.getBoundingClientRect(), sr = sc.getBoundingClientRect();
      if (r.top < sr.top + 8 || r.top > sr.top + sr.height / 3) sc.scrollTo({ top: Math.max(0, sc.scrollTop + r.top - sr.top - 12), behavior: prefersReducedMotion() ? "auto" : "smooth" });
    }, 140);
    return () => clearTimeout(tm);
  }, [place, n]);
  return html`<${StoryHead} eyebrow=${`${n}일째 이야기`} title=${title || cityName(cityId)} small=${title ? `${longDate(date)} · ${cityName(cityId)}` : longDate(date)} sub=${stats || null} aside=${more || null} />
    <${DateStrip} runs=${runs} cityName=${cityName} selected=${n} onSelect=${pickDay} flash=${flash} />
    ${t.plan.itinerary && html`<${DriftLine} t=${t} pui=${pui} />`}
    ${t.genBusy && html`<p class="u2-busy" role="status">일정을 만드는 중…</p>`}
    ${it && it.intercity && html`<${IntercityCard} t=${t} ic=${it.intercity} />`}
    <${Fold} open=${!!loose} cls="u2-ex is-loose"><${LooseCard} t=${t} id=${loose} n=${n} onShow=${onShow} onClose=${() => onToggle(loose)} openPlace=${openPlace} /></${Fold}>
    ${!t.plan.itinerary ? html`<${NoPlanNote} t=${t} />`
      : !it ? html`<p class="u2-note">이 날의 일정이 없습니다. 기간이나 박 수가 바뀌었으면 일정을 다시 만드세요.</p>`
      : !it.items.length ? html`<p class="u2-note">이 날에 넣은 장소가 없습니다.</p>`
      : html`<${Timeline} key=${date} t=${t} n=${n} it=${it} bd=${bd} open=${anchor} shown=${place} onToggle=${onToggle} onShow=${onShow} pui=${pui} />`}
    ${it && it.items.length > 0 && t.role === "sub" && html`<p class="u2-small-note u2-rolenote">서브 수립자: 블록 메뉴에서 머무는 시간·날짜·빼기를 바꾸면 제안으로 보내집니다.</p>`}
    ${it && it.items.length > 0 && t.role === "viewer" && html`<p class="u2-small-note u2-rolenote">열람만 할 수 있습니다.</p>`}`;
}

/**
 * 도시 사이 이동 카드(문서 03 2판, 문서 04 5절 이동 막대). 1판 S5의 도시 간 카드에서 복사(T-078): 수단 선택지, 하루 운행 수, 계산/추정,
 * 기차 값의 뜻(TRAIN_NOTE), 추정 안내, 구글맵 실제 시간표 링크(도시 이름 링크, D-058·D-060)
 */
function IntercityCard({ t, ic }) {
  const v = intercityView(ic, t.cityById);
  if (!v) return null;
  const b = v.best;
  return html`<section class="u2-xc" aria-label=${`도시 사이 이동: ${cityNameOf(t, v.from)}에서 ${cityNameOf(t, v.to)}`}>
    <p class="u2-xc-hd"><${Icon} name=${MODE_ICON[b.mode] || "route"} size=${20} /><b>${cityNameOf(t, v.from)} → ${cityNameOf(t, v.to)}</b></p>
    <p class="u2-xc-best"><b>${b.label} ${b.time}</b>${b.dist && html`<span> · ${b.dist}</span>`}${b.perDay && html`<span> · ${b.perDay}</span>`}<${Tag} kind=${b.tag === "계산" ? "calc" : "est"} /></p>
    ${v.alts.length > 0 && html`<ul class="u2-xc-alts" aria-label="대안">${v.alts.map((a) => html`<li><span class="u2-xc-k">대안</span><${Icon} name=${MODE_ICON[a.mode] || "route"} size=${15} /><span>${a.label} ${a.time}${a.dist ? ` · ${a.dist}` : ""}${a.perDay ? ` · ${a.perDay}` : ""}</span><${Tag} kind=${a.tag === "계산" ? "calc" : "est"} /></li>`)}</ul>`}
    ${v.hasTrain && html`<p class="u2-xc-note">${TRAIN_NOTE}</p>`}
    <p class="u2-xc-note is-strong">${v.hasEstimate ? ESTIMATE_NOTE : TIMETABLE_NOTE}</p>
    ${v.link && html`<a class="u2-xc-link" href=${v.link} target="_blank" rel="noopener">${TIMETABLE_LINK_LABEL}</a>`}
  </section>`;
}

// 하루 타임라인의 등장 움직임(문서 04 7절): 앱을 연 뒤 처음 그릴 때만 블록이 위에서 아래로 자라고, 날짜를 바꾸면 옆에서 밀려 들어온다.
// 같은 날을 다시 그릴 때(일정 다시 만들기 등)는 움직이지 않는다
let timelineIntroShown = false, lastTimelineDay = null;
const ANIM_MS = 1600; // 가장 긴 등장 움직임이 끝나는 시각(블록 자라기 0.55초 + 차례 지연 최대 0.66초) 뒤

/** 블록에 붙는 표시(1판 S5의 칩): 잠금, 예약 시각, 예약 필요·권장 */
function metaBits(plan, id) {
  const out = [];
  if ((plan.locks || {})[id]) out.push({ icon: "lock", text: "잠금" });
  if ((plan.fixed || {})[id]) out.push({ icon: "clock", text: `예약 ${plan.fixed[id]}` });
  const r = (plan.reservations || {})[id];
  if (r && r !== "none" && RESERVE_KO[r]) out.push({ icon: "activity", text: RESERVE_KO[r] });
  return out;
}

/** 길게 누르기(약 0.5초) 또는 오른쪽 누르기로 메뉴를 연다. 손가락이 움직이면(목록을 미는 중) 취소한다 */
function useLongPress(fire, ms = 520) {
  const s = useRef({ timer: 0, x: 0, y: 0, fired: false });
  const clear = () => { clearTimeout(s.current.timer); s.current.timer = 0; };
  return {
    onPointerDown: (e) => { if (e.button != null && e.button !== 0) return; s.current.fired = false; s.current.x = e.clientX; s.current.y = e.clientY; clear(); s.current.timer = setTimeout(() => { s.current.timer = 0; s.current.fired = true; fire(); }, ms); },
    onPointerMove: (e) => { if (s.current.timer && Math.hypot(e.clientX - s.current.x, e.clientY - s.current.y) > 8) clear(); },
    onPointerUp: clear, onPointerCancel: clear, onPointerLeave: clear,
    onContextMenu: (e) => { e.preventDefault(); clear(); s.current.fired = true; fire(); },
    consumed: () => { const f = s.current.fired; s.current.fired = false; return f; },
  };
}

/**
 * 시간 비례 타임라인(문서 04 5절, 시안 B1 #s3): 왼쪽 시각 눈금, 머무는 시간에 비례한 블록(최소 44px), 블록 사이 이동 막대, 빈 시간 점선 상자, 식사 칸.
 * 구간과 높이는 순수 함수(daymodel.daySegments, layoutTimeline)가 정한다. 블록을 누르면 펼치고(주소 /p/ID), 메뉴 단추나 길게 누르기로 블록 메뉴를 연다
 */
function Timeline({ t, n, it, bd, open, shown, onToggle, onShow, pui }) {
  const [cls, setCls] = useState(() => (!timelineIntroShown ? "is-grow" : lastTimelineDay != null && n < lastTimelineDay ? "is-prev" : "is-next"));
  useEffect(() => { timelineIntroShown = true; lastTimelineDay = n; const tm = setTimeout(() => setCls(""), ANIM_MS); return () => clearTimeout(tm); }, []);
  const plan = t.plan;
  const menuOk = t.canEdit || t.role === "sub"; // 공유자는 메뉴가 없다(1판 S5: 편집 요소를 숨긴다)
  const segs = daySegments(it, { end: dayEndMin(bd, plan.trip) });
  const vh = typeof innerHeight === "number" && innerHeight > 0 ? innerHeight : 844;
  const k = timelineScale(segs.length ? segs[segs.length - 1].t1 - segs[0].t0 : 0, vh * 0.66 - 250);
  // 구간마다 글이 들어갈 최소 높이(px): 블록 44px(위아래 2px 띄움 포함 48) + 확인 필요 줄 22 + 표시 줄 20, 두 줄 이동 46, 링크가 있는 이동 50
  const size = (g) => {
    if (g.type === "place") return { min: 48 + (checkReasons(g.item, t.getPlace(g.id)).length ? 22 : 0) + (metaBits(plan, g.id).length ? 20 : 0) };
    if (g.type === "leg") { const v = legView(g.travel); return { min: v.link ? 50 : v.alts || v.route || g.first ? 46 : 28 }; }
    if (g.type === "meal") return { min: 40 };
    if (g.type === "wait") return g.t1 - g.t0 >= 15 ? { min: 32, max: 120 } : { min: 0, max: 14 };
    if (g.type === "free") return { min: 36, max: 96 };
    return {};
  };
  const L = layoutTimeline(segs, { k, size });
  // 긴 블록은 펼친 설명을 이름 줄 바로 아래(블록 안 빈 자리)부터 보인다(시안 B1 --lift). Block이 글 아래 빈 높이를 재어 알린다
  const [lift, setLift] = useState({ id: null, px: 0 });
  const onLift = (id, px) => setLift((x) => (x.id === id && x.px === px ? x : { id, px }));
  let bi = 0, li = 0;
  const ticks = (g) => g.ticks.map((x) => html`<span class="u2-tk" key=${"k" + x.t} style=${{ top: x.y + "px" }}>${hhmm(x.t)}</span><span class="u2-hl" key=${"l" + x.t} style=${{ top: x.y + "px" }}></span>`);
  return html`<div class=${"u2-tl" + (cls ? " " + cls : "")} aria-label=${`${n}일째 시간표`}>
    ${L.segs.map((g, gi) => {
      const st = { height: g.h + "px" };
      if (g.type === "place") { const i = bi++; const isOpen = open === g.id;
        return html`<div class="u2-sg u2-sg-place" style=${st} data-block=${g.id} key=${"p" + g.id}>${ticks(g)}<${Block} t=${t} g=${g} i=${i} open=${isOpen} onToggle=${onToggle} onLift=${onLift} onMenu=${menuOk ? () => pui.setMenu({ kind: "block", id: g.id, date: it.date }) : null} busy=${t.genBusy} /></div>
          <${Fold} key=${"x" + g.id} open=${isOpen} style=${lift.id === g.id && lift.px > 0 ? { "--lift": lift.px + "px" } : null}><${Unfold} t=${t} anchor=${g.id} shown=${(isOpen && shown) || g.id} flag=${g.item.flag || null} onShow=${onShow} /></${Fold}>`; }
      if (g.type === "leg") { const i = li++; const v = legView(g.travel), origin = g.first && it.origin && it.origin.name;
        const second = [origin ? `${origin}에서 출발` : "", v.route, v.alts ? `대안 ${v.alts}` : ""].filter(Boolean).join(" · ");
        return html`<div class="u2-sg u2-sg-leg" style=${{ ...st, "--i": Math.min(i, 8) }} key=${"l" + gi}>${ticks(g)}<span class="u2-wb" aria-hidden="true"></span>
          <div class="u2-wl"><${Icon} name=${MODE_ICON[v.mode] || "route"} size=${15} /><span class="u2-wl-main">${v.main}</span><${Tag} kind=${v.tag === "계산" ? "calc" : "est"} />
            ${second && html`<span class="u2-wl-sub">${second}</span>`}
            ${v.link && html`<a class="u2-wl-link" href=${v.link} target="_blank" rel="noopener" aria-label="구글맵에서 대중교통 경로 보기">구글맵 ↗</a>`}</div></div>`; }
      if (g.type === "meal") return html`<div class="u2-sg u2-sg-meal" style=${st} key=${"m" + gi}>${ticks(g)}<div class="u2-ml"><${Icon} name="restaurant" size=${16} /><b>${MEAL_KO[g.meal] || "식사"}</b><span>${hhmm(g.t0)}–${hhmm(g.t1)}</span><small>식사 시간 · 장소는 정하지 않음</small></div></div>`;
      if ((g.type === "wait" || g.type === "free") && g.t1 - g.t0 >= 15) return html`<div class=${"u2-sg u2-sg-" + g.type} style=${st} key=${"w" + gi}>${ticks(g)}<div class="u2-fz"><span>빈 시간 ${dur(g.t1 - g.t0)}</span></div></div>`;
      return html`<div class="u2-sg" style=${st} key=${"g" + gi}>${ticks(g)}</div>`;
    })}
  </div>`;
}

/** 타임라인 블록(문서 04 5절): 하늘 옅음 바탕, 왼쪽 파랑 띠, 번호, 이름(한국어·원어), 시각, 머무는 시간, 확인 필요 흙빛 줄과 이유, 표시(잠금·예약) */
function Block({ t, g, i, open, onToggle, onLift, onMenu, busy }) {
  const p = t.getPlace(g.id), item = g.item;
  const box = useRef(null);
  // 펼쳤을 때 글(이름·원어·확인 필요·표시) 아래의 빈 높이를 잰다. 펼친 설명이 그만큼 올라와 덮는다(짧은 블록은 0)
  useEffect(() => {
    if (!open || !onLift || !box.current) return;
    const tb = box.current, main = tb.querySelector(".u2-tb-main"); if (!main) return;
    const bottom = Math.max(...[...main.children].map((c) => c.getBoundingClientRect()).filter((r) => r.height > 0).map((r) => r.bottom));
    const free = Math.floor(tb.getBoundingClientRect().bottom - bottom - 8);
    onLift(g.id, Number.isFinite(free) && free >= 12 ? free : 0);
  }, [open, g.h]);
  const name = p ? placeTitle(p) : "장소 정보를 읽는 중";
  const loc = p ? placeLocal(p) : "";
  const reasons = checkReasons(item, p), meta = metaBits(t.plan, g.id);
  const avail = g.h - 4 - (reasons.length ? 22 : 0) - (meta.length ? 20 : 0);
  const size = avail < 60 ? "is-sm" : avail < 96 ? "is-md" : "is-lg";
  const press = useLongPress(() => onMenu && !busy && onMenu());
  const label = `${g.no}번 ${name}, ${hhmm(g.t0)}부터 ${hhmm(g.t1)}까지 ${dur(g.t1 - g.t0)}${reasons.length ? `, 확인 필요: ${reasons.join(", ")}` : ""}${meta.length ? `, ${meta.map((m) => m.text).join(", ")}` : ""}`;
  const click = (e) => { if (press.consumed()) return; if (!open) sparkle(e.currentTarget.parentElement); onToggle(g.id); };
  const pressProps = onMenu ? { onPointerDown: press.onPointerDown, onPointerMove: press.onPointerMove, onPointerUp: press.onPointerUp, onPointerCancel: press.onPointerCancel, onPointerLeave: press.onPointerLeave, onContextMenu: press.onContextMenu } : {};
  return html`<div class=${`u2-tb ${size}${open ? " is-open" : ""}${onMenu ? " has-more" : ""}`} ref=${box} style=${{ "--i": Math.min(i, 8) }}>
    <button type="button" class="u2-tb-main" aria-expanded=${open ? "true" : "false"} aria-label=${label} onClick=${click} ...${pressProps}>
      <span class="u2-tb-no" aria-hidden="true">${g.no}</span>
      <span class="u2-tb-nm">${name}</span>
      <span class="u2-tb-t"><b>${hhmm(g.t0)}</b><small>${dur(g.t1 - g.t0)}</small></span>
      ${loc && html`<span class="u2-tb-loc u2-loc" lang="es">${loc}</span>`}
      ${reasons.length > 0 && html`<span class="u2-tb-chk"><${Icon} name="alert" size=${14} /><span>확인 필요 · ${reasons.join(", ")}</span></span>`}
      ${meta.length > 0 && html`<span class="u2-tb-meta">${meta.map((m) => html`<span><${Icon} name=${m.icon} size=${14} />${m.text}</span>`)}</span>`}
    </button>
    ${onMenu && html`<button type="button" class="u2-tb-more" aria-haspopup="dialog" aria-label=${`${name} 메뉴: 머무는 시간, 다른 날로 옮기기, 빼기`} disabled=${busy} onClick=${onMenu}><${Icon} name="more" size=${20} /></button>`}
  </div>`;
}

/**
 * 블록 아래 펼침(T-078 4단계): 그 장소의 설명(PlaceBody). 대안 장소를 눌러 다른 장소를 보이는 중이면(shown ≠ anchor) 위에 돌아가기 단추를 두고
 * 그 장소의 이름 머리를 보인다. 영업시간 표시(flag)는 블록의 장소에만 붙인다
 */
function Unfold({ t, anchor, shown, flag, onShow }) {
  const p = t.getPlace(anchor); if (!p) return null;
  const other = !!shown && shown !== anchor;
  const q = other ? t.getPlace(shown) : p;
  return html`<div class="u2-ex-in" role="region" aria-label=${`${placeTitle(q) || "장소"} 설명`}>
    ${other && html`<button type="button" class="u2-pb-back" onClick=${() => onShow && onShow(anchor)}><${Icon} name="chevLeft" size=${16} /><span>${placeTitle(p)} 설명으로 돌아가기</span></button>`}
    <${PlaceBody} key=${other ? shown : anchor} t=${t} id=${other ? shown : anchor} head=${other} flag=${other ? null : flag} inBlock=${!other} onOpen=${onShow} />
  </div>`;
}

/** 그 장소가 일정의 어디에 있는가: {day: 날짜 번호} | {overflow: true} | null */
function whereInPlan(t, id) {
  const it = t.plan.itinerary; if (!it || !id) return null;
  const k = (it.days || []).findIndex((d) => (d.items || []).some((x) => x && x.kind === "place" && x.id === id));
  if (k >= 0) { const n = t.days.findIndex((d) => d.date === it.days[k].date) + 1; return n > 0 ? { day: n } : null; }
  if ((it.overflow || []).some((o) => o && o.id === id)) return { overflow: true };
  return null;
}

/** 그날 블록에 없는 장소를 따로 펼친 판(주소로 바로 열었을 때): 이름 머리, 일정에서의 자리, 닫기 */
function LooseCard({ t, id, n, onShow, onClose, openPlace }) {
  if (!id) return null;
  const p = t.getPlace(id), w = whereInPlan(t, id);
  return html`<div class="u2-ex-in u2-loose" role="region" aria-label=${`${placeTitle(p) || "장소"} 설명`}>
    <div class="u2-loose-hd">
      <p class="u2-loose-k">${w && w.day ? (w.day === n ? "이 날 일정의 장소" : `${w.day}일째 일정의 장소`) : w && w.overflow ? "날짜에 들지 못한 장소" : "이 날 일정에 없는 장소"}</p>
      ${w && w.day && w.day !== n && openPlace && html`<button type="button" class="u2-btn is-quiet is-sm" onClick=${() => openPlace(w.day, id)}>${w.day}일째에서 보기</button>`}
      <button type="button" class="u2-loose-x" aria-label="설명 닫기" onClick=${onClose}><${Icon} name="close" size=${18} /></button>
    </div>
    <${PlaceBody} key=${id} t=${t} id=${id} head=${true} onOpen=${onShow} />
  </div>`;
}

// ── 메뉴 시트(앱 틀이 시트 밖에 그린다) ──
/** 일정 모드의 메뉴 시트: 블록 메뉴, 날짜 머리 메뉴, 날짜 고르기(초과분) */
export function PlanSheets({ t, pui }) {
  const m = pui.menu; if (!m) return null;
  if (m.kind === "day") return html`<${DayMenu} t=${t} pui=${pui} m=${m} />`;
  if (m.kind === "move") return html`<${MovePicker} t=${t} pui=${pui} id=${m.id} from=${null} onBack=${null} />`;
  if (m.kind === "block") return html`<${BlockMenu} t=${t} pui=${pui} m=${m} />`;
  return null;
}

/** 날짜 머리 메뉴(문서 03 2판): 이 날 다시 만들기, 전체 다시 만들기(1판 "이 날 재생성", "전체 재생성") */
function DayMenu({ t, pui, m }) {
  const n = pui.dayNo(m.date);
  return html`<${MenuSheet} title=${`${n}일째`} sub=${longDate(m.date)} label=${`${n}일째 메뉴`} onClose=${pui.close}>
    <${MenuRow} icon="redo" label="이 날 다시 만들기" sub="다른 날은 그대로 두고 이 날의 순서와 시각을 다시 계산합니다" disabled=${t.genBusy} onClick=${() => pui.actions.regenDay(m.date)} />
    <${MenuRow} icon="redo" label="전체 다시 만들기" sub="모든 날을 다시 만듭니다. 잠근 장소와 날짜를 정한 장소는 그 날에 둡니다" disabled=${t.genBusy} onClick=${pui.actions.regenAll} />
  </${MenuSheet}>`;
}

/** 블록 메뉴(문서 03 2판): 머무는 시간, 예약 시각, 잠금, 다른 날로 옮기기, 일정에서 빼기. 서브는 머무는 시간·옮기기·빼기를 제안으로(1판 S5와 같은 범위) */
function BlockMenu({ t, pui, m }) {
  const p = t.getPlace(m.id), name = placeTitle(p) || "장소";
  const it = itinDayOf(t.plan, m.date), item = it && it.items.find((x) => x.kind === "place" && x.id === m.id);
  const n = pui.dayNo(m.date), sub = item ? `${n}일째 · ${hhmm(item.start)}–${hhmm(item.end)}` : `${n}일째`;
  const canEdit = t.canEdit, canPropose = t.role === "sub", busy = t.genBusy;
  const view = m.view || "main", back = () => pui.setMenu({ ...m, view: "main" });
  if (view === "dwell") return html`<${DwellView} t=${t} pui=${pui} id=${m.id} name=${name} cur=${item ? item.dwell : Number((t.plan.dwell || {})[m.id]) || 60} propose=${canPropose} onBack=${back} />`;
  if (view === "fixed") return html`<${FixedView} t=${t} pui=${pui} id=${m.id} name=${name} onBack=${back} />`;
  if (view === "move") return html`<${MovePicker} t=${t} pui=${pui} id=${m.id} from=${m.date} onBack=${back} />`;
  const fixed = (t.plan.fixed || {})[m.id], locked = !!(t.plan.locks || {})[m.id];
  return html`<${MenuSheet} title=${name} sub=${sub} label=${`${name} 메뉴`} onClose=${pui.close}>
    <${MenuRow} icon="clock" label=${canPropose ? "머무는 시간 바꾸기 제안" : "머무는 시간 바꾸기"} value=${item ? dur(item.dwell) : null} disabled=${busy} onClick=${() => pui.setMenu({ ...m, view: "dwell" })} />
    ${canEdit && html`<${MenuRow} icon="calendar" label="예약 시각" sub="그 시각보다 일찍 시작하지 않게 합니다" value=${fixed || "없음"} disabled=${busy} onClick=${() => pui.setMenu({ ...m, view: "fixed" })} />`}
    ${canEdit && html`<${MenuRow} icon="lock" label=${locked ? "잠금 풀기" : "잠그기"} sub=${locked ? "다시 만들 때 다른 날로 옮겨질 수 있습니다" : "다시 만들어도 이 날에 둡니다"} disabled=${busy} onClick=${() => pui.actions.lock(m.id)} />`}
    <${MenuRow} icon="calendar" label=${canPropose ? "다른 날로 옮기기 제안" : "다른 날로 옮기기"} disabled=${busy} onClick=${() => pui.setMenu({ ...m, view: "move" })} />
    <${MenuRow} icon="trash" label=${canPropose ? "일정에서 빼기 제안" : "일정에서 빼기"} sub=${canPropose ? "고른 장소에서 빼자고 제안합니다" : "고른 장소에서 빼고 일정을 다시 만듭니다"} disabled=${busy} onClick=${() => pui.actions.remove(m.id)} />
    ${canPropose && html`<p class="u2-small-note">서브 수립자는 계획을 직접 바꿀 수 없어 제안으로 보내집니다.</p>`}
  </${MenuSheet}>`;
}

/** 머무는 시간: − 값 + (원형 44px, 15분 단위, 15분~10시간: 1판 체류 입력과 같은 범위) */
function DwellView({ t, pui, id, name, cur, propose, onBack }) {
  const [v, setV] = useState(() => Math.min(DWELL_MAX, Math.max(DWELL_MIN, Math.round(cur / DWELL_STEP) * DWELL_STEP || 60)));
  const step = (d) => setV((x) => Math.min(DWELL_MAX, Math.max(DWELL_MIN, x + d)));
  return html`<${MenuSheet} title="머무는 시간" sub=${name} label=${`${name} 머무는 시간`} onClose=${pui.close} onBack=${onBack}>
    <div class="u2-stepper">
      <button type="button" class="u2-round" aria-label="15분 줄이기" disabled=${v <= DWELL_MIN} onClick=${() => step(-DWELL_STEP)}><${Icon} name="minus" size=${20} /></button>
      <output class="u2-stepper-v" aria-live="polite">${dur(v)}</output>
      <button type="button" class="u2-round" aria-label="15분 늘리기" disabled=${v >= DWELL_MAX} onClick=${() => step(DWELL_STEP)}><${Icon} name="plus" size=${20} /></button>
    </div>
    <p class="u2-small-note">지금 ${dur(cur)}. 15분 단위로 바꿉니다. ${propose ? "제안으로 보내집니다." : "바꾸면 일정을 다시 만듭니다."}</p>
    <div class="u2-confirm-row"><button type="button" class="u2-btn is-quiet" onClick=${onBack}>뒤로</button>
      <button type="button" class="u2-btn is-primary" disabled=${v === cur || t.genBusy} onClick=${() => pui.actions.dwell(id, v)}>${propose ? "제안하기" : "바꾸기"}</button></div>
  </${MenuSheet}>`;
}

/** 예약 시각(메인만): 시각 입력. 일정 생성은 그 시각보다 일찍 시작하지 않게 둔다(E4 fixedAt) */
function FixedView({ t, pui, id, name, onBack }) {
  const cur = (t.plan.fixed || {})[id] || "";
  const [v, setV] = useState(cur);
  return html`<${MenuSheet} title="예약 시각" sub=${name} label=${`${name} 예약 시각`} onClose=${pui.close} onBack=${onBack}>
    <label class="u2-field"><span>시각</span><input class="u2-input" type="time" value=${v} onInput=${(e) => setV(e.target.value)} /></label>
    <p class="u2-small-note">정하면 그 시각보다 일찍 시작하지 않게 일정을 다시 만듭니다.</p>
    <div class="u2-confirm-row">
      ${cur ? html`<button type="button" class="u2-btn is-quiet" disabled=${t.genBusy} onClick=${() => pui.actions.fixed(id, null)}>예약 시각 지우기</button>` : html`<button type="button" class="u2-btn is-quiet" onClick=${onBack}>뒤로</button>`}
      <button type="button" class="u2-btn is-primary" disabled=${!v || v === cur || t.genBusy} onClick=${() => pui.actions.fixed(id, v)}>정하기</button></div>
  </${MenuSheet}>`;
}

/** 다른 날로 옮기기(블록 메뉴, 끌어 놓기의 대체 동작) · 날짜로 옮기기(초과분). from: 지금 날짜(없으면 초과분) */
function MovePicker({ t, pui, id, from, onBack }) {
  const p = t.getPlace(id), name = placeTitle(p) || "장소";
  const home = p ? t.days.filter((d) => { const c = t.cityById(d.cityId); return c && inDest(p, c); }).map((d) => d.date) : [];
  const propose = t.role === "sub";
  return html`<${MenuSheet} title=${from ? "다른 날로 옮기기" : "날짜로 옮기기"} sub=${name} label=${`${name} 날짜 고르기`} onClose=${pui.close} onBack=${onBack}>
    <p class="u2-small-note">${propose ? "날짜를 고르면 제안으로 보내집니다." : "옮기면 일정을 다시 만듭니다. 같은 도시의 날이 아니면 이동이 길어질 수 있습니다."}</p>
    <div class="u2-daylist" role="group" aria-label="날짜">${t.days.map((d, i) => html`<${MenuRow} key=${d.date} label=${`${i + 1}일째 · ${longDate(d.date)}`} sub=${cityNameOf(t, d.cityId)} value=${d.date === from ? "지금 날" : home.includes(d.date) ? "같은 도시" : null} current=${d.date === from} disabled=${d.date === from || t.genBusy} onClick=${() => pui.actions.moveTo(id, d.date)} />`)}</div>
  </${MenuSheet}>`;
}
