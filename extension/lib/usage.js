const STALE_AFTER_MS = 15 * 60 * 1000;

export class UsageError extends Error {}

export function errorFromOutput(output) {
    if (/permission denied/i.test(output)) {
        return new UsageError('Could not read the vnStat database (permission denied).');
    }
    if (/open database/i.test(output)) {
        return new UsageError('vnStat is not running. Start it with:\nsudo systemctl enable --now vnstat');
    }
    if (/no interface matching/i.test(output)) {
        return new UsageError('vnStat has no data for this connection yet.\nCheck again in a few minutes.');
    }
    return new Error(output);
}

export function parseVnstat(text) {
    const entry = JSON.parse(text).interfaces?.[0];
    if (!entry) {
        throw new UsageError('vnStat has no data for this connection yet.\nCheck again in a few minutes.');
    }

    const {updated, traffic} = entry;
    return {
        updated: new Date(updated.timestamp * 1000),
        days: traffic.day.map(({date, rx, tx}) => ({
            date: new Date(date.year, date.month - 1, date.day),
            rx,
            tx,
        })),
    };
}

function daysAgo(now, count) {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() - count);
}

function totalSince(days, start) {
    const total = {rx: 0, tx: 0};
    for (const {date, rx, tx} of days) {
        if (date >= start) {
            total.rx += rx;
            total.tx += tx;
        }
    }
    return total;
}

export function summarize({days, updated}, now, weekStart) {
    const daysIntoWeek = (now.getDay() - weekStart + 7) % 7;

    return {
        today: totalSince(days, daysAgo(now, 0)),
        week: totalSince(days, daysAgo(now, daysIntoWeek)),
        month: totalSince(days, new Date(now.getFullYear(), now.getMonth(), 1)),
        lastDays: [6, 5, 4, 3, 2, 1, 0].map(count => {
            const date = daysAgo(now, count);
            return days.find(day => day.date.getTime() === date.getTime()) ?? {date, rx: 0, tx: 0};
        }),
        updated,
        stale: now - updated > STALE_AFTER_MS,
    };
}
