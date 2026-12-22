// 인증 현황 대시보드 계산 (화면과 분리된 순수 함수, test/dash.test.mjs에서 검증)
import { REGION_OF, REGIONS } from './lib.js';

/** 레미콘 주요 원료. 위에서부터 검사한다(플라이애시시멘트가 플라이애시로 잡히지 않게 혼합시멘트를 먼저 본다) */
// 제품군 상세(server/taxonomy.mjs의 기초시멘트)와 id가 같다
export const MATERIALS = [
  { id: 'opc', label: '포틀랜드시멘트', short: 'OPC', desc: '1종 보통·3종 조강·4종 저열' },
  { id: 'slag', label: '고로슬래그시멘트', short: 'PSC', desc: '1~3종, 포스멘트 포함' },
  { id: 'blend', label: '기타 혼합시멘트', short: '혼합', desc: '플라이애시·저발열·기포 시멘트' },
  { id: 'ggbs', label: '고로슬래그미분말', short: 'GGBS', desc: '콘크리트용 혼화재 3종' },
  { id: 'fa', label: '플라이애시(정제회)', short: 'FA', desc: '발전소 정제회' },
];
export const materialOf = (p) => (MATERIALS.some((m) => m.id === p.group) ? p.group : null);

/** 전국 레미콘 공장 수(인증 범위를 가늠하는 분모). 출처를 함께 보여준다 */
export const ASSOC = {
  national: 1075, capital: 195,
  source: '한국레미콘공업협회 「전국 레미콘 업체 공장 현황」 2025년 말 기준',
  via: 'IB토마토 2026.08.07 보도 인용',
  url: 'https://newstomato.com/ReadNews.aspx?no=1309630',
};

const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const regionsOfProduct = (p, siteOf) => [...new Set(p.sites.map((id) => REGION_OF[siteOf(id)?.sido]).filter(Boolean))];

/** 레미콘 권역별: 공장(주소) 기준과 제품 기준을 함께 센다. 권역은 공장 위치로 정한다 */
export function remiconByRegion(products, siteOf) {
  const out = Object.fromEntries(REGIONS.map((r) => [r.id, { id: r.id, plants: new Set(), lowPlants: new Set(), products: 0, low: 0, companies: new Set(), carbon: [] }]));
  for (const p of products) {
    if (p.group !== 'remicon') continue;
    for (const id of p.sites) { const r = out[REGION_OF[siteOf(id)?.sido]]; if (!r) continue; r.plants.add(id); if (p.scope === '저탄소제품') r.lowPlants.add(id); }
    for (const rid of regionsOfProduct(p, siteOf)) { const r = out[rid]; r.products++; if (p.scope === '저탄소제품') r.low++; r.companies.add(p.company); if (p.carbon.cmp !== null && p.spec?.strength === 24) r.carbon.push(p.carbon.cmp); }
  }
  return REGIONS.map((x) => { const r = out[x.id]; return { id: r.id, plants: r.plants.size, lowPlants: r.lowPlants.size, products: r.products, low: r.low, companies: r.companies.size, median24: median(r.carbon) }; });
}

/** 원료별 인증 현황 */
export function materialStats(products) {
  return MATERIALS.map((m) => {
    const ps = products.filter((p) => materialOf(p) === m.id);
    const c = ps.map((p) => p.carbon.cmp).filter((v) => v !== null);
    return { ...m, products: ps.length, companies: new Set(ps.map((p) => p.company)).size, low: ps.filter((p) => p.scope === '저탄소제품').length, min: c.length ? Math.min(...c) : null, max: c.length ? Math.max(...c) : null, median: median(c), list: ps };
  });
}

export const quarterOf = (d) => `${d.slice(0, 4)}.${Math.floor((+d.slice(5, 7) - 1) / 3) + 1}Q`;
/** 분기 목록(처음 ~ 마지막) */
export function quarters(from, to) {
  const out = []; let y = +from.slice(0, 4), q = Math.floor((+from.slice(5, 7) - 1) / 3) + 1;
  const ey = +to.slice(0, 4), eq = Math.floor((+to.slice(5, 7) - 1) / 3) + 1;
  while (y < ey || (y === ey && q <= eq)) { out.push(`${y}.${q}Q`); if (++q > 4) { q = 1; y++; } }
  return out;
}
export const CERT_TYPES = ['최초', '갱신', '파생', '변경', '동일'];

/**
 * 시간 흐름: 현재 유효한 인증의 시작일 기준.
 * byType: 분기별 인증구분 건수, plants: 분기별로 처음 인증이 시작된 레미콘 공장 수(누적), lowShare: 분기별 저탄소 비율
 */
export function timeline(products, siteOf, group) {
  const ps = products.filter((p) => p.start && (!group || p.group === group));
  if (!ps.length) return null;
  const starts = ps.map((p) => p.start).sort();
  const qs = quarters(starts[0], starts[starts.length - 1]);
  const byType = Object.fromEntries(qs.map((q) => [q, Object.fromEntries(CERT_TYPES.map((t) => [t, 0]))]));
  const low = Object.fromEntries(qs.map((q) => [q, [0, 0]]));
  for (const p of ps) { const q = quarterOf(p.start); if (byType[q][p.certType] !== undefined) byType[q][p.certType]++; low[q][1]++; if (p.scope === '저탄소제품') low[q][0]++; }
  // 공장별로 가장 이른 시작일 → 그 분기에 '인증 공장'이 된 것으로 센다
  const first = new Map();
  for (const p of ps) for (const id of p.sites) if (!first.has(id) || p.start < first.get(id)) first.set(id, p.start);
  const newPlants = Object.fromEntries(qs.map((q) => [q, Object.fromEntries([...REGIONS.map((r) => [r.id, 0]), ['all', 0]])]));
  for (const [id, d] of first) { const q = quarterOf(d), r = REGION_OF[siteOf(id)?.sido]; newPlants[q].all++; if (r) newPlants[q][r]++; }
  const cum = {}; const run = Object.fromEntries([...REGIONS.map((r) => [r.id, 0]), ['all', 0]]);
  for (const q of qs) { for (const k of Object.keys(run)) run[k] += newPlants[q][k]; cum[q] = { ...run }; }
  const recent = qs.slice(-4).reduce((a, q) => { for (const t of CERT_TYPES) a[t] += byType[q][t]; return a; }, Object.fromEntries(CERT_TYPES.map((t) => [t, 0])));
  const recentTotal = Object.values(recent).reduce((a, b) => a + b, 0);
  return { qs, byType, low, newPlants, cum, recent, recentTotal, firstShareRecent: recentTotal ? recent['최초'] / recentTotal : null };
}

/** 제품군 분류·상세별 건수와 비율 */
export function groupShares(products, groups, families) {
  const total = products.length || 1;
  const byG = {}; for (const p of products) byG[p.group] = (byG[p.group] || 0) + 1;
  const lowG = {}; for (const p of products) if (p.scope === '저탄소제품') lowG[p.group] = (lowG[p.group] || 0) + 1;
  const fam = families.map((f) => {
    const gs = groups.filter((g) => g.family === f.id && byG[g.id]).map((g) => ({ ...g, n: byG[g.id], low: lowG[g.id] || 0, share: byG[g.id] / total })).sort((a, b) => b.n - a.n);
    const n = gs.reduce((a, g) => a + g.n, 0);
    return { ...f, n, share: n / total, groups: gs, low: gs.reduce((a, g) => a + g.low, 0) };
  }).filter((f) => f.n).sort((a, b) => b.n - a.n);
  return { total: products.length, families: fam };
}
