'use client';
import Link from 'next/link';
import type {ReactNode} from 'react';
import {WorkspaceIcon as Icon} from './workspace-icon';

export type WorkspaceView='projects'|'modules'|'crm'|'leads'|'scan'|'analysis'|'system'|'offers'|'requests'|'settings'|'ai'|'approvals'|'diagnostics'|'plan';
const titles:Record<WorkspaceView,string>={projects:'Projects & delivery',modules:'Module map',crm:'CRM & proposals',leads:'Business library',scan:'Business research',analysis:'Business dossier',system:'System checks',offers:'Offer settings',requests:'Project requests',settings:'Connections & settings',ai:'AI configuration',approvals:'Engine approvals',diagnostics:'Module diagnostics',plan:'My plan & delivery'};
export function WorkspaceFrame({active,children,businesses=[],selectedBusinessId='',pending=0,running=0,embedded=false,onNavigate,onOpenBusiness,audience='admin',publicOfferToken}:{active:WorkspaceView;publicOfferToken?:string;embedded?:boolean;children:ReactNode;businesses?:Array<{id:string;name:string}>;selectedBusinessId?:string;pending?:number;running?:number;onNavigate?:(view:WorkspaceView)=>void;onOpenBusiness?:(id:string)=>void;audience?:'user'|'admin'}){
  if(embedded)return <div className="gw-embedded-panel">{children}</div>;
  const root=audience==='admin'?'/admin':'/app';
  const userRoot=publicOfferToken?'/app?'+new URLSearchParams({offer:publicOfferToken}):'/app';
  const home=audience==='user'?userRoot:root;
  const main:WorkspaceView[]=audience==='admin'?['modules','projects','leads','scan','crm']:['modules','plan'];
  const icon:Partial<Record<WorkspaceView,string>>={modules:'integrations',projects:'grid',leads:'identity',scan:'search',crm:'plan',plan:'plan',approvals:'check'};
  const item=(view:WorkspaceView)=>{const content=<><Icon name={icon[view]||'settings'}/><span className="gw-sidebar-label">{titles[view]}</span>{view==='scan'&&pending>0&&<span className="gw-nav-badge">{pending}</span>}</>;return onNavigate?<button key={view} className={active===view?'active':''} onClick={()=>onNavigate(view)} aria-current={active===view?'page':undefined}>{content}</button>:<Link key={view} href={root+'?'+new URLSearchParams({view,...(publicOfferToken?{offer:publicOfferToken}:{})})} className={active===view?'active':''} aria-current={active===view?'page':undefined}>{content}</Link>;};
  return <main className={'cui-shell connected-shell '+audience+'-workspace'}><aside className="gw-sidebar" aria-label={audience==='admin'?'Admin navigation':'User navigation'}>
    <Link href={home} className="gw-brand"><span>G</span><div className="gw-sidebar-label"><strong>Growthfinal</strong><small>CONNECTED BUSINESS</small></div></Link>
    <div className="ws-area-switch" aria-label="Workspace area"><Link href={userRoot} aria-current={audience==='user'?'page':undefined}>User</Link><Link href="/admin" aria-current={audience==='admin'?'page':undefined}>Admin</Link></div>
    <p className="gw-nav-title">{audience==='admin'?'MANAGE THE SYSTEM':'YOUR BUSINESS'}</p><nav aria-label="Primary navigation">{main.map(item)}</nav>
    {audience==='admin'&&businesses.length>0&&<div className="gw-saved-businesses"><p className="gw-nav-title">RECENT BUSINESSES</p>{businesses.slice(0,3).map(business=>onOpenBusiness?<button key={business.id} className={active==='analysis'&&selectedBusinessId===business.id?'active':''} onClick={()=>onOpenBusiness(business.id)}><span>{business.name.slice(0,1)}</span><strong>{business.name}</strong></button>:<Link key={business.id} href={'/admin?view=analysis&businessId='+encodeURIComponent(business.id)}>{business.name}</Link>)}</div>}
    <div className="gw-sidebar-bottom">{audience==='admin'&&<details className="ws-tools" open={['system','offers','settings','ai','approvals','diagnostics'].includes(active)}><summary>Configuration & tools</summary><nav aria-label="Configuration navigation">{(['settings','system','ai','approvals','offers','diagnostics'] as WorkspaceView[]).map(item)}</nav></details>}<div className="gw-sidebar-note"><i/>{audience==='admin'?'Administration & delivery':'Explore, understand, review'}</div></div>
  </aside><div className="gw-main"><header className="gw-topbar"><div className="gw-breadcrumbs"><span>{audience==='admin'?'Admin':'User'}</span><Icon name="chevron" size={12}/><strong>{titles[active]}</strong></div><div className="gw-topbar-actions">{running>0&&<span className="gw-job-status"><i/>{running} research running</span>}<Link href={audience==='admin'?'/app':'/admin'}>{audience==='admin'?'Open User view':'Open Admin'} ↗</Link></div></header>{children}</div></main>;
}
