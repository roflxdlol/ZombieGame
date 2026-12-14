# Art and licensing notes

This release preserves the 35 original .pak parts in assets/packs. Each set is a ZIP split at byte boundaries. The loader joins numerically named parts before unpacking them. assets/manifest.json lists all 90 archive entries by pack, exact path, uncompressed length and SHA-256. The pack files and local vendor libraries are unchanged from revision aa57394.

| Pack | Parts | Files | Use |
| --- | ---: | ---: | --- |
| player | 8 | 39 | Miyako mesh and rig, 19 base colour maps, 18 roughness maps and boot normal |
| zombie | 1 | 6 | Three skinned meshes, four animation stacks and five PBR maps |
| bat | 16 | 7 | Original model with wood, cloth and metal base colours and roughness |
| gun | 5 | 18 | Three material sets with base colour, normal, AO, metallic, roughness plus optic opacity and vent emission |
| environment | 5 | 20 | Crate, two wall scans, cement scan and xeric grass billboard atlas. Also contains an unrelated animated model and extra vegetation maps |

### Night Shift 0.4

The four new meshes come from [Kenney’s Blaster Kit 2.1](https://opengameart.org/content/blaster-kit) under CC0. See KENNEY-LICENSE.txt for the original notice. The Ember, Cinder, Relay and Beacon models use blaster-c, blaster-g, blaster-f and blaster-n respectively. Their packed mesh data is in game/geometry.js. The game applies custom materials and motion locally.

The gun row above describes the archived source pack. The current runtime loads only the other four packs, a total of 30 parts. The standalone HTML embeds those parts and the new meshes.

### Findings

- The existing Miyako FBX is a posed rig with ordinary meshes. A binary inventory found no skin deformers, and Three.js imported no skin weight attributes or animation stacks. The runtime builds two-weight envelopes on ten meshes, retaining rigid hair, accessories and other parts. This is an approximation. The outline shells are hidden to avoid the original pose showing through.
- The environment file named Idle.fbx contains an Infernal Dragon Demon mesh and Dummy_root|Wait on a different skeleton. It was parsed during the audit and retained in the pack. It is not a compatible Miyako idle. The billboard uses the corresponding base colour, normal and opacity images. The remaining plant maps target separate leaf geometry or optional shading channels.
- Zombie clip keys were stored on a continuous timeline. The loader rebases each stack and uses independent skeletons and mixers per actor. Clip durations are 4.125 s for idle and about 1.625 s each for walk, attack and death before playback rate changes.
- The crate uses a procedural finish. Some source FBX material properties are unsupported by Three.js. Supported maps are assigned from the packs. No GLB conversion was performed. The older standalone Zombie.fbx.gz remains in assets/zombie for compatibility.
- The instructions ZIP contained documentation and a text snapshot. No separate Models.zip was available in the supplied bundle or found in the checked local folders. No damaged archive was recovered. The alternate large mystery crate mentioned by the previous build was unavailable.

### Credits

Game and supplied third-party models and textures are from the existing ZombieGame project. Additional environment geometry, UI, procedural motion and synthesised audio were created for this build. The original model authors and redistribution grants are not established by the supplied files. Keep their rights intact and confirm permissions before public distribution. Three.js and addons retain their upstream notices and THREE-LICENSE.txt.
