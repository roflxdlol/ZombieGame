import * as T from 'three';

// Short-lived surface flecks and contact shadows share fixed-size buffers.
export function effects(scene){
  const count=56,position=new T.BufferAttribute(new Float32Array(count*3),3);
  const tint=new T.BufferAttribute(new Float32Array(count*3),3);
  const g=new T.BufferGeometry();
  g.setAttribute('position',position);g.setAttribute('color',tint);
  const motes=new T.Points(g,new T.PointsMaterial({size:.032,vertexColors:true,depthWrite:false,transparent:true,blending:T.AdditiveBlending}));
  scene.add(motes);motes.frustumCulled=false;
  const speed=Array.from({length:count},()=>new T.Vector3()),age=new Float32Array(count);
  let cursor=0;
  function scatter(p,n){
    for(let j=0;j<8;j++){
      const i=cursor++%count;
      position.setXYZ(i,p.x,p.y,p.z);age[i]=.17+Math.random()*.18;
      speed[i].set(Math.random()-.5,.23+Math.random(),Math.random()-.5).multiplyScalar(2.3).addScaledVector(n,-1.2);
    }
  }
  const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
  const c=canvas.getContext('2d'),fade=c.createRadialGradient(32,32,0,32,32,32);
  fade.addColorStop(0,'#000c');fade.addColorStop(.5,'#0005');fade.addColorStop(1,'#0000');
  c.fillStyle=fade;c.fillRect(0,0,64,64);
  const shadows=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({map:new T.CanvasTexture(canvas),transparent:true,depthWrite:false}),64);
  shadows.frustumCulled=false;scene.add(shadows);
  const o=new T.Object3D();o.rotation.x=-Math.PI/2;
  function shadow(p,w,d,y=.078,angle=0){
    if(shadows.count>=64)return;
    o.position.set(p.x,y,p.z);o.scale.set(w,d,1);o.rotation.z=angle;
    o.updateMatrix();shadows.setMatrixAt(shadows.count++,o.matrix);
  }
  function frame(dt,actors,cars,avatar){
    shadows.count=0;
    if(avatar&&avatar.y<2.3)shadow(avatar,1.32,.97);
    for(const actor of actors)if(actor.state!=='dead')shadow(actor.group.position,1.32,1.02);
    for(const car of cars)shadow(car.group.position,3.85,6,.092,car.group.rotation.y);
    shadows.instanceMatrix.needsUpdate=true;
    let active=false;
    for(let i=0;i<count;i++){
      if(age[i]<=0)continue;
      const a=age[i]=Math.max(0,age[i]-dt),v=speed[i];
      active=true;v.y-=dt*8;
      position.setXYZ(i,position.getX(i)+dt*v.x,position.getY(i)+dt*v.y,position.getZ(i)+dt*v.z);
      tint.setXYZ(i,a*4,a*2.25,a*.88);
    }
    motes.visible=active;
    if(active){position.needsUpdate=true;tint.needsUpdate=true}
  }
  return {scatter,frame,clear(){age.fill(0);tint.array.fill(0);tint.needsUpdate=true;motes.visible=false}};
}
