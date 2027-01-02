import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { latestSummary, sanitizeSummaryHtml } from './crsSummary.js';

describe('sanitizeSummaryHtml', () => {
  it('keeps paragraphs, lists and emphasis', () => {
    const html = '<p><strong>Laken Riley Act</strong></p><p>Requires <em>aliens</em> to</p><ul><li>one</li></ul>';
    assert.equal(sanitizeSummaryHtml(html), html);
  });

  it('drops attributes, unknown tags and scripts, keeping their text', () => {
    assert.equal(
      sanitizeSummaryHtml('<p class="x" onclick="evil()">A <a href="javascript:x">link</a><script>alert(1)</script></p>'),
      '<p>A link</p>',
    );
  });

  it('escapes stray markup and wraps plain text', () => {
    assert.equal(sanitizeSummaryHtml('Fish & game < 5'), '<p>Fish &amp; game &lt; 5</p>');
    assert.equal(sanitizeSummaryHtml('Alaska&rsquo;s'), '<p>Alaska&rsquo;s</p>');
  });
});

describe('latestSummary', () => {
  it('takes the last, newest version', () => {
    const a = { actionDate: '2025-01-01', actionDesc: 'Introduced in Senate', text: 'a', updateDate: 'x', versionCode: '00' };
    const b = { ...a, text: 'b', versionCode: '49' };
    assert.equal(latestSummary({ crsSummaries: [a, b] })?.text, 'b');
    assert.equal(latestSummary({ crsSummaries: [] }), undefined);
  });
});
