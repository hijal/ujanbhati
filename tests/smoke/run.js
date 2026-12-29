import {execFileSync, spawnSync} from 'node:child_process';
import {cpSync, mkdirSync, mkdtempSync, openSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const here = import.meta.dirname;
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

const {status} = spawnSync('dbus-run-session', ['--', 'node', join(here, 'shell.test.js')], {
    stdio: ['ignore', 'inherit', openSync(join(root, 'bus.log'), 'w')],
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

if (status === 0) {
    rmSync(root, {recursive: true, maxRetries: 5});
} else {
    console.log(`Logs are in ${root}`);
    process.exitCode = 1;
}
