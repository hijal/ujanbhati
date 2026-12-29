// Sample time is in microseconds.
export function speedBetween(previous, current) {
    if (!previous || !current || previous.iface !== current.iface) {
        return null;
    }

    const seconds = (current.time - previous.time) / 1e6;
    if (seconds <= 0) {
        return null;
    }

    // A counter goes backwards when it resets, so show zero instead of a false spike.
    return {
        rx: Math.max(0, current.rx - previous.rx) / seconds,
        tx: Math.max(0, current.tx - previous.tx) / seconds,
    };
}
