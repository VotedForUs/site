import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { keyDirection, swipeDirection, SWIPE_MIN_PX } from './cardStep.js';

describe('swipeDirection', () => {
  it('reads a swipe left as next and right as previous', () => {
    assert.equal(swipeDirection(-80, 5), 'next');
    assert.equal(swipeDirection(80, -5), 'prev');
  });

  it('ignores short moves and mostly-vertical scrolls', () => {
    assert.equal(swipeDirection(-(SWIPE_MIN_PX - 1), 0), null);
    assert.equal(swipeDirection(-80, 70), null);
  });
});

describe('keyDirection', () => {
  it('maps the arrow keys and nothing else', () => {
    assert.equal(keyDirection('ArrowLeft'), 'prev');
    assert.equal(keyDirection('ArrowRight'), 'next');
    assert.equal(keyDirection('Enter'), null);
  });
});
