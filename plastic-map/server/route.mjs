// 도로 수송거리: OSRM(오픈소스 경로 엔진) 중계. 공개 서버 예절에 맞춰 요청 간격을 두고 결과를 캐시한다.
// 자체 서버를 쓰려면 .env에 OSRM_URL을 적는다.
const cache = new Map();
const base = () => (globalThis.process?.env?.OSRM_URL || 'https://router.project-osrm.org').replace(/\/$/, '');
const at = (p) => `${p.lng.toFixed(5)},${p.lat.toFixed(5)}`;

// 한 번에 하나씩, 앞 요청이 끝나고 1.1초 뒤에 보낸다. 요청끼리 Promise를 잇지 않아 Cloudflare Workers에서도 멈추지 않는다.
let nextAt = 0;
async function spaced(fn) {
  for (let w; (w = nextAt - Date.now()) > 0;) await new Promise((s) => setTimeout(s, w));
  nextAt = Date.now() + 30_000; // 실행 중에는 다른 요청이 기다린다(시간 제한 25초)
  try { return await fn(); } finally { nextAt = Date.now() + 1100; }
}

function queued(path, fetchImpl = fetch) {
  return spaced(async () => {
    const r = await fetchImpl(`${base()}${path}`, { signal: AbortSignal.timeout(25_000), headers: { 'User-Agent': 'plastic-recycling-map/0.1' } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.code !== 'Ok') throw Object.assign(new Error(`도로거리 서버가 응답하지 않습니다 (${j.code || r.status})`), { status: 502 });
    return j;
  }).catch((e) => { throw e.status ? e : Object.assign(new Error('도로거리 서버에 연결할 수 없습니다'), { status: 502 }); });
}
const remember = (k, v) => { cache.set(k, v); if (cache.size > 5000) cache.delete(cache.keys().next().value); return v; };

/** 여러 업체 → 도착지. 반환 { [id]: { km, min } } (길이 없으면 빠진다) */
export async function table(dest, sources, fetchImpl) {
  const out = {}, need = [];
  for (const t of sources) {
    const k = `${t.id}:${at(t)}>${at(dest)}`;
    if (cache.has(k)) { const v = cache.get(k); if (v) out[t.id] = v; } else need.push([k, t]);
  }
  for (let i = 0; i < need.length; i += 99) {
    const part = need.slice(i, i + 99);
    const j = await queued(`/table/v1/driving/${[dest, ...part.map((x) => x[1])].map(at).join(';')}?destinations=0&annotations=distance,duration`, fetchImpl);
    part.forEach(([k, t], n) => {
      const d = j.distances[n + 1][0], s = j.durations[n + 1][0];
      const v = remember(k, d === null ? null : { km: +(d / 1000).toFixed(2), min: Math.round(s / 60) });
      if (v) out[t.id] = v;
    });
  }
  return out;
}

/** 지도에 그릴 경로 선 */
export async function line(from, dest, fetchImpl) {
  const k = `line:${at(from)}>${at(dest)}`;
  if (cache.has(k)) return cache.get(k);
  const j = await queued(`/route/v1/driving/${at(from)};${at(dest)}?overview=full&geometries=geojson`, fetchImpl);
  return remember(k, j.routes[0].geometry);
}
