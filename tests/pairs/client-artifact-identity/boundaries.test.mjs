import test from 'node:test';
import assert from 'node:assert/strict';
import {clientArtifactIdentity} from '../../../lib/client-artifact-identity.ts';
import {build} from '../../helpers/standalone-crm.mjs';

test('different archive bytes under the same client manifest cannot overwrite the earlier archive',()=>{
 const generated=build('node',['crm']),other=Uint8Array.from(generated.bytes);
 other[other.length-1]^=1;
 const a=clientArtifactIdentity('workspace-a','business-a',generated.manifestHash,generated.bytes);
 const b=clientArtifactIdentity('workspace-a','business-a',generated.manifestHash,other);
 assert.notEqual(a.artifactSha256,b.artifactSha256);assert.notEqual(a.artifactKey,b.artifactKey);
 assert.notEqual(a.artifactKey,clientArtifactIdentity('workspace-b','business-a',generated.manifestHash,generated.bytes).artifactKey);
 assert.notEqual(a.artifactKey,clientArtifactIdentity('workspace-a','business-b',generated.manifestHash,generated.bytes).artifactKey);
 assert.throws(()=>clientArtifactIdentity('workspace-a','business-a','not-a-sha256',generated.bytes),/Invalid client manifest hash/);
});
