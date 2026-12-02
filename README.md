# Natt's Links

My social links page, with live lighting on the frame and some other stuff.

**Site:** [durrgon.github.io/links](https://durrgon.github.io/links/)

---

Hit me up if you'd like me to design one for you. :P

Press L to open the debug panel to play with lighting and all the settings (holidays, experimental features, debug stuff, etc.)

## How the lighting works

The frame looks 3D, but they're actually flat images generated from blender lit by a WebGL2 shader.

1. Mask images mark the runes, carved lines and frame shape.
2. The shader turns the masks into bumps and grooves.
3. Lights come from bright spots in the background video, or from the sun and moon.
4. Each pixel is lit by which way it faces and what it's made of, stone or metal.

The code is in `js/lit.js`. Without WebGL2 or JavaScript, you get the static images.

## License

Copyright (c) 2026 Nattfödd (Durrgon)

You may use, change and share any part of the code in `js/` and `scripts/`, so long as you:

- Give credit somewhere visible to users, such as a footer, credits page or README.
- Link to https://github.com/Durrgon/links or my Bluesky in that credit.
- Keep this license text with any source code you share.

Example credit: "Uses code by Nattfödd (github.com/Durrgon/links)", or a link to my bsky or something.

This license covers code only. The art, avatar, banner, video, fonts and icons are not included, and some belong to other people.

The code is provided as is, with no warranty. The author is not liable for any problems from using it.
