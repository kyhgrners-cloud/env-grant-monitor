// 그리너스 EPD 컨설팅 자료(/api/gcm, 내 PC 전용) 계산. 화면과 분리된 순수 함수(test/gcm.test.mjs).
// 자료는 scripts/build-gcm.mjs가 관리 엑셀에서 만든다. 담당자 이름이 들어 있어 온라인판에는 없다.
import { REGION_OF, REGIONS } from './lib.js';

export const GSTATUS = [
  ['done', '완료'], ['active', '진행중'], ['planned', '진행 예정'], ['hold', '보류'], ['cancel', '취소'], ['lost', '타업체 수행'], ['other', '기타'],
];
export const GSTATUS_LABEL = Object.fromEntries(GSTATUS);
export const KIND_LABEL = { epd: '환경성적표지', intl: '국제통용 EPD', green: '녹색기술인증', other: '기타 컨설팅', '': '미기재' };
export const SCOPE_LABEL = { env: '환경성적', low: '저탄소', both: '환경성적+저탄소', '': '–' };
export const SUBS = ['신규', '갱신', '전환'];
export const HOW_LABEL = {
  date: '인증 시작일이 프로젝트 취득월과 같은 시기',
  conv: '환경성적 인증 뒤 저탄소제품으로 전환',
  origin: '최초 인증을 수행(그 뒤 갱신·변경)',
  renew: '갱신을 수행(그 뒤 변경)',
};
export const CONF_LABEL = { sure: '확실', likely: '유력', guess: '추정' };
const FOREIGN = /이탈리아|볼로냐|유럽|해외|중국|베트남/;
const monthIdx = (d) => +d.slice(0, 4) * 12 + +d.slice(5, 7) - 1;
const ym = (i) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** 대표 세부유형(신규/갱신/전환) */
export function subMain(sub) {
  if (sub.includes('전환')) return '전환';
  if (sub.includes('신규')) return '신규';
  if (sub.includes('갱신')) return '갱신';
  return '기타';
}

/** /api/gcm 응답에 화면용 값을 붙인다 */
export function prepareGcm(raw, db, today = new Date()) {
  const now = today.toISOString().slice(0, 10);
  const projects = raw.projects.filter((p) => p.status !== 'dup').map((p) => {
    const regions = [...new Set(p.sido.map((s) => REGION_OF[s]).filter(Boolean))];
    const foreign = FOREIGN.test(p.areaText);
    const family = p.groups.map((g) => db.group[g]?.family).find(Boolean) || 'other';
    const lead = p.start && p.target && p.target >= p.start ? monthIdx(p.target) - monthIdx(p.start) : null;
    return {
      ...p, regions, foreign,
      region: foreign ? '해외' : regions.length > 1 ? '다권역' : regions[0] || '미기재',
      family, familyLabel: db.family[family]?.label || '기타·비건설',
      groupLabel: p.groups.map((g) => db.group[g]?.label).filter(Boolean).join(', '),
      scope: p.env && p.low ? 'both' : p.low ? 'low' : p.env ? 'env' : '',
      subMain: subMain(p.sub),
      year: p.status === 'done' && p.target ? p.target.slice(0, 4) : null,
      lead: lead !== null && lead <= 36 ? lead : null,
      open: p.status === 'active' || p.status === 'planned',
      overdue: (p.status === 'active' || p.status === 'planned') && p.target && p.target.slice(0, 7) < now.slice(0, 7),
      current: p.current || [], products: p.products || [],
    };
  });
  const pmap = new Map(projects.map((p) => [p.id, p]));
  // 고객사(기업) 단위
  const clients = new Map();
  for (const p of projects) {
    const c = clients.get(p.client) ?? clients.set(p.client, { key: p.client, name: p.clientName, epd: p.client.startsWith('e:'), projects: [], staff: new Set(), names: new Set() }).get(p.client);
    c.projects.push(p); p.staff.forEach((s) => c.staff.add(s)); c.names.add(p.company);
  }
  for (const c of clients.values()) {
    c.projects.sort((a, b) => (a.target || a.start || '9').localeCompare(b.target || b.start || '9'));
    const done = c.projects.filter((p) => p.status === 'done');
    c.done = done.length; c.first = done[0]?.target || null; c.last = done[done.length - 1]?.target || null;
    c.open = c.projects.filter((p) => p.open).length;
    c.lost = c.projects.some((p) => p.status === 'lost');
    c.current = [...new Set(c.projects.flatMap((p) => p.current))];
    c.family = done[0]?.family || c.projects[0]?.family;
  }
  // 인증 제품 → 수행 프로젝트
  const byProduct = new Map(Object.entries(raw.byProduct || {}).map(([id, l]) => [id, { ...l, project: pmap.get(l.by) }]).filter(([, l]) => l.project));
  for (const c of clients.values()) for (const id of c.current) { const pr = db.productMap.get(id); if (pr) (c.products ??= []).push(pr); }
  const staffNames = [...new Set(projects.flatMap((p) => p.staff))];
  return { meta: raw.meta, projects, pmap, clients, byProduct, staffNames, now };
}

/** 핵심 수치 */
export function gcmKpis(g, db) {
  const ps = g.projects, done = ps.filter((p) => p.status === 'done');
  const epdDone = done.filter((p) => p.kind === 'epd');
  const valid = db.products.filter((p) => !p.expired);
  const mine = valid.filter((p) => g.byProduct.has(p.id));
  const leads = done.map((p) => p.lead).filter((v) => v !== null);
  const year = g.now.slice(0, 4);
  return {
    total: ps.length, done: done.length, open: ps.filter((p) => p.open).length,
    hold: ps.filter((p) => p.status === 'hold').length, cancel: ps.filter((p) => p.status === 'cancel').length, lost: ps.filter((p) => p.status === 'lost').length,
    clients: new Set(ps.map((p) => p.client)).size, doneClients: new Set(done.map((p) => p.client)).size,
    certified: epdDone.reduce((a, p) => a + (p.count || 0), 0),
    valid: valid.length, mine: mine.length, share: valid.length ? mine.length / valid.length : 0,
    mineCompanies: new Set(mine.map((p) => p.company)).size,
    leadMedian: median(leads), leadN: leads.length,
    thisYear: done.filter((p) => p.year === year).length, year,
    firstYear: done.map((p) => p.year).filter(Boolean).sort()[0] || null,
  };
}

/** 연도별 완료(세부유형별) + 진행·예정(목표 연도별) */
export function byYear(g) {
  const years = new Set();
  const out = {};
  for (const p of g.projects) {
    const y = p.status === 'done' ? p.year : p.open && p.target ? p.target.slice(0, 4) : null;
    if (!y) continue;
    years.add(y);
    const r = (out[y] ??= { year: y, done: 0, open: 0, products: 0, 신규: 0, 갱신: 0, 전환: 0, 기타: 0, env: 0, low: 0 });
    if (p.status === 'done') { r.done++; r[p.subMain]++; r.products += p.kind === 'epd' ? p.count || 0 : 0; if (p.low) r.low++; if (p.env) r.env++; } else r.open++;
  }
  return [...years].sort().map((y) => out[y]);
}

/** 월별: 최근 n개월 완료 + 앞으로 m개월 목표(진행·예정) */
export function byMonth(g, back = 24, ahead = 12) {
  const t = monthIdx(g.now);
  const rows = [];
  for (let i = t - back + 1; i <= t + ahead; i++) rows.push({ m: ym(i), done: 0, open: 0, future: i > t, now: i === t });
  const at = Object.fromEntries(rows.map((r) => [r.m, r]));
  for (const p of g.projects) {
    if (!p.target) continue;
    const r = at[p.target.slice(0, 7)];
    if (!r) continue;
    if (p.status === 'done') r.done++; else if (p.open) r.open++;
  }
  return rows;
}

/** 묶어 세기: key(p) → { n, done, open, products } */
export function tally(ps, key) {
  const m = new Map();
  for (const p of ps) for (const k of [].concat(key(p))) {
    const r = m.get(k) ?? m.set(k, { key: k, n: 0, done: 0, open: 0, products: 0, clients: new Set() }).get(k);
    r.n++; if (p.status === 'done') { r.done++; r.products += p.kind === 'epd' ? p.count || 0 : 0; } if (p.open) r.open++;
    r.clients.add(p.client);
  }
  return [...m.values()].map((r) => ({ ...r, clients: r.clients.size })).sort((a, b) => b.done - a.done || b.n - a.n);
}

/** 담당자별: 완료·진행, 최근 12개월 완료, 주 제품군, 혼자/함께 */
export function byStaff(g) {
  const t = monthIdx(g.now);
  const rows = new Map();
  for (const p of g.projects) for (const s of p.staff) {
    const r = rows.get(s) ?? rows.set(s, { name: s, n: 0, done: 0, open: 0, recent: 0, products: 0, solo: 0, fam: {}, first: null, last: null, overdue: 0 }).get(s);
    r.n++;
    if (p.status === 'done') {
      r.done++; r.products += p.kind === 'epd' ? p.count || 0 : 0;
      if (p.target && t - monthIdx(p.target) < 12 && monthIdx(p.target) <= t) r.recent++;
      if (p.target) { if (!r.first || p.target < r.first) r.first = p.target; if (!r.last || p.target > r.last) r.last = p.target; }
      r.fam[p.familyLabel] = (r.fam[p.familyLabel] || 0) + 1;
    }
    if (p.open) r.open++;
    if (p.overdue) r.overdue++;
    if (p.staff.length === 1) r.solo++;
  }
  return [...rows.values()].map((r) => ({ ...r, main: Object.entries(r.fam).sort((a, b) => b[1] - a[1])[0]?.[0] || '–' }))
    .sort((a, b) => b.done - a.done || b.n - a.n);
}

/**
 * 현재 유효 인증 중 그리너스 수행 비중: 제품군 분류별, 레미콘 권역별(공장 기준)
 */
export function marketShare(g, db) {
  const valid = db.products.filter((p) => !p.expired);
  const fam = db.families.map((f) => {
    const ps = valid.filter((p) => p.family === f.id);
    const mine = ps.filter((p) => g.byProduct.has(p.id));
    return { id: f.id, label: f.label, family: f, n: ps.length, mine: mine.length, share: ps.length ? mine.length / ps.length : 0, companies: new Set(mine.map((p) => p.company)).size };
  }).filter((r) => r.n).sort((a, b) => b.mine - a.mine || b.n - a.n);
  const regions = REGIONS.map((r) => ({ id: r.id, plants: new Set(), mine: new Set() }));
  const at = Object.fromEntries(regions.map((r) => [r.id, r]));
  for (const p of valid) {
    if (p.group !== 'remicon') continue;
    const m = g.byProduct.has(p.id);
    for (const s of p.siteList) { const r = at[REGION_OF[s.sido]]; if (!r) continue; r.plants.add(s.id); if (m) r.mine.add(s.id); }
  }
  return { fam, regions: regions.map((r) => ({ id: r.id, plants: r.plants.size, mine: r.mine.size, share: r.plants.size ? r.mine.size / r.plants.size : 0 })) };
}

/**
 * 갱신 기회: 그리너스가 수행한 현재 인증 중 앞으로 `months`개월 안에 끝나는 것을 기업별로 묶는다.
 * 같은 고객에 진행·예정 프로젝트가 있으면 '진행 중'으로 표시한다.
 */
export function renewals(g, db, months = 12) {
  const t = monthIdx(g.now);
  const byCo = new Map();
  for (const [id, l] of g.byProduct) {
    const p = db.productMap.get(id);
    if (!p?.end) continue;
    const left = monthIdx(p.end) - t;
    if (left < 0 || left >= months) continue;
    const c = g.clients.get(l.project.client);
    const k = l.project.client;
    const r = byCo.get(k) ?? byCo.set(k, { key: k, company: p.company, products: [], first: p.end, staff: new Set(), open: c?.open || 0, openProjects: c?.projects.filter((x) => x.open) || [], sites: new Set() }).get(k);
    r.products.push(p); if (p.end < r.first) r.first = p.end; l.staff.forEach((s) => r.staff.add(s)); p.sites.forEach((s) => r.sites.add(s));
  }
  return [...byCo.values()].map((r) => ({ ...r, staff: [...r.staff], sites: r.sites.size, low: r.products.filter((p) => p.scope === '저탄소제품').length })).sort((a, b) => a.first.localeCompare(b.first));
}

/** 진행·예정 파이프라인: 목표월 순 */
export const pipeline = (g) => g.projects.filter((p) => p.open).sort((a, b) => (a.target || '9999').localeCompare(b.target || '9999'));

/** 상태별 건수(보류·취소·타업체 포함) */
export const statusCounts = (g) => GSTATUS.map(([id, label]) => ({ id, label, n: g.projects.filter((p) => p.status === id).length })).filter((r) => r.n);

/** 프로젝트 필터 */
export function filterProjects(ps, f) {
  const q = (f.q || '').trim().toLowerCase();
  return ps.filter((p) => (!f.status || p.status === f.status) && (!f.year || p.year === f.year || (!p.year && p.target?.startsWith(f.year)))
    && (!f.staff || p.staff.includes(f.staff)) && (!f.family || p.family === f.family) && (!f.region || p.region === f.region || p.regions.includes(f.region))
    && (!f.sub || p.subMain === f.sub) && (!f.link || (f.link === 'linked' ? p.products.length : f.link === 'company' ? p.epdCompany && !p.products.length : !p.epdCompany))
    && (!q || `${p.company} ${p.clientName} ${p.epdCompany || ''} ${p.areaText} ${p.groupRaw} ${p.productText} ${p.staff.join(' ')}`.toLowerCase().includes(q)));
}
