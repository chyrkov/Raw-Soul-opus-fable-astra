# RAWSOUL · Astra 6.3

Night Shift is a first-person WebGL 2 boutique. Astra keeps the Fable 5.2 floor plan and gameplay and has a separate visual design and source tree. It shares the repository's Vite setup, Three.js dependency, CC0 Poly Haven textures and HDR environments. The other versions can be run independently.

## Design

- The opening display in `src/world/campaign.js` cycles through all ten products. Use the on-screen arrows or the left and right arrow keys before entering.
- `src/world/atelier.js` creates the fabric surfaces, seams, labels and hardware from garment patterns. The window and product studio use higher-resolution meshes. Accessories and shelf displays are in `src/world/garments.js`.
- `src/world/gallery.js` builds the illuminated aisle and furniture. `src/world/installation.js` adds fitting lights and drives the hidden projection from the music clock.
- The studio has front, back and close-up presets. Drag to resume free rotation. The colour picker and bag use 27 WebP renders of the studio models in `src/ui/thumbs/`. Each file is named after its product key and colour key.

## Run locally

From the repository root, install the locked dependencies with `npm ci` if needed. Run `npm run dev`, then open `/astra-6.3/` on the printed server URL. Use `npm run build` and `npm run preview` to check a production build. Serving only the version folder would omit the shared assets.

Click **Enter Store** to start the score and entrance animation. On desktop click again to walk. Use WASD or the arrows to move, Shift to run, the mouse to look, and E or click to inspect. Press C for the cart, M for sound, I to invert look, and Escape to pause. In browsers without pointer lock, drag to look and click directly on products. On touch screens use the left joystick, drag elsewhere to look, and tap to inspect. Pinch or scroll in the viewer to zoom.

Desktop starts on high quality. Phones start on low. Append `?q=medium`, `?q=low` or `?q=high` to lock the rendering tier. A hardware-accelerated browser is recommended. Browsers can defer sound after wheel entry until a click or keypress.

## Sound and state

The score in `src/score.js` plays at 76 BPM. It uses synthesized glass tones, a filtered delay, a bass voice and percussion. The pad, room ambience, rain, fluorescent hum, coins and 122 BPM dance sequence live in `src/audio.js`. All sound is generated locally through Web Audio.

This is a fictional checkout. The cart, mute and invert preferences share the existing RAWSOUL storage keys on this origin. Balance, outfits and discoveries reset on reload. No payment or order is transmitted.

## Checks

From the repository root, run `node --test astra-6.3/tests/store.test.js` to check cart persistence, wallet, wardrobe, quality, audio cues and colour previews.
