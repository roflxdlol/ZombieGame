# North Devon College · The Outbreak
## Night Shift 0.5

Single-player fictional survival game built on Three.js r159. Start at reception with 500 coins and a bat. Turn around to find the illuminated supply shelter across the courtyard. Each mystery box roll costs 500 coins. You keep the bat and one gun. A successful roll equips a different gun with its starting ammo, discarding the previous gun and its upgrades. The highlighted item is in your hand. The lower row shows the other slot. Reinforcing the entrance costs 75 and awards a one-time 125 coin bonus. Each clear grants 75 coins and restores up to 12 health. Runners join from wave 2.

### Play in a desktop browser

[Open The Outbreak](https://roflxdlol.github.io/ZombieGame/) and select **Start Survival**. The first launch downloads the game artwork. Use a WebGL-capable browser and keep hardware acceleration enabled. Each desktop runs its own game and stores its own settings.

### Play on Windows

Extract the whole folder. Double-click **Play locally.cmd** and leave its console window open. The launcher looks for Node.js on PATH or in the Windows Codex installation. The server only binds to 127.0.0.1. If the browser does not open, copy the address printed in the console. Close the console to stop.

With Node.js installed you can also run `node play.cjs` from this directory. Any static HTTP server that serves JavaScript modules and binary .pak files works. Opening index.html directly with file:// will prevent module and art loading.

### Controls

| Input | Action |
| --- | --- |
| WASD, Shift, C, Space | Move, sprint, hold crouch, jump |
| Mouse, left click, hold right click | Look, attack, focus |
| Arrows | Turn and pitch if pointer capture is unavailable |
| V | Change view on foot or in a vehicle |
| E | Use a door or crate, repair, enter or exit vehicle |
| B | Build or remove an entrance barricade |
| 1, 2, Q | Bat, current gun, reload |
| U, F | Upgrade or refill at the crate |
| Esc or P | Pause, resume or go back |

Drive with WASD and use Shift to boost. Press Esc for Resume, Settings, Restart and Quit to title. Restart and Quit ask for confirmation. After a run ends, choose Restart from the menu. R has no action. Open Settings to access graphics, exposure, accessibility, volume, mouse, field of view and Quest comfort settings. Preferences are saved in the browser when available.

### WebXR and hosting

Serve the complete folder over HTTPS for Quest. On a compatible browser select **Start in VR**, let the art load, then choose **Enter VR**. Desktop players can also open Settings from the Esc menu to find Enter VR. Left stick moves, right turns, left stick click jumps. Use A to interact or restart after death, X for barricades, B to cycle equipment, Y to reload and the chosen hand's trigger to attack. At the crate use the left grip for resupply and right stick click to upgrade. In a car steer and accelerate with the left stick. Headset testing is outstanding.

GitHub Pages serves the project root. Keep game, assets and vendor intact. The server and Windows helper are local conveniences. No build step or CDN is required. Confirm distribution rights for the supplied artwork before publishing.

### Project notes

- index.html and style.css hold the menu, HUD and settings.
- game/break.js handles the pause flow. game/equipment.js, geometry.js and effects.js provide equipment animation, model data and visual feedback.
- game/main.js coordinates the loader, world, simulation, interactions, cameras and render loop.
- game/motion.js, navigation.js and campus.js handle skin binding, animation timing, pathfinding and environment details.
- game/interface.js, sound.js and xr.js hold preferences, synthesis and headset HUD rendering.
- ASSETS.md, CHANGELOG.md and TESTING.md cover provenance, changes, verification and limitations.
