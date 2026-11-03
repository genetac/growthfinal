import {readFileSync} from 'node:fs';import {createRequire} from 'node:module';import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';import ts from 'typescript';
import * as catalog from '../../../lib/solution-catalog.ts';import * as evidence from '../../../lib/module-delivery-evidence.ts';
const require=createRequire(import.meta.url),source=readFileSync('app/admin/module-evidence-panel.tsx','utf8');
const output=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
const mod={exports:{}};function localRequire(name){if(name==='@/lib/solution-catalog')return catalog;if(name==='@/lib/module-delivery-evidence')return evidence;return require(name);}
new Function('module','exports','require',output)(mod,mod.exports,localRequire);
export function render(project){return renderToStaticMarkup(React.createElement(mod.exports.ModuleEvidencePanel,{project,mutate:async()=>true,busy:false}));}
