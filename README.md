# THE OUTBREAK — RESURGENCE
North Devon College: The Outbreak is a browser-based survival-horror game using Three.js r159 and WebXR.

## Play (important!)
**Do not double-click index.html or use file://**. The game loads binary model packs over HTTP(S). To play on GitHub Pages:
1. Open https://github.com/roflxdlol/ZombieGame/settings/pages
2. Select **Deploy from a branch**, branch **main**, folder **/(root)**, then **Save**.
3. Once Pages has published, open https://roflxdlol.github.io/ZombieGame/
4. Click **START SURVIVAL**. Initial model downloads may be substantial (approximately 59 MB compressed across 35 pack parts).

For a local server from the cloned repository:
```bash
python -m http.server 8000
```
Open http://localhost:8000/. Use HTTPS on a compatible device for WebXR.

## Real model integration
**The original supplied assets are now committed** inside `assets/packs/`, divided into pieces below the GitHub upload limit. The browser downloads and combines the parts into complete ZIP archives and loads their original FBX geometry with Three.js FBXLoader.

- **Miyako:** Original skinned FBX, 38 material textures, bind pose preserved; procedural DEF-bone gait implemented because the supplied character has no animation stacks.
- **Zombie:** Original FBX with Idle, Walk, Attack and Death animation stacks, original albedo, AO, roughness, metalness and normal textures.
- **Post-apocalyptic bat:** Original FBX mesh, materials and textures; the handle end is found from the mesh thickness and pivot corrected before animation. The swing uses anticipation → impact → recovery and damage occurs at the contact frame.
- **Handgun:** Original FBX and downscaled PBR material maps.
- **World:** Supplied crate, weathered concrete scan, leaking wall texture, xeric grass textures and additional idle-animation asset in the environment pack.

Some material image resolutions were reduced for browser load performance; original FBX mesh data and animation clips remain intact. The 68 MB alternate mystery crate FBX is not included, but the supplied small crate FBX is included and used.

## Controls
WASD move • mouse look • Shift sprint • Space jump • left mouse attack • E interact • Q reload • V switch camera • 1–5 weapon slots • P settings/pause • R restart.

## Limitations
This is an **asset integration and animation improvement build**, not a fully tested commercial-quality rebuild. Real WebGL rendering, animation retargeting, performance and Quest headset controls need device testing. Current model-pack download size is substantial and may be too heavy for some standalone Quest devices. Read [TESTING.md](TESTING.md) and [ASSETS.md](ASSETS.md). Third-party asset licensing remains dependent on the source of the uploaded files.

Three.js and addons: © their authors, MIT license (see THREE-LICENSE.txt).
