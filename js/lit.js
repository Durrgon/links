// Live-lit avatar ring and rune border, drawn with WebGL2 over the page.
// The static images stay underneath as the fallback.
(() => {
    "use strict";

    // --- Constants ---
    const MAX_LIGHTS = 20;
    const BALL_CORE = 0.35;

    // The video (or its poster on phones) shrunk to this size, ~10 times a second.
    const GRID_X = 4;
    const GRID_Y = 3;
    const SAMPLE_WIDTH = 32;
    const SAMPLE_HEIGHT = 18;

    const SKY_MASK = "images/lit/sky-mask.png";
    const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
    const BORDER = { src: "images/lit/border.png", size: 944, slice: 104, tile: 736 };
    const RING = { src: "images/lit/ring.png" };

    const HAT = {
        color: "images/hat/santa-hat-color.png", shading: "images/hat/santa-hat-shading.png",
        tailColor: "images/hat/santa-hat-tail-color.png", tailShading: "images/hat/santa-hat-tail-shading.png"
    };

    // Hat tail: pivot, bend reach and resting turn (from make_santa_hat.py).
    const HAT_TAIL = { x: 0.1818, y: 0.6135, reach: 0.1459, rest: 3.27 };

    // Light colours
    const AMBIENT = [0.35, 0.36, 0.42];
    const ENV = [0.62, 0.64, 0.70];
    const GOLD_TINT = [1.18, 0.86, 0.64];
    const NIGHT_TINT = [0.30, 0.38, 0.62];
    const SUN_COL = [1.30, 0.78, 0.45];
    const MOON_COL = [0.80, 0.88, 1.15];

    // sRGB, 0..1
    const STONES = {
        slate: [[0.35, 0.37, 0.40], [0.60, 0.62, 0.66]],
        blackslate: [[0.05, 0.055, 0.065], [0.16, 0.17, 0.19]],
    };

    const METALS = {
        gold: [1.0, 0.80, 0.45],
        silver: [0.92, 0.92, 0.94],
        red: [0.62, 0.10, 0.08],
    };

    // white: flat (almost no speckle), with a faint sheen
    const WHITE = { metal: 0.12, dark: [0.86, 0.86, 0.84], light: [0.92, 0.92, 0.90], spec: [1, 1, 1], rough: 0.45 };

    const ORNAMENTS = ["off", "glass", "peppermint", "dots", "bumpy", "portrait"];

    const ORNAMENT_COLORS = {
        red: [0.75, 0.05, 0.03], gold: [0.95, 0.62, 0.12], blue: [0.08, 0.22, 0.85],
        purple: [0.45, 0.1, 0.8], green: [0.1, 0.6, 0.12]
    };

    // Per-style ornament settings; the panel can tune them.
    const ORNAMENT_KEYS = ["ornamentOpacity", "ornamentHang", "ornamentBlend", "ornamentFadeFollow",
        "ornamentFadeX", "ornamentFadeY", "ornamentFadeStart", "ornamentFadeEnd"];

    const ORNAMENT_DEFAULTS = {
        glass: { ornamentBlend: 1 },          // blend 1: solid, the fade does nothing
        peppermint: {
            ornamentBlend: 0.3, ornamentFadeX: 0.27, ornamentFadeY: 0.25,
            ornamentFadeStart: 1.13, ornamentFadeEnd: 1.29
        },
        dots: {
            ornamentOpacity: 0.72, ornamentBlend: 0.82, ornamentFadeX: 0.79, ornamentFadeY: 0.41,
            ornamentFadeStart: 1.71, ornamentFadeEnd: 1.39
        },
        bumpy: {
            ornamentBlend: 0.76, ornamentFadeX: 0.32, ornamentFadeY: 0.16,
            ornamentFadeStart: 0.91, ornamentFadeEnd: 1.32
        },
        portrait: {},
    };

    const STILL = [[1.5, 1.0], [10, 1.5]];    // [turning speed °/s, seconds]: set down, held

    const SOUTHERN_ZONES =
        /^(Australia|Pacific\/(Auckland|Fiji)|America\/(Argentina|Santiago|Sao_Paulo|Montevideo|Asuncion))/;

    const ZONES = {   // time zone: [latitude, longitude]
        "America/New_York": [40.7, -74.0], "America/Toronto": [43.7, -79.4], "America/Chicago": [41.9, -87.6],
        "America/Denver": [39.7, -105.0], "America/Phoenix": [33.4, -112.1], "America/Los_Angeles": [34.1, -118.2],
        "America/Vancouver": [49.3, -123.1], "America/Anchorage": [61.2, -149.9], "Pacific/Honolulu": [21.3, -157.9],
        "America/Halifax": [44.6, -63.6], "America/St_Johns": [47.6, -52.7], "America/Mexico_City": [19.4, -99.1],
        "America/Bogota": [4.7, -74.1], "America/Lima": [-12.0, -77.0], "America/Santiago": [-33.4, -70.7],
        "America/Sao_Paulo": [-23.5, -46.6], "America/Argentina/Buenos_Aires": [-34.6, -58.4],
        "Europe/London": [51.5, -0.1], "Europe/Dublin": [53.3, -6.3], "Europe/Lisbon": [38.7, -9.1],
        "Europe/Madrid": [40.4, -3.7], "Europe/Paris": [48.9, 2.4], "Europe/Brussels": [50.8, 4.4],
        "Europe/Amsterdam": [52.4, 4.9], "Europe/Berlin": [52.5, 13.4], "Europe/Rome": [41.9, 12.5],
        "Europe/Zurich": [47.4, 8.5], "Europe/Vienna": [48.2, 16.4], "Europe/Prague": [50.1, 14.4],
        "Europe/Warsaw": [52.2, 21.0], "Europe/Stockholm": [59.3, 18.1], "Europe/Oslo": [59.9, 10.8],
        "Europe/Copenhagen": [55.7, 12.6], "Europe/Helsinki": [60.2, 24.9], "Europe/Athens": [38.0, 23.7],
        "Europe/Istanbul": [41.0, 29.0], "Europe/Kyiv": [50.5, 30.5], "Europe/Moscow": [55.8, 37.6],
        "Atlantic/Reykjavik": [64.1, -21.9], "Africa/Cairo": [30.0, 31.2], "Africa/Lagos": [6.5, 3.4],
        "Africa/Nairobi": [-1.3, 36.8], "Africa/Johannesburg": [-26.2, 28.0], "Asia/Dubai": [25.2, 55.3],
        "Asia/Kolkata": [19.1, 72.9], "Asia/Bangkok": [13.8, 100.5], "Asia/Singapore": [1.35, 103.8],
        "Asia/Jakarta": [-6.2, 106.8], "Asia/Manila": [14.6, 121.0], "Asia/Shanghai": [31.2, 121.5],
        "Asia/Hong_Kong": [22.3, 114.2], "Asia/Taipei": [25.0, 121.6], "Asia/Seoul": [37.6, 127.0],
        "Asia/Tokyo": [35.7, 139.7], "Australia/Perth": [-31.95, 115.9], "Australia/Adelaide": [-34.9, 138.6],
        "Australia/Brisbane": [-27.5, 153.0], "Australia/Sydney": [-33.9, 151.2], "Australia/Melbourne": [-37.8, 145.0],
        "Pacific/Auckland": [-36.85, 174.8],
    };

    const SCENE_HOURS = {
        day: () => (sunTimes.rise + sunTimes.set) / 2,
        sunset: () => sunTimes.set,
        night: () => (sunTimes.set + 24 + sunTimes.rise) / 2 % 24,
    };

    // --- Settings and state ---
    const settings = {
        ring: { stone: "white", metal: "gold" },
        border: { stone: "blackslate", metal: "gold" },
        light: "video",            // video | pointer | orbit
        scene: "auto",             // auto (viewer's local time) | day | sunset | night | custom
        hour: 12,                  // custom: hour of the day, 0..24
        guides: false,
        showBall: false,           // debug: show where the phone-tilt ball is and what it lights
        ballRadius: 300,           // phone tilt: radius of the ball's pool of light, CSS px
        ornament: "off",           // off | glass | peppermint | dots | bumpy | portrait
        ornamentColor: "red",      // red | gold | blue | purple | green
        ornamentBlend: 0.68,       // how much the ball covers the picture
        ornamentFadeFollow: false, // fade follows the highlight
        ornamentFadeX: 0.18,       // fade centre x
        ornamentFadeY: 0.19,       // fade centre y
        ornamentFadeStart: 0.75,   // fade start (share of radius)
        ornamentFadeEnd: 1.13,     // fade end
        ornamentOpacity: 1.0,      // the ball's opacity (x its own: glass is clear in the middle)
        ornamentHang: 45,          // the cap and loop, tilted this far to the left (degrees)
        hatLight: 1.55,            // Santa hat: a fixed light above it, so it never sits dark
        ballRange: 25,             // phone tilt: degrees of tilt that take the ball to an edge
        goldButtons: true,         // a gold edge line around each link button
        ringEdge: true,            // gold line instead of the stone ring
        goldTitle: true,           // a gold line traced around the rune heading
        goldSubtitle: true,        // the subtitle in lit gold instead of yellow
        parallax: true,            // phone tilt shifts the banner a little inside its frame
        camera: false,             // experimental: a camera is the background and lights the card
        cameraFacing: "back",      // camera: back (facing away from the viewer) | front (selfie)
        cameraBlur: 14,            // camera: gaussian blur over it, CSS px
        from: "scene",             // viewer | scene
        distance: 900,             // viewer mode: how far in front of the screen, CSS px
        spread: 0.6,               // viewer mode: how far the tilt follows the scene spot (0..1)
        height: 320,               // scene mode: light height above the page, CSS px
        strength: 1.0,
        key: 1.0,                  // key lights vs fill lights
        fill: 1.0,                 // even light (ambient) multiplier
        bump: 1.6,
        sparkle: 1.0,              // glints on the metal
        extreme: true,             // big, frequent, bright glints
        goldEdges: true,           // the band's edge lines as raised gold inlay instead of grooves
        cursor: true,              // the mouse is a small light near the frame
        motion: true,              // phones: tilting the phone moves a light and the viewing angle
        tilt: false,               // WASD tilts the card (debugging)
    };

    const aim = { x: null, y: null };          // null = the card's centre
    const pinned = { x: null, y: null };       // null = brightest spot of the video

    // Experimental: use a camera as the background and light source.
    const cameraState = { stream: null, status: "" };

    // Mouse light: bright while moving, then fades.
    const cursorGlow = { level: 0, last: 0 };

    // Phone tilt works like a joystick that moves a ball of light.
    // Neutral is the first reading, and resets once the phone is held still.
    const motion = {
        active: false, gx: 0, gy: 0, x: 0, y: 0, up: null, base: null,
        ball: null, last: 0, smooth: null, rate: 0, calm: [0, 0], homing: 0
    };

    const tilt = { yaw: 0, pitch: 0 };
    const held = new Set();

    const keySources = [];      // screen positions of the key lights, for the guides

    // Rects as laid out, without the tilt (the canvas gets the same tilt as the card).
    const layout = new Map();

    // Each is a mask on a 2D canvas, remade when its size changes.
    // Text uses the browser's own layout, so it lines up exactly.
    const decals = [];

    const sunTimes = { rise: 6.5, set: 19.0, where: "" };
    const weights = { golden: 0, night: 0 };
    const intro = { e: 0, glide: 0 };           // eased progress: lighting, key-light glide
    const moon = { u: 0.62, v: 0.08, up: 1 };  // placed along their paths by the hour
    const sun = { u: 0.6, v: 0.35, up: 1 };     // up: 0 below the horizon .. 1 well above it
    const path = { rise: { u: 0.1, v: 0.4 }, set: { u: 0.6, v: 0.45 }, apex: 0.08 };

    let syncPanel = () => { };          // set by panel(): ticks the toggles to match settings
    let ornamentTuned = {};
    let revealed = false;
    let clock = null;
    let clockAt = -1e9;
    let lastTime = 0;
    let shouldRestart = false;
    let frameFailed = false;

    let bgVideoTex = null;
    let bgMaskTex = null;
    let backgroundUniforms = null;
    let bgPosterUploaded = false;
    let bgSignalled = false;
    let snapWanted = false;
    let skyBottom = 0.45;

    let shownHour = null;
    let lastWeightsTime = 0;
    let introStart = null;
    let introFrom = null;               // last scene shown; the next load starts from it
    let lastSample = -1e9;
    let lastEase = 0;
    let sampled = false;
    let settled = false;

    let uniforms;
    let texAvatar = null;
    let texBorder;
    let texRing;
    let texHat = null;
    let texHatShading = null;
    let texTail = null;
    let texTailShading = null;

    // --- Page elements ---
    const video = document.querySelector(".bg-video");
    const card = document.querySelector(".--site-main .--container-component.--instance-container02");
    const ring = document.querySelector(".avatar-frame");
    const banner = document.querySelector(".--instance-image01 .--frame>img");

    const canvas = document.createElement("canvas");
    const backgroundCanvas = document.createElement("canvas");

    // Debug: solid ring = edge of the light, dashed ring = full strength.
    const ballDot = document.createElement("div");

    const sampler = document.createElement("canvas");
    const poster = new Image();
    const measureCtx = document.createElement("canvas").getContext("2d");

    // --- Small helpers ---

    // Layout viewport size: innerWidth shrinks on pinch zoom in Firefox for Android.
    const viewW = () => document.documentElement.clientWidth || window.innerWidth;
    const viewH = () => document.documentElement.clientHeight || window.innerHeight;

    const camMirrored = () => settings.cameraFacing === "front";

    const brightnessOf = ([red, green, blue]) => 0.299 * red + 0.587 * green + 0.114 * blue;
    const warmLight = strength => [1.1 * strength, 1.05 * strength, 0.95 * strength];
    const blank = () => [0.6, 0.6, 0.65];

    const ease = (current, goal, amount) => current.forEach((value, channel) => {
        current[channel] = value + (goal[channel] - value) * amount;
    });

    const smooth = (low, high, x) => {
        const amount = Math.min(1, Math.max(0, (x - low) / (high - low)));
        return amount * amount * (3 - 2 * amount);
    };

    const easeInOutCubic = progress =>
        progress < 0.5 ? 4 * progress * progress * progress : 1 - Math.pow(-2 * progress + 2, 3) / 2;

    const easeOutCubic = progress => 1 - Math.pow(1 - progress, 3);
    const twoDigits = number => String(Math.floor(number)).padStart(2, "0");
    const formatHour = hour => `${twoDigits(hour)}:${twoDigits((hour % 1) * 60)}`;

    const fontOf = ({ fontStyle, fontWeight, fontSize, fontFamily }) =>
        `${fontStyle} ${fontWeight} ${fontSize} ${fontFamily}`;

    const loadImage = src => new Promise((resolve, reject) => {
        const image = new Image();

        image.onload = () => resolve(image);
        image.onerror = reject;
        image.src = src;
    });

    // --- These need variables from above ---
    // Any stone or metal can be the band or the runes.
    const MATERIALS = Object.keys(STONES).concat(["white"], Object.keys(METALS));

    const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\]|.+\.localhost)$/.test(location.hostname) ||
        location.protocol === "file:";

    const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

    // Intro: ease from daylight to the current scene.
    const INTRO_MS = reduceMotion ? 400 : 2600;

    const siteBg = video && video.closest(".--site-bg");
    const guides = document.createElementNS(SVG_NAMESPACE, "svg");
    const gl = canvas.getContext("webgl2", { premultipliedAlpha: true, antialias: false });
    const backgroundGl = backgroundCanvas.getContext("webgl2", { premultipliedAlpha: false, antialias: false });
    const sctx = sampler.getContext("2d", { willReadFrequently: true });
    const pointer = { x: viewW() * 0.3, y: viewH() * 0.2 };
    const ornamentBase = Object.fromEntries(ORNAMENT_KEYS.map(key => [key, settings[key]]));

    const ornamentSettings = style =>
        Object.assign({}, ornamentBase, ORNAMENT_DEFAULTS[style], ornamentTuned[style]);

    // eased values used for drawing
    const scene = {
        cells: Array.from({ length: GRID_X * GRID_Y }, blank),
        keys: [{ u: 0.2, v: 0.15, col: [1, 1, 1] }, { u: 0.65, v: 0.1, col: [1, 1, 1] }],
        ambient: AMBIENT.slice(),
        env: ENV.slice(),
    };

    const target = JSON.parse(JSON.stringify(scene));

    let introMs = INTRO_MS;
    let bgBroken = !backgroundGl;

    // --- Materials and ornaments ---
    function material(name) {
        if (name === "white") return WHITE;
        if (STONES[name]) {
            const [dark, light] = STONES[name];
            return { metal: 0, dark, light, spec: [0.04, 0.04, 0.04], rough: 0.8 };
        }

        const colour = METALS[name] || METALS.gold;
        const scaled = amount => colour.map(channel => channel * amount);
        return { metal: 1, dark: scaled(0.3), light: scaled(0.6), spec: colour, rough: name === "red" ? 0.65 : 0.38 };
    }

    if (window.route && window.route.flags.has("goldedges")) settings.goldEdges = true;   // #goldedges
    if (window.route && window.route.flags.has("stonering")) settings.ringEdge = false;   // #stonering
    try { ornamentTuned = JSON.parse(localStorage.getItem("lit-ornament-tuned")) || {}; } catch (error) { }

    function applyOrnament(style) {
        if (style && style !== "off") Object.assign(settings, ornamentSettings(style));
    }

    function tuneOrnament(key, value) {
        const style = settings.ornament;

        if (style === "off" || !ORNAMENT_KEYS.includes(key)) return;
        (ornamentTuned[style] = ornamentTuned[style] || {})[key] = value;
        try { localStorage.setItem("lit-ornament-tuned", JSON.stringify(ornamentTuned)); } catch (error) { }
    }

    if (window.route) {
        const flags = window.route.flags;

        if (flags.has("ornament")) settings.ornament = "peppermint";
        settings.ornament = ORNAMENTS.slice(1).filter(style => flags.has(style)).pop() || settings.ornament;
        for (const colourName in ORNAMENT_COLORS) if (flags.has(colourName)) settings.ornamentColor = colourName;

        // In December, pick the hat or a random bauble, never the same twice in a row.
        const asked = flags.has("hat") || flags.has("nohat") || settings.ornament !== "off"
            || [...flags].some(word => word in ORNAMENT_COLORS);

        if (!asked && window.seasons && window.seasons.state.hat) {
            const pick = list => list[Math.floor(Math.random() * list.length)];
            const colourNames = Object.keys(ORNAMENT_COLORS);
            let last = null;

            try { last = localStorage.getItem("lit-last-look"); } catch (error) { }

            const baubles = ORNAMENTS.slice(1)
                .flatMap(ornamentStyle => colourNames.map(colourName => ornamentStyle + ":" + colourName))
                .filter(look => look !== last);

            const look = last !== "hat" && Math.random() < 0.5 ? "hat" : pick(baubles);

            if (look !== "hat") [settings.ornament, settings.ornamentColor] = look.split(":");
            try { localStorage.setItem("lit-last-look", look); } catch (error) { }
        }
    }
    applyOrnament(settings.ornament);

    async function setCamera(isOn) {
        if (!video) return;
        if (!isOn) {
            if (cameraState.stream) cameraState.stream.getTracks().forEach(track => track.stop());
            cameraState.stream = null;
            cameraState.status = "";
            video.srcObject = null;
            video.style.transform = video.style.filter = "";
            video.play().catch(() => { });
            return;
        }
        if (cameraState.stream) return;
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            cameraState.status = "camera: not available here (needs https or localhost)";
            settings.camera = false;
            syncPanel();
            return;
        }
        cameraState.status = "camera: asking…";
        try {
            // Prefer the chosen camera.
            const mode = settings.cameraFacing === "front" ? "user" : "environment";

            const cameraRequest = facing => ({
                video: { facingMode: facing, width: { ideal: 640 }, height: { ideal: 480 } },
                audio: false,
            });

            const stream = await navigator.mediaDevices.getUserMedia(cameraRequest({ exact: mode }))
                .catch(error => error.name === "OverconstrainedError"
                    ? navigator.mediaDevices.getUserMedia(cameraRequest(mode))
                    : Promise.reject(error));

            if (!settings.camera) {
                stream.getTracks().forEach(track => track.stop());
                return;
            }   // turned off while asking
            cameraState.stream = stream;
            video.srcObject = stream;
            styleCamera();
            await video.play().catch(() => { });
            const facing = (stream.getVideoTracks()[0].getSettings() || {}).facingMode;
            const facingName = { user: "front", environment: "back" }[facing] || facing;

            cameraState.status = `camera: on${facing ? ` (${facingName})` : ""}`;
        } catch (error) {
            const problem = error.name === "NotAllowedError" ? "permission refused" : error.name || "failed";

            cameraState.status = `camera: ${problem}`;
            settings.camera = false;
            syncPanel();
        }
    }

    // Blur and scale up to hide soft edges; mirror the front camera.
    function styleCamera() {
        const blur = settings.cameraBlur;
        const grow = 1 + Math.min(0.25, blur * 3 / Math.max(1, Math.min(video.offsetWidth, video.offsetHeight)));

        video.style.filter = blur > 0 ? `blur(${blur}px)` : "";
        video.style.transform = `scale(${(camMirrored() ? -grow : grow).toFixed(3)}, ${grow.toFixed(3)})`;
    }

    // --- Shared WebGL helpers ---
    const QUAD_VERT = `#version 300 es
  uniform vec4 uRect;      // x, y, w, h in device px (top-left origin)
  uniform vec2 uCanvas;    // canvas size, device px
  out vec2 vLocal;         // position inside the rect, device px
  void main() {
    vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1);
    vLocal = c * uRect.zw;
    vec2 p = uRect.xy + vLocal;
    gl_Position = vec4(p / uCanvas * 2.0 - 1.0, 0.0, 1.0) * vec4(1, -1, 1, 1);
  }`;

    // Builds a program without freezing the page: asking for the result too early would wait for it.
    function buildProgram(gl, vert, frag) {
        const parallel = gl.getExtension("KHR_parallel_shader_compile");
        const shaderProgram = gl.createProgram();
        const findUniform = uniformName => gl.getUniformLocation(shaderProgram, uniformName);

        const addShader = (type, source) => {
            const shader = gl.createShader(type);

            gl.shaderSource(shader, source);
            gl.compileShader(shader);
            gl.attachShader(shaderProgram, shader);
            return shader;
        };

        const shaders = [addShader(gl.VERTEX_SHADER, vert), addShader(gl.FRAGMENT_SHADER, frag)];

        gl.linkProgram(shaderProgram);

        // Firefox has no parallel compile extension; a fence passes once the build before it is done.
        const fence = parallel ? null : gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);

        const fencePassed = () => {
            // Without a little drawing, Firefox notices the fence a second late.
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.flush();
            return gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.SIGNALED;
        };

        const isBuilt = () => parallel
            ? gl.getProgramParameter(shaderProgram, parallel.COMPLETION_STATUS_KHR)
            : !fence || fencePassed();

        const finish = () => {
            if (fence) gl.deleteSync(fence);
            if (!gl.getProgramParameter(shaderProgram, gl.LINK_STATUS)) {
                throw new Error(shaders.map(shader => gl.getShaderInfoLog(shader)).join("\n")
                    + gl.getProgramInfoLog(shaderProgram));
            }
            gl.useProgram(shaderProgram);
            gl.bindVertexArray(gl.createVertexArray());
            return new Proxy({}, {
                get: (cache, uniformName) => cache[uniformName] ?? (cache[uniformName] = findUniform(uniformName)),
            });
        };

        gl.flush();
        return new Promise((done, fail) => {
            const check = () => {
                if (!gl.isContextLost() && !isBuilt()) {
                    setTimeout(check, 30);
                    return;
                }
                try { done(finish()); } catch (error) { fail(error); }
            };

            setTimeout(check, 0);
        });
    }

    // Mipmaps keep thin runes crisp when drawn small.
    function newTexture(gl, source, filter = gl.LINEAR, mipmap = false) {
        const texture = gl.createTexture();

        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
        if (source) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        if (mipmap && source) gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mipmap && source ? gl.LINEAR_MIPMAP_LINEAR : filter);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        return texture;
    }

    function pictureInElement(boxWidth, boxHeight) {
        const imageWidth = video.videoWidth || poster.naturalWidth || 1920;
        const imageHeight = video.videoHeight || poster.naturalHeight || 1080;
        const scale = Math.max(boxWidth / imageWidth, boxHeight / imageHeight);
        const pictureWidth = imageWidth * scale;
        const pictureHeight = imageHeight * scale;
        return { left: (boxWidth - pictureWidth) * 0.5, top: 0, width: pictureWidth, height: pictureHeight };
    }

    function videoRect() {             // on screen, CSS px
        const videoBox = video && video.getBoundingClientRect();

        if (!videoBox || !videoBox.width) return { left: 0, top: 0, width: viewW(), height: viewH() };
        const picture = pictureInElement(videoBox.width, videoBox.height);
        return { ...picture, left: videoBox.left + picture.left, top: videoBox.top + picture.top };
    }

    const uvToScreen = (u, v) => {
        const videoBox = videoRect();
        return [videoBox.left + u * videoBox.width, videoBox.top + v * videoBox.height];
    };

    // --- Frame canvas: ring and rune border ---
    canvas.setAttribute("aria-hidden", "true");

    // Sized in px each frame: 100vh is too tall on phones.
    canvas.style.cssText = "position:fixed;left:0;top:0;pointer-events:none;z-index:10;" +
        "opacity:0;transition:opacity 90ms ease-out";   // fades in with the card (css/main.css)

    const giveUp = () => {                       // static stays
        document.documentElement.classList.remove("lit-pending", "loading");
        if (window.litBackgroundReady) window.litBackgroundReady();
    };

    let pageReady = !window.pageReady;

    if (window.pageReady) window.pageReady.then(() => { pageReady = true; });
    if (!gl) {
        giveUp();
        return;
    }

    const FRAME_FRAG = `#version 300 es
  precision highp float;
  in vec2 vLocal;
  out vec4 outColor;
  uniform sampler2D uTex;
  uniform sampler2D uTex2;         // uMode 3: R, G: surface direction x, y; B: metallic; A: roughness
  uniform vec4 uImg;               // uMode 3: where the image is (device px; the quad can be bigger)
  uniform float uHatLight;
  uniform int uOrnStyle;           // 1 glass, 2 peppermint, 3 dots, 4 bumpy, 5 portrait
  uniform vec3 uOrnCol;
  uniform vec2 uOrnShake;          // uMode 4, portrait: the picture's shake (ball radii)
  uniform float uOrnAlpha;
  uniform int uOrnFollow;          // uMode 4, portrait: 1 = the fade centres on the highlight
  uniform vec2 uOrnFadeAt;         // uMode 4, portrait: where the fade is centred (ball radii)
  uniform vec2 uOrnFade;           // uMode 4, portrait: the ball's colour fades in from x to y
  uniform float uOrnBlend;         // bauble overlay amount
  uniform float uOrnHang;          // cap tilt (radians)
  uniform vec4 uBend;              // hat tail: pivot x, y, turn, reach (0 = none)
  uniform int uMode;              // 0 border, 1 ring, 2 decal, 3 hat, 4 bauble
  uniform vec4 uRect;             // device px
  uniform float uBW;              // border width, device px
  uniform float uSlice;           // slice as a fraction of the texture
  uniform float uTileRatio;       // tile length / slice (source)
  uniform float uDpr;
  uniform float uBump;
  uniform vec3 uStoneDark, uStoneLight, uMetal;
  uniform float uMetalRough;
  // Band and runes can each be stone or metal.
  uniform vec3 uStoneSpec, uRuneDark, uRuneLight;
  uniform float uStoneMet, uStoneRough, uRuneMet;
  uniform int uLightCount;
  uniform vec3 uLightPos[${MAX_LIGHTS}];   // device px, z = height
  uniform vec3 uLightCol[${MAX_LIGHTS}];
  uniform vec3 uLightDir[${MAX_LIGHTS}];   // spotlights: unit direction (light -> aim)
  uniform vec2 uLightCone[${MAX_LIGHTS}];  // spotlights: cos(outer), cos(inner); x < -1 = point light
  uniform vec3 uAmbient;
  uniform vec3 uEnv;               // what the metal reflects
  uniform float uSparkle;          // strength of the glints on the metal
  uniform vec4 uGlint;             // cell size (CSS px), chance threshold, sharpness, gain
  uniform float uGoldEdges;        // 1: the band's edge lines (texture B) are raised gold
  uniform float uDecal;            // > 0: gold decal; above 1 adds a glow
  uniform vec3 uView;              // direction to the viewer, in the card's own frame
  uniform float uTime;

  // One axis of CSS border-image (round): returns source coord and its derivative per px.
  vec2 mapAxis(float x, float W) {
    float s = uSlice, bw = uBW;
    if (x < bw) return vec2(x / bw * s, s / bw);
    if (x > W - bw) return vec2(1.0 - s + (x - (W - bw)) / bw * s, s / bw);
    float inner = W - 2.0 * bw;
    float n = max(1.0, floor(inner / (bw * uTileRatio) + 0.5));
    float t = fract((x - bw) / inner * n);
    return vec2(s + t * (1.0 - 2.0 * s), n * (1.0 - 2.0 * s) / inner);
  }

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  // Stone grain, scaled with the border.
  float grain(vec2 local) {
    float unit = uMode == 1 ? uRect.z * 0.21 : uBW;   // the ring is ~4.8 border widths across
    vec2 p = local / unit * 15.4;                       // = 0.55 per CSS px at the desktop size
    return 0.55 * noise(p) + 0.3 * noise(p * 2.3) + 0.15 * noise(p * 5.1);
  }

  // Height: raised runes, sunk grooves, stone grain.
  float heightOf(vec4 t, float stoneGrain) {
    return t.r - 0.7 * t.g + 1.3 * t.b * uGoldEdges + 0.12 * stoneGrain;
  }

  // Scene lights plus soft studio lights, so the bauble looks glossy.
  vec3 shine(vec3 pos, vec3 n, vec3 diff, vec3 spec, float shin, out vec3 refl) {
    vec3 v = uView;
    vec3 col = uAmbient * diff;
    refl = vec3(0.0);
    for (int i = 0; i < ${MAX_LIGHTS}; i++) {
      if (i >= uLightCount) break;
      vec3 L = normalize(uLightPos[i] - pos);
      float spot = uLightCone[i].x < -1.0 ? 1.0
                 : smoothstep(uLightCone[i].x, uLightCone[i].y, dot(-L, uLightDir[i]));
      float ndl = max(dot(n, L), 0.0);
      vec3 h = normalize(L + v);
      col += spot * uLightCol[i] * diff * max((dot(n, L) + 0.3) / 1.3, 0.0);
      refl += spot * uLightCol[i] * spec * pow(max(dot(n, h), 0.0), shin) * (shin + 8.0) / 30.0 * ndl;
    }
    vec3 r = reflect(-v, n);                                  // page y is down
    float sky = smoothstep(-0.2, 0.9, -r.y);
    vec3 env = mix(uAmbient * 0.5, uEnv * 1.4 + 0.12, sky);
    vec3 fr = spec + (1.0 - spec) * pow(1.0 - max(n.z, 0.0), 5.0);
    refl += env * fr;
    vec3 s1 = normalize(vec3(-0.45, -0.55, 0.7)), s2 = normalize(vec3(0.6, -0.15, 0.78));
    refl += spec * (1.3 * pow(max(dot(r, s1), 0.0), 60.0) + 0.6 * pow(max(dot(r, s2), 0.0), 25.0));
    col += diff * 0.35 * max((dot(n, s1) + 0.3) / 1.3, 0.0);
    return col;
  }

  // the bauble's layers, back to front: ball, hanging loop, cap. Premultiplied.
  vec4 over(vec4 top, vec4 under) { return top + under * (1.0 - top.a); }

  void main() {
    if (uMode == 4) {
      vec2 sp = uRect.xy + vLocal;
      vec2 p = (sp - uImg.xy) / uImg.z;                       // radius 1, y down
      float px = 1.0 / uImg.z;                                // a device px in these units
      vec4 outc = vec4(0.0);
      vec3 refl;
      // Centre the portrait fade on the highlight or a set point.
      vec2 fadeAt = uOrnFadeAt;
      if (uOrnFollow == 1) {
        float best = 0.0;
        for (int i = 0; i < ${MAX_LIGHTS}; i++) {
          if (i >= uLightCount) break;
          vec3 L = normalize(uLightPos[i] - vec3(uImg.xy, 0.0));
          float spot = uLightCone[i].x < -1.0 ? 1.0
                     : smoothstep(uLightCone[i].x, uLightCone[i].y, dot(-L, uLightDir[i]));
          float w = spot * dot(uLightCol[i], vec3(0.3, 0.59, 0.11));
          if (w > best) { best = w; fadeAt = normalize(L + uView).xy; }
        }
        if (length(fadeAt) > 0.7) fadeAt *= 0.7 / length(fadeAt);
      }
      // ball
      float rr = length(p);
      float cov = 1.0 - smoothstep(1.0 - px, 1.0 + px, rr);
      if (cov > 0.0) {
        vec3 n = vec3(p, sqrt(max(0.0, 1.0 - rr * rr)));
        float lon = atan(n.x, n.z), lat = asin(clamp(n.y, -1.0, 1.0));
        vec3 base = uOrnCol;
        float paint = 0.0, a = 0.92;
        if (uOrnStyle == 1) {                                  // glass: the picture shows through
          a = mix(0.3, 0.95, pow(rr, 3.0));
        } else if (uOrnStyle == 2) {                           // peppermint swirl
          float w = lon * 2.2 + lat * 1.6 + 0.5 * sin(lat * 3.0);
          float st = sin(w * 3.1416 * 1.6);
          paint = smoothstep(-0.12, 0.12, st);
          a = mix(0.92, 0.97, paint);
        } else if (uOrnStyle == 3) {                           // dots
          vec2 g = vec2(lon, lat) * 2.6;
          vec2 c = floor(g);
          vec2 o = vec2(hash(c), hash(c + 5.3)) * 0.5 + 0.25;
          float d = length(fract(g) - o) - (0.16 + 0.1 * hash(c + 2.1));
          paint = 1.0 - smoothstep(-0.04, 0.04, d);
        } else if (uOrnStyle == 4) {                           // bumpy ribs
          float rib = sin(lon * 26.0);
          n = normalize(n + vec3(cos(lon), 0.0, -sin(lon)) * rib * 0.22 * cos(lat));
        }
        vec3 paintCol = vec3(0.85);
        float rim = 0.0, pe = 0.0;          // pe: portrait, 0 at the centre, 1 at the edge
        if (uOrnStyle == 5) {
          // Wrap the picture round the front of the ball.
          vec3 ax = vec3(0.0, 0.0, 1.0), rt = vec3(1.0, 0.0, 0.0);
          float th = acos(clamp(dot(n, ax), -1.0, 1.0)), tmax = 1.0;     // ~57 degrees: all of it shows
          vec2 lc = vec2(dot(n, rt), n.y);
          vec2 d = length(lc) > 1e-5 ? normalize(lc) : vec2(0.0);
          vec2 luv = 0.5 + d * (th / tmax) * 0.5;
          float e = th / tmax;
          pe = length(p - fadeAt);                  // the fade spreads out from a point
          float aaE = px * 2.0;
          paint = 1.0;
          luv -= uOrnShake * 0.5 / tmax;                      // the easter egg's shake
          paintCol = texture(uTex, clamp(luv, 0.0, 1.0)).rgb;
          a = 1.0;
        }
        vec3 metalCol = mix(base, vec3(0.95, 0.93, 0.9), paint);
        metalCol = mix(metalCol, vec3(1.0, 0.78, 0.35), rim);   // the label's gold rim
        float metal = 1.0 - paint;
        vec3 diff = mix(base * 0.18, paintCol, paint);
        if (uOrnStyle == 5) {
          // Overlay the ball's colour on the picture.
          vec3 ov = mix(2.0 * paintCol * base, 1.0 - 2.0 * (1.0 - paintCol) * (1.0 - base),
                        step(0.5, paintCol));
          float k = uOrnBlend * paint;
          metalCol = mix(metalCol, ov, k);
          metal = mix(metal, 1.0, k);
          diff = mix(diff, base * 0.18, k);
          // Fade to the ball's own colour near the rim.
          float edge = smoothstep(uOrnFade.x, max(uOrnFade.y, uOrnFade.x + 0.01), pe);
          metalCol = mix(metalCol, base, edge);
          metal = mix(metal, 1.0, edge);
          diff = mix(diff, base * 0.18, edge);
        }
        vec3 spec = mix(vec3(0.05), metalCol, metal);
        vec3 c = shine(vec3(sp, 0.0) + n * uImg.z * 0.6, n, diff, spec, mix(40.0, 160.0, metal), refl);
        // glass: tinted, the specular adds on top even where the picture shows
        if (uOrnStyle != 5) {
          // Other styles: see-through at the fade point, solid at the rim.
          float edgeAll = smoothstep(uOrnFade.x, max(uOrnFade.y, uOrnFade.x + 0.01), length(p - fadeAt));
          a *= mix(uOrnBlend, 1.0, edgeAll);
        }
        a = clamp(a * uOrnAlpha, 0.0, 1.0);
        c = c * a + refl;
        outc = vec4(c, a) * cov;
      }
      // Draw the cap and loop upright, then tilt them.
      float ch = cos(uOrnHang), sh = sin(uOrnHang);
      vec2 q = vec2(p.x * ch - p.y * sh, p.x * sh + p.y * ch);
      mat2 back = mat2(ch, -sh, sh, ch);   // columns: q frame -> page
      // the hanging loop: a small torus above the cap
      vec2 lc = vec2(0.0, -1.2);
      float lt = (length(q - lc) - 0.085) / 0.024;
      if (abs(lt) < 1.0 + px / 0.024 && q.y < -1.08) {
        float lcov = 1.0 - smoothstep(1.0 - px / 0.024, 1.0 + px / 0.024, abs(lt));
        vec2 dir = normalize(q - lc);
        float tt = clamp(lt, -1.0, 1.0);
        vec3 n = normalize(vec3(dir * tt, sqrt(max(0.0, 1.0 - tt * tt))));
        n.xy = back * n.xy;
        vec3 c = shine(vec3(sp, 0.0), n, vec3(0.05), vec3(0.85, 0.85, 0.82), 120.0, refl) + refl;
        outc = over(vec4(c, 1.0) * lcov, outc);
      }
      // the cap: a short ridged silver cylinder sitting into the top of the ball
      float cw = 0.2, ct = -1.11, cb = -0.93;
      float ccov = (1.0 - smoothstep(cw - px, cw + px, abs(q.x)))
                 * smoothstep(ct - px, ct + px, q.y) * (1.0 - smoothstep(cb - px, cb + px, q.y));
      if (ccov > 0.0) {
        float x = q.x / cw;
        vec3 n = normalize(vec3(x * 0.9, -0.25, sqrt(max(0.05, 1.0 - x * x * 0.81))));
        float ridge = sin((q.y - cb) / (cb - ct) * 3.1416 * 7.0);
        n = normalize(n + vec3(0.0, ridge * 0.25 * smoothstep(ct + 0.06, cb, q.y), 0.0));
        float lip = smoothstep(ct + 0.035, ct + 0.02, q.y);            // a rolled rim on top
        n = normalize(n + vec3(0.0, -lip * 0.6, 0.0));
        n.xy = back * n.xy;
        vec3 c = shine(vec3(sp, 0.0), n, vec3(0.04), vec3(0.82, 0.82, 0.8), 90.0, refl) + refl;
        outc = over(vec4(c, 1.0) * ccov, outc);
      }
      if (outc.a <= 0.0) discard;
      outc.rgb = outc.rgb / (1.0 + outc.rgb * 0.45);
      outColor = outc;
      return;
    }
    vec2 uv, du, dv;
    if (uMode == 0) {
      vec2 mx = mapAxis(vLocal.x, uRect.z), my = mapAxis(vLocal.y, uRect.w);
      bool midX = vLocal.x > uBW && vLocal.x < uRect.z - uBW;
      bool midY = vLocal.y > uBW && vLocal.y < uRect.w - uBW;
      if (midX && midY) discard;
      uv = vec2(mx.x, my.x); du = vec2(mx.y, 0.0); dv = vec2(0.0, my.y);
    } else {
      uv = vLocal / uRect.zw; du = vec2(1.0 / uRect.z, 0.0); dv = vec2(0.0, 1.0 / uRect.w);
    }
    // the hat's tail bends round its pivot: more the further from it, fully by the pompom
    float turn = 0.0;
    if (uMode == 3) {
      vec2 pimg = uRect.xy + vLocal - uImg.xy;
      if (uBend.w > 0.0) {
        vec2 d = pimg - uBend.xy;
        turn = uBend.z * smoothstep(0.0, uBend.w, length(d));
        float c = cos(turn), sn = sin(turn);
        pimg = uBend.xy + vec2(d.x * c + d.y * sn, -d.x * sn + d.y * c);   // turned back by -turn
      }
      uv = pimg / uImg.zw; du = vec2(1.0 / uImg.z, 0.0); dv = vec2(0.0, 1.0 / uImg.w);
      if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) discard;
    }
    // Sharper mip level, so small runes stay crisp.
    float bias = uMode == 0 ? 0.0 : -0.6;
    vec4 m = texture(uTex, uv, bias);
    if (m.a < 0.004) discard;
    vec2 screen = uRect.xy + vLocal;

    // Height: runes raised, grooves sunk, a little grain; normals from neighbouring samples.
    float g0 = grain(vLocal);
    float h0 = heightOf(m, g0);
    vec4 mx1 = texture(uTex, uv + du, bias), my1 = texture(uTex, uv + dv, bias);
    float hx = heightOf(mx1, grain(vLocal + vec2(1, 0)));
    float hy = heightOf(my1, grain(vLocal + vec2(0, 1)));
    vec3 n = normalize(vec3(-(hx - h0) * uBump * uDpr, -(hy - h0) * uBump * uDpr, 1.0));

    // rune: how much of this pixel is rune (or gold edge / decal) rather than band
    float rune = max(smoothstep(0.2, 0.8, max(m.r, m.b * uGoldEdges)), min(uDecal, 1.0));
    float groove = m.g * (1.0 - rune);
    float speckle = smoothstep(0.25, 0.75, g0);
    vec3 stone = mix(uStoneDark, uStoneLight, speckle);
    vec3 base = mix(stone, uStoneDark * 0.35, groove);
    vec3 runeStone = mix(uRuneDark, uRuneLight, speckle);
    float metal = mix(uStoneMet, uRuneMet, rune);             // how metallic this pixel is
    float rough = mix(mix(0.8, uStoneRough, uStoneMet), mix(0.8, uMetalRough, uRuneMet), rune);
    vec3 diffCol = mix(base * (1.0 - uStoneMet), runeStone * (1.0 - uRuneMet), rune);
    vec3 specCol = mix(mix(vec3(0.04), uStoneSpec, uStoneMet) * (1.0 - groove * 0.6),
                       mix(vec3(0.04), uMetal, uRuneMet), rune);
    // Blender-rendered hat, lit by the same lights as the frame.
    float fur = 0.0;                     // the hat's white fur (matte, roughness ~1)
    if (uMode == 3) {
      vec4 sh = texture(uTex2, uv, bias);
      vec2 nxy = sh.rg * 2.0 - 1.0;
      n = normalize(vec3(nxy.x, -nxy.y, sqrt(max(0.0, 1.0 - dot(nxy, nxy)))));   // page y is down
      n.xy = vec2(n.x * cos(turn) - n.y * sin(turn), n.x * sin(turn) + n.y * cos(turn));  // with the tail
      vec3 alb = mix(vec3(dot(m.rgb, vec3(0.299, 0.587, 0.114))), m.rgb, 0.82);
      metal = sh.b;
      rough = max(sh.a, 0.35);
      diffCol = alb * (1.0 - metal) * 0.68;
      // roughness ~1 (the fur) reflects nothing; the felt a little; the gold its colour
      specCol = mix(vec3(0.03) * (1.0 - smoothstep(0.95, 0.99, sh.a)), alb * 1.15, metal);
      fur = smoothstep(0.95, 0.99, sh.a) * (1.0 - metal);
      h0 = 0.0;
    }
    float shin = mix(6.0, 90.0, 1.0 - rough);

    vec3 pos = vec3(screen, h0 * 6.0 * uDpr);

    // Glint facets: screen cells of ~2.5 CSS px; about 1 in 6 can sparkle, only on metal.
    vec2 gp = screen / (uGlint.x * uDpr);
    vec2 gcell = floor(gp);
    float gr = hash(gcell);
    float glintCell = 0.0;
    vec3 facet = n;
    if (metal > 0.35 && gr > uGlint.y && uSparkle > 0.0) {
      float point = smoothstep(0.5, 0.0, length(fract(gp) - 0.5));         // a small round point
      float twinkle = 0.8 + 0.2 * sin(uTime * 0.0013 + gr * 90.0);          // very slight
      glintCell = point * twinkle;
      facet = normalize(n + vec3(hash(gcell + 7.1) - 0.5, hash(gcell + 3.7) - 0.5, 0.0) * 0.5);
    }
    vec3 v = uView;
    // Fill light plus a simple sky reflection.
    vec3 col = uAmbient * diffCol + uEnv * specCol * mix(0.45, 1.0, pow(n.z, 4.0));
    vec3 evenLit = uAmbient * diffCol;   // the same light, as if it fell evenly (for the fur)
    for (int i = 0; i < ${MAX_LIGHTS}; i++) {
      if (i >= uLightCount) break;
      vec3 L = uLightPos[i] - pos;
      float dist = length(L);
      L /= dist;
      float spot = uLightCone[i].x < -1.0 ? 1.0
                 : smoothstep(uLightCone[i].x, uLightCone[i].y, dot(-L, uLightDir[i]));
      if (spot <= 0.0) continue;
      float ndl = max(dot(n, L), 0.0);
      float wrap = max((dot(n, L) + 0.45) / 1.45, 0.0);   // diffuse wraps a little past the shadow line
      vec3 h = normalize(L + v);
      float spec = pow(max(dot(n, h), 0.0), shin) * (shin + 8.0) / 40.0;
      col += spot * uLightCol[i] * (diffCol * wrap + specCol * spec * ndl);
      evenLit += spot * uLightCol[i] * diffCol * 0.72;
      // Tiny tilted facets flash when a light lines up.
      if (glintCell > 0.0) {
        float g = pow(max(dot(facet, h), 0.0), uGlint.z) * glintCell * ndl;
        col += spot * uLightCol[i] * mix(specCol, vec3(1.0), 0.4) * g * uSparkle * uGlint.w
             * (uDecal > 0.0 ? 0.3 : 1.0);
      }
    }
    col += mix(runeStone, uMetal, uRuneMet) * max(0.0, uDecal - 1.0) * (0.6 + 0.4 * n.z);   // decal glow
    if (uMode == 3) {
      // Fixed warm light above the hat.
      vec3 Lh = normalize(vec3(-0.15, -0.6, 0.8));          // page y is down: from above
      float wrapH = max((dot(n, Lh) + 0.45) / 1.45, 0.0);
      vec3 hl = vec3(1.0, 0.96, 0.9) * uHatLight;
      col += hl * diffCol * wrapH;
      evenLit += hl * diffCol * 0.75;
    }
    // Fur: mostly even light.
    col = mix(col, evenLit, fur * 0.75);
    col = col / (1.0 + col * 0.45);      // soft tone curve so highlights don't clip hard
    outColor = vec4(col * m.a, m.a);
  }`;

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    // --- Scene background: golden hour and night grading ---
    backgroundCanvas.setAttribute("aria-hidden", "true");
    backgroundCanvas.style.cssText = "position:absolute;pointer-events:none;z-index:0;display:none";

    // Sky position at fraction f of the trip (0 = rise, 1 = set).
    function bodyAt(fraction, body) {
        const lerp = (start, end) => start + (end - start) * fraction;
        const arc = Math.sin(Math.PI * fraction);
        const base = lerp(path.rise.v, path.set.v);

        body.u = lerp(path.rise.u, path.set.u);
        body.v = base + (path.apex - base) * Math.max(arc, 0) + Math.min(arc, 0) * 0.15;
        body.up = Math.min(1, Math.max(0, (arc + 0.05) / 0.25));
    }

    const SCENE_FRAG = `#version 300 es
  precision highp float;
  in vec2 vLocal;
  out vec4 outColor;
  uniform vec4 uRect;
  uniform sampler2D uVideo, uMask;
  uniform vec2 uMoon, uSun;      // uv
  uniform float uSkyBottom;      // lowest v of the sky
  uniform float uGolden, uNight; // scene weights, 0..1
  uniform float uTime, uAspect;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  // Draws a glowing disc and returns its glow.
  vec3 body(vec2 uv, vec2 at, float radius, vec3 col, vec3 glowCol, float glowFall, inout vec3 sky) {
    vec2 d = (uv - at) * vec2(uAspect, 1.0);
    float r = length(d);
    sky = mix(sky, col, smoothstep(radius, radius * 0.88, r));
    vec3 glow = glowCol * exp(-r * glowFall);
    sky += glow;
    return glow;
  }
  void main() {
    vec2 uv = vLocal / uRect.zw;
    vec3 day = texture(uVideo, uv).rgb;
    float sky = texture(uMask, uv).r;
    float lum = dot(day, vec3(0.299, 0.587, 0.114));
    float toHorizon = smoothstep(0.0, uSkyBottom, uv.y);     // 0 at the top, 1 at the horizon

    // golden hour: warm, a bit darker ground; orange-to-violet sky; a low sun
    vec3 goldGround = mix(vec3(lum), day, 0.75) * vec3(1.18, 0.86, 0.64) * 0.82;
    vec3 goldSky = mix(vec3(0.30, 0.24, 0.48), vec3(1.0, 0.56, 0.26), pow(toHorizon, 1.6));
    vec3 sunGlow = body(uv, uSun, 0.03, vec3(1.0, 0.86, 0.6), vec3(1.0, 0.6, 0.3) * 0.55, 9.0, goldSky);
    vec3 golden = mix(goldGround + sunGlow * 0.25, goldSky, sky);

    // night: darker, bluer ground (the snow kept a little brighter); stars and the moon
    vec3 nightGround = mix(vec3(lum), day, 0.3) * vec3(0.30, 0.38, 0.62) * (0.35 + 0.5 * lum * lum);
    vec3 nightSky = mix(vec3(0.015, 0.02, 0.05), vec3(0.06, 0.09, 0.18), smoothstep(0.0, 0.55, uv.y));
    vec2 grid = uv * vec2(220.0, 220.0 / uAspect);
    float h = hash(floor(grid));
    nightSky += step(0.985, h) * smoothstep(0.35, 0.0, length(fract(grid) - 0.5))
              * (0.6 + 0.4 * sin(uTime * 0.002 + h * 60.0));
    vec3 moonGlow = body(uv, uMoon, 0.028, vec3(0.96, 0.95, 0.88), vec3(0.55, 0.62, 0.8) * 0.35, 18.0, nightSky);
    vec3 night = mix(nightGround + moonGlow * 0.4, nightSky, sky);

    vec3 col = mix(mix(day, golden, uGolden), night, uNight);
    outColor = vec4(col, 1.0);
  }`;

    function initNight(maskImg, builtUniforms) {
        backgroundUniforms = builtUniforms;
        bgMaskTex = newTexture(backgroundGl, maskImg);
        bgVideoTex = newTexture(backgroundGl, null);

        // moon: near the top of the sky, centred on its upper part
        const maskCanvas = document.createElement("canvas");
        const maskContext = maskCanvas.getContext("2d");

        maskCanvas.width = maskImg.width;
        maskCanvas.height = maskImg.height;
        maskContext.drawImage(maskImg, 0, 0);
        const maskPixels = maskContext.getImageData(0, 0, maskCanvas.width, maskCanvas.height).data;
        let top = maskCanvas.height;
        let sumX = 0;
        let pixelCount = 0;

        // Sun and moon paths; the sky mask hides them behind the mountains.
        let bottom = 0;
        let bottomX = 0;
        let left = maskCanvas.width;
        let leftY = 0;

        for (let i = 0; i < maskCanvas.width * maskCanvas.height; i++)
            if (maskPixels[i * 4] > 230) top = Math.min(top, Math.floor(i / maskCanvas.width));

        for (let y = top; y < Math.min(maskCanvas.height, top + maskCanvas.height * 0.12); y++)
            for (let x = 0; x < maskCanvas.width; x++) if (maskPixels[(y * maskCanvas.width + x) * 4] > 230) {
                sumX += x;
                pixelCount++;
            }
        if (pixelCount) {
            moon.u = sumX / pixelCount / maskCanvas.width + 0.04;
            moon.v = top / maskCanvas.height + 0.09;
        }

        for (let i = 0; i < maskCanvas.width * maskCanvas.height; i++) if (maskPixels[i * 4] > 230) {
            const y = Math.floor(i / maskCanvas.width);
            const x = i % maskCanvas.width;

            if (y >= bottom) {
                bottom = y;
                bottomX = x;
            }
            if (x < left) {
                left = x;
                leftY = y;
            }
        }
        skyBottom = bottom / maskCanvas.height;
        path.rise = { u: left / maskCanvas.width - 0.04, v: leftY / maskCanvas.height + 0.1 };
        path.set = { u: bottomX / maskCanvas.width, v: skyBottom + 0.015 };
        path.apex = top / maskCanvas.height + 0.07;
        video.parentElement.append(backgroundCanvas);
    }

    const bgVideoReady = () => (video.readyState >= 2 && video.currentSrc) || bgPosterUploaded
        || (poster.complete && poster.naturalWidth);

    // Wait for the video's first frame, where one will play (phones only get the picture).
    const VIDEO_WAIT_MS = 1200;

    const expectsVideo = video &&
        [...video.querySelectorAll("source")].some(source => matchMedia(source.media).matches);

    const videoSettled = () => !expectsVideo || video.readyState >= 2
        || video.networkState === HTMLMediaElement.NETWORK_NO_SOURCE || performance.now() > VIDEO_WAIT_MS;

    function uploadBackground(source) {
        const { TEXTURE_2D, RGBA, UNSIGNED_BYTE } = backgroundGl;
        backgroundGl.texImage2D(TEXTURE_2D, 0, RGBA, RGBA, UNSIGNED_BYTE, source);
    }

    function drawScene(time) {
        const isGraded = settings.light === "video" && backgroundUniforms &&
            (weights.golden > 0.004 || weights.night > 0.004);

        backgroundCanvas.style.display = isGraded ? "block" : "none";

        // Tell router.js the background is ready.
        const decided = settings.light !== "video" || bgBroken ||
            (backgroundUniforms && videoSettled() && (!isGraded || bgVideoReady()));

        if (decided && !bgSignalled) {
            bgSignalled = true;
            if (isGraded) requestAnimationFrame(() => window.litBackgroundReady && window.litBackgroundReady());
            else if (window.litBackgroundReady) window.litBackgroundReady();
        }
        if (!isGraded) {
            if (snapWanted) snapshotScene(false);
            return;
        }

        // laid over the video inside the same parent, so it moves with the background's tilt shift
        const picture = pictureInElement(video.offsetWidth, video.offsetHeight);

        const drawBox = {
            left: video.offsetLeft + picture.left,
            top: video.offsetTop + picture.top,
            width: picture.width,
            height: picture.height,
        };

        const pixelRatio = Math.min(devicePixelRatio || 1, 2);
        const width = Math.round(drawBox.width * pixelRatio);
        const height = Math.round(drawBox.height * pixelRatio);
        const playing = video.readyState >= 2 && video.currentSrc;

        Object.keys(drawBox).forEach(side => { backgroundCanvas.style[side] = drawBox[side] + "px"; });
        if (backgroundCanvas.width !== width || backgroundCanvas.height !== height) {
            backgroundCanvas.width = width;
            backgroundCanvas.height = height;
        }
        backgroundGl.viewport(0, 0, width, height);
        backgroundGl.activeTexture(backgroundGl.TEXTURE0);
        backgroundGl.bindTexture(backgroundGl.TEXTURE_2D, bgVideoTex);
        if (playing) {
            uploadBackground(video);
        } else if (!bgPosterUploaded && poster.complete && poster.naturalWidth) {
            uploadBackground(poster);
            bgPosterUploaded = true;
        }
        backgroundGl.activeTexture(backgroundGl.TEXTURE1);
        backgroundGl.bindTexture(backgroundGl.TEXTURE_2D, bgMaskTex);
        backgroundGl.uniform1i(backgroundUniforms.uVideo, 0);
        backgroundGl.uniform1i(backgroundUniforms.uMask, 1);
        backgroundGl.uniform4f(backgroundUniforms.uRect, 0, 0, width, height);
        backgroundGl.uniform2f(backgroundUniforms.uCanvas, width, height);
        backgroundGl.uniform2f(backgroundUniforms.uMoon, moon.u, moon.v);
        backgroundGl.uniform2f(backgroundUniforms.uSun, sun.u, sun.v);
        backgroundGl.uniform1f(backgroundUniforms.uSkyBottom, skyBottom);
        backgroundGl.uniform1f(backgroundUniforms.uGolden, weights.golden);
        backgroundGl.uniform1f(backgroundUniforms.uNight, weights.night);
        backgroundGl.uniform1f(backgroundUniforms.uTime, time);
        backgroundGl.uniform1f(backgroundUniforms.uAspect, drawBox.width / drawBox.height);
        backgroundGl.drawArrays(backgroundGl.TRIANGLE_STRIP, 0, 4);
        if (snapWanted) snapshotScene(true);
    }

    // --- Time of day ---
    // Estimate sunrise and sunset from the time zone (no location needed).
    function estimateSunTimes(date = new Date()) {
        let zone = "";

        try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (error) { /* none */ }
        const jan = new Date(date.getFullYear(), 0, 1).getTimezoneOffset();
        const jul = new Date(date.getFullYear(), 6, 1).getTimezoneOffset();
        const standard = Math.max(jan, jul);                      // minutes behind UTC, without DST
        let [lat, lon] = ZONES[zone] || [NaN, -standard / 4];      // 15° of longitude per hour

        if (isNaN(lat)) lat = SOUTHERN_ZONES.test(zone) ? -30 : 40;

        // sunrise equation (declination and equation of time: standard approximations)
        const radians = Math.PI / 180;
        const today = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
        const day = (today - Date.UTC(date.getFullYear(), 0, 0)) / 864e5;
        const yearAngle = 2 * Math.PI / 365 * (day - 1);

        const declination = 0.006918
            - 0.399912 * Math.cos(yearAngle) + 0.070257 * Math.sin(yearAngle)
            - 0.006758 * Math.cos(2 * yearAngle)
            + 0.000907 * Math.sin(2 * yearAngle)
            - 0.002697 * Math.cos(3 * yearAngle) + 0.00148 * Math.sin(3 * yearAngle);

        const eqTime = 229.18 * (0.000075 + 0.001868 * Math.cos(yearAngle) - 0.032077 * Math.sin(yearAngle)
            - 0.014615 * Math.cos(2 * yearAngle) - 0.040849 * Math.sin(2 * yearAngle));   // minutes

        const cosHourAngle = (Math.sin(-0.833 * radians) - Math.sin(lat * radians) * Math.sin(declination))
            / (Math.cos(lat * radians) * Math.cos(declination));

        const halfDay = Math.acos(Math.max(-1, Math.min(1, cosHourAngle))) / radians / 15;    // hours
        const noonUtc = 12 - lon / 15 - eqTime / 60;
        const noonLocal = noonUtc - date.getTimezoneOffset() / 60;                // today's offset (DST)
        const zoneName = ZONES[zone] ? zone : (zone || "UTC offset") + " (rough)";

        // keep both inside the day, and leave room for golden hour even in polar summer/winter
        sunTimes.rise = Math.max(2, Math.min(11.5, noonLocal - halfDay));
        sunTimes.set = Math.min(22, Math.max(12.5, noonLocal + halfDay));
        sunTimes.where = `${zoneName} ${lat.toFixed(0)}°, ${lon.toFixed(0)}°`;
    }

    estimateSunTimes();
    setInterval(() => estimateSunTimes(), 30 * 60 * 1000);

    function sceneHour() {
        if (settings.scene === "custom") return settings.hour;
        if (settings.scene in SCENE_HOURS) return SCENE_HOURS[settings.scene]();
        const now = new Date();
        return now.getHours() + now.getMinutes() / 60;
    }

    function weightsAt(hour) {
        const { rise, set } = sunTimes;
        const night = 1 - smooth(rise - 1.5, rise + 0.5, hour) + smooth(set + 0.25, set + 2, hour);

        // golden hour: full within 0.75 h of sunrise/sunset, gone 1.75 h away
        const near = Math.min(Math.abs(hour - rise), Math.abs(hour - set));
        const golden = 1 - smooth(0.75, 1.75, near);
        return { night: Math.min(1, Math.max(0, night)), golden };
    }

    // Glide to the scene hour, so the sun and moon move smoothly.
    function updateWeights(time) {
        const deltaSeconds = Math.min(1, Math.max(0, (time - lastWeightsTime) / 1000));
        const goal = sceneHour();
        const { rise, set } = sunTimes;
        const night = 24 - (set - rise) + 1;                       // the moon is up a little longer

        // First visit starts as day; later ones start from the last scene.
        const startWeights = introFrom || { golden: 0, night: 0 };

        lastWeightsTime = time;
        if (shownHour === null) shownHour = goal;
        const diff = ((goal - shownHour + 36) % 24) - 12;          // -12..12

        shownHour = (shownHour + diff * (1 - Math.exp(-deltaSeconds * 2.2)) + 24) % 24;
        const sceneWeights = weightsAt(shownHour);

        const easedWeight = name => cameraState.stream ? 0
            : startWeights[name] + (sceneWeights[name] - startWeights[name]) * intro.e;

        weights.golden = easedWeight("golden");
        weights.night = easedWeight("night");
        bodyAt((shownHour - rise) / (set - rise), sun);
        bodyAt((((shownHour - (set - 0.5)) % 24) + 24) % 24 / night, moon);
    }

    // --- Lights ---
    addEventListener("pointermove", event => {
        pointer.x = event.clientX;
        pointer.y = event.clientY;
        pointer.moved = performance.now();
        pointer.inside = true;
    }, { passive: true });
    document.documentElement.addEventListener("pointerleave", () => { pointer.inside = false; });

    window.litMotion = motion;                // js/seasons.js shifts snow and leaves with it
    ballDot.setAttribute("aria-hidden", "true");
    ballDot.style.cssText = "position:fixed;left:0;top:0;width:0;height:0;pointer-events:none;z-index:21;display:none";
    ballDot.innerHTML =
        `<div style="position:absolute;left:-9px;top:-9px;width:18px;height:18px;border-radius:50%;` +
        `background:rgba(255,80,60,.85);box-shadow:0 0 0 2px #fff"></div>` +
        `<div data-outer style="position:absolute;border-radius:50%;border:2px solid rgba(255,80,60,.8)"></div>` +
        `<div data-inner style="position:absolute;border-radius:50%;border:2px dashed rgba(255,255,255,.6)"></div>`;

    function drawBallDot() {
        const ball = motion.ball;
        const isShown = settings.showBall && settings.motion && ball;
        const circles = [["[data-outer]", settings.ballRadius], ["[data-inner]", settings.ballRadius * BALL_CORE]];

        ballDot.style.display = isShown ? "block" : "none";
        if (!isShown) return;
        ballDot.style.transform = `translate(${ball.x.toFixed(1)}px, ${ball.y.toFixed(1)}px)`;
        for (const [selector, radius] of circles) {
            const element = ballDot.querySelector(selector);

            element.style.left = element.style.top = -radius + "px";
            element.style.width = element.style.height = 2 * radius + "px";
        }
    }

    function onOrientation(event) {
        motion.events = (motion.events || 0) + 1;
        if (event.beta === null || event.gamma === null) return;
        const beta = event.beta * Math.PI / 180;
        const gamma = event.gamma * Math.PI / 180;

        motion.raw = [event.gamma, event.beta];                // left/right, front/back, degrees

        // "up" in the phone's frame (x: right edge, y: top edge, z: out of the screen)
        motion.up = [-Math.sin(gamma) * Math.cos(beta), Math.sin(beta), Math.cos(gamma) * Math.cos(beta)];
        if (!motion.base) motion.base = motion.up.slice();
        motion.active = true;
    }

    function updateJoystick(deltaSeconds) {
        const upVector = motion.up;
        const base = motion.base;

        // How long the phone has been turning slowly.
        const deg = (first, second) =>
            Math.hypot(...first.map((value, axis) => value - second[axis])) * 180 / Math.PI;

        if (!motion.smooth) motion.smooth = upVector.slice();
        if (deltaSeconds > 0) {
            const prev = motion.smooth.slice();
            const smoothing = 1 - Math.exp(-deltaSeconds / 0.1);

            for (let i = 0; i < 3; i++) motion.smooth[i] += (upVector[i] - motion.smooth[i]) * smoothing;
            const turnRate = deg(motion.smooth, prev) / deltaSeconds;

            motion.rate += (turnRate - motion.rate) * (1 - Math.exp(-deltaSeconds / 0.25));
        }
        STILL.forEach(([speed], i) => { motion.calm[i] = motion.rate < speed ? motion.calm[i] + deltaSeconds : 0; });
        const isCalm = STILL.some(([, seconds], i) => motion.calm[i] >= seconds);

        if (!motion.homing && deg(upVector, base) > 0.5 && isCalm) {
            motion.homing = 0.6;
            motion.calm = [0, 0];                         // the next snap needs another calm spell
        }
        if (motion.homing > 0) {                        // snap neutral to here: ~0.2 s glide
            motion.homing = Math.max(0, motion.homing - deltaSeconds);
            const smoothing = 1 - Math.exp(-deltaSeconds / 0.07);

            for (let i = 0; i < 3; i++) base[i] += (upVector[i] - base[i]) * smoothing;
        }

        // Tilt away from neutral.
        const full = Math.sin(settings.ballRange * Math.PI / 180);
        let tiltX = -(upVector[0] - base[0]) / full;
        let tiltY = (upVector[1] - base[1]) / full;

        // turned sideways: the screen's axes are the phone's turned by the screen angle
        const screenDegrees = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
        const screenAngle = screenDegrees * Math.PI / 180;

        [tiltX, tiltY] = [
            tiltX * Math.cos(screenAngle) + tiltY * Math.sin(screenAngle),
            -tiltX * Math.sin(screenAngle) + tiltY * Math.cos(screenAngle),
        ];

        const length = Math.hypot(tiltX, tiltY);
        const soft = length > 1e-6 ? Math.tanh(length) / length : 1;

        motion.gx = tiltX * soft;
        motion.gy = tiltY * soft;
    }

    if ("DeviceOrientationEvent" in window) {
        if (typeof DeviceOrientationEvent.requestPermission === "function") {   // iOS asks on a tap
            addEventListener("touchend", function ask() {
                removeEventListener("touchend", ask);
                DeviceOrientationEvent.requestPermission().catch(() => { });
            });
        }
        // Always listen; also ask where permission exists.
        addEventListener("deviceorientation", onOrientation);
    }

    function motionLight(time) {
        if (!settings.motion || !motion.active) return null;
        const deltaSeconds = Math.min(0.05, Math.max(0, (time - (motion.last || time)) / 1000));

        const viewWidth = viewW();
        const viewHeight = viewH();
        const stiffness = 140;
        const damping = 2 * Math.sqrt(stiffness);       // critically damped, ~0.15 s

        motion.last = time;
        updateJoystick(deltaSeconds);
        motion.x += (motion.gx - motion.x) * 0.15;      // smooth out sensor jitter (viewing angle)
        motion.y += (motion.gy - motion.y) * 0.15;

        // A stiff spring moves the ball smoothly.
        const margin = Math.min(viewWidth, viewHeight) * 0.06;
        const targetX = viewWidth / 2 + motion.gx * (viewWidth / 2 - margin);
        const targetY = viewHeight / 2 + motion.gy * (viewHeight / 2 - margin);

        if (!motion.ball) motion.ball = { x: targetX, y: targetY, vx: 0, vy: 0 };
        const ball = motion.ball;

        ball.vx += (stiffness * (targetX - ball.x) - damping * ball.vx) * deltaSeconds;
        ball.vy += (stiffness * (targetY - ball.y) - damping * ball.vy) * deltaSeconds;
        ball.x += ball.vx * deltaSeconds;
        ball.y += ball.vy * deltaSeconds;

        // Spotlight straight down from 200 px.
        const lightStrength = 0.95 * settings.strength;
        const ballHeight = 200;
        const ballRadius = settings.ballRadius;
        return {
            pos: [ball.x, ball.y, ballHeight],
            col: warmLight(lightStrength),
            dir: [0, 0, -1],
            cone: [
                Math.cos(Math.atan(ballRadius / ballHeight)),
                Math.cos(Math.atan(ballRadius * BALL_CORE / ballHeight)),
            ],
        };
    }

    function cursorLight(time) {
        const deltaSeconds = Math.min(0.1, Math.max(0, (time - cursorGlow.last) / 1000));

        const active = settings.cursor && settings.light !== "pointer" && pointer.inside &&
            performance.now() - (pointer.moved || -1e9) < 1500;

        cursorGlow.last = time;
        cursorGlow.level += ((active ? 1 : 0) - cursorGlow.level) * (1 - Math.exp(-deltaSeconds * (active ? 8 : 2)));
        if (cursorGlow.level < 0.01) return null;
        const lightStrength = 0.9 * cursorGlow.level * settings.strength;
        return {
            pos: [pointer.x, pointer.y, 150],
            col: warmLight(lightStrength),
            dir: [0, 0, -1],
            cone: [Math.cos(55 * Math.PI / 180), Math.cos(10 * Math.PI / 180)]
        };   // ~210 px pool, softish edge
    }

    if (video && video.poster) poster.src = video.poster;
    sampler.width = SAMPLE_WIDTH;
    sampler.height = SAMPLE_HEIGHT;

    function sampleScene(time) {
        // Reading the video is slow, and its light eases over seconds; the camera needs to be quicker.
        if (time - lastSample < (cameraState.stream ? 100 : 400)) return;
        lastSample = time;
        const playing = video && video.readyState >= 2 && (video.currentSrc || video.srcObject);
        const source = playing ? video : poster.complete && poster.naturalWidth ? poster : null;

        if (!source) return;
        let pixels;

        try {
            // the front camera is shown mirrored, so sample it mirrored too
            const flip = source === video && video.srcObject && camMirrored();

            sctx.setTransform(flip ? -1 : 1, 0, 0, 1, flip ? SAMPLE_WIDTH : 0, 0);
            sctx.drawImage(source, 0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);
            pixels = sctx.getImageData(0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT).data;
        } catch (error) { return; }

        const colourAt = (x, y) => {
            const i = (y * SAMPLE_WIDTH + x) * 4;
            return [pixels[i] / 255, pixels[i + 1] / 255, pixels[i + 2] / 255];
        };

        // fill grid: average of each cell
        const cellWidth = SAMPLE_WIDTH / GRID_X;
        const cellHeight = SAMPLE_HEIGHT / GRID_Y;
        const sum = [0, 0, 0];

        for (let gridY = 0; gridY < GRID_Y; gridY++) for (let gridX = 0; gridX < GRID_X; gridX++) {
            const cellColour = [0, 0, 0];

            for (let y = gridY * cellHeight; y < (gridY + 1) * cellHeight; y++)
            for (let x = gridX * cellWidth; x < (gridX + 1) * cellWidth; x++) {
                const pixel = colourAt(x, y);
                for (let channel = 0; channel < 3; channel++) {
                    cellColour[channel] += pixel[channel] / (cellWidth * cellHeight);
                }
            }
            target.cells[gridY * GRID_X + gridX] = cellColour;
            for (let channel = 0; channel < 3; channel++) sum[channel] += cellColour[channel] / (GRID_X * GRID_Y);
        }
        target.ambient = sum.map((value, channel) => 0.22 + value * 0.55 + AMBIENT[channel] * 0.1);
        target.env = sum.map(value => 0.35 + value * 0.75);

        // Key lights: the two brightest, well-separated spots.
        const spots = [];

        for (let y = 0; y < SAMPLE_HEIGHT; y++) for (let x = 0; x < SAMPLE_WIDTH; x++) {
            const pixel = colourAt(x, y);
            const brightness = brightnessOf(pixel);

            spots.push({
                u: (x + 0.5) / SAMPLE_WIDTH,
                v: (y + 0.5) / SAMPLE_HEIGHT,
                col: pixel,
                score: brightness * (1.15 - 0.7 * y / SAMPLE_HEIGHT),
            });
        }
        spots.sort((first, second) => second.score - first.score);
        const keys = [spots[0]];
        const isFarFromFirst = spot => Math.hypot(spot.u - keys[0].u, (spot.v - keys[0].v) * 0.56) > 0.33;

        for (const candidate of spots) if (isFarFromFirst(candidate)) {
            keys.push(candidate);
            break;
        }
        keys.forEach(({ u, v, col }, i) => target.keys[i] && Object.assign(target.keys[i], { u, v, col }));
        sampled = true;
    }

    // Ease slowly, so the light doesn't jump when the video loops.
    function easeScene(time) {
        const deltaSeconds = Math.min(0.25, Math.max(0, (time - (lastEase || time)) / 1000));
        const slow = cameraState.stream ? 0.2 : 6;                 // seconds
        let easeAmount = 1 - Math.exp(-deltaSeconds / slow);
        let slowEaseAmount = 1 - Math.exp(-deltaSeconds / (slow * 2));

        lastEase = time;
        if (sampled && !settled) {
            easeAmount = slowEaseAmount = 1;
            settled = true;
        }   // the first sample: straight there
        scene.cells.forEach((cell, i) => ease(cell, target.cells[i], easeAmount));
        scene.keys.forEach((keyLight, i) => {
            const targetKey = target.keys[i];

            keyLight.u += (targetKey.u - keyLight.u) * slowEaseAmount;
            keyLight.v += (targetKey.v - keyLight.v) * slowEaseAmount;
            ease(keyLight.col, targetKey.col, easeAmount);
        });
        ease(scene.ambient, target.ambient, easeAmount);
        ease(scene.env, target.env, easeAmount);
    }

    function aimPoint() {
        if (aim.x !== null) return [aim.x, aim.y];
        const cardBox = card ? layout.get(card) || card.getBoundingClientRect()
            : { left: 0, top: 0, width: viewW(), height: viewH() };
        return [cardBox.left + cardBox.width / 2, cardBox.top + cardBox.height / 2];
    }

    // Where a light sits: over its scene spot, or in front of the screen.
    function place(x, y) {
        if (settings.from === "scene") return [x, y, settings.height];
        const [aimX, aimY] = aimPoint();
        return [aimX + (x - aimX) * settings.spread, aimY + (y - aimY) * settings.spread, settings.distance];
    }

    // A spotlight for the scene spot (x, y), aimed at the aim point on the page.
    function spot(x, y, colour) {
        const [aimX, aimY] = aimPoint();
        const position = place(x, y);
        const direction = [aimX - position[0], aimY - position[1], -position[2]];
        const length = Math.hypot(...direction);
        const [outer, inner] = settings.from === "scene" ? [50, 22] : [65, 35];
        return {
            pos: position, col: colour, dir: direction.map(component => component / length),
            cone: [Math.cos(outer * Math.PI / 180), Math.cos(inner * Math.PI / 180)]
        };
    }

    // Returns [{pos:[x,y,z] CSS px, col:[r,g,b], dir?, cone?}] and sets the fill/env.
    function lights(time) {
        keySources.length = 0;
        if (settings.light === "video") {
            sampleScene(time);
            easeScene(time);
            const goldenWeight = weights.golden;
            const nightWeight = weights.night;
            const dayWeight = Math.max(0, 1 - goldenWeight - nightWeight);

            const tintFor = channel =>
                dayWeight + goldenWeight * GOLD_TINT[channel] * 0.85 + nightWeight * NIGHT_TINT[channel] * 0.35;

            const mixCol = (value, channel) => value * value * tintFor(channel);
            const fillStrength = settings.strength * 1.6 / (GRID_X * GRID_Y);

            const sceneLights = scene.cells.map((cellColour, i) => {
                const gridX = i % GRID_X;
                const gridY = Math.floor(i / GRID_X);
                const [x, y] = uvToScreen((gridX + 0.5) / GRID_X, (gridY + 0.5) / GRID_Y);
                return {
                    pos: place(x, y),
                    col: cellColour.map((value, channel) => mixCol(value, channel) * fillStrength * 3),
                };
            });

            const keyStrength = settings.strength * settings.key;

            // day: the two brightest spots of the video
            if (dayWeight > 0.01) scene.keys.forEach((keyLight, i) => {
                const isPinned = i === 0 && pinned.x !== null;
                const [x, y] = isPinned ? [pinned.x, pinned.y] : uvToScreen(keyLight.u, keyLight.v);

                keySources.push([x, y]);
                const brightness = brightnessOf(keyLight.col);

                const keyColour = keyLight.col.map(value =>
                    (0.5 * value + 0.5 * brightness) * keyStrength * (i ? 0.8 : 1.1) * dayWeight);

                sceneLights.push(spot(x, y, keyColour));
            });

            // golden hour: the low sun; night: the moon
            for (const [weight, body, colour] of [[goldenWeight, sun, SUN_COL], [nightWeight, moon, MOON_COL]]) {
                const bodyWeight = weight * (0.25 + 0.75 * body.up);   // dimmer once it is behind the horizon

                if (bodyWeight <= 0.01) continue;
                const isPinned = pinned.x !== null && dayWeight <= 0.01;
                const [x, y] = isPinned ? [pinned.x, pinned.y] : uvToScreen(body.u, body.v);

                keySources.push([x, y]);
                sceneLights.push(spot(x, y, colour.map(value => value * keyStrength * 1.1 * bodyWeight)));
            }

            const blend = (dayColour, goldColour, nightColour) => dayColour.map((value, channel) =>
                value * dayWeight + goldColour[channel] * goldenWeight + nightColour[channel] * nightWeight);

            scene.ambient = blend(target.ambient, [0.32, 0.24, 0.22], [0.07, 0.09, 0.16]);
            scene.env = blend(target.env, [0.62, 0.46, 0.36], [0.18, 0.22, 0.34]);
            return sceneLights;
        }
        ease(scene.ambient, AMBIENT, 0.08);
        ease(scene.env, ENV, 0.08);
        let x = pointer.x;
        let y = pointer.y;

        if (settings.light === "orbit" && !reduceMotion) {
            const angle = time / 4000;

            x = viewW() / 2 + Math.cos(angle) * viewW() * 0.35;
            y = viewH() / 2 + Math.sin(angle) * viewH() * 0.35;
        }
        keySources.push([x, y]);
        const lightStrength = settings.strength;
        const colour = [1.15 * lightStrength, 1.1 * lightStrength, 1.0 * lightStrength];
        return [{ pos: [x, y, settings.height], col: colour }];
    }

    // Shift+click aims the key lights; Alt+click pins the (first) key light's source.
    addEventListener("click", event => {
        if (!(event.shiftKey || event.altKey) || event.target.closest(".lit-panel")) return;
        event.preventDefault();
        if (event.shiftKey) {
            aim.x = event.clientX;
            aim.y = event.clientY;
        }
        else {
            pinned.x = event.clientX;
            pinned.y = event.clientY;
        }
    }, true);

    // Ctrl+click on the portrait bauble: the ball's colour fades in around that point.
    addEventListener("click", event => {
        if (!event.ctrlKey || settings.ornament !== "portrait" || !ring) return;
        const frameBox = ring.getBoundingClientRect();
        const avatarRadius = frameBox.width * 0.7435 / 2;
        const x = (event.clientX - frameBox.left - frameBox.width / 2) / avatarRadius;
        const y = (event.clientY - frameBox.top - frameBox.height / 2) / avatarRadius;

        if (x * x + y * y > 1.2) return;
        event.preventDefault();
        settings.ornamentFadeX = Math.round(x * 100) / 100;
        settings.ornamentFadeY = Math.round(y * 100) / 100;
        settings.ornamentFadeFollow = false;
        for (const key of ["ornamentFadeX", "ornamentFadeY", "ornamentFadeFollow"]) tuneOrnament(key, settings[key]);
        syncPanel();
        for (const key of ["ornamentFadeX", "ornamentFadeY"])
            for (const element of document.querySelectorAll(`.lit-panel [data-set="${key}"]`)) {
                element.value = settings[key];
            }
    }, true);

    // --- Guides ---
    guides.setAttribute("aria-hidden", "true");
    guides.style.cssText = "position:fixed;left:0;top:0;width:100%;height:100%;" +
        "pointer-events:none;z-index:11;display:none";

    function drawGuides() {
        guides.style.display = settings.guides ? "block" : "none";
        if (!settings.guides) return;
        const [aimX, aimY] = aimPoint();
        const far = Math.hypot(viewW(), viewH());
        let svg = "";

        for (const [x, y] of keySources) {
            const length = Math.hypot(aimX - x, aimY - y) || 1;
            const endX = x + (aimX - x) / length * far;
            const endY = y + (aimY - y) / length * far;

            svg += `<line x1="${x}" y1="${y}" x2="${endX}" y2="${endY}" stroke="#fff" stroke-width="1" opacity=".7"/>` +
                `<circle cx="${x}" cy="${y}" r="6" fill="none" stroke="#fff" stroke-width="1.5"/>`;
        }
        svg += `<circle cx="${aimX}" cy="${aimY}" r="5" fill="none" stroke="#ffd36b" stroke-width="1.5"/>` +
            `<path d="M${aimX - 10},${aimY}H${aimX + 10}M${aimX},${aimY - 10}V${aimY + 10}" stroke="#ffd36b"/>`;
        guides.innerHTML = svg;
    }

    // --- Drawing ---
    try {
        const last = JSON.parse(localStorage.getItem("lit-last-scene"));
        if (last && isFinite(last.golden) && isFinite(last.night)) introFrom = last;
    } catch (error) { }

    function saveScene() {
        if (cameraState.stream || !revealed) return;
        const { golden, night } = weights;

        try { localStorage.setItem("lit-last-scene", JSON.stringify({ golden, night })); } catch (error) { }
        snapWanted = intro.e >= 1;                 // and the graded background, on the next frame
    }

    // Save a background snapshot for router.js; none for plain day.
    function snapshotScene(shouldSave) {
        snapWanted = false;
        try {
            if (!shouldSave) {
                localStorage.removeItem("lit-last-bg");
                localStorage.removeItem("lit-last-bg-tone");
                return;
            }

            // Up to 1600 px; WebP, else JPEG.
            const snapshotCanvas = document.createElement("canvas");
            const context = snapshotCanvas.getContext("2d");

            snapshotCanvas.width = Math.min(backgroundCanvas.width, 1600);
            snapshotCanvas.height = Math.round(snapshotCanvas.width * backgroundCanvas.height / backgroundCanvas.width);
            context.imageSmoothingQuality = "high";
            context.drawImage(backgroundCanvas, 0, 0, snapshotCanvas.width, snapshotCanvas.height);
            let url = snapshotCanvas.toDataURL("image/webp", 0.82);

            if (!url.startsWith("data:image/webp")) url = snapshotCanvas.toDataURL("image/jpeg", 0.85);
            localStorage.setItem("lit-last-bg", url);

            // Eight colour bands, used as an instant placeholder.
            const toneCanvas = document.createElement("canvas");
            const toneContext = toneCanvas.getContext("2d");

            toneCanvas.width = 1;
            toneCanvas.height = 8;
            toneContext.drawImage(snapshotCanvas, 0, 0, 1, 8);
            const tonePixels = toneContext.getImageData(0, 0, 1, 8).data;
            const bands = [];

            for (let i = 0; i < 8; i++) bands.push(`rgb(${tonePixels.slice(i * 4, i * 4 + 3).join(",")})`);
            localStorage.setItem("lit-last-bg-tone", bands.join(","));
        } catch (error) { }
    }

    addEventListener("pagehide", saveScene);
    setInterval(saveScene, 5000);

    function updateIntro(time) {
        if (introStart === null) {
            // Starts once the background is up, so the light never jumps back.
            if (!bgSignalled) {
                intro.glide = reduceMotion || introFrom ? 1 : 0;
                return;
            }
            introStart = time;
        }
        if (introFrom && time === introStart) {
            const sceneWeights = weightsAt(sceneHour());
            const distance = name => Math.abs(sceneWeights[name] - introFrom[name]);
            const far = Math.max(distance("golden"), distance("night"));

            introMs = Math.min(INTRO_MS, 300 + far * INTRO_MS);
        }

        const progress = Math.min(1, (time - introStart) / introMs);

        intro.e = easeInOutCubic(progress);
        intro.glide = reduceMotion || introFrom ? 1 : easeOutCubic(Math.min(1, progress * 1.25));
    }

    // Applied to the lights for this frame: dimmed by the intro, key lights gliding in.
    function introLights(lightList) {
        if (intro.glide >= 1) return lightList;
        const [aimX, aimY] = aimPoint();
        return lightList.map(light => {
            const easedLight = { ...light };

            if (light.dir) {                              // key light: from high above the card
                const from = [aimX, aimY - viewH() * 0.7, light.pos[2] * 1.5];

                easedLight.pos = light.pos.map((value, i) => from[i] + (value - from[i]) * intro.glide);
                const direction = [aimX - easedLight.pos[0], aimY - easedLight.pos[1], -easedLight.pos[2]];
                const length = Math.hypot(...direction);

                easedLight.dir = direction.map(component => component / length);
            }
            return easedLight;
        });
    }

    function setMaterial(which) {
        const materials = settings[which];
        const band = material(materials.stone);
        const runes = material(materials.metal);

        gl.uniform3fv(uniforms.uStoneDark, band.dark);
        gl.uniform3fv(uniforms.uStoneLight, band.light);
        gl.uniform3fv(uniforms.uStoneSpec, band.spec);
        gl.uniform1f(uniforms.uStoneMet, band.metal);
        gl.uniform1f(uniforms.uStoneRough, band.rough);
        gl.uniform3fv(uniforms.uMetal, runes.spec);
        gl.uniform1f(uniforms.uMetalRough, runes.rough);
        gl.uniform3fv(uniforms.uRuneDark, runes.dark);
        gl.uniform3fv(uniforms.uRuneLight, runes.light);
        gl.uniform1f(uniforms.uRuneMet, runes.metal);
    }

    function measure() {
        const cardTransform = card && card.style.transform;

        if (cardTransform) card.style.transform = "none";
        for (const element of [card, ring]) if (element) layout.set(element, element.getBoundingClientRect());
        if (cardTransform) card.style.transform = cardTransform;
    }

    function rectOf(element, pixelRatio) {
        const elementBox = layout.get(element) || element.getBoundingClientRect();
        return [elementBox.left, elementBox.top, elementBox.width, elementBox.height].map(size => size * pixelRatio);
    }

    // --- WASD tilt (debugging, R resets) ---
    addEventListener("keydown", event => {
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        if (/^(input|select|textarea)$/i.test(event.target.tagName) || event.target.isContentEditable) return;
        const pressedKey = event.key.toLowerCase();

        if (settings.tilt && "wasd".includes(pressedKey) && pressedKey.length === 1) held.add(pressedKey);
        if (pressedKey === "r") tilt.yaw = tilt.pitch = 0;
    });
    addEventListener("keyup", event => held.delete(event.key.toLowerCase()));
    addEventListener("blur", () => held.clear());

    function applyTilt(time) {
        const deltaSeconds = Math.min(0.25, Math.max(0, (time - lastTime) / 1000));
        const rate = 30;                          // degrees per second

        lastTime = time;
        if (held.has("a")) tilt.yaw -= rate * deltaSeconds;
        if (held.has("d")) tilt.yaw += rate * deltaSeconds;
        if (held.has("w")) tilt.pitch += rate * deltaSeconds;
        if (held.has("s")) tilt.pitch -= rate * deltaSeconds;
        if (!settings.tilt) {
            held.clear();
            tilt.yaw = tilt.pitch = 0;
        }
        tilt.yaw = Math.max(-30, Math.min(30, tilt.yaw));
        tilt.pitch = Math.max(-30, Math.min(30, tilt.pitch));
        const isTilted = tilt.yaw || tilt.pitch;
        const transform = isTilted ? `perspective(1400px) rotateX(${tilt.pitch}deg) rotateY(${tilt.yaw}deg)` : "";

        if (card) card.style.transform = transform;
        measure();
        const cardBox = card && layout.get(card);

        canvas.style.transformOrigin = cardBox
            ? `${cardBox.left + cardBox.width / 2}px ${cardBox.top + cardBox.height / 2}px`
            : "50% 50%";
        canvas.style.transform = transform;
        if (siteBg) {           // shift the background the other way, zoomed just enough to hide its edges
            const shiftX = -tilt.yaw * 5;
            const shiftY = tilt.pitch * 5;
            const zoom = 1 + 2 * Math.max(Math.abs(shiftX) / viewW(), Math.abs(shiftY) / viewH()) + 0.01;

            siteBg.style.transformOrigin = "50% 50%";
            siteBg.style.transform = isTilted ? `translate(${shiftX}px, ${shiftY}px) scale(${zoom.toFixed(4)})` : "";
        }

        // the viewer, seen from the card: the inverse of the card's rotation applied to (0, 0, 1)
        const tiltYaw = tilt.yaw + (settings.motion && motion.active ? motion.x * 12 : 0);
        const tiltPitch = tilt.pitch - (settings.motion && motion.active ? motion.y * 12 : 0);
        const yawRadians = tiltYaw * Math.PI / 180;
        const pitchRadians = tiltPitch * Math.PI / 180;

        const viewVector = [
            -Math.sin(yawRadians),
            Math.sin(pitchRadians) * Math.cos(yawRadians),
            Math.cos(pitchRadians) * Math.cos(yawRadians),
        ];

        const length = Math.hypot(...viewVector);

        gl.uniform3f(uniforms.uView, viewVector[0] / length, viewVector[1] / length, viewVector[2] / length);
    }

    // Draws the background alone until the card's lighting is built.
    function backgroundFrame(time) {
        if (uniforms) return;
        updateWeights(time);
        drawScene(time);
        requestAnimationFrame(backgroundFrame);
    }

    // Back on the page: compare the scene last shown with the current one.
    function checkScene() {
        const CHANGED = 0.05;

        if (document.hidden || shownHour === null) return;
        const shown = weightsAt(shownHour);

        estimateSunTimes();
        const current = weightsAt(sceneHour());
        const differs = name => Math.abs(current[name] - shown[name]) > CHANGED;

        shouldRestart = differs("golden") || differs("night");
    }

    // Start the lighting over at the current time, nothing eased or left over.
    function restartLighting() {
        shouldRestart = false;
        if (gl.isContextLost() || (backgroundGl && backgroundGl.isContextLost())) {
            reloadPage();
            return;
        }
        shownHour = null;
        lastSample = -1e9;
        sampled = false;
        settled = false;
        bgPosterUploaded = false;

        // A new drawing buffer, in case the browser kept the old picture.
        canvas.width = canvas.height = 0;
        backgroundCanvas.width = backgroundCanvas.height = 0;
    }

    // The graphics are gone for good: only a reload brings them back. Once a minute at most.
    function reloadPage() {
        const RELOAD_GAP_MS = 60000;

        try {
            if (Date.now() - (+sessionStorage.getItem("lit-reloaded") || 0) < RELOAD_GAP_MS) return;
            sessionStorage.setItem("lit-reloaded", Date.now());
        } catch (error) { return; }
        location.reload();
    }

    document.addEventListener("visibilitychange", checkScene);

    // One failed frame must not stop the ones after it.
    function frame(time) {
        requestAnimationFrame(frame);
        try {
            if (shouldRestart) restartLighting();
            drawFrame(time);
            frameFailed = false;
        } catch (error) {
            if (!frameFailed) console.warn("lit.js: a frame failed", error);
            frameFailed = true;
        }
    }

    function drawFrame(time) {
        updateIntro(time);
        applyTilt(time);
        updateWeights(time);
        drawScene(time);
        if (clock && !clock.closest("[hidden]") && time - clockAt > 500) {
            clockAt = time;
            const hour = shownHour ?? sceneHour();
            const wholeHours = Math.floor(hour);
            const minutes = Math.floor((hour - wholeHours) * 60);

            clock.textContent = `${String(wholeHours).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}` +
                ` · golden ${weights.golden.toFixed(2)} · night ${weights.night.toFixed(2)}` +
                (settings.tilt ? ` · tilt ${tilt.yaw.toFixed(0)}°, ${tilt.pitch.toFixed(0)}°` : "") +
                (settings.motion ? (motion.active
                    ? ` · phone ${motion.raw[0].toFixed(0)}°, ${motion.raw[1].toFixed(0)}°` +
                    ` · turning ${motion.rate.toFixed(1)}°/s, calm ${motion.calm[1].toFixed(1)} s` +
                    (motion.ball ? ` · ball ${motion.ball.x.toFixed(0)}, ${motion.ball.y.toFixed(0)}` : "")
                    : ` · phone tilt: no readings${motion.events ? "" : " (no events)"}`) : "") +
                (cameraState.status ? ` · ${cameraState.status}` : "") +
                `
Sun ${formatHour(sunTimes.rise)}–${formatHour(sunTimes.set)} · ${sunTimes.where}`;
        }

        // Up to 3x, so phones and zoom stay sharp.
        const pixelRatio = Math.min(devicePixelRatio || 1, 3);
        const width = Math.round(viewW() * pixelRatio);
        const height = Math.round(viewH() * pixelRatio);

        if (canvas.style.width !== viewW() + "px" || canvas.style.height !== viewH() + "px") {
            canvas.style.width = viewW() + "px";       // exactly the page's window (see viewW)
            canvas.style.height = viewH() + "px";
        }
        if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
        }
        gl.viewport(0, 0, width, height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform2f(uniforms.uCanvas, width, height);
        gl.uniform1f(uniforms.uDpr, pixelRatio);
        gl.uniform1f(uniforms.uBump, settings.bump);
        gl.uniform1f(uniforms.uSparkle, settings.sparkle * (introFrom ? 1 : intro.e * intro.e));

        // normal: ~2.5 px points, 1 in 6, fairly exact; extreme: bigger, 1 in 2, easy to trigger
        gl.uniform4fv(uniforms.uGlint, settings.extreme ? [4.5, 0.5, 40, 30] : [2.5, 0.84, 160, 6]);
        gl.uniform1f(uniforms.uGoldEdges, settings.goldEdges ? 1 : 0);
        gl.uniform1f(uniforms.uTime, time);
        const extraLight = cursorLight(time) || motionLight(time);

        drawBallDot();
        const extraLights = extraLight ? [extraLight] : [];
        const lightList = introLights(lights(time).slice(0, MAX_LIGHTS - extraLights.length)).concat(extraLights);

        gl.uniform3fv(uniforms.uAmbient, scene.ambient.map(value => value * settings.fill));
        gl.uniform3fv(uniforms.uEnv, scene.env);
        gl.uniform1i(uniforms.uLightCount, lightList.length);
        gl.uniform3fv(uniforms["uLightPos[0]"], lightList.flatMap(light => light.pos.map(axis => axis * pixelRatio)));
        gl.uniform3fv(uniforms["uLightCol[0]"], lightList.flatMap(light => light.col));
        gl.uniform3fv(uniforms["uLightDir[0]"], lightList.flatMap(light => light.dir || [0, 0, -1]));
        gl.uniform2fv(uniforms["uLightCone[0]"], lightList.flatMap(light => light.cone || [-2, -2]));
        drawGuides();

        const borderWidth = card ? parseFloat(getComputedStyle(card).borderTopWidth) * pixelRatio : 0;

        if (card && texBorder) {
            gl.bindTexture(gl.TEXTURE_2D, texBorder);
            setMaterial("border");
            gl.uniform1i(uniforms.uMode, 0);
            gl.uniform4fv(uniforms.uRect, rectOf(card, pixelRatio));
            gl.uniform1f(uniforms.uBW, borderWidth);
            gl.uniform1f(uniforms.uSlice, BORDER.slice / BORDER.size);
            gl.uniform1f(uniforms.uTileRatio, BORDER.tile / BORDER.slice);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }

        // Clip to the card's border: contents scroll behind it on phones.
        let scissor = null;

        if (card) {
            const [cardX, cardY, cardWidth, cardHeight] = rectOf(card, pixelRatio);

            scissor = [
                Math.round(cardX + borderWidth),
                Math.round(height - (cardY + cardHeight - borderWidth)),
                Math.max(0, Math.round(cardWidth - 2 * borderWidth)),
                Math.max(0, Math.round(cardHeight - 2 * borderWidth)),
            ];
            gl.uniform1f(uniforms.uBW, borderWidth);                 // decals: stone grain at the border's scale
        }
        if (ring && texRing && !settings.ringEdge) {
            gl.bindTexture(gl.TEXTURE_2D, texRing);
            setMaterial("ring");
            gl.uniform1i(uniforms.uMode, 1);
            gl.uniform4fv(uniforms.uRect, rectOf(ring, pixelRatio));
            if (scissor) {
                gl.enable(gl.SCISSOR_TEST);
                gl.scissor(...scissor);
            }
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
            gl.disable(gl.SCISSOR_TEST);
        }
        drawDecals(pixelRatio, scissor);
        if (!drawOrnament(pixelRatio, scissor)) drawHat(pixelRatio, scissor);
        parallax();
        if (!revealed && pageReady) {               // card and lit frame appear together
            revealed = true;
            canvas.style.opacity = "1";
            document.documentElement.classList.remove("loading", "lit-pending");
        }
    }

    // --- Gold decals: buttons, title and subtitle ---
    for (const linkElement of document.querySelectorAll(".--buttons-component>.--li>.---a"))
        decals.push({ el: linkElement, kind: "button", set: "goldButtons" });
    for (const [selector, kind, set] of [
        [".--instance-text01", "outline", "goldTitle"],
        [".--instance-text03", "fill", "goldSubtitle"],
    ]) {
        const element = document.querySelector(selector);
        if (element) decals.push({ el: element, kind, set, glow: kind === "fill" ? 0.7 : 0 });
    }
    {   // the profile's gold edge: the header's foot, and a circle round the avatar
        const element = document.querySelector('.component-wrapper[data-type="image"]');
        if (element && element.querySelector(".avatar")) decals.push({ el: element, kind: "header", set: "ringEdge" });
    }

    function glyphs(element) {               // [{ch, font, x, y (baseline)}], relative to el's box
        const elementBox = element.getBoundingClientRect();
        const glyphList = [];
        const range = document.createRange();
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);

        for (let node; (node = walker.nextNode());) {
            const computedStyle = getComputedStyle(node.parentElement);
            const text = node.textContent;
            const font = fontOf(computedStyle);

            measureCtx.font = font;
            for (let i = 0; i < text.length;) {
                const length = text.codePointAt(i) > 0xffff ? 2 : 1;
                const character = text.slice(i, i + length);

                if (character.trim()) {
                    range.setStart(node, i);
                    range.setEnd(node, i + length);
                    const glyphBox = range.getClientRects()[0];

                    if (glyphBox && glyphBox.width) {
                        const metrics = measureCtx.measureText(character);
                        const ascent = metrics.fontBoundingBoxAscent ?? metrics.actualBoundingBoxAscent;
                        const desc = metrics.fontBoundingBoxDescent ?? metrics.actualBoundingBoxDescent;

                        glyphList.push({
                            ch: character, font, color: computedStyle.color,
                            x: glyphBox.left - elementBox.left,
                            y: glyphBox.top - elementBox.top + (glyphBox.height - (ascent + desc)) / 2 + ascent,
                        });
                    }
                }
                i += length;
            }
        }
        return glyphList;
    }

    function buildDecal(decal, pixelRatio) {
        const width = decal.el.offsetWidth;
        const height = decal.el.offsetHeight;

        // CSS px around the element (the avatar hangs half below the header's box)
        const pad = decal.kind === "outline" ? 8 : decal.kind === "header"
            ? Math.ceil(decal.el.querySelector(".avatar").offsetHeight * 0.6) + 4 : 3;

        // 2x or more, so small text stays sharp on 1x screens.
        const supersample = Math.max(2, pixelRatio);
        const canvasWidth = Math.ceil((width + 2 * pad) * supersample);
        const canvasHeight = Math.ceil((height + 2 * pad) * supersample);

        if (canvasWidth < 2 || canvasHeight < 2) return;
        const crisp = document.createElement("canvas");
        const crispContext = crisp.getContext("2d", { willReadFrequently: true });
        let soft = 1;                                                 // bevel blur, CSS px

        crisp.width = canvasWidth;
        crisp.height = canvasHeight;
        crispContext.scale(supersample, supersample);
        crispContext.translate(pad, pad);
        crispContext.fillStyle = crispContext.strokeStyle = "#fff";
        crispContext.lineJoin = "miter";
        crispContext.miterLimit = 3;

        if (decal.kind === "header") {
            const elementBox = decal.el.getBoundingClientRect();
            const banner = decal.el.querySelector(".--frame") || decal.el;
            const bannerBox = banner.getBoundingClientRect();
            const avatarBox = decal.el.querySelector(".avatar").getBoundingClientRect();
            const lineWidth = 1.6;
            const y = bannerBox.bottom - elementBox.top - lineWidth / 2;           // just inside the header's foot
            const centreX = avatarBox.left - elementBox.left + avatarBox.width / 2;
            const centreY = avatarBox.top - elementBox.top + avatarBox.height / 2;
            const ringRadius = avatarBox.width / 2 + lineWidth / 2;                // hugging the avatar's edge

            crispContext.lineWidth = lineWidth;
            crispContext.beginPath();
            crispContext.moveTo(0, y);
            crispContext.lineTo(width, y);
            crispContext.stroke();
            crispContext.globalCompositeOperation = "destination-out";             // the line stops at the circle
            crispContext.beginPath();
            crispContext.arc(centreX, centreY, ringRadius, 0, Math.PI * 2);
            crispContext.fill();
            crispContext.globalCompositeOperation = "source-over";
            crispContext.beginPath();
            crispContext.arc(centreX, centreY, ringRadius, 0, Math.PI * 2);
            crispContext.stroke();
            soft = 0.35;
        } else if (decal.kind === "button") {
            const cssRadius = parseFloat(getComputedStyle(decal.el).borderTopLeftRadius) || height / 2;
            const cornerRadius = Math.min(height / 2, cssRadius);
            const inset = 1.4;

            crispContext.lineWidth = 1.6;
            crispContext.beginPath();
            crispContext.roundRect(
                inset, inset, width - 2 * inset, height - 2 * inset, Math.max(0, cornerRadius - inset));
            crispContext.stroke();
            soft = 0.35;
        } else {
            // measured with the page's own text colours showing (they are hidden while lit)
            const html = document.documentElement;
            const hidden = html.classList.contains("lit-gold-title");

            html.classList.remove("lit-gold-title");
            const glyphList = glyphs(decal.el);

            html.classList.toggle("lit-gold-title", hidden);
            if (!glyphList.length) return;
            const size = parseFloat(getComputedStyle(decal.el).fontSize);

            if (decal.kind === "outline") {           // outline: a wide stroke minus the glyphs
                const lineWidth = Math.max(1.4, size * 0.038);

                crispContext.lineWidth = 2 * lineWidth;
                for (const glyph of glyphList) {
                    crispContext.font = glyph.font;
                    crispContext.strokeText(glyph.ch, glyph.x, glyph.y);
                }
                crispContext.globalCompositeOperation = "destination-out";  // keep the outside half
                for (const glyph of glyphList) {
                    crispContext.font = glyph.font;
                    crispContext.fillText(glyph.ch, glyph.x, glyph.y);
                }
                crispContext.globalCompositeOperation = "source-over";
                soft = lineWidth * 0.18;

                // the glyphs, in their own colours, on a canvas laid over the heading's text
                if (!decal.text) {
                    decal.text = document.createElement("canvas");
                    decal.text.setAttribute("aria-hidden", "true");
                    decal.text.style.cssText = "position:absolute;pointer-events:none";
                    if (getComputedStyle(decal.el).position === "static") decal.el.style.position = "relative";
                    decal.el.append(decal.text);
                }

                const textCanvas = decal.text;
                const textContext = textCanvas.getContext("2d");

                textCanvas.width = Math.ceil((width + 2 * pad) * pixelRatio);
                textCanvas.height = Math.ceil((height + 2 * pad) * pixelRatio);
                Object.assign(textCanvas.style, {
                    left: -pad + "px",
                    top: -pad + "px",
                    width: width + 2 * pad + "px",
                    height: height + 2 * pad + "px",
                });
                textContext.scale(pixelRatio, pixelRatio);
                textContext.translate(pad, pad);
                for (const glyph of glyphList) {
                    textContext.font = glyph.font;
                    textContext.fillStyle = glyph.color;
                    textContext.fillText(glyph.ch, glyph.x, glyph.y);
                }
            } else {
                for (const glyph of glyphList) {
                    crispContext.font = glyph.font;
                    crispContext.fillText(glyph.ch, glyph.x, glyph.y);
                }
                soft = Math.max(0.4, size * 0.025);
            }
        }

        // R = the coverage blurred (a rounded bevel for the lighting), A = the coverage
        const blurred = document.createElement("canvas");
        const blurredContext = blurred.getContext("2d", { willReadFrequently: true });

        blurred.width = canvasWidth;
        blurred.height = canvasHeight;
        blurredContext.filter = `blur(${(soft * supersample).toFixed(2)}px)`;
        blurredContext.drawImage(crisp, 0, 0);
        const maskImage = crispContext.getImageData(0, 0, canvasWidth, canvasHeight);
        const blurredPixels = blurredContext.getImageData(0, 0, canvasWidth, canvasHeight).data;
        const maskPixels = maskImage.data;

        for (let i = 0; i < maskPixels.length; i += 4) {
            maskPixels[i] = Math.min(255, blurredPixels[i + 3] * 2.2);
            maskPixels[i + 1] = 0;
            maskPixels[i + 2] = 0;
        }
        if (!decal.tex) decal.tex = newTexture(gl, null);
        gl.bindTexture(gl.TEXTURE_2D, decal.tex);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, maskImage);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        decal.pad = pad;
        decal.w = width;
        decal.h = height;
    }

    function drawDecals(pixelRatio, scissor) {
        const fontsReady = !document.fonts || document.fonts.status === "loaded";
        let any = false;

        document.documentElement.classList.toggle("lit-gold-subtitle", settings.goldSubtitle);
        document.documentElement.classList.toggle("lit-gold-title", settings.goldTitle);
        for (const decal of decals) {
            if (!settings[decal.set] || !fontsReady) continue;
            const key = `${decal.el.offsetWidth}x${decal.el.offsetHeight}@${pixelRatio}`;

            if (decal.key !== key) {
                decal.key = key;
                buildDecal(decal, pixelRatio);
            }
            if (!decal.tex) continue;
            if (!any) {
                any = true;
                setMaterial("border");
                gl.uniform1i(uniforms.uMode, 2);
                if (scissor) {
                    gl.enable(gl.SCISSOR_TEST);
                    gl.scissor(...scissor);
                }
            }

            // laid-out size scaled to where it is now (the buttons shrink a little on hover)
            const elementBox = decal.el.getBoundingClientRect();
            const scaleX = elementBox.width / decal.w;
            const scaleY = elementBox.height / decal.h;
            const padX = decal.pad * scaleX;
            const padY = decal.pad * scaleY;

            const rect = [
                elementBox.left - padX,
                elementBox.top - padY,
                elementBox.width + 2 * padX,
                elementBox.height + 2 * padY,
            ];

            gl.bindTexture(gl.TEXTURE_2D, decal.tex);
            gl.uniform1f(uniforms.uDecal, 1 + (decal.glow || 0));
            gl.uniform4fv(uniforms.uRect, rect.map(size => size * pixelRatio));
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
        if (any) {
            gl.uniform1f(uniforms.uDecal, 0);
            gl.disable(gl.SCISSOR_TEST);
        }
    }

    // The avatar as a Christmas bauble; replaces the hat.
    function drawOrnament(pixelRatio, scissor) {
        const style = settings.ornament === "portrait" && !texAvatar ? 0   // the hat until it loads
            : ORNAMENTS.indexOf(settings.ornament);

        document.documentElement.classList.toggle("lit-ornament", style > 0);
        if (style <= 0 || !ring) return false;
        const frameBox = ring.getBoundingClientRect();
        const centreX = (frameBox.left + frameBox.width / 2) * pixelRatio;
        const centreY = (frameBox.top + frameBox.height / 2) * pixelRatio;

        // the avatar's circle (as js/seasons.js)
        const radius = frameBox.width * 0.7435 / 2 * pixelRatio;

        // The portrait moves with the easter egg shake; the ball stays put.
        const shake = window.avatarShake || { x: 0, y: 0 };

        gl.uniform2f(uniforms.uOrnShake, shake.x * pixelRatio / radius, shake.y * pixelRatio / radius);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texAvatar);
        gl.uniform1i(uniforms.uTex, 0);
        gl.uniform1i(uniforms.uMode, 4);
        gl.uniform1i(uniforms.uOrnStyle, style);
        gl.uniform3fv(uniforms.uOrnCol, ORNAMENT_COLORS[settings.ornamentColor] || ORNAMENT_COLORS.red);
        gl.uniform4f(uniforms.uImg, centreX, centreY, radius, 0);
        gl.uniform1f(uniforms.uOrnAlpha, settings.ornamentOpacity);
        gl.uniform1f(uniforms.uOrnBlend, settings.ornamentBlend);
        gl.uniform2f(uniforms.uOrnFade, settings.ornamentFadeStart, settings.ornamentFadeEnd);
        gl.uniform2f(uniforms.uOrnFadeAt, settings.ornamentFadeX, settings.ornamentFadeY);
        gl.uniform1i(uniforms.uOrnFollow, settings.ornamentFadeFollow ? 1 : 0);
        gl.uniform1f(uniforms.uOrnHang, settings.ornamentHang * Math.PI / 180);

        // room for the hanger
        gl.uniform4f(uniforms.uRect, centreX - radius * 1.4, centreY - radius * 1.4, radius * 2.8, radius * 2.45);
        if (scissor) {
            gl.enable(gl.SCISSOR_TEST);
            gl.scissor(...scissor);
        }
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.disable(gl.SCISSOR_TEST);
        return true;
    }

    // Draw the lit hat in place of its image.
    function drawHat(pixelRatio, scissor) {
        const image = document.querySelector(".santa-hat");
        const isOn = !!(image && texHat && image.style.display !== "none");

        document.documentElement.classList.toggle("lit-hat", isOn);
        if (!isOn) return;
        const imageBox = image.getBoundingClientRect();
        const hatBox = [imageBox.left, imageBox.top, imageBox.width, imageBox.height].map(size => size * pixelRatio);

        const layer = (color, shading, rect, bend) => {
            gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_2D, shading);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, color);
            gl.uniform4fv(uniforms.uRect, rect);
            gl.uniform4fv(uniforms.uBend, bend);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        };

        gl.uniform1i(uniforms.uTex, 0);
        gl.uniform1i(uniforms.uTex2, 1);
        gl.uniform1i(uniforms.uMode, 3);
        gl.uniform4fv(uniforms.uImg, hatBox);
        gl.uniform1f(uniforms.uHatLight, settings.hatLight);
        if (scissor) {
            gl.enable(gl.SCISSOR_TEST);
            gl.scissor(...scissor);
        }

        layer(texHat, texHatShading, hatBox, [0, 0, 0, 0]);
        if (texTail) {
            // drawn on a bigger quad, so the swinging tail isn't cut off at the image's edges
            const margin = hatBox[2] * 0.3;
            const [hatX, hatY, hatWidth, hatHeight] = hatBox;
            const tailBox = [hatX - margin, hatY - margin, hatWidth + 2 * margin, hatHeight + 2 * margin];
            const tailAngle = (HAT_TAIL.rest + tailSwing()) * Math.PI / 180;
            const bend = [HAT_TAIL.x * hatWidth, HAT_TAIL.y * hatHeight, tailAngle, HAT_TAIL.reach * hatWidth];

            layer(texTail, texTailShading, tailBox, bend);
        }
        gl.disable(gl.SCISSOR_TEST);
    }

    // Tail swing, timed to the 4 s background loop.
    function tailSwing() {
        const loopSeconds = video && video.duration > 0 && isFinite(video.duration) ? video.duration : 4.033;
        const now = video && !video.paused && video.readyState >= 2 ? video.currentTime : performance.now() / 1000;
        const loopPosition = (now % loopSeconds) / loopSeconds;
        const swingDegrees = 9;
        const isBetween = (start, end) => loopPosition >= start && loopPosition < end;

        const arc = (start, end, height) =>
            isBetween(start, end) ? height * Math.sin(Math.PI * (loopPosition - start) / (end - start)) : 0;
        return arc(0, 0.55, swingDegrees) + arc(0.55, 0.75, swingDegrees * 0.3) + arc(0.75, 0.87, swingDegrees * 0.08);
    }

    // Phone tilt shifts the banner a little.
    function parallax() {
        if (!banner) return;
        const isOn = settings.parallax && settings.motion && motion.active;
        const shift = `${(-motion.x * 9).toFixed(2)}px, ${(-motion.y * 5).toFixed(2)}px`;
        const transform = isOn ? `translate(${shift}) scale(1.09)` : "";

        if (banner.style.transform !== transform) banner.style.transform = transform;
    }

    // --- Control panel ---
    function panel() {
        if (window.seasons) {
            settings.leaves = window.seasons.state.leaves;
            settings.snow = window.seasons.state.snow;
            settings.hat = window.seasons.state.hat;
        }

        const panelElement = document.createElement("div");
        const LABELS = { blackslate: "Black slate", red: "Red paint" };
        const prettyLabel = option => LABELS[option] || option[0].toUpperCase() + option.slice(1);

        const optionTag = (option, isSelected) =>
            `<option value="${option}"${isSelected ? " selected" : ""}>${prettyLabel(option)}</option>`;

        const select = (label, value, options, setting) => {
            const id = "lit-" + label.replace(/\W+/g, "-").toLowerCase();
            return `<label for="${id}">${label}</label><select id="${id}" data-set="${setting}">` +
                options.map(option => optionTag(option, option === value)).join("") + "</select>";
        };

        const toggle = (label, set) =>
            `<label class="lit-toggle"><input id="lit-${set}" type="checkbox" data-set="${set}"` +
            `${settings[set] ? " checked" : ""}> ${label}</label>`;

        // label | number box | slider; the box and the slider stay in step
        const range = (label, setting, min, max, step) => {
            const id = "lit-" + setting;
            const attrs = `min="${min}" max="${max}" step="${step}" value="${settings[setting]}" data-set="${setting}"`;
            return `<label for="${id}">${label}</label><input type="number" ${attrs} aria-label="${label}">` +
                `<input id="${id}" type="range" ${attrs}>`;
        };

        const section = (key, title, body) =>
            `<details class="lit-sec" data-sec="${key}"${open[key] ? " open" : ""}><summary>${title}</summary>` +
            `<div class="lit-grid">${body}</div></details>`;

        const staticUrl = window.route ? window.route.staticUrl : "static/";
        const toggles = (...items) => `<div class="lit-toggles">${items.join("")}</div>`;

        // sections, each folding away; which are open is remembered (this browser only)
        let open = { lighting: true };

        panelElement.className = "lit-panel";
        try { open = JSON.parse(localStorage.getItem("lit-panel-open")) || open; } catch (error) { }
        panelElement.innerHTML =
            `<div class="lit-head"><strong>Live lighting</strong>` +
            `<button type="button" class="lit-close" data-close aria-label="Close the panel">×</button></div>` +
            section("lighting", "Environment / lighting",
                select("Light", settings.light, ["video", "pointer", "orbit"], "light") +
                select("Scene", settings.scene, ["auto", "day", "sunset", "night", "custom"], "scene") +
                range("Hour", "hour", 0, 24, 0.25) +
                `<small data-clock></small>` +
                select("Light from", settings.from, ["viewer", "scene"], "from") +
                range("Distance", "distance", 200, 3000, 50) +
                range("Spread", "spread", 0, 1, 0.05) +
                range("Height", "height", 60, 900, 10) +
                range("Strength", "strength", 0.2, 2.5, 0.05) +
                range("Key light", "key", 0, 3, 0.05) +
                range("Fill", "fill", 0, 2.5, 0.05) +
                toggles(toggle("Cursor light", "cursor"), toggle("Guides", "guides")) +
                `<small>Shift+click: aim · Alt+click: pin light</small>` +
                `<div class="lit-buttons"><button type="button" data-reset>Reset aim</button>` +
                `<button type="button" data-replay>Replay intro</button></div>`) +
            section("materials", "Materials / gold",
                range("Depth", "bump", 0, 6, 0.1) +
                range("Sparkle", "sparkle", 0, 10, 0.05) +
                select("Ring runes", settings.ring.metal, MATERIALS, "ring.metal") +
                select("Ring stone", settings.ring.stone, MATERIALS, "ring.stone") +
                select("Border runes", settings.border.metal, MATERIALS, "border.metal") +
                select("Border stone", settings.border.stone, MATERIALS, "border.stone") +
                toggles(toggle("Extreme sparkle", "extreme"), toggle("Gold edges", "goldEdges"),
                    toggle("Gold buttons", "goldButtons"), toggle("Gold title", "goldTitle"),
                    toggle("Gold subtitle", "goldSubtitle"), toggle("Profile: gold edge only", "ringEdge"))) +
            section("seasonal", "Seasonal",
                (window.seasons
                    ? toggles(toggle("Leaves", "leaves"), toggle("Snow", "snow"), toggle("Santa hat", "hat"))
                    : "") +
                range("Hat light", "hatLight", 0, 2.5, 0.05) +
                select("Ornament", settings.ornament, ORNAMENTS, "ornament") +
                // the per-style tuning tool: only when running locally (the values go into the code)
                (LOCAL ? `<div class="lit-buttons lit-orn-tools">` +
                    `<button type="button" data-orn="-1">◀ Prev style</button>` +
                    `<button type="button" data-orn="1">Next style ▶</button>` +
                    `<button type="button" data-orn-copy>Copy defaults</button>` +
                    `<button type="button" data-orn-reset>Reset style</button>` +
                    `<small data-orn-note>Changes below are saved for the style shown.</small></div>` : "") +
                select("Ornament colour", settings.ornamentColor, Object.keys(ORNAMENT_COLORS), "ornamentColor") +
                range("Ornament opacity", "ornamentOpacity", 0, 1.2, 0.02) +
                range("Hanger tilt°", "ornamentHang", -90, 90, 1) +
                `<small>Fade: portrait, the ball's colour over the picture; ` +
                `others, the ball over the real picture</small>` +
                range("Blend", "ornamentBlend", 0, 1, 0.02) +
                range("Fade centre x", "ornamentFadeX", -1, 1, 0.01) +
                range("Fade centre y", "ornamentFadeY", -1, 1, 0.01) +
                range("Fade from", "ornamentFadeStart", 0, 2, 0.01) +
                range("Solid at", "ornamentFadeEnd", 0, 2, 0.01) +
                toggles(toggle("Fade follows highlight", "ornamentFadeFollow")) +
                `<small>Ctrl+click the ball: fade centre</small>`) +
            section("motion", "Phone / motion",
                range("Ball radius", "ballRadius", 40, 1500, 10) +
                range("Tilt range°", "ballRange", 5, 60, 1) +
                toggles(toggle("Phone tilt", "motion"), toggle("Show ball", "showBall"),
                    toggle("Banner parallax", "parallax"), toggle("WASD tilt", "tilt")) +
                `<small>WASD: tilt (if on) · R: untilt</small>`) +
            section("camera", "Camera (experimental)",
                toggles(toggle("Camera", "camera")) +
                range("Camera blur", "cameraBlur", 0, 40, 1) +
                select("Camera facing", settings.cameraFacing, ["back", "front"], "cameraFacing")) +
            `<small>L or 6 quick taps: show/hide</small>` +
            `<div class="lit-buttons"><a href="${staticUrl}">Static version</a></div>`;
        panelElement.addEventListener("toggle", event => {
            const sectionName = event.target.dataset && event.target.dataset.sec;

            if (!sectionName) return;
            open[sectionName] = event.target.open;
            try { localStorage.setItem("lit-panel-open", JSON.stringify(open)); } catch (error) { }
        }, true);
        panelElement.addEventListener("input", event => {
            const key = event.target.dataset.set;

            if (!key) return;
            let value;

            if (event.target.type === "range" || event.target.type === "number") {
                value = parseFloat(event.target.value);
                if (isNaN(value)) return;                      // half-typed number
                value = Math.min(parseFloat(event.target.max), Math.max(parseFloat(event.target.min), value));
                for (const other of panelElement.querySelectorAll(`[data-set="${key}"]`)) {
                    if (other !== event.target) other.value = value;
                }
            } else {
                value = event.target.type === "checkbox" ? event.target.checked : event.target.value;
            }

            const [group, field] = key.split(".");

            if (field) settings[group][field] = value; else settings[group] = value;
            if (key === "camera") setCamera(value);
            if (key === "ornament") {
                applyOrnament(value);
                syncInputs();
            }
            else tuneOrnament(key, value);
            if (["leaves", "snow", "hat"].includes(key) && window.seasons) window.seasons.set({ [key]: value });
            if (key === "cameraBlur" && cameraState.stream) styleCamera();
            if (key === "cameraFacing" && settings.camera) {
                setCamera(false);
                setCamera(true);
            }
        });
        syncPanel = () => panelElement
            .querySelectorAll("input[type=checkbox][data-set]")
            .forEach(element => { element.checked = !!settings[element.dataset.set]; });

        // every control from settings (after a style's settings are applied)
        function syncInputs() {
            for (const element of panelElement.querySelectorAll("[data-set]")) {
                const [group, field] = element.dataset.set.split(".");
                const value = field ? settings[group][field] : settings[group];

                if (element.type === "checkbox") element.checked = !!value;
                else if (value !== undefined) element.value = value;
            }
        }

        const ornNote = panelElement.querySelector("[data-orn-note]");
        const note = text => { if (ornNote) ornNote.textContent = text; };

        panelElement.addEventListener("click", event => {
            const step = event.target.closest("[data-orn]");
            if (step) {
                const styles = ORNAMENTS.slice(1);
                const styleIndex = styles.indexOf(settings.ornament);

                settings.ornament = styles[(styleIndex + +step.dataset.orn + styles.length) % styles.length];
                if (window.seasons && !window.seasons.state.hat) {
                    settings.hat = true;
                    window.seasons.set({ hat: true });
                }
                applyOrnament(settings.ornament);
                syncInputs();
                note(`Tuning: ${settings.ornament}`);
            } else if (event.target.closest("[data-orn-copy]")) {
                const changedSettings = styleName => Object.fromEntries(ORNAMENT_KEYS
                    .map(key => [key, ornamentSettings(styleName)[key]])
                    .filter(([key, value]) => value !== ornamentBase[key]));

                const all = Object.fromEntries(
                    ORNAMENTS.slice(1).map(styleName => [styleName, changedSettings(styleName)]));

                const text = "const ORNAMENT_DEFAULTS = " + JSON.stringify(all, null, 2) + ";";

                console.log(text);
                (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject())
                    .then(() => note("Copied (also in the console)."),
                        () => note("Couldn't copy: it's in the console."));
            } else if (event.target.closest("[data-orn-reset]")) {
                delete ornamentTuned[settings.ornament];
                try { localStorage.setItem("lit-ornament-tuned", JSON.stringify(ornamentTuned)); } catch (error) { }
                applyOrnament(settings.ornament);
                syncInputs();
                note(`${settings.ornament}: back to the defaults in the code.`);
            }
        });
        panelElement.querySelector("[data-close]").addEventListener("click", () => { panelElement.hidden = true; });
        panelElement.querySelector("[data-replay]").addEventListener("click", () => {
            introStart = null;
            introFrom = null;
        });
        panelElement.querySelector("[data-reset]").addEventListener("click", () => {
            aim.x = aim.y = pinned.x = pinned.y = null;
        });

        const style = document.createElement("style");

        style.textContent = `
      .lit-panel[hidden] { display: none }
      .lit-panel { position: fixed; left: 10px; bottom: 10px; z-index: 20; box-sizing: border-box;
        width: 290px; max-width: calc(100vw - 20px); max-height: calc(100vh - 20px);
        max-height: calc(100dvh - 20px); overflow-y: auto; overscroll-behavior: contain;
        display: grid; grid-template-columns: 74px 52px 1fr; gap: 3px 6px; align-items: center;
        padding: 8px 10px; font: 11px/1.3 system-ui, sans-serif; color: #e6e6ea;
        background: rgba(20, 21, 27, .88); border-radius: 8px }
      .lit-panel small, .lit-head, .lit-toggles, .lit-buttons, .lit-sec { grid-column: 1 / -1 }
      .lit-sec { border-top: 1px solid rgba(255, 255, 255, .12); padding: 2px 0 }
      .lit-sec > summary { cursor: pointer; padding: 4px 0; font-weight: 600; color: #cfd2e0;
        list-style-position: inside; user-select: none }
      .lit-sec > summary:hover { color: #fff }
      .lit-grid { display: grid; grid-template-columns: 74px 52px 1fr; gap: 3px 6px; align-items: center;
        padding: 2px 0 6px }
      .lit-head { display: flex; align-items: center; justify-content: space-between }
      .lit-panel .lit-close { font-size: 20px; line-height: 1; width: 32px; height: 32px; margin: -6px -6px -6px 0;
        border: 0; border-radius: 6px; background: none; color: #e6e6ea; cursor: pointer }
      .lit-panel .lit-close:hover, .lit-panel .lit-close:focus-visible { background: rgba(255, 255, 255, .12) }
      .lit-panel small { color: #9a9cab; overflow-wrap: anywhere }
      .lit-panel [data-clock] { white-space: pre-line }
      .lit-panel select { grid-column: 2 / -1 }
      .lit-panel select, .lit-panel input, .lit-panel button { font: inherit; min-width: 0; margin: 0 }
      .lit-panel input[type=number] { width: 100%; box-sizing: border-box; padding: 1px 3px }
      .lit-panel input[type=range] { width: 100% }
      .lit-toggles, .lit-buttons { display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: center }
      .lit-toggle { display: inline-flex; gap: 4px; align-items: center }
      .lit-orn-tools { gap: 6px; margin: 4px 0 6px; padding: 8px; border-radius: 6px;
        background: rgba(255, 255, 255, .05) }
      .lit-orn-tools button { padding: 4px 8px }
      .lit-orn-tools small { flex-basis: 100% }
      .lit-buttons a { color: #9ab4ff; margin-left: auto }
      html.lit { touch-action: manipulation }   /* quick taps don't double-tap zoom; pinch still works */
      html.lit .avatar-ring { visibility: hidden }
      html.lit-ornament .santa-hat { visibility: hidden }
      html.lit.lit-hat .santa-hat { visibility: hidden }   /* drawn lit */
      html.lit .avatar-frame::after, html.lit .--instance-image01>.--frame::after { display: none }   /* drawn lit */
      html.lit.lit-gold-subtitle .--instance-text03 { color: transparent }
      html.lit.lit-gold-title .--instance-text01,
      html.lit.lit-gold-title .--instance-text01 * { color: transparent !important }
      html.lit:not(.lit-gold-title) .--instance-text01>canvas { display: none }
      html.lit .--site-main .--container-component.--instance-container02 { border-image: none !important }`;
        document.head.append(style);

        // Hidden unless the URL has the "panel" flag (/lit/#panel, ?lit&panel); L shows/hides it.
        panelElement.hidden = !(window.route ? window.route.flags.has("panel") : /[?&#]panel/.test(location.href));
        addEventListener("keydown", event => {
            if (event.key.toLowerCase() !== "l" || event.ctrlKey || event.metaKey || event.altKey) return;
            if (/^(input|select|textarea)$/i.test(event.target.tagName) || event.target.isContentEditable) return;
            panelElement.hidden = !panelElement.hidden;
        });

        // Phones have no L key: 6 quick taps on the page (not on a link or a control) show/hide it.
        const taps = [];

        addEventListener("pointerdown", event => {
            if (event.target.closest("a, button, input, select, label, .lit-panel, .avatar-frame")) return;
            const now = performance.now();

            taps.push(now);
            while (taps.length && now - taps[0] > 2500) taps.shift();

            // toggled a moment later, so this tap's click doesn't land on the panel as it appears
            if (taps.length >= 6) {
                taps.length = 0;
                streakEnd = now + 1200;

                // Clear text selected by quick taps.
                const unselect = () => getSelection().removeAllRanges();

                unselect();
                setTimeout(() => {
                    panelElement.hidden = !panelElement.hidden;
                    unselect();
                }, 400);
                setTimeout(unselect, 900);
            }
        }, { passive: true });

        // no selecting text in the middle of a tap streak (3+ quick taps) or just after it
        let streakEnd = 0;

        addEventListener("selectstart", event => {
            if (taps.length >= 3 || performance.now() < streakEnd) event.preventDefault();
        });
        document.body.append(panelElement, ballDot);
        clock = panelElement.querySelector("[data-clock]");
    }

    const skyMask = video && loadImage(SKY_MASK);        // fetched at once, with the frame's textures

    // The background's program is small, so it goes first; the card's takes most of a second.
    // Started together, both would be ready only when the slow one is.
    const backgroundProgram = video && backgroundGl ? buildProgram(backgroundGl, QUAD_VERT, SCENE_FRAG) : null;
    const buildFrame = () => buildProgram(gl, QUAD_VERT, FRAME_FRAG);
    const frameProgram = Promise.resolve(backgroundProgram).then(buildFrame, buildFrame);

    if (backgroundProgram) {
        Promise.all([skyMask, backgroundProgram])
            .then(([maskImage, builtUniforms]) => {
                initNight(maskImage, builtUniforms);
                requestAnimationFrame(backgroundFrame);
            })
            .catch(error => {
                bgBroken = true;
                console.warn("lit.js: no sky mask or night shader, no night mode", error);
            });
    }

    Promise.all([loadImage(BORDER.src), loadImage(RING.src), frameProgram]).then(([borderImage, ringImage, built]) => {
        uniforms = built;
        texBorder = newTexture(gl, borderImage);   // no mipmaps: its 9-slice repeats would show seams
        texRing = newTexture(gl, ringImage, gl.LINEAR, true);

        // the hat: not needed to start; drawn once both have loaded
        const hatImages = [HAT.color, HAT.shading, HAT.tailColor, HAT.tailShading];

        Promise.all(hatImages.map(loadImage)).then(([colourImage, shadingImage, tailColourImage, tailShadingImage]) => {
            texHatShading = newTexture(gl, shadingImage, gl.LINEAR, true);
            texTail = newTexture(gl, tailColourImage, gl.LINEAR, true);
            texTailShading = newTexture(gl, tailShadingImage, gl.LINEAR, true);
            texHat = newTexture(gl, colourImage, gl.LINEAR, true);
        }).catch(() => { });

        const avatar = document.querySelector(".avatar-frame .avatar");     // for the portrait bauble

        if (avatar) {
            loadImage(avatar.currentSrc || avatar.src)
                .then(avatarImage => { texAvatar = newTexture(gl, avatarImage, gl.LINEAR, true); })
                .catch(() => { });
        }
        document.body.append(canvas, guides);
        panel();
        if (window.route && window.route.flags.has("camera")) {
            settings.camera = true;
            syncPanel();
            setCamera(true);
        }   // #camera
        document.documentElement.classList.add("lit");   // hide the static ring and border

        // the card and the canvas are shown together by frame() once everything has loaded
        requestAnimationFrame(frame);
    }).catch(event => {
        console.warn("lit.js: textures or shader failed, keeping the static version", event);
        giveUp();
    });
})();
