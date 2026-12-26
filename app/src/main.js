// 부팅: 기준 데이터 읽기 → App 렌더. 실패하면 원인을 화면에 보인다.
// 화면은 2판(ui2/app2.js)뿐이다(T-083: 1판 화면 코드와 ?ui=1 분기를 지웠다. 예전 주소의 ?ui=1은 읽지 않고 2판을 연다).
// 화면 코드는 데이터와 함께 받는다.
import { h, render } from "./lib.js";
import { makeLoader, withoutPlaces, withRows } from "./data/loader.js";
import { applyDestinationKo, applyNorecHl, applyCityNames, applyAlias } from "./data/dest.js";
import { withAirportSea } from "./engines/e3.js";
import { applyPlaceKo, applyPlaceNames, applyNorec, applyStay, applyGroup, applyKeep, applyBoost, applyHighlights, boostAdded } from "./data/places.js";

const root = document.getElementById("app");
const loader = makeLoader("data/");
const appModule = import("./ui2/app2.js").then((m) => m.App2);
appModule.catch(() => {}); // 실패는 아래에서 데이터를 다 읽은 뒤 화면에 보인다
(async () => {
  try {
    const [attribution, cities0, categoriesFile, airports, tier1raw, regions, e5, e5Index, e5Lines, norec, stay, group, keep, boost, e5Names, areas, alias, highlights] = await Promise.all([loader.attribution(), loader.cities(), loader.categories(), loader.airports(), loader.tier1(), loader.regions().catch(() => []), loader.e5Destinations().catch(() => null), loader.e5Index().catch(() => null), loader.e5Lines().catch(() => null), loader.norec().catch(() => null), loader.stay().catch(() => null), loader.group().catch(() => null), loader.keep().catch(() => null), loader.boost().catch(() => null), loader.e5Names().catch(() => null), loader.areas().catch(() => null), loader.alias().catch(() => null), loader.e5Highlights().catch(() => null)]);
    // 여행지 한국어 소개와 생성 이름(E5). 파일이 없으면 영문 소개를 그대로 쓴다. 대표 명소는 추천 제외 표에 맞춰 바꿔 끼운다(D-092)
    // 지자체 이름 표(E5 4절 15항, D-130)는 여행지 소개의 생성 이름이 붙은 뒤에, 아직 한국어 이름이 없는 지자체에만 붙인다
    // 다른 표기 표(E1 4절 24항, D-137)는 맨 뒤에 붙인다. 찾기에만 쓰는 이름이라 다른 표의 결과를 바꾸지 않는다
    const cities = applyHighlights(applyAlias(applyCityNames(applyNorecHl(applyDestinationKo(cities0, e5), norec), e5Names), alias, "cities"), highlights);
    // 장소의 생성 한글 이름과 한 줄 설명(E5), 추천 보강 표(E1 4절 22항, D-124), 이름과 한 줄 표(E5 4절 14항, D-126), 추천 제외 표(E1 4절 18항, D-090), 머무는 시간 검수 표(E1 4절 19항, D-098), 한 덩어리 검수 표(E1 4절 20항, D-118), 추천 유지 표(E1 4절 21항, D-120). 파일이 없으면 그대로 쓴다
    // 추천 보강 표는 관심도를 넣고 2등급의 몇 곳을 목록에 더하므로 다른 표보다 먼저 붙인다(그 곳들도 다른 표의 줄이 될 수 있다)
    // 이름과 한 줄 표는 생성 이름(E5 색인)과 보강 표의 이름이 붙은 뒤에, 아직 한국어 이름이 없는 곳에만 붙인다
    const tier1 = applyHighlights(applyAlias(applyKeep(applyGroup(applyStay(applyNorec(applyPlaceNames(applyBoost(applyPlaceKo(tier1raw, e5Index, e5Lines), boost), e5Names), norec), stay), group), keep), alias, "places"), highlights); // 매력과 평(E5 4절 16항, D-154)은 맨 뒤에 붙인다
    const data = { attribution, cities, categories: categoriesFile.categories, airports: withAirportSea(airports, cities), tier1, regions, e5Index, e5Lines, areas, tier2cache: new Map() }; // areas: 지역 이름 표(E1 4절 23항, D-130). 없으면 null
    let AppView;
    try { AppView = await appModule; } catch (e) {
      root.innerHTML = `<div class="boot">화면을 읽지 못했습니다. ${String(e.message || e)}</div>`;
      return;
    }
    render(h(AppView, { data, loader: withRows(withoutPlaces(loader, boostAdded(boost)), (rows) => applyHighlights(rows, highlights)) }), root); // 1등급 목록에 올린 곳은 도시 파일에서 뺀다
  } catch (e) {
    root.innerHTML = `<div class="boot">데이터를 읽지 못했습니다. ${String(e.message || e)}<br><span class="note">기준 데이터(data/)가 배포되어 있는지 확인하세요.</span></div>`;
  }
})();
