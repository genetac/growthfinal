import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();
const config = JSON.parse(readFileSync(resolve(root, 'product.config.json'), 'utf8'));
const args = process.argv.slice(2);
const originIndex = args.indexOf('--hosted-origin');
const hostedOrigin = String(originIndex >= 0 ? args[originIndex + 1] || '' : config.hostedOrigin || '').trim().replace(/\/+$/g, '');
if (hostedOrigin && !/^https:\/\/[^\s/]+(?::\d+)?$/i.test(hostedOrigin)) throw new Error('--hosted-origin/product.config.hostedOrigin must be an HTTPS origin without a path.');
const common = hostedOrigin ? ['--hosted-origin', hostedOrigin] : [];
for (const script of ['package-unified-release.mjs', 'package-scout-release.mjs']) {
  const result = spawnSync(process.execPath, [resolve(root, 'scripts', script), ...common], { cwd: root, stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status || 1);
}
const verify = spawnSync(process.execPath, [resolve(root, 'scripts/verify-release-pair.mjs')], { cwd: root, stdio: 'inherit' });
process.exit(verify.status || 0);
