// Pure stats / metrics helpers for POTAPlus. Keep formatting and
// calculation here so tools/feature-helpers-test.mjs can cover them
// without a browser or a live pota.app session.

var POTAPLUS_COMMON_BANDS = ['160M','80M','60M','40M','30M','20M','17M','15M','12M','10M','6M','2M'];
var POTAPLUS_NEAR_AWARD_THRESHOLD = 2;
var POTAPLUS_SESSION_MAX_EVENTS = 500;
var POTAPLUS_TIMELINE_MAX_SAMPLES = 288;
var POTAPLUS_TIMELINE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
var POTAPLUS_PILEUP_COUNT = 8;
var POTAPLUS_EXPIRING_SEC = 180;

function normalizeBandKey(band){
  var s = String(band == null ? '' : band).trim().toUpperCase().replace(/\s+/g,'');
  if( ! s ){
    return '';
  }
  s = s.replace(/METERS?$/,'M').replace(/METRE$/,'M');
  if( /^\d+$/.test(s) ){
    s += 'M';
  }
  return s;
}

function bandFromFrequencyKhz(freq){
  var n = Number(freq);
  if( ! isFinite(n) || n <= 0 ){
    return '';
  }
  if( n >= 10500000 ){ return ''; }
  if( n >= 10000000 ){ return '3CM'; }
  if( n >= 5650000 ){ return '5CM'; }
  if( n >= 3300000 ){ return ''; }
  if( n >= 2300000 ){ return '13CM'; }
  if( n >= 1240000 ){ return '23CM'; }
  if( n >= 902000 ){ return '33CM'; }
  if( n >= 420000 ){ return '70CM'; }
  if( n >= 222000 ){ return '1.25M'; }
  if( n >= 140000 ){ return '2M'; }
  if( n >= 50000 ){ return '6M'; }
  if( n >= 28000 ){ return '10M'; }
  if( n >= 24000 ){ return '12M'; }
  if( n >= 21000 ){ return '15M'; }
  if( n >= 18000 ){ return '17M'; }
  if( n >= 14000 ){ return '20M'; }
  if( n >= 10000 ){ return '30M'; }
  if( n >= 7000 ){ return '40M'; }
  if( n >= 5000 ){ return '60M'; }
  if( n >= 3500 ){ return '80M'; }
  if( n >= 1800 ){ return '160M'; }
  if( n >= 472 ){ return '630M'; }
  if( n >= 135 ){ return '2190M'; }
  return '';
}

function classifySpotSource(source){
  var s = String(source == null ? '' : source).trim();
  if( ! s ){
    return 'other';
  }
  if( /^rbn$/i.test(s) || /pskreporter/i.test(s) ){
    return 'rbn';
  }
  if( /^pota\.app$/i.test(s) || /^potaplus$/i.test(s) ){
    return 'pota';
  }
  if( /ham2k|hamrs|potacat|potaonthego|apspot|logger/i.test(s) || /^gt2?$/i.test(s) ){
    return 'logging';
  }
  return 'other';
}

function spotSourceLabel(kind){
  if( kind === 'rbn' ){ return 'RBN'; }
  if( kind === 'pota' ){ return 'pota.app'; }
  if( kind === 'logging' ){ return 'loggers'; }
  return 'other';
}

function countNestedSlots(map){
  var out = {};
  if( ! map || typeof map !== 'object' ){
    return out;
  }
  Object.keys(map).forEach(function(k){
    var inner = map[k];
    if( inner && typeof inner === 'object' && ! Array.isArray(inner) ){
      out[k] = Object.keys(inner).length;
    } else {
      var n = Number(inner);
      out[k] = isFinite(n) ? n : 1;
    }
  });
  return out;
}

function sortCountPairs(map, bandOrder){
  var keys = Object.keys(map || {});
  if( bandOrder ){
    keys.sort(typeof compareBands === 'function' ? compareBands : function(a,b){
      return String(a).localeCompare(String(b));
    });
  } else {
    keys.sort(function(a,b){
      var d = (map[b] || 0) - (map[a] || 0);
      return d !== 0 ? d : String(a).localeCompare(String(b));
    });
  }
  return keys.map(function(k){ return { key: k, count: map[k] || 0 }; });
}

function summarizeSpotMix(spots, spotAttributes){
  var bands = {};
  var modes = {};
  var sources = { rbn: 0, pota: 0, logging: 0, other: 0, raw: {} };
  var total = 0;
  var list = Array.isArray(spots) ? spots : [];
  if( list.length ){
    list.forEach(function(s){
      if( ! s ){ return; }
      total++;
      var band = normalizeBandKey(s.band) || bandFromFrequencyKhz(s.frequency);
      var mode = String(s.mode || '').trim().toUpperCase() || '?';
      if( band ){ bands[band] = (bands[band] || 0) + 1; }
      modes[mode] = (modes[mode] || 0) + 1;
      var kind = classifySpotSource(s.source);
      sources[kind] = (sources[kind] || 0) + 1;
      var raw = String(s.source || 'unknown');
      sources.raw[raw] = (sources.raw[raw] || 0) + 1;
    });
  } else if( spotAttributes && typeof spotAttributes === 'object' ){
    bands = countNestedSlots(spotAttributes.bands);
    modes = countNestedSlots(spotAttributes.modes);
    total = Object.keys(bands).reduce(function(n,k){ return n + (bands[k] || 0); }, 0);
    var srcMap = spotAttributes.sources || {};
    Object.keys(srcMap).forEach(function(raw){
      var n = Number(srcMap[raw]) || 0;
      sources.raw[raw] = n;
      sources[classifySpotSource(raw)] += n;
    });
  }
  var human = sources.pota + sources.logging + sources.other;
  return {
    total: total,
    bands: sortCountPairs(bands, true),
    modes: sortCountPairs(modes, false),
    sources: sources,
    human: human,
    rbn: sources.rbn,
    humanVsRbn: { human: human, rbn: sources.rbn }
  };
}

function formatMixCounts(pairs, limit){
  var n = limit == null ? 8 : Number(limit);
  if( ! isFinite(n) || n < 1 ){ n = 8; }
  return (pairs || []).slice(0, n).filter(function(p){
    return p && p.key;
  }).map(function(p){
    return p.key + ' ' + p.count;
  }).join(' · ');
}

function formatSpotMixStrip(summary){
  summary = summary || summarizeSpotMix([]);
  var src = [
    summary.sources && summary.sources.pota ? ('pota.app ' + summary.sources.pota) : '',
    summary.rbn ? ('RBN ' + summary.rbn) : '',
    summary.sources && summary.sources.logging ? ('loggers ' + summary.sources.logging) : '',
    summary.sources && summary.sources.other ? ('other ' + summary.sources.other) : ''
  ].filter(Boolean).join(' · ');
  return {
    bands: formatMixCounts(summary.bands, 8),
    modes: formatMixCounts(summary.modes, 6),
    sources: src,
    total: summary.total || 0
  };
}

function parsePotaTimeMs(value){
  if( value == null || value === '' ){
    return null;
  }
  if( typeof value === 'number' && isFinite(value) ){
    return value < 1e12 ? value * 1000 : value;
  }
  var s = String(value).trim();
  if( ! s ){
    return null;
  }
  if( /^\d+$/.test(s) ){
    var n = Number(s);
    return n < 1e12 ? n * 1000 : n;
  }
  var ms = Date.parse(s);
  return isFinite(ms) ? ms : null;
}

function utcDayStamp(ms){
  var d = new Date(ms);
  if( ! isFinite(d.getTime()) ){
    return '';
  }
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
}

function spotFreshness(spot, nowMs, opts){
  spot = spot || {};
  opts = opts || {};
  var now = nowMs == null ? Date.now() : Number(nowMs);
  var expireSec = Number(spot.expire);
  var count = Number(spot.count);
  if( ! isFinite(count) ){ count = 0; }
  var sourceKind = classifySpotSource(spot.source);
  var hunterLast = parsePotaTimeMs(spot.hunterLastSpotTime);
  var expiringSec = opts.expiringSec == null ? POTAPLUS_EXPIRING_SEC : opts.expiringSec;
  var pileupCount = opts.pileupCount == null ? POTAPLUS_PILEUP_COUNT : opts.pileupCount;
  var kinds = [];
  if( isFinite(expireSec) && expireSec >= 0 && expireSec <= expiringSec ){
    kinds.push({
      kind: 'expiring',
      label: expireSec < 60 ? expireSec + 's' : Math.round(expireSec / 60) + 'm',
      title: 'Spot expires in ' + expireSec + 's'
    });
  }
  if( sourceKind === 'rbn' && ! hunterLast ){
    kinds.push({
      kind: 'unconfirmed-rbn',
      label: 'RBN',
      title: 'Unconfirmed RBN spot (no hunter confirmation)'
    });
  }
  if( count >= pileupCount ){
    kinds.push({
      kind: 'pileup',
      label: '\u00d7' + count,
      title: count + ' confirmations \u2014 active pileup'
    });
  }
  var classes = kinds.map(function(k){ return 'potaplus-spot-' + k.kind; });
  return {
    kinds: kinds,
    primary: kinds[0] || null,
    markerClass: classes.join(' '),
    title: kinds.map(function(k){ return k.title; }).join(' \u00b7 '),
    expireSec: isFinite(expireSec) ? expireSec : null,
    count: count,
    sourceKind: sourceKind,
    confirmed: !!hunterLast
  };
}

function compactSpotSnapshot(spot){
  if( ! spot || typeof spot !== 'object' ){
    return null;
  }
  var call = String(spot.activator || '').toUpperCase();
  var ref = String(spot.reference || '').toUpperCase();
  if( ! call || ! ref ){
    return null;
  }
  return {
    activator: call,
    reference: ref,
    frequency: spot.frequency == null ? '' : String(spot.frequency),
    mode: spot.mode || '',
    band: normalizeBandKey(spot.band) || bandFromFrequencyKhz(spot.frequency),
    source: spot.source || '',
    spotTime: spot.spotTime || '',
    hunterLastSpotTime: spot.hunterLastSpotTime || '',
    expire: spot.expire,
    count: spot.count,
    grid4: spot.grid4 || '',
    grid6: spot.grid6 || '',
    latitude: spot.latitude,
    longitude: spot.longitude,
    locationDesc: spot.locationDesc || '',
    hasQualifyingActivation: spot.hasQualifyingActivation
  };
}

function readSpotsSnapshot(raw){
  if( raw == null || raw === '' ){
    return [];
  }
  var data = raw;
  if( typeof raw === 'string' ){
    try { data = JSON.parse(raw); } catch (e) { return []; }
  }
  if( Array.isArray(data) ){
    return data.map(compactSpotSnapshot).filter(Boolean);
  }
  if( data && Array.isArray(data.spots) ){
    return data.spots.map(compactSpotSnapshot).filter(Boolean);
  }
  return [];
}

function findSpotSnapshot(spots, call, ref, freq){
  var list = Array.isArray(spots) ? spots : [];
  var c = String(call || '').toUpperCase();
  var r = String(ref || '').toUpperCase();
  var f = freq == null || freq === '' ? '' : String(freq).replace(/[^\d.]/g,'');
  var matches = list.filter(function(s){
    return s && s.activator === c && s.reference === r;
  });
  if( ! matches.length ){
    return null;
  }
  if( f ){
    var hit = matches.find(function(s){
      return String(s.frequency || '').replace(/[^\d.]/g,'') === f;
    });
    if( hit ){
      return hit;
    }
  }
  return matches[0];
}

function maidenheadToLatLon(grid){
  var g = String(grid || '').trim().toUpperCase();
  if( ! /^[A-R]{2}[0-9]{2}([A-X]{2})?$/.test(g) ){
    return null;
  }
  var lon = (g.charCodeAt(0) - 65) * 20 + parseInt(g.charAt(2), 10) * 2 - 180;
  var lat = (g.charCodeAt(1) - 65) * 10 + parseInt(g.charAt(3), 10) - 90;
  if( g.length >= 6 ){
    lon += (g.charCodeAt(4) - 65) / 12 + 1 / 24;
    lat += (g.charCodeAt(5) - 65) / 24 + 1 / 48;
  } else {
    lon += 1;
    lat += 0.5;
  }
  return { lat: lat, lon: lon };
}

function spotLatLon(spot){
  if( ! spot ){
    return null;
  }
  var lat = Number(spot.latitude);
  var lon = Number(spot.longitude);
  if( isFinite(lat) && isFinite(lon) && !(lat === 0 && lon === 0) ){
    return { lat: lat, lon: lon };
  }
  return maidenheadToLatLon(spot.grid6 || spot.grid4 || '');
}

function greatCircleFromLatLon(lat1, lon1, lat2, lon2){
  var a1 = Number(lat1);
  var o1 = Number(lon1);
  var a2 = Number(lat2);
  var o2 = Number(lon2);
  if( ! isFinite(a1) || ! isFinite(o1) || ! isFinite(a2) || ! isFinite(o2) ){
    return null;
  }
  var r1 = a1 * Math.PI / 180;
  var r2 = a2 * Math.PI / 180;
  var dLon = (o2 - o1) * Math.PI / 180;
  var cosD = Math.sin(r1) * Math.sin(r2) + Math.cos(r1) * Math.cos(r2) * Math.cos(dLon);
  if( cosD > 1 ){ cosD = 1; }
  if( cosD < -1 ){ cosD = -1; }
  var d = Math.acos(cosD);
  var km = d * 6371.0;
  var mi = km / 1.609344;
  var y = Math.sin(dLon) * Math.cos(r2);
  var x = Math.cos(r1) * Math.sin(r2) - Math.sin(r1) * Math.cos(r2) * Math.cos(dLon);
  var brng = Math.atan2(y, x) * 180 / Math.PI;
  if( brng < 0 ){ brng += 360; }
  return {
    deg: Math.round(brng * 10) / 10,
    km: Math.round(km * 10) / 10,
    mi: Math.round(mi * 10) / 10
  };
}

function spotDistanceBearing(homeGrid, spot){
  var home = maidenheadToLatLon(homeGrid);
  var dest = spotLatLon(spot);
  if( ! home || ! dest ){
    return null;
  }
  var gc = greatCircleFromLatLon(home.lat, home.lon, dest.lat, dest.lon);
  if( ! gc ){
    return null;
  }
  gc.label = Math.round(gc.mi) + ' mi \u00b7 ' + Math.round(gc.deg) + '\u00b0';
  return gc;
}

function firstNumber(obj, keys){
  if( typeof firstFiniteNumber === 'function' ){
    return firstFiniteNumber(obj, keys);
  }
  if( ! obj || typeof obj !== 'object' ){
    return null;
  }
  for( var i = 0; i < keys.length; i++ ){
    var v = obj[keys[i]];
    if( typeof v === 'number' && isFinite(v) ){ return v; }
    if( typeof v === 'string' && v.trim() !== '' && isFinite(Number(v)) ){
      return Number(v);
    }
  }
  return null;
}

function awardRemaining(current, next){
  var cur = Number(current);
  var nxt = Number(next);
  if( ! isFinite(cur) ){
    return null;
  }
  if( ! isFinite(nxt) ){
    return null;
  }
  return nxt - cur;
}

function isNearAwardRemaining(remaining, threshold){
  var t = threshold == null ? POTAPLUS_NEAR_AWARD_THRESHOLD : Number(threshold);
  if( ! isFinite(t) || t < 0 ){ t = POTAPLUS_NEAR_AWARD_THRESHOLD; }
  var r = Number(remaining);
  return isFinite(r) && r > 0 && r <= t;
}

function unwrapAwardPayload(data){
  if( typeof isPotaAuthError === 'function' && isPotaAuthError(data) ){
    return null;
  }
  if( typeof data === 'string' ){
    try { data = JSON.parse(data); } catch (e) { return null; }
  }
  if( ! data || typeof data !== 'object' ){
    return null;
  }
  return data;
}

function parseNearAwardProgress(kind, data){
  var payload = unwrapAwardPayload(data);
  if( ! payload ){
    return { kind: kind, current: null, next: null, remaining: null, items: [] };
  }
  if( payload.data && typeof payload.data === 'object' && ! Array.isArray(payload) && (payload.current == null && payload.numParks == null && payload.contacts == null && ! Array.isArray(payload)) ){
    if( ! Array.isArray(payload.items) && ! Array.isArray(payload.parks) ){
      payload = payload.data;
    }
  }
  var items = [];
  var list = null;
  if( Array.isArray(payload) ){
    list = payload;
  } else if( Array.isArray(payload.items) ){
    list = payload.items;
  } else if( Array.isArray(payload.parks) ){
    list = payload.parks;
  } else if( Array.isArray(payload.entries) ){
    list = payload.entries;
  }
  if( list ){
    list.forEach(function(row){
      if( ! row || typeof row !== 'object' ){ return; }
      var current = firstNumber(row, ['bands', 'count', 'qsos', 'current', 'hunted', 'activations', 'contacts', 'numParks']);
      var next = firstNumber(row, ['nextAwardLevel', 'nextLevel', 'next', 'target', 'needed']);
      var remaining = awardRemaining(current, next);
      if( remaining == null && current != null && next == null ){
        var goal = firstNumber(row, ['goal', 'required', 'bandsNeeded']);
        remaining = awardRemaining(current, goal);
        next = goal;
      }
      items.push({
        reference: String(row.reference || row.park || row.ref || '').toUpperCase(),
        activator: String(row.activator || row.callsign || row.call || row.operator || '').toUpperCase(),
        band: normalizeBandKey(row.band),
        location: String(row.locationDesc || row.location || row.entity || '').toUpperCase(),
        current: current,
        next: next,
        remaining: remaining,
        name: row.name || row.parkName || ''
      });
    });
  }
  var current = firstNumber(payload, ['numParks', 'parks', 'current', 'hunted', 'count', 'contacts', 'qsos', 'activations']);
  var next = firstNumber(payload, ['nextAwardLevel', 'nextLevel', 'next', 'target']);
  var remaining = awardRemaining(current, next);
  return {
    kind: kind,
    current: current,
    next: next,
    remaining: remaining,
    completedPct: payload.completedPct,
    items: items
  };
}

function nearAwardKindLabel(kind){
  var k = String(kind || '').toLowerCase().replace(/^(hunter|activator)\//, '');
  if( k === 'kilos' ){ return 'Kilos'; }
  if( k === 'repeatoffender' ){ return 'Repeat Offender'; }
  if( k === 'sixpack' ){ return 'Six Pack'; }
  if( k === 'n1ccmultiband' ){ return 'N1CC'; }
  if( k === 'op2op' ){ return 'Op 2 Op'; }
  if( k === 'earlyshift' ){ return 'Early Shift'; }
  if( k === 'lateshift' ){ return 'Late Shift'; }
  if( k === 'dxentity' ){ return 'DX Entities'; }
  if( k === 'parks' ){ return 'Parks'; }
  if( k === 'p2p' ){ return 'Activator P2P'; }
  return kind || 'Award';
}

function nearAwardHitsForSpot(spot, progressList, threshold){
  var hits = [];
  var t = threshold == null ? POTAPLUS_NEAR_AWARD_THRESHOLD : threshold;
  var list = Array.isArray(progressList) ? progressList : [];
  var call = String((spot && (spot.activator || spot.call)) || '').toUpperCase();
  var ref = String((spot && (spot.reference || spot.park || spot.park_num)) || '').toUpperCase();
  var band = normalizeBandKey(spot && (spot.band || ''));
  var loc = String((spot && (spot.locationDesc || spot.region)) || '').split(',')[0].trim().toUpperCase();
  list.forEach(function(prog){
    if( ! prog ){ return; }
    var label = nearAwardKindLabel(prog.kind);
    if( Array.isArray(prog.items) && prog.items.length ){
      prog.items.forEach(function(item){
        if( ! isNearAwardRemaining(item.remaining, t) ){
          return;
        }
        var match = false;
        if( item.reference && ref && item.reference === ref ){
          match = true;
          if( item.band && band && item.band !== band ){
            match = false;
          }
        }
        if( item.activator && call && item.activator === call ){
          match = true;
        }
        if( item.location && loc && item.location === loc && ! item.reference && ! item.activator ){
          match = true;
        }
        if( match ){
          hits.push({
            kind: prog.kind,
            label: label,
            remaining: item.remaining,
            current: item.current,
            next: item.next,
            title: label + ': ' + item.remaining + ' away (' + (item.current == null ? '?' : item.current) + ' / ' + (item.next == null ? '?' : item.next) + ')'
          });
        }
      });
      return;
    }
    if( isNearAwardRemaining(prog.remaining, t) ){
      hits.push({
        kind: prog.kind,
        label: label,
        remaining: prog.remaining,
        current: prog.current,
        next: prog.next,
        title: label + ': ' + prog.remaining + ' away (' + (prog.current == null ? '?' : prog.current) + ' / ' + (prog.next == null ? '?' : prog.next) + ')'
      });
    }
  });
  return hits;
}

function formatNearAwardTitle(hits){
  return (hits || []).map(function(h){ return h.title; }).join(' \u00b7 ');
}

function emptySessionState(now){
  return { started: now == null ? Date.now() : Number(now), events: [] };
}

function recordSessionEvent(state, event, opts){
  opts = opts || {};
  var max = opts.maxEvents == null ? POTAPLUS_SESSION_MAX_EVENTS : Number(opts.maxEvents);
  if( ! isFinite(max) || max < 1 ){ max = POTAPLUS_SESSION_MAX_EVENTS; }
  var next = state && typeof state === 'object' ? {
    started: state.started,
    events: Array.isArray(state.events) ? state.events.slice() : []
  } : emptySessionState(event && event.t);
  var ev = {
    t: event && event.t != null ? Number(event.t) : Date.now(),
    type: String((event && event.type) || ''),
    band: String((event && event.band) || ''),
    mode: String((event && event.mode) || ''),
    park: String((event && event.park) || ''),
    region: String((event && event.region) || ''),
    needed: !!(event && event.needed),
    newRegion: !!(event && event.newRegion)
  };
  if( ! isFinite(ev.t) ){ ev.t = Date.now(); }
  if( ! next.started ){ next.started = ev.t; }
  next.events.push(ev);
  if( next.events.length > max ){
    next.events = next.events.slice(-max);
  }
  return next;
}

function resetSessionState(now){
  return emptySessionState(now);
}

function computeSessionMetrics(state, now){
  now = now == null ? Date.now() : Number(now);
  var events = (state && Array.isArray(state.events)) ? state.events : [];
  var started = (state && state.started) || (events[0] && events[0].t) || now;
  var elapsedMs = Math.max(now - started, 0);
  var hours = Math.max(elapsedMs / 3600000, 1 / 60);
  var qsy = events.filter(function(e){ return e && e.type === 'qsy'; });
  var qsl = events.filter(function(e){ return e && (e.type === 'qsl' || e.type === 'spotlog'); });
  var bands = {};
  qsl.forEach(function(e){
    var b = normalizeBandKey(e.band);
    if( b ){ bands[b] = true; }
  });
  var bandKeys = Object.keys(bands);
  if( typeof compareBands === 'function' ){
    bandKeys.sort(compareBands);
  } else {
    bandKeys.sort();
  }
  var gaps = [];
  for( var i = 1; i < qsl.length; i++ ){
    gaps.push(qsl[i].t - qsl[i - 1].t);
  }
  var avgGap = gaps.length ? gaps.reduce(function(a,b){ return a + b; }, 0) / gaps.length : null;
  var needed = qsl.filter(function(e){ return e.needed; }).length;
  var newRegion = qsl.filter(function(e){ return e.newRegion; }).length;
  return {
    qsos: qsl.length,
    qsy: qsy.length,
    hours: hours,
    elapsedMs: elapsedMs,
    qsosPerHour: qsl.length / hours,
    avgGapMs: avgGap,
    bandsWorked: bandKeys,
    scanEfficiency: qsl.length ? (qsy.length / qsl.length) : (qsy.length ? null : 0),
    neededHitRate: qsl.length ? (needed / qsl.length) : 0,
    newRegionHitRate: qsl.length ? (newRegion / qsl.length) : 0,
    started: started
  };
}

function formatSessionBar(metrics){
  if( ! metrics ){
    return 'Session idle';
  }
  var bits = ['QSOs ' + (metrics.qsos || 0)];
  if( metrics.qsos ){
    bits.push((Math.round(metrics.qsosPerHour * 10) / 10) + '/h');
  }
  if( metrics.bandsWorked && metrics.bandsWorked.length ){
    bits.push(metrics.bandsWorked.join(','));
  }
  if( metrics.scanEfficiency != null && metrics.qsos ){
    bits.push('scan ' + (Math.round(metrics.scanEfficiency * 10) / 10));
  }
  return bits.join(' \u00b7 ');
}

function emptyBandTimeline(){
  return { samples: [] };
}

function bandCountsFromAttributes(spotAttributes){
  return countNestedSlots(spotAttributes && spotAttributes.bands);
}

function pushBandTimelineSample(buf, sample, opts){
  opts = opts || {};
  var maxAge = opts.maxAgeMs == null ? POTAPLUS_TIMELINE_MAX_AGE_MS : Number(opts.maxAgeMs);
  var maxN = opts.maxSamples == null ? POTAPLUS_TIMELINE_MAX_SAMPLES : Number(opts.maxSamples);
  var next = buf && typeof buf === 'object' ? { samples: Array.isArray(buf.samples) ? buf.samples.slice() : [] } : emptyBandTimeline();
  var t = sample && sample.t != null ? Number(sample.t) : Date.now();
  if( ! isFinite(t) ){ t = Date.now(); }
  next.samples.push({ t: t, bands: (sample && sample.bands) || {} });
  var cutoff = t - (isFinite(maxAge) ? maxAge : POTAPLUS_TIMELINE_MAX_AGE_MS);
  next.samples = next.samples.filter(function(s){ return s && s.t >= cutoff; });
  if( isFinite(maxN) && maxN > 0 && next.samples.length > maxN ){
    next.samples = next.samples.slice(-maxN);
  }
  return next;
}

function bandTimelineTrend(buf, band){
  var samples = (buf && buf.samples) || [];
  if( samples.length < 2 ){
    return 'quiet';
  }
  var key = normalizeBandKey(band);
  var third = Math.max(1, Math.floor(samples.length / 3));
  var first = samples.slice(0, third);
  var last = samples.slice(-third);
  function avg(list){
    if( ! list.length ){ return 0; }
    var s = 0;
    list.forEach(function(row){ s += (row.bands && row.bands[key]) || 0; });
    return s / list.length;
  }
  var a = avg(first);
  var b = avg(last);
  if( a < 0.5 && b < 0.5 ){
    return 'quiet';
  }
  if( b > a * 1.35 + 0.5 ){
    return 'opening';
  }
  if( b + 0.5 < a * 0.65 ){
    return 'closing';
  }
  return 'steady';
}

function summarizeBandTimeline(buf){
  var samples = (buf && buf.samples) || [];
  var bands = {};
  samples.forEach(function(s){
    Object.keys((s && s.bands) || {}).forEach(function(k){ bands[k] = true; });
  });
  var keys = Object.keys(bands);
  if( typeof compareBands === 'function' ){
    keys.sort(compareBands);
  } else {
    keys.sort();
  }
  return keys.map(function(k){
    var last = samples.length ? ((samples[samples.length - 1].bands || {})[k] || 0) : 0;
    return { band: k, trend: bandTimelineTrend(buf, k), last: last };
  });
}

function spotPaceKey(spot){
  if( ! spot ){ return ''; }
  return String(spot.activator || '').toUpperCase() + '|' + String(spot.reference || '').toUpperCase();
}

function buildSpotPaceMap(spots){
  var map = {};
  (Array.isArray(spots) ? spots : []).forEach(function(s){
    var k = spotPaceKey(s);
    if( ! k ){ return; }
    map[k] = {
      count: Number(s.count) || 0,
      hunterLastSpotTime: s.hunterLastSpotTime || ''
    };
  });
  return map;
}

function activatorPaceDelta(prevMap, spot, nowMs){
  var key = spotPaceKey(spot);
  var prev = prevMap && key ? prevMap[key] : null;
  var count = Number(spot && spot.count) || 0;
  var dCount = prev ? count - (Number(prev.count) || 0) : 0;
  var lastHunt = parsePotaTimeMs(spot && spot.hunterLastSpotTime);
  var now = nowMs == null ? Date.now() : Number(nowMs);
  var huntAgeSec = lastHunt != null ? Math.round((now - lastHunt) / 1000) : null;
  var pace = 'quiet';
  if( dCount >= 3 || (huntAgeSec != null && huntAgeSec >= 0 && huntAgeSec <= 60 && count >= POTAPLUS_PILEUP_COUNT) ){
    pace = 'hot';
  } else if( dCount >= 1 || (huntAgeSec != null && huntAgeSec >= 0 && huntAgeSec <= 180) ){
    pace = 'steady';
  }
  var title = dCount > 0
    ? ('+' + dCount + ' confirmations since last refresh')
    : (huntAgeSec != null && huntAgeSec >= 0 && huntAgeSec <= 180 ? 'Hunter spotted ' + huntAgeSec + 's ago' : '');
  return { key: key, dCount: dCount, lastHunt: lastHunt, huntAgeSec: huntAgeSec, pace: pace, title: title };
}

function parkRaritySummary(stats, park, spot){
  stats = stats || {};
  park = park || {};
  spot = spot || {};
  var activations = firstNumber(stats, ['activations']) ;
  if( activations == null ){ activations = firstNumber(park, ['activations']); }
  var attempts = firstNumber(stats, ['attempts']);
  var contacts = firstNumber(stats, ['contacts']);
  var q = stats.hasQualifyingActivation;
  if( q == null ){ q = park.hasQualifyingActivation; }
  if( q == null ){ q = spot.hasQualifyingActivation; }
  var qualifying = q === true || q === 1 || q === '1';
  var knownQual = !(q == null || q === '');
  var rare = (knownQual && ! qualifying) || (activations === 0);
  var label = rare
    ? (activations === 0 ? 'Unactivated' : 'Rare')
    : (activations == null ? '' : (activations + ' activations'));
  return {
    activations: activations,
    attempts: attempts,
    contacts: contacts,
    qualifying: knownQual ? qualifying : null,
    rare: rare,
    label: label
  };
}

function parkBandProfileSummary(bands, limit){
  var list = Array.isArray(bands) ? bands.slice() : [];
  list.sort(function(a,b){
    return (Number(b && b.count) || 0) - (Number(a && a.count) || 0);
  });
  var n = limit == null ? 5 : Number(limit);
  return list.slice(0, n).map(function(row){
    return {
      band: normalizeBandKey(row && row.band),
      count: Number(row && row.count) || 0
    };
  }).filter(function(row){ return row.band; });
}

function parkFirstsSummary(park){
  park = park || {};
  return {
    firstActivator: park.firstActivator || '',
    firstHunter: park.firstHunter || '',
    uniqueHunters: firstNumber(park, ['uniqueHunters', 'hunters']) ,
    firstActivationDate: park.firstActivationDate || '',
    firstHuntDate: park.firstHuntDate || ''
  };
}

function formatParkBandProfile(rows){
  return (rows || []).map(function(r){ return r.band + ' ' + r.count; }).join(' \u00b7 ');
}

function activatorStandingSummary(stats){
  stats = stats || {};
  var hunter = stats.hunter || {};
  var act = stats.activator || {};
  var attempts = stats.attempts || {};
  return {
    hunterParks: firstNumber(hunter, ['parks']),
    hunterQsos: firstNumber(hunter, ['qsos', 'contacts']),
    activatorActivations: firstNumber(act, ['activations']) != null ? firstNumber(act, ['activations']) : firstNumber(attempts, ['activations']),
    activatorParks: firstNumber(act, ['parks']) != null ? firstNumber(act, ['parks']) : firstNumber(attempts, ['parks']),
    activatorQsos: firstNumber(act, ['qsos']) != null ? firstNumber(act, ['qsos']) : firstNumber(attempts, ['qsos']),
    awards: firstNumber(stats, ['awards']),
    endorsements: firstNumber(stats, ['endorsements']),
    lastUpload: stats.last_upload || stats.lastUpload || ''
  };
}

function recentActivitySummary(profile, limit){
  var act = profile && profile.recent_activity && profile.recent_activity.activations;
  var list = Array.isArray(act) ? act : [];
  var n = limit == null ? 3 : Number(limit);
  return list.slice(0, n).map(function(row){
    return {
      date: row && row.date || '',
      reference: row && row.reference || '',
      park: row && row.park || '',
      total: firstNumber(row || {}, ['total', 'qsos'])
    };
  });
}

function userIdFromJwt(token){
  if( typeof decodeJwtPayload !== 'function' ){
    return '';
  }
  var p = decodeJwtPayload(token);
  if( ! p ){
    return '';
  }
  var id = p['pota:userid'] || p['pota:userId'] || p.userId || p.userid || p['custom:userId'];
  if( id == null || String(id).trim() === '' ){
    return '';
  }
  return String(id).trim();
}

function userIdFromProfile(profile){
  if( ! profile || typeof profile !== 'object' ){
    return '';
  }
  var id = profile.id != null ? profile.id : profile.userId;
  if( id == null || String(id).trim() === '' ){
    return '';
  }
  return String(id).trim();
}

function parseStreaksPayload(data){
  var payload = unwrapAwardPayload(data);
  if( ! payload ){
    return { activator: null, hunter: null };
  }
  function one(obj){
    if( ! obj || typeof obj !== 'object' ){
      return null;
    }
    var current = firstNumber(obj, ['current', 'currentStreak', 'streak', 'count']);
    var best = firstNumber(obj, ['best', 'bestStreak', 'longest', 'max']);
    var lastDate = obj.lastDate || obj.last || obj.date || obj.lastActivity || '';
    if( current == null && best == null && ! lastDate ){
      return null;
    }
    return { current: current, best: best, lastDate: String(lastDate).replace(/T.*/, '') };
  }
  var activator = one(payload.activator) || one(payload.activatorStreak) || one(payload.activation);
  var hunter = one(payload.hunter) || one(payload.hunterStreak) || one(payload.hunt);
  if( ! activator && ! hunter ){
    activator = one(payload);
  }
  return { activator: activator, hunter: hunter };
}

function streakKeepAliveStatus(streak, nowMs){
  if( ! streak ){
    return { alive: false, label: '' };
  }
  var today = utcDayStamp(nowMs == null ? Date.now() : nowMs);
  var last = String(streak.lastDate || '').replace(/T.*/, '');
  var current = Number(streak.current) || 0;
  if( last && last === today ){
    return { alive: true, label: 'Streak alive (' + current + ')' };
  }
  if( current > 0 ){
    return { alive: false, label: 'Keep today\'s streak alive (' + current + ')' };
  }
  return { alive: false, label: 'No current streak' };
}

function parseFirstsPayload(data){
  var payload = unwrapAwardPayload(data);
  if( ! payload ){
    return { firstActivator: null, firstHunter: null };
  }
  var inner = payload.firsts || payload.stats || payload;
  return {
    firstActivator: firstNumber(inner, ['firstActivator', 'first_to_activate', 'fta', 'activator']),
    firstHunter: firstNumber(inner, ['firstHunter', 'first_to_hunt', 'fth', 'hunter'])
  };
}

function parseBandModeStats(data){
  var payload = unwrapAwardPayload(data);
  if( ! payload ){
    return [];
  }
  var list = Array.isArray(payload) ? payload
    : (Array.isArray(payload.items) ? payload.items
    : (Array.isArray(payload.bands) ? payload.bands
    : (Array.isArray(payload.entries) ? payload.entries : [])));
  return list.map(function(row){
    if( ! row || typeof row !== 'object' ){ return null; }
    return {
      band: normalizeBandKey(row.band),
      mode: String(row.mode || '').toUpperCase(),
      count: firstNumber(row, ['count', 'qsos', 'contacts']) || 0
    };
  }).filter(function(row){ return row && row.band; });
}

function weakBandsFromStats(rows, commonBands){
  var have = {};
  (rows || []).forEach(function(r){
    if( r && r.band ){
      have[r.band] = (have[r.band] || 0) + (r.count || 0);
    }
  });
  var list = Array.isArray(commonBands) && commonBands.length ? commonBands : POTAPLUS_COMMON_BANDS;
  return list.filter(function(b){
    return ! have[normalizeBandKey(b)];
  });
}

function parseRecentAwardsPayload(data){
  if( typeof parseEarnedAwardsPayload === 'function' ){
    return parseEarnedAwardsPayload(data);
  }
  var payload = unwrapAwardPayload(data);
  if( ! payload ){
    return [];
  }
  if( Array.isArray(payload) ){ return payload; }
  if( Array.isArray(payload.items) ){ return payload.items; }
  if( Array.isArray(payload.recent) ){ return payload.recent; }
  return [];
}

function formatAwardProgressLine(name, progress){
  if( ! progress || progress.current == null ){
    return '';
  }
  var next = progress.next == null ? '' : String(progress.next);
  return String(name) + ' ' + progress.current + (next ? ' / ' + next : '');
}

function expandedAwardsTooltip(map){
  var lines = [];
  Object.keys(map || {}).forEach(function(name){
    var line = formatAwardProgressLine(name, map[name]);
    if( line ){ lines.push(line); }
  });
  return lines.join('\n');
}
