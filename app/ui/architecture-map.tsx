'use client';
import {useState} from 'react';
import {moduleContract} from '@/lib/module-contract';
import type {projectArchitecture} from '@/lib/project-architecture';
import {atlasConnectModel} from '@/lib/atlas-workspace';
import {AtlasMap,type AtlasMark} from '../atlas/atlas-map';
import {AtlasKit} from '../atlas/atlas-kit';
type Model=ReturnType<typeof projectArchitecture>;

/**
 * Project and customer scope map on the shared Atlas: the same map, labels,
 * relationships and full kit as the module workspace, limited to the areas of
 * this project or request.
 */
export function ArchitectureMap({model,businessName,onReview,onRemove,audience='project',initialActive=''}:{model:Model;businessName:string;onReview?:(id:string)=>void;onRemove?:(id:string)=>void;audience?:'project'|'customer';initialActive?:string}){
 const [active,setActive]=useState(initialActive||model.nodes[0]?.id||'');
 const node=model.nodes.find(row=>row.id===active)||model.nodes[0];
 const keys=model.nodes.map(row=>row.id),chosen=model.nodes.filter(row=>!row.foundation).map(row=>row.id);
 const atlasAudience=audience==='customer'?'user':'admin';
 const marks=Object.fromEntries(model.nodes.map(row=>[row.id,{label:row.foundation?'Kit foundation':row.proposed?'Proposed addition':'Requested scope',tone:row.foundation?'foundation':row.proposed?'proposed':'requested'} satisfies AtlasMark]));
 const connect=node?atlasConnectModel({focus:node.id,explicit:chosen,audience:atlasAudience}):null;
 const related=connect?[...connect.needs,...connect.partners,...connect.usedBy.map(row=>({...row,label:'Uses this · '+row.label.toLowerCase()}))].filter(row=>keys.includes(row.key)):[];
 return <div className="am-map"><AtlasMap onlyKeys={keys} explicit={chosen} marks={marks} active={node?.id||''} onActive={setActive} businessName={businessName} audience={atlasAudience}/>
 {node&&connect&&<article className="am-detail"><div><small>{node.foundation?'KIT FOUNDATION':node.proposed?'PROPOSED ADDITION':audience==='customer'?'YOUR SELECTION':'REQUESTED SCOPE'} · {connect.focus.statusLabel.toUpperCase()}</small><h3>{node.title}</h3><p>{moduleContract(node.id).unit}</p><p>{connect.focus.delivery}. Selected for review. Configuration, installation and client acceptance require recorded checks.</p></div><div className="am-detail-actions">{onReview&&<button className="cui-secondary" type="button" onClick={()=>onReview(node.id)}>Review module</button>}<a className="cui-secondary" href={'/app?module='+encodeURIComponent(node.id)}>See module example</a>{onRemove&&node.proposed&&<button className="cui-secondary" type="button" onClick={()=>{onRemove(node.id);setActive('');}}>Remove proposed area</button>}</div>
 {related.length>0&&<details open><summary>{related.length} {related.length===1?'relationship':'relationships'} in this map</summary><ul>{related.map((link,index)=><li key={index}><button type="button" onClick={()=>setActive(link.key)}>{link.title}</button> · {link.label}{link.when?' — '+link.when:''}</li>)}</ul></details>}
 {(connect.builtOn.length>0||connect.connections.length>0)&&<details><summary>Built from {connect.builtOn.length} {connect.builtOn.length===1?'block':'blocks'} · {connect.connections.length} {connect.connections.length===1?'connection':'connections'} to configure</summary><ul>{connect.builtOn.map(row=><li key={row.id}><strong>{row.title}</strong>{row.partial?' (covers part)':''} — {row.summary}</li>)}{connect.connections.map(row=><li key={row.key}>{row.title} · not verified until tested</li>)}</ul></details>}
 </article>}
 {chosen.length>0&&<details className="am-kit"><summary>Full kit for this {audience==='customer'?'selection':'project map'}</summary><AtlasKit explicit={chosen} audience={atlasAudience} onInspect={id=>{if(keys.includes(id))setActive(id);}}/></details>}</div>;
}
