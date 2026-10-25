import '../helpers/alias-loader.mjs';
import test from 'node:test';import assert from 'node:assert/strict';
const {assertTenantScope}=await import('../../lib/content-intelligence/repositories.ts');
test('CSI01: repositories reject missing tenant and cross-business scope',()=>{assert.throws(()=>assertTenantScope({workspaceId:''},{workspaceId:''}));assert.throws(()=>assertTenantScope({workspaceId:'a'},{workspaceId:'b'}));assert.throws(()=>assertTenantScope({workspaceId:'a',businessId:'one'},{workspaceId:'a',businessId:'two'}));assert.doesNotThrow(()=>assertTenantScope({workspaceId:'a',businessId:'one'},{workspaceId:'a',businessId:'one'}));});
