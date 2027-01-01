import assert from 'node:assert/strict';
import {test} from 'node:test';

import {chooseInterface, isPhysical, isUsable} from '../../extension/lib/interfaces.js';

const HEADER = 'Iface\tDestination\tGateway\tFlags\tRefCnt\tUse\tMetric\tMask\tMTU\tWindow\tIRTT';
const DOCKER = 'docker0\t000011AC\t00000000\t0001\t0\t0\t0\t0000FFFF\t0\t0\t0';

function routes(...defaults) {
    const lines = defaults.map(([name, metric]) => `${name}\t00000000\t0100A8C0\t0003\t0\t0\t${metric}\t00000000\t0\t0\t0`);
    return [HEADER, DOCKER, ...lines].join('\n');
}

const ethernet = {name: 'enp5s0', physical: true, up: true};
const wifi = {name: 'wlp3s0', physical: true, up: true};
const bridge = {name: 'br0', physical: false, up: true};

test('picks the default route with the lowest metric', () => {
    assert.equal(chooseInterface(routes(['wlp3s0', 600], ['enp5s0', 100]), [ethernet, wifi]), 'enp5s0');
    assert.equal(chooseInterface(routes(['wlp3s0', 600]), [ethernet, wifi]), 'wlp3s0');
    assert.equal(chooseInterface(routes(['br0', 100]), [bridge, ethernet]), 'br0');
});

test('skips VPN and blocked routes', () => {
    assert.equal(chooseInterface(routes(['proton0', 50], ['enp5s0', 100]), [ethernet]), 'enp5s0');
    assert.equal(chooseInterface(routes(['*', 10], ['enp5s0', 100]), [ethernet]), 'enp5s0');
});

test('without a default route, uses a real interface that is up', () => {
    assert.equal(chooseInterface(routes(), [bridge, {...ethernet, up: false}, wifi]), 'wlp3s0');
});

test('returns null when offline', () => {
    assert.equal(chooseInterface(routes(), [bridge, {...ethernet, up: false}]), null);
    assert.equal(chooseInterface(routes(['*', 10]), []), null);
});

test('tells real network cards from virtual ones', () => {
    assert.ok(isPhysical('../../devices/pci0000:00/0000:05:00.0/net/enp5s0'));
    assert.ok(!isPhysical('../../devices/virtual/net/proton0'));
});

test('uses network cards, bridges, bonds and VLANs but not tunnels', () => {
    assert.ok(isUsable({name: 'enp5s0', physical: true, uevent: 'INTERFACE=enp5s0\nIFINDEX=2'}));
    assert.ok(isUsable({name: 'wwan0', physical: true, uevent: 'DEVTYPE=wwan\nINTERFACE=wwan0'}));
    for (const type of ['bridge', 'bond', 'vlan']) {
        assert.ok(isUsable({name: 'net0', physical: false, uevent: `DEVTYPE=${type}\nINTERFACE=net0`}), type);
    }
    assert.ok(!isUsable({name: 'nordlynx', physical: false, uevent: 'DEVTYPE=wireguard\nINTERFACE=nordlynx'}));
    assert.ok(!isUsable({name: 'gpd0', physical: false, uevent: 'INTERFACE=gpd0\nIFINDEX=8'}));
    assert.ok(!isUsable({name: 'docker0', physical: false, uevent: 'DEVTYPE=bridge\nINTERFACE=docker0'}));
});
