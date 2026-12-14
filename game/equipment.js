import * as T from 'three';
import {unzlibSync,strFromU8} from '../vendor/libs/fflate.module.js';
import {compressed} from './geometry.js';

// Single shared geometry per prop, independent mounts in each view.
const specs={
  pistol:  [.73,.13,0x495965],
  shotgun: [.74,.20,0xa95138],
  rifle:   [.59,.09,0x509992],
  launcher:[.74,.16,0xe7aa4d]
};
const shapes=new Map();
function build(){
  const data=JSON.parse(strFromU8(unzlibSync(Uint8Array.from(atob(compressed),s=>s.charCodeAt(0)))));
  for(const [id,array] of Object.entries(data)){
    const [size,offset,accent]=specs[id];
    const palette=[0,0x283136,0x52606a,0xc4c9bf,accent].map(v=>new T.Color(v));
    const geo=new T.BufferGeometry(),p=[],n=[],c=[],uv=[];
    for(let i=0;i<array.length;i+=8){
      const [x,y,z,nx,ny,nz,index,light]=array.slice(i,i+8);
      p.push(x*.00001*size,y*.00001*size,(z*.00001-offset)*size);
      n.push(nx*.001,ny*.001,nz*.001);
      const tint=palette[index].clone().multiplyScalar(.63+.0055*light);
      if(id==='pistol'&&index===4){
        if(z<-11400&&z>-15000||z>15800&&z<16400)tint.setHex(0xba6335);
        if(y<-3200)tint.setHex(0x252f36);
      }
      const axis=Math.max(Math.abs(nx),Math.abs(ny),Math.abs(nz));
      uv.push((axis===Math.abs(nx)?z:x)*.000055,(axis===Math.abs(ny)?z:y)*.000055);
      c.push(tint.r,tint.g,tint.b);
    }
    for(const [key,values] of Object.entries({position:p,normal:n,color:c}))
      geo.setAttribute(key,new T.Float32BufferAttribute(values,3));
    geo.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
    geo.computeBoundingBox();
    const surface=new T.MeshStandardMaterial({vertexColors:true,metalness:.39,roughness:.51,map:finish,bumpMap:finish,bumpScale:.00026});
    const prop=new T.Mesh(geo,surface);
    const trim=new T.LineSegments(new T.EdgesGeometry(geo,36),new T.LineBasicMaterial({color:0xb1c5ce,transparent:true,opacity:.16,depthWrite:false}));
    prop.add(trim);shapes.set(id,prop);
  }
}
export function rack(){
  if(!shapes.size)build();
  const root=new T.Group();
  root.visible=false;
  for(const [id,source] of shapes){
    const part=source.clone();
    part.name=id;part.visible=false;root.add(part);
  }
  return root;
}
export function display(root,id){
  if(root.userData.active===id)return;
  for(const o of root.children)o.visible=o.name===id;
  root.userData.active=id;
}

// Rounded glove panels, separate curled fingers, cuff and stitched wrist.
export function glove(){
  const root=new T.Group();
  const leather=new T.MeshStandardMaterial({color:0x272f34,roughness:.72});
  const rubber=new T.MeshStandardMaterial({color:0x131a20,roughness:.49});
  const textile=new T.MeshStandardMaterial({color:0x474c48,roughness:.91});
  const cord=new T.MeshStandardMaterial({color:0xc5804e,roughness:.68});
  function pad(mat,x,y,z,w,h,d,angle=0){
    const part=new T.Mesh(new T.SphereGeometry(1,12,8),mat);
    part.scale.set(w,h,d);part.position.set(x,y,z);part.rotation.x=angle;root.add(part);
  }
  pad(leather,.035,0,.017,.045,.073,.064);
  pad(textile,.044,-.006,.045,.037,.059,.046);
  for(let i=0;i<4;i++){
    const y=.048-i*.031;
    pad(leather,.012,y,-.033,.06-.003*i,.018,.022);
    pad(rubber,-.032,y,-.014,.019,.016,.036);
    pad(rubber,.056,y,.006,.018,.015,.028);
  }
  pad(leather,-.018,.025,.047,.024,.054,.027,.77);
  pad(rubber,-.035,.051,.012,.02,.019,.033,.5);
  const cuff=new T.Mesh(new T.CylinderGeometry(.061,.072,.10,16),textile);
  cuff.position.set(.04,-.057,.08);cuff.rotation.x=-.88;root.add(cuff);
  for(let i=0;i<2;i++){
    const band=new T.Mesh(new T.CylinderGeometry(.072,.072,i?.007:.031,16),i?cord:rubber);
    band.position.set(.04,-.066-i*.012,.093+i*.016);band.rotation.x=-.88;root.add(band);
  }
  return root;
}

export function arm(){
  const mesh=new T.Mesh(new T.CylinderGeometry(.062,.108,1,16,4),
    new T.MeshStandardMaterial({color:0x313e42,roughness:.87}));
  const axis=new T.Vector3(0,1,0),delta=new T.Vector3(),elbow=new T.Vector3();
  return {mesh,pose(wrist,side=1){
    elbow.set(side*.43,-.68,-.06);
    delta.subVectors(wrist,elbow);
    mesh.scale.y=delta.length()+.04;
    mesh.position.lerpVectors(wrist,elbow,.5);
    mesh.quaternion.setFromUnitVectors(axis,delta.normalize());
  }};
}

// Nonuniform Hermite interpolation keeps the wrist moving through contact.
const poses=[
  [0, .395,-.431,-.71, -.29,-.08,.26],
  [.21,.525,-.335,-.58,.12,-.29,-.48],
  [.33,.492,-.29,-.68,-.25,-.24,-.55],
  [.52,.415,-.29,-.62,-1.13,.16,.43],
  [.68,-.08,-.31,-.63,-.92,.43,1.29],
  [.79,-.249,-.413,-.62,-.66,.13,1.01],
  [.92,.265,-.486,-.68,-.38,-.04,.39],
  [1,.395,-.431,-.71,-.29,-.08,.26]
];
export function swingPose(t,out){
  let i=0;
  while(i<poses.length-2&&t>poses[i+1][0])i++;
  const a=poses[i],b=poses[i+1],prev=poses[i-1],next=poses[i+2];
  const span=b[0]-a[0],u=T.MathUtils.clamp((t-a[0])/span,0,1),v=1-u;
  for(let k=1;k<7;k++){
    const m=prev?(b[k]-prev[k])*span/(b[0]-prev[0]):0;
    const n=next?(next[k]-a[k])*span/(next[0]-a[0]):0;
    out[k-1]=a[k]*v*v*(1+2*u)+b[k]*u*u*(1+2*v)+m*u*v*v-n*u*u*v;
  }
  return out;
}

// Analytic damped return. Advance after the first rendered pose so even a
// long frame retains a visible flash and a readable initial kick.
export class Impulse {
  age=1;
  strength=0;
  sign=1;
  kick(id){
    this.sign*=-1;
    this.strength={pistol:1,rifle:.66,shotgun:1.38,launcher:1.52}[id];
    this.age=0;
  }
  get amount(){
    const s=this.age;
    return this.strength*(.84*Math.cos(17*s)+1.48*Math.sin(17*s))*Math.exp(-12*s);
  }
  clear(){this.age=1;this.strength=0}
}

// Shared painted finish. Box projection keeps the grain's scale consistent
// across the different silhouettes without depending on the original atlas.
function wornPaint(){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=512;
  const c=canvas.getContext('2d');
  c.fillStyle='#dfdfdf';c.fillRect(0,0,512,512);
  let seed=507;
  function random(){seed=seed*16807%2147483647;return seed/2147483647}
  for(let i=0;i<24000;i++){
    c.fillStyle=random()<.5?'#232b3330':'#fff8';
    c.fillRect(512*random(),512*random(),random()*2,1+random()*1.3);
  }
  for(let i=0;i<240;i++){
    const x=random()*512,y=random()*512;
    c.strokeStyle=random()<.5?'#262d3255':'#ffffff88';c.lineWidth=.7;
    c.beginPath();c.moveTo(x,y);c.lineTo(x+random()*36,y+random()*12-6);c.stroke();
  }
  const t=new T.CanvasTexture(canvas);
  t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4;
  return t;
}
const finish=wornPaint();

export function makeReadout(root){
  const canvas=document.createElement('canvas');
  canvas.width=256;canvas.height=136;
  const c=canvas.getContext('2d'),map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  const label=new T.Mesh(new T.PlaneGeometry(.059,.031),
    new T.MeshBasicMaterial({map,toneMapped:false}));
  const part=root.getObjectByName('pistol');
  part.updateMatrixWorld(true);
  const ray=new T.Raycaster(new T.Vector3(0,.059,1),new T.Vector3(0,0,-1));
  const contact=ray.intersectObject(part,false)[0];
  label.position.set(0,.059,(contact?.point.z??.077)+.001);
  part.add(label);
  let last;
  return (rounds,reloading)=>{
    const text=reloading?'--':String(rounds).padStart(2,'0');
    if(text===last)return;
    last=text;
    c.fillStyle='#151d24';c.fillRect(0,0,256,136);
    c.fillStyle=rounds<=3?'#ff6d48':'#88fbe3';
    c.font='bold 100px Consolas, monospace';c.textAlign='center';c.fillText(text,128,94);
    for(let i=0;i<12;i++)c.fillStyle=i<rounds?'#8deae1':'#364751',c.fillRect(12+19.5*i,109,15,11);
    map.needsUpdate=true;
  };
}
