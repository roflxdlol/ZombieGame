import * as T from 'three';

export function batchWindows(scene,geometries){
  for(const geo of geometries){
    const list=scene.children.filter(o=>o.geometry===geo);
    if(!list.length)continue;
    const batch=new T.InstancedMesh(geo,list[0].material,list.length);
    list.forEach((mesh,i)=>{mesh.updateMatrix();batch.setMatrixAt(i,mesh.matrix);scene.remove(mesh)});
    batch.receiveShadow=true;scene.add(batch);
  }
}

export function dressCampus(scene,texture,register){
  const steel=new T.MeshStandardMaterial({color:0x394852,metalness:.64,roughness:.42});
  const amber=new T.MeshStandardMaterial({color:0xfda25b,emissive:0xff7330,emissiveIntensity:3});
  const warn=new T.MeshStandardMaterial({color:0xb44424,roughness:.74});
  const trim=new T.MeshStandardMaterial({color:0xa6b4af,roughness:.7});
  const batches=new Map();
  function box(mat,x,y,z,w,h,d,angle=0){
    const m=new T.Matrix4().makeRotationY(angle).scale(new T.Vector3(w,h,d)).setPosition(x,y,z);
    if(!batches.has(mat))batches.set(mat,[]);
    batches.get(mat).push(m);
  }
  const canvas=document.createElement('canvas');
  canvas.width=1024;canvas.height=128;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#132329';ctx.fillRect(0,0,1024,128);
  ctx.fillStyle='#d25a30';ctx.fillRect(0,0,182,128);
  ctx.fillStyle='#fff1d3';ctx.font='bold 84px Arial';ctx.fillText('A1',34,94);
  ctx.font='bold 54px Arial';ctx.fillText('RECEPTION   /   REFUGE',226,84);
  const sign=new T.CanvasTexture(canvas);sign.colorSpace=T.SRGBColorSpace;
  const plate=new T.Mesh(new T.PlaneGeometry(5.4,.69),new T.MeshStandardMaterial({map:sign,emissiveMap:sign,emissive:0xffffff,emissiveIntensity:.52}));
  plate.position.set(0,4.31,-4.48);plate.rotation.y=Math.PI;scene.add(plate);
  box(steel,0,7.9,-3,3.4,8.2,.39);
  box(steel,0,3.77,-3.34,3.8,.16,.25);
  box(amber,0,3.78,-4.03,2.3,.052,.1);
  for(const side of [-1,1]){
    const x=side*1.86;
    box(steel,x,1.94,-3.31,.28,3.88,.3);
    box(warn,x,1.38,-3.48,.28,1.12,.04);
    for(let i=0;i<3;i++)box(trim,x,1.03+i*.33,-3.51,.28,.09,.025);
    box(amber,x,3.04,-3.49,.079,.57,.04);
    box(steel,side*18.5,.26,-3.27,33,.52,.12);
    box(warn,side*18.5,.58,-3.28,33,.08,.1);
    for(const offset of [4,16,30]){
      const x=side*offset;
      box(steel,x,6,-3.36,.15,12,.15);
      for(let h=1;h<12;h+=2)box(trim,x,h,-3.37,.21,.065,.21);
      box(steel,x,12.46,6,4.2,.9,3);
      for(let j=0;j<6;j++)box(trim,x,12.2+j*.105,4.47,3.9,.046,.08);
    }
    for(let z=0;z<26;z+=4){
      box(steel,side*1.92,3.8,z,.08,.08,4);
      box(amber,side*2.09,.52,z,.025,.095,.46);
    }
    for(let i=0;i<60;i++){
      const z=i%2?Math.random()*24:-5-Math.random()*9;
      box(trim,side*(.75+Math.random()*(z>0?1:10)),z>0?.071:.025,z,.21,.004,.28,Math.random()*6);
    }
  }
  for(let i=0;i<7;i++)box(trim,0,.024,-5.2-i*.62,.09,.007,.32);
  const moss=new T.MeshStandardMaterial({color:0x344238,roughness:.86});
  const slate=new T.MeshStandardMaterial({color:0x293440,metalness:.23,roughness:.48});
  // Shelter, benches and ambulance staging area around the supply point.
  const solid=(x,z,w,d,h)=>register({minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2,minY:0,maxY:h});
  box(steel,0,3.15,-28.8,7.6,.22,3.4);
  box(warn,0,3.19,-27.07,7.62,.29,.08);
  box(amber,0,3,-28,2,.07,.09);
  box(slate,0,1.5,-30.2,7.4,3,.17);
  solid(0,-30.2,7.4,.17,3.3);
  const lamp2=new T.PointLight(0xffac5c,24,8,2);lamp2.position.set(0,2.7,-27.6);scene.add(lamp2);
  for(const side of [-1,1]){
    box(steel,side*4.8,2,-47.24,.17,4,.18);
    solid(side*4.8,-47.24,.17,.18,4);
    box(steel,side*3.5,1.6,-27.47,.15,3.2,.15);
    solid(side*3.5,-27.47,.15,.15,3.2);
    box(trim,side*2,1.84,-30.09,.83,.24,.08);
    box(trim,side*2,1.84,-30.09,.24,.83,.08);
    for(const x of [8,15,22]){
      box(steel,x*side,.48,-23,4.7,.96,1.4);
      box(moss,x*side,.99,-23,4.56,.13,1.26);
      solid(x*side,-23,4.7,1.4,1.06);
      for(let k=-2;k<=2;k++)box(trim,x*side+k,.5,-22.28,.09,.73,.035);
      box(slate,x*side,.5,-21.78,3.7,.14,.62);
      for(const dx of [-1.6,1.6])box(steel,x*side+dx,.25,-21.78,.12,.5,.48);
      solid(x*side,-21.78,3.7,.62,.57);
    }
    for(let z=0;z<3;z++){
      const x=side*(17+z*19),h=6+z*3;
      box(slate,x,h/2,-66,17,h,14);
      solid(x,-66,17,14,h);
      box(steel,x,h,-66,17.6,.4,14.6);
      for(let i=0;i<7;i++)for(let j=0;j<2+z;j++)
        box((i+2*j+z)%9===0?amber:steel,x-6.6+i*2.2,1.8+2.9*j,-58.95,1.4,1.32,.08);
    }
  }
// Generate one evergreen profile, then vary its orientation, height and tint.
  const wood=new T.MeshStandardMaterial({color:0x483e37,roughness:.95});
  const vertices=[],colors=[];
  let pineSeed=405;
  const rand=()=>((pineSeed=pineSeed*48271%2147483647)/2147483647);
  function tri(a,b,c,light){
    for(const v of [a,b,c]){
      vertices.push(...v);
      const k=light*(v===a?.52:1);
      colors.push(k*.58,k,k*.83);
    }
  }
  for(let j=0;j<15;j++){
    const y=.22+.05*j;
    const width=.232*(1-j/17);
    for(let i=0;i<10;i++){
      const a=i*.62832+j*2.4,reach=width*(.6+.58*rand());
      const point=(r,d,h)=>[Math.sin(a+d)*reach*r,y+h,Math.cos(a+d)*reach*r];
      const center=point(.03,0,.067),tip=point(1,0,-.027-rand()*.064);
      const brightness=.37+.34*rand()+j*.019;
      for(const sign of [-1,1]){
        const edge=point(.57,sign*.56,-.022);
        tri(center,edge,tip,brightness);
        tri(center,point(.35,0,.046),edge,brightness*.87);
        tri(point(.43,0,.026),point(.84,sign*.35,-.09),tip,brightness*.8);
      }
    }
  }
  const pine=new T.BufferGeometry();
  pine.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  pine.setAttribute('color',new T.Float32BufferAttribute(colors,3));pine.computeVertexNormals();
  const canopy=new T.MeshStandardMaterial({vertexColors:true,color:0x556965,side:T.DoubleSide,roughness:.96});
  const trees=new T.InstancedMesh(pine,canopy,74),tree=new T.Object3D();
  for(let i=0;i<trees.count;i++){
    const x=(i%2?-1:1)*(8+rand()*47),z=-34-rand()*21,h=4+rand()*7;
    box(wood,x,h*.31,z,.24,h*.62,.24);
    solid(x,z,.24,.24,h*.62);
    tree.position.set(x,0,z);tree.rotation.set(0,i*.71,.07*Math.sin(i));
    const w=h*(.81+.4*rand());tree.scale.set(w,h,w);tree.updateMatrix();
    trees.setMatrixAt(i,tree.matrix);
    trees.setColorAt(i,new T.Color().setScalar(.58+rand()*.73));
  }
  scene.add(trees);
  // Weathered shelter fascia and evacuation markings.
  const board=document.createElement('canvas');board.width=1024;board.height=96;
  const paint=board.getContext('2d');
  paint.fillStyle='#1b2c31';paint.fillRect(0,0,1024,96);
  paint.fillStyle='#d98849';
  for(let end of [0,827])for(let i=0;i<6;i++){
    const x=end+i*32;paint.beginPath();paint.moveTo(x,94);paint.lineTo(x+35,2);paint.lineTo(x+51,2);paint.lineTo(x+16,94);paint.fill();
  }
  paint.fillStyle='#ffdfab';paint.font='bold 60px Arial';paint.textAlign='center';paint.fillText('SUPPLY   /   DEPOT',512,70);
  const boardMap=new T.CanvasTexture(board);boardMap.colorSpace=T.SRGBColorSpace;
  const header=new T.Mesh(new T.PlaneGeometry(7.6,.64),new T.MeshBasicMaterial({map:boardMap}));
  header.position.set(0,3.21,-27.01);scene.add(header);
  for(let s of [-1,1]){
    for(let j=0;j<5;j++)box(j%2?trim:warn,3.5*s,.37+j*.245,-27.38,.16,.245,.05);
    for(let j=0;j<5;j++)box(steel,s*2.55,2.65,-30+j*.56,.05,.06,1.06);
    box(amber,s*3.44,2.6,-27.345,.065,.31,.025);
  }

  for(const [mat,matrices] of batches){
    const batch=new T.InstancedMesh(new T.BoxGeometry(),mat,matrices.length);
    matrices.forEach((m,i)=>batch.setMatrixAt(i,m));batch.receiveShadow=true;scene.add(batch);
  }
  const lamp=new T.PointLight(0xffa05c,38,11,2);
  lamp.position.set(0,3.43,-4.7);scene.add(lamp);
  const env=document.createElement('canvas');env.width=256;env.height=128;
  const g=env.getContext('2d'),grad=g.createLinearGradient(0,0,0,128);
  for(const [p,c] of [[0,'#466389'],[.45,'#869daf'],[.54,'#313d48'],[1,'#172129']])grad.addColorStop(p,c);
  g.fillStyle=grad;g.fillRect(0,0,256,128);g.fillStyle='#ffca8b';g.fillRect(80,50,18,8);
  const sky=new T.CanvasTexture(env);sky.mapping=T.EquirectangularReflectionMapping;sky.colorSpace=T.SRGBColorSpace;
  const wind={value:0};
  const grassReady=(async()=>{
    const base='assets/extras/xeric_grass_xjfgdhaqx_high/Xeric_Grass_xjfgdhaqx_High_4K_Billboard_';
    const [map,alphaMap,normalMap]=await Promise.all(['BaseColor','Opacity','Normal'].map(k=>texture(base+k+'.jpg',k==='BaseColor')));
    if(!map||!alphaMap)return;
    for(const t of [map,alphaMap,normalMap])if(t){t.offset.set(.006,.002);t.repeat.set(.49,.414)}
    const mat=new T.MeshStandardMaterial({map,alphaMap,normalMap,alphaTest:.17,side:T.DoubleSide,roughness:.9});
    mat.onBeforeCompile=shader=>{
      shader.uniforms.wind=wind;
      shader.vertexShader='uniform float wind;\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n transformed.x+=uv.y*uv.y*.09*sin(wind+instanceMatrix[3].x);');
    };
    const grass=new T.InstancedMesh(new T.PlaneGeometry(1,1,1,3).translate(0,.5,0),mat,1280);
    const o=new T.Object3D();
    for(let i=0;i<640;i++){
      const size=.46+Math.random()*.91;
      o.position.set((Math.random()-.5)*88,-.03,-17.2-Math.random()**2*18);
      if(Math.abs(o.position.x)<5)o.position.x+=Math.sign(o.position.x||1)*5;
      if(o.position.z>-24&&o.position.z<-21)o.position.z-=3;
      o.scale.set(size,size*.77,size);
      for(let j=0;j<2;j++){
        o.rotation.y=i+j*Math.PI/2;o.updateMatrix();grass.setMatrixAt(2*i+j,o.matrix);
      }
    }
    grass.receiveShadow=true;scene.add(grass);
  })();
  const rings=new T.InstancedMesh(new T.RingGeometry(.92,1,16),new T.MeshBasicMaterial({color:0xabbcc5,transparent:true,opacity:.26,depthWrite:false,side:T.DoubleSide}),96);
  const ripple=new T.Object3D();ripple.rotation.x=-Math.PI/2;
  rings.frustumCulled=false;scene.add(rings);
  return {grassReady,sky,update(t,inside,light,cheap){
    wind.value=t*2.3;lamp.intensity=light?36+2*Math.sin(t*6):36;
    rings.visible=!inside&&!cheap;
    if(rings.visible)for(let i=0;i<96;i++){
      const f=(t*1.55+i*.623)%1;
      ripple.position.set(9*Math.sin(i*177),.035,-10+6*Math.cos(i*53));
      ripple.scale.setScalar(.015+.123*f);ripple.updateMatrix();rings.setMatrixAt(i,ripple.matrix);
    }
    rings.instanceMatrix.needsUpdate=rings.visible;
  }};
}
