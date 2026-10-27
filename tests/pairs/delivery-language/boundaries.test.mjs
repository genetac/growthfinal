import test from 'node:test';import assert from 'node:assert/strict';import {render} from './fixture.mjs';
test('Lithuanian overview identifies the still untranslated parts and keeps exploration collapsed',()=>{
 const html=render('lt');assert.match(html,/kitos sistemos dalys dar verčiamos/);assert.match(html,/<details class="dg-exploration">/);assert.doesNotMatch(html,/<iframe/);
});
test('language changes do not claim a signed contract or change package selection',()=>{
 const html=render('lt',true);assert.match(html,/Pašalinti „Broader kit“/);assert.doesNotMatch(html,/sutartis pasirašyta|mokėjimas atliktas/i);
});
