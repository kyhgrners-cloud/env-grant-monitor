// 온라인판용 데이터 내보내기: data/epd.json → web/public/epd-data.json(화면이 /api/data로 읽는 것과 같은 내용),
// data/sites-lite.json(도로거리 API용 공장 좌표), web/public/uncert-data.json(미인증 공장, 협회 자료 뺀 판). Vercel 빌드 때 vite build 앞에서 실행된다(npm run build:vercel).
import fs from 'node:fs';
import path from 'node:path';
import { FAMILIES, GROUPS, SIDO, UNCERT_GROUPS, UNCERT_STATUS } from '../server/taxonomy.mjs';
import { IMPACTS, STAGES } from '../server/records.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'epd.json'), 'utf8'));
const payload = {
  families: FAMILIES,
  groups: GROUPS.filter((g) => !g.alias).map(({ id, family, label }) => ({ id, family, label })),
  sido: SIDO, impacts: IMPACTS, stages: STAGES,
  ugroups: UNCERT_GROUPS.map(({ src, ...g }) => g), ustatus: UNCERT_STATUS,
  meta: data.meta, sites: data.sites, products: data.products, excluded: data.excluded,
};
fs.writeFileSync(path.join(ROOT, 'web', 'public', 'epd-data.json'), JSON.stringify(payload));
fs.writeFileSync(path.join(ROOT, 'data', 'sites-lite.json'), JSON.stringify(data.sites.filter((s) => s.lat).map(({ id, lat, lng }) => ({ id, lat, lng }))));
// 미인증 공장: 온라인판에는 협회·조합 자료를 뺀 data/uncert-online.json만 올린다(/api/uncert → /uncert-data.json, vercel.json)
const uOnline = path.join(ROOT, 'data', 'uncert-online.json');
const uOut = path.join(ROOT, 'web', 'public', 'uncert-data.json');
if (fs.existsSync(uOnline)) fs.copyFileSync(uOnline, uOut); else if (fs.existsSync(uOut)) fs.rmSync(uOut);
console.log(`온라인판 데이터: 제품 ${data.products.length}건, 공장 ${data.sites.length}곳, 미인증 공장 ${fs.existsSync(uOnline) ? JSON.parse(fs.readFileSync(uOnline, 'utf8')).sites.length : 0}곳`);
