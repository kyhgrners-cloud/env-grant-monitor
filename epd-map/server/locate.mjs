// 주소 → 좌표 (수집용, 정밀도 단계와 예상 오차를 함께 남긴다)
// ① 원본 좌표 ② 폐기물처리업소 원본의 같은 업체 ③ 자체 주소록 같은 건물 ④ 주소록 가까운 건물 ⑤ OSM 도로 ⑥ 읍면동·리 ⑦ 시군구
import fs from 'node:fs';
import { parseRoad, searchLocal } from './geocode.mjs';
import { sidoOf, sigunguOf } from './taxonomy.mjs';

const R = 6371;
export function km(a, b) {
  const r = Math.PI / 180, x = (b.lng - a.lng) * r * Math.cos(((a.lat + b.lat) / 2) * r), y = (b.lat - a.lat) * r;
  return Math.hypot(x, y) * R;
}
export const nameKey = (n) => (n || '').replace(/㈜|\(주\)|주식회사|\(유\)|유\)|유한회사|\(합\)|\(합자\)|합자회사|\(자\)|[\s.·()]/g, '').replace(/외\d*개?사?$/, '').toLowerCase();

const polysOf = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates);
function inRing(x, y, ring) {
  let s = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i], [c, d] = ring[j];
    if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) s = !s;
  }
  return s;
}
/** 시군구 경계 조회기 */
export function makeRegions(file) {
  const fs_ = JSON.parse(fs.readFileSync(file, 'utf8')).features.map((f) => {
    const polys = polysOf(f.geometry), all = polys.flatMap((p) => p[0]);
    const xs = all.map((c) => c[0]), ys = all.map((c) => c[1]);
    return { ...f.properties, polys, bb: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
  });
  const hit = (f, x, y) => x >= f.bb[0] && x <= f.bb[2] && y >= f.bb[1] && y <= f.bb[3] && f.polys.some((p) => inRing(x, y, p[0]));
  const at = (p) => fs_.find((f) => hit(f, p.lng, p.lat)) ?? null;
  const areas = (sido, sgg) => {
    const base = sgg.split(' ')[0], gu = sgg.split(' ')[1];
    const all = fs_.filter((f) => f.sido === sido && (f.name === base || (/시$/.test(base) && f.name.startsWith(base))));
    const g = gu ? all.filter((f) => f.name === base + gu) : [];
    return g.length ? g : all;
  };
  // 단순화된 경계라 약 2km 여유를 둔다
  const near = (p, list) => [[0, 0], [0.02, 0], [-0.02, 0], [0, 0.02], [0, -0.02]].some(([a, b]) => list.some((f) => hit(f, p.lng + a, p.lat + b)));
  const center = (list) => {
    let best = null, area = -1;
    for (const f of list) for (const [r] of f.polys) {
      let a = 0, cx = 0, cy = 0;
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const k = r[j][0] * r[i][1] - r[i][0] * r[j][1]; a += k; cx += (r[j][0] + r[i][0]) * k; cy += (r[j][1] + r[i][1]) * k; }
      if (Math.abs(a) > area) { area = Math.abs(a); best = { lng: cx / (3 * a), lat: cy / (3 * a) }; }
    }
    return best;
  };
  return { at, areas, near, center };
}

// 행정구역 개편으로 옛 이름이 남은 주소 → 현재 이름 (검색용)
const RENAME = [['칠원면', '칠원읍'], ['산동면', '산동읍'], ['일산구 식사동', '일산동구 식사동'], ['부천시 오정구', '부천시'], ['인천광역시 서구', '인천광역시'], ['광주광역시', '전남광주통합특별시'], ['전라남도', '전남광주통합특별시'], ['전라북도', '전북특별자치도'], ['강원도', '강원특별자치도']];
const OSM = { 서울: '서울특별시', 부산: '부산광역시', 대구: '대구광역시', 인천: '인천광역시', 광주: '전남광주통합특별시', 대전: '대전광역시', 울산: '울산광역시', 세종: '세종특별자치시', 경기: '경기도', 강원: '강원특별자치도', 충북: '충청북도', 충남: '충청남도', 전북: '전북특별자치도', 전남: '전남광주통합특별시', 경북: '경상북도', 경남: '경상남도', 제주: '제주특별자치도' };
const squash = (s) => (s || '').replace(/[\s·.]/g, '');

export function parseLot(addr) {
  const a = addr.replace(/\(.*?\)/g, ' ').replace(/,.*$/, '').replace(/\s+/g, ' ');
  return { emd: a.match(/(\S+[읍면])(?=\s)/)?.[1] ?? a.match(/\s(\S*[가-힣]동\d?가?)(?=\s|$|\d)/)?.[1] ?? '', ri: a.match(/\s([가-힣]+\d?리)(?=\s|$|산|\d)/)?.[1] ?? '' };
}

/** 지번 주소 + 좌표 자료 → 리·동 단위 위치표 (중앙값) */
export function riKey(sido, sigungu, l) { return l.emd && (l.ri || /동\d?가?$/.test(l.emd)) ? `${sido}|${sigungu.split(' ')[0]}|${l.emd}|${l.ri}` : null; }
export function buildRi(points) {
  const m = new Map();
  for (const p of points) { const k = riKey(p.sido, p.sigungu, parseLot(p.address)); if (k && p.lat > 33) (m.get(k) ?? m.set(k, []).get(k)).push([p.lat, p.lng]); }
  const mid = (a) => a.sort((x, y) => x - y)[a.length >> 1];
  const out = {};
  for (const [k, v] of m) {
    const c = { lat: mid(v.map((x) => x[0])), lng: mid(v.map((x) => x[1])) };
    const spread = Math.max(...v.map(([lat, lng]) => km(c, { lat, lng })));
    if (spread < 6) out[k] = { ...c, n: v.length };
  }
  return out;
}

export function makeLocator({ regions, gaz, waste = [], osm, ri = {} }) {
  const byName = new Map();
  for (const w of waste) { const k = nameKey(w.name); (byName.get(k) ?? byName.set(k, []).get(k)).push(w); }

  function sameFacility(c) {
    const p = parseRoad(c.address), l = parseLot(c.address);
    return (byName.get(nameKey(c.name)) || []).find((w) => {
      if (sidoOf(w.road, w.lot) !== c.sido || !(w.lat > 33)) return false;
      const wp = parseRoad(w.road);
      if (p && wp && p.road === wp.road) return p.main == null || wp.main == null || Math.abs(p.main - wp.main) <= 30;
      const text = `${w.road} ${w.lot}`;
      return !!l.emd && text.includes(l.emd) && (!l.ri || text.includes(l.ri));
    });
  }

  /** offline: 외부 검색 없이 찾을 수 있는 단계까지 */
  function offline(c, areas, exclude) {
    const p = parseRoad(c.address);
    if (p) { p.sido = c.sido; p.areas = []; }
    const own = exclude ? gaz.filter((g) => g.label !== exclude) : gaz;
    const sggBase = c.sigungu.split(' ')[0];
    const hits = p && p.main != null ? searchLocal(p, own.filter((g) => g.area.includes(sggBase) || c.sido === '세종'), 8).filter((h) => !areas.length || regions.near(h, areas)) : [];
    return { b: hits.find((h) => h.level === 'building'), n: hits.find((h) => h.level === 'near') };
  }

  async function online(c, areas) {
    let addr = c.address;
    for (const [a, b] of RENAME) addr = addr.replace(a, b);
    const p = parseRoad(addr), l = parseLot(addr);
    const [sgg, gu] = c.sigungu.split(' ');
    const base = [OSM[c.sido], c.sido === '인천' || c.sido === '세종' ? '' : sgg].filter(Boolean).join(' ');
    const ok = (h) => !areas.length || regions.near(h, areas);
    let emd = null;
    for (const q of [l.ri && `${base} ${l.emd} ${l.ri}`, l.emd && `${base} ${gu ? `${gu} ` : ''}${l.emd}`, l.emd && `${base} ${l.emd}`].filter(Boolean)) {
      const h = (await osm(q)).find((x) => /place|boundary/.test(x.cat) && !/county|province|state|city$/.test(x.type) && ok(x));
      if (h) { emd = { lat: h.lat, lng: h.lng, ri: /리$/.test(q) && q.endsWith(l.ri) }; break; }
    }
    if (p) {
      let seg = [];
      for (const q of [`${base} ${p.road}`, gu && `${base} ${gu} ${p.road}`, l.emd && `${base} ${l.emd} ${p.road}`].filter(Boolean)) {
        const r = await osm(q);
        const exact = r.find((x) => p.main != null && squash(x.road) === p.road && x.house === `${p.main}${p.sub ? `-${p.sub}` : ''}` && ok(x));
        if (exact) return { lat: exact.lat, lng: exact.lng, precision: 'building', errorM: 30 };
        seg.push(...r.filter((x) => squash(x.road || x.name) === p.road && ok(x)));
        if (seg.length) break;
      }
      if (seg.length) {
        const pick = emd ? seg.reduce((a, b) => (km(a, emd) <= km(b, emd) ? a : b)) : seg[seg.length >> 1];
        // 같은 도로의 구간들이 얼마나 흩어져 있는지로 오차를 어림한다
        const spread = Math.max(...seg.map((x) => km(x, pick)), 0.3);
        return { lat: pick.lat, lng: pick.lng, precision: 'road', errorM: Math.round(Math.min(emd ? spread / 2 : spread, 8) * 1000) };
      }
    }
    if (emd) return { lat: emd.lat, lng: emd.lng, precision: 'emd', errorM: emd.ri ? 1500 : 4000 };
    return null;
  }

  return {
    offline, online,
    async locate(c) {
      const areas = regions.areas(c.sido, c.sigungu);
      if (c.lat > 33 && c.lat < 38.7 && c.lng > 124.5 && c.lng < 131) return { lat: c.lat, lng: c.lng, precision: 'source', errorM: 0 };
      const w = sameFacility(c);
      if (w) return { lat: w.lat, lng: w.lng, precision: 'facility', errorM: 0 };
      const { b, n } = offline(c, areas);
      if (b) return { lat: b.lat, lng: b.lng, precision: 'building', errorM: 0 };
      if (n && n.errorM <= 1000) return { lat: n.lat, lng: n.lng, precision: 'near', errorM: n.errorM };
      const k = riKey(c.sido, c.sigungu, parseLot(c.address)), r = k && ri[k];
      const riPos = r && (!areas.length || regions.near(r, areas)) ? { lat: r.lat, lng: r.lng, precision: 'ri', errorM: 1200 } : null;
      if (riPos && !parseRoad(c.address)) return riPos;
      const o = await online(c, areas);
      const best = [n && { lat: n.lat, lng: n.lng, precision: 'near', errorM: n.errorM }, riPos, o].filter(Boolean).sort((a, b) => a.errorM - b.errorM)[0];
      if (best) return best;
      const m = regions.center(areas);
      return m ? { ...m, precision: 'sgg', errorM: 10000 } : null;
    },
  };
}

/** Nominatim 검색기 (초당 1회 미만, 결과 캐시) */
export function makeOsm(cacheFile) {
  const cache = cacheFile && fs.existsSync(cacheFile) ? JSON.parse(fs.readFileSync(cacheFile, 'utf8')) : {};
  let n = 0;
  const osm = async (q) => {
    if (cache[q]) return cache[q];
    for (let t = 0; t < 3; t++) {
      try {
        const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=10&countrycodes=kr&accept-language=ko&q=${encodeURIComponent(q)}`, { headers: { 'User-Agent': 'c-epd-map-prototype/0.1 (one-off geocoding)' }, signal: AbortSignal.timeout(15000) });
        if (!r.ok) { await new Promise((s) => setTimeout(s, 30000)); continue; }
        cache[q] = (await r.json()).map((x) => ({ lat: +(+x.lat).toFixed(6), lng: +(+x.lon).toFixed(6), cat: x.category, type: x.addresstype, name: x.name || '', road: x.address?.road || '', house: x.address?.house_number || '' }));
        if (cacheFile && ++n % 20 === 0) fs.writeFileSync(cacheFile, JSON.stringify(cache));
        await new Promise((s) => setTimeout(s, 1150));
        return cache[q];
      } catch { await new Promise((s) => setTimeout(s, 4000)); }
    }
    return [];
  };
  osm.save = () => cacheFile && fs.writeFileSync(cacheFile, JSON.stringify(cache));
  return osm;
}
export { sigunguOf };
