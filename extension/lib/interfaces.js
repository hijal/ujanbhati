const VIRTUAL = /^(lo$|docker|br-|veth|virbr|vnet|lxc|lxdbr|podman|cni|tun|tap|wg|tailscale|zt|ppp)/;
const DEFAULT_DESTINATION = '00000000';

export function isVirtual(name) {
    return VIRTUAL.test(name);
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

export function chooseInterface(routeTable, upInterfaces) {
    return [...defaultRoutes(routeTable), ...upInterfaces].find(name => !isVirtual(name)) ?? null;
}
