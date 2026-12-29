export function speedBetween(previous, current) {
    if (!previous || !current || previous.iface !== current.iface) {
        return null;
    }

    const seconds = (current.timeUs - previous.timeUs) / 1e6;
    return {
        rx: Math.max(0, current.rx - previous.rx) / seconds,
        tx: Math.max(0, current.tx - previous.tx) / seconds,
    };
}
