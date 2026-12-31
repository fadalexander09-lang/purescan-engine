import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const backup = mkdtempSync('../.pages-');
const saved = [];
try {
  // Keep the standalone build and its generated route types together.
  for (const path of ['src/app/api', '.next', 'tsconfig.tsbuildinfo', 'next-env.d.ts']) {
    if (!existsSync(path)) continue;
    const target = backup + '/' + path.split('/').pop();
    renameSync(path, target);
    saved.push([path, target]);
  }
  execFileSync(process.execPath, [createRequire(import.meta.url).resolve('next/dist/bin/next'), 'build'], {
    stdio: 'inherit', env: { ...process.env, NEXT_PUBLIC_STATIC_DEMO: 'true' },
  });
  writeFileSync('out/.nojekyll', '');
} finally {
  for (const [path, target] of saved) {
    if (path !== 'src/app/api') rmSync(path, { recursive: true, force: true });
    renameSync(target, path);
  }
  rmSync(backup, { recursive: true });
}
