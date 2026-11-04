// Edges of the suggestions: none without a choice, a selected partner is no longer suggested, at most six are shown,
// and a locked or full scope cannot add more.
import test from 'node:test';
import assert from 'node:assert/strict';
import {render,suggestionsOf} from './helpers.mjs';
import {solutions} from '../../../lib/solution-catalog.ts';

test('suggestions disappear once chosen, are capped at six and are disabled when the scope is locked or full',()=>{
 assert.deepEqual(suggestionsOf(render({ids:[]})),[],'nothing chosen, nothing suggested');
 assert.deepEqual(suggestionsOf(render({ids:['check-in','memberships']})),suggestionsOf(render({ids:['memberships']})),'memberships is chosen, so check-in adds no suggestion of it');
 const many=solutions.filter(s=>s.recommends.length).map(s=>s.id);
 const shown=suggestionsOf(render({ids:many}));assert.ok(shown.length<=6,'at most six suggestions');
 const locked=render({ids:['check-in'],disabled:true}).match(/<div class="cp-solution-suggestions"[\s\S]*?<\/div>/)[0];
 assert.ok([...locked.matchAll(/<button[^>]*>/g)].every(b=>/disabled=""/.test(b[0])),'a locked scope offers no add button');
 const full=solutions.filter(s=>!s.recommends.includes('memberships')&&s.id!=='memberships').slice(0,23).map(s=>s.id).concat('check-in');
 const block=render({ids:full}).match(/<div class="cp-solution-suggestions"[\s\S]*?<\/div>/);
 if(block)assert.ok([...block[0].matchAll(/<button[^>]*>/g)].every(b=>/disabled=""/.test(b[0])),'a full scope (24 areas) cannot add more');
});
