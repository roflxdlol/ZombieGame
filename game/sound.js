// Synthesised local sources, all routed through the same master bus.
export function soundscape(ctx,master,filter,bed){
  const engine=ctx.createOscillator(),level=ctx.createGain();
  engine.type='triangle';level.gain.value=0;
  engine.connect(level).connect(master);engine.start();
  let active=0;
  function cue(p,hz,time){
    if(active>=10)return;
    active++;
    const tone=ctx.createOscillator(),gain=ctx.createGain(),now=ctx.currentTime;
    tone.type='triangle';tone.frequency.value=hz;
    tone.frequency.exponentialRampToValueAtTime(hz*.41,now+time);
    gain.gain.value=.001;gain.gain.exponentialRampToValueAtTime(.12,now+.024);
    gain.gain.exponentialRampToValueAtTime(.001,now+time);
    tone.connect(gain);
    if(p){
      const loc=ctx.createPanner();
      loc.refDistance=3;loc.maxDistance=45;
      loc.positionX.value=p.x;loc.positionY.value=1;loc.positionZ.value=p.z;
      gain.connect(loc).connect(master);
    }else gain.connect(master);
    tone.onended=()=>active--;tone.start();tone.stop(now+time);
  }
const noise=ctx.createBuffer(1,ctx.sampleRate*1.2,ctx.sampleRate);
  const samples=noise.getChannelData(0);
  for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
  function burst(hz,end,time,level,delay=0,kind='lowpass'){
    const src=ctx.createBufferSource(),tone=ctx.createBiquadFilter(),gain=ctx.createGain();
    const start=ctx.currentTime+delay;
    src.buffer=noise;tone.type=kind;tone.Q.value=.82;
    tone.frequency.setValueAtTime(hz,start);
    tone.frequency.exponentialRampToValueAtTime(end,start+time);
    gain.gain.setValueAtTime(.0001,start);
    gain.gain.exponentialRampToValueAtTime(level,start+.006);
    gain.gain.exponentialRampToValueAtTime(.0001,start+time);
    src.connect(tone).connect(gain).connect(master);
    src.start(start,Math.random()*.18);src.stop(start+time);
  }
  function effect(id){
    if(id==='swing'){burst(520,2600,.17,.17,0,'bandpass');return}
    if(id==='contact'){burst(1800,140,.17,.51);cue(null,105,.15);return}
    if(id==='switch'||id==='reload'){
      burst(3900,970,.075,.1,0,'bandpass');
      burst(1600,520,.12,.18,.064);return;
    }
    const heavy=id==='shotgun'||id==='launcher';
    burst(9600,840,.108,.31);
    burst(1200,78,heavy?.55:.31,.74);
    burst(680,135,.48,.14,.092);
    cue(null,heavy?93:160,.14);
  }

  return {effect,cue,step:(heavy,inside)=>cue(null,heavy?83:inside?184:125,heavy?.2:.09),
    update(inside,storm,car){
      const t=ctx.currentTime;
      filter?.frequency.setTargetAtTime(inside?350:1350+storm*850,t,.24);
      bed?.gain.setTargetAtTime(inside?.18:.44+storm*.27,t,.26);
      level.gain.setTargetAtTime(car?.065:0,t,.08);
      engine.frequency.setTargetAtTime(39+Math.abs(car?.speed||0)*3.6,t,.08);
    }
  };
}
