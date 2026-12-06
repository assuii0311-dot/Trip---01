# 데이터 모델 초안

2단계 PoC 결과(`docs/02-poc-results.md`, `docs/02-poc-classification.md`)를 바탕으로 앱이 다룰 데이터의 개체, 필드, 출처를 정리한 초안이다. 확정은 E1 설계 문서(T-011)와 5단계 기술 설계에서 한다. "결정 필요"는 사용자 결정이 필요한 항목이다. 작성일 2026-10-21.

## 1. 구성 원칙

- 두 층으로 나눈다. 기준 데이터(개발 시점에 E1이 생성하는 읽기 전용 파일)와 여행 데이터(사용자가 만들고 E7이 여행 저장소에 동기화하는 파일, D-011).
- 기준 데이터의 모든 레코드는 출처와 라이선스를 갖는다(P-13). 같은 장소의 출처별 원본 값은 보존하고, 통합 값은 우선순위 규칙으로 고른다(P-14).
- 좌표 우선순위: OSM·Wikidata > Wikivoyage. 단일 출처 값은 신뢰도 표시를 둔다(review 6절).
- 분류는 복수 태그다(겸업 장소, review 6절).
- 한국어 명칭·설명은 데이터가 없으면 E5가 생성하고 생성 여부를 표시한다.

## 2. 기준 데이터 개체

### Region (지역)

| 필드 | 설명 | 출처 | 커버리지(사실) |
|---|---|---|---|
| region_id | 내부 ID | | |
| name_en, name_es, name_ko | 명칭 | Wikivoyage 지역 문서, Wikidata 라벨 | 영문 Wikivoyage 지역 59, 상위 8 |
| parent_region_id | 계층 | Wikivoyage isPartOf | 깊이 최대 5 |
| wikidata_qid, wikivoyage_page | 출처 키 | | |
| summary_sources | 요약 출처 텍스트 참조(Understand 절) | Wikivoyage | 지역·도시 491건 중 429건 |

### City (도시, 지자체)

| 필드 | 설명 | 출처 | 커버리지(사실) |
|---|---|---|---|
| city_id, wikidata_qid | 키 | Wikidata 지자체 | 8,414건 |
| name_local, name_es, name_en, name_ko | 명칭 | Wikidata 라벨, OSM place | es 99.5%, en 98.5%, ko 4.6%(인구 상위 50 도시 100%) |
| lat, lon | 중심 좌표 | Wikidata | 99.5% |
| population | 인구 | Wikidata | 8,213건 |
| region_id | 소속 지역 | Wikidata P131, Wikivoyage | 98.2% |
| wikivoyage_en, wikivoyage_es | 가이드 문서 | 사이트링크 | 영문 432 도시 중 359 연결 |
| stratum | 대도시 / 중소 관광 도시 / 데이터 빈약 소도시 / 기타 | 인구와 목록 수 기준 | 67 / 229 / 7,652 / 466 |
| lodging_density | 중심 3km 숙박 수, 구역별 숙박 수 | OSM | 중앙값 11곳 |
| price_profile | 숙박·식당 가격대 분포(저가·중가·고가 비율, 중앙값) | Wikivoyage Sleep·Eat | sleep 49%, eat 등급 56% |
| transit_feeds | 이용 가능한 GTFS 피드 목록 | Mobility Database, Renfe | 주요 도시 18건 |
| taxi_fare | 기본요금, km당, 최소 요금 | 도시 요금표(수동 입력) | 바르셀로나만 확인 |
| pageviews | 언어별 월평균 조회수 | Wikimedia 월간 덤프 | 도시 문서 대부분 |
| wv.lead | 소개 문장(가이드 문서 머리글의 앞 두 문장, 영문) | 영문 Wikivoyage | 가이드 문서가 있는 지자체 369곳과 섬 11곳 |
| focus | 취향 중심 범주(최대 2개, 숙박 제외 11개 범주) | E1 4절 16항 계산값(추정) | 후보 전체 |
| hl | 대표 명소 3곳의 ID와 이름 | E1 4절 16항 | 후보 전체 |
| dest | 여행지 목록 정보: tier(참고 등급 1~3), rank(순위), via(rank·unesco·island·manual), unesco(유네스코 장소 수), signals(세 신호 값). 목록 밖 후보는 null | E1 4절 15항 | 여행지 111곳 |
| island | 소속 섬의 ID(섬에 속한 지자체만) | OSM 섬 폴리곤 | 155곳 |
| kind, members, capital | 섬 레코드에만 있다. kind는 island, members는 소속 지자체 ID(인구 순), capital은 인구가 가장 많은 지자체. 나머지 필드는 도시와 같은 모양 | E1 4절 14항 | 섬 11곳 |

### Airport (공항, D-029)

| 필드 | 설명 | 출처 | 커버리지(사실, 2026-10-26) |
|---|---|---|---|
| id, iata, icao | 키(QID)와 공항 코드 | Wikidata P238·P239 | IATA 보유 항목 67건 중 공항 분류 60곳 안팎 |
| n.en, n.local, n.es, n.ko | 영문·현지어·스페인어·한국어 이름 | OSM name:en·name, Wikidata 라벨 | 한국어는 36건 |
| city.id, city.en, city.ko, city.guess | 소속 도시 ID와 영문·한국어 명칭, 추정 여부 | Wikidata P931(도시·섬), 없으면 20km 안 인구 2만 이상 도시 | P931 없음 9건 |
| lat, lon | 좌표 | OSM 우선, 없으면 Wikidata | 100% |
| pax, pax_year | 연 이용객과 연도 | Wikidata P3872 | 이용객 없음 17건 |
| osm, heliport | OSM ID, 헬리포트 여부 | OSM(wikidata 태그 일치), Wikidata 분류 | OSM 연결 33건 |

### 여행지 한국어 소개 (E5, D-032)

파일 `data/e5/destinations.json.gz`. 앱이 읽어 도시 레코드에 붙인다(ko 필드, 생성 이름은 n.ko와 n.ko_src=generated).

| 필드 | 설명 | 출처 | 커버리지(사실, 2026-11-14) |
|---|---|---|---|
| items.<id>.summary | 한국어 요약 2~3문장, 200자 이내 | 영문 Wikivoyage 가이드 머리글·Understand를 바탕으로 한 생성본 | 여행지 111곳 전부(평균 136자, 최대 179자) |
| items.<id>.name_ko | 생성한 한글 이름(한국어 이름이 없는 여행지만) | E5 4절 4항 | 17건 |
| items.<id>.sources, confidence, basis, generated | 출처 문서(제목, 언어, URL, 라이선스), 신뢰도(보통), 근거(text), 생성일 | E5 | 111건 |
| license, attribution | CC BY-SA 4.0과 화면 표기 문구 | D-021 ⑦ | |

### 장소 한국어 설명 (E5, D-033)

파일 `data/e5/places/<샤드>.json.gz`(샤드는 md5(장소 ID)의 앞 두 자리, 내용은 {장소 ID: 항목})와 `data/e5/index.json`. 앱은 색인을 먼저 읽고 장소 상세를 열 때 샤드를 읽는다.

| 필드 | 설명 | 출처 | 커버리지(사실, 2026-11-14) |
|---|---|---|---|
| summary | 한국어 요약, 200자 이내 | Wikivoyage 목록 본문, 위키백과 머리 문단, Wikidata 설명을 바탕으로 한 생성본 | 대표 모수 30곳(평균 122자) |
| detail | 상세 단락 목록(2~4개, 합계 1,200자 이내). 출처가 짧으면 빈 목록 | 같음 | 13곳(평균 352자) |
| name_ko | 생성한 한글 이름(한국어 이름이 없는 장소만). 색인의 names에도 들어간다 | E5 4절 4항 | 27곳 |
| confidence, source_count, basis | 신뢰도(글 출처 2종이면 높음, 1종이면 보통), 글 출처 종류 수, 근거(text) | E5 4절 9항 | 높음 7, 보통 23 |
| sources, attribution, generated | 출처 목록(종류, 언어, 문서 제목, 라이선스, URL), 화면 표기 문구, 생성일 | D-021 ⑦ | 30곳 |
| index.json: place_shards, names, places | 설명이 있는 샤드 목록, 생성한 한글 이름, 장소 수 | E5 | 샤드 5개 |
| lines.json.gz: lines.<id> | 한 줄 설명(요약의 첫 문장). 목록 카드와 여행지 카드의 대표 명소에 쓴다(D-039) | E5 | 30곳 |

### Place (장소)

| 필드 | 설명 | 출처 | 커버리지(사실) |
|---|---|---|---|
| place_id | 내부 ID | | 통합 후 규모는 E1에서 산정. 원천 Wikidata 133,362, OSM 646,875, Wikivoyage 목록 11,626 |
| source_keys | {wikidata: QID, osm: 유형+ID, wikivoyage: 언어+문서+목록 번호} | | |
| crossval_status | 일치 / 불일치 / 단일 출처 | C 단계 규칙 | 검수 좌표 정확도 23/36 |
| verified | 검증 여부(단일 출처이고 사이트링크·조회수 없음이면 false) | 규칙 | 구글 미존재 5/36 |
| city_id, region_id | 소속 | 좌표 → 지자체 | |
| name_local, name_es, name_ca, name_eu, name_gl, name_en | 명칭 | OSM name·name:*, Wikidata 라벨, Wikivoyage | OSM name 87.9%, en 라벨 77.9% |
| name_ko, name_ko_source | 한국어 명칭과 출처(wikidata / kowiki / generated) | Wikidata ko, 한국어 위키백과, E5 | ko 라벨 0.7% |
| lat, lon, coord_source, coord_confidence | 좌표와 출처, 신뢰도 | 우선순위 규칙 | Wikidata 94.9% |
| categories[] | 상위 범주 태그(복수) | OSM 태그·Wikivoyage 유형·Wikidata 클래스 대응표(E1) | 분류 정확도 29/36 |
| heritage | 문화유산 지정 종류 | Wikidata P1435 | 26.5% |
| opening_hours, hours_source, hours_reference_only | 영업시간(참고값) | OSM, Wikivoyage | 박물관 21.6%, 식당 15.3%, 명소 5.5% |
| price_eur, price_raw, is_free, price_tier, price_source | 입장료·가격 | Wikivoyage price, OSM fee·charge | see 31.2% 숫자, 무료 17.9% |
| description_sources[] | {출처, 언어, 텍스트 또는 참조, 라이선스} | Wikivoyage content(CC BY-SA), 위키백과 발췌, Wikidata 설명 | see 87.6% |
| description_ko_summary, description_ko_detail, generated_from | 한국어 설명(E5 생성)과 생성 근거 | E5 | 생성 전 0 |
| reservation_hint, reservation_rule | 예약 필요 추정과 적용 규칙 | E2 규칙 | 직접 데이터 2.6% |
| popularity | 사이트링크 수, 언어별 월평균 조회수, 해외 대표 명소 점수(P-17) | Wikidata, 페이지뷰 | 조회수 있는 문서 19,049 |
| links | 구글맵 좌표 링크, 명칭 검색 링크, 공식 웹사이트 | 생성, OSM website 6.8% | |
| attribution | 출처 표기 문자열 | P-13 | 전 레코드 |

### Transit (대중교통, 사다리 B 단계)

| 개체 | 필드 | 출처 | 비고 |
|---|---|---|---|
| Feed | feed_id, 운영사, 라이선스·표기 문구, 유효 기간, 요금 파일 유무, 다운로드 주소 | Mobility Database, Renfe, NAP | 복사본 유효 기간 만료 주의 |
| Stop | stop_id, 명칭, 좌표, 수단 | GTFS stops | |
| Route | route_id, 명칭, 수단(route_type), 정류장 순서, 평균 속도 | GTFS routes·trips·stop_times | 시간표 자체는 보관하지 않음(결정 필요: A 단계 채택 시 보관) |
| Fare | 요금 구간과 금액 | GTFS fare_attributes(CRTM, 메트로 빌바오) | 7/26 피드 |

### Travel (이동 시간, E3)

| 개체 | 필드 | 출처 | 비고 |
|---|---|---|---|
| RouteCache | 출발·도착 place_id, 수단(도보·차량·자전거), 거리, 시간, 계산 시점 | 로컬 경로 엔진(개발 시점 사전 계산) | 결정 필요: 사전 계산 범위(도시 안 후보 쌍 전부 vs 선택 장소만 실행 시 계산). 60×60 도보 행렬 2.2초 |
| IntercityMatrix | 도시 쌍별 차량 시간·거리, 기차 소요 시간(Renfe GTFS 최단 운행) | 로컬 엔진, GTFS | 25×25 차량 5초 |
| IslandLink | 섬 구간의 항공·페리 존재 여부와 외부 링크 | OpenFlights, OSM ferry | 시간표 없음 |

## 3. 여행 데이터 개체 (E7 동기화 대상)

| 개체 | 필드 | 비고 |
|---|---|---|
| Trip | 여행 이름(name, 선택. 비우거나 없으면 화면이 "마드리드 외 4곳 · 10일"처럼 자동 이름을 붙인다. D-078 E1, 이 칸이 없는 예전 저장 데이터·공유 링크도 그대로 읽는다), 기간, 여행지 목록(도시 또는 섬의 ID. D-030), 공항, 출발·도착 시각, 인원, 여행 형태(R-02), 취향(R-03), 버전, Key 해시 | R-01 ~ R-03 |
| Selection | 선택 장소 place_id 목록, 직접 추가 장소(명칭·좌표) | R-07 |
| Day / Item | 날짜, 순서, place_id, 시작·종료 예정 시각, 이동 수단, 확인 상태(영업시간 확인 등), 메모 | R-08, R-14 |
| Lodging | 도시, 일수, 지역, 예약 정보 | R-10, R-19 |
| Proposal | id(시각-작성자), author, created, kind(add·remove·move·dwell·memo), target{placeId, name, date}, value{date, from, minutes}, memo, status(pending·approved·rejected), decided{by, at, note}, base(작성 시점의 본문 버전). 파일은 `proposals/<id>.json.enc`(D-034) | R-23 |
| Note | 승인된 메모 제안: id, placeId, date, text, by, at. 본문의 plan.notes에 둔다 | R-23 |
| CostEstimate | 항목별 범위와 근거 | R-26 |
| Export | KML·CSV·경로 링크 생성 기록 | R-27 |

암호화 단위와 파일 분할은 E7 설계에서 정한다(D-011).

## 4. 규모와 배포 방식 (결정 필요)

- 사실: 원천 장소 수는 통합 전 약 79만 건이다. 브라우저 앱이 전체를 한 번에 읽는 것은 비현실적이다(추정).
- 제안: 장소를 등급으로 나눈다. 1등급은 Wikivoyage 수록 또는 문화유산 지정 또는 사이트링크 보유(추정 약 6만 건), 2등급은 나머지 OSM 장소(식당·카페·상점 등)로 도시별 파일로 분할해 필요할 때 읽는다. 등급 기준과 파일 크기는 E1 설계에서 산정한다.
- 기준 데이터는 앱 저장소(GitHub Pages)에 정적 파일로 두고, 여행 데이터만 여행 저장소에 둔다(D-011).

## 5. 라이선스와 표기

| 데이터 | 라이선스 | 표기 방식(앱) |
|---|---|---|
| Wikidata | CC0 | 출처 표기 권장 |
| Wikivoyage | CC BY-SA 4.0 | 출처 링크. 파생 설명은 동일 라이선스 공유 조건 검토 필요(결정 필요) |
| OSM | ODbL | "© OpenStreetMap contributors". 파생 DB 공개 조건 검토 필요 |
| Renfe | CC BY 4.0 | 출처 표기 |
| MITRAMS(NAP) 피드 | MITRAMS 공개 데이터 라이선스 | 출처 표기 + "Powered by MITRAMS" 링크 |
| CRTM | CRTM 라이선스 | 출처 표기 |
| Wikimedia 페이지뷰 | CC0 | |
| OpenFlights | ODbL | 출처 표기 |

## 6. 미확정 사항

- 통합 장소 수와 등급 기준(E1).
- 경로 사전 계산 범위와 실행 시 계산 여부(E3). 로컬 엔진은 개발 환경에서만 돌고 앱에는 결과 파일만 들어간다(추정).
- 대중교통 A 단계 채택 여부(Transitous 결정).
- 파생 데이터의 공유 조건(Wikivoyage CC BY-SA, OSM ODbL) 적용 방식.
- 여행 데이터의 암호화 단위와 파일 분할(E7).
