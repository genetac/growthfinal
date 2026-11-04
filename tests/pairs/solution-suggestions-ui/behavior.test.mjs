// The dossier's solution library shows the resolver's optional partners as suggestions (audit P1-7): listed for the
// chosen areas, each offered as its own button, and never counted as chosen or as a required dependency.
import test from 'node:test';
import assert from 'node:assert/strict';
import {render,suggestionsOf} from './helpers.mjs';
import {solutions} from '../../../lib/solution-catalog.ts';

const title=id=>solutions.find(s=>s.id===id).title;
test('chosen areas list their optional partners as separate add buttons, not as dependencies',()=>{
 const html=render({ids:['check-in','classes']});
 assert.deepEqual(suggestionsOf(html),[title('memberships'),title('appointments')]);
 assert.match(html,/Works well with<\/strong> · optional, not added to scope/);
 assert.match(html,/2 chosen \+/,'suggestions are not counted as chosen');
 assert.doesNotMatch(html,/required dependency/,'neither area pulls in a partner as a dependency');
 assert.match(render({ids:['whatsapp']}),/required dependency/,'a real prerequisite is still shown as one');
});
