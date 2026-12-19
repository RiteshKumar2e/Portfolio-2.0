// Run with: npm test
import assert from 'node:assert/strict';
import test from 'node:test';

import { MAX_REPLAY_CHARS, replayHistory } from './history.js';

const u = (content) => ({ role: 'user', content });
const a = (content, extra = {}) => ({ role: 'assistant', content, ...extra });

test('failed, pending and empty turns are never replayed', () => {
    const out = replayHistory([u('hi'), a('', { pending: true }), u('again'), a('error text', { failed: true }), u('  ')]);
    assert.deepEqual(out, [u('hi'), u('again')]);
});

test('newest turns are kept within the character budget, starting with a question', () => {
    const big = 'x'.repeat(5000);
    const out = replayHistory([u('first'), a(big), u('second'), a(big), u('third'), a(big), u('fourth'), a('short')]);
    assert.equal(out[0].role, 'user');
    assert.equal(out.at(-1).content, 'short');
    assert.ok(out.reduce((n, m) => n + m.content.length, 0) <= MAX_REPLAY_CHARS);
    assert.ok(!out.some((m) => m.content === 'first'));
});
