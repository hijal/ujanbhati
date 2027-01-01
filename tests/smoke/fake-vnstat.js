#!/usr/bin/env node
import {existsSync} from 'node:fs';

if (existsSync(process.env.VNSTAT_STOPPED_FILE)) {
    console.log('Error: Failed to open database "/var/lib/vnstat/vnstat.db" in read-only mode');
    process.exit(1);
}

if (process.argv.includes('untracked0')) {
    console.log('Error: No interface matching "untracked0" found in database.');
    process.exit(1);
}

const now = new Date();
const day = [];
for (let ago = 39; ago >= 0; ago--) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ago);
    day.push({
        date: {year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate()},
        rx: 1e9,
        tx: 2e8,
    });
}

console.log(JSON.stringify({interfaces: [{updated: {timestamp: now / 1000}, traffic: {day}}]}));
