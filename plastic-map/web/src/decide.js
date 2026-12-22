// 최적 업체 선정 계산 (화면과 분리된 순수 함수, test/decide.test.mjs에서 검증)
import { calcLca, distanceKm } from './lib.js';

export const CRITERIA = [
  { id: 'distance', label: '수송거리', hint: '업체에서 도착지까지 거리. 짧을수록 높은 점수' },
  { id: 'carbon', label: '탄소발자국', hint: '수송량 전체의 온실가스. 적을수록 높은 점수' },
  { id: 'focus', label: '플라스틱 전문도', hint: '허가 품목 중 플라스틱이 차지하는 비율' },
  { id: 'trust', label: '데이터 신뢰도', hint: '설비명·동력·최신성·검토된 LCA 보유 여부(각 25점)' },
];
export const PRESETS = {
  balanced: { label: '균형', w: { distance: 40, carbon: 40, focus: 10, trust: 10 } },
  distance: { label: '최소 거리', w: { distance: 100, carbon: 0, focus: 0, trust: 0 } },
  carbon: { label: '최소 탄소', w: { distance: 0, carbon: 100, focus: 0, trust: 0 } },
};
export const DEFAULTS = { tons: 10, maxKm: 100, detour: 1.3, scope: 'transport', vehicle: 'tkm', kmPerL: 3.5, payload: 10, roundTrip: true };

const RANK = { verified: 2, review: 1 };
/** 업체의 처리 단계 탄소(kgCO2e/t): 확정·검토 중 LCA → 처리 방법 기본값 순서. 초안은 쓰지 않는다 */
export function processFactor(f, lca, factors) {
  const recs = lca.filter((r) => r.facility_id === f.id && RANK[r.status])
    .map((r) => ({ r, c: calcLca(r.data, factors) })).filter((x) => x.c.perTon !== null)
    .sort((a, b) => RANK[b.r.status] - RANK[a.r.status] || b.r.year - a.r.year);
  if (recs.length) return { value: recs[0].c.perTon, source: 'lca', year: recs[0].r.year, missing: recs[0].c.missing.length };
  const d = factors.find((x) => x.id === `proc_${f.method}`);
  return d && d.value !== null ? { value: d.value, source: 'default' } : { value: null, source: null };
}

export function transportKg(km, o, factors) {
  const val = (id) => factors.find((x) => x.id === id)?.value ?? null;
  if (o.vehicle === 'fuel') {
    const ef = val('diesel');
    if (ef === null || !(o.kmPerL > 0) || !(o.payload > 0)) return null;
    return (Math.ceil(o.tons / o.payload) * km * (o.roundTrip ? 2 : 1) / o.kmPerL) * ef;
  }
  const ef = val('truck');
  return ef === null ? null : o.tons * km * ef;
}

function trustOf(f, proc) {
  const parts = [!f.flags.includes('method_only'), f.powerKw > 0, !f.flags.includes('stale'), proc.source === 'lca'];
  return parts.filter(Boolean).length / 4;
}
const totalOf = (w) => CRITERIA.reduce((s, c) => s + (w[c.id] || 0), 0);
const scoreOf = (s, w, total) => (total > 0 ? (CRITERIA.reduce((a, c) => a + s[c.id] * (w[c.id] || 0), 0) / total) * 100 : 0);
const better = (a, b) => b.score - a.score || a.km - b.km || (a.f.name < b.f.name ? -1 : 1);

/** 0.1 간격의 모든 가중치 조합 */
export function weightGrid(n = CRITERIA.length, steps = 10) {
  const out = [];
  const rec = (left, acc) => { if (acc.length === n - 1) return out.push([...acc, left]); for (let i = 0; i <= left; i++) rec(left - i, [...acc, i]); };
  rec(steps, []);
  return out;
}

/**
 * road: null이면 직선거리 × 우회계수, 객체면 { [업체id]: { km, min } } 도로거리를 쓴다.
 * 반환: { rows, excluded: {far, noRoad, noProcess, same}, best, carbonReady }
 */
export function evaluate({ list, dest, road, o, weights, factors, lca }) {
  const excluded = { far: 0, noRoad: 0, noProcess: 0, same: 0 };
  let rows = [], carbonReady = true, nearestFar = null;
  for (const f of list) {
    if (!f.lat) continue;
    const straight = distanceKm(dest, f);
    if (straight < 0.05) { excluded.same++; continue; } // 도착지에 있는 업체 자신
    // 직선으로도 최대 거리를 넘으면 도로거리를 요청하지 않으므로 먼저 '거리 초과'로 센다.
    if (road && straight <= o.maxKm && !road[f.id]) { excluded.noRoad++; continue; }
    const km = road?.[f.id] ? road[f.id].km : straight * o.detour;
    if (km > o.maxKm) { excluded.far++; if (!nearestFar || km < nearestFar.km) nearestFar = { name: f.name, km }; continue; }
    const proc = processFactor(f, lca, factors);
    const transport = transportKg(km, o, factors);
    if (transport === null) carbonReady = false;
    if (o.scope === 'all' && proc.value === null) { excluded.noProcess++; continue; }
    const process = proc.value === null ? null : proc.value * o.tons;
    rows.push({ f, straight, km, min: road?.[f.id].min ?? null, transport, proc, process, carbon: transport === null ? null : o.scope === 'all' ? transport + process : transport, focus: f.plasticCodes.length / (f.plasticCodes.length + f.otherCodeCount), trust: trustOf(f, proc) });
  }
  // 계수가 비어 있으면 탄소 항목은 점수에서 뺀다.
  const w = carbonReady ? weights : { ...weights, carbon: 0 };
  const total = totalOf(w);
  const span = (k) => { const v = rows.map((r) => r[k]); return [Math.min(...v), Math.max(...v)]; };
  const low = (v, [a, b]) => (b - a < 1e-9 ? 1 : (b - v) / (b - a));
  if (rows.length) {
    const ds = span('km'), cs = carbonReady ? span('carbon') : null;
    for (const r of rows) {
      r.s = { distance: low(r.km, ds), carbon: cs ? low(r.carbon, cs) : 0, focus: r.focus, trust: r.trust };
      r.score = scoreOf(r.s, w, total);
    }
    rows.sort(better);
    for (const r of rows) r.pareto = carbonReady && !rows.some((q) => q.km <= r.km && q.carbon <= r.carbon && (q.km < r.km || q.carbon < r.carbon));
    // 가중치 안정도: 가중치를 바꿔도 1위를 지키는 비율
    const grid = weightGrid().filter((g) => carbonReady || g[1] === 0);
    const wins = new Map();
    for (const g of grid) {
      const gw = Object.fromEntries(CRITERIA.map((c, i) => [c.id, g[i]]));
      const top = rows.reduce((a, r) => { const s = scoreOf(r.s, gw, 10); return !a || s > a.s + 1e-9 || (Math.abs(s - a.s) <= 1e-9 && r.km < a.r.km) ? { r, s } : a; }, null);
      wins.set(top.r.f.id, (wins.get(top.r.f.id) || 0) + 1);
    }
    for (const r of rows) r.stability = (wins.get(r.f.id) || 0) / grid.length;
  }
  const min = (k) => rows.reduce((a, r) => (!a || r[k] < a[k] || (r[k] === a[k] && r.km < a.km) ? r : a), null);
  return { rows, excluded, carbonReady, nearestFar, best: rows.length ? { score: rows[0], distance: min('km'), carbon: carbonReady ? min('carbon') : null } : null, total };
}
