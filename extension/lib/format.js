const UNITS = ['KB', 'MB', 'GB', 'TB'];

export function formatBytes(bytes) {
    let value = bytes / 1000;
    let unit = 0;
    while (Math.round(value) >= 1000 && unit < UNITS.length - 1) {
        value /= 1000;
        unit++;
    }
    return `${value.toFixed(Math.round(value * 10) < 1000 ? 1 : 0)} ${UNITS[unit]}`;
}

export function formatSpeed(bytesPerSecond) {
    return `${formatBytes(bytesPerSecond)}/s`;
}
