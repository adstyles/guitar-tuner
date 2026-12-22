(function () {
  'use strict';
  var P = window.Pitch;
  var $ = function (id) { return document.getElementById(id); };

  // ---------- Settings (remembered on this phone) ----------
  function load(key, fallback) {
    try { var v = localStorage.getItem('tuner.' + key); return v === null ? fallback : JSON.parse(v); }
    catch (e) { return fallback; }
  }
  function save(key, v) { try { localStorage.setItem('tuner.' + key, JSON.stringify(v)); } catch (e) {} }

  var IN_TUNE = 4;          // cents either side counted as in tune
  var tuning = load('tuning', 'standard');
  if (!P.TUNINGS[tuning]) tuning = 'standard';
  var locked = -1;          // string index the user tapped, or -1 for automatic
  var done = {};            // strings confirmed in tune this session

  // ---------- Dial face ----------
  var CX = 150, CY = 178;
  function pt(r, deg) {
    var a = deg * Math.PI / 180;
    return [(CX + r * Math.sin(a)).toFixed(2), (CY - r * Math.cos(a)).toFixed(2)];
  }
  function arc(r, a0, a1) {
    var p0 = pt(r, a0), p1 = pt(r, a1);
    return 'M' + p0 + ' A' + r + ' ' + r + ' 0 0 1 ' + p1;
  }
  (function drawScale() {
    var out = [];
    out.push('<path d="' + arc(146, -52, -IN_TUNE) + '" stroke="#c98a1e" stroke-width="5" fill="none" opacity=".75"/>');
    out.push('<path d="' + arc(146, IN_TUNE, 52) + '" stroke="#c0392b" stroke-width="5" fill="none" opacity=".75"/>');
    out.push('<path d="' + arc(146, -IN_TUNE, IN_TUNE) + '" stroke="#1f9a4c" stroke-width="9" fill="none"/>');
    out.push('<path d="' + arc(140, -52, 52) + '" stroke="#2a1d14" stroke-width="1.2" fill="none"/>');
    for (var c = -50; c <= 50; c += 2) {
      var major = c % 10 === 0, mid = c % 10 !== 0 && c % 5 === 0;
      var len = major ? 14 : mid ? 9 : 5;
      var a = pt(140, c), b = pt(140 - len, c);
      out.push('<line x1="' + a[0] + '" y1="' + a[1] + '" x2="' + b[0] + '" y2="' + b[1] + '" stroke="#2a1d14" stroke-width="' + (major ? 1.8 : 1) + '"/>');
      if (major) {
        var t = pt(116, c);
        out.push('<text x="' + t[0] + '" y="' + (+t[1] + 4) + '"' + (c === 0 ? ' class="big"' : '') + '>' + Math.abs(c) + '</text>');
      }
    }
    var f = pt(96, -40), s = pt(96, 40);
    out.push('<text class="flat-mark" x="' + f[0] + '" y="' + f[1] + '">♭</text>');
    out.push('<text class="sharp-mark" x="' + s[0] + '" y="' + s[1] + '">♯</text>');
    $('scale').innerHTML = out.join('');
  })();

  // ---------- Needle with a little mechanical inertia ----------
  var REST = -58;                 // needle rests on the left stop when nothing is playing
  var needle = $('needle');
  var angle = REST, vel = 0, targetAngle = REST;
  var reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function moveNeedle() {
    if (reduceMotion) { angle = targetAngle; }
    else {
      vel += (targetAngle - angle) * 0.12;
      vel *= 0.72;
      angle += vel;
    }
    angle = Math.max(-60, Math.min(60, angle));
    needle.setAttribute('transform', 'rotate(' + angle.toFixed(2) + ' ' + CX + ' ' + CY + ')');
  }

  // ---------- UI ----------
  var stringsEl = $('strings');
  function drawStrings() {
    var s = P.TUNINGS[tuning].strings;
    stringsEl.innerHTML = s.map(function (x, i) {
      var oct = Math.floor(x.midi / 12) - 1;
      return '<button class="str" id="s' + i + '" data-i="' + i + '" aria-label="' + x.spoken + ' string. Tap to lock">' +
        '<b>' + x.label + '</b><small>' + x.label + oct + '</small></button>';
    }).join('');
    paintStrings(-1);
  }
  function paintStrings(active) {
    var s = P.TUNINGS[tuning].strings;
    for (var i = 0; i < s.length; i++) {
      var el = $('s' + i);
      el.classList.toggle('active', i === active);
      el.classList.toggle('done', !!done[i]);
      el.classList.toggle('locked', i === locked);
    }
  }
  function paintTuning() {
    ['standard', 'dropd'].forEach(function (t) { $('t-' + t).setAttribute('aria-checked', String(t === tuning)); });
  }

  var noteEl = $('note'), actionEl = $('action'), detail = $('detail');
  function lamps(flat, good, sharp) {
    $('lamp-flat').classList.toggle('on', flat);
    $('lamp-good').classList.toggle('on', good);
    $('lamp-sharp').classList.toggle('on', sharp);
  }

  function showIdle() {
    noteEl.textContent = '–';
    noteEl.classList.remove('good');
    actionEl.textContent = locked >= 0 ? 'Pluck the ' + P.TUNINGS[tuning].strings[locked].spoken + ' string' : 'Pluck a string';
    targetAngle = REST;
    lamps(false, false, false);
    detail.innerHTML = '&nbsp;';
    paintStrings(-1);
  }

  function instruction(c) {
    var a = Math.abs(c);
    if (a <= IN_TUNE) return { ok: true, text: 'In tune' };
    var up = c < 0;
    var amt = a > 100 ? 'a long way' : a > 30 ? 'a lot' : a > 12 ? 'a bit' : 'a touch';
    return { ok: false, text: (up ? 'Tighten ' : 'Loosen ') + amt + (up ? ' ↑' : ' ↓') };
  }

  function show(idx, c, freq, target) {
    var s = P.TUNINGS[tuning].strings[idx];
    var ins = instruction(c);
    var oct = Math.floor(s.midi / 12) - 1;
    noteEl.innerHTML = s.label + '<sub>' + oct + '</sub>';
    noteEl.classList.toggle('good', ins.ok);
    actionEl.textContent = ins.text;
    targetAngle = Math.max(-56, Math.min(56, c));
    lamps(!ins.ok && c < 0, ins.ok, !ins.ok && c > 0);
    detail.textContent = freq.toFixed(1) + ' Hz · ' + (c > 0 ? '+' : '') + Math.round(c) + '¢';
    paintStrings(idx);
    return ins;
  }

  // ---------- Approval sound ----------
  var mutedUntil = 0;      // ignore the mic while the chime rings, so it doesn't hear itself
  function bell(t, f, vol) {
    // A soft bell: sine plus a quieter overtone, fast attack, long decay.
    [[1, 1], [2.76, 0.25], [5.4, 0.08]].forEach(function (p) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = f * p[0];
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol * p[1], t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9 / p[0] + 0.25);
      o.connect(g); g.connect(ctx.destination);
      o.start(t); o.stop(t + 1.3);
    });
  }
  function chime(all) {
    if (!ctx) return;
    var t = ctx.currentTime + 0.02;
    var notes = all ? [659.25, 830.61, 987.77, 1318.5] : [987.77, 1318.5];
    notes.forEach(function (f, i) { bell(t + i * 0.11, f, 0.22); });
    mutedUntil = performance.now() + (all ? 1500 : 1100);
    if (navigator.vibrate) navigator.vibrate(all ? [40, 60, 40, 60, 80] : [35]);
  }

  // ---------- In-tune confirmation ----------
  var held = { idx: -1, ok: false, since: 0 };
  var confirmed = -1;     // string already chimed for, until it drifts or changes
  function confirm(idx, ins, now) {
    if (held.idx !== idx || held.ok !== ins.ok) held = { idx: idx, ok: ins.ok, since: now };
    if (!ins.ok) {
      if (confirmed === idx && now - held.since > 400) confirmed = -1;
      if (confirmed !== idx && done[idx] && now - held.since > 400) { done[idx] = false; paintStrings(idx); }
      return;
    }
    if (now - held.since < 450 || confirmed === idx) return;
    confirmed = idx;
    var wasAll = allDone();
    done[idx] = true;
    paintStrings(idx);
    chime(!wasAll && allDone());
  }
  function allDone() {
    return P.TUNINGS[tuning].strings.every(function (_, i) { return done[i]; });
  }

  // ---------- Audio input + detection ----------
  var ctx = null, analyser = null, buf = null;
  var history = [], lastIdx = -1, lastSound = 0;

  function median(a) { var b = a.slice().sort(function (x, y) { return x - y; }); return b[b.length >> 1]; }

  function tick() {
    requestAnimationFrame(tick);
    moveNeedle();
    if (!analyser || ctx.state !== 'running') return;
    var now = performance.now();
    if (now < mutedUntil) { history = []; return; }

    analyser.getFloatTimeDomainData(buf);
    var level = P.rms(buf);
    if (level < 0.004) {
      if (now - lastSound > 1200 && (history.length || lastIdx >= 0)) {
        history = []; lastIdx = -1; held.idx = -1; confirmed = -1; showIdle();
      }
      return;
    }
    var r = P.yin(buf, ctx.sampleRate, { minFreq: 60, maxFreq: 700 });
    if (!r || r.clarity < 0.85) return;
    lastSound = now;

    // Drop a reading that jumps an octave against the rest (pluck transients).
    if (history.length >= 3 && Math.abs(P.cents(r.freq, median(history))) > 600) history = [];
    history.push(r.freq);
    if (history.length > 5) history.shift();
    if (history.length < 3) return;
    var f = median(history);

    var idx, c, target;
    if (locked >= 0) {
      idx = locked;
      target = P.midiFreq(P.TUNINGS[tuning].strings[idx].midi);
      c = P.cents(f, target);
    } else {
      var m = P.matchString(f, tuning, lastIdx);
      idx = m.index; c = m.cents; target = m.target;
    }
    if (idx !== lastIdx) confirmed = -1;
    lastIdx = idx;
    confirm(idx, show(idx, c, f, target), now);
  }

  function keepAwake() {
    if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
    navigator.wakeLock.request('screen').catch(function () {});
  }

  // Switch on straight away. Some browsers only let sound start after a tap,
  // so if that happens a single "tap to switch on" button appears.
  var starting = false;
  function start() {
    if (analyser) { resume(); return; }
    if (starting) return;
    starting = true;
    var err = $('err');
    err.hidden = true;
    var AC = window.AudioContext || window.webkitAudioContext;
    ctx = ctx || new AC();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      err.textContent = 'This browser can\'t use the microphone. Open the tuner in Chrome or Safari.';
      err.hidden = false;
      return;
    }
    navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
    }).then(function (s) {
      var src = ctx.createMediaStreamSource(s);
      analyser = ctx.createAnalyser();
      analyser.fftSize = 4096;
      buf = new Float32Array(analyser.fftSize);
      src.connect(analyser);
      starting = false;
      keepAwake();
      showIdle();
      resume();
    }).catch(function (e) {
      starting = false;
      if (e && e.name === 'NotAllowedError') {
        err.textContent = 'The tuner needs the microphone. Allow it for this app in your phone\'s settings, then tap below.';
      } else {
        err.textContent = 'Couldn\'t start the microphone (' + (e && e.message || e) + ').';
      }
      err.hidden = false;
      $('tap').hidden = false;
    });
  }
  function resume() {
    if (!ctx) return;
    if (ctx.state === 'running') { $('tap').hidden = true; return; }
    ctx.resume().then(function () { $('tap').hidden = ctx.state === 'running'; });
    setTimeout(function () { if (ctx.state !== 'running') $('tap').hidden = false; }, 500);
  }

  // ---------- Events ----------
  $('tap').addEventListener('click', start);
  document.addEventListener('pointerdown', function () { if (ctx && ctx.state !== 'running') resume(); });
  document.querySelectorAll('.switch button').forEach(function (b) {
    b.addEventListener('click', function () {
      if (tuning === b.dataset.tuning) return;
      tuning = b.dataset.tuning; save('tuning', tuning);
      done = {}; locked = -1; history = []; lastIdx = -1; confirmed = -1;
      paintTuning(); drawStrings(); showIdle();
    });
  });
  stringsEl.addEventListener('click', function (e) {
    var b = e.target.closest('.str'); if (!b) return;
    var i = +b.dataset.i;
    locked = locked === i ? -1 : i;
    history = []; lastIdx = -1; confirmed = -1;
    showIdle();
  });
  $('reset').addEventListener('click', function () {
    done = {}; locked = -1; confirmed = -1; showIdle();
  });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') {
      if (ctx) resume();
      if (analyser) keepAwake();
    }
  });

  // ---------- Install as an app ----------
  var installPrompt = null;
  var standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  function paintInstall() { $('install').hidden = !installPrompt || standalone; }
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault(); installPrompt = e; paintInstall();
  });
  window.addEventListener('appinstalled', function () { installPrompt = null; standalone = true; paintInstall(); });
  $('install').addEventListener('click', function () {
    if (!installPrompt) return;
    installPrompt.prompt();
    installPrompt.userChoice.then(function () { installPrompt = null; paintInstall(); });
  });

  paintTuning(); drawStrings(); showIdle(); paintInstall();
  requestAnimationFrame(tick);
  start();

  if ('serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }
})();
