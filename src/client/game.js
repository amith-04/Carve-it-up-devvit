import screensMarkup from './screens.html?raw';
import { challengeFor, LEVELS, targetFor } from '../shared/daily.js';
import { accuracy, N, packMask, scoreText } from '../shared/scoring.js';
import { changeMockPlayer, closeExpanded, loadState, openExpanded, saveScore } from './platform.js';

document.body.insertAdjacentHTML('afterbegin',screensMarkup);
const entry=document.body.dataset.entry;
const playButton=document.getElementById('playBtn');
const finishButton=document.getElementById('finishBtn');
const playerSelect=document.getElementById('playerSelect');
let state;
let day;
let level;
let bestMask;
let saving=false;
let connected=false;

const board=document.getElementById('board');
const overlay=document.getElementById('overlay');
const postPreview=document.getElementById('postPreview');
const targetPrev=document.getElementById('targetPrev');
const eraserPrev=document.getElementById('eraserPrev');
const bctx=board.getContext('2d',{willReadFrequently:true});
const octx=overlay.getContext('2d');
const tctx=targetPrev.getContext('2d');
const ectx=eraserPrev.getContext('2d');
const resultContext=document.getElementById('resultPreview').getContext('2d');
const recordDialog=document.getElementById('recordDialog');
const strokeEffects=document.getElementById('strokeEffects');
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
const introDemo=document.getElementById('introDemo');
const introStage=introDemo.parentElement;
const introHome=document.getElementById('homeScreen');
const introViewport=matchMedia('(min-width:960px) and (min-height:700px)');
const standalone=window.self===window.top;
let introShown=false;
const soundToggles=document.querySelectorAll('[data-sound-toggle]');
const soundPreferenceKey='carve-it-up.sound';
const sounds={
 tap:new Audio('sounds/button-click.mp3'),
 stroke:new Audio('sounds/while-erasing.mp3'),
 finish:new Audio('sounds/finish-run.mp3')
};
sounds.tap.volume=.55;
sounds.stroke.volume=.22;
sounds.stroke.loop=true;
sounds.finish.volume=.4;
for (const clip of Object.values(sounds)) clip.preload='auto';
let soundEnabled=true;
let scratchTimeout;
try {
 soundEnabled=localStorage.getItem(soundPreferenceKey)!=='off';
} catch {}

function syncSoundToggles(){
 for (const button of soundToggles){
  button.setAttribute('aria-pressed',String(soundEnabled));
  button.title=soundEnabled?'Mute sound':'Enable sound';
  button.querySelector('.button-label').textContent=soundEnabled?'Sound On':'Sound Off';
  for (const art of button.querySelectorAll('[data-sound-state]')){
   art.hidden=(art.dataset.soundState==='on')!==soundEnabled;
  }
  syncButtonArt(button);
 }
}

function syncButtonArt(button){
 const art=button.querySelector('.button-art:not([hidden])');
 button.classList.toggle('has-art',Boolean(art?.naturalWidth));
}

function playSound(cue){
 if (!soundEnabled) return;
 const clip=sounds[cue];
 if (cue!=='stroke') clip.currentTime=0;
 clip.play().catch(()=>{});
}

function stopScratching(){
 clearTimeout(scratchTimeout);
 if (!sounds.stroke.paused) sounds.stroke.pause();
}

function scratchWhileMoving(point){
 if (!soundEnabled) return;
 if (point.x<0 || point.x>N || point.y<0 || point.y>N){
  stopScratching();
  return;
 }
 clearTimeout(scratchTimeout);
 if (sounds.stroke.paused) playSound('stroke');
 scratchTimeout=setTimeout(stopScratching,150);
}

function stopSounds(){
 stopScratching();
 sounds.tap.pause();
 sounds.finish.pause();
}

for (const button of soundToggles){
 button.addEventListener('click',()=>{
  soundEnabled=!soundEnabled;
  if (!soundEnabled) stopSounds();
  try {
   localStorage.setItem(soundPreferenceKey,soundEnabled?'on':'off');
  } catch {}
  syncSoundToggles();
  if (soundEnabled) playSound('tap');
 });
}
syncSoundToggles();

for (const art of document.querySelectorAll('.button-art')){
 const button=art.closest('button');
 const syncArt=()=>syncButtonArt(button);
 art.addEventListener('load',syncArt);
 art.addEventListener('error',syncArt);
 if (art.complete) syncArt();
}

document.addEventListener('visibilitychange',()=>{
 if (document.hidden) stopSounds();
});

document.addEventListener('click',event=>{
 const button=event.target.closest('button');
 if (!event.isTrusted || !button) return;
 if (!reducedMotion.matches && button.matches('.art-button') && button.getClientRects().length){
  button.getAnimations().forEach(animation=>animation.cancel());
  button.animate([
   {transform:'translateY(3px) scale(.96)'},
   {transform:'translateY(-1px) scale(1.025)',offset:.56},
   {transform:'none'}
  ],{duration:180,easing:'ease-out'});
 }
 if (button.matches('[data-sound-toggle], #checkBtn, #finishBtn')) return;
 playSound('tap');
});
const latestEl=document.getElementById('latestScore');
const bestEl=document.getElementById('bestScore');
const levelHeading=document.getElementById('levelHeading');
const gameError=document.getElementById('gameError');
const screens=[...document.querySelectorAll('.screen')];
let rankReturnScreen='homeScreen';
let targetMask=null;
let bestRaw=null;
 bestMask=null;
let activePointer=null;
let lastPt=null;
let lastSplinterTime=-Infinity;

function traceEraser(ctx,e,x,y,s=1){
 ctx.beginPath();
 if(e.shape==='circle'){
  ctx.arc(x,y,e.r*s,0,Math.PI*2);
 } else if(e.shape==='rect'){
  ctx.rect(x-e.w*s/2,y-e.h*s/2,e.w*s,e.h*s);
 } else if(e.shape==='tri'){
  const s2=e.s*s;
  ctx.moveTo(x,y-s2*0.6);
  ctx.lineTo(x-s2*0.6,y+s2*0.4);
  ctx.lineTo(x+s2*0.6,y+s2*0.4);
  ctx.closePath();
 }
}

function drawEraserPreview(eraser,ctx=ectx){
 const size=ctx.canvas.width;
 ctx.clearRect(0,0,size,size);
 ctx.fillStyle='#181b19';
 traceEraser(ctx,eraser,size/2,size/2,1.4*size/110);
 ctx.fill();
}

function resetBoard(){
 stopStroke();
 strokeEffects.replaceChildren();
 bctx.globalCompositeOperation='source-over';
 bctx.fillStyle='#181b19';
 bctx.fillRect(0,0,N,N);
 octx.clearRect(0,0,N,N);
 latestEl.textContent='—';
 bestEl.textContent='—';
 bestRaw=null;
 gameError.hidden=true;
}

function eraseStroke(from,to=from){
 const dx=to.x-from.x, dy=to.y-from.y;
 const steps=from===to ? 0 : Math.max(1,Math.ceil(Math.hypot(dx,dy)/4));
 const segments=steps||1;
 bctx.globalCompositeOperation='destination-out';
 for(let i=0;i<=steps;i++){
  traceEraser(bctx,level.eraser,from.x+dx*i/segments,from.y+dy*i/segments);
  bctx.fill();
 }
 bctx.globalCompositeOperation='source-over';
 if (latestEl.textContent!=='—') latestEl.textContent='—';
}

function toBoardCoords(evt){
 const r=board.getBoundingClientRect();
 return {x:(evt.clientX-r.left)/r.width*N, y:(evt.clientY-r.top)/r.height*N};
}

function drawOutline(p){
 octx.clearRect(0,0,N,N);
 traceEraser(octx,level.eraser,p.x,p.y);
 octx.strokeStyle='#181b19';
 octx.lineWidth=3;
 octx.stroke();
 octx.strokeStyle='#fff';
 octx.lineWidth=1.4;
 octx.stroke();
}

board.addEventListener('pointerdown',e=>{
 if (activePointer!==null || e.button!==0 || !e.isPrimary) return;
 activePointer=e.pointerId;
 board.setPointerCapture(e.pointerId);
 const p=toBoardCoords(e);
 eraseStroke(p);
 lastPt=p;
 drawOutline(p);
});
board.addEventListener('pointermove',e=>{
 if (activePointer!==null && activePointer!==e.pointerId) return;
 if (e.pointerType==='mouse' && (e.buttons & 1)===0) stopStroke();
 const p=toBoardCoords(e);
 drawOutline(p);
 if (activePointer===null) return;
 eraseStroke(lastPt,p);
 if (p.x!==lastPt.x || p.y!==lastPt.y){
  showSplinters(lastPt,p);
  if (e.isTrusted) scratchWhileMoving(p);
 }
 lastPt=p;
});
function stopStroke(){
 stopScratching();
 const pointer=activePointer;
 activePointer=null;
 lastPt=null;
 lastSplinterTime=-Infinity;
 if (pointer!==null && board.hasPointerCapture(pointer)) board.releasePointerCapture(pointer);
}
function endStroke(e){
 if (e.pointerId!==activePointer) return;
 stopStroke();
 octx.clearRect(0,0,N,N);
}

function showSplinters(from,point){
 if (reducedMotion.matches || point.x<0 || point.x>N || point.y<0 || point.y>N) return;
 const now=performance.now();
 if (now-lastSplinterTime<45) return;
 lastSplinterTime=now;
 const direction=Math.atan2(point.y-from.y,point.x-from.x)+Math.PI;
 const backX=Math.cos(direction), backY=Math.sin(direction);
 const bias=(Math.random()<.5 ? -1 : 1)*(.35+Math.random()*.7);
 const count=2+Math.floor(Math.random()*3);
 const splinters=Array.from({length:count},()=>{
  const angle=direction+bias+(Math.random()-.5)*1.45;
  const behind=8+Math.random()*12;
  const sideways=(Math.random()-.5)*28;
  const distance=8+Math.random()*20;
  const splinter=document.createElement('span');
  splinter.className='carve-splinter';
  splinter.style.left=(point.x+behind*backX-sideways*backY)/N*100+'%';
  splinter.style.top=(point.y+behind*backY+sideways*backX)/N*100+'%';
  splinter.style.setProperty('--width',3+Math.random()*5+'px');
  splinter.style.setProperty('--thickness',1.5+Math.random()*2+'px');
  splinter.style.setProperty('--tip',35+Math.random()*50+'%');
  splinter.style.setProperty('--dx',Math.cos(angle)*distance+'px');
  splinter.style.setProperty('--dy',Math.sin(angle)*distance+4+'px');
  splinter.style.setProperty('--angle',Math.random()*180+'deg');
  splinter.style.setProperty('--spin',(Math.random()-.5)*260+'deg');
  splinter.style.setProperty('--life',220+Math.random()*100+'ms');
  splinter.style.setProperty('--delay',Math.random()*32+'ms');
  splinter.onanimationend=splinter.onanimationcancel=()=>splinter.remove();
  return splinter;
 });
 strokeEffects.append(...splinters);
}
window.addEventListener('pointerup',endStroke);
window.addEventListener('pointercancel',endStroke);
board.addEventListener('lostpointercapture',endStroke);
board.addEventListener('pointerleave',()=>{ if(activePointer===null) octx.clearRect(0,0,N,N); });

function checkAccuracy(){
 const mask=packMask(bctx.getImageData(0,0,N,N).data);
 const acc=accuracy(targetMask,mask);
 if (acc===null){
  showGameError('This level could not be scored. Try resetting it.');
  return false;
 }
 gameError.hidden=true;
 latestEl.textContent=scoreText(acc);
 if(bestRaw===null || acc>bestRaw){
  bestRaw=acc;
  bestMask=mask;
  bestEl.textContent=scoreText(bestRaw);
  resultContext.clearRect(0,0,N,N);
  resultContext.drawImage(board,0,0);
 }
 return true;
}

function showGameError(message){
 gameError.textContent=message;
 gameError.hidden=false;
}

function syncIntro(){
 if (!standalone || state?.mode!=='local') return;
 const visible=introViewport.matches && !introHome.hidden;
 introStage.classList.toggle('intro-layout',visible);
 if (!visible || reducedMotion.matches) introStage.classList.remove('intro-playing');
 if (!visible || introShown) return;
 introShown=true;
 if (!reducedMotion.matches) introStage.classList.add('intro-playing');
}

function showScreen(id){
 stopStroke();
 screens.forEach(screen=>{ screen.hidden=screen.id!==id; });
 syncIntro();
 document.getElementById(id).querySelector('h1').focus({preventScroll:true});
 window.scrollTo(0,0);
}

function startRun(){
 if (targetMask===null){
  levelHeading.textContent=level.name;
  targetPrev.setAttribute('aria-label',level.name+' silhouette');
  document.getElementById('gameTool').textContent=level.eraserName;
  tctx.drawImage(postPreview,0,0);
  targetMask=targetFor(day.levelIndex);
  drawEraserPreview(level.eraser);
 }
 resetBoard();
 showScreen('gameScreen');
}

function renderRanks(){
 const entries=state.entries;
 const rows=entries.map(entry=>{
  const row=document.createElement('tr');
  const place=document.createElement('span');
  place.className='rank-place';
  place.textContent='#'+entry.rank;
  if (entry.rank===1) place.dataset.leading='';
  row.insertCell().append(place);
  const name=row.insertCell();
  name.className='rank-player';
  name.textContent=entry.name;
  if (entry.current){
   row.dataset.current='';
   const you=document.createElement('span');
   you.className='rank-you';
   you.textContent='You';
   name.append(' ',you);
  }
  const score=row.insertCell();
  const best=document.createElement('strong');
  best.className='rank-score';
  best.textContent=scoreText(entry.score);
  score.append(best);
  return row;
 });
 document.getElementById('rankRows').replaceChildren(...rows);
 document.getElementById('rankTable').hidden=rows.length===0;
 document.getElementById('rankEmpty').hidden=rows.length>0;
}

async function refreshScores(){
 try {
  const update=await loadState();
  if (update.day.date!==day.date) return false;
  state=update;
  connected=true;
 } catch {
  connected=false;
 }
 return true;
}

async function showRanks(from){
 rankReturnScreen=from;
 renderRanks();
 showScreen('ranksScreen');
 if (!await refreshScores()) {
  location.reload();
  return;
 }
 renderRanks();
 renderPost();
 renderResultRank();
}

function storageNote(){
 if (!connected) return 'Scores are temporarily unavailable. Try again shortly.';
 if (!state.player) return 'Sign in to Reddit to save your daily best. You can still practice.';
 const location=state.mode==='local' ? 'on this local server' : 'for your Reddit account';
 return 'Daily best saved '+location+'. The challenge changes at 00:00 UTC.';
}

function renderPost(){
 document.getElementById('postBest').textContent=scoreText(state.best);
 const hint=document.getElementById('storageHint');
 hint.hidden=connected && Boolean(state.player);
 hint.textContent=storageNote();
 document.querySelector('.rank-footnote').textContent=connected
  ? (state.mode==='local' ? 'Local playtest · Shared by both test players.' : 'Top 50 daily scores in this community.')
  : 'The leaderboard is temporarily unavailable.';
}

function returnToPost(event){
 if (saving) return;
 if (state.mode==='reddit' && entry!=='preview'){
  closeExpanded(event);
  return;
 }
 showScreen('homeScreen');
 refreshScores().then(sameDay=>{if (sameDay) renderPost(); else location.reload();});
}

async function finishRun(event){
 if (saving || !checkAccuracy()) return;
 stopStroke();
 if (event.isTrusted) playSound('finish');
 let previous=null;
 let note;
 if (state.player){
  saving=true;
  finishButton.disabled=true;
  board.style.pointerEvents='none';
  for (const id of ['resetBtn','checkBtn']) document.getElementById(id).disabled=true;
  try {
   const saved=await saveScore(day.date,bestMask);
   previous=saved.previous;
   state.best=saved.best;
   if (!await refreshScores()) note='Your score was saved. A new challenge is ready.';
  } catch (error) {
   showGameError(error.message || 'Could not save your score. Try Finish Run again.');
   return;
  } finally {
   saving=false;
   finishButton.disabled=false;
   board.style.pointerEvents='';
   for (const id of ['resetBtn','checkBtn']) document.getElementById(id).disabled=false;
  }
 }
 document.getElementById('resultLevel').textContent=level.name+' · '+day.date+' UTC';
 document.getElementById('resultRunScore').textContent=scoreText(bestRaw);
 renderResultRank();
 document.getElementById('resultHint').textContent=note??storageNote();
 showScreen('resultsScreen');
 if (previous!==null && bestRaw>previous && scoreText(bestRaw)!==scoreText(previous)){
  document.getElementById('recordNew').textContent=scoreText(bestRaw);
  document.getElementById('recordPrevious').textContent=scoreText(previous);
  recordDialog.showModal();
 }
}

function renderResultRank(){
 document.getElementById('resultPersonalBest').textContent=scoreText(state.best);
 const rank=state.rank===null ? '' : ' · Daily rank #'+state.rank;
 document.getElementById('rankSummary').textContent=(state.player??'Practice run')+rank;
}

playerSelect.onchange=async e=>{
 const selection=e.target.value;
 playerSelect.disabled=true;
 try {
  await changeMockPlayer(selection);
  location.reload();
 } catch {
  playerSelect.disabled=false;
  playerSelect.value=state.player==='Player B'?'B':'A';
  const hint=document.getElementById('storageHint');
  hint.textContent='Could not switch test players. Please try again.';
  hint.hidden=false;
 }
};
document.getElementById('postRanksBtn').onclick=event=>{
 if (state.mode==='reddit' && entry==='preview') openExpanded(event,'leaderboard');
 else void showRanks('homeScreen');
};
document.getElementById('resultRanksBtn').onclick=()=>showRanks('resultsScreen');
document.getElementById('ranksBackBtn').onclick=event=>{
 if (rankReturnScreen==='homeScreen') returnToPost(event);
 else {renderResultRank();showScreen('resultsScreen');}
};

playButton.onclick=event=>{
 if (state.mode==='reddit' && entry==='preview') openExpanded(event,'game');
 else restart();
};
document.getElementById('leaveGameBtn').onclick=returnToPost;
document.getElementById('resultHomeBtn').onclick=returnToPost;
document.getElementById('resetBtn').onclick=resetBoard;
document.getElementById('checkBtn').onclick=event=>{
 if (!checkAccuracy()) return;
 if (event.isTrusted) playSound('tap');
 if (!reducedMotion.matches){
  latestEl.getAnimations().forEach(animation=>animation.cancel());
  latestEl.animate(
   [{transform:'translateY(3px)',opacity:.4},{transform:'translateY(0)',opacity:1}],
   {duration:220,easing:'ease-out'}
  );
 }
};
finishButton.onclick=finishRun;
document.getElementById('replayBtn').onclick=restart;

async function restart(){
 if (!await refreshScores()) location.reload();
 else startRun();
}

async function initialize(){
 try {
  state=await loadState();
  connected=true;
 } catch {
   state={mode:location.hostname==='127.0.0.1'?'local':'reddit',day:challengeFor(),player:null,best:null,rank:null,entries:[]};
 }
 day=state.day;
 level=LEVELS[day.levelIndex];
 document.getElementById('postDate').textContent='Daily puzzle · '+day.date+' UTC';
 document.getElementById('postTarget').textContent=level.name;
 document.getElementById('postTool').textContent=level.eraserName+' eraser';
 postPreview.setAttribute('aria-label',level.name+' silhouette');
 level.draw(postPreview.getContext('2d'));
 if (standalone && state.mode==='local'){
  document.getElementById('introShape').getContext('2d').drawImage(postPreview,0,0);
  introViewport.addEventListener('change',syncIntro);
  reducedMotion.addEventListener('change',syncIntro);
  introDemo.addEventListener('animationend',event=>{
   if (event.animationName==='intro-carve') introStage.classList.remove('intro-playing');
  });
  syncIntro();
 }
 const rankPreview=document.getElementById('rankPreview');
 rankPreview.getContext('2d').drawImage(postPreview,0,0,rankPreview.width,rankPreview.height);
 document.getElementById('rankChallenge').textContent=level.name;
 const rankDate=document.getElementById('rankDate');
 rankDate.dateTime=day.date;
 rankDate.textContent=day.date+' UTC';
 drawEraserPreview(level.eraser,document.getElementById('postEraser').getContext('2d'));
 playerSelect.closest('.test-player').hidden=state.mode!=='local'||!state.player;
 playerSelect.value=state.player==='Player B'?'B':'A';
 renderPost();
 if (entry==='game') startRun();
 else if (entry==='leaderboard'){
  renderRanks();
  showScreen('ranksScreen');
 } else {
  playButton.disabled=false;
  document.getElementById('postRanksBtn').disabled=false;
 }
}

playButton.disabled=true;
document.getElementById('postRanksBtn').disabled=true;
void initialize();

window.addEventListener('focus',async()=>{
 if (state?.mode!=='reddit' || entry!=='preview' || introHome.hidden) return;
 if (await refreshScores()) renderPost();
 else location.reload();
});

