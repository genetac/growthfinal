// Edges of the matrix: an unsupported runtime or vertical is blocked visibly (a named blocker, not a silent drop),
// unknown or duplicate modules are refused, and the kit builder refuses a blocked selection.
import test from 'node:test';
import assert from 'node:assert/strict';
import {compileClientBackbone,backboneModules} from '../../../lib/client-backbone.ts';
import {build} from '../../helpers/standalone-crm.mjs';
import {profile} from './helpers.mjs';

test('a module without a PHP adapter or for another vertical is blocked with a named reason',()=>{
 const phpMissing=backboneModules.filter(m=>m.php.status==='adapter-required').map(m=>m.id);
 assert.ok(phpMissing.includes('social-login'),'social login has no PHP adapter yet');
 const r=compileClientBackbone(profile('php',['social-login']));
 assert.ok(r.blockers.some(b=>b.code==='runtime-adapter-required'&&b.moduleId==='social-login'),JSON.stringify(r.blockers));
 assert.notEqual(r.status,'ready');
 const node=compileClientBackbone(profile('node',['social-login']));
 assert.ok(!node.blockers.some(b=>b.moduleId==='social-login'),'the same module is not blocked on Node');
 const menu=compileClientBackbone(profile('node',['menu']));
 assert.ok(menu.blockers.some(b=>b.code==='vertical-adapter-required'&&b.moduleId==='menu'),'a restaurant module is blocked for a general business');
});

test('unknown and duplicate modules are refused, and a blocked selection does not build',()=>{
 assert.throws(()=>compileClientBackbone(profile('node',['not-a-module'])),/supported backend modules/);
 assert.throws(()=>compileClientBackbone(profile('node',['crm','crm'])),/unique/);
 assert.throws(()=>build('php',['social-login']));
});
