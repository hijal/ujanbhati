import assert from 'node:assert/strict';
import {test} from 'node:test';

import {formatBytes, formatSpeed} from '../../extension/lib/format.js';

test('formats bytes', () => {
    assert.equal(formatBytes(0), '0.0 KB');
    assert.equal(formatBytes(1_550_000), '1.6 MB');
    assert.equal(formatBytes(3_200_000_000), '3.2 GB');
    assert.equal(formatBytes(123_400_000_000), '123 GB');
});

test('never shows 1000 of a unit', () => {
    assert.equal(formatBytes(99_940), '99.9 KB');
    assert.equal(formatBytes(99_960), '100 KB');
    assert.equal(formatBytes(999_400), '999 KB');
    assert.equal(formatBytes(999_600), '1.0 MB');
});

test('formats speed', () => {
    assert.equal(formatSpeed(310_000), '310 KB/s');
});
