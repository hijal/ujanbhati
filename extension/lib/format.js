const UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];

// 1 GB = 1000 MB, as internet providers count it.
function format(bytes, smallestUnit) {
    let unit = smallestUnit;
    let value = Math.max(0, bytes) / 1000 ** unit;

    // 999.5 would be shown as 1000.
    while (value >= 999.5 && unit < UNITS.length - 1) {
        value /= 1000;
        unit++;
    }

    const decimals = unit === 0 || value >= 99.95 ? 0 : 1;
    return `${value.toFixed(decimals)} ${UNITS[unit]}`;
}

export function formatBytes(bytes) {
    return format(bytes, 0);
}

// Starts at KB/s so the unit does not keep changing when idle.
export function formatSpeed(bytesPerSecond) {
    return `${format(bytesPerSecond, 1)}/s`;
}
