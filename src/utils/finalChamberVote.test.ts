import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { billHasFinalDisposition, finalChamberVoteFlags } from './finalChamberVote.js';

describe('billHasFinalDisposition', () => {
  it('is true for a bill that became law or went to the President', () => {
    assert.equal(billHasFinalDisposition({ actions: { actions: [{ type: 'Floor' }, { type: 'BecameLaw' }] } }), true);
    assert.equal(billHasFinalDisposition({ actions: { actions: [{ type: 'President' }] } }), true);
  });

  it('is false otherwise, including a bill with no actions', () => {
    assert.equal(billHasFinalDisposition({ actions: { actions: [{ type: 'Floor' }, {}] } }), false);
    assert.equal(billHasFinalDisposition({}), false);
  });
});

describe('finalChamberVoteFlags', () => {
  it('marks the last vote in each chamber', () => {
    assert.deepEqual(
      finalChamberVoteFlags(true, ['House', 'House', 'Senate', 'Senate', 'House']),
      [false, false, false, true, true],
    );
  });

  it('marks nothing when the bill has no final disposition', () => {
    assert.deepEqual(finalChamberVoteFlags(false, ['House', 'Senate']), [false, false]);
  });

  it('ignores votes with no known chamber', () => {
    assert.deepEqual(finalChamberVoteFlags(true, ['House', undefined, 'joint']), [true, false, false]);
  });
});
