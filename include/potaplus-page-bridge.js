// Runs in the page (MAIN) world so we can read Vue/Pinia + Amplify session
// that the isolated content script cannot see. pota.app keeps the
// logged-in callsign on the Pinia "user" store (JWT claim pota:callsign),
// not in the POTA_SETTINGS cookie.
(function () {
  if (window.__POTAPLUS_PAGE_BRIDGE__) {
    return;
  }
  window.__POTAPLUS_PAGE_BRIDGE__ = true;

  function looksLikeCallsign(c) {
    if (!c || typeof c !== 'string') {
      return false;
    }
    return /^[A-Z0-9]{1,3}[0-9][A-Z0-9]{0,5}(\/[A-Z0-9]+)?$/i.test(c.trim());
  }

  function publish(callsign, token, userId) {
    callsign = (callsign || '').toString().trim().toUpperCase();
    token = (token || '').toString().trim();
    userId = userId == null ? '' : String(userId).trim();
    if (!callsign && !token) {
      return false;
    }
    var payload = { callsign: callsign, token: token, userId: userId, t: Date.now() };
    try {
      sessionStorage.setItem('POTAPLUS_AUTH', JSON.stringify(payload));
    } catch (e) {}
    try {
      window.postMessage({ source: 'potaplus', type: 'AUTH', callsign: callsign, token: token, userId: userId }, location.origin || '/');
    } catch (e) {}
    return true;
  }

  function getPinia() {
    var appEl = document.querySelector('#app');
    var app = appEl && appEl.__vue_app__;
    if (!app) {
      return null;
    }
    var pinia = app.config && app.config.globalProperties && app.config.globalProperties.$pinia;
    if (!pinia && app._context && app._context.provides) {
      var symbols = Object.getOwnPropertySymbols(app._context.provides);
      for (var i = 0; i < symbols.length; i++) {
        var cand = app._context.provides[symbols[i]];
        if (cand && cand._s && cand.state) {
          pinia = cand;
          break;
        }
      }
    }
    return pinia || null;
  }

  // The content script asks for a spot's operators; answer from the page's
  // Pinia "spots" store (already loaded by pota.app) instead of re-fetching.
  window.addEventListener('message', function (ev) {
    var data = ev && ev.data;
    if (ev.source !== window || !data || data.source !== 'potaplus' || data.type !== 'GET_OPERATORS') {
      return;
    }
    var spot = null;
    try {
      var pinia = getPinia();
      var spots = pinia && pinia.state && pinia.state.value && pinia.state.value.spots && pinia.state.value.spots.spots;
      var call = (data.call || '').toUpperCase();
      var ref = (data.reference || '').toUpperCase();
      spot = (Array.isArray(spots) ? spots : []).find(function (s) {
        return s && (s.activator || '').toUpperCase() === call && (s.reference || '').toUpperCase() === ref;
      }) || null;
    } catch (e) {}
    // Pinia spots are Vue proxies; postMessage structured-clone cannot
    // copy them. Send JSON-plain fields only.
    function asPlain(v) {
      if (v == null) {
        return null;
      }
      if (typeof v !== 'object') {
        return v;
      }
      try {
        return JSON.parse(JSON.stringify(v));
      } catch (e) {
        return null;
      }
    }
    try {
      publishSpotsLoc();
      window.postMessage({
        source: 'potaplus', type: 'OPERATORS', id: data.id, found: !!spot,
        activator: spot ? String(spot.activator || '') : data.call,
        operators: asPlain(spot && spot.operators),
        reference: spot ? String(spot.reference || '') : data.reference,
        locationDesc: spot ? String(spot.locationDesc || '') : '',
        otherReferences: spot && spot.otherReferences ? String(spot.otherReferences) : null,
        otherReferenceList: asPlain(spot && spot.otherReferenceList),
        otherParks: asPlain(spot && spot.otherParks),
        source: spot ? String(spot.source || '') : '',
        spotTime: spot ? String(spot.spotTime || '') : '',
        hunterLastSpotTime: spot ? String(spot.hunterLastSpotTime || '') : '',
        expire: spot && spot.expire != null ? spot.expire : null,
        count: spot && spot.count != null ? spot.count : null,
        grid4: spot ? String(spot.grid4 || '') : '',
        grid6: spot ? String(spot.grid6 || '') : '',
        latitude: spot && spot.latitude != null ? spot.latitude : null,
        longitude: spot && spot.longitude != null ? spot.longitude : null,
        hasQualifyingActivation: spot && spot.hasQualifyingActivation != null ? spot.hasQualifyingActivation : null,
        band: spot ? String(spot.band || '') : '',
        frequency: spot && spot.frequency != null ? String(spot.frequency) : '',
        mode: spot ? String(spot.mode || '') : ''
      }, location.origin || '/');
    } catch (e) {
      window.postMessage({
        source: 'potaplus', type: 'OPERATORS', id: data.id, found: false
      }, location.origin || '/');
    }
  });

  // After POTAPlus posts a re-spot, do what pota.app's own spot form does:
  // refresh the spot list, then mark the spot hunted (which hides it when
  // the user hides hunted spots).
  window.addEventListener('message', function (ev) {
    var data = ev && ev.data;
    if (ev.source !== window || !data || data.source !== 'potaplus' || data.type !== 'SPOT_POSTED' || !data.spot) {
      return;
    }
    var store = null;
    try {
      var pinia = getPinia();
      store = pinia && pinia._s && pinia._s.get('spots');
    } catch (e) {}
    if (!store) {
      return;
    }
    Promise.resolve(typeof store.getSpots === 'function' ? store.getSpots({ fresh: true }) : null)
      .catch(function (err) { console.log('POTAPlus: spot posted but refresh failed', err); })
      .then(function () {
        if (typeof store.addHunted === 'function') {
          store.addHunted(data.spot);
        }
      });
  });

  function fromPinia() {
    var pinia = getPinia();
    if (!pinia) {
      return null;
    }
    var user = null;
    try {
      if (pinia.state && pinia.state.value && pinia.state.value.user) {
        user = pinia.state.value.user;
      }
    } catch (e) {}
    if (!user && pinia._s && typeof pinia._s.get === 'function') {
      try {
        var store = pinia._s.get('user');
        if (store) {
          user = store.$state || store;
        }
      } catch (e) {}
    }
    if (!user && pinia._s && typeof pinia._s.forEach === 'function') {
      pinia._s.forEach(function (store) {
        if (user) {
          return;
        }
        var st = store && (store.$state || store);
        if (st && (st.callsign || st.token || st.isAuthenticated)) {
          user = st;
        }
      });
    }
    if (!user) {
      return null;
    }
    var callsign = user.effectiveCallsign || user.callsign || '';
    if (user.actingAs && user.actingAs.callsign) {
      callsign = user.actingAs.callsign;
    }
    var userId = user.id || user.userId || user.user_id || '';
    if (user.actingAs && (user.actingAs.id || user.actingAs.userId)) {
      userId = user.actingAs.id || user.actingAs.userId;
    }
    return {
      callsign: looksLikeCallsign(callsign) ? callsign : (callsign || ''),
      token: user.token || '',
      userId: userId == null ? '' : String(userId)
    };
  }

  function isJwtLike(s) {
    return typeof s === 'string' && s.split('.').length === 3 && s.length > 40;
  }

  var amplifyStarted = false;
  function fromAmplify() {
    if (amplifyStarted) {
      return false;
    }
    try {
      var Auth = (window.Amplify && window.Amplify.Auth) || window.Auth;
      if (!Auth || typeof Auth.currentSession !== 'function') {
        return false;
      }
      amplifyStarted = true;
      Auth.currentSession().then(function (sess) {
        var jwt = '';
        try {
          jwt = sess && sess.getIdToken && sess.getIdToken().getJwtToken();
        } catch (e) {}
        if (isJwtLike(jwt)) {
          publish('', jwt);
        }
      }).catch(function () {});
      return true;
    } catch (e) {
      return false;
    }
  }

  function publishSpotsLoc() {
    try {
      var pinia = getPinia();
      var spots = pinia && pinia.state && pinia.state.value && pinia.state.value.spots && pinia.state.value.spots.spots;
      var map = {};
      (Array.isArray(spots) ? spots : []).forEach(function (s) {
        if (!s) {
          return;
        }
        var call = String(s.activator || '').toUpperCase();
        var ref = String(s.reference || '').toUpperCase();
        var loc = String(s.locationDesc || '');
        if (!call || !ref || !loc) {
          return;
        }
        map[call + '|' + ref] = loc;
        if (s.frequency != null && String(s.frequency) !== '') {
          map[call + '|' + ref + '|' + String(s.frequency)] = loc;
        }
      });
      sessionStorage.setItem('POTAPLUS_SPOTS_LOC', JSON.stringify(map));
      var snap = [];
      (Array.isArray(spots) ? spots : []).forEach(function (s) {
        if (!s) {
          return;
        }
        var call = String(s.activator || '').toUpperCase();
        var ref = String(s.reference || '').toUpperCase();
        if (!call || !ref) {
          return;
        }
        snap.push({
          activator: call,
          reference: ref,
          frequency: s.frequency == null ? '' : String(s.frequency),
          mode: s.mode || '',
          band: s.band || '',
          source: s.source || '',
          spotTime: s.spotTime || '',
          hunterLastSpotTime: s.hunterLastSpotTime || '',
          expire: s.expire,
          count: s.count,
          grid4: s.grid4 || '',
          grid6: s.grid6 || '',
          latitude: s.latitude,
          longitude: s.longitude,
          locationDesc: s.locationDesc || '',
          hasQualifyingActivation: s.hasQualifyingActivation
        });
      });
      sessionStorage.setItem('POTAPLUS_SPOTS_SNAP', JSON.stringify(snap));
    } catch (e) {}
  }

  function harvest() {
    fromAmplify();
    publishSpotsLoc();
    var found = fromPinia();
    if (found && found.token) {
      return publish(found.callsign, found.token, found.userId);
    }
    if (found && found.callsign) {
      publish(found.callsign, found.token, found.userId);
    }
    return false;
  }

  var n = 0;
  function keepSpotsLocFresh() {
    setInterval(publishSpotsLoc, 2000);
  }
  if (harvest()) {
    keepSpotsLocFresh();
    return;
  }
  var iv = setInterval(function () {
    if (harvest() || ++n > 80) {
      clearInterval(iv);
      keepSpotsLocFresh();
    }
  }, 250);
})();
