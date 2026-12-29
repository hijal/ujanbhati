import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';

import {barHeights, parseVnstat, summarize} from '../../extension/lib/usage.js';

const SUNDAY = 0;
const SATURDAY = 6;

const fixture = name => readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8');
const at = (year, month, day, hour = 12) => new Date(year, month - 1, day, hour);

// usageOf({20261229: 5}) is 5 bytes down and 1 up on that day.
function usageOf(days, {created = at(2020, 1, 1), updated = at(2026, 12, 29)} = {}) {
    return {
        days: new Map(Object.entries(days).map(([key, rx]) => [Number(key), {rx, tx: 1}])),
        created,
        updated,
    };
}

const hasCode = code => error => error.name === 'UsageError' && error.code === code;

test('parses real vnStat output', () => {
    const usage = parseVnstat(fixture('vnstat-days.json'), 'enp5s0');
    assert.equal(usage.days.size, 40);
    assert.deepEqual(usage.days.get(20261229), {rx: 413_000_000, tx: 61_000_000});
    assert.ok(usage.updated instanceof Date);
});

test('month total from daily data equals the total vnStat reports itself', () => {
    const {traffic} = JSON.parse(fixture('vnstat-months.json')).interfaces[0];
    const december = traffic.month.find(({date}) => date.month === 12);
    const {month} = summarize(parseVnstat(fixture('vnstat-days.json'), 'enp5s0'), at(2026, 12, 29), SATURDAY);
    assert.deepEqual(month, {rx: december.rx, tx: december.tx});
});

test('a database created moments ago gives zeros, not an error', () => {
    const usage = parseVnstat(fixture('vnstat-fresh.json'), 'enp5s0');
    const summary = summarize(usage, usage.updated, SATURDAY);
    assert.deepEqual(summary.month, {rx: 0, tx: 0});
    assert.equal(summary.stale, false);
});

test('tells the different vnStat failures apart', () => {
    assert.throws(() => parseVnstat(fixture('error-no-database.txt'), 'enp5s0'), hasCode('not-running'));
    assert.throws(() => parseVnstat(fixture('error-no-directory.txt'), 'enp5s0'), hasCode('not-running'));
    assert.throws(() => parseVnstat(fixture('error-unknown-interface.txt'), 'nope0'), hasCode('no-data'));
    assert.throws(() => parseVnstat(fixture('vnstat-days.json'), 'wlan0'), hasCode('no-data'));
});

test('rejects malformed output', () => {
    const withDay = day => JSON.stringify({
        jsonversion: '2',
        interfaces: [{name: 'eth0', traffic: {day: [day]}}],
    });
    const date = {year: 2026, month: 12, day: 29};
    const malformed = [
        '', '{', 'null', '[]', '{}',
        '{"jsonversion":"1","interfaces":[]}',
        '{"jsonversion":"2","interfaces":[{"name":"eth0"}]}',
        withDay({date, rx: 'many', tx: 1}),
        withDay({date, rx: -1, tx: 1}),
        withDay({rx: 1, tx: 1}),
    ];
    for (const text of malformed) {
        assert.throws(() => parseVnstat(text, 'eth0'), hasCode('failed'), text);
    }
});

test('the week begins on the chosen day', () => {
    // 29 December 2026 is a Tuesday.
    const usage = usageOf({20261225: 1000, 20261226: 100, 20261227: 10, 20261229: 1});
    assert.equal(summarize(usage, at(2026, 12, 29), SATURDAY).week.rx, 111);
    assert.equal(summarize(usage, at(2026, 12, 29), SUNDAY).week.rx, 11);
    assert.equal(summarize(usage, at(2026, 12, 29), 2).week.rx, 1);
});

test('the week is a single day on its first day and seven on its last', () => {
    const usage = usageOf({20261225: 1000, 20261226: 100, 20270101: 1});
    assert.equal(summarize(usage, at(2026, 12, 26), SATURDAY).week.rx, 100);
    assert.equal(summarize(usage, at(2027, 1, 1), SATURDAY).week.rx, 101);
});

test('the week continues across new year while month and day start again', () => {
    const summary = summarize(usageOf({20261230: 100, 20261231: 10, 20270101: 1}), at(2027, 1, 1, 0), SATURDAY);
    assert.equal(summary.today.rx, 1);
    assert.equal(summary.month.rx, 1);
    assert.equal(summary.week.rx, 111);
});

test('handles the end of February in leap and common years', () => {
    assert.equal(summarize(usageOf({20280229: 10, 20280301: 1}), at(2028, 3, 1), 1).week.rx, 11);
    assert.equal(summarize(usageOf({20270228: 10, 20270301: 1}), at(2027, 3, 1), 0).week.rx, 11);
});

test('lists the last seven days oldest first, with zeros for missing days', () => {
    const {lastDays} = summarize(usageOf({20261228: 5, 20270102: 7}), at(2027, 1, 2), SATURDAY);
    assert.deepEqual(lastDays.map(({date}) => date.getDate()), [27, 28, 29, 30, 31, 1, 2]);
    assert.deepEqual(lastDays.map(({rx}) => rx), [0, 5, 0, 0, 0, 0, 7]);
});

test('ignores days after today', () => {
    assert.equal(summarize(usageOf({20261230: 5}), at(2026, 12, 29), SATURDAY).month.rx, 0);
});

test('says so when counting began partway through a period', () => {
    const created = at(2026, 12, 20);
    assert.equal(summarize(usageOf({}, {created}), at(2026, 12, 29), SATURDAY).partialSince, created);
    assert.equal(summarize(usageOf({}, {created}), at(2027, 1, 9), SATURDAY).partialSince, null);
});

test('flags data that vnStat stopped updating', () => {
    const now = at(2026, 12, 29);
    const minutesAgo = minutes => new Date(now - minutes * 60_000);
    assert.equal(summarize(usageOf({}, {updated: minutesAgo(5)}), now, SATURDAY).stale, false);
    assert.equal(summarize(usageOf({}, {updated: minutesAgo(16)}), now, SATURDAY).stale, true);
    assert.equal(summarize(usageOf({}, {updated: null}), now, SATURDAY).stale, true);
});

test('scales bars to the busiest day and keeps small amounts visible', () => {
    const bars = barHeights([{rx: 75, tx: 25}, {rx: 50, tx: 0}, {rx: 0.01, tx: 0}, {rx: 0, tx: 0}], 100);
    assert.deepEqual(bars, [{rx: 75, tx: 25}, {rx: 50, tx: 0}, {rx: 1, tx: 0}, {rx: 0, tx: 0}]);
});

test('draws no bars when there was no traffic', () => {
    assert.deepEqual(barHeights([{rx: 0, tx: 0}], 100), [{rx: 0, tx: 0}]);
});
