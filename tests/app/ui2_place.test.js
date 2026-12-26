// 2판 장소 설명 펼침의 순수 함수(T-078 4단계): 명칭 병기, 분류, 검증, 영업시간·가격, 예약 제안, 원문 대체, 출처 표기(1판과 같은 문구), 구글맵 링크, 대안 장소
import { test } from "node:test";
import assert from "node:assert/strict";
import { ORIG_LONG, nameView, categoryView, verifyView, topChecks, hoursView, hoursDate, eurValue, priceView, RESERVE_CHOICES, reserveView, descView, charmView, speechParts, fallbackView, genNoteView, baseSourceView, licenseLinks, LICENSES, mapLinks, cityQueryName, altRows, unfoldNames, photoView, PHOTO_WIDTH } from "../../app/src/ui2/placemodel.js";
import { applyHighlights, placeLine } from "../../app/src/data/places.js";
import { reservationHint } from "../../app/src/engines/e2.js";

// 고정 입력: data/places_tier1.json.gz·places_tier2/Q2807.json.gz(2026-11-25 기준)와 data/e5/places(2026-11-15 생성)에서 옮겼다. 필요한 칸만 남겼다
const PRADO = {
  id: "Q160112", src: { wd: "Q160112", osm: [], wv: [{ lang: "en", page: "Madrid", idx: 13 }] }, cv: "match", ver: true,
  n: { local: "Museo del Prado", es: "Museo del Prado", en: "Museo del Prado", ko: "프라도 미술관", ko_src: "wikidata" },
  lat: 40.413889, lon: -3.692222, cat: ["museum"], her: ["Q23712"],
  hrs: "Mon-Sat 10:00-20:00, Sun 10:00-19:00; closed/shortened hrs on some holidays; extended hrs for special exhibits; last admission 30 min before closing", hrs_src: "wikivoyage",
  price: { eur: 15.0, raw: "€15 (adults), €7.50 (seniors 65+), free (children/students under 25); free admission within 2 hours of closure; additional obligatory fee for special exhibits", free: false, tier: null, src: "wikivoyage" },
  desc: [{ src: "wikidata", lang: "es", text: "museo de arte de Madrid, España" }, { src: "wikidata", lang: "en", text: "Spanish national art museum in Madrid, Spain" }, { src: "wikidata", lang: "ko", text: "스페인 마드리드의 국립미술관" }],
  pop: { sl: 120, pv: { en: 30000, es: 20000 }, en_share: 0.6 }, links: { enwiki: "Museo del Prado", eswiki: "Museo del Prado", kowiki: "프라도 미술관", web: "https://www.museodelprado.es/" }, tier: 1, osm_tags: {}, city: "Q2807",
};
// 생성 한글 이름(E5 색인)이 붙은 장소: 데보드 신전
const DEBOD = {
  id: "Q1140249", src: { wd: "Q1140249", osm: ["w549109296"], wv: [{ lang: "en", page: "Madrid", idx: 23 }] }, cv: "match", ver: true,
  n: { local: "Templo de Debod", es: "Templo de Debod", en: "Temple of Debod", ko: "데보드 신전", ko_src: "generated" }, lat: 40.424087, lon: -3.717582, cat: ["museum"], her: ["Q23712"],
  hrs: "Oct-Mar: Tue-Fri 10:00-14:00 16:00-18:00", hrs_src: "wikivoyage", price: { eur: 0.0, raw: "Free", free: true, tier: null, src: "wikivoyage" }, desc: [], pop: { sl: 30 }, links: {}, tier: 1, osm_tags: {}, city: "Q2807",
};
// 한국어 생성 설명이 없는 1등급 장소(Wikidata 설명만): 톨레도 산 세르반도 성
const SERVANDO = {
  id: "Q2993456", src: { wd: "Q2993456", osm: ["w106051059"], wv: [] }, cv: "match", ver: true, n: { local: "Castillo de San Servando", es: "Castillo de San Servando", en: "Castillo de San Servando", ko_src: null },
  lat: 39.860424, lon: -4.015611, cat: ["lodging", "heritage"], her: ["Q23712"], hrs: null, price: null,
  desc: [{ src: "wikidata", lang: "es", text: "bien de interés cultural" }, { src: "wikidata", lang: "en", text: "cultural property in Toledo, Spain" }], pop: { sl: 15 }, links: { enwiki: "Castle of San Servando", web: "https://reaj.com/albergues/juvenil-castillo-de-san-servando/" }, tier: 1, osm_tags: { phone: "+34 925 224 554" }, city: "Q5836",
};
// 2등급, 설명 재료 없음, 검증되지 않음
const TXAKO = { id: "Q140645274", src: { wd: "Q140645274", osm: [], wv: [] }, cv: "single", ver: false, n: { local: "Txakolina Cava Baja", es: "Txakolina Cava Baja", en: "Txakolina Cava Baja", ko_src: null }, lat: 40.412454, lon: -3.70928, cat: ["restaurant"], her: [], hrs: null, price: null, desc: [], pop: { sl: 0, pv: null }, links: {}, tier: 2, osm_tags: {}, city: "Q2807" };
// 직접 추가한 장소(state/plan.js addCustomPlace와 같은 모양)
const CUSTOM = { id: "user:abc:1", n: { local: "우리 숙소" }, lat: 40.41, lon: -3.7, city: "Q2807", cat: ["lodging"], cv: "user", ver: true, tier: 1, her: [], desc: [], pop: { sl: 0, pv: null, en_share: null }, links: {}, src: { wd: null, osm: [], wv: [] }, hrs: null, price: null };
const CATS = [{ id: "museum", ko: "박물관·미술관" }, { id: "heritage", ko: "유적·기념물" }, { id: "lodging", ko: "숙박" }, { id: "restaurant", ko: "식당" }];
const KO_PRADO = {
  attribution: "출처: Wikivoyage(CC BY-SA 4.0), 위키백과(CC BY-SA 4.0), Wikidata(CC0). 이 설명은 위 출처를 바탕으로 만든 생성본입니다.", confidence: "높음", generated: "2026-11-15", source_count: 2,
  summary: "프라도 미술관은 마드리드 중심부에 있는 스페인의 주요 국립 미술관이다.", detail: ["첫 단락.", "둘째 단락.", "셋째 단락."],
  sources: [
    { kind: "wikivoyage", lang: "en", title: "Madrid/Retiro-Paseo del Arte", url: "https://en.wikivoyage.org/wiki/Madrid/Retiro-Paseo_del_Arte" },
    { kind: "wikidata", lang: "es", title: null, url: null },
    { kind: "wikipedia", lang: "ko", title: "프라도 미술관", url: "https://ko.wikipedia.org/wiki/프라도_미술관" },
  ],
};

test("ui2 place: 명칭 병기(한국어, 괄호 속 이름, 원어 / 영어, 지역 언어, 생성 표기)", () => {
  assert.deepEqual(nameView(PRADO), { title: "프라도 미술관", full: "", local: "Museo del Prado", alt: "Museo del Prado", extra: "", generated: false });
  const dv = nameView(DEBOD);
  assert.equal(dv.title, "데보드 신전"); assert.equal(dv.local, "Templo de Debod"); assert.equal(dv.alt, "Templo de Debod / Temple of Debod");
  assert.equal(dv.extra, "Templo de Debod / Temple of Debod"); assert.equal(dv.generated, true); // 블록의 원어 줄에 없는 영어가 있다
  const rs = nameView({ id: "Q460889", n: { local: "Museo Nacional Centro de Arte Reina Sofía", ko: "국립 소피아 왕비 예술센터(레이나 소피아 국립미술센터)" } });
  assert.equal(rs.title, "국립 소피아 왕비 예술센터"); assert.equal(rs.full, "국립 소피아 왕비 예술센터(레이나 소피아 국립미술센터)");
  // 카탈루냐어 지역(D-021 ⑥): 현지 명칭 · 스페인어
  const sf = nameView({ id: "Q48435", n: { ko: "사그라다 파밀리아", local: "Sagrada Família", ca: "Sagrada Família", es: "Sagrada Familia", en: "Sagrada Família" } });
  assert.equal(sf.local, "Sagrada Família · Sagrada Familia"); assert.equal(sf.extra, "");
  const sv = nameView(SERVANDO); // 한국어 이름이 없으면 현지어가 이름, 원어 줄은 비운다
  assert.equal(sv.title, "Castillo de San Servando"); assert.equal(sv.local, ""); assert.equal(sv.alt, "");
  assert.equal(nameView(null).title, "");
});

test("ui2 place: 분류 줄과 검증(데이터 통계는 보이지 않는다)", () => {
  assert.deepEqual(categoryView(PRADO, CATS), { icon: "museum", items: ["해외 대표 명소", "박물관·미술관", "유산 지정"] });
  assert.deepEqual(categoryView(SERVANDO, CATS), { icon: "lodging", items: ["숙박", "유적·기념물", "유산 지정"] });
  assert.deepEqual(categoryView({ cat: ["x"] }, CATS).items, ["x"]); // 모르는 범주는 ID 그대로
  assert.deepEqual(verifyView(PRADO), { cv: "출처 대조 일치", warn: false, unverified: false });
  assert.deepEqual(verifyView({ cv: "mismatch", ver: true }), { cv: "출처 대조 불일치", warn: true, unverified: false });
  assert.deepEqual(verifyView(TXAKO), { cv: "단일 출처", warn: false, unverified: true });
  assert.equal(verifyView(CUSTOM).cv, "직접 추가한 장소");
  assert.equal(verifyView({}).cv, "단일 출처"); // 1판과 같이 모르면 단일 출처
  assert.deepEqual(topChecks(TXAKO), ["검증되지 않은 장소"]);
  assert.deepEqual(topChecks(PRADO), []);
});

test("ui2 place: 영업시간(원문, 참고, 확인 필요)", () => {
  const h = hoursView(PRADO);
  assert.equal(h.none, false); assert.equal(h.src, "Wikivoyage"); assert.equal(h.long, PRADO.hrs.length > ORIG_LONG); assert.equal(h.long, true); assert.equal(h.check, "");
  assert.equal(hoursView(PRADO, "closed_or_short").check, "마감을 넘길 수 있음");
  assert.equal(hoursView({ hrs: "24/7", hrs_src: "osm" }, "no_hours").check, "일정 시각에 반영하지 못함"); // 원문은 있지만 시각을 읽지 못했다
  assert.deepEqual(hoursView(SERVANDO), { none: true, text: "", src: "", long: false, check: "정보 없음", soft: true, ko: "", note: "" }); // 정보가 없는 것은 손볼 것이 아닌 알림(D-113)
  assert.equal(hoursView(SERVANDO, "closed_or_short").soft, false); assert.equal(hoursView(PRADO, "closed_or_short").soft, false); assert.equal(hoursView(PRADO).soft, false); assert.equal(hoursView({ hrs: "24/7", hrs_src: "osm" }, "no_hours").soft, true);
  assert.equal(hoursView(DEBOD).long, false);
});

test("ui2 place: 영업시간의 한국어 요약 — 요일별 시간, 기준 달, 쉬는 날 표시(D-099)", () => {
  // 날짜가 없으면 요약이 없다. 날짜가 있으면 그날부터 7일을 요일마다 읽는다(2027-06-01은 화요일)
  assert.equal(hoursView(PRADO).ko, ""); assert.equal(hoursView(PRADO, null, "2027-06-01").ko, "월~토 10:00~20:00 · 일 10:00~19:00"); assert.equal(hoursView(PRADO, null, "2027-06-01").note, "");
  const shut = { hrs: "Tue-Sun 10:00-20:00", hrs_src: "wikivoyage" };
  const v = hoursView(shut, "closed_day", "2027-06-07"); assert.equal(v.ko, "월 휴무 · 화~일 10:00~20:00"); assert.equal(v.check, "쉬는 날일 수 있음"); assert.equal(v.text, shut.hrs);
  const season = hoursView({ hrs: "Apr-Sep: 10:00-20:00; Oct-Mar: 10:00-18:00" }, null, "2027-01-11"); assert.equal(season.ko, "매일 10:00~18:00"); assert.equal(season.note, "1월 기준");
  assert.equal(hoursView({ hrs: "Summer: daily 10:00-21:00; winter: daily 10:00-18:00" }, null, "2027-06-01").note, "계절에 따라 다름");
  // 읽지 못한 글은 요약 없이 원문만 보인다
  const box = hoursView({ hrs: "Box office: Tue-Sat 17:30-20:30" }, "no_hours", "2027-06-01"); assert.equal(box.ko, ""); assert.equal(box.check, "일정 시각에 반영하지 못함"); assert.equal(box.none, false);
  assert.equal(hoursView({ hrs: "Thu mornings" }, "no_hours", "2027-06-01").ko, "월~수 휴무 · 목 여는 날(시간 정보 없음) · 금~일 휴무");
  // 기준 날짜: 일정에 놓인 날 → 여행 첫날 → 오늘
  const it = { days: [{ date: "2027-06-05", items: [{ kind: "meal", meal: "lunch" }, { kind: "place", id: "a" }] }, { date: "2027-06-06", items: [{ kind: "place", id: "b" }] }] };
  assert.equal(hoursDate(it, "b", "2027-06-05", "2026-12-20"), "2027-06-06"); assert.equal(hoursDate(it, "zz", "2027-06-05", "2026-12-20"), "2027-06-05");
  assert.equal(hoursDate(null, "a", "", "2026-12-20"), "2026-12-20"); assert.equal(hoursDate(null, "a", null, null), null); assert.equal(hoursDate(it, "a", "6월", "2026-12-20"), "2027-06-05");
});

test("ui2 place: 가격(무료, €값, 원문, OSM 태그는 보이지 않음)", () => {
  assert.equal(eurValue(15), "€15"); assert.equal(eurValue(7.5), "€7.50"); assert.equal(eurValue(9.3), "€9.30"); assert.equal(eurValue("x"), "");
  const p = priceView(PRADO);
  assert.equal(p.value, "€15"); assert.equal(p.orig, PRADO.price.raw); assert.equal(p.src, "Wikivoyage"); assert.equal(p.long, true);
  assert.deepEqual(priceView(DEBOD), { none: false, value: "무료", tier: "", orig: "", src: "Wikivoyage", long: false }); // 원문 "Free"는 값과 같은 뜻이라 다시 보이지 않는다
  assert.equal(priceView({ price: { eur: null, raw: "fee=yes", free: false, src: "osm" } }).value, "유료(금액 정보 없음)");
  assert.equal(priceView({ price: { eur: null, raw: "fee=yes", free: false, src: "osm" } }).orig, "");
  assert.equal(priceView({ price: { eur: 0, raw: "fee=no", free: true, src: "osm" } }).orig, "");
  const raw = priceView({ price: { eur: null, raw: "donation", free: false, tier: "저가", src: "wikivoyage" } });
  assert.equal(raw.value, ""); assert.equal(raw.orig, "donation"); assert.equal(raw.tier, "저가"); // 금액을 못 읽은 원문은 원문만
  assert.equal(priceView(SERVANDO).none, true);
});

test("ui2 place: 예약 제안과 확정(엔진 규칙 문구를 사람이 읽는 말로)", () => {
  const r = reserveView(reservationHint(PRADO));
  assert.equal(r.level, "recommended"); assert.equal(r.label, "예약 권장"); assert.match(r.reason, /문화유산/); assert.doesNotMatch(r.reason, /조회수/);
  assert.equal(r.confirmed, ""); assert.equal(r.confirmedLabel, "미확정");
  const none = reserveView(reservationHint(SERVANDO), "required");
  assert.equal(none.label, "예약 불필요"); assert.equal(none.reason, "예약이 필요하다는 자료가 없습니다."); assert.equal(none.confirmed, "required"); assert.equal(none.confirmedLabel, "예약 필요");
  const osm = reserveView(reservationHint({ ...TXAKO, osm_tags: { reservation: "required" } }));
  assert.equal(osm.label, "예약 필요"); assert.doesNotMatch(osm.reason, /reservation=/);
  assert.equal(reserveView({ level: "recommended", reason: "고가 식당" }).reason, "고가 식당입니다.");
  assert.equal(reserveView(null, "bogus").confirmed, ""); // 모르는 확정 값은 미확정
  assert.deepEqual(RESERVE_CHOICES.map(([k]) => k), ["", "required", "recommended", "none"]); // 1판 select와 같은 값
});

test("ui2 place: 설명(요약, 상세 첫 단락 + 나머지, 듣기 글)과 원문 대체", () => {
  assert.deepEqual(descView(KO_PRADO), { summary: KO_PRADO.summary, first: "첫 단락.", rest: ["둘째 단락.", "셋째 단락."], confidence: "높음" });
  assert.equal(descView(null), null);
  assert.deepEqual(descView({ summary: "요약", detail: [] }), { summary: "요약", first: "", rest: [], confidence: "" });
  assert.deepEqual(speechParts(PRADO, KO_PRADO), ["프라도 미술관.", KO_PRADO.summary, "첫 단락.", "둘째 단락.", "셋째 단락."]);
  // Wikivoyage 원문이 있으면 앞 두 문장(1판과 같다). 안내에 개발용 이름(E5)은 쓰지 않는다
  const wv = fallbackView(PRADO, { en: { text: "One. Two. Three.", page: "Madrid" }, es: null });
  assert.deepEqual(wv, { text: "One. Two.", lang: "en", note: "한국어 설명이 아직 없습니다. 위는 영문 Wikivoyage 원문 앞부분입니다." });
  assert.equal(fallbackView(PRADO, { en: null, es: { text: "Uno. Dos. Tres.", page: "Madrid" } }).lang, "es");
  // 원문이 없으면 Wikidata 설명(한국어 → 영어)
  assert.deepEqual(fallbackView(SERVANDO, { none: true }), { text: "cultural property in Toledo, Spain", lang: "en", note: "한국어 설명이 아직 없습니다. 위는 Wikidata 설명 원문입니다." });
  assert.equal(fallbackView(PRADO, { none: true }).text, "스페인 마드리드의 국립미술관");
  // 이름과 한 줄 표의 한 줄(D-126)이 붙은 장소: 원문보다 먼저 그 한 줄을 보이고, 옮긴 한 줄이라는 것과 자세한 설명이 없다는 것을 알린다
  const named = { ...SERVANDO, line: "산 세르반도성은 톨레도에 있는 스페인 문화재다.", line_src: "wikidata" };
  const lineNote = "Wikidata 설명을 한국어로 옮긴 한 줄입니다(생성). 자세한 설명은 아직 없습니다.";
  assert.deepEqual(fallbackView(named, { none: true }), { text: "산 세르반도성은 톨레도에 있는 스페인 문화재다.", lang: "ko", note: lineNote });
  assert.deepEqual(fallbackView(named, { en: { text: "One. Two. Three.", page: "Toledo" }, es: null }), { text: named.line, lang: "ko", note: lineNote });
  assert.equal(fallbackView({ ...SERVANDO, line: "생성 설명의 첫 문장이다." }, { none: true }).lang, "en"); // 출처 표시가 없는 한 줄(생성 설명의 첫 문장)은 여기서 쓰지 않는다
  // 설명 재료가 없는 장소(2등급, 직접 추가): 없다고만 한다
  assert.equal(fallbackView(TXAKO, { none: true }), null);
  assert.equal(fallbackView(CUSTOM, { none: true }), null);
});

test("ui2 place: 출처 표기(1판 상세와 같은 문구와 링크)", () => {
  const g = genNoteView(KO_PRADO);
  assert.equal(g.lead, "생성 설명(2026-11-15) · 글 출처 2종 · ");
  assert.deepEqual(g.links, [{ label: "en.wikivoyage · Madrid/Retiro-Paseo del Arte", url: "https://en.wikivoyage.org/wiki/Madrid/Retiro-Paseo_del_Arte" }, { label: "ko.wikipedia · 프라도 미술관", url: "https://ko.wikipedia.org/wiki/프라도_미술관" }]);
  assert.equal(g.wikidata, true);
  assert.equal(g.tail, ". 출처: Wikivoyage(CC BY-SA 4.0), 위키백과(CC BY-SA 4.0), Wikidata(CC0). 이 설명은 위 출처를 바탕으로 만든 생성본입니다.");
  assert.equal(genNoteView({ ...KO_PRADO, generated: null }).lead, "생성 설명(날짜 없음) · 글 출처 2종 · ");
  assert.equal(genNoteView(null), null);
  const b = baseSourceView(PRADO, "Madrid/Retiro-Paseo del Arte");
  assert.equal(b.text, "출처: Wikidata(CC0) · Wikivoyage(CC BY-SA 4.0) · Madrid/Retiro-Paseo del Arte");
  assert.deepEqual(b.links, [
    { label: "en.wikipedia", url: "https://en.wikipedia.org/wiki/Museo%20del%20Prado" },
    { label: "ko.wikipedia", url: "https://ko.wikipedia.org/wiki/%ED%94%84%EB%9D%BC%EB%8F%84%20%EB%AF%B8%EC%88%A0%EA%B4%80" },
    { label: "웹사이트", url: "https://www.museodelprado.es/" },
  ]);
  assert.equal(baseSourceView(PRADO).text, "출처: Wikidata(CC0) · Wikivoyage(CC BY-SA 4.0)"); // 원문 샤드에서 문서를 못 찾으면 문서 이름 없이
  assert.equal(baseSourceView(SERVANDO).text, "출처: Wikidata(CC0) · © OpenStreetMap contributors(ODbL)");
  assert.deepEqual(baseSourceView(CUSTOM), { text: "", links: [] }); // 직접 추가한 장소에는 출처가 없다
});

test("ui2 place: 라이선스 링크(D-078 E5, data/LICENSE-DATA.md와 같은 주소, 그 장소가 쓰는 데이터만)", () => {
  const keys = (a) => a.map((x) => x.label);
  assert.deepEqual(keys(licenseLinks(PRADO, { ko: KO_PRADO })), ["CC0 1.0", "CC BY-SA 4.0"]); // Wikidata + Wikivoyage·생성 설명
  assert.deepEqual(keys(licenseLinks(DEBOD)), ["CC0 1.0", "ODbL 1.0", "CC BY-SA 4.0"]);
  assert.deepEqual(keys(licenseLinks(SERVANDO)), ["CC0 1.0", "ODbL 1.0"]); // 한국어 설명도 Wikivoyage도 없다
  assert.deepEqual(keys(licenseLinks(SERVANDO, { ko: KO_PRADO })), ["CC0 1.0", "ODbL 1.0", "CC BY-SA 4.0"]); // 생성 설명은 CC BY-SA 4.0
  assert.deepEqual(keys(licenseLinks(TXAKO)), ["CC0 1.0"]);
  assert.deepEqual(keys(licenseLinks(TXAKO, { fallbackWv: true })), ["CC0 1.0", "CC BY-SA 4.0"]); // Wikivoyage 원문 앞부분을 보일 때
  assert.deepEqual(licenseLinks(CUSTOM), []); // 직접 추가한 장소
  assert.deepEqual(licenseLinks(null), []);
  // 주소는 data/LICENSE-DATA.md의 링크와 같다
  assert.deepEqual(Object.values(LICENSES).map((x) => x.url), ["https://creativecommons.org/publicdomain/zero/1.0/", "https://opendatacommons.org/licenses/odbl/1-0/", "https://creativecommons.org/licenses/by-sa/4.0/"]);
});

test("ui2 place: 원문에 소수가 있는 가격은 원문대로(D-078 E4, 반올림하지 않는다)", () => {
  assert.equal(priceView({ price: { eur: 8.5, raw: "€8.5", free: false, src: "wikivoyage" } }).value, "€8.50");
  assert.equal(priceView({ price: { eur: 4.2, raw: "4,2€", free: false, src: "wikivoyage" } }).value, "€4.20");
  assert.equal(priceView({ price: { eur: 12, raw: "€12", free: false, src: "wikivoyage" } }).value, "€12"); // 정수에는 소수점을 붙이지 않는다
  assert.equal(priceView({ price: { eur: 12, raw: "€12", free: false, src: "wikivoyage" } }).orig, ""); // 값과 같은 원문은 다시 보이지 않는다
});

test("ui2 place: 구글맵 링크 2개(1판과 같은 형식)와 대안 장소(점수 없이)", () => {
  const madrid = { n: { es: "Madrid", local: "Madrid", en: "Madrid" } };
  assert.equal(cityQueryName(madrid), "Madrid"); assert.equal(cityQueryName(null), "");
  assert.deepEqual(mapLinks(PRADO, "Madrid"), { place: "https://www.google.com/maps/search/?api=1&query=Museo%20del%20Prado%2C%20Madrid", coord: "https://www.google.com/maps/search/?api=1&query=40.413889,-3.692222" });
  assert.equal(mapLinks(CUSTOM, "Madrid").place, "https://www.google.com/maps/search/?api=1&query=%EC%9A%B0%EB%A6%AC%20%EC%88%99%EC%86%8C%2C%20Madrid");
  assert.equal(mapLinks({ n: {}, lat: NaN, lon: 1 }).coord, null);
  assert.deepEqual(altRows([{ p: DEBOD, dist: 1834.4, score: 0.8 }, { p: TXAKO, dist: 640 }, null]), [
    { id: "Q1140249", title: "데보드 신전", local: "Templo de Debod", icon: "museum", dist: "1.8km" },
    { id: "Q140645274", title: "Txakolina Cava Baja", local: "", icon: "restaurant", dist: "640m" },
  ]);
});

test("펼친 블록의 이름 줄: 블록에서 잘렸으면 온전한 이름과 원어 이름을 맨 위에, 아니면 전과 같다(T-116)", () => {
  const prado = nameView(PRADO); // 한국어 이름 + 원어 이름
  assert.deepEqual(unfoldNames(prado, false), { name: "", loc: "", full: "", alt: "" });
  assert.deepEqual(unfoldNames(prado, true), { name: "프라도 미술관", loc: "Museo del Prado", full: "", alt: "" });
  // 줄인 이름과 온전한 이름이 다른 곳: 잘렸으면 온전한 이름이 맨 위로 가고 원어 줄 앞에서는 뺀다
  const rs = nameView({ id: "Q460889", n: { local: "Museo Nacional Centro de Arte Reina Sofía", ko: "국립 소피아 왕비 예술센터(레이나 소피아 국립미술센터)" } });
  assert.equal(unfoldNames(rs, false).full, rs.full); assert.ok(rs.full);
  assert.deepEqual(unfoldNames(rs, true), { name: rs.full, loc: "Museo Nacional Centro de Arte Reina Sofía", full: "", alt: "" });
  // 원어와 영어 이름을 함께 적는 곳: 이름 줄이 병기를 모두 보이고 원어 줄은 비운다(같은 글을 두 번 보이지 않는다)
  const sf = nameView({ id: "Q48435", n: { ko: "사그라다 파밀리아", local: "Sagrada Família", ca: "Sagrada Família", es: "Sagrada Familia", en: "Sagrada Família" } });
  assert.deepEqual(unfoldNames(sf, true), { name: "사그라다 파밀리아", loc: sf.alt, full: "", alt: "" }); assert.ok(sf.alt.includes("Sagrada Familia"));
  // 한국어 이름이 없는 곳: 이름이 곧 원래 이름이라 원어 줄에서 이름을 되풀이하지 않는다
  const sv = nameView(SERVANDO);
  assert.equal(unfoldNames(sv, true).name, sv.title); assert.equal(unfoldNames(sv, true).loc, sv.alt); assert.equal(unfoldNames(sv, true).alt, "");
  assert.equal(unfoldNames(sv, false).alt, [sv.title, sv.alt].filter(Boolean).join(" / "));
});

test("ui2 place: 해가 떠 있는 동안을 쓴 곳의 영업시간 줄(D-114)", () => {
  const view = { id: "v", lat: 40.4070, lon: -3.7250, cat: ["nature"] };
  const fit = hoursView(view, null, "2027-12-21", true);
  assert.equal(fit.none, true); assert.equal(fit.check, ""); assert.equal(fit.soft, false); assert.equal(fit.sun, "08:34~17:51"); // 온전히 들면 표시 없이 해가 떠 있는 시간만
  assert.equal(hoursView(view, "closed_or_short", "2027-12-21", true).check, "해가 진 뒤까지 이어짐"); assert.equal(hoursView(view, "closed_then", "2027-12-21", true).check, "해가 떠 있지 않은 시간");
  assert.equal(hoursView(view, null, "2027-12-21").sun, undefined); assert.equal(hoursView(view, null, "2027-12-21").check, "정보 없음"); // 일정 항목이 해를 쓰지 않았으면 전과 같다
});

test("photoView(D-138): Commons 파일 이름 → 사진 주소(폭 지정)와 파일 설명 페이지. 사진 형식이 아니면 null", async () => {
  assert.equal(PHOTO_WIDTH, 500);
  assert.deepEqual(photoView("Alhambra detail.jpg", "알람브라"), {
    src: "https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/Alhambra_detail.jpg&width=500",
    page: "https://commons.wikimedia.org/wiki/File:Alhambra_detail.jpg", alt: "알람브라 사진", credit: "" });
  // 사진 표의 값 [파일 이름, 저작자, 라이선스]: 출처 줄에 적을 글을 만든다. 빈 값은 건너뛴다
  assert.equal(photoView(["Alhambra detail.jpg", "Jebulon", "CC0"], "알람브라").credit, "Jebulon · CC0");
  assert.equal(photoView(["Alhambra detail.jpg", "", " CC BY-SA 4.0 "]).credit, "CC BY-SA 4.0"); assert.equal(photoView(["Alhambra detail.jpg", "Diego Delso", ""]).credit, "Diego Delso");
  assert.equal(photoView(["Alhambra detail.jpg"]).credit, ""); assert.equal(photoView(["Alhambra detail.jpg", null, 3]).credit, ""); assert.equal(photoView(["Escudo.svg", "x", "CC0"]), null); assert.equal(photoView([]), null);
  assert.equal(photoView(["Alhambra detail.jpg", "Jebulon", "CC0"]).src, photoView("Alhambra detail.jpg").src);
  // 강세 부호, 쉼표, 물음표, 앰퍼샌드는 부호화한다(주소의 다른 칸으로 읽히지 않게)
  const v = photoView(" Torre de Hércules, A Coruña & mar?.JPEG ");
  assert.equal(v.src, "https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/Torre_de_H%C3%A9rcules%2C_A_Coru%C3%B1a_%26_mar%3F.JPEG&width=500");
  assert.equal(v.page, "https://commons.wikimedia.org/wiki/File:Torre_de_H%C3%A9rcules%2C_A_Coru%C3%B1a_%26_mar%3F.JPEG"); assert.equal(v.alt, "장소 사진");
  for (const bad of [null, undefined, "", "  ", 3, "Escudo.svg", "Plano.pdf", "Vista.tif", "sin extension", "a#b.jpg", "a|b.jpg", "a[b].jpg", "a<b>.png", "a\nb.jpg"]) assert.equal(photoView(bad, "x"), null, String(bad));
  // 화면의 보안 설정: 이미지 출처에만 Wikimedia 세 곳을 더했고, 연결 대상(connect-src)과 스크립트 출처에는 없다
  const { readFileSync } = await import("node:fs");
  const csp = /Content-Security-Policy" content="([^"]+)"/.exec(readFileSync(new URL("../../app/index.html", import.meta.url), "utf8"))[1];
  const part = (k) => csp.split(";").map((x) => x.trim()).find((x) => x.startsWith(k + " ")) || "";
  for (const h of ["https://commons.wikimedia.org", "https://upload.wikimedia.org", "https://thumb.wikimedia.org"]) { assert.ok(part("img-src").split(" ").includes(h), h); assert.ok(new URL(v.src).origin === "https://commons.wikimedia.org"); }
  assert.ok(!/wikimedia/.test(part("connect-src")) && !/wikimedia/.test(part("script-src")) && !/wikimedia/.test(part("default-src")));
});

test("매력과 평(D-154): 붙이기, 화면 값, 듣기 순서, 표가 없을 때", () => {
  const file = { format: "trip01-e5-highlights", generated: "2026-12-26", sources: [["https://www.a.example/x", "글 하나"], ["javascript:alert(1)", "나쁨"]], items: { [PRADO.id]: { t: "벨라스케스의 방", c: "그림이 많아요.", s: "붐빈다는 평이 있어요.", p: "아침에 가세요.", u: [0, 1], app: 1 } } };
  const [p] = applyHighlights([PRADO], file), v = charmView(p);
  assert.deepEqual(v, { title: "벨라스케스의 방", text: "그림이 많아요.", say: "붐빈다는 평이 있어요.", tip: "아침에 가세요.", links: [{ url: "https://www.a.example/x", label: "글 하나", site: "a.example" }], date: "2026-12-26" });
  assert.equal(PRADO.charm, undefined); assert.equal(placeLine(p).text, "벨라스케스의 방");
  assert.deepEqual(speechParts(p, null), ["프라도 미술관.", "벨라스케스의 방.", "그림이 많아요.", "붐빈다는 평이 있어요.", "아침에 가세요."]);
  assert.equal(applyHighlights([PRADO], null)[0], PRADO); assert.equal(charmView(PRADO), null);
  // 표의 이름은 한국어 이름이 없는 곳에만 붙는다
  const named = { ...file, items: { [PRADO.id]: { ...file.items[PRADO.id], n: "다른 이름" } } };
  assert.equal(applyHighlights([PRADO], named)[0].n.ko, "프라도 미술관");
  assert.deepEqual(applyHighlights([{ ...PRADO, n: { local: "Museo del Prado", ko_src: null } }], named)[0].n, { local: "Museo del Prado", ko: "다른 이름", ko_src: "generated" });
});
