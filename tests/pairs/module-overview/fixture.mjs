import '../../helpers/alias-loader.mjs';
import {registerHooks,createRequire} from 'node:module';import {readFileSync} from 'node:fs';import {fileURLToPath,pathToFileURL} from 'node:url';import ts from 'typescript';import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';
const reactUrl=pathToFileURL(createRequire(import.meta.url).resolve('react')).href;
registerHooks({load(url,context,next){if(url.startsWith('file:')&&url.endsWith('.tsx'))return {format:'module',source:ts.transpileModule(readFileSync(fileURLToPath(url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText,shortCircuit:true};return next(url,context);}});
const {ModuleAuditPanel}=await import('../../../app/admin/module-audit-panel.tsx');
const renderAudit=(id,onTask)=>renderToStaticMarkup(React.createElement(ModuleAuditPanel,{id,onTask}));
const {ModuleAtAGlance}=await import('../../../app/welcome/module-at-a-glance.tsx');
const render=(props)=>renderToStaticMarkup(React.createElement(ModuleAtAGlance,props));
export {render,renderAudit,reactUrl};
