import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {chooseInterface} from './interfaces.js';
import {UsageError, errorFromOutput, parseVnstat} from './usage.js';

const NET_DIR = '/sys/class/net';
// A full month plus the week that runs into it.
const DAYS_TO_READ = '40';

Gio._promisify(Gio.File.prototype, 'load_contents_async');
Gio._promisify(Gio.File.prototype, 'enumerate_children_async');
Gio._promisify(Gio.FileEnumerator.prototype, 'next_files_async');
Gio._promisify(Gio.Subprocess.prototype, 'communicate_utf8_async');

function isIOError(error, code) {
    return error instanceof GLib.Error && error.matches(Gio.IOErrorEnum, code);
}

export function isCancelled(error) {
    return isIOError(error, Gio.IOErrorEnum.CANCELLED);
}

// Returns null for a missing file, which happens when an interface is unplugged.
async function readText(path, cancellable) {
    try {
        const [contents] = await Gio.File.new_for_path(path).load_contents_async(cancellable);
        return new TextDecoder().decode(contents).trim();
    } catch (error) {
        if (isIOError(error, Gio.IOErrorEnum.NOT_FOUND)) {
            return null;
        }
        throw error;
    }
}

export async function listInterfaces(cancellable = null) {
    const files = await Gio.File.new_for_path(NET_DIR).enumerate_children_async(
        'standard::name', Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_DEFAULT, cancellable);
    const infos = await files.next_files_async(1000, GLib.PRIORITY_DEFAULT, cancellable);
    return infos.map(info => info.get_name()).sort();
}

export async function detectInterface(cancellable) {
    const routes = await readText('/proc/net/route', cancellable) ?? '';
    const fromRoutes = chooseInterface(routes, []);
    if (fromRoutes) {
        return fromRoutes;
    }

    const up = [];
    for (const name of await listInterfaces(cancellable)) {
        if (await readText(`${NET_DIR}/${name}/operstate`, cancellable) === 'up') {
            up.push(name);
        }
    }
    return chooseInterface(routes, up);
}

export async function readCounters(iface, cancellable) {
    const [rx, tx] = await Promise.all(['rx_bytes', 'tx_bytes'].map(
        counter => readText(`${NET_DIR}/${iface}/statistics/${counter}`, cancellable)));
    if (rx === null || tx === null) {
        return null;
    }
    return {iface, rx: Number(rx), tx: Number(tx), time: GLib.get_monotonic_time()};
}

export async function readUsage(iface, cancellable) {
    const vnstat = GLib.find_program_in_path('vnstat');
    if (!vnstat) {
        throw new UsageError('not-installed');
    }

    const process = Gio.Subprocess.new(
        [vnstat, '-i', iface, '--json', 'd', DAYS_TO_READ],
        Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_MERGE);
    try {
        const [output] = await process.communicate_utf8_async(null, cancellable);
        if (!process.get_successful()) {
            throw errorFromOutput(output);
        }
        return parseVnstat(output, iface);
    } catch (error) {
        if (isCancelled(error)) {
            process.force_exit();
        }
        throw error;
    }
}
