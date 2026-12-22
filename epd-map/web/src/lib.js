/** G-PM 내장판(서버 없이 정적 파일만): VITE_STATIC=1 로 빌드한다 */
export const STATIC = import.meta.env.VITE_STATIC === '1';
/** public 폴더 파일의 주소. 내장판은 하위 폴더에서 열려 상대경로로 만든다 */
export const asset = (p) => import.meta.env.BASE_URL + String(p).replace(/^\//, '');
const NOT_IN_STATIC = '도로거리 계산은 G-PM 내장판에서 지원하지 않습니다';
/** 내장판 API: 자료는 파일에서 읽고, 주소 검색은 OpenStreetMap(Nominatim)에 직접 묻는다 */
async function staticApi(path, body) {
  if (path === '/data') return fetch(asset('epd-data.json')).then((r) => r.json());
  if (path === '/uncert') throw new Error('미인증 공장 자료는 G-PM 내장판에 포함되어 있지 않습니다');
  if (path === '/address/suggest') return [];
  if (path === '/address/search') {
    const q = String(body?.q || '').trim();
    const u = new URL('https://nominatim.openstreetmap.org/search');
    u.search = new URLSearchParams({ q, format: 'jsonv2', countrycodes: 'kr', limit: '6', 'accept-language': 'ko', addressdetails: '0' });
    const j = await fetch(u).then((r) => (r.ok ? r.json() : Promise.reject(new Error('주소 검색 서버에 연결하지 못했습니다')))).catch((e) => { throw new Error(e.message || '주소 검색 서버에 연결하지 못했습니다'); });
    return { results: j.map((x) => ({ label: x.display_name, lat: +x.lat, lng: +x.lon, level: 'building', source: 'OpenStreetMap' })), notes: [] };
  }
  throw new Error(NOT_IN_STATIC);
}

export async function api(path, { method = 'GET', body } = {}) {
  if (STATIC) return staticApi(path, body);
  let r;
  try {
    r = await fetch(`/api${path}`, { method, headers: method === 'GET' ? {} : { 'Content-Type': 'application/json' }, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) });
  } catch { throw new Error('서버에 연결할 수 없습니다. 서버가 실행 중인지 확인하세요.'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `요청 실패 (${r.status})`);
  return j;
}

export const SCOPES = [{ id: '환경성적', label: '환경성적표지' }, { id: '저탄소제품', label: '저탄소제품' }];
/** cert: 'cert' 인증 제품만 / 'uncert' 미인증 공장만 / 'both' 함께. ustatus: 미인증 공장의 상태(비우면 전체) */
export const EMPTY = { q: '', scopes: [], families: [], groups: [], regions: [], sido: [], area: '', validOnly: true, soonOnly: false, roughOk: true, cert: 'cert', ustatus: [] };
export const CERT_MODES = STATIC ? [] : [['cert', '인증 제품'], ['uncert', '미인증 공장'], ['both', '함께 보기']];
/** 권역: 레미콘 인증의 권역 구분(수도권·충청도·전라도·강원도·경상도·제주도)과 같다. 수도권은 '경기도'로 부른다 */
export const REGIONS = [
  { id: '경기도', label: '경기도', sido: ['서울', '인천', '경기'], hint: '서울·인천·경기 (레미콘 인증의 수도권)' },
  { id: '충청도', label: '충청도', sido: ['대전', '세종', '충북', '충남'], hint: '대전·세종·충북·충남' },
  { id: '전라도', label: '전라도', sido: ['광주', '전북', '전남'], hint: '광주·전북·전남' },
  { id: '강원도', label: '강원도', sido: ['강원'], hint: '강원' },
  { id: '경상도', label: '경상도', sido: ['부산', '대구', '울산', '경북', '경남'], hint: '부산·대구·울산·경북·경남' },
  { id: '제주도', label: '제주도', sido: ['제주'], hint: '제주' },
];
export const REGION_OF = Object.fromEntries(REGIONS.flatMap((r) => r.sido.map((s) => [s, r.id])));
/** 레미콘 제품명의 권역 표기 → 권역 */
export const NAME_REGION = { 수도권: '경기도', 충청도: '충청도', 전라도: '전라도', 강원도: '강원도', 경상도: '경상도', 제주도: '제주도' };
/** 권역을 바꾸면 그 권역 밖의 지역 선택은 지운다 */
export const pickRegions = (f, regions) => ({ regions, sido: regions.length ? f.sido.filter((s) => regions.some((r) => REGIONS.find((x) => x.id === r).sido.includes(s))) : f.sido });
export const sidoIn = (regions, all) => (regions.length ? all.filter((s) => regions.some((r) => REGIONS.find((x) => x.id === r)?.sido.includes(s))) : all);
export const SOON_DAYS = 90;
const DAY = 864e5;
export const today = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
export const daysLeft = (end, t = today()) => (end ? Math.round((Date.parse(`${end}T00:00:00`) - t) / DAY) : null);
export const isExpired = (p, t) => p.end && daysLeft(p.end, t) < 0;

/** 서버 데이터에 화면에서 쓸 값(검색어, 공장별 제품, 남은 일수)을 덧붙인다 */
export function prepare(raw) {
  const t = today();
  // 미인증 공장 조사에만 있는 제품군(인증 사례 없음 10종)은 이름 찾기용 표(group)에만 넣고 groups 목록에는 넣지 않는다
  const ugroups = raw.ugroups || [];
  const ubgroups = ugroups.filter((g) => g.part === 'B').map((g) => ({ id: g.id, family: g.family, label: g.label, uncertOnly: true, title: '인증 사례가 없는 제품군(미인증 공장 조사에만 있음)' }));
  const group = Object.fromEntries([...ubgroups, ...raw.groups].map((g) => [g.id, g]));
  const family = Object.fromEntries(raw.families.map((f) => [f.id, f]));
  const sites = raw.sites.map((s) => ({ ...s, products: [] }));
  const siteMap = new Map(sites.map((s) => [s.id, s]));
  const products = raw.products.map((p) => {
    const left = daysLeft(p.end, t);
    const x = { ...p, left, expired: left !== null && left < 0, soon: left !== null && left >= 0 && left <= SOON_DAYS, groupLabel: group[p.group]?.label || p.group };
    x.siteList = p.sites.map((id) => siteMap.get(id)).filter(Boolean);
    x.sido = [...new Set(x.siteList.map((s) => s.sido).filter(Boolean))];
    if (!x.sido.length) x.sido = [p.foreign ? '해외' : '미상'];
    x.regions = [...new Set(x.sido.map((s) => REGION_OF[s] || s))];
    x.text = `${p.company} ${p.product} ${x.groupLabel} ${p.certNo} ${p.addresses.join(' ')} ${p.spec?.label || ''} ${p.scope}`.toLowerCase();
    return x;
  });
  for (const p of products) for (const s of p.siteList) s.products.push(p);
  for (const s of sites) { s.text = `${s.company} ${s.address}`.toLowerCase(); s.places = placesOf(s); }
  // 같은 도로 위치로 추정돼 좌표가 똑같은 공장들은 지도에서만 둘레에 조금씩 떨어뜨려 찍는다(약 120m).
  // 거리 계산과 좌표 표시는 원래 좌표를 쓴다.
  const stacks = new Map();
  for (const s of sites) if (s.lat) { const k = `${s.lat.toFixed(5)},${s.lng.toFixed(5)}`; (stacks.get(k) ?? stacks.set(k, []).get(k)).push(s); }
  for (const list of stacks.values()) list.forEach((s, i) => {
    s.stack = list.length;
    if (list.length === 1) { s.mlat = s.lat; s.mlng = s.lng; return; }
    const a = (2 * Math.PI * i) / list.length, r = 0.0011 * (1 + Math.floor(i / 8) * 0.6);
    s.mlat = s.lat + r * Math.cos(a); s.mlng = s.lng + (r * Math.sin(a)) / Math.cos((s.lat * Math.PI) / 180);
  });
  return { ...raw, group, family, sites, siteMap, products, productMap: new Map(products.map((p) => [p.id, p])),
    ugroup: Object.fromEntries(ugroups.map((g) => [g.id, g])), ubgroups, ustatus: raw.ustatus || [], ustatusLabel: Object.fromEntries((raw.ustatus || []).map((x) => [x.id, x.label])) };
}

/** 회사명 비교용 키: (주)·주식회사·공장 표시를 뗀다 */
export const coKey = (n) => String(n || '')
  .replace(/\(주\)|㈜|주식회사|\(유\)|유한회사|\(합\)|합자회사|농업회사법인/g, ' ')
  .replace(/\([^)]*(공장|지점|사업소|사업장)\)/g, ' ').trim()
  .replace(/\s+\S*(공장|지점|사업소|사업장)$/, '')
  .replace(/[\s()\-_,.&·]/g, '').toLowerCase();

/**
 * 미인증 공장 조사 자료(/api/uncert)에 화면용 값을 덧붙인다.
 * 공장 하나에 제품군(items)이 여럿일 수 있다. 각 제품군의 gkeys는 '제품군 상세' 필터에서 맞춰 볼 id들이다
 * (인증 사례가 있는 제품군은 대응하는 인증 제품군 id, 없는 제품군은 그 자체 id).
 */
export function prepareUncert(raw, db) {
  const sites = raw.sites.map((s) => {
    const items = s.items.map((it) => {
      const g = db.ugroup[it.g];
      return { ...it, label: g?.label || it.g, family: g?.family || 'finish', gkeys: g?.part === 'A' ? g.epd : [it.g], statusLabel: db.ustatusLabel[it.status] || it.status };
    });
    const x = { ...s, uncert: true, items, regions: [REGION_OF[s.sido] || s.sido || '미상'] };
    x.family = items[0].family;
    x.text = `${s.company} ${s.address || ''} ${s.complex || ''} ${items.map((i) => `${i.label} ${i.product || ''} ${i.statusLabel}`).join(' ')}`.toLowerCase();
    x.places = placesOf(x);
    return x;
  });
  // 좌표가 같은 공장(읍·면 중심 등)은 인증 공장과도 겹치지 않게 조금 더 바깥 둘레에 떨어뜨려 찍는다(약 180m~).
  const key = (s) => `${s.lat.toFixed(5)},${s.lng.toFixed(5)}`;
  const certAt = new Map();
  for (const s of db.sites) if (s.lat) certAt.set(key(s), (certAt.get(key(s)) || 0) + 1);
  const stacks = new Map();
  for (const s of sites) if (s.lat) (stacks.get(key(s)) ?? stacks.set(key(s), []).get(key(s))).push(s);
  for (const [k, list] of stacks) list.forEach((s, i) => {
    s.stack = list.length + (certAt.get(k) || 0);
    if (s.stack === 1) { s.mlat = s.lat; s.mlng = s.lng; return; }
    const per = 10, ring = Math.floor(i / per), n = Math.min(per, list.length - ring * per);
    const a = (2 * Math.PI * (i % per)) / n + ring * 0.3, r = 0.0017 * (1 + ring * 0.55);
    s.mlat = s.lat + r * Math.cos(a); s.mlng = s.lng + (r * Math.sin(a)) / Math.cos((s.lat * Math.PI) / 180);
  });
  // 같은 회사의 인증 공장(상세에서 링크)
  const byCo = new Map();
  for (const s of db.sites) { const k = coKey(s.company); if (k.length >= 2) (byCo.get(k) ?? byCo.set(k, []).get(k)).push(s); }
  return { meta: raw.meta, sites, siteMap: new Map(sites.map((s) => [s.id, s])), byCo };
}

/**
 * 미인증 공장 거르기. 공장 단위 조건(검색어·권역·지역·위치 정밀도)을 만족하고,
 * 제품군 단위 조건(분류·상세·상태)을 모두 만족하는 제품군이 하나라도 있어야 한다. skip은 productMatch와 같다.
 * 영향범주·유효기간은 인증 제품에만 쓰는 조건이라 보지 않는다.
 */
export function uncertFilter(f, skip) {
  const q = tokens(f.q), ag = areaQuery(f.area), st = f.ustatus || [];
  const item = (it) => (skip === 'families' || any(f.families, [it.family])) && (skip === 'groups' || any(f.groups, it.gkeys)) && (skip === 'ustatus' || any(st, [it.status]));
  const site = (s) => (skip === 'q' || q.every((t) => s.text.includes(t))) && (skip === 'regions' || any(f.regions, s.regions)) && (skip === 'sido' || any(f.sido, [s.sido]))
    && (skip === 'area' || !ag.length || areaHit(s, ag)) && (f.roughOk || (s.precision !== 'sgg' && s.precision !== 'none'));
  return { item, site };
}
/** 조건에 맞는 미인증 공장. match = 조건에 맞는 제품군들, family = 그중 첫 제품군의 분류(지도 색) */
export function uncertSites(list, f) {
  const { item, site } = uncertFilter(f);
  const out = [];
  for (const s of list) { if (!site(s)) continue; const m = s.items.filter(item); if (m.length) out.push({ ...s, match: m, family: m[0].family }); }
  return out;
}
/** 필터 옆 건수: 미인증 공장 수(한 공장은 키마다 한 번) */
export function uncertCount(list, f, skip, keys) {
  const { item, site } = uncertFilter(f, skip), m = {};
  for (const s of list) {
    if (!site(s)) continue;
    const ks = new Set();
    for (const it of s.items) if (item(it)) for (const k of [].concat(keys(it, s))) ks.add(k);
    for (const k of ks) m[k] = (m[k] || 0) + 1;
  }
  return m;
}

// ── 지역 직접 입력: 시·군·구·읍·면·동 이름 ──
// 주소에서 행정구역 이름(…시·군·구·읍·면·동·리·가, 시도)만 골라 둔다. '화성로'·'번길' 같은 도로 이름은 넣지 않는다.
const ADMIN = /[가-힣0-9](?:시|도|군|구|읍|면|동|리|가)$/;
function placesOf(s) {
  // 건물번호 앞부분 + 첫 괄호(법정동)만 본다. 번호 뒤의 '나동 303호', '101동' 같은 건물 표시는 빼기 위해서다.
  const a = String(s.address || '');
  const head = a.split(/\s(?:산\s?)?\d+(?:-\d+)?(?=[\s,(]|$)/)[0];
  const paren = a.match(/\(([^)]*)\)/)?.[1] || '';
  const words = `${head} ${paren} ${s.sigungu || ''}`.split(/[\s,()·[\]]+/).filter((w) => w.length >= 2 && ADMIN.test(w));
  return [...new Set([s.sido, ...words].filter(Boolean))];
}
/** '화성시', '송산동', '화성 송산' (띄어쓰면 모두 만족), '화성, 평택' (쉼표는 또는) */
export const areaQuery = (text) => String(text || '').split(/[,/]/).map((g) => g.trim().split(/\s+/).filter(Boolean)).filter((g) => g.length);
/** 이름 앞부분만 맞아도 된다: '화성' → 화성시, '정왕' → 정왕동·정왕1동 */
export const areaHit = (s, groups) => groups.some((g) => g.every((t) => s.places?.some((w) => w.startsWith(t))));
const SIDO_WORD = /(?:도|특별시|광역시|특별자치시)$/;
/** 입력한 이름에 맞는 지역 이름 후보(같은 이름의 동이 여러 시에 있을 때 고를 수 있게). 공장이 많은 곳부터 */
export function placeHints(sites, text, limit = 8) {
  const parts = String(text || '').split(/[,/]/);
  const g = areaQuery(parts[parts.length - 1])[0];
  if (!g) return [];
  const last = g[g.length - 1], m = new Map();
  for (const s of sites) {
    if ((!s.products?.length && !s.uncert) || !areaHit(s, [g])) continue;
    const w = s.places.find((x) => x.startsWith(last));
    const sgg = (s.sigungu || '').split(' ').filter(Boolean);
    let label;
    if (w === s.sido || SIDO_WORD.test(w)) label = s.sido;
    else if (sgg.includes(w)) label = sgg.slice(0, sgg.indexOf(w) + 1).join(' ');
    else {
      const em = w.endsWith('리') ? s.places.find((x) => /[읍면]$/.test(x)) : null;
      label = [...sgg, em, w].filter(Boolean).join(' ');
    }
    m.set(label, (m.get(label) || 0) + 1);
  }
  return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko')).slice(0, limit).map(([k]) => k);
}
/** 후보를 고르면 입력 중인 마지막 묶음만 바꾼다 */
export const applyHint = (text, label) => { const parts = String(text || '').split(/[,/]/).map((x) => x.trim()); parts[parts.length - 1] = label; return parts.filter(Boolean).join(', '); };

const any = (sel, vals) => !sel.length || sel.some((s) => vals.includes(s));
const tokens = (q) => q.trim().toLowerCase().split(/\s+/).filter(Boolean);
/** skip에 적힌 조건만 빼고 제품을 거른다(필터 옆 건수 계산용) */
export function productMatch(f, skip) {
  const q = tokens(f.q), ag = areaQuery(f.area);
  return (p) => (skip === 'q' || q.every((t) => p.text.includes(t)))
    && (skip === 'scopes' || any(f.scopes, [p.scope]))
    && (skip === 'families' || any(f.families, [p.family]))
    && (skip === 'groups' || any(f.groups, [p.group]))
    && (skip === 'regions' || any(f.regions, p.regions))
    && (skip === 'sido' || any(f.sido, p.sido))
    && (skip === 'area' || !ag.length || p.siteList.some((s) => areaHit(s, ag)))
    && (!f.validOnly || !p.expired)
    && (!f.soonOnly || p.soon);
}
export const countBy = (list, get) => { const m = {}; for (const x of list) for (const k of [].concat(get(x))) m[k] = (m[k] || 0) + 1; return m; };
export const activeCount = (f) => f.scopes.length + f.families.length + f.groups.length + f.regions.length + f.sido.length + (f.area?.trim() ? 1 : 0) + (f.q ? 1 : 0) + (f.validOnly ? 0 : 1) + (f.soonOnly ? 1 : 0) + (f.roughOk ? 0 : 1) + (f.cert && f.cert !== 'cert' ? 1 : 0) + (f.ustatus?.length || 0);

/** 걸러진 제품 → 지도에 찍을 공장(제품이 하나라도 남은 곳). 핀 색은 남은 제품의 대분류 중 가장 많은 것 */
export function sitesOf(products, f) {
  const by = new Map(), ag = areaQuery(f.area);
  for (const p of products) for (const s of p.siteList) {
    if (!f.roughOk && (s.precision === 'sgg' || s.precision === 'none')) continue;
    // 여러 공장이 함께 쓰는 인증이라도, 권역·지역을 골랐으면 그 안의 공장만 찍는다
    if (f.regions?.length && !f.regions.includes(REGION_OF[s.sido])) continue;
    if (f.sido?.length && !f.sido.includes(s.sido)) continue;
    if (ag.length && !areaHit(s, ag)) continue;
    (by.get(s) ?? by.set(s, []).get(s)).push(p);
  }
  return [...by].map(([s, ps]) => {
    const c = countBy(ps, (p) => p.family);
    return { ...s, match: ps, family: Object.keys(c).sort((a, b) => c[b] - c[a])[0] };
  });
}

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
/** 탄소발자국처럼 크기가 제각각인 값: 유효숫자 3자리 */
export const sig = (n) => (n === null || n === undefined || !Number.isFinite(n) ? '–' : n === 0 ? '0' : Math.abs(n) >= 100 ? fmt(n, 0) : Math.abs(n) >= 10 ? fmt(n, 1) : Math.abs(n) >= 1 ? fmt(n, 2) : Math.abs(n) >= 0.01 ? fmt(n, 3) : n.toExponential(2));
export const ymd = (s) => (s ? s.replace(/-/g, '.') : '–');

const UNIT_TEXT = { 'm³': '㎥', 'm²': '㎡', ton: 't' };
export const unitText = (u) => UNIT_TEXT[u] || u;
/** 비교값(환산 후) 표기: 215 kgCO₂e/㎥ */
export const carbonCmp = (p) => (p.carbon.cmp === null ? '값 없음' : `${sig(p.carbon.cmp)} kgCO₂e/${unitText(p.carbon.unit)}`);
/** 원자료 표기 그대로 */
export const carbonRaw = (p) => (p.carbon.total === null ? '값 없음' : `${sig(p.carbon.total)} ${p.carbon.raw.replace('CO2', 'CO₂')}`);

export const PRECISION = {
  building: { label: '건물 위치', short: '정확' },
  facility: { label: '같은 업체의 공공데이터 좌표', short: '정확' },
  source: { label: '원자료 좌표', short: '정확' },
  near: { label: '같은 도로의 가까운 건물 기준', short: '근처' },
  certsite: { label: '같은 주소 인증 공장의 좌표', short: '근처' },
  road: { label: '도로 위치(건물번호 미확인)', short: '도로' },
  ri: { label: '리·동 중심', short: '대략' },
  emd: { label: '읍·면·동 중심', short: '대략' },
  sgg: { label: '시·군·구 중심(주소를 찾지 못함)', short: '시군구' },
  none: { label: '좌표 없음', short: '없음' },
};
export const precisionText = (s) => { const p = PRECISION[s.precision] || PRECISION.none; return s.errorM ? `${p.label}, 오차 약 ${s.errorM >= 1000 ? `${fmt(s.errorM / 1000, 1)}km` : `${s.errorM}m`}` : p.label; };

export function downloadCsv(name, head, rows) {
  const esc = (v) => { let s = String(v ?? ''); if (/^[=+@\t-]/.test(s) && !/^-?\d/.test(s)) s = `'${s}`; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = '﻿' + [head, ...rows].map((r) => r.map(esc).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/** 값들의 중앙값 */
export const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
