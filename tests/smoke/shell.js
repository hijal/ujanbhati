import assert from 'node:assert/strict';
import {spawn, spawnSync} from 'node:child_process';
import {openSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {after, before} from 'node:test';
import {setTimeout as sleep} from 'node:timers/promises';

export {sleep};

export const UUID = 'ujanbhati@hijal';
export const INDICATOR = `Main.panel.statusArea['${UUID}']`;
export const SETTINGS = `Main.extensionManager.lookup('${UUID}').stateObj.getSettings()`;

const shellLog = join(process.env.TEST_ROOT, 'shell.log');
const busLog = join(process.env.TEST_ROOT, 'bus.log');
let shell;

export function runInShell(code) {
    const {status, stdout, stderr} = spawnSync('busctl', ['--user', '--json=short', 'call',
        'org.gnome.Shell', '/org/gnome/Shell', 'org.gnome.Shell', 'Eval', 's', code], {encoding: 'utf8'});
    assert.equal(status, 0, stderr);

    const [success, result] = JSON.parse(stdout).data;
    assert.ok(success, result);
    return result ? JSON.parse(result) : undefined;
}

export async function waitFor(check, timeout = 8000) {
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

export function speeds() {
    return runInShell(`[${INDICATOR}._downLabel.text, ${INDICATOR}._upLabel.text]`);
}

export function usage(period) {
    return runInShell(`${INDICATOR}._usageView._cells.${period}.map(cell => cell.text)`);
}

export function note() {
    return runInShell(`${INDICATOR}._note.text`);
}

export function openMenu() {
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

export function assertCleanLog() {
    const log = readFileSync(shellLog, 'utf8') + readFileSync(busLog, 'utf8');
    assert.doesNotMatch(log, /Ujanbhati:|ujanbhati@hijal.*\.js|Failed to open preferences|already disposed|Source ID \d+ was not found/);
}
