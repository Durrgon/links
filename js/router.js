// Tiny router, loaded in <head> of every page (keep it small: it blocks rendering briefly).
//
// A route is picked from, in order:
//   1. <meta name="route" content="..."> in the page: the real URLs, e.g. /links/lit/,
//      whose folders scripts/build_routes.py generates from index.html (with
//      <base href="../"> so every asset path still works);
//   2. a word in the hash or query: #static, #lit, ?lit (older links). Other words are
//      flags (e.g. #panel), available as route.flags.
// No route means the site itself, which is the live-lit version. Without JavaScript
// (or WebGL2) every route is just the static page.
//
// Adding a route: add it to ROUTES, list it in
// scripts/build_routes.py if it should have its own URL, and run that script.
(() => {
  "use strict";
  const LIT = {
    scripts: ["js/lit.js"],
    preload: [["js/lit.js", "script"], ["images/lit/border.png", "image"], ["images/lit/ring.png", "image"]],
    pending: "lit-pending",   // hides the static ring and border until js/lit.js has started
  };
  const ROUTES = {
    "": LIT,                    // the site itself (/links/) is the live-lit version
    lit: LIT,                   // older /lit/, #lit, ?lit links
    static: {},                 // /static/ or #static: the plain page, no live lighting
  };

  const html = document.documentElement;
  const meta = document.querySelector('meta[name="route"]');
  const words = (location.hash.slice(1) + "&" + location.search.slice(1))
    .split(/[&+/]/).map(w => decodeURIComponent(w.split("=")[0])).filter(Boolean);
  const name = meta ? meta.content : words.find(w => w && w in ROUTES) || "";
  const config = ROUTES[name] || ROUTES[""];
  const home = new URL("./", document.baseURI).href;
  window.route = { name, flags: new Set(words), home, staticUrl: home + "static/" };

  // The card stays hidden (space kept) until what it shows has loaded, so it appears
  // complete in one go; a route with "pending" shows it itself once it has started.
  // After 3 s it is shown regardless.
  html.classList.add("loading");

  // Live-lit loads in one fixed order, whatever arrives first:
  //   1. at once: a placeholder in the scene's colours (the last visit's background, or a
  //      day / golden hour / night gradient for the time), then, once decoded, a snapshot of
  //      the last visit's graded background (js/lit.js saves both);
  //   2. js/lit.js's own background (it calls window.litBackgroundReady; the snapshot fades
  //      out over it), or the plain video if it decides it's day; bgReady resolves here;
  //   3. snow and leaves (js/seasons.js waits for bgReady);
  //   4. the card with its lit frame, hat or bauble (pageReady includes bgReady).
  // The plain video stays hidden until step 2, so it can never show daylight first.
  let bgUp = null;
  if (config.pending) {
    const read = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
    const snap = read("lit-last-bg"), tone = read("lit-last-bg-tone");
    let placeholder = tone && /^[rgb(),\d]+$/.test(tone) ? tone : null;
    if (!placeholder) {
      // no saved colours: the time of day, roughly (sunrise ~7, sunset ~18; js/lit.js works
      // it out properly), or the last scene's weights if there are any
      const DAY = [[128, 166, 201], [176, 196, 214], [167, 163, 156], [124, 118, 106], [82, 86, 74], [58, 64, 52], [40, 45, 36], [26, 29, 23]];
      const GOLD = [[58, 47, 110], [122, 74, 124], [224, 138, 74], [201, 138, 92], [138, 96, 72], [86, 66, 50], [52, 40, 30], [28, 22, 16]];
      const NIGHT = [[11, 15, 36], [20, 26, 56], [35, 40, 74], [44, 46, 69], [32, 34, 47], [21, 22, 29], [14, 15, 20], [8, 9, 12]];
      let w = null;
      try { w = JSON.parse(read("lit-last-scene")); } catch (e) {}
      if (!w || !isFinite(w.golden) || !isFinite(w.night)) {
        const h = new Date().getHours() + new Date().getMinutes() / 60;
        const near = Math.min(Math.abs(h - 7), Math.abs(h - 18));
        w = { golden: Math.max(0, Math.min(1, 1.75 - near)), night: h < 6 || h > 19.5 ? 1 : 0 };
      }
      const g = Math.min(1, w.golden) * (1 - Math.min(1, w.night)), n = Math.min(1, w.night);
      placeholder = DAY.map((d, i) => "rgb(" + d.map((c, k) =>
        Math.round((c + (GOLD[i][k] - c) * g) * (1 - n) + NIGHT[i][k] * n)).join(",") + ")").join(",");
    }
    const st = document.createElement("style");
    st.textContent = `html.bg-wait .--site-bg { background: linear-gradient(${placeholder}) }
      html.bg-wait .bg-video { visibility: hidden }\n`;
    if (snap && snap.startsWith("data:image/")) {
      st.textContent += `html.lit-pending .--site-bg::before, html.lit .--site-bg::before {
          background: url("${snap}") 50% 0 / cover no-repeat;
          opacity: 0; transition: opacity .5s ease-out }
        html.scene-pre .--site-bg::before { opacity: 1; transition: none }
        html.scene-pre:not(.scene-snap) .--site-bg::before { visibility: hidden }`;
      html.classList.add("scene-pre");
      const img = new Image();
      img.src = snap;
      (img.decode ? img.decode() : Promise.resolve()).then(() => html.classList.add("scene-snap"), () => {});
    }
    document.head.append(st);
    html.classList.add("bg-wait");
    // step 2: js/lit.js says its background is up (or gives up); 3 s at most
    bgUp = new Promise(done => { window.litBackgroundReady = done; setTimeout(done, 3000); });
    bgUp.then(() => html.classList.remove("bg-wait", "scene-pre"));
  }
  if (config.pending) html.classList.add(config.pending);
  for (const [href, as] of config.preload || []) {
    const l = document.createElement("link");
    l.rel = "preload"; l.href = href; l.as = as;
    document.head.append(l);
  }
  const image = src => new Promise(done => { const i = new Image(); i.onload = i.onerror = done; i.src = src; });
  const images = ["images/rune-border.webp", "images/banner.webp", "images/avatar.webp"]
    .concat(config.pending ? [] : ["images/avatar-frame.webp"]);
  // Things appear in order: the background, then what floats over it (js/seasons.js waits
  // for bgReady), then the card (pageReady includes the background too).
  window.bgReady = bgUp || new Promise(done => document.addEventListener("DOMContentLoaded", () => {
    const video = document.querySelector(".bg-video");
    if (video && video.poster) image(video.poster).then(done); else done();
  }));
  window.pageReady = Promise.all([document.fonts ? document.fonts.load("1em Roboto") : 0, ...images.map(image), window.bgReady]);
  if (!config.pending) window.pageReady.then(() => html.classList.remove("loading"));
  setTimeout(() => {
    html.classList.remove("loading");
    if (config.pending && !html.classList.contains("lit")) html.classList.remove(config.pending);
  }, 3000);

  // the scripts every route has, then the route's own, once the page's markup is there
  // (in order: js/lit.js's panel talks to js/seasons.js)
  document.addEventListener("DOMContentLoaded", () => {
    for (const src of ["js/seasons.js", "js/easter-egg.js"].concat(config.scripts || [])) {
      const s = document.createElement("script");
      s.src = src;
      s.async = false;
      document.body.append(s);
    }
  });
  // a different hash may mean a different route: start over
  addEventListener("hashchange", () => location.reload());
})();
