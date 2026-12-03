// Picks the page route from <meta name="route">, the hash or the query.
// No route means the live-lit site. Add new routes to ROUTES and build_routes.py.
(() => {
    "use strict";
    const LIT = {
        scripts: ["js/lit.js"],
        // The background picture first, then what the lighting needs, then the weather.
        preload: [
            ["witcher-bg.jpg", "image", "high"],
            ["js/lit.js", "script", "high"],
            ["images/lit/sky-mask.png", "image", "high"],
            ["images/lit/border.png", "image"],
            ["images/lit/ring.png", "image"],
            ["js/seasons.js", "script"],
            ["js/easter-egg.js", "script"],
        ],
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

    // Show what there is after this long, ready or not.
    const MAX_WAIT_MS = 6000;

    const waitForImage = src => new Promise(done => {
        const image = new Image();

        image.onload = image.onerror = done;
        image.src = src;
    });

    const images = ["images/rune-border.webp", "images/banner.webp", "images/avatar.webp"]
        .concat(config.pending ? [] : ["images/avatar-frame.webp"]);

    window.route = { name, flags: new Set(words), home, staticUrl: home + "static/" };

    // Hide the card until everything it shows has loaded.
    html.classList.add("loading");

    // Load order: background picture, video, lighting, weather, then the card.
    // First visit (or last seen by day): the plain picture shows at once.
    // Otherwise: the saved snapshot shows, and the plain picture stays hidden, so daylight never flashes first.
    let backgroundReady = null;

    if (config.pending) {
        const readSaved = storageKey => {
            try { return localStorage.getItem(storageKey); } catch (error) { return null; }
        };

        const snapshot = readSaved("lit-last-bg");
        const savedColours = readSaved("lit-last-bg-tone");
        let isDay = false;
        let placeholder = savedColours && /^[rgb(),\d]+$/.test(savedColours) ? savedColours : null;
        let sceneWeights = null;

        // No saved scene: day, like the plain picture.
        try { sceneWeights = JSON.parse(readSaved("lit-last-scene")); } catch (error) { }
        if (!sceneWeights || !isFinite(sceneWeights.golden) || !isFinite(sceneWeights.night)) {
            sceneWeights = { golden: 0, night: 0 };
        }
        isDay = sceneWeights.golden <= 0.004 && sceneWeights.night <= 0.004;
        if (isDay || !placeholder) {
            // No saved colours: use the last scene.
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

        // The gradient is only for when there is no picture to show: never on a refresh.
        const hasSnapshot = !isDay && snapshot && snapshot.startsWith("data:image/");
        const picture = isDay ? "witcher-bg.jpg" : hasSnapshot ? snapshot : null;
        const needsGradient = !picture || !readSaved("lit-last-scene");

        placeholderStyle.textContent =
            `${needsGradient ? `html.bg-wait .--site-bg { background: linear-gradient(${placeholder}) }` : ""}
      ${isDay ? "" : "html.bg-wait .bg-video { visibility: hidden }"}
      .scene-picture { position: absolute; left: 0; top: 0; width: 100%; height: 100%; z-index: 1;
        object-fit: cover; object-position: 50% 0; opacity: 0; transition: opacity .5s ease-out }
      html.scene-pre .scene-picture { opacity: 1; transition: none }
`;
        if (picture) {
            const pictureElement = new Image();

            // Decoded with the first paint; a CSS background would come a few frames late.
            pictureElement.decoding = "sync";
            pictureElement.fetchPriority = "high";
            pictureElement.className = "scene-picture";
            pictureElement.alt = "";
            pictureElement.setAttribute("aria-hidden", "true");
            pictureElement.onerror = () => pictureElement.remove();
            pictureElement.src = picture;
            html.classList.add("scene-pre");

            const addPicture = () => {
                const background = document.querySelector(".--site-bg");
                if (background) background.append(pictureElement);
                return !!background;
            };

            const watcher = new MutationObserver(() => { if (addPicture()) watcher.disconnect(); });

            watcher.observe(html, { childList: true, subtree: true });
            pictureElement.addEventListener("transitionend", () => pictureElement.remove());
        }
        document.head.append(placeholderStyle);
        html.classList.add("bg-wait");

        // Wait for the live background.
        backgroundReady = new Promise(done => {
            window.litBackgroundReady = done;
            setTimeout(done, MAX_WAIT_MS);
        });
        backgroundReady.then(() => html.classList.remove("bg-wait", "scene-pre"));
    }
    if (config.pending) html.classList.add(config.pending);
    for (const [href, assetType, priority] of config.preload || []) {
        const preloadLink = document.createElement("link");

        preloadLink.rel = "preload";
        preloadLink.href = href;
        preloadLink.as = assetType;
        if (priority) preloadLink.fetchPriority = priority;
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
    }, MAX_WAIT_MS);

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
