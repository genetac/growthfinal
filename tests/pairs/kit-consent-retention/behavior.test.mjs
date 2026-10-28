import test from 'node:test';
import assert from 'node:assert/strict';
import { assertAll } from '../../helpers/vendor-engine.mjs';

test('enrolling records consent; withdrawing is honoured at send time; the sweep closes and unlinks after 24 months and the books still balance', () => {
  assertAll(assert, 'enrolment needs the adult|withdrawing push|retention sweep|erasure: value is written off|erasing a contact|consent: the latest record|reminder at 18 months', 6);
});

test('segments follow the blueprint thresholds and win-back reaches only consenting, slipping contacts', () => {
  assertAll(assert, 'segments follow the thresholds|win-back reaches only', 2);
});
