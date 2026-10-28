// Assembles a scratch PHP kit exactly as the kit builder does (base kit + tracked overlay + engine files from engagement/) so tests can run the real PHP code.
// Nothing here touches public/client-kits or any client data. Each call returns a fresh directory.
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, copyFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));

export const phpAvailable = () => spawnSync('php', ['-r', 'echo PHP_VERSION;'], { encoding: 'utf8' });

export function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', timeout: 240_000, ...opts });
  if (r.error) throw r.error;
  return r;
}

export function buildPhpKit() {
  const probe = phpAvailable();
  if (probe.status !== 0) throw new Error('PHP is not installed. The PHP port is verified with native PHP (CI installs it); a skipped test would hide that.');
  const dir = mkdtempSync(join(tmpdir(), 'growth-php-kit-'));
  const base = join(root, 'public/client-kits/Alma-Chaab-Getspace-v1.12.0-rc.15-growth1.zip');
  const z = run('python3', ['-c', 'import zipfile,sys;zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])', base, dir]);
  if (z.status !== 0) throw new Error('could not extract the base PHP kit: ' + z.stderr);
  cpSync(join(root, 'client-runtime-adapters/overlays/php'), dir, { recursive: true });
  const e = run('python3', [join(root, 'scripts/upgrade-client-kits.py'), '--emit-php-engine', dir]);
  if (e.status !== 0) throw new Error('could not copy the engine files from engagement/: ' + e.stderr);
  for (const f of ['php-engagement.php', 'php-marketing.php', 'php-tiers-referrals.php', 'php-coverage.php', 'php-ledger.php', 'php-manual.php', 'php-tier-benefits.php', 'php-referral-release.php', 'php-mail-readiness.php', 'php-launch.php', 'php-operations.php']) copyFileSync(join(root, 'tests/client-runtime', f), join(dir, f));
  return dir;
}

export const dispose = (dir) => { if (existsSync(dir)) rmSync(dir, { recursive: true, force: true }); };
export const phpVersion = () => phpAvailable().stdout.trim();
