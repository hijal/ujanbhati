# Ujanbhati · উজানভাটি

**Ujan** (উজান) is upstream, **bhati** (ভাটি) is downstream.

Live download and upload speed in the GNOME top bar. Click it to see how much data you used today, this week and this month, with a graph of the last 7 days.

Works on GNOME Shell 50 (Ubuntu 26.04).

## Install

Usage totals come from [vnStat](https://humdi.net/vnstat/), which counts in the background, even while the screen is locked:

```bash
sudo apt install vnstat
sudo systemctl enable --now vnstat
```

Then install the extension:

```bash
git clone https://github.com/hijal/ujanbhati.git
cd ujanbhati
npm run install-extension
```

Log out and back in, then turn it on:

```bash
gnome-extensions enable ujanbhati@hijal
```

## Good to know

- vnStat starts counting when you install it. Earlier usage cannot be recovered.
- vnStat saves every 5 minutes, so the totals run slightly behind. The menu shows when they were last updated.
- All traffic on the interface is counted, including file transfers inside your home network.
- 1 GB here is 1000 MB. The `vnstat` command shows GiB (1024 MiB), so its numbers look about 7% smaller for the same amount of data.

The network interface, first day of the week and update interval can be changed under Settings in the menu.

## Development

```bash
npm test            # logic, runs in Node
npm run test:smoke  # the real extension in a private, headless GNOME Shell
```

The logic in `extension/lib` is kept free of GNOME imports so that Node can test it. Only `system.js` and `usageView.js` need GNOME.

To save screenshots during the smoke test, set `UJANBHATI_SCREENSHOT_DIR` to a folder.
