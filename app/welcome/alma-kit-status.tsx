import {almaCapability,almaPresenceLabels,type AlmaPresence} from '@/lib/alma-kit-capabilities';
export function AlmaStatusBadge({id}:{id:string}){
 const c=almaCapability(id);
 return <span className={'ak-badge ak-'+c.presence}>{almaPresenceLabels[c.presence]}</span>;
}
export function AlmaCoverage({id,compact=false}:{id:string;compact?:boolean}){
 const c=almaCapability(id),label=(status:string)=>status==='source-present'?'Source available':status==='limited'?'Limited foundation':status==='adapter-required'?'Adapter required':'Separate scope';
 if(compact)return <p className="ak-compact"><AlmaStatusBadge id={id}/><span>{c.presence==='in-kit'?'Setup and acceptance required':c.presence==='service'?'Agreed delivery scope':c.presence==='partial'?'Includes further implementation':c.presence==='outside-scope'?'Separate from this restaurant review':'New implementation required'}</span></p>;
 return <div className="ak-coverage"><AlmaStatusBadge id={id}/><h3>Alma Chaab reference coverage</h3><p>{c.note}</p>{c.moduleIds.length>0&&<div className="ak-runtime-grid"><div><small>NODE.JS FOUNDATION</small><strong>{label(c.node)}</strong></div><div><small>PHP FOUNDATION</small><strong>{label(c.php)}</strong></div></div>}{c.remaining.length>0&&<><h4>Still needs work or acceptance</h4><ul>{c.remaining.map(s=><li key={s}>{s}</li>)}</ul></>}<p className="ak-boundary">This describes the restaurant kit’s source. It does not confirm installation, enabled settings or a live client deployment.</p></div>;
}
