import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';

import {UsageError, describeUpdate, errorFromOutput, parseVnstat, summarize} from '../../extension/lib/usage.js';

const SUNDAY = 0;
const SATURDAY = 6;
const TUESDAY_29_DEC = new Date(2026, 11, 29, 12);

function readFixture(name) {
    return readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8');
}

function day(year, month, date, rx) {
    return {date: new Date(year, month - 1, date), rx, tx: 0};
}

test('month total matches vnStat', () => {
    const usage = parseVnstat(readFixture('vnstat-days.json'));
    const months = JSON.parse(readFixture('vnstat-months.json')).interfaces[0].traffic.month;
    const {rx, tx} = months.find(({date}) => date.month === 12);
    assert.deepEqual(summarize(usage, TUESDAY_29_DEC, SATURDAY).month, {rx, tx});
});

test('shows zero for a new vnStat database', () => {
    const usage = parseVnstat(readFixture('vnstat-fresh.json'));
    assert.deepEqual(summarize(usage, usage.updated, SATURDAY).month, {rx: 0, tx: 0});
});

test('explains known vnStat errors', () => {
    assert.match(errorFromOutput(readFixture('error-no-database.txt')).message, /not running/);
    assert.match(errorFromOutput(readFixture('error-no-directory.txt')).message, /not running/);
    assert.match(errorFromOutput(readFixture('error-unknown-interface.txt'), 'nope0').message, /vnstat --add -i nope0/);
    assert.match(errorFromOutput('Error: Failed to open database: Permission denied').message, /permission denied/);
    assert.ok(!(errorFromOutput('something else') instanceof UsageError));
    assert.throws(() => parseVnstat('{"interfaces":[]}', 'usb0'), /vnstat --add -i usb0/);
});

test('starts the week on the chosen day', () => {
    const days = [day(2026, 12, 25, 1000), day(2026, 12, 26, 100), day(2026, 12, 27, 10), day(2026, 12, 29, 1)];
    const usage = {days, updated: TUESDAY_29_DEC};
    assert.equal(summarize(usage, TUESDAY_29_DEC, SATURDAY).week.rx, 111);
    assert.equal(summarize(usage, TUESDAY_29_DEC, SUNDAY).week.rx, 11);
});

test('keeps the week going across new year', () => {
    const now = new Date(2027, 0, 1);
    const {today, week, month} = summarize({days: [day(2026, 12, 31, 10), day(2027, 1, 1, 1)], updated: now}, now, SATURDAY);
    assert.equal(today.rx, 1);
    assert.equal(week.rx, 11);
    assert.equal(month.rx, 1);
});

test('fills missing days with zero', () => {
    const {lastDays} = summarize({days: [day(2026, 12, 28, 5)], updated: TUESDAY_29_DEC}, TUESDAY_29_DEC, SATURDAY);
    assert.deepEqual(lastDays.map(({date}) => date.getDate()), [23, 24, 25, 26, 27, 28, 29]);
    assert.deepEqual(lastDays.map(({rx}) => rx), [0, 0, 0, 0, 0, 5, 0]);
});

test('notices when vnStat stops updating', () => {
    const updated = new Date(TUESDAY_29_DEC - 20 * 60 * 1000);
    assert.equal(summarize({days: [], updated}, TUESDAY_29_DEC, SATURDAY).stale, true);
    assert.equal(summarize({days: [], updated: TUESDAY_29_DEC}, TUESDAY_29_DEC, SATURDAY).stale, false);
});

test('describes the last update', () => {
    const fresh = {updated: TUESDAY_29_DEC, stale: false};
    const stale = {updated: TUESDAY_29_DEC, stale: true};
    const connected = {iface: 'usb0', online: true, present: true};
    assert.match(describeUpdate(fresh, connected), /^usb0, updated 12:00/);
    assert.match(describeUpdate(stale, connected), /systemctl enable --now vnstat/);
    assert.match(describeUpdate(fresh, {...connected, online: false}), /^No network connection\.\nusb0, updated .*29/);
});

test('does not blame vnStat when the interface was removed', () => {
    const stale = {updated: TUESDAY_29_DEC, stale: true};
    const removed = {iface: 'usb0', online: true, present: false};
    assert.match(describeUpdate(stale, removed), /^usb0 is not connected\.\nusb0, updated .*29/);
    assert.match(describeUpdate(stale, {...removed, online: false}), /^No network connection\./);
});
