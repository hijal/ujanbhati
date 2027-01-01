const IGNORED_NAMES = /^(lo$|docker|br-|veth|virbr|vnet|lxc|lxdbr|podman|cni|tun|tap|wg|tailscale|zt|ppp)/;
const LAN_TYPES = /^DEVTYPE=(bridge|bond|vlan|macvlan)$/m;
const DEFAULT_DESTINATION = '00000000';

export function isPhysical(sysfsTarget) {
    return !sysfsTarget.includes('/devices/virtual/');
}

// VPN tunnels can have any name, so virtual interfaces only count when the kernel says they carry LAN traffic.
export function isUsable({name, physical, uevent}) {
    return !IGNORED_NAMES.test(name) && (physical || LAN_TYPES.test(uevent));
}

function defaultRoutes(routeTable) {
    return routeTable
        .split('\n')
        .map(line => line.split('\t'))
        .filter(([, destination]) => destination === DEFAULT_DESTINATION)
        .map(([name, , , , , , metric]) => ({name, metric: Number(metric)}))
        .sort((a, b) => a.metric - b.metric)
        .map(({name}) => name);
}

export function chooseInterface(routeTable, usableInterfaces) {
    const names = usableInterfaces.map(({name}) => name);
    return defaultRoutes(routeTable).find(name => names.includes(name))
        ?? usableInterfaces.find(({physical, up}) => physical && up)?.name
        ?? null;
}
