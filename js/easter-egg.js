// Easter egg: three quick clicks on the avatar make it shake; three more stop it.
// Ignores reduced motion on purpose, since it has to be asked for.
(() => {
    "use strict";
    const SCALE = 1;          // the picture's size while shaking (1: as it is)
    const REACH = 0.08;       // how far it can jump, as a share of its radius

    const start = () => {
        const frame = document.querySelector(".avatar-frame");
        const picture = frame && frame.querySelector(".avatar");

        if (!picture) return;
        let isShaking = false;
        let lastJolt = 0;
        let recentTaps = [];

        function shake(time) {
            if (!isShaking) {
                Object.assign(picture.style, { transform: "", clipPath: "", filter: "", borderRadius: "" });
                window.avatarShake = null;
                return;
            }
            if (time - lastJolt > 28) {                   // a new jolt every couple of frames
                lastJolt = time;
                const width = picture.offsetWidth;
                const height = picture.offsetHeight;
                const reach = REACH * Math.min(width, height) / 2;
                const angle = Math.random() * Math.PI * 2;
                const distance = reach * (0.35 + 0.65 * Math.random());
                const offsetX = Math.cos(angle) * distance;
                const offsetY = Math.sin(angle) * distance;

                window.avatarShake = { x: offsetX, y: offsetY };   // js/lit.js shakes the Christmas bauble with it

                // Keep the clip circle still while the picture moves.
                const clipRadius = Math.min(width, height) / 2 / SCALE;
                const clipX = width / 2 - offsetX / SCALE;
                const clipY = height / 2 - offsetY / SCALE;

                Object.assign(picture.style, {
                    borderRadius: "0",
                    transform: `translate(${offsetX.toFixed(2)}px, ${offsetY.toFixed(2)}px) scale(${SCALE})`,
                    clipPath: `circle(${clipRadius.toFixed(2)}px at ${clipX.toFixed(2)}px ${clipY.toFixed(2)}px)`,
                    filter: `blur(${(Math.random() * 0.35).toFixed(2)}px)`,
                });
            }
            requestAnimationFrame(shake);
        }

        frame.addEventListener("pointerdown", event => {
            if (event.button > 0) return;
            event.preventDefault();                       // quick clicks would select text
            const now = performance.now();

            recentTaps = recentTaps.filter(tapTime => now - tapTime < 650);
            recentTaps.push(now);
            if (recentTaps.length < 3) return;
            recentTaps = [];
            isShaking = !isShaking;
            requestAnimationFrame(shake);
        });
    };

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
    else start();
})();
