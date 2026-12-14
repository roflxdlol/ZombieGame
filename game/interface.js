export function setupInterface(){
  const by=id=>document.getElementById(id);
  const ids=['qualitySetting','exposureSetting','volumeSetting','reducedFlashSetting','sense','fov','bob','contrast','dominant','turn','pace','heightOffset','vignette'];
  const values={};
  let saved={};
  try{saved=JSON.parse(localStorage.getItem('outbreak-03'))||{}}catch{}
  for(const id of ids){
    const input=by(id),check=input.type==='checkbox';
    if(check&&typeof saved[id]==='boolean')input.checked=saved[id];
    else if(!check&&saved[id]!=null&&(!input.options||[...input.options].some(o=>o.value===saved[id])))input.value=saved[id];
    const sync=()=>{
      values[id]=check?input.checked:input.type==='range'?Number(input.value):input.value;
      document.body.classList.toggle('contrast',!!values.contrast);
    };
    sync();
    input.oninput=()=>{sync();try{localStorage.setItem('outbreak-03',JSON.stringify(values))}catch{}};
  }
  by('creditsBtn').onclick=()=>by('credits').hidden=false;
  by('backCredits').onclick=()=>by('credits').hidden=true;
  return values;
}
