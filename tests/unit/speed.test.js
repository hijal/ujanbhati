import assert from 'node:assert/strict';
import {test} from 'node:test';

import {speedBetween} from '../../extension/lib/speed.js';

const sample = (seconds, rx, tx, iface = 'enp5s0') => ({iface, rx, tx, time: seconds * 1e6});

test('divides the difference by the time that actually passed', () => {
    assert.deepEqual(speedBetween(sample(10, 1000, 500), sample(12, 5000, 700)), {rx: 2000, tx: 100});
    assert.deepEqual(speedBetween(sample(0, 0, 0), sample(0.5, 100, 50)), {rx: 200, tx: 100});
});

test('has no speed without two comparable samples', () => {
    assert.equal(speedBetween(null, sample(1, 0, 0)), null);
    assert.equal(speedBetween(sample(1, 0, 0), null), null);
    assert.equal(speedBetween(sample(1, 0, 0, 'wlan0'), sample(2, 9, 9)), null);
    assert.equal(speedBetween(sample(1, 0, 0), sample(1, 9, 9)), null);
});

test('reports zero, not a spike, when a counter resets or wraps', () => {
    assert.deepEqual(speedBetween(sample(1, 2 ** 32 - 1, 100), sample(2, 50, 300)), {rx: 0, tx: 200});
});
