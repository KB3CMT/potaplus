import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(root, 'include/potaplus-util.js'), 'utf8');
const proxySrc = fs.readFileSync(path.join(root, 'include/potaplus-proxy.js'), 'utf8');
const ctx = {
  console,
  chrome: { runtime: { sendMessage() {}, lastError: null, getURL: () => '' } },
  document: {
    cookie: '',
    querySelector() { return null; },
    querySelectorAll() { return []; },
    getElementById() { return null; },
    addEventListener() {},
    documentElement: { classList: { contains() { return false; } } },
    body: { classList: { contains() { return false; } } },
  },
  window: {
    addEventListener() {},
    localStorage: { getItem() { return null; } },
    sessionStorage: { getItem() { return null; } },
  },
  location: { hostname: 'pota.app', pathname: '/', href: 'https://pota.app/' },
  setTimeout,
  clearTimeout,
};
ctx.fetch = function(){ return Promise.reject(new Error('no fetch')); };
vm.createContext(ctx);
vm.runInContext(src, ctx);
const statsSrc = fs.readFileSync(path.join(root, 'include/potaplus-stats.js'), 'utf8');
vm.runInContext(statsSrc, ctx);
vm.runInContext(proxySrc, ctx);

const fail = [];
function eq(name, got, want) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g !== w) fail.push(`${name}: got ${g} expected ${w}`);
}

eq('isPotaHost pota.app', ctx.isPotaHost(), true);
ctx.location.hostname = 'next.pota.app';
eq('isPotaHost rejects next.pota.app', ctx.isPotaHost(), false);
ctx.location.hostname = 'dev.pota.app';
eq('isPotaHost dev.pota.app', ctx.isPotaHost(), true);
ctx.location.hostname = 'www.pota.app';
eq('isPotaHost rejects www.pota.app', ctx.isPotaHost(), false);
ctx.location.hostname = 'pota.app';
eq('nfer ignores location codes', ctx.nferParkRefs('K-1001', 'US-CO,US-UT', ''), []);
eq(
  'nfer from 2-fer comment',
  ctx.nferParkRefs('US-0064', 'US-VA', '2-fer: US-0064 US-4556'),
  ['US-4556']
);
eq('strip leading ref only', ctx.stripLeadingParkRef('US-0064 Shenandoah National Park'), 'Shenandoah National Park');
eq('normalize keeps full name', ctx.normalizeParkName('Shenandoah National Park', false), 'Shenandoah National Park');
eq('normalize strips ref', ctx.normalizeParkName('US-0064 Shenandoah National Park', false), 'Shenandoah National Park');
eq('highlight needs a list', ctx.shouldHighlightUnhuntedRegion(null), false);
eq('highlight with list', ctx.shouldHighlightUnhuntedRegion([]), true);
eq('loose parent main', ctx.isLoosePotaPlusParent({ tagName: 'MAIN', id: '', classList: { contains() { return false; } } }), true);
eq('header-actions not loose', ctx.isLoosePotaPlusParent({ tagName: 'SPAN', id: '', classList: { contains() { return false; } } }), false);
eq('main-content id is loose', ctx.isLoosePotaPlusParent({ tagName: 'MAIN', id: 'main-content', classList: { contains() { return false; } } }), true);
eq('parked parent', ctx.isParkedPotaPlusParent({ id: 'potaplus_park' }), true);
eq('not parked', ctx.isParkedPotaPlusParent({ id: 'potaplus_widgets' }), false);

const grow = {
  tagName: 'DIV',
  id: '',
  classList: { contains() { return false; } },
  parentElement: { tagName: 'DIV', id: '', classList: { contains() { return false; } } },
  child: null,
  appendChild(c) { this.child = c; c.parentElement = this; return c; },
};
const stripHost = { id: 'potaplus_infostrip', parentElement: null };
eq('attach refuses none', ctx.attachPotaPlusHost(stripHost, { el: grow, mode: 'none' }), false);
eq('attach refuses fallback', ctx.attachPotaPlusHost(stripHost, { el: grow, mode: 'fallback' }), false);
eq('attach refuses main', ctx.attachPotaPlusHost(stripHost, {
  el: { tagName: 'MAIN', id: 'main-content', classList: { contains() { return false; } } },
  mode: 'inside-grow',
}), false);
eq('attach inside-grow', ctx.attachPotaPlusHost(stripHost, { el: grow, mode: 'inside-grow' }), true);
eq('strip parent is grow', stripHost.parentElement === grow, true);

const prevDoc = ctx.document;
const panel = { id: 'panel', className: 'pota-panel', querySelector() { return { id: 'ha' }; } };
ctx.document = {
  ...prevDoc,
  querySelector(sel) {
    if (sel === 'main .pota-panel' || sel === '.pota-panel') return panel;
    if (sel === '.mobile-header-actions') return null;
    if (sel === '.header-actions') return { id: 'ha', tagName: 'SPAN', classList: { contains() { return false; } } };
    return null;
  },
  getElementById() { return null; },
};
eq('controls open with pota-panel', ctx.spotsControlsOpen(), true);
eq('toolbar anchor uses header-actions', ctx.findSpotsToolbarAnchor().mode, 'next-actions');
eq('widget anchor after panel', ctx.findSpotsWidgetAnchor().mode, 'after-panel');
eq('info strip prefers grow', (panel.querySelector = (s) => (s.indexOf('flex-grow-1') !== -1 ? grow : null)) && ctx.findSpotsInfoStripAnchor().mode, 'inside-grow');

ctx.document = {
  ...prevDoc,
  querySelector() { return null; },
  getElementById() { return null; },
};
eq('controls closed when header unmounted', ctx.spotsControlsOpen(), false);
eq('toolbar anchor none without header', ctx.findSpotsToolbarAnchor().mode, 'none');
eq('widget anchor none without panel', ctx.findSpotsWidgetAnchor().el, null);
eq('info strip none without panel', ctx.findSpotsInfoStripAnchor().mode, 'none');

ctx.document = {
  ...prevDoc,
  querySelector(sel) { return sel === '.mobile-header-actions' ? { id: 'm' } : null; },
  getElementById() { return null; },
};
eq('controls open on mobile header', ctx.spotsControlsOpen(), true);
ctx.document = prevDoc;
const combo = { tagName: 'DIV', isContentEditable: false, closest(sel) { return sel.indexOf('combobox') !== -1 ? this : null; } };
eq('typing combobox', ctx.isTypingTarget(combo), true);
eq(
  'nfer from comma park refs',
  ctx.nferParkRefs('K-1001', 'K-2002,K-3003', ''),
  ['K-2002', 'K-3003']
);
eq(
  'nfer from Also and extra text',
  ctx.nferParkRefs('K-1001', 'US-CO', '{Also: K-2222, K-3333} plus K-1001'),
  ['K-2222', 'K-3333']
);
eq('nfer caps at 4 extras', ctx.nferParkRefs('K-1001', 'K-2002,K-3003,K-4004,K-5005,K-6006', '').length, 4);
eq('normalize code', ctx.normalizeLocationCode('US-FL'), 'US-FL');
eq('normalize name (code)', ctx.normalizeLocationCode('Virginia (US-VA)'), 'US-VA');
eq('normalize plus-n', ctx.normalizeLocationCode('GB-HAM, + 1'), 'GB-HAM');
eq('normalize comma list', ctx.normalizeLocationCode('GB-HAM,GB-POR'), 'GB-HAM');
eq('normalize empty', ctx.normalizeLocationCode(''), '');
eq('theme class light default', ctx.potaThemeClass(), 'v-theme--light');
eq('proxy success 0 is failure', ctx.proxyJsonIndicatesFailure({ success: 0 }), true);
eq('proxy success false is failure', ctx.proxyJsonIndicatesFailure({ success: false }), true);
eq('proxy success 1 is ok', ctx.proxyJsonIndicatesFailure({ success: 1 }), false);
eq('proxy empty body is ok', ctx.proxyJsonIndicatesFailure(null), false);

const feed = {
  K2DW: {
    'K-1001': {
      locationDesc: 'US-VA',
      comments: [
        { frequency: '14074.0', locationDesc: 'US-VA' },
        { frequency: '7200', locationDesc: 'US-MD' },
      ],
    },
  },
};
eq('feed location by ref', ctx.locationDescFromSpotsFeed(feed, 'k2dw', 'K-1001', ''), 'US-VA');
eq('feed location prefers freq', ctx.locationDescFromSpotsFeed(feed, 'K2DW', 'K-1001', '7200.0'), 'US-MD');
eq('feed location missing', ctx.locationDescFromSpotsFeed(feed, 'K2DW', 'K-9999', '14074'), '');
eq(
  'feed location from locMap',
  ctx.locationDescFromSpotsFeed({}, 'N0CALL', 'K-2', '14074', { 'N0CALL|K-2|14074': 'Virginia (US-VA)' }),
  'US-VA'
);
eq('multi comma', ctx.locationDescLooksMulti('GB-HAM,GB-POR'), true);
eq('multi plus-n', ctx.locationDescLooksMulti('GB-HAM, + 1'), true);
eq('single loc not multi', ctx.locationDescLooksMulti('US-VA'), false);
eq(
  'spot post omits single-location',
  ctx.spotLocationDescForPost({ locationDesc: 'US-VA' }, { locationDesc: 'US-VA' }),
  ''
);
eq(
  'spot post copies active multi from feed',
  ctx.spotLocationDescForPost({ locationDesc: 'GB-HAM' }, { locationDesc: 'GB-HAM,GB-POR' }),
  'GB-HAM'
);
eq(
  'spot post omits multi with no live loc',
  ctx.spotLocationDescForPost({}, { locationDesc: 'GB-HAM,GB-POR' }),
  ''
);
eq('table row', ctx.isTableSpotRow({ tagName: 'TR', cells: [] }), true);
eq('popup not table row', ctx.isTableSpotRow({ tagName: 'DIV' }), false);

const popup = {
  nodeType: 1,
  tagName: 'DIV',
  className: 'spot-popup__spot',
  matches(sel) { return sel === '.spot-popup__spot'; },
  closest() { return null; },
  querySelector(sel) { return sel.indexOf('ext-slot') !== -1 ? { id: 'freq' } : null; },
  getAttribute() { return ''; },
};
eq('popup host is itself', ctx.extSpotInjectionHost(popup), popup);
const dialogSlot = {
  nodeType: 1,
  tagName: 'SPAN',
  matches() { return false; },
  getAttribute(n) { return n === 'ext-slot' ? 'freq' : ''; },
  closest(sel) {
    if (sel === '.spot-popup__spot' || sel.indexOf('ext-spot') !== -1 || sel.indexOf('data-spot-activator') !== -1) return null;
    if (sel === '.v-card') return { id: 'detail-card' };
    return null;
  },
};
eq('dialog slot climbs to card', ctx.extSpotInjectionHost(dialogSlot) && ctx.extSpotInjectionHost(dialogSlot).id, 'detail-card');
eq('own log dialog skipped', ctx.isPotaPlusOwnHost({ closest(sel) { return sel.indexOf('potaplus_log_dialog') !== -1 ? this : null; } }), true);
eq(
  'extra parks from otherReferences',
  ctx.spotExtraParkRefs({ reference: 'US-7879', otherReferences: 'US-4646,US-4559' }, 'US-7879'),
  ['US-4646', 'US-4559']
);
eq(
  'extra parks from otherParks objects',
  ctx.spotExtraParkRefs({ otherParks: [{ reference: 'US-0720' }] }, 'US-4577'),
  ['US-0720']
);
eq('extra parks skip primary', ctx.spotExtraParkRefs({ otherReferenceList: ['US-7879', 'US-4646'] }, 'US-7879'), ['US-4646']);

const headerPanel = {
  nodeType: 1,
  matches(sel) { return String(sel).indexOf('.pota-panel') !== -1; },
  querySelector() { return null; },
};
eq(
  'header unmount affects spots',
  ctx.mutationsAffectSpots([{ type: 'childList', addedNodes: [], removedNodes: [headerPanel] }]),
  true
);
const parked = { id: 'potaplus_park', child: null, appendChild(c) { this.child = c; c.parentElement = this; return c; } };
const origDoc2 = ctx.document;
ctx.document = {
  ...origDoc2,
  getElementById(id) { return id === 'potaplus_park' ? parked : null; },
  createElement() { return parked; },
  documentElement: { appendChild() {} },
  body: { appendChild() {} },
};
const toolbarEl = { id: 'potaplus_toolbar', style: {}, parentElement: { tagName: 'SPAN', id: 'ha', classList: { contains() { return false; } } } };
ctx.parkPotaPlusNode(toolbarEl);
eq('park always moves out of header-actions', toolbarEl.parentElement === parked, true);
eq('parked display none', toolbarEl.style.display, 'none');
ctx.document = origDoc2;

const ny = ctx.adifGeoFromRegion('US-NY');
eq('NY dxcc', ny && ny.dxcc, 291);
eq('NY state', ny && ny.state, 'NY');
const ak = ctx.adifGeoFromRegion('US-AK');
eq('AK dxcc exception', ak && ak.dxcc, 6);
eq('AK no state overwrite of KH6/KL7 style', ak && ak.state, '');
const on = ctx.adifGeoFromRegion('CA-ON');
eq('ON ve_prov', on && on.ve_prov, 'ON');
eq('ON dxcc', on && on.dxcc, 1);
const de = ctx.adifGeoFromRegion('DE-HE');
eq('DE dxcc', de && de.dxcc, 230);

let fields = ctx.appendAdifGeoFields('', 'US-NY');
eq('append STATE', /STATE=NY/.test(fields), true);
eq('append DXCC', /DXCC=291/.test(fields), true);
eq('no overwrite STATE', ctx.appendAdifGeoFields('&STATE=ME', 'US-NY').indexOf('STATE=NY'), -1);

eq('US preset hides EU', ctx.regionPresetHideMap('us', ['US-NY', 'DE-HE', 'G-ENG'], null)['DE-HE'], true);
eq('US preset keeps US', ctx.regionPresetHideMap('us', ['US-NY', 'DE-HE'], null)['US-NY'], undefined);
eq('EU preset keeps DE', ctx.regionMatchesPreset('eu', 'DE-HE', null), true);
eq('EU preset drops US', ctx.regionMatchesPreset('eu', 'US-NY', null), false);
eq(
  'needed-only hides hunted',
  ctx.regionMatchesPreset('needed', 'US-NY', [{ locationDesc: 'US-NY' }]),
  false
);
eq(
  'needed-only keeps new',
  ctx.regionMatchesPreset('needed', 'US-AK', [{ locationDesc: 'US-NY' }]),
  true
);
eq('needed-only unknown lists show', ctx.regionMatchesPreset('needed', 'US-NY', null), true);

eq('user key signed out', ctx.userFilterKey(''), '_signedout');
eq('user key call', ctx.userFilterKey('kb3cmt'), 'KB3CMT');

const now = Date.now();
eq(
  'legacy hunter cache is stale',
  ctx.hunterCacheFresh({ updated: now, data: [{ reference: 'K-1' }] }, 'KB3CMT', 20),
  false
);
eq(
  'other callsign hunter cache is stale',
  ctx.hunterCacheFresh({ updated: now, callsign: 'K2DW', data: [{ reference: 'K-1' }] }, 'KB3CMT', 20),
  false
);
eq(
  'matching hunter cache is fresh',
  ctx.hunterCacheFresh({ updated: now, callsign: 'KB3CMT', data: [{ reference: 'K-1' }] }, 'kb3cmt', 20),
  true
);
eq('empty hunter cache is stale', ctx.hunterCacheFresh(null, 'KB3CMT', 20), false);
const payload = ctx.hunterCachePayload('kb3cmt', [{ reference: 'K-2' }]);
eq('payload callsign', payload.callsign, 'KB3CMT');
eq('payload data', payload.data[0].reference, 'K-2');
eq('escape html', ctx.escapeHtml('<img src=x onerror=alert(1)>'), '&lt;img src=x onerror=alert(1)&gt;');
eq('escape quote', ctx.escapeHtml('US-"NY"'), 'US-&quot;NY&quot;');

const older = { dateGranted: '2026-01-01T00:00:00', awardName: 'Hunter 1', badgeNum: 1 };
const newer = { dateGranted: '2026-03-01T00:00:00', awardName: 'Hunter 3', badgeNum: 3, endorsements: 'PHONE' };
const sameDay = { dateGranted: '2026-01-01T12:00:00', awardName: 'Hunter 1b', badgeNum: 2 };
eq('award id stable', ctx.earnedAwardId(older), ctx.earnedAwardId({ dateGranted: '2026-01-01T00:00:00', awardName: 'Hunter 1', badgeNum: 1 }));
eq('empty last-seen is not new', ctx.filterNewEarnedAwards([older, newer], {}).length, 0);
const seeded = ctx.snapshotAwardsLastSeen([older]);
eq('seed has date', !!seeded.date, true);
eq('seeded same list is not new', ctx.filterNewEarnedAwards([older], seeded).length, 0);
eq('newer than last-seen counts', ctx.filterNewEarnedAwards([older, newer], seeded).map(ctx.earnedAwardId), [ctx.earnedAwardId(newer)]);
eq('same-day unseen id counts', ctx.filterNewEarnedAwards([older, sameDay], seeded).length, 1);
eq('chip zero', ctx.awardsChipLabel(0), 'Awards');
eq('chip n', ctx.awardsChipLabel(3), 'New awards (3)');
const hist = Array.from({ length: 12 }, (_, i) => ({ dateGranted: '2026-01-' + String(i + 1).padStart(2, '0'), awardName: 'A' + i }));
eq('history cap 10', ctx.sliceAwardsHistory(hist, 10).visible.length, 10);
eq('history remaining', ctx.sliceAwardsHistory(hist, 10).remaining, 2);
eq('show more reveals rest', ctx.sliceAwardsHistory(hist, 20).remaining, 0);
eq('panel default closed', ctx.awardsPanelOpenForUser({}, 'KB3CMT'), false);
eq('panel open stored', ctx.awardsPanelOpenForUser(ctx.setAwardsPanelOpenMap({}, 'kb3cmt', true), 'KB3CMT'), true);
eq('last-seen per callsign', ctx.awardsLastSeenForUser(ctx.setAwardsLastSeenMap({}, 'kb3cmt', seeded), 'KB3CMT').ids.length > 0, true);

const input = { tagName: 'INPUT', isContentEditable: false, closest() { return null; } };
eq('typing input', ctx.isTypingTarget(input), true);
eq('typing button', ctx.isTypingTarget({ tagName: 'BUTTON', isContentEditable: false, closest() { return null; } }), false);
eq('typing body', ctx.isTypingTarget({ tagName: 'BODY', isContentEditable: false, closest() { return null; } }), false);

const atno = ctx.potaplusSpotAlertKind('K-9', 'US-AK', [], []);
eq('empty hunter lists are all needed', atno, 'atno+region');
eq('unloaded lists no kind', ctx.potaplusSpotAlertKind('K-9', 'US-AK', null, null), null);
eq(
  'worked park + hunted region quiet',
  ctx.potaplusSpotAlertKind('K-1', 'US-NY', [{ reference: 'K-1' }], [{ locationDesc: 'US-NY' }]),
  null
);

const seen = {};
const seed = ctx.potaplusSpotAlertDecide({
  enabled: true, mute: false, throttleSec: 15, lastTs: 0, now: 1000, seeded: false, seen, key: 'A', kind: 'atno',
});
eq('first paint seeds', seed.reason, 'seed');
seen.A = true;
eq(
  'dup blocked',
  ctx.potaplusSpotAlertDecide({
    enabled: true, mute: false, throttleSec: 15, lastTs: 0, now: 2000, seeded: true, seen, key: 'A', kind: 'atno',
  }).reason,
  'dup'
);
eq(
  'throttle marks',
  ctx.potaplusSpotAlertDecide({
    enabled: true, mute: false, throttleSec: 15, lastTs: 9000, now: 10000, seeded: true, seen: {}, key: 'B', kind: 'region',
  }).reason,
  'throttle'
);
const fire = ctx.potaplusSpotAlertDecide({
  enabled: true, mute: true, throttleSec: 15, lastTs: 0, now: 20000, seeded: true, seen: {}, key: 'C', kind: 'atno',
});
eq('fire muted', fire.alert && fire.beep === false, true);
eq('opt-in off', ctx.potaplusSpotAlertDecide({ enabled: false, kind: 'atno', key: 'D' }).reason, 'off');

const opts = ctx.setOptionsDefaults({});
eq('alerts default off', opts.enableSpotAlerts, false);
eq('presets default on', opts.enableRegionPresets, true);
eq('throttle default', opts.spotAlertThrottleSec, 15);
eq('mix strip default off', opts.enableSpotMixStrip, false);
eq('freshness default off', opts.enableSpotFreshness, false);
eq('live distance default off', opts.enableLiveDistance, false);
eq('near-award default off', opts.enableNearAwardHints, false);
eq('session bar default off', opts.enableSessionBar, false);
eq('expanded awards default on', opts.enableExpandedAwards, true);

const migrated = ctx.migrateStoredOptions({
  loggingConfig: { parkNumADIFField: 'APP_DXKeeper_User_Defined_0', additionalADIFFields: {} }
});
eq('schema version', migrated._schemaVersion, 2);
eq('park field deprecated', String(migrated.loggingConfig.parkNumADIFField).indexOf('__DEPRECATED__') === 0, true);
eq('park field copied', migrated.loggingConfig.additionalADIFFields.APP_DXKeeper_User_Defined_0, '%PARKREF%');
const already = ctx.migrateStoredOptions({
  _schemaVersion: 2,
  loggingConfig: { parkNumADIFField: '__DEPRECATED__,APP_X', additionalADIFFields: { APP_X: '%PARKREF%' } }
});
eq('idempotent schema', already._schemaVersion, 2);
eq('idempotent extra fields', already.loggingConfig.additionalADIFFields.APP_X, '%PARKREF%');

eq('qsy methods', ctx.PotaPlusProxy.qsyMethods().sort(), ['aclog', 'commander', 'logger32', 'omnirig']);
eq('log methods', ctx.PotaPlusProxy.loggingMethods().sort(), ['aclog', 'dxkeeper', 'log4om', 'logger32', 'qrz']);
eq('rotor methods', ctx.PotaPlusProxy.rotorMethods(), ['pst']);

const qsyCfg = { proto: 'http', host: 'localhost', port: 8073, method: 'commander' };
eq(
  'commander qsy path',
  ctx.PotaPlusProxy.buildQsy(qsyCfg, { freq: '14074', mode: 'USB' }).url,
  'http://localhost:8073/dxlab/commander/CmdSetFreqMode?xcvrfreq=14074&xcvrmode=USB&preservesplitanddual=N'
);
eq(
  'omnirig qsy hz',
  ctx.PotaPlusProxy.buildQsy({ ...qsyCfg, method: 'omnirig' }, { freq: 7200, mode: 'LSB' }).url,
  'http://localhost:8073/omnirig/qsy?freq=7200000&mode=LSB'
);
eq(
  'logger32 qsy',
  ctx.PotaPlusProxy.buildQsy({ ...qsyCfg, method: 'logger32' }, { freq: '14074', mode: 'CW' }).url,
  'http://localhost:8073/logger32/qsy?APP_SET_FREQ_MODE=14074|CW'
);
const aclogOfficial = ctx.PotaPlusProxy.buildQsy({ ...qsyCfg, method: 'aclog' }, { freq: 14074, mode: 'USB', logmode: 'SSB' });
eq('aclog official chain length', aclogOfficial.chain.length, 4);
eq('aclog official first', aclogOfficial.chain[0].url.indexOf('/aclog/changemode?value=USB') !== -1, true);
const aclogDan = ctx.PotaPlusProxy.buildQsy({ ...qsyCfg, method: 'aclog', aclogProxy: 'wd4dan' }, { freq: 14074, mode: 'CW', logmode: 'CW' });
eq('aclog wd4dan uses query keys', /\/aclog\/\?01%3A/.test(aclogDan.url), true);
eq('aclog wd4dan settle', !!aclogDan.later, true);

const logSpot = {
  freq: 14074,
  band: '20M',
  mode: 'CW',
  park_num: 'K-1001',
  park_region: 'US-VA',
  park_name: 'Test Park',
  parkInfo: { grid6: 'FM18av', grid4: 'FM18' },
  mycall: 'KB3CMT'
};
const logOpts = {
  enableAdifGeo: true,
  loggingConfig: {
    proto: 'http', host: 'localhost', port: 8073, method: 'dxkeeper',
    additionalADIFFields: {}, target_host: '', target_port: ''
  }
};
const dxk = ctx.PotaPlusProxy.buildLog(logOpts, logSpot);
eq('dxkeeper log path', dxk.url.indexOf('http://localhost:8073/dxlab/dxkeeper/log?CALL=__CALL__') === 0, true);
eq('dxkeeper ping', dxk.ping_url, 'http://localhost:8073/dxlab/dxkeeper/ping?');
eq('dxkeeper freq mhz', /FREQ=14\.074/.test(dxk.url), true);
eq('dxkeeper geo STATE', /STATE=VA/.test(dxk.url), true);
const l4 = ctx.PotaPlusProxy.buildLog({ ...logOpts, loggingConfig: { ...logOpts.loggingConfig, method: 'log4om' } }, logSpot);
eq('log4om path', l4.url.indexOf('/log4om/log?') !== -1, true);
eq('log4om ping', l4.ping_url.indexOf('/log4om/ping?') !== -1, true);
eq('log4om parks placeholder', l4.url.indexOf('APP_L4ONG_QSO_AWARD_REFERENCES=__LOG4OM_PARKS__') !== -1, true);
const l32 = ctx.PotaPlusProxy.buildLog({ ...logOpts, loggingConfig: { ...logOpts.loggingConfig, method: 'logger32' } }, logSpot);
eq('logger32 log path', l32.url.indexOf('/logger32/log?') !== -1, true);
const acOff = ctx.PotaPlusProxy.buildLog({ ...logOpts, loggingConfig: { ...logOpts.loggingConfig, method: 'aclog' } }, logSpot);
eq('aclog official updateandlog', acOff.url.indexOf('/aclog/updateandlog?CALL=__CALL__') !== -1, true);
eq('aclog no ping', !acOff.ping_url, true);
const acDan = ctx.PotaPlusProxy.buildLog({
  ...logOpts,
  loggingConfig: { ...logOpts.loggingConfig, method: 'aclog', aclogProxy: 'wd4dan' }
}, logSpot);
eq('aclog wd4dan log keys', /\/aclog\/\?01%3A/.test(acDan.url), true);
const qrz = ctx.PotaPlusProxy.buildLog({ ...logOpts, loggingConfig: { ...logOpts.loggingConfig, method: 'qrz' } }, logSpot);
eq('qrz is query only', qrz.url.indexOf('CALL=__CALL__') === 0, true);
eq(
  'pst rotor',
  ctx.PotaPlusProxy.buildRotor({ proto: 'http', host: 'localhost', port: 8073, method: 'pst' }, 'FM18av').url,
  'http://localhost:8073/pst?QRA=FM18av'
);
eq('legacy ping delay', ctx.PotaPlusProxy.pingDelayMs(qsyCfg), 1000);
eq('target params', ctx.PotaPlusProxy.targetParams({ target_host: '192.168.1.5', target_port: '1100' }), '&__host=192.168.1.5&__port=1100');

eq('source RBN', ctx.classifySpotSource('RBN'), 'rbn');
eq('source pota.app', ctx.classifySpotSource('pota.app'), 'pota');
eq('source Ham2K', ctx.classifySpotSource('Ham2K Portable Logger'), 'logging');
eq('source HAMRS', ctx.classifySpotSource('HAMRS Pro/2.55.0'), 'logging');
eq('source POTACAT', ctx.classifySpotSource('POTACAT'), 'logging');
eq('source GT2', ctx.classifySpotSource('GT2'), 'logging');
eq('source other', ctx.classifySpotSource('APRS-foo'), 'other');
eq('band from 14074', ctx.bandFromFrequencyKhz('14074'), '20M');
eq('band key 20m', ctx.normalizeBandKey('20m'), '20M');

const mixSpots = [
  { activator: 'K1A', reference: 'US-1', band: '20m', mode: 'FT8', source: 'RBN', frequency: '14074' },
  { activator: 'K1B', reference: 'US-2', band: '40M', mode: 'CW', source: 'pota.app', frequency: '7030' },
  { activator: 'K1C', reference: 'US-3', band: '20m', mode: 'SSB', source: 'Ham2K Logger', frequency: '14200' },
  { activator: 'K1D', reference: 'US-4', mode: 'FT8', source: 'POTACAT', frequency: '7074' },
];
const mix = ctx.summarizeSpotMix(mixSpots);
eq('mix total', mix.total, 4);
eq('mix 20M', mix.bands.find((b) => b.key === '20M').count, 2);
eq('mix rbn', mix.rbn, 1);
eq('mix logging', mix.sources.logging, 2);
eq('mix human', mix.human, 3);
const mixLabels = ctx.formatSpotMixStrip(mix);
eq('mix labels have RBN', /RBN 1/.test(mixLabels.sources), true);
eq('mix labels have 20M', /20M 2/.test(mixLabels.bands), true);

const attrMix = ctx.summarizeSpotMix([], {
  bands: { '40M': { 'CW/US-VA': 1, 'SSB/US-NY': 1 }, '20M': { 'FT8/US-VA': 1 } },
  modes: { CW: { '40M/US-VA': 1 } },
  sources: { RBN: 2, 'pota.app': 1 },
});
eq('attr mix 40M slots', attrMix.bands.find((b) => b.key === '40M').count, 2);
eq('attr mix rbn', attrMix.rbn, 2);

const tNow = Date.parse('2026-12-28T19:30:00Z');
const freshPile = ctx.spotFreshness({
  source: 'pota.app', expire: 1799, count: 16, hunterLastSpotTime: '2026-12-28T19:25:00',
}, tNow);
eq('pileup kind', freshPile.kinds.some((k) => k.kind === 'pileup'), true);
eq('pileup not expiring', freshPile.kinds.some((k) => k.kind === 'expiring'), false);
const freshExp = ctx.spotFreshness({ source: 'pota.app', expire: 90, count: 2, hunterLastSpotTime: '2026-12-28T19:29:00' }, tNow);
eq('expiring kind', freshExp.primary && freshExp.primary.kind, 'expiring');
const freshRbn = ctx.spotFreshness({ source: 'RBN', expire: 1700, count: 1, hunterLastSpotTime: null }, tNow);
eq('unconfirmed rbn', freshRbn.kinds.some((k) => k.kind === 'unconfirmed-rbn'), true);
eq('confirmed rbn not flagged', ctx.spotFreshness({
  source: 'RBN', expire: 1700, count: 3, hunterLastSpotTime: '2026-12-28T19:20:00',
}, tNow).kinds.some((k) => k.kind === 'unconfirmed-rbn'), false);

const snap = ctx.readSpotsSnapshot(JSON.stringify(mixSpots.map((s) => ({ ...s, count: 1, expire: 1000 }))));
eq('snap len', snap.length, 4);
eq('find by ref', ctx.findSpotSnapshot(snap, 'k1b', 'US-2', '7030').activator, 'K1B');

const home = ctx.maidenheadToLatLon('FN32bt');
eq('FN32 lat', home && home.lat > 42 && home.lat < 44, true);
eq('FN32 lon', home && home.lon < -73 && home.lon > -75, true);
const dist = ctx.spotDistanceBearing('FN32bt', { grid6: 'FM18av', latitude: 38.9, longitude: -77.0 });
eq('distance miles ballpark', dist && dist.mi > 250 && dist.mi < 450, true);
eq('bearing has label', dist && /mi/.test(dist.label) && /°/.test(dist.label), true);
eq('no grid no dist', ctx.spotDistanceBearing('', { grid6: 'FM18av' }), null);

eq('remaining 2', ctx.awardRemaining(18, 20), 2);
eq('is near 2', ctx.isNearAwardRemaining(2, 2), true);
eq('not near 0', ctx.isNearAwardRemaining(0, 2), false);
eq('not near 5', ctx.isNearAwardRemaining(5, 2), false);
const kilos = ctx.parseNearAwardProgress('kilos', { current: 1998, nextAwardLevel: 2000 });
eq('kilos remaining', kilos.remaining, 2);
const n1ccProg = ctx.parseNearAwardProgress('n1ccmultiband', [
  { reference: 'US-0064', bands: 5, nextAwardLevel: 6, name: 'Shenandoah' },
  { reference: 'US-0001', bands: 2, nextAwardLevel: 6 },
]);
eq('n1cc items', n1ccProg.items.length, 2);
const nearHits = ctx.nearAwardHitsForSpot(
  { activator: 'K1A', reference: 'US-0064', band: '40M' },
  [kilos, n1ccProg],
  2
);
eq('near kilos hits all', nearHits.some((h) => h.kind === 'kilos' && h.remaining === 2), true);
eq('near n1cc matches park', nearHits.some((h) => h.kind === 'n1ccmultiband' && h.remaining === 1), true);
eq('near n1cc skips far park', ctx.nearAwardHitsForSpot(
  { reference: 'US-0001' }, [n1ccProg], 2
).length, 0);
const opProg = ctx.parseNearAwardProgress('op2op', { items: [{ callsign: 'W1AW', current: 9, next: 10 }] });
eq('op2op match', ctx.nearAwardHitsForSpot({ activator: 'W1AW' }, [opProg], 2)[0].remaining, 1);

let sess = ctx.emptySessionState(1_000);
sess = ctx.recordSessionEvent(sess, { t: 1_000, type: 'qsy', band: '20M', mode: 'CW', park: 'US-1', region: 'US-VA', needed: true, newRegion: true });
sess = ctx.recordSessionEvent(sess, { t: 1_000 + 120_000, type: 'qsl', band: '20M', mode: 'CW', park: 'US-1', region: 'US-VA', needed: true, newRegion: true });
sess = ctx.recordSessionEvent(sess, { t: 1_000 + 240_000, type: 'spotlog', band: '40M', mode: 'SSB', park: 'US-2', region: 'US-MD', needed: false, newRegion: true });
const sm = ctx.computeSessionMetrics(sess, 1_000 + 360_000);
eq('session qsos', sm.qsos, 2);
eq('session qsy', sm.qsy, 1);
eq('session bands', sm.bandsWorked, ['20M', '40M']);
eq('scan efficiency 0.5', sm.scanEfficiency, 0.5);
eq('needed hit 0.5', sm.neededHitRate, 0.5);
eq('new region 1', sm.newRegionHitRate, 1);
eq('avg gap 120s', sm.avgGapMs, 120_000);
eq('bar has QSOs', /QSOs 2/.test(ctx.formatSessionBar(sm)), true);
const capped = ctx.recordSessionEvent(sess, { t: 9, type: 'qsy' }, { maxEvents: 2 });
eq('session cap', capped.events.length, 2);
const reset = ctx.resetSessionState(5_000);
eq('reset empty', reset.events.length, 0);
eq('reset started', reset.started, 5_000);

let tl = ctx.emptyBandTimeline();
tl = ctx.pushBandTimelineSample(tl, { t: 0, bands: { '20M': 4, '40M': 10 } }, { maxAgeMs: 1_000, maxSamples: 10 });
tl = ctx.pushBandTimelineSample(tl, { t: 200, bands: { '20M': 8, '40M': 9 } }, { maxAgeMs: 1_000, maxSamples: 10 });
tl = ctx.pushBandTimelineSample(tl, { t: 400, bands: { '20M': 12, '40M': 4 } }, { maxAgeMs: 1_000, maxSamples: 10 });
eq('20M opening', ctx.bandTimelineTrend(tl, '20M'), 'opening');
eq('40M closing', ctx.bandTimelineTrend(tl, '40M'), 'closing');
eq('15M quiet', ctx.bandTimelineTrend(tl, '15M'), 'quiet');
const aged = ctx.pushBandTimelineSample(tl, { t: 5_000, bands: { '20M': 1 } }, { maxAgeMs: 1_000, maxSamples: 10 });
eq('ring drops old', aged.samples.every((s) => s.t >= 4_000), true);
const tiny = ctx.pushBandTimelineSample({ samples: Array.from({ length: 5 }, (_, i) => ({ t: i, bands: {} })) }, { t: 6, bands: {} }, { maxSamples: 3, maxAgeMs: 1e9 });
eq('ring max samples', tiny.samples.length, 3);

const prevPace = { 'K1A|US-1': { count: 4, hunterLastSpotTime: '2026-12-28T19:00:00' } };
const pace = ctx.activatorPaceDelta(prevPace, { activator: 'K1A', reference: 'US-1', count: 9, hunterLastSpotTime: '2026-12-28T19:29:30' }, tNow);
eq('pace hot', pace.pace, 'hot');
eq('pace dCount', pace.dCount, 5);

eq('rarity unactivated', ctx.parkRaritySummary({ activations: 0, attempts: 2 }, {}, {}).rare, true);
eq('rarity qualifying', ctx.parkRaritySummary({ activations: 12, hasQualifyingActivation: 1 }, {}, {}).rare, false);
eq('firsts FTA', ctx.parkFirstsSummary({ firstActivator: 'N4EX', firstHunter: 'KK1W', uniqueHunters: 12 }).firstActivator, 'N4EX');
eq('band profile top', ctx.parkBandProfileSummary([{ band: '20M', count: 100 }, { band: '40M', count: 10 }, { band: '6M', count: 50 }], 2).map((r) => r.band), ['20M', '6M']);
const standing = ctx.activatorStandingSummary({
  hunter: { parks: 10, qsos: 20 }, activator: { activations: 3, parks: 2, qsos: 40 }, awards: 5, endorsements: 7, last_upload: '2026-12-11T00:44:05',
});
eq('standing awards', standing.awards, 5);
eq('standing last upload', standing.lastUpload, '2026-12-11T00:44:05');
eq('recent act', ctx.recentActivitySummary({ recent_activity: { activations: [{ date: '2026-01-01', reference: 'US-1', total: 19 }] } })[0].reference, 'US-1');

const streaks = ctx.parseStreaksPayload({
  activator: { current: 4, best: 12, lastDate: '2026-12-28' },
  hunter: { current: 2, best: 9, lastDate: '2026-12-27' },
});
eq('streak current', streaks.activator.current, 4);
eq('streak alive today', ctx.streakKeepAliveStatus(streaks.activator, tNow).alive, true);
eq('streak keep alive', /keep today/i.test(ctx.streakKeepAliveStatus(streaks.hunter, tNow).label), true);
eq('firsts parse', ctx.parseFirstsPayload({ firstActivator: 3, firstHunter: 11 }).firstHunter, 11);
const bandRows = ctx.parseBandModeStats([{ band: '20m', count: 50 }, { band: '40M', mode: 'CW', qsos: 12 }]);
eq('band stats 20M', bandRows[0].band, '20M');
eq('weak 80M', ctx.weakBandsFromStats(bandRows).indexOf('80M') !== -1, true);
eq('weak skips 20M', ctx.weakBandsFromStats(bandRows).indexOf('20M'), -1);
eq('progress line', ctx.formatAwardProgressLine('Early Shift', { current: 12, next: 20 }), 'Early Shift 12 / 20');
eq('tooltip lines', ctx.expandedAwardsTooltip({ 'Early Shift': { current: 1, next: 2 }, Parks: { current: 5, next: 10 } }).split('\n').length, 2);
eq('utc day', ctx.utcDayStamp(tNow), '2026-12-28');
eq('auth error streaks empty', ctx.parseStreaksPayload('Not authorized').activator, null);

if (fail.length) {
  console.error(fail.join('\n'));
  process.exit(1);
}
console.log('feature-helpers-test OK');
