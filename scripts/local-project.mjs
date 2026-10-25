import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
export function validateLocalProject(root) {
  for (const file of ['package.json', 'package-lock.json', 'product.config.json', '.env.example', 'app/layout.tsx', 'worker/index.ts', 'collector/server.mjs']) {
    if (!existsSync(resolve(root, file))) throw Error(`Growth OS project root is incomplete: missing ${file}. Open the folder containing package.json and START_GROWTH_OS.bat.`);
  }
  const manifest = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
  const lock = JSON.parse(readFileSync(resolve(root, 'package-lock.json'), 'utf8'));
  if (manifest.name !== lock.name || Number(lock.lockfileVersion) < 3) throw Error('The project package and lockfile do not match. Extract the complete current download.');
  const normalize = value => JSON.stringify(Object.entries(value || {}).sort(([a],[b])=>a.localeCompare(b)));
  for (const key of ['dependencies','devDependencies']) if (normalize(manifest[key]) !== normalize(lock.packages?.['']?.[key])) throw Error('The dependency lockfile is out of date. Extract the complete current download.');
  return { ok: true, scoutRequired: false, placesRequired: false };
}
