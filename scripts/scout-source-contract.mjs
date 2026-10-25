import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';

export const SCOUT_PROVENANCE_FILE = 'SCOUT-SOURCE-PROVENANCE.json';

const localRefPatterns = [
  /(?:src|href)=["']([^"'#?]+\.(?:js|css|html|png|svg|json))["']/gi,
  /importScripts\(([^)]+)\)/g,
  /runtime\.getURL\([`"']([^`"'?]+\.(?:js|css|html|png|svg|json))/g,
  /url\(["']?([^"')?#]+\.(?:png|svg|woff2?|css))["']?\)/gi,
];

function sha256Buffer(value) {
  return createHash('sha256').update(value).digest('hex');
}

function addRef(root, files, base, ref) {
  const clean = String(ref || '').trim().replace(/^['"`]|['"`]$/g, '').split('?')[0];
  if (!clean || /^(?:https?:|data:|chrome:|#)/i.test(clean) || clean.includes('${')) return;
  const candidate = base.includes('/') ? join(dirname(base), clean).replaceAll('\\', '/') : clean.replace(/^\.\//, '');
  if (existsSync(resolve(root, candidate))) files.add(candidate);
}

export function discoverScoutSourceFiles(root = process.cwd()) {
  const manifest = JSON.parse(readFileSync(resolve(root, 'manifest.json'), 'utf8'));
  const safety = JSON.parse(readFileSync(resolve(root, 'release-safety-manifest-v9584.json'), 'utf8'));
  const files = new Set([
    'manifest.json',
    'product.config.json',
    'release-safety-manifest-v9584.json',
    safety.checksumsFile || 'runtime-file-checksums-v9660.sha256',
  ]);

  for (const value of [manifest.background?.service_worker, manifest.side_panel?.default_path, manifest.action?.default_popup].filter(Boolean)) files.add(value);
  for (const script of manifest.content_scripts || []) for (const value of script.js || []) files.add(value);
  for (const value of ['sidepanel.html', 'dossier.html', 'artifact-view.html', 'lead-desk.html', 'launcher.html']) if (existsSync(resolve(root, value))) files.add(value);
  for (const value of safety.requiredRuntimeFiles || []) files.add(value);
  for (const value of ['public/icons/growth-os-192.png', 'public/icons/growth-os-512.png']) if (existsSync(resolve(root, value))) files.add(value);

  let changed = true;
  while (changed) {
    changed = false;
    for (const file of [...files]) {
      if (!existsSync(resolve(root, file)) || !['.js', '.html', '.css'].includes(extname(file))) continue;
      const before = files.size;
      const text = readFileSync(resolve(root, file), 'utf8');
      let match;
      for (const pattern of localRefPatterns) {
        pattern.lastIndex = 0;
        while ((match = pattern.exec(text))) {
          if (pattern.source.startsWith('importScripts')) {
            for (const token of match[1].split(',')) addRef(root, files, file, token.trim());
          } else {
            addRef(root, files, file, match[1]);
          }
        }
      }
      if (files.size !== before) changed = true;
    }
  }

  return [...files].filter((file) => !/\.bak_[^/\\]+$/i.test(file)).sort();
}

export function buildScoutSourceProvenance(root = process.cwd()) {
  const config = JSON.parse(readFileSync(resolve(root, 'product.config.json'), 'utf8'));
  const files = discoverScoutSourceFiles(root).map((file) => {
    const path = resolve(root, file);
    const bytes = readFileSync(path);
    return { path: file, sha256: sha256Buffer(bytes), bytes: statSync(path).size };
  });
  const fingerprintInput = files.map((item) => `${item.path}\0${item.sha256}\0${item.bytes}`).join('\n');
  return {
    schemaVersion: 1,
    source: 'unified-root',
    unifiedVersion: config.unifiedVersion,
    scoutVersion: config.scoutVersion,
    extensionRuntimeVersion: config.extensionRuntimeVersion,
    hotfixLabel: config.hotfixLabel || '',
    fileCount: files.length,
    sourceFingerprint: sha256Buffer(Buffer.from(fingerprintInput, 'utf8')),
    files,
  };
}

export function buildPackagedProductConfig(config, hostedOrigin = '') {
  return { ...config, hostedOrigin: String(hostedOrigin || '').trim().replace(/\/+$/g, '') };
}

export function buildPackagedScoutManifest(manifest, config, hostedOrigin = '') {
  const origin = String(hostedOrigin || '').trim().replace(/\/+$/g, '');
  const shortLabel = String(config.hotfixLabel || config.unifiedVersion || '')
    .replace(/^rc\./i, 'rc.')
    .replace(/-exact-business-durable-projection$/i, ' exact-business durable')
    .replace(/-canonical-master-source$/i, ' canonical master')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const versionName = `${config.extensionRuntimeVersion}${shortLabel ? ` · ${shortLabel}` : ''}`.slice(0, 45);
  return {
    ...manifest,
    version: config.extensionRuntimeVersion,
    version_name: versionName,
    externally_connectable: {
      ...(manifest.externally_connectable || {}),
      matches: ['http://localhost/*', 'http://127.0.0.1/*', ...(origin ? [`${origin}/*`] : [])],
    },
  };
}
