// Traffic on these also passes through a physical interface.
const VIRTUAL = /^(lo$|docker|br-|veth|virbr|vnet|lxc|lxdbr|podman|cni|tun|tap|wg|tailscale|zt|ppp)/;

export function isVirtual(name) {
    return VIRTUAL.test(name);
}

export function defaultRoutes(routeTable) {
    return routeTable
        .split('\n')
        .slice(1)
        .map(line => line.trim().split(/\s+/))
        .filter(columns => columns.length >= 8 && columns[1] === '00000000' && columns[7] === '00000000')
        .sort((a, b) => Number(a[6]) - Number(b[6]))
        .map(columns => columns[0]);
}

// Falls back to any interface that is up, for IPv6-only, VPN and PPPoE connections.
export function chooseInterface(routeTable, upInterfaces) {
    return defaultRoutes(routeTable).find(name => !isVirtual(name)) ??
        [...upInterfaces].sort().find(name => !isVirtual(name)) ??
        null;
}
