
import {createMenu} from './break.js';
import {makeReadout,rack,display,glove,arm,Impulse,swingPose} from './equipment.js';
import {effects} from './effects.js';
import * as THREE from "../vendor/three.module.js";
import { unzipSync } from "../vendor/libs/fflate.module.js";
import {bindSurvivor,localClip} from './motion.js';
import {entry,fraction,flowField} from './navigation.js';
import {batchWindows,dressCampus} from './campus.js';
import {setupInterface} from './interface.js';
import {soundscape} from './sound.js';
import {xrDisplay} from './xr.js';
const settings=setupInterface(), by=id=>document.getElementById(id);
const nextWaypoint=flowField();
let layout=0,worldTime=0,stageAudio=null;
const motion=new THREE.Vector3();
let stamina=100,exhausted=false,aim=false,focus=0,dip=0,landing=0,useTime=0,swapTime=0;
let mission=false,footTravel=0,hasStartedLoading=false;
const pbrCache=new WeakMap();
function standardize(mesh){
  const convert=m=>{
    if(m.isMeshStandardMaterial)return m;
    if(!pbrCache.has(m))pbrCache.set(m,new THREE.MeshStandardMaterial({
      name:m.name,color:m.color||0xffffff,side:THREE.DoubleSide,roughness:.84
    }));
    return pbrCache.get(m);
  };
  mesh.material=Array.isArray(mesh.material)?mesh.material.map(convert):convert(mesh.material);
}

window.THREE = THREE;
window.zombieModulesReady = Promise.all([
  import("../vendor/loaders/FBXLoader.js"),
  import("../vendor/utils/SkeletonUtils.js"),
]).then(([loader,skeleton]) => ({
  FBXLoader:loader.FBXLoader,
  cloneSkeleton:skeleton.clone,
  AnimationMixer:THREE.AnimationMixer,
  LoopRepeat:THREE.LoopRepeat,
  LoopOnce:THREE.LoopOnce
})).catch(error => {
  window.zombieModulesError = error;
  console.error("Zombie model support failed to load:",error);
  return null;
});

const overlay = document.getElementById("overlay");
const startBtn = document.getElementById("startBtn");
const statusBox = document.getElementById("status");
const barWrap = document.getElementById("barWrap");
const barFill = document.getElementById("barFill");
const barLabel = document.getElementById("barLabel");
const hud = document.getElementById("hud");
const waveStat = document.getElementById("waveStat");
const enemyStat = document.getElementById("enemyStat");
const healthStat = document.getElementById("healthStat");
const healthFill = document.getElementById("healthFill");
const coinsStat = document.getElementById("coinsStat");
const weaponStat = document.getElementById("weaponStat");
const ammoStat = document.getElementById("ammoStat");
const gameToast = document.getElementById("gameToast");
const interactionPrompt = document.getElementById("interactionPrompt");
const controlsPanel = document.getElementById("controlsPanel");
const pausePanel = document.getElementById("pausePanel");
const volumeSetting = document.getElementById("volumeSetting");
const qualitySetting = document.getElementById("qualitySetting");
const exposureSetting = document.getElementById("exposureSetting");
const reducedFlashSetting = document.getElementById("reducedFlashSetting");
let gamePaused = false;
let pressed=false,bufferTime=0;
document.getElementById("controlsBtn").addEventListener("click", () => controlsPanel.hidden = false);
for (const button of ["closeControls","closeControlsBottom"]){
  document.getElementById(button).addEventListener("click", () => controlsPanel.hidden = true);
}
function clearInput(){
  for(const k of Object.keys(keys))keys[k]=false;
  motion.set(0,0,0);aim=false;
  pressed=false;bufferTime=0;
}
function pauseState(paused){
  clearInput();
  gamePaused=paused;
  if(paused){
    audioCtx?.suspend().catch(()=>{});
    if(document.pointerLockElement)document.exitPointerLock?.();
  }else{
    audioCtx?.resume().catch(()=>{});
    requestLock();
  }
}
function togglePause(paused){
  if(paused)runMenu.show();
  else {runMenu.hide();pauseState(false)}
}

const damageFlashElement = document.getElementById("damageFlash");
const crosshair = document.getElementById("crosshair");

function setStatus(msg){
  statusBox.style.display = "block";
  statusBox.textContent = msg;
  console.log(msg);
}
function showProgress(label, pct){
  barWrap.style.display = "block";
  barLabel.style.display = "block";
  barLabel.textContent = label;
  barFill.style.width = `${Math.max(0, Math.min(100, pct))}%`;
}
function hideProgress(){
  barWrap.style.display = "none";
  barLabel.style.display = "none";
  barFill.style.width = "0%";
}
function fadeOverlayOut(){
  overlay.style.transition = "opacity 1s";
  overlay.style.opacity = 0;
  setTimeout(() => overlay.style.display = "none", 1000);
}

if (!window.THREE) {
  setStatus("The local Three.js module failed to load. Check that vendor/three.module.js was uploaded.");
  startBtn.disabled = true;
  throw new Error("THREE missing");
}

function clamp(v,a,b){ return Math.max(a, Math.min(b, v)); }
function lerp(a,b,t){ return a + (b-a)*t; }

// ---------------- GitHub Pages-safe asset URLs ----------------
const BASE_URL = new URL("./", window.location.href);
function asset(relPath){
  // URL() preserves percent-encoded FBX paths and GitHub Pages subfolders.
  const clean = String(relPath).replace(/^\//, "");
  return new URL(clean, BASE_URL).toString();
}
const assetChecks = new Map();
function assetAvailable(relativePath){
  if (!assetChecks.has(relativePath)){
    // Never let a missing or unreachable GitHub Pages asset stall survival boot.
    const controller=new AbortController();
    const timeout=setTimeout(() => controller.abort(),8000);
    const probe=fetch(asset(relativePath), {method:"HEAD",signal:controller.signal})
      .then(res => res.ok)
      .catch(() => false)
      .finally(() => clearTimeout(timeout));
    assetChecks.set(relativePath,Promise.race([
      probe,new Promise(resolve=>setTimeout(()=>resolve(false),8050))
    ]));
  }
  return assetChecks.get(relativePath);
}

// User-supplied original FBX and PBR textures are stored as lossless ZIP
// archives split into GitHub Pages-sized pieces. They are NOT stand-ins.
// Only image dimensions were downscaled for browser/Quest memory limits.
const PACK_PARTS=Object.freeze({zombie:1,player:8,bat:16,gun:5,environment:5});
const assetPackPromises=new Map();
const packedTextureCache=new Map();
const packedPrefix=kind=>`assets/packs/${kind}-01.pak`;
function packKindForAsset(path){
  if(path.startsWith("assets/zombie/"))return "zombie";
  if(path.startsWith("assets/player/"))return "player";
  if(path.startsWith("assets/bat/"))return "bat";
  if(path.startsWith("assets/gun/"))return "gun";
  if(path.startsWith("assets/extras/"))return "environment";
  return null;
}
const loadedParts=new Set();
async function loadAssetPack(kind){
  if(!Object.hasOwn(PACK_PARTS,kind))throw new Error("Unknown asset pack: "+kind);
  if(!assetPackPromises.has(kind)){
    const promise=(async()=>{
      const count=PACK_PARTS[kind];
      // Limit concurrent transfers on standalone headsets and keep errors
      // attributable to a specific missing part.
      const buffers=[];
      for(let first=1;first<=count;first+=4){
        const batch=await Promise.all(Array.from({length:Math.min(4,count-first+1)},(_,i)=>{
          const number=first+i;
          const path=`assets/packs/${kind}-${String(number).padStart(2,"0")}.pak`;
          return fetch(asset(path),{signal:AbortSignal.timeout(45000)}).then(response=>{
            if(!response.ok)throw new Error(`${path}: HTTP ${response.status}`);
            if(!survival.started){
              loadedParts.add(path);
              if(hasStartedLoading)showProgress("Unpacking "+kind+"  /  "+loadedParts.size+" of 30",Math.max(20,20+loadedParts.size*2));
            }
            return response.arrayBuffer();
          });
        }));
        buffers.push(...batch);
      }
      const total=buffers.reduce((sum,b)=>sum+b.byteLength,0);
      const joined=new Uint8Array(total);
      let cursor=0;
      for(const buffer of buffers){
        joined.set(new Uint8Array(buffer),cursor);
        cursor+=buffer.byteLength;
      }
      const entries=unzipSync(joined);
      if(!Object.keys(entries).length)throw new Error(`${kind} ZIP was empty`);
      console.info(`Loaded supplied ${kind} model pack: ${Object.keys(entries).length} files`);
      return entries;
    })().catch(error=>{
      assetPackPromises.delete(kind);
      throw error;
    });
    assetPackPromises.set(kind,promise);
  }
  return assetPackPromises.get(kind);
}
// Embedded absolute file references are not portable. All supported
// surface maps come from the pack, so skip redundant FBX image requests.
const packedManager=new THREE.LoadingManager();
packedManager.setURLModifier(url=>url.startsWith("blob:")||url.startsWith("data:")?url:
  "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==");
async function loadPackedFBX(kind,rawPath,loader){
  const entryName=rawPath.replace(/^assets\//,"");
  try{
    const entries=await loadAssetPack(kind);
    const bytes=entries[entryName];
    if(!bytes)throw new Error(`Model ${entryName} is absent from ${kind} pack`);
    loader.manager=packedManager;
    const buffer=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
    return loader.parse(buffer,asset(`assets/${kind}/`));
  }catch(packedError){
    console.warn(`Packed ${kind} model failed; checking loose asset:`,packedError);
    if(await assetAvailable(rawPath))return loader.loadAsync(asset(rawPath));
    throw packedError;
  }
}
async function loadPackedTexture(kind,path,colorSpace=THREE.NoColorSpace){
  const key=`${kind}:${path}:${colorSpace}`;
  if(!packedTextureCache.has(key)){
    packedTextureCache.set(key,(async()=>{
      const entries=await loadAssetPack(kind);
      const bytes=entries[path.replace(/^assets\//,"")];
      if(!bytes)throw new Error(`Missing packed texture: ${path}`);
      const mime=bytes[0]===255&&bytes[1]===216?"image/jpeg":"image/png";
      const url=URL.createObjectURL(new Blob([bytes],{type:mime}));
      try{
        const texture=await new THREE.TextureLoader().loadAsync(url);
        texture.colorSpace=colorSpace;
        texture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
        return texture;
      }finally{URL.revokeObjectURL(url);}
    })().catch(error=>{
      packedTextureCache.delete(key);
      throw error;
    }));
  }
  return packedTextureCache.get(key);
}

// ---------------- Scene ----------------
const scene = new THREE.Scene();
const dust=effects(scene);
const stormColor = 0x303a46;
scene.background = new THREE.Color(stormColor);
scene.fog = new THREE.Fog(stormColor, 18, 175);

const camera = new THREE.PerspectiveCamera(70, innerWidth/innerHeight, 0.045, 5000);
const stormSkyCanvas = document.createElement("canvas");
stormSkyCanvas.width = 512;
stormSkyCanvas.height = 256;
const stormSkyContext = stormSkyCanvas.getContext("2d");
const skyGradient = stormSkyContext.createLinearGradient(0,0,0,256);
skyGradient.addColorStop(0,"#17212d");
skyGradient.addColorStop(0.52,"#4d5e6c");
skyGradient.addColorStop(1,"#253345");
stormSkyContext.fillStyle = skyGradient;
stormSkyContext.fillRect(0,0,512,256);
stormSkyContext.filter = "blur(18px)";
for (let cloud=0; cloud<28; cloud++){
  stormSkyContext.fillStyle = `rgba(150,164,176,${0.02+Math.random()*0.045})`;
  stormSkyContext.beginPath();
  stormSkyContext.ellipse(
    Math.random()*512,Math.random()*190,45+Math.random()*95,12+Math.random()*34,
    Math.random()*0.3-0.15,0,Math.PI*2
  );
  stormSkyContext.fill();
}
stormSkyContext.filter = "none";
const stormSkyTexture = new THREE.CanvasTexture(stormSkyCanvas);
stormSkyTexture.colorSpace=THREE.SRGBColorSpace;
const skyDome = new THREE.Mesh(
  new THREE.SphereGeometry(4200,32,16),
  new THREE.MeshBasicMaterial({ map:stormSkyTexture, side:THREE.BackSide, depthWrite:false, fog:false,toneMapped:false })
);
skyDome.renderOrder = -10;
scene.add(skyDome);

const renderer = new THREE.WebGLRenderer({ antialias:true, powerPreference:"high-performance" });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.xr.enabled = true; // ✅ WebXR
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.info.autoReset=false;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.10;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);
function applyGraphicsPreset(){
  const presets = {
    low:[1.0,false,512],medium:[1.25,true,1024],high:[1.5,true,2048],
    ultra:[Math.min(devicePixelRatio,2),true,2048],quest:[1.0,false,512]
  };
  const preset=presets[qualitySetting.value]||presets.high;
  renderer.setPixelRatio(Math.min(devicePixelRatio,preset[0]));
  renderer.shadowMap.enabled=preset[1];
  sun.shadow.mapSize.set(preset[2],preset[2]);
  sun.shadow.map?.dispose();
  sun.shadow.map=null;
  scene.environment=['low','quest'].includes(qualitySetting.value)?null:campus.sky;
  sun.shadow.needsUpdate=true;
  renderer.toneMappingExposure=Number(exposureSetting.value)/100;
}
qualitySetting.addEventListener("change",applyGraphicsPreset);
exposureSetting.oninput=()=>renderer.toneMappingExposure=Number(exposureSetting.value)/100;

scene.add(new THREE.HemisphereLight(0xc6dfff,0x858782,1.67));
const sun = new THREE.DirectionalLight(0xb5c4d1, 1.48);
sun.position.set(-90, 150, 65);
sun.castShadow = true;
sun.shadow.mapSize.set(2048,2048);
sun.shadow.camera.left = -45;
sun.shadow.camera.right = 45;
sun.shadow.camera.top = 45;
sun.shadow.camera.bottom = -45;
sun.shadow.camera.far = 600;
sun.shadow.bias = -0.00015;
scene.add(sun);
const lightning = new THREE.DirectionalLight(0xc8dfff,0);
scene.add(sun.target);
lightning.position.set(35,180,-70);
scene.add(lightning);
let lightningTimer = 9 + Math.random()*12;
let lightningTime = 0;

const RAIN_COUNT = 1800;
const rainPositions = new Float32Array(RAIN_COUNT*6);
const rainSpeeds = new Float32Array(RAIN_COUNT);
for (let i=0; i<RAIN_COUNT; i++){
  const offset = i*6;
  const x = (Math.random()-0.5)*110;
  const y = 4+Math.random()*38;
  const z = (Math.random()-0.5)*110;
  rainPositions[offset] = x;
  rainPositions[offset+1] = y;
  rainPositions[offset+2] = z;
  rainPositions[offset+3] = x+0.12;
  rainPositions[offset+4] = y-0.9;
  rainPositions[offset+5] = z+0.035;
  rainSpeeds[i] = 28+Math.random()*16;
}
const rainGeometry = new THREE.BufferGeometry();
rainGeometry.setAttribute("position",new THREE.BufferAttribute(rainPositions,3));
const rainMaterial = new THREE.LineBasicMaterial({
  color:0xaebdca, transparent:true, opacity:0.27, depthWrite:false
});
const rain = new THREE.LineSegments(rainGeometry,rainMaterial);
rain.frustumCulled = false;
scene.add(rain);

// ---------------- Layout ----------------
const ROOM_COUNT = 12;
const ROOM_HALF = 42;
const ROOM_SIZE = ROOM_HALF * 2;

const PLAYER_Y = 1.7;
const WORLD_HALF_X = 260;
const WORLD_HALF_Z = 320;

// collision
const PLAYER_R = 0.55;
const PLAYER_HEIGHT = 1.8;
const PLAYER_GRAVITY = 22;
const PLAYER_JUMP_SPEED = 8.2;
const wallColliders = [];
const destructibleMeshes = new Set();
const resettableMeshes = new Set();
const resettableColliders = [];
const driveSegments = [];
const parkingSpots = [];
const vehicles = [];
const collegeDoors = [];
const VEHICLE_RADIUS = 2.5;
let drivenVehicle = null;
let thirdPersonVehicleCamera = false;
let playerVerticalVelocity = 0;
let playerGrounded = true;
function registerDestructible(mesh, resettable=true){
  scene.add(mesh);
  destructibleMeshes.add(mesh);
  if (resettable) resettableMeshes.add(mesh);
  return mesh;
}
function pushColliderFromBox(centerX, centerZ, sizeX, sizeZ, mesh, resettable=true){
  const collider = {
    minX: centerX - sizeX/2,
    maxX: centerX + sizeX/2,
    minZ: centerZ - sizeZ/2,
    maxZ: centerZ + sizeZ/2,
    minY: mesh.position.y - (mesh.geometry.parameters.height || 2)/2,
    maxY: mesh.position.y + (mesh.geometry.parameters.height || 2)/2,
    mesh
  };
  wallColliders.push(collider);
  destructibleMeshes.add(mesh);
  if (resettable){
    resettableMeshes.add(mesh);
    resettableColliders.push(collider);
  }
}
function circleIntersectsAABB(px, pz, aabb, radius=PLAYER_R){
  const cx = clamp(px, aabb.minX, aabb.maxX);
  const cz = clamp(pz, aabb.minZ, aabb.maxZ);
  const dx = px - cx;
  const dz = pz - cz;
  return (dx*dx + dz*dz) < (radius*radius);
}

// Audio zones follow the college, station, town centre, and surrounding districts.
const roomCenters = [
  [0,0],[-65,36],[-70,-42],[0,62],[76,38],[82,-38],
  [-130,105],[132,115],[-142,-112],[144,-118],[-5,-165],[12,165]
].map(([x,z]) => new THREE.Vector3(x,0,z));

// Corner positions
const CORNER_INSET = 1.6;
function roomCornerPositions(center){
  const xW = center.x - (ROOM_HALF - CORNER_INSET);
  const xE = center.x + (ROOM_HALF - CORNER_INSET);
  const zN = center.z + (ROOM_HALF - CORNER_INSET);
  const zS = center.z - (ROOM_HALF - CORNER_INSET);
  const y  = PLAYER_Y;
  return [
    new THREE.Vector3(xW, y, zN),
    new THREE.Vector3(xE, y, zN),
    new THREE.Vector3(xW, y, zS),
    new THREE.Vector3(xE, y, zS),
  ];
}

const roomCorners = [];
for (let i=0; i<roomCenters.length; i++){
  const corners = roomCornerPositions(roomCenters[i]);
  roomCorners.push(corners);
}

// ---------------- Player rig ----------------
const yawObject = new THREE.Object3D();
yawObject.position.set(0, PLAYER_Y, -8);
yawObject.rotation.y = Math.PI;
const pitchObject = new THREE.Object3D();
pitchObject.add(camera);
yawObject.add(pitchObject);
scene.add(yawObject);
const playerAvatarRoot = new THREE.Group();
playerAvatarRoot.position.y = -PLAYER_Y;
playerAvatarRoot.visible = false;
yawObject.add(playerAvatarRoot);
let playerAvatarModel = null;
let playerAvatarMixer = null;
// Native Miyako FBX has no AnimationStacks; drive a small set of DEF bones
// when there are no clips, rather than letting the character slide in a T-pose.
let miyakoProceduralRig = null;
let miyakoAnimationPhase = 0;
const avatarAnimationActions=new Map();
let activeAvatarAction=null;
let playerAvatarMoving = 0;
let thirdPersonMode = false;
const avatarMotion = { phase:0, bob:0, lastSpeed:0 };
const avatarFrameStart = new THREE.Vector3();
const playerTexturePromises = new Map();
let suppliedBatFirstPerson = null;
let suppliedBatThirdPerson = null;

let weaponAssetsPromise = null;
let batAssetLoaded = false;

let playerAvatarPromise = null;

function loadSharedTexture(url, colorSpace=THREE.NoColorSpace){
  if (!playerTexturePromises.has(url)){
    playerTexturePromises.set(url,new THREE.TextureLoader().loadAsync(url).then(texture => {
      texture.colorSpace = colorSpace;
      texture.anisotropy = Math.min(8,renderer.capabilities.getMaxAnisotropy());
      return texture;
    }));
  }
  return playerTexturePromises.get(url);
}

async function loadPlayerAvatar(){
  if (!playerAvatarPromise){
    playerAvatarPromise = (async () => {
      const modules = await window.zombieModulesReady;
      if (!modules) throw new Error("FBX support could not be loaded for the playable character.");
      const model = await loadPackedFBX("player","assets/player/miyako_viewer.fbx",new modules.FBXLoader());
      const baseColorMaterials = new Set([
        "mtl_miyako_bodytight","mtl_miyako_body","mtl_miyako_boot","mtl_miyako_brow",
        "mtl_miyako_face_back","mtl_miyako_face","mtl_miyako_hair_back","mtl_miyako_hair",
        "mtl_miyako_hair_braid","mtl_miyako_hair_ext","mtl_miyako_hair_inner","mtl_miyako_halo",
        "mtl_miyako_headset","mtl_miyako_iris","mtl_miyako_knee","mtl_miyako_skirt",
        "mtl_miyako_sleeve","mtl_miyako_uniform","mtl_miyako_vest"
      ]);
      const textureRequests = [];
      for (const name of baseColorMaterials){
        textureRequests.push([
          `${name}:base`,
          optionalTexture(`assets/player/textures/i_${name}_BaseColor.png`,true)
        ]);
        if (name !== "mtl_miyako_halo"){
          textureRequests.push([
            `${name}:roughness`,
            optionalTexture(`assets/player/textures/i_${name}_Roughness.png`)
          ]);
        }
        if (name === "mtl_miyako_boot"){
          textureRequests.push([
            `${name}:normal`,
            optionalTexture(`assets/player/textures/i_${name}_Normal.png`)
          ]);
        }
      }
      const textures = new Map(await Promise.all(textureRequests.map(async ([name,promise]) =>
        [name,await promise]
      )));

      let meshCount = 0;
      model.traverse(object => {
        if (!object.isMesh) return;
        meshCount++;
        object.castShadow = true;
        object.receiveShadow = true;
        standardize(object);
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials){
          if (!material) continue;
          if (material.map) material.map.colorSpace = THREE.SRGBColorSpace;
          if (!baseColorMaterials.has(material.name)) continue;
          material.map = textures.get(`${material.name}:base`) || null;
          material.roughnessMap = textures.get(`${material.name}:roughness`) || null;
          material.normalMap = textures.get(`${material.name}:normal`) || null;
          material.color.set(0xffffff);
          material.roughness = 0.84;
          material.metalness = material.name === "mtl_miyako_headset" ? 0.32 : 0.02;
          material.needsUpdate = true;
        }
      });
      if (!meshCount) throw new Error("The Miyako FBX contains no renderable meshes.");
      model.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(model);
      const height = bounds.max.y-bounds.min.y;
      if (height < 1) throw new Error("The Miyako FBX has invalid character proportions.");
      const normalizedScale=1.72/height;
      model.scale.multiplyScalar(normalizedScale);
      model.position.y -= bounds.min.y*normalizedScale;
      playerAvatarRoot.rotation.y = Math.PI;
      playerAvatarRoot.add(model);
      playerAvatarModel = model;
      if (model.animations && model.animations.length){
        playerAvatarMixer = new modules.AnimationMixer(model);
        for(const clip of model.animations){
          avatarAnimationActions.set(clip.name,playerAvatarMixer.clipAction(clip));
        }
        const idleClip=model.animations.find(clip=>/idle|breath|stand/i.test(clip.name)) || model.animations[0];
        activeAvatarAction=avatarAnimationActions.get(idleClip.name);
        activeAvatarAction.reset().fadeIn(.3).play();
      } else {
        miyakoProceduralRig=bindSurvivor(model);

      }
      return model;
    })();
  }
  return playerAvatarPromise;
}

function centerAndScaleAsset(model,targetSize){
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model);
  const center = bounds.getCenter(new THREE.Vector3());
  const size = bounds.getSize(new THREE.Vector3());
  const largest = Math.max(size.x,size.y,size.z);
  if (!Number.isFinite(largest) || largest <= 0) throw new Error("A supplied weapon model has invalid bounds.");
  const pivot = new THREE.Group();
  pivot.add(model);
  model.position.sub(center);
  pivot.scale.setScalar(targetSize/largest);
  return pivot;
}

// Orient the FBX bat around the narrow handle end, not its geometric centre.
// The supplied bat is Z-long, with the grip on its +Z end and nails at -Z.
function fitSuppliedBatToGrip(source,desiredLength=1.04){
  source.updateMatrixWorld(true);
  const box=new THREE.Box3().setFromObject(source);
  const size=box.getSize(new THREE.Vector3());
  const center=box.getCenter(new THREE.Vector3());
  const axis=size.z>size.y&&size.z>size.x?"z":size.y>size.x?"y":"x";
  const longSize=size[axis];
  if(!Number.isFinite(longSize)||longSize<.01)
    throw new Error("Bat FBX has invalid bounds");
  // Sample the authored mesh to identify which END is the wrapped handle.
  // The broad barrel and nails are thicker than the grip.
  const radial=(world)=>{
    const a=axis==="x"?"y":"x",b=axis==="z"?"y":"z";
    return Math.hypot(world[a]-center[a],world[b]-center[b]);
  };
  const point=new THREE.Vector3();
  let lower=0,upper=0,lowerCount=0,upperCount=0;
  source.traverse(mesh=>{
    if(!mesh.isMesh||!mesh.geometry?.attributes?.position)return;
    const attr=mesh.geometry.attributes.position;
    const stride=Math.max(1,Math.floor(attr.count/700));
    for(let i=0;i<attr.count;i+=stride){
      point.fromBufferAttribute(attr,i).applyMatrix4(mesh.matrixWorld);
      const t=(point[axis]-box.min[axis])/longSize;
      if(t<.16){lower+=radial(point);lowerCount++;}
      else if(t>.84){upper+=radial(point);upperCount++;}
    }
  });
  const lowerRadius=lower/Math.max(1,lowerCount);
  const upperRadius=upper/Math.max(1,upperCount);
  const gripAtMax=upperRadius<=lowerRadius;
  const gripPoint=center.clone();
  gripPoint[axis]=gripAtMax?box.max[axis]:box.min[axis];
  const outgoing=new THREE.Vector3();
  outgoing[axis]=gripAtMax?-1:1;
  const holder=new THREE.Group();
  holder.quaternion.setFromUnitVectors(outgoing,new THREE.Vector3(0,1,0));
  holder.scale.setScalar(desiredLength/longSize);
  // Set grip origin to hand anchor, not the model centre of mass.
  source.position.sub(gripPoint);
  holder.add(source);
  holder.name="Supplied post-apocalyptic bat · authentic grip";
  return holder;
}
async function optionalTexture(path,srgb=false){
  const colorSpace=srgb?THREE.SRGBColorSpace:THREE.NoColorSpace;
  const kind=packKindForAsset(path);
  if(kind){
    try{return await loadPackedTexture(kind,path,colorSpace);}
    catch(error){console.warn("Packed texture missing:",path,error.message);}
  }
  try{return await loadSharedTexture(asset(path),colorSpace);}
  catch(error){
    console.warn("Optional texture unavailable:",path,error.message);
    return null;
  }
}
async function loadWeaponAssets(available={bat:true}){
  if(weaponAssetsPromise)return weaponAssetsPromise;
  weaponAssetsPromise=(async()=>{
    const modules=await window.zombieModulesReady;
    if(!modules)throw new Error("FBX weapon importer missing");
    const tasks=[];
    if(available.bat)tasks.push((async()=>{
      const source=await loadPackedFBX("bat",
        "assets/bat/Baseball bat/Post-Apocalyptic Baseball Bat.fbx",
        new modules.FBXLoader());
      const [wood,woodR,metal,metalR,wrap,wrapR]=await Promise.all([
        optionalTexture("assets/bat/bat-textures/bat-base.png",true),
        optionalTexture("assets/bat/bat-textures/bat-roughness.png"),
        optionalTexture("assets/bat/bat-textures/nail-base.png",true),
        optionalTexture("assets/bat/bat-textures/nail-roughness.png"),
        optionalTexture("assets/bat/bat-textures/fabric-base.png",true),
        optionalTexture("assets/bat/bat-textures/fabric-roughness.png")
      ]);
      source.traverse(object=>{
        if(!object.isMesh)return;
        object.castShadow=true;object.receiveShadow=true;
        standardize(object);
        const list=Array.isArray(object.material)?object.material:[object.material];
        for(const material of list){
          if(!material)continue;
          const name=(material.name||"").toLowerCase();
          const nail=name.includes("гвоздь")||name.includes("nail");
          const fabric=name.includes("cloth")||name.includes("fabric")||name.includes("wrap");
          const maps=nail?[metal,metalR]:fabric?[wrap,wrapR]:[wood,woodR];
          if(maps[0])material.map=maps[0];
          if(maps[1])material.roughnessMap=maps[1];
          material.color.set(0xffffff);
          material.metalness=nail?.42:.07;
          material.roughness=nail?.65:.88;
          material.side=THREE.DoubleSide;
          material.needsUpdate=true;
        }
      });
      const fitted=fitSuppliedBatToGrip(source);
      suppliedBatFirstPerson=fitted;
      suppliedBatThirdPerson=new THREE.Group();
      suppliedBatThirdPerson.name="Third-person bat swing mount";
      suppliedBatThirdPerson.add(fitted.clone(true));
      batModel.children.forEach(child=>{
        if(child.name!=="Melee gripping hand")child.visible=false;
      });
      batModel.add(fitted);
      const xr=fitted.clone(true);
      xrBatModel.children.forEach(child=>child.visible=false);
      xrBatModel.add(xr);
      batAssetLoaded=true;
      return fitted;
    })());

    const results=await Promise.allSettled(tasks);
    results.filter(result=>result.status==="rejected").forEach(result=>
      console.warn("Weapon asset failed; alternate weapon remains usable:",result.reason));
    return batAssetLoaded;
  })();
  return weaponAssetsPromise;
}

function updatePlayerAvatar(dt,speed){
  if (playerAvatarMixer){
    const role=speed>6.1?"run":speed>.3?"walk":"idle";
    const clips=Array.from(avatarAnimationActions.entries());
    const expression=role==="run"?/run|sprint/i:(role==="walk"?/walk|locomotion/i:/idle|breath|stand/i);
    const fallback=clips.find(([name])=>/idle|breath|stand/i.test(name)) || clips[0];
    const target=(clips.find(([name])=>expression.test(name))||fallback)?.[1];
    if (target && target!==activeAvatarAction){
      if(activeAvatarAction)activeAvatarAction.fadeOut(.22);
      target.reset().fadeIn(.22).play();
      activeAvatarAction=target;
    }
    if(target && role!=="idle"){
      target.timeScale=Math.max(.75,Math.min(1.45,speed/(role==="run"?7.5:4.5)));
    } else if(target)target.timeScale=1;
    playerAvatarMixer.update(dt);
  }
  if (!playerAvatarModel) return;
  const localStep=yawObject.position.clone().sub(avatarFrameStart).applyQuaternion(yawObject.quaternion.clone().invert()).divideScalar(Math.max(.001,dt));
  const lowering=miyakoProceduralRig?.(dt,{
    fwd:-localStep.z,side:localStep.x,speed,grounded:playerGrounded,crouch:keys.c,
    aim,land:landing,hurt:playerDamageFlash*3,use:useTime*3,kick:recoilAmount*.23,
    swing:Math.sin(Math.PI*batSwingTimer/BAT_SWING_DURATION),
    reload:reloadPose()
  })||0;

  if (playerAvatarModel.userData.proceduralSurvivor){
    const stride = Math.sin(avatarMotion.phase)*Math.min(0.7,speed/7);
    const limb = name => playerAvatarModel.getObjectByName(name);
    limb("survivorLeftLeg").rotation.x = stride;
    limb("survivorRightLeg").rotation.x = -stride;
    limb("survivorLeftArm").rotation.x = -stride*0.55;
    limb("survivorRightArm").rotation.x = stride*0.3;
    limb("survivorHead").rotation.z = Math.sin(avatarMotion.phase*0.5)*0.017;
  }
  const targetMove = clamp(speed/4.9,0,1);
  playerAvatarMoving += (targetMove-playerAvatarMoving)*(1-Math.exp(-9*dt));
  const sprinting = keys.shift && playerAvatarMoving > 0.05;
  avatarMotion.phase += dt*(4.8+playerAvatarMoving*(sprinting ? 4.1 : 2.2));
  const cycle = Math.sin(avatarMotion.phase)*playerAvatarMoving;
  avatarMotion.bob += ((playerGrounded ? Math.abs(cycle)*0.025*playerAvatarMoving : 0)-avatarMotion.bob)*(1-Math.exp(-10*dt));
  playerAvatarRoot.position.y = -PLAYER_Y+avatarMotion.bob-lowering;
  playerAvatarRoot.rotation.z += (
    ((keys.a ? 1 : 0)-(keys.d ? 1 : 0))*(sprinting ? 0.035 : 0.02)-
    playerAvatarRoot.rotation.z
  )*(1-Math.exp(-8*dt));
  playerAvatarRoot.visible = thirdPersonMode && !drivenVehicle && !survival.gameOver;
  const usingBat = equippedWeapon === "bat";

  const firstPerson = !thirdPersonMode && !drivenVehicle && !renderer.xr.isPresenting;
  if (suppliedBatFirstPerson) suppliedBatFirstPerson.visible = firstPerson && usingBat && !survival.gameOver;

  if (suppliedBatThirdPerson) suppliedBatThirdPerson.visible = thirdPersonMode && usingBat && !survival.gameOver;

}

const cameraOffset=new THREE.Vector3(),cameraEnd=new THREE.Vector3();
function updatePlayerCamera(dt){
  if(renderer.xr.isPresenting){
    playerAvatarRoot.visible=false;
    return;
  }
  camera.rotation.set(settings.bob&&!drivenVehicle?recoilAmount*.029:0,0,settings.bob&&!drivenVehicle?kick.sign*recoilAmount*.006:0);
  focus=lerp(focus,aim&&!drivenVehicle?1:0,1-Math.exp(-12*dt));
  dip=lerp(dip,keys.c&&!drivenVehicle?.46:0,1-Math.exp(-12*dt));
  const fov=settings.fov-13*focus;
  if(Math.abs(camera.fov-fov)>.01){camera.fov=fov;camera.updateProjectionMatrix()}
  if(drivenVehicle){playerAvatarRoot.visible=false;crosshair.style.display="none";return}
  const bob=settings.bob?avatarMotion.bob-.085*landing:0;
  cameraOffset.set(thirdPersonMode?.67:0,(thirdPersonMode?-.13:bob)-dip,thirdPersonMode?3.14-focus:0);
  camera.position.lerp(cameraOffset,1-Math.exp(-14*dt));
  yawObject.updateMatrixWorld(true);
  cameraEnd.copy(camera.position).applyMatrix4(pitchObject.matrixWorld);
  const origin=yawObject.position;
  let scale=fraction(origin,cameraEnd,wallColliders,.18);
  if(cameraEnd.y<.2)scale=Math.min(scale,(origin.y-.2)/(origin.y-cameraEnd.y));
  camera.position.multiplyScalar(scale);
  playerAvatarRoot.visible=Boolean(playerAvatarModel)&&thirdPersonMode&&camera.position.z>.85&&!survival.gameOver;
  crosshair.style.display=survival.gameOver?"none":"block";
}

function togglePlayerCamera(){
  if (drivenVehicle){
    thirdPersonVehicleCamera = !thirdPersonVehicleCamera;
    return;
  }
  thirdPersonMode = !thirdPersonMode;
  showGameMessage(thirdPersonMode ? "Third-person view" : "First-person view");
}

// Desktop pointer lock
let isLocked = false;
let pointerLockWarning = "";
let pointerLockWarningLogged = false;
const PI_2 = Math.PI / 2;

function requestLock(){
  if(gamePaused||survival.gameOver)return;
  if (renderer.xr.isPresenting || document.pointerLockElement === document.body) return;
  const reportFailure = error => {
    pointerLockWarning = "Mouse lock unavailable; use arrows or click scene to retry";
    if (!pointerLockWarningLogged){
      console.warn("Pointer lock request failed:", error);
      pointerLockWarningLogged = true;
    }
  };
  try{
    const request = document.body.requestPointerLock?.();
    if (request && typeof request.catch === "function") request.catch(reportFailure);
  }catch(error){
    reportFailure(error);
  }
}
renderer.domElement.addEventListener("click", requestLock);
document.addEventListener("pointerlockchange", () => {
  isLocked = (document.pointerLockElement === document.body);
  if(!isLocked&&survival.started&&!gamePaused&&!survival.gameOver&&!renderer.xr.isPresenting)togglePause(true);
  if (isLocked){
    pointerLockWarning = "";
    pointerLockWarningLogged = false;
  }
  crosshair.style.display = isLocked ? "block" : "none";
});
document.addEventListener("mousemove", (e) => {
  if (!isLocked||gamePaused||survival.gameOver||!survival.started) return;
  if (renderer.xr.isPresenting) return;
  yawObject.rotation.y -= (e.movementX || 0) * 0.0022*settings.sense/100;
  pitchObject.rotation.x -= (e.movementY || 0) * 0.0022*settings.sense/100;
  swayTarget.set(clamp(swayTarget.x-(e.movementX||0)*.0006,-.05,.05),clamp(swayTarget.y+(e.movementY||0)*.00045,-.034,.034));
  pitchObject.rotation.x = Math.max(-PI_2, Math.min(PI_2, pitchObject.rotation.x));
});

// Desktop keys
const keys = { w:false, a:false, s:false, d:false, shift:false };
function onKey(e, down){
  if(!survival.started||gamePaused||renderer.xr.isPresenting)return;

  if(survival.gameOver)return;
  if(e.code==="KeyC")keys.c=down;
  if(e.code==="KeyW") keys.w = down;
  if(e.code==="KeyA") keys.a = down;
  if(e.code==="KeyS") keys.s = down;
  if(e.code==="KeyD") keys.d = down;
  if(e.code==="ShiftLeft" || e.code==="ShiftRight") keys.shift = down;
  if(down && !isLocked && e.code.startsWith("Arrow")){
    if(e.code==="ArrowLeft") yawObject.rotation.y += 0.12;
    if(e.code==="ArrowRight") yawObject.rotation.y -= 0.12;
    if(e.code==="ArrowUp") pitchObject.rotation.x = clamp(pitchObject.rotation.x-0.08,-PI_2,PI_2);
    if(e.code==="ArrowDown") pitchObject.rotation.x = clamp(pitchObject.rotation.x+0.08,-PI_2,PI_2);
    e.preventDefault();
  }
  if(down && e.code==="KeyE" && !e.repeat) interact();
  if(down && e.code==="KeyQ" && !e.repeat) reloadWeapon();
  if(down && e.code==="KeyB" && !e.repeat) toggleBarricade();
  if(down && e.code==="KeyU" && !e.repeat) upgradeWeapon();
  if(down && e.code==="KeyF" && !e.repeat) refillAmmo();

  if(down && e.code==="KeyV" && !e.repeat) togglePlayerCamera();
  if(down && !e.repeat && e.code==="Digit1") equipWeapon("bat");
  if(down && !e.repeat && e.code==="Digit2"){
    if(carriedGun)equipWeapon(carriedGun.id);
    else if(!drivenVehicle)showGameMessage("Gun slot empty · Roll at the mystery box");
  }
  if(e.code==="Space") e.preventDefault();
  if(down && e.code==="Space" && !e.repeat) jumpPlayer();
}
addEventListener("keydown", e => onKey(e, true));
addEventListener("keyup", e => onKey(e, false));
window.addEventListener('blur',()=>{
  clearInput();
  if(survival.started&&!survival.gameOver&&!renderer.xr.isPresenting&&!gamePaused)togglePause(true);
});
window.addEventListener('mouseup',e=>{if(e.button===2)aim=false});
window.addEventListener("mouseup",e=>{if(e.button===0)pressed=false});

function clampInsideWorld(pos, radius=PLAYER_R){
  const margin = radius + 0.02;
  pos.x = clamp(pos.x, -WORLD_HALF_X + margin, WORLD_HALF_X - margin);
  pos.z = clamp(pos.z, -WORLD_HALF_Z + margin, WORLD_HALF_Z - margin);
}

function moveWithCollisions(pos, delta, radius=PLAYER_R, ignoreCollider=null, bodyBottom=null, bodyTop=null){
  const steps=Math.ceil(Math.max(Math.abs(delta.x),Math.abs(delta.z))/.24);
  if(steps>1){
    const step=delta.clone().divideScalar(steps);
    for(let i=0;i<steps;i++)moveWithCollisions(pos,step,radius,ignoreCollider,bodyBottom,bodyTop);
    return;
  }
  const isPlayer = pos.y > PLAYER_Y * 0.5;
  if (bodyBottom === null || bodyTop === null){
    bodyBottom = isPlayer ? pos.y - PLAYER_Y : 0;
    bodyTop = isPlayer ? pos.y + 0.12 : 2;
  }
  const next = pos.clone();

  next.x += delta.x;
  clampInsideWorld(next, radius);
  for (const aabb of wallColliders){
    if (aabb === ignoreCollider) continue;

    if (aabb.minY !== undefined && (bodyTop <= aabb.minY || bodyBottom >= aabb.maxY)) continue;
    if (circleIntersectsAABB(next.x, next.z, aabb, radius)){
      if (delta.x > 0) next.x = aabb.minX - radius - 0.0005;
      else if (delta.x < 0) next.x = aabb.maxX + radius + 0.0005;
    }
  }

  next.z += delta.z;
  clampInsideWorld(next, radius);
  for (const aabb of wallColliders){
    if (aabb === ignoreCollider) continue;

    if (aabb.minY !== undefined && (bodyTop <= aabb.minY || bodyBottom >= aabb.maxY)) continue;
    if (circleIntersectsAABB(next.x, next.z, aabb, radius)){
      if (delta.z > 0) next.z = aabb.minZ - radius - 0.0005;
      else if (delta.z < 0) next.z = aabb.maxZ + radius + 0.0005;
    }
  }

  pos.copy(next);
}

function jumpPlayer(){
  if (drivenVehicle || !playerGrounded) return;
  playerVerticalVelocity = PLAYER_JUMP_SPEED;
  playerGrounded = false;
}

function updatePlayerVertical(dt){
  const position = yawObject.position;
  const previousFeet = position.y - PLAYER_Y;
  playerVerticalVelocity -= PLAYER_GRAVITY * dt;
  const nextY = position.y + playerVerticalVelocity * dt;
  const nextFeet = nextY - PLAYER_Y;
  let landingHeight = 0;

  if(playerVerticalVelocity>0){
    for(const box of wallColliders){
      if(box.minY>=position.y+.12&&box.minY<=nextY+.12&&circleIntersectsAABB(position.x,position.z,box)){
        position.y=box.minY-.121;playerVerticalVelocity=0;return;
      }
    }
  }
  if (playerVerticalVelocity <= 0){
    for (const collider of wallColliders){
      if (collider.maxY === undefined || collider.maxY <= landingHeight) continue;
      if (previousFeet >= collider.maxY - 0.02 && nextFeet <= collider.maxY &&
          circleIntersectsAABB(position.x, position.z, collider, PLAYER_R)){
        landingHeight = collider.maxY;
      }
    }
  }

  if (nextFeet <= landingHeight){
    if(!playerGrounded&&playerVerticalVelocity<-3){landing=1;stageAudio?.step(true)}
    position.y = landingHeight + PLAYER_Y;
    playerVerticalVelocity = 0;
    playerGrounded = true;
  } else {
    position.y = nextY;
    playerGrounded = false;
  }
}

function playerTouchesCivilian(x, z, bottom, top){
  if (bottom >= 2 || top <= 0) return false;
  return civilians.some(civilian => {
    const dx = x - civilian.group.position.x;
    const dz = z - civilian.group.position.z;
    return dx*dx + dz*dz < (PLAYER_R + 0.42) ** 2;
  });
}

function movePlayerWithCollisions(delta){
  const position = yawObject.position;
  const bottom = position.y - PLAYER_Y;
  const top = position.y + 0.12;
  const startX = position.x;
  moveWithCollisions(position, new THREE.Vector3(delta.x,0,0), PLAYER_R, null, bottom, top);
  if (playerTouchesCivilian(position.x, position.z, bottom, top)) position.x = startX;

  const startZ = position.z;
  moveWithCollisions(position, new THREE.Vector3(0,0,delta.z), PLAYER_R, null, bottom, top);
  if (playerTouchesCivilian(position.x, position.z, bottom, top)) position.z = startZ;
}

function positionIsClear(pos, radius, ignoreCollider=null){
  if (pos.x < -WORLD_HALF_X + radius || pos.x > WORLD_HALF_X - radius ||
      pos.z < -WORLD_HALF_Z + radius || pos.z > WORLD_HALF_Z - radius) return false;
  return !wallColliders.some(collider =>
    collider !== ignoreCollider && circleIntersectsAABB(pos.x, pos.z, collider, radius)
  );
}

function findNearestVehicle(maxDistance=8){
  let nearest = null;
  let nearestDistance = maxDistance;
  for (const vehicle of vehicles){
    const distance = yawObject.position.distanceTo(vehicle.group.position);
    if (distance < nearestDistance){
      nearest = vehicle;
      nearestDistance = distance;
    }
  }
  return nearest;
}

function toggleVehicle(){
  aim=false;motion.set(0,0,0);cancelAction();
  if (drivenVehicle){
    const vehicle = drivenVehicle;
    const yaw = vehicle.group.rotation.y;
    const right = new THREE.Vector3(Math.cos(yaw),0,-Math.sin(yaw));
    const forward = new THREE.Vector3(-Math.sin(yaw),0,-Math.cos(yaw));
    const exits = [
      vehicle.group.position.clone().addScaledVector(right,2.9),
      vehicle.group.position.clone().addScaledVector(right,-2.9),
      vehicle.group.position.clone().addScaledVector(forward,3.2),
      vehicle.group.position.clone().addScaledVector(forward,-3.2)
    ];
    const exit = exits.find(position => positionIsClear(position,PLAYER_R)&&!playerTouchesCivilian(position.x,position.z,0,2)&&!zombies.some(z=>z.state!=="dead"&&z.group.position.distanceTo(position)<1.15));
    if (!exit){
      showGameMessage("No clear space to exit the car");
      return;
    }
    drivenVehicle = null;
    thirdPersonMode = false;
    thirdPersonVehicleCamera = false;
    camera.position.set(0,0,0);
    vehicle.speed = 0;
    pitchObject.position.set(0,0,0);
    pitchObject.rotation.x = 0;
    playerVerticalVelocity = 0;
    playerGrounded = true;
    yawObject.position.set(exit.x,PLAYER_Y,exit.z);
    yawObject.rotation.y = yaw;
    return;
  }

  const vehicle = findNearestVehicle(4.6);
  if (!vehicle) return;
  drivenVehicle = vehicle;
  thirdPersonMode = false;
  vehicle.speed = 0;
  thirdPersonVehicleCamera=!renderer.xr.isPresenting;
  playerVerticalVelocity = 0;
  playerGrounded = true;
  pitchObject.position.set(0,0,0);
  pitchObject.rotation.x = 0;
  camera.position.set(0,0,0);
  yawObject.position.set(vehicle.group.position.x,1.4,vehicle.group.position.z);
  yawObject.rotation.y = vehicle.group.rotation.y;
}

function updateDrivenVehicle(dt, controls=null){
  if (!drivenVehicle) return;
  const vehicle = drivenVehicle;
  const throttle = controls ? clamp(controls.throttle,-1,1) :
    (keys.w ? 1 : 0) - (keys.s ? 1 : 0);
  const steering = controls ? clamp(controls.steering,-1,1) :
    (keys.a ? 1 : 0) - (keys.d ? 1 : 0);
  const boost = controls ? controls.boost : keys.shift;

  if (Math.abs(throttle) > 0.05) vehicle.speed += throttle*(throttle*vehicle.speed<0?24:12)*dt;
  else vehicle.speed *= Math.exp(-1.5*dt);
  vehicle.speed = clamp(vehicle.speed,-8,boost ? 30 : 21);
  if (Math.abs(vehicle.speed) > 0.5){
    const priorYaw=vehicle.group.rotation.y;
    const steerFactor = clamp(Math.abs(vehicle.speed)/5,0.2,1);
    vehicle.group.rotation.y += steering*1.25*steerFactor*dt*Math.sign(vehicle.speed);
    updateVehicleCollider(vehicle);
    if(wallColliders.some(c=>vehicleOverlapsCollider(vehicle,c))){vehicle.group.rotation.y=priorYaw;updateVehicleCollider(vehicle)}
  }

  const forward = new THREE.Vector3(0,0,-1).applyAxisAngle(upVec,vehicle.group.rotation.y);
  const movement = forward.multiplyScalar(vehicle.speed*dt);
  const before = vehicle.group.position.clone();
  const collision = moveVehicleWithCollisions(vehicle,movement);
  vehicle.group.position.y = 0;

  const pedestrianHit = collision.pedestrianHit;
  if (pedestrianHit){
    vehicle.speed = 0;
    vehicle.impactTimer = 0.24;
    vehicle.impactStrength = 0.65;
    const away = pedestrianHit.group.position.clone().sub(vehicle.group.position);
    away.y = 0;
    if (away.lengthSq() < 0.001) away.set(-forward.x,0,-forward.z);
    away.normalize();
    staggerCivilian(pedestrianHit,away);
  } else if (collision.hitObstacle || (movement.lengthSq() > 0.0001 &&
      vehicle.group.position.distanceTo(before) < movement.length()*0.75)){
    vehicle.speed = 0;
    vehicle.impactTimer = 0.2;
    vehicle.impactStrength = 0.35;
  }
  updateVehicleCollider(vehicle);
  for (const wheel of vehicle.wheels) wheel.rotation.x += vehicle.speed*dt/0.39;
  for (const wheel of vehicle.frontWheels) wheel.rotation.y = -steering*0.34;
  vehicle.group.getObjectByName("wheel").rotation.z=steering*.65;
  vehicle.body.rotation.z=lerp(vehicle.body.rotation.z,steering*vehicle.speed*.002,1-Math.exp(-7*dt));
  vehicle.impactTimer = Math.max(0, vehicle.impactTimer-dt);
  vehicle.body.rotation.x = vehicle.impactTimer > 0 ?
    Math.sin(vehicle.impactTimer*28)*vehicle.impactStrength*0.035 : 0;
  yawObject.position.set(vehicle.group.position.x,1.4,vehicle.group.position.z);
  yawObject.rotation.y = vehicle.group.rotation.y;

  if(!renderer.xr.isPresenting){
    const target=thirdPersonVehicleCamera?new THREE.Vector3(0,1.85,6.4):new THREE.Vector3(0,0,0);
    pitchObject.position.lerp(target,1-Math.exp(-9*dt));
    const end=pitchObject.position.clone().applyQuaternion(yawObject.quaternion).add(yawObject.position);
    pitchObject.position.multiplyScalar(fraction(yawObject.position,end,wallColliders,.16,vehicle.collider));
  }

}

function vehicleControlHint(){
  if (drivenVehicle) return "Driving: WASD, Shift boost, V camera, E exit";
  const door = nearestCollegeDoor();
  if (door) return `E ${door.open ? "close" : "open"} ${door.label}`;
  return "E interact";
}

let citySeed = 84217;
function cityRandom(){
  citySeed = (citySeed * 16807) % 2147483647;
  return (citySeed - 1) / 2147483646;
}

const townPalette = [
  { facade:"#cbb99c", roof:0x62584d },
  { facade:"#d2c8b3", roof:0x53565a },
  { facade:"#b8c5c1", roof:0x4e5e62 },
  { facade:"#bd9278", roof:0x5b4b44 },
  { facade:"#d7d0bd", roof:0x57534c },
  { facade:"#bdaeb0", roof:0x59535c }
];
const townBuildingMaterials = townPalette.map((style,index)=>{
  // Painted facades: high-resolution window bays, sills, rain streaks and grime.
  const canvas=document.createElement("canvas");
  canvas.width=512;canvas.height=512;
  const ctx=canvas.getContext("2d");
  ctx.fillStyle=style.facade;ctx.fillRect(0,0,512,512);
  let seed=14723+index*931;
  const rnd=()=>{seed=(seed*16807)%2147483647;return(seed-1)/2147483646;};
  for(let i=0;i<7500;i++){
    const v=Math.floor(18+rnd()*42);
    ctx.fillStyle=`rgba(${v},${v+3},${v},${rnd()*.09})`;
    ctx.fillRect(rnd()*512,rnd()*512,1+rnd()*6,2+rnd()*21);
  }
  for(let row=0;row<4;row++){
    for(let col=0;col<5;col++){
      const x=24+col*99, y=27+row*121;
      ctx.fillStyle="#5a6260";ctx.fillRect(x-6,y-8,66,85);
      ctx.fillStyle="#24363a";ctx.fillRect(x,y,54,70);
      const lit=rnd()>.83;
      ctx.fillStyle=lit?"#b6a57d":"#40565d";ctx.globalAlpha=lit?.72:.8;ctx.fillRect(x+3,y+3,48,64);ctx.globalAlpha=1;
      const shine=ctx.createLinearGradient(x,y,x+56,y+67);
      shine.addColorStop(0,"rgba(231,244,238,.21)");
      shine.addColorStop(.4,"rgba(184,208,207,.02)");
      shine.addColorStop(1,"rgba(6,13,18,.4)");
      ctx.fillStyle=shine;ctx.fillRect(x+3,y+3,48,64);
      ctx.fillStyle="#67716d";ctx.fillRect(x+25,y,4,70);
      ctx.fillStyle="#c0beb2";ctx.fillRect(x-10,y+71,75,6);
      ctx.fillStyle="rgba(29,40,40,.18)";ctx.fillRect(x-10,y+77,75,6);
      for(let k=0;k<5;k++){
        ctx.fillStyle=`rgba(23,29,28,${rnd()*.13})`;
        ctx.fillRect(x+5+rnd()*44,y+83,1+rnd()*2,16+rnd()*28);
      }
    }
  }
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  texture.minFilter=THREE.LinearMipmapLinearFilter;
  const facade=new THREE.MeshStandardMaterial({map:texture,roughness:.92,metalness:.025});
  const roof=new THREE.MeshStandardMaterial({color:style.roof,roughness:.87,metalness:.06});
  return [facade,facade,roof,facade,facade,facade];
});

function addTownBuilding(x, z, width, depth, height, styleIndex){
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(width, height, depth),
    townBuildingMaterials[styleIndex % townBuildingMaterials.length]
  );
  mesh.position.set(x, height / 2, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.cityStructure = true;
  registerDestructible(mesh);
  pushColliderFromBox(x, z, width, depth, mesh);
  return mesh;
}

function makeWeatheredConcrete(){
  const canvas=document.createElement("canvas");canvas.width=canvas.height=512;
  const ctx=canvas.getContext("2d");
  ctx.fillStyle="#777b78";ctx.fillRect(0,0,512,512);
  let rng=5632;const rand=()=>{rng=(rng*16807)%2147483647;return rng/2147483647;};
  for(let i=0;i<25000;i++){
    const shade=32+Math.floor(rand()*158);
    ctx.fillStyle=`rgba(${shade},${shade+4},${shade+2},${.02+rand()*.10})`;
    ctx.fillRect(rand()*512,rand()*512,1+rand()*5,2+rand()*14);
  }
  for(let i=0;i<100;i++){
    const x=rand()*512,y=rand()*512;
    const grad=ctx.createLinearGradient(x,y,x+rand()*40,y+90);
    grad.addColorStop(0,"rgba(39,46,43,0)");
    grad.addColorStop(1,`rgba(29,42,42,${.05+rand()*.11})`);
    ctx.fillStyle=grad;ctx.fillRect(x,y,4+rand()*19,85+rand()*120);
  }
  for(let i=0;i<25;i++){
    ctx.beginPath();ctx.strokeStyle=`rgba(18,30,31,${.08+rand()*.12})`;
    ctx.lineWidth=.5+rand();let x=rand()*512,y=rand()*512;ctx.moveTo(x,y);
    for(let j=0;j<4;j++){x+=rand()*35-17;y+=rand()*35-17;ctx.lineTo(x,y)}
    ctx.stroke();
  }
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  texture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  return texture;
}
const collegeWall=new THREE.MeshStandardMaterial({map:makeWeatheredConcrete(),color:0xaeb2ae,roughness:.91,metalness:.01});
function applyWeatheredSurface(material,path,repeatX=1,repeatY=1){
  // Load the actual supplied scanned surface from the packed art archive.
  // Keep procedural PBR material only when optional art cannot load.
  optionalTexture(path,true).then(texture=>{
    if(!texture)return;
    texture=texture.clone();texture.needsUpdate=true;texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
    texture.repeat.set(repeatX,repeatY);
    material.map=texture;
    material.color.set(0xffffff);
    material.flatShading=false;
    material.needsUpdate=true;
  }).catch(error=>console.warn("Supplied surface could not load:",path,error));
}
applyWeatheredSurface(collegeWall,"assets/extras/dirty-leaking-concrete-wall/textures/btn_krnl_u1_v1_diffuse-denoise.jpeg");
const collegeRoof = new THREE.MeshStandardMaterial({ color:0x3e474b, roughness:0.8, metalness:0.12, flatShading:true });
const collegeGlass = new THREE.MeshStandardMaterial({
  color:0x607a86, roughness:0.24, metalness:0.32,
  emissive:0x18272d, emissiveIntensity:0.24
});
const collegeFrame = new THREE.MeshStandardMaterial({ color:0x343b3c, roughness:0.76, metalness:0.18 });
const collegeDoor = new THREE.MeshStandardMaterial({ color:0x242b2c, roughness:0.72, metalness:0.12 });
const collegeWindowFrameGeometry = new THREE.BoxGeometry(3.05,1.96,0.15);
const collegeWindowGlassGeometry = new THREE.BoxGeometry(2.78,1.68,0.17);
const collegeWindowMullionGeometry = new THREE.BoxGeometry(0.07,1.68,0.2);
const collegeWindowRailGeometry = new THREE.BoxGeometry(2.78,0.07,0.2);
const collegeSignCanvas = document.createElement("canvas");
collegeSignCanvas.width = 768;
collegeSignCanvas.height = 128;
const collegeSignContext = collegeSignCanvas.getContext("2d");
collegeSignContext.fillStyle = "#182329";
collegeSignContext.fillRect(0,0,768,128);
collegeSignContext.fillStyle = "#a9c2c8";
collegeSignContext.fillRect(14,14,740,4);
collegeSignContext.font = "600 38px system-ui, sans-serif";
collegeSignContext.textAlign = "center";
collegeSignContext.textBaseline = "middle";
collegeSignContext.fillText("NORTH DEVON COLLEGE  |  PETROC",384,72);
const collegeSignTexture = new THREE.CanvasTexture(collegeSignCanvas);
const collegeSignMaterial = new THREE.MeshStandardMaterial({
  map:collegeSignTexture, roughness:0.48, metalness:0.16, emissive:0x26373e, emissiveIntensity:0.4
});

function addInteriorWall(x,z,width,depth,height){
  const wall = new THREE.Mesh(new THREE.BoxGeometry(width,height,depth),collegeWall);
  const uv=wall.geometry.attributes.uv;
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*(i<8?depth:width)/5,uv.getY(i)*height/5);
  wall.position.set(x,height/2,z);
  wall.castShadow = true;
  wall.receiveShadow = true;
  wall.userData.collegeInterior = true;
  registerDestructible(wall);
  pushColliderFromBox(x,z,width,depth,wall);
  return wall;
}

function addSurvivalDoor(x,z,width=3.4,height=3.8){

  const group = new THREE.Group();
  group.position.set(x-width/2,0,z);
  const panel = new THREE.Mesh(new THREE.BoxGeometry(width,height,0.2),collegeDoor);
  panel.position.set(width/2,height/2,0);
  panel.castShadow = true;
  group.add(panel);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(width*0.52,height*0.32,0.05),collegeGlass);
  glass.position.set(width/2,height*0.72,-0.13);
  group.add(glass);
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.07,0.55,0.08),collegeFrame);
  handle.position.set(width-0.25,height*0.48,-0.16);
  group.add(handle);
  scene.add(group);
  const collider = {
    minX:x-width/2,maxX:x+width/2,minZ:z-0.14,maxZ:z+0.14,
    minY:0,maxY:height,mesh:panel
  };
  collider.door=true;
  wallColliders.push(collider);

  resettableColliders.push(collider);

  collegeDoors.push({
    group,collider,position:new THREE.Vector3(x,0,z),
    angle:0,target:0,open:false,label:"Main entrance",health:180,maxHealth:180,broken:false
  });
}

function setCollegeDoorOpen(door,open){
  if(!open&&occupied(door.collider)){showGameMessage("Clear the entrance first");return}
  stageAudio?.cue(door.position,115,.26);layout++;
  door.open = open;
  door.target = open ? -Math.PI/2 : 0;
  if(!open&&!wallColliders.includes(door.collider))wallColliders.push(door.collider);

}

function resetCollegeDoors(){
  for (const door of collegeDoors){
    door.open = false;
    door.broken = false;
    door.health = door.maxHealth;
    door.angle = 0;
    door.target = 0;
    door.group.rotation.y = 0;
    if (!wallColliders.includes(door.collider)) wallColliders.push(door.collider);
  }
}

function updateCollegeDoors(dt){
  for (const door of collegeDoors){
    const difference = door.target-door.angle;
    door.angle += clamp(difference,-dt*2.7,dt*2.7);
    door.group.rotation.y = door.angle;
    if(door.open&&door.angle<-1.29){
      const index=wallColliders.indexOf(door.collider);
      if(index>=0)wallColliders.splice(index,1);
    }
  }
}

function nearestCollegeDoor(maxDistance=5.5){
  let nearest = null;
  let nearestDistance = maxDistance;
  for (const door of collegeDoors){
    const distance = yawObject.position.distanceTo(door.position);
    if (distance < nearestDistance){
      nearest = door;
      nearestDistance = distance;
    }
  }
  return nearest;
}

function occupied(box){
  const p=yawObject.position;
  return circleIntersectsAABB(p.x,p.z,box)||zombies.some(z=>z.state!=="dead"&&circleIntersectsAABB(z.group.position.x,z.group.position.z,box,.42));
}
function context(){
  if(drivenVehicle)return {label:"E  EXIT  ·  "+Math.round(Math.abs(drivenVehicle.speed)*3.6)+" KM/H",run:toggleVehicle};
  const p=yawObject.position,view=camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
  let best=Infinity,result=null;
  function offer(obj,range,label,run){
    const target=(obj.position||obj.group.position).clone().setY(1);
    const delta=target.clone().sub(p).setY(0);
    const distance=delta.length();
    if(distance>range)return;
    const facing=view.dot(delta.normalize());
    if(facing<-.32&&distance>2.2)return;
    if(fraction(p,target,wallColliders,0,obj.collider)<1)return;
    const score=distance-facing*1.4;
    if(score<best){best=score;result={label,run}}
  }
  const draw=carriedGun?"E  REPLACE GUN  500":"E  DRAW GUN  500";
  const extras=equippedWeapon==="bat"?"":"  ·  F  AMMO 150  ·  U  UPGRADE";
  offer(mysteryBox,3.6,draw+extras,openMysteryBox);
  for(const b of barricades)if(b.built)offer(b,4.4,"B  REMOVE  ·  E  REPAIR 30  /  "+Math.round(b.health/b.maxHealth*100)+"%",()=>repairBarricade(b));
  for(const d of collegeDoors)if(!d.broken)offer(d,5.4,d.open?"E  CLOSE DOOR":"E  OPEN DOOR",()=>setCollegeDoorOpen(d,!d.open));
  const v=findNearestVehicle(4.6);
  if(v)offer(v,4.6,"E  DRIVE",toggleVehicle);
  const b=nearestBarricade();
  if(b&&!b.built){
    const hint="B  BARRICADE 75";
    if(result)result.label+="  ·  "+hint;else result={label:hint};
  }
  return result;
}
function interact(){
  if(!survival.started||gamePaused||survival.gameOver)return;
  useTime=.32;context()?.run?.();
}

function nearestBarricade(maxDistance=4.8){
  let nearest = null;
  let distance = maxDistance;
  for (const barricade of barricades){
    const candidateDistance = yawObject.position.distanceTo(barricade.position);
    if (candidateDistance < distance){
      nearest = barricade;
      distance = candidateDistance;
    }
  }
  return nearest;
}

function setBarricadeBuilt(barricade,built){
  barricade.built = built;
  barricade.group.visible = built;
  const index = wallColliders.indexOf(barricade.collider);
  if (built && index < 0) wallColliders.push(barricade.collider);
  if (!built && index >= 0) wallColliders.splice(index,1);
}

function toggleBarricade(){
  if(drivenVehicle||gamePaused)return;
  if (!survival.started || survival.gameOver) return;
  const barricade = nearestBarricade();
  if (!barricade){
    showGameMessage("Move to the main entrance to barricade it");
    return;
  }
  if (barricade.built){
    setBarricadeBuilt(barricade,false);
    barricade.health = barricade.maxHealth;
    barricade.lastWarningHealth = barricade.maxHealth;
    showGameMessage("Entrance barricade removed");
    return;
  }
  const cost = 75;
  if(occupied(barricade.collider)){showGameMessage("Step clear of the build site");return}
  if (survival.coins < cost){
    showGameMessage(`Barricades cost ${cost} coins`);
    return;
  }
  survival.coins -= cost;
  barricade.health = barricade.maxHealth;
  barricade.lastWarningHealth = barricade.maxHealth;
  setBarricadeBuilt(barricade,true);
  stageAudio?.cue(barricade.position,150,.18);
  if(!mission){mission=true;survival.coins+=125;showGameMessage("Entrance reinforced  +125 coins");return}
  showGameMessage("Entrance barricaded");
}

function repairBarricade(barricade){
  if (barricade.health >= barricade.maxHealth){
    showGameMessage("Barricade is intact");
    return;
  }
  const cost = 30;
  if (survival.coins < cost){
    showGameMessage(`Repair costs ${cost} coins`);
    return;
  }
  survival.coins -= cost;
  barricade.health = Math.min(barricade.maxHealth,barricade.health+40);
  barricade.lastWarningHealth = barricade.health;
  setBarricadeBuilt(barricade,true);
  showGameMessage(`Barricade repaired: ${Math.ceil(barricade.health/barricade.maxHealth*100)}%`);
}

function damageBarricade(barricade,damage){
  if (!barricade.built) return;
  barricade.health = Math.max(0,barricade.health-damage);
  if (barricade.health === 0){
    setBarricadeBuilt(barricade,false);
    showGameMessage("Entrance barricade broken");
  } else if (barricade.health <= barricade.lastWarningHealth-36){
    barricade.lastWarningHealth = barricade.health;
    showGameMessage(`Barricade taking damage: ${Math.ceil(barricade.health)} remaining`);
  }
}

function addCollegeBuilding(x,z,width,depth,height,floors,enterable=false){
  let building = null;
  if (enterable){
    const frontZ = z-depth/2;
    const backZ = z+depth/2;
    const sideThickness = 0.48;
    const doorWidth = 3.4;
    const frontSegmentWidth = (width-doorWidth)/2;
    addInteriorWall(x-frontSegmentWidth/2-doorWidth/2,frontZ,frontSegmentWidth,sideThickness,height);
    addInteriorWall(x+frontSegmentWidth/2+doorWidth/2,frontZ,frontSegmentWidth,sideThickness,height);
    addInteriorWall(x,backZ,width,sideThickness,height);
    addInteriorWall(x-width/2,z,sideThickness,depth,height);
    addInteriorWall(x+width/2,z,sideThickness,depth,height);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(width-1,depth-1),
      new THREE.MeshStandardMaterial({ color:0x565a58, roughness:0.72, metalness:0.04 })
    );

    floor.rotation.x = -Math.PI/2;
    applyWeatheredSurface(floor.material,"assets/extras/cement-floor-with-leaves-scan/textures/suelo_u1_v1_4.jpg",12,5);
    floor.position.set(x,0.06,z);
    floor.receiveShadow = true;
    scene.add(floor);
    const ceiling = new THREE.Mesh(
      new THREE.BoxGeometry(width,0.28,depth),
      collegeRoof
    );
    ceiling.position.set(x,height,z);
    ceiling.receiveShadow = true;
    scene.add(ceiling);

    const corridorHalf = 2.25;
    const partitionStart = frontZ+1.5;
    const partitionEnd = backZ-1.5;
    const doorCenters = [z-5.2,z+5.2];
    for (const side of [-1,1]){
      let cursor = partitionStart;
      for (const center of doorCenters){
        const end = center-0.9;
        if (end>cursor) addInteriorWall(x+side*corridorHalf,(cursor+end)/2,0.24,end-cursor,height);
        cursor = center+0.9;
      }
      if (partitionEnd>cursor){
        addInteriorWall(x+side*corridorHalf,(cursor+partitionEnd)/2,0.24,partitionEnd-cursor,height);
      }
    }
    for (const crossZ of [z-1.2,z+1.2]){
      const sideRoomWidth = width/2-corridorHalf-0.25;
      addInteriorWall(x-width/4-corridorHalf/2,crossZ,sideRoomWidth,0.2,height);
      addInteriorWall(x+width/4+corridorHalf/2,crossZ,sideRoomWidth,0.2,height);
    }

    const deskMaterial = new THREE.MeshStandardMaterial({ color:0x514b43, roughness:0.82 });
    const metalFurniture = new THREE.MeshStandardMaterial({ color:0x333b3d, roughness:0.58, metalness:0.36 });
    const computerMaterial = new THREE.MeshStandardMaterial({ color:0x171d20, roughness:0.65 });
    for (const side of [-1,1]){
      for (let row=0; row<2; row++){
        for (let column=0; column<3; column++){
          const deskX = x+side*(corridorHalf+5.2+column*3.1);
          const deskZ = z-7+row*7;
          const desk = new THREE.Mesh(new THREE.BoxGeometry(2.4,0.16,1.35),deskMaterial);
          desk.position.set(deskX,0.92,deskZ);
          desk.castShadow = true;
          scene.add(desk);
          pushColliderFromBox(deskX,deskZ,2.4,1.35,desk);
          for (const legX of [-1,1]){
            const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12,0.86,0.12),metalFurniture);
            leg.position.set(deskX+legX*1.02,0.44,deskZ);
            scene.add(leg);
          }
          const monitor = new THREE.Mesh(new THREE.BoxGeometry(0.78,0.55,0.12),computerMaterial);
          monitor.position.set(deskX,1.28,deskZ-0.35);
          monitor.castShadow = true;
          scene.add(monitor);
        }
      }
    }
    const fixtureMaterial = new THREE.MeshStandardMaterial({
      color:0xd9e1d5,emissive:0x8caa91,emissiveIntensity:1.15,roughness:0.7
    });
    for (const lightZ of [z-8,z,z+8]){
      const fixture = new THREE.Mesh(new THREE.BoxGeometry(2.8,0.12,0.38),fixtureMaterial);
      fixture.position.set(x,height-0.28,lightZ);
      scene.add(fixture);
      const interiorLight = new THREE.PointLight(0xd0d5c7,35,24,2);
      interiorLight.position.set(x, 4.1, lightZ);
      scene.add(interiorLight);
    }
    addSurvivalDoor(x,frontZ-0.16,doorWidth,3.8);
    const lintel=new THREE.Mesh(new THREE.BoxGeometry(3.4,height-3.8,.48),collegeWall);
    lintel.position.set(x,(height+3.8)/2,frontZ);scene.add(lintel);
    pushColliderFromBox(x,frontZ,3.4,.48,lintel);
  } else {
    building = addTownBuilding(x,z,width,depth,height,0);
    building.material = [collegeWall,collegeWall,collegeRoof,collegeWall,collegeWall,collegeWall];
    building.userData.collegeBuilding = true;
  }

  const addWindow = (windowX,windowY,windowZ,rotationY=0) => {
    const frame = new THREE.Mesh(collegeWindowFrameGeometry,collegeFrame);
    const glass = new THREE.Mesh(collegeWindowGlassGeometry,collegeGlass);
    const mullion = new THREE.Mesh(collegeWindowMullionGeometry,collegeFrame);
    const rail = new THREE.Mesh(collegeWindowRailGeometry,collegeFrame);
    for (const part of [frame,glass,mullion,rail]){
      part.position.set(windowX,windowY,windowZ);
      part.rotation.y = rotationY;
      part.castShadow = true;
      part.receiveShadow = true;
      scene.add(part);
    }
  };

  const floorHeight = (height-1.2)/floors;
  const windowRows = Math.max(1,Math.floor((depth-5)/4.3));
  const frontColumns = Math.max(2,Math.floor((width-5)/6));
  for (let floor=0; floor<floors; floor++){
    const y = 2.25 + floor*floorHeight;
    for (let column=0; column<frontColumns; column++){
      const windowX = x+(column-(frontColumns-1)/2)*(width-7)/(frontColumns-1);
      if (floor===0 && Math.abs(windowX-x)<3.2) continue;
      addWindow(windowX,y,z-depth/2-(enterable?.31:.09));
      addWindow(windowX,y,z+depth/2+(enterable?.31:.09),Math.PI);
    }
    const sideColumns = Math.max(1,windowRows);
    for (let column=0; column<sideColumns; column++){
      const windowZ = z+(column-(sideColumns-1)/2)*(depth-5)/Math.max(1,sideColumns-1);
      addWindow(x-width/2-(enterable?.31:.09),y,windowZ,-Math.PI/2);
      addWindow(x+width/2+(enterable?.31:.09),y,windowZ,Math.PI/2);
    }
  }

  const frontZ = z-depth/2-0.14;
  if (!enterable){
    const door = new THREE.Mesh(new THREE.BoxGeometry(3.1,3.75,0.22),collegeDoor);
    door.position.set(x,1.88,frontZ);
    door.castShadow = true;
    scene.add(door);
    const doorGlass = new THREE.Mesh(new THREE.BoxGeometry(1.7,1.35,0.05),collegeGlass);
    doorGlass.position.set(x,2.65,frontZ-0.14);
    scene.add(doorGlass);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.07,0.58,0.08),collegeFrame);
    handle.position.set(x+1.15,1.9,frontZ-0.17);
    scene.add(handle);
  }

  const canopy = new THREE.Mesh(new THREE.BoxGeometry(5.5,0.22,1.35),collegeRoof);
  canopy.position.set(x,3.95,z-depth/2-0.76);
  canopy.castShadow = true;
  canopy.receiveShadow = true;
  scene.add(canopy);
  const sign = new THREE.Mesh(new THREE.BoxGeometry(Math.min(width-4,24),1.45,0.2),collegeSignMaterial);
  sign.position.set(x,height-1.25,z-depth/2-0.35);
  sign.castShadow = true;
  scene.add(sign);

  if (!enterable){
    const foundation = new THREE.Mesh(new THREE.BoxGeometry(width+0.6,0.55,depth+0.6),collegeFrame);
    foundation.position.set(x,0.28,z);
    foundation.receiveShadow = true;
    scene.add(foundation);
  }
  return building;
}

function createMuddyGroundTexture(){
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#39413b";
  ctx.fillRect(0,0,256,256);
  const tones = ["#303a36","#465049","#50524a","#282f2e","#64645a"];
  for (let i=0; i<36; i++){
    ctx.globalAlpha = 0.08+Math.random()*0.13;
    ctx.fillStyle = tones[Math.floor(Math.random()*tones.length)];
    ctx.beginPath();
    ctx.ellipse(
      Math.random()*256,Math.random()*256,12+Math.random()*30,5+Math.random()*15,
      Math.random()*Math.PI,0,Math.PI*2
    );
    ctx.fill();
  }
  for (let i=0; i<1800; i++){
    const x = Math.random()*256;
    const y = Math.random()*256;
    const radius = 0.5+Math.random()*4.5;
    ctx.globalAlpha = 0.08+Math.random()*0.22;
    ctx.fillStyle = tones[Math.floor(Math.random()*tones.length)];
    ctx.beginPath();
    ctx.ellipse(x,y,radius*1.7,radius,Math.random()*Math.PI,0,Math.PI*2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set((WORLD_HALF_X*2+300)/9,(WORLD_HALF_Z*2+300)/9);
  texture.anisotropy = Math.min(8,renderer.capabilities.getMaxAnisotropy());
  return texture;
}

const puddleMaterial = new THREE.MeshStandardMaterial({
  color:0x27343b, roughness:0.12, metalness:0.52, transparent:true, opacity:0.72
});
function addPuddle(x,z,width,depth,rotation=0){
  const puddle = new THREE.Mesh(new THREE.CircleGeometry(1,20),puddleMaterial);
  puddle.rotation.x = -Math.PI/2;
  puddle.rotation.z = rotation;
  puddle.position.set(x,0.045,z);
  puddle.scale.set(width,depth,1);
  puddle.receiveShadow = true;
  scene.add(puddle);
}

function addRoad(points, width, material, y=0.035){
  for (let i=1; i<points.length; i++){
    const start = points[i-1];
    const end = points[i];
    const dx = end.x - start.x;
    const dz = end.z - start.z;
    const length = Math.sqrt(dx*dx + dz*dz);
    if (length > 8) driveSegments.push({ start:start.clone(), end:end.clone(), width, length });
    const segment = new THREE.Mesh(new THREE.BoxGeometry(length, 0.08, width), material);
    segment.position.set((start.x + end.x) / 2, y, (start.z + end.z) / 2);
    segment.rotation.y = -Math.atan2(dz, dx);
    segment.receiveShadow = true;
    scene.add(segment);
  }
}

function addParkingLot(center, columns, rows, spaceWidth=3.2, spaceLength=6.4){
  const width = columns * spaceWidth;
  const depth = rows * spaceLength;
  const asphalt = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth),
    new THREE.MeshStandardMaterial({ color:0x454b4d, roughness:0.34, metalness:0.15 })
  );
  asphalt.rotation.x = -Math.PI/2;
  asphalt.position.set(center.x, 0.025, center.z);
  asphalt.receiveShadow = true;
  scene.add(asphalt);

  const paint = new THREE.MeshStandardMaterial({ color:0xe6e1ca, roughness:1 });
  for (let column=0; column<=columns; column++){
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.025, depth), paint);
    stripe.position.set(center.x + (column-columns/2)*spaceWidth, 0.05, center.z);
    scene.add(stripe);
  }
  for (let row=0; row<=rows; row++){
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(width, 0.025, 0.1), paint);
    stripe.position.set(center.x, 0.05, center.z + (row-rows/2)*spaceLength);
    scene.add(stripe);
  }
  for (let row=0; row<rows; row++){
    for (let column=0; column<columns; column++){
      parkingSpots.push({
        position:new THREE.Vector3(
          center.x + (column-(columns-1)/2)*spaceWidth,
          0,
          center.z + (row-(rows-1)/2)*spaceLength
        ),
        yaw:0
      });
    }
  }
}

const treeBarkMaterial = new THREE.MeshStandardMaterial({ color:0x403b33, roughness:1, flatShading:true });
const treeCanopyMaterials = [
  new THREE.MeshStandardMaterial({ color:0x34433d, roughness:1, flatShading:true }),
  new THREE.MeshStandardMaterial({ color:0x435047, roughness:1, flatShading:true }),
  new THREE.MeshStandardMaterial({ color:0x293a35, roughness:1, flatShading:true })
];
function addTree(x, z, scale=1){
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.2*scale,0.38*scale,3.8*scale,8),
    treeBarkMaterial
  );
  trunk.position.set(x,1.9*scale,z);
  trunk.castShadow = true;
  scene.add(trunk);
  for (let tier=0; tier<3; tier++){
    const radius = (2.1-tier*0.42)*scale;
    const height = (3.4-tier*0.18)*scale;
    const crown = new THREE.Mesh(
      new THREE.ConeGeometry(radius,height,7,1),
      treeCanopyMaterials[Math.floor(cityRandom()*treeCanopyMaterials.length)]
    );
    crown.position.set(x,(3.2+tier*1.35)*scale,z);
    crown.castShadow = true;
    crown.receiveShadow = true;
    scene.add(crown);
  }
}

function buildSurvivalCampus(){
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(WORLD_HALF_X*2+40,WORLD_HALF_Z*2+40),
    new THREE.MeshStandardMaterial({
      map:createMuddyGroundTexture(), roughness:0.85, metalness:0.02
    })
  );
  ground.rotation.x = -Math.PI/2;
  ground.position.y = -0.035;
  ground.receiveShadow = true;
  scene.add(ground);

  const asphalt = new THREE.MeshStandardMaterial({ color:0x303738, roughness:0.28, metalness:0.2 });
  const concrete = new THREE.MeshStandardMaterial({ color:0x555b59, roughness:0.56, metalness:0.08 });
  applyWeatheredSurface(concrete, "assets/extras/cement-floor-with-leaves-scan/textures/suelo_u1_v1_4.jpg", 15, 3);
  const roadMarking = new THREE.MeshStandardMaterial({ color:0x8c8a7f, roughness:0.78 });
  const path = new THREE.Mesh(new THREE.PlaneGeometry(90,18),concrete);
  path.rotation.x = -Math.PI/2;
  path.position.set(0,0.015,-8);
  path.receiveShadow = true;
  scene.add(path);
  addRoad([
    new THREE.Vector3(-170,0,-112),
    new THREE.Vector3(-70,0,-106),
    new THREE.Vector3(75,0,-108),
    new THREE.Vector3(170,0,-105)
  ],11,asphalt,0.025);
  addRoad([
    new THREE.Vector3(105,0,-105),
    new THREE.Vector3(110,0,-25),
    new THREE.Vector3(105,0,55),
    new THREE.Vector3(105,0,140)
  ],8,asphalt,0.025);
  addParkingLot(new THREE.Vector3(-115,0,-112),10,4,3.2,6.4);

  const campusBuildings = [
    [0,12,70,30,12,3,true],
    [82,25,58,30,9,2,false],
    [82,-50,54,30,9,2,false],
    [-78,-50,52,30,9,2,false]
  ];
  for (const [x,z,width,depth,height,floors,enterable] of campusBuildings){
    addCollegeBuilding(x,z,width,depth,height,floors,enterable);
  }

  const fenceMaterial = new THREE.MeshStandardMaterial({ color:0x394244, roughness:0.72, metalness:0.42 });
  for (const z of [-205,205]){
    for (let x=-220; x<220; x+=18){
      const panel = new THREE.Mesh(new THREE.BoxGeometry(17,1.35,0.12),fenceMaterial);
      panel.position.set(x,0.68,z);
      panel.castShadow = true;
      scene.add(panel);
      pushColliderFromBox(x,z,17,0.12,panel);
    }
  }
  for (const x of [-225,225]){
    for (let z=-190; z<190; z+=18){
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.12,1.35,17),fenceMaterial);
      panel.position.set(x,0.68,z);
      panel.castShadow = true;
      scene.add(panel);
      pushColliderFromBox(x,z,0.12,17,panel);
    }
  }

  const campusTrees = [
    [-175,-165,1.45],[-148,-38,1.15],[-175,72,1.3],[-135,155,1.2],
    [-88,148,1.05],[5,158,1.25],[92,165,1.35],[170,145,1.25],
    [180,75,1.35],[174,-18,1.2],[165,-160,1.5],[95,-172,1.1],
    [5,-185,1.4],[-90,-174,1.25],[-170,12,1.3],[90,78,1.05]
  ];
  for (const [x,z,scale] of campusTrees) addTree(x,z,scale);

  const campusPuddles = [
    [-68,-12,4.2,1.7,-0.2],[-7,-18,2.4,1.1,0.5],[75,-13,4.8,1.5,0.2],
    [-80,68,3.1,1.4,0.7],[10,70,3.7,1.5,-0.35],[83,73,4,1.7,0.4],
    [-148,-90,5.2,2,0.1],[-98,-143,3.4,1.4,-0.4],[94,-87,4,1.6,0.3]
  ];
  for (const [x,z,width,depth,rotation] of campusPuddles){
    addPuddle(x,z,width,depth,rotation);
  }

  const lampPostMaterial = new THREE.MeshStandardMaterial({ color:0x30383a, roughness:0.6, metalness:0.46 });
  const lampBulbMaterial = new THREE.MeshStandardMaterial({
    color:0xc2c8b7, emissive:0xd9c993, emissiveIntensity:0.55, roughness:0.32
  });
  for (const [x,z] of [[-90,-80],[0,-83],[92,-75],[-104,76],[100,77]]){
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12,0.18,7.2,8),lampPostMaterial);
    pole.position.set(x,3.6,z);
    pole.castShadow = true;
    scene.add(pole);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.9,0.22,0.42),lampBulbMaterial);
    head.position.set(x,7.2,z);
    scene.add(head);
    const light = new THREE.PointLight(0xc0c9cd,0.45,22,2);
    light.position.set(x,6.8,z);
    scene.add(light);
  }

  const debrisMaterials = [
    new THREE.MeshStandardMaterial({ color:0x454947, roughness:0.95 }),
    new THREE.MeshStandardMaterial({ color:0x5c5144, roughness:0.98 }),
    new THREE.MeshStandardMaterial({ color:0x777a72, roughness:0.9 })
  ];
  for (let i=0; i<36; i++){
    const x = (Math.random()-0.5)*150;
    const z = (Math.random()-0.5)*150;
    const blocked = wallColliders.some(c =>
      x>c.minX-2 && x<c.maxX+2 && z>c.minZ-2 && z<c.maxZ+2
    );
    if (blocked || Math.hypot(x,z)<13) continue;
    const debris = new THREE.Mesh(
      new THREE.BoxGeometry(0.25+Math.random()*1.1,0.08+Math.random()*0.22,0.3+Math.random()*0.8),
      debrisMaterials[Math.floor(Math.random()*debrisMaterials.length)]
    );
    debris.position.set(x,0.05,z);
    debris.rotation.y = Math.random()*Math.PI;
    debris.rotation.z = (Math.random()-0.5)*0.4;
    debris.castShadow = true;
    scene.add(debris);
  }
}

const vehiclePaint = new THREE.MeshStandardMaterial({ color:0xffffff, metalness:0.18, roughness:0.58, flatShading:true });
const vehicleGlass = new THREE.MeshStandardMaterial({
  color:0x7797a2, metalness:0.1, roughness:0.35, flatShading:true,
  transparent:true, opacity:0.31, side:THREE.DoubleSide
});
const vehicleRubber = new THREE.MeshStandardMaterial({ color:0x24272b, roughness:1, flatShading:true });
const vehicleLamp = new THREE.MeshStandardMaterial({ color:0xf6e8aa, emissive:0x665a32, roughness:0.45 });
const vehicleTailLamp = new THREE.MeshStandardMaterial({ color:0xa5362e, emissive:0x35100d, roughness:0.55 });
const vehicleGeometries = {
  body:new THREE.BoxGeometry(2.2,0.68,4.2),
  roof:new THREE.BoxGeometry(1.78,0.18,2.2),
  pillar:new THREE.BoxGeometry(0.13,0.62,0.13),
  window:new THREE.PlaneGeometry(1.55,0.46),
  wheel:new THREE.CylinderGeometry(0.39,0.39,0.26,10),
  lamp:new THREE.BoxGeometry(0.32,0.18,0.08),
  bumper:new THREE.BoxGeometry(2.12,0.16,0.16)
};
const steeringWheelGeometry = new THREE.TorusGeometry(0.18,0.025,6,12);

function updateVehicleCollider(vehicle){
  const yaw = vehicle.group.rotation.y;
  const halfX = Math.abs(Math.cos(yaw))*1.1 + Math.abs(Math.sin(yaw))*2.1;
  const halfZ = Math.abs(Math.sin(yaw))*1.1 + Math.abs(Math.cos(yaw))*2.1;
  vehicle.collider.minX = vehicle.group.position.x-halfX;
  vehicle.collider.maxX = vehicle.group.position.x+halfX;
  vehicle.collider.minZ = vehicle.group.position.z-halfZ;
  vehicle.collider.maxZ = vehicle.group.position.z+halfZ;
  vehicle.collider.minY = 0;
  vehicle.collider.maxY = 2.2;
}

function vehicleOverlapsCollider(vehicle, other){
  if (other === vehicle.collider ||
      (other.minY !== undefined &&
       (vehicle.collider.maxY <= other.minY || vehicle.collider.minY >= other.maxY))) return false;
  return vehicle.collider.minX < other.maxX && vehicle.collider.maxX > other.minX &&
    vehicle.collider.minZ < other.maxZ && vehicle.collider.maxZ > other.minZ;
}

function moveVehicleWithCollisions(vehicle, delta){
  const steps = Math.max(1,Math.ceil(delta.length()/0.3));
  const stepX = delta.x/steps;
  const stepZ = delta.z/steps;
  let hitObstacle = false;
  let pedestrianHit = null;

  for (let i=0; i<steps; i++){
    const previousX = vehicle.group.position.x;
    const previousZ = vehicle.group.position.z;
    for (const [axis,amount] of [["x",stepX],["z",stepZ]]){
      if (!amount) continue;
      vehicle.group.position[axis] += amount;
      clampInsideWorld(vehicle.group.position,VEHICLE_RADIUS);
      updateVehicleCollider(vehicle);
      if (wallColliders.some(collider => vehicleOverlapsCollider(vehicle,collider))){
        vehicle.group.position[axis] = axis === "x" ? previousX : previousZ;
        updateVehicleCollider(vehicle);
        hitObstacle = true;
      }
    }

    pedestrianHit = civilians.find(civilian =>
      circleIntersectsAABB(civilian.group.position.x,civilian.group.position.z,vehicle.collider,0.45)
    ) || null;
    if (pedestrianHit){
      vehicle.group.position.x = previousX;
      vehicle.group.position.z = previousZ;
      updateVehicleCollider(vehicle);
      break;
    }
  }

  return { hitObstacle, pedestrianHit };
}

function createVehicle(spawn, color){
  const group = new THREE.Group();
  const paint = vehiclePaint.clone();
  paint.color.setHex(color);
  const body = new THREE.Mesh(vehicleGeometries.body, paint);
  body.position.y = 0.78;
  group.add(body);
  const roof = new THREE.Mesh(vehicleGeometries.roof, paint);
  roof.position.set(0,1.78,0.15);
  group.add(roof);
  for (const x of [-0.8,0.8]){
    for (const z of [-0.91,1.21]){
      const pillar = new THREE.Mesh(vehicleGeometries.pillar, paint);
      pillar.position.set(x,1.43,z);
      group.add(pillar);
    }
  }
  const windshield = new THREE.Mesh(vehicleGeometries.window, vehicleGlass);
  windshield.position.set(0,1.48,-0.96);
  windshield.rotation.y = Math.PI;
  group.add(windshield);
  const rearWindow = new THREE.Mesh(vehicleGeometries.window, vehicleGlass);
  rearWindow.position.set(0,1.48,1.26);
  group.add(rearWindow);
  for (const x of [-0.89,0.89]){
    const sideWindow = new THREE.Mesh(vehicleGeometries.window, vehicleGlass);
    sideWindow.position.set(x,1.48,0.15);
    sideWindow.rotation.y = x < 0 ? -Math.PI/2 : Math.PI/2;
    group.add(sideWindow);
  }
  const dashboard = new THREE.Mesh(new THREE.BoxGeometry(1.65,0.18,0.55), vehicleRubber);
  dashboard.position.set(0,1.16,-0.65);
  group.add(dashboard);
  const steeringWheel = new THREE.Mesh(steeringWheelGeometry, vehicleRubber);
  steeringWheel.position.set(0,1.2,-0.95);
  group.add(steeringWheel);
  steeringWheel.name="wheel";
  const seatMat=vehicleRubber;
  for(const x of [-.49,.49]){
    const seat=new THREE.Mesh(new THREE.BoxGeometry(.6,.58,.18),seatMat);
    seat.position.set(x,1.29,.45);group.add(seat);
    const rest=new THREE.Mesh(new THREE.BoxGeometry(.36,.18,.15),seatMat);
    rest.position.set(x,1.63,.45);group.add(rest);
  }
  const plate=new THREE.Mesh(new THREE.BoxGeometry(.58,.13,.035),vehicleLamp);
  plate.position.set(0,.7,2.129);group.add(plate);
  const trim=new THREE.Mesh(new THREE.BoxGeometry(2.12,.067,.09),vehicleRubber);
  trim.position.set(0,1.055,2.089);group.add(trim);
  const frontBumper = new THREE.Mesh(vehicleGeometries.bumper, vehicleRubber);
  frontBumper.position.set(0,0.5,-2.08);
  group.add(frontBumper);
  const rearBumper = frontBumper.clone();
  rearBumper.position.z = 2.08;
  group.add(rearBumper);
  const wheels = [];
  const frontWheels = [];
  for (const x of [-1.12,1.12]){
    for (const z of [-1.38,1.38]){
      const wheel = new THREE.Mesh(vehicleGeometries.wheel, vehicleRubber);
      wheel.rotation.z = Math.PI/2;
      wheel.position.set(x,0.4,z);
      wheels.push(wheel);
      if (z < 0) frontWheels.push(wheel);
      group.add(wheel);
    }
  }
  for (const x of [-0.68,0.68]){
    const headlight = new THREE.Mesh(vehicleGeometries.lamp, vehicleLamp);
    headlight.position.set(x,0.84,-2.13);
    group.add(headlight);
    const taillight = new THREE.Mesh(vehicleGeometries.lamp, vehicleTailLamp);
    taillight.position.set(x,0.84,2.13);
    group.add(taillight);
  }
  group.position.copy(spawn.position);
  group.rotation.y = spawn.yaw;
  scene.add(group);
  const vehicle = {
    group, body, wheels, frontWheels, speed:0, impactTimer:0, impactStrength:0,
    initialPosition:spawn.position.clone(),
    initialYaw:spawn.yaw,
    collider:{ mesh:group, minX:0, maxX:0, minZ:0, maxZ:0 }
  };
  updateVehicleCollider(vehicle);
  wallColliders.push(vehicle.collider);
  vehicles.push(vehicle);
  return vehicle;
}

function findRoadVehicleSpawn(){
  for (let attempt=0; attempt<160; attempt++){
    const segment = driveSegments[Math.floor(Math.random()*driveSegments.length)];
    if (!segment || segment.width < 4.2) continue;
    const dx = segment.end.x-segment.start.x;
    const dz = segment.end.z-segment.start.z;
    const t = 0.12 + Math.random()*0.76;
    const lateral = (Math.random()-0.5)*Math.max(0,segment.width-2.6);
    const position = new THREE.Vector3(
      segment.start.x + dx*t - dz/segment.length*lateral,
      0,
      segment.start.z + dz*t + dx/segment.length*lateral
    );
    if (positionIsClear(position, VEHICLE_RADIUS)){
      return { position, yaw:Math.atan2(-dx,-dz) };
    }
  }
  return null;
}

function spawnVehicles(){
  const colors = [0xc64d43,0x3c7895,0xd4b957,0x71866a,0xd7d8d1,0x664c77,0x333a40];
  const unusedSpots = [...parkingSpots];
  for (let i=0; i<6; i++){
    let spawn = null;
    if (i === 0 && unusedSpots.length){
      const startingPosition = new THREE.Vector3(0,0,-15);
      let closestIndex = 0;
      for (let spotIndex=1; spotIndex<unusedSpots.length; spotIndex++){
        if (unusedSpots[spotIndex].position.distanceToSquared(startingPosition) <
            unusedSpots[closestIndex].position.distanceToSquared(startingPosition)) closestIndex = spotIndex;
      }
      const firstSpot = unusedSpots.splice(closestIndex,1)[0];
      if (positionIsClear(firstSpot.position, VEHICLE_RADIUS)) spawn = firstSpot;
    } else if (i < 8 && unusedSpots.length){
      const attempts = unusedSpots.length;
      for (let attempt=0; attempt<attempts; attempt++){
        const index = Math.floor(Math.random()*unusedSpots.length);
        const spot = unusedSpots.splice(index,1)[0];
        if (positionIsClear(spot.position, VEHICLE_RADIUS)){
          spawn = spot;
          break;
        }
      }
    }
    if (!spawn) spawn = findRoadVehicleSpawn();
    if (spawn) createVehicle(spawn, colors[Math.floor(Math.random()*colors.length)]);
  }
}

buildSurvivalCampus();
batchWindows(scene,[collegeWindowFrameGeometry,collegeWindowGlassGeometry,collegeWindowMullionGeometry,collegeWindowRailGeometry]);
const campus=dressCampus(scene,optionalTexture,box=>{wallColliders.push(box);resettableColliders.push(box)});
applyGraphicsPreset();
const alley=collegeWall.clone();
applyWeatheredSurface(alley,"assets/extras/dirty-leaking-concrete-wall/textures/btn_krnl_u2_v1_diffuse-denoise.jpeg",5,2);
for(const mesh of scene.children)if(mesh.userData.collegeBuilding)mesh.material=[alley,alley,collegeRoof,alley,alley,alley];
createVehicle({position:new THREE.Vector3(-10,0,-13),yaw:.42},0x42606c);
createVehicle({position:new THREE.Vector3(13,0,-11),yaw:-.7},0x985537);
spawnVehicles();

// RESURGENCE environmental dressing — batched to minimise draw calls on Quest.
const stormDecorations=[];
function decorateSurvivalCampus(){
  let seed=921557;
  const random=()=>{seed=(seed*48271)%2147483647;return (seed-1)/2147483646;};
  const foliageMaterial=new THREE.MeshStandardMaterial({
    color:0x576651,roughness:1,side:THREE.DoubleSide,metalness:0
  });
  const thinBladePositions=[
    -.16,0,0,   -.06,.77,0,    .11,0,0,
    .16,0,.03,  .01,.57,.08,  -.15,0,.03,
    0,0,-.14,   .04,.68,.01,  0,0,.14
  ];
  const bladeGeo=new THREE.BufferGeometry();
  bladeGeo.setAttribute("position",new THREE.Float32BufferAttribute(thinBladePositions,3));
  bladeGeo.computeVertexNormals();
  const grassCount=1550;
  const grass=new THREE.InstancedMesh(bladeGeo,foliageMaterial,grassCount);
  const matrixProxy=new THREE.Object3D();
  let placed=0;
  for(let tries=0;tries<grassCount*6&&placed<grassCount;tries++){
    const x=(random()-.5)*415,z=(random()-.5)*365;
    if (Math.abs(z+8)<12&&Math.abs(x)<54)continue;
    if (Math.abs(z+105)<8&&x>-185&&x<185)continue;
    if (Math.abs(x-105)<7&&z>-140&&z<155)continue;
    if ([[0,12,70,30],[82,25,58,30],[82,-50,54,30],[-78,-50,52,30]].some(([bx,bz,bw,bd])=>
      Math.abs(x-bx)<bw/2+2&&Math.abs(z-bz)<bd/2+2))continue;
    matrixProxy.position.set(x,.02,z);
    matrixProxy.rotation.y=random()*Math.PI*2;
    const size=.3+random()*.85;
    matrixProxy.scale.set(size,size*(.7+random()*.6),size);
    matrixProxy.updateMatrix();
    grass.setMatrixAt(placed++,matrixProxy.matrix);
  }
  grass.count=placed;
  grass.instanceMatrix.needsUpdate=true;
  grass.frustumCulled=false;
  scene.add(grass);

  const debrisGeos=[
    new THREE.BoxGeometry(1,.12,.52),
    new THREE.BoxGeometry(.5,.06,.45),
    new THREE.IcosahedronGeometry(.16,0)
  ];
  const debrisMats=[
    new THREE.MeshStandardMaterial({color:0x555249,roughness:.97}),
    new THREE.MeshStandardMaterial({color:0x393f40,roughness:.9}),
    new THREE.MeshStandardMaterial({color:0x767970,roughness:1})
  ];
  for(let kind=0;kind<3;kind++){
    const count=kind===2?190:80;
    const bits=new THREE.InstancedMesh(debrisGeos[kind],debrisMats[kind],count);
    for(let i=0;i<count;i++){
      const x=(random()-.5)*365;
      const z=(random()-.5)*345;
      matrixProxy.position.set(x,.05+random()*.05,z);
      matrixProxy.rotation.set((random()-.5)*.35,random()*Math.PI*2,(random()-.5)*.35);
      const scale=.2+random()*.85;
      matrixProxy.scale.setScalar(scale);
      matrixProxy.updateMatrix();bits.setMatrixAt(i,matrixProxy.matrix);
    }
    bits.instanceMatrix.needsUpdate=true;
    scene.add(bits);
  }
  const wetMaterial=new THREE.MeshStandardMaterial({
    color:0x253b42,roughness:.12,metalness:.62,
    transparent:true,opacity:.57,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1
  });
  const puddles=new THREE.InstancedMesh(new THREE.CircleGeometry(1,26),wetMaterial,62);
  for(let i=0;i<62;i++){
    const x=(random()-.5)*370,z=(random()-.5)*355;
    matrixProxy.position.set(x,.066,z);
    matrixProxy.rotation.set(-Math.PI/2,0,random()*Math.PI);
    matrixProxy.scale.set(.6+random()*2.8,.24+random()*1.0,1);
    matrixProxy.updateMatrix();puddles.setMatrixAt(i,matrixProxy.matrix);
  }
  puddles.instanceMatrix.needsUpdate=true;scene.add(puddles);

  const rust=new THREE.MeshStandardMaterial({color:0x373f43,metalness:.67,roughness:.55});
  const lampGlow=new THREE.MeshStandardMaterial({color:0xe5c28b,emissive:0xffb25d,emissiveIntensity:1.5,roughness:.5});
  const poleGeo=new THREE.CylinderGeometry(.09,.13,6,9);
  const lampArm=new THREE.BoxGeometry(1.4,.11,.12);
  const lampHead=new THREE.BoxGeometry(.72,.16,.33);
  const polePositions=[
    [-27,-43],[27,-43],[-40,-13],[40,-13],
    [-57,50],[57,50],[-135,-97],[115,-90],
    [95,112],[-95,97]
  ];
  polePositions.forEach(([x,z],i)=>{
    const pole=new THREE.Group();
    artMesh(pole,"streetlight pole",poleGeo,rust,0,3,0);
    artMesh(pole,"lamp arm",lampArm,rust,.64,6,0);
    artMesh(pole,"lamp enclosure",lampHead,lampGlow,1.13,5.85,0);
    const shade=artMesh(pole,"weathered lamp cover",new THREE.BoxGeometry(.83,.09,.4),rust,1.13,5.99,0);
    shade.castShadow=false;
    pole.position.set(x,0,z);
    if(i%3===0){
      const pool=new THREE.PointLight(0xffc083,3,22,2);
      pool.position.set(1.13,5.72,0);
      pole.add(pool);
    }
    scene.add(pole);
  });

  const barricadeMat=new THREE.MeshStandardMaterial({color:0x66594b,roughness:.98});
  const warning=new THREE.MeshStandardMaterial({color:0xb47a48,roughness:.8});
  for(const [x,z] of [[-21,-25],[21,-25],[-33,-85],[33,-85],[17,-67],[-17,-67]]){
    const group=new THREE.Group();
    for(let step=0;step<3;step++){
      const plank=artMesh(group,"broken timber",new THREE.BoxGeometry(2.5,.14,.22),barricadeMat,0,.35+step*.4,0);
      plank.rotation.z=step%2?.13:-.1;
    }
    artMesh(group,"warning strip",new THREE.BoxGeometry(2.4,.065,.24),warning,0,.57,-.02);
    group.rotation.y=random()*Math.PI;
    group.position.set(x,0,z);
    scene.add(group);
  }
  const hazardMat=new THREE.MeshStandardMaterial({color:0xcd6339,roughness:.85});
  const reflectiveMat=new THREE.MeshStandardMaterial({color:0xd1c5a8,emissive:0x6f6550,emissiveIntensity:.25,roughness:.75});
  for(let i=0;i<19;i++){
    const x=-130+i*10.8;
    const z=-104+(random()-.5)*2.5;
    const cone=new THREE.Group();
    artMesh(cone,"cone base",new THREE.BoxGeometry(.52,.07,.52),rust,0,.035,0);
    artMesh(cone,"traffic cone",new THREE.ConeGeometry(.22,.73,9),hazardMat,0,.40,0);
    artMesh(cone,"reflective ring",new THREE.CylinderGeometry(.13,.17,.085,10),reflectiveMat,0,.41,0);
    cone.position.set(x,0,z);
    if(i%7===0)cone.rotation.z=.95;
    scene.add(cone);
  }
  const signCanvas=document.createElement("canvas");
  signCanvas.width=1024;signCanvas.height=256;
  const cx=signCanvas.getContext("2d");
  cx.fillStyle="#222d30";cx.fillRect(0,0,1024,256);
  cx.fillStyle="#ad583f";cx.fillRect(0,0,12,256);
  cx.fillStyle="#e4dbbf";cx.font="900 78px Impact, sans-serif";
  cx.fillText("QUARANTINE ZONE",42,114);
  cx.font="500 34px monospace";cx.fillStyle="#c8bca7";
  cx.fillText("NO ACCESS  //  AUTHORISED PERSONNEL ONLY",46,185);
  const signTexture=new THREE.CanvasTexture(signCanvas);
  signTexture.colorSpace=THREE.SRGBColorSpace;
  const signMat=new THREE.MeshStandardMaterial({map:signTexture,roughness:.86,metalness:.07,side:THREE.DoubleSide});
  const sign=artMesh(scene,"quarantine sign",new THREE.PlaneGeometry(11.5,2.9),signMat,0,5,-47.2);
  sign.rotation.y=0;
  // Keep the field dressing independent of physics/collision so it cannot trap the player.
}
decorateSurvivalCampus();

const civilians = [];
const zombies = [];
const survival = {
  health:100,maxHealth:100,coins:500,wave:0,started:false,gameOver:false,
  weapon:"baseball bat",ammo:0,reserveAmmo:0
};
const runMenu=createMenu({game:survival,renderer,pause:pauseState,restart:resetEnvironment});
const weaponCatalog = {
  pistol:{ name:"Ember Pistol",magazineSize:12,startingReserve:48,damage:1,range:100,rate:0.32 },
  shotgun:{ name:"Cinder Shotgun",magazineSize:6,startingReserve:24,damage:2,range:28,rate:0.8 },
  rifle:{ name:"Relay Rifle",magazineSize:30,startingReserve:90,damage:1,range:120,rate:0.12 },
  launcher:{ name:"Beacon Launcher",magazineSize:4,startingReserve:12,damage:3,range:85,rate:1.1 }
};
// The bat is permanent. Only the current draw has ammo and upgrades.
let carriedGun = null;
let equippedWeapon = "bat";
let weaponUpgradeLevel = 0;
let weaponFireCooldown = 0;
let reloadTimer = 0;
let reloadWeaponId = null;
let recoilAmount = 0;
let muzzleTimer = 0;
let hitMarkerTimer = 0;
const flashCanvas=document.createElement("canvas");
flashCanvas.width=flashCanvas.height=64;
const flashCtx=flashCanvas.getContext("2d");
const flashGradient=flashCtx.createRadialGradient(32,32,0,32,32,32);
flashGradient.addColorStop(0,"rgba(255,248,205,1)");
flashGradient.addColorStop(.28,"rgba(255,189,95,.85)");
flashGradient.addColorStop(1,"rgba(255,104,33,0)");
flashCtx.fillStyle=flashGradient;flashCtx.fillRect(0,0,64,64);
const muzzleFlash=new THREE.Sprite(new THREE.SpriteMaterial({
  map:new THREE.CanvasTexture(flashCanvas),transparent:true,
  blending:THREE.AdditiveBlending,depthWrite:false,depthTest:false
}));
muzzleFlash.position.set(.34,-.24,-1.08);
muzzleFlash.scale.set(.35,.35,1);
muzzleFlash.visible=false;
camera.add(muzzleFlash);
let gameMessage = "";
let gameMessageTimer = 0;
let mysteryBox = null;
const barricades = [];
const zombieSpawnPoints = [
  new THREE.Vector3(-14,0,-26),
  new THREE.Vector3(14,0,-26),
  new THREE.Vector3(-28,0,-16),
  new THREE.Vector3(28,0,-16),
  new THREE.Vector3(0,0,-46)
];
let zombieTemplatePromise = null;
let zombieTemplate = null;
let zombieAnimations = [];
let waveSpawnQueue = 0;
let waveSpawnTimer = 0;
let waveBreakTimer = 0;
let waveSpawnIndex = 0;
let waveIntermissionActive = false;
let playerAttackCooldown = 0;
let playerDamageCooldown = 0;
let playerDamageFlash = 0;
let batSwingTimer = 0;

function createMysteryBox(){
  const group = new THREE.Group();
  const bodyMaterial = new THREE.MeshStandardMaterial({ color:0x26312f,roughness:0.72,metalness:0.22 });
  const trimMaterial = new THREE.MeshStandardMaterial({
    color:0xd9b860,emissive:0x705020,emissiveIntensity:0.45,roughness:0.48,metalness:0.48
  });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.8,1.05,1.35),bodyMaterial);
  body.position.y = 0.6;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.84,0.16,1.39),trimMaterial);
  stripe.position.y = 0.76;
  group.add(stripe);
  const lidPivot = new THREE.Group();
  lidPivot.position.set(0,1.12,0.64);
  group.add(lidPivot);
  const lid = new THREE.Mesh(new THREE.BoxGeometry(1.82,0.18,1.02),bodyMaterial);
  lid.position.set(0,0,-0.5);
  lid.castShadow = true;
  lidPivot.add(lid);
  const lidStripe = new THREE.Mesh(new THREE.BoxGeometry(1.86,0.09,1.05),trimMaterial);
  lidStripe.position.set(0,0.11,-0.5);
  lidPivot.add(lidStripe);
  for (const x of [-0.82,0.82]){
    const latch = new THREE.Mesh(new THREE.BoxGeometry(0.13,0.3,0.1),trimMaterial);
    latch.position.set(x,0.68,-0.48);
    group.add(latch);
  }
    const badge = new THREE.Mesh(
      new THREE.BoxGeometry(0.46,0.28,0.08),
      new THREE.MeshStandardMaterial({ color:0x101719,metalness:0.66,roughness:0.3 })
    );
    badge.position.set(0,0.64,-0.5);
    group.add(badge);
    const badgeGlyph = new THREE.Mesh(
      new THREE.TorusGeometry(0.075,0.018,6,16),
      new THREE.MeshStandardMaterial({
        color:0xffd77b,emissive:0xffa52f,emissiveIntensity:0.8,metalness:0.4,roughness:0.35
      })
    );
    badgeGlyph.position.set(0,0.64,-0.55);
    group.add(badgeGlyph);
  const glow = new THREE.PointLight(0xffc763,0.7,9,2);
  glow.position.set(0,1.1,0);
  group.add(glow);
  group.position.set(0,0,-28);
  scene.add(group);
  const collider = {minX:-0.9,maxX:0.9,minZ:-28.68,maxZ:-27.32,minY:0,maxY:1.55};
  wallColliders.push(collider);
  resettableColliders.push(collider);
  return {group,lidPivot,glow,body,stripe,position:new THREE.Vector3(0,0,-28),collider,openTimer:0,angle:0};
}

mysteryBox = createMysteryBox();
let mysteryCratePromise = null;
async function loadMysteryCrate(){
  if (!mysteryCratePromise){
    mysteryCratePromise = (async () => {
      const modules = await window.zombieModulesReady;
      if (!modules) throw new Error("FBX support could not be loaded for the mystery box.");
      const crate = await loadPackedFBX("environment","assets/extras/source/SM_Crate_Cine.fbx",new modules.FBXLoader());
      const crateFinish = new THREE.MeshStandardMaterial({
        color:0x626057,roughness:0.84,metalness:0.12
      });
      let meshCount = 0;
      crate.traverse(object => {
        if (!object.isMesh) return;
        meshCount++;
        object.material = crateFinish;
        object.castShadow = true;
        object.receiveShadow = true;
      });
      if (!meshCount) throw new Error("The supplied mystery crate contains no renderable mesh.");
      const fitted = centerAndScaleAsset(crate,1.8);
      fitted.position.y = -new THREE.Box3().setFromObject(fitted).min.y;
      mysteryBox.group.add(fitted);
      mysteryBox.body.visible = false;
      mysteryBox.stripe.visible = false;
      mysteryBox.lidPivot.position.set(0,0.78,0.45);
      return fitted;

    })();
  }
  return mysteryCratePromise;
}

function createBarricadeSlot(x,z){
  const group = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color:0x765034,roughness:0.91,flatShading:true });
  for (let board=-1; board<=1; board++){
    const plank = new THREE.Mesh(new THREE.BoxGeometry(0.25,1.9,0.16),wood);
    plank.position.set(board*1.12,1.1,0);
    plank.rotation.z = board===0 ? 0 : board*0.045;
    plank.castShadow = true;
    group.add(plank);
  }
  for (const y of [0.55,1.5]){
    const brace = new THREE.Mesh(new THREE.BoxGeometry(3.2,0.18,0.2),wood);
    brace.position.set(0,y,-0.06);
    brace.castShadow = true;
    group.add(brace);
  }
  group.position.set(x,0,z);
  group.visible = false;
  scene.add(group);
  const collider = {
    minX:x-1.7,maxX:x+1.7,minZ:z-0.25,maxZ:z+0.25,minY:0,maxY:2.1,barricade:true
  };
  return {
    group,position:new THREE.Vector3(x,0,z),collider,health:120,maxHealth:120,
    built:false,attackCooldown:0,lastWarningHealth:120
  };
}

barricades.push(createBarricadeSlot(0,-4.05));

const civilianClothes = [
  0x355d7a, 0x9a5945, 0x63805b, 0x765d86, 0xb18a43, 0x53656c, 0x9d6472
].map(color => new THREE.MeshStandardMaterial({ color, roughness:0.88, flatShading:true }));
const civilianSkin = new THREE.MeshStandardMaterial({ color:0xc79570, roughness:0.95, flatShading:true });
const civilianDark = new THREE.MeshStandardMaterial({ color:0x30333a, roughness:0.95, flatShading:true });
const attitudeColors = {
  passive:0x63dc88,
  neutral:0xf1c85b,
  aggressive:0xf06458
};

function spawnCivilian(position, attitude){
  const group = new THREE.Group();
  group.position.set(position.x, 0, position.z);
  const clothes = civilianClothes[Math.floor(Math.random()*civilianClothes.length)];
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.82, 0.34), clothes);
  body.position.y = 1.05;
  group.add(body);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.42, 0.38), civilianSkin);
  head.position.set(0, 1.72, -0.015);
  group.add(head);
  const hair = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.13, 0.4), civilianDark);
  hair.position.set(0, 1.95, -0.015);
  group.add(hair);
  const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.72, 0.2), clothes);
  leftArm.position.set(-0.39, 1.05, 0);
  group.add(leftArm);
  const rightArm = leftArm.clone();
  rightArm.position.x = 0.39;
  group.add(rightArm);
  const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.72, 0.24), civilianDark);
  leftLeg.position.set(-0.15, 0.36, 0);
  group.add(leftLeg);
  const rightLeg = leftLeg.clone();
  rightLeg.position.x = 0.15;
  group.add(rightLeg);
  const marker = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 8, 6),
    new THREE.MeshBasicMaterial({ color:attitudeColors[attitude] })
  );
  marker.position.y = 2.35;
  group.add(marker);
  scene.add(group);
  civilians.push({
    group, attitude, health:3,
    direction:new THREE.Vector3(Math.random()-0.5,0,Math.random()-0.5).normalize(),
    wanderTime:Math.random()*3, blockedTime:0, phase:Math.random()*Math.PI*2,
    stunTime:0, knockdownSide:1,
    leftArm, rightArm, leftLeg, rightLeg
  });
}

function spawnCivilians(){
  const zones=[{center:new THREE.Vector3(12,0,18),count:2,radius:2}];

  for (const zone of zones){
    for (let i=0; i<zone.count; i++){
      let position = zone.center.clone();
      let foundOpenPosition = false;
      for (let attempt=0; attempt<24; attempt++){
        position.set(
          zone.center.x + (Math.random()-0.5)*zone.radius*2,
          0,
          zone.center.z + (Math.random()-0.5)*zone.radius*2
        );
        const blocked = wallColliders.some(collider =>
          position.x >= collider.minX-1 && position.x <= collider.maxX+1 &&
          position.z >= collider.minZ-1 && position.z <= collider.maxZ+1
        );
        const playerNearby = Math.hypot(position.x-yawObject.position.x, position.z-yawObject.position.z) < 1.5;
        if (!blocked && !playerNearby){
          foundOpenPosition = true;
          break;
        }
      }
      if (!foundOpenPosition) continue;
      spawnCivilian(position,"passive");

    }
  }
}

async function loadZombieTemplate(){
  if (!zombieTemplatePromise){
    zombieTemplatePromise = (async () => {
      const modules = await window.zombieModulesReady;
      if (!modules) throw new Error("FBX support could not be loaded from the local vendor files.");
      const loader = new modules.FBXLoader();
      const model = await loadPackedFBX("zombie","assets/zombie/Zombie.fbx",loader);
      const [albedo,ao,metallic,normal,roughness] = await Promise.all([
        optionalTexture("assets/zombie/lambert3SG_albedo.jpg",true),
        optionalTexture("assets/zombie/lambert3SG_AO.jpg"),
        optionalTexture("assets/zombie/lambert3SG_metallic.jpg"),
        optionalTexture("assets/zombie/lambert3SG_normal.png"),
        optionalTexture("assets/zombie/lambert3SG_roughness.jpg")
      ]);
      let meshCount = 0;
      model.traverse(object => {
        if (object.isLine || object.isLineSegments || object.isPoints){
          object.visible = false;
          return;
        }
        if (!object.isMesh) return;
        meshCount++;
        if (object.geometry.attributes.uv && !object.geometry.attributes.uv2){
          object.geometry.setAttribute("uv2",object.geometry.attributes.uv);
        }
        object.material = new THREE.MeshStandardMaterial({
          map:albedo||null,aoMap:ao||null,metalnessMap:metallic||null,
          normalMap:normal||null,roughnessMap:roughness||null,
          aoMapIntensity:0.72,metalness:0.08,roughness:0.92,flatShading:false
        });
        object.castShadow = true;
        object.receiveShadow = true;
        object.frustumCulled = false;
      });
      if (meshCount === 0) throw new Error("The supplied FBX contains no renderable mesh.");
      if (!model.animations?.length){
        console.warn("Supplied zombie mesh loaded without clips; using movement fallback.");
      }
      model.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(model);
      const height = bounds.max.y-bounds.min.y;
      if (height <= 0.1) throw new Error("The supplied FBX has invalid model bounds.");
      const scale = 1.82/height;
      model.scale.setScalar(scale);
      model.position.y = -bounds.min.y*scale;
      model.updateMatrixWorld(true);
      zombieAnimations = (model.animations || []).map(localClip);
      zombieTemplate = model;
      return model;
    })();
  }
  return zombieTemplatePromise;
}

function updateCivilians(dt){
  const player = yawObject.position;
  for (const civilian of civilians){
    civilian.stunTime = Math.max(0,civilian.stunTime-dt);
    const knockedDown = civilian.stunTime > 0;
    const rollTarget = knockedDown ? civilian.knockdownSide*1.12 : 0;
    civilian.group.rotation.z += (rollTarget-civilian.group.rotation.z)*Math.min(1,dt*12);
    if (knockedDown){
      civilian.phase += dt*4;
      const brace = Math.sin(civilian.phase)*0.12;
      civilian.leftArm.rotation.x = -0.5+brace;
      civilian.rightArm.rotation.x = -0.5-brace;
      civilian.leftLeg.rotation.x = brace*0.5;
      civilian.rightLeg.rotation.x = -brace*0.5;
      civilian.group.position.y = 0;
      continue;
    }
    const dx = player.x - civilian.group.position.x;
    const dz = player.z - civilian.group.position.z;
    const distance = Math.sqrt(dx*dx + dz*dz);
    civilian.blockedTime = Math.max(0, civilian.blockedTime-dt);
    if (civilian.attitude === "aggressive" && distance < 24 && distance > 1.6){
      civilian.direction.set(dx/distance,0,dz/distance);
    } else if (civilian.attitude === "passive" && distance < 13 && distance > 0.1){
      civilian.direction.set(-dx/distance,0,-dz/distance);
    } else if (civilian.attitude === "neutral" && distance < 5){
      civilian.direction.set(0,0,0);
    } else {
      civilian.wanderTime -= dt;
      if (civilian.wanderTime <= 0){
        const angle = Math.random()*Math.PI*2;
        civilian.direction.set(Math.sin(angle),0,Math.cos(angle));
        civilian.wanderTime = 2+Math.random()*4;
      }
    }
    const beforeX = civilian.group.position.x;
    const beforeZ = civilian.group.position.z;
    const speed = civilian.attitude === "aggressive" ? 1.35 : (civilian.attitude === "passive" && distance < 13 ? 1.8 : 0.85);
    const move = civilian.direction.clone().multiplyScalar(speed*dt);
    moveWithCollisions(civilian.group.position, move);
    civilian.group.position.y = 0;
    const playerBottom = player.y - PLAYER_Y;
    const playerTop = player.y + 0.12;
    const playerDx = civilian.group.position.x-player.x;
    const playerDz = civilian.group.position.z-player.z;
    if (playerBottom < 2 && playerTop > 0 &&
        playerDx*playerDx+playerDz*playerDz < (PLAYER_R+0.42) ** 2){
      civilian.group.position.x = beforeX;
      civilian.group.position.z = beforeZ;
      civilian.direction.set(playerDx,0,playerDz).normalize();
      civilian.blockedTime = 0.7;
      civilian.wanderTime = 0.7;
    }
    const moved = Math.abs(civilian.group.position.x-beforeX)+Math.abs(civilian.group.position.z-beforeZ);
    if (move.lengthSq() > 0 && moved < move.length()*0.2 && civilian.blockedTime <= dt){
      const angle = Math.random()*Math.PI*2;
      civilian.direction.set(Math.sin(angle),0,Math.cos(angle));
      civilian.blockedTime = 1.2;
      civilian.wanderTime = 1.2;
    }
    if (distance > 0.1) civilian.group.rotation.y = Math.atan2(-dx,-dz);
    civilian.phase += dt*5;
    const swing = Math.sin(civilian.phase)*0.45;
    civilian.leftArm.rotation.x = swing;
    civilian.rightArm.rotation.x = -swing;
    civilian.leftLeg.rotation.x = -swing;
    civilian.rightLeg.rotation.x = swing;
    civilian.group.position.y = Math.abs(Math.sin(civilian.phase))*0.025;
  }
}

function zombieForObject(object){
  for (let current=object; current; current=current.parent){
    const zombie = zombies.find(candidate => candidate.group === current);
    if (zombie) return zombie;
  }
  return null;
}

function playZombieAnimation(zombie,role){
  if (zombie.procedural){
    zombie.animationRole = role;
    return role === "death" ? 1.3 : (role === "attack" ? 0.8 : 0.65);
  }
  if (!zombieAnimations.length) return 0.65;
  const patterns = {
    idle:/idle|stand/i,
    walk:/walk|run|move|locomotion/i,
    attack:/attack|bite|hit/i,
    hit:/hit|hurt|stagger/i,
    death:/death|die|dead/i
  };
  const pattern = patterns[role];
  const clip = zombieAnimations.find(candidate => pattern.test(candidate.name)) ||
    (role === "hit" ? zombieAnimations.find(candidate => patterns.idle.test(candidate.name)) : null) ||
    (role === "idle" || role === "walk" ? zombieAnimations[0] : null);
  if (!clip) return 0.65;
  const action = zombie.mixer.clipAction(clip);
  if (zombie.action === action && zombie.animationRole === role && (role==="walk"||role==="idle")) return Math.max(0.35,clip.duration);
  if (zombie.action && zombie.action !== action) zombie.action.fadeOut(0.24);
  const oneShot = role === "attack" || role === "hit" || role === "death";
  action.reset();
  action.setLoop(oneShot ? zombieModules.LoopOnce : zombieModules.LoopRepeat,oneShot ? 1 : Infinity);
  action.clampWhenFinished = oneShot;
  action.timeScale = role === "attack" ? 1.64 : (role === "hit" ? 1.8 : 0.94+zombie.animationOffset);
  if (!oneShot) action.time = zombie.animationOffset*clip.duration;
  action.fadeIn(0.24).play();
  zombie.action = action;
  zombie.animationRole = role;
  if (role === "attack") return Math.min(1.1,clip.duration/action.timeScale);
  if (role === "hit") return 0.3;
  return Math.max(0.35,clip.duration/action.timeScale);
}

function releaseZombieAnimation(zombie){
  if (!zombie.mixer) return;
  zombie.mixer.stopAllAction();
  zombie.mixer.uncacheRoot(zombie.mixer.getRoot());
  zombie.model.traverse(o=>{if(o.isSkinnedMesh)o.skeleton.dispose()});
}

// Standalone procedural art: used only when optional licensed FBX pack is absent.
// Animated pivots, real shadows and PBR materials keep the game playable on Pages.
const infectedSkin = new THREE.MeshStandardMaterial({color:0x879383,roughness:0.97});
const infectedCloth = new THREE.MeshStandardMaterial({color:0x38474b,roughness:0.98});
const infectedCloth2 = new THREE.MeshStandardMaterial({color:0x49403c,roughness:0.98});
const infectedDark = new THREE.MeshStandardMaterial({color:0x1b2227,roughness:0.85});
const infectedWound = new THREE.MeshStandardMaterial({color:0x703d37,roughness:0.9});
const infectedEye = new THREE.MeshStandardMaterial({color:0xf5af64,roughness:0.36,emissive:0xe87f36,emissiveIntensity:0.55});
function artMesh(parent,name,geometry,material,x=0,y=0,z=0){
  const mesh = new THREE.Mesh(geometry,material);
  mesh.name=name;
  mesh.position.set(x,y,z);
  mesh.castShadow=true;
  mesh.receiveShadow=true;
  parent.add(mesh);
  return mesh;
}
function pivot(parent,name,x,y,z){
  const group = new THREE.Group();
  group.name=name;
  group.position.set(x,y,z);
  parent.add(group);
  return group;
}
function createFallbackZombieTemplate(){
  const body=new THREE.Group();
  body.name="Infected - procedural fallback";
  body.userData.proceduralZombie=true;
  const ribcage=artMesh(body,"torso",new THREE.CylinderGeometry(0.27,0.22,0.73,10),infectedCloth,0,1.17,0);
  ribcage.rotation.z=-0.07;
  artMesh(body,"chest stain",new THREE.BoxGeometry(0.23,0.20,0.022),infectedWound,-0.075,1.33,-0.258).rotation.z=-0.25;
  artMesh(body,"waist",new THREE.CylinderGeometry(0.24,0.19,0.32,9),infectedCloth2,0,0.68,0.015);
  const neck=artMesh(body,"neck",new THREE.CylinderGeometry(0.092,0.09,0.17,8),infectedSkin,0,1.64,-0.015);
  neck.rotation.z=0.1;
  const head=pivot(body,"infectedHead",0,1.68,-0.025);
  head.rotation.z=-0.09;
  artMesh(head,"skull",new THREE.SphereGeometry(0.19,14,11),infectedSkin,0,0.17,-0.015).scale.set(0.95,1.17,0.89);
  artMesh(head,"jaw",new THREE.BoxGeometry(0.23,0.09,0.17),infectedSkin,0,0.05,-0.10);
  artMesh(head,"rotted hair",new THREE.SphereGeometry(0.175,12,8,0,Math.PI*2,0,1.15),infectedDark,0,0.25,-0.012);
  for (const x of [-0.084,0.084]){
    artMesh(head,"eye socket",new THREE.SphereGeometry(0.053,8,8),infectedDark,x,0.193,-0.179);
    artMesh(head,"glowing pupil",new THREE.SphereGeometry(0.022,8,8),infectedEye,x,0.191,-0.218);
  }
  for (const side of [-1,1]){
    const arm=pivot(body,side<0?"infectedLeftArm":"infectedRightArm",side*0.35,1.44,0);
    arm.rotation.z=side*0.28;
    artMesh(arm,"jacket sleeve",new THREE.CylinderGeometry(0.12,0.10,0.48,9),infectedCloth2,0,-0.23,-0.01);
    artMesh(arm,"dirty forearm",new THREE.CylinderGeometry(0.085,0.065,0.37,9),infectedSkin,0,-0.62,-0.09).rotation.x=-0.22;
    artMesh(arm,"hand",new THREE.SphereGeometry(0.086,9,7),infectedSkin,0,-0.81,-0.13);
    const leg=pivot(body,side<0?"infectedLeftLeg":"infectedRightLeg",side*0.12,0.62,0.02);
    artMesh(leg,"trouser",new THREE.CylinderGeometry(0.13,0.10,0.40,9),infectedCloth,0,-0.20,0);
    artMesh(leg,"lower leg",new THREE.CylinderGeometry(0.092,0.068,0.42,9),infectedCloth2,0,-0.58,0.015);
    artMesh(leg,"boot",new THREE.BoxGeometry(0.18,0.105,0.33),infectedDark,0,-0.82,-0.065);
  }
  zombieTemplate=body;
  zombieAnimations=[];
}
function createFallbackSurvivor(){
  const root=new THREE.Group();
  root.userData.proceduralSurvivor=true;
  const cloth=new THREE.MeshStandardMaterial({color:0x344f55,roughness:0.9});
  const vest=new THREE.MeshStandardMaterial({color:0x1b282d,roughness:0.85,metalness:0.06});
  const trousers=new THREE.MeshStandardMaterial({color:0x2c3337,roughness:0.95});
  const skin=new THREE.MeshStandardMaterial({color:0xb5a391,roughness:0.91});
  const bright=new THREE.MeshStandardMaterial({color:0xb68b4c,roughness:0.85});
  artMesh(root,"jacket",new THREE.CylinderGeometry(.25,.2,.73,12),cloth,0,1.19,0);
  artMesh(root,"body armour",new THREE.BoxGeometry(.35,.46,.12),vest,0,1.22,-.2);
  artMesh(root,"utility pouch",new THREE.BoxGeometry(.19,.12,.17),bright,.22,.76,-.1);
  artMesh(root,"backpack",new THREE.BoxGeometry(.43,.52,.19),vest,0,1.2,.24);
  artMesh(root,"hip",new THREE.CylinderGeometry(.2,.19,.26,10),trousers,0,.71,.02);
  const head=pivot(root,"survivorHead",0,1.66,0);
  artMesh(head,"head",new THREE.SphereGeometry(.17,14,12),skin,0,.18,0);
  artMesh(head,"hair",new THREE.SphereGeometry(.171,12,9,0,Math.PI*2,0,Math.PI*.48),vest,0,.22,0);
  artMesh(head,"visor",new THREE.BoxGeometry(.3,.045,.12),bright,0,.235,-.17);
  for(const side of [-1,1]){
    const arm=pivot(root,side<0?"survivorLeftArm":"survivorRightArm",side*.32,1.45,0);
    artMesh(arm,"sleeve",new THREE.CylinderGeometry(.11,.095,.48,10),cloth,0,-.27,0);
    artMesh(arm,"glove",new THREE.SphereGeometry(.084,9,7),vest,0,-.59,-.04);
    const leg=pivot(root,side<0?"survivorLeftLeg":"survivorRightLeg",side*.12,.65,0);
    artMesh(leg,"trouser",new THREE.CylinderGeometry(.13,.095,.52,10),trousers,0,-.27,0);
    artMesh(leg,"boot",new THREE.BoxGeometry(.18,.15,.32),vest,0,-.57,-.075);
  }
  playerAvatarRoot.rotation.y=Math.PI;
  playerAvatarRoot.add(root);
  playerAvatarModel=root;
}

let zombieModules = null;

async function startSurvival(){
  const modelFiles = {
    zombie:"assets/zombie/Zombie.fbx",
    player:"assets/player/miyako_viewer.fbx",
    bat:"assets/bat/Baseball%20bat/Post-Apocalyptic%20Baseball%20Bat.fbx",

    crate:"assets/mystery-crate.fbx"
  };
  const available = Object.fromEntries(await Promise.all(
    Object.entries(modelFiles).map(async ([name,path]) => [
      name,await assetAvailable(packedPrefix(name==="crate"?"environment":name==="pistol"?"gun":name)) ||
        await assetAvailable(path)
    ])
  ));
  const modules = await window.zombieModulesReady;
  zombieModules = modules || {
    cloneSkeleton: object => object.clone(true),
    AnimationMixer: THREE.AnimationMixer,
    LoopRepeat: THREE.LoopRepeat,
    LoopOnce: THREE.LoopOnce
  };
  const jobs = [];
  jobs.push(campus.grassReady);
  if (modules && available.zombie) jobs.push(loadZombieTemplate());
  if (modules && available.player) jobs.push(loadPlayerAvatar());
  if (modules && available.bat)
    jobs.push(loadWeaponAssets(available));
  if (modules && available.crate) jobs.push(loadMysteryCrate());
  const results = await Promise.allSettled(jobs);
  showProgress("Preparing the courtyard…",94);
  // The FBX parser copies geometry and textures are cached separately;
  // release ZIP entries after loading to reduce retained Quest memory.
  assetPackPromises.clear();
  for (const result of results){
    if (result.status === "rejected") console.warn("Optional art asset unavailable:",result.reason);
  }
  if (!zombieTemplate) createFallbackZombieTemplate();
  if (!playerAvatarModel) createFallbackSurvivor();
  // The weapon and character packs load independently; attach the third-person
  // weapon even when the player's FBX finishes after the gun's FBX.
  const hand=playerAvatarModel.getObjectByName("DEF-handR");

  for(const [weapon,kind] of [[suppliedBatThirdPerson,"bat"],[worldRig,"pistol"]]){
    if(!weapon || weapon.parent)continue;
    if(hand){
      const mount=new THREE.Group();
      hand.add(mount);
      playerAvatarModel.updateWorldMatrix(true,true);
      mount.quaternion.copy(hand.getWorldQuaternion(new THREE.Quaternion())).invert()
        .multiply(playerAvatarRoot.getWorldQuaternion(new THREE.Quaternion()));
      mount.add(weapon);
      weapon.position.set(0,kind==="bat"?-.09:.05,.05);
      weapon.rotation.set(kind==="bat"?.36:0,0,kind==="bat"?.12:0);

    } else {
      playerAvatarRoot.add(weapon);
      weapon.position.set(.27,kind==="bat"?.94:1.02,.14);
      weapon.rotation.set(0,kind==="bat"?0:Math.PI,kind==="bat"?.12:0);
    }
  }

  document.getElementById("assetStatus").textContent =
    available.zombie && zombieTemplate && !zombieTemplate.userData.proceduralZombie
    ? "MODEL PACK ACTIVE" : "STANDALONE ART MODE";
  survival.started = true;
  spawnCivilians();
  survival.gameOver = false;
  survival.health = survival.maxHealth;
  survival.coins = 500;
  survival.wave = 0;
  carriedGun = null;
  equippedWeapon = "bat";
  weaponUpgradeLevel = 0;
  weaponFireCooldown = 0;
  syncEquippedWeapon();
  waveIntermissionActive = false;
  startNextWave();
  updateSurvivalHud();
}

function startNextWave(){
  if (survival.gameOver) return;
  survival.wave++;
  waveSpawnQueue = Math.min(3+(survival.wave-1)*2,18);
  waveSpawnTimer = 0.5;
  waveSpawnIndex = (survival.wave-1)*3;
  waveIntermissionActive = false;
  playGameplayTone(260,0.28,"sine",0.045);
  showGameMessage("Wave "+survival.wave+"   ·   "+waveSpawnQueue+" infected approaching",2);
  updateSurvivalHud();
}

function spawnZombie(){
  if (!zombieTemplate || !zombieModules) return;
  let spawn=null;
  const p=yawObject.position;
  for(let i=0;i<32;i++){
    const base=zombieSpawnPoints[(waveSpawnIndex+i)%zombieSpawnPoints.length];
    const candidate=base.clone();
    candidate.x+=Math.random()*7-3.5;candidate.z+=Math.random()*7-3.5;
    if(i>9||candidate.distanceTo(p)>46){
      const a=i*2.4+waveSpawnIndex;
      candidate.set(p.x+Math.sin(a)*24,0,p.z+Math.cos(a)*24);
    }
    if(candidate.distanceTo(p)<13||!positionIsClear(candidate,.58))continue;
    if(zombies.some(z=>z.group.position.distanceToSquared(candidate)<2))continue;
    spawn=candidate;break;
  }
  if(!spawn)return false;
  waveSpawnIndex++;

  const model = zombieTemplate.userData.proceduralZombie
    ? zombieTemplate.clone(true) : zombieModules.cloneSkeleton(zombieTemplate);
  model.rotation.y = model.userData.proceduralZombie?0:Math.PI;
  const actor = new THREE.Group();
  actor.position.copy(spawn);
  actor.add(model);
  scene.add(actor);
  const procedural = !!model.userData.proceduralZombie;
  const mixer = procedural ? null : new zombieModules.AnimationMixer(model);
  if (procedural) model.scale.setScalar(0.91+Math.random()*0.17);
  const zombie = {
    group:actor,mixer,procedural,model,walkPhase:Math.random()*Math.PI*2,
    action:null,health:1+Math.floor((survival.wave-1)/2),
    speed:0.82+Math.min(0.5,survival.wave*0.035),state:"chase",attackCooldown:0.5,
    attackTimer:0,queuedStrike:null,deathTimer:0,blockedTime:0,hitFlash:0,
    knockback:new THREE.Vector3(),deathRoll:(Math.random()<0.5?-1:1)*1.3,
    turnRate:2.8+Math.random()*1.5,animationOffset:Math.random()*0.35
  };
  actor.rotation.y=Math.atan2(actor.position.x-yawObject.position.x,actor.position.z-yawObject.position.z);
  const runner=survival.wave>=2&&waveSpawnIndex%4===0;
  zombie.speed*=runner?1.95:.92+Math.random()*.23;
  zombie.scale=runner?.94:1+Math.random()*.055;
  actor.scale.setScalar(zombie.scale);
  zombie.growl=2+Math.random()*6;
  zombies.push(zombie);
  playZombieAnimation(zombie,"walk");
  return true;
}

function updateWaveSpawner(dt){
  if (!survival.started || survival.gameOver) return;
  if (waveSpawnQueue > 0){
    waveSpawnTimer -= dt;
    if (waveSpawnTimer <= 0){
      if(spawnZombie())waveSpawnQueue--;

      waveSpawnTimer = 1.15;
    }
    return;
  }
  if (zombies.some(zombie => zombie.state !== "dead")) return;
  if (!waveIntermissionActive){
    waveIntermissionActive = true;
    waveBreakTimer = 7;
    survival.health=Math.min(survival.maxHealth,survival.health+12);
    survival.coins+=75;
    showGameMessage("Wave clear  /  +75 coins · Health restored",3);
  } else {
    waveBreakTimer -= dt;
    if (waveBreakTimer <= 0) startNextWave();
  }
}

function updateZombies(dt){
  if (!survival.started) return;
  if(survival.gameOver)return;
  for (const barricade of barricades){
    barricade.attackCooldown = Math.max(0,barricade.attackCooldown-dt);
  }

  for (let i=zombies.length-1; i>=0; i--){
    const zombie = zombies[i];
    if (zombie.mixer) zombie.mixer.update(dt);
    if (zombie.procedural){
      zombie.walkPhase += dt*(zombie.state === "dead" ? 0 : 5.0*zombie.speed);
      const pace = zombie.state === "dead" ? 0 : Math.sin(zombie.walkPhase);
      const attack = zombie.attackTimer>0 ? Math.sin((1-zombie.attackTimer/0.8)*Math.PI) : 0;
      const part = name => zombie.model.getObjectByName(name);
      part("infectedLeftLeg").rotation.x = pace*0.47;
      part("infectedRightLeg").rotation.x = -pace*0.47;
      part("infectedLeftArm").rotation.x = -0.36-pace*0.33-attack*0.8;
      part("infectedRightArm").rotation.x = -0.36+pace*0.33-attack*0.8;
      part("infectedHead").rotation.z = Math.sin(zombie.walkPhase*0.57)*0.075;
      zombie.model.position.y = Math.abs(Math.sin(zombie.walkPhase))*0.026;
    }
    if (zombie.state === "dead"){
      zombie.deathTimer -= dt;
      if(zombie.procedural)zombie.group.rotation.z += (zombie.deathRoll-zombie.group.rotation.z)*Math.min(1,dt*6);
      if (zombie.deathTimer <= 0){
        scene.remove(zombie.group);
        releaseZombieAnimation(zombie);
        zombies.splice(i,1);
      }
      continue;
    }
    zombie.growl-=dt;
    if(zombie.growl<=0){stageAudio?.cue(zombie.group.position,69+Math.random()*18,.72);zombie.growl=4+Math.random()*6}
    zombie.model.rotation.z=.9*zombie.hitFlash;
    zombie.attackCooldown = Math.max(0,zombie.attackCooldown-dt);
    zombie.hitFlash = Math.max(0,zombie.hitFlash-dt);
    if (zombie.knockback.lengthSq() > 0.002){
      const knockbackStep = zombie.knockback.clone().multiplyScalar(dt);
      moveWithCollisions(zombie.group.position,knockbackStep,0.42,null,0,1.8);
      zombie.knockback.multiplyScalar(Math.max(0,1-dt*7));
    }
    const dx = yawObject.position.x-zombie.group.position.x;
    const dz = yawObject.position.z-zombie.group.position.z;
    const distance = Math.hypot(dx,dz);
    if (zombie.attackTimer > 0){
      zombie.attackTimer = Math.max(0,zombie.attackTimer-dt);
      if(zombie.queuedStrike){
        zombie.queuedStrike.time-=dt;
        if(zombie.queuedStrike.time<=0){
          const strike=zombie.queuedStrike;
          zombie.queuedStrike=null;
          // Contact is checked again, so a dodged bite cannot cause damage.
          if(strike.kind==="player" &&
              canBite(zombie,distance,1.88)){
            damagePlayer(strike.damage);
          }else if(strike.kind==="barricade" && strike.target.built &&
              zombie.group.position.distanceTo(strike.target.position)<3.15){
            damageBarricade(strike.target,strike.damage);
          }else if(strike.kind==="door" && !strike.target.open &&
              zombie.group.position.distanceTo(strike.target.position)<3.15){
            strike.target.health=Math.max(0,strike.target.health-strike.damage);
            if(strike.target.health===0){
              strike.target.broken=true;
              setCollegeDoorOpen(strike.target,true);
              showGameMessage("Zombies broke through the entrance");
            }
          }
        }
      }
      continue;
    }
    if (canBite(zombie,distance,1.65) && zombie.attackCooldown <= 0){
      zombie.attackCooldown = Math.max(1.05,1.8-survival.wave*0.025);
      zombie.attackTimer = playZombieAnimation(zombie,"attack");
      zombie.queuedStrike={
        kind:"player",time:Math.max(.18,zombie.attackTimer*.48),
        damage:8+Math.min(7,survival.wave)
      };
      continue;
    }
    const p=zombie.group.position,goal=yawObject.position;
    const eye={x:p.x,y:1,z:p.z};
    let waypoint=goal;
    if(distance>1.3&&fraction(eye,{x:goal.x,y:1,z:goal.z},wallColliders,.42)<1){
      waypoint=nextWaypoint(p,goal,wallColliders,layout);
    }
    const targetYaw=Math.atan2(p.x-waypoint.x,p.z-waypoint.z);
    let yawDifference = targetYaw-zombie.group.rotation.y;
    yawDifference = Math.atan2(Math.sin(yawDifference),Math.cos(yawDifference));
    zombie.group.rotation.y += clamp(yawDifference,-dt*zombie.turnRate,dt*zombie.turnRate);
    if (distance > 1.35 || !canBite(zombie,distance,1.65)){
      const move=new THREE.Vector3(waypoint.x-p.x,0,waypoint.z-p.z).normalize();
      for(const other of zombies){
        if(other===zombie||other.state==="dead")continue;
        const x=p.x-other.group.position.x,z=p.z-other.group.position.z,r=Math.hypot(x,z);
        if(r<1.12&&r>.0001){const weight=(1.12-r)*2.85/r;move.x+=x*weight;move.z+=z*weight}
      }
      move.clampLength(0,1).multiplyScalar(zombie.speed*dt);
      const before = zombie.group.position.clone();
      moveWithCollisions(zombie.group.position,move,0.42,null,0,1.8);
      const traveled = Math.hypot(zombie.group.position.x-before.x,zombie.group.position.z-before.z);
      if (traveled < move.length()*0.2){
        zombie.blockedTime += dt;
        const barricade = barricades.find(candidate =>
          candidate.built && zombie.group.position.distanceTo(candidate.position) < 3.2
        );
        const blockedDoor = collegeDoors.find(candidate =>
          !candidate.open && zombie.group.position.distanceTo(candidate.position) < 3.2
        );
        if (barricade && zombie.blockedTime > 0.6 && zombie.attackCooldown <= 0){
          zombie.attackCooldown = 1.25;
          zombie.attackTimer = playZombieAnimation(zombie,"attack");
          zombie.queuedStrike={
            kind:"barricade",target:barricade,time:Math.max(.18,zombie.attackTimer*.48),damage:18
          };
        } else if (blockedDoor && zombie.blockedTime > 0.6 && zombie.attackCooldown <= 0){
          zombie.attackCooldown = 1.25;
          zombie.attackTimer = playZombieAnimation(zombie,"attack");
          zombie.queuedStrike={
            kind:"door",target:blockedDoor,time:Math.max(.18,zombie.attackTimer*.48),damage:18
          };
        } else if(zombie.blockedTime>1.5){layout++;zombie.blockedTime=0;

        }
      } else {
        zombie.blockedTime = 0;
      }
      if(!zombie.attackTimer){
        const role=traveled<dt*.12?"idle":"walk";
        if(zombie.animationRole!==role)playZombieAnimation(zombie,role);
        if(role==="walk"&&zombie.action)zombie.action.timeScale=clamp(traveled/Math.max(.001,dt),.55,2.4);
      }
    } else if (zombie.animationRole !== "idle"){
      playZombieAnimation(zombie,"idle");
    }
  }
}

function damagePlayer(amount){
  if (!survival.started || survival.gameOver || playerDamageCooldown > 0) return;
  playerDamageCooldown = 0.5;
  survival.health = Math.max(0,survival.health-amount);
  playerDamageFlash = 0.28;
  aim=false;
  playGameplayTone(92,0.18,"sawtooth",0.06);
  if (survival.health === 0){
    reloadTimer=0;reloadWeaponId=null;
    survival.gameOver = true;
    cancelAction();clearInput();if(!renderer.xr.isPresenting)document.exitPointerLock?.();
    waveSpawnQueue = 0;
    gameToast.hidden=true;
    if(!renderer.xr.isPresenting)runMenu.show();

  }
  updateSurvivalHud();
}

function canBite(z,distance,range){
  const p=z.group.position;
  return !drivenVehicle&&distance<range&&yawObject.position.y<2.65&&
    fraction({x:p.x,y:1.2,z:p.z},yawObject.position,wallColliders)===1;
}
function cancelAction(){
  reloadTimer=0;reloadWeaponId=null;queuedBatImpact=null;batSwingTimer=0;muzzleTimer=0;
  kick.clear();flashFresh=false;recoilAmount=0;
  pressed=false;bufferTime=0;
}
function visibleTarget(z){
  const p=z.group.position;
  return fraction(yawObject.position,{x:p.x,y:1.15,z:p.z},wallColliders,0,z.collider)===1;
}

function damageZombie(zombie,amount){
  if (!zombie || zombie.state === "dead") return;
  hitMarkerTimer=.15;
  zombie.health -= amount;
  zombie.hitFlash = 0.12;
  if (zombie.health <= 0){
    zombie.state = "dead";
    zombie.queuedStrike=null;
    zombie.deathTimer = playZombieAnimation(zombie,"death");
    zombie.deathTimer = Math.max(0.75,zombie.deathTimer);
    survival.coins += 100;
    playGameplayTone(150,0.22,"triangle",0.06);
  } else {
    zombie.queuedStrike=null;
    zombie.attackTimer = playZombieAnimation(zombie,"hit")*0.45;
    zombie.knockback.copy(zombie.group.position).sub(yawObject.position).setY(0);
    if (zombie.knockback.lengthSq() > 0.001) zombie.knockback.normalize().multiplyScalar(2.4);
    playGameplayTone(220,0.1,"triangle",0.045);
  }
  updateSurvivalHud();
}

const BAT_SWING_DURATION=.57;
let queuedBatImpact=null;
let batPoseTime=0;
function attackZombie(origin,direction){
  if(!survival.started||survival.gameOver||gamePaused||
     playerAttackCooldown>0||batSwingTimer>0)return;
  playerAttackCooldown=.63;
  batSwingTimer=BAT_SWING_DURATION;
  whoosh=false;
  queuedBatImpact=origin&&direction?{
    origin:origin.clone(),direction:direction.clone()
  }:{origin:null,direction:null};
}
function resolveBatImpact(savedAim){
  if(equippedWeapon!=="bat"||drivenVehicle||survival.gameOver)return;
  camera.updateMatrixWorld(true);
  const origin=savedAim.origin||camera.getWorldPosition(new THREE.Vector3());
  const direction=savedAim.direction||camera.getWorldDirection(new THREE.Vector3());
  setAimRay(3.2,origin,direction);
  const targets=zombies.filter(z=>z.state!=="dead").map(z=>z.group);
  const hit=raycaster.intersectObjects(targets,true)[0];
  let target=hit?zombieForObject(hit.object):null;
  if(target&&(!visibleTarget(target)||target.group.position.distanceTo(yawObject.position)>3.6))target=null;
  if(!target){

    let closestDistance=3.1;
    const aimDirection=direction.clone().setY(0).normalize();
    for(const zombie of zombies){
      if(zombie.state==="dead"||!visibleTarget(zombie))continue;
      const toTarget=zombie.group.position.clone().sub(yawObject.position).setY(0);
      const distance=toTarget.length();
      if(distance>=closestDistance||distance<.1)continue;
      if(aimDirection.dot(toTarget.normalize())<.54)continue;
      target=zombie;
      closestDistance=distance;
    }
  }
  if(target){damageZombie(target,1);stageAudio?.effect("contact")}
  else playGameplayTone(135,.08,"triangle",.023);
}

function updateBatSwing(dt){
  batPoseTime+=dt;
  batSwingTimer=Math.max(0,batSwingTimer-dt);
  const active=batSwingTimer>0;
  const t=active?clamp(1-batSwingTimer/BAT_SWING_DURATION,0,1):0;
  swingPose(t,pose);
  batModel.position.set(pose[0],pose[1],pose[2]);
  batModel.rotation.set(pose[3],pose[4],pose[5],'YXZ');
  const power=active?Math.sin(t*Math.PI):0;
  xrBatModel.rotation.set(-.16-.26*power,.07*power,-.12+.25*power);
  if(suppliedBatThirdPerson){
    suppliedBatThirdPerson.rotation.set(.36-(pose[3]+.29)*.82,-pose[4]-.08,.12-(pose[5]-.26)*.84,'YXZ');
  }
  if(active&&!whoosh&&t>=.27){whoosh=true;stageAudio?.effect('swing')}

  // Damage only at the visible contact frame; not on the mouse-down.
  if(queuedBatImpact && t>=.52){
    const impact=queuedBatImpact;
    queuedBatImpact=null;
    resolveBatImpact(impact);
  }
  if(!active && batSwingTimer<=0)queuedBatImpact=null;
}

function updateSurvivalHud(){
  if (!survival.started) return;
  const alive = zombies.filter(z => z.state !== "dead").length + waveSpawnQueue;
  waveStat.textContent = String(survival.wave).padStart(2,"0");
  enemyStat.textContent = waveIntermissionActive
    ? `NEXT IN ${Math.max(1,Math.ceil(waveBreakTimer))}S`
    : `${alive} INFECTED REMAIN`;
  healthStat.textContent = Math.ceil(survival.health);
  healthFill.style.width = `${clamp(survival.health/survival.maxHealth*100,0,100)}%`;
  hud.classList.toggle("low",survival.health<30);
  by("controlsHint").classList.toggle('compact',survival.wave>1||!!carriedGun||!!drivenVehicle);
  by("reloadFill").style.width=reloadTimer>0?(100*(1-reloadTimer/(equippedWeapon==="shotgun"?1.65:1.25)))+"%":"0";
  by("reloadFill").parentElement.hidden=reloadTimer<=0;
  hud.classList.toggle("focused",aim);
  coinsStat.textContent = survival.coins.toLocaleString();
  const batHeld=equippedWeapon==="bat";
  const reserveName=batHeld?(carriedGun?weaponCatalog[carriedGun.id].name:"Empty gun slot"):"Baseball bat";
  by("heldKey").textContent=batHeld?"1":"2";
  by("otherKey").textContent=batHeld?"2":"1";
  by("otherItem").textContent=reserveName;
  by("otherSlot").classList.toggle("empty",!carriedGun);
  by("carryPanel").classList.toggle("inVehicle",!!drivenVehicle);
  by("heldLevel").textContent=weaponUpgradeLevel?"MK "+(weaponUpgradeLevel+1):"";
  weaponStat.textContent=survival.weapon.toUpperCase();
  ammoStat.textContent = equippedWeapon === "bat" ? (playerAttackCooldown>0?"RECOVERING":"MELEE  /  READY")
    : `${survival.ammo} / ${survival.reserveAmmo} ROUNDS`;
  const prompt=survival.gameOver?"":context()?.label||"";
  by('energyFill').style.width=stamina+"%";
  by('objective').textContent=mission?"REFUGE SECURED  /  HOLD OUT":"OPTIONAL   /   Reinforce the entrance   +125";
  if(reloadTimer>0)ammoStat.textContent="RELOAD  "+reloadTimer.toFixed(1)+"s";
  if(batSwingTimer>0)ammoStat.textContent=batSwingTimer>.28?"SWING":"RECOVERING";
  if(drivenVehicle){weaponStat.textContent="DRIVING";ammoStat.textContent="V  CAMERA  ·  SHIFT  BOOST"}

  interactionPrompt.hidden = !prompt;
  interactionPrompt.textContent = prompt;
  hud.classList.toggle("shoulder",thirdPersonMode);
  if(!survival.gameOver&&survival.wave===1&&!carriedGun){
    const distance=Math.round(yawObject.position.distanceTo(mysteryBox.position));
    if(distance>4){
      const offset=mysteryBox.position.clone().sub(yawObject.position).applyQuaternion(yawObject.quaternion.clone().invert());
      const sign=Math.abs(offset.z)>Math.abs(offset.x)?(offset.z>0?"↓":"↑"):(offset.x<0?"←":"→");
      by("objective").textContent=sign+"  SUPPLY CRATE  "+distance+" m"+(mission?"":"   /   REINFORCE +125");
    }
  }
  if (!survival.gameOver){
    gameToast.hidden = gameMessageTimer <= 0 && !pointerLockWarning;
    gameToast.textContent = gameMessageTimer > 0 ? gameMessage : (pointerLockWarning || "");
  }
}

function showGameMessage(message,duration=2.4){
  gameMessage = message;
  gameMessageTimer = duration;
  updateSurvivalHud();
}

function syncEquippedWeapon(){
  if (equippedWeapon === "bat"){
    survival.weapon = "Baseball bat";
    survival.ammo = 0;
    survival.reserveAmmo = 0;
    return;
  }
  const inventory = carriedGun;
  const spec = weaponCatalog[equippedWeapon];
  survival.weapon = spec.name;
  survival.ammo = inventory.ammo;
  survival.reserveAmmo = inventory.reserve;
}

function equipWeapon(weaponId){
  if(drivenVehicle||gamePaused||survival.gameOver)return;

  if(weaponId===equippedWeapon)return;
  if(weaponId!=="bat" && weaponId!==carriedGun?.id)return;
  cancelAction();swapTime=.32;
  stageAudio?.effect("switch");
  equippedWeapon = weaponId;
  weaponUpgradeLevel = weaponId === "bat" ? 0 : carriedGun.upgradeLevel;
  syncEquippedWeapon();
  gameMessageTimer=0;
}

function openMysteryBox(){
  if(mysteryBox.openTimer>0||gamePaused||drivenVehicle)return;
  if (!survival.started || survival.gameOver) return;
  const cost = 500;
  if (survival.coins < cost){
    showGameMessage(`Mystery box costs ${cost} coins`);
    return;
  }
  survival.coins -= cost;
  playGameplayTone(620,0.3,"sine",0.06);
  const previous = carriedGun?.id;
  const options = Object.keys(weaponCatalog).filter(id=>id!==previous);
  const id = options[Math.floor(Math.random()*options.length)];
  const spec = weaponCatalog[id];
  carriedGun = {id, ammo:spec.magazineSize, reserve:spec.startingReserve, upgradeLevel:0};
  weaponFireCooldown = 0;
  equipWeapon(id);
  mysteryBox.openTimer = 1.8;
  revealReward(spec.name);
  const message = previous ? weaponCatalog[previous].name+" → "+spec.name : "Equipped  ·  "+spec.name;
  showGameMessage(message,1.8);
}

function reloadWeapon(){
  if(gamePaused||survival.gameOver||drivenVehicle)return;
  if (reloadTimer>0) return;
  if (equippedWeapon==="bat" || !carriedGun) return;
  const inventory=carriedGun;
  const spec=weaponCatalog[equippedWeapon];
  if (inventory.ammo>=spec.magazineSize) {
    showGameMessage("Magazine already full");return;
  }
  if (inventory.reserve<=0){showGameMessage("No reserve ammo");return;}
  reloadWeaponId=equippedWeapon;
  reloadTimer=equippedWeapon==="shotgun" ? 1.65 : 1.25;
  clickPlayed=false;stageAudio?.effect("reload");
  showGameMessage("Reloading",.45);
}
function updateReload(dt){
  if (reloadTimer<=0) return;
  reloadTimer-=dt;
  if(!clickPlayed&&reloadTimer<.35){clickPlayed=true;stageAudio?.effect("reload")}
  if (reloadTimer>0) return;
  const weaponId=reloadWeaponId;reloadWeaponId=null;
  if (!weaponId || weaponId!==equippedWeapon || carriedGun?.id!==weaponId) return;
  const spec=weaponCatalog[weaponId],inventory=carriedGun;
  const transfer=Math.min(spec.magazineSize-inventory.ammo,inventory.reserve);
  if(transfer>0){
    inventory.ammo+=transfer;inventory.reserve-=transfer;
    syncEquippedWeapon();
  gameMessageTimer=0;
    playGameplayTone(440,.07,"triangle",.025);
  }
}

function refillAmmo(){
  if(drivenVehicle||survival.gameOver||!visibleTarget(mysteryBox))return;
  if (!mysteryBox || yawObject.position.distanceTo(mysteryBox.position) > 4){
    showGameMessage("Ammo resupply is at the mystery box");
    return;
  }
  if (equippedWeapon === "bat"){
    showGameMessage(carriedGun?"Equip your gun to resupply":"Draw a gun at the mystery box first");
    return;
  }
  const cost = 150;
  if (survival.coins < cost){
    showGameMessage(`Ammo resupply costs ${cost} coins`);
    return;
  }
  const inventory = carriedGun;
  const spec = weaponCatalog[equippedWeapon];
  if(inventory.ammo===spec.magazineSize&&inventory.reserve===spec.startingReserve*2){
    showGameMessage("Already fully stocked");return;
  }
  reloadTimer=0;reloadWeaponId=null;
  survival.coins -= cost;
  inventory.reserve = spec.startingReserve*2;
  inventory.ammo = spec.magazineSize;
  syncEquippedWeapon();
  showGameMessage("Ammo resupplied");
}

function upgradeWeapon(){
  if(drivenVehicle||survival.gameOver||!visibleTarget(mysteryBox))return;
  if (!mysteryBox || yawObject.position.distanceTo(mysteryBox.position) > 4){
    showGameMessage("Weapon upgrades are at the mystery box");
    return;
  }
  if (equippedWeapon === "bat"){
    showGameMessage(carriedGun?"Equip your gun to upgrade":"Draw a gun at the mystery box first");
    return;
  }
  if (weaponUpgradeLevel >= 5){
    showGameMessage("Weapon is fully upgraded");
    return;
  }
  const cost = 400+weaponUpgradeLevel*200;
  if (survival.coins < cost){
    showGameMessage(`Upgrade costs ${cost} coins`);
    return;
  }
  survival.coins -= cost;
  weaponUpgradeLevel++;
  carriedGun.upgradeLevel = weaponUpgradeLevel;
  showGameMessage(`Weapon upgrade level ${weaponUpgradeLevel}`);
}

function cycleWeapon(){
  if(carriedGun)equipWeapon(equippedWeapon==="bat"?carriedGun.id:"bat");
}

function fireWeapon(origin,direction){
  if(!survival.started||gamePaused||survival.gameOver||drivenVehicle||swapTime>.19)return;
  if (equippedWeapon === "bat"){
    attackZombie(origin,direction);
    return;
  }
  if (weaponFireCooldown > 0 || reloadTimer>0 || !carriedGun) return;
  const spec = weaponCatalog[equippedWeapon];
  const inventory = carriedGun;
  if (inventory.ammo <= 0){
    showGameMessage("Out of ammo — press Q to reload");
    return;
  }
  weaponFireCooldown = spec.rate;
  inventory.ammo--;
  kick.kick(equippedWeapon);
  muzzleTimer=.073;flashFresh=true;
  stageAudio?.effect(equippedWeapon);

  syncEquippedWeapon();
  if (!origin || !direction){
    camera.updateMatrixWorld(true);
    origin = camera.getWorldPosition(new THREE.Vector3());
    direction = camera.getWorldDirection(new THREE.Vector3());
  }
  setAimRay(spec.range,origin,direction);
  const targets = zombies.filter(zombie => zombie.state !== "dead").map(zombie => zombie.group);
  const hit=raycaster.intersectObjects(targets,true)[0];
  const end=origin.clone().addScaledVector(direction,spec.range);
  const obstruction=fraction(origin,end,wallColliders);
  if(obstruction<1&&(!hit||hit.distance>=spec.range*obstruction)&&!reducedFlashSetting.checked){
    dust.scatter(origin.clone().lerp(end,obstruction),direction);
  }
  if(hit&&hit.distance<spec.range*obstruction&&fraction(yawObject.position,hit.point,wallColliders)===1){

    if (equippedWeapon === "launcher"){
      for (const zombie of zombies){
        if (zombie.state !== "dead" && zombie.group.position.distanceTo(hit.point) <= 4.5&&visibleTarget(zombie)){
          damageZombie(zombie,spec.damage+weaponUpgradeLevel);
        }
      }
    } else {
      damageZombie(zombieForObject(hit.object),spec.damage+weaponUpgradeLevel);
    }
  }
  else if(obstruction<1&&equippedWeapon==="launcher"){
    const box=wallColliders.find(b=>entry(origin,end,b)===obstruction);
    if(box?.mesh&&destructibleMeshes.has(box.mesh)){removeDestructible(box.mesh);layout++}
  }
  updateSurvivalHud();
}

const ticket=document.createElement("canvas");
ticket.width=512;ticket.height=104;
const rewardMap=new THREE.CanvasTexture(ticket);rewardMap.colorSpace=THREE.SRGBColorSpace;
const reveal=new THREE.Sprite(new THREE.SpriteMaterial({map:rewardMap,transparent:true,depthWrite:false,toneMapped:false}));
reveal.scale.set(1.78,.36,1);reveal.visible=false;
mysteryBox.group.add(reveal);
function revealReward(name){
  const c=ticket.getContext("2d");
  c.fillStyle="#101d23";c.fillRect(0,0,512,104);
  c.fillStyle="#efad5c";c.fillRect(0,0,9,104);
  c.textAlign="center";c.font="bold 21px monospace";c.fillText("SUPPLY  /  RECEIVED",256,33);
  c.fillStyle="#f5f1dd";c.font="bold 36px Arial";c.fillText(name.toUpperCase(),256,82,460);
  rewardMap.needsUpdate=true;
}
function updateMysteryBox(dt){
  if (!mysteryBox) return;
  mysteryBox.openTimer = Math.max(0,mysteryBox.openTimer-dt);
  const target = mysteryBox.openTimer > 0 ? -1.05 : 0;
  mysteryBox.angle += clamp(target-mysteryBox.angle,-dt*3,dt*3);
  mysteryBox.lidPivot.rotation.x = mysteryBox.angle;
  mysteryBox.glow.intensity = mysteryBox.openTimer > 0 ? 7 : 1.3;
  reveal.visible=mysteryBox.openTimer>0;
  if(reveal.visible){
    const rise=clamp((1.8-mysteryBox.openTimer)*2.6,0,1);
    reveal.position.y=1.25+rise*.45;
    reveal.material.opacity=Math.min(rise,mysteryBox.openTimer*3);
  }
}

// ---------------- Desktop weapons ----------------
const raycaster = new THREE.Raycaster();

const gunRig=rack(),worldRig=rack(),xrRig=rack();
camera.add(gunRig);
const readout=makeReadout(gunRig);

// First-person melee weapon: the handle is at LOCAL ORIGIN, the barrel
// rises along +Y. The old bat was constructed along Z, appearing backwards.
const batModel = new THREE.Group();
batModel.name = "Bat hand rig / procedural backup";
const batWood = new THREE.MeshStandardMaterial({color:0x76543e,metalness:0.04,roughness:0.82});
const batGrip = new THREE.MeshStandardMaterial({color:0x1b2022,roughness:0.96});
const batSteel = new THREE.MeshStandardMaterial({color:0x70777b,metalness:0.69,roughness:0.54});
const batRust = new THREE.MeshStandardMaterial({color:0x654638,metalness:0.39,roughness:0.89});
const batBarrel = new THREE.Mesh(new THREE.LatheGeometry([
  new THREE.Vector2(.027,-.05),new THREE.Vector2(.047,-.037),
  new THREE.Vector2(.029,.005),new THREE.Vector2(.028,.16),
  new THREE.Vector2(.032,.29),new THREE.Vector2(.041,.39),
  new THREE.Vector2(.056,.52),new THREE.Vector2(.071,.76),
  new THREE.Vector2(.071,.86),new THREE.Vector2(.061,.96),
  new THREE.Vector2(0,1.015)
],20),batWood);
batBarrel.castShadow=true;
batModel.add(batBarrel);
const batHandle=new THREE.Group();
batModel.add(batHandle);
for(let i=0;i<9;i++){
  const wrap=new THREE.Mesh(new THREE.TorusGeometry(.032, .005,5,12),batGrip);
  wrap.position.y=.035+i*.034;
  wrap.rotation.x=Math.PI/2;
  batHandle.add(wrap);
}
// A few uneven nails and rusted metal repairs evoke the supplied
// post-apocalyptic bat when the original FBX pack has not been uploaded.
for(const [h,twist] of [[.63,.4],[.75,2.4],[.86,4.3]]){
  const spike=new THREE.Mesh(new THREE.CylinderGeometry(.003,.014,.17,6),batSteel);
  spike.position.set(Math.cos(twist)*.097,h,Math.sin(twist)*.097);
  spike.rotation.set(Math.cos(twist)*1.18,0,-Math.sin(twist)*1.18);
  batModel.add(spike);
}
for(const height of [.49,.92]){
  const repair=new THREE.Mesh(new THREE.TorusGeometry(.068,.008,6,17),batRust);
  repair.rotation.x=Math.PI/2;
  repair.position.y=height;
  batModel.add(repair);
}
const meleeGlove=glove();
meleeGlove.name='Melee gripping hand';
meleeGlove.position.y=.116;
batModel.add(meleeGlove);
camera.add(batModel);
batModel.visible=false;
const gunHand=glove(),supportGlove=glove(),rightArm=arm(),leftArm=arm();
supportGlove.scale.x=-1;
const hands=[gunHand,supportGlove,rightArm.mesh,leftArm.mesh];
camera.add(...hands);
const pose=new Float32Array(6),wrist=new THREE.Vector3(),rot=new THREE.Quaternion();
const sway=new THREE.Vector2(),swayTarget=new THREE.Vector2();
const kick=new Impulse();
let whoosh=false,clickPlayed=false,flashFresh=false;
function reloadPose(){return Math.sin(Math.PI*Math.max(0,reloadTimer)/(equippedWeapon==="shotgun"?1.65:1.25))}
function updateHands(dt){
  const desktop=!renderer.xr.isPresenting&&!thirdPersonMode&&!drivenVehicle&&!survival.gameOver;
  for(const part of hands)part.visible=false;
  const bat=equippedWeapon==='bat';
  gunRig.visible=desktop&&!bat;
  batModel.visible=desktop&&bat;
  display(gunRig,equippedWeapon);
  display(worldRig,equippedWeapon);
  display(xrRig,equippedWeapon);
  worldRig.visible=thirdPersonMode&&!bat&&!survival.gameOver;
  const k=recoilAmount;
  worldRig.rotation.set(-k*.23+reloadPose()*.56,Math.PI,.05+kick.sign*k*.04);
  xrRig.rotation.x=.12*k;
  if(!desktop)return;
  const lift=reloadPose(),swap=Math.sin(Math.PI*swapTime/.32);
  const travel=settings.bob?playerAvatarMoving:0;
  const bob=settings.bob?avatarMotion.bob*.65+.004*Math.sin(batPoseTime*1.95):0;
  swayTarget.multiplyScalar(Math.exp(-15*dt));
  sway.lerp(swayTarget,1-Math.exp(-21*dt));
  const x=settings.bob?sway.x+Math.sin(avatarMotion.phase)*travel*.012:0;
  const y=settings.bob?sway.y+bob-.027*landing:0;
  const aspect=Math.min(1,camera.aspect/1.34);
  const fovScale=Math.min(1,Math.tan(camera.fov*Math.PI/360)/.74);
  const reach=(1-fovScale)*.5+(1-aspect)*.34;
  rightArm.mesh.visible=true;
  if(bat){
    batModel.position.x=batModel.position.x*aspect+x;
    batModel.position.y+=y-.34*swap;
    batModel.position.z-=reach;
    batModel.rotation.x+=.43*swap;
    wrist.set(.04,-.068,.1).add(meleeGlove.position).applyQuaternion(batModel.quaternion).add(batModel.position);
    rightArm.pose(wrist);
    return;
  }
  const long=equippedWeapon!=='pistol';
  const aimBlend=focus*(1-lift);
  const phase=1-Math.max(0,reloadTimer)/(equippedWeapon==='shotgun'?1.65:1.25);
  const tilt=lift*Math.sin(phase*Math.PI*2);
  gunRig.position.set((.219-.219*aimBlend)*aspect+x-.085*lift+.012*k*kick.sign,
    -.205+.066*aimBlend+y-.29*swap+.024*lift+.044*k,
    (long?-.57:-.478)-reach+.079*k-.027*lift-.065*aimBlend);
  gunRig.rotation.set(.215*k+.17*lift-.5*swap+.025,.165*(1-aimBlend)+.42*lift+x,
    -.062*(1-aimBlend)-.82*lift+.25*tilt+.061*k*kick.sign,'YXZ');
  const place=(part,a,b,c)=>{
    part.position.set(a,b,c).applyQuaternion(gunRig.quaternion).add(gunRig.position);
    part.quaternion.copy(gunRig.quaternion);
  };
  gunHand.visible=true;
  place(gunHand,.003,-.063,.003);
  wrist.set(.04,-.062,.094).applyQuaternion(gunHand.quaternion).add(gunHand.position);
  rightArm.pose(wrist);
  const support=long||aimBlend>.01||lift>.001;
  if(support){
    supportGlove.visible=leftArm.mesh.visible=true;
    const enter=long?1:Math.min(1,aimBlend*2+lift*3);
    place(supportGlove,-.042-.096*lift,-.064-.49*(1-enter)-.18*lift*Math.sin(phase*6.28)**2,(long?-.228:-.042)+.133*lift);
    supportGlove.rotateX(.48+.74*lift);
    wrist.set(-.04,-.055,.09).applyQuaternion(supportGlove.quaternion).add(supportGlove.position);
    leftArm.pose(wrist,-1);
  }
  const front=gunRig.getObjectByName(equippedWeapon).geometry.boundingBox.min.z;
  muzzleFlash.position.set(0,.046,front-.054).applyQuaternion(gunRig.quaternion).add(gunRig.position);
  muzzleFlash.material.rotation=kick.sign*.65;
}

const xrControllers = [renderer.xr.getController(0), renderer.xr.getController(1)];
const xrHud=xrDisplay(camera);
xrControllers.forEach(controller=>{
  pitchObject.add(controller);
  controller.addEventListener("connected",e=>controller.userData.hand=e.data.handedness);
  controller.addEventListener("disconnected",()=>controller.userData.hand=null);
});
xrRig.position.set(0,.034,-.085);
xrControllers[1].add(xrRig);

const xrBatModel = batModel.clone(true);
xrBatModel.position.set(.005,-.04,-.06);
xrBatModel.rotation.set(-.16,0,-.12);
xrBatModel.scale.setScalar(1.0);
xrBatModel.visible = false;
xrControllers[1].add(xrBatModel);

function removeDestructible(mesh){
  scene.remove(mesh);
  destructibleMeshes.delete(mesh);

  if (!resettableMeshes.has(mesh) && mesh.geometry) mesh.geometry.dispose();
  for (let i=wallColliders.length-1; i>=0; i--){
    if (wallColliders[i].mesh === mesh) wallColliders.splice(i, 1);
  }
}

function removeCivilian(civilian){
  scene.remove(civilian.group);
  const geometries = new Set();
  civilian.group.traverse(object => {
    if (object.geometry) geometries.add(object.geometry);
    if(object.material?.isMeshBasicMaterial)object.material.dispose();
  });
  for (const geometry of geometries) geometry.dispose();
}

function staggerCivilian(civilian, direction=null){
  if (!civilians.includes(civilian)) return;
  const away = direction ? direction.clone() : civilian.group.position.clone().sub(yawObject.position);
  away.y = 0;
  if (away.lengthSq() < 0.001) away.set(Math.random()-0.5,0,Math.random()-0.5);
  away.normalize();
  civilian.direction.copy(away);
  civilian.knockdownSide = away.x < 0 ? -1 : 1;
  civilian.stunTime = Math.max(civilian.stunTime,1.25);
  civilian.wanderTime = civilian.stunTime;
  civilian.blockedTime = civilian.stunTime;
  moveWithCollisions(civilian.group.position,away.multiplyScalar(0.55),0.42,null,0,2);
}

function setAimRay(maxDistance, origin, direction){
  if (origin && direction){
    raycaster.set(origin, direction);
  } else {
    camera.updateMatrixWorld(true);
    raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
  }
  raycaster.near = 0;
  raycaster.far = maxDistance;
}

const xrTriggerState = new Map();
const xrButtonState = new Map();
renderer.xr.addEventListener("sessionend", () => {
  xrHud(false);xrBatModel.visible=xrRig.visible=false;clearInput();
  pitchObject.position.set(0,0,0);pitchObject.rotation.set(0,0,0);
  camera.position.set(0,0,0);camera.quaternion.identity();camera.scale.setScalar(1);
  camera.aspect=innerWidth/innerHeight;camera.fov=settings.fov;camera.updateProjectionMatrix();
  applyGraphicsPreset();
  togglePause(true);
  xrTriggerState.clear();
  xrButtonState.clear();
});

function buttonJustPressed(source, buttonIndex, state){
  const key = `${source.handedness}:${buttonIndex}`;
  const pressed = Boolean(source.gamepad.buttons[buttonIndex]?.pressed);
  const wasPressed = state.get(key) || false;
  state.set(key, pressed);
  return pressed && !wasPressed;
}

function updateXRWeaponInput(){
  const session = renderer.xr.getSession();
  if (!session) return;
  for (let i=0; i<session.inputSources.length; i++){
    const source = session.inputSources[i];
    if (!source.gamepad) continue;
    const rightPrimary = source.handedness === "right" && buttonJustPressed(source, 4, xrButtonState);
    const rightSecondary = source.handedness === "right" && buttonJustPressed(source, 5, xrButtonState);
    const leftPrimary = source.handedness === "left" && buttonJustPressed(source, 4, xrButtonState);
    const leftSecondary = source.handedness === "left" && buttonJustPressed(source, 5, xrButtonState);
    const leftStickClick = source.handedness === "left" && buttonJustPressed(source, 3, xrButtonState);
    if(survival.gameOver){if(rightPrimary)resetEnvironment();continue}
    if (leftStickClick) jumpPlayer();
    if (rightPrimary) interact();
    if(source.handedness==="right"&&buttonJustPressed(source,3,xrButtonState))upgradeWeapon();
    if(source.handedness==="left"&&buttonJustPressed(source,1,xrButtonState))refillAmmo();
    if (rightSecondary) cycleWeapon();
    if (leftPrimary) toggleBarricade();
    if (leftSecondary) reloadWeapon();

    const triggerPressed = Boolean(source.gamepad.buttons[0]?.pressed);
    const wasPressed = xrTriggerState.get(source.handedness) || false;
    if (triggerPressed && !wasPressed){
      const controller=xrControllers.find(c=>c.userData.hand===settings.dominant);
      if(controller&&source.handedness===settings.dominant){

        const origin = controller.getWorldPosition(new THREE.Vector3());
        const direction = controller.getWorldDirection(new THREE.Vector3()).negate();
        fireWeapon(origin,direction);
      }
    }
    xrTriggerState.set(source.handedness, triggerPressed);
  }
}

addEventListener("mousedown", e => {
  if(renderer.xr.isPresenting||gamePaused||!survival.started||survival.gameOver||
     (!isLocked&&e.target!==renderer.domElement))return;
  if(e.button===2)aim=true;
  if(e.button===0){
    pressed=true;
    const wait=equippedWeapon==="bat"?playerAttackCooldown:weaponFireCooldown;
    if(wait>0&&wait<.115&&reloadTimer<=0)bufferTime=.125;
    else fireWeapon();
  }
});
addEventListener("contextmenu", e => {
  if (isLocked && !renderer.xr.isPresenting) e.preventDefault();
});

function resetEnvironment(){
  runMenu.hide();kick.clear();whoosh=false;flashFresh=false;
  sway.set(0,0);swayTarget.set(0,0);camera.rotation.set(0,0,0);
  document.body.classList.remove("onBreak");
  dust.clear();
  clearInput();mission=false;stamina=100;exhausted=false;layout++;landing=focus=dip=footTravel=swapTime=useTime=hitMarkerTimer=0;
  xrTriggerState.clear();xrButtonState.clear();snapCooldown=0;
  gamePaused=false;
  thunder=0;lightningTime=0;lightningTimer=9;playerAvatarMoving=0;
  reveal.visible=false;
  pausePanel.hidden=true;
  for (const mesh of [...destructibleMeshes]){
    if (!resettableMeshes.has(mesh)) removeDestructible(mesh);
  }
  for (const mesh of resettableMeshes){
    scene.add(mesh);
    destructibleMeshes.add(mesh);
  }
  wallColliders.length = 0;
  wallColliders.push(...resettableColliders);
  resetCollegeDoors();
  drivenVehicle = null;
  thirdPersonVehicleCamera = false;
  pitchObject.position.set(0,0,0);
  pitchObject.rotation.set(0,0,0);
  for (const vehicle of vehicles){
    vehicle.group.position.copy(vehicle.initialPosition);
    vehicle.group.rotation.y = vehicle.initialYaw;
    vehicle.speed = 0;
    vehicle.impactTimer = 0;
    vehicle.impactStrength = 0;
    vehicle.body.rotation.z=0;vehicle.group.getObjectByName("wheel").rotation.z=0;
    vehicle.body.rotation.x = 0;
    for (const wheel of vehicle.wheels) wheel.rotation.x = 0;
    for (const wheel of vehicle.frontWheels) wheel.rotation.y = 0;
    updateVehicleCollider(vehicle);
    wallColliders.push(vehicle.collider);
  }

  for (const civilian of civilians) removeCivilian(civilian);
  civilians.length = 0;
  for (const zombie of zombies){

    scene.remove(zombie.group);
    releaseZombieAnimation(zombie);
  }
  zombies.length = 0;
  for (const barricade of barricades){
    setBarricadeBuilt(barricade,false);
    barricade.health = barricade.maxHealth;
    barricade.attackCooldown = 0;
    barricade.lastWarningHealth = barricade.maxHealth;
  }
  if (mysteryBox){
    mysteryBox.openTimer = 0;
    mysteryBox.angle = 0;
    mysteryBox.lidPivot.rotation.x = 0;
  }
  survival.health = survival.maxHealth;
  survival.coins = 500;
  survival.wave = 0;
  survival.gameOver = false;
  carriedGun = null;
  equippedWeapon = "bat";
  weaponUpgradeLevel = 0;
  weaponFireCooldown = 0;
  gameMessage = "";
  gameMessageTimer = 0;
  reloadTimer=0;reloadWeaponId=null;recoilAmount=0;muzzleTimer=0;
  gameToast.hidden=true;
  syncEquippedWeapon();
  waveSpawnQueue = 0;
  waveSpawnTimer = 0;
  waveBreakTimer = 0;
  waveIntermissionActive = false;
  playerAttackCooldown = 0;
  playerDamageCooldown = 0;
  playerDamageFlash = 0;
  batSwingTimer = 0;
  queuedBatImpact=null;
  yawObject.position.set(0, PLAYER_Y, -8);
  yawObject.rotation.set(0,Math.PI,0);
  thirdPersonMode = false;
  camera.position.set(0,0,0);
  playerAvatarRoot.rotation.set(0,Math.PI,0);
  playerAvatarRoot.position.y = -PLAYER_Y;
  avatarMotion.phase = 0;
  avatarMotion.bob = 0;
  pitchObject.rotation.set(0,0,0);
  playerVerticalVelocity = 0;
  playerGrounded = true;
  keys.w = keys.a = keys.s = keys.d = keys.shift = false;
  spawnCivilians();

  if (survival.started) startNextWave();
  else updateSurvivalHud();
}

// ===================== AUDIO (Quest-friendly tweaks) =====================
let audioCtx, master;
const sources = []; // { roomIndex, cornerIndex, node, baseGain, currentGain }

function playGameplayTone(frequency,duration,type="triangle",volume=0.07){
  if (!audioCtx || !master) return;
  const now = audioCtx.currentTime;
  const oscillator = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency,now);
  oscillator.frequency.exponentialRampToValueAtTime(Math.max(35,frequency*0.52),now+duration);
  gain.gain.setValueAtTime(volume,now);
  gain.gain.exponentialRampToValueAtTime(0.001,now+duration);
  oscillator.connect(gain);
  gain.connect(master);
  oscillator.start(now);
  oscillator.stop(now+duration);
}

async function loadBuffer(ctx, url, progress){
  const res = await fetch(url);
  if(!res.ok) throw new Error(`Audio fetch failed (${res.status}) for: ${url}`);
  const arr = await res.arrayBuffer();
  const buf = await ctx.decodeAudioData(arr);
  progress?.();
  return buf;
}

function createCornerSource(ctx, buffer, worldPos){
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;

  const gain = ctx.createGain();
  gain.gain.value = 0.0;

  const panner = ctx.createPanner();
  panner.panningModel = "equalpower";
  panner.distanceModel = "inverse";
  panner.refDistance = 18;
  panner.maxDistance = 650;
  panner.rolloffFactor = 0.18;

  panner.positionX.value = worldPos.x;
  panner.positionY.value = worldPos.y;
  panner.positionZ.value = worldPos.z;

  src.connect(gain);
  gain.connect(panner);
  panner.connect(master);

  src.start();
  return { src, gain, panner };
}

function createProceduralStormAudio(){
  if (!audioCtx || !master) return;
  const length=Math.floor(audioCtx.sampleRate*3);
  const buffer=audioCtx.createBuffer(1,length,audioCtx.sampleRate);
  const samples=buffer.getChannelData(0);
  let noise=0;
  for(let i=0;i<length;i++){
    noise=(noise*.985)+(Math.random()*2-1)*.015;
    samples[i]=noise*.35+(Math.random()*2-1)*.035;
  }
  const source=audioCtx.createBufferSource();
  source.buffer=buffer;source.loop=true;
  const filter=audioCtx.createBiquadFilter();
  filter.type="lowpass";filter.frequency.value=500;
  const gain=audioCtx.createGain();gain.gain.value=.33;
  source.connect(filter);filter.connect(gain);gain.connect(master);
  source.start();
  ambientNoiseSource=source;
  stageAudio=soundscape(audioCtx,master,filter,gain);
}
let ambientNoiseSource=null;
volumeSetting.addEventListener("input",() => {
  if (master) master.gain.value=Number(volumeSetting.value)/100;
});
const MIN_CORNER_REL = 0.10;
const CURVE_POW = 1.65;

function roomCornerMix(listenerPos, corners){
  const dx = corners[0].x - corners[3].x;
  const dz = corners[0].z - corners[3].z;
  const maxD = Math.sqrt(dx*dx + dz*dz);

  const raw = [];
  let sum = 0;
  for (let i=0;i<4;i++){
    const ddx = listenerPos.x - corners[i].x;
    const ddz = listenerPos.z - corners[i].z;
    const d = Math.sqrt(ddx*ddx + ddz*ddz);

    const clos = 1 - clamp(d / maxD, 0, 1);
    const shaped = Math.pow(Math.max(0, clos), CURVE_POW);
    const v = MIN_CORNER_REL + (1 - MIN_CORNER_REL) * shaped;
    raw.push(v);
    sum += v;
  }
  const scale = (sum > 1e-6) ? (4.0 / sum) : 1.0;
  return raw.map(v => v * scale);
}

const DOOR_BLEND = 160;

function currentRoomIndex(pos){
  let nearest = 0;
  let nearestDistance = Infinity;
  for (let i=0; i<roomCenters.length; i++){
    const distance = pos.distanceToSquared(roomCenters[i]);
    if (distance < nearestDistance){
      nearest = i;
      nearestDistance = distance;
    }
  }
  return nearest;
}

function doorwayRoomWeights(pos, roomIdx){
  const w = new Array(ROOM_COUNT).fill(0);
  w[roomIdx] = 1;

  const nearestDistance = Math.sqrt(pos.distanceToSquared(roomCenters[roomIdx]));
  for (let i=0; i<roomCenters.length; i++){
    if (i === roomIdx) continue;
    const distance = Math.sqrt(pos.distanceToSquared(roomCenters[i]));
    const gap = distance - nearestDistance;
    if (gap < DOOR_BLEND){
      w[i] = (1 - clamp(gap/DOOR_BLEND, 0, 1))*0.75;
    }
  }
  return w;
}

function applyAudio(dt){
  if (!audioCtx) return;

  const p = yawObject.position;
  audioCtx.listener.positionX.value = p.x;
  audioCtx.listener.positionY.value = p.y;
  audioCtx.listener.positionZ.value = p.z;

  const fwd=camera.getWorldDirection(new THREE.Vector3());
  audioCtx.listener.forwardX.value = fwd.x;
  audioCtx.listener.forwardY.value = fwd.y;
  audioCtx.listener.forwardZ.value = fwd.z;
  audioCtx.listener.upX.value = 0;
  audioCtx.listener.upY.value = 1;
  audioCtx.listener.upZ.value = 0;

  const roomIdx = currentRoomIndex(p);
  const roomW = doorwayRoomWeights(p, roomIdx);
  const follow = clamp(dt * 10.0, 0, 1);

  for (const s of sources){
    const gate = roomW[s.roomIndex] || 0;
    if (gate <= 0.0001){
      s.currentGain = lerp(s.currentGain, 0, follow);
      s.node.gain.gain.value = s.currentGain;
      continue;
    }

    const corners = roomCorners[s.roomIndex];
    const mix = roomCornerMix(p, corners);
    const cornerW = mix[s.cornerIndex];

    const target = s.baseGain * gate * cornerW;
    s.currentGain = lerp(s.currentGain, target, follow);
    s.node.gain.gain.value = s.currentGain;
  }
}

// ===================== WebXR Enter VR button =====================
const vrBtn = document.createElement("button");
vrBtn.textContent = "ENTER VR";
vrBtn.disabled = true;
vrBtn.style.position = "fixed";
vrBtn.style.right = "12px";
vrBtn.style.bottom = "12px";
vrBtn.style.zIndex = "6";
vrBtn.style.borderRadius = "2px";
vrBtn.style.padding = "10px 14px";
vrBtn.style.fontWeight = "800";
vrBtn.style.background = "#bb5843";
vrBtn.style.color = "#ffffff";
vrBtn.style.border = "1px solid #df8b73";
vrBtn.style.borderRadius = "2px";
vrBtn.style.fontFamily = "ui-monospace,Consolas,monospace";
vrBtn.style.fontSize = "11px";
vrBtn.style.display = "none";
vrBtn.style.position="static";by("vrSlot").append(vrBtn);

async function refreshVRButton(){
  if (!navigator.xr){
    vrBtn.disabled = true;
    vrBtn.textContent = "WebXR not available";
    return;
  }
  try{
    const ok = await navigator.xr.isSessionSupported("immersive-vr");
    vrBtn.disabled = !ok;
    vrBtn.textContent = ok ? "Enter VR" : "VR not supported";
  }catch(e){
    vrBtn.disabled = true;
    vrBtn.textContent = "VR check failed";
  }
}

let prepareXR=false;
const vrStart=document.createElement('button');
vrStart.className='secondaryAction';
vrStart.textContent='START IN VR';
vrStart.hidden=true;
startBtn.after(vrStart);
refreshVRButton().then(()=>vrStart.hidden=vrBtn.disabled);
vrStart.onclick=()=>{
  if(startBtn.disabled)return;
  prepareXR=true;
  qualitySetting.value="quest";
  applyGraphicsPreset();
  startBtn.click();
};
vrBtn.addEventListener("click", async () => {
  try{
    const session = await navigator.xr.requestSession("immersive-vr", {
      optionalFeatures: ["local-floor", "bounded-floor"]
    });
    renderer.xr.setReferenceSpaceType("local-floor");
    await renderer.xr.setSession(session);
    runMenu.hide();clearInput();gamePaused=false;pausePanel.hidden=true;audioCtx?.resume();
    pitchObject.position.set(0,-PLAYER_Y+settings.heightOffset/100,0);
    pitchObject.rotation.set(0,0,0);camera.position.set(0,0,0);
    thirdPersonMode=false;thirdPersonVehicleCamera=false;
    renderer.shadowMap.enabled=false;scene.environment=null;
    if (document.pointerLockElement) document.exitPointerLock?.();
  }catch(err){
    vrBtn.textContent="VR request failed · retry";console.warn(err);
  }
});

// ===================== ✅ VR locomotion (fixed direction basis) =====================
const MOVE_DEADZONE = 0.18;
const SNAP_DEADZONE = 0.65;
const SNAP_ANGLE = Math.PI / 6; // 30°
let snapCooldown = 0;

function getAxesForHand(handedness){
  const session = renderer.xr.getSession?.();
  if (!session) return null;
  for (const src of session.inputSources){
    if (!src || !src.gamepad) continue;
    if (src.handedness !== handedness) continue;
    const axes = src.gamepad.axes || [];
    if (axes.length >= 2){
      const a0 = axes[0], a1 = axes[1];
      const a2 = axes[2], a3 = axes[3];
      const m01 = (a0*a0 + a1*a1);
      const m23 = (a2!==undefined && a3!==undefined) ? (a2*a2 + a3*a3) : -1;
      if (m23 > m01) return { x: a2 || 0, y: a3 || 0, raw: axes };
      return { x: a0 || 0, y: a1 || 0, raw: axes };
    }
  }
  return null;
}

// Helper: normalize stick so diagonals aren't faster
function stickVector(x, y, deadzone){
  const mag = Math.sqrt(x*x + y*y);
  if (mag <= deadzone) return { x:0, y:0, mag:0 };
  const inv = 1 / mag;
  return { x:x*inv, y:y*inv, mag };
}

function applyVRLocomotion(dt){
  if (!renderer.xr.isPresenting) return;

  const left = getAxesForHand("left");
  const right = getAxesForHand("right");

  const lx = left ? left.x : 0;
  const ly = left ? left.y : 0;
  const rx = right ? right.x : 0;
  if(drivenVehicle){updateDrivenVehicle(dt,{throttle:-ly,steering:-lx,boost:false});return}

  // ✅ Use rig yaw (yawObject) as movement basis.
  // This stays consistent with snap turn and avoids "weird directions".
  const rigQuat = yawObject.quaternion;

  const fwd = new THREE.Vector3(0,0,-1).applyQuaternion(rigQuat);
  fwd.y = 0; fwd.normalize();

  const rgt = new THREE.Vector3(1,0,0).applyQuaternion(rigQuat);
  rgt.y = 0; rgt.normalize();

  // normalized stick
  const s = stickVector(lx, ly, MOVE_DEADZONE);
  if (s.mag > 0){
    const speed = settings.pace/10;
    const move = new THREE.Vector3();
    // note: ly is usually +down, so forward is (-ly)
    move.addScaledVector(rgt, s.x * speed * dt);
    move.addScaledVector(fwd, (-s.y) * speed * dt);
    movePlayerWithCollisions(move);
  }

  // snap turn (rig yaw) stays aligned with movement basis
  snapCooldown = Math.max(0, snapCooldown - dt);
  if(settings.turn==="smooth"){if(Math.abs(rx)>.18)yawObject.rotation.y-=rx*dt*1.8;return}
  if (snapCooldown <= 0 && Math.abs(rx) > SNAP_DEADZONE){
    yawObject.rotation.y -= Math.sign(rx) * SNAP_ANGLE;
    snapCooldown = 0.28;
  }

}

// ===================== Loading progress helper =====================
function setProgressPhase(phase, done, total){
  const pct = total > 0 ? (done / total) * 100 : 0;
  showProgress(`${phase} (${done}/${total})`, pct);
}

// ---------------- Start ----------------
startBtn.addEventListener("click", async () => {
  try{
    startBtn.disabled = true;
    hasStartedLoading=true;by("settingsBtn").disabled=true;by("controlsBtn").disabled=true;by("creditsBtn").disabled=true;
    by("assetStatus").textContent="LOADING ART";
    hideProgress();
    vrBtn.style.display = "none";

    setStatus("Starting…\n(Desktop) requesting pointer lock…");
    vrStart.disabled=true;
    if(!prepareXR)requestLock();

    // Audio is optional: GitHub Pages repositories can start without the 48 MP3 files.
    setStatus("Preparing survival systems…");
    showProgress("Initialising audio and environment…", 15);
    try{
      audioCtx = new (window.AudioContext || window.webkitAudioContext)({latencyHint:"interactive"});
      audioCtx.resume().catch(error => console.warn("Audio resume delayed:",error));
      master = audioCtx.createGain();
      master.gain.value = Number(volumeSetting.value)/100;
      const limiter=audioCtx.createDynamicsCompressor();
      master.connect(limiter).connect(audioCtx.destination);
      // Use the storm synthesiser by default. Custom hosts with room recordings can opt in.
      if (document.documentElement.hasAttribute("data-room-audio") && await assetAvailable("audio/room1-1.mp3")){
        const urls=[];
        for (let roomId=1;roomId<=ROOM_COUNT;roomId++){
          for (let corner=1;corner<=4;corner++) urls.push(asset(`audio/room${roomId}-${corner}.mp3`));
        }
        const buffers=[];
        for (let index=0;index<urls.length;index+=8){
          const batch=await Promise.allSettled(urls.slice(index,index+8).map(url=>loadBuffer(audioCtx,url)));
          buffers.push(...batch.map(result=>result.status==="fulfilled"?result.value:null));
          showProgress("Loading spatial audio…",15+55*(buffers.length/urls.length));
        }
        let index=0;
        for (let roomIndex=0;roomIndex<ROOM_COUNT;roomIndex++){
          for (let cornerIndex=0;cornerIndex<4;cornerIndex++){
            const buffer=buffers[index++];
            if (!buffer) continue;
            const node=createCornerSource(audioCtx,buffer,roomCorners[roomIndex][cornerIndex]);
            sources.push({roomIndex,cornerIndex,node,baseGain:1,currentGain:0});
          }
        }
      }
      if (!sources.length) createProceduralStormAudio();
      if(sources.length)stageAudio=soundscape(audioCtx,master);
    }catch(audioError){
      console.warn("Audio not available; gameplay will continue:",audioError);
    }
    showProgress("Loading local model packs…",20);
    await startSurvival();
    if(!batAssetLoaded||!miyakoProceduralRig||zombieTemplate.userData.proceduralZombie)showGameMessage("Some artwork unavailable · using backup models",6);
    scene.traverse(n=>{if(n.isLight)n.layers.enable(2)});
    if(!document.pointerLockElement&&!renderer.xr.isPresenting)pointerLockWarning="Click to look around  /  Arrow keys also work";
    hud.hidden = false;
    startBtn.blur();
    hideProgress();
    setStatus("Survival ready. First wave approaching.");
    crosshair.style.display = "block";
    fadeOverlayOut();

    vrBtn.style.display = "block";

    await refreshVRButton();
    if(vrBtn.disabled)vrBtn.style.display="none";
    if(prepareXR&&!vrBtn.disabled){
      togglePause(true);
      runMenu.settings();
      by('pauseHeading').textContent='VR READY';
      by('vrSlot').scrollIntoView({block:'center'});
    }

  }catch(err){
    prepareXR=false;vrStart.disabled=false;hasStartedLoading=false;by("settingsBtn").disabled=false;by("controlsBtn").disabled=false;by("creditsBtn").disabled=false;console.error(err);
    hideProgress();
    setStatus(
      "ERROR\n\n" + (err?.message ? err.message : String(err)) +
      "\n\nThe game engine or a required local module could not initialise.\n" +
      "Open the game via GitHub Pages or a local HTTP server.\n"
    );
    startBtn.disabled = false;
  }
});

// ---------------- Animate loop (WebXR-safe) ----------------
const clock = new THREE.Clock();
const vel = new THREE.Vector3();
const moveDirVec = new THREE.Vector3();
const rightVec = new THREE.Vector3();
const forwardTmp = new THREE.Vector3();
const upVec = new THREE.Vector3(0,1,0);

let thunder=0;
const sheltered=p=>Math.abs(p.x)<35&&p.z>-3&&p.z<27;
rainMaterial.onBeforeCompile=shader=>{
  shader.vertexShader='varying vec3 drop;\n'+shader.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\n drop=(modelMatrix*vec4(position,1.)).xyz;');
  shader.fragmentShader='varying vec3 drop;\n'+shader.fragmentShader.replace('#include <clipping_planes_fragment>',
    '#include <clipping_planes_fragment>\n if(abs(drop.x)<35.&&drop.z>-3.&&drop.z<27.&&drop.y<12.)discard; if(abs(drop.x)<3.8&&drop.z< -27.1&&drop.z> -30.5&&drop.y<3.2)discard;');
};
function updateWeather(dt){
  // Rain is hidden under the enterable college roof.
  worldTime+=dt;
  const insideCollege=sheltered(yawObject.position);
  const storm=.5+.5*Math.sin(worldTime*.23);
  const cheap=renderer.xr.isPresenting||['low','quest'].includes(qualitySetting.value);
  campus.update(worldTime,insideCollege,!reducedFlashSetting.checked,cheap);
  stageAudio?.update(insideCollege||drivenVehicle,storm,drivenVehicle);
  rain.visible=(!drivenVehicle||thirdPersonVehicleCamera)&&!insideCollege;
  rainMaterial.opacity=.23+storm*.19;
  rainGeometry.setDrawRange(0,2*Math.floor(RAIN_COUNT*(cheap?.4:1)*(.58+.42*storm)));
  scene.fog.far=165-storm*44;
  if(thunder>0&&(thunder-=dt)<=0)stageAudio?.cue(null,62,1.95);
  const p=yawObject.position;
  sun.position.set(p.x-64,89,p.z-41);sun.target.position.set(p.x,0,p.z);

  skyDome.position.set(yawObject.position.x,0,yawObject.position.z);
  rain.position.set(yawObject.position.x,0,yawObject.position.z);
  for (let i=0; i<RAIN_COUNT; i++){
    const offset = i*6;
    const driftX = (2+3*storm)*dt;
    const driftZ = 0.35*dt;
    rainPositions[offset] += driftX;
    rainPositions[offset+1] -= rainSpeeds[i]*dt;
    rainPositions[offset+2] += driftZ;
    rainPositions[offset+3] += driftX;
    rainPositions[offset+4] -= rainSpeeds[i]*dt;
    rainPositions[offset+5] += driftZ;
    if (rainPositions[offset+1] < -1){
      const x = (Math.random()-0.5)*110;
      const y = 20+Math.random()*24;
      const z = (Math.random()-0.5)*110;
      rainPositions[offset] = x;
      rainPositions[offset+1] = y;
      rainPositions[offset+2] = z;
      rainPositions[offset+3] = x+0.12;
      rainPositions[offset+4] = y-0.9;
      rainPositions[offset+5] = z+0.035;
    }
  }
  rainGeometry.attributes.position.needsUpdate = true;

  lightningTimer -= dt;
  if (lightningTime > 0){
    lightningTime = Math.max(0,lightningTime-dt);
    lightning.intensity = (lightningTime > 0.1 ? 1.7 : 0.8)*(reducedFlashSetting.checked ? 0 : 1);
  } else {
    lightning.intensity = 0;
    if (lightningTimer <= 0){
      lightningTime = 0.22;
      thunder=1.3+Math.random()*1.4;
      lightningTimer = 15+Math.random()*22;
    }
  }
}

const menuCamera=new THREE.PerspectiveCamera(48,innerWidth/innerHeight,.1,5000);
menuCamera.position.set(-9,1.48,-17);menuCamera.lookAt(5.2,3.5,-3);
let menuTick=.2,qualityTime=0,frames=0;
function adapt(dt){
  if(renderer.xr.isPresenting||gamePaused||document.hidden)return;
  qualityTime+=dt;frames++;
  if(qualityTime<3)return;
  const fps=frames/qualityTime,ratio=renderer.getPixelRatio();
  const cap=Math.min(devicePixelRatio,({low:1,medium:1.25,high:1.5,ultra:2,quest:1})[qualitySetting.value]);
  const value=clamp(ratio+(fps<43?-.125:fps>58?.0625:0),Math.min(.75,cap),cap);
  if(value!==ratio)renderer.setPixelRatio(value);
  qualityTime=frames=0;
}
function frame(){
  renderer.info.reset();
  const raw=clock.getDelta(),dt=Math.min(.08,raw);
  if(!survival.started){
    menuTick+=raw;
    if(menuTick>.075&&!hasStartedLoading){
      yawObject.visible=false;updateWeather(Math.min(.12,menuTick));menuTick=0;renderer.render(scene,menuCamera);
    }
    return;
  }
  if(gamePaused&&!renderer.xr.isPresenting)return;
  adapt(raw);
  swapTime=Math.max(0,swapTime-dt);landing=Math.max(0,landing-dt*5);useTime=Math.max(0,useTime-dt);
  yawObject.visible=true;

  avatarFrameStart.copy(yawObject.position);
  playerAttackCooldown = Math.max(0,playerAttackCooldown-dt);
  playerDamageCooldown = Math.max(0,playerDamageCooldown-dt);
  playerDamageFlash = Math.max(0,playerDamageFlash-dt);
  damageFlashElement.style.opacity = String(playerDamageFlash*0.75);
  weaponFireCooldown = Math.max(0,weaponFireCooldown-dt);
  updateReload(dt);
  if(!renderer.xr.isPresenting&&!drivenVehicle&&!survival.gameOver){
    const ready=equippedWeapon==="bat"?playerAttackCooldown<=0:weaponFireCooldown<=0;
    if(ready&&(bufferTime>0||(pressed&&equippedWeapon==="rifle"&&survival.ammo>0))){
      bufferTime=0;fireWeapon();
    }
    bufferTime=Math.max(0,bufferTime-dt);
  }
  recoilAmount=kick.amount;
  kick.age+=dt;
  if(!flashFresh)muzzleTimer=Math.max(0,muzzleTimer-dt);
  flashFresh=false;
  muzzleFlash.visible=muzzleTimer>0&&!renderer.xr.isPresenting&&!thirdPersonMode&&!drivenVehicle&&!survival.gameOver;
  muzzleFlash.material.opacity=muzzleTimer/.073*(reducedFlashSetting.checked?.16:.94);
  muzzleFlash.scale.setScalar((.12+.12*muzzleTimer/.073)*(equippedWeapon==='pistol'?.8:1));

  hitMarkerTimer=Math.max(0,hitMarkerTimer-dt);
  crosshair.classList.toggle("hit",hitMarkerTimer>0);
  crosshair.style.transform="translate(-50%,-50%) rotate("+(hitMarkerTimer>0?45:0)+"deg) scale("+(1+Math.abs(recoilAmount)*.5-.22*focus)+")";
  gameMessageTimer = Math.max(0,gameMessageTimer-dt);
  updateBatSwing(dt);

  if (!renderer.xr.isPresenting){

    if(drivenVehicle){

      if(!survival.gameOver)updateDrivenVehicle(dt);
    }else if(!survival.gameOver){
      updatePlayerVertical(dt);
      const sprint=keys.shift&&!aim&&!keys.c&&!exhausted&&(keys.w||keys.s||keys.a||keys.d)&&playerGrounded;
      stamina=clamp(stamina+dt*(sprint?-18:12),0,100);
      if(stamina<=0)exhausted=true;
      if(stamina>24)exhausted=false;
      const speed=keys.c?2.1:aim?2.85:sprint?8.5:4.9;

      moveDirVec.set(0,0,0);
      if(keys.w) moveDirVec.z += 1;
      if(keys.s) moveDirVec.z -= 1;
      if(keys.a) moveDirVec.x -= 1;
      if(keys.d) moveDirVec.x += 1;
      if (moveDirVec.lengthSq() > 0) moveDirVec.normalize();

      forwardTmp.set(0,0,-1).applyQuaternion(yawObject.quaternion);
      forwardTmp.y = 0;
      forwardTmp.normalize();
      rightVec.copy(forwardTmp).cross(upVec).normalize();

      vel.set(0,0,0);
      vel.addScaledVector(forwardTmp,moveDirVec.z*speed);
      vel.addScaledVector(rightVec,moveDirVec.x*speed);
      motion.lerp(vel,1-Math.exp(-dt*(playerGrounded?18:6)));
      movePlayerWithCollisions(vel.copy(motion).multiplyScalar(dt));

    }
  } else {

    batModel.visible = false;
    const dominant=xrControllers.find(c=>c.userData.hand===settings.dominant);
    if(dominant&&xrRig.parent!==dominant)dominant.add(xrBatModel,xrRig);
    const hasRightController=!!dominant&&!drivenVehicle;
    xrRig.visible=hasRightController&&!survival.gameOver&&equippedWeapon!=="bat";

    xrBatModel.visible = hasRightController && !survival.gameOver && equippedWeapon === "bat";

    if (!survival.gameOver){
      if(!drivenVehicle)updatePlayerVertical(dt);
      applyVRLocomotion(dt);
    }
    pitchObject.position.set(0,-PLAYER_Y+settings.heightOffset/100,0);
    updateXRWeaponInput();
  }

  if(!survival.gameOver)updateCivilians(dt);
  updateZombies(dt);
  updateWaveSpawner(dt);
  updateMysteryBox(dt);
  updateSurvivalHud();
  updateCollegeDoors(dt);
  updateWeather(dt);
  const avatarSpeed = Math.hypot(
    yawObject.position.x-avatarFrameStart.x,
    yawObject.position.z-avatarFrameStart.z
  )/Math.max(dt,0.001);
  updatePlayerAvatar(dt,avatarSpeed);
  updatePlayerCamera(dt);
  updateHands(dt);
  if(equippedWeapon==="pistol")readout(survival.ammo,reloadTimer>0);
  dust.frame(dt,zombies,vehicles,playerAvatarRoot.visible?yawObject.position:null);
  if(!drivenVehicle&&playerGrounded){
    footTravel+=avatarSpeed*dt;
    if(footTravel>1.85){stageAudio?.step(false,sheltered(yawObject.position));footTravel=0}
  }
  if(renderer.xr.isPresenting){
    xrHud(true,settings.vignette&&avatarSpeed>.35,
      'HP '+survival.health+'   WAVE '+survival.wave+'   '+survival.coins+' COINS   '+(drivenVehicle?'DRIVING':survival.weapon+(equippedWeapon==="bat"?"":" "+survival.ammo+"/"+survival.reserveAmmo)),
      survival.gameOver?'OUTBREAK OVER   /   A RESTART':interactionPrompt.textContent.replace("E  EXIT","A  EXIT").replace(/^E  /,'A  ').replaceAll('B  ','X  ').replace('F  AMMO 150','GRIP 150').replace('U  UPGRADE','R3 UP')||gameMessageTimer>0&&gameMessage||enemyStat.textContent);
  }
  if (audioCtx) applyAudio(dt);

  if(!renderer.xr.isPresenting&&!thirdPersonMode&&!drivenVehicle&&!survival.gameOver){
    const held=[batModel,gunRig,...hands,muzzleFlash].filter(o=>o.visible);
    // Draw the hands after the environment to prevent clipping through nearby walls.
    for(const mesh of held)mesh.visible=false;
    renderer.render(scene,camera);
    for(const mesh of held){
      mesh.visible=true;
      if(!mesh.userData.inHand){
        mesh.traverse(o=>{o.layers.set(2);o.castShadow=false});
        mesh.userData.inHand=true;
      }
    }
    const background=scene.background;
    scene.background=null;camera.layers.set(2);
    renderer.autoClear=false;renderer.clearDepth();
    renderer.shadowMap.autoUpdate=false;
    renderer.render(scene,camera);
    renderer.shadowMap.autoUpdate=true;renderer.autoClear=true;camera.layers.set(0);scene.background=background;
    return;
  }
  renderer.render(scene, camera);
}

renderer.setAnimationLoop(frame);

addEventListener("resize", () => {
  camera.aspect = innerWidth/innerHeight;
  camera.updateProjectionMatrix();
  menuCamera.aspect=camera.aspect;menuCamera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
