// Pitch detection and string matching for the tuner.
// Works in the browser (window.Pitch) and in Node (require) for tests.
(function (root) {
  'use strict';

  // YIN pitch detector (de Cheveigné & Kawahara, 2002).
  // Returns { freq, clarity } or null when no clear pitch is found.
  function yin(buf, sampleRate, opts) {
    opts = opts || {};
    var threshold = opts.threshold || 0.12;
    var minF = opts.minFreq || 60;
    var maxF = opts.maxFreq || 1000;
    var n = buf.length;
    var maxTau = Math.min(Math.floor(sampleRate / minF), n >> 1);
    var minTau = Math.max(2, Math.floor(sampleRate / maxF));
    var w = n - maxTau - 1;
    var d = new Float32Array(maxTau + 2);

    for (var tau = 1; tau <= maxTau + 1; tau++) {
      var s = 0;
      for (var i = 0; i < w; i++) {
        var x = buf[i] - buf[i + tau];
        s += x * x;
      }
      d[tau] = s;
    }

    // Cumulative mean normalised difference.
    var c = new Float32Array(maxTau + 2);
    c[0] = 1;
    var running = 0;
    for (tau = 1; tau <= maxTau + 1; tau++) {
      running += d[tau];
      c[tau] = running ? (d[tau] * tau) / running : 1;
    }

    var found = -1;
    for (tau = minTau; tau <= maxTau; tau++) {
      if (c[tau] < threshold) {
        while (tau + 1 <= maxTau && c[tau + 1] < c[tau]) tau++;
        found = tau;
        break;
      }
    }
    if (found < 0) {
      var best = 1;
      for (tau = minTau; tau <= maxTau; tau++) {
        if (c[tau] < best) { best = c[tau]; found = tau; }
      }
      if (best > 0.3) return null;
    }

    // Parabolic interpolation for sub-sample accuracy.
    var t = found;
    if (found > 1 && found < maxTau + 1) {
      var a = c[found - 1], b = c[found], e = c[found + 1];
      var den = a + e - 2 * b;
      if (den) t = found + (a - e) / (2 * den);
    }
    return { freq: sampleRate / t, clarity: 1 - c[found] };
  }

  function rms(buf) {
    var s = 0;
    for (var i = 0; i < buf.length; i++) s += buf[i] * buf[i];
    return Math.sqrt(s / buf.length);
  }

  var NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  function midiFreq(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function cents(f, ref) { return 1200 * Math.log2(f / ref); }

  // Each string: label shown, spoken name, midi note.
  var TUNINGS = {
    standard: {
      name: 'Standard',
      strings: [
        { label: 'E', spoken: 'Low E', midi: 40 },
        { label: 'A', spoken: 'A', midi: 45 },
        { label: 'D', spoken: 'D', midi: 50 },
        { label: 'G', spoken: 'G', midi: 55 },
        { label: 'B', spoken: 'B', midi: 59 },
        { label: 'E', spoken: 'High E', midi: 64 }
      ]
    },
    dropd: {
      name: 'Drop D',
      strings: [
        { label: 'D', spoken: 'Low D', midi: 38 },
        { label: 'A', spoken: 'A', midi: 45 },
        { label: 'D', spoken: 'D', midi: 50 },
        { label: 'G', spoken: 'G', midi: 55 },
        { label: 'B', spoken: 'B', midi: 59 },
        { label: 'E', spoken: 'High E', midi: 64 }
      ]
    }
  };

  // Pick the string the played note belongs to. `prev` (index) gets a small
  // bonus so the choice doesn't flicker when a string sits between two targets.
  function matchString(freq, tuning, prev) {
    var strings = TUNINGS[tuning].strings;
    var best = -1, bestAbs = Infinity, bestCents = 0;
    for (var i = 0; i < strings.length; i++) {
      var c = cents(freq, midiFreq(strings[i].midi));
      var score = Math.abs(c) - (i === prev ? 40 : 0);
      if (score < bestAbs) { bestAbs = score; best = i; bestCents = c; }
    }
    return { index: best, cents: bestCents, target: midiFreq(strings[best].midi) };
  }

  function noteName(freq) {
    var m = Math.round(69 + 12 * Math.log2(freq / 440));
    return NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
  }

  var api = { yin: yin, rms: rms, cents: cents, midiFreq: midiFreq, TUNINGS: TUNINGS, matchString: matchString, noteName: noteName };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Pitch = api;
})(typeof self !== 'undefined' ? self : this);
