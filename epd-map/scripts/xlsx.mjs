// 외부 패키지 없이 .xlsx 첫 시트를 읽는 작은 도구.
// xlsx는 zip 안의 XML이므로 zip 목록을 읽고(inflateRaw), 공유 문자열과 시트 XML에서 셀 값을 꺼낸다.
import fs from 'node:fs';
import zlib from 'node:zlib';

function unzip(buf) {
  // 끝부분의 '중앙 디렉터리 끝' 레코드를 찾는다.
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 70000); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('xlsx(zip) 파일이 아닙니다');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const files = {};
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('zip 목록이 손상되었습니다');
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30), commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    files[name] = () => {
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const data = buf.subarray(start, start + size);
      return (method === 0 ? data : zlib.inflateRawSync(data)).toString('utf8');
    };
    p += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescape = (s) => s.replace(/&(#x?[0-9a-fA-F]+|\w+);/g, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? m));
/** <si> 또는 <is> 안의 모든 <t> 조각을 이어 붙인다(서식이 섞인 문자열 포함) */
const textOf = (xml) => unescape([...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(''));
const colIndex = (ref) => { let n = 0; for (const ch of ref.replace(/\d+$/, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };

/** 첫 번째(또는 이름이 같은) 시트를 2차원 배열로 돌려준다. 숫자는 Number, 나머지는 문자열 */
export function readSheet(file, sheetName) {
  const files = unzip(fs.readFileSync(file));
  const shared = files['xl/sharedStrings.xml'] ? [...files['xl/sharedStrings.xml']().matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1])) : [];
  const book = files['xl/workbook.xml']();
  const rels = files['xl/_rels/workbook.xml.rels']();
  const sheets = [...book.matchAll(/<sheet\b[^>]*?name="([^"]*)"[^>]*?r:id="([^"]*)"/g)].map((m) => ({ name: unescape(m[1]), rid: m[2] }));
  const sheet = sheets.find((s) => s.name === sheetName) || sheets[0];
  const target = rels.match(new RegExp(`Id="${sheet.rid}"[^>]*Target="([^"]+)"|Target="([^"]+)"[^>]*Id="${sheet.rid}"`));
  const path = `xl/${(target[1] || target[2]).replace(/^\/?xl\//, '')}`;
  const xml = files[path]();
  const rows = [];
  for (const r of xml.matchAll(/<row\b[^>]*?r="(\d+)"[^>]*>([\s\S]*?)<\/row>/g)) {
    const out = [];
    for (const c of r[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1], body = c[2] || '';
      const ref = attrs.match(/r="([A-Z]+\d+)"/)?.[1];
      const t = attrs.match(/t="(\w+)"/)?.[1];
      const v = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      let val = null;
      if (t === 's') val = shared[+v];
      else if (t === 'inlineStr') val = textOf(body);
      else if (t === 'str' || t === 'e') val = v === undefined ? null : unescape(v);
      else if (t === 'b') val = v === '1';
      else if (v !== undefined) val = Number(v);
      if (ref) out[colIndex(ref)] = val;
    }
    rows[+r[1] - 1] = out;
  }
  return { name: sheet.name, rows: Array.from(rows, (r) => r || []) };
}

/** 엑셀 날짜 일련번호 → 'YYYY-MM-DD' (1900 날짜 체계) */
export function excelDate(v) {
  if (typeof v === 'number') return new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10);
  if (typeof v === 'string') { const m = v.match(/(\d{4})[.\-/]\s*(\d{1,2})[.\-/]\s*(\d{1,2})/); if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`; }
  return null;
}
