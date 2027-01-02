# 파이프라인 (E1 데이터 수집·정규화, 이후 E3 사전 계산·E5 생성 보조)

설계 기준: `docs/engines/E1-data-pipeline.md`(설계 동의 D-023). 실행 환경은 저장소 밖 Python 3.13 가상환경이며 패키지는 `pipeline/requirements.txt`.

## 실행 순서 (E1)

원시 데이터는 저장소 밖 `<데이터 루트>`에 둔다(D-016). PoC 단계의 수집 결과(`poc/` 스크립트 산출)를 그대로 쓴다.

```
# 0) 원시 데이터: <루트>/wikidata/*.jsonl, P1435.jsonl, sitelinks.jsonl (poc/wikidata_*.py), <루트>/osm/out/pois.jsonl (poc/osm_extract.py)
#    순서: wikidata_collect.py collect → wikidata_heritage.py → osm_extract.py → wikivoyage_parse.py(영문, <루트>/wikivoyage_en/out) → wikidata_sitelinks.py
#    wikidata_collect.py는 받지 못한 클래스가 있으면 끝에 알리고 종료 코드 1로 끝난다. 그 클래스만 collect-one으로 다시 받는다
#    받은 뒤 counts 모드의 클래스별 건수와 받은 파일의 고유 QID 수를 견주어 빠진 것이 없는지 본다(2026-11-22: 34개 클래스 일치)
#    OSM은 스페인 추출본과 카나리아 추출본 두 개다(D-031). 카나리아는 poc/osm_extract.py <canarias.osm.pbf> <루트>/osm_canarias/out 으로 따로 뽑는다
#    수집 질의에서 빠진 지자체(config.MUNICIPALITY_SUPPLEMENT, 세우타)는 하나씩 받아 지자체 파일에 보탠다. 그 뒤 3)과 5)를 돌려야 이름과 조회수가 채워진다
<venv>/bin/python -I pipeline/run.py e1.wikidata_supplement <루트>/wikidata
# 1) Wikivoyage 전체 필드 추출 (약 2분)
<venv>/bin/python -I pipeline/run.py e1.wikivoyage en <enwikivoyage 덤프.bz2> <루트>/e1/wv_en
<venv>/bin/python -I pipeline/run.py e1.wikivoyage es <eswikivoyage 덤프.bz2> <루트>/e1/wv_es
# 2) 행정 경계 (약 4분, 메모리 1GB)
<venv>/bin/python -I pipeline/e1/osm_boundaries.py <spain.osm.pbf> <루트>/e1/boundaries.jsonl
<venv>/bin/python -I pipeline/e1/osm_boundaries.py <canarias.osm.pbf> <루트>/e1/boundaries_canarias.jsonl
#    추출본에서 경계선이 잘려 다각형으로 조립되지 않은 스페인 지자체(세우타)는 경계선 점들의 볼록 껍질로 보탠다(근사, 레코드에 approx. 약 5분 더 걸린다)
# 3) 라벨·설명·위키 제목 (SPARQL, 100개 묶음 초당 1회, 약 25분. 중단 후 재개 가능)
<venv>/bin/python -I pipeline/e1/wikidata_labels.py <루트>/wikidata <루트>/e1/labels.jsonl
# 3-1) 공통 라벨(mul): 스페인어나 영어 라벨이 없는 항목의 공통 라벨을 받는다(200개 묶음, 약 10분. 중단 후 재개 가능). 6)의 --mul로 넘기면 이름의 빈칸을 채운다(D-066)
<venv>/bin/python -I pipeline/run.py e1.wikidata_mul <루트>/wikidata <루트>/e1/labels.jsonl <루트>/e1/labels_mul.jsonl
# 4) 공항(D-029)과 섬(D-030). 섬 폴리곤은 스페인 추출본과 카나리아 추출본에서 따로 뽑는다(openstreetmap.fr 스페인 추출본에 카나리아 제도가 없다)
<venv>/bin/python -I pipeline/run.py e1.airports <루트>/e1/airports_wd.jsonl
<venv>/bin/python -I pipeline/e1/osm_islands.py <spain.osm.pbf> <루트>/e1/islands_osm.jsonl            # 약 2분 30초
<venv>/bin/python -I pipeline/e1/osm_islands.py <canarias.osm.pbf> <루트>/e1/islands_osm_canarias.jsonl
<venv>/bin/python -I pipeline/run.py e1.islands <루트>/e1/islands_wd.jsonl <루트>/e1/islands_osm.jsonl <루트>/e1/islands_osm_canarias.jsonl
# 5) 페이지뷰 월평균 (월간 덤프 하나당 약 20분). 섬 문서 제목(islands_wd.jsonl)도 함께 넣는다
<venv>/bin/python -I pipeline/run.py e1.pageviews <루트>/e1/views.jsonl <루트>/wikidata/sitelinks.jsonl <루트>/e1/labels.jsonl <루트>/e1/islands_wd.jsonl -- <덤프1.bz2> <덤프2.bz2> ...
# 6) 통합과 파일 생성 (전체 약 5분). --bbox S,W,N,E 로 범위를 줄여 시험할 수 있다
<venv>/bin/python -I pipeline/run.py e1.build <루트> data --labels <루트>/e1/labels.jsonl --mul <루트>/e1/labels_mul.jsonl --views <루트>/e1/views.jsonl \
  --boundaries <루트>/e1/boundaries.jsonl <루트>/e1/boundaries_canarias.jsonl --osm-extra <루트>/osm_canarias/out/pois.jsonl \
  --airports <루트>/e1/airports_wd.jsonl --islands <루트>/e1/islands_osm.jsonl <루트>/e1/islands_osm_canarias.jsonl --islands-wd <루트>/e1/islands_wd.jsonl
#    보정 표(pipeline/e1/fixes.json, E1 4절 17항)는 기본으로 적용된다(--fixes로 다른 파일을 줄 수 있다). 적용한 수와 표에만 있는 ID는 crossval_report.json의 fixes에 적힌다
#    묶기 규칙 M1 ~ M8(E1 4절 4항)은 기본으로 모두 켠다. --rules M1,M3 처럼 일부만 켜거나 --rules none으로 끌 수 있다(시험과 진단용)
#    압축 파일은 머리말의 시각을 고정해 쓴다. 같은 입력이면 파일의 바이트까지 같다
# 7) 여행지 목록 검수표(D-030). 검수 결과는 pipeline/e1/config.py의 DEST_OVERRIDES에 반영하고 6)을 다시 돌린다
python3 -I scripts/destinations_report.py data/cities.json.gz data/regions.json.gz data/airports.json.gz <출력.md> [data/e5/destinations.json.gz]
#    원시 데이터가 없어 6)을 다시 돌릴 수 없을 때(D-164): 보정표의 포함(include)만 이미 만든 도시 파일에 적용한다. 순위를 같은 규칙으로 다시 매겨 넣고, 다른 레코드는 바이트까지 그대로 둔다
#    이미 여행지인 곳의 순위가 다시 매긴 값과 다르거나, 보정표에 제외·등급 고정이 있거나, 넣을 수 없는 ID(가이드 문서 없음, 섬 소속, 없는 ID)가 있으면 쓰지 않고 종료 코드 1로 끝난다
#    보고서(crossval_report.json)의 여행지 수와 도시 파일 크기도 고친다. --check는 쓰지 않고 무엇이 바뀔지만 알린다
<venv>/bin/python -I pipeline/run.py e1.destpatch [--cities data/cities.json.gz] [--tier1 data/places_tier1.json.gz] [--report data/crossval_report.json] [--check]
# 8) 추천 제외 표(pipeline/e1/norec.json, E1 4절 18항, D-090). 표를 고친 뒤 이것만 돌린다. 6)을 다시 돌리지 않는다
#    표의 줄을 data/norec.json으로 내보낸다(ID 순, 같은 표면 같은 파일). 1등급 자료에 없는 ID는 건너뛰어 알리고, 잘못된 줄이나 겹친 ID가 있으면 종료 코드 1로 끝난다
#    대표 명소에 제외 장소가 든 도시는 같은 규칙으로 대표 명소를 다시 골라 같은 파일의 hl에 적는다(D-092. 도시 파일은 바꾸지 않는다). 규칙을 다시 돌린 결과가 도시 파일과 다른 도시가 있으면 hl_mismatch로 알리고 종료 코드 1로 끝난다
<venv>/bin/python -I pipeline/run.py e1.norec
#    검수 범위(여행지마다 인기 상위 20곳과 대표 명소)와 아직 검수하지 않은 곳의 수. 6)을 다시 돌린 뒤 새로 범위에 든 곳을 찾을 때 쓴다
node scripts/norec_scope.mjs [--top 20] [--out 목록.jsonl]
# 9) 머무는 시간 검수 표(pipeline/e1/stay.json, E1 4절 19항, D-098). 표를 고친 뒤 이것만 돌린다. 6)을 다시 돌리지 않는다
#    표의 줄을 data/stay.json으로 내보낸다(장소 ID → 분, ID 순, 같은 표면 같은 파일). 1등급 자료에 없는 ID는 건너뛰어 알리고, 잘못된 줄이나 겹친 ID가 있으면 종료 코드 1로 끝난다
<venv>/bin/python -I pipeline/run.py e1.stay
#    검수 범위(여행지 111곳의 기본 추천 3일·하루 6곳 가운데 사이트링크 30개 이상)와 아직 검수하지 않은 곳의 수
node scripts/stay_scope.mjs [--min-sl 30] [--out 목록.jsonl]
# 10) 한 덩어리 검수 표(pipeline/e1/group.json, E1 4절 20항, D-118). 표를 고친 뒤 이것만 돌린다. 6)을 다시 돌리지 않는다
#    표의 줄을 data/group.json으로 내보낸다(안쪽 장소 ID → 큰 장소 ID와 "함께 보는 곳"인 안쪽 장소 ID 목록, ID 순, 같은 표면 같은 파일). 1등급 자료에 없는 ID는 건너뛰어 알리고, 잘못된 줄·겹친 ID·두 겹인 줄이 있으면 종료 코드 1로 끝난다
<venv>/bin/python -I pipeline/run.py e1.group
#    검수 범위의 큰 장소(머무는 시간 표의 검수한 곳)마다 가까이 있으면서 추천에 나올 수 있는 곳을 적는다. 표에 넣을 후보를 읽을 때 쓴다
node scripts/group_scope.mjs [--radius 300] [--max 16] [큰 장소 ID ...]
# 11) 추천 유지 표(pipeline/e1/keep.json, E1 4절 21항, D-120). 표를 고친 뒤 이것만 돌린다. 6)을 다시 돌리지 않는다
#    표의 줄을 data/keep.json으로 내보낸다(장소 ID 목록, ID 순, 같은 표면 같은 파일). 1등급 자료에 없는 ID는 건너뛰어 알리고, 잘못된 줄이나 겹친 ID가 있으면 종료 코드 1
<venv>/bin/python -I pipeline/run.py e1.keep
#    검수 범위(종류 규칙이 언제나 빼는 곳 가운데 규칙이 없다면 여행지 기본 추천 30곳에 들 곳)와 표에 적힌 곳
node scripts/keep_scope.mjs [--top 30]
# 12) 추천 보강 표(pipeline/e1/boost.json, E1 4절 22항, D-124). 표를 고친 뒤 이것을 돌리고, 이어서 10)을 돌린다(한 덩어리 표가 이 표로 올린 곳을 줄로 쓸 수 있다). 6)을 다시 돌리지 않는다
#    표의 줄을 data/boost.json으로 내보낸다(장소 ID → Wikidata 항목과 관심도, 2등급 도시 파일에서 1등급 목록으로 올릴 장소의 레코드. ID 순, 같은 표면 같은 파일). 네트워크를 쓰지 않는다: 사이트링크 수와 조회수는 표를 적을 때 받아 적는다(받는 곳은 E1 4절 22항)
#    장소 파일에 없는 ID, 이미 1등급 장소인 항목, 이미 1등급에 있는 tier2 줄은 건너뛰어 알리고, 잘못된 줄이나 겹친 ID·항목이 있으면 종료 코드 1
<venv>/bin/python -I pipeline/run.py e1.boost
#    검수 범위(여행지 111곳의 1등급 볼거리 가운데 Wikivoyage에 실렸는데 사이트링크가 0인 곳)의 여행지별 수와, 표의 줄이 기본 추천에서 놓이는 자리(보강 전·후)
node scripts/boost_scope.mjs [--list]
```

`pipeline/run.py`는 격리 모드(`-I`)에서 패키지를 찾기 위한 실행기다.

## 실행 순서 (E3 도보 쌍)

경로 타일은 추출본별로 만든다(`poc/README.md`의 로컬 경로 엔진 실행 방법). 도보 쌍은 타일마다 지역을 나눠 계산한다. 2026-11-25에는 pyvalhalla 3.9.3으로 타일을 만들었다(스페인 추출본 약 7분, 타일 1,769개 2.1GB. 도보 쌍 전체는 본토 약 16분, 카나리아 14초). 계산은 `data/travel`의 사본에 하고 내용이 달라진 파일만 반영한다(도보 쌍 파일은 압축 머리말의 시각 때문에 내용이 같아도 바이트가 달라진다).

```
# 본토·발레아레스: 스페인 추출본 타일. 일부 도시만 다시 계산하려면 --cities ID,ID,...
<venv>/bin/python -I pipeline/run.py e3.intracity <스페인 타일> data/places_tier1.json.gz --out data/travel --bbox 35,-10,44.5,5
# 카나리아: 카나리아 추출본 타일
<venv>/bin/python -I pipeline/run.py e3.intracity <카나리아 타일> data/places_tier1.json.gz --out data/travel --bbox 27,-19,30,-13
```

대상 장소가 2곳 미만이 된 도시는 건너뛰되, 예전 파일이 남아 있으면 빈 쌍으로 다시 쓴다.

## 실행 순서 (E3 도시 간 행렬: 차량과 기차, T-060)

차량 행렬은 경로 타일로, 기차의 소요 시간과 하루 운행 수는 Renfe GTFS 2개(장거리, 광역)로 계산한다(E3 4절 5항, D-055). 주의(2026-11-25, T-068): 지금 저장소의 행렬은 2026-10-25에 고른 도시 93곳의 차량 행렬을 다시 쓰고 있다. 전체를 다시 계산하면 대상 도시가 75곳으로 바뀌고, pyvalhalla 3.9.3에서는 행렬 요청이 연결되지 않은 지역 오류로 멈춘다. 고치기 전에는 `--reuse`(기차만)로 돌린다. GTFS zip은 저장소 밖에 받는다(`poc/gtfs_inspect.py`의 주소).

```
# 전체(차량 행렬 + 기차): 스페인 추출본 타일이 필요하다
<venv>/bin/python -I pipeline/run.py e3.intercity <스페인 타일> data/cities.json.gz data/airports.json.gz <광역 zip> <장거리 zip> --out data/travel
# 기차만: 기존 파일의 도시 목록과 차량 행렬을 그대로 쓰고 기차 값만 다시 계산한다(타일이 없을 때). 기존 파일은 사본을 넘긴다
<venv>/bin/python -I pipeline/run.py e3.intercity <광역 zip> <장거리 zip> --reuse <기존 intercity.json.gz의 사본> --out data/travel# 여행지 보태기(D-135): 기존 도시끼리의 값은 그대로 두고, 여행지 목록의 본토 도시를 표 뒤에 붙여 그 도시가 낀 쌍의 기차 값만 계산한다. 붙인 도시의 차량 값은 비워 둔다
<venv>/bin/python -I pipeline/run.py e3.intercity <광역 zip> <장거리 zip> --reuse <기존 intercity.json.gz의 사본> --add data/cities.json.gz --out data/travel
```

지금 저장소의 파일은 2026-12-25에 여행지 보태기로 만든 것이다: 도시 93곳(차량 행렬 2026-10-25, 기차 기준 2026-11-16·17부터 28일) 뒤에 여행지 57곳(기차 기준 2026-12-23·24부터 28일)을 붙였다. 붙인 부분의 기준은 `train_basis.added`에 있다. 붙인 쌍에는 규칙 셋이 더 들어간다(E3 4절 5항): 붙인 도시의 역 반경 8km, 20km 미만 구간의 시속 120km 초과 기록 버리기, 역까지 가는 거리가 기차 구간보다 긴 역 조합 버리기. 직통 기차 값이 생긴 곳은 57곳 가운데 35곳, 붙인 쌍은 553개(방향별)다. 이미 붙인 파일을 `--reuse`로 넘겨 `--add`를 다시 돌리면 앞의 93곳은 그대로 두고 붙인 부분만 새 자료로 다시 계산한다.


광역 자료는 매일 다시 만들어지는 30일치라서 받은 날에 따라 하루 운행 수가 조금씩 달라진다. 같은 zip으로는 같은 바이트가 나온다. 기준(자료의 첫날, 평균 기간)은 출력의 `train_basis`에 적힌다.

## 실행 순서 (E3 섬 안 차량 행렬, T-048)

섬 여행지마다 소속 지자체 중심 사이의 차량 시간을 계산한다. 타일이 덮지 않는 섬은 건너뛴다.

```
# 카나리아 섬: 카나리아 추출본 타일
<venv>/bin/python -I pipeline/run.py e3.island <카나리아 타일> data/cities.json.gz --out data/travel
# 발레아레스 섬: 스페인 추출본 타일(또는 발레아레스 범위만 잘라 만든 타일). 섬 ID를 지정할 수 있다
<venv>/bin/python -I pipeline/run.py e3.island <스페인 타일> data/cities.json.gz --out data/travel --islands Q8828,Q52636,Q52631,Q31916364
```

출력은 `data/travel/island_<섬 ID>.json.gz`다.

## 실행 순서 (E5 여행지 한국어 소개)

생성은 개발 세션에서 하고(E5 4절 2항) 결과를 `pipeline/e5/content/destinations_ko.jsonl`에 둔다. 아래 명령은 검증과 내보내기만 한다.

```
# 새로 생성했거나 출처와 다시 대조한 뒤에는 --stamp로 출처 해시를 적는다. 검증 실패나 낡은 항목이 있으면 종료 코드 1
<venv>/bin/python -I pipeline/run.py e5.destinations pipeline/e5/content/destinations_ko.jsonl data/cities.json.gz <루트>/e1/wv_en/pages.jsonl --out data/e5/destinations.json.gz --food pipeline/e5/content/destinations_food_ko.jsonl --food-sections <루트>/e1/food_sections.jsonl [--stamp] [--stamp-food]
```

`--food`는 여행지 대표 음식 한 줄(E5 4절 12항, D-046)을 함께 내보낸다. 출처는 pages.jsonl의 `eat`(먹거리 절)이므로 `e1.wikivoyage`를 먼저 돌려 둔다. 내용 파일의 `terms`(출처에 적힌 음식 표기)가 먹거리 절에 없으면 그 줄은 내보내지 않는다. `--stamp-food`는 먹거리 절의 해시를 다시 적는다(새로 생성했거나 출처와 다시 대조한 뒤에만).

영문 가이드에 음식 이름이 없는 여행지는 스페인어 위키백과의 요리 절과 스페인어 위키보이지의 먹거리 절을 출처로 쓴다(D-062). 그 절은 아래 명령으로 먼저 받는다(문서 원문을 5개씩 묶어 받는다. 약 4분, 식별 UA, 429를 받으면 Retry-After만큼 쉰다). 받은 글은 저장소에 넣지 않는다.

```
<venv>/bin/python -I pipeline/run.py e1.food_sections data/cities.json.gz <루트>/e1/food_sections.jsonl --skip pipeline/e5/content/destinations_food_ko.jsonl
```

`--skip`은 영문 가이드 출처의 줄이 이미 있는 여행지를 대상에서 뺀다. 가이드 중간 파일(`pages.jsonl`)은 2026-10-01자 enwikivoyage 덤프로 만든 것이어야 저장소의 내용 파일과 출처 해시가 맞는다(2026-11-01자 덤프로는 소개 4건과 대표 음식 1건이 "낡음"으로 걸린다. 2026-11-22 확인).

가이드 중간 파일이 없을 때 여행지 한 곳의 소개만 더하기(E5 4절 8항, D-164). 이미 내보낸 항목은 그대로 두고 새 줄만 검증한다. 이미 내보낸 여행지의 줄을 고쳤으면 이 방식으로는 내보내지 않는다(종료 코드 1).

```
# 1) 문서 한 건의 원문 받기(식별 UA, 요청 1회). --before로 그 날짜 이전의 마지막 판을 받는다(저장소의 다른 줄은 2026-10-01자 덤프가 출처다)
<venv>/bin/python -I poc/wikivoyage_page.py en Frigiliana <루트>/e1/wv_page/Frigiliana.json --before 2026-10-01
# 2) 덤프에서 뽑을 때와 같은 계산으로 머리글·Understand 절·먹거리 절을 만든다(한 줄짜리 pages.jsonl)
<venv>/bin/python -I pipeline/run.py e1.wikivoyage page en <루트>/e1/wv_page/Frigiliana.json <루트>/e1/wv_page/pages.jsonl
# 3) 새 줄만 검증해 더한다. --stamp는 새 줄에만 출처 해시를 적는다
<venv>/bin/python -I pipeline/run.py e5.destinations pipeline/e5/content/destinations_ko.jsonl data/cities.json.gz <루트>/e1/wv_page/pages.jsonl --out data/e5/destinations.json.gz --reuse data/e5/destinations.json.gz [--stamp]
```

## 실행 순서 (E5 장소 한국어 설명)

생성은 개발 세션에서 하고 결과를 `pipeline/e5/content/places_ko.jsonl`에 둔다(E5 4절 9항, D-033). 위키백과 머리 문단은 저장소 밖에 받는다.

```
# 1) 대표 모수(층화 표본 30곳) 선정
<venv>/bin/python -I pipeline/run.py e5.sample data/places_tier1.json.gz data/cities.json.gz <루트>/e5/sample.json
# 2) 위키백과 머리 문단 받기(이어받기 가능)
<venv>/bin/python -I pipeline/run.py e1.wikipedia_extracts <루트>/e5/sample.json data/places_tier1.json.gz <루트>/e5/wiki_extracts.jsonl
# 3) 생성에 쓸 출처 묶음 만들기
<venv>/bin/python -I pipeline/run.py e5.places dump <루트>/e5/sample.json data/places_tier1.json.gz data/sources <루트>/e5/wiki_extracts.jsonl <루트>/e5/sample_sources.json
# 4) 검증과 내보내기. 새로 생성했거나 다시 대조한 뒤에는 --stamp로 출처 해시를 적는다. 검증 실패나 낡은 항목이 있으면 종료 코드 1
<venv>/bin/python -I pipeline/run.py e5.places build pipeline/e5/content/places_ko.jsonl data/places_tier1.json.gz data/sources <루트>/e5/wiki_extracts.jsonl --out data/e5 [--stamp]
# 전수 생성(D-038): 대상 고르기 → 발췌 받기 → 묶음 나누기 → (작업자가 GUIDE.md를 따라 부분 파일 작성) → 검사 → 병합 → 내보내기
<venv>/bin/python -I pipeline/run.py e5.scope data/places_tier1.json.gz data/cities.json.gz <루트>/e5/gen/scope.json --top 10 --text-only --exclude pipeline/e5/content/places_ko.jsonl
<venv>/bin/python -I pipeline/run.py e1.wikipedia_extracts <루트>/e5/gen/scope.json data/places_tier1.json.gz <루트>/e5/wiki_extracts.jsonl
<venv>/bin/python -I pipeline/run.py e5.places chunks <루트>/e5/gen/scope.json data/places_tier1.json.gz data/cities.json.gz data/sources <루트>/e5/wiki_extracts.jsonl <루트>/e5/gen/chunks
<venv>/bin/python -I pipeline/run.py e5.places check pipeline/e5/content/parts/chunk_001.jsonl <루트>/e5/gen/chunks/chunk_001.json
<venv>/bin/python -I pipeline/run.py e5.places merge pipeline/e5/content/places_ko.jsonl pipeline/e5/content/parts
# 표기 사전 적용(D-063). 병합 뒤에 한 번 돌린다. 같은 파일에 다시 돌리면 0곳이다. --dry는 바뀔 곳만 센다
<venv>/bin/python -I pipeline/run.py e5.places normalize pipeline/e5/content/terms_ko.json data/places_tier1.json.gz data/cities.json.gz pipeline/e5/content/places_ko.jsonl
# 내보내기에 --terms와 --cities를 주면 사전과 다른 표기가 남은 장소를 보고한다(종료 코드 1)
<venv>/bin/python -I pipeline/run.py e5.places build pipeline/e5/content/places_ko.jsonl data/places_tier1.json.gz data/sources <루트>/e5/wiki_extracts.jsonl --out data/e5 --terms pipeline/e5/content/terms_ko.json --cities data/cities.json.gz
# 검수표(생성본과 출처 원문을 나란히)
python3 -I scripts/places_review.py pipeline/e5/content/places_ko.jsonl <루트>/e5/sample_sources.json <루트>/e5/sample.json data/cities.json.gz <출력.md>
```

이름과 한 줄(E5 4절 14항, D-126). 글 출처가 없어 위 단계로 만들지 못하는 추천 장소에 한글 이름과 Wikidata 설명을 옮긴 한 줄을 붙인다. 저장소 안의 파일만 읽는다(네트워크 없음).

```bash
# 범위: 여행지마다 기본 추천 30곳 가운데 한국어 이름이 없는 장소. --chunks를 주면 40곳씩 묶음 파일을 쓴다
node scripts/names_scope.mjs [--chunks <루트>/e5/names/chunks]
# 묶음의 결과 검사 → 내용 파일에 붙이기 → 내보내기(문제가 있으면 종료 코드 1)
<venv>/bin/python -I pipeline/run.py e5.names check <루트>/e5/names/parts/chunk_001.jsonl <루트>/e5/names/chunks/chunk_001.json
<venv>/bin/python -I pipeline/run.py e5.names merge pipeline/e5/content/names_ko.jsonl <루트>/e5/names/parts
<venv>/bin/python -I pipeline/run.py e5.names export
```

지자체 이름(E5 4절 15항, D-130). 여행지 찾기에서 나오는 지자체 가운데 한국어 이름이 없는 곳에 이름을 붙인다. 같은 내보내기가 data/e5/names.json의 `cities`에 함께 쓴다.

```bash
# 범위: --famous N은 위키백과 언어판이 N개 이상인 장소도 이름·한 줄의 범위에 넣는다. --cities를 주면 이름을 만들 지자체를 40곳씩 묶음 파일로 쓴다
node scripts/names_scope.mjs --famous 10 [--chunks <루트>/e5/names/chunks] [--cities <루트>/e5/names/cities]
<venv>/bin/python -I pipeline/run.py e5.names check-cities <루트>/e5/names/cityparts/city_001.jsonl <루트>/e5/names/cities/city_001.json
<venv>/bin/python -I pipeline/run.py e5.names merge pipeline/e5/content/city_names_ko.jsonl <루트>/e5/names/cityparts
<venv>/bin/python -I pipeline/run.py e5.names export
```

지역 이름 표(E1 4절 23항, D-130). 표 `pipeline/e1/areas.json`의 지역마다 저장소의 장소·지자체 자료에서 그 지역에 드는 지자체를 찾아 내보낸다(네트워크 없음).

```bash
<venv>/bin/python -I pipeline/run.py e1.areas
```

다른 표기 표(E1 4절 24항, D-137). 표 `pipeline/e1/alias.json`의 줄마다 대상 ID와 이름이 저장소의 장소·지자체 자료와 맞는지, 표기가 이미 있는 이름과 겹치지 않는지 검사해 내보낸다(네트워크 없음). 걸린 것이 있으면 보고에 적고 실패로 끝난다.

```bash
<venv>/bin/python -I pipeline/run.py e1.alias
```

대표 사진 표(E1 4절 25항, D-138). 먼저 1등급 장소의 Wikidata 대표 사진(P18) 파일 이름을 받고(네트워크, 약 50분), 그 파일들의 저작자·라이선스를 Commons에서 받은 뒤(네트워크, 요청 제한에 따라 약 2시간), 두 결과로 조각 파일을 내보낸다(네트워크 없음). 수집은 중단되면 같은 명령으로 이어서 받는다. 사진 파일은 받지 않는다.

```bash
<venv>/bin/python -I poc/wikidata_images.py <루트>                      # <루트>/e1/images_wd.jsonl
<venv>/bin/python -I poc/commons_imageinfo.py <루트>                    # <루트>/e1/images_meta.jsonl
<venv>/bin/python -I pipeline/run.py e1.images <루트>/e1/images_wd.jsonl --meta <루트>/e1/images_meta.jsonl   # data/images/<조각>.json.gz 256개와 meta.json
```

## 산출물 (`data/`)

| 파일 | 내용 |
|---|---|
| cities.json.gz | 지자체 8,000여 건과 섬 여행지(kind island, 소속 지자체 members): 명칭, 좌표, 인구, 층, 행정 소속, 가이드 문서와 소개 문장·개요, 장소 수, 숙박 밀도, 구역, 가격대 분포, 교통 피드, 택시 요금표. 여행지 필드(D-030): dest(참고 등급·순위·선정 근거), focus(취향 중심 범주), hl(대표 명소), island(소속 섬) |
| regions.json.gz | 자치주·주(OSM 행정 경계)와 Wikivoyage 지역 문서 |
| categories.json.gz | 상위 범주 12개와 대응표, 범주별 1등급 수, 범주의 뜻(`desc`, 설정 `CATEGORY_DESC`)과 예시(그 범주가 첫 범주인 장소) |
| places_tier1.json.gz | 1등급 장소 전체 |
| places_tier2/<city>.json.gz | 2등급 장소를 도시별로 |
| sources/<xx>.json.gz | Wikivoyage 목록 본문(설명 출처). 키 `장소ID|언어|문서|목록번호`, 샤드는 md5(장소ID)의 앞 두 자리 |
| e5/destinations.json.gz | 여행지 한국어 요약과 생성한 한글 이름(D-032). 출처 문서, 신뢰도, 생성일 포함 |
| e5/places/<xx>.json.gz | 장소 한국어 설명(D-033): 요약, 상세 단락, 생성한 한글 이름, 신뢰도, 출처 목록, 표기 문구. 샤드는 md5(장소ID)의 앞 두 자리 |
| e5/index.json | 장소 설명이 있는 샤드 목록과 생성한 한글 이름(앱이 시작할 때 읽는다) |
| e5/lines.json.gz | 장소의 한 줄 설명(요약의 첫 문장, D-039). 앱이 시작할 때 읽어 목록 카드에 쓴다 |
| e5/names.json | 글 출처가 없는 추천 장소와 널리 알려진 장소의 한글 이름과 Wikidata 설명을 옮긴 한 줄(E5 4절 14항, D-126, D-130), 한국어 이름이 없는 지자체의 한글 이름(`cities`, E5 4절 15항, D-130). 앱이 시작할 때 읽어 한국어 이름이 없는 장소와 지자체에만 붙인다 |
| areas.json | 지역 이름 표(E1 4절 23항, D-130): 지역의 한국어·원어 이름과 그 지역에 드는 지자체 ID. 앱의 여행지 찾기가 "지역" 묶음에 쓴다 |
| alias.json | 다른 표기 표(E1 4절 24항, D-137): 여행지와 장소의 다른 표기(세비아, 이비자, 알함브라 등). 앱의 여행지 찾기가 이름을 견줄 때만 쓴다 |
| images/ | 대표 사진 표(E1 4절 25항, D-138): 장소 ID별 Wikimedia Commons 파일 이름과 저작자·라이선스 이름(조각 256개와 meta.json). 앱이 장소 설명을 펼칠 때 그 장소의 조각을 읽어 사진을 Commons에서 불러온다. 사진 파일은 없다 |
| airports.json.gz | IATA 코드가 있는 공항(D-029): 영문·현지어·한국어 이름, 소속 도시, 좌표, 연 이용객 |
| attribution.json | 출처·라이선스·생성일·건수 |
| norec.json | 추천 제외 표(D-090): 자동 추천에서 빼는 장소의 ID와 종류(closed·not_sight·not_single·gone), 화면에 적을 말, 근거 구분. 제외 장소가 대표 명소에 든 도시의 다시 고른 대표 명소(`hl`, D-092). 표 `pipeline/e1/norec.json`에서 내보낸다 |
| crossval_report.json | 입력 건수, 매칭 통계, 교차검증·검증·좌표 출처·도시 귀속 분포, 필드 보유율, 파일 크기 |

레코드 필드는 `docs/02-data-model.md`. 라이선스는 `data/LICENSE-DATA.md`.

## 테스트

`<venv>/bin/python -I -m pytest -q pipeline/tests`
