import * as T from 'three';

export function xrDisplay(camera){
  const canvas=document.createElement('canvas');
  canvas.width=1024;canvas.height=128;
  const ctx=canvas.getContext('2d'),texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  const panel=new T.Mesh(new T.PlaneGeometry(1.08,.135),new T.MeshBasicMaterial({map:texture,transparent:true,depthTest:false,depthWrite:false,toneMapped:false}));
  panel.position.set(0,-.43,-1.05);panel.renderOrder=1001;
  const shade=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms:{amount:{value:0}},transparent:true,depthWrite:false,depthTest:false,
    vertexShader:'varying vec2 p;void main(){p=position.xy;gl_Position=vec4(p,0.,1.);}',
    fragmentShader:'uniform float amount; varying vec2 p;void main(){gl_FragColor=vec4(0.,0.,0.,smoothstep(.5,1.1,length(p))*amount);}'
  }));
  shade.frustumCulled=false;shade.renderOrder=1000;
  camera.add(panel,shade);
  panel.visible=shade.visible=false;
  let last='';
  return (active,moving,line='',detail='')=>{
    panel.visible=shade.visible=active;
    if(!active)return;
    const u=shade.material.uniforms.amount;u.value+=((moving?.78:0)-u.value)*.12;
    if(last===line+detail)return;
    last=line+detail;
    ctx.clearRect(0,0,1024,128);ctx.fillStyle='#081116d9';ctx.fillRect(0,0,1024,128);
    ctx.font='bold 32px monospace';ctx.fillStyle='#effffc';ctx.textAlign='center';ctx.fillText(line,512,49,990);
    ctx.fillStyle='#ffba88';ctx.fillText(detail,512,98,990);texture.needsUpdate=true;
  };
}
