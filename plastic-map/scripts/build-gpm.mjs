// G-PM 내장판 빌드: ../docs/plastic/app 에 정적 파일을 만든다 (상대 경로).
import { spawnSync } from 'node:child_process';
import path from 'node:path';
const ROOT = path.resolve(import.meta.dirname, '..');
const out = path.resolve(ROOT, '..', 'docs', 'plastic', 'app');
const r = spawnSync(process.execPath, [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--base=./', '--outDir', out, '--emptyOutDir'], { cwd: ROOT, stdio: 'inherit' });
process.exit(r.status ?? 1);
