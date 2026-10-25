const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
function discover(directory){return fs.readdirSync(path.join(root,directory),{withFileTypes:true}).flatMap(entry=>{
 const name=directory+'/'+entry.name;
 if(entry.isDirectory())return ['helpers','fixtures','support','browser','artifacts','node_modules'].includes(entry.name)?[]:discover(name);
 return /\.test\.(?:js|mjs|cjs)$/.test(name)?[name]:[];
});}
const files=discover('tests').sort();
if(process.argv.includes('--list')){process.stdout.write(files.join('\n')+'\n');process.exit(0);}
const result=spawnSync(process.execPath,['--test','--test-concurrency=4','--test-timeout=120000',...files],{cwd:root,stdio:'inherit',env:process.env});
process.exit(result.status??1);
