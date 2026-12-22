// G-PM 내장판 빌드: epd.json → 화면용 자료 → docs/epd/app (서버 없이 정적 파일로 열린다)
// 실행: epd-map 폴더에서 npm run build:gpm
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.resolve(ROOT, '..', 'docs', 'epd', 'app');
const run = (cmd, args, env = {}) => execFileSync(cmd, args, { cwd: ROOT, stdio: 'inherit', env: { ...process.env, ...env } });
run(process.execPath, ['scripts/export-web-data.mjs']);
run(process.execPath, [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--base=./', '--outDir', OUT, '--emptyOutDir'], { VITE_STATIC: '1' });
