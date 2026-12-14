# Testing report — Resurgence 0.2

## Passed checks
- Extracted the complete game `<script type="module">` from the updated `index.html`.
- Ran `node --check` on that module: PASS (JavaScript parses).
- Confirmed exact repository paths for local Three.js r159 ESM, FBXLoader, SkeletonUtils, fflate, NURBSCurve and NURBSUtils were committed.
- Verified GitHub fetch can retrieve the updated `index.html` from the main branch.
- Checked the redesigned menu layout in a 1440×900 headless browser using an inline UI test variant.

## Known testing constraints
- This test environment cannot create a WebGL context in Chromium (software rendering failed). A full rendered-scene visual comparison is therefore **not verified**.
- No Meta Quest headset is attached; WebXR gameplay and frame rate were **not tested**.
- The original 3D art pack and audio files are **not uploaded to GitHub**. Real FBX rigging, model grips, texture binding, procedural-to-FBX transition and spatial audio with original MP3 files are **not tested**.
- GitHub Pages deployment depends on the repository's Pages settings; live deployment status has not been confirmed.
- Runtime performance and gameplay scenarios require a real desktop browser with WebGL and a Quest browser.

## Manual acceptance checklist
1. Enable GitHub Pages and open its HTTPS URL.
2. Confirm **START SURVIVAL** enters the game without a 404 failure screen.
3. Test movement, sprint, jump, aiming and both camera modes.
4. Confirm zombie fallback enemies spawn, move, take damage, die, and trigger new waves.
5. Try mystery box, weapon switching, reload interruption, doors and barricades.
6. Press P to change graphics, exposure, volume and flash accessibility, then resume.
7. Restart mid-wave using R and check for errors.
8. Verify models and audio once their binary assets are uploaded.
9. Test Quest VR enter/exit/controller inputs separately and profile its refresh rate.

Do not claim the build is bug-free or fully validated until the manual checks pass.

## Additional startup regression check
- In a headless Chromium test with the WebGL renderer substituted by a no-op mock and all optional art/audio requests unavailable, **START SURVIVAL** reached `Survival ready. First wave approaching.` after the 2-second asset-probe deadlines.
- Confirmed `#hud` became visible, the first wave was initialised and the status switched to `STANDALONE ART MODE`.
- No JavaScript page exceptions were reported in that simulated-renderer startup test. This is **not** a real WebGL rendering or performance test.
