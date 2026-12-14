# Supplied art inventory and packing

The original supplied models **are now present in GitHub** in binary files under `assets/packs/`. The files ending `.pak` are pieces of ZIP files, not independent ZIPs. They are joined in numeric order by `loadAssetPack()` in `index.html`.

| Pack | Files | Size compressed | Contents |
|---|---:|---:|---|
| zombie | 1 | 1.98 MB | Zombie.fbx plus 5 texture maps |
| player | 8 | 13.52 MB | miyako_viewer.fbx plus 38 texture maps |
| bat | 16 | 27.79 MB | Post-Apocalyptic Baseball Bat.fbx plus 6 texture maps |
| gun | 5 | 8.51 MB | Gun_Lows.fbx plus 17 material maps |
| environment | 5 | 7.62 MB | SM_Crate_Cine.fbx, Idle.fbx, concrete and wall scans, xeric grass maps |

Original model geometry and embedded animations were copied from your provided source assets. PNG/JPEG images were resized to a maximum 1024–2048 pixels and recompressed when beneficial. ZIP archives use DEFLATE and are verified with CRC checks. The source ZIP archive was not redistributed.

The game's model loader uses `unzipSync` (provided by the local Three.js dependency) and `FBXLoader.parse()`. It first attempts packaged models, then loose original asset paths when present. The loading screen may remain visible while assets download.

### Not yet integrated
The alternate 68 MB `mystery-crate.fbx` was omitted due size; the alternate supplied `SM_Crate_Cine.fbx` is used instead. The included Idle.fbx clip is not retargeted to Miyako's Blender control rig; procedural joint movement avoids a rest-pose slider, but professional authored walk/run/attack clips remain desirable.

### Redistribution and performance
Ensure you hold redistribution rights for all supplied third-party art before sharing the public GitHub repository. This build's original game and model pack may consume significant texture, mesh and animation memory in standalone Quest VR.
