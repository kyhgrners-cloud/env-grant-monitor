# -*- coding: utf-8 -*-
"""지원사업/입찰 공고 수집기.

기업마당(bizinfo.go.kr) API와 나라장터(조달청) 표준 입찰공고 API에서
공고를 받아 키워드로 필터링한 뒤 docs/data/announcements.json에 누적 저장한다.

표준 라이브러리만 사용한다 (추가 설치 불필요).

환경변수:
  BIZINFO_API_KEY     기업마당 공공API 인증키 (bizinfo.go.kr에서 발급)
  DATA_GO_KR_API_KEY  공공데이터포털 인증키 (data.go.kr에서 발급, 디코딩 키)

키가 없는 소스는 건너뛰고 기존 데이터를 유지한다.
"""

import json
import os
import re
import sys
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CONFIG_PATH = os.path.join(ROOT, "config", "keywords.json")
OUTPUT_PATH = os.path.join(ROOT, "docs", "data", "announcements.json")

KST = timezone(timedelta(hours=9))

BIZINFO_URL = "https://www.bizinfo.go.kr/uss/rss/bizinfoApi.do"
G2B_URL = (
    "http://apis.data.go.kr/1230000/ao/PubDataOpnStdService"
    "/getDataSetOpnStdBidPblancInfo"
)


def load_config():
    with open(CONFIG_PATH, encoding="utf-8") as f:
        return json.load(f)


def load_dotenv():
    """ROOT/.env 가 있으면 환경변수로 읽는다 (이미 설정된 값은 유지)."""
    path = os.path.join(ROOT, ".env")
    if not os.path.exists(path):
        return
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, value = line.partition("=")
            key, value = key.strip(), value.strip().strip('"').strip("'")
            if value.startswith("여기에"):  # 템플릿 placeholder
                continue
            os.environ.setdefault(key, value)


def http_get_json(url, params, timeout=30):
    qs = urllib.parse.urlencode(params, safe="%")
    req = urllib.request.Request(
        url + "?" + qs, headers={"User-Agent": "announcement-collector"}
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        body = resp.read().decode("utf-8", errors="replace")
    try:
        return json.loads(body)
    except json.JSONDecodeError:
        raise RuntimeError("JSON이 아닌 응답: " + body[:300])


def match_keywords(text, keywords):
    """text에 포함된 키워드 목록을 반환한다 (대소문자 무시)."""
    found = []
    lowered = text.lower()
    for kw in keywords:
        if kw.lower() in lowered:
            found.append(kw)
    return found


def normalize_date(raw):
    """다양한 날짜 표기를 YYYY-MM-DD로 정규화. 실패하면 원문 반환."""
    if not raw:
        return ""
    digits = re.sub(r"\D", "", str(raw))
    if len(digits) >= 8:
        return f"{digits[0:4]}-{digits[4:6]}-{digits[6:8]}"
    return str(raw)


# ---------------------------------------------------------------- 기업마당

def fetch_bizinfo(api_key, cfg):
    params = {
        "crtfcKey": api_key,
        "dataType": "json",
        "searchCnt": str(cfg.get("bizinfo_search_count", 500)),
    }
    data = http_get_json(BIZINFO_URL, params)

    if isinstance(data, dict) and data.get("reqErr"):
        raise RuntimeError("기업마당 API 오류: " + str(data["reqErr"]))

    # 응답은 {"jsonArray": [...]} 형태. 방어적으로 리스트를 찾는다.
    items = []
    if isinstance(data, dict):
        for value in data.values():
            if isinstance(value, list):
                items = value
                break
    elif isinstance(data, list):
        items = data

    results = []
    for it in items:
        if not isinstance(it, dict):
            continue
        title = str(it.get("pblancNm") or it.get("title") or "").strip()
        if not title:
            continue
        url = str(it.get("pblancUrl") or it.get("link") or "").strip()
        if url.startswith("/"):
            url = "https://www.bizinfo.go.kr" + url
        period = str(
            it.get("reqstBeginEndDe") or it.get("reqstDe") or ""
        ).strip()
        end_date = ""
        if "~" in period:
            end_date = normalize_date(period.split("~")[-1])
        hashtags = str(it.get("hashtags") or "").strip()
        results.append(
            {
                "id": "bizinfo:"
                + str(it.get("pblancId") or it.get("seq") or url or title),
                "source": "기업마당",
                "title": title,
                "url": url,
                "organization": str(
                    it.get("jrsdInsttNm") or it.get("excInsttNm") or ""
                ).strip(),
                "field": str(
                    it.get("pldirSportRealmLclasCodeNm") or ""
                ).strip(),
                "period": period,
                "end_date": end_date,
                "published": normalize_date(it.get("creatPnttm")),
                "extra_text": hashtags
                + " "
                + str(it.get("trgetNm") or "")
                + " "
                + str(it.get("bsnsSumryCn") or ""),  # 본문 요약도 매칭 대상
            }
        )
    return results


# ---------------------------------------------------------------- 나라장터

def fetch_g2b(api_key, cfg):
    """조회기간 제한이 1일이므로 (26.12.16 조달청 공지) 하루 단위로 나눠 요청한다."""
    now = datetime.now(KST)
    results = []
    for offset in range(int(cfg.get("g2b_lookback_days", 2))):
        day = now - timedelta(days=offset)
        results += _fetch_g2b_day(api_key, day)
    return results


def _fetch_g2b_day(api_key, day):
    results = []
    page = 1
    while page <= 10:  # 안전 상한
        params = {
            "serviceKey": api_key,
            "pageNo": str(page),
            "numOfRows": "500",
            "type": "json",
            "bidNtceBgnDt": day.strftime("%Y%m%d") + "0000",
            "bidNtceEndDt": day.strftime("%Y%m%d") + "2359",
        }
        data = http_get_json(G2B_URL, params)

        header = (data.get("response") or {}).get("header") or {}
        if header.get("resultCode") not in (None, "00", "0"):
            raise RuntimeError(
                "나라장터 API 오류: " + str(header.get("resultMsg"))
            )
        body = (data.get("response") or {}).get("body") or {}
        items = body.get("items") or []
        if isinstance(items, dict):  # 1건일 때 dict로 오는 경우
            items = items.get("item") or []
        if isinstance(items, dict):
            items = [items]
        if not items:
            break

        for it in items:
            if not isinstance(it, dict):
                continue
            title = str(it.get("bidNtceNm") or "").strip()
            if not title:
                continue
            no = str(it.get("bidNtceNo") or "").strip()
            ord_ = str(it.get("bidNtceOrd") or "").strip()
            # 입찰마감일이 비어있으면(협상계약 등) 개찰일을 마감일로 사용
            end_date = normalize_date(
                it.get("bidClseDate") or it.get("bidClseDt")
            ) or normalize_date(it.get("opengDate"))
            results.append(
                {
                    "id": f"g2b:{no}-{ord_}",
                    "source": "나라장터",
                    "title": title,
                    "url": str(it.get("bidNtceUrl") or "").strip(),
                    "organization": str(
                        it.get("ntceInsttNm") or it.get("dmndInsttNm") or ""
                    ).strip(),
                    "field": str(it.get("bsnsDivNm") or "").strip(),
                    "period": "",
                    "end_date": end_date,
                    "published": normalize_date(
                        it.get("bidNtceDate") or it.get("bidNtceDt")
                    ),
                    "extra_text": str(it.get("dmndInsttNm") or ""),
                }
            )

        total = int(body.get("totalCount") or 0)
        if page * 500 >= total:
            break
        page += 1
    return results


# ---------------------------------------------------------------- 메인

def main():
    load_dotenv()
    cfg = load_config()
    keywords = cfg["keywords"]
    exclude = cfg.get("exclude_keywords", [])

    # 기존 데이터 로드 (누적 저장)
    existing = {}
    meta_sample = False
    if os.path.exists(OUTPUT_PATH):
        with open(OUTPUT_PATH, encoding="utf-8") as f:
            prev = json.load(f)
        meta_sample = bool((prev.get("meta") or {}).get("sample"))
        for a in prev.get("announcements", []):
            # 샘플 데이터는 실데이터가 들어오는 순간 버린다
            if not a.get("sample"):
                existing[a["id"]] = a

    fetched = []
    errors = []

    biz_key = os.environ.get("BIZINFO_API_KEY", "").strip()
    if biz_key:
        try:
            got = fetch_bizinfo(biz_key, cfg)
            print(f"기업마당: {len(got)}건 수신")
            fetched += got
        except Exception as e:  # noqa: BLE001
            errors.append(f"기업마당: {e}")
    else:
        print("BIZINFO_API_KEY 없음 → 기업마당 건너뜀")

    g2b_key = os.environ.get("DATA_GO_KR_API_KEY", "").strip()
    if g2b_key:
        try:
            got = fetch_g2b(g2b_key, cfg)
            print(f"나라장터: {len(got)}건 수신")
            fetched += got
        except Exception as e:  # noqa: BLE001
            errors.append(f"나라장터: {e}")
    else:
        print("DATA_GO_KR_API_KEY 없음 → 나라장터 건너뜀")

    # 키워드 매칭. 기업마당은 전부 저장(매칭은 태그용, 전체 키워드 사용),
    # 나라장터는 입찰량이 많아 핵심 키워드(g2b_keywords)에 걸린 것만 저장한다.
    g2b_keywords = cfg.get("g2b_keywords") or keywords
    # 키워드 → 우선순위(1=핵심 … 5=광역). 지정 안 된 키워드는 5
    prio_of = {}
    for level, kws in (cfg.get("priority_keywords") or {}).items():
        for k in kws:
            prio_of[k] = min(int(level), prio_of.get(k, 9))
    new_count = 0
    for a in fetched:
        haystack = a["title"] + " " + a.get("extra_text", "")
        if any(x and x.lower() in haystack.lower() for x in exclude):
            continue
        kws = g2b_keywords if a["source"] == "나라장터" else keywords
        matched = match_keywords(haystack, kws)
        if not matched and a["source"] == "나라장터":
            continue
        matched.sort(key=lambda k: prio_of.get(k, 5))  # 핵심 키워드 태그를 앞에
        a["matched_keywords"] = matched
        a["priority"] = min((prio_of.get(k, 5) for k in matched), default=5) \
            if matched else None
        a.pop("extra_text", None)
        if a["id"] not in existing:
            new_count += 1
            a["collected_at"] = datetime.now(KST).strftime("%Y-%m-%d")
        else:
            a["collected_at"] = existing[a["id"]].get(
                "collected_at", datetime.now(KST).strftime("%Y-%m-%d")
            )
        existing[a["id"]] = a

    # 보관 정리 (파일이 무한정 커지지 않게):
    #  - 키워드 매칭 공고: 마감 180일 뒤, 마감일 없으면 수집 365일 뒤 삭제
    #  - 비매칭(일반) 공고: 마감 30일 뒤, 마감일 없으면 수집 60일 뒤 삭제
    today = datetime.now(KST).strftime("%Y-%m-%d")

    def keep(a):
        matched = bool(a.get("matched_keywords"))
        end = a.get("end_date") or ""
        if end and re.fullmatch(r"\d{4}-\d{2}-\d{2}", end):
            cutoff = datetime.strptime(end, "%Y-%m-%d") + timedelta(
                days=180 if matched else 30)
        else:
            col = a.get("collected_at") or today
            cutoff = datetime.strptime(col, "%Y-%m-%d") + timedelta(
                days=365 if matched else 60)
        return cutoff.strftime("%Y-%m-%d") >= today

    existing = {k: v for k, v in existing.items() if keep(v)}

    announcements = sorted(
        existing.values(),
        key=lambda x: (x.get("published") or x.get("collected_at") or ""),
        reverse=True,
    )

    # 아무 소스도 못 불렀고 기존 실데이터도 없으면, 샘플 파일을 보존한다
    if not fetched and not announcements and meta_sample:
        print("API 키 없음 + 기존 실데이터 없음 → 샘플 데이터 유지")
        if errors:
            print("오류:", "; ".join(errors))
        return 0

    out = {
        "meta": {
            "generated_at": datetime.now(KST).strftime("%Y-%m-%d %H:%M"),
            "keywords": keywords,
            "total": len(announcements),
            "new_today": new_count,
            "errors": errors,
            "sample": False,
        },
        "announcements": announcements,
    }
    os.makedirs(os.path.dirname(OUTPUT_PATH), exist_ok=True)
    with open(OUTPUT_PATH, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(f"저장 완료: 총 {len(announcements)}건 (신규 {new_count}건)")
    if errors:
        print("오류:", "; ".join(errors))
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
