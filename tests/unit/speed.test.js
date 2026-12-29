import assert from 'node:assert/strict';
import {test} from 'node:test';

import {speedBetween} from '../../extension/lib/speed.js';

const first = {iface: 'enp5s0', rx: 1000, tx: 500, timeUs: 0};

test('calculates bytes per second', () => {
    assert.deepEqual(speedBetween(first, {iface: 'enp5s0', rx: 5000, tx: 700, timeUs: 2e6}), {rx: 2000, tx: 100});
});

test('shows zero when a counter resets', () => {
    assert.deepEqual(speedBetween(first, {iface: 'enp5s0', rx: 50, tx: 600, timeUs: 1e6}), {rx: 0, tx: 100});
});

test('has no speed for the first sample or a new interface', () => {
    assert.equal(speedBetween(undefined, first), null);
    assert.equal(speedBetween(first, null), null);
    assert.equal(speedBetween(first, {iface: 'wlp3s0', rx: 9000, tx: 9000, timeUs: 1e6}), null);
    assert.equal(speedBetween(first, {iface: 'enp5s0', rx: 2000, tx: 600, timeUs: 0}), null);
});
