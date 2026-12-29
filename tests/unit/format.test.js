import assert from 'node:assert/strict';
import {test} from 'node:test';

import {formatBytes, formatSpeed} from '../../extension/lib/format.js';

test('formats byte amounts in decimal units', () => {
    const cases = [
        [0, '0 B'],
        [999, '999 B'],
        [1000, '1.0 KB'],
        [1_550_000, '1.6 MB'],
        [3_200_000_000, '3.2 GB'],
        [123_400_000_000, '123 GB'],
        [2.5e12, '2.5 TB'],
    ];
    for (const [bytes, expected] of cases) {
        assert.equal(formatBytes(bytes), expected);
    }
});

test('moves to the next unit instead of showing 1000', () => {
    assert.equal(formatBytes(999_499), '999 KB');
    assert.equal(formatBytes(999_500), '1.0 MB');
    assert.equal(formatBytes(999_999_999), '1.0 GB');
});

test('drops the decimal once the number has three digits', () => {
    assert.equal(formatBytes(99_900), '99.9 KB');
    assert.equal(formatBytes(99_960), '100 KB');
});

test('never shows a negative amount', () => {
    assert.equal(formatBytes(-5), '0 B');
});

test('shows speeds in KB/s or larger', () => {
    assert.equal(formatSpeed(0), '0.0 KB/s');
    assert.equal(formatSpeed(310), '0.3 KB/s');
    assert.equal(formatSpeed(310_000), '310 KB/s');
    assert.equal(formatSpeed(2_400_000), '2.4 MB/s');
});
