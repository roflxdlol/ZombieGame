# Resurgence — model and animation integration

- Uploaded and activated the **actual supplied** animated zombie FBX and its PBR textures.
- Uploaded and activated the **actual supplied** Miyako skinned FBX and materials.
- Uploaded and activated the **actual supplied** post-apocalyptic bat FBX with separate wood, metal and fabric material maps.
- Uploaded and activated the supplied handgun model, matching maps and smaller crate.
- Uploaded environment art pack with scanned cement, weathered wall and vegetation textures.
- Introduced sequential/concurrent multipart ZIP downloading, local fflate decompression, FBXLoader parsing, image texture cache, and loose-asset fallback.
- Rebuilt bat orientation around the model's narrow grip endpoint, rather than its centre. Swing now uses anticipation, strike, follow-through and recovery.
- Synced melee hit registration to the visible swing impact.
- Added a visible gloved first-person bat grip.
- Added lightweight animated DEF-bone locomotion for Miyako, whose source FBX contains no animation stacks.
- Preserved zombie Idle/Walk/Attack/Death clips and delayed zombie strikes until contact during the attack.
- Preserved controls, survival mechanics, weather, camera switching, vehicles and WebXR integration.
- Original fallback art remains available if a pack is absent or fails.

Remaining: device-level visual QA, Quest frame-rate profiling, character clip authoring/retargeting and exhaustive collision tests.
