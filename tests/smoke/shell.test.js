import assert from 'node:assert/strict';
import {rmSync, writeFileSync} from 'node:fs';
import {test} from 'node:test';

import {INDICATOR, SETTINGS, UUID, assertCleanLog, note, openMenu, runInShell, sleep, speeds, usage, waitFor} from './shell.js';

test('sits beside the system icons', () => {
    assert.ok(runInShell(`${INDICATOR}.container.get_next_sibling() === Main.panel.statusArea.quickSettings.container`));
});

test('shows the speed', async () => {
    await waitFor(() => {
        const [down, up] = speeds();
        assert.match(down, /^↓ [\d.]+ [KMG]B\/s$/);
        assert.match(up, /^↑ [\d.]+ [KMG]B\/s$/);
    });
});

test('shows usage in the menu', async () => {
    openMenu();
    await waitFor(() => assert.deepEqual(usage('today'), ['1.0 GB', '200 MB', '1.2 GB']));
    assert.ok(runInShell(`${INDICATOR}._usageView._cells.today[0].mapped`));
    assert.equal(usage('month')[0], `${new Date().getDate()}.0 GB`);
    assert.equal(runInShell(`${INDICATOR}._usageView._graph.get_n_children()`), 7);
    assert.match(note(), /updated/);
});

test('uses the chosen first day of the week', async () => {
    const tomorrow = (new Date().getDay() + 1) % 7;
    runInShell(`${SETTINGS}.set_int('week-start', ${tomorrow})`);
    openMenu();
    await waitFor(() => assert.equal(usage('week')[0], '7.0 GB'));
});

test('explains when vnStat is stopped or missing', async () => {
    writeFileSync(process.env.VNSTAT_STOPPED_FILE, '');
    openMenu();
    await waitFor(() => assert.match(note(), /vnStat is not running/));
    rmSync(process.env.VNSTAT_STOPPED_FILE);

    runInShell("imports.gi.GLib.setenv('PATH', '/nonexistent', true)");
    openMenu();
    await waitFor(() => assert.match(note(), /apt install vnstat/));
    runInShell(`imports.gi.GLib.setenv('PATH', '${process.env.PATH}', true)`);
});

test('uses the chosen interface', async () => {
    runInShell(`${SETTINGS}.set_string('interface', 'missing0')`);
    await waitFor(() => assert.deepEqual(speeds(), ['↓ –', '↑ –']));
    runInShell(`${SETTINGS}.set_string('interface', '')`);
    await waitFor(() => assert.match(speeds()[0], /B\/s$/));
});

test('says when the chosen interface is not connected', async () => {
    runInShell(`${SETTINGS}.set_string('interface', 'missing0')`);
    openMenu();
    await waitFor(() => assert.match(note(), /^missing0 is not connected/));
    assert.ok(runInShell(`${INDICATOR}._usageView.visible`));
    runInShell(`${SETTINGS}.set_string('interface', '')`);
});

test('explains how to track an interface vnStat does not know', async () => {
    runInShell(`${SETTINGS}.set_string('interface', 'untracked0')`);
    openMenu();
    await waitFor(() => assert.match(note(), /sudo vnstat --add -i untracked0/));
    runInShell(`${SETTINGS}.set_string('interface', '')`);
});

test('does not take extra speed samples when the network changes', async () => {
    runInShell(`${SETTINGS}.set_int('refresh-interval', 3)`);
    await waitFor(() => assert.match(speeds()[0], /B\/s$/));
    runInShell(`{
        const indicator = ${INDICATOR};
        const show = indicator._showSpeed;
        globalThis.samples = 0;
        indicator._showSpeed = speed => { globalThis.samples++; show.call(indicator, speed); };
        for (let i = 0; i < 20; i++)
            imports.gi.Gio.NetworkMonitor.get_default().emit('network-changed', true);
    } null`);
    await sleep(1000);
    assert.equal(runInShell('globalThis.samples'), 0);
    runInShell(`${SETTINGS}.set_int('refresh-interval', 1)`);
    await waitFor(() => assert.ok(runInShell('globalThis.samples') >= 2));
});

test('opens the settings window', async () => {
    runInShell(`${INDICATOR}.menu.close(false); Main.extensionManager.openExtensionPrefs('${UUID}', '', {}); null`);
    await waitFor(() => assert.ok(runInShell("global.get_window_actors().some(actor => actor.meta_window.title === 'Ujanbhati')")));
});

test('turns off safely just after the counters are read', async () => {
    runInShell(`{
        const proto = imports.gi.Gio.File.prototype;
        const load = proto.load_contents_async;
        proto.load_contents_async = async function (...args) {
            const result = await load.apply(this, args);
            if (this.get_path().endsWith('tx_bytes')) {
                proto.load_contents_async = load;
                Main.extensionManager.disableExtension('${UUID}');
            }
            return result;
        };
    } null`);
    await waitFor(() => assert.ok(runInShell(`${INDICATOR} == null`)));
    await sleep(200);
    runInShell(`Main.extensionManager.enableExtension('${UUID}')`);
    await waitFor(() => assert.ok(runInShell(`${INDICATOR} != null`)));
    assertCleanLog();
});

test('turns off and on without errors', async () => {
    for (let i = 0; i < 3; i++) {
        openMenu();
        await sleep(50);
        runInShell(`Main.extensionManager.disableExtension('${UUID}')`);
        await waitFor(() => assert.ok(runInShell(`${INDICATOR} == null`)));
        await sleep(1500);
        runInShell(`Main.extensionManager.enableExtension('${UUID}')`);
        await waitFor(() => assert.ok(runInShell(`${INDICATOR} != null`)));
    }

    assertCleanLog();
});
