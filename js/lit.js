// Live-lit avatar ring and rune border. js/router.js loads it for the site itself (/links/)
// and the older /lit/ route; /static/ is the plain page.
//
// A WebGL2 canvas over the page draws the ring and the card's rune border from packed
// masks (images/lit/*.png: R runes, G carved lines, A shape; see scripts/make_lit_maps.py)
// and lights them per pixel: height from the masks plus stone grain, normals from the
// height, diffuse + specular from a list of lights (point lights or spotlights). The static
// images stay underneath as the fallback and are only hidden once this has started.
//
// Lights ("video" mode), by default placed in front of the screen as if lighting the card
// from the viewer's side, tilted towards where they are in the scene ("Light from").
// Key lights are the two brightest, well-separated spots of the
// background video, as spotlights aimed at one point (the card's centre, or Shift+click);
// a 4 x 3 grid of softer fill lights comes from the rest of the frame. Alt+click pins a
// key light's source. "Guides" draws their lines. Night mode keys the sky out of the
// video (images/lit/sky-mask.png; the camera doesn't move), replaces it with a night sky
// and a moon, darkens the scene, and makes the moon the key light.
(() => {
  "use strict";
  const MAX_LIGHTS = 20;
  const BORDER = { src: "images/lit/border.png", size: 944, slice: 104, tile: 736 };
  const RING = { src: "images/lit/ring.png" };
  const HAT = { color: "images/hat/santa-hat-color.png", shading: "images/hat/santa-hat-shading.png",
                tailColor: "images/hat/santa-hat-tail-color.png", tailShading: "images/hat/santa-hat-tail-shading.png" };
  // The tail (scripts/make_santa_hat.py prints these): its pivot (share of the image's width,
  // height), how far from it the bend is full (share of width), and the turn at which the
  // pompom rests just touching the avatar's circle (degrees).
  const HAT_TAIL = { x: 0.1818, y: 0.6135, reach: 0.1459, rest: 3.27 };
  const SKY_MASK = "images/lit/sky-mask.png";

  // Colours in sRGB 0..1
  const STONES = {
    slate: [[0.35, 0.37, 0.40], [0.60, 0.62, 0.66]],
    blackslate: [[0.05, 0.055, 0.065], [0.16, 0.17, 0.19]],
  };
  const METALS = {
    gold: [1.0, 0.80, 0.45],
    silver: [0.92, 0.92, 0.94],
    red: [0.62, 0.10, 0.08],
  };
  // Every stone and metal can be either part: the stone (the band) or the runes (and the
  // gold edges and decals, which follow the border's runes). Gold stone is a metal band;
  // slate runes are carved stone.
  // white: flat (almost no speckle), with a faint sheen
  const WHITE = { metal: 0.12, dark: [0.86, 0.86, 0.84], light: [0.92, 0.92, 0.90], spec: [1, 1, 1], rough: 0.45 };
  const MATERIALS = Object.keys(STONES).concat(["white"], Object.keys(METALS));
  function material(name) {
    if (name === "white") return WHITE;
    if (STONES[name]) return { metal: 0, dark: STONES[name][0], light: STONES[name][1], spec: [0.04, 0.04, 0.04], rough: 0.8 };
    const c = METALS[name] || METALS.gold;
    return { metal: 1, dark: c.map(v => v * 0.3), light: c.map(v => v * 0.6), spec: c, rough: name === "red" ? 0.65 : 0.38 };
  }
  const settings = {
    ring: { stone: "white", metal: "gold" },
    border: { stone: "blackslate", metal: "gold" },
    light: "video",            // video | pointer | orbit
    scene: "auto",             // auto (viewer's local time) | day | sunset | night | custom
    hour: 12,                  // custom: hour of the day, 0..24
    guides: false,
    showBall: false,           // debug: show where the phone-tilt ball is and what it lights
    ballRadius: 300,           // phone tilt: radius of the ball's pool of light, CSS px
    ornament: "off",           // the avatar as a Christmas bauble: off | glass | peppermint |
                               //   dots | bumpy | portrait (the picture painted on it)
                               //   (#ornament, or #glass, #peppermint, ...)
    ornamentColor: "red",      // red | gold | blue | purple | green
    ornamentBlend: 0.68,       // portrait: the ball's colour over the picture (overlay, 0..1);
                               //   others: how much the ball covers the picture at the fade point
    ornamentFadeFollow: false, // portrait: the fade follows the strongest light's highlight
                               //   (moves with the cursor light); off: the fixed point below
    ornamentFadeX: 0.18,       // portrait: the point the fade spreads out from (shares of the
    ornamentFadeY: 0.19,       //   ball's radius from its centre; y down). Ctrl+click
                               //   the ball sets it
    ornamentFadeStart: 0.75,   // portrait: where the ball's colour starts to fade in (share
    ornamentFadeEnd: 1.13,     //   of its radius) and where it is solid
    ornamentOpacity: 1.0,      // the ball's opacity (x its own: glass is clear in the middle)
    ornamentHang: 45,          // the cap and loop, tilted this far to the left (degrees)
    hatLight: 1.55,            // Santa hat: a fixed light above it, so it never sits dark
    ballRange: 25,             // phone tilt: degrees of tilt that take the ball to an edge
    goldButtons: true,         // a gold edge line around each link button
    ringEdge: true,            // the profile: no stone ring, a gold line along the header's
                               //   foot that circles the avatar (off: the lit stone ring)
    goldTitle: true,           // a gold line traced around the rune heading
    goldSubtitle: true,        // the subtitle in lit gold instead of yellow
    parallax: true,            // phone tilt shifts the banner a little inside its frame
    camera: false,             // experimental: a camera is the background and lights the card
    cameraFacing: "back",      // camera: back (facing away from the viewer) | front (selfie)
    cameraBlur: 14,            // camera: gaussian blur over it, CSS px
    from: "scene",             // viewer: lights sit in front of the screen, tilted towards
                               //   their spot in the scene; scene: right over the spot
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
  if (window.route && window.route.flags.has("goldedges")) settings.goldEdges = true;   // #goldedges
  if (window.route && window.route.flags.has("stonering")) settings.ringEdge = false;   // #stonering
  const ORNAMENTS = ["off", "glass", "peppermint", "dots", "bumpy", "portrait"];
  const ORNAMENT_COLORS = { red: [0.75, 0.05, 0.03], gold: [0.95, 0.62, 0.12], blue: [0.08, 0.22, 0.85],
                            purple: [0.45, 0.1, 0.8], green: [0.1, 0.6, 0.12] };
  // Each style's own settings (over the ornament* defaults in settings above). The panel's
  // Seasonal section can tune them per style ("Next style", then the sliders) and copy the
  // result back here; tuned values are kept in this browser until then (lit-ornament-tuned).
  const ORNAMENT_KEYS = ["ornamentOpacity", "ornamentHang", "ornamentBlend", "ornamentFadeFollow",
                         "ornamentFadeX", "ornamentFadeY", "ornamentFadeStart", "ornamentFadeEnd"];
  const ORNAMENT_DEFAULTS = {
    glass: { ornamentBlend: 1 },          // blend 1: solid, the fade does nothing
    peppermint: { ornamentBlend: 0.3, ornamentFadeX: 0.27, ornamentFadeY: 0.25,
                  ornamentFadeStart: 1.13, ornamentFadeEnd: 1.29 },
    dots: { ornamentOpacity: 0.72, ornamentBlend: 0.82, ornamentFadeX: 0.79, ornamentFadeY: 0.41,
            ornamentFadeStart: 1.71, ornamentFadeEnd: 1.39 },
    bumpy: { ornamentBlend: 0.76, ornamentFadeX: 0.32, ornamentFadeY: 0.16,
             ornamentFadeStart: 0.91, ornamentFadeEnd: 1.32 },
    portrait: {},
  };
  const ornamentBase = Object.fromEntries(ORNAMENT_KEYS.map(k => [k, settings[k]]));
  let ornamentTuned = {};
  try { ornamentTuned = JSON.parse(localStorage.getItem("lit-ornament-tuned")) || {}; } catch (e) {}
  const ornamentSettings = style =>
    Object.assign({}, ornamentBase, ORNAMENT_DEFAULTS[style], ornamentTuned[style]);
  function applyOrnament(style) {
    if (style && style !== "off") Object.assign(settings, ornamentSettings(style));
  }
  function tuneOrnament(key, value) {
    const style = settings.ornament;
    if (style === "off" || !ORNAMENT_KEYS.includes(key)) return;
    (ornamentTuned[style] = ornamentTuned[style] || {})[key] = value;
    try { localStorage.setItem("lit-ornament-tuned", JSON.stringify(ornamentTuned)); } catch (e) {}
  }
  if (window.route) {
    const f = window.route.flags;
    if (f.has("ornament")) settings.ornament = "peppermint";
    for (const o of ORNAMENTS) if (o !== "off" && f.has(o)) settings.ornament = o;
    for (const c in ORNAMENT_COLORS) if (f.has(c)) settings.ornamentColor = c;
    // while the Santa hat is on (December) and nothing is asked for, each load is the hat
    // or a bauble of a random style and colour, half and half
    // never the same look twice running: the last one is remembered in this browser
    const asked = f.has("hat") || f.has("nohat") || settings.ornament !== "off"
                  || [...f].some(w => w in ORNAMENT_COLORS);
    if (!asked && window.seasons && window.seasons.state.hat) {
      let last = null;
      try { last = localStorage.getItem("lit-last-look"); } catch (e) {}
      const pick = a => a[Math.floor(Math.random() * a.length)];
      const baubles = ORNAMENTS.slice(1).flatMap(o => Object.keys(ORNAMENT_COLORS).map(c => o + ":" + c))
                                .filter(l => l !== last);
      const look = last !== "hat" && Math.random() < 0.5 ? "hat" : pick(baubles);
      if (look !== "hat") [settings.ornament, settings.ornamentColor] = look.split(":");
      try { localStorage.setItem("lit-last-look", look); } catch (e) {}
    }
  }
  applyOrnament(settings.ornament);
  const aim = { x: null, y: null };          // null = the card's centre
  const pinned = { x: null, y: null };       // null = brightest spot of the video

  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const video = document.querySelector(".bg-video");
  const card = document.querySelector(".--site-main .--container-component.--instance-container02");
  const ring = document.querySelector(".avatar-frame");

  // Experimental (panel: "Camera", or the #camera flag): a camera (the back one by
  // default, panel "Facing") replaces the
  // background video, so the lights come from the room the viewer is in. The camera stream
  // goes into the background <video> itself, so everything that reads the background
  // (where it is, the light sampling) works unchanged. The front camera is mirrored like a
  // selfie view; the
  // golden hour / night look is off (it is made for the video's sky). Needs https or
  // localhost, and the browser asks for permission.
  const cam = { stream: null, status: "" };
  async function setCamera(on) {
    if (!video) return;
    if (!on) {
      if (cam.stream) cam.stream.getTracks().forEach(t => t.stop());
      cam.stream = null; cam.status = "";
      video.srcObject = null;
      video.style.transform = video.style.filter = "";
      video.play().catch(() => {});
      return;
    }
    if (cam.stream) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      cam.status = "camera: not available here (needs https or localhost)"; settings.camera = false; syncPanel(); return;
    }
    cam.status = "camera: asking…";
    try {
      // the chosen camera: required where the browser honours "exact", else preferred
      const mode = settings.cameraFacing === "front" ? "user" : "environment";
      const want = facing => ({ video: { facingMode: facing, width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
      const stream = await navigator.mediaDevices.getUserMedia(want({ exact: mode }))
        .catch(e => e.name === "OverconstrainedError" ? navigator.mediaDevices.getUserMedia(want(mode)) : Promise.reject(e));
      if (!settings.camera) { stream.getTracks().forEach(t => t.stop()); return; }   // turned off while asking
      cam.stream = stream;
      video.srcObject = stream;
      styleCamera();
      await video.play().catch(() => {});
      const facing = (stream.getVideoTracks()[0].getSettings() || {}).facingMode;
      cam.status = `camera: on${facing ? ` (${facing === "user" ? "front" : facing === "environment" ? "back" : facing})` : ""}`;
    } catch (e) {
      cam.status = `camera: ${e.name === "NotAllowedError" ? "permission refused" : e.name || "failed"}`;
      settings.camera = false; syncPanel();
    }
  }
  // Blurred, scaled up a little so the blur's soft edges stay off screen; the front camera
  // mirrored like a selfie view.
  const camMirrored = () => settings.cameraFacing === "front";
  function styleCamera() {
    const blur = settings.cameraBlur;
    video.style.filter = blur > 0 ? `blur(${blur}px)` : "";
    const grow = 1 + Math.min(0.25, blur * 3 / Math.max(1, Math.min(video.offsetWidth, video.offsetHeight)));
    video.style.transform = `scale(${(camMirrored() ? -grow : grow).toFixed(3)}, ${grow.toFixed(3)})`;
  }
  let syncPanel = () => {};          // set by panel(): ticks the toggles to match settings

  // =====================================================================================
  // Shared WebGL helpers
  // =====================================================================================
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

  function program(gl, vert, frag) {
    const make = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, make(gl.VERTEX_SHADER, vert));
    gl.attachShader(p, make(gl.FRAGMENT_SHADER, frag));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    gl.useProgram(p);
    gl.bindVertexArray(gl.createVertexArray());
    return new Proxy({}, { get: (c, k) => c[k] ?? (c[k] = gl.getUniformLocation(p, k)) });
  }

  // mipmap: for masks drawn much smaller than their size (the ring: 1024 px drawn ~250 px
  // across), so shrinking averages them instead of picking scattered texels, which left
  // the thin runes broken up and mushy.
  function newTexture(gl, source, filter = gl.LINEAR, mipmap = false) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    if (source) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    if (mipmap && source) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mipmap && source ? gl.LINEAR_MIPMAP_LINEAR : filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  const loadImage = src => new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });

  // Where the background video is on screen (CSS px). It keeps its aspect and covers the width.
  // Where the picture is drawn: the video element is object-fit: cover, positioned 50% 0%
  // (css/carrd-canvas.css), so the picture can be larger than the element and cropped.
  // Returns {left, top, width, height} relative to the element's own box.
  // The page's own window size (the layout viewport), which pinch zoom doesn't change.
  // innerWidth/innerHeight shrink to the zoomed-in part on Firefox for Android, which
  // stretched the lighting over the page. The page never scrolls (on phones only the card
  // does), so this is also exactly the visible screen.
  const viewW = () => document.documentElement.clientWidth || window.innerWidth;
  const viewH = () => document.documentElement.clientHeight || window.innerHeight;

  function pictureInElement(w, h) {
    const iw = video.videoWidth || poster.naturalWidth || 1920;
    const ih = video.videoHeight || poster.naturalHeight || 1080;
    const scale = Math.max(w / iw, h / ih);
    const pw = iw * scale, ph = ih * scale;
    return { left: (w - pw) * 0.5, top: 0, width: pw, height: ph };
  }
  function videoRect() {             // on screen, CSS px
    const r = video && video.getBoundingClientRect();
    if (!r || !r.width) return { left: 0, top: 0, width: viewW(), height: viewH() };
    const p = pictureInElement(r.width, r.height);
    return { left: r.left + p.left, top: r.top + p.top, width: p.width, height: p.height };
  }
  const uvToScreen = (u, v) => {
    const r = videoRect();
    return [r.left + u * r.width, r.top + v * r.height];
  };

  // =====================================================================================
  // Frame canvas: ring and rune border
  // =====================================================================================
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  // sized to the visible window in px every frame (frame()): on phones 100vh is taller than
  // the visible area, which stretched the canvas and drew everything too low
  canvas.style.cssText = "position:fixed;left:0;top:0;pointer-events:none;z-index:10;" +
    "opacity:0;transition:opacity 90ms ease-out";   // fades in with the card (css/main.css)
  const gl = canvas.getContext("webgl2", { premultipliedAlpha: true, antialias: false });
  const giveUp = () => {                       // static stays
    document.documentElement.classList.remove("lit-pending", "loading");
    if (window.litBackgroundReady) window.litBackgroundReady();
  };
  let revealed = false, pageReady = !window.pageReady;
  if (window.pageReady) window.pageReady.then(() => { pageReady = true; });
  if (!gl) { giveUp(); return; }

  const FRAME_FRAG = `#version 300 es
  precision highp float;
  in vec2 vLocal;
  out vec4 outColor;
  uniform sampler2D uTex;
  uniform sampler2D uTex2;         // uMode 3: R, G: surface direction x, y; B: metallic; A: roughness
  uniform vec4 uImg;               // uMode 3: where the image is (device px; the quad can be bigger)
  uniform float uHatLight;
  uniform int uOrnStyle;           // uMode 4: 1 glass, 2 peppermint, 3 dots, 4 bumpy,
                                   //   5 portrait (uTex, the avatar, painted on its front)
  uniform vec3 uOrnCol;
  uniform vec2 uOrnShake;          // uMode 4, portrait: the picture's shake (ball radii)
  uniform float uOrnAlpha;
  uniform int uOrnFollow;          // uMode 4, portrait: 1 = the fade centres on the highlight
  uniform vec2 uOrnFadeAt;         // uMode 4, portrait: where the fade is centred (ball radii)
  uniform vec2 uOrnFade;           // uMode 4, portrait: the ball's colour fades in from x to y
  uniform float uOrnBlend;         // uMode 4, portrait: how much the ball's colour overlays it         // uMode 4: opacity multiplier
  uniform float uOrnHang;          // uMode 4: the cap and loop's tilt (radians, > 0 = left)         // uMode 3: a fixed light from above the hat (strength)
  uniform vec4 uBend;              // uMode 3, the tail: pivot (x, y, device px from the image's
                                   // corner), turn (radians, > 0 away from the circle), reach
                                   // (px from the pivot at which the turn is full); w 0 = none
  uniform int uMode;              // 0 = border (9-slice), 1 = ring, 2 = decal (whole texture),
                                  // 3 = an object rendered in Blender (the Santa hat),
                                  // 4 = the avatar as a bauble (uImg: centre x, y, radius)
  uniform vec4 uRect;             // device px
  uniform float uBW;              // border width, device px
  uniform float uSlice;           // slice as a fraction of the texture
  uniform float uTileRatio;       // tile length / slice (source)
  uniform float uDpr;
  uniform float uBump;
  uniform vec3 uStoneDark, uStoneLight, uMetal;
  uniform float uMetalRough;
  // the band: stone (diffuse dark..light) or metal (uStoneSpec, uStoneRough); the runes:
  // metal (uMetal, uMetalRough) or stone (diffuse uRuneDark..uRuneLight)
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
  uniform float uDecal;            // > 0: a decal (gold drawn from a page element): all metal,
                                   //   less sparkle; above 1, a faint glow so text stays readable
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
  // Stone grain, measured in border widths (not screen px) so it scales with the runes
  // whatever size the border is drawn at: phones, browser zoom, pinch zoom.
  float grain(vec2 local) {
    float unit = uMode == 1 ? uRect.z * 0.21 : uBW;   // the ring is ~4.8 border widths across
    vec2 p = local / unit * 15.4;                       // = 0.55 per CSS px at the desktop size
    return 0.55 * noise(p) + 0.3 * noise(p * 2.3) + 0.15 * noise(p * 5.1);
  }

  // Height: runes raised, grooves sunk, a little stone grain; with gold edges the edge
  // lines (texture B) are raised like the runes instead.
  float heightOf(vec4 t, float stoneGrain) {
    return t.r - 0.7 * t.g + 1.3 * t.b * uGoldEdges + 0.12 * stoneGrain;
  }

  // The scene's lights on a smooth shiny surface, plus two fixed soft studio lights (above
  // left, right) and a sky/floor reflection, so the bauble always reads glossy.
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
      // portrait: where the fade is centred: where the strongest light's highlight is on the
      // ball (the most reflective, so the picture shows most there), or a set point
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
          // the picture wrapped round the ball's front, all of it showing: even in angle on the
          // ball, so on screen it bulges in the middle and squeezes towards its edge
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
          // the ball's colour over the picture, like an overlay blend layer at uOrnBlend: the
          // tinted picture is then the ball's own shiny metal, so it reflects like the rest
          vec3 ov = mix(2.0 * paintCol * base, 1.0 - 2.0 * (1.0 - paintCol) * (1.0 - base),
                        step(0.5, paintCol));
          float k = uOrnBlend * paint;
          metalCol = mix(metalCol, ov, k);
          metal = mix(metal, 1.0, k);
          diff = mix(diff, base * 0.18, k);
          // towards the rim, more and more the ball's own colour
          // a gradient from uOrnFade.x out to solid at uOrnFade.y (shares of the ball's radius on
          // screen; the picture's own edge is at 0.84)
          float edge = smoothstep(uOrnFade.x, max(uOrnFade.y, uOrnFade.x + 0.01), pe);
          metalCol = mix(metalCol, base, edge);
          metal = mix(metal, 1.0, edge);
          diff = mix(diff, base * 0.18, edge);
        }
        vec3 spec = mix(vec3(0.05), metalCol, metal);
        vec3 c = shine(vec3(sp, 0.0) + n * uImg.z * 0.6, n, diff, spec, mix(40.0, 160.0, metal), refl);
        // glass: tinted, the specular adds on top even where the picture shows
        if (uOrnStyle != 5) {
          // the other styles: see-through round the fade point, showing the picture under
          // it (uOrnBlend: how much the ball covers it there), solid towards the rim
          float edgeAll = smoothstep(uOrnFade.x, max(uOrnFade.y, uOrnFade.x + 0.01), length(p - fadeAt));
          a *= mix(uOrnBlend, 1.0, edgeAll);
        }
        a = clamp(a * uOrnAlpha, 0.0, 1.0);
        c = c * a + refl;
        outc = vec4(c, a) * cov;
      }
      // the cap and loop are drawn upright in a frame turned round the ball's centre (q), so
      // they sit tilted on the ball; their normals are turned back (hang)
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
    // mipmapped masks (ring, decals): lean a little towards the sharper level, so small
    // runes stay crisp instead of averaged soft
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
    // An object rendered in Blender (the Santa hat): its colour (uTex, slightly
    // desaturated), and from uTex2 the direction its surface faces, its metal (the gold
    // lettering) and roughness, lit by the same lights as the frame.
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
    // Fill light, plus a stand-in for the sky the metal reflects (Blender used an HDRI):
    // bright where the surface faces the viewer, a little darker on the bevels.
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
      // Glints: a few tiny facets on the metal, each tilted a little at random, flash when a
      // light lines up with them, so they come and go as the lights drift.
      if (glintCell > 0.0) {
        float g = pow(max(dot(facet, h), 0.0), uGlint.z) * glintCell * ndl;
        col += spot * uLightCol[i] * mix(specCol, vec3(1.0), 0.4) * g * uSparkle * uGlint.w
             * (uDecal > 0.0 ? 0.3 : 1.0);
      }
    }
    col += mix(runeStone, uMetal, uRuneMet) * max(0.0, uDecal - 1.0) * (0.6 + 0.4 * n.z);   // decal glow
    if (uMode == 3) {
      // a fixed, warm-white spotlight above the hat, a little in front: it always reads lit,
      // like the card around it, whatever the scene's lights are doing
      vec3 Lh = normalize(vec3(-0.15, -0.6, 0.8));          // page y is down: from above
      float wrapH = max((dot(n, Lh) + 0.45) / 1.45, 0.0);
      vec3 hl = vec3(1.0, 0.96, 0.9) * uHatLight;
      col += hl * diffCol * wrapH;
      evenLit += hl * diffCol * 0.75;
    }
    // the fur takes the scene's light but barely its direction: a quarter of the shading
    col = mix(col, evenLit, fur * 0.75);
    col = col / (1.0 + col * 0.45);      // soft tone curve so highlights don't clip hard
    outColor = vec4(col * m.a, m.a);
  }`;

  let U;
  try {
    U = program(gl, QUAD_VERT, FRAME_FRAG);
  } catch (e) {
    console.warn("lit.js: shader failed, keeping the static version", e);
    giveUp();
    return;
  }
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  // =====================================================================================
  // Scene background: the video, graded towards golden hour and/or night, with its sky
  // keyed out and replaced (separate canvas behind the card)
  // =====================================================================================
  const bg = document.createElement("canvas");
  bg.setAttribute("aria-hidden", "true");
  bg.style.cssText = "position:absolute;pointer-events:none;z-index:0;display:none";
  const bgl = bg.getContext("webgl2", { premultipliedAlpha: false, antialias: false });
  let BU = null, bgVideoTex = null, bgMaskTex = null, bgPosterUploaded = false;
  const moon = { u: 0.62, v: 0.08, up: 1 };  // placed along their paths by the hour
  const sun = { u: 0.6, v: 0.35, up: 1 };     // up: 0 below the horizon .. 1 well above it
  let skyBottom = 0.45;
  const path = { rise: { u: 0.1, v: 0.4 }, set: { u: 0.6, v: 0.45 }, apex: 0.08 };
  // Where a body is at fraction f of its trip across the sky (0 = rising, 1 = setting;
  // outside 0..1 it is below the horizon).
  function bodyAt(f, out) {
    const lerp = (a, b) => a + (b - a) * f;
    const arc = Math.sin(Math.PI * f);
    const base = lerp(path.rise.v, path.set.v);
    out.u = lerp(path.rise.u, path.set.u);
    out.v = base + (path.apex - base) * Math.max(arc, 0) + Math.min(arc, 0) * 0.15;
    out.up = Math.min(1, Math.max(0, (arc + 0.05) / 0.25));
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
  // Draws a sun or moon disc with a glow into sky; returns the glow (to spill on the ground).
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

  function initNight(maskImg) {
    if (!bgl) return;
    try {
      BU = program(bgl, QUAD_VERT, SCENE_FRAG);
    } catch (e) {
      console.warn("lit.js: night shader failed", e);
      bgBroken = true;
      return;
    }
    bgMaskTex = newTexture(bgl, maskImg);
    bgVideoTex = newTexture(bgl, null);
    // moon: near the top of the sky, centred on its upper part
    const c = document.createElement("canvas");
    c.width = maskImg.width; c.height = maskImg.height;
    const x = c.getContext("2d");
    x.drawImage(maskImg, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data;
    let top = c.height;
    for (let i = 0; i < c.width * c.height; i++) if (d[i * 4] > 230) { top = Math.min(top, Math.floor(i / c.width)); }
    let sx = 0, n = 0;
    for (let y = top; y < Math.min(c.height, top + c.height * 0.12); y++)
      for (let xx = 0; xx < c.width; xx++) if (d[(y * c.width + xx) * 4] > 230) { sx += xx; n++; }
    if (n) { moon.u = sx / n / c.width + 0.04; moon.v = top / c.height + 0.09; }
    // Paths for the sun and moon: they rise behind the mountain on the left (the sky's
    // leftmost point), arc up near the top of the sky and set into the gap between the
    // peaks (the sky's lowest point). The sky mask hides them behind the mountains.
    let bottom = 0, bx = 0, left = c.width, ly = 0;
    for (let i = 0; i < c.width * c.height; i++) if (d[i * 4] > 230) {
      const y = Math.floor(i / c.width), xx = i % c.width;
      if (y >= bottom) { bottom = y; bx = xx; }
      if (xx < left) { left = xx; ly = y; }
    }
    skyBottom = bottom / c.height;
    path.rise = { u: left / c.width - 0.04, v: ly / c.height + 0.1 };
    path.set = { u: bx / c.width, v: skyBottom + 0.015 };
    path.apex = top / c.height + 0.07;
    video.parentElement.append(bg);
  }

  let bgSignalled = false, bgBroken = !bgl;
  const bgVideoReady = () => (video.readyState >= 2 && video.currentSrc) || bgPosterUploaded
    || (poster.complete && poster.naturalWidth);
  function drawScene(time) {
    const on = settings.light === "video" && BU && (weights.golden > 0.004 || weights.night > 0.004);
    bg.style.display = on ? "block" : "none";
    // js/router.js shows a placeholder until the background is decided: graded by this
    // canvas (once it has a picture to grade), or the plain video when it is day
    const decided = settings.light !== "video" || bgBroken || (BU && (!on || bgVideoReady()));
    if (decided && !bgSignalled) {
      bgSignalled = true;
      if (on) requestAnimationFrame(() => window.litBackgroundReady && window.litBackgroundReady());
      else if (window.litBackgroundReady) window.litBackgroundReady();
    }
    if (!on) {
      if (snapWanted) snapshotScene(false);
      return;
    }
    // laid over the video inside the same parent, so it moves with the background's tilt shift
    const p = pictureInElement(video.offsetWidth, video.offsetHeight);
    const r = { left: video.offsetLeft + p.left, top: video.offsetTop + p.top, width: p.width, height: p.height };
    const dpr = Math.min(devicePixelRatio || 1, 2);
    Object.assign(bg.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px" });
    const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
    if (bg.width !== w || bg.height !== h) { bg.width = w; bg.height = h; }
    bgl.viewport(0, 0, w, h);
    bgl.activeTexture(bgl.TEXTURE0);
    bgl.bindTexture(bgl.TEXTURE_2D, bgVideoTex);
    const playing = video.readyState >= 2 && video.currentSrc;
    if (playing) {
      bgl.texImage2D(bgl.TEXTURE_2D, 0, bgl.RGBA, bgl.RGBA, bgl.UNSIGNED_BYTE, video);
    } else if (!bgPosterUploaded && poster.complete && poster.naturalWidth) {
      bgl.texImage2D(bgl.TEXTURE_2D, 0, bgl.RGBA, bgl.RGBA, bgl.UNSIGNED_BYTE, poster);
      bgPosterUploaded = true;
    }
    bgl.activeTexture(bgl.TEXTURE1);
    bgl.bindTexture(bgl.TEXTURE_2D, bgMaskTex);
    bgl.uniform1i(BU.uVideo, 0);
    bgl.uniform1i(BU.uMask, 1);
    bgl.uniform4f(BU.uRect, 0, 0, w, h);
    bgl.uniform2f(BU.uCanvas, w, h);
    bgl.uniform2f(BU.uMoon, moon.u, moon.v);
    bgl.uniform2f(BU.uSun, sun.u, sun.v);
    bgl.uniform1f(BU.uSkyBottom, skyBottom);
    bgl.uniform1f(BU.uGolden, weights.golden);
    bgl.uniform1f(BU.uNight, weights.night);
    bgl.uniform1f(BU.uTime, time);
    bgl.uniform1f(BU.uAspect, r.width / r.height);
    bgl.drawArrays(bgl.TRIANGLE_STRIP, 0, 4);
    if (snapWanted) snapshotScene(true);
  }

  // =====================================================================================
  // Time of day: weights for golden hour and night
  // =====================================================================================
  // Today's sunrise and sunset for roughly where the visitor is, without asking for their
  // location: the browser's time zone gives approximate coordinates (a small table of
  // zones; otherwise longitude from the UTC offset and ~40° latitude), and the standard
  // sunrise equation gives the times, usually within 15-30 minutes. Golden hour is full
  // within ~45 min of sunrise/sunset and fades out over the next hour; night is fully in
  // from ~2 h after sunset to ~1.5 h before sunrise.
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
  const sunTimes = { rise: 6.5, set: 19.0, where: "" };
  function estimateSunTimes(date = new Date()) {
    let zone = "";
    try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) { /* none */ }
    const jan = new Date(date.getFullYear(), 0, 1).getTimezoneOffset();
    const jul = new Date(date.getFullYear(), 6, 1).getTimezoneOffset();
    const standard = Math.max(jan, jul);                      // minutes behind UTC, without DST
    let [lat, lon] = ZONES[zone] || [NaN, -standard / 4];      // 15° of longitude per hour
    if (isNaN(lat)) lat = /^(Australia|Pacific\/(Auckland|Fiji)|America\/(Argentina|Santiago|Sao_Paulo|Montevideo|Asuncion))/.test(zone) ? -30 : 40;
    // sunrise equation (declination and equation of time: standard approximations)
    const rad = Math.PI / 180;
    const day = (Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(date.getFullYear(), 0, 0)) / 864e5;
    const g = 2 * Math.PI / 365 * (day - 1);
    const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g)
               + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
    const eqTime = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g)
                 - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));   // minutes
    const cosH = (Math.sin(-0.833 * rad) - Math.sin(lat * rad) * Math.sin(decl)) / (Math.cos(lat * rad) * Math.cos(decl));
    const halfDay = Math.acos(Math.max(-1, Math.min(1, cosH))) / rad / 15;    // hours
    const noonUtc = 12 - lon / 15 - eqTime / 60;
    const noonLocal = noonUtc - date.getTimezoneOffset() / 60;                // today's offset (DST)
    // keep both inside the day, and leave room for golden hour even in polar summer/winter
    sunTimes.rise = Math.max(2, Math.min(11.5, noonLocal - halfDay));
    sunTimes.set = Math.min(22, Math.max(12.5, noonLocal + halfDay));
    sunTimes.where = (ZONES[zone] ? zone : (zone || "UTC offset") + " (rough)") + ` ${lat.toFixed(0)}°, ${lon.toFixed(0)}°`;
  }
  estimateSunTimes();
  setInterval(() => estimateSunTimes(), 30 * 60 * 1000);

  const SCENE_HOURS = { day: () => (sunTimes.rise + sunTimes.set) / 2, sunset: () => sunTimes.set, night: () => (sunTimes.set + 24 + sunTimes.rise) / 2 % 24 };
  const weights = { golden: 0, night: 0 };
  function sceneHour() {
    if (settings.scene === "custom") return settings.hour;
    if (settings.scene in SCENE_HOURS) return SCENE_HOURS[settings.scene]();
    const now = new Date();
    return now.getHours() + now.getMinutes() / 60;
  }
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  function weightsAt(h) {
    const { rise, set } = sunTimes;
    const night = 1 - smooth(rise - 1.5, rise + 0.5, h) + smooth(set + 0.25, set + 2, h);
    // golden hour: full within 0.75 h of sunrise/sunset, gone 1.75 h away
    const near = Math.min(Math.abs(h - rise), Math.abs(h - set));
    const golden = 1 - smooth(0.75, 1.75, near);
    return { night: Math.min(1, Math.max(0, night)), golden };
  }
  // The shown time glides to the scene's hour (the short way round the clock, ~2 s), so
  // switching scenes moves the sun and moon along their paths instead of jumping.
  let shownHour = null, lastWeightsTime = 0;
  function updateWeights(time) {
    const dt = Math.min(1, Math.max(0, (time - lastWeightsTime) / 1000));
    lastWeightsTime = time;
    const goal = sceneHour();
    if (shownHour === null) shownHour = goal;
    const diff = ((goal - shownHour + 36) % 24) - 12;          // -12..12
    shownHour = (shownHour + diff * (1 - Math.exp(-dt * 2.2)) + 24) % 24;
    const w = weightsAt(shownHour);
    // the first visit starts as day and eases into the scene; later ones ease from the scene
    // the last visit ended on (introFrom), so a reload barely moves
    const f0 = introFrom || { golden: 0, night: 0 };
    weights.golden = cam.stream ? 0 : f0.golden + (w.golden - f0.golden) * intro.e;
    weights.night = cam.stream ? 0 : f0.night + (w.night - f0.night) * intro.e;
    const { rise, set } = sunTimes;
    bodyAt((shownHour - rise) / (set - rise), sun);
    const night = 24 - (set - rise) + 1;                       // the moon is up a little longer
    bodyAt((((shownHour - (set - 0.5)) % 24) + 24) % 24 / night, moon);
  }

  // =====================================================================================
  // Lights
  // =====================================================================================
  const pointer = { x: viewW() * 0.3, y: viewH() * 0.2 };
  addEventListener("pointermove", e => {
    pointer.x = e.clientX; pointer.y = e.clientY; pointer.moved = performance.now(); pointer.inside = true;
  }, { passive: true });
  document.documentElement.addEventListener("pointerleave", () => { pointer.inside = false; });

  // The mouse as a small light: a soft pool around the pointer, bright while it moves and
  // fading out after a moment of stillness, so it can be raked across the metal.
  const cursorGlow = { level: 0, last: 0 };
  // Phones: tilting the phone (gyroscope/accelerometer via deviceorientation) moves an
  // invisible ball around the screen that carries a soft light, and shifts the viewing
  // angle, so reflections and glints move. The ball follows the tilt closely, smoothed.
  // The first reading is "neutral", whatever angle the phone is held at; neutral drifts
  // slowly towards the current angle so it settles if the phone is put down at a new angle.
  // iPhones ask for permission, which needs a tap, so the first tap asks.
  // Works like a joystick: the ball rests in the middle of the screen and the phone's tilt
  // away from "neutral" pushes it out (gx, gy: -1..1 across the screen, eased so it never
  // quite reaches an edge, and never a corner). Neutral is the first reading; it stays put
  // while the phone is being moved, and snaps (a quick glide home) to how the phone is
  // held once it has been calm: set down (turning under 1.5°/s for 1 s) or held and looked
  // at (under 10°/s, a hand's jitter and slow wander, for 1.5 s). A deliberate tilt turns
  // the phone far faster than that.
  // Tilt is measured from the direction of "up" in the phone's own frame, which stays
  // steady when the phone is held upright (left/right tilt alone jumps about there).
  const motion = { active: false, gx: 0, gy: 0, x: 0, y: 0, up: null, base: null,
                   ball: null, last: 0, smooth: null, rate: 0, calm: [0, 0], homing: 0 };
  window.litMotion = motion;                // js/seasons.js shifts snow and leaves with it
  const STILL = [[1.5, 1.0], [10, 1.5]];    // [turning speed °/s, seconds]: set down, held
  // Debug (panel: "Show ball"): a dot where the ball is.
  // Solid ring = the edge of its pool of light, dashed ring = where it reaches full strength.
  const ballDot = document.createElement("div");
  ballDot.setAttribute("aria-hidden", "true");
  ballDot.style.cssText = "position:fixed;left:0;top:0;width:0;height:0;pointer-events:none;z-index:21;display:none";
  ballDot.innerHTML =
    `<div style="position:absolute;left:-9px;top:-9px;width:18px;height:18px;border-radius:50%;` +
    `background:rgba(255,80,60,.85);box-shadow:0 0 0 2px #fff"></div>` +
    `<div data-outer style="position:absolute;border-radius:50%;border:2px solid rgba(255,80,60,.8)"></div>` +
    `<div data-inner style="position:absolute;border-radius:50%;border:2px dashed rgba(255,255,255,.6)"></div>`;
  function drawBallDot() {
    const b = motion.ball, on = settings.showBall && settings.motion && b;
    ballDot.style.display = on ? "block" : "none";
    if (!on) return;
    ballDot.style.transform = `translate(${b.x.toFixed(1)}px, ${b.y.toFixed(1)}px)`;
    for (const [sel, r] of [["[data-outer]", settings.ballRadius], ["[data-inner]", settings.ballRadius * BALL_CORE]]) {
      const el = ballDot.querySelector(sel);
      el.style.left = el.style.top = -r + "px";
      el.style.width = el.style.height = 2 * r + "px";
    }
  }
  function onOrientation(e) {
    motion.events = (motion.events || 0) + 1;
    if (e.beta === null || e.gamma === null) return;
    motion.raw = [e.gamma, e.beta];                // left/right, front/back, degrees
    const b = e.beta * Math.PI / 180, g = e.gamma * Math.PI / 180;
    // "up" in the phone's frame (x: right edge, y: top edge, z: out of the screen)
    motion.up = [-Math.sin(g) * Math.cos(b), Math.sin(b), Math.cos(g) * Math.cos(b)];
    if (!motion.base) motion.base = motion.up.slice();
    motion.active = true;
  }
  function updateJoystick(dt) {
    const u = motion.up, base = motion.base;
    // Calm: how fast the phone is turning (°/s, from a lightly smoothed "up" so sensor
    // noise doesn't count), and for how long it has stayed under each limit.
    const deg = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * 180 / Math.PI;
    if (!motion.smooth) motion.smooth = u.slice();
    if (dt > 0) {
      const prev = motion.smooth.slice(), k = 1 - Math.exp(-dt / 0.1);
      for (let i = 0; i < 3; i++) motion.smooth[i] += (u[i] - motion.smooth[i]) * k;
      motion.rate += (deg(motion.smooth, prev) / dt - motion.rate) * (1 - Math.exp(-dt / 0.25));
    }
    STILL.forEach(([speed], i) => { motion.calm[i] = motion.rate < speed ? motion.calm[i] + dt : 0; });
    if (!motion.homing && deg(u, base) > 0.5 && STILL.some(([, secs], i) => motion.calm[i] >= secs)) {
      motion.homing = 0.6;
      motion.calm = [0, 0];                         // the next snap needs another calm spell
    }
    if (motion.homing > 0) {                        // snap neutral to here: ~0.2 s glide
      motion.homing = Math.max(0, motion.homing - dt);
      const k = 1 - Math.exp(-dt / 0.07);
      for (let i = 0; i < 3; i++) base[i] += (u[i] - base[i]) * k;
    }
    // tilt away from neutral, in the phone's frame: x towards its right edge, y towards
    // its bottom edge (downhill = where the ball goes); sin(Tilt range) = full deflection
    const full = Math.sin(settings.ballRange * Math.PI / 180);
    let vx = -(u[0] - base[0]) / full, vy = (u[1] - base[1]) / full;
    // turned sideways: the screen's axes are the phone's turned by the screen angle
    const a = ((screen.orientation && screen.orientation.angle) || window.orientation || 0) * Math.PI / 180;
    [vx, vy] = [vx * Math.cos(a) + vy * Math.sin(a), -vx * Math.sin(a) + vy * Math.cos(a)];
    const len = Math.hypot(vx, vy), soft = len > 1e-6 ? Math.tanh(len) / len : 1;
    motion.gx = vx * soft; motion.gy = vy * soft;
  }
  if ("DeviceOrientationEvent" in window) {
    if (typeof DeviceOrientationEvent.requestPermission === "function") {   // iOS asks on a tap
      addEventListener("touchend", function ask() {
        removeEventListener("touchend", ask);
        DeviceOrientationEvent.requestPermission().catch(() => {});
      });
    }
    // Chrome and Edge also have requestPermission now, but grant it without asking;
    // Firefox doesn't have it. So always listen, and ask as well where it exists.
    addEventListener("deviceorientation", onOrientation);
  }
  const BALL_CORE = 0.35;
  function motionLight(time) {
    if (!settings.motion || !motion.active) return null;
    const dt = Math.min(0.05, Math.max(0, (time - (motion.last || time)) / 1000));
    motion.last = time;
    updateJoystick(dt);
    motion.x += (motion.gx - motion.x) * 0.15;      // smooth out sensor jitter (viewing angle)
    motion.y += (motion.gy - motion.y) * 0.15;
    const W = viewW(), H = viewH();
    // The joystick's position on screen (see motion). A stiff spring takes the ball there,
    // so it keeps up with the phone's movement but glides instead of jumping.
    const m = Math.min(W, H) * 0.06;
    const tx = W / 2 + motion.gx * (W / 2 - m), ty = H / 2 + motion.gy * (H / 2 - m);
    if (!motion.ball) motion.ball = { x: tx, y: ty, vx: 0, vy: 0 };
    const b = motion.ball, K = 140, C = 2 * Math.sqrt(K);       // critically damped, ~0.15 s
    b.vx += (K * (tx - b.x) - C * b.vx) * dt;
    b.vy += (K * (ty - b.y) - C * b.vy) * dt;
    b.x += b.vx * dt; b.y += b.vy * dt;
    // a spotlight straight down from 200 px up: a pool of light ballRadius across its edge,
    // full strength inside BALL_CORE of it
    const k = 0.95 * settings.strength, z = 200, r = settings.ballRadius;
    return { pos: [b.x, b.y, z], col: [1.1 * k, 1.05 * k, 0.95 * k], dir: [0, 0, -1],
             cone: [Math.cos(Math.atan(r / z)), Math.cos(Math.atan(r * BALL_CORE / z))] };
  }

  function cursorLight(time) {
    const dt = Math.min(0.1, Math.max(0, (time - cursorGlow.last) / 1000));
    cursorGlow.last = time;
    const active = settings.cursor && settings.light !== "pointer" && pointer.inside &&
                   performance.now() - (pointer.moved || -1e9) < 1500;
    cursorGlow.level += ((active ? 1 : 0) - cursorGlow.level) * (1 - Math.exp(-dt * (active ? 8 : 2)));
    if (cursorGlow.level < 0.01) return null;
    const k = 0.9 * cursorGlow.level * settings.strength;
    return { pos: [pointer.x, pointer.y, 150], col: [1.1 * k, 1.05 * k, 0.95 * k], dir: [0, 0, -1],
             cone: [Math.cos(55 * Math.PI / 180), Math.cos(10 * Math.PI / 180)] };   // ~210 px pool, softish edge
  }

  const AMBIENT = [0.35, 0.36, 0.42];
  const ENV = [0.62, 0.64, 0.70];
  const NIGHT_TINT = [0.30, 0.38, 0.62];
  const MOON_COL = [0.80, 0.88, 1.15];
  const SUN_COL = [1.30, 0.78, 0.45];
  const GOLD_TINT = [1.18, 0.86, 0.64];

  // The video (or its poster on phones) shrunk to SX x SY, ~10 times a second.
  const GRID_X = 4, GRID_Y = 3, SX = 32, SY = 18;
  const poster = new Image();
  if (video && video.poster) poster.src = video.poster;
  const sampler = document.createElement("canvas");
  sampler.width = SX; sampler.height = SY;
  const sctx = sampler.getContext("2d", { willReadFrequently: true });
  const blank = () => [0.6, 0.6, 0.65];
  const scene = {                       // eased values used for drawing
    cells: Array.from({ length: GRID_X * GRID_Y }, blank),
    keys: [{ u: 0.2, v: 0.15, col: [1, 1, 1] }, { u: 0.65, v: 0.1, col: [1, 1, 1] }],
    ambient: AMBIENT.slice(),
    env: ENV.slice(),
  };
  const target = JSON.parse(JSON.stringify(scene));
  let lastSample = -1e9;

  function sampleScene(time) {
    if (time - lastSample < 100) return;
    lastSample = time;
    const playing = video && video.readyState >= 2 && (video.currentSrc || video.srcObject);
    const source = playing ? video : poster.complete && poster.naturalWidth ? poster : null;
    if (!source) return;
    let px;
    try {
      // the front camera is shown mirrored, so sample it mirrored too
      const flip = source === video && video.srcObject && camMirrored();
      sctx.setTransform(flip ? -1 : 1, 0, 0, 1, flip ? SX : 0, 0);
      sctx.drawImage(source, 0, 0, SX, SY);
      px = sctx.getImageData(0, 0, SX, SY).data;
    } catch (e) { return; }
    const at = (x, y) => { const i = (y * SX + x) * 4; return [px[i] / 255, px[i + 1] / 255, px[i + 2] / 255]; };
    // fill grid: average of each cell
    const cw = SX / GRID_X, ch = SY / GRID_Y, sum = [0, 0, 0];
    for (let gy = 0; gy < GRID_Y; gy++) for (let gx = 0; gx < GRID_X; gx++) {
      const c = [0, 0, 0];
      for (let y = gy * ch; y < (gy + 1) * ch; y++) for (let x = gx * cw; x < (gx + 1) * cw; x++) {
        const p = at(x, y);
        for (let k = 0; k < 3; k++) c[k] += p[k] / (cw * ch);
      }
      target.cells[gy * GRID_X + gx] = c;
      for (let k = 0; k < 3; k++) sum[k] += c[k] / (GRID_X * GRID_Y);
    }
    target.ambient = sum.map((c, k) => 0.22 + c * 0.55 + AMBIENT[k] * 0.1);
    target.env = sum.map(c => 0.35 + c * 0.75);
    // key lights: the two brightest spots (upper part of the frame counts more), at least
    // a third of the frame apart
    const spots = [];
    for (let y = 0; y < SY; y++) for (let x = 0; x < SX; x++) {
      const p = at(x, y);
      const lum = 0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2];
      spots.push({ u: (x + 0.5) / SX, v: (y + 0.5) / SY, col: p, score: lum * (1.15 - 0.7 * y / SY) });
    }
    spots.sort((a, b) => b.score - a.score);
    const keys = [spots[0]];
    for (const s of spots) if (Math.hypot(s.u - keys[0].u, (s.v - keys[0].v) * 0.56) > 0.33) { keys.push(s); break; }
    keys.forEach((k, i) => { if (target.keys[i]) Object.assign(target.keys[i], { u: k.u, v: k.v, col: k.col }); });
    sampled = true;
  }

  function ease(cur, tgt, a) { for (let k = 0; k < cur.length; k++) cur[k] += (tgt[k] - cur[k]) * a; }
  // Eased towards the sampled video over ~6 s (~12 s for where the key lights are): the
  // background is a 4 s loop of a still scene, and following it closely made the light jump
  // every time the clip started over. The camera follows quickly (the room can change).
  let lastEase = 0, sampled = false, settled = false;
  function easeScene(time) {
    const dt = Math.min(0.25, Math.max(0, (time - (lastEase || time)) / 1000));
    lastEase = time;
    const slow = cam.stream ? 0.2 : 6;                 // seconds
    let a = 1 - Math.exp(-dt / slow), b = 1 - Math.exp(-dt / (slow * 2));
    if (sampled && !settled) { a = b = 1; settled = true; }   // the first sample: straight there
    scene.cells.forEach((c, i) => ease(c, target.cells[i], a));
    scene.keys.forEach((k, i) => {
      const t = target.keys[i];
      k.u += (t.u - k.u) * b; k.v += (t.v - k.v) * b;
      ease(k.col, t.col, a);
    });
    ease(scene.ambient, target.ambient, a);
    ease(scene.env, target.env, a);
  }

  function aimPoint() {
    if (aim.x !== null) return [aim.x, aim.y];
    const r = card ? layout.get(card) || card.getBoundingClientRect()
                   : { left: 0, top: 0, width: viewW(), height: viewH() };
    return [r.left + r.width / 2, r.top + r.height / 2];
  }

  // Where a light whose scene spot is at screen (x, y) goes. Scene: right over the spot.
  // Viewer: out in front of the screen (towards whoever is looking at it), moved only part
  // of the way towards the spot, so the card is lit from the front with a tilt.
  function place(x, y) {
    if (settings.from === "scene") return [x, y, settings.height];
    const [ax, ay] = aimPoint();
    return [ax + (x - ax) * settings.spread, ay + (y - ay) * settings.spread, settings.distance];
  }

  // A spotlight for the scene spot (x, y), aimed at the aim point on the page.
  function spot(x, y, col) {
    const [ax, ay] = aimPoint();
    const pos = place(x, y);
    const d = [ax - pos[0], ay - pos[1], -pos[2]];
    const len = Math.hypot(...d);
    const [outer, inner] = settings.from === "scene" ? [50, 22] : [65, 35];
    return { pos, col, dir: d.map(c => c / len),
             cone: [Math.cos(outer * Math.PI / 180), Math.cos(inner * Math.PI / 180)] };
  }

  // Returns [{pos:[x,y,z] CSS px, col:[r,g,b], dir?, cone?}] and sets the fill/env.
  const keySources = [];      // screen positions of the key lights, for the guides
  function lights(time) {
    keySources.length = 0;
    if (settings.light === "video") {
      sampleScene(time);
      easeScene(time);
      const g = weights.golden, nt = weights.night, dy = Math.max(0, 1 - g - nt);
      const mixCol = (c, k) => c * c * (dy + g * GOLD_TINT[k] * 0.85 + nt * NIGHT_TINT[k] * 0.35);
      const fillK = settings.strength * 1.6 / (GRID_X * GRID_Y);
      const out = scene.cells.map((c, i) => {
        const gx = i % GRID_X, gy = Math.floor(i / GRID_X);
        const [x, y] = uvToScreen((gx + 0.5) / GRID_X, (gy + 0.5) / GRID_Y);
        return { pos: place(x, y), col: c.map((v, k) => mixCol(v, k) * fillK * 3) };
      });
      const keyK = settings.strength * settings.key;
      // day: the two brightest spots of the video
      if (dy > 0.01) scene.keys.forEach((k, i) => {
        const [x, y] = i === 0 && pinned.x !== null ? [pinned.x, pinned.y] : uvToScreen(k.u, k.v);
        keySources.push([x, y]);
        const lum = 0.299 * k.col[0] + 0.587 * k.col[1] + 0.114 * k.col[2];
        out.push(spot(x, y, k.col.map(v => (0.5 * v + 0.5 * lum) * keyK * (i ? 0.8 : 1.1) * dy)));
      });
      // golden hour: the low sun; night: the moon
      for (const [wt, body, col] of [[g, sun, SUN_COL], [nt, moon, MOON_COL]]) {
        const w = wt * (0.25 + 0.75 * body.up);   // dimmer once it is behind the horizon
        if (w <= 0.01) continue;
        const [x, y] = pinned.x !== null && dy <= 0.01 ? [pinned.x, pinned.y] : uvToScreen(body.u, body.v);
        keySources.push([x, y]);
        out.push(spot(x, y, col.map(v => v * keyK * 1.1 * w)));
      }
      const blend = (dayV, goldV, nightV) => dayV.map((v, k) => v * dy + goldV[k] * g + nightV[k] * nt);
      scene.ambient = blend(target.ambient, [0.32, 0.24, 0.22], [0.07, 0.09, 0.16]);
      scene.env = blend(target.env, [0.62, 0.46, 0.36], [0.18, 0.22, 0.34]);
      return out;
    }
    ease(scene.ambient, AMBIENT, 0.08);
    ease(scene.env, ENV, 0.08);
    let x = pointer.x, y = pointer.y;
    if (settings.light === "orbit" && !reduceMotion) {
      const a = time / 4000;
      x = viewW() / 2 + Math.cos(a) * viewW() * 0.35;
      y = viewH() / 2 + Math.sin(a) * viewH() * 0.35;
    }
    keySources.push([x, y]);
    const k = settings.strength;
    return [{ pos: [x, y, settings.height], col: [1.15 * k, 1.1 * k, 1.0 * k] }];
  }

  // Shift+click aims the key lights; Alt+click pins the (first) key light's source.
  addEventListener("click", e => {
    if (!(e.shiftKey || e.altKey) || e.target.closest(".lit-panel")) return;
    e.preventDefault();
    if (e.shiftKey) { aim.x = e.clientX; aim.y = e.clientY; }
    else { pinned.x = e.clientX; pinned.y = e.clientY; }
  }, true);

  // Ctrl+click on the portrait bauble: the ball's colour fades in around that point.
  addEventListener("click", e => {
    if (!e.ctrlKey || settings.ornament !== "portrait" || !ring) return;
    const fr = ring.getBoundingClientRect(), r = fr.width * 0.7435 / 2;
    const x = (e.clientX - fr.left - fr.width / 2) / r, y = (e.clientY - fr.top - fr.height / 2) / r;
    if (x * x + y * y > 1.2) return;
    e.preventDefault();
    settings.ornamentFadeX = Math.round(x * 100) / 100;
    settings.ornamentFadeY = Math.round(y * 100) / 100;
    settings.ornamentFadeFollow = false;
    for (const k of ["ornamentFadeX", "ornamentFadeY", "ornamentFadeFollow"]) tuneOrnament(k, settings[k]);
    syncPanel();
    for (const k of ["ornamentFadeX", "ornamentFadeY"])
      for (const el of document.querySelectorAll(`.lit-panel [data-set="${k}"]`)) el.value = settings[k];
  }, true);

  // =====================================================================================
  // Guides: each key light's line from its source through the aim point
  // =====================================================================================
  const NS = "http://www.w3.org/2000/svg";
  const guides = document.createElementNS(NS, "svg");
  guides.setAttribute("aria-hidden", "true");
  guides.style.cssText = "position:fixed;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:11;display:none";
  function drawGuides() {
    guides.style.display = settings.guides ? "block" : "none";
    if (!settings.guides) return;
    const [ax, ay] = aimPoint();
    const far = Math.hypot(viewW(), viewH());
    let svg = "";
    for (const [x, y] of keySources) {
      const len = Math.hypot(ax - x, ay - y) || 1;
      const ex = x + (ax - x) / len * far, ey = y + (ay - y) / len * far;
      svg += `<line x1="${x}" y1="${y}" x2="${ex}" y2="${ey}" stroke="#fff" stroke-width="1" opacity=".7"/>` +
             `<circle cx="${x}" cy="${y}" r="6" fill="none" stroke="#fff" stroke-width="1.5"/>`;
    }
    svg += `<circle cx="${ax}" cy="${ay}" r="5" fill="none" stroke="#ffd36b" stroke-width="1.5"/>` +
           `<path d="M${ax - 10},${ay}H${ax + 10}M${ax},${ay - 10}V${ay + 10}" stroke="#ffd36b"/>`;
    guides.innerHTML = svg;
  }

  // =====================================================================================
  // Drawing
  // =====================================================================================
  let texAvatar = null;
  let texBorder, texRing, texHat = null, texHatShading = null, texTail = null, texTailShading = null;
  let clock = null, clockAt = -1e9;

  // Intro: the page starts as plain, fully lit daylight (like the static version) and the
  // whole scene, background and the frame's lights together, eases into the current time of
  // day over INTRO_MS (ease-in-out cubic); key lights glide in from above the card and the
  // sparkle comes last. Reduced motion: a short fade without the glide.
  const INTRO_MS = reduceMotion ? 400 : 2600;
  let introStart = null;
  // The scene the last visit showed (this browser): later loads start from it instead of
  // daylight, without the key lights' glide, over a time that fits how far it has to go.
  let introFrom = null, introMs = INTRO_MS;
  try {
    const last = JSON.parse(localStorage.getItem("lit-last-scene"));
    if (last && isFinite(last.golden) && isFinite(last.night)) introFrom = last;
  } catch (e) {}
  function saveScene() {
    if (cam.stream || !revealed) return;
    try { localStorage.setItem("lit-last-scene", JSON.stringify({ golden: weights.golden, night: weights.night })); } catch (e) {}
    snapWanted = intro.e >= 1;                 // and the graded background, on the next frame
  }
  // A small JPEG of the graded background, which js/router.js shows from the first frame of
  // the next visit (until this script's own background is up). Taken right after drawing,
  // while the canvas still holds the frame; removed when the scene is plain day.
  let snapWanted = false;
  function snapshotScene(on) {
    snapWanted = false;
    try {
      if (!on) { localStorage.removeItem("lit-last-bg"); return; }
      // up to 1600 px across (sharp enough on most screens): WebP where the browser can
      // write it (about half the size), JPEG otherwise
      const c = document.createElement("canvas");
      c.width = Math.min(bg.width, 1600); c.height = Math.round(c.width * bg.height / bg.width);
      const ctx = c.getContext("2d");
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(bg, 0, 0, c.width, c.height);
      let url = c.toDataURL("image/webp", 0.82);
      if (!url.startsWith("data:image/webp")) url = c.toDataURL("image/jpeg", 0.85);
      localStorage.setItem("lit-last-bg", url);
      // and its colours top to bottom (8 bands), which js/router.js paints at once as a
      // gradient while the snapshot itself is still being decoded
      const t = document.createElement("canvas");
      t.width = 1; t.height = 8;
      const tc = t.getContext("2d");
      tc.drawImage(c, 0, 0, 1, 8);
      const d = tc.getImageData(0, 0, 1, 8).data;
      const bands = [];
      for (let i = 0; i < 8; i++) bands.push(`rgb(${d[i * 4]},${d[i * 4 + 1]},${d[i * 4 + 2]})`);
      localStorage.setItem("lit-last-bg-tone", bands.join(","));
    } catch (e) {}
  }
  addEventListener("pagehide", saveScene);
  setInterval(saveScene, 5000);
  const intro = { e: 0, glide: 0 };           // eased progress: lighting, key-light glide
  const easeInOutCubic = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const easeOutCubic = t => 1 - Math.pow(1 - t, 3);
  function updateIntro(time) {
    if (introStart === null) introStart = time;
    if (introFrom && time === introStart) {
      const w = weightsAt(sceneHour());
      const far = Math.max(Math.abs(w.golden - introFrom.golden), Math.abs(w.night - introFrom.night));
      introMs = Math.min(INTRO_MS, 300 + far * INTRO_MS);
    }
    const t = Math.min(1, (time - introStart) / introMs);
    intro.e = easeInOutCubic(t);
    intro.glide = reduceMotion || introFrom ? 1 : easeOutCubic(Math.min(1, t * 1.25));
  }
  // Applied to the lights for this frame: dimmed by the intro, key lights gliding in.
  function introLights(ls) {
    if (intro.glide >= 1) return ls;
    const [ax, ay] = aimPoint();
    return ls.map(l => {
      const out = { ...l };
      if (l.dir) {                              // key light: from high above the card
        const from = [ax, ay - viewH() * 0.7, l.pos[2] * 1.5];
        out.pos = l.pos.map((v, i) => from[i] + (v - from[i]) * intro.glide);
        const d = [ax - out.pos[0], ay - out.pos[1], -out.pos[2]];
        const len = Math.hypot(...d);
        out.dir = d.map(c => c / len);
      }
      return out;
    });
  }
  const fmt = h => `${String(Math.floor(h)).padStart(2, "0")}:${String(Math.floor((h % 1) * 60)).padStart(2, "0")}`;

  function setMaterial(which) {
    const m = settings[which], band = material(m.stone), runes = material(m.metal);
    gl.uniform3fv(U.uStoneDark, band.dark);
    gl.uniform3fv(U.uStoneLight, band.light);
    gl.uniform3fv(U.uStoneSpec, band.spec);
    gl.uniform1f(U.uStoneMet, band.metal);
    gl.uniform1f(U.uStoneRough, band.rough);
    gl.uniform3fv(U.uMetal, runes.spec);
    gl.uniform1f(U.uMetalRough, runes.rough);
    gl.uniform3fv(U.uRuneDark, runes.dark);
    gl.uniform3fv(U.uRuneLight, runes.light);
    gl.uniform1f(U.uRuneMet, runes.metal);
  }

  // Rects as laid out, without the tilt (the canvas gets the same tilt as the card).
  const layout = new Map();
  function measure() {
    const t = card && card.style.transform;
    if (t) card.style.transform = "none";
    for (const el of [card, ring]) if (el) layout.set(el, el.getBoundingClientRect());
    if (t) card.style.transform = t;
  }
  function rectOf(el, dpr) {
    const r = layout.get(el) || el.getBoundingClientRect();
    return [r.left * dpr, r.top * dpr, r.width * dpr, r.height * dpr];
  }

  // =====================================================================================
  // WASD tilt (debugging): tilts the card in 3D; the frame canvas gets the same transform,
  // the shader the matching view direction, and the background shifts a little the other
  // way. R resets.
  // =====================================================================================
  const tilt = { yaw: 0, pitch: 0 };
  const held = new Set();
  const siteBg = video && video.closest(".--site-bg");
  addEventListener("keydown", e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^(input|select|textarea)$/i.test(e.target.tagName) || e.target.isContentEditable) return;
    const k = e.key.toLowerCase();
    if (settings.tilt && "wasd".includes(k) && k.length === 1) held.add(k);
    if (k === "r") tilt.yaw = tilt.pitch = 0;
  });
  addEventListener("keyup", e => held.delete(e.key.toLowerCase()));
  addEventListener("blur", () => held.clear());
  let lastTime = 0;
  function applyTilt(time) {
    const dt = Math.min(0.25, Math.max(0, (time - lastTime) / 1000));
    lastTime = time;
    const rate = 30;                          // degrees per second
    if (held.has("a")) tilt.yaw -= rate * dt;
    if (held.has("d")) tilt.yaw += rate * dt;
    if (held.has("w")) tilt.pitch += rate * dt;
    if (held.has("s")) tilt.pitch -= rate * dt;
    if (!settings.tilt) { held.clear(); tilt.yaw = tilt.pitch = 0; }
    tilt.yaw = Math.max(-30, Math.min(30, tilt.yaw));
    tilt.pitch = Math.max(-30, Math.min(30, tilt.pitch));
    const on = tilt.yaw || tilt.pitch;
    const transform = on ? `perspective(1400px) rotateX(${tilt.pitch}deg) rotateY(${tilt.yaw}deg)` : "";
    if (card) card.style.transform = transform;
    measure();
    const r = card && layout.get(card);
    canvas.style.transformOrigin = r ? `${r.left + r.width / 2}px ${r.top + r.height / 2}px` : "50% 50%";
    canvas.style.transform = transform;
    if (siteBg) {           // shift the background the other way, zoomed just enough to hide its edges
      const dx = -tilt.yaw * 5, dy = tilt.pitch * 5;
      const zoom = 1 + 2 * Math.max(Math.abs(dx) / viewW(), Math.abs(dy) / viewH()) + 0.01;
      siteBg.style.transformOrigin = "50% 50%";
      siteBg.style.transform = on ? `translate(${dx}px, ${dy}px) scale(${zoom.toFixed(4)})` : "";
    }
    // the viewer, seen from the card: the inverse of the card's rotation applied to (0, 0, 1)
    const tiltYaw = tilt.yaw + (settings.motion && motion.active ? motion.x * 12 : 0);
    const tiltPitch = tilt.pitch - (settings.motion && motion.active ? motion.y * 12 : 0);
    const y = tiltYaw * Math.PI / 180, x = tiltPitch * Math.PI / 180;
    const v = [-Math.sin(y), Math.sin(x) * Math.cos(y), Math.cos(x) * Math.cos(y)];
    const len = Math.hypot(...v);
    gl.uniform3f(U.uView, v[0] / len, v[1] / len, v[2] / len);
  }

  function frame(time) {
    updateIntro(time);
    applyTilt(time);
    updateWeights(time);
    drawScene(time);
    if (clock && !clock.closest("[hidden]") && time - clockAt > 500) {
      clockAt = time;
      const h = shownHour ?? sceneHour(), hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
      clock.textContent = `${String(hh).padStart(2, "0")}:${String(mm % 60).padStart(2, "0")}` +
        ` · golden ${weights.golden.toFixed(2)} · night ${weights.night.toFixed(2)}` +
        (settings.tilt ? ` · tilt ${tilt.yaw.toFixed(0)}°, ${tilt.pitch.toFixed(0)}°` : "") +
        (settings.motion ? (motion.active
          ? ` · phone ${motion.raw[0].toFixed(0)}°, ${motion.raw[1].toFixed(0)}°` +
            ` · turning ${motion.rate.toFixed(1)}°/s, calm ${motion.calm[1].toFixed(1)} s` +
            (motion.ball ? ` · ball ${motion.ball.x.toFixed(0)}, ${motion.ball.y.toFixed(0)}` : "")
          : ` · phone tilt: no readings${motion.events ? "" : " (no events)"}`) : "") +
        (cam.status ? ` · ${cam.status}` : "") +
        `
Sun ${fmt(sunTimes.rise)}–${fmt(sunTimes.set)} · ${sunTimes.where}`;
    }
    // up to 3 device px per CSS px: phones are ~2.6x and browser zoom raises it; at a 2x cap
    // both were drawn small and stretched, which blurred the ring, border and gold
    const dpr = Math.min(devicePixelRatio || 1, 3);
    const w = Math.round(viewW() * dpr), h = Math.round(viewH() * dpr);
    if (canvas.style.width !== viewW() + "px" || canvas.style.height !== viewH() + "px") {
      canvas.style.width = viewW() + "px";       // exactly the page's window (see viewW)
      canvas.style.height = viewH() + "px";
    }
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(U.uCanvas, w, h);
    gl.uniform1f(U.uDpr, dpr);
    gl.uniform1f(U.uBump, settings.bump);
    gl.uniform1f(U.uSparkle, settings.sparkle * (introFrom ? 1 : intro.e * intro.e));
    // normal: ~2.5 px points, 1 in 6, fairly exact; extreme: bigger, 1 in 2, easy to trigger
    gl.uniform4fv(U.uGlint, settings.extreme ? [4.5, 0.5, 40, 30] : [2.5, 0.84, 160, 6]);
    gl.uniform1f(U.uGoldEdges, settings.goldEdges ? 1 : 0);
    gl.uniform1f(U.uTime, time);
    const cur = cursorLight(time) || motionLight(time);
    drawBallDot();
    const ls = introLights(lights(time).slice(0, MAX_LIGHTS - (cur ? 1 : 0))).concat(cur ? [cur] : []);
    gl.uniform3fv(U.uAmbient, scene.ambient.map(c => c * settings.fill));
    gl.uniform3fv(U.uEnv, scene.env);
    gl.uniform1i(U.uLightCount, ls.length);
    gl.uniform3fv(U["uLightPos[0]"], ls.flatMap(l => [l.pos[0] * dpr, l.pos[1] * dpr, l.pos[2] * dpr]));
    gl.uniform3fv(U["uLightCol[0]"], ls.flatMap(l => l.col));
    gl.uniform3fv(U["uLightDir[0]"], ls.flatMap(l => l.dir || [0, 0, -1]));
    gl.uniform2fv(U["uLightCone[0]"], ls.flatMap(l => l.cone || [-2, -2]));
    drawGuides();

    if (card && texBorder) {
      const bw = parseFloat(getComputedStyle(card).borderTopWidth) * dpr;
      gl.bindTexture(gl.TEXTURE_2D, texBorder);
      setMaterial("border");
      gl.uniform1i(U.uMode, 0);
      gl.uniform4fv(U.uRect, rectOf(card, dpr));
      gl.uniform1f(U.uBW, bw);
      gl.uniform1f(U.uSlice, BORDER.slice / BORDER.size);
      gl.uniform1f(U.uTileRatio, BORDER.tile / BORDER.slice);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    // the ring and the decals only inside the card's border: on phones the card's
    // contents can scroll behind the border
    let scissor = null;
    if (card) {
      const [cx, cy, cw, ch] = rectOf(card, dpr);
      const b = parseFloat(getComputedStyle(card).borderTopWidth) * dpr;
      scissor = [Math.round(cx + b), Math.round(h - (cy + ch - b)),
                 Math.max(0, Math.round(cw - 2 * b)), Math.max(0, Math.round(ch - 2 * b))];
      gl.uniform1f(U.uBW, b);                 // decals: stone grain at the border's scale
    }
    if (ring && texRing && !settings.ringEdge) {
      gl.bindTexture(gl.TEXTURE_2D, texRing);
      setMaterial("ring");
      gl.uniform1i(U.uMode, 1);
      gl.uniform4fv(U.uRect, rectOf(ring, dpr));
      if (scissor) { gl.enable(gl.SCISSOR_TEST); gl.scissor(...scissor); }
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disable(gl.SCISSOR_TEST);
    }
    drawDecals(dpr, scissor);
    if (!drawOrnament(dpr, scissor)) drawHat(dpr, scissor);
    parallax();
    if (!revealed && pageReady) {               // the card and the lit frame appear together,
      revealed = true;                          // complete; then the scene's transition starts
      canvas.style.opacity = "1";
      document.documentElement.classList.remove("loading", "lit-pending");
      introStart = null;
    }
    requestAnimationFrame(frame);
  }

  // =====================================================================================
  // Gold decals: gold lit like the frame's metal, drawn from page elements. Each gets a
  // mask made on a 2D canvas (R: height, flat-topped with a narrow hard chamfer like the
  // border's edge lines; A: coverage) at its laid-out size,
  // remade when that size, the fonts or the pixel ratio change:
  //   buttons:  an edge line just inside each link button's rounded outline;
  //   title:    a line traced right along the rune heading's glyphs. The glyphs themselves
  //             are drawn from the same layout on a small canvas inside the heading (the
  //             heading's own text turns transparent), so the line can't drift off them:
  //             the browser's own text and a canvas copy of it differ by a pixel or two;
  //   subtitle: the subtitle's own glyphs (its text turns transparent, keeping its shadow).
  // Text is placed glyph by glyph from the browser's own layout (Range rects), so it
  // matches whatever font and fallback the page uses.
  // =====================================================================================
  const decals = [];
  for (const a of document.querySelectorAll(".--buttons-component>.--li>.---a"))
    decals.push({ el: a, kind: "button", set: "goldButtons" });
  for (const [sel, kind, set] of [[".--instance-text01", "outline", "goldTitle"],
                                  [".--instance-text03", "fill", "goldSubtitle"]]) {
    const el = document.querySelector(sel);
    if (el) decals.push({ el, kind, set, glow: kind === "fill" ? 0.7 : 0 });
  }
  {   // the profile's gold edge: the header's foot, and a circle round the avatar
    const el = document.querySelector('.component-wrapper[data-type="image"]');
    if (el && el.querySelector(".avatar")) decals.push({ el, kind: "header", set: "ringEdge" });
  }
  const fontOf = cs => `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  const measureCtx = document.createElement("canvas").getContext("2d");
  function glyphs(el) {               // [{ch, font, x, y (baseline)}], relative to el's box
    const box = el.getBoundingClientRect(), out = [], range = document.createRange();
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node; (node = walker.nextNode());) {
      const cs = getComputedStyle(node.parentElement), text = node.textContent, font = fontOf(cs);
      measureCtx.font = font;
      for (let i = 0; i < text.length;) {
        const len = text.codePointAt(i) > 0xffff ? 2 : 1, ch = text.slice(i, i + len);
        if (ch.trim()) {
          range.setStart(node, i); range.setEnd(node, i + len);
          const r = range.getClientRects()[0];
          if (r && r.width) {
            const m = measureCtx.measureText(ch);
            const asc = m.fontBoundingBoxAscent ?? m.actualBoundingBoxAscent;
            const desc = m.fontBoundingBoxDescent ?? m.actualBoundingBoxDescent;
            out.push({ ch, font, color: cs.color,
                       x: r.left - box.left, y: r.top - box.top + (r.height - (asc + desc)) / 2 + asc });
          }
        }
        i += len;
      }
    }
    return out;
  }
  function buildDecal(d, dpr) {
    const w = d.el.offsetWidth, h = d.el.offsetHeight;
    // CSS px around the element (the avatar hangs half below the header's box)
    const pad = d.kind === "outline" ? 8 : d.kind === "header"
      ? Math.ceil(d.el.querySelector(".avatar").offsetHeight * 0.6) + 4 : 3;
    // the mask is made at 2x or more and mipmapped: on 1x screens a mask at screen size,
    // bevelled, turned small text to mush
    const ss = Math.max(2, dpr);
    const cw = Math.ceil((w + 2 * pad) * ss), ch = Math.ceil((h + 2 * pad) * ss);
    if (cw < 2 || ch < 2) return;
    const crisp = document.createElement("canvas");
    crisp.width = cw; crisp.height = ch;
    const c = crisp.getContext("2d", { willReadFrequently: true });
    c.scale(ss, ss);
    c.translate(pad, pad);
    c.fillStyle = c.strokeStyle = "#fff";
    c.lineJoin = "miter";
    c.miterLimit = 3;
    let soft = 1;                                                 // bevel blur, CSS px
    if (d.kind === "header") {
      const box = d.el.getBoundingClientRect();
      const banner = d.el.querySelector(".--frame") || d.el;
      const fb = banner.getBoundingClientRect(), av = d.el.querySelector(".avatar").getBoundingClientRect();
      const lw = 1.6, y = fb.bottom - box.top - lw / 2;           // just inside the header's foot
      const cx = av.left - box.left + av.width / 2, cy = av.top - box.top + av.height / 2;
      const r = av.width / 2 + lw / 2;                            // hugging the avatar's edge
      c.lineWidth = lw;
      c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke();
      c.globalCompositeOperation = "destination-out";             // the line stops at the circle
      c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fill();
      c.globalCompositeOperation = "source-over";
      c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.stroke();
      soft = 0.35;
    } else if (d.kind === "button") {
      const r = Math.min(h / 2, parseFloat(getComputedStyle(d.el).borderTopLeftRadius) || h / 2);
      const inset = 1.4;
      c.lineWidth = 1.6;
      c.beginPath();
      c.roundRect(inset, inset, w - 2 * inset, h - 2 * inset, Math.max(0, r - inset));
      c.stroke();
      soft = 0.35;
    } else {
      // measured with the page's own text colours showing (they are hidden while lit)
      const html = document.documentElement, hidden = html.classList.contains("lit-gold-title");
      html.classList.remove("lit-gold-title");
      const gs = glyphs(d.el);
      html.classList.toggle("lit-gold-title", hidden);
      if (!gs.length) return;
      const size = parseFloat(getComputedStyle(d.el).fontSize);
      if (d.kind === "outline") {           // a ring: a wide stroke minus the glyphs and a gap
        const lw = Math.max(1.4, size * 0.038);
        c.lineWidth = 2 * lw;                           // a stroke centred on the edge,
        for (const g of gs) { c.font = g.font; c.strokeText(g.ch, g.x, g.y); }
        c.globalCompositeOperation = "destination-out";  // minus the glyph: outside half only
        for (const g of gs) { c.font = g.font; c.fillText(g.ch, g.x, g.y); }
        c.globalCompositeOperation = "source-over";
        soft = lw * 0.18;
        // the glyphs, in their own colours, on a canvas laid over the heading's text
        if (!d.text) {
          d.text = document.createElement("canvas");
          d.text.setAttribute("aria-hidden", "true");
          d.text.style.cssText = "position:absolute;pointer-events:none";
          if (getComputedStyle(d.el).position === "static") d.el.style.position = "relative";
          d.el.append(d.text);
        }
        const t = d.text, tc = t.getContext("2d");
        t.width = Math.ceil((w + 2 * pad) * dpr); t.height = Math.ceil((h + 2 * pad) * dpr);
        Object.assign(t.style, { left: -pad + "px", top: -pad + "px", width: w + 2 * pad + "px", height: h + 2 * pad + "px" });
        tc.scale(dpr, dpr);
        tc.translate(pad, pad);
        for (const g of gs) { tc.font = g.font; tc.fillStyle = g.color; tc.fillText(g.ch, g.x, g.y); }
      } else {
        for (const g of gs) { c.font = g.font; c.fillText(g.ch, g.x, g.y); }
        soft = Math.max(0.4, size * 0.025);
      }
    }
    // R = the coverage blurred (a rounded bevel for the lighting), A = the coverage
    const blurred = document.createElement("canvas");
    blurred.width = cw; blurred.height = ch;
    const b = blurred.getContext("2d", { willReadFrequently: true });
    b.filter = `blur(${(soft * ss).toFixed(2)}px)`;
    b.drawImage(crisp, 0, 0);
    const out = c.getImageData(0, 0, cw, ch), R = b.getImageData(0, 0, cw, ch).data;
    const px = out.data;
    for (let i = 0; i < px.length; i += 4) {
      px[i] = Math.min(255, R[i + 3] * 2.2); px[i + 1] = 0; px[i + 2] = 0;
    }
    if (!d.tex) d.tex = newTexture(gl, null);
    gl.bindTexture(gl.TEXTURE_2D, d.tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, out);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    d.pad = pad; d.w = w; d.h = h;
  }
  function drawDecals(dpr, scissor) {
    document.documentElement.classList.toggle("lit-gold-subtitle", settings.goldSubtitle);
    document.documentElement.classList.toggle("lit-gold-title", settings.goldTitle);
    const fontsReady = !document.fonts || document.fonts.status === "loaded";
    let any = false;
    for (const d of decals) {
      if (!settings[d.set] || !fontsReady) continue;
      const key = `${d.el.offsetWidth}x${d.el.offsetHeight}@${dpr}`;
      if (d.key !== key) { d.key = key; buildDecal(d, dpr); }
      if (!d.tex) continue;
      if (!any) {
        any = true;
        setMaterial("border");
        gl.uniform1i(U.uMode, 2);
        if (scissor) { gl.enable(gl.SCISSOR_TEST); gl.scissor(...scissor); }
      }
      // laid-out size scaled to where it is now (the buttons shrink a little on hover)
      const r = d.el.getBoundingClientRect(), sx = r.width / d.w, sy = r.height / d.h;
      gl.bindTexture(gl.TEXTURE_2D, d.tex);
      gl.uniform1f(U.uDecal, 1 + (d.glow || 0));
      gl.uniform4f(U.uRect, (r.left - d.pad * sx) * dpr, (r.top - d.pad * sy) * dpr,
                   (r.width + 2 * d.pad * sx) * dpr, (r.height + 2 * d.pad * sy) * dpr);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    if (any) { gl.uniform1f(U.uDecal, 0); gl.disable(gl.SCISSOR_TEST); }
  }

  // The avatar as a Christmas bauble (settings.ornament): a shiny ball over the picture
  // with a silver cap and loop; it takes the place of the Santa hat while it is on.
  function drawOrnament(dpr, scissor) {
    const style = settings.ornament === "portrait" && !texAvatar ? 0   // the hat until it loads
      : ORNAMENTS.indexOf(settings.ornament);
    document.documentElement.classList.toggle("lit-ornament", style > 0);
    if (style <= 0 || !ring) return false;
    const fr = ring.getBoundingClientRect();
    const cx = (fr.left + fr.width / 2) * dpr, cy = (fr.top + fr.height / 2) * dpr;
    const r = fr.width * 0.7435 / 2 * dpr;                  // the avatar's circle (as js/seasons.js)
    // js/easter-egg.js shakes the picture: the portrait's painted picture moves with it (the
    // other styles show the real one, which moves by itself); the ball stays put
    const sh = window.avatarShake || { x: 0, y: 0 };
    gl.uniform2f(U.uOrnShake, sh.x * dpr / r, sh.y * dpr / r);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texAvatar);
    gl.uniform1i(U.uTex, 0);
    gl.uniform1i(U.uMode, 4);
    gl.uniform1i(U.uOrnStyle, style);
    gl.uniform3fv(U.uOrnCol, ORNAMENT_COLORS[settings.ornamentColor] || ORNAMENT_COLORS.red);
    gl.uniform4f(U.uImg, cx, cy, r, 0);
    gl.uniform1f(U.uOrnAlpha, settings.ornamentOpacity);
    gl.uniform1f(U.uOrnBlend, settings.ornamentBlend);
    gl.uniform2f(U.uOrnFade, settings.ornamentFadeStart, settings.ornamentFadeEnd);
    gl.uniform2f(U.uOrnFadeAt, settings.ornamentFadeX, settings.ornamentFadeY);
    gl.uniform1i(U.uOrnFollow, settings.ornamentFadeFollow ? 1 : 0);
    gl.uniform1f(U.uOrnHang, settings.ornamentHang * Math.PI / 180);
    gl.uniform4f(U.uRect, cx - r * 1.4, cy - r * 1.4, r * 2.8, r * 2.45);   // room for the hanger
    if (scissor) { gl.enable(gl.SCISSOR_TEST); gl.scissor(...scissor); }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disable(gl.SCISSOR_TEST);
    return true;
  }

  // The Santa hat (js/seasons.js places it, as an image for the static page): drawn here
  // lit, where its image is, once its textures have loaded; the image is then hidden.
  function drawHat(dpr, scissor) {
    const img = document.querySelector(".santa-hat");
    const on = !!(img && texHat && img.style.display !== "none");
    document.documentElement.classList.toggle("lit-hat", on);
    if (!on) return;
    const r = img.getBoundingClientRect();
    const box = [r.left * dpr, r.top * dpr, r.width * dpr, r.height * dpr];
    gl.uniform1i(U.uTex, 0);
    gl.uniform1i(U.uTex2, 1);
    gl.uniform1i(U.uMode, 3);
    gl.uniform4fv(U.uImg, box);
    gl.uniform1f(U.uHatLight, settings.hatLight);
    if (scissor) { gl.enable(gl.SCISSOR_TEST); gl.scissor(...scissor); }
    const layer = (color, shading, rect, bend) => {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, shading);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, color);
      gl.uniform4fv(U.uRect, rect);
      gl.uniform4fv(U.uBend, bend);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    layer(texHat, texHatShading, box, [0, 0, 0, 0]);
    if (texTail) {
      // drawn on a bigger quad, so the swinging tail isn't cut off at the image's edges
      const m = box[2] * 0.3;
      layer(texTail, texTailShading, [box[0] - m, box[1] - m, box[2] + 2 * m, box[3] + 2 * m],
            [HAT_TAIL.x * box[2], HAT_TAIL.y * box[3], (HAT_TAIL.rest + tailSwing()) * Math.PI / 180,
             HAT_TAIL.reach * box[2]]);
    }
    gl.disable(gl.SCISSOR_TEST);
  }

  // The tail's swing, a fixed loop timed to the background video (a 4 s loop of trees in the
  // wind), so it moves with them: out and back against the avatar's circle, a bounce off it,
  // a smaller one, then still. Degrees, > 0 away from the circle.
  function tailSwing() {
    const T = video && video.duration > 0 && isFinite(video.duration) ? video.duration : 4.033;
    const now = video && !video.paused && video.readyState >= 2 ? video.currentTime : performance.now() / 1000;
    const s = (now % T) / T, A = 9;
    const arc = (a, b, amp) => (s >= a && s < b ? amp * Math.sin(Math.PI * (s - a) / (b - a)) : 0);
    return arc(0, 0.55, A) + arc(0.55, 0.75, A * 0.3) + arc(0.75, 0.87, A * 0.08);
  }

  // Phone tilt shifts the banner a little inside its frame (the frame crops it, so it is
  // scaled up just enough to keep its edges hidden).
  const banner = document.querySelector(".--instance-image01 .--frame>img");
  function parallax() {
    if (!banner) return;
    const on = settings.parallax && settings.motion && motion.active;
    const t = on ? `translate(${(-motion.x * 9).toFixed(2)}px, ${(-motion.y * 5).toFixed(2)}px) scale(1.09)` : "";
    if (banner.style.transform !== t) banner.style.transform = t;
  }


  // =====================================================================================
  // Control panel
  // =====================================================================================
  const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\]|.+\.localhost)$/.test(location.hostname) || location.protocol === "file:";
  function panel() {
    if (window.seasons) { settings.season = window.seasons.state.season; settings.hat = window.seasons.state.hat; }
    const p = document.createElement("div");
    p.className = "lit-panel";
    const LABELS = { blackslate: "Black slate", red: "Red paint" };
    const nice = o => LABELS[o] || o[0].toUpperCase() + o.slice(1);
    const select = (label, value, options, set) => {
      const id = "lit-" + label.replace(/\W+/g, "-").toLowerCase();
      return `<label for="${id}">${label}</label><select id="${id}" data-set="${set}">` +
        options.map(o => `<option value="${o}"${o === value ? " selected" : ""}>${nice(o)}</option>`).join("") + "</select>";
    };
    const toggle = (label, set) =>
      `<label class="lit-toggle"><input id="lit-${set}" type="checkbox" data-set="${set}"${settings[set] ? " checked" : ""}> ${label}</label>`;
    // label | number box | slider; the box and the slider stay in step
    const range = (label, set, min, max, step) => {
      const id = "lit-" + set, attrs = `min="${min}" max="${max}" step="${step}" value="${settings[set]}" data-set="${set}"`;
      return `<label for="${id}">${label}</label><input type="number" ${attrs} aria-label="${label}">` +
             `<input id="${id}" type="range" ${attrs}>`;
    };
    // sections, each folding away; which are open is remembered (this browser only)
    let open = { lighting: true };
    try { open = JSON.parse(localStorage.getItem("lit-panel-open")) || open; } catch (e) {}
    const section = (key, title, body) =>
      `<details class="lit-sec" data-sec="${key}"${open[key] ? " open" : ""}><summary>${title}</summary>` +
      `<div class="lit-grid">${body}</div></details>`;
    const toggles = (...t) => `<div class="lit-toggles">${t.join("")}</div>`;
    p.innerHTML =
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
        (window.seasons ? select("Season", window.seasons.state.season, ["none", "winter", "fall"], "season") : "") +
        (window.seasons ? toggles(toggle("Santa hat", "hat")) : "") +
        range("Hat light", "hatLight", 0, 2.5, 0.05) +
        select("Ornament", settings.ornament, ORNAMENTS, "ornament") +
        // the per-style tuning tool: only when running locally (the values go into the code)
        (LOCAL ? `<div class="lit-buttons lit-orn-tools"><button type="button" data-orn="-1">◀ Prev style</button>` +
          `<button type="button" data-orn="1">Next style ▶</button>` +
          `<button type="button" data-orn-copy>Copy defaults</button>` +
          `<button type="button" data-orn-reset>Reset style</button>` +
          `<small data-orn-note>Changes below are saved for the style shown.</small></div>` : "") +
        select("Ornament colour", settings.ornamentColor, Object.keys(ORNAMENT_COLORS), "ornamentColor") +
        range("Ornament opacity", "ornamentOpacity", 0, 1.2, 0.02) +
        range("Hanger tilt°", "ornamentHang", -90, 90, 1) +
        `<small>Fade: portrait, the ball's colour over the picture; others, the ball over the real picture</small>` +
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
      `<div class="lit-buttons"><a href="${window.route ? window.route.staticUrl : "static/"}">Static version</a></div>`;
    p.addEventListener("toggle", e => {
      const sec = e.target.dataset && e.target.dataset.sec;
      if (!sec) return;
      open[sec] = e.target.open;
      try { localStorage.setItem("lit-panel-open", JSON.stringify(open)); } catch (err) {}
    }, true);
    p.addEventListener("input", e => {
      const key = e.target.dataset.set;
      if (!key) return;
      let value;
      if (e.target.type === "range" || e.target.type === "number") {
        value = parseFloat(e.target.value);
        if (isNaN(value)) return;                      // half-typed number
        value = Math.min(parseFloat(e.target.max), Math.max(parseFloat(e.target.min), value));
        for (const other of p.querySelectorAll(`[data-set="${key}"]`)) if (other !== e.target) other.value = value;
      } else {
        value = e.target.type === "checkbox" ? e.target.checked : e.target.value;
      }
      const [a, b] = key.split(".");
      if (b) settings[a][b] = value; else settings[a] = value;
      if (key === "camera") setCamera(value);
      if (key === "ornament") { applyOrnament(value); syncInputs(); }
      else tuneOrnament(key, value);
      if ((key === "season" || key === "hat") && window.seasons) window.seasons.set({ [key]: value });
      if (key === "cameraBlur" && cam.stream) styleCamera();
      if (key === "cameraFacing" && settings.camera) { setCamera(false); setCamera(true); }
    });
    syncPanel = () => { for (const el of p.querySelectorAll("input[type=checkbox][data-set]")) el.checked = !!settings[el.dataset.set]; };
    // every control from settings (after a style's settings are applied)
    function syncInputs() {
      for (const el of p.querySelectorAll("[data-set]")) {
        const [a, b] = el.dataset.set.split(".");
        const v = b ? settings[a][b] : settings[a];
        if (el.type === "checkbox") el.checked = !!v; else if (v !== undefined) el.value = v;
      }
    }
    const ornNote = p.querySelector("[data-orn-note]");
    const note = text => { if (ornNote) ornNote.textContent = text; };
    p.addEventListener("click", e => {
      const step = e.target.closest("[data-orn]");
      if (step) {
        const styles = ORNAMENTS.slice(1);
        const i = styles.indexOf(settings.ornament);
        settings.ornament = styles[(i + +step.dataset.orn + styles.length) % styles.length];
        if (window.seasons && !window.seasons.state.hat) { settings.hat = true; window.seasons.set({ hat: true }); }
        applyOrnament(settings.ornament);
        syncInputs();
        note(`Tuning: ${settings.ornament}`);
      } else if (e.target.closest("[data-orn-copy]")) {
        const all = Object.fromEntries(ORNAMENTS.slice(1).map(st => [st, Object.fromEntries(
          ORNAMENT_KEYS.map(k => [k, ornamentSettings(st)[k]]).filter(([k, v]) => v !== ornamentBase[k]))]));
        const text = "const ORNAMENT_DEFAULTS = " + JSON.stringify(all, null, 2) + ";";
        console.log(text);
        (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject())
          .then(() => note("Copied (also in the console)."),
                () => note("Couldn't copy: it's in the console."));
      } else if (e.target.closest("[data-orn-reset]")) {
        delete ornamentTuned[settings.ornament];
        try { localStorage.setItem("lit-ornament-tuned", JSON.stringify(ornamentTuned)); } catch (err) {}
        applyOrnament(settings.ornament);
        syncInputs();
        note(`${settings.ornament}: back to the defaults in the code.`);
      }
    });
    p.querySelector("[data-close]").addEventListener("click", () => { p.hidden = true; });
    p.querySelector("[data-replay]").addEventListener("click", () => { introStart = null; introFrom = null; });
    p.querySelector("[data-reset]").addEventListener("click", () => {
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
      html.lit.lit-gold-title .--instance-text01, html.lit.lit-gold-title .--instance-text01 * { color: transparent !important }
      html.lit:not(.lit-gold-title) .--instance-text01>canvas { display: none }
      html.lit .--site-main .--container-component.--instance-container02 { border-image: none !important }`;
    document.head.append(style);
    // Hidden unless the URL has the "panel" flag (/lit/#panel, ?lit&panel); L shows/hides it.
    p.hidden = !(window.route ? window.route.flags.has("panel") : /[?&#]panel/.test(location.href));
    addEventListener("keydown", e => {
      if (e.key.toLowerCase() !== "l" || e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^(input|select|textarea)$/i.test(e.target.tagName) || e.target.isContentEditable) return;
      p.hidden = !p.hidden;
    });
    // Phones have no L key: 6 quick taps on the page (not on a link or a control) show/hide it.
    const taps = [];
    addEventListener("pointerdown", e => {
      if (e.target.closest("a, button, input, select, label, .lit-panel, .avatar-frame")) return;
      const now = performance.now();
      taps.push(now);
      while (taps.length && now - taps[0] > 2500) taps.shift();
      // toggled a moment later, so this tap's click doesn't land on the panel as it appears
      if (taps.length >= 6) {
        taps.length = 0;
        streakEnd = now + 1200;
        // quick taps select words (and Android shows its Copy/Search bar), so clear any
        // selection now and again once the taps have settled
        const unselect = () => getSelection().removeAllRanges();
        unselect();
        setTimeout(() => { p.hidden = !p.hidden; unselect(); }, 400);
        setTimeout(unselect, 900);
      }
    }, { passive: true });
    // no selecting text in the middle of a tap streak (3+ quick taps) or just after it
    let streakEnd = 0;
    addEventListener("selectstart", e => {
      if (taps.length >= 3 || performance.now() < streakEnd) e.preventDefault();
    });
    document.body.append(p, ballDot);
    clock = p.querySelector("[data-clock]");
  }

  Promise.all([loadImage(BORDER.src), loadImage(RING.src)]).then(([b, r]) => {
    texBorder = newTexture(gl, b);   // no mipmaps: its 9-slice repeats would show seams
    texRing = newTexture(gl, r, gl.LINEAR, true);
    // the hat: not needed to start; drawn once both have loaded
    Promise.all([HAT.color, HAT.shading, HAT.tailColor, HAT.tailShading].map(loadImage)).then(([c, s, tc, ts]) => {
      texHatShading = newTexture(gl, s, gl.LINEAR, true);
      texTail = newTexture(gl, tc, gl.LINEAR, true);
      texTailShading = newTexture(gl, ts, gl.LINEAR, true);
      texHat = newTexture(gl, c, gl.LINEAR, true);
    }).catch(() => {});
    const av = document.querySelector(".avatar-frame .avatar");     // for the portrait bauble
    if (av) loadImage(av.currentSrc || av.src).then(i => { texAvatar = newTexture(gl, i, gl.LINEAR, true); }).catch(() => {});
    document.body.append(canvas, guides);
    panel();
    if (window.route && window.route.flags.has("camera")) { settings.camera = true; syncPanel(); setCamera(true); }   // #camera
    document.documentElement.classList.add("lit");   // hide the static ring and border
    // the card and the canvas are shown together by frame() once everything has loaded
    if (video) loadImage(SKY_MASK).then(initNight).catch(e => { bgBroken = true; console.warn("lit.js: no sky mask, no night mode", e); });
    requestAnimationFrame(frame);
  }).catch(e => { console.warn("lit.js: textures failed, keeping the static version", e); giveUp(); });
})();
