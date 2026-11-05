import {readFileSync} from 'node:fs';
import {evaluateReleaseReadiness} from '../src/release-readiness.mjs';
import {sourceDigest} from './source-digest.mjs';
const path=process.argv[2];
if(!path){process.stdout.write(JSON.stringify({release:'blocked',reason:'Supply a reviewed JSON file containing moduleId, mode, context and receipts. No live acceptance receipts are bundled.'})+'\n');process.exitCode=2;}
else{const input=JSON.parse(readFileSync(path,'utf8')),digest=sourceDigest();if(input.context?.codeSha256!==digest.sourceSha256)throw new Error('review context does not match current source');const result=evaluateReleaseReadiness(input);process.stdout.write(JSON.stringify(result,null,2)+'\n');if(!result.readyForSelectedFiniteScope)process.exitCode=2;}
