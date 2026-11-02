/** Small standalone contact directory added to generated client kits. It uses
 * the existing canonical contact store and never opts anyone into marketing. */
export const nodeContactsRoute = `import {can} from '@/lib/auth';
import {runtime} from '@/lib/engagement-runtime';
export const dynamic='force-dynamic';
const invalid=()=>Response.json({error:'Enter a name and a valid email address or phone number.'},{status:400});
const view=(c:any)=>({id:c.id,name:c.name,email:c.emailNorm||'',phone:c.phoneNorm||'',createdAt:c.createdAt});
export async function GET(req:Request){
 if(!(await can('customers')))return Response.json({error:'unauthorized'},{status:401});
 const q=(new URL(req.url).searchParams.get('q')||'').trim().toLowerCase().slice(0,80);
 const {contacts}=await runtime();
 const rows=contacts.list().filter((c:any)=>!c.pseudonymized&&(!q||[c.name,c.emailNorm,c.phoneNorm].some(v=>String(v||'').toLowerCase().includes(q))));
 return Response.json({contacts:rows.slice(0,200).map(view),total:rows.length},{headers:{'Cache-Control':'no-store'}});
}
export async function POST(req:Request){
 if(!(await can('customers')))return Response.json({error:'unauthorized'},{status:401});
 const raw=await req.text();if(raw.length>4096)return invalid();let b:any;try{b=JSON.parse(raw);}catch{return invalid();}
 if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).some(k=>!['name','email','phone'].includes(k)))return invalid();
 if(['name','email','phone'].some(k=>b[k]!==undefined&&typeof b[k]!=='string'))return invalid();
 const name=(b.name||'').trim(),email=(b.email||'').trim(),phone=(b.phone||'').trim();
 if(!name||name.length>80||email.length>120||phone.length>30||/[\\u0000-\\u001f\\u007f]/.test(name+email+phone)||(!email&&!phone)||(email&&!/^[^@\\s<>\"]+@[^@\\s<>\"]+\\.[^@\\s<>\"]+$/.test(email))||(phone&&!/^[+()0-9 .-]+$/.test(phone))||(phone&&(phone.replace(/\\D/g,'').length<6||phone.replace(/\\D/g,'').length>20)))return invalid();
 const {contacts}=await runtime();const r=contacts.ensure({name,email,phone,createdFrom:'staff',now:new Date().toISOString()});
 if('review' in r)return Response.json({error:'This information matches more than one contact; review the match before merging.',reviewRequired:true},{status:409});
 return Response.json({contact:view(r.contact),created:r.created},{status:r.created?201:200,headers:{'Cache-Control':'no-store'}});
}
`;

export const phpContactsApi = `<?php
declare(strict_types=1);
namespace Alma\\Api;
use Alma\\{Auth,Http,HttpError};
use Alma\\Engagement\\{Runtime,Units};
final class CrmContactsApi {
 private static function view(array $c):array{return ['id'=>$c['id'],'name'=>$c['name'],'email'=>$c['emailNorm']??'','phone'=>$c['phoneNorm']??'','createdAt'=>$c['createdAt']];}
 public static function list():void {
  Auth::require('customers');$q=mb_strtolower(mb_substr(trim((string)(Http::query('q')??'')),0,80));$rows=[];
  foreach(Runtime::contacts()->list() as $c){if($c['pseudonymized'])continue;$s=mb_strtolower($c['name'].' '.($c['emailNorm']??'').' '.($c['phoneNorm']??''));if($q===''||mb_strpos($s,$q)!==false)$rows[]=self::view($c);}
  header('Cache-Control: no-store');Http::ok(['contacts'=>array_slice($rows,0,200),'total'=>count($rows)]);
 }
 public static function create():void {
  Auth::require('customers');$b=Http::json(false,4096);$bad=fn()=>throw new HttpError(400,'Enter a name and a valid email address or phone number.');
  foreach($b as $k=>$v)if(!in_array($k,['name','email','phone'],true)||!is_string($v))$bad();
  $name=trim($b['name']??'');$email=trim($b['email']??'');$phone=trim($b['phone']??'');$digits=preg_replace('/\\D/','',$phone);
  if($name===''||mb_strlen($name)>80||mb_strlen($email)>120||mb_strlen($phone)>30||preg_match('/[\\x00-\\x1f\\x7f]/',$name.$email.$phone)||($email===''&&$phone==='')||($email!==''&&!filter_var($email,FILTER_VALIDATE_EMAIL))||($phone!==''&&(!preg_match('/^[+()0-9 .-]+$/',$phone)||strlen($digits)<6||strlen($digits)>20)))$bad();
  $r=Runtime::contacts()->ensure(['name'=>$name,'email'=>$email,'phone'=>$phone,'createdFrom'=>'staff','now'=>Units::now()]);
  if(isset($r['review']))throw new HttpError(409,'This information matches more than one contact; review the match before merging.',['reviewRequired'=>true]);
  header('Cache-Control: no-store');Http::send($r['created']?201:200,['contact'=>self::view($r['contact']),'created'=>$r['created']]);
 }
}
`;

export const customerDirectoryPage = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Customers</title><style>
body{font:16px/1.5 system-ui;background:#f4f7f3;color:#192d2a;margin:0}main{max-width:850px;margin:auto;padding:24px 16px}section{background:white;border:1px solid #dbe5df;border-radius:12px;padding:18px;margin:16px 0}form{display:flex;flex-wrap:wrap;align-items:end;gap:12px}label{display:grid;gap:4px}input,button{font:inherit;padding:8px;border:1px solid #a9bdb3;border-radius:7px}button{background:#125946;color:white;cursor:pointer}li{padding:10px 0;border-bottom:1px solid #e1e8e4}small{color:#526961}.error{color:#9b2525}
</style></head><body><main><a href="/admin">← Client admin</a> · <a href="/engagement-review.html">Customer tools</a><h1>Customers</h1><p>Add a customer or search the directory. A contact is not automatically enrolled in loyalty or subscribed to marketing.</p><p id="status" role="status" aria-live="polite"></p><section><h2>Add customer</h2><form id="add"><label>Name<input name="name" maxlength="80" required></label><label>Email<input name="email" type="email" maxlength="120"></label><label>Phone<input name="phone" type="tel" maxlength="30"></label><button>Add customer</button></form></section><section><h2>Find a customer</h2><label>Search by name, email or phone<input id="query" type="search" maxlength="80"></label><p><button id="search">Search</button></p><small id="count"></small><ul id="results"></ul></section></main><script>
(()=>{'use strict';const $=id=>document.getElementById(id),status=$('status');function headers(json){const h={};try{const t=localStorage.getItem('alma_admin_token');if(t)h['x-admin-token']=t;}catch{}if(json)h['Content-Type']='application/json';return h;}
async function request(url,options={}){const r=await fetch(url,{credentials:'same-origin',...options});const data=await r.json().catch(()=>({}));if(!r.ok)throw Error(data.error||'Request failed. Sign in to the client admin first.');return data;}
async function load(){try{const data=await request('/api/admin/crm/contacts?q='+encodeURIComponent($('query').value),{headers:headers(false)}),list=$('results');list.replaceChildren();for(const c of data.contacts){const li=document.createElement('li'),strong=document.createElement('strong'),id=document.createElement('small');strong.textContent=c.name;id.textContent=' · ID '+c.id;li.append(strong,document.createTextNode(' · '+[c.email,c.phone].filter(Boolean).join(' · ')),id);list.append(li);}$('count').textContent=data.total+' customer(s)'+(data.total>data.contacts.length?' · refine your search to see more':'');status.textContent='';status.className='';}catch(e){status.textContent=e.message;status.className='error';}}
$('search').onclick=load;$('query').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();load();}});$('add').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);try{const r=await request('/api/admin/crm/contacts',{method:'POST',headers:headers(true),body:JSON.stringify({name:f.get('name'),email:f.get('email'),phone:f.get('phone')})});e.target.reset();await load();status.textContent=r.created?'Customer added.':'Existing customer found.';}catch(e){status.textContent=e.message;status.className='error';}};
load();})();</script></body></html>`;
