import {readFileSync} from 'node:fs';import {createRequire} from 'node:module';
import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';import ts from 'typescript';
import * as review from '../../../lib/module-layer-review.ts';import * as evidence from '../../../lib/module-layer-evidence.ts';
const require=createRequire(import.meta.url),source=readFileSync('app/admin/module-layer-panel.tsx','utf8');
const output=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
const mod={exports:{}};function localRequire(name){if(name==='@/lib/module-layer-review')return review;if(name==='@/lib/module-layer-evidence')return evidence;return require(name);}
new Function('module','exports','require',output)(mod,mod.exports,localRequire);
export function render(props){return renderToStaticMarkup(React.createElement(mod.exports.ModuleLayerPanel,props));}
