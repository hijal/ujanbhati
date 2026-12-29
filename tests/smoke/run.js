// Runs the extension in its own headless GNOME Shell, away from your desktop session.
import assert from 'node:assert/strict';
import {execFileSync, spawn, spawnSync} from 'node:child_process';
import {cpSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';

const UUID = 'ujanbhati@hijal';
const PROBE = 'probe@ujanbhati.test';
const START_TIMEOUT_MS = 30_000;
const CHECK_TIMEOUT_MS = 8_000;

const here = import.meta.dirname;

function writeTestHome(root) {
    for (const dir of ['bin', 'config/glib-2.0/settings', 'cache', 'data']) {
        mkdirSync(join(root, dir), {recursive: true});
    }
    mkdirSync(join(root, 'runtime'), {mode: 0o700});

    const extensions = join(root, 'data/gnome-shell/extensions');
    cpSync(join(here, '../../extension'), join(extensions, UUID), {recursive: true});
    cpSync(join(here, 'probe'), join(extensions, PROBE), {recursive: true});
    execFileSync('glib-compile-schemas', ['--strict', join(extensions, UUID, 'schemas')]);

    symlinkSync(join(here, 'fake-vnstat.js'), join(root, 'bin/vnstat'));
    writeFileSync(join(root, 'mode'), 'ok');
    writeFileSync(join(root, 'config/glib-2.0/settings/keyfile'), [
        '[org/gnome/shell]',
        `enabled-extensions=['${PROBE}', '${UUID}']`,
        '',
    ].join('\n'));
}

// Starts this script again on a private D-Bus.
if (!process.env.UJANBHATI_TEST_ROOT) {
    const root = mkdtempSync(join(tmpdir(), 'ujanbhati-'));
    try {
        writeTestHome(root);
        const {DISPLAY, WAYLAND_DISPLAY, GNOME_KEYRING_CONTROL, SSH_AUTH_SOCK, ...inherited} = process.env;
        const {status} = spawnSync('dbus-run-session', ['--', process.execPath, fileURLToPath(import.meta.url)], {
            stdio: ['ignore', 'inherit', openSync(join(root, 'bus.log'), 'w')],
            env: {
                ...inherited,
                GSETTINGS_BACKEND: 'keyfile',
                UJANBHATI_TEST_MODE_FILE: join(root, 'mode'),
                UJANBHATI_TEST_ROOT: root,
                PATH: `${join(root, 'bin')}:${process.env.PATH}`,
                XDG_CACHE_HOME: join(root, 'cache'),
                XDG_CONFIG_HOME: join(root, 'config'),
                XDG_DATA_HOME: join(root, 'data'),
                XDG_RUNTIME_DIR: join(root, 'runtime'),
            },
        });
        process.exitCode = status ?? 1;
    } finally {
        rmSync(root, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
    }
    process.exit();
}

const root = process.env.UJANBHATI_TEST_ROOT;
const modeFile = join(root, 'mode');
const screenshotDir = process.env.UJANBHATI_SCREENSHOT_DIR && resolve(process.env.UJANBHATI_SCREENSHOT_DIR);
const readLogs = () => ['shell.log', 'bus.log'].map(name => readFileSync(join(root, name), 'utf8')).join('\n');

function startShell() {
    const log = openSync(join(root, 'shell.log'), 'w');
    return spawn('gnome-shell', ['--headless', '--no-x11', '--wayland-display=ujanbhati-test', '--virtual-monitor', '1280x800'], {
        stdio: ['ignore', log, log],
        // Keeps the test shell away from the real login session.
        env: {...process.env, DBUS_SYSTEM_BUS_ADDRESS: process.env.DBUS_SESSION_BUS_ADDRESS},
    });
}

function evaluate(code) {
    const {status, stdout, stderr} = spawnSync('busctl', ['--user', '--json=short', 'call',
        'org.gnome.Shell', '/org/gnome/Shell', 'org.gnome.Shell', 'Eval', 's', code], {encoding: 'utf8'});
    if (status !== 0) {
        throw new Error(stderr);
    }
    const [success, result] = JSON.parse(stdout).data;
    if (!success) {
        throw new Error(`Eval failed: ${result}\n${code}`);
    }
    return result ? JSON.parse(result) : undefined;
}

async function eventually(check, timeout = CHECK_TIMEOUT_MS) {
    const deadline = Date.now() + timeout;
    for (;;) {
        try {
            return await check();
        } catch (error) {
            if (Date.now() > deadline) {
                throw error;
            }
            await sleep(200);
        }
    }
}

const INDICATOR = `Main.panel.statusArea['${UUID}']`;
const SETTINGS = `Main.extensionManager.lookup('${UUID}').stateObj.getSettings()`;
const speeds = () => evaluate(`[${INDICATOR}._downLabel.text, ${INDICATOR}._upLabel.text]`);
const note = () => evaluate(`${INDICATOR}._note.text`);
const tableShown = () => evaluate(`${INDICATOR}._usageView.visible`);
const row = period => evaluate(`${INDICATOR}._usageView._cells.${period}.map(cell => cell.text)`);
const reopenMenu = () => evaluate(`${INDICATOR}.menu.close(false); ${INDICATOR}.menu.open(false);`);

async function screenshot(name) {
    if (!screenshotDir) {
        return;
    }
    mkdirSync(screenshotDir, {recursive: true});
    await sleep(500);
    evaluate(`{
        const {Gio, Shell} = imports.gi;
        const stream = Gio.File.new_for_path(${JSON.stringify(join(screenshotDir, name))}).replace(null, false, 0, null);
        new Shell.Screenshot().screenshot(false, stream, () => stream.close(null));
        null;
    }`);
    await sleep(1000);
}

const GB = 1e9;
const gigabytes = bytes => `${(bytes / GB).toFixed(1)} GB`.replace(/^(\d{3,})\.\d/, '$1');

const steps = {
    'loads without errors': async () => {
        await eventually(() => {
            const {state, error} = evaluate(`(e => ({state: e.state, error: e.error ?? ''}))(Main.extensionManager.lookup('${UUID}'))`);
            assert.equal(error, '');
            assert.equal(state, 1, 'extension is not active');
        });
    },
    'sits directly beside the system icons': () => {
        assert.equal(evaluate(`${INDICATOR}.container.get_next_sibling() === Main.panel.statusArea.quickSettings.container`), true);
    },
    'shows live speeds': async () => {
        await eventually(() => {
            for (const speed of speeds()) {
                assert.match(speed, /^\d+(\.\d)? [KMG]B\/s$/);
            }
        });
    },
    'shows usage totals in the menu': async () => {
        reopenMenu();
        await eventually(() => {
            assert.equal(tableShown(), true);
            assert.deepEqual(row('today'), ['1.0 GB', '200 MB', '1.2 GB']);
            const days = new Date().getDate();
            const month = Array.from({length: days}, (_, ago) => (ago * 3 % 7 + 1) * GB).reduce((a, b) => a + b);
            assert.equal(row('month')[0], gigabytes(month));
        });
        assert.match(note(), /updated/);
        await screenshot('menu.png');
    },
    'draws seven days in the graph': () => {
        assert.equal(evaluate(`${INDICATOR}._usageView._graph.get_n_children()`), 7);
    },
    'applies a new first day of the week immediately': async () => {
        const today = new Date().getDay();
        evaluate(`${SETTINGS}.set_int('week-start', ${today})`);
        await eventually(() => assert.deepEqual(row('week'), row('today')));
        evaluate(`${SETTINGS}.set_int('week-start', ${(today + 1) % 7})`);
        // Seven days of fake data add up to 28 GB.
        await eventually(() => assert.equal(row('week')[0], '28.0 GB'));
    },
    'explains when vnStat is not running, and recovers': async () => {
        writeFileSync(modeFile, 'not-running');
        reopenMenu();
        await eventually(() => {
            assert.equal(tableShown(), false);
            assert.match(note(), /systemctl enable --now vnstat/);
        });
        await screenshot('not-running.png');
        writeFileSync(modeFile, 'ok');
        reopenMenu();
        await eventually(() => assert.equal(tableShown(), true));
    },
    'explains when vnStat is not installed': async () => {
        const setPath = path => evaluate(`imports.gi.GLib.setenv('PATH', ${JSON.stringify(path)}, true)`);
        setPath('/nonexistent');
        reopenMenu();
        await eventually(() => assert.match(note(), /apt install vnstat/));
        setPath(process.env.PATH);
    },
    'follows the interface setting': async () => {
        evaluate(`${SETTINGS}.set_string('interface', 'missing0')`);
        await eventually(() => assert.deepEqual(speeds(), ['–', '–']));
        evaluate(`${SETTINGS}.set_string('interface', '')`);
        await eventually(() => assert.match(speeds()[0], /B\/s$/));
    },
    'opens its settings window': async () => {
        const isOpen = () => evaluate("global.get_window_actors().some(({meta_window: w}) => w.title === 'Ujanbhati')");
        evaluate(`${INDICATOR}.menu.close(false); Main.extensionManager.openExtensionPrefs('${UUID}', '', {}); null`);
        await eventually(() => assert.equal(isOpen(), true));
        await screenshot('settings.png');
        evaluate("global.get_window_actors().forEach(({meta_window: w}) => w.delete(0)); null");
        await eventually(() => assert.equal(isOpen(), false));
    },
    'survives being turned off and on repeatedly': async () => {
        for (let i = 0; i < 5; i++) {
            evaluate(`Main.extensionManager.disableExtension('${UUID}')`);
            await eventually(() => assert.equal(evaluate(`${INDICATOR} == null`), true));
            evaluate(`Main.extensionManager.enableExtension('${UUID}')`);
            await eventually(() => assert.equal(evaluate(`${INDICATOR} != null`), true));
        }
        await eventually(() => assert.match(speeds()[0], /B\/s$/));
    },
    'stops cleanly while vnStat is being read': async () => {
        // GNOME logs errors if a menu is destroyed in the same frame it opens.
        reopenMenu();
        await sleep(50);
        evaluate(`Main.extensionManager.disableExtension('${UUID}')`);
        await sleep(2000);
        assert.equal(evaluate(`${INDICATOR} == null`), true);
    },
    'logs no errors of its own': () => {
        const lines = readLogs().split('\n');
        const isProblem = line => /Ujanbhati:|ujanbhati@hijal.*\.js|Failed to open preferences|already disposed|Source ID \d+ was not found/.test(line);
        assert.deepEqual(lines.filter(isProblem), []);
    },
};

const shell = startShell();
let failed = false;
try {
    await eventually(() => evaluate('1'), START_TIMEOUT_MS);
    for (const [name, run] of Object.entries(steps)) {
        try {
            await run();
            console.log(`✔ ${name}`);
        } catch (error) {
            console.log(`✖ ${name}`);
            throw error;
        }
    }
} catch (error) {
    failed = true;
    console.log(error);
    console.log(`--- end of the logs\n${readLogs().split('\n').slice(-40).join('\n')}`);
} finally {
    const exited = new Promise(done => shell.once('exit', done));
    shell.kill();
    await Promise.race([exited, sleep(5000)]);
    shell.kill('SIGKILL');
}
process.exit(failed ? 1 : 0);
