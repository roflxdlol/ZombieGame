# Night Shift verification

## Night Shift 0.5

The new inventory tests ran in Chrome using the local project, Playwright and software WebGL. The test harness supplied test coins and placed the player at the box. Keyboard events covered drawing, switching, reloading and upgrading.

- Verified the empty second slot, immediate equip on a paid roll, cooldown, upgrades, switching between bat and gun, and a new draw while holding the bat.
- Verified that keys 3 through 5 do not restore old items. Checked replacement during a reload, an unsuccessful purchase with 499 coins, controller cycling through the game function, and inventory reset.
- Ran 50 consecutive paid draws. Each cost exactly 500, switched to a different model and started at base upgrade level.
- Verified the HUD at 960 × 540 and 640 × 410. Checked the standalone file from disk, including its empty slot and pause menu.
- The previous 29 gameplay checks passed with the inventory lookup in the harness updated for the single slot. Headset hardware remains untested.

## Night Shift 0.4

Checked the updated project with headless Chrome, Playwright and software WebGL at 960 × 540. A test harness advanced the game, captured selected frames and sent keyboard and mouse events. The packaged application does not expose the test harness.

- All 29 gameplay checks passed again. Four art packs loaded, covering 72 files. Inspected the bat swing, four replacement models, focus, reload, kick, third-person view, pause menu and settings. Sampled recoil through recovery.
- Pressing R on wave 7 preserved the wave. Escape opened the menu. Settings returned to pause. Cancelling Restart preserved wave 7. Confirming Restart resumed on wave 1. Quit to title returned to the start screen.
- Opened the single-file HTML directly from disk in Chrome at 640 × 410. Verified the active model status, Settings, cancelling a restart and resuming.
- This is a functional check. A physical headset, real GPU performance, a listening pass, long sessions and original artwork distribution permissions still need review before a public launch.

## Night Shift 0.3 reference checks

The five-pack figures and timings below describe the previous build.

Checked the local checkout in headless Google Chrome using Playwright, HTTP on loopback and software WebGL (SwiftShader) at 960 × 540. A test-only server exposed game functions to the harness. The shipping game has no test hooks. The five art packs loaded. All 35 parts assembled into readable ZIP archives, and CRC-32 checks passed for the 90 entries. See assets/manifest.json for SHA-256 values of the unpacked entries.

The FBX loader warned about unsupported ShininessExponent and ReflectionFactor. The game applies separate roughness and metallic maps where supplied. The player has ten runtime skinned meshes. The zombie has separate skinned clones, animation mixers and four clips. Also checked startup with all .pak requests returning 404 in an earlier build. Procedural fallback models loaded and the initial 20 gameplay checks passed in that configuration.

The final automated simulation passed **29 of 29 checks**.

| Category | Checks |
| --- | --- |
| Interactions | Build, repair, open door, draw from crate, prevent duplicate draw, upgrade, refill without charging twice |
| Equipment | Cooldown, cancel reload by switching, ammo transfer, delayed swing, single impact |
| Travel | Vehicle entry, movement, clear exit, closed door collision, jump landing, camera obstruction |
| Infected | Independent actors, blocked attack, attack windup, no post-death hit, 18 active actors, outdoor chase, chase through open entrance |
| Lifecycle | Game over, five resets, pause input suppression, next wave |

Tests drove game state directly, including moving actors into position. They do not represent a complete keyboard, mouse or controller playthrough. In the extended run the crate initially occluded its own upgrade and refill checks. Excluding only the target's collider fixed both failures. Both passed on retest.

Inspected rendered menu, first-person and shoulder views, a walking pose, rain, an infected actor, supply reveal, vehicle and pause panel. The Windows helper's underlying Node server was separately checked for MIME types and successful HTML, CSS, module, vendor and pack responses. Double-click launching through Explorer was not tested. The browser test also simulated a positive WebXR availability response and reached the paused VR READY screen with the Quest preset. No actual XR session was started.

## Performance sample

One headless run of 120 simulation updates at 50 ms simulated steps with 18 infected took 271 ms total for updateZombies, approximately 2.26 ms per update. Actors were spawned before timing. This excludes rendering, loading and other systems. A desktop opening frame recorded 330 draw calls and 132,044 triangles including the hands pass. Results vary with scene and device. No supported desktop or headset frame rate is certified.

## Known limitations

- The generated envelopes and additive poses cannot replace authored skinning, full-body clips, foot and hand IK or exhaustive slow-motion inspection. Limb intersections, skating, shared fallback equipment shapes and imperfect grip alignment remain possible. Vehicle transitions and death do not have complete character animation sets.
- The shared local navigation field uses a bounded grid. Crowding, narrow corners, moving vehicle collisions, partial door swings and distant pursuit need further playtesting. Barricades and doors use simplified collision bounds. The world has decorative geometry without full physics. The environment uses practical lighting, reflections and weather, without a full screen-space AO or bloom pipeline.
- The large FBX packs can use substantial startup memory. No long-duration leak test, exhaustive corruption tests or physical GPU benchmarking was done. Confirm smoothness, hand alignment, headset audio, comfort, session exit and repeated entry on an actual Quest. Desktop sound was initialised but not listening-tested.
- GitHub Pages was not deployed or tested live. No additional model archive or artist-authored clips were supplied. See ASSETS.md for provenance.

## Suggested device pass

Play several waves in both views. Check weapon switching during a reload, door and barricade damage, the shelter economy, a vehicle exit beside a wall and a mid-wave restart. On Quest verify both dominant hands, orientation after snap and smooth turns, the comfort vignette, controller input, and return to desktop after ending the session. Record frame time and memory on the target device before choosing a preset.
