'use client';
/**
 * Cloudflare Turnstile for public forms. Renders nothing until the deployment
 * sets GROWTH_OS_TURNSTILE_SITE_KEY (exposed by the root layout as a meta
 * tag). The token goes in the `x-turnstile-token` header and is verified by
 * the worker (lib/public-write-guard.ts). Tokens are single use, so the
 * widget is reset after every attempt.
 */
import {useCallback,useEffect,useRef,useState} from 'react';
import {BOT_CHECK_META} from '@/lib/security-headers';
const SCRIPT='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

type Turnstile={render(el:HTMLElement,options:Record<string,unknown>):string;reset(id?:string):void;remove(id?:string):void};
declare global{interface Window{turnstile?:Turnstile}}

let loading:Promise<void>|null=null;
function loadTurnstile(){
  if(window.turnstile)return Promise.resolve();
  loading||=new Promise<void>((resolve,reject)=>{
    const script=document.createElement('script');
    script.src=SCRIPT;script.async=true;
    const nonce=document.querySelector<HTMLScriptElement>('script[nonce]')?.nonce;
    if(nonce)script.nonce=nonce;
    script.onload=()=>resolve();script.onerror=()=>{loading=null;reject(new Error('The security check could not load.'));};
    document.head.appendChild(script);
  });
  return loading;
}

export function botCheckSiteKey(){
  if(typeof document==='undefined')return '';
  return document.querySelector<HTMLMetaElement>(`meta[name="${BOT_CHECK_META}"]`)?.content.trim()||'';
}

/** `widget` goes inside the form; `headers()` is added to the submit request; `reset()` after each attempt. */
export function useBotCheck(){
  const [holder,setHolder]=useState<HTMLDivElement|null>(null),widget=useRef(''),[token,setToken]=useState(''),[siteKey,setSiteKey]=useState(''),[failed,setFailed]=useState('');
  useEffect(()=>{let cancelled=false;queueMicrotask(()=>{if(!cancelled)setSiteKey(botCheckSiteKey());});return()=>{cancelled=true;};},[]);
  useEffect(()=>{
    if(!siteKey||!holder)return;
    let cancelled=false;
    loadTurnstile().then(()=>{
      if(cancelled||!window.turnstile)return;
      widget.current=window.turnstile.render(holder,{sitekey:siteKey,callback:(value:string)=>setToken(value),'expired-callback':()=>setToken(''),'error-callback':()=>setToken('')});
    }).catch(error=>setFailed(error instanceof Error?error.message:'The security check could not load.'));
    return()=>{cancelled=true;if(widget.current&&window.turnstile)window.turnstile.remove(widget.current);widget.current='';};
  },[siteKey,holder]);
  const reset=useCallback(()=>{setToken('');if(widget.current&&window.turnstile)window.turnstile.reset(widget.current);},[]);
  const headers=useCallback(():Record<string,string>=>token?{'x-turnstile-token':token}:{},[token]);
  const element=siteKey?<div className="bot-check"><div ref={setHolder}/>{failed&&<p role="alert">{failed}</p>}</div>:null;
  return {enabled:Boolean(siteKey),ready:!siteKey||Boolean(token),widget:element,headers,reset};
}
