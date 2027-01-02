import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { partyName } from './partyName.js';

describe('partyName', () => {
  it('names each party the data uses, and passes anything else through', () => {
    assert.deepEqual(['D', 'R', 'I', 'L'].map(partyName), ['Democrat', 'Republican', 'Independent', 'Libertarian']);
    assert.equal(partyName('X'), 'X');
  });
});
