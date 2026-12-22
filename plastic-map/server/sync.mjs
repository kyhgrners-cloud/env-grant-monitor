// 수집 실행기: 인증키가 있으면 API, 없으면 폴더의 CSV를 사용한다.
import fs from 'node:fs';
import path from 'node:path';
import { buildGazetteer } from './geocode.mjs';
import { build, fetchApi, findCsv, parseCsv } from './ingest.mjs';
import { PLASTIC_CODES, parseProcesses, sidoOf } from './taxonomy.mjs';

export const ROOT = path.resolve(import.meta.dirname, '..');

export function loadEnv() {
  const f = path.join(ROOT, '.env');
  if (!fs.existsSync(f)) return;
  for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
export const apiKey = () => { const k = (process.env.DATA_GO_KR_KEY || '').trim(); return /붙여넣기/.test(k) ? '' : k; };

/** 좌표가 속한 시도를 행정경계로 확인 */
export function makeLocator() {
  const f = ['web/public/geo/sigungu.json', 'dist/geo/sigungu.json'].map((p) => path.join(ROOT, p)).find(fs.existsSync);
  if (!f) return null;
  const polys = [];
  for (const ft of JSON.parse(fs.readFileSync(f, 'utf8')).features) {
    const list = ft.geometry.type === 'Polygon' ? [ft.geometry.coordinates] : ft.geometry.coordinates;
    for (const p of list) {
      const xs = p[0].map((c) => c[0]), ys = p[0].map((c) => c[1]);
      polys.push({ ring: p[0], sido: ft.properties.sido, bb: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] });
    }
  }
  return (x, y) => {
    for (const { ring, sido, bb } of polys) {
      if (x < bb[0] || x > bb[2] || y < bb[1] || y > bb[3]) continue;
      let inside = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i], [xj, yj] = ring[j];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
      if (inside) return sido;
    }
    return null; // 해안·경계 단순화로 빗나간 점은 판정하지 않는다
  };
}

/** 시도별 '설비 공개율' — 지자체가 설비를 적지 않으면 지도에 나오지 않으므로 함께 보여준다 */
export function coverageBySido(raw) {
  const g = (r, ...k) => { for (const x of k) if (r[x]) return String(r[x]); return ''; };
  const out = {};
  for (const r of raw) {
    const codes = g(r, 'tretWasInf', '처리폐기물정보').match(/\d{2}-\d{2}-\d{2}/g) || [];
    if (!codes.some((c) => PLASTIC_CODES[c]) || !/재활용/.test(g(r, 'busNm', '업종명'))) continue;
    const s = sidoOf(g(r, 'lctnRoadNmAddr', '소재지도로명주소'), g(r, 'lctnLotnoAddr', '소재지지번주소'), g(r, 'mngInstNm', '관리기관명'));
    const o = (out[s] ??= { total: 0, disclosed: 0 });
    o.total++;
    if (parseProcesses(g(r, 'flctEquNm', '시설·장비명'), g(r, 'speTretAreaNm', '전문처리분야명')).size) o.disclosed++;
  }
  return out;
}

let running = null;
export function runSync(store, { prefer = 'auto', fetchImpl } = {}) {
  if (running) return running;
  running = (async () => {
    const key = apiKey();
    let source = key && prefer !== 'csv' ? 'api' : 'csv';
    try {
      let raw;
      if (source === 'api') raw = await fetchApi(key, { fetchImpl });
      else {
        const f = findCsv([path.join(ROOT, 'data'), ROOT]);
        if (!f) throw new Error('인증키(.env의 DATA_GO_KR_KEY)도 CSV 파일도 없습니다');
        source = `csv:${path.basename(f)}`;
        raw = parseCsv(fs.readFileSync(f));
      }
      const locate = makeLocator();
      const result = build(raw, { locate });
      result.gazetteer = buildGazetteer(raw, locate);
      if (!result.facilities.length) throw new Error('조건에 맞는 업체가 0곳입니다. 원자료 형식이 바뀌었는지 확인하세요');
      const before = store.facilities().length;
      if (before && result.facilities.length < before * 0.5) throw new Error(`업체 수가 ${before} → ${result.facilities.length}곳으로 급감해 반영하지 않았습니다`);
      result.coverage = coverageBySido(raw);
      return { ok: true, source, ...store.applySync(source, result), facilities: result.facilities.length };
    } catch (e) {
      const msg = String(e.message || e).replaceAll(key || '\0', '***');
      store.failSync(source, msg);
      return { ok: false, source, message: msg };
    }
  })().finally(() => { running = null; });
  return running;
}
