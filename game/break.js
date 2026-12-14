// Pause, settings and confirmation are separate states. Escape can be
// consumed by the browser when it releases pointer lock.
export function createMenu({game,renderer,pause,restart}){
  const el=id=>document.getElementById(id);
  const menu=el('runMenu'), options=el('pausePanel'), dialog=el('restartDialog');
  let action='', openedAt=-Infinity;
  function hide(){
    menu.hidden=options.hidden=true;
    document.body.classList.remove('onBreak');
  }
  function show(){
    if(!game.started||renderer.xr.isPresenting)return;
    pause(true);
    openedAt=performance.now();
    document.body.classList.add('onBreak');
    options.hidden=true;menu.hidden=false;
    el('resumeRun').hidden=game.gameOver;
    el('breakTitle').textContent=game.gameOver?'RUN ENDED':'PAUSED';
    el('breakWave').textContent='WAVE '+String(game.wave).padStart(2,'0');
    el('breakCash').textContent=game.coins.toLocaleString()+' COINS';
    el('breakItem').textContent=game.weapon.toUpperCase();
    el('breakStatus').textContent=game.gameOver?'SIGNAL LOST':'SIGNAL ON HOLD';
    el('breakHint').textContent=game.gameOver?'Choose restart to try again.':'ESC   /   Return to the game';
    el(game.gameOver?'newRun':'resumeRun').focus({preventScroll:true});
  }
  function resume(){
    if(game.gameOver)return;
    hide();pause(false);
  }
  function settings(){
    menu.hidden=true;
    options.hidden=false;
    el('pauseHeading').textContent='SETTINGS';
    el('resumeBtn').textContent=game.started?'BACK TO PAUSE':'BACK TO MENU';
    options.firstElementChild.scrollTop=0;
    el('qualitySetting').focus({preventScroll:true});
  }
  function back(){
    options.hidden=true;
    if(game.started)show();
    else el('settingsBtn').focus();
  }
  function confirm(kind){
    action=kind;
    const quit=kind==='quit';
    dialog.querySelector('h2').textContent=quit?'QUIT TO TITLE?':'RESTART RUN?';
    dialog.querySelector('p').textContent=quit?'End this run and return to the title screen? Your settings will be kept.':'Start again at wave 1 with your starting equipment and 500 coins?';
    dialog.querySelector('[value=yes]').textContent=quit?'QUIT TO TITLE':'RESTART';
    dialog.returnValue='no';dialog.showModal();
  }
  dialog.onclose=()=>{
    if(dialog.returnValue!=='yes')return;
    if(action==='quit'){location.reload();return}
    restart();resume();
  };
  el('newRun').onclick=()=>confirm('restart');
  el('quitRun').onclick=()=>confirm('quit');
  el('openSettings').onclick=el('settingsBtn').onclick=settings;
  el('resumeRun').onclick=resume;
  el('resumeBtn').onclick=back;
  document.addEventListener('keydown',e=>{
    if(renderer.xr.isPresenting||dialog.open||e.repeat)return;
    if(e.key==='Tab'&&(!menu.hidden||!options.hidden)){
      const panel=menu.hidden?options:menu;
      const list=[...panel.querySelectorAll('button,select,input,summary')].filter(n=>n.getClientRects().length);
      if(!list.length)return;
      const end=e.shiftKey?0:list.length-1;
      if(document.activeElement===list[end]||!panel.contains(document.activeElement)){
        e.preventDefault();list[e.shiftKey?list.length-1:0].focus();
      }
    }
    if(e.code!=='Escape'&&e.code!=='KeyP')return;
    if(!game.started){
      if(e.code==='Escape'){
        if(!options.hidden)back();
        el('credits').hidden=el('controlsPanel').hidden=true;
      }
      return;
    }
    e.preventDefault();
    if(!options.hidden){back();return}
    if(menu.hidden)show();
    else if(performance.now()-openedAt>130)resume();
  });
  return {show,hide,settings};
}
