import assert from 'node:assert/strict';
import {test} from 'node:test';

import {chooseInterface, defaultRoutes, isVirtual} from '../../extension/lib/interfaces.js';

const HEADER = 'Iface\tDestination\tGateway\tFlags\tRefCnt\tUse\tMetric\tMask\tMTU\tWindow\tIRTT';
const route = (iface, metric, destination = '00000000', mask = '00000000') =>
    `${iface}\t${destination}\t0100A8C0\t0003\t0\t0\t${metric}\t${mask}\t0\t0\t0   `;
const table = (...routes) => [HEADER, ...routes, ''].join('\n');

test('recognizes virtual interfaces', () => {
    for (const name of ['lo', 'docker0', 'br-4748b48ac6ca', 'veth12ab', 'virbr0', 'tun0', 'wg0', 'tailscale0']) {
        assert.equal(isVirtual(name), true, name);
    }
    for (const name of ['enp5s0', 'eth0', 'wlp3s0', 'wwan0', 'br0', 'lowpan0']) {
        assert.equal(isVirtual(name), false, name);
    }
});

test('lists default routes by metric and ignores other routes', () => {
    const routes = table(route('docker0', 0, '000011AC', '0000FFFF'), route('wlp3s0', 600), route('enp5s0', 100));
    assert.deepEqual(defaultRoutes(routes), ['enp5s0', 'wlp3s0']);
});

test('prefers the default route over other interfaces that are up', () => {
    assert.equal(chooseInterface(table(route('wlp3s0', 600)), ['enp5s0', 'wlp3s0']), 'wlp3s0');
});

test('shows the physical interface behind a VPN', () => {
    assert.equal(chooseInterface(table(route('tun0', 50), route('enp5s0', 100)), []), 'enp5s0');
    assert.equal(chooseInterface(table(route('ppp0', 0)), ['ppp0', 'enp5s0']), 'enp5s0');
});

test('falls back to an interface that is up when there is no IPv4 route', () => {
    assert.equal(chooseInterface(table(), ['lo', 'docker0', 'enp5s0']), 'enp5s0');
});

test('returns null when offline', () => {
    assert.equal(chooseInterface(table(), ['docker0']), null);
    assert.equal(chooseInterface('', []), null);
});
