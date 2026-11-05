import {readdirSync,readFileSync,statSync,existsSync} from 'node:fs';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('..',import.meta.url));let files=0,links=0;const errors=[];
function walk(dir){for(const item of readdirSync(dir,{withFileTypes:true})){if(['.git','node_modules'].includes(item.name))continue;const path=join(dir,item.name);if(item.isDirectory())walk(path);else if(item.name.endsWith('.md')){files++;const source=readFileSync(path,'utf8').replace(/```[\s\S]*?```/g,'');for(const m of source.matchAll(/\[[^\]]+\]\(([^\s)]+)\)/g)){const target=m[1];if(/^(?:https?:|mailto:|#)/.test(target))continue;links++;const p=resolve(dirname(path),target.split('#')[0]);if(!existsSync(p))errors.push({file:path.slice(root.length),target});}}}}
walk(root);if(errors.length){process.stderr.write(JSON.stringify(errors,null,2)+'\n');process.exitCode=1;}else process.stdout.write(JSON.stringify({result:'pass',markdownFiles:files,localLinks:links})+'\n');
