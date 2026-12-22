// 공장 선택 계산 (화면과 분리된 순수 함수, test/decide.test.mjs에서 검증)
// 현장(도착지)에서 가까운 공장, 탄소발자국이 낮은 공장, 또는 둘을 가중합한 순위를 낸다.
import { distanceKm } from './lib.js';

export const PRESETS = {
  balanced: { label: '균형', w: 50 },
  distance: { label: '최단 거리', w: 100 },
  carbon: { label: '최저 탄소', w: 0 },
};
export const DEFAULTS = { maxKm: 60, detour: 1.3 };

/** 비교 조건(제품군·규격·단위)에 맞는 제품인지 */
export function specMatch(q) {
  return (p) => p.group === q.group && p.carbon.cmp !== null && (!q.unit || p.carbon.unit === q.unit)
    && (!q.spec.length || q.spec.includes(specKey(p)));
}
/** 규격 선택지에 쓰는 값: 강도가 있으면 강도, 아니면 규격 이름 */
export const specKey = (p) => (p.spec?.strength ? String(p.spec.strength) : p.spec?.label || '');

const low = (v, [a, b]) => (b - a < 1e-9 ? 1 : (b - v) / (b - a));
const scoreOf = (s, w) => (w / 100) * s.distance * 100 + (1 - w / 100) * s.carbon * 100;

/**
 * sites: [{ id, lat, lng, match: [제품…] }] — match는 이미 비교 조건으로 걸러진 제품
 * road: null이면 직선거리 × 우회계수, 객체면 { [공장id]: { km, min } } 도로거리
 * w: 거리 중요도(0~100). 탄소 중요도는 100 - w
 */
export function evaluate({ sites, dest, road, o, w }) {
  const excluded = { far: 0, noRoad: 0, noCoord: 0 };
  const rows = [];
  let nearestFar = null;
  for (const s of sites) {
    if (!s.lat) { excluded.noCoord++; continue; }
    const straight = distanceKm(dest, s);
    if (road && straight <= o.maxKm && !road[s.id]) { excluded.noRoad++; continue; }
    const km = road?.[s.id] ? road[s.id].km : straight * o.detour;
    if (km > o.maxKm) { excluded.far++; if (!nearestFar || km < nearestFar.km) nearestFar = { name: s.company, km }; continue; }
    // 한 공장에 조건에 맞는 제품이 여럿이면 탄소발자국이 가장 낮은 제품으로 견준다
    const ps = [...s.match].sort((a, b) => a.carbon.cmp - b.carbon.cmp);
    rows.push({ s, p: ps[0], others: ps.length - 1, straight, km, min: road?.[s.id]?.min ?? null, carbon: ps[0].carbon.cmp });
  }
  if (rows.length) {
    const span = (k) => { const v = rows.map((r) => r[k]); return [Math.min(...v), Math.max(...v)]; };
    const ds = span('km'), cs = span('carbon');
    for (const r of rows) { r.sc = { distance: low(r.km, ds), carbon: low(r.carbon, cs) }; r.score = scoreOf(r.sc, w); }
    rows.sort((a, b) => b.score - a.score || a.km - b.km || a.carbon - b.carbon);
    for (const r of rows) r.pareto = !rows.some((q) => q.km <= r.km && q.carbon <= r.carbon && (q.km < r.km || q.carbon < r.carbon));
    // 중요도를 0~100%까지 10% 간격으로 바꿔 보며 1위를 지키는 비율
    const wins = new Map();
    for (let g = 0; g <= 100; g += 10) {
      const top = rows.reduce((a, r) => { const sc = scoreOf(r.sc, g); return !a || sc > a.sc + 1e-9 || (Math.abs(sc - a.sc) <= 1e-9 && r.km < a.r.km) ? { r, sc } : a; }, null);
      wins.set(top.r.s.id, (wins.get(top.r.s.id) || 0) + 1);
    }
    for (const r of rows) r.stability = (wins.get(r.s.id) || 0) / 11;
  }
  const min = (k) => rows.reduce((a, r) => (!a || r[k] < a[k] || (r[k] === a[k] && r.km < a.km) ? r : a), null);
  return { rows, excluded, nearestFar, best: rows.length ? { score: rows[0], distance: min('km'), carbon: min('carbon') } : null };
}
