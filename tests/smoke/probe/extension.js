import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

export default class ProbeExtension extends Extension {
    enable() {
        // Allows org.gnome.Shell.Eval. Never install this extension in a real session.
        global.context.unsafe_mode = true;
    }

    disable() {
        global.context.unsafe_mode = false;
    }
}
