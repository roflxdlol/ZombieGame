# THE OUTBREAK — RESURGENCE
North Devon College: The Outbreak is a single-player browser zombie-survival game built with Three.js, including desktop and experimental WebXR controls.

## Play the game
**Use HTTPS / HTTP, never open `index.html` using `file://`.** For GitHub Pages:
1. Open **Settings → Pages** in this repository.
2. Set Source to **Deploy from a branch**, select **main** and **/(root)**, then Save.
3. Open **https://roflxdlol.github.io/ZombieGame/** after GitHub Pages publishes it.
4. Click **START SURVIVAL**.

Or run locally from the repository root:
```bash
python -m http.server 8000
```
Then visit http://localhost:8000/ . The local server is for desktop testing, not Quest VR; WebXR requires a supported secure origin and headset.

## Fixed missing-asset startup issue
The earlier build stopped at the first missing `audio/room1-1.mp3` or FBX asset. The game now checks optional asset-pack files, starts without the 48 audio files, and uses procedural rain/wind audio, infected enemies and a third-person survivor when the FBX pack is absent. Missing optional models no longer block the start button. The scene uses procedural concrete until the original texture packs are added.

**All required Three.js r159 modules are now served locally** from `vendor/` instead of relying on jsDelivr. The entire website can load without a CDN.

## Controls
WASD move; mouse aim/look; Shift sprint; Space jump; left-click attack; 1–5 weapon selection; Q reload; V first/third person; E interact/repair; B barricade; U/F upgrade or buy ammo near the mystery crate; R restart; **P pause/settings**. Quest WebXR inputs remain available when a compatible headset and secure origin are detected.

## Visual changes
Atmospheric title screen, professional HUD, health and ammo readouts, wave information, interaction prompts, hit feedback, muzzle flash and recoil, new weathered concrete and facades, instanced overgrowth and debris, puddles, road barriers, floodlights, hazard cones, and a fictional quarantine-zone sign. Pause menu includes working rendering presets, exposure, volume and reduced-flash settings.

## Optional art pack
The **original FBX models, texture images and MP3 files are NOT present in this repository yet**. Procedural stand-ins are intentionally used until those binary assets are available. To add your original asset pack, see [ASSETS.md](ASSETS.md). GitHub enforces a 100 MB per-file limit; Git LFS or external hosting may be needed for the largest files.

## Credits and limitations
Three.js and the included addons are pinned to r159 and retain their original MIT license headers; see [THREE-LICENSE.txt](THREE-LICENSE.txt). Supplied character art and music remain subject to their original creators' licensing. This is an intermediate visual/gameplay upgrade, **not a validated AAA-level rebuild**. See [TESTING.md](TESTING.md) for exactly what was checked.
