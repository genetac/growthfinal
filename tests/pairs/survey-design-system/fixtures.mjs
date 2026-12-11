// Shared readers for the survey design system pair: source files, every app stylesheet and component.
import {readFileSync,readdirSync} from 'node:fs';

const ROOT=new URL('../../../',import.meta.url);

export const source=(path)=>readFileSync(new URL(path,ROOT),'utf8');

const walk=(dir,ext,found=[])=>{
  for(const entry of readdirSync(new URL(dir,ROOT),{withFileTypes:true})){
    const path=dir+entry.name;
    if(entry.isDirectory()) walk(path+'/',ext,found);
    else if(path.endsWith(ext)) found.push(path);
  }
  return found;
};

/** Every stylesheet under app/, with its text. */
export const stylesheets=()=>walk('app/','.css').map(path=>({path,text:source(path)}));
/** Every component under app/, with its text. */
export const components=()=>walk('app/','.tsx').map(path=>({path,text:source(path)}));

/** The stylesheets layout.tsx imports, in import order. */
export const layoutStylesheets=()=>[...source('app/layout.tsx').matchAll(/^import\s+['"](\.\/[^'"]+\.css)['"];/gm)].map(match=>match[1]);
