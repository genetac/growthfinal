import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import ts from 'typescript';
import * as demo from '../../../lib/proposal-journey-demo.ts';
const require=createRequire(import.meta.url);
export function renderComponent(file,name,props){
  const source=readFileSync(new URL('../../../app/'+file,import.meta.url),'utf8');
  const output=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
  const mod={exports:{}};const localRequire=id=>id==='@/lib/proposal-journey-demo'?demo:require(id);
  new Function('module','exports','require',output)(mod,mod.exports,localRequire);
  return renderToStaticMarkup(React.createElement(mod.exports[name],props));
}
