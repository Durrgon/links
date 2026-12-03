// Picks the page route from <meta name="route">, the hash or the query.
// No route means the live-lit site. Add new routes to ROUTES and build_routes.py.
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
        .split(/[&+/]/).map(word => decodeURIComponent(word.split("=")[0])).filter(Boolean);

    const name = meta ? meta.content : words.find(word => word && word in ROUTES) || "";
    const config = ROUTES[name] || ROUTES[""];
    const home = new URL("./", document.baseURI).href;

    const waitForImage = src => new Promise(done => {
        const image = new Image();

        image.onload = image.onerror = done;
        image.src = src;
    });

    const images = ["images/rune-border.webp", "images/banner.webp", "images/avatar.webp"]
        .concat(config.pending ? [] : ["images/avatar-frame.webp"]);

    window.route = { name, flags: new Set(words), home, staticUrl: home + "static/" };

    // Hide the card until everything it shows has loaded (3 s at most).
    html.classList.add("loading");

    // Load order: placeholder, saved snapshot, live background, snow, then the card.
    // The plain video stays hidden until then, so daylight never flashes first.
    let backgroundReady = null;

    if (config.pending) {
        const readSaved = storageKey => {
            try { return localStorage.getItem(storageKey); } catch (error) { return null; }
        };

        const snapshot = readSaved("lit-last-bg");
        const savedColours = readSaved("lit-last-bg-tone");
        let placeholder = savedColours && /^[rgb(),\d]+$/.test(savedColours) ? savedColours : null;

        if (!placeholder) {
            // No saved colours: use the last scene or the time of day.
            const DAY = [
                [128, 166, 201], [176, 196, 214], [167, 163, 156], [124, 118, 106],
                [82, 86, 74], [58, 64, 52], [40, 45, 36], [26, 29, 23],
            ];

            const GOLD = [
                [58, 47, 110], [122, 74, 124], [224, 138, 74], [201, 138, 92],
                [138, 96, 72], [86, 66, 50], [52, 40, 30], [28, 22, 16],
            ];

            const NIGHT = [
                [11, 15, 36], [20, 26, 56], [35, 40, 74], [44, 46, 69],
                [32, 34, 47], [21, 22, 29], [14, 15, 20], [8, 9, 12],
            ];

            let sceneWeights = null;

            try { sceneWeights = JSON.parse(readSaved("lit-last-scene")); } catch (error) { }
            if (!sceneWeights || !isFinite(sceneWeights.golden) || !isFinite(sceneWeights.night)) {
                const hour = new Date().getHours() + new Date().getMinutes() / 60;
                const hoursFromSun = Math.min(Math.abs(hour - 7), Math.abs(hour - 18));

                sceneWeights = {
                    golden: Math.max(0, Math.min(1, 1.75 - hoursFromSun)),
                    night: hour < 6 || hour > 19.5 ? 1 : 0,
                };
            }

            const goldenWeight = Math.min(1, sceneWeights.golden) * (1 - Math.min(1, sceneWeights.night));
            const nightWeight = Math.min(1, sceneWeights.night);
            const mix = (from, to, amount) => from + (to - from) * amount;

            const mixChannel = (value, band, channel) =>
                Math.round(mix(mix(value, GOLD[band][channel], goldenWeight), NIGHT[band][channel], nightWeight));

            const mixBand = (colour, band) =>
                `rgb(${colour.map((value, channel) => mixChannel(value, band, channel)).join(",")})`;

            placeholder = DAY.map(mixBand).join(",");
        }

        const placeholderStyle = document.createElement("style");

        placeholderStyle.textContent = `html.bg-wait .--site-bg { background: linear-gradient(${placeholder}) }
      html.bg-wait .bg-video { visibility: hidden }\n`;
        if (snapshot && snapshot.startsWith("data:image/")) {
            placeholderStyle.textContent += `html.lit-pending .--site-bg::before, html.lit .--site-bg::before {
          background: url("${snapshot}") 50% 0 / cover no-repeat;
          opacity: 0; transition: opacity .5s ease-out }
        html.scene-pre .--site-bg::before { opacity: 1; transition: none }
        html.scene-pre:not(.scene-snap) .--site-bg::before { visibility: hidden }`;
            html.classList.add("scene-pre");
            const snapshotImage = new Image();

            snapshotImage.src = snapshot;
            (snapshotImage.decode ? snapshotImage.decode() : Promise.resolve())
                .then(() => html.classList.add("scene-snap"), () => { });
        }
        document.head.append(placeholderStyle);
        html.classList.add("bg-wait");

        // Wait for the live background, 3 s at most.
        backgroundReady = new Promise(done => {
            window.litBackgroundReady = done;
            setTimeout(done, 3000);
        });
        backgroundReady.then(() => html.classList.remove("bg-wait", "scene-pre"));
    }
    if (config.pending) html.classList.add(config.pending);
    for (const [href, assetType] of config.preload || []) {
        const preloadLink = document.createElement("link");

        preloadLink.rel = "preload";
        preloadLink.href = href;
        preloadLink.as = assetType;
        document.head.append(preloadLink);
    }

    // Background first, then snow, then the card.
    window.bgReady = backgroundReady || new Promise(done => document.addEventListener("DOMContentLoaded", () => {
        const video = document.querySelector(".bg-video");
        if (video && video.poster) waitForImage(video.poster).then(done); else done();
    }));
    window.pageReady = Promise.all([
        document.fonts ? document.fonts.load("1em Roboto") : 0,
        ...images.map(waitForImage),
        window.bgReady,
    ]);
    if (!config.pending) window.pageReady.then(() => html.classList.remove("loading"));
    setTimeout(() => {
        html.classList.remove("loading");
        if (config.pending && !html.classList.contains("lit")) html.classList.remove(config.pending);
    }, 3000);

    // Shared scripts first, then the route's own.
    document.addEventListener("DOMContentLoaded", () => {
        for (const src of ["js/seasons.js", "js/easter-egg.js"].concat(config.scripts || [])) {
            const script = document.createElement("script");

            script.src = src;
            script.async = false;
            document.body.append(script);
        }
    });

    // A new hash may mean a new route.
    addEventListener("hashchange", () => location.reload());
})();
