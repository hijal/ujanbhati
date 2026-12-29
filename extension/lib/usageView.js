import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {formatBytes} from './format.js';
import {barHeights} from './usage.js';

const GRAPH_HEIGHT = 72;
const PERIODS = [['today', 'Today'], ['week', 'This week'], ['month', 'This month']];

function describeDay({date, rx, tx}) {
    const day = date.toLocaleDateString(undefined, {weekday: 'short', day: 'numeric', month: 'short'});
    return `${day}:  ↓ ${formatBytes(rx)}  ↑ ${formatBytes(tx)}`;
}

// The table headings also act as the graph legend.
export const UsageView = GObject.registerClass(
class UjanbhatiUsageView extends St.BoxLayout {
    _init() {
        super._init({
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
            style_class: 'ujanbhati-usage',
        });

        this.add_child(this._buildTable());
        this._graph = new St.BoxLayout({x_expand: true});
        this._graph.layout_manager.homogeneous = true;
        this.add_child(this._graph);
        this._caption = new St.Label({style_class: 'ujanbhati-caption', x_align: Clutter.ActorAlign.CENTER});
        this.add_child(this._caption);
    }

    _buildTable() {
        const layout = new Clutter.GridLayout();
        const table = new St.Widget({
            layout_manager: layout,
            x_expand: true,
        });

        layout.attach(this._buildHeading('Download', 'ujanbhati-download'), 1, 0, 1, 1);
        layout.attach(this._buildHeading('Upload', 'ujanbhati-upload'), 2, 0, 1, 1);
        layout.attach(this._buildHeading('Total'), 3, 0, 1, 1);

        this._cells = {};
        PERIODS.forEach(([period, title], index) => {
            const row = index + 1;
            layout.attach(new St.Label({text: title, style_class: 'ujanbhati-cell', x_expand: true}), 0, row, 1, 1);
            this._cells[period] = ['', '', 'ujanbhati-total'].map((style, column) => {
                const cell = new St.Label({
                    style_class: `ujanbhati-cell ujanbhati-number ${style}`,
                    x_align: Clutter.ActorAlign.END,
                });
                layout.attach(cell, column + 1, row, 1, 1);
                return cell;
            });
        });
        return table;
    }

    _buildHeading(text, swatchStyle = null) {
        const heading = new St.BoxLayout({
            style_class: 'ujanbhati-cell ujanbhati-number ujanbhati-heading',
            x_align: Clutter.ActorAlign.END,
        });
        if (swatchStyle) {
            heading.add_child(new St.Widget({
                style_class: `ujanbhati-swatch ${swatchStyle}`,
                y_align: Clutter.ActorAlign.CENTER,
            }));
        }
        heading.add_child(new St.Label({text}));
        return heading;
    }

    update(summary) {
        for (const [period] of PERIODS) {
            const {rx, tx} = summary[period];
            [rx, tx, rx + tx].forEach((amount, column) => {
                this._cells[period][column].text = formatBytes(amount);
            });
        }

        this._graph.destroy_all_children();
        this._setCaption(null);
        const heights = barHeights(summary.lastDays, GRAPH_HEIGHT);
        summary.lastDays.forEach((day, index) => this._graph.add_child(this._buildDay(day, heights[index])));
    }

    _buildDay(day, heights) {
        const column = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'ujanbhati-day',
            reactive: true,
            track_hover: true,
            x_expand: true,
            accessible_name: describeDay(day),
        });

        const bar = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style: `height: ${GRAPH_HEIGHT + 2}px;`,
            x_align: Clutter.ActorAlign.CENTER,
        });
        bar.add_child(new St.Widget({y_expand: true}));
        if (heights.tx) {
            bar.add_child(new St.Widget({style_class: 'ujanbhati-bar ujanbhati-upload', style: `height: ${heights.tx}px;`}));
        }
        if (heights.rx && heights.tx) {
            bar.add_child(new St.Widget({style: 'height: 2px;'}));
        }
        if (heights.rx) {
            bar.add_child(new St.Widget({style_class: 'ujanbhati-bar ujanbhati-download', style: `height: ${heights.rx}px;`}));
        }

        column.add_child(bar);
        column.add_child(new St.Label({
            text: day.date.toLocaleDateString(undefined, {weekday: 'short'}),
            style_class: 'ujanbhati-day-label',
            x_align: Clutter.ActorAlign.CENTER,
        }));
        column.connect('notify::hover', () => this._setCaption(column.hover ? day : null));
        return column;
    }

    _setCaption(day) {
        this._caption.text = day ? describeDay(day) : 'Last 7 days';
    }
});
