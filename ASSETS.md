# Optional art and audio pack

The binary FBX models, texture images and 48 MP3 ambience files have not yet been uploaded to this GitHub repository. The game remains playable with procedural fallback models and ambience.

These are the exact expected paths for key original assets:
- `assets/zombie/Zombie.fbx` plus `lambert3SG_albedo.jpg`, `lambert3SG_AO.jpg`, `lambert3SG_metallic.jpg`, `lambert3SG_normal.png` and `lambert3SG_roughness.jpg` in `assets/zombie/`.
- `assets/player/miyako_viewer.fbx` and associated `assets/player/textures/i_mtl_miyako_*.png`.
- `assets/gun/Gun_Lows.fbx` and matching `assets/gun/Gun*_BaseColor.png`, `Gun*_Roughness.png`.
- `assets/bat/Baseball bat/Post-Apocalyptic Baseball Bat.fbx` and `assets/bat/bat-textures/`.
- `assets/mystery-crate.fbx`.
- `assets/extras/dirty-leaking-concrete-wall/textures/btn_krnl_u1_v1_diffuse-denoise.jpeg`.
- `assets/extras/cement-floor-with-leaves-scan/textures/suelo_u1_v1_4.jpg`.
- `audio/room1-1.mp3` through `audio/room12-4.mp3`.

Case-sensitive paths matter on GitHub Pages. Use Git LFS where supported for large FBX files; GitHub rejects single Git blobs over 100 MB. Third-party art requires redistribution rights. No external model has been silently passed off as a supplied asset.
