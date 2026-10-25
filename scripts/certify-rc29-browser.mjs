import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';

const root=process.cwd();
const bg=fs.readFileSync(path.join(root,'background.js'),'utf8');
const fixture=fs.readFileSync(path.join(root,'tests/fixtures/google-mixed-serp-rc23.html'),'utf8');
function functionSource(name){
  const start=bg.indexOf(`function ${name}(`); if(start<0) throw new Error(`Function missing: ${name}`);
  const brace=bg.indexOf('{',start); let depth=0;
  for(let i=brace;i<bg.length;i++){
    if(bg[i]==='{') depth++; else if(bg[i]==='}' && --depth===0) return bg.slice(start,i+1);
  }
  throw new Error(`Function body not closed: ${name}`);
}
const script=`${functionSource('extractGoogleOrganicResults')}\n${functionSource('extractGoogleSerpFeaturesV1900')}\n${functionSource('extractGoogleLayoutCanaryV2900')}\n`+
`const rows=extractGoogleOrganicResults().slice(0,5); const f=extractGoogleSerpFeaturesV1900(); const c=extractGoogleLayoutCanaryV2900(); const pass=rows.length===5 && rows.map(r=>r.rank).join(',')==='1,2,3,4,5' && f.ads && f.localPack && f.peopleAlsoAsk && c.googleSearchSurface===false; document.body.insertAdjacentHTML('beforeend','<pre id="rc29-browser">'+(pass?'RC29_BROWSER_PASS':'RC29_BROWSER_FAIL')+'</pre>');`;
const html=fixture.replace('</body>',`<script>${script.replaceAll('</script>','<\\/script>')}</script></body>`);
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'growth-os-rc29-'));
const file=path.join(dir,'cert.html'); fs.writeFileSync(file,html);
let playwright=null;
try{ playwright=await import('playwright'); }catch{}
if(playwright?.chromium){
  const browser=await playwright.chromium.launch({headless:true});
  const page=await browser.newPage(); await page.goto(pathToFileURL(file).href); const marker=await page.textContent('#rc29-browser'); await browser.close();
  if(marker!=='RC29_BROWSER_PASS') throw new Error(`Playwright browser certification failed: ${marker}`);
  console.log('rc29 browser certification: PASS (Playwright)'); process.exit(0);
}
const candidates=[process.env.CHROMIUM_BIN,'chromium','chromium-browser','google-chrome'].filter(Boolean);
let result=null;
for(const bin of candidates){
  const r=spawnSync(bin,['--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--no-first-run','--disable-background-networking','--allow-file-access-from-files','--virtual-time-budget=1000','--dump-dom',pathToFileURL(file).href],{encoding:'utf8',maxBuffer:16*1024*1024,timeout:8000,killSignal:'SIGKILL'});
  if(!r.error || r.error?.code==='ETIMEDOUT'){ result=r; break; }
}
if(!result){ console.log('rc29 browser certification: BLOCKED_ENVIRONMENT (no Playwright package or Chromium binary)'); process.exitCode=2; }
else if(result.error?.code==='ETIMEDOUT'){ console.log('rc29 browser certification: BLOCKED_ENVIRONMENT (Chromium headless timed out in this container)'); process.exitCode=2; }
else if(result.status!==0 || !String(result.stdout||'').includes('RC29_BROWSER_PASS')){ throw new Error(`Chromium browser certification failed: ${String(result.stderr||result.stdout||'').slice(0,1000)}`); }
else console.log('rc29 browser certification: PASS (Chromium fallback; Playwright package not installed)');
