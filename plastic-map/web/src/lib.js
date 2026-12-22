/* G-PM 정적판: 서버·DB 없이 plastic-data.json(공공데이터 스냅샷)을 읽는다.
   LCA 기록과 배출계수 수정은 이 브라우저(localStorage)에만 저장된다. 도로거리·동기화는 지원하지 않는다. */
export const asset = (p) => `${import.meta.env.BASE_URL}${p}`;
const LS_LCA = 'plastic-lca-v1', LS_FACT = 'plastic-factors-v1';
let snap;
const load = () => (snap ??= fetch(asset('plastic-data.json')).then((r) => { if (!r.ok) throw new Error('데이터를 불러오지 못했습니다'); return r.json(); }));
const jget = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const nominatim = async (q) => {
  const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=0&countrycodes=kr&accept-language=ko&limit=5&q=${encodeURIComponent(q)}`);
  if (!r.ok) throw new Error('주소 검색에 실패했습니다');
  return (await r.json()).map((x) => ({ label: x.display_name.split(', ').reverse().join(' '), lat: +x.lat, lng: +x.lon, level: 'road', errorM: null, source: 'OpenStreetMap' }));
};
export async function api(path, { method = 'GET', body } = {}) {
  const [p, qs] = path.split('?'); const d = await load();
  if (method === 'GET') {
    if (p === '/facilities') return d.facilities;
    if (p === '/meta') return d.meta;
    if (p === '/status') return d.status;
    if (p === '/excluded') return d.excluded[new URLSearchParams(qs).get('reason')] || [];
    if (p === '/factors') { const o = jget(LS_FACT, {}); return d.factors.map((f) => (o[f.id] ? { ...f, ...o[f.id] } : f)); }
    if (p === '/lca') return jget(LS_LCA, []);
  }
  if (p === '/address/suggest') return [];
  if (p === '/address/search') return { results: await nominatim(body.q), notes: [] };
  if (p.startsWith('/route')) throw new Error('G-PM 안에서는 도로거리를 지원하지 않습니다(직선거리로 계산)');
  if (p === '/sync') throw new Error('G-PM 안에서는 동기화를 지원하지 않습니다');
  let m;
  if ((m = p.match(/^\/factors\/([\w-]+)$/)) && method === 'PUT') { const o = jget(LS_FACT, {}); o[m[1]] = { label: body.label, unit: body.unit, value: body.value, source: body.source || '' }; localStorage.setItem(LS_FACT, JSON.stringify(o)); return api('/factors'); }
  if (p === '/lca' && method === 'POST') { const l = jget(LS_LCA, []), f = d.facilities.find((x) => x.id === String(body.facility_id)); const rec = { ...body, id: Date.now(), facility_id: body.facility_id, facility_name: f?.name || '', created: new Date().toISOString(), updated: new Date().toISOString() }; l.push(rec); localStorage.setItem(LS_LCA, JSON.stringify(l)); return rec; }
  if ((m = p.match(/^\/lca\/(\d+)$/))) {
    const l = jget(LS_LCA, []), i = l.findIndex((x) => x.id === +m[1]); if (i < 0) throw new Error('기록을 찾을 수 없습니다');
    if (method === 'DELETE') { l.splice(i, 1); localStorage.setItem(LS_LCA, JSON.stringify(l)); return { ok: true }; }
    l[i] = { ...l[i], ...body, id: l[i].id, updated: new Date().toISOString() }; localStorage.setItem(LS_LCA, JSON.stringify(l)); return l[i];
  }
  throw new Error('지원하지 않는 요청입니다');
}

export const EMPTY = { q: '', methods: [], procs: [], procMode: 'all', materials: [], sido: [], hideMetal: true, powerOnly: false, lcaOnly: false };
const any = (sel, vals) => !sel.length || sel.some((s) => vals.includes(s));

/** skip에 적힌 조건만 빼고 필터링한다(필터 옆 건수 계산용) */
export function applyFilters(list, f, lcaIds, skip) {
  const q = f.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return list.filter((x) =>
    (skip === 'q' || q.every((t) => `${x.name} ${x.address} ${x.equipment} ${x.special}`.toLowerCase().includes(t)))
    && (skip === 'methods' || any(f.methods, x.methods))
    && (skip === 'procs' || !f.procs.length || (f.procMode === 'all' ? f.procs.every((p) => x.processes.includes(p)) : any(f.procs, x.processes)))
    && (skip === 'materials' || any(f.materials, x.materials))
    && (skip === 'sido' || any(f.sido, [x.sido]))
    && (!f.hideMetal || !x.flags.includes('metal_recovery'))
    && (!f.powerOnly || x.powerKw > 0)
    && (!f.lcaOnly || lcaIds.has(x.id)));
}
export const countBy = (list, get) => { const m = {}; for (const x of list) for (const k of [].concat(get(x))) m[k] = (m[k] || 0) + 1; return m; };
export const activeCount = (f) => f.methods.length + f.procs.length + f.materials.length + f.sido.length + (f.q ? 1 : 0) + (f.powerOnly ? 1 : 0) + (f.lcaOnly ? 1 : 0) + (f.hideMetal ? 0 : 1);

const R = 6371;
export function distanceKm(a, b) {
  const rad = Math.PI / 180, dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
export function circle({ lat, lng }, km, n = 96) {
  const pts = [], rad = Math.PI / 180, d = km / R, la = lat * rad;
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * 2 * Math.PI;
    const la2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(t));
    pts.push([lng + Math.atan2(Math.sin(t) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(la2)) / rad, la2 / rad]);
  }
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [pts] } };
}
export const coord = (f) => `${Math.abs(f.lat).toFixed(5)}° ${f.lat >= 0 ? 'N' : 'S'}, ${Math.abs(f.lng).toFixed(5)}° ${f.lng >= 0 ? 'E' : 'W'}`;
export const fmt = (n, d = 1) => (n === null || n === undefined || !Number.isFinite(n) ? '–' : n.toLocaleString('ko-KR', { maximumFractionDigits: d }));
export const when = (s) => (s ? new Date(s).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' }) : '–');

/** LCA 계산: 수량 × 계수. 수량이나 계수가 비어 있으면 합계에서 제외하고 개수를 알린다 */
export function calcLca(data, factors) {
  const map = Object.fromEntries(factors.map((f) => [f.id, f]));
  const rows = [], missing = [];
  let total = 0, outMass = 0, hasMass = false;
  for (const [side, list] of [['in', data.inputs || []], ['out', data.outputs || []]]) for (const r of list) {
    const a = r.amount === '' || r.amount === null || r.amount === undefined ? null : +r.amount;
    if (side === 'out' && a !== null && r.unit === 't') { outMass += a; hasMass = true; }
    if (!r.factorId) continue;
    const f = map[r.factorId];
    if (a === null) { missing.push(`${r.name}: 수량 없음`); continue; }
    if (!f || f.value === null) { missing.push(`${r.name}: 계수 미설정`); continue; }
    if (f.unit !== r.unit) { missing.push(`${r.name}: 단위 불일치(${r.unit}/${f.unit})`); continue; }
    const kg = a * f.value;
    rows.push({ name: r.name, kg }); total += kg;
  }
  const treated = data.treated === '' || data.treated === null || data.treated === undefined ? null : +data.treated;
  return { total, rows: rows.sort((a, b) => Math.abs(b.kg) - Math.abs(a.kg)), missing, perTon: rows.length && treated > 0 ? total / treated : null, balance: treated > 0 && hasMass ? (outMass / treated) * 100 : null, outMass };
}

export function downloadCsv(name, head, rows) {
  const esc = (v) => { let s = String(v ?? ''); if (/^[=+@\t]/.test(s)) s = `'${s}`; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = '﻿' + [head, ...rows].map((r) => r.map(esc).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/** 처리 방법은 색과 모양을 함께 써서 구분한다 */
export const SHAPES = {
  mechanical: '<circle cx="12" cy="12" r="8.5"/>',
  pre: '<path d="M12 2.5 21.5 12 12 21.5 2.5 12Z"/>',
  recovery: '<rect x="4" y="4" width="16" height="16" rx="2"/>',
  chemical: '<path d="M12 2.5 20.5 7.2V16.8L12 21.5 3.5 16.8V7.2Z"/>',
  energy: '<path d="M12 3 21.5 20.5H2.5Z"/>',
};
export const pinSvg = (m, color, size = 24, stroke = '#fff') => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${color}" stroke="${stroke}" stroke-width="2" stroke-linejoin="round">${SHAPES[m]}</svg>`;

export const FLAG_LABELS = {
  coord_invalid: '좌표가 없거나 국내 범위를 벗어났습니다',
  coord_mismatch: '좌표가 주소의 시도와 다릅니다. 위치 확인이 필요합니다',
  metal_recovery: '귀금속·유가금속 회수 업체로 추정됩니다',
  stale: '데이터 기준일이 1년 넘었습니다',
  method_only: '설비명 없이 처리 방법(전문처리분야)만 등록되어 있습니다',
};
export const STATUS = { draft: '초안', review: '검토 중', verified: '확정' };
