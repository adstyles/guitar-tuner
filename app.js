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
  var voiceOn = load('voice', true);
  var locked = -1;          // string index the user tapped, or -1 for automatic
  var done = {};            // strings confirmed in tune this session

  // ---------- UI ----------
  var stringsEl = $('strings');
  function drawStrings() {
    var s = P.TUNINGS[tuning].strings;
    stringsEl.innerHTML = s.map(function (x, i) {
      var oct = Math.floor(x.midi / 12) - 1;
      return '<button class="str" id="s' + i + '" data-i="' + i + '" aria-label="' + x.spoken + ' string. Tap to lock">' +
        '<b>' + x.label + '</b><small>' + (6 - i) + ' · ' + x.label + oct + '</small></button>';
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
  function paintVoice() {
    $('voice').setAttribute('aria-pressed', String(voiceOn));
    $('voice').setAttribute('aria-label', voiceOn ? 'Voice guidance on' : 'Voice guidance off');
  }

  var readout = $('readout'), noteEl = $('note'), actionEl = $('action'), needle = $('needle'), detail = $('detail');

  function showIdle() {
    noteEl.textContent = '–';
    actionEl.textContent = locked >= 0 ? 'Pluck the ' + P.TUNINGS[tuning].strings[locked].spoken + ' string' : 'Pluck a string';
    actionEl.style.color = '';
    needle.classList.remove('on');
    needle.style.left = '50%';
    readout.classList.remove('good');
    detail.innerHTML = '&nbsp;';
    paintStrings(-1);
  }

  function instruction(c) {
    var a = Math.abs(c);
    if (a <= IN_TUNE) return { key: 'ok', text: 'In tune', say: 'in tune' };
    var up = c < 0;
    var amt = a > 100 ? 'way' : a > 30 ? 'lot' : a > 12 ? 'bit' : 'touch';
    var words = { way: 'a long way', lot: 'a lot', bit: 'a bit', touch: 'a touch' }[amt];
    return {
      key: (up ? 'up-' : 'down-') + amt,
      text: (up ? 'Tighten ' : 'Loosen ') + words + (up ? ' ↑' : ' ↓'),
      say: (up ? 'tighten ' : 'loosen ') + words
    };
  }

  function show(idx, c, freq, target) {
    var s = P.TUNINGS[tuning].strings[idx];
    var ins = instruction(c);
    var oct = Math.floor(s.midi / 12) - 1;
    noteEl.innerHTML = s.label + '<sub>' + oct + '</sub>';
    actionEl.textContent = ins.text;
    var col = ins.key === 'ok' ? 'var(--good)' : c < 0 ? 'var(--flat)' : 'var(--sharp)';
    actionEl.style.color = col;
    needle.style.background = col;
    var clamped = Math.max(-50, Math.min(50, c));
    needle.style.left = (50 + clamped) + '%';
    needle.classList.add('on');
    readout.classList.toggle('good', ins.key === 'ok');
    detail.textContent = freq.toFixed(1) + ' Hz · target ' + target.toFixed(1) + ' Hz · ' + (c > 0 ? '+' : '') + Math.round(c) + ' cents';
    paintStrings(idx);
    return ins;
  }

  // ---------- Voice + sounds ----------
  var mutedUntil = 0;      // ignore the mic while we are talking, so we don't hear ourselves
  var speaking = false;
  var synth = window.speechSynthesis;

  function say(text) {
    if (!voiceOn || !synth) return;
    synth.cancel();
    var u = new SpeechSynthesisUtterance(text);
    u.rate = 1.1;
    u.lang = 'en-GB';
    speaking = true;
    mutedUntil = performance.now() + 4000; // safety in case onend never fires
    u.onend = u.onerror = function () { speaking = false; mutedUntil = performance.now() + 350; };
    synth.speak(u);
  }

  function chime() {
    if (!ctx) return;
    var t = ctx.currentTime;
    [880, 1318.5].forEach(function (f, i) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0, t + i * 0.12);
      g.gain.linearRampToValueAtTime(0.25, t + i * 0.12 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.12 + 0.35);
      o.connect(g); g.connect(ctx.destination);
      o.start(t + i * 0.12); o.stop(t + i * 0.12 + 0.4);
    });
    mutedUntil = Math.max(mutedUntil, performance.now() + 700);
    if (navigator.vibrate) navigator.vibrate([40, 60, 40]);
  }

  // ---------- Coaching logic ----------
  var lastSpoken = { idx: -1, key: '', at: 0 };
  var held = { idx: -1, key: '', since: 0 };

  function coach(idx, ins, now) {
    if (held.idx !== idx || held.key !== ins.key) held = { idx: idx, key: ins.key, since: now };
    var heldFor = now - held.since;
    var s = P.TUNINGS[tuning].strings[idx];

    if (ins.key === 'ok') {
      if (heldFor < 450) return;
      if (lastSpoken.idx === idx && lastSpoken.key === 'ok') return;
      done[idx] = true;
      paintStrings(idx);
      chime();
      var all = P.TUNINGS[tuning].strings.every(function (_, i) { return done[i]; });
      setTimeout(function () { say(s.spoken + ' in tune.' + (all ? ' All six strings are in tune.' : '')); }, 500);
      lastSpoken = { idx: idx, key: 'ok', at: now };
      return;
    }

    if (heldFor < 300) return;
    var changed = lastSpoken.idx !== idx || lastSpoken.key !== ins.key;
    if (!changed && now - lastSpoken.at < 3500) return;
    if (changed && now - lastSpoken.at < 1200 && lastSpoken.idx === idx) return; // don't chatter while the peg turns
    if (done[idx]) { done[idx] = false; paintStrings(idx); }
    var prefix = lastSpoken.idx === idx ? '' : s.spoken + '. ';
    say(prefix + ins.say.charAt(0).toUpperCase() + ins.say.slice(1));
    lastSpoken = { idx: idx, key: ins.key, at: now };
  }

  // ---------- Audio input + detection ----------
  var ctx = null, analyser = null, buf = null, stream = null;
  var history = [], lastIdx = -1, silentSince = 0, lastSound = 0;

  function median(a) { var b = a.slice().sort(function (x, y) { return x - y; }); return b[b.length >> 1]; }

  function tick() {
    requestAnimationFrame(tick);
    if (!analyser) return;
    var now = performance.now();
    if (speaking || now < mutedUntil) { history = []; return; }

    analyser.getFloatTimeDomainData(buf);
    var level = P.rms(buf);
    if (level < 0.004) {
      if (now - lastSound > 1200) { if (history.length || lastIdx >= 0) { history = []; lastIdx = -1; held.idx = -1; showIdle(); } }
      return;
    }
    var r = P.yin(buf, ctx.sampleRate, { minFreq: 60, maxFreq: 700 });
    if (!r || r.clarity < 0.85) return;
    lastSound = now;

    // Drop a reading that jumps an octave against the rest (pluck transients).
    if (history.length >= 3) {
      var m0 = median(history);
      if (Math.abs(P.cents(r.freq, m0)) > 600) { history = []; }
    }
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
    lastIdx = idx;
    var ins = show(idx, c, f, target);
    coach(idx, ins, now);
  }

  var wakeLock = null;
  function keepAwake() {
    if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
    navigator.wakeLock.request('screen').then(function (l) { wakeLock = l; }).catch(function () {});
  }

  function setStatus(text, live) { var s = $('status'); s.textContent = text; s.classList.toggle('live', !!live); }

  function start() {
    var err = $('err');
    err.hidden = true;
    // Unlock speech on iOS: it must start inside a tap.
    if (synth) { var u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u); }
    var AC = window.AudioContext || window.webkitAudioContext;
    ctx = ctx || new AC();
    if (ctx.state === 'suspended') ctx.resume();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      err.textContent = 'This browser can\'t use the microphone. Open the tuner in Safari or Chrome over https.';
      err.hidden = false;
      return;
    }
    navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
    }).then(function (s) {
      stream = s;
      var src = ctx.createMediaStreamSource(s);
      analyser = ctx.createAnalyser();
      analyser.fftSize = 4096;
      buf = new Float32Array(analyser.fftSize);
      src.connect(analyser);
      $('start').hidden = true;
      setStatus('Listening', true);
      keepAwake();
      showIdle();
      say('Ready. Pluck a string.');
    }).catch(function (e) {
      err.textContent = e && e.name === 'NotAllowedError'
        ? 'Microphone access was blocked. Allow it for this site in your browser settings, then try again.'
        : 'Couldn\'t start the microphone (' + (e && e.message || e) + ').';
      err.hidden = false;
    });
  }

  // ---------- Events ----------
  $('go').addEventListener('click', start);
  document.querySelectorAll('.seg button').forEach(function (b) {
    b.addEventListener('click', function () {
      if (tuning === b.dataset.tuning) return;
      tuning = b.dataset.tuning; save('tuning', tuning);
      done = {}; locked = -1; history = []; lastIdx = -1; lastSpoken = { idx: -1, key: '', at: 0 };
      paintTuning(); drawStrings(); showIdle();
      say(P.TUNINGS[tuning].name + ' tuning.');
    });
  });
  $('voice').addEventListener('click', function () {
    voiceOn = !voiceOn; save('voice', voiceOn); paintVoice();
    if (!voiceOn && synth) synth.cancel();
  });
  stringsEl.addEventListener('click', function (e) {
    var b = e.target.closest('.str'); if (!b) return;
    var i = +b.dataset.i;
    locked = locked === i ? -1 : i;
    history = []; lastIdx = -1;
    showIdle();
  });
  $('reset').addEventListener('click', function () {
    done = {}; locked = -1; lastSpoken = { idx: -1, key: '', at: 0 }; showIdle();
  });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') {
      if (ctx && ctx.state === 'suspended') ctx.resume();
      if (analyser) keepAwake();
    }
  });

  paintTuning(); paintVoice(); drawStrings(); showIdle();
  requestAnimationFrame(tick);

  // ---------- Install as an app ----------
  var installPrompt = null;
  var standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  function paintInstall() {
    var can = !!installPrompt && !standalone;
    $('install').hidden = !can;
    $('install2').hidden = !can;
    // No prompt from the browser (iPhone, or Chrome hasn't offered yet): show the manual route.
    $('installhint').hidden = can || standalone;
    if (/iPhone|iPad|iPod/.test(navigator.userAgent)) {
      $('installhint').innerHTML = 'To install: tap <b>Share</b>, then <b>Add to Home Screen</b>.';
    }
  }
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    installPrompt = e;
    paintInstall();
  });
  window.addEventListener('appinstalled', function () {
    installPrompt = null; standalone = true; paintInstall();
  });
  function install() {
    if (!installPrompt) return;
    installPrompt.prompt();
    installPrompt.userChoice.then(function () { installPrompt = null; paintInstall(); });
  }
  $('install').addEventListener('click', install);
  $('install2').addEventListener('click', install);
  paintInstall();

  if ('serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }
})();
