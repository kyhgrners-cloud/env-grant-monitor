# -*- coding: utf-8 -*-
"""공고 첨부파일(HWP/HWPX/PDF/DOCX/TXT) 텍스트 추출.

표준 라이브러리 + 선택 의존성(olefile, pypdf)으로 동작한다.
의존성이 없거나 파싱에 실패하면 빈 문자열을 돌려주고 수집은 계속된다.
"""

import io
import re
import struct
import zipfile
import zlib

OLE_MAGIC = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"


def _clean(text, limit):
    text = re.sub(r"[\x00-\x08\x0b-\x1f\ufffe\uffff]", " ", text)
    # 깨진 UTF-16에서 나온 고립 서러게이트 제거 (JSON 저장 시 오류 원인)
    text = re.sub(r"[\ud800-\udfff]", "", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text[:limit]


# ---------------------------------------------------------------- HWP (v5)

def _hwp_bodytext(data):
    """BodyText 레코드에서 본문 문단(PARA_TEXT, tag 67)을 추출."""
    import olefile  # 선택 의존성

    ole = olefile.OleFileIO(io.BytesIO(data))
    try:
        header = ole.openstream("FileHeader").read()
        compressed = bool(header[36] & 1)
        out = []
        for entry in ole.listdir():
            if entry[0] != "BodyText":
                continue
            payload = ole.openstream(entry).read()
            if compressed:
                try:
                    payload = zlib.decompress(payload, -15)
                except zlib.error:
                    continue
            i, n = 0, len(payload)
            while i + 4 <= n:
                (hdr,) = struct.unpack_from("<I", payload, i)
                tag = hdr & 0x3FF
                size = (hdr >> 20) & 0xFFF
                i += 4
                if size == 0xFFF:
                    if i + 4 > n:
                        break
                    (size,) = struct.unpack_from("<I", payload, i)
                    i += 4
                if tag == 67 and size >= 2:  # HWPTAG_PARA_TEXT
                    chunk = payload[i:i + size]
                    # 2바이트 단위 문자. 인라인 컨트롤(코드<32)은 건너뛴다.
                    chars = []
                    j = 0
                    while j + 2 <= len(chunk):
                        (code,) = struct.unpack_from("<H", chunk, j)
                        if code >= 32:
                            chars.append(chr(code))
                            j += 2
                        elif code in (10, 13):
                            chars.append(" ")
                            j += 2
                        elif code in (1, 2, 3, 11, 12, 14, 15, 16, 17,
                                      18, 21, 22, 23):
                            j += 16  # 확장 컨트롤: 8문자(16바이트) 차지
                        else:
                            j += 2
                    out.append("".join(chars))
                i += size
        return " ".join(out)
    finally:
        ole.close()


def _hwp_prvtext(data):
    """PrvText 스트림(미리보기 텍스트, UTF-16LE) — BodyText 실패 시 폴백."""
    import olefile

    ole = olefile.OleFileIO(io.BytesIO(data))
    try:
        if not ole.exists("PrvText"):
            return ""
        return ole.openstream("PrvText").read().decode(
            "utf-16-le", errors="ignore")
    finally:
        ole.close()


# ---------------------------------------------------------------- zip 계열

def _xml_text(raw):
    raw = re.sub(rb"<[^>]*>", b" ", raw)
    return raw.decode("utf-8", errors="ignore")


def _zip_text(data):
    """HWPX(Contents/section*.xml) / DOCX(word/document.xml)."""
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        names = z.namelist()
        sections = sorted(n for n in names
                          if re.fullmatch(r"Contents/section\d+\.xml", n))
        if sections:  # HWPX
            return " ".join(_xml_text(z.read(n)) for n in sections[:20])
        if "word/document.xml" in names:  # DOCX
            return _xml_text(z.read("word/document.xml"))
    return ""


# ---------------------------------------------------------------- PDF

def _pdf_text(data, max_pages=25):
    from pypdf import PdfReader  # 선택 의존성

    reader = PdfReader(io.BytesIO(data))
    out = []
    for page in reader.pages[:max_pages]:
        try:
            out.append(page.extract_text() or "")
        except Exception:  # noqa: BLE001 (페이지 단위 손상 무시)
            continue
    return " ".join(out)


# ---------------------------------------------------------------- 공개 API

def extract_text(name, data, limit=6000):
    """파일 바이트에서 본문 텍스트를 추출한다. 실패하면 ""."""
    if not data:
        return ""
    name = (name or "").lower()
    try:
        if data[:8] == OLE_MAGIC:  # HWP v5 (또는 구형 DOC)
            try:
                text = _hwp_bodytext(data)
            except Exception:  # noqa: BLE001
                text = ""
            if len(text.strip()) < 50:
                text = _hwp_prvtext(data) or text
            return _clean(text, limit)
        if data[:4] == b"PK\x03\x04":  # HWPX / DOCX
            return _clean(_zip_text(data), limit)
        if data[:5] == b"%PDF-":
            return _clean(_pdf_text(data), limit)
        if name.endswith(".txt"):
            return _clean(data.decode("utf-8", errors="ignore"), limit)
    except Exception:  # noqa: BLE001 — 어떤 실패도 수집을 멈추지 않는다
        return ""
    return ""
