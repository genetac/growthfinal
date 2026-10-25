import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const core=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const root=path.resolve(core,'..');
const read=(p)=>fs.readFileSync(path.join(root,p),'utf8');
test('root /mobile is the only executable mobile PWA surface',()=>{
  assert.equal(fs.existsSync(path.join(core,'apps/mobile-pwa')),false);
  for(const p of ['app/mobile/page.tsx','app/mobile-pwa-register.tsx','public/mobile.webmanifest','public/mobile-sw.js','public/offline-mobile.html']) assert.equal(fs.existsSync(path.join(root,p)),true,p);
  const manifest=JSON.parse(read('public/mobile.webmanifest'));
  assert.equal(manifest.start_url,'/mobile');
  assert.equal(manifest.scope,'/mobile');
  assert.match(read('app/mobile-pwa-register.tsx'),/serviceWorker\.register\("\/mobile-sw\.js"/);
  assert.doesNotMatch(read('public/mobile-sw.js'),/\/api\/.+cache/i);
});
