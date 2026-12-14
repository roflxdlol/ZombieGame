# Night Shift 0.5

- Keep the bat on 1 and one gun on 2. Each paid roll equips a different gun, replacing its predecessor and upgrades even if the bat is out.
- The HUD shows the held item, shortcut, ammo or melee status and the other slot. The crate prompt identifies when a roll will replace a gun.

# Night Shift 0.4

- Press Escape to pause. Settings returns to the menu, restarting takes you back to wave 1 and quitting returns to the title. Each destructive choice asks for confirmation. Removed R as a restart shortcut.
- Reworked the first-person bat swing with wind-up, contact and follow-through. Added animated hands, equipment movement, feedback on impact and new audio cues.
- Added four local Kenney models with custom finishes, kick and recovery animation, and a live display on the Ember pistol. Camera motion can be disabled in Settings.
- Revised HUD feedback, shelter details, contact shadows and courtyard trees.
- Preserved the previous art in the source folder. The standalone version skips the five unused gun pack parts.

# Night Shift 0.3

Based on the working ZombieGame checkout at aa57394. The shorter HTML snapshot in the instruction bundle predates the project's model-pack integration.

- Fixed the incorrect handgun pack lookup, converted imported materials to standard PBR materials and applied the packed maps. Retimed the four zombie clips and added runtime player skin binding and blended directional movement.
- Added sprint stamina, crouch, focus, reload and swap poses, shoulder offset, camera collision and a dedicated first-person depth pass. Added a ceiling check and substepped movement.
- Reconnected vehicle spawning, driving, braking, collision, safe exits and cameras. Added passive civilians and removed the dormant voxel and alternate combat handlers.
- Added shared obstacle routing, separation, runner variation, visibility checks at attack contact, wave rewards and a one-time fortification objective. Replaced the teleport detour and fixed the crate upgrade and resupply checks.
- Added a lit supply shelter with reward reveal, planters, seating, trees, a weathered reception facade, instanced window parts and foliage, wet surface lighting, weather changes, ripple rings and positional sound.
- Added a live menu view, persistent settings, restart confirmation, focus loss handling, visual accessibility options, adjustable XR comfort, hand selection, XR status panel and adaptive desktop resolution.
- Split the page, stylesheet and game modules. Added local hosting helpers, manifest, test report and packaging. See TESTING.md for limits.
