import {stories} from '../fixtures/workflow-stories.mjs';
import {harness} from '../fixtures/workflow-harness.mjs';
const results=[];
for(const id of Object.keys(stories)){const h=harness(id);try{const r=h.run();results.push({module:id,state:r.state,revision:r.revision,evidenceCurrent:r.assurance.evidenceCurrent,providerVerified:false});}finally{h.w.close();}}
process.stdout.write(JSON.stringify({classification:'synthetic-in-memory-domain-examples',externalActions:false,results},null,2)+'\n');
