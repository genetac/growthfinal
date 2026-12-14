import {source,stylesheets,components} from './fixtures.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';

// "path: matched text" for every match, so a failure names the file and the rule.
const offenders=(files,pattern)=>files.flatMap(({path,text})=>[...text.matchAll(pattern)].map(match=>({path,match})));
const named=list=>list.map(({path,match})=>`${path}: ${match[0].trim().slice(0,90)}`);

test('no stylesheet sets labels in capitals, and the wide tracking made for capitals is gone with them',()=>{
  const sheets=stylesheets();
  // The sweep must see the real tree, or every check below would pass on nothing.
  assert.ok(sheets.length>=20&&components().length>=40,`read ${sheets.length} stylesheets and ${components().length} components`);
  assert.deepEqual(named(offenders(sheets,/text-transform:\s*uppercase/g)),[]);
  const wide=offenders(sheets,/letter-spacing:\s*(\d*\.?\d+)(em|px)/g)
    .filter(({match})=>match[2]==='em'?Number(match[1])>=0.05:Number(match[1])>=0.8);
  assert.deepEqual(named(wide),[]);
});

test('no text is set under 12px; smaller sizes are only drawing marks under 7px',()=>{
  const tiny=offenders(stylesheets(),/font-size:\s*(\d+(?:\.\d+)?)px/g)
    .filter(({match})=>Number(match[1])>=7&&Number(match[1])<12);
  assert.deepEqual(named(tiny),[]);
});

test('no serif face or fetched web font comes back',()=>{
  const sheets=stylesheets();
  assert.deepEqual(named(offenders(sheets,/font(?:-family)?\s*:[^;}]*\b(?:Georgia|Times|Geist)\b/gi)),[]);
  // "sans-serif" is the last fallback of every stack; a bare serif fallback is not.
  assert.deepEqual(named(offenders(sheets,/font(?:-family)?\s*:[^;}]*[,\s]serif\b/gi)),[]);
  assert.deepEqual(named(offenders(sheets,/--font-geist/g)),[]);
});

test('link and button text ends in words, not an arrow glyph',()=>{
  assert.deepEqual(named(offenders(components(),/[A-Za-z0-9)}.!?] (?:↗|→)\s*(?=<|['"`])/g)),[]);
});

test('the work-area header stays off embedded panels and off the public client workspace',()=>{
  // Inside the studio, the lead finder and the voice desk are panels under the studio's own header.
  assert.doesNotMatch(source('app/leads/lead-finder.tsx'),/AppBar|gx-area-nav/);
  assert.match(source('app/voice-desk/voice-desk.tsx'),/\{!embedded && <AppBar /);
  // /app is the public client workspace: the staff work areas are not linked from it.
  for(const path of ['app/app/page.tsx','app/ui/workspace-frame.tsx','app/welcome/welcome-experience.tsx'])
    assert.doesNotMatch(source(path),/AppBar|gx-area-nav|\/voice-desk|\/leads\b/,path);
});

test('headlines stay one statement, and the plan pages do not repeat the frame brand',()=>{
  const css=source('app/design-system.css');
  assert.match(css,/:is\(\.cp-intro h1, \.so-site h1, \.so-site h2, \.dg-hero h2, \.me-delivery-head h2, \.we-site h1, \.we-site h2\) em \{[^}]*font-style: normal;[^}]*color: inherit;/);
  assert.match(css,/\.gw-main \.we-header \.so-brand,\s*\.gw-main \.we-header \.we-admin-link \{ display: none; \}/);
});

test('the grids holding the wide map and the header links never grow past a phone screen',()=>{
  // Without an explicit minmax(0, 1fr) column, the 660px map canvas and the five header links widened /app, /admin and /studio on phones.
  assert.match(source('app/atlas/atlas.css'),/\.at-explorer\{[^}]*grid-template-columns:minmax\(0,1fr\)/);
  assert.match(source('app/studio/studio.css'),/\.studio \{\s*height: 100dvh; display: grid; grid-template-rows: auto minmax\(0, 1fr\); grid-template-columns: minmax\(0, 1fr\);/);
  assert.match(source('app/design-system.css'),/@media \(max-width: 700px\) \{\s*\.connected-shell \.ws-area-switch \{ position: static; width: auto;/);
});
