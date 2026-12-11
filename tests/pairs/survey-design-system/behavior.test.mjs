import {source,layoutStylesheets} from './fixtures.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';

test('the tokens load before every stylesheet and the shared base layer after all of them',()=>{
  const sheets=layoutStylesheets();
  assert.equal(sheets[0],'./design-tokens.css');
  assert.equal(sheets.at(-1),'./design-system.css');
  assert.ok(sheets.length>10,'the page stylesheets still load between the two');
  // The faces are local (Bahnschrift, Segoe UI): nothing is fetched from a font service at build time.
  assert.doesNotMatch(source('app/layout.tsx'),/next\/font\/google|Geist/);
});

test('the survey palette, the type scale and the certainty lines are tokens',()=>{
  const tokens=source('app/design-tokens.css');
  for(const [name,value] of [['--gx-paper','#f2f4f0'],['--gx-sheet','#ffffff'],['--gx-ink','#16261f'],['--gx-green','#0b6b4f'],['--gx-marker','#f5cf4a'],['--gx-red','#b42318']])
    assert.match(tokens,new RegExp(`${name}: ${value};`),name);
  assert.match(tokens,/--gx-font-plan: Bahnschrift,/);
  assert.match(tokens,/--gx-font-read: "Segoe UI",/);
  assert.match(tokens,/--gx-t-micro: 12px;/);
  for(const [name,style] of [['confirmed','solid var\\(--gx-green\\)'],['observed','solid var\\(--gx-ink-2\\)'],['suggested','dashed var\\(--gx-green\\)'],['example','dotted'],['missing','dashed']])
    assert.match(tokens,new RegExp(`--gx-line-${name}: [^;]*${style}`),name);
  assert.match(tokens,/--gx-hatch: repeating-linear-gradient\(135deg/);
});

test('each certainty has one drawing, and the evidence badges use it',()=>{
  const css=source('app/design-system.css');
  for(const name of ['observed','confirmed','suggested','example','missing'])
    assert.match(css,new RegExp(`\\.gx-is-${name} \\{ border: var\\(--gx-line-${name}\\);`),name);
  assert.match(css,/\.gx-is-missing \{[^}]*background-image: var\(--gx-hatch\)/);
  // What a scan measured is solid and marked as evidence; what was calculated is dashed; what could not be measured is hatched.
  assert.match(css,/\.truth\.observed,\s*\.truth\.measured \{[^}]*var\(--gx-line-observed\)[^}]*var\(--gx-marker-wash\)/);
  assert.match(css,/\.truth\.calculated \{[^}]*var\(--gx-line-suggested\)/);
  assert.match(css,/\.truth\.not-measured \{[^}]*var\(--gx-line-missing\)[^}]*var\(--gx-hatch\)/);
});

test('focus is always visible and motion stops when people ask for less',()=>{
  const css=source('app/design-system.css');
  assert.match(css,/:focus-visible \{\s*outline: 2px solid var\(--gx-green\);/);
  assert.match(css,/@media \(prefers-reduced-motion: reduce\) \{[^@]*animation-duration: 0\.01ms !important;[^@]*transition-duration: 0\.01ms !important;/);
});

test('the standalone pages share one header with the same work-area links, the current one marked',()=>{
  const bar=source('app/ui/app-bar.tsx');
  assert.deepEqual([...bar.matchAll(/href: '([^']+)'/g)].map(match=>match[1]),['/studio','/leads','/voice-desk','/app','/admin']);
  assert.match(bar,/aria-current=\{item\.id === area \? 'page' : undefined\}/);
  assert.match(source('app/studio/studio.tsx'),/<AppBar area="studio" title="Studio" className="studio-top">/);
  assert.match(source('app/voice-desk/voice-desk.tsx'),/\{!embedded && <AppBar area="calls" title="Voice desk" \/>\}/);
  assert.match(source('app/leads/page.tsx'),/<AppBar area="leads" title="Leads" \/>/);
  // The current area carries the solid green line.
  assert.match(source('app/design-system.css'),/\.gx-area-nav a\[aria-current="page"\] \{[^}]*inset 0 -2px 0 var\(--gx-green\)/);
});

test('the module map is the one surface with the survey grid',()=>{
  const css=source('app/design-system.css');
  assert.match(css,/\.mn-viewport:not\(\.is-list\) \{[^}]*background-size: 120px 120px, 120px 120px, 24px 24px, 24px 24px;[^}]*background-attachment: local;/);
  const grids=[...css.matchAll(/background-size: 120px 120px/g)];
  assert.equal(grids.length,1,'no other surface draws the grid');
});
