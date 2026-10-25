import {resolveWorkspaceIntegrationValues} from './integration-settings';
import {readBoundedText} from './request-boundary';

// Fixed endpoint, GET only, no contact synchronization or campaign side effects.
export async function verifySenderConnection(workspaceId:string,transport:typeof fetch=fetch){
 const token=(await resolveWorkspaceIntegrationValues(workspaceId)).SENDER_API_TOKEN;
 if(!token)throw Error('Save a Sender API token in this workspace before testing.');
 let response:Response;
 try{response=await transport('https://api.sender.net/v2/groups?page=1&limit=1',{method:'GET',headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(10000)});}catch{throw Error('Sender could not be reached. Check the connection and retry.');}
 if(!response.ok){await response.body?.cancel().catch(()=>{});throw Error(response.status===401||response.status===403?'Sender rejected the token or its permissions.':response.status===429?'Sender is rate limiting requests. Retry later.':'Sender verification failed. No campaign was sent.');}
 try{
  const body=JSON.parse(await readBoundedText(response,32000));if(!Array.isArray(body.data))throw Error('Invalid response');
 }catch{throw Error('Sender returned an unexpected or oversized response. No account data was imported.');}
 return {status:'connected',message:'Sender accepted a read-only groups request. No contacts were imported and no email or SMS was sent. Campaign automation still needs setup and acceptance tests.',verifiedAt:new Date().toISOString(),scope:'groups-read-only'};
}
