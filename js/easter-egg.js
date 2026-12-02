// Easter egg: three quick clicks on the avatar make it shake; three more stop it.
// Ignores reduced motion on purpose, since it has to be asked for.
(() => {
  "use strict";
  const SCALE = 1;          // the picture's size while shaking (1: as it is)
  const REACH = 0.08;       // how far it can jump, as a share of its radius
  const start = () => {
    const frame = document.querySelector(".avatar-frame");
    const pic = frame && frame.querySelector(".avatar");
    if (!pic) return;
    let on = false, last = 0, taps = [];

    function shake(time) {
      if (!on) {
        Object.assign(pic.style, { transform: "", clipPath: "", filter: "", borderRadius: "" });
        window.avatarShake = null;
        return;
      }
      if (time - last > 28) {                   // a new jolt every couple of frames
        last = time;
        const w = pic.offsetWidth, h = pic.offsetHeight;
        const reach = REACH * Math.min(w, h) / 2;
        const a = Math.random() * Math.PI * 2, d = reach * (0.35 + 0.65 * Math.random());
        const dx = Math.cos(a) * d, dy = Math.sin(a) * d;
        window.avatarShake = { x: dx, y: dy };   // js/lit.js shakes the Christmas bauble with it
        // Keep the clip circle still while the picture moves.
        const r = Math.min(w, h) / 2 / SCALE;
        const cx = w / 2 - dx / SCALE, cy = h / 2 - dy / SCALE;
        Object.assign(pic.style, {
          borderRadius: "0",
          transform: `translate(${dx.toFixed(2)}px, ${dy.toFixed(2)}px) scale(${SCALE})`,
          clipPath: `circle(${r.toFixed(2)}px at ${cx.toFixed(2)}px ${cy.toFixed(2)}px)`,
          filter: `blur(${(Math.random() * 0.35).toFixed(2)}px)`,
        });
      }
      requestAnimationFrame(shake);
    }

    frame.addEventListener("pointerdown", e => {
      if (e.button > 0) return;
      e.preventDefault();                       // quick clicks would select text
      const now = performance.now();
      taps = taps.filter(t => now - t < 650);
      taps.push(now);
      if (taps.length < 3) return;
      taps = [];
      on = !on;
      requestAnimationFrame(shake);
    });
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
