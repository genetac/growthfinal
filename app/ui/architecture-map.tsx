'use client';
import {useState} from 'react';
import {moduleContract} from '@/lib/module-contract';
import type {projectArchitecture} from '@/lib/project-architecture';
import {ModuleNodeMap} from './module-node-map';
type Model=ReturnType<typeof projectArchitecture>;
export function ArchitectureMap({model,businessName,onReview,onRemove,audience='project',initialActive=''}:{model:Model;businessName:string;onReview?:(id:string)=>void;onRemove?:(id:string)=>void;audience?:'project'|'customer';initialActive?:string}){
 const [active,setActive]=useState(initialActive||model.nodes[0]?.id||'');
 const node=model.nodes.find(row=>row.id===active)||model.nodes[0],related=node?model.links.filter(link=>link.from===node.id||link.to===node.id):[];
 return <div className="am-map"><ModuleNodeMap onlyIds={model.nodes.map(row=>row.id)} selected={model.nodes.map(row=>row.id)} active={node?.id||''} onActive={setActive} businessName={businessName}/>
 {node&&<article className="am-detail"><div><small>{node.foundation?'KIT FOUNDATION':node.proposed?'PROPOSED ADDITION':audience==='customer'?'YOUR SELECTION':'REQUESTED SCOPE'}</small><h3>{node.title}</h3><p>{moduleContract(node.id).unit}</p><p>Selected for review. Configuration, installation and client acceptance require recorded checks.</p></div><div className="am-detail-actions">{onReview&&<button className="cui-secondary" type="button" onClick={()=>onReview(node.id)}>Review module</button>}<a className="cui-secondary" href={'/app?module='+encodeURIComponent(node.id)}>See module example</a>{onRemove&&node.proposed&&<button className="cui-secondary" type="button" onClick={()=>{onRemove(node.id);setActive('');}}>Remove proposed area</button>}</div>{related.length>0&&<details open><summary>{related.length} planned relationships</summary><ul>{related.map((link,index)=>{const other=model.nodes.find(row=>row.id===(link.from===node.id?link.to:link.from));return <li key={index}><button type="button" onClick={()=>setActive(other?.id||'')}>{other?.title||link.to}</button> · {link.kind} — {link.when}</li>;})}</ul></details>}</article>}</div>;
}
