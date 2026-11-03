/** Multilingual content: reviewed translations per key and locale, explicit fallback to the default language, stale detection when the
 * source text changes, localized page paths, hreflang alternates and a sitemap. Machine translation is not included. */
import type {DatabaseSync} from 'node:sqlite';
import {ScopedStore,bad,text,iso,actor,sha,plain,onlyKeys,type Row} from '../../kernel/node/kernel.ts';

const locale=(v:unknown)=>{if(typeof v!=='string'||!/^[a-z]{2,3}(-[A-Z]{2})?$/.test(v))bad('invalid_locale','Use a locale like lt or en-GB.');return v as string;};
const key=(v:unknown)=>{if(typeof v!=='string'||!/^[a-z0-9][a-z0-9._-]{0,119}$/.test(v))bad('invalid_key','Use a key like home.hero.title.');return v as string;};
const esc=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]!));
export class TranslationsStore extends ScopedStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant);}
 migrate(){
  this.migrateKernel();
  this.db.exec(`CREATE TABLE IF NOT EXISTS i18n_settings (tenant_id TEXT PRIMARY KEY, default_locale TEXT NOT NULL, locales_json TEXT NOT NULL, origin TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS i18n_texts (tenant_id TEXT NOT NULL, key TEXT NOT NULL, locale TEXT NOT NULL, text TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('draft','reviewed')), source_hash TEXT, reviewed_by TEXT, updated_at TEXT NOT NULL, PRIMARY KEY(tenant_id,key,locale));
   CREATE TABLE IF NOT EXISTS i18n_pages (tenant_id TEXT NOT NULL, page TEXT NOT NULL, locale TEXT NOT NULL, path TEXT NOT NULL, keys_json TEXT NOT NULL, PRIMARY KEY(tenant_id,page,locale), UNIQUE(tenant_id,path));`);
 }
 configure(input:unknown){
  const s=onlyKeys(plain(input,'invalid_settings'),['defaultLocale','locales','origin'],'invalid_settings'),def=locale(s.defaultLocale);
  if(!Array.isArray(s.locales)||!s.locales.length||s.locales.length>20)bad('invalid_settings','List the enabled locales.');const locales=[...new Set([def,...(s.locales as unknown[]).map(locale)])];
  let origin='';try{const u=new URL(String(s.origin));if(u.protocol!=='https:'||u.pathname!=='/')throw 0;origin=u.origin;}catch{bad('invalid_settings','Use the https site origin.');}
  this.run('INSERT INTO i18n_settings(tenant_id,default_locale,locales_json,origin) VALUES(?,?,?,?) ON CONFLICT(tenant_id) DO UPDATE SET default_locale=excluded.default_locale,locales_json=excluded.locales_json,origin=excluded.origin',this.tenant,def,JSON.stringify(locales),origin);
  return {defaultLocale:def,locales,origin};
 }
 private settings(){const r=this.get('SELECT * FROM i18n_settings WHERE tenant_id=?',this.tenant);if(!r)bad('unavailable','Languages are not configured.');return {defaultLocale:String(r!.default_locale),locales:JSON.parse(String(r!.locales_json)) as string[],origin:String(r!.origin)};}
 /** Save a text. A translation records which version of the default text it was made from, so later source edits mark it stale. */
 setText(input:{key:string;locale:string;text:string},by:string,now:string){
  const s=this.settings(),k=key(input?.key),l=locale(input.locale),t=text(input.text,10000,'invalid_text','Text');actor(by);if(!s.locales.includes(l))bad('invalid_locale','That locale is not enabled.');
  return this.tx(()=>{let sourceHash:string|null=null;
   if(l!==s.defaultLocale){const src=this.get('SELECT text FROM i18n_texts WHERE tenant_id=? AND key=? AND locale=?',this.tenant,k,s.defaultLocale);if(!src)bad('invalid_state','Write the default-language text first.');sourceHash=sha(String(src!.text));}
   this.run("INSERT INTO i18n_texts(tenant_id,key,locale,text,state,source_hash,updated_at) VALUES(?,?,?,?,'draft',?,?) ON CONFLICT(tenant_id,key,locale) DO UPDATE SET text=excluded.text,state='draft',source_hash=excluded.source_hash,reviewed_by=NULL,updated_at=excluded.updated_at",this.tenant,k,l,t,sourceHash,iso(now));
   return {key:k,locale:l,state:'draft'};});
 }
 /** A reviewer (not the writer's machine) confirms the text; only reviewed texts are published. */
 review(k:string,l:string,by:string){const who=actor(by);return this.tx(()=>{const r=this.get('SELECT state FROM i18n_texts WHERE tenant_id=? AND key=? AND locale=?',this.tenant,key(k),locale(l));if(!r)bad('not_found','Text not found.');
  this.run("UPDATE i18n_texts SET state='reviewed',reviewed_by=? WHERE tenant_id=? AND key=? AND locale=?",who,this.tenant,k,l);return {key:k,locale:l,state:'reviewed'};});}
 private stale(r:Row,defaults:Map<string,string>){return r.source_hash!==null&&defaults.has(String(r.key))&&sha(defaults.get(String(r.key))!)!==String(r.source_hash);}
 private defaults(def:string){return new Map(this.all('SELECT key,text FROM i18n_texts WHERE tenant_id=? AND locale=?',this.tenant,def).map(r=>[String(r.key),String(r.text)]));}
 /** Published texts for one locale; a missing, draft or stale translation falls back to the reviewed default and is flagged. */
 bundle(l:string){
  const s=this.settings(),lc=locale(l);if(!s.locales.includes(lc))bad('invalid_locale','That locale is not enabled.');
  const defs=this.defaults(s.defaultLocale),rows=this.all('SELECT * FROM i18n_texts WHERE tenant_id=? AND locale IN (?,?)',this.tenant,lc,s.defaultLocale),out:Record<string,{text:string;fallback:boolean}>={};
  const byKey=new Map<string,Row>();for(const r of rows)if(String(r.locale)===lc)byKey.set(String(r.key),r);
  for(const r of rows.filter(r=>String(r.locale)===s.defaultLocale&&r.state==='reviewed')){const own=byKey.get(String(r.key));
   if(own&&own.state==='reviewed'&&!this.stale(own,defs))out[String(r.key)]={text:String(own.text),fallback:false};else out[String(r.key)]={text:String(r.text),fallback:lc!==s.defaultLocale};}
  return {locale:lc,texts:out,fallbackKeys:Object.entries(out).filter(([,v])=>v.fallback).map(([k])=>k)};
 }
 /** What still needs work per locale. */
 status(){const s=this.settings(),defs=this.defaults(s.defaultLocale),all=this.all('SELECT * FROM i18n_texts WHERE tenant_id=?',this.tenant);
  return s.locales.map(l=>{const rows=all.filter(r=>String(r.locale)===l),have=new Map(rows.map(r=>[String(r.key),r]));const keys=[...defs.keys()];
   return {locale:l,isDefault:l===s.defaultLocale,keys:keys.length,reviewed:keys.filter(k=>have.get(k)?.state==='reviewed'&&!this.stale(have.get(k)!,defs)).length,missing:keys.filter(k=>!have.has(k)),draft:keys.filter(k=>have.get(k)?.state==='draft'),stale:keys.filter(k=>have.has(k)&&this.stale(have.get(k)!,defs))};});}
 setPage(page:string,l:string,path:string,keys:string[]){
  const s=this.settings(),lc=locale(l);if(!s.locales.includes(lc))bad('invalid_locale','That locale is not enabled.');if(typeof path!=='string'||!/^\/[a-z0-9\-/._]*$/.test(path)||path.length>200)bad('invalid_page','Use a lowercase path starting with /.');
  if(!Array.isArray(keys)||keys.length>500)bad('invalid_page','List the text keys used on the page.');const p=key(page),ks=keys.map(key);
  try{this.run('INSERT INTO i18n_pages(tenant_id,page,locale,path,keys_json) VALUES(?,?,?,?,?) ON CONFLICT(tenant_id,page,locale) DO UPDATE SET path=excluded.path,keys_json=excluded.keys_json',this.tenant,p,lc,path,JSON.stringify(ks));}catch{bad('conflict','Another page already uses that path.');}
  return {page:p,locale:lc,path};
 }
 private ready(page:string,lc:string){const r=this.get('SELECT keys_json FROM i18n_pages WHERE tenant_id=? AND page=? AND locale=?',this.tenant,page,lc);if(!r)return false;const b=this.bundle(lc);return (JSON.parse(String(r.keys_json)) as string[]).every(k=>b.texts[k]&&!b.texts[k].fallback);}
 /** hreflang alternates list only locales whose page exists and is fully reviewed; x-default points to the default language. */
 alternates(page:string){const s=this.settings(),p=key(page);
  const rows=this.all('SELECT locale,path FROM i18n_pages WHERE tenant_id=? AND page=? ORDER BY locale',this.tenant,p).filter(r=>String(r.locale)===s.defaultLocale||this.ready(p,String(r.locale)));
  const links=rows.map(r=>({hreflang:String(r.locale),href:s.origin+String(r.path)}));const def=rows.find(r=>String(r.locale)===s.defaultLocale);if(def)links.push({hreflang:'x-default',href:s.origin+String(def.path)});
  return {page:p,links,html:links.map(l=>`<link rel="alternate" hreflang="${esc(l.hreflang)}" href="${esc(l.href)}">`).join('\n')};}
 sitemap(){const pages=[...new Set(this.all('SELECT page FROM i18n_pages WHERE tenant_id=?',this.tenant).map(r=>String(r.page)))].sort();
  const urls=pages.flatMap(p=>{const alt=this.alternates(p).links;return alt.filter(l=>l.hreflang!=='x-default').map(l=>`<url><loc>${esc(l.href)}</loc>${alt.map(a=>`<xhtml:link rel="alternate" hreflang="${esc(a.hreflang)}" href="${esc(a.href)}"/>`).join('')}</url>`);});
  return {xml:`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${urls.join('')}</urlset>`};}
 texts(l?:string){if(l)locale(l);return (l?this.all('SELECT * FROM i18n_texts WHERE tenant_id=? AND locale=? ORDER BY key',this.tenant,l):this.all('SELECT * FROM i18n_texts WHERE tenant_id=? ORDER BY key,locale',this.tenant)).map(r=>({key:String(r.key),locale:String(r.locale),text:String(r.text),state:String(r.state),reviewedBy:r.reviewed_by?String(r.reviewed_by):null}));}
 removeLocaleText(k:string,l:string){const s=this.settings();if(locale(l)===s.defaultLocale)bad('invalid_state','Default-language texts are edited, not removed.');return {removed:Number(this.run('DELETE FROM i18n_texts WHERE tenant_id=? AND key=? AND locale=?',this.tenant,key(k),l).changes)};}
}
