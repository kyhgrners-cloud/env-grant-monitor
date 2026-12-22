# 폐플라스틱 순환지도 — Claude 작업 안내

이 파일은 다른 컴퓨터의 Claude가 이어서 작업할 수 있도록 지금까지의 목적, 결정, 주의점을 정리한 것이다. 기능 설명과 산정식은 `README.md`에 있다.

## 목적과 사용자
- 최종 목표: 국내 폐플라스틱 재활용업체의 **LCA 정보를 등록·관리하는 플랫폼**. 2026-11-25 초기 버전 시작.
- 사용자는 한국어로 소통한다. 답변과 화면 문구는 한국어로 쓴다.
- 초기 단계라 **첫인상(디자인)과 데이터 신뢰도**를 중시한다. Figma·Canva 디자인 도구를 적극 활용하길 원한다.
- 화면 취향: 지도가 크게 보이고, 패널은 좁고 글씨는 작게. 왼쪽 패널은 위쪽 버튼을 누를 때만 열리고 숨길 수 있어야 한다.

## 반드시 지킬 원칙
- **설비·처리방법이 없는 업체는 제외한다.** 기준은 `server/taxonomy.mjs`. 원자료에 '처리 방법' 항목이 없어 시설·장비명과 전문처리분야명의 공정으로 판정한다.
- **근거 없는 수치는 넣지 않는다.** 배출계수 등은 출처를 함께 적고, 확인되지 않은 값은 비워 둔 채 '미설정'으로 표시한다. 비어 있는 값은 계산에서 빠지고 화면에 그 사실이 보인다.
- 최적 업체 찾기는 **재활용 기업이 출발지, 사용자가 도로명주소로 입력한 곳이 도착지**다(사용자가 직접 정함). 주소는 도로명으로 검색하고, 좌표로 바꿔 지도에 찍은 뒤 순위를 낸다.
- 외부 서버로 사용자 위치를 보낼 때는 사용자가 누른 경우에만 보낸다(주소 '검색' 버튼, '실제 도로거리' 버튼).

## 실행
- Node.js 22.13 이상이 필요하다(`node:sqlite` 내장 모듈 사용).
- `npm install` 후 `npm start`: 화면을 빌드하고 http://localhost:8787 에서 서버를 띄운다. Windows에서는 `start.bat`을 더블클릭해도 된다.
- 바탕화면 바로가기 '폐플라스틱 순환지도'(아이콘 `web/public/img/app.ico`)는 `start.bat`을 실행한다. `start.bat`은 이미 켜져 있으면 브라우저만 열고, 아니면 빌드 → 서버 시작 → 서버가 응답하면 브라우저를 연다(`scripts/open-when-ready.mjs`). 검은 창을 닫으면 종료된다.
- 개발할 때: 터미널 하나에서 `npm run server`, 다른 하나에서 `npm run dev`(http://127.0.0.1:5173, `/api`는 8787로 중계).
- 테스트: `npm test`. 화면을 고친 뒤에는 `npx vite build`로 빌드가 되는지 확인한다.
- 서버는 `127.0.0.1`에서만 열린다. 로그인 기능이 없으므로 외부 공개 전에는 인증부터 만들어야 한다.

## 구성
| 경로 | 내용 |
|---|---|
| `server/taxonomy.mjs` | 플라스틱 폐기물 코드, 공정 사전, 처리 방법 판정, 제외 사유 |
| `server/ingest.mjs` | 공공데이터 API·CSV 읽기, 업체 정제·통합 |
| `server/sync.mjs` | 동기화(키가 있으면 API, 없으면 폴더의 CSV), 행정경계로 좌표 검증 |
| `server/store.mjs` | SQLite: 업체, 변경 이력, 주소록, 배출계수, LCA |
| `server/geocode.mjs` | 도로명주소 → 좌표 (VWorld → 자체 주소록 → Nominatim → Photon) |
| `server/route.mjs` | OSRM 도로거리·경로 |
| `server/index.mjs` | API 서버와 정적 파일 |
| `web/src/decide.js` | 최적 업체 점수 계산(순수 함수) |
| `web/src/App.jsx`, `panels.jsx`, `MapView.jsx` | 지도 화면, 패널, MapLibre 지도 |
| `web/src/LcaView.jsx`, `DataView.jsx` | LCA 관리, 데이터 현황 |
| `data/platform.db` | 현재 데이터(업체 456곳, 동기화 이력, 주소록 5,191건, 배출계수). 지우면 서버가 시작할 때 CSV에서 다시 만든다 |
| `전국폐기물처리업소표준데이터.csv` | 공공데이터포털 원본(CP949, 9,728행, 2026-11 기준) |

## 데이터 현황 (2026-11-26)
- 9,728행 → 플라스틱 품목 4,403 → 재활용업 2,074 → 설비·처리방법 확인 470 → 통합 후 **456곳**. 귀금속 회수 추정 32곳은 기본으로 숨겨 화면에는 424곳.
- 지자체마다 설비 기재율 차이가 크다(대구 92%, 인천 96%, 경남 3%, 광주 0%). 데이터 현황 화면에 시도별로 보인다.
- 오픈API 주소 `https://api.data.go.kr/openapi/tn_pubr_public_tret_was_api`는 존재 확인만 했다. 사용자가 아직 인증키를 받지 않아 정상 키로 받아오는 것은 시험하지 못했다. 키는 `.env`의 `DATA_GO_KR_KEY`.
- `VWORLD_KEY`(공식 주소 좌표)도 키가 없어 시험하지 못했다.

## 배출계수 기본값 (LCA 관리 화면에서 수정)
- 전력 0.4173 kgCO₂e/kWh: 2023년 국가 전력배출계수, 2025-12-18 기후에너지환경부 발표(언론보도 기준). 발전단·소비단 구분은 공식 고시 확인 필요.
- 화물차 0.19748 kgCO₂e/t·km: 영국 DESNZ/BEIS 2025, 경유 대형 화물차 평균 적재(Climatiq 게시값). 국내 값 확인 필요.
- 물질 재활용 처리 334.7 kgCO₂e/t: Faraca 외(2019) 덴마크 LCA의 전력 802 kWh/t × 0.4173. 2차 인용값.
- LNG·경유는 IPCC 2006 기본값에 발열량을 가정한 값. 나머지는 비워 둠.

## 디자인
- 채택안: **A 오션 페트**(2026-11-26). 색은 `web/src/styles.css`의 `:root` 변수, 지도 색은 `web/src/themes.js`.
  - 헤더 #07435B, 조작 요소 #0A7C8C, 강조(도착지·1위) #FF7A59, 물빛 #BFE3EA, 바탕 #F1F8F9.
- 업체 핀은 처리 방법별 색 + 모양(원·마름모·사각·육각·삼각)으로 구분한다. 색만으로 구분하지 않는다.
- 글꼴: IBM Plex Sans KR (Figma와 웹 모두).
- Figma 파일: https://www.figma.com/design/SAIsxcosw4G2vslkVpXmIC (사용자 계정에서 열림)
  - `01 Foundations & Components`, `02 Screens`(초기 화면들), `03 색감 시안 A·B·C`(A가 채택, 노드 7:3)
- Canva: 커버 DAHb7vjJsGw, 무드 이미지 3장 DAHb7iRVFMM. 다른 디자인 DAHb7mxYKMw는 자동 생성 오타가 있어 쓰지 않는다.
- 디자인을 바꿀 때는 Figma 토큰과 값을 맞춘다.

## 쓰는 오픈소스·외부 서비스
- 지도: MapLibre GL JS, OpenFreeMap 타일(키 없음), 행정경계 southkorea-maps(KOSTAT 2018, `scripts/build-geo.mjs`로 생성)
- 도로거리: OSRM 공개 서버(시험용. 운영 때는 자체 서버를 띄우고 `OSRM_URL` 지정)
- 주소: OpenStreetMap Nominatim·Photon(초당 1회 이하로 요청)

## 남은 일
- 공공데이터포털 인증키 등록 후 API 동기화 확인
- 배출계수를 국가 LCI DB·공식 고시 값으로 교체
- 로그인·권한, 외부 배포
- 공공데이터 이용허락 조건 확인

> **G-PM 내장판 안내**: 이 폴더는 `C:\Users\USER\Desktop\waste_plastic_map\waste_plastic`(원본, 서버·SQLite·Cloudflare 판)의 정적 복사본이다.
> `web/src/lib.js`가 서버 대신 `web/public/plastic-data.json`(업체 스냅샷)을 읽고, LCA 기록·배출계수 수정은 브라우저 localStorage에만 저장한다.
> 도로거리·동기화는 지원하지 않는다. 데이터를 갱신하려면 원본에서 동기화한 뒤 JSON을 다시 내보내 이 폴더에 넣는다. 빌드: `npm run build:gpm` → `docs/plastic/app`.
