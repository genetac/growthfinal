import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {render} from './helpers.mjs';

test('view-only projects do not offer recording and truncated history is visible',()=>{
 const html=render({id:'crm',project:{target:{businessId:''},events:[],permissions:{work:false},historyLimited:true,revision:0},mutate:async()=>true});
 assert.doesNotMatch(html,/Record this layer result/);assert.match(html,/Project history is truncated/);
});
test('the build workspace supplies its project and mutation function to the review',()=>{
 const source=readFileSync('app/admin/project-workspace.tsx','utf8');assert.match(source,/<ModuleImplementationLibrary initialId=\{buildModule\}[\s\S]*?busy=\{busy\} project=\{p\} mutate=\{mutate\}\/>/);
});
