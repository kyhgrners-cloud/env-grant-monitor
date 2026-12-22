// API 처리기. 로컬 서버(server/index.mjs)와 Cloudflare Worker(worker/index.mjs)가 함께 쓴다.
// 저장소는 동기(node:sqlite)든 비동기(D1)든 상관없도록 모든 호출을 await 한다.
import { search as searchAddress, suggest } from './geocode.mjs';
import { line, table } from './route.mjs';
import { EXCLUSION_LABELS, MATERIALS, METHODS, PLASTIC_CODES, PROCESSES, SIDO } from './taxonomy.mjs';

const STATUSES = ['draft', 'review', 'verified'];
export const fail = (status, msg) => Object.assign(new Error(msg), { status });
const num = (v) => (v === null || v === '' || v === undefined ? null : Number(v));

function pointOf(p) {
  const lat = Number(p?.lat), lng = Number(p?.lng);
  if (!(lat > 33 && lat < 38.7 && lng > 124.5 && lng < 131)) throw fail(400, '도착지가 국내 범위를 벗어났습니다');
  return { lat, lng };
}
function cleanLca(b) {
  const year = +b.year;
  if (!Number.isInteger(year) || year < 2000 || year > 2100) throw fail(400, '기준연도를 확인하세요');
  if (!STATUSES.includes(b.status)) throw fail(400, '상태 값이 올바르지 않습니다');
  const d = b.data || {};
  const rows = (list) => (Array.isArray(list) ? list : []).slice(0, 200).map((r) => {
    const amount = num(r.amount);
    if (amount !== null && !Number.isFinite(amount)) throw fail(400, `'${r.name}'의 수량이 숫자가 아닙니다`);
    return { name: String(r.name || '').slice(0, 100), process: String(r.process || '').slice(0, 30), amount, unit: String(r.unit || '').slice(0, 20), factorId: String(r.factorId || '').slice(0, 40), quality: String(r.quality || '').slice(0, 20), note: String(r.note || '').slice(0, 500) };
  });
  const treated = num(d.treated);
  if (treated !== null && (!Number.isFinite(treated) || treated < 0)) throw fail(400, '연간 처리량을 확인하세요');
  if (b.status !== 'draft' && !treated) throw fail(400, '검토 요청·확정에는 연간 폐플라스틱 처리량이 필요합니다');
  return { year, status: b.status, data: { boundary: String(d.boundary || 'gate').slice(0, 20), treated, author: String(d.author || '').slice(0, 50), memo: String(d.memo || '').slice(0, 2000), inputs: rows(d.inputs), outputs: rows(d.outputs) } };
}

const META = {
  processes: PROCESSES.map(({ id, label }) => ({ id, label })), methods: METHODS, materials: MATERIALS, sido: SIDO, exclusionLabels: EXCLUSION_LABELS,
  plasticCodes: Object.fromEntries(Object.entries(PLASTIC_CODES).map(([k, v]) => [k, v[0]])),
};

/**
 * @param store   저장소 (server/store.mjs 또는 worker/store-d1.mjs)
 * @param status  () => 상태 화면에 덧붙일 값 { apiReady, syncHours, nextSync, cloud }
 * @param sync    () => '지금 동기화' 결과
 * @param vworldKey VWorld 인증키(없으면 빈 문자열)
 */
export function makeRoutes(store, { status, sync, vworldKey = '' }) {
  let gazCache = { key: undefined, rows: [] };
  async function gaz() {
    const key = (await store.syncs(1))[0]?.id ?? null;
    if (gazCache.key !== key) gazCache = { key, rows: await store.gazetteer() };
    return gazCache.rows;
  }
  const geo = { vworldKey: vworldKey || '' };

  return [
    ['GET', /^\/api\/facilities$/, () => store.facilities()],
    ['GET', /^\/api\/meta$/, () => META],
    ['GET', /^\/api\/status$/, async () => ({ ...status(), funnel: await store.meta.get('funnel'), coverage: await store.meta.get('coverage'), syncs: await store.syncs(), changes: await store.changes() })],
    ['GET', /^\/api\/excluded$/, (m, q) => store.excluded(q.get('reason'))],
    ['POST', /^\/api\/sync$/, () => sync()],
    ['GET', /^\/api\/factors$/, () => store.factors()],
    ['PUT', /^\/api\/factors\/([\w-]{1,40})$/, async (m, q, b) => {
      const value = num(b.value);
      if (value !== null && !Number.isFinite(value)) throw fail(400, '계수는 숫자여야 합니다');
      if (!b.label || !b.unit) throw fail(400, '이름과 단위를 입력하세요');
      await store.setFactor(m[1], { label: String(b.label).slice(0, 80), unit: String(b.unit).slice(0, 20), value, source: String(b.source || '').slice(0, 500) });
      return store.factors();
    }],
    ['POST', /^\/api\/address\/suggest$/, async (m, q, b) => suggest(String(b.q || '').slice(0, 100), await gaz())],
    ['POST', /^\/api\/address\/search$/, async (m, q, b) => searchAddress(String(b.q || '').slice(0, 100), await gaz(), geo)],
    ['POST', /^\/api\/route$/, async (m, q, b) => {
      const ids = new Set((Array.isArray(b.ids) ? b.ids : []).slice(0, 500).map(String));
      return table(pointOf(b.dest), (await store.facilities()).filter((f) => ids.has(f.id) && f.lat));
    }],
    ['POST', /^\/api\/route\/line$/, async (m, q, b) => {
      const f = await store.facility(String(b.id));
      if (!f?.lat) throw fail(404, '업체 좌표가 없습니다');
      return line(f, pointOf(b.dest));
    }],
    ['GET', /^\/api\/lca$/, (m, q) => store.lcaList(q.get('facility'))],
    ['POST', /^\/api\/lca$/, async (m, q, b) => {
      const f = await store.facility(String(b.facility_id));
      if (!f) throw fail(404, '업체를 찾을 수 없습니다');
      const id = await store.lcaSave({ facility_id: f.id, facility_name: f.name, ...cleanLca(b) });
      return store.lcaGet(id);
    }],
    ['PUT', /^\/api\/lca\/(\d+)$/, async (m, q, b) => {
      const id = await store.lcaSave({ id: +m[1], ...cleanLca(b) });
      if (!id) throw fail(404, '기록을 찾을 수 없습니다');
      return store.lcaGet(id);
    }],
    ['DELETE', /^\/api\/lca\/(\d+)$/, async (m) => { if (!(await store.lcaDelete(+m[1]))) throw fail(404, '기록을 찾을 수 없습니다'); return { ok: true }; }],
  ];
}

/** 경로에 맞는 처리기를 실행한다. readBody는 GET이 아닐 때만 부른다 */
export async function dispatch(routes, method, pathname, searchParams, readBody) {
  for (const [m, re, fn] of routes) {
    const match = pathname.match(re);
    if (match && m === method) return fn(match, searchParams, m === 'GET' ? null : await readBody());
  }
  throw fail(404, '없는 주소입니다');
}
