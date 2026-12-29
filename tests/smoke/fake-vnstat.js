#!/usr/bin/env node
// Prints 40 days of fake data, or fails the way the mode file says.
import {readFileSync} from 'node:fs';

const mode = readFileSync(process.env.UJANBHATI_TEST_MODE_FILE, 'utf8').trim();
const iface = process.argv[process.argv.indexOf('-i') + 1];

if (mode !== 'ok') {
    console.log(mode === 'not-running'
        ? 'Error: Failed to open database "/var/lib/vnstat/vnstat.db" in read-only mode'
        : 'this is not JSON');
    process.exit(mode === 'not-running' ? 1 : 0);
}

const now = new Date();
const day = [];
for (let ago = 39; ago >= 0; ago--) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ago);
    day.push({
        date: {year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate()},
        rx: (ago * 3 % 7 + 1) * 1e9,
        tx: (ago * 2 % 5 + 1) * 2e8,
    });
}
const seconds = Math.floor(now / 1000);
console.log(JSON.stringify({
    jsonversion: '2',
    interfaces: [{
        name: iface,
        created: {timestamp: seconds - 90 * 86400},
        updated: {timestamp: seconds - 60},
        traffic: {day},
    }],
}));
