// Renders app/dossier/solution-library.tsx on the server with its real catalog and module-contract imports.
import {readFileSync} from 'node:fs';import {createRequire} from 'node:module';
import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';import ts from 'typescript';
import * as catalog from '../../../lib/solution-catalog.ts';import * as contract from '../../../lib/module-contract.ts';
const require=createRequire(import.meta.url),source=readFileSync('app/dossier/solution-library.tsx','utf8');
const output=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
const mod={exports:{}};
function localRequire(name){if(name==='@/lib/solution-catalog')return catalog;if(name==='@/lib/module-contract')return contract;if(name==='@/lib/client-backbone')return {};return require(name);}
new Function('module','exports','require',output)(mod,mod.exports,localRequire);
export function render(props){return renderToStaticMarkup(React.createElement(mod.exports.SolutionLibrary,{category:'gym',runtime:'node',providers:{},onChange:()=>{},...props}));}
export const suggestionsOf=html=>{const block=html.match(/<div class="cp-solution-suggestions"[\s\S]*?<\/div>/);return block?[...block[0].matchAll(/<button[^>]*>\+ ([^<]+)<\/button>/g)].map(m=>m[1].replace(/&amp;/g,'&')):[];};
