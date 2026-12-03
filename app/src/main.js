// 부팅: 기준 데이터 읽기 → App 렌더. 실패하면 원인을 화면에 보인다.
// 화면 판(T-078 10단계, docs/03-screen-flow.md 2판 4.1): 기본은 2판 화면(ui2/app2.js). 주소에 ?ui=1이 있을 때만 1판 화면(ui/app.js)을 그린다.
// 1판 코드는 지우기를 따로 승인받을 때까지 둔다. 고른 판의 코드만 읽고(데이터와 함께 받는다), 데이터는 두 판이 같게 읽는다.
import { h, render } from "./lib.js";
import { makeLoader } from "./data/loader.js";
import { applyDestinationKo } from "./data/dest.js";
import { applyPlaceKo } from "./data/places.js";

const root = document.getElementById("app");
const loader = makeLoader("data/");
const ui1 = (() => { try { return new URLSearchParams(location.search).get("ui") === "1"; } catch { return false; } })();
const appModule = ui1 ? import("./ui/app.js").then((m) => m.App) : import("./ui2/app2.js").then((m) => m.App2);
appModule.catch(() => {}); // 실패는 아래에서 데이터를 다 읽은 뒤 화면에 보인다
(async () => {
  try {
    const [attribution, cities0, categoriesFile, airports, tier1raw, regions, e5, e5Index, e5Lines] = await Promise.all([loader.attribution(), loader.cities(), loader.categories(), loader.airports(), loader.tier1(), loader.regions().catch(() => []), loader.e5Destinations().catch(() => null), loader.e5Index().catch(() => null), loader.e5Lines().catch(() => null)]);
    const cities = applyDestinationKo(cities0, e5); // 여행지 한국어 소개와 생성 이름(E5). 파일이 없으면 영문 소개를 그대로 쓴다
    const tier1 = applyPlaceKo(tier1raw, e5Index, e5Lines); // 장소의 생성 한글 이름과 한 줄 설명(E5). 파일이 없으면 그대로 쓴다
    const data = { attribution, cities, categories: categoriesFile.categories, airports, tier1, regions, e5Index, e5Lines, tier2cache: new Map() };
    let AppView;
    try { AppView = await appModule; } catch (e) {
      const other = ui1 ? "주소에서 ?ui=1을 빼면 새 화면(2판)이 열립니다." : "주소에 ?ui=1을 붙이면 예전 화면(1판)이 열립니다.";
      root.innerHTML = `<div class="boot">${ui1 ? "1판" : "2판"} 화면을 읽지 못했습니다. ${String(e.message || e)}<br><span class="note">${other}</span></div>`;
      return;
    }
    render(h(AppView, { data, loader }), root);
  } catch (e) {
    root.innerHTML = `<div class="boot">데이터를 읽지 못했습니다. ${String(e.message || e)}<br><span class="note">기준 데이터(data/)가 배포되어 있는지 확인하세요.</span></div>`;
  }
})();
