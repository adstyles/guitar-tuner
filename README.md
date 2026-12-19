# Guitar tuner

A hands-free guitar tuner that runs in the browser and installs on a phone.

- Pluck any string: it detects which string it is and shows how far off it is.
- Says out loud whether to tighten or loosen the peg, and chimes when the string is in tune.
- Standard (E A D G B E) and drop D (D A D G B E) tuning.
- Tap a string to lock onto it when it's far out of tune.
- Keeps the screen awake while listening and works offline once installed.

Plain HTML, CSS and JavaScript, no build step. `pitch.js` holds the YIN pitch detector and the tunings; `app.js` holds the UI and voice coaching. Bump `CACHE` in `sw.js` when files change so installed copies update.

Hosted with GitHub Pages from the `main` branch.
