import assert from 'node:assert/strict';
import {test} from 'node:test';

import {chooseInterface} from '../../extension/lib/interfaces.js';

const HEADER = 'Iface\tDestination\tGateway\tFlags\tRefCnt\tUse\tMetric\tMask\tMTU\tWindow\tIRTT';
const DOCKER = 'docker0\t000011AC\t00000000\t0001\t0\t0\t0\t0000FFFF\t0\t0\t0';

function routes(...defaults) {
    const lines = defaults.map(([name, metric]) => `${name}\t00000000\t0100A8C0\t0003\t0\t0\t${metric}\t00000000\t0\t0\t0`);
    return [HEADER, DOCKER, ...lines].join('\n');
}

test('picks the default route with the lowest metric', () => {
    assert.equal(chooseInterface(routes(['wlp3s0', 600], ['enp5s0', 100]), []), 'enp5s0');
    assert.equal(chooseInterface(routes(['wlp3s0', 600]), ['enp5s0', 'wlp3s0']), 'wlp3s0');
});

test('skips the VPN and uses the real interface', () => {
    assert.equal(chooseInterface(routes(['tun0', 50]), ['docker0', 'enp5s0', 'tun0']), 'enp5s0');
});

test('returns null when offline', () => {
    assert.equal(chooseInterface(routes(), ['docker0']), null);
});
