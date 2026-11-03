import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from '../../helpers/standalone-crm.mjs';
test('a previously generated project cannot masquerade as a clean input kit',()=>{
 assert.throws(()=>build('node',['crm'],[],{'CLIENT-SOURCE-CHANGES.json':'{}'}),/not a supported source template/);
});
