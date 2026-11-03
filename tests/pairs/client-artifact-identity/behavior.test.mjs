import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {clientArtifactIdentity} from '../../../lib/client-artifact-identity.ts';
import {build} from '../../helpers/standalone-crm.mjs';

test('the storage key and receipt hash identify the actual generated archive',()=>{
 const generated=build('node',['crm']);
 const a=clientArtifactIdentity('workspace-a','business-a',generated.manifestHash,generated.bytes);
 assert.equal(a.artifactSha256,createHash('sha256').update(generated.bytes).digest('hex'));
 assert.equal(a.artifactKey,`client-projects/workspace-a/business-a/${generated.manifestHash}-${a.artifactSha256}.zip`);
 assert.deepEqual(clientArtifactIdentity('workspace-a','business-a',generated.manifestHash,generated.bytes),a);
});
