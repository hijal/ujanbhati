import {execFileSync, spawn, spawnSync} from 'node:child_process';
import {cpSync, mkdirSync, mkdtempSync, openSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {text} from 'node:stream/consumers';

const here = import.meta.dirname;
const OWN_NETWORK = ['unshare', '-rnm', 'sh', '-c', 'mount -t sysfs sysfs /sys && ip link set lo up && exec "$@"', 'sh'];

function prepare() {
    const root = mkdtempSync(join(tmpdir(), 'ujanbhati-'));
    const extensions = join(root, 'data/gnome-shell/extensions');
    const settings = join(root, 'config/glib-2.0/settings');

    mkdirSync(join(root, 'bin'));
    mkdirSync(join(root, 'runtime'), {mode: 0o700});
    mkdirSync(settings, {recursive: true});
    cpSync(join(here, '../../extension'), join(extensions, 'ujanbhati@hijal'), {recursive: true});
    cpSync(join(here, 'probe'), join(extensions, 'probe@ujanbhati.test'), {recursive: true});
    execFileSync('glib-compile-schemas', ['--strict', join(extensions, 'ujanbhati@hijal/schemas')]);
    symlinkSync(join(here, 'fake-vnstat.js'), join(root, 'bin/vnstat'));
    writeFileSync(join(settings, 'keyfile'), "[org/gnome/shell]\nenabled-extensions=['probe@ujanbhati.test', 'ujanbhati@hijal']\n");
    return root;
}

// The desktop portal and GVfs leave FUSE mounts here, which can make the first attempts fail.
function cleanUp(root) {
    for (const mount of ['doc', 'gvfs']) {
        spawnSync('fusermount3', ['-uzq', join(root, 'runtime', mount)], {stdio: 'ignore'});
    }
    for (let attempt = 0; attempt < 5; attempt++) {
        try {
            rmSync(root, {recursive: true, force: true});
            return;
        } catch {
            Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200);
        }
    }
    console.log(`Could not delete ${root}`);
}

async function run(file, wrapper = []) {
    const root = prepare();
    const [command, ...args] = [...wrapper, 'dbus-run-session', '--', 'node', join(here, file)];
    const child = spawn(command, args, {
        stdio: ['ignore', 'pipe', openSync(join(root, 'bus.log'), 'w')],
        env: {
            ...process.env,
            DISPLAY: '',
            WAYLAND_DISPLAY: '',
            GNOME_KEYRING_CONTROL: '',
            GSETTINGS_BACKEND: 'keyfile',
            PATH: `${join(root, 'bin')}:${process.env.PATH}`,
            TEST_ROOT: root,
            VNSTAT_STOPPED_FILE: join(root, 'vnstat-stopped'),
            XDG_CACHE_HOME: join(root, 'cache'),
            XDG_CONFIG_HOME: join(root, 'config'),
            XDG_DATA_HOME: join(root, 'data'),
            XDG_RUNTIME_DIR: join(root, 'runtime'),
        },
    });
    const exited = new Promise(resolve => child.once('close', resolve));
    const output = await text(child.stdout);
    const status = await exited;

    console.log(`\n${file}\n${output}`);
    if (status === 0) {
        cleanUp(root);
    } else {
        console.log(`Logs are in ${root}`);
        process.exitCode = 1;
    }
}

const runs = [run('shell.test.js')];
if (spawnSync(OWN_NETWORK[0], [...OWN_NETWORK.slice(1), 'true']).status === 0) {
    runs.push(run('network.test.js', OWN_NETWORK));
} else {
    console.log('Skipping network.test.js: this system does not allow user namespaces.');
}
await Promise.all(runs);
