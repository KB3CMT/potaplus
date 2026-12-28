# POTA Plus

A Chrome extension that adds hunter tools on [pota.app](https://pota.app/): QSY, logging via ham-apps-proxy, region-filter presets, n-fer auto-fill, ADIF STATE/DXCC, keyboard hunt mode, needed-spot alerts, and optional live stats (band/mode/source mix, award progress, session metrics). New Spots visuals stay behind Options toggles so the page stays uncluttered.

POTAPlus was originally written by David Westbrook, K2DW. This repository is the getontheair.app build.

**Install:** https://getontheair.app/guide/software/potaplus/

Download the zip, unzip it, and Load unpacked on the `potaplus` folder that contains `manifest.json`. See `releases/INSTALL.txt`.

QSY and logging on Windows go through [ham-apps-proxy](ham-apps-proxy/) (K2DW lineage; source 1.09.01, last packed exe 1.08.03), a local HTTP proxy on port 8073. The 1.12.x extension talks the 1.08.x URL paths, so a new proxy still serves existing installs and a new extension still talks to 1.08.03.
