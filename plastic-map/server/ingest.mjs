// 원자료(공공데이터포털 API 또는 CSV) → 정제된 업체 목록
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import {
  PLASTIC_CODES, parseProcesses, methodsOf, exclusionReason, parsePower, looksLikeMetalRecovery, sidoOf, sigunguOf,
} from './taxonomy.mjs';

export const API_URL = 'https://api.data.go.kr/openapi/tn_pubr_public_tret_was_api';

const ALIASES = {
  name: ['flctNm', '시설명'], road: ['lctnRoadNmAddr', '소재지도로명주소'], lot: ['lctnLotnoAddr', '소재지지번주소'],
  lat: ['lat', 'latitude', '위도'], lng: ['lot', 'longitude', '경도'], biz: ['busNm', '업종명'], special: ['speTretAreaNm', '전문처리분야명'],
  waste: ['tretWasInf', '처리폐기물정보'], area: ['busArea', '영업구역'], equip: ['flctEquNm', '시설·장비명', '시설장비명'],
  permit: ['permiYmd', '허가일자'], tel: ['telno', '전화번호'], org: ['mngInstNm', '관리기관명'], date: ['crtrYmd', '데이터기준일자'],
};

function normalize(rec) {
  const low = {};
  for (const [k, v] of Object.entries(rec)) low[k.trim().toLowerCase()] = v;
  const out = {};
  for (const [key, names] of Object.entries(ALIASES)) {
    out[key] = '';
    for (const n of names) {
      const v = low[n.toLowerCase()];
      if (v !== undefined && v !== null && String(v).trim() !== '') { out[key] = String(v).trim(); break; }
    }
  }
  return out;
}

export function parseCsv(buf) {
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); }
  catch { text = new TextDecoder('euc-kr').decode(buf); }
  text = text.replace(/^﻿/, '');
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell.replace(/\r$/, '')); rows.push(row); }
  const head = rows.shift() || [];
  return rows.filter((r) => r.length === head.length).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}

/** 프로젝트 폴더에서 가장 최근 CSV를 찾는다 */
export function findCsv(dirs) {
  const found = [];
  for (const d of dirs) {
    if (!fs.existsSync(d)) continue;
    for (const f of fs.readdirSync(d)) if (/폐기물처리업소.*\.csv$/i.test(f)) found.push(path.join(d, f));
  }
  return found.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0] || null;
}

/** 공공데이터포털 오픈API 전체 페이지 수집 */
export async function fetchApi(key, { rows = 1000, fetchImpl = fetch, onPage } = {}) {
  const k = key.includes('%') ? key : encodeURIComponent(key);
  const records = []; let total = Infinity;
  for (let page = 1; records.length < total && page <= 200; page++) {
    const url = `${API_URL}?serviceKey=${k}&pageNo=${page}&numOfRows=${rows}&type=json`;
    let body, lastErr;
    for (let attempt = 0; attempt < 3 && !body; attempt++) {
      try {
        const r = await fetchImpl(url, { signal: AbortSignal.timeout(60_000) });
        const t = await r.text();
        let j; try { j = JSON.parse(t); } catch { throw new Error(`JSON이 아닌 응답 (HTTP ${r.status})`); }
        const auth = j.OpenAPI_ServiceResponse?.cmmMsgHeader;
        if (auth) { const e = new Error(`${auth.returnAuthMsg} (${auth.errMsg})`); e.fatal = true; throw e; }
        const res = j.response || j;
        const code = String(res.header?.resultCode ?? '00');
        if (code === '03') { body = { items: [], totalCount: records.length }; break; }
        if (!['00', '0'].includes(code)) { const e = new Error(`API 오류 ${code}: ${res.header?.resultMsg}`); e.fatal = true; throw e; }
        if (!res.body) throw new Error('응답에 body가 없습니다');
        body = res.body;
      } catch (e) {
        lastErr = e;
        if (e.fatal) throw e;
        await new Promise((s) => setTimeout(s, 1500 * (attempt + 1)));
      }
    }
    if (!body) throw lastErr;
    let items = body.items?.item ?? body.items ?? [];
    if (!Array.isArray(items)) items = [items];
    total = +body.totalCount || records.length + items.length;
    records.push(...items);
    onPage?.(page, records.length, total);
    if (!items.length) break;
  }
  // 중간에 끊긴 수집을 정상 결과로 쓰면 업체가 대량 '폐업'으로 기록되므로 막는다.
  if (records.length < total * 0.98) throw new Error(`수집이 불완전합니다 (${records.length}/${total})`);
  return records;
}

const cleanName = (n) => n.replace(/\s+/g, ' ').replace(/㈜/g, '(주)').trim();
const keyName = (n) => cleanName(n).replace(/\(주\)|주식회사|\(유\)|유한회사|[\s()]/g, '');
const keyAddr = (a) => a.replace(/\(.*?\)/g, '').replace(/[\s,]/g, '');
const uniq = (a) => [...new Set(a)];

/** 원자료 → { facilities, funnel, excluded } */
export function build(rawRecords, { locate } = {}) {
  const recs = rawRecords.map(normalize);
  const funnel = { total: recs.length, plastic: 0, recycling: 0, qualifiedRows: 0, facilities: 0, excluded: {} };
  const excludedSamples = [];
  const merged = new Map();

  for (const r of recs) {
    const codes = uniq((r.waste.match(/\d{2}-\d{2}-\d{2}/g) || []));
    const plastic = codes.filter((c) => PLASTIC_CODES[c]);
    if (!plastic.length) continue;
    funnel.plastic++;
    if (!/재활용/.test(r.biz)) continue;
    funnel.recycling++;
    const proc = parseProcesses(r.equip, r.special);
    const reason = exclusionReason(r.equip, r.special, proc);
    if (reason) {
      funnel.excluded[reason] = (funnel.excluded[reason] || 0) + 1;
      excludedSamples.push({ name: cleanName(r.name), address: r.road || r.lot, equipment: r.equip, reason, org: r.org });
      continue;
    }
    funnel.qualifiedRows++;
    const addr = r.road || r.lot;
    const key = `${keyName(r.name)}|${keyAddr(r.lot && !r.road ? r.lot : addr)}`;
    const prev = merged.get(key);
    if (!prev) merged.set(key, { r, names: cleanName(r.name), rows: 1, codes, plastic, proc, equips: [r.equip].filter(Boolean), specials: [r.special].filter(Boolean), biz: [r.biz] });
    else {
      prev.rows++;
      prev.codes = uniq([...prev.codes, ...codes]);
      prev.plastic = uniq([...prev.plastic, ...plastic]);
      for (const [p, s] of proc) if (prev.proc.get(p) !== 'equipment') prev.proc.set(p, s);
      if (r.equip) prev.equips = uniq([...prev.equips, r.equip]);
      if (r.special) prev.specials = uniq([...prev.specials, r.special]);
      prev.biz = uniq([...prev.biz, r.biz]);
      for (const f of ['tel', 'area', 'lot', 'road']) if (!prev.r[f] && r[f]) prev.r[f] = r[f];
      if (r.date > prev.r.date) prev.r.date = r.date;
    }
  }

  const facilities = [];
  for (const [key, m] of merged) {
    const { r } = m;
    const lat = parseFloat(r.lat), lng = parseFloat(r.lng);
    const address = r.road || r.lot;
    const sido = sidoOf(r.road, r.lot, r.org);
    const inKorea = lat > 33 && lat < 38.7 && lng > 124.5 && lng < 131;
    const located = inKorea && locate ? locate(lng, lat) : null;
    const equipment = m.equips.join(' / ');
    const power = parsePower(m.equips[0]);
    const methods = methodsOf(m.proc);
    const flags = [];
    if (!inKorea) flags.push('coord_invalid');
    else if (located && sido !== '기타' && located !== sido) flags.push('coord_mismatch');
    if (looksLikeMetalRecovery(m.names, m.proc)) flags.push('metal_recovery');
    if (r.date && Date.now() - Date.parse(r.date) > 365 * 864e5) flags.push('stale');
    if (![...m.proc.values()].includes('equipment')) flags.push('method_only');
    facilities.push({
      id: createHash('sha1').update(key).digest('hex').slice(0, 12),
      name: m.names, address, lotAddress: r.lot, sido, sigungu: sigunguOf(r.road || r.lot),
      lat: inKorea ? lat : null, lng: inKorea ? lng : null,
      biz: uniq(m.biz.flatMap((b) => b.split('+'))).map((b) => b.replace('폐기물', '')),
      methods, method: methods[0] || 'pre',
      processes: [...m.proc.keys()],
      processSource: Object.fromEntries(m.proc),
      equipment, special: m.specials.join(' / '),
      powerKw: power.total, powerByProcess: power.byProcess,
      plasticCodes: m.plastic, materials: uniq(m.plastic.map((c) => PLASTIC_CODES[c][1])),
      otherCodeCount: m.codes.length - m.plastic.length,
      area: r.area, permit: r.permit, tel: r.tel, org: r.org, dataDate: r.date, rows: m.rows, flags,
    });
  }
  facilities.sort((a, b) => a.sido.localeCompare(b.sido, 'ko') || a.name.localeCompare(b.name, 'ko'));
  funnel.facilities = facilities.length;
  return { facilities, funnel, excluded: excludedSamples };
}
