// Snow (winter), blowing leaves (fall) and the Santa hat (December).
// Flags: #fall, #nosnow, #hat, #nohat.
(() => {
    "use strict";

    // --- Variables ---
    const flags = window.route ? window.route.flags : new Set();
    const isDecember = new Date().getMonth() === 11;
    const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const snowLayers = [];
    const sprites = [];

    let frameEl = null;
    let hatKey = "";
    let canvasWidth = 0;
    let canvasHeight = 0;
    let lastTime = 0;
    let hasDrawn = true;
    let snowMade = false;
    let leaves = [];
    let nextGust = 0;

    // drawn at half resolution: cheaper, and softer anyway
    const SCALE = 0.5;

    // The head's place in the hat image (from make_santa_hat.py).
    const HAT_HEAD = { x: 0.7453, y: 1.1664, r: 0.5358 };
    const HAT_ASPECT = 440 / 350;

    // Far to near.
    const SNOW = [
        { tile: 420, n: 36, r: [2, 3.6], a: [0.35, 0.6], soft: 0.55, speed: 16, sway: [8, 7], tilt: 4 },
        { tile: 560, n: 20, r: [4.5, 7], a: [0.45, 0.75], soft: 0.65, speed: 27, sway: [14, 9], tilt: 9 },
        { tile: 760, n: 9, r: [8, 13], a: [0.5, 0.8], soft: 0.8, speed: 40, sway: [22, 11], tilt: 15 },
    ];

    // Leaf shapes, drawn once per colour.
    const LEAF_COLOURS = ["#d8402a", "#ec5a22", "#f47a24", "#f6a12e", "#c4471f", "#e2662a"];
    const SHAPES = {
        maple(leafContext) {   // five lobes
            const points = [];

            leafContext.beginPath();
            for (let i = 0; i <= 10; i++) {
                const angle = -Math.PI / 2 + (i / 10) * Math.PI * 2;
                const lobe = i % 2 === 0 ? 1 : 0.48;
                const squash = i === 5 ? 0.3 : 1;            // the notch for the stem
                points.push([Math.cos(angle) * 30 * lobe * squash, Math.sin(angle) * 30 * lobe * squash]);
            }
            leafContext.moveTo(...points[0]);
            for (let i = 1; i < points.length; i++) {
                const [previousX, previousY] = points[i - 1];
                const [x, y] = points[i];
                leafContext.quadraticCurveTo((previousX + x) / 2 * 1.15, (previousY + y) / 2 * 1.15, x, y);
            }
            leafContext.closePath();
        },

        oval(leafContext) {
            leafContext.beginPath();
            leafContext.moveTo(0, -32);
            leafContext.bezierCurveTo(22, -18, 22, 18, 0, 30);
            leafContext.bezierCurveTo(-22, 18, -22, -18, 0, -32);
            leafContext.closePath();
        },

        birch(leafContext) {   // pointed, a little lopsided
            leafContext.beginPath();
            leafContext.moveTo(0, -30);
            leafContext.bezierCurveTo(16, -14, 20, 10, 2, 28);
            leafContext.bezierCurveTo(-18, 12, -18, -12, 0, -30);
            leafContext.closePath();
        },
    };

    const randomBetween = (low, high) => low + Math.random() * (high - low);
    const randomItem = list => list[Math.floor(randomBetween(0, list.length))];

    // Phone tilt: nearer leaves shift more.
    const tiltShift = depth => {
        const phoneMotion = window.litMotion;
        return phoneMotion && phoneMotion.active ? [phoneMotion.x * 14 * depth, phoneMotion.y * 10 * depth] : [0, 0];
    };

    const snowStyle = makeElement("style", { textContent: `
        @keyframes snow-fall { from { transform: translateY(0) } to { transform: translateY(var(--tile)) } }
        @keyframes snow-sway {
            from { transform: translateX(calc(-1 * var(--sway))) }
            to { transform: translateX(var(--sway)) }
        }
        @media (prefers-reduced-motion: reduce) { .--site-bg [style*="snow-"] { animation: none !important } }`
    });

    const hatImage = makeElement("img", {
        src: "images/santa-hat.webp",
        className: "santa-hat",
        alt: "",
        ariaHidden: "true",
        draggable: false,
        style: {
            position: "fixed",
            left: "0",
            top: "0",
            pointerEvents: "none",
            zIndex: "12",
            display: "none",
            filter: "saturate(.8) drop-shadow(0 2px 2px rgba(0,0,0,.45))",
            transformOrigin: "0 0",
        },
    });

    const canvas = makeElement("canvas", {
        ariaHidden: "true",
        style: {
            position: "absolute",
            left: "0",
            top: "0",
            width: "100%",
            height: "100%",
            pointerEvents: "none",
            zIndex: "3",
            opacity: "0",
            transition: "opacity .5s ease-out",
        },
    });

    const snow = makeElement("div", {
        ariaHidden: "true",
        style: {
            position: "absolute",
            inset: "0",
            overflow: "hidden",
            pointerEvents: "none",
            zIndex: "3",
            display: "none",
            opacity: "0",          // faded in once the background is up
            transition: "opacity .5s ease-out",
        },
    });

    // These need variables from above.
    const isFall = flags.has("fall");
    const state = {
        leaves: isFall,
        snow: !isFall && !flags.has("nosnow"),   // winter for now
        hat: !flags.has("nohat") && (flags.has("hat") || isDecember),
    };

    const context = canvas.getContext("2d");

    // A new element with these properties and styles (CSS variables still need setProperty).
    function makeElement(tag, { style, ...properties }) {
        const element = Object.assign(document.createElement(tag), properties);

        Object.assign(element.style, style);
        return element;
    }

    // --- Santa hat ---
    function placeHat() {
        const isVisible = state.hat && frameEl && !document.documentElement.classList.contains("loading");

        hatImage.style.display = isVisible ? "block" : "none";
        if (!isVisible) return;

        // Use the frame, so the hat ignores the easter egg shake.
        const frameBox = frameEl.getBoundingClientRect();
        const radius = frameBox.width * 0.7435 / 2;
        const centreX = frameBox.left + frameBox.width / 2;
        const centreY = frameBox.top + frameBox.height / 2;
        const hatWidth = radius / HAT_HEAD.r;
        const hatHeight = hatWidth / HAT_ASPECT;
        const x = centreX - HAT_HEAD.x * hatWidth;
        const y = centreY - HAT_HEAD.y * hatHeight;
        const key = `${hatWidth.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`;

        if (key === hatKey) return;
        hatKey = key;
        hatImage.style.width = hatWidth + "px";
        hatImage.style.transform = `translate(${x}px, ${y}px)`;
    }

    // --- Snow and leaves ---

    // Seeded random (mulberry32), so the flakes are the same every visit.
    function seeded(seed) {
        return () => {
            seed = (seed + 0x6d2b79f5) | 0;
            let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
            mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
            return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
        };
    }

    function snowTile(layer, nextRandom) {
        const tileCanvas = document.createElement("canvas");
        const tileSize = layer.tile;
        const tileContext = tileCanvas.getContext("2d");

        tileCanvas.width = tileCanvas.height = tileSize;

        for (let i = 0; i < layer.n; i++) {
            const flakeX = nextRandom() * tileSize;
            const flakeY = nextRandom() * tileSize;
            const flakeRadius = layer.r[0] + nextRandom() * (layer.r[1] - layer.r[0]);
            const opacity = layer.a[0] + nextRandom() * (layer.a[1] - layer.a[0]);

            // Repeat across the edges, so tiles have no seams.
            for (const tileOffsetX of [-tileSize, 0, tileSize]) for (const tileOffsetY of [-tileSize, 0, tileSize]) {
                const centreX = flakeX + tileOffsetX;
                const centreY = flakeY + tileOffsetY;
                const isOutside = centre => centre < -flakeRadius || centre > tileSize + flakeRadius;

                if (isOutside(centreX) || isOutside(centreY)) continue;
                const gradient = tileContext.createRadialGradient(centreX, centreY, 0, centreX, centreY, flakeRadius);

                gradient.addColorStop(0, `rgba(255,255,255,${opacity})`);
                gradient.addColorStop(1 - layer.soft * 0.6, `rgba(255,255,255,${opacity * 0.7})`);
                gradient.addColorStop(1, "rgba(255,255,255,0)");
                tileContext.fillStyle = gradient;
                tileContext.fillRect(centreX - flakeRadius, centreY - flakeRadius, flakeRadius * 2, flakeRadius * 2);
            }
        }

        return tileCanvas.toDataURL();
    }

    function makeSnow() {
        const nextRandom = seeded(20261124);

        if (snowMade) return;
        snowMade = true;

        SNOW.forEach((layer, i) => {
            const [swayDistance, swaySeconds] = layer.sway;
            const side = `-${swayDistance + 20}px`;
            const fallSeconds = (layer.tile / layer.speed).toFixed(2);
            const tileImage = snowTile(layer, nextRandom);

            const tilt = makeElement("div", {
                style: {
                    position: "absolute",
                    inset: "0",
                },
            });

            const sway = makeElement("div", {
                style: {
                    position: "absolute",
                    inset: "0",
                    animation: `snow-sway ${swaySeconds}s ease-in-out ${-i * 2.3}s infinite alternate`,
                },
            });

            const fall = makeElement("div", {
                style: {
                    position: "absolute",
                    left: side,
                    right: side,
                    top: `-${layer.tile}px`,
                    bottom: "0",
                    background: `url(${tileImage}) 0 0 / ${layer.tile}px ${layer.tile}px repeat`,
                    animation: `snow-fall ${fallSeconds}s linear infinite`,
                },
            });

            sway.style.setProperty("--sway", `${swayDistance}px`);
            fall.style.setProperty("--tile", `${layer.tile}px`);
            sway.append(fall);
            tilt.append(sway);
            snow.append(tilt);
            snowLayers.push({ el: tilt, tilt: layer.tilt, key: "" });
        });
    }

    // Phone tilt: nearer layers shift more.
    function tiltSnow() {
        const phoneMotion = window.litMotion;
        const isTilting = phoneMotion && phoneMotion.active;

        for (const snowLayer of snowLayers) {
            const shift = (amount, strength) => (amount * snowLayer.tilt * strength).toFixed(1) + "px";
            const transform = isTilting ? `translate(${shift(phoneMotion.x, 1)}, ${shift(phoneMotion.y, 0.7)})` : "";

            if (transform !== snowLayer.key) {
                snowLayer.key = transform;
                snowLayer.el.style.transform = transform;
            }
        }
    }

    function gust(now) {
        const direction = Math.random() < 0.5 ? 1 : -1;
        const leafCount = 1 + Math.floor(Math.random() * 3);

        for (let i = 0; i < leafCount; i++) {
            const depth = randomBetween(0.45, 1);

            leaves.push({
                delay: now + randomBetween(0, 1600),
                x: direction > 0 ? -60 : canvasWidth + 60, y: randomBetween(canvasHeight * 0.05, canvasHeight * 0.65),
                vx: direction * randomBetween(70, 150) * (0.6 + 0.6 * depth), vy: randomBetween(12, 40),
                size: randomBetween(16, 30) * (0.7 + 0.5 * depth), z: depth,
                spin: randomBetween(-2.2, 2.2), rot: randomBetween(0, 6.3),
                flip: randomBetween(0, 6.3), flipSpeed: randomBetween(1.5, 4),
                flutter: randomBetween(14, 40), freq: randomBetween(0.8, 1.8), phase: randomBetween(0, 7),
                sprite: randomItem(sprites),
            });
        }
        nextGust = now + randomBetween(8000, 25000);
    }

    function draw(time) {
        const deltaSeconds = Math.min(0.05, Math.max(0, (time - (lastTime || time)) / 1000));
        const width = canvas.clientWidth;
        const height = canvas.clientHeight;
        const seconds = time / 1000;

        lastTime = time;

        if (width !== canvasWidth || height !== canvasHeight) {
            canvasWidth = width;
            canvasHeight = height;
            canvas.width = Math.max(1, Math.round(canvasWidth * SCALE));
            canvas.height = Math.max(1, Math.round(canvasHeight * SCALE));
        }

        context.setTransform(SCALE, 0, 0, SCALE, 0, 0);

        // nothing to clear between gusts
        if (hasDrawn) context.clearRect(0, 0, canvasWidth, canvasHeight);

        hasDrawn = false;
        if (state.leaves && !reduceMotion) {
            // the first one fairly soon
            if (!nextGust) nextGust = time + randomBetween(1500, 5000);
            if (time > nextGust) gust(time);

            leaves = leaves.filter(leaf => leaf.x > -120 && leaf.x < canvasWidth + 120 && leaf.y < canvasHeight + 120);

            for (const leaf of leaves) {
                const [shiftX, shiftY] = tiltShift(leaf.z);
                const leafSize = leaf.size;

                if (time < leaf.delay) continue;
                leaf.x += leaf.vx * deltaSeconds;
                leaf.y += (leaf.vy + Math.sin(seconds * leaf.freq * 6.28 + leaf.phase) * leaf.flutter) * deltaSeconds;
                leaf.rot += leaf.spin * deltaSeconds;
                leaf.flip += leaf.flipSpeed * deltaSeconds;
                const turn = Math.cos(leaf.flip);              // 3D flip: thin when edge-on

                context.save();
                context.globalAlpha = 0.75 + 0.25 * leaf.z;
                context.translate(leaf.x + shiftX, leaf.y + shiftY);
                context.rotate(leaf.rot);
                context.scale(Math.max(0.12, Math.abs(turn)), 1);
                context.filter = turn < 0 ? "brightness(.7)" : "none";   // the back is darker
                context.drawImage(leaf.sprite, -leafSize, -leafSize, leafSize * 2, leafSize * 2);
                context.restore();
                hasDrawn = true;
            }
        }

        context.globalAlpha = 1;
    }

    function frame(time) {
        placeHat();
        if (state.leaves) draw(time);
        if (state.snow) tiltSnow();
        requestAnimationFrame(frame);
    }

    function set(opts) {
        Object.assign(state, opts);
        hatKey = "";
        canvas.style.display = state.leaves ? "block" : "none";
        snow.style.display = state.snow ? "block" : "none";
        if (state.snow) makeSnow();
        if ("leaves" in opts) {          // start over, but not when only the snow or hat changes
            leaves = [];
            nextGust = 0;
            context.clearRect(0, 0, canvas.width, canvas.height);
            hasDrawn = false;
        }
    }

    // Draw the leaf images.
    for (const shape of Object.values(SHAPES)) for (const colour of LEAF_COLOURS) {
        const sprite = document.createElement("canvas");
        const spriteContext = sprite.getContext("2d");
        const gradient = spriteContext.createLinearGradient(-30, -30, 30, 30);

        sprite.width = sprite.height = 72;
        spriteContext.translate(36, 36);
        shape(spriteContext);
        gradient.addColorStop(0, colour);
        gradient.addColorStop(1, "#7a2a10");
        spriteContext.fillStyle = colour;
        spriteContext.fill();
        spriteContext.globalAlpha = 0.45;
        spriteContext.fillStyle = gradient;
        spriteContext.fill();
        spriteContext.globalAlpha = 0.5;                       // midrib and stem
        spriteContext.strokeStyle = "#4a1708";
        spriteContext.lineWidth = 1.6;
        spriteContext.beginPath();
        spriteContext.moveTo(0, -24);
        spriteContext.lineTo(0, 34);
        spriteContext.stroke();
        sprites.push(sprite);
    }

    window.seasons = { state, set };

    function start() {
        const background = document.querySelector(".--site-bg");

        frameEl = document.querySelector(".avatar-frame");
        if (background) background.append(snow, canvas);

        // Wait for the background.
        Promise.resolve(window.bgReady).then(() => { snow.style.opacity = canvas.style.opacity = "1"; });
        document.head.append(snowStyle);
        document.body.append(hatImage);
        set({});
        requestAnimationFrame(frame);
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
    else start();
})();
