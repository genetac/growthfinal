'use client';
import type {ReactNode} from 'react';
import {WorkspaceFrame} from './ui/workspace-frame';
import {ModuleSystemWorkspace} from './module-system-workspace';
export function UserWorkspace({view='modules',moduleId='website',children,clientScanToken,clientInvitationUnavailable=false}:{clientInvitationUnavailable?:boolean;clientScanToken?:string;view?:'modules'|'plan';moduleId?:string;children?:ReactNode}){
  return <WorkspaceFrame publicOfferToken={clientScanToken} active={view} audience="user">{view==='plan'?<div className="ws-user-plan">{children}</div>:<>{clientInvitationUnavailable&&<section className="ms-workspace" role="status"><strong>This client invitation is unavailable or expired.</strong><p>Request a fresh invitation for live link scanning. You can still explore modules and review a source ZIP.</p></section>}<ModuleSystemWorkspace audience="user" clientScanToken={clientScanToken} initialActive={moduleId}/></>}</WorkspaceFrame>;
}
