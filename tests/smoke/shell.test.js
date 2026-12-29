import assert from 'node:assert/strict';
import {spawn, spawnSync} from 'node:child_process';
import {openSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {after, before, test} from 'node:test';
import {setTimeout as sleep} from 'node:timers/promises';

const UUID = 'ujanbhati@hijal';
const INDICATOR = `Main.panel.statusArea['${UUID}']`;
const SETTINGS = `Main.extensionManager.lookup('${UUID}').stateObj.getSettings()`;

const shellLog = join(process.env.TEST_ROOT, 'shell.log');
const busLog = join(process.env.TEST_ROOT, 'bus.log');
let shell;

function runInShell(code) {
    const {status, stdout, stderr} = spawnSync('busctl', ['--user', '--json=short', 'call',
        'org.gnome.Shell', '/org/gnome/Shell', 'org.gnome.Shell', 'Eval', 's', code], {encoding: 'utf8'});
    assert.equal(status, 0, stderr);

    const [success, result] = JSON.parse(stdout).data;
    assert.ok(success, result);
    return result ? JSON.parse(result) : undefined;
}

async function waitFor(check, timeout = 8000) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
        try {
            return check();
        } catch {
            await sleep(200);
        }
    }
    return check();
}

function speeds() {
    return runInShell(`[${INDICATOR}._downLabel.text, ${INDICATOR}._upLabel.text]`);
}

function usage(period) {
    return runInShell(`${INDICATOR}._usageView._cells.${period}.map(cell => cell.text)`);
}

function note() {
    return runInShell(`${INDICATOR}._note.text`);
}

function openMenu() {
    runInShell(`${INDICATOR}.menu.close(false); ${INDICATOR}.menu.open(false)`);
}

before(async () => {
    const log = openSync(shellLog, 'w');
    shell = spawn('gnome-shell', ['--headless', '--no-x11', '--virtual-monitor', '1280x800'], {
        stdio: ['ignore', log, log],
        env: {...process.env, DBUS_SYSTEM_BUS_ADDRESS: process.env.DBUS_SESSION_BUS_ADDRESS},
    });
    await waitFor(() => assert.ok(runInShell(`${INDICATOR} != null`)), 30_000);
});

after(async () => {
    const exited = new Promise(resolve => shell.once('exit', resolve));
    shell.kill();
    await exited;
});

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

test('opens the settings window', async () => {
    runInShell(`${INDICATOR}.menu.close(false); Main.extensionManager.openExtensionPrefs('${UUID}', '', {}); null`);
    await waitFor(() => assert.ok(runInShell("global.get_window_actors().some(actor => actor.meta_window.title === 'Ujanbhati')")));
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

    const log = readFileSync(shellLog, 'utf8') + readFileSync(busLog, 'utf8');
    assert.doesNotMatch(log, /Ujanbhati:|ujanbhati@hijal.*\.js|Failed to open preferences|already disposed|Source ID \d+ was not found/);
});
