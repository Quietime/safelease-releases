import assert from 'node:assert/strict';
import test from 'node:test';
import { deductionSummary } from '../web/core.js';

test('comparisons use cents even when decimals cannot be represented exactly', () => {
  const items = [{ amount: 0.1 }, { amount: '0.20', inventory: 'abc', clause: '4' }];
  const summary = deductionSummary(items, 0.30);
  assert.equal(summary.kept, 0.30);
  assert.equal(summary.overDeposit, false);
  assert.equal(deductionSummary(items, 0.29).overDeposit, true);
  assert.equal(summary.open, 7);
  assert.equal(summary.recorded, 1);
  assert.equal(items[1].amount, '0.20');
});

test('invalid amounts cannot poison valid deductions or create a false warning', () => {
  const items = [Infinity, NaN, -2, 'invalid', '27.62'].map(amount => ({amount}));
  const summary = deductionSummary(items);
  assert.equal(summary.kept, 27.62);
  assert.equal(summary.overDeposit, false);
  assert.deepEqual(summary.items.map(item => item.amount), [0, 0, 0, 0, 27.62]);
  assert.equal(deductionSummary([]).kept, 0);
});
