// Return segment entry fraction. A clear line has fraction 1.
export function entry(a,b,c,r=0){
  let near=0,far=1;
  for(let i=0;i<3;i++){
    const s=i===0?a.x:i===1?a.z:a.y;
    const d=(i===0?b.x:i===1?b.z:b.y)-s;
    const lo=(i===0?c.minX:i===1?c.minZ:c.minY??-1)-r;
    const hi=(i===0?c.maxX:i===1?c.maxZ:c.maxY??30)+r;
    if(Math.abs(d)<1e-7){if(s<lo||s>hi)return 1;continue}
    let l=(lo-s)/d,h=(hi-s)/d;
    if(l>h)[l,h]=[h,l];
    near=Math.max(near,l);far=Math.min(far,h);
    if(near>far)return 1;
  }
  return near;
}
export function fraction(a,b,boxes,pad=0,ignore=null){
  let t=1;
  for(const c of boxes)if(c!==ignore)t=Math.min(t,entry(a,b,c,pad));
  return t;
}

// Shared, bounded breadth-first field. Rebuild only when the target moves
// to a new cell or the layout changes. Breakable defences remain attackable.
export function flowField(){
  const size=321,half=160,space=.8,n=size*size;
  const cells=new Int32Array(n),queue=new Int32Array(n);
  let x0=0,z0=0,version=-1;
  function refresh(target,boxes,rev){
    const x=Math.round(target.x/space),z=Math.round(target.z/space);
    if(x0===x&&z0===z&&version===rev)return;
    x0=x;z0=z;version=rev;
    cells.fill(-1);
    for(const b of boxes){
      if(b.barricade||b.door||b.maxY<.05||b.minY>1.8)continue;
      const l=Math.max(0,half-x+Math.ceil((b.minX-.42)/space));
      const r=Math.min(size-1,half-x+Math.floor((b.maxX+.42)/space));
      const f=Math.max(0,half-z+Math.ceil((b.minZ-.42)/space));
      const t=Math.min(size-1,half-z+Math.floor((b.maxZ+.42)/space));
      if(l<=r)for(let row=f;row<=t;row++)cells.fill(-2,row*size+l,row*size+r+1);
    }
    let head=0,tail=0;
    const centre=half*size+half,steps=[1,-1,size,-size];
    for(let radius=0;radius<=5&&!tail;radius++){
      for(let dz=-radius;dz<=radius;dz++)for(let dx=-radius;dx<=radius;dx++){
        const i=centre+dz*size+dx;
        if(cells[i]===-1){cells[i]=i;queue[tail++]=i}
      }
    }
    while(head<tail){
      const i=queue[head++];
      if(i<size||i>=n-size||i%size===0||i%size===size-1)continue;
      for(const step of steps){
        const j=i+step;
        if(cells[j]===-1){cells[j]=i;queue[tail++]=j}
      }
    }
  }
  function next(p,target,boxes,rev){
    refresh(target,boxes,rev);
    const x=half+Math.round(p.x/space)-x0,z=half+Math.round(p.z/space)-z0;
    if(x<=0||z<=0||x>=size-1||z>=size-1)return target;
    let i=z*size+x;
    if(cells[i]<0)i=[i+1,i-1,i+size,i-size].find(k=>cells[k]>=0);
    if(i==null||i===cells[i])return target;
    let j=cells[i],step=j-i;
    for(let k=0;k<4&&cells[j]-j===step;k++)j=cells[j];
    return {x:(j%size-half+x0)*space,z:(Math.floor(j/size)-half+z0)*space};
  }
  return next;
}
