// Bundles the Node kit overlay's pure engagement + customer logic for testing.
import {build} from 'esbuild';import {fileURLToPath} from 'node:url';import {resolve,dirname} from 'node:path';
const lib=resolve(dirname(fileURLToPath(import.meta.url)),'../../../client-runtime-adapters/overlays/node/src/lib');
export async function load(){
 const out=await build({stdin:{contents:`export * as engagement from './engagement';export * as customers from './customers';`,resolveDir:lib,loader:'ts'},bundle:true,write:false,format:'esm',platform:'node',logLevel:'silent'});
 return import('data:text/javascript;base64,'+Buffer.from(out.outputFiles[0].text).toString('base64'));
}
