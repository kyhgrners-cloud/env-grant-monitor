// KOSTAT 행정구역 경계(TopoJSON) → 앱에서 쓰는 GeoJSON
// 출처: github.com/southkorea/southkorea-maps (KOSTAT 2018, Free to share or remix)
// 사용: node scripts/build-geo.mjs [원본 폴더]   원본이 없으면 GitHub에서 받는다.
import fs from 'node:fs';
import path from 'node:path';
import { feature } from 'topojson-client';

const SRC = process.argv[2];
const BASE = 'https://raw.githubusercontent.com/southkorea/southkorea-maps/master/kostat/2018/json';
const OUT = path.resolve('web/public/geo');
const CODE = { 11: '서울', 21: '부산', 22: '대구', 23: '인천', 24: '광주', 25: '대전', 26: '울산', 29: '세종', 31: '경기', 32: '강원', 33: '충북', 34: '충남', 35: '전북', 36: '전남', 37: '경북', 38: '경남', 39: '제주' };

async function load(kind) {
  const local = SRC && path.join(SRC, `${kind}.json`);
  if (local && fs.existsSync(local)) return JSON.parse(fs.readFileSync(local, 'utf8'));
  const r = await fetch(`${BASE}/skorea-${kind}-2018-topo-simple.json`);
  if (!r.ok) throw new Error(`${kind}: HTTP ${r.status}`);
  return r.json();
}
const same = (a, b) => a && b && a[0] === b[0] && a[1] === b[1];
const round = (c) => (typeof c[0] === 'number' ? [+c[0].toFixed(3), +c[1].toFixed(3)]
  : typeof c[0][0] === 'number' ? c.map(round).filter((p, i, r) => !same(p, r[i - 1])) : c.map(round));

fs.mkdirSync(OUT, { recursive: true });
for (const [kind, file] of [['provinces', 'sido'], ['municipalities', 'sigungu']]) {
  const topo = await load(kind);
  const fc = feature(topo, Object.values(topo.objects)[0]);
  fc.features = fc.features.filter((f) => f.geometry).map((f) => {
    const { code, name } = f.properties;
    let sido = CODE[String(code).slice(0, 2)];
    if (name === '군위군') sido = '대구'; // 2023-07 대구광역시 편입
    return { type: 'Feature', properties: { code, name, sido }, geometry: { type: f.geometry.type, coordinates: round(f.geometry.coordinates) } };
  });
  fs.writeFileSync(path.join(OUT, `${file}.json`), JSON.stringify(fc));
  console.log(file, fc.features.length, fc.features.filter((f) => !f.properties.sido).length, 'without sido');
}
