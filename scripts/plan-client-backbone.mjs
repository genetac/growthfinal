#!/usr/bin/env node
import {readFileSync,writeFileSync} from 'node:fs';
import {compileClientBackbone} from '../lib/client-backbone.ts';

const args=process.argv.slice(2);
try {
  if(args.includes('--help')){console.log('npm.cmd run backbone:plan -- --profile examples/client-backbone/restaurant.json [--out integration-plan.json]\nCreates an integration specification only. No installs, provider calls, database changes or deployment.');}
  else {
    const values={};
    for(let i=0;i<args.length;i+=2){if(!['--profile','--out'].includes(args[i])||!args[i+1]||args[i+1].startsWith('--')||values[args[i]])throw Error('Use --profile <file.json> and optional --out <new-file.json>.');values[args[i]]=args[i+1];}
    if(!values['--profile'])throw Error('A --profile file is required. Use --help for an example.');
    const buffer=readFileSync(values['--profile']);if(buffer.length>64*1024)throw Error('Profile exceeds 64 KB.');
    let profile;try{profile=JSON.parse(buffer.toString('utf8'));}catch{throw Error('Profile must be valid JSON.');}
    const plan=compileClientBackbone(profile),output=JSON.stringify(plan,null,2)+'\n';
    if(values['--out']){writeFileSync(values['--out'],output,{flag:'wx',mode:0o600});console.log(`Integration specification saved to ${values['--out']}. Status: ${plan.status}.`);}
    else console.log(output.trimEnd());
  }
} catch(error){console.error(error instanceof Error?error.message:'Cannot compile client profile.');process.exitCode=1;}
