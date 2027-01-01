import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {chooseInterface, isPhysical, isUsable} from './interfaces.js';
import {UsageError, errorFromOutput, parseVnstat} from './usage.js';

const NET_DIR = '/sys/class/net';
const DAYS_TO_READ = '40';

Gio._promisify(Gio.File.prototype, 'load_contents_async');
Gio._promisify(Gio.File.prototype, 'enumerate_children_async');
Gio._promisify(Gio.FileEnumerator.prototype, 'next_files_async');
Gio._promisify(Gio.FileEnumerator.prototype, 'close_async');
Gio._promisify(Gio.Subprocess.prototype, 'communicate_utf8_async');

async function readText(path, cancellable) {
    const [contents] = await Gio.File.new_for_path(path).load_contents_async(cancellable);
    return new TextDecoder().decode(contents).trim();
}

// An interface removed while it is being read can fail with several different errors, not only NOT_FOUND.
function isInterfaceGone(error) {
    return error instanceof GLib.Error && !error.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED);
}

async function listLinks(cancellable) {
    const files = await Gio.File.new_for_path(NET_DIR).enumerate_children_async(
        'standard::name,standard::is-symlink,standard::symlink-target',
        Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, GLib.PRIORITY_DEFAULT, cancellable);
    try {
        const infos = await files.next_files_async(1000, GLib.PRIORITY_DEFAULT, cancellable);
        return infos
            .filter(info => info.get_is_symlink())
            .map(info => ({name: info.get_name(), physical: isPhysical(info.get_symlink_target())}))
            .sort((a, b) => a.name < b.name ? -1 : 1);
    } finally {
        await files.close_async(GLib.PRIORITY_DEFAULT, null);
    }
}

export async function listInterfaces(cancellable = null) {
    const usable = [];
    for (const {name, physical} of await listLinks(cancellable)) {
        try {
            const uevent = await readText(`${NET_DIR}/${name}/uevent`, cancellable);
            if (isUsable({name, physical, uevent})) {
                const up = await readText(`${NET_DIR}/${name}/operstate`, cancellable) === 'up';
                usable.push({name, physical, up});
            }
        } catch (error) {
            if (!isInterfaceGone(error)) {
                throw error;
            }
        }
    }
    return usable;
}

export async function detectInterface(cancellable) {
    const interfaces = await listInterfaces(cancellable);
    return chooseInterface(await readText('/proc/net/route', cancellable), interfaces);
}

export async function readCounters(iface, cancellable) {
    try {
        const rx = await readText(`${NET_DIR}/${iface}/statistics/rx_bytes`, cancellable);
        const tx = await readText(`${NET_DIR}/${iface}/statistics/tx_bytes`, cancellable);
        return {iface, rx: Number(rx), tx: Number(tx), timeUs: GLib.get_monotonic_time()};
    } catch (error) {
        if (isInterfaceGone(error)) {
            return null;
        }
        throw error;
    }
}

export async function readUsage(iface, cancellable) {
    const vnstat = GLib.find_program_in_path('vnstat');
    if (!vnstat) {
        throw new UsageError('Install vnStat to see your data usage:\nsudo apt install vnstat');
    }

    const process = Gio.Subprocess.new(
        [vnstat, '-i', iface, '--json', 'd', DAYS_TO_READ],
        Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_MERGE);
    const [output] = await process.communicate_utf8_async(null, cancellable);
    if (!process.get_successful()) {
        throw errorFromOutput(output, iface);
    }
    return parseVnstat(output, iface);
}
