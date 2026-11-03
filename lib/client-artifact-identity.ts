import {createHash} from 'node:crypto';

/** Address each generated archive by both its client manifest and its actual bytes. */
export function clientArtifactIdentity(workspaceId:string,businessId:string,manifestHash:string,bytes:Uint8Array){
 if(!/^[a-f0-9]{64}$/.test(manifestHash))throw Error('Invalid client manifest hash.');
 const artifactSha256=createHash('sha256').update(bytes).digest('hex');
 return {artifactSha256,artifactKey:`client-projects/${workspaceId}/${businessId}/${manifestHash}-${artifactSha256}.zip`};
}
