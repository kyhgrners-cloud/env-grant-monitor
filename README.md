# 환경 지원사업 공고 모니터

기업마당(중소벤처기업부)과 나라장터(조달청) API에서 **환경성적표지(EPD), 저탄소,
탄소중립** 등 키워드의 지원사업·입찰 공고를 매일 자동 수집해 웹사이트로 보여줍니다.

## 구조

```
collector/collect.py        수집 스크립트 (Python 표준 라이브러리만 사용)
config/keywords.json        감시 키워드 설정 ← 여기만 고치면 키워드 변경 끝
docs/index.html             웹사이트 (정적 페이지)
docs/data/announcements.json  수집된 공고 데이터 (누적)
.github/workflows/daily-collect.yml  매일 07:30(KST) 자동 실행
```

## 1. 인증키 발급 (최초 1회, 무료)

| 키 | 발급처 | 방법 |
|---|---|---|
| `BIZINFO_API_KEY` | [기업마당 정책정보 개방](https://www.bizinfo.go.kr/apiDetail.do?id=bizinfoApi) | 로그인 → "지원사업정보 API" 옆 [사용신청] → 양식 제출 → 인증키(crtfcKey) 발급 |
| `DATA_GO_KR_API_KEY` | [조달청_나라장터 공공데이터개방표준서비스](https://www.data.go.kr/data/15058815/openapi.do) | 공공데이터포털 회원가입 → 이 페이지의 [활용신청] 클릭(자동승인) → 마이페이지에서 일반 인증키(Decoding) 복사 |

※ 나라장터 API는 조회기간이 1일로 제한되어(26.12.16 변경) 수집기가 하루 단위로
나눠 요청한다 (`g2b_lookback_days`일치).

## 2. 로컬 실행

```powershell
$env:BIZINFO_API_KEY = "발급받은키"
$env:DATA_GO_KR_API_KEY = "발급받은키"
python collector/collect.py
```

키가 없으면 해당 소스는 건너뛰고 샘플 데이터가 유지됩니다.
실데이터가 처음 들어오면 샘플은 자동으로 교체됩니다.

사이트 미리보기:

```powershell
python -m http.server 8000 -d docs
```

→ http://localhost:8000

## 3. 자동화 배포 (GitHub)

1. GitHub에 새 저장소를 만들고 이 폴더를 push
2. 저장소 **Settings → Secrets and variables → Actions**에서
   `BIZINFO_API_KEY`, `DATA_GO_KR_API_KEY` 두 개를 Secret으로 등록
3. **Settings → Pages**에서 Source를 `main` 브랜치의 `/docs` 폴더로 지정
4. 끝. 매일 아침 07:30(KST)에 자동 수집 → 사이트 자동 갱신

Actions 탭에서 "매일 공고 수집" 워크플로를 수동 실행(Run workflow)해 바로
테스트할 수도 있습니다.

## 키워드 바꾸기

[config/keywords.json](config/keywords.json)의 `keywords` 배열을 수정하면
다음 수집부터 반영됩니다. `exclude_keywords`에 넣은 단어가 포함된 공고는
제외됩니다.

## 확장 아이디어 (추후)

- 지역 필터(충남 등) 전용 뷰
- 신규 공고 이메일/카카오 알림
- API에 안 잡히는 개별 테크노파크 사이트 크롤링 보완
