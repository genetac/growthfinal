import { access } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// SSR can succeed while hydration fails if the RSC manifest names a removed
// CSS-only JavaScript chunk. Validate the actual emitted browser dependencies.
const root = resolve(process.argv[2] || 'dist');
const manifest = (await import(pathToFileURL(resolve(root, 'server/__vite_rsc_assets_manifest.js')).href)).default;
const assets = new Set(Object.values(manifest.clientReferenceDeps).flatMap(entry => [...entry.js, ...entry.css]));
for (const [, path] of (manifest.bootstrapScriptContent || '').matchAll(/"(\/assets\/[^"?]+)"/g)) assets.add(path);
const missing = [];
for (const asset of assets) {
  if (!asset.startsWith('/assets/') || asset.includes('..')) throw new Error(`Invalid client asset: ${asset}`);
  try { await access(resolve(root, 'client', asset.slice(1))); }
  catch { missing.push(asset); }
}
if (missing.length) throw new Error(`RSC browser assets missing from build:\n${missing.join('\n')}`);
console.log(`Verified ${assets.size} emitted RSC browser assets.`);
