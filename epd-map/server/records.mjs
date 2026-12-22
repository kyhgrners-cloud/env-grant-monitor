// 환경성적표지 유효인증현황 엑셀 한 행 → 제품 기록. 주소 나누기, 단위 정리, 날짜 변환.
import { createHash } from 'node:crypto';
import { excelDate } from '../scripts/xlsx.mjs';
import { parseRoad } from './geocode.mjs';
import { nameKey } from './locate.mjs';
import { classify, GROUPS, sidoOf, sigunguOf, specOf, unitOf } from './taxonomy.mjs';

export const IMPACTS = [
  { id: 'resource', label: '자원발자국', unit: 'kgSbe' },
  { id: 'carbon', label: '탄소발자국', unit: 'kgCO₂e' },
  { id: 'ozone', label: '오존층영향', unit: 'kgCFC-11e' },
  { id: 'acid', label: '산성비', unit: 'kgSO₂e' },
  { id: 'eutro', label: '부영양화', unit: 'kgPO₄³⁻e' },
  { id: 'smog', label: '광화학 스모그', unit: 'kgC₂H₄e' },
  { id: 'water', label: '물발자국', unit: 'm³H₂Oe' },
];
export const STAGES = ['제조전', '제조', '사용', '폐기'];
const GROUP = Object.fromEntries(GROUPS.map((g) => [g.id, g]));

const SIDO_HEAD = '(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충청|충북|충남|전라|전북|전남|경상|경북|경남|제주)';
/** '1. 주소A\n2. 주소B', '주소A ,주소B', '주소A / 주소B' → [주소A, 주소B] */
export function splitAddresses(raw) {
  return String(raw || '')
    .split(/\r?\n/)
    .flatMap((line) => line.split(/(?:^|\s)\d{1,2}\s*[.)]\s+(?=\S)/))
    .flatMap((part) => part.split(new RegExp(`\\s*[,/]\\s*(?=${SIDO_HEAD})`)))
    .map((s) => s.replace(/^\s*\d{1,2}\s*(?:[.)]\s*|\s+)(?=[가-힣])/, '').replace(/\s+/g, ' ').replace(/[\s,]+$/, '').trim())
    // 영문 주소가 앞에 붙은 경우 국문 시도부터 쓴다
    .map((s) => { const i = s.search(new RegExp(`${SIDO_HEAD}\\S*\\s`)); return i > 0 && /[A-Za-z]/.test(s.slice(0, i)) ? s.slice(i) : s; })
    .filter((s) => s.length >= 6 && /[시군구]\s/.test(`${s} `) && !/중국|China|베트남|Vietnam|일본|Japan/i.test(s));
}
/** 국내 주소가 하나도 없으면 해외 공장으로 본다 */
export const isForeign = (raw) => !splitAddresses(raw).length && /[A-Za-z]{3,}|중국|일본|베트남/.test(raw || '');

/** 같은 공장인지 비교하기 위한 주소 열쇠: 시도·시군구·도로명·건물번호. 도로명이 없으면 공백 없앤 원문 */
export function addressKey(addr) {
  const p = parseRoad(addr);
  const sido = sidoOf(addr), sgg = sigunguOf(addr).split(' ')[0];
  if (p && p.main !== null) return `${sido}|${sgg}|${p.road}|${p.main}-${p.sub}`;
  return `${sido}|${sgg}|${addr.replace(/\(.*?\)/g, '').replace(/[\s,.]/g, '')}`;
}
const hash = (s) => createHash('sha1').update(s).digest('base64url').slice(0, 10);
export const siteIdOf = (company, addr) => hash(`${nameKey(company)}#${addressKey(addr)}`);

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && v.trim() !== '-' && Number.isFinite(+v) ? +v : null);

/** 머리글 행을 찾아 열 위치를 정한다(양식이 조금 바뀌어도 읽히도록 이름으로 찾는다) */
export function locateColumns(rows) {
  const h = rows.findIndex((r) => r && r.some((c) => c === '기업명') && r.some((c) => c === '인증번호'));
  if (h < 0) throw new Error("엑셀에서 '기업명'·'인증번호' 머리글을 찾지 못했습니다");
  const head = rows[h], top = rows[h - 1] || [];
  const col = (name) => head.findIndex((c) => typeof c === 'string' && c.replace(/\s/g, '') === name);
  const impact = {};
  // 위 행에 영향범주 이름(자원발자국 …)이 있고, 그 아래 6칸이 총량·단위·제조전·제조·사용·폐기
  top.forEach((c, i) => { const k = IMPACTS.find((x) => typeof c === 'string' && c.replace(/\s/g, '') === x.label.replace(/\s/g, '')); if (k) impact[k.id] = i; });
  if (impact.carbon === undefined) throw new Error('탄소발자국 열을 찾지 못했습니다');
  const start = col('시작'), end = col('종료');
  return { header: h, company: col('기업명'), scope: col('영향범주'), certType: col('인증구분'), certNo: col('인증번호'), group: col('제품군'), product: col('인증제품명'), address: col('공장주소'), impact, start, end };
}

function impactOf(r, i, groupId, product = '') {
  const total = num(r[i]);
  const raw = String(r[i + 1] ?? '').trim();
  const u = unitOf(raw);
  const notes = [];
  // 레디믹스트 콘크리트는 모두 ㎥ 기준이다. 원자료에 ㎡로 적힌 몇 건은 오기로 보고 ㎥로 맞춘다.
  if (groupId === 'remicon' && u.unit === 'm²') { u.unit = 'm³'; u.base = 'm³'; notes.push(`원자료 단위가 '${raw}'로 적혀 있어 ㎥로 보정했습니다`); }
  // 포대·통 단위는 제품명에 무게가 있으면 1톤 기준으로 환산해 벌크 제품과 견줄 수 있게 한다.
  const kg = product.match(/(\d+(?:\.\d+)?)\s*(?:kg|㎏)(?![\w/])/i);
  if (groupId && ['개', '포대', '통'].includes(u.unit) && kg && +kg[1] > 0) {
    notes.push(`포장 단위(${kg[1]}kg)를 1톤 기준으로 환산해 비교합니다`);
    return { total, raw, unit: 'ton', base: u.unit, scale: 1000 / +kg[1], stages: [r[i + 2], r[i + 3], r[i + 4], r[i + 5]].map(num), notes };
  }
  return { total, raw, unit: u.unit, base: u.base, scale: u.scale, stages: [r[i + 2], r[i + 3], r[i + 4], r[i + 5]].map(num), notes };
}

/** 엑셀 행들 → { products, excluded, meta } */
export function parseRecords(rows) {
  const C = locateColumns(rows);
  const products = [], excluded = [], seen = new Map();
  const funnel = { total: 0, production: 0, construction: 0, totalLow: 0, constructionLow: 0 };
  const companies = new Set(), consCompanies = new Set();
  const titleRow = rows.slice(0, C.header).flat().filter((x) => typeof x === 'string');
  for (const r of rows.slice(C.header + 1)) {
    if (!r || !r[C.certNo] || !r[C.company]) continue;
    funnel.total++;
    const isLow = String(r[C.scope] ?? '').trim() === '저탄소제품';
    if (isLow) funnel.totalLow++;
    companies.add(String(r[C.company]).replace(/\s+/g, ' ').trim());
    const group = String(r[C.group] ?? '').trim();
    const product = String(r[C.product] ?? '').replace(/\s+/g, ' ').trim();
    const company = String(r[C.company]).replace(/\s+/g, ' ').trim();
    if (group === '생산재') funnel.production++;
    const gid = classify(product, company, group);
    if (!gid) { if (group === '생산재') excluded.push({ company, product }); continue; }
    funnel.construction++;
    if (isLow) funnel.constructionLow++;
    consCompanies.add(company);
    const carbon = impactOf(r, C.impact.carbon, gid, product);
    const others = IMPACTS.filter((x) => x.id !== 'carbon' && C.impact[x.id] !== undefined).map((x) => { const v = impactOf(r, C.impact[x.id]); return { id: x.id, label: x.label, total: v.total, unit: v.raw, stages: v.stages }; });
    const addresses = splitAddresses(r[C.address]);
    let certNo = String(r[C.certNo]).trim();
    const dup = seen.get(certNo) || 0; seen.set(certNo, dup + 1);
    const id = dup ? `${certNo}~${dup + 1}` : certNo;
    products.push({
      id, certNo, company, scope: String(r[C.scope] ?? '').trim(), certType: String(r[C.certType] ?? '').trim(),
      group: gid, family: GROUP[gid].family, product, spec: specOf(gid, product),
      addressRaw: String(r[C.address] ?? '').trim(), addresses, foreign: !addresses.length && isForeign(r[C.address]),
      sites: addresses.map((a) => siteIdOf(company, a)),
      start: excelDate(r[C.start]), end: excelDate(r[C.end]),
      carbon: { total: carbon.total, unit: carbon.unit, raw: carbon.raw, scale: carbon.scale, cmp: carbon.total === null ? null : carbon.total * carbon.scale, stages: carbon.stages },
      others, notes: [...carbon.notes, ...(addresses.length ? [] : [isForeign(r[C.address]) ? '해외 공장이라 지도에 표시하지 않습니다' : '공장주소가 비어 있거나 읽을 수 없습니다'])],
    });
  }
  funnel.companies = companies.size; funnel.constructionCompanies = consCompanies.size;
  const asOf = titleRow.join(' ').match(/(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\.?\s*기준/);
  return { products, excluded, funnel, title: titleRow[0] || '', summary: titleRow[1] || '', asOf: asOf ? `${asOf[1]}-${asOf[2].padStart(2, '0')}-${asOf[3].padStart(2, '0')}` : null };
}
