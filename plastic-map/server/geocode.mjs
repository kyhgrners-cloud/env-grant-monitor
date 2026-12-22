// 도로명주소 → 좌표
// 순서: ① VWorld(키가 있을 때) ② 공공데이터 원본으로 만든 자체 주소록 ③ Nominatim ④ Photon
// 공개 지오코더는 엉뚱한 도로를 돌려주는 일이 있어 도로명과 시군구가 일치할 때만 받는다.
import { sidoOf } from './taxonomy.mjs';

const UA = { 'User-Agent': 'plastic-recycling-map/0.1' };
const squash = (s) => (s || '').replace(/[\s·.]/g, '');
const SIDO_FULL = { 서울: '서울특별시', 부산: '부산광역시', 대구: '대구광역시', 인천: '인천광역시', 광주: '광주광역시', 대전: '대전광역시', 울산: '울산광역시', 세종: '세종특별자치시', 경기: '경기도', 강원: '강원특별자치도', 충북: '충청북도', 충남: '충청남도', 전북: '전북특별자치도', 전남: '전라남도', 경북: '경상북도', 경남: '경상남도', 제주: '제주특별자치도' };

/** '경기도 양주시 광적면 광적로 325번길 124-12(가래비)' → 구성요소. 도로명이 없으면 null */
export function parseRoad(input) {
  const q = (input || '').replace(/\(.*?\)/g, ' ').replace(/[,/].*$/, ' ')
    .replace(/((?:대로|로|길))\s+(\d+(?:번길|번안길|길))/g, '$1$2').replace(/\s+/g, ' ').trim();
  const m = q.match(/([가-힣A-Za-z][가-힣A-Za-z0-9·.]*?(?:로|길))\s*(?:지하\s*)?(\d+)(?:-(\d+))?(?!\d|\s*(?:번|가길|길))/);
  const r = m || q.match(/(?:^|\s)([가-힣A-Za-z][가-힣A-Za-z0-9·.]*(?:로|길))(?=\s|$)/);
  if (!r) return null;
  const head = q.slice(0, q.indexOf(r[1], r.index)).trim().split(' ').filter(Boolean);
  const sido = head.length ? sidoOf(`${head.join(' ')} `) : '기타'; // '세종대로'를 세종시로 읽지 않도록 도로명 앞부분만 본다
  const areas = head.filter((t) => /[시군구]$/.test(t) && !/(특별시|광역시|특별자치시)$/.test(t));
  const emd = head.filter((t) => /[읍면]$/.test(t));
  return { sido: sido === '기타' ? '' : sido, areas, emd, road: squash(r[1]), main: m ? +m[2] : null, sub: m?.[3] ? +m[3] : 0 };
}
const textOf = (p) => [SIDO_FULL[p.sido] || '', ...p.areas, ...p.emd, p.road, p.main === null ? '' : `${p.main}${p.sub ? `-${p.sub}` : ''}`].filter(Boolean).join(' ');

/** 원자료에서 주소록을 만든다 */
export function buildGazetteer(raw, locate) {
  const out = new Map();
  for (const r of raw) {
    const addr = r.lctnRoadNmAddr || r['소재지도로명주소'];
    const lat = parseFloat(r.lat ?? r['위도']), lng = parseFloat(r.lot ?? r['경도']);
    if (!addr || !(lat > 33 && lat < 38.7 && lng > 124.5 && lng < 131)) continue;
    const p = parseRoad(addr);
    if (!p || p.main === null || !p.sido) continue;
    const at = locate?.(lng, lat);
    if (at && at !== p.sido) continue;
    const label = textOf(p);
    if (!out.has(label)) out.set(label, { label, sido: p.sido, area: [...p.areas, ...p.emd].join(' '), road: p.road, main: p.main, sub: p.sub, lat, lng });
  }
  return [...out.values()];
}

const fits = (p, g) => g.road === p.road && (!p.sido || g.sido === p.sido) && [...p.areas].every((a) => g.area.includes(a)) && (!p.emd.length || !/[읍면]/.test(g.area) || p.emd.every((a) => g.area.includes(a)));

/** 자체 주소록 검색. 건물번호는 도로 시작점부터 약 10m마다 1씩 커지므로 번호 차이로 오차를 어림한다 */
export function searchLocal(p, gaz, limit = 5) {
  return gaz.filter((g) => fits(p, g)).map((g) => {
    const d = p.main === null ? 0 : Math.abs(g.main - p.main);
    const exact = p.main === null || (d === 0 && g.sub === p.sub);
    return { label: g.label, lat: g.lat, lng: g.lng, level: exact ? 'building' : 'near', errorM: exact ? 0 : Math.max(50, d * 10), source: '공공데이터 주소', d: d + (g.sub === p.sub ? 0 : 0.5) };
  }).filter((x) => x.level === 'building' || x.errorM <= 1000).sort((a, b) => a.d - b.d).slice(0, limit).map(({ d, ...x }) => x);
}
export function suggest(q, gaz, limit = 8) {
  const t = (q || '').replace(/\s+/g, ' ').trim().split(' ').map(squash).filter(Boolean);
  if (!t.length || t.join('').length < 2) return [];
  return gaz.filter((g) => { const s = squash(g.label); return t.every((x) => s.includes(x)); }).sort((a, b) => a.label.length - b.label.length || a.label.localeCompare(b.label, 'ko')).slice(0, limit)
    .map((g) => ({ label: g.label, lat: g.lat, lng: g.lng, level: 'building', errorM: 0, source: '공공데이터 주소' }));
}

// 공개 지오코더 예절: 한 번에 하나씩, 앞 요청이 끝나고 1.1초 뒤에 보낸다.
// 요청끼리 Promise를 잇지 않아 Cloudflare Workers에서도 멈추지 않는다.
let nextAt = 0;
async function slow(fn) {
  for (let w; (w = nextAt - Date.now()) > 0;) await new Promise((s) => setTimeout(s, w));
  nextAt = Date.now() + 15_000; // 실행 중에는 다른 요청이 기다린다(시간 제한 12초)
  try { return await fn(); } finally { nextAt = Date.now() + 1100; }
}
const getJson = async (url, f) => { const r = await f(url, { headers: UA, signal: AbortSignal.timeout(12_000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); };
const inAreas = (p, text) => [...p.areas].every((a) => text.includes(a)) && (!p.sido || sidoOf(text) === p.sido || text.includes(p.sido) || text.includes(SIDO_FULL[p.sido]));

async function nominatim(p, f) {
  const ask = async (x) => (await slow(() => getJson(`https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&countrycodes=kr&accept-language=ko&limit=5&q=${encodeURIComponent(textOf(x))}`, f)))
    .filter((r) => squash(r.address?.road || '') === p.road && inAreas(p, r.display_name))
    .map((r) => {
      const exact = p.main !== null && r.address?.house_number === `${p.main}${p.sub ? `-${p.sub}` : ''}`;
      const a = r.address, full = p.sido && p.areas.length ? p : { ...p, sido: '', areas: [...new Set([a.province || a.state, a.city, a.borough || a.county || a.town].filter(Boolean))] };
      return { label: textOf(exact ? full : { ...full, main: null }), lat: +r.lat, lng: +r.lon, level: exact ? 'building' : 'road', errorM: null, source: 'OpenStreetMap' };
    });
  let out = await ask(p);
  if (!out.length && p.main !== null) out = await ask({ ...p, main: null });
  return out;
}
async function photon(p, f) {
  const j = await slow(() => getJson(`https://photon.komoot.io/api/?limit=5&bbox=124.5,33,131,38.7&q=${encodeURIComponent(textOf(p))}`, f));
  return j.features.filter((x) => { const a = x.properties; return [a.street, a.name].some((s) => squash(s) === p.road) && inAreas({ ...p, areas: p.areas.slice(0, 1) }, [a.state, a.city, a.county, a.district].join(' ')); })
    .map((x) => { const a = x.properties, exact = p.main !== null && a.housenumber === `${p.main}${p.sub ? `-${p.sub}` : ''}`; return { label: exact ? textOf(p) : textOf({ ...p, main: null }), lng: x.geometry.coordinates[0], lat: x.geometry.coordinates[1], level: exact ? 'building' : 'road', errorM: null, source: 'OpenStreetMap' }; });
}
async function vworld(p, key, f) {
  const j = await getJson(`https://api.vworld.kr/req/search?service=search&request=search&version=2.0&crs=EPSG:4326&size=6&page=1&type=address&category=road&format=json&query=${encodeURIComponent(textOf(p))}&key=${encodeURIComponent(key)}`, f);
  if (j.response?.status === 'NOT_FOUND') return [];
  if (j.response?.status !== 'OK') throw new Error(`VWorld: ${j.response?.error?.text || '응답 오류'}`);
  return j.response.result.items.map((i) => ({ label: i.address.road, lat: +i.point.y, lng: +i.point.x, level: 'building', errorM: 0, source: 'VWorld' }));
}

const RANK = { building: 0, near: 1, road: 2 };
export async function search(q, gaz, { fetchImpl = fetch, vworldKey = globalThis.process?.env?.VWORLD_KEY } = {}) {
  const p = parseRoad(q);
  if (!p) throw Object.assign(new Error('도로명주소로 입력하세요. 예: 경기도 파주시 적성산단1로 56'), { status: 400 });
  const notes = [];
  const attempt = async (name, fn) => { try { return await fn(); } catch (e) { notes.push(`${name} 연결 실패`); return []; } };
  let out = vworldKey ? await attempt('VWorld', () => vworld(p, vworldKey, fetchImpl)) : [];
  if (!out.some((x) => x.level === 'building')) out.push(...searchLocal(p, gaz));
  const exact = () => out.some((x) => x.level === 'building' && p.main !== null);
  if (!exact()) out.push(...await attempt('Nominatim', () => nominatim(p, fetchImpl)));
  if (!out.length) out.push(...await attempt('Photon', () => photon(p, fetchImpl)));
  // 가까운 건물을 알면 도로 중간점은 보여줄 필요가 없다.
  if (out.some((x) => x.level === 'near')) out = out.filter((x) => x.level !== 'road');
  // 정확한 건물을 찾았으면 근처 후보는 빼고, 같은 주소는 하나만 남긴다.
  if (exact()) out = out.filter((x) => x.level === 'building');
  const seen = new Set();
  const results = out.filter((x) => { const k = x.label; return !seen.has(k) && seen.add(k); })
    .sort((a, b) => RANK[a.level] - RANK[b.level] || (a.errorM ?? 1e9) - (b.errorM ?? 1e9)).slice(0, 6);
  return { results, notes };
}
