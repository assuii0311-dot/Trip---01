// 2판 앱의 상태와 동작(화면 그리기 없음). 1판 app.js에서 복사(T-078): 계획 상태, 여행, 설정, 역할, 알림, 고르기·배치·박 수·순서·대안 적용,
// 일정 생성·다시 만들기, 이동 계산, 저장과 충돌 처리, 제안. 1판을 건드리지 않고 복사해 두며, 마지막 단계에서 1판을 지우면 이 파일이 유일한 코드가 된다.
// 1판과 다른 점(2판 화면에 맞춤): 화면 이동(1판 nav)은 앱 틀(app2.js, nav2)이 맡고, 여기서는 opts의 콜백으로 알린다.
//   opts.onGenerated(): 일정을 만든 뒤(1판은 일정표 탭으로 갔다), opts.onNeedKey(): 공유 링크로 열었는데 Key가 없을 때(1판은 설정 탭으로 갔다),
//   opts.onAltApplied(alt): 전체 일정 대안을 적용한 뒤(1판은 화면에서 따로 고른 추천 기준을 지웠다),
//   opts.onAlert(text): 일정 생성 실패 알림(1판은 브라우저 알림창. 2판은 확인 시트로 보인다, T-078 3단계. 없으면 아래 알림 줄),
//   opts.confirm: 물음 {title, text, ok, cancel, warn}을 받아 Promise<boolean>을 돌려주는 확인(1판은 브라우저 확인 창. 2판은 확인 시트). 여행지 빼기(T-078 7단계),
//   고른 장소 한꺼번에 지우기·저장 충돌의 덮어쓰기(T-078 8단계). 주지 않으면 묻지 않고 그만둔다(되돌릴 수 없는 동작을 확인 없이 하지 않는다).
// 알림은 문자열 대신 {text, undo, id}를 쓴다(문서 04 5절: 되돌릴 수 있는 동작에는 "되돌리기" 단추). 1판의 문자열 알림은 notify로 바꿨다.
import { useEffect, useMemo, useRef, useState } from "../lib.js";
import { generate, regenerateEdit, moveBlock, spreadOverDays, toMin, MOVE_ALLOW_MIN, LATE_START_MAX } from "../engines/e4.js";
import { makeIntraIndex, makeTransitIndex, transitCities, cityLeg, intercityLeg, makeIslandIndex, modeKo, isCarTrip, airportLeg, nearestPaxAirport, trainHubs } from "../engines/e3.js";
import { dateList, removeSelections, removeDestination, assignMany, moveCity, applyTripPlan, loadPlan, savePlan, toggleSelect as planToggle, assignDay, moveInDay, addCustomPlace, setLodging, itineraryDrift, addSelections, asDayTrip, setLegAt, legAtOf } from "../state/plan.js";
import { estimateCost } from "../engines/e6.js";
import { profile, placeAlternatives, knownCount, stayDays, daysToNights, tripAlternatives, popularity, recommendForDestination, pvTop10Of, dayCapacityOf, recCounts, dayTripPlan, baseScores, fitsDayTrip, allotDays, onwardTrips, dayActiveOf, placeLoad, recommendByTime, routeOrder, routeCost, REC_MAX_PER_DAY, edgeDays, orderAnchors, dayRow } from "../engines/e2.js";
import { tripDays } from "../state/store.js";
import { makeGitHub } from "../engines/e7/github.js";
import { makeSync, parseRepo } from "../engines/e7/sync.js";
import { validateKey } from "../engines/e7/crypto.js";
import { resolveRole, can, cleanSubs, ROLE_LABEL } from "../engines/e7/roles.js";
import { makeProposal, applyProposal, describeProposal } from "../engines/e7/proposals.js";
import { placeName } from "../data/places.js";
import { memberIds, makeDestOf, destName, inDest } from "../data/dest.js";
import { destViews, famousPlaces } from "../util/destinations.js";
import { itineraryDaysDrift, itineraryZoneDrift, itineraryBasis, itinerarySetupDrift } from "./staymodel.js";
import { reorderPinned, mergeDay } from "./ordermodel.js";
import { dayEdge, edgeRough, genSummary } from "./daymodel.js";
import { fmtMinutes } from "../util/format.js";
import { josa, offersRecs, offerText, offerDoneText, dayTripAskText, dayTripDoneText, dayTripCandidates, orderNoteText, dayTripAutoText, dayTripHubText, stayDoneText } from "./tripmodel.js";

// 1판 app.js에서 복사(T-078): 기기 저장 키와 상수. 1판과 같은 키를 써서 두 판이 같은 여행·설정을 본다
const CFG_KEY = "trip01.sync.v1";
const SYNCMETA_KEY = "trip01.syncmeta.v1"; // 마지막으로 읽은 버전, 저장 안 된 변경 여부, meta.json(암호화 매개값)
const MINE_KEY = "trip01.plan.mine.v1"; // 충돌 때 보존한 내 변경
export const DAY_CAPACITY = 6; // E4 (e) 하루 수용 6곳(D-098. 머무는 시간을 종류별 값으로 줄이기 전에는 4곳). 추천 수와 일수 배분은 여행 강도의 값(e2.dayCapacityOf, D-116)을 쓰고, 이 값은 "나눠 배정"에만 남는다
const AUTOSAVE_MS = 120000; // E7 (g) 유휴 2분
const NOTICE_MS = 6000; // 1판과 같은 알림 표시 시간
const NOTICE_UNDO_MS = 8000; // 되돌리기 단추가 있는 알림은 조금 더 둔다(추정: 누를 시간)
const NOTICE_ASK_MS = 12000; // 묻는 알림(단추가 하나 더 있다)은 읽고 고를 시간을 더 둔다(추정. 문서 03 4.7절)

/** 순서를 자동으로 맞추는 기준(분, 추정. D-139): 이동이 이만큼 넘게 줄 때만 순서를 바꾼다(몇 분 차이로 순서가 흔들리지 않게) */
const ORDER_SAVE_MIN = 30;
/**
 * 여행 계획 상태와 동작. data는 main.js가 읽은 기준 데이터, loader는 데이터 로더(makeLoader).
 * @param {object} data
 * @param {object} loader
 * @param {{onGenerated?: Function, onNeedKey?: Function, onAltApplied?: Function, onAlert?: Function, confirm?: Function}} [opts]
 */
export function useTripController(data, loader, opts = {}) {
  const optsRef = useRef(opts); optsRef.current = opts;
  const emit = (name, ...args) => { const fn = optsRef.current && optsRef.current[name]; if (typeof fn === "function") fn(...args); };
  /** 확인 시트로 묻는다(T-078 8단계: 브라우저 확인 창을 쓰지 않는다). 답(참·거짓)을 돌려준다. 물을 곳이 없으면 거짓 */
  const askUser = (o) => { const fn = optsRef.current && optsRef.current.confirm; return typeof fn === "function" ? Promise.resolve(fn(o)) : Promise.resolve(false); };

  // --- 1판 app.js에서 복사(T-078): 계획·설정·동기화 상태 ---
  const [plan, setPlanState] = useState(() => loadPlan(localStorage));
  const [genBusy, setGenBusy] = useState(false);
  const [recBusy, setRecBusy] = useState(false); // 모든 여행지의 추천을 모으는 중(도시 파일을 읽는다, T-119)
  const travelCache = useRef(new Map()).current;
  const muniCache = useRef(new Map()).current; // 지자체별 이동·대중교통 파일(섬 여행지는 여러 지자체 파일을 합쳐 쓴다)
  const [cfg, setCfgState] = useState(() => { try { return JSON.parse(localStorage.getItem(CFG_KEY) || "{}"); } catch { return {}; } });
  const [sync, setSyncState] = useState({ connected: false, dirty: false });
  const [conflict, setConflict] = useState(null);
  const [proposals, setProposals] = useState({ list: [], loaded: false, unreadable: 0 }); // 제안 목록(메인·서브)
  const [proposalDraft, setProposalDraft] = useState(null); // 서브가 보내려는 제안 {kind, target, value}
  const [notice, setNoticeState] = useState(null); // 화면 아래 알림 {text, undo, id}
  const [hasMine, setHasMine] = useState(() => { try { return !!localStorage.getItem(MINE_KEY); } catch { return false; } });
  const syncRef = useRef(sync); syncRef.current = sync;
  const planRef = useRef(plan); planRef.current = plan;
  const cfgRef = useRef(cfg); cfgRef.current = cfg;
  const propCache = useRef(null); const accountCache = useRef({});
  const gh = useRef(makeGitHub()).current; const syncer = useRef(makeSync(gh)).current;

  /**
   * 알림. undo를 주면 "되돌리기" 단추가 붙는다. 같은 글을 다시 알려도 새 알림으로 본다(id).
   * action({label, aria, run})을 주면 묻는 알림이 되어 그 단추가 하나 더 붙는다(문서 03 4.7절, D-105). 돌려주는 값: 띄운 알림(없으면 null)
   */
  const noticeSeq = useRef(0);
  const noticeRef = useRef(null); // 지금 떠 있는 알림(그리기 전에도 바로 읽는다: offerRecs가 그 사이에 알림이 바뀌었는지 본다)
  const putNotice = (n) => { noticeRef.current = n; setNoticeState(n); };
  const notify = (text, undo = null, action = null) => {
    if (!text) { putNotice(null); return null; }
    noticeSeq.current += 1;
    const n = { text: String(text), undo: typeof undo === "function" ? undo : null, action: action && typeof action.run === "function" ? action : null, id: noticeSeq.current };
    putNotice(n);
    return n;
  };
  const setNotice = (text) => { notify(text); }; // 1판의 setNotice(문자열)와 같은 쓰임
  const clearNotice = () => putNotice(null);

  // 역할(E7 4절 2항): 토큰의 계정을 본문의 역할 목록과 대조한다. 연결 전에는 기기 안에서 자유롭게 편집한다
  const role = resolveRole({ connected: sync.connected, hasToken: !!cfg.token, account: sync.account, roles: sync.roles });
  const roleRef = useRef(role); roleRef.current = role;
  const canEdit = can(role, "edit");
  const deny = () => setNotice(roleRef.current === "sub" ? "서브 수립자는 계획을 직접 바꿀 수 없습니다. 장소의 선택·날짜·체류 시간·메모는 제안으로 보낼 수 있습니다." : "공유자는 열람만 할 수 있습니다.");

  const setCfg = (c) => { cfgRef.current = c; setCfgState(c); try { localStorage.setItem(CFG_KEY, JSON.stringify(c)); } catch {} };
  const setPlan = (next) => {
    if (!can(roleRef.current, "edit")) { deny(); return; } // 역할에 없는 편집은 반영하지 않는다(R-22)
    const p = typeof next === "function" ? next(planRef.current) : next; planRef.current = p; setPlanState(p); savePlan(localStorage, p); if (syncRef.current.connected) setSyncState((s) => ({ ...s, dirty: true }));
  };
  const setTrip = (t) => setPlan((p) => ({ ...p, trip: t }));
  /**
   * 되돌릴 수 있는 편집(2판 추가: 문서 04 5절 알림). fn을 실행하고, 실행 전 계획으로 돌아가는 "되돌리기" 단추를 단 알림을 띄운다.
   * 편집 권한이 없으면 아무것도 하지 않는다(fn 안의 setPlan이 거절 알림을 띄운다)
   */
  const withUndo = (text, fn) => {
    const before = planRef.current;
    fn();
    return can(roleRef.current, "edit") && planRef.current !== before ? notify(text, () => { setPlan(before); clearNotice(); }) : null; // 띄운 알림(offerRecs가 묻는 글로 바꿀 때 쓴다)
  };
  /**
   * 되돌릴 수 있는 비동기 편집(2판 추가, T-078 3단계: 일정 다시 만들기·다른 날로 옮기기·빼기). fn(일정 생성처럼 기다리는 동작)이 끝난 뒤
   * 계획이 바뀌었으면 실행 전 계획(그때의 일정 포함)으로 돌아가는 "되돌리기" 알림을 띄운다. text는 글 또는 끝난 뒤의 글을 만드는 함수
   */
  const withUndoAsync = async (text, fn) => {
    const before = planRef.current;
    await fn();
    if (can(roleRef.current, "edit") && planRef.current !== before) notify(typeof text === "function" ? text() : text, () => { setPlan(before); clearNotice(); });
  };
  // 서브 수립자의 편집 동작은 제안으로 바뀐다(와이어프레임 S4, E7 4절 6항)
  const byId = useMemo(() => new Map(data.tier1.map((p) => [p.id, p])), [data.tier1]); // 1판은 그릴 때마다 만들었다. 같은 값이라 한 번만 만든다
  const getPlace = (id) => byId.get(id) || data.tier2cache.get(id) || planRef.current.custom[id];
  const placeTarget = (id) => { const pl = getPlace(id); return { placeId: id, name: pl ? placeName(pl) : id, ...(String(id).startsWith("user:") && pl ? { place: pl } : {}) }; };
  const dayOfPlace = (id) => Object.keys(planRef.current.days).find((d) => (planRef.current.days[d] || []).includes(id)) || null;
  const propose = (kind, target = {}, value = {}) => { clearNotice(); setProposalDraft({ kind, target, value }); };
  const toggleSelect = (id) => { if (roleRef.current === "sub") return propose(planRef.current.selection.includes(id) ? "remove" : "add", placeTarget(id)); setPlan((p) => planToggle(p, id)); };
  const assignPlace = (id, d) => { if (roleRef.current === "sub") return propose("move", placeTarget(id), { date: d || null, from: dayOfPlace(id) }); setPlan((p) => assignDay(p, id, d)); };
  const setDwell = (id, v) => { if (roleRef.current === "sub") return propose("dwell", placeTarget(id), { minutes: Number(v) }); setPlan((pl) => ({ ...pl, dwell: { ...(pl.dwell || {}), [id]: v } })); };
  const cityById = (id) => data.cities.find((c) => c.id === id);

  // --- 1판 app.js에서 복사(T-078): 취향, 여행지별 일수·박 수, 추천 수, 전체 일정 대안 ---
  const cap = dayCapacityOf(plan.trip); // 여행 강도의 하루 수용 수(여유 4·보통 5·빡빡 6. 값이 없는 저장된 여행은 6, D-116)
  const activeMin = dayActiveOf(plan.trip); // 여행 강도의 하루 활동 시간(분. 여유 360·보통 480·빡빡 600, D-141): 추천하는 양과 고른 곳에 필요한 일수의 기준
  const prof = profile(plan.trip, data.categories, cap, activeMin);
  // 여행지별 기본 일수(E2 4절 6항, D-051): 고른 장소를 먼저 반영하고, 남는 날은 알려진 곳 수에 비례해 나눈다. 숙박 모드에서 정한 일수는 그대로 쓴다
  const tripOrder = plan.trip.cities, totalDays = tripDays(plan.trip);
  const tripDests = tripOrder.map((id) => data.cities.find((c) => c.id === id)).filter(Boolean);
  const destStats = useMemo(() => Object.fromEntries(tripDests.map((c) => { const ps = data.tier1.filter((p) => inDest(p, c)); return [c.id, { known: knownCount(ps), tasteKnown: prof.tastes.length ? knownCount(ps, prof.tastes) : 0 }]; })), [tripOrder.join(","), prof.tastes.join(","), data.tier1]);
  const pickedBy = {}, loadBy = {}; for (const sid of plan.selection) { const p = getPlace(sid); const d = p && tripDests.find((c) => inDest(p, c)); if (d) { pickedBy[d.id] = (pickedBy[d.id] || 0) + 1; loadBy[d.id] = (loadBy[d.id] || 0) + placeLoad(p, plan.dwell || {}); } }
  const knownBy = Object.fromEntries(tripOrder.map((id) => [id, destStats[id]?.known || 0])), tasteKnownBy = Object.fromEntries(tripOrder.map((id) => [id, destStats[id]?.tasteKnown || 0]));
  const dViews = useMemo(() => destViews(data.cities, data.tier1), [data.cities, data.tier1]); // 여행지의 취향 추천에 쓰는 조회수 표
  const car = isCarTrip(plan.trip); // 차로 다니는 여행(E3 4절 7항, D-132): 도시 간은 차량이 최적안, 도시 안의 먼 구간은 택시 대신 차량
  const famous = useMemo(() => famousPlaces(data.tier1), [data.tier1]); // 여행지 찾기가 이름으로 찾는 유명한 장소(D-130)
  // 전체 일정 대안(E2 4절 5항, D-051). 도시 간 자료는 여행지를 하나라도 고르면 한 번 읽는다(여행지가 하나일 때도 "당일치기로 갈 만한 곳"에 쓴다, D-134)
  const [inter, setInter] = useState(null);
  useEffect(() => { if (tripOrder.length >= 1 && !inter) loader.load("travel/intercity.json.gz").then(setInter).catch(() => setInter({ cities: [], car_min: [], car_km: [], train_min: [], trains_per_day: [] })); }, [tripOrder.length >= 1]);
  const interRef = useRef(null); if (inter) interRef.current = inter; // 기다린 뒤의 동작과 날짜 배분(buildDays)이 같은 도시 간 자료를 쓴다
  const interOk = (it0) => !!(it0 && it0.cities && it0.cities.length);
  const destList = useMemo(() => data.cities.filter((c) => c.dest), [data.cities]);
  /**
   * 본거지 점수(E2 4절 6항, D-161. e2.baseScores): 여행지 목록 전체의 유명함·교통·숙박 값. 도시 간 자료(직통 열차)를 읽어야 셀 수 있다. 읽기 전이면 null.
   * 공항 승객 수는 공항 자료에서 그 도시의 공항으로 적힌 것 가운데 가장 큰 값이다
   */
  const scoreMemo = useRef({ it: null, v: null });
  const baseScoreOf = (it0) => {
    if (!interOk(it0)) return null;
    if (scoreMemo.current.it !== it0) {
      const hubs = trainHubs(it0), pax = {};
      for (const a of data.airports || []) { const cid = a.city && a.city.id; if (cid) pax[cid] = Math.max(pax[cid] || 0, Number(a.pax) || 0); }
      scoreMemo.current = { it: it0, v: baseScores(destList.map((c) => ({ id: c.id, rank: c.dest.rank, trains: (hubs[c.id] || {}).trains, reach: (hubs[c.id] || {}).reach, pax: pax[c.id], lodging: c.lodging_3km, pop: c.pop }))) };
    }
    return scoreMemo.current.v;
  };
  /** 한 여행지에서 다른 여행지까지의 편도(E3 도시 간 최적안의 시간과 수단별 여유). 같은 자료와 이동 방식이면 한 번만 센다. 돌려주는 함수 (a, b) → {mode, min, allow} | null */
  const legMemo = useRef({ it: null, car: null, m: new Map() });
  const oneWayOf = (it0, car0) => {
    if (legMemo.current.it !== it0 || legMemo.current.car !== car0) legMemo.current = { it: it0, car: car0, m: new Map() };
    const m = legMemo.current.m;
    return (a, b) => {
      const k = a + ">" + b;
      if (!m.has(k)) { let v = null; try { const A = cityById(a), B = cityById(b), l = A && B ? intercityLeg(A, B, it0, { airports: data.airports || [], car: car0 }).best : null; if (l) v = { mode: l.mode, min: l.min, allow: (moveBlock(l) || {}).allow || 0 }; } catch { v = null; } m.set(k, v); }
      return m.get(k);
    };
  };
  const isIsland = (id) => { const c = cityById(id); return !c || c.kind === "island" || !!c.island; };
  /**
   * 공항과 여행지 사이의 이동(E3 4절 6항, D-140). which: "in" 입국 | "out" 출국. 공항을 고르지 않았으면 그 여행지에서 가장 가까운 여객 공항으로 어림한다.
   * 도시 간 자료를 아직 읽지 못했으면 도로 거리로만 어림한다. 계산할 수 없으면 null
   */
  const airportLegOf = (trip0, which, cityId) => {
    const c = cityById(cityId); if (!c || c.lat == null || c.lon == null) return null;
    const aps = data.airports || [], sel = which === "in" ? trip0.airportIn : trip0.airportOut;
    const picked = (sel && aps.find((a) => a.id === sel || a.iata === sel)) || null, ap = picked || (nearestPaxAirport(c, aps) || {}).a || null;
    if (!ap) return null;
    const it0 = interRef.current;
    try { const leg = airportLeg(ap, c, { inter: it0 && it0.cities && it0.cities.length ? it0 : null, cities: data.cities, airports: aps, allow: MOVE_ALLOW_MIN, car: isCarTrip(trip0) }); return leg && !picked ? { ...leg, guess: true } : leg; } catch { return null; } // guess: 고른 공항이 없어 가까운 공항으로 어림했다(화면에 알린다, D-150)
  };
  /**
   * 두 여행지 사이의 이동(2판 추가: 개요 지도의 이동 시간 이름표, 문서 04 6절). 아래 tripAlts의 leg와 같은 계산(E3 intercityLeg의 최적안. 가장 빠른 수단과 다를 수 있다, D-097)이다.
   * 돌려주는 값 {mode, min, km, perDay, confidence("computed" 계산 | "estimate" 추정)}. 도시 간 자료를 읽는 중이면 undefined, 계산할 수 없으면 null
   */
  const interLeg = (a, b) => {
    if (!inter) return undefined;
    const A = cityById(a), B = cityById(b); if (!A || !B) return null;
    try { const l = intercityLeg(A, B, inter, { airports: data.airports || [], car }).best; return l ? { mode: l.mode, min: l.min, km: l.km ?? null, perDay: l.perDay ?? null, confidence: l.confidence } : null; } catch { return null; }
  };
  /**
   * 그 순서에서 묵는 여행지마다 받는 날의 활동 예산으로 센 값(E2 4절 6항, D-151, D-152. e2.edgeDays): 고른 곳에 필요한 일수(needDays), 첫·마지막 여행지의 최소 일수(edgeMin, edgeMust).
   * 첫 여행지의 첫 날은 입국한 날, 다른 여행지의 첫 날은 앞 여행지에서 옮겨 온 날, 마지막 여행지의 마지막 날은 출국하는 날이다(날짜 배분 buildDays와 같은 값으로 센다).
   * 도시 간 자료를 아직 읽지 못했으면 옮겨 온 날도 이동 없이 센다(읽은 뒤에 다시 계산된다). ord: 묵는 여행지 순서
   */
  const dayS = plan.trip.dayStart || "09:00", dayE = plan.trip.dayEnd || "22:00", mealsSet = plan.trip.meals || [];
  const edgeOf = (ord) => {
    if (!ord.length) return { cap: {}, window: {}, needDays: {}, edgeMin: {}, edgeMust: null };
    const tr = plan.trip, arrive = tr.timeIn ? airportLegOf(tr, "in", ord[0]) || { min: 0 } : null, depart = tr.timeOut ? airportLegOf(tr, "out", ord[ord.length - 1]) || { min: 30 } : null; // 공항을 어림하지 못할 때의 값은 buildDays와 같다
    return edgeDays({ order: ord, loads: loadBy, counts: pickedBy, active: activeMin, dayStart: dayS, dayEnd: dayE, meals: mealsSet,
      edgeIn: tr.timeIn ? dayEdge(tr, 0, 3, { arrive }) : null, edgeOut: tr.timeOut ? dayEdge(tr, 2, 3, { depart }) : null, edgeBoth: dayEdge(tr, 0, 1, { arrive, depart }),
      moveOf: (i) => { const leg = interLeg(ord[i - 1], ord[i]); return leg ? moveBlock(leg) : null; } });
  };
  // 당일치기와 본거지(E2 4절 6항, D-161. e2.dayTripPlan): 박 수를 정하지 않은 여행지는 가까이에 본거지 점수가 더 높은 묵는 여행지가 있으면 그곳에 묵으면서 하루 다녀온다(자동).
  // 박 수를 0으로 정한 여행지도 당일치기이고(본거지는 편도 한도 안에서 점수가 가장 높은 묵는 여행지), 1 이상으로 정한 여행지는 묵는다.
  // 기본 일수와 대안은 묵는 여행지(stayOrder)만으로 정하고, 당일치기 하루는 기간에서 먼저 떼어 본거지에 준다(e2.stayDays. 본거지의 첫날과 여행의 마지막 날에는 다녀오지 않는다).
  // 도시 간 자료를 읽기 전에는 0박으로 정한 여행지만 순서로 정한다(읽은 뒤에 다시 계산된다)
  /**
   * 고른 곳이 당일치기 하루에 드는가: 당일치기 날의 활동 예산(가는 이동만 뺀다, D-162)으로 센다(e2.fitsDayTrip). l: 본거지에서 그 여행지까지의 편도.
   * 그날의 추천 예산(아래 dayRows)과 같은 계산이다(e2.dayRow): 가는 구간과 돌아오는 구간을 따로 읽는다. 같은 값이어야 앱이 담은 추천 때문에 당일치기가 묵는 여행지로 바뀌지 않는다
   */
  const roomyOf = (id, base, l) => {
    if (!(loadBy[id] > 0)) return true;
    const back = oneWayOf(interRef.current, car)(id, base), mv = moveBlock(l), bk = (back && moveBlock(back)) || mv;
    if (!mv) return true;
    return fitsDayTrip(loadBy[id], pickedBy[id], dayRow({ move: mv, back: bk }, { active: activeMin, dayStart: dayS, dayEnd: dayE, meals: mealsSet }).budget);
  };
  /** 그 계획의 당일치기와 본거지(e2.dayTripPlan의 값). fits: 날짜를 받지 못하는 당일치기를 알려 주는 함수(지금 그리는 계획에만 넘긴다) */
  const tripPlanOf = (pl, fits = null) => {
    const order = (pl.trip && pl.trip.cities) || [], lodging = pl.lodging || {}, it0 = interRef.current, sc = baseScoreOf(it0);
    if (!sc) return dayTripPlan({ order, lodging });
    return dayTripPlan({ order, lodging, score: (id) => (sc[id] ? sc[id].score : null), oneWay: oneWayOf(it0, isCarTrip(pl.trip)), island: isIsland, roomy: roomyOf, fits });
  };
  /** 숙박 값에 적힌 당일치기의 다녀오는 날({여행지: 본거지에 묵는 날 가운데 몇째 날})과 들렀다 가기({여행지: true}) (E2 4절 6항, D-163) */
  const tripDayOf = (pl) => Object.fromEntries(Object.entries((pl && pl.lodging) || {}).filter(([, l]) => l && l.tripDay != null && l.tripDay !== "" && Number.isInteger(Number(l.tripDay)) && Number(l.tripDay) >= 1).map(([id, l]) => [id, Number(l.tripDay)]));
  const onwardOf = (pl) => Object.fromEntries(Object.entries((pl && pl.lodging) || {}).filter(([, l]) => l && l.onward === true).map(([id]) => [id, true]));
  /** 그 계획과 당일치기 배분에서 들렀다 가는 곳({여행지: {from: 앞 숙박지, to: 다음 숙박지}}, e2.onwardTrips) */
  const passOf = (pl, bases) => onwardTrips((pl.trip && pl.trip.cities) || [], bases, onwardOf(pl));
  /**
   * 그 당일치기 배분(bases: {당일치기 여행지: 본거지})에서의 묵는 여행지 순서, 정한 일수, 묵는 여행지별 당일치기 수, 가장자리 값, 일수 배분, 제안 박 수.
   * pass: 들렀다 가는 곳(D-163). backCount: 본거지로 돌아오는 당일치기 수, passCount: 그 숙박지로 들렀다 가는 곳 수, tripCount: 둘의 합(그 여행지의 날에 얹힌 날 수. 화면의 글이 쓴다)
   */
  let layoutMemo = null; // 방금 센 배분(같은 bases 객체면 다시 세지 않는다: 날짜 확인과 마지막 계산이 같은 값을 쓴다)
  const layoutOf = (bases) => {
    if (layoutMemo && layoutMemo.bases === bases) return layoutMemo.v;
    const stayOrder = tripOrder.filter((id) => !(id in bases));
    const fixedDays = {}; stayOrder.forEach((id, i) => { const n = plan.lodging[id]?.nights; if (n != null && n !== "") fixedDays[id] = Number(n) + (i === stayOrder.length - 1 ? 1 : 0); });
    const pass = passOf(plan, bases);
    const backCount = Object.fromEntries(stayOrder.map((id) => [id, tripOrder.filter((x) => bases[x] === id && !pass[x]).length]));
    const passCount = Object.fromEntries(stayOrder.map((id) => [id, tripOrder.filter((x) => pass[x] && pass[x].to === id).length]));
    const tripCount = Object.fromEntries(stayOrder.map((id) => [id, backCount[id] + passCount[id]]));
    const edge = edgeOf(stayOrder);
    const dayPlan = stayDays({ order: stayOrder, totalDays, picked: pickedBy, known: knownBy, fixed: fixedDays, dayCapacity: cap, tripCount: backCount, passCount, needDays: edge.needDays, edgeMin: edge.edgeMin, edgeMust: edge.edgeMust });
    const nights = { ...daysToNights(stayOrder, dayPlan.days), ...Object.fromEntries(Object.keys(bases).map((id) => [id, 0])) };
    layoutMemo = { bases, v: { stayOrder, fixedDays, tripCount, backCount, passCount, pass, edge, dayPlan, nights } };
    return layoutMemo.v;
  };
  const dateCount = dateList(plan.trip).length;
  /** 그 배분에서 날짜를 받지 못하는 당일치기 여행지(본거지의 날이 모자라는 짧은 여행). 자동으로 잡은 당일치기는 이런 곳이 없을 때까지 묵는 여행지로 돌린다(e2.dayTripPlan) */
  const datelessOf = (bases) => { const L = layoutOf(bases), allot = allotDays(tripOrder, dateCount, (cid) => Number(plan.lodging[cid]?.nights ?? L.nights[cid] ?? 1), bases, { tripDay: tripDayOf(plan), onward: L.pass }); return Object.keys(bases).filter((id) => !allot.some((d) => d.cityId === id)); };
  const tripPlan = tripPlanOf(plan, datelessOf), dayTrips = tripPlan.bases, scored = !!baseScoreOf(interRef.current); // scored: 본거지 점수로 정한 값인가(도시 간 자료를 읽은 뒤의 값)
  const { stayOrder, fixedDays, tripCount, backCount, passCount, pass: passTrips, edge, dayPlan, nights } = layoutOf(dayTrips);
  const needBy = edge.needDays; // 고른 곳에 필요한 일수(D-141, D-152)
  const plainDays = stayDays({ order: stayOrder, totalDays, known: knownBy, fixed: fixedDays, dayCapacity: cap, tripCount: backCount, passCount }).days; // 알려진 곳 수로만 나눈 일수(고른 곳과 가장자리 최소 일수를 뺀 배분. 박 수의 까닭 글과 edgeApplied가 견준다)
  const layoutPending = tripOrder.length >= 2 && !inter; // 도시 간 자료를 읽는 중: 당일치기와 본거지가 아직 정해지지 않았다(일정과 견주어 알리는 일은 읽은 뒤에 한다)
  // 첫·마지막 여행지의 최소 일수로 하루를 더 받은 여행지가 있는가(숙박 모드의 설명 글에 한 문장을 더한다, D-151): 알려진 곳 수로만 나누면 그 일수에 못 미쳤을 여행지가 최소 일수 이상을 받았다.
  // 고른 곳이 있으면 필요한 일수도 같은 날을 지키므로, 고른 곳과 최소 일수를 모두 뺀 배분과 견준다
  const edgeApplied = Object.keys(edge.edgeMin).some((id) => fixedDays[id] == null && (plainDays[id] || 0) < edge.edgeMin[id] && (dayPlan.days[id] || 0) >= edge.edgeMin[id]);
  /** 여행지의 박 수: 숙박 모드에서 정한 값, 없으면 제안 박 수(일정 생성의 날짜 배분과 같은 값) */
  const nightsOf = (cid) => Number(plan.lodging[cid]?.nights ?? nights[cid] ?? 1);
  /** 입국·출국 카드에 넘기는 값(D-156. daymodel.edgeCardView): 그 구간의 공항과 여행지, 차 여행인가, 택시 요금표(공항의 도시가 그 여행지일 때만 그 도시의 표) */
  const edgeCtxOf = (day, which) => {
    const x = day && day[which]; if (!x) return {};
    const ap = (data.airports || []).find((a) => a.iata && a.iata === x.iata) || null, city = cityById(which === "departure" ? day.base || day.cityId : day.cityId) || null;
    return { airport: ap, city, car: isCarTrip(plan.trip), taxi: ap && city && ap.city && ap.city.id === city.id ? city.taxi_fare || null : null };
  };
  /** 순서 찾기에 쓰는 양끝 값(D-139): 입국 공항에서 첫 여행지까지, 마지막 여행지에서 출국 공항까지(분). 공항을 고르지 않은 쪽은 0이다(어느 여행지에서 시작하고 끝나도 같다) */
  const orderEnds = (trip0) => ({ startCost: (id) => (trip0.airportIn ? (airportLegOf(trip0, "in", id) || {}).min || 0 : 0), endCost: (id) => (trip0.airportOut ? (airportLegOf(trip0, "out", id) || {}).min || 0 : 0) });
  /**
   * 처음과 마지막에 묶는 여행지(E2 4절 5항, D-154. e2.orderAnchors): 고른 공항의 도시(공항 자료의 city.id)가 묵는 여행지에 있으면 입국 공항의 도시에서 시작하고 출국 공항의 도시에서 끝낸다.
   * 공항을 고르지 않은 쪽은 묶지 않는다. stays: 묵는 여행지 순서, legMin(a, b): 구간 값(분). 돌려주는 값 {first, last, round, swap}
   */
  const orderPins = (trip0, stays, legMin) => {
    const aps = data.airports || [], cityOfAp = (sel) => { const a = sel ? aps.find((x) => x.id === sel || x.iata === sel) : null; return (a && a.city && a.city.id) || null; };
    return orderAnchors({ stays, cityIn: cityOfAp(trip0.airportIn), cityOut: cityOfAp(trip0.airportOut), legMin, ...orderEnds(trip0), timeIn: trip0.timeIn || null, timeOut: trip0.timeOut || null, dayEnd: trip0.dayEnd || "22:00" });
  };
  /**
   * 이동이 가장 짧은 여행지 순서(E2 4절 5항, D-139). 묵는 여행지의 순서를 공항까지 넣어 찾고(e2.routeOrder), 당일치기 여행지는 본거지 바로 뒤에 둔다.
   * 공항이 있는 도시가 묵는 여행지에 있으면 그 도시를 처음·마지막에 묶고 찾는다(orderPins, D-154). 지금 순서가 그 묶음에 어긋나면 이동이 줄지 않아도 바꾼다.
   * 구간 값은 E3 도시 간 최적안의 시간 + 수단별 여유다. 돌려주는 값 {order, save: 줄어드는 이동(분. 묶음 때문에 늘면 음수), pins: 묶음 때문에 바꿨으면 {first, last, round, swap}, 아니면 null}
   * 또는 null(여행지가 2곳 미만, 자료를 읽기 전, 묶음에 맞고 ORDER_SAVE_MIN분 넘게 줄지 않을 때).
   * 묵는 여행지의 순서를 바꾸지 않을 때에도 당일치기 여행지가 본거지 바로 뒤에 있지 않으면 그 자리만 옮긴 순서를 돌려준다({order, save: 0, pins: null, tidy: true}, D-161. 목록이 다녀오는 차례대로 보이게)
   */
  const bestOrderOf = (pl) => {
    const order = (pl.trip && pl.trip.cities) || [], it0 = interRef.current;
    if (order.length < 2 || !it0 || !it0.cities || !it0.cities.length) return null;
    const trips = tripPlanOf(pl).bases, stays = order.filter((id) => !(id in trips));
    const spread = (o) => o.flatMap((id) => [id, ...order.filter((x) => trips[x] === id)]); // 당일치기 여행지를 본거지 바로 뒤에
    const tidy = () => { const o = spread(stays); return o.length === order.length && o.join(",") !== order.join(",") ? { order: o, save: 0, pins: null, tidy: true } : null; };
    if (stays.some((id) => !cityById(id))) return null;
    if (stays.length < 2) return tidy();
    const car0 = isCarTrip(pl.trip), memo = new Map();
    const legMin = (a, b) => { const k = a + ">" + b; if (!memo.has(k)) { let v = 0; try { const l = intercityLeg(cityById(a), cityById(b), it0, { airports: data.airports || [], car: car0 }).best; v = l.min + ((moveBlock(l) || {}).allow || 0); } catch { v = 0; } memo.set(k, v); } return memo.get(k); };
    const ends = orderEnds(pl.trip), pins = orderPins(pl.trip, stays, legMin), best = routeOrder(stays, legMin, { ...ends, first: pins.first, last: pins.last }), save = Math.round(routeCost(stays, legMin, ends) - routeCost(best, legMin, ends));
    const broken = (pins.first != null && stays[0] !== pins.first) || (pins.last != null && stays[stays.length - 1] !== pins.last); // 지금 순서가 공항 도시의 자리에 어긋난다
    if (best.join(",") === stays.join(",") || (!broken && !(save >= ORDER_SAVE_MIN))) return tidy();
    return { order: spread(best), save, pins: broken ? pins : null };
  };
  /**
   * 순서를 자동으로 맞춘 계획(D-139). 순서를 직접 정한 여행(trip.orderMode가 "manual"), 날짜에 직접 놓은 장소나 시각을 정한 장소가 있는 여행은 그대로 둔다
   * (순서가 바뀌면 그 날짜가 다른 여행지의 날이 된다). 돌려주는 값 {plan, save} 또는 null(바꾸지 않을 때)
   */
  const orderAuto = (pl) => {
    if (!pl || !pl.trip || pl.trip.orderMode === "manual") return null;
    if (Object.values(pl.days || {}).some((a) => a && a.length) || Object.keys(pl.fixed || {}).length) return null;
    const b = bestOrderOf(pl); if (!b) return null;
    return { plan: { ...pl, trip: { ...pl.trip, cities: b.order } }, save: b.save, pins: b.pins, ...(b.tidy ? { tidy: true } : {}) };
  };
  const tripAlts = useMemo(() => {
    if (!inter || tripOrder.length < 2 || totalDays < 1) return null;
    const cityOf = (id) => data.cities.find((c) => c.id === id);
    const leg = (a, b) => { const A = cityOf(a), B = cityOf(b); if (!A || !B) return null; const l = intercityLeg(A, B, inter, { airports: data.airports || [], car }).best; return { mode: l.mode, min: l.min, estimate: l.confidence === "estimate" }; };
    const pins = orderPins(plan.trip, stayOrder, (a, b) => { const l = leg(a, b); return l ? l.min + ((moveBlock(l) || {}).allow || 0) : 0; }); // 이동 최소안도 공항 도시를 처음·마지막에 묶는다(D-154)
    return tripAlternatives({ order: tripOrder, totalDays, picked: pickedBy, known: knownBy, tasteKnown: tasteKnownBy, fixed: fixedDays, tastes: prof.tastes, leg, dayCapacity: cap, destinations: data.cities, cityOf, dayTrips, hosts: Object.fromEntries(Object.entries(passTrips).map(([id, o]) => [id, o.to])), needDays: needBy, edgeOf, ends: { ...orderEnds(plan.trip), first: pins.first, last: pins.last } }); // ends: 이동 최소안이 공항까지 넣어 순서를 찾는다(D-139). edgeOf: 안마다 그 순서의 필요한 일수와 최소 일수(D-151)
  }, [inter, tripOrder.join(","), totalDays, JSON.stringify(pickedBy), JSON.stringify(needBy), JSON.stringify(fixedDays), JSON.stringify(dayTrips), JSON.stringify(passTrips), destStats, prof.tastes.join(","), cap, car, plan.trip.airportIn, plan.trip.airportOut, JSON.stringify(loadBy), plan.trip.timeIn, plan.trip.timeOut, dayS, dayE, mealsSet.join(","), activeMin]);
  // 당일치기로 갈 만한 곳(D-134): 묵는 여행지(섬이 아닌 곳)에서 편도 120분 이내인 여행지 목록의 도시. 계산과 기준은 넣은 뒤의 묻기(offerDayTrip)와 같다.
  // 닿는 묵는 여행지가 여럿이면 본거지 점수가 높은 곳을 적는다(넣은 뒤에 잡히는 본거지와 같다, D-161)
  const tripCands = useMemo(() => {
    if (!inter || !inter.cities || !inter.cities.length) return [];
    const stays = stayOrder.filter((id) => { const c = cityById(id); return c && c.kind !== "island" && !c.island; });
    const oneWay = (id, c) => { try { const l = intercityLeg(cityById(id), c, inter, { airports: data.airports || [], car }).best; return l && l.mode !== "flight" && l.mode !== "ferry" ? { ...l, allow: (moveBlock(l) || {}).allow || 0 } : null; } catch { return null; } };
    const sc = baseScoreOf(inter);
    return dayTripCandidates({ dests: destList, picked: tripOrder, stays, oneWay, score: sc ? (id) => (sc[id] ? sc[id].score : null) : null });
  }, [inter, tripOrder.join(","), stayOrder.join(","), car, destList]);
  /** 장소 수준 대안(같은 범주, 2km 안). 1판은 열어 둔 상세 하나에 대해 계산했다 */
  const placeAltsOf = (id) => { const p = id ? getPlace(id) : null; return p ? placeAlternatives(p, data.tier1.filter((q) => q.city === p.city)) : []; };

  // --- 1판 app.js에서 복사(T-078): 여행지 빼기, 고른 장소 모두 지우기, 자동 배정(묶음 13) ---
  /** 여행지에 속한 고른 장소(섬은 소속 지자체 포함). destId가 null이면 선택한 여행지 어디에도 속하지 않는 장소. 정보를 읽지 못한 장소는 어느 쪽에도 넣지 않는다 */
  const picksOf = (destId) => { const pl = planRef.current; const dests = pl.trip.cities.map(cityById).filter(Boolean); const one = destId ? cityById(destId) : null;
    return pl.selection.filter((id) => { const p = byId.get(id) || data.tier2cache.get(id) || pl.custom[id]; if (!p) return false; return destId ? !!one && inDest(p, one) : !dests.some((c) => inDest(p, c)); }); };
  const loaderWithCache = { ...loader, tier2: async (c) => { const ids = memberIds(cityById(c)).filter((m) => (cityById(m)?.places?.tier2 ?? 1) > 0); /* 2등급이 없는 지자체는 파일도 없다 */ const rows = (await Promise.all(ids.map((m) => loader.tier2(m)))).flat(); rows.forEach((p) => data.tier2cache.set(p.id, p)); return rows; } };
  const cityPlacesOf = (cityId) => data.tier1.filter((p) => p.city === cityId);
  /**
   * 예약 권장 규칙의 조회수 경계값(E2 4절 7항, D-112): 그 장소가 속한 여행지(섬에 속한 지자체면 그 섬, 아니면 그 지자체)의 1등급 장소로 계산한다.
   * 여행 구성과 상관없이 같은 값이 나오게 데이터의 소속으로 정하고, 여행지마다 한 번만 계산한다
   */
  const pvTopMemo = useMemo(() => new Map(), [data.tier1, data.cities]);
  const pvTopOf = (p) => { if (!p || !p.city) return 0; const c = data.cities.find((x) => x.members && x.members.includes(p.city)) || cityById(p.city); if (!c) return 0;
    if (!pvTopMemo.has(c.id)) pvTopMemo.set(c.id, pvTop10Of(data.tier1.filter((q) => inDest(q, c)))); return pvTopMemo.get(c.id); };
  /**
   * 여행지 빼기. 2판에서 바뀐 것(T-078 7단계, 문서 03 2판 4.3): 브라우저 confirm 대신 확인 시트(opts.confirm)로 묻고, 고른 장소가 없어도 숙박 설정(박 수·숙박 구역)이 있으면 묻는다.
   * 뺀 뒤 "되돌리기" 알림(문서 04 5절)을 띄운다. 돌려주는 값: 뺐으면 참(그만두었거나 권한이 없으면 거짓)
   */
  const removeDest = async (destId) => {
    if (!can(roleRef.current, "edit")) { deny(); return false; }
    const c = cityById(destId); const name = c ? destName(c) : destId;
    try { await loaderWithCache.tier2(destId); } catch {} // 식당·카페처럼 도시 파일에 있는 장소도 가려내려면 먼저 읽어야 한다
    const ids = picksOf(destId);
    const lodged = Object.keys((planRef.current.lodging || {})[destId] || {}).length > 0;
    if (ids.length || lodged) {
      const what = [ids.length ? `고른 장소 ${ids.length}곳과 그 날짜 배치` : "", lodged ? "숙박 설정(박 수·숙박 구역)" : ""].filter(Boolean).join(", ");
      const text = `${josa(name, ["을", "를"])} 여행지에서 빼면 그곳의 ${what}도 함께 빠집니다.`;
      const ok = await askUser({ title: "여행지 빼기", text, ok: "빼기", cancel: "그만두기" });
      if (!ok) return false;
    }
    const before = planRef.current;
    setPlan((p) => removeDestination(p, destId, ids));
    notify(ids.length ? `여행지에서 뺌 · ${name}(고른 장소 ${ids.length}곳 함께)` : `여행지에서 뺌 · ${name}`, () => { setPlan(before); clearNotice(); });
    return true;
  };
  /**
   * 고른 장소 한꺼번에 지우기. which: "all" 전부, "orphan" 선택한 여행지에 속하지 않는 장소, 그 밖에는 여행지 ID.
   * 지울 장소와 결과 계획은 1판과 같다(removeSelections). 2판에서 바뀐 것(T-078 8단계, 문서 03 2판 4.3): 브라우저 확인 창 대신 확인 시트(opts.confirm)로 묻고,
   * 지운 뒤 "되돌리기" 알림(문서 04 5절)을 띄운다. 돌려주는 값: 지웠으면 참(지울 것이 없거나 그만두었거나 권한이 없으면 거짓)
   */
  const clearPicks = async (which = "all") => {
    if (!can(roleRef.current, "edit")) { deny(); return false; }
    const pl = planRef.current; const ids = which === "all" ? [...pl.selection] : picksOf(which === "orphan" ? null : which);
    if (!ids.length) return false;
    const label = which === "all" ? "고른 장소" : which === "orphan" ? "선택한 여행지에 속하지 않는 장소" : `${destName(cityById(which))}에서 고른 장소`;
    const ok = await askUser({ title: "고른 장소 지우기", text: `${label} ${ids.length}곳을 모두 지웁니다. 날짜 배치도 함께 지워집니다.`, ok: "모두 지우기", cancel: "그만두기" });
    if (!ok) return false;
    const before = planRef.current;
    setPlan((p) => removeSelections(p, ids));
    notify(`${label} ${ids.length}곳을 지웠습니다.`, () => { setPlan(before); clearNotice(); });
    return true;
  };
  /** 여행지의 장소 전부를 그 여행지의 날짜에 나눠 배정한다(E4 spreadOverDays). 하루 용량을 넘는 장소는 미배치로 남긴다 */
  const autoAssign = (destId) => {
    if (!can(roleRef.current, "edit")) { deny(); return; }
    const pl = planRef.current; const ids = picksOf(destId); const places = ids.map((id) => byId.get(id) || data.tier2cache.get(id) || pl.custom[id]);
    const dates = buildDays(pl).filter((d) => d.cityId === destId).map((d) => d.date);
    if (!places.length) return;
    if (!dates.length) { setNotice("이 여행지에 배정된 날짜가 없습니다. 숙박 모드에서 박 수를 확인하세요."); return; } // 1판 문구의 "숙박 탭"을 2판 이름으로
    const r = spreadOverDays(places, dates, DAY_CAPACITY);
    setPlan((p) => assignMany(p, r.byDate, r.rest));
    setNotice(`${places.length - r.rest.length}곳을 ${dates.length}일에 나눠 배정했습니다.${r.rest.length ? ` 하루 ${DAY_CAPACITY}곳을 넘는 ${r.rest.length}곳은 미배치로 남겼습니다.` : ""}`);
  };
  // --- 1판 app.js에서 복사(T-078): 전체 일정 대안과 여행지 순서(D-051) ---
  /** 순서를 직접 정했다고 적는다(D-139): 그 뒤로는 순서를 자동으로 맞추지 않는다. 순서가 바뀌지 않았으면 그대로 */
  const pinOrder = (p, q) => (q === p || q.trip.cities.join(",") === p.trip.cities.join(",") ? q : { ...q, trip: { ...q.trip, orderMode: "manual" } });
  const moveDest = (cid, dir) => { if (!can(roleRef.current, "edit")) { deny(); return; } setPlan((p) => pinOrder(p, moveCity(p, cid, dir))); };
  /** 안을 적용한다: 순서, 숙박 일수, 추천 기준. keepAssign이 false면 날짜 배치를 푼다 */
  const applyAlt = (alt, keepAssign) => {
    if (!can(roleRef.current, "edit")) { deny(); return; }
    setPlan((p) => pinOrder(p, applyTripPlan(p, alt, { keepAssign })));
    emit("onAltApplied", alt); // 1판: 화면에서 따로 고른 추천 기준을 지워 안의 기준이 쓰이게 한다
    setNotice(`${alt.title}을 적용했습니다.${keepAssign ? "" : " 날짜 배치를 풀었습니다. 일정을 다시 만드세요."}`); // 1판 문구의 "일정 탭에서 다시 배정"을 2판 흐름으로
  };
  const addDest = (id) => { if (!can(roleRef.current, "edit")) { deny(); return; } const c = cityById(id); if (!c || planRef.current.trip.cities.includes(id)) return; setPlan((p) => withCity(p, id)); setNotice(`${destName(c)}을(를) 여행지에 추가했습니다.`); };
  /** 여행지를 넣은 계획(D-139): 순서 끝에 붙인 뒤, 순서를 직접 정하지 않은 여행이면 이동이 짧은 순서로 맞춘다(orderAuto). info를 주면 공항 도시의 자리 때문에 바꿨는지를 info.pins에(알림 글에 쓴다, D-154), 당일치기 여행지를 본거지 뒤로 옮기기만 했는지를 info.tidy에 적는다(D-161) */
  const withCity = (p, id, info = null) => { const q = { ...p, trip: { ...p.trip, cities: [...(p.trip.cities || []), id] } }, a = orderAuto(q); if (info) { info.pins = (a && a.pins) || null; info.tidy = !!(a && a.tidy); } return a ? a.plan : q; };
  /** 여러 장소를 한 날짜에 넣거나(date) 미배치로 돌린다(date가 null) */
  const assignPlaces = (ids, date) => { if (!ids.length) return; if (roleRef.current === "sub") return ids.length === 1 ? assignPlace(ids[0], date) : deny(); if (!can(roleRef.current, "edit")) { deny(); return; } setPlan((p) => assignMany(p, date ? { [date]: ids } : {}, date ? [] : ids)); };
  const addMany = (ids) => { if (!ids.length) return; setPlan((p) => addSelections(p, ids)); if (can(roleRef.current, "edit")) setNotice(`추천 ${ids.length}곳을 담았습니다.`); };
  // 1판 화면(JSX)에 있던 편집 동작(T-078: 화면에서 동작으로 옮김)
  const moveInDayAt = (date, from, to) => setPlan((p) => moveInDay(p, date, from, to));
  const setLodgingOf = (cid, patch) => setPlan((p) => setLodging(p, cid, patch));
  const addCustom = (c) => setPlan((p) => addCustomPlace(p, c));
  const setFixed = (id, v) => setPlan((pl) => ({ ...pl, fixed: { ...(pl.fixed || {}), [id]: v } }));
  const toggleLock = (id) => setPlan((pl) => ({ ...pl, locks: { ...(pl.locks || {}), [id]: !(pl.locks || {})[id] } }));
  const setReservation = (id, v) => setPlan((p) => ({ ...p, reservations: { ...p.reservations, [id]: v } }));
  const importPlan = (p) => setPlan({ ...p });
  /** 장소를 다른 날로 옮기고 일정을 다시 만든다(1판 S5의 onMoveToDay) */
  const moveToDay = (id, d) => { assignPlace(id, d); if (can(roleRef.current, "edit")) setTimeout(() => runGenerate(), 0); };

  // --- 1판 app.js에서 복사(T-078): E3·E4 일정 생성 ---
  async function muniTravel(mid, withTransit) {
    if (!muniCache.has(mid)) {
      const [tr, tz] = await Promise.all([loader.load(`travel/${mid}.json.gz`).catch(() => null), withTransit ? loader.load(`transit/${mid}.json.gz`).catch(() => null) : null]);
      muniCache.set(mid, { intra: tr ? makeIntraIndex(tr) : null, tidx: tz ? makeTransitIndex(tz) : null });
    }
    return muniCache.get(mid);
  }
  // 여행지(도시 또는 섬)의 이동 시간 함수. muniIds: 그 여행지에서 장소가 있는 지자체(섬이면 여러 곳)
  async function travelFor(destId, muniIds = null) {
    const dest = cityById(destId); const island = dest?.kind === "island";
    const ids = island ? (muniIds || []).filter((m) => dest.members.includes(m)) : [destId];
    // 대중교통 파일은 파일 목록(transit/index.json)에 있는 지자체만 요청한다(E3 4절 3항, T-106). 목록을 읽지 못하면 요청하지 않는다
    const withTransit = transitCities(await loader.load("transit/index.json").catch(() => null));
    const parts = await Promise.all(ids.map((m) => muniTravel(m, withTransit.has(m))));
    const inter = await loader.load("travel/intercity.json.gz").catch(() => null);
    const intra = parts.some((x) => x.intra) ? { lookup: (a, b) => { for (const x of parts) { const r = x.intra && x.intra.lookup(a, b); if (r) return r; } return null; } } : null;
    const islFile = island && (dest.members || []).length > 1 ? await loader.load(`travel/island_${destId}.json.gz`).catch(() => null) : null; // 섬 안 지자체 간 차량 행렬(T-048). 없으면 직선 추정
    const t = { intra, tidx: (parts.find((x) => x.tidx) || {}).tidx || null, taxi: dest?.taxi_fare || null, inter, island: islFile ? makeIslandIndex(islFile) : null };
    travelCache.set(destId, t);
    return (a, b) => { const leg = cityLeg(a, b, { ...t, car: isCarTrip(planRef.current.trip) }); return { ...leg.best, alternatives: leg.alternatives }; }; // 차 여행 여부는 부를 때의 여행 정보로 읽는다(D-132)
  }
  /** 그 여행지의 출발 자리: 숙박 구역을 정했으면 그 자리, 아니면 여행지 중심. 날짜 배분과 떠나기 전 구간(D-165)이 같이 쓴다 */
  const originOf = (plan0, cid) => { const c = data.cities.find((x) => x.id === cid), l = plan0.lodging[cid] || {}; return l.zoneLat ? { lat: l.zoneLat, lon: l.zoneLon, name: l.zoneName } : { lat: c?.lat, lon: c?.lon, name: c ? destName(c) : cid }; };
  /** 날짜별 여행지 배분(일정 생성과 화면의 날짜 띠가 같이 쓴다) */
  function buildDays(plan0) {
    const dates = dateList(plan0.trip); const out = []; const cityOrder = plan0.trip.cities; if (!dates.length || !cityOrder.length) return out;
    const nightsOf0 = (cid) => Number(plan0.lodging[cid]?.nights ?? nights[cid] ?? 1);
    // 묵는 여행지는 박 수만큼 날짜를 차례로 쓰고, 당일치기 여행지는 본거지의 날 가운데 하루를 쓴다(E4 4절 3항, D-131. e2.allotDays).
    // 당일치기와 본거지는 지금 그린 계획의 값(dayTrips)을 쓴다. 여행지·박 수·기간이 그 계획과 다른 계획이면 다시 정한다(D-161)
    const sig = (pl) => `${pl.trip.start}|${pl.trip.end}|${(pl.trip.cities || []).map((id) => `${id}:${pl.lodging[id]?.nights ?? ""}`).join(",")}`;
    // 다녀오는 날과 들렀다 가기(D-163)는 그 계획의 숙박 값에서 읽는다(들렀다 가는 곳의 앞·다음 숙박지는 그 계획의 순서로 정한다)
    const bases0 = plan0 === plan || sig(plan0) === sig(plan) ? dayTrips : tripPlanOf(plan0).bases;
    const allot = allotDays(cityOrder, dates.length, nightsOf0, bases0, { tripDay: tripDayOf(plan0), onward: passOf(plan0, bases0) });
    for (let i = 0; i < dates.length && i < allot.length; i++) {
      const cid = allot[i].cityId; const origin = originOf(plan0, cid);
      // 첫날은 입국 절차와 공항에서 그 여행지까지의 이동 뒤부터, 마지막 날은 공항까지의 이동과 공항에 닿아 있어야 하는 시간을 뺀 때까지. 하루 여행은 둘 다(D-111, D-140)
      const last = i === dates.length - 1, edge = { arrive: i === 0 && plan0.trip.timeIn ? airportLegOf(plan0.trip, "in", cid) || { min: 0 } : null, depart: last && plan0.trip.timeOut ? airportLegOf(plan0.trip, "out", allot[i].base || cid) || { min: 30 } : null }; // 공항을 어림하지 못하면 입국은 절차만, 출국은 30분(추정)
      const d = { date: dates[i], cityId: cid, origin, ...dayEdge(plan0.trip, i, dates.length, edge) };
      if (allot[i].base) d.base = allot[i].base; // 당일치기 날: 본거지에서 떠나 본거지로 돌아온다
      if (allot[i].onward) d.onward = allot[i].onward; // 들렀다 가는 날(D-163): 앞 숙박지에서 떠나 그날 밤은 다음 숙박지에서 잔다
      const slept = i > 0 ? out[i - 1].onward || out[i - 1].base || out[i - 1].cityId : null; // 앞날 밤을 보낸 곳(당일치기 날은 본거지, 들렀다 간 날은 다음 숙박지)
      if (i > 0 && slept !== cid) d.intercityFrom = slept;
      out.push(d);
    }
    return out;
  }
  /**
   * 날짜 배분의 이동일에 이동 블록을 붙인다(E4 4절 3항, D-096). 앞날과 여행지가 다른 날(intercityFrom)마다 E3 도시 간 구간의 최적안(D-097)으로
   * 이동 블록(d.move = {mode, min, allow})을 넣는다. 일정 생성, 하루 안 순서 바꾸기, 수정 뒤 다시 계산이 같은 값을 쓰도록 한 곳에서 한다.
   * 돌려주는 값: {날짜: {from, to, leg}}(일정의 그날에 붙이는 도시 사이 이동 카드의 값). 도시 간 파일이나 도시를 읽지 못한 날은 이동 블록 없이 둔다.
   * 당일치기 날(d.base, D-131)은 돌아오는 이동(d.back = {mode, min, allow})도 넣고, 돌려주는 값에 back: {from, to, leg}를 더한다.
   * 들렀다 가는 날(d.onward, D-163)의 d.back은 다음 숙박지로 가는 이동이다(같은 칸을 쓴다: E4는 저녁의 이동으로만 안다)
   * 떠나는 시각(D-165): 이동 블록에 떠나는 곳(from)과 그곳의 출발 자리(origin)를 넣고, 계획(pl.legAt)에 그 날 그 구간의 떠나는 시각이 있으면 at(분)과 set을 넣는다(가는 이동, 돌아오는 이동).
   * pl: 그 날짜 배분을 만든 계획(수정 뒤 다시 계산은 수정을 반영한 계획을 넘긴다)
   */
  async function withMoves(days0, pl = planRef.current) {
    const legs = {};
    if (!days0.some((d) => d && d.intercityFrom)) return legs;
    const inter0 = await loader.load("travel/intercity.json.gz").catch(() => null);
    if (!inter0) return legs;
    for (const d of days0) {
      if (!d || !d.intercityFrom) continue;
      const a = data.cities.find((c) => c.id === d.intercityFrom), b = data.cities.find((c) => c.id === d.cityId);
      if (!a || !b) continue;
      try { const leg = intercityLeg(a, b, inter0, { airports: data.airports || [], car: isCarTrip(planRef.current.trip) }); legs[d.date] = { from: d.intercityFrom, to: d.cityId, leg }; const mv = moveBlock(leg.best); if (mv) { const at = legAtOf(pl, d.date, "go", d.intercityFrom, d.cityId); d.move = { ...mv, from: d.intercityFrom, origin: originOf(pl, d.intercityFrom), ...(at ? { at: toMin(at), set: true } : {}) }; } } catch {}
      const homeId = d.base || d.onward || null, home = homeId ? data.cities.find((c) => c.id === homeId) : null; // 저녁에 가는 곳: 본거지 또는 다음 숙박지
      if (home && legs[d.date]) { try { const leg = intercityLeg(b, home, inter0, { airports: data.airports || [], car: isCarTrip(planRef.current.trip) }); const bk = moveBlock(leg.best); if (bk) { const at = legAtOf(pl, d.date, "back", d.cityId, homeId); d.back = at ? { ...bk, at: toMin(at), set: true } : bk; legs[d.date].back = { from: d.cityId, to: homeId, leg }; } } catch {} }
    }
    return legs;
  }
  const days = buildDays(plan);
  /**
   * 시각을 넣지 않은 첫날·마지막 날의 입국·출국 값(D-159. daymodel.edgeRough): 공항을 골랐으면 그 공항과 그날의 여행지 사이에 걸리는 시간만 든 값.
   * day: 그날(날짜 배분이나 일정의 그날). 입국은 첫날, 출국은 마지막 날일 때만 낸다. 해당이 없으면 null. 일정 계산에는 쓰지 않는다(화면에만 적는다)
   */
  const edgeRoughOf = (which, day) => {
    const out = which === "departure", edgeDay = out ? days[days.length - 1] : days[0];
    if (!day || !edgeDay || edgeDay.date !== day.date) return null;
    return edgeRough(plan.trip, which, airportLegOf(plan.trip, out ? "out" : "in", out ? day.base || day.cityId : day.cityId));
  };
  // 추천 수는 하루 수용 × 그 여행지의 일수다(E2 4절 4항, D-049). 일수는 일정이 쓰는 날짜 배분에서 센다
  const recDays = {}; for (const d of days) recDays[d.cityId] = (recDays[d.cityId] || 0) + 1;
  // 추천 수(E2 4절 4항, D-116): 날마다 쓸 수 있는 시간의 비율(첫날의 도착 시각, 마지막 날의 출발 여유, 이동일의 이동 블록을 뺀 하루 창)을 여행지별로 더해 하루 수용 수를 곱한다.
  // 도시 간 자료를 아직 읽지 못했으면 이동일도 온종일로 센다(읽은 뒤에 다시 계산된다)
  const fullDay = toMin(dayE) - toMin(dayS); // dayS·dayE·mealsSet은 위(edgeOf 앞)에서 정한다
  // 날마다의 활동 예산(D-141): 강도의 하루 활동 시간에서 그날 옮겨 오는 이동(문에서 문까지)을 빼고, 그날 쓸 수 있는 시간에서 끼니를 뺀 값을 넘지 않게 한다(e2.dayRow)
  const dayRows = days.map((d) => { const leg = d.intercityFrom ? interLeg(d.intercityFrom, d.cityId) : null, mv = leg ? moveBlock(leg) : null, home = d.base || d.onward ? interLeg(d.cityId, d.base || d.onward) : null, bk = home ? moveBlock(home) : null;
    // 당일치기 날(D-131)은 돌아오는 이동이 하루 마감까지 끝나도록 창을 당긴다. 예산에서는 가는 이동만 빼고 저녁 칸을 세지 않는다(D-162). 들렀다 가는 날(D-163)도 같은 계산이다(저녁의 이동이 다음 숙박지로 갈 뿐이다)
    return { cityId: d.cityId, ...dayRow({ ...d, ...(mv ? { move: mv } : {}), ...(bk ? { back: bk } : {}) }, { active: activeMin, dayStart: dayS, dayEnd: dayE, meals: mealsSet }) }; });
  const recCount = recCounts(dayRows, { dayCapacity: cap, full: fullDay });
  const recBudget = {}, recMax = {}; for (const r of dayRows) { recBudget[r.cityId] = (recBudget[r.cityId] || 0) + r.budget; recMax[r.cityId] = (recMax[r.cityId] || 0) + REC_MAX_PER_DAY * (fullDay > 0 ? Math.max(0, Math.min(1, r.usable / fullDay)) : 1); }
  /** 그 여행지의 추천 수(전의 곳 수 기준. 화면 글에만 남아 있다). 날짜를 받지 못한 여행지는 하루 수용 수 × 박 수(없으면 1일) */
  const recLimit = (destId) => recCount[destId] ?? cap * (recDays[destId] || nights[destId] || 1);
  /** 그 여행지의 추천 예산(D-141): {budgetMin: 그 여행지 날들의 활동 예산 합(분), max: 추천 수의 상한}. 날짜를 받지 못한 여행지는 하루 활동 시간 × 박 수(없으면 1일) */
  const recPlan = (destId) => { const n = recDays[destId] || nights[destId] || 1; return { budgetMin: recBudget[destId] ?? activeMin * n, max: Math.max(1, Math.round(recMax[destId] ?? REC_MAX_PER_DAY * n)) }; };
  const liveRef = useRef({}); liveRef.current = { recDays, nights, prof, recLimit, recPlan, buildDays, plan, tripPlan, scored }; // 기다린 뒤(도시 파일 읽기)에도 지금 계획의 값을 읽는다(offerRecs)
  /**
   * 여행지를 넣은 뒤 그 여행지의 추천을 담을지 묻는다(문서 03 4.7절, D-105). n0: 방금 띄운 "N번째 여행지로 고름" 알림(withUndo의 값). 그 알림을 묻는 글로 바꾼다.
   * 고른 장소나 일정이 있는 여행에서만 묻는다(tripmodel.offersRecs). 추천은 장소 모드의 "추천"과 같은 계산이다(places.js usePlacesView:
   * 그 여행지의 1등급 + 도시 파일의 2등급, 하루 수용 × 그 여행지의 일수, 여행의 추천 기준). 아직 고르지 않은 곳만 센다.
   * 도시 파일을 읽는 동안 알림이 바뀌거나 닫히면, 또는 그 여행지가 빠지면 묻지 않는다
   */
  const offerRecs = async (destId, n0) => {
    const pl0 = planRef.current, c = cityById(destId);
    if (!c || !n0 || !can(roleRef.current, "edit") || !offersRecs({ selectionCount: pl0.selection.length, hasItinerary: !!pl0.itinerary })) return;
    let rows2 = []; try { rows2 = await loaderWithCache.tier2(destId); } catch {}
    await new Promise((r) => setTimeout(r, 0)); // 여행지를 넣은 계획으로 한 번 그린 뒤에 읽는다(그 여행지의 일수가 그때 정해진다)
    const pl = planRef.current, live = liveRef.current;
    if (noticeRef.current !== n0 || !pl.trip.cities.includes(destId)) return;
    const all = data.tier1.filter((p) => inDest(p, c)).concat(Array.isArray(rows2) ? rows2 : []);
    const dayN = live.recDays[destId] || live.nights[destId] || 1;
    const picked = new Set(pl.selection);
    const ids = recommendByTime(all, { tastes: live.prof.tastes, dayCapacity: live.prof.dayCapacity, days: dayN, balance: pl.trip.foreignBalance || "balance" }, { ...live.recPlan(destId), dwell: pl.dwell || {} }).map((r) => r.p.id).filter((id) => !picked.has(id));
    if (!ids.length) return;
    const name = destName(c);
    const run = () => {
      const before = planRef.current, fresh = ids.filter((id) => !before.selection.includes(id));
      if (!fresh.length || !before.trip.cities.includes(destId)) { clearNotice(); return; }
      setPlan((p) => addSelections(p, fresh));
      if (planRef.current !== before) notify(offerDoneText(name, fresh.length, !!planRef.current.itinerary), () => { setPlan(before); clearNotice(); });
    };
    notify(offerText(n0.text, ids.length), n0.undo, { label: "담기", aria: `${name} 추천 ${ids.length}곳 담기`, run });
  };
  /**
   * 여행지를 넣은 뒤 당일치기 사정을 알리거나 묻는다(문서 03 4.7절, D-131, D-161). n0: 방금 띄운 "N번째 여행지로 고름" 알림.
   * (가) 넣은 여행지가 자동으로 당일치기가 됐으면(가까이에 본거지 점수가 더 높은 묵는 여행지가 있다) 본거지와 편도를 알리고 "묵기로" 단추를 둔다(누르면 1박으로 정한다).
   * (나) 넣은 여행지가 본거지가 되어 이미 고른 여행지가 당일치기로 바뀌었으면 그 사실을 알린다.
   * (다) 자동으로 잡히지는 않았지만 편도 한도 안에 점수가 조금 더 높은 묵는 여행지가 있으면(점수 차가 작다) 그곳에 묵으면서 당일치기로 다녀올지 묻는다.
   *     "당일치기로"를 누르면 박 수를 0으로 정하고 여행 순서에서 본거지 바로 뒤로 옮긴다(state/plan.asDayTrip). 섬 여행지와 박 수를 이미 정한 곳은 묻지 않는다.
   * 돌려주는 값: 물었으면 true(그때는 추천 담기를 묻지 않는다), 알리기만 했으면 그 알림(추천 담기는 이 알림에 이어서 묻는다), 아무것도 하지 않았으면 false
   */
  const offerDayTrip = async (destId, n0) => {
    const c = cityById(destId);
    if (!c || !n0 || !can(roleRef.current, "edit")) return false;
    const inter0 = await loader.load("travel/intercity.json.gz").catch(() => null);
    if (!interOk(inter0)) return false;
    if (!interRef.current) interRef.current = inter0;
    await new Promise((r) => setTimeout(r, 0)); // 넣은 계획으로 한 번 그린 뒤의 값을 읽는다
    const pl0 = planRef.current;
    if (noticeRef.current !== n0 || !pl0.trip.cities.includes(destId)) return false;
    const live = liveRef.current, tp = live.plan === pl0 && live.scored && live.tripPlan ? live.tripPlan : tripPlanOf(pl0);
    const name = destName(c), nameOf = (id) => destName(cityById(id)), legText = (l) => `${modeKo(l.mode)} ${fmtMinutes(l.min)}`;
    if (tp.auto[destId] && tp.legs[destId]) {
      const run = () => {
        const before = planRef.current;
        if (!before.trip.cities.includes(destId)) { clearNotice(); return; }
        setPlan((p) => setLodging(p, destId, { nights: 1 }));
        if (planRef.current !== before) notify(stayDoneText(name, !!planRef.current.itinerary), () => { setPlan(before); clearNotice(); });
      };
      return notify(dayTripAutoText(n0.text, nameOf(tp.bases[destId]), legText(tp.legs[destId])), n0.undo, { label: "묵기로", aria: `${name}에서 묵기로 정하기`, run });
    }
    const moved = pl0.trip.cities.filter((id) => tp.auto[id] && tp.bases[id] === destId);
    if (moved.length) return notify(dayTripHubText(n0.text, name, moved.map(nameOf)), n0.undo);
    const set0 = pl0.lodging[destId]?.nights; if (set0 != null && set0 !== "") return false;
    const baseId = tp.why[destId] === "peer" ? tp.peer[destId] : null, l = baseId ? oneWayOf(interRef.current, isCarTrip(pl0.trip))(baseId, destId) : null;
    if (!l) return false;
    const hit = { base: baseId, mode: l.mode, min: Math.round(l.min), allow: l.allow || 0, total: Math.round(l.min) + (l.allow || 0) }, baseName = nameOf(baseId);
    const run = () => {
      const before = planRef.current;
      if (!before.trip.cities.includes(destId) || !before.trip.cities.includes(hit.base)) { clearNotice(); return; }
      setPlan((p) => asDayTrip(p, destId, hit.base));
      if (planRef.current !== before) notify(dayTripDoneText(name, baseName, !!planRef.current.itinerary), () => { setPlan(before); clearNotice(); });
    };
    notify(dayTripAskText(n0.text, baseName, legText(hit), hit.allow > 0 ? fmtMinutes(hit.total) : ""), n0.undo, { label: "당일치기로", aria: `${josa(name, ["을", "를"])} ${baseName}에서 다녀오는 당일치기로 정하기`, run });
    return true;
  };
  // 마지막으로 전체를 만든 결과의 요약(T-119, daymodel.genSummary). 만들기를 시작하면 비우고, 끝나면 채운다(그날만 다시 만들 때와 실패했을 때는 비어 있다)
  const genRef = useRef(null);
  /** 방금 만든 일정의 요약 글("고른 90곳 가운데 84곳을 날짜에 넣었습니다. 6곳은 들지 못했습니다."). 없으면 빈 글 */
  const genNote = () => (genRef.current ? genRef.current.text : "");
  /** 만든 뒤 요약 알림(처음 만들 때. 다시 만들 때는 "되돌리기" 알림에 genNote를 붙인다). 들지 못한 곳이 있으면 "보기"로 개요의 그 목록을 펼친다(opts.onShowOverflow) */
  const announceGen = () => {
    const g = genRef.current; if (!g) return;
    notify(g.text, null, g.over > 0 ? { label: "보기", aria: `날짜에 들지 못한 장소 ${g.over}곳 보기`, run: () => { clearNotice(); emit("onShowOverflow"); } } : null);
  };
  /**
   * 모든 여행지의 추천을 한 번에 담는다(T-119: 여행지마다 장소 모드를 열어 "추천 모두 담기"를 누르던 것을 한 번으로). 여행지마다 장소 모드의 "추천"과 같은 계산
   * (offerRecs와 같다: 1등급 + 도시 파일의 2등급, 하루 수용 × 그 여행지의 일수, 여행의 추천 기준)으로 아직 고르지 않은 곳을 모은다. 되돌리기 알림을 띄운다
   */
  const addAllRecs = async () => {
    if (!can(roleRef.current, "edit")) { deny(); return; }
    if (recBusy) return;
    setRecBusy(true);
    try {
      const rowsOf = {};
      for (const destId of planRef.current.trip.cities) { try { rowsOf[destId] = await loaderWithCache.tier2(destId); } catch { rowsOf[destId] = []; } }
      const before = planRef.current, live = liveRef.current, picked = new Set(before.selection), ids = []; let dests = 0;
      for (const destId of before.trip.cities) {
        const c = cityById(destId); if (!c) continue;
        const all = data.tier1.filter((p) => inDest(p, c)).concat(Array.isArray(rowsOf[destId]) ? rowsOf[destId] : []);
        const dayN = live.recDays[destId] || live.nights[destId] || 1;
        const fresh = recommendByTime(all, { tastes: live.prof.tastes, dayCapacity: live.prof.dayCapacity, days: dayN, balance: before.trip.foreignBalance || "balance" }, { ...live.recPlan(destId), dwell: before.dwell || {} }).map((r) => r.p.id).filter((id) => !picked.has(id));
        if (fresh.length) { dests += 1; for (const id of fresh) { picked.add(id); ids.push(id); } }
      }
      if (!ids.length) { setNotice("모든 여행지의 추천을 이미 담았습니다."); return; }
      setPlan((p) => addSelections(p, ids));
      notify(`여행지 ${dests}곳의 추천 ${ids.length}곳을 담았습니다.${before.itinerary ? " 일정을 다시 만들면 날짜에 들어갑니다." : ""}`, () => { setPlan(before); clearNotice(); });
    } finally { setRecBusy(false); }
  };
  /** 일정 생성. onlyDate를 주면 그날만 다시 만들고 다른 날의 순서는 그대로 둔다 */
  async function runGenerate(onlyDate = null) {
    if (!can(roleRef.current, "edit")) { deny(); return; }
    setGenBusy(true); genRef.current = null;
    try {
      if (!interRef.current) { try { interRef.current = await loader.load("travel/intercity.json.gz"); } catch {} } // 공항 이동과 순서 찾기가 쓰는 도시 간 자료
      // 도시 간 자료 없이 그린 값(당일치기와 본거지, 박 수 제안)으로 만들지 않게, 방금 읽었으면 그 자료로 한 번 그린 뒤 만든다(D-161)
      if (interOk(interRef.current) && !liveRef.current.scored) { setInter(interRef.current); await new Promise((r) => setTimeout(r, 0)); }
      // 전체를 만들 때 여행지 순서를 이동이 짧게 맞춘다(D-139. 순서를 직접 정한 여행과 날짜에 직접 놓은 장소가 있는 여행은 그대로). 바꾼 계획으로 한 번 그린 뒤(박 수 제안이 새 순서로 정해진다) 만든다
      let reordered = null;
      if (!onlyDate) { const a = orderAuto(planRef.current); if (a) { setPlan(a.plan); reordered = a.tidy ? null : a; await new Promise((r) => setTimeout(r, 0)); } } // tidy: 당일치기 여행지를 본거지 뒤로 옮기기만 했다(알리지 않는다, D-161)
      const plan0 = planRef.current; const days0 = (liveRef.current.buildDays || buildDays)(plan0);
      const legs = await withMoves(days0); // 이동일의 이동 블록(E4 4절 3항, D-096)
      const all = new Map(); const byCity = { __all: all };
      for (const cid of plan0.trip.cities) byCity[cid] = []; // 여행 순서대로 둔다: 날짜를 받지 못한 여행지의 고른 곳이 초과분에 이 순서로 남는다(E4 4절 8항, D-108)
      const destOf = makeDestOf(data.cities, plan0.trip.cities); // 장소의 지자체 → 여행지(섬 포함)
      // 식당·카페처럼 도시 파일에 있는 고른 곳: 아직 읽지 않았으면 먼저 읽는다(하루 순서 바꾸기·한 곳 고치기와 같다). 읽지 않고 만들면 그 곳이 일정에도 초과분에도 없었다(D-129)
      if (plan0.selection.some((id) => !getPlace(id))) for (const cid of plan0.trip.cities) { try { await loaderWithCache.tier2(cid); } catch {} }
      for (const id of plan0.selection) { const p = getPlace(id); if (!p) continue; all.set(id, p); (byCity[destOf(p) || p.city || days0[0]?.cityId] ||= []).push(p); }
      const travelFns = {}; for (const cid of new Set(days0.flatMap((d) => [d.cityId, d.intercityFrom]).filter(Boolean))) travelFns[cid] = await travelFor(cid, [...new Set((byCity[cid] || []).map((p) => p.city).filter(Boolean))]);
      const prev = plan0.itinerary;
      const assigned = { ...plan0.days };
      for (const [id, locked] of Object.entries(plan0.locks || {})) if (locked && prev) { const d = prev.days.find((dd) => dd.items.some((it) => it.id === id)); if (d) assigned[d.date] = [...(assigned[d.date] || []).filter((x) => x !== id), id]; }
      days0.forEach((d) => { if (prev && onlyDate && d.date !== onlyDate) { const pd = prev.days.find((x) => x.date === d.date); if (pd) { d.lockedOrder = pd.items.filter((it) => it.kind === "place").map((it) => it.id); assigned[d.date] = d.lockedOrder; } } });
      // 장소 점수(E4 4절 4·8항, D-089): 그 여행지의 1등급 후보를 기준으로 한 E2 인기 점수. 넘치는 날에서 뺄 순서와 다시 넣을 순서에 쓴다. 점수가 없는 곳(직접 추가한 장소, 2등급 장소)은 0
      const pops = {}; for (const cid of new Set(days0.map((d) => d.cityId))) { const c = data.cities.find((x) => x.id === cid); if (c) pops[cid] = popularity(data.tier1.filter((p) => inDest(p, c))); }
      const scoreOf = (p) => { const f = pops[destOf(p) || p.city]; return f ? f(p) : 0; };
      const basis = itineraryBasis(plan0.trip); // 이 일정을 만드는 데 쓴 여행 설정(D-160). 여기서 읽는 여행 설정을 늘리면 itineraryBasis에도 넣는다
      const r = generate({ days: days0, placesByCity: byCity, assigned, dwellOverrides: plan0.dwell || {}, fixed: plan0.fixed || {}, travelFor: (cid) => travelFns[cid], meals: plan0.trip.meals, dayStart: basis.dayStart, dayEnd: basis.dayEnd, scoreOf, lateStart: LATE_START_MAX, destOf });
      r.days.forEach((d) => { if (!legs[d.date]) return; const { back, ...ic } = legs[d.date]; d.intercity = ic; if (back) d.intercityBack = back; }); // 도시 사이 이동 카드(당일치기 날은 돌아오는 이동도, D-131)
      r.days.forEach((d) => { const d0 = days0.find((x) => x.date === d.date); if (d0 && d0.arrival) d.arrival = d0.arrival; if (d0 && d0.departure) d.departure = d0.departure; }); // 첫날의 입국 블록, 마지막 날의 출국 블록(D-140)
      // transport: 이 일정을 만들 때의 이동 방식(차 여행이면 "car", 아니면 없음). 뒤에 여행 정보의 이동 방식을 바꾸면 다시 만들라고 알린다(moveDrift, D-132)
      // basis: 이 일정을 만들 때의 입국·출국, 하루 시간, 식사. 뒤에 바꾸면 다시 만들라고 알린다(setupDrift, D-160)
      setPlan((pl) => ({ ...pl, itinerary: { ...r, generated: new Date().toISOString(), ...((onlyDate && prev ? prev.transport === "car" : isCarTrip(plan0.trip)) ? { transport: "car" } : {}), ...(onlyDate && prev ? (prev.basis ? { basis: prev.basis } : {}) : { basis }) } })); // 하루만 다시 만들면 전체의 표시는 그대로 둔다
      if (!onlyDate) { const g = genSummary(r); genRef.current = reordered ? { ...g, text: `${orderNoteText(reordered, (id) => destName(cityById(id)), fmtMinutes)} ${g.text}` } : g; }
      emit("onGenerated", { onlyDate }); // 1판: 일정표 탭으로 갔다
    } catch (e) {
      // 2판: 브라우저 알림창 대신 화면의 확인 시트(opts.onAlert)로 알린다. 없으면 알림 줄(T-078 8단계: 브라우저 창을 쓰지 않는다)
      const msg = "일정 생성 실패: " + (e.message || e);
      if (typeof (optsRef.current && optsRef.current.onAlert) === "function") optsRef.current.onAlert(msg); else setNotice(msg);
    } finally { setGenBusy(false); }
  }
  /**
   * 하루 안 순서 바꾸기(2판 추가, T-078 9단계: 블록 메뉴의 "앞으로/뒤로"와 타임라인 안 끌어 놓기. 문서 03 2판 4.3, 문서 04 2판 10절). 메인 수립자(와 연결 전 기기)만.
   * order: 그날 일정 장소의 새 차례. 1판 S4의 위로·아래로(moveInDay)처럼 그날 직접 배치한 장소(plan.days)의 차례를 새 차례에 맞추고(ordermodel.reorderPinned),
   * 그날 일정만 새 차례로 다시 계산한다: 그날 하루를 E4 generate에 넘기며 차례를 고정한다(1판 runGenerate의 "이 날 재생성"이 다른 날에 쓰는 lockedOrder와 같다).
   * 그래서 시각·이동·식사 칸이 새 차례로 바뀌고, 다른 날과 날짜에 들지 못한 장소는 그대로다. 새 차례로 시간이 모자라 빠진 장소는 날짜에 들지 못한 장소로 간다(ordermodel.mergeDay).
   * 1판과 다른 점: 1판의 위로·아래로는 배치 목록의 차례만 바꿨고, 일정 생성은 경로 순서를 다시 정해(E4 orderRoute) 그 차례를 쓰지 않았다(일정표 순서는 바뀌지 않았다).
   * 전체 다시 만들기·다른 날로 옮기기·빼기는 지금처럼 모든 날의 경로 순서를 다시 정하므로 바꾼 차례가 다시 정해진다(그날만 다시 만들 때 다른 날의 차례는 남는다)
   */
  async function reorderDay(date, order) {
    if (!can(roleRef.current, "edit")) { deny(); return; }
    const plan0 = planRef.current, it0 = plan0.itinerary;
    const d0 = buildDays(plan0).find((d) => d.date === date);
    if (!it0 || !d0 || !Array.isArray(order) || !order.length) return;
    setGenBusy(true);
    try {
      await withMoves([d0]); // 이동일이면 이동 블록 뒤에 시작한다(E4 4절 3항, D-096)
      let places = order.map(getPlace);
      if (places.some((p) => !p)) { try { await loaderWithCache.tier2(d0.cityId); } catch {} places = order.map(getPlace); } // 식당·카페처럼 도시 파일에 있는 장소
      if (places.some((p) => !p)) throw new Error("장소 정보를 읽지 못했습니다");
      const all = new Map(places.map((p) => [p.id, p]));
      const tf = await travelFor(d0.cityId, [...new Set(places.map((p) => p.city).filter(Boolean))]);
      const ids = places.map((p) => p.id);
      // 떠나기 전 구간(D-165): 떠나는 곳의 장소가 그 날에 있으면 그 여행지의 이동 값을 함께 넘긴다
      const destOf = makeDestOf(data.cities, plan0.trip.cities), fromId = d0.intercityFrom || null, lead = fromId ? places.filter((p) => (destOf(p) || p.city) === fromId) : [];
      const tfFrom = lead.length ? await travelFor(fromId, [...new Set(lead.map((p) => p.city).filter(Boolean))]) : null;
      const r = generate({ days: [{ ...d0, lockedOrder: ids }], placesByCity: { __all: all, [d0.cityId]: places }, assigned: { [date]: ids }, dwellOverrides: plan0.dwell || {}, fixed: plan0.fixed || {}, travelFor: (cid) => (tfFrom && cid === fromId ? tfFrom : tf), meals: plan0.trip.meals, dayStart: plan0.trip.dayStart || "09:00", dayEnd: plan0.trip.dayEnd || "22:00", lateStart: LATE_START_MAX, destOf });
      const day = r.days[0];
      setPlan((pl) => ({ ...pl, days: reorderPinned(pl.days || {}, date, ids), itinerary: mergeDay(pl.itinerary, date, { ...day, overflow: [...(day.overflow || []), ...r.overflow.map((o) => o.id)].filter((x, i, a) => a.indexOf(x) === i) }) }));
    } catch (e) {
      const msg = "순서를 바꾸지 못했습니다: " + (e.message || e);
      if (typeof (optsRef.current && optsRef.current.onAlert) === "function") optsRef.current.onAlert(msg); else setNotice(msg);
    } finally { setGenBusy(false); }
  }
  /**
   * 수정 뒤 걸린 날만 다시 계산한다(T-097, D-094. E4 4절 9항 "수정 뒤 다시 계산의 세부 규칙"). 메인 수립자(와 연결 전 기기)만.
   * edit: {kind: "remove", id} | {kind: "move", id, date} | {kind: "dwell", id, minutes} | {kind: "fixed", id, at(빈 값이면 지운다)}
   *   | {kind: "leg", date, which: "go"|"back", at: "HH:MM"(빈 값이면 지운다)}: 그 날 이동 블록의 떠나는 시각(D-165). 그 날의 구간(떠나는 곳, 가는 곳)과 함께 계획에 두고 그 날만 다시 계산한다
   * 계획 값(고른 장소, 날짜 지정, 머무는 시간, 예약 시각)과 일정을 한 번에 바꾼다. 일정은 E4 regenerateEdit가 걸린 날만 다시 계산하고 다른 날은 지난 일정 그대로 둔다
   * (빼기·머무는 시간·예약 시각은 그 장소가 있던 날, 옮기기는 보내는 날과 받는 날). 일정을 만든 시각(generated)은 바꾸지 않고 화면도 옮기지 않는다.
   * 일정이 아직 없거나 일정의 날짜별 여행지가 지금과 다르면(기간·박 수·순서를 바꾼 뒤) 걸린 날만 계산할 수 없으므로 전처럼 값을 바꾸고 전체를 다시 만든다(runGenerate).
   * 돌려주는 값: regenerateEdit의 {changed, entered, moved, lost, landed}. 전체를 다시 만들었거나 실패하면 null(실패하면 계획을 바꾸지 않는다)
   */
  async function applyEdit(edit) {
    if (!can(roleRef.current, "edit")) { deny(); return null; }
    const x = edit.id;
    const legPair = (pl) => { const d = buildDays(pl).find((v) => v.date === edit.date); if (!d || !d.intercityFrom) return null; const home = d.base || d.onward || null; return edit.which === "back" ? (home ? { from: d.cityId, to: home } : null) : { from: d.intercityFrom, to: d.cityId }; };
    const setLeg = (pl) => { const pr = legPair(pl); return pr ? setLegAt(pl, edit.date, edit.which, edit.at ? { at: edit.at, ...pr } : null) : pl; };
    const change = (pl) => (edit.kind === "leg" ? setLeg(pl) : edit.kind === "remove" ? (pl.selection.includes(x) ? planToggle(pl, x) : pl)
      : edit.kind === "move" ? assignDay(pl, x, edit.date)
      : edit.kind === "dwell" ? { ...pl, dwell: { ...(pl.dwell || {}), [x]: edit.minutes } }
      : edit.kind === "fixed" ? { ...pl, fixed: { ...(pl.fixed || {}), [x]: edit.at || null } } : pl);
    const before = planRef.current, prev = before.itinerary;
    if (!prev || itineraryDaysDrift(prev, buildDays(change(before)))) { setPlan(change); await runGenerate(); return null; }
    setGenBusy(true);
    try {
      const plan1 = change(before), days0 = buildDays(plan1);
      await withMoves(days0, plan1); // 이동일의 이동 블록(E4 4절 3항, D-096)과 정한 떠나는 시각(D-165)
      const idsOf = (d) => ((d && d.items) || []).filter((it) => it.kind === "place").map((it) => it.id);
      const src = prev.days.find((d) => idsOf(d).includes(x));
      const dates = [...new Set([src && src.date, edit.kind === "move" || edit.kind === "leg" ? edit.date : null].filter(Boolean))]; // 걸린 날
      const cities = [...new Set(dates.flatMap((dt) => { const d = days0.find((v) => v.date === dt) || {}; return [d.cityId, d.intercityFrom]; }).filter(Boolean))]; // 걸린 날의 여행지와 떠나는 곳(D-165)
      const need = () => [...(x ? [x] : []), ...dates.flatMap((dt) => idsOf(prev.days.find((d) => d.date === dt))), ...(prev.overflow || []).map((o) => o.id)];
      if (need().some((id) => !getPlace(id))) for (const cid of cities) { try { await loaderWithCache.tier2(cid); } catch {} } // 식당·카페처럼 도시 파일에 있는 장소
      const destOf = makeDestOf(data.cities, plan1.trip.cities); // 장소의 지자체 → 여행지(섬 포함)
      const travelFns = {};
      for (const cid of cities) travelFns[cid] = await travelFor(cid, [...new Set(plan1.selection.map(getPlace).filter((p) => p && (destOf(p) || p.city) === cid).map((p) => p.city).filter(Boolean))]);
      // 잠근 장소는 있던 날에 둔다(runGenerate와 같다). 옮기는 곳 자신은 옮긴 날을 따른다
      const assigned = { ...plan1.days };
      for (const [id, locked] of Object.entries(plan1.locks || {})) if (locked && !(edit.kind === "move" && id === x)) { const d = prev.days.find((dd) => dd.items.some((it) => it.id === id)); if (d) assigned[d.date] = [...(assigned[d.date] || []).filter((v) => v !== id), id]; }
      // 장소 점수(runGenerate와 같다): 모든 여행지의 점수를 준다. 초과분 목록의 순서(도시 안에서 점수가 높은 순)에 다른 도시의 곳도 들어가기 때문이다
      const pops = {}; for (const cid of new Set(days0.map((d) => d.cityId))) { const c = data.cities.find((v) => v.id === cid); if (c) pops[cid] = popularity(data.tier1.filter((p) => inDest(p, c))); }
      const scoreOf = (p) => { const f = pops[destOf(p) || p.city]; return f ? f(p) : 0; };
      const r = regenerateEdit(edit, { prev, days: days0, selection: plan1.selection, assigned, getPlace, destOf, dwellOverrides: plan1.dwell || {}, fixed: plan1.fixed || {}, travelFor: (cid) => travelFns[cid], meals: plan1.trip.meals, dayStart: plan1.trip.dayStart || "09:00", dayEnd: plan1.trip.dayEnd || "22:00", scoreOf, lateStart: LATE_START_MAX });
      setPlan((pl) => ({ ...change(pl), itinerary: r.itinerary }));
      return { changed: r.changed, entered: r.entered, moved: r.moved, lost: r.lost, landed: r.landed };
    } catch (e) {
      const msg = "일정을 고치지 못했습니다: " + (e.message || e);
      if (typeof (optsRef.current && optsRef.current.onAlert) === "function") optsRef.current.onAlert(msg); else setNotice(msg);
      return null;
    } finally { setGenBusy(false); }
  }
  /** 예상 비용(E6). 1판은 비용 패널을 열 때 계산했다. 일정이 없으면 null */
  const estimate = () => (planRef.current.itinerary ? estimateCost({ itinerary: planRef.current.itinerary, getPlace, cityOf: cityById, trip: planRef.current.trip, lodging: planRef.current.lodging, faresByCity: Object.fromEntries([...travelCache.entries()].map(([k, v]) => [k, v.tidx?.fares || []])) }) : null);

  // --- 1판 app.js에서 복사(T-078): E7 여행 저장소 연결, 읽기·쓰기, 역할, 제안(E7 설계 4절) ---
  const repoOf = () => { const r = parseRepo(cfgRef.current.repo); if (!r) throw new Error("저장소 주소를 확인하세요."); return r; };
  const readMeta = () => { try { return JSON.parse(localStorage.getItem(SYNCMETA_KEY) || "null"); } catch { return null; } };
  /** 토큰의 GitHub 계정(호출 1회, 토큰이 같으면 다시 묻지 않는다). 확인하지 못하면 null */
  const whoAmI = async () => {
    const token = cfgRef.current.token; if (!token) return null;
    if (accountCache.current.token === token) return accountCache.current.login;
    try { const login = (await gh.user(token)).data.login; accountCache.current = { token, login }; return login; } catch { return null; }
  };
  const onCheck = async () => { const { owner, repo } = repoOf(); const r = await gh.repo(owner, repo, cfgRef.current.token || undefined); setSyncState((s) => ({ ...s, rate: r.rate })); return `연결됨: ${owner}/${repo} (기본 브랜치 ${r.data.default_branch}, ${r.data.private ? "비공개" : "공개"})`; };
  const onInit = async () => {
    const { owner, repo } = repoOf(); const c = cfgRef.current;
    const account = await whoAmI();
    if (!account) throw new Error("토큰으로 GitHub 계정을 확인하지 못했습니다. 토큰을 확인하세요.");
    const r = await syncer.init({ owner, repo, token: c.token, passphrase: c.key, account });
    const body = { ...r.body, plan: planRef.current, applied: [] };
    const s = await syncer.save({ owner, repo, token: c.token, key: r.key, body, baseCommit: r.commit, fileSha: r.sha, message: "저장: 초기 계획" });
    propCache.current = null; setProposals({ list: [], loaded: true, unreadable: 0 });
    setSyncState({ connected: true, dirty: false, key: r.key, meta: r.meta, commit: s.commit, sha: s.sha, date: new Date().toISOString(), account, roles: body.roles, applied: [], stale: false });
    return "초기화와 첫 저장 완료";
  };
  /** 제안 목록 새로 읽기(메인·서브). 디렉터리 1회 + 바뀐 파일만큼 호출한다 */
  const refreshProposals = async (st = syncRef.current, r0 = roleRef.current) => {
    if (!st.connected || !can(r0, "viewProposals")) { setProposals({ list: [], loaded: false, unreadable: 0 }); return "제안은 메인·서브 수립자만 볼 수 있습니다."; }
    const { owner, repo } = repoOf();
    const r = await syncer.listProposals({ owner, repo, token: cfgRef.current.token, key: st.key, known: propCache.current });
    propCache.current = r.cache; setProposals({ list: r.proposals, loaded: true, unreadable: r.unreadable });
    return `제안 ${r.proposals.length}건`;
  };
  /** 읽기(4절 3항). keepDraft: 저장 안 된 내 변경이 기기에 있으면 본문을 덮어쓰지 않고 기준 버전만 맞춘다 */
  const onLoad = async ({ keepDraft = null } = {}) => {
    const { owner, repo } = repoOf(); const c = cfgRef.current; const s0 = syncRef.current;
    const args = { owner, repo, token: c.token || undefined, passphrase: c.key, cachedKey: s0.key, cachedMeta: s0.meta || readMeta()?.meta };
    let r;
    try { r = await syncer.load(args); }
    catch (e) { if (!args.cachedMeta || !/복호화 실패/.test(e.message || "")) throw e; r = await syncer.load({ ...args, cachedKey: undefined, cachedMeta: undefined }); } // 저장소를 다시 초기화했으면 meta가 바뀐다
    const account = await whoAmI();
    const roles = r.body.roles || { main: null, sub: [] };
    const next = { connected: true, dirty: false, key: r.key, meta: r.meta, commit: r.commit, sha: r.sha, date: r.date, etag: r.etag, account, roles, applied: r.body.applied || [], stale: false };
    const nextRole = resolveRole({ connected: true, hasToken: !!c.token, account, roles });
    if (keepDraft && can(nextRole, "edit")) { next.dirty = true; if (keepDraft.commit !== r.commit) { next.commit = keepDraft.commit; next.stale = true; } }
    else if (r.body.plan) { planRef.current = r.body.plan; setPlanState(r.body.plan); savePlan(localStorage, r.body.plan); }
    setSyncState(next);
    propCache.current = null;
    if (can(nextRole, "viewProposals")) refreshProposals(next, nextRole).catch(() => {});
    else setProposals({ list: [], loaded: false, unreadable: 0 });
    return `불러옴: ${r.commit.slice(0, 7)} · ${ROLE_LABEL[nextRole]}${c.token && !account ? " (토큰으로 계정을 확인하지 못했습니다)" : ""}${next.dirty ? " · 저장 안 된 내 변경 유지" : ""}`;
  };
  /** 쓰기(4절 4~5항, 메인만). opts.plan을 주면 저장에 성공한 뒤에만 기기의 계획을 바꾼다(승인 반영) */
  const doSave = async (force = false, o = {}) => {
    if (!can(roleRef.current, "save")) throw new Error("저장은 메인 수립자만 할 수 있습니다.");
    const { owner, repo } = repoOf(); const c = cfgRef.current; const s0 = syncRef.current;
    const roles = o.roles || { main: s0.roles?.main || s0.account || null, sub: s0.roles?.sub || [] };
    const applied = o.applied || s0.applied || [];
    const body = { roles, plan: o.plan || planRef.current, applied };
    const r = await syncer.save({ owner, repo, token: c.token, key: s0.key, body, baseCommit: force ? null : s0.commit, fileSha: force ? (await gh.getFile(owner, repo, "trip.json.enc", { token: c.token })).sha : s0.sha, message: o.message || "저장" });
    if (r.conflict) { setConflict({ latest: r.latest, date: r.date }); throw new Error("다른 기기에서 먼저 저장했습니다. 처리 방법을 고르세요."); }
    if (o.plan) { planRef.current = o.plan; setPlanState(o.plan); savePlan(localStorage, o.plan); }
    setSyncState((s) => ({ ...s, dirty: false, commit: r.commit, sha: r.sha, date: new Date().toISOString(), stale: false, roles, applied }));
    return `저장됨: ${r.commit.slice(0, 7)}`;
  };
  const onSave = () => doSave(false);
  const onDisconnect = () => { setSyncState({ connected: false, dirty: false }); setProposals({ list: [], loaded: false, unreadable: 0 }); propCache.current = null; try { localStorage.removeItem(SYNCMETA_KEY); } catch {} };
  /** 서브 계정 목록 바꾸기(메인). 본문에 암호화되어 저장된다 */
  const onSetSubs = async (logins) => { const s0 = syncRef.current; const main = s0.roles?.main || s0.account; return doSave(false, { roles: { main, sub: cleanSubs(main, logins) }, message: "저장: 역할 변경" }); };
  /** 제안 보내기(서브). 본문 파일은 건드리지 않는다 */
  const submitProposal = async (draft, memo) => {
    if (!can(roleRef.current, "propose")) throw new Error("제안은 서브 수립자만 보낼 수 있습니다.");
    const { owner, repo } = repoOf(); const s0 = syncRef.current;
    const proposal = makeProposal({ author: s0.account, kind: draft.kind, target: draft.target, value: draft.value, memo, base: s0.commit, now: new Date().toISOString() });
    await syncer.createProposal({ owner, repo, token: cfgRef.current.token, key: s0.key, proposal });
    setProposalDraft(null); setNotice("제안을 보냈습니다. 메인 수립자가 승인하면 계획에 반영됩니다.");
    refreshProposals().catch(() => {});
  };
  /** 승인·거절(메인). 승인은 본문에 반영한 커밋 → 제안 상태 커밋 순서다. 이미 반영된 제안은 상태만 바꾼다 */
  const onDecide = async (p, status, note = "") => {
    if (!can(roleRef.current, "decide")) throw new Error("승인·거절은 메인 수립자만 할 수 있습니다.");
    const { owner, repo } = repoOf(); const s0 = syncRef.current;
    if (status === "approved" && !(s0.applied || []).includes(p.id)) {
      const r = applyProposal(planRef.current, p);
      if (!r.ok) throw new Error(`계획에 반영할 수 없습니다: ${r.reason}`);
      await doSave(false, { plan: r.plan, applied: [...(s0.applied || []), p.id], message: `승인 반영: ${p.id}` });
    }
    const d = await syncer.decide({ owner, repo, token: cfgRef.current.token, key: s0.key, proposal: p, status, by: s0.account, note });
    await refreshProposals().catch(() => {});
    if (d.conflict) throw new Error("다른 기기에서 이미 처리한 제안입니다. 목록을 새로 읽었습니다.");
    return status === "approved" ? "승인해 계획에 반영했습니다. 일정은 다시 만들면 바뀝니다." : "거절했습니다.";
  };
  /** 제안 글(사람이 읽는 한 줄) */
  const describe = (d) => describeProposal({ ...d, memo: d.memo || "" }, (id) => { const pl = getPlace(id); return pl ? placeName(pl) : null; }, dayOfPlace);
  const onRestoreMine = () => { try { const mine = JSON.parse(localStorage.getItem(MINE_KEY) || "null"); if (!mine) return; setPlan(mine); if (can(roleRef.current, "edit")) { localStorage.removeItem(MINE_KEY); setHasMine(false); setNotice("보존한 내 변경을 다시 적용했습니다. 저장하면 저장소에 반영됩니다."); } } catch {} };
  const onDropMine = () => { try { localStorage.removeItem(MINE_KEY); } catch {} setHasMine(false); };
  // 저장 충돌의 두 선택지(1판 app.js의 충돌 창 단추에서 복사)
  /** 최신 불러오기: 내 변경은 기기에 보존해 두고 저장소의 최신 계획을 읽는다 */
  const conflictLoadLatest = async () => { const mine = planRef.current; try { await onLoad(); localStorage.setItem(MINE_KEY, JSON.stringify(mine)); setHasMine(true); setNotice("최신 계획을 불러왔습니다. 내 변경은 메뉴의 여행 저장소에서 다시 적용할 수 있습니다."); } catch {} setConflict(null); };
  /** 덮어쓰기: 확인을 거쳐 내 변경으로 저장소를 덮는다. 2판(T-078 8단계): 브라우저 확인 창 대신 확인 시트. 그만두면 충돌 창이 남는다(1판과 같다) */
  const conflictOverwrite = async () => {
    const ok = await askUser({ title: "덮어쓰기", text: "정말 내 변경으로 덮어쓸까요? 상대의 변경이 사라집니다.", ok: "덮어쓰기", cancel: "그만두기", warn: true });
    if (!ok) return;
    try { await doSave(true); } catch {}
    setConflict(null);
  };
  const conflictDismiss = () => setConflict(null);

  // 마지막으로 읽은 버전과 저장 안 된 변경 여부를 기기에 적어 둔다(다음에 열 때 내 변경을 덮어쓰지 않기 위해)
  useEffect(() => { if (!sync.connected) return; try { localStorage.setItem(SYNCMETA_KEY, JSON.stringify({ commit: sync.commit, dirty: !!sync.dirty, meta: sync.meta })); } catch {} }, [sync.connected, sync.commit, sync.dirty]);
  // 앱을 열 때(4절 3항, R-21): 공유 링크의 ?repo=를 읽고, 저장소와 Key가 있으면 최신 계획을 읽는다
  useEffect(() => {
    let c = cfgRef.current;
    try {
      const q = new URLSearchParams(location.search).get("repo");
      if (q && parseRepo(q) && q !== c.repo) { c = { repo: q }; setCfg(c); try { localStorage.removeItem(SYNCMETA_KEY); } catch {} } // 다른 여행의 Key·토큰은 쓰지 않는다
    } catch {}
    if (!parseRepo(c.repo)) return;
    if (!c.key || validateKey(c.key)) { emit("onNeedKey"); setNotice("공유받은 여행입니다. 메뉴의 여행 저장소에서 Key를 입력하고 불러오기를 누르세요."); return; } // 1판: 설정 탭으로 갔다. 2판: 메뉴의 여행 저장소 묶음
    const m = readMeta();
    onLoad({ keepDraft: m && m.dirty ? m : null }).then((msg) => setNotice(msg)).catch((e) => setNotice(`여행 저장소를 읽지 못했습니다: ${e.message || e}`));
  }, []);
  // 자동 저장(유휴 2분, 메인)과 화면 복귀 시 최신 확인
  useEffect(() => {
    if (!sync.connected || !sync.dirty || role !== "main") return;
    const t = setTimeout(() => { doSave(false).catch(() => {}); }, AUTOSAVE_MS);
    return () => clearTimeout(t);
  }, [sync.dirty, sync.connected, plan, role]);
  useEffect(() => {
    const onVis = async () => {
      if (document.visibilityState !== "visible" || !syncRef.current.connected) return;
      try {
        const { owner, repo } = repoOf(); const l = await gh.latestCommit(owner, repo, "trip.json.enc", cfgRef.current.token || undefined);
        if (l.sha && l.sha !== syncRef.current.commit) { if (syncRef.current.dirty) setSyncState((s) => ({ ...s, stale: true })); else await onLoad(); } // 내 변경이 없으면 바로 최신으로 바꾼다
        else if (can(roleRef.current, "viewProposals")) await refreshProposals();
      } catch {}
    };
    document.addEventListener("visibilitychange", onVis); return () => document.removeEventListener("visibilitychange", onVis);
  }, [cfg.repo, cfg.token]);
  useEffect(() => { if (!notice) return; const t = setTimeout(() => { if (noticeRef.current && noticeRef.current.id === notice.id) putNotice(null); }, notice.action ? NOTICE_ASK_MS : notice.undo ? NOTICE_UNDO_MS : NOTICE_MS); return () => clearTimeout(t); }, [notice]);
  const pendingCount = proposals.list.filter((x) => x.status === "pending").length;
  const drift = itineraryDrift(plan);
  // 2판 추가(T-078 6단계, 문서 03 4.1): 일정을 만든 뒤 박 수·여행지 순서·기간이 바뀌어 날짜별 여행지가 달라졌는가. 1판 itineraryDrift는 고른 장소만 본다(1판 함수는 고치지 않는다)
  // 도시 간 자료를 읽는 중에는 견주지 않는다(D-161): 자동으로 잡는 당일치기가 아직 정해지지 않아, 읽기 전의 날짜 배분은 만든 일정과 다를 수 있다
  const dayDrift = !layoutPending && itineraryDaysDrift(plan.itinerary, days);
  // 2판 추가(T-078 10단계, D-078 E11): 일정을 만든 뒤 숙박 구역(그 도시 날들의 출발점 origin)만 바뀌었는가
  const zoneDrift = itineraryZoneDrift(plan.itinerary, days);
  const moveDrift = !!plan.itinerary && (plan.itinerary.transport === "car") !== car; // 일정을 만든 뒤 이동 방식이 바뀌었다(D-132)
  const setupDrift = itinerarySetupDrift(plan.itinerary, plan.trip, days); // 일정을 만든 뒤 입국·출국의 공항·시각, 하루 시작·마감 시각, 식사가 바뀌었다(D-160)

  return {
    // 상태
    plan, cfg, sync, role, canEdit, conflict, proposals, proposalDraft, notice, hasMine, genBusy, pendingCount, drift, dayDrift, zoneDrift, moveDrift, setupDrift,
    // 계산값
    prof, activeMin, tripOrder, totalDays, tripDests, dayPlan, edgeMust: edge.edgeMust, edgeApplied, edgeCtxOf, edgeRoughOf, nights, nightsOf, days, recDays, recCount, recLimit, recPlan, withCity, dViews, tripAlts, pickedBy, interLeg, dayTrips, stayOrder,
    tripPlan, plainDays, fixedDays, tripCount, passCount, passTrips, edgeMin: edge.edgeMin, knownBy, // 숙박 화면의 까닭 글(D-161. staymodel.stayReasons): 당일치기 판단, 알려진 곳 수로만 나눈 일수, 정한 일수, 본거지별 당일치기 수, 가장자리 최소 일수
    getPlace, cityById, placeAltsOf, picksOf, cityPlacesOf, pvTopOf, loader: loaderWithCache, buildDays, estimate, describe, dayOfPlace, dates: dateList(plan.trip),
    getPlan: () => planRef.current, // 2판 추가(T-078 3단계): 기다리는 동작이 끝난 뒤 다시 그리기 전의 최신 계획을 읽는다(알림 글)
    // 2판 추가(T-078 4단계): 장소 설명 펼침이 쓰는 기준 데이터(범주 이름, E5 색인)와 제안 대상(1판 app.js의 placeTarget, 메모 제안)
    categories: data.categories, e5Index: data.e5Index, placeTarget,
    famous, areas: data.areas || null, tripCands, // 여행지 찾기(D-130): 유명한 장소 목록과 지역 이름 표
    // 계획 편집
    setPlan, setTrip, toggleSelect, assignPlace, assignPlaces, setDwell, addMany, removeDest, clearPicks, autoAssign, moveDest, applyAlt, addDest, offerRecs, offerDayTrip,
    moveInDay: moveInDayAt, setLodging: setLodgingOf, addCustom, setFixed, toggleLock, setReservation, importPlan, moveToDay, withUndo, withUndoAsync,
    // 일정 생성
    runGenerate, genNote, announceGen, addAllRecs, recBusy, reorderDay, applyEdit, // reorderDay: 2판 추가(T-078 9단계), applyEdit: 수정 뒤 걸린 날만 다시 계산(T-097)
    // 설정·저장소·역할·제안
    setCfg, onCheck, onInit, onLoad, onSave, doSave, onDisconnect, onSetSubs, refreshProposals, propose, setProposalDraft, submitProposal, onDecide, onRestoreMine, onDropMine,
    conflictLoadLatest, conflictOverwrite, conflictDismiss,
    // 알림
    notify, setNotice, clearNotice, deny,
  };
}
