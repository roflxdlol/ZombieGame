import * as T from 'three';

// This export is a posed set of ordinary meshes. Reconstruct two-weight
// envelopes in bind space and leave any artist-skinned replacement alone.
export function bindSurvivor(model) {
  const joints = ['DEF-spine','DEF-thighL','DEF-shinL','DEF-thighR','DEF-shinR',
    'DEF-upper_armL','DEF-forearmL','DEF-upper_armR','DEF-forearmR'].map(n=>model.getObjectByName(n));
  if(joints.some(j=>!j)) return null;
  model.updateWorldMatrix(true,true);
  const skeleton=new T.Skeleton(joints);
  const local=new T.Matrix4().copy(model.parent.matrixWorld).invert();
  const basis=model.parent.getWorldQuaternion(new T.Quaternion());
  const baseRotation=model.rotation.clone();
  const v=new T.Vector3(), meshes=[];
  model.traverse(n=>{if(n.isMesh&&!n.isSkinnedMesh)meshes.push(n)});
  for(const mesh of meshes){
    if(/^outline/.test(mesh.name)){mesh.visible=false;continue}
    if(!/^(boot|body|knee|skirt|glove|sleeve|uniform)/.test(mesh.name))continue;
    const geo=mesh.geometry, pos=geo.attributes.position;
    const indices=new Uint16Array(pos.count*4), weights=new Float32Array(pos.count*4);
    const transform=new T.Matrix4().multiplyMatrices(local,mesh.matrixWorld);
    const arm=/^glove|^sleeve/.test(mesh.name);
    for(let i=0;i<pos.count;i++){
      const {x,y,z}=v.fromBufferAttribute(pos,i).applyMatrix4(transform);
      const left=x>.025;
      let a=0,b=0,w=0;
      if(arm || (y>.78&&y<1.29&&Math.abs(x-.025)>.135&&z>-.08&&mesh.name!=='skirt')){
        const elbow=left?1.03:1.12;
        a=left?5:7;
        b=a+1;
        w=left?T.MathUtils.smoothstep(elbow-y,-.06,.06):
          T.MathUtils.smoothstep(z+.44*(y-elbow),-.018,.094);
        if(mesh.name==='glove')w=1;
        if(y>1.16&&mesh.name!=='glove'&&w<.48){
          b=a;a=0;w=T.MathUtils.smoothstep(Math.abs(x-.025),.09,.19);
        }
      }else if(y<.87&&!arm){
        b=left?1:3;
        w=T.MathUtils.smoothstep(.87-y,0,.17);
        if(mesh.name==='skirt')w*=.55;
        if(y<.58){a=b++;w=T.MathUtils.smoothstep(.58-y,0,.19)}
      }
      indices[4*i]=a;indices[4*i+1]=b;
      weights[4*i]=1-w;weights[4*i+1]=w;
    }
    geo.setAttribute('skinIndex',new T.Uint16BufferAttribute(indices,4));
    geo.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));
    const skin=new T.SkinnedMesh(geo,mesh.material);
    skin.name=mesh.name;
    skin.position.copy(mesh.position);skin.quaternion.copy(mesh.quaternion);skin.scale.copy(mesh.scale);
    skin.castShadow=skin.receiveShadow=true;skin.frustumCulled=false;
    mesh.parent.add(skin);skin.bind(skeleton,mesh.matrixWorld);mesh.removeFromParent();
  }
  const axes=joints.map(j=>{
    const q=j.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(basis);
    return [new T.Vector3(1,0,0).applyQuaternion(q),new T.Vector3(0,0,1).applyQuaternion(q)];
  });
  const rest=joints.map(j=>j.quaternion.clone()), q=new T.Quaternion();
  let phase=0,time=0,forward=0,side=0,air=0,crouch=0,hold=0;
  return (dt,s)=>{
    const blend=1-Math.exp(-13*dt);
    const ease=(a,b)=>a+(b-a)*blend;
    time+=dt;
    forward=ease(forward,T.MathUtils.clamp(s.fwd/5,-1,1));
    side=ease(side,T.MathUtils.clamp(s.side/5,-1,1));
    air=ease(air,s.grounded?0:1);
    crouch=ease(crouch,s.crouch?1:0);
    hold=ease(hold,s.aim?1:0);
    phase+=dt*Math.min(17,s.speed*2.75);
    const step=Math.sin(phase)*(1-air), stride=step*forward*(s.speed>5?.76:.57);
    const lift=Math.min(1,Math.hypot(side,forward))*(1-air);
    const pose=(i,x,z=0)=>{
      joints[i].quaternion.copy(rest[i])
        .premultiply(q.setFromAxisAngle(axes[i][0],x))
        .premultiply(q.setFromAxisAngle(axes[i][1],z));
    };
    for(const sign of [1,-1]){
      const i=sign===1?1:3;
      const knee=Math.max(0,-sign*Math.cos(phase))*.58*lift;
      pose(i,-sign*stride-.55*crouch-knee*.42-air*(sign===1?.51:.14),-sign*step*side*.38);
      pose(i+1,knee+1.07*crouch+.62*air);
    }
    pose(5,.37*stride-.7*hold-.34*s.use,.08);
    pose(6,-.12-.35*hold-.55*s.reload);
    pose(7,-.18*stride-.36*hold-.48*s.swing+.24*s.reload+.12*s.hurt,.13*s.swing);
    pose(8,.02*Math.sin(time*2)+.39*hold+.59*s.swing-.42*s.reload-s.kick);
    model.rotation.x=baseRotation.x+.018*Math.sin(time*2)+.14*crouch-.13*s.hurt+.06*lift;
    model.rotation.z=baseRotation.z+.045*side+.11*s.swing;
    return .13*crouch+.05*s.land;
  };
}

// Animation stacks in the supplied FBX occupy consecutive absolute intervals.
export function localClip(clip){
  const start=Math.min(...clip.tracks.map(t=>t.times[0]));
  if(start>0&&Number.isFinite(start))for(const t of clip.tracks)t.shift(-start);
  return clip.resetDuration();
}
