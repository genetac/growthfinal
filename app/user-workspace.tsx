'use client';
import type {ReactNode} from 'react';
import {WorkspaceFrame} from './ui/workspace-frame';
import {ModuleSystemWorkspace} from './module-system-workspace';
export function UserWorkspace({view='modules',moduleId='website',children}:{view?:'modules'|'plan';moduleId?:string;children?:ReactNode}){
  return <WorkspaceFrame active={view} audience="user">{view==='plan'?<div className="ws-user-plan">{children}</div>:<ModuleSystemWorkspace audience="user" initialActive={moduleId}/>}</WorkspaceFrame>;
}
