// 2판 장소 설명(펼침) 구성 요소(T-078 4단계). docs/03-screen-flow.md 2판 "장소 설명(펼침)", docs/04-design-rules.md 2판 5절 "펼친 설명"·9절 출처 표기·10절 듣기 단추, 기준 시안 B1(#s4).
// 1판에서 복사(T-078): screens/s6_detail.js의 내용과 동작 — 명칭 병기, 생성 설명(요약·상세)과 듣기, 원문 대체(Wikivoyage 앞 두 문장, Wikidata 설명),
// 영업시간·가격(원문, 참고), 예약 제안과 확정, 검증 여부·설명 신뢰도, 출처 표기(같은 문구와 링크), 구글맵 링크 2개, 대안 장소, 메모와 메모 제안.
// 2판에서 바뀐 것: 겹침 시트가 아니라 블록·줄·핀 바로 아래 그 자리에서 펼친다(Fold). 상세는 첫 단락 + "더 보기". 데이터 통계(대표성, 대안 점수, 좌표 출처)와
// 엔진 규칙 문구는 보이지 않는다. 선택·선택 해제는 일정 모드에서는 블록 메뉴의 "일정에서 빼기"가, 장소 모드에서는 줄의 +/✓가 맡는다(children 자리로 붙일 수 있다).
// 일정 모드의 블록 아래(plan.js)에서 쓰고, 장소 모드의 줄과 지도 핀(5단계), 넓은 화면의 오른쪽 열(9단계)에서도 같은 구성 요소를 쓴다.
import { html, useEffect, useMemo, useState } from "../lib.js";
import { Icon } from "./icons.js";
import { Tag, sparkle } from "./components.js";
import { md5 } from "../util/hash.js";
import { makeSpeaker } from "../util/speech.js";
import { hasPlaceKoShard, norecNote, partNote, partsView, withView } from "../data/places.js";
import { reservationHint } from "../engines/e2.js";
import { nameView, categoryView, verifyView, topChecks, hoursView, hoursDate, priceView, reserveView, RESERVE_CHOICES, descView, charmView, speechParts, fallbackView, genNoteView, baseSourceView, licenseLinks, mapLinks, cityQueryName, altRows, unfoldNames, photoView } from "./placemodel.js";

/** 파이프라인과 같은 샤드 키: md5(id)의 앞 두 자리(1판 s6_detail.js md5Prefix와 같다) */
const shardOf = (id) => md5(String(id)).slice(0, 2);

/**
 * 장소 하나의 설명 데이터(1판 S6에서 복사): 한국어 생성 설명(E5 샤드, 색인에 그 샤드가 있을 때만 읽는다)과 Wikivoyage 원문(원문 샤드).
 * ko: undefined 읽는 중, null 없음. src: null 읽는 중, {none} 원문 없음, {en, es}
 */
function usePlaceText(t, p) {
  const id = p ? p.id : null;
  const [ko, setKo] = useState(undefined);
  const [src, setSrc] = useState(null);
  useEffect(() => {
    let alive = true; setKo(undefined); setSrc(null);
    if (!p) return () => { alive = false; };
    const shard = shardOf(p.id);
    (async () => {
      if (!hasPlaceKoShard(t.e5Index, shard)) { if (alive) setKo(null); return; }
      const data = await t.loader.e5PlaceShard(shard);
      if (alive) setKo(data[p.id] || null);
    })().catch(() => alive && setKo(null));
    (async () => {
      const wv = (p.desc || []).filter((d) => d.src === "wikivoyage");
      if (!wv.length) { if (alive) setSrc({ none: true }); return; }
      const data = await t.loader.sourceShard(shard);
      const key = (d) => `${p.id}|${d.lang}|${d.page}|${d.idx}`;
      const en = wv.find((d) => d.lang === "en" && data[key(d)]);
      const es = wv.find((d) => d.lang === "es" && data[key(d)]);
      if (alive) setSrc(en || es ? { en: en ? { text: data[key(en)], page: en.page } : null, es: es ? { text: data[key(es)], page: es.page } : null } : { none: true });
    })().catch(() => alive && setSrc({ none: true }));
    return () => { alive = false; };
  }, [id]);
  return { ko, src };
}

/**
 * 장소의 대표 사진(D-138): 사진 표의 조각(설명 조각과 같은 키)에서 그 장소의 값 [파일 이름, 저작자, 라이선스]을 읽는다. undefined 읽는 중, null 없음.
 * 조각을 읽지 못하면 없는 것으로 다룬다(글만 보인다)
 */
function usePlacePhoto(t, p) {
  const id = p ? p.id : null;
  const [file, setFile] = useState(undefined);
  useEffect(() => {
    let alive = true; setFile(undefined);
    if (!p || !t.loader || !t.loader.imageShard) { setFile(null); return () => { alive = false; }; }
    t.loader.imageShard(shardOf(p.id)).then((data) => alive && setFile((data && data[p.id]) || null)).catch(() => alive && setFile(null));
    return () => { alive = false; };
  }, [id]);
  return file;
}

/**
 * 대표 사진(D-138, 문서 04 5절 "펼친 설명"): 사진 한 장과 출처 줄. Wikimedia Commons에서 불러오고 리퍼러는 보내지 않는다.
 * 불러오지 못하면(인터넷 없음, 지워진 사진) 칸을 보이지 않는다. 출처 줄은 저작자와 라이선스를 적고 파일 설명 페이지로 잇는다(값을 받지 못한 사진은 링크만)
 */
function PlacePhoto({ view }) {
  const [state, setState] = useState("wait"); // wait 읽는 중, ok 보임, fail 불러오지 못함
  useEffect(() => { setState("wait"); }, [view.src]);
  if (state === "fail") return null;
  return html`<figure class=${"u2-pb-photo" + (state === "ok" ? " is-ok" : "")}>
    <div class="u2-pb-photo-box"><img src=${view.src} alt=${view.alt} loading="lazy" decoding="async" referrerpolicy="no-referrer" onLoad=${() => setState("ok")} onError=${() => setState("fail")} /></div>
    <figcaption class="u2-pb-src u2-pb-photo-cap">사진: ${view.credit && html`${view.credit} · `}<a href=${view.page} target="_blank" rel="noopener noreferrer" aria-label="Wikimedia Commons의 사진 설명 페이지(저작자·라이선스, 새 창)">${view.credit ? "Wikimedia Commons" : "Wikimedia Commons · 저작자·라이선스 보기"}</a></figcaption>
  </figure>`;
}

/**
 * 매력과 평(E5 4절 16항, D-154, 문서 04 5절): 매력 한 줄, 매력, 다녀온 사람들의 평, 팁, 읽은 글의 링크. 장소와 여행지 설명의 맨 위에 둔다.
 * 링크는 누를 때만 연다. 글의 문장은 옮기지 않고 요약했음을 출처 줄에 적는다
 */
export function Charm({ v }) {
  return html`<div class="u2-charm">
    <p class="u2-charm-t">${v.title}</p>
    <p class="u2-pb-sum">${v.text}</p>
    ${v.say && html`<p class="u2-charm-say"><b>다녀온 사람들</b>${v.say}</p>`}
    ${v.tip && html`<p class="u2-charm-tip"><b>팁</b>${v.tip}</p>`}
    ${v.links.length > 0 && html`<p class="u2-pb-src">여행 글을 읽고 요약: ${v.links.map((l, i) => html`${i > 0 ? ", " : ""}<a key=${l.url} href=${l.url} target="_blank" rel="noopener noreferrer" aria-label=${`${l.label}(새 창)`}>${l.site}</a>`)}</p>`}
  </div>`;
}

/** 원문 글(영업시간·가격): 길면 두 줄로 접고 "원문 전체" 단추. 단추는 44px 누름 칸을 위아래로 겹쳐 줄 높이를 늘리지 않는다(시안 B1 .orig) */
function OrigText({ text, long, label }) {
  const [all, setAll] = useState(false);
  return html`<p class=${"u2-pb-orig" + (long && !all ? " is-clamp" : "")}>${text}</p>
    ${long && html`<button type="button" class="u2-pb-origbtn" aria-expanded=${all ? "true" : "false"} aria-label=${`${label} 원문 ${all ? "접기" : "전체 보기"}`} onClick=${() => setAll(!all)}><span>${all ? "접기" : "원문 전체"}</span><${Icon} name="chevDown" size=${14} /></button>`}`;
}

/**
 * 장소 설명 본문.
 * t: controller(useTripController), id: 장소 ID.
 * head: 이름 머리를 보일까(블록 아래 펼침은 블록이 이름을 보이므로 false, 블록 밖에서 펼칠 때 true).
 * flag: 그 일정 항목의 영업시간 표시(no_hours, closed_or_short, closed_day) — 영업시간 줄에 흙빛 확인 필요로 붙인다.
 * inBlock: 블록 바로 아래에서 펼친다(블록이 이미 "확인 필요 · 검증되지 않은 장소"를 보이므로 위쪽 확인 줄을 뺀다).
 * names: 블록에서 이름이나 원어 이름이 잘렸다(머리가 없을 때만 쓴다). 맨 위에 온전한 이름과 원어 이름을 줄바꿈해 보인다(T-116).
 * onOpen(id): 대안 장소를 누를 때(그 장소를 펼친다). children: 장소 모드의 추가 단추처럼 부르는 쪽이 붙일 동작(출처 줄 위)
 */
export function PlaceBody({ t, id, head = false, flag = null, inBlock = false, names = false, onOpen = null, children = null }) {
  const p = t.getPlace(id);
  const { ko, src } = usePlaceText(t, p);
  const photoFile = usePlacePhoto(t, p);
  // 듣기(R-17, D-033: 기기 내장 한국어 음성만). 다른 장소로 바꾸거나 접으면 멈춘다(1판과 같다)
  const speaker = useMemo(() => makeSpeaker(), []);
  const [speaking, setSpeaking] = useState(false);
  const [speakNote, setSpeakNote] = useState("");
  const [more, setMore] = useState(false);
  useEffect(() => { speaker.hasVoice(); /* 음성 목록을 미리 불러 둔다(처음 호출에 빈 목록을 주는 브라우저가 있다) */ setSpeaking(false); setSpeakNote(""); setMore(false); return () => speaker.stop(); }, [id]);
  if (!p) return html`<div class="u2-pb"><p class="u2-pb-wait">장소 정보를 읽는 중…</p></div>`;

  const nv = nameView(p), cat = categoryView(p, t.categories), ver = verifyView(p);
  const photo = photoFile ? photoView(photoFile, nv.title) : null; // 대표 사진(D-138): 사진 표에 있는 장소만
  // 원어 줄: 머리가 있으면 1판과 같은 병기(원어 / 영어). 블록 아래에서는 블록의 원어 줄에 없는 것만 — 한국어 이름이 없는 장소는 블록에서 잘릴 수 있는 원래 이름을 다시 보인다
  const un = head ? null : unfoldNames(nv, names);
  const altLine = head ? nv.alt : un.alt, fullLine = head ? nv.full : un.full;
  const checks = inBlock ? [] : topChecks(p);
  const nr = norecNote(p); // 추천 제외 표의 장소(D-090): 사유 한 줄. 블록 아래에서도 보인다(블록은 짧은 말만 보인다)
  const pn = partNote(p), pin = partsView(p), pwith = withView(p); // 한 덩어리 검수 표(D-118): 안쪽 장소의 안내, 큰 장소의 "안에서 볼 것"과 "함께 보는 곳"(D-119)
  const charm = charmView(p); // 매력과 평(D-154). 있으면 맨 위에 보이고 요약·상세는 "자세한 설명"으로 접는다
  const d = descView(ko), fb = ko === null && src ? fallbackView(p, src) : null;
  const minimal = ko === null && !!src && !fb; // 설명 재료가 하나도 없는 장소(2등급 다수, 직접 추가한 장소)
  // 영업시간 요약의 기준 날짜: 일정에 놓인 날 → 여행 첫날 → 오늘(E4 4절 6항, D-099)
  const now = new Date(), today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const dayItem = (((t.plan.itinerary && t.plan.itinerary.days) || []).flatMap((d) => d.items || [])).find((x) => x && x.kind === "place" && x.id === id) || null; // 일정 속의 그 항목(해가 떠 있는 동안을 쓴 곳인지 본다, D-114)
  const hv = hoursView(p, flag, hoursDate(t.plan.itinerary, id, t.plan.trip && t.plan.trip.start, today), !!(dayItem && dayItem.daylight)), pv = priceView(p);
  const confirmed = (t.plan.reservations || {})[id] || null;
  const rv = reserveView(reservationHint(p, { pvTop10: t.pvTopOf ? t.pvTopOf(p) : 0 }), confirmed); // 조회수 조건: 그 여행지의 상위 10% 경계값(D-112)
  const links = mapLinks(p, cityQueryName(t.cityById(p.city)));
  const alts = altRows(t.placeAltsOf(id));
  const notes = (t.plan.notes || []).filter((n) => n.placeId === id);
  const gen = genNoteView(ko), base = baseSourceView(p, src && src.en ? src.en.page : null);
  // 라이선스 링크(D-078 E5): 출처 줄 아래에 그 장소 설명이 쓴 데이터의 라이선스 원문 링크. 메뉴의 "데이터 라이선스 전문 보기"는 그대로 둔다
  const lic = licenseLinks(p, { ko, fallbackWv: !!fb && !!src && !src.none && !!(src.en || src.es) });

  // 분류 줄(1판 상세의 칩). 블록 아래에서는 맨 위, 이름 머리가 있으면 이름 아래
  const catLine = html`<p class="u2-pb-cat">${cat.icon && html`<${Icon} name=${cat.icon} size=${16} />`}<span>${cat.items.length ? cat.items.map((x, i) => html`${i > 0 && " · "}<span class="u2-nw" key=${i}>${x}</span>`) : "분류 없음"}</span></p>`;
  const toggleSpeak = () => {
    if (speaking) { speaker.stop(); setSpeaking(false); return; }
    const ok = speaker.speak(speechParts(p, ko), { onEnd: () => setSpeaking(false) });
    if (ok) { setSpeaking(true); setSpeakNote(""); } else setSpeakNote("이 기기에 한국어 내장 음성이 없어 읽을 수 없습니다.");
  };
  const canSpeak = !!(ko || charm) && speaker.supported;
  const setRes = (v) => { if (!t.canEdit) { t.deny(); return; } t.setReservation(id, v || null); };
  const memo = () => t.propose("memo", t.placeTarget(id));
  const showHours = !hv.none || !minimal, showPrice = !pv.none || !minimal;
  // 추천 제외 표의 장소에는 예약 제안("예약 불필요" 등)을 보이지 않는다(E2 4절 7항). 이미 확정해 둔 값이 있을 때만 확정 칸을 남긴다
  const showReserve = nr ? !!rv.confirmed : !minimal || rv.level !== "none" || !!rv.confirmed || t.canEdit;

  return html`<div class="u2-pb">
    ${un && un.name && html`<p class="u2-pb-names"><b>${un.name}</b>${un.loc && html`<span class="u2-loc" lang="es">${un.loc}</span>`}</p>`}
    <div class="u2-pb-top">
      ${head ? html`<h3 class="u2-pb-nm">${nv.title}${nv.generated && html` <${Tag} kind="est">한글 표기 생성</${Tag}>`}</h3>` : catLine}
      ${canSpeak && html`<button type="button" class="u2-pb-speak" aria-pressed=${speaking ? "true" : "false"} aria-label=${speaking ? "듣기 멈춤" : `${nv.title} 설명 듣기`} onClick=${toggleSpeak}><span><${Icon} name=${speaking ? "close" : "sound"} size=${17} />${speaking ? "멈춤" : "듣기"}</span></button>`}
    </div>
    ${head && catLine}
    ${(fullLine || altLine || (!head && nv.generated)) && html`<p class="u2-pb-alt">
      ${fullLine && html`<span class="u2-pb-full">${fullLine}</span>`}
      ${altLine && html`<span class="u2-loc" lang="es">${altLine}</span>`}
      ${!head && nv.generated && html`<${Tag} kind="est">한글 표기 생성</${Tag}>`}</p>`}
    ${nr && html`<p class="u2-pb-check u2-pb-norec"><${Icon} name="alert" size=${15} /><span>${nr}</span></p>`}
    ${checks.length > 0 && html`<p class="u2-pb-check"><${Icon} name="alert" size=${15} /><span>확인 필요 · ${checks.join(", ")}</span></p>`}
    ${pn && html`<p class="u2-pb-part">${pn}</p>`}
    ${pin && html`<p class="u2-pb-part"><b>안에서 볼 것</b> ${pin.names.join(", ")}${pin.more > 0 && ` 외 ${pin.more}곳`}</p>`}
    ${pwith && html`<p class="u2-pb-part"><b>함께 보는 곳</b> ${pwith.names.join(", ")}${pwith.more > 0 && ` 외 ${pwith.more}곳`}</p>`}

    ${photo && html`<${PlacePhoto} key=${photo.src} view=${photo} />`}
    ${charm && html`<${Charm} v=${charm} />`}
    <div class="u2-pb-desc">
      ${charm ? html`${d && more && [d.summary, d.first, ...d.rest].filter(Boolean).map((x, i) => html`<p class="u2-pb-dtl" key=${i}>${x}</p>`)}
          ${d && html`<button type="button" class="u2-pb-more" aria-expanded=${more ? "true" : "false"} onClick=${() => setMore(!more)}><span>${more ? "접기" : "자세한 설명"}</span><${Icon} name="chevDown" size=${15} /></button>`}
          ${speakNote && html`<p class="u2-pb-note" role="status">${speakNote}</p>`}`
        : d ? html`<p class="u2-pb-sum">${d.summary}</p>
          ${d.first && html`<p class="u2-pb-dtl">${d.first}</p>`}
          ${d.rest.length > 0 && more && d.rest.map((x, i) => html`<p class="u2-pb-dtl" key=${i}>${x}</p>`)}
          ${d.rest.length > 0 && html`<button type="button" class="u2-pb-more" aria-expanded=${more ? "true" : "false"} onClick=${() => setMore(!more)}><span>${more ? "접기" : "더 보기"}</span><${Icon} name="chevDown" size=${15} /></button>`}
          ${speakNote && html`<p class="u2-pb-note" role="status">${speakNote}</p>`}
          ${!speaker.supported && html`<p class="u2-pb-note">이 브라우저는 음성 읽기를 지원하지 않습니다.</p>`}`
        : ko === undefined || (ko === null && !src) ? html`<p class="u2-pb-wait">설명을 읽는 중…</p>`
        : fb ? html`<p class=${"u2-pb-sum is-orig"} lang=${fb.lang}>${fb.text}</p><p class="u2-pb-note">${fb.note}</p>`
        : html`<p class="u2-pb-none">설명이 아직 없습니다.</p>`}
    </div>

    ${(showHours || showPrice || showReserve || (p.osm_tags && p.osm_tags.cuisine)) && html`<dl class="u2-pb-facts">
      ${showHours && html`<div class="u2-pb-fact">
        <dt><span>영업시간</span>${!hv.none && html`<${Tag} kind="ref" />`}${hv.src && html`<small>${hv.src} 원문</small>`}</dt>
        <dd>${hv.none ? html`<span class="u2-pb-val is-none">정보 없음</span>` : html`${hv.ko && html`<span class="u2-pb-val u2-pb-hrs">${hv.ko}${hv.note && html`<small> · ${hv.note}</small>`}</span>`}<${OrigText} text=${hv.text} long=${hv.long} label="영업시간" />`}
          ${hv.check && !hv.soft && html`<span class="u2-pb-flag"><${Tag} kind="check">${hv.none && !hv.sun ? "확인 필요" : `확인 필요 · ${hv.check}`}</${Tag}></span>`}
          ${hv.check && hv.soft && html`<span class="u2-pb-flag is-soft">${hv.none ? "가기 전에 영업시간을 확인하세요." : `${hv.check}. 가기 전에 확인하세요.`}</span>`}
          ${hv.sun && html`<span class="u2-pb-flag is-soft">영업시간 정보가 없어 해가 떠 있는 시간(${hv.sun}, 계산)에 맞춰 일정에 넣었습니다.</span>`}</dd></div>`}
      ${showPrice && html`<div class="u2-pb-fact">
        <dt><span>입장료·가격</span>${!pv.none && html`<${Tag} kind="ref" />`}${pv.src && html`<small>${pv.src}</small>`}</dt>
        <dd>${pv.none ? html`<span class="u2-pb-val is-none">정보 없음</span>`
          : html`${pv.value && html`<span class="u2-pb-val">${pv.value}${pv.tier && html`<small> · ${pv.tier}</small>`}</span>`}${pv.orig && html`<${OrigText} text=${pv.orig} long=${pv.long} label="가격" />`}`}</dd></div>`}
      ${p.osm_tags && p.osm_tags.cuisine && html`<div class="u2-pb-fact"><dt><span>음식</span><small>OpenStreetMap 원문</small></dt><dd><p class="u2-pb-orig">${p.osm_tags.cuisine}</p></dd></div>`}
      ${showReserve && html`<div class="u2-pb-fact">
        <dt><span>${nr ? "예약" : "예약 제안"}</span></dt>
        <dd>${!nr && html`<span class="u2-pb-val">${rv.label} <${Tag} kind="est" /></span><span class="u2-pb-why">${rv.reason}</span>`}
          ${t.canEdit ? html`<div class="u2-pb-res" role="group" aria-label="예약 확정">
              <span class="u2-pb-res-k">확정</span>
              ${RESERVE_CHOICES.map(([k, label]) => html`<button type="button" key=${k || "none0"} aria-pressed=${rv.confirmed === k ? "true" : "false"} aria-label=${k ? `${label}로 확정` : "확정하지 않음"} onClick=${() => setRes(k)}>${k === "" ? label : label.replace(/^예약 /, "")}</button>`)}
            </div>`
            : html`<span class="u2-pb-why">확정: ${rv.confirmedLabel}</span>`}</dd></div>`}
    </dl>`}

    <div class="u2-pb-links">
      ${links.place && html`<a class="u2-pb-link" href=${links.place} target="_blank" rel="noopener"><${Icon} name="search" size=${18} /><span>구글맵에서 보기<small>이름으로 찾기</small></span><${Icon} name="chevRight" size=${16} /></a>`}
      ${links.coord && html`<a class="u2-pb-link" href=${links.coord} target="_blank" rel="noopener"><${Icon} name="pin" size=${18} /><span>위치만 보기(좌표)<small>검색 결과가 다른 곳일 때</small></span><${Icon} name="chevRight" size=${16} /></a>`}
    </div>

    ${alts.length > 0 && html`<div class="u2-pb-alts">
      <p class="u2-pb-h">대안 장소 <small>같은 범주, 2km 안</small></p>
      <ul>${alts.map((a) => html`<li key=${a.id}><button type="button" class="u2-pb-alt-row" aria-label=${`대안 장소 ${a.title}${a.dist ? `, 직선 ${a.dist}` : ""} 펼치기`} onClick=${(e) => { sparkle(e.currentTarget); if (onOpen) onOpen(a.id); }}>
        ${a.icon && html`<${Icon} name=${a.icon} size=${17} />`}<span class="u2-pb-alt-nm"><b>${a.title}</b>${a.local && html`<span class="u2-loc">${a.local}</span>`}</span>${a.dist && html`<span class="u2-pb-alt-d">${a.dist}</span>`}<${Icon} name="chevRight" size=${16} /></button></li>`)}</ul>
    </div>`}

    ${notes.length > 0 && html`<div class="u2-pb-memo"><p class="u2-pb-h">메모</p>${notes.map((n, i) => html`<p key=${i}>${n.text} <small>— ${n.by}</small></p>`)}</div>`}
    ${t.role === "sub" && html`<button type="button" class="u2-btn is-quiet is-sm u2-pb-memo-btn" aria-haspopup="dialog" onClick=${memo}>메모 제안</button>`}
    ${children}

    <p class="u2-pb-ver">${ver.warn ? html`<${Tag} kind="check">${ver.cv}</${Tag}>` : html`<span>${ver.cv}</span>`}${d && d.confidence && html`<span> · 설명 신뢰도 ${d.confidence}</span>`}</p>
    ${gen && html`<p class="u2-pb-src">${gen.lead}${gen.links.map((l, i) => html`${i > 0 && ", "}<a href=${l.url} target="_blank" rel="noopener">${l.label}</a>`)}${gen.wikidata && html`${gen.links.length > 0 && ", "}Wikidata 설명`}${gen.tail}</p>`}
    ${(base.text || base.links.length > 0) && html`<p class="u2-pb-src">${base.text}${base.links.map((l) => html` · <a href=${l.url} target="_blank" rel="noopener">${l.label}</a>`)}</p>`}
    ${lic.length > 0 && html`<p class="u2-pb-src u2-pb-lic">라이선스: ${lic.map((l, i) => html`${i > 0 && " · "}<a key=${l.key} href=${l.url} target="_blank" rel="noopener license" aria-label=${`${l.label} 라이선스 전문(새 창)`}>${l.label}</a>`)}</p>`}
  </div>`;
}
