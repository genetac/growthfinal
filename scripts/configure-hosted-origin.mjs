import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root=process.cwd();
const args=process.argv.slice(2);
const value=(name,fallback='')=>{const i=args.indexOf(`--${name}`);return i>=0?String(args[i+1]||'').trim():fallback};
const raw=value('origin',process.env.GROWTH_OS_PUBLIC_ORIGIN||'').replace(/\/+$/g,'');
if(raw && !/^https:\/\/[^\s/]+(?::\d+)?$/i.test(raw)) throw new Error('--origin must be an HTTPS origin without a path, for example https://app.example.com');
const configPath=resolve(root,'product.config.json');
const manifestPath=resolve(root,'manifest.json');
const config=JSON.parse(readFileSync(configPath,'utf8'));
const manifest=JSON.parse(readFileSync(manifestPath,'utf8'));
config.hostedOrigin=raw;
manifest.externally_connectable={...(manifest.externally_connectable||{}),matches:['http://localhost/*','http://127.0.0.1/*',...(raw?[`${raw}/*`]:[])]};
writeFileSync(configPath,JSON.stringify(config,null,2)+'\n');
writeFileSync(manifestPath,JSON.stringify(manifest,null,2)+'\n');
console.log(raw?`Configured hosted Growth OS origin: ${raw}`:'Cleared hosted origin; externally_connectable is localhost-only.');
