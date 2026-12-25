# 기준 데이터 라이선스 (D-025)

이 디렉터리의 파일은 `pipeline/e1`이 공개 소스에서 생성한 파생 데이터다. 손으로 고치지 않는다. 소스별 라이선스와 표기 의무는 다음과 같고, 각 파일의 필드가 어느 소스에서 왔는지는 `attribution.json`과 레코드의 `src`, `*_src`, `desc[].src`에 적혀 있다.

| 소스 | 라이선스 | 적용 범위 | 표기 |
|---|---|---|---|
| OpenStreetMap | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) | OSM에서 온 장소·구역·공항 레코드와 좌표, 명칭, 태그, 그리고 섬 폴리곤으로 판정한 지자체의 소속 섬(`cities.json.gz`의 `island`, `members`). 이 데이터베이스의 OSM 파생 부분은 ODbL로 공개한다 | © OpenStreetMap contributors |
| Wikidata | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | QID, 라벨, 설명, 분류, 유산 지정, 사이트링크 | 권장 |
| Wikivoyage (영어, 스페인어) | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | `sources/` 샤드의 목록 본문, 도시·섬의 소개 문장과 개요(`cities.json.gz`의 `wv.lead`, `wv.understand`), 그 가이드를 바탕으로 만든 여행지 한국어 요약(`e5/destinations.json.gz`, 생성본)과 목록 본문을 바탕으로 만든 장소 한국어 설명(`e5/places/`, `e5/lines.json.gz`, 생성본), 영업시간·가격 참고값. 이 텍스트와 그 파생물은 CC BY-SA 4.0으로 공유한다 | Wikivoyage 기여자, 문서 링크 |
| Wikipedia | CC BY-SA 4.0 | 문서 제목(링크)과, 머리 문단을 바탕으로 만든 장소 한국어 설명(`e5/places/`, 생성본). 본문 발췌 원문은 포함하지 않았다. 이 생성본은 CC BY-SA 4.0으로 공유한다 | 위키백과 기여자, 항목마다 문서 링크 |
| Wikimedia 페이지뷰 | CC0 1.0 | 조회수 집계 | |
| Wikimedia Commons(사진) | 사진마다 다름(CC BY-SA, CC BY, 퍼블릭 도메인 등) | 이 디렉터리에는 사진이 없다. `images/`에는 Wikidata(CC0)의 대표 사진 파일 이름과 Commons가 알려 주는 저작자·라이선스 이름만 있고, 앱이 사진을 Commons에서 불러와 보인다(D-138) | 사진 아래의 출처 줄에 저작자와 라이선스를 적고 그 사진의 설명 페이지로 잇는다 |
| Mobility Database 카탈로그 | 피드별(대부분 MITRAMS 공개 데이터 라이선스) | `cities.json.gz`의 `transit_feeds` 메타데이터 | Powered by MITRAMS |
| AMB 택시 요금표 | 공공 정보 | `cities.json.gz`의 `taxi_fare`(바르셀로나) | 출처 URL |

- 법률 자문이 아니다. 공개 서비스 단계에서 재검토한다(D-025).
- 데이터 생성일과 건수는 `attribution.json`에 있다. 생성 방법은 `pipeline/README.md`.
