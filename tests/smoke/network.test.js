import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {before, test} from 'node:test';

import {INDICATOR, assertCleanLog, note, openMenu, runInShell, speeds, usage, waitFor} from './shell.js';

// Runs in its own network namespace (see run.js), so nothing here touches the real network.
// Real network cards cannot be created there, so bridges stand in for them.

function ip(command) {
    execFileSync('ip', command.split(' '), {stdio: ['ignore', 'inherit', 'inherit']});
}

function addInterface(name, type, address) {
    ip(`link add ${name} type ${type}`);
    ip(`addr add ${address} dev ${name}`);
    ip(`link set ${name} up`);
}

async function assertInterface(name) {
    await waitFor(() => assert.equal(runInShell(`${INDICATOR}._iface`), name));
}

before(async () => {
    addInterface('lan0', 'bridge', '10.0.0.2/24');
    ip('route add default via 10.0.0.1 metric 100');
    await assertInterface('lan0');
});

test('ignores a VPN with an unknown name', async () => {
    addInterface('proton0', 'dummy', '10.2.0.2/32');
    ip('route add default dev proton0 metric 50');
    addInterface('lan1', 'bridge', '10.0.1.2/24');
    ip('route add default via 10.0.1.1 metric 60');
    await assertInterface('lan1');
    ip('link del lan1');
    await assertInterface('lan0');
    ip('link del proton0');
});

test('ignores the blocked route of a VPN kill switch', async () => {
    ip('route add unreachable default metric 10');
    addInterface('lan1', 'bridge', '10.0.1.2/24');
    ip('route add default via 10.0.1.1 metric 60');
    await assertInterface('lan1');
    ip('link del lan1');
    await assertInterface('lan0');
    ip('route del unreachable default metric 10');
});

test('copes with interfaces that disappear while being read', async () => {
    for (let i = 0; i < 60; i++) {
        addInterface('lan1', 'bridge', '10.0.1.2/24');
        ip('route add default via 10.0.1.1 metric 60');
        ip('link del lan1');
    }
    await assertInterface('lan0');
    assertCleanLog();
});

test('keeps showing usage while offline', async () => {
    ip('link set lan0 down');
    await assertInterface(null);
    await waitFor(() => assert.deepEqual(speeds(), ['↓ –', '↑ –']));
    openMenu();
    await waitFor(() => assert.match(note(), /^No network connection\.\nlan0, updated/));
    assert.ok(runInShell(`${INDICATOR}._usageView.visible`));
    assert.equal(usage('today')[0], '1.0 GB');
});

test('recovers when the network comes back', async () => {
    ip('link set lan0 up');
    ip('route add default via 10.0.0.1 metric 100');
    await assertInterface('lan0');
    await waitFor(() => assert.match(speeds()[0], /B\/s$/));
    openMenu();
    await waitFor(() => assert.match(note(), /^lan0, updated/));
    assertCleanLog();
});
