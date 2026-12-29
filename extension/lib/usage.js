// vnStat saves every 5 minutes, so by now it has probably stopped.
const STALE_AFTER_MS = 15 * 60 * 1000;

export class UsageError extends Error {
    constructor(code, detail = '') {
        super(detail || code);
        this.name = 'UsageError';
        this.code = code;
    }
}

export function errorFromOutput(output) {
    if (/(failed|unable) to open database/i.test(output)) {
        return new UsageError('not-running', output);
    }
    if (/no interface matching/i.test(output)) {
        return new UsageError('no-data', output);
    }
    return new UsageError('failed', output);
}

// 29 December 2026 becomes 20261229.
function dayKey(date) {
    return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
}

function daysBefore(date, count) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() - count);
}

function isAmount(value) {
    return Number.isFinite(value) && value >= 0;
}

export function parseVnstat(text, iface) {
    let data;
    try {
        data = JSON.parse(text);
    } catch {
        throw errorFromOutput(text);
    }

    if (data?.jsonversion !== '2' || !Array.isArray(data.interfaces)) {
        throw new UsageError('failed', 'Unknown vnStat JSON format');
    }

    const entry = data.interfaces.find(candidate => candidate.name === iface);
    if (!entry) {
        throw new UsageError('no-data');
    }
    if (!Array.isArray(entry.traffic?.day)) {
        throw new UsageError('failed', 'vnStat JSON has no daily data');
    }

    const days = new Map();
    for (const {date, rx, tx} of entry.traffic.day) {
        if (!date || !isAmount(rx) || !isAmount(tx)) {
            throw new UsageError('failed', 'vnStat JSON has an invalid day');
        }
        days.set(date.year * 10000 + date.month * 100 + date.day, {rx, tx});
    }

    const toDate = seconds => Number.isFinite(seconds) ? new Date(seconds * 1000) : null;
    return {
        days,
        created: toDate(entry.created?.timestamp),
        updated: toDate(entry.updated?.timestamp),
    };
}

function sumBetween(days, first, last) {
    const total = {rx: 0, tx: 0};
    for (const [key, {rx, tx}] of days) {
        if (key >= first && key <= last) {
            total.rx += rx;
            total.tx += tx;
        }
    }
    return total;
}

export function summarize(usage, now, weekStart) {
    const today = dayKey(now);
    const firstOfWeek = daysBefore(now, (now.getDay() - weekStart + 7) % 7);
    const firstOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const earliest = firstOfWeek < firstOfMonth ? firstOfWeek : firstOfMonth;

    return {
        today: sumBetween(usage.days, today, today),
        week: sumBetween(usage.days, dayKey(firstOfWeek), today),
        month: sumBetween(usage.days, dayKey(firstOfMonth), today),
        lastDays: [6, 5, 4, 3, 2, 1, 0].map(count => {
            const date = daysBefore(now, count);
            return {date, ...usage.days.get(dayKey(date)) ?? {rx: 0, tx: 0}};
        }),
        // Set when vnStat was installed after the week or month began.
        partialSince: usage.created && dayKey(usage.created) > dayKey(earliest) ? usage.created : null,
        stale: !usage.updated || now - usage.updated > STALE_AFTER_MS,
        updated: usage.updated,
    };
}

export function barHeights(days, height) {
    const peak = Math.max(...days.map(({rx, tx}) => rx + tx));
    const scale = amount => amount > 0 ? Math.max(1, Math.round(amount / peak * height)) : 0;
    return days.map(({rx, tx}) => ({rx: scale(rx), tx: scale(tx)}));
}
