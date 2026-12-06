import { maskFromSpans } from './scoring.js';
import { targetSpans } from './target-spans.js';

function tier(ctx,cx,topY,botY,topW,botW){
 ctx.moveTo(cx-topW/2,topY);
 ctx.lineTo(cx+topW/2,topY);
 ctx.lineTo(cx+botW/2,botY);
 ctx.lineTo(cx-botW/2,botY);
 ctx.closePath();
}
function drawTree(ctx){
 ctx.fillStyle='#000';
 ctx.beginPath();
 ctx.rect(210,380,60,50);
 tier(ctx,240,280,380,110,280);
 tier(ctx,240,170,290,65,215);
 tier(ctx,240,70,180,20,155);
 ctx.fill('nonzero');
}
function drawSnowman(ctx){
 ctx.fillStyle='#000';
 ctx.beginPath();
 ctx.arc(240,360,85,0,Math.PI*2);
 ctx.arc(240,215,62,0,Math.PI*2);
 ctx.arc(240,105,42,0,Math.PI*2);
 ctx.fill('nonzero');
}
function drawBell(ctx){
 ctx.fillStyle='#000';
 ctx.beginPath();
 ctx.moveTo(175,345);
 ctx.quadraticCurveTo(175,110,240,95);
 ctx.quadraticCurveTo(305,110,305,345);
 ctx.quadraticCurveTo(325,365,335,385);
 ctx.lineTo(145,385);
 ctx.quadraticCurveTo(155,365,175,345);
 ctx.closePath();
 ctx.rect(145,385,190,22);
 ctx.arc(240,432,15,0,Math.PI*2);
 ctx.fill('nonzero');
}

export const LEVELS=[
 {name:'Christmas Tree',eraserName:'Circle',eraser:{shape:'circle',r:16},draw:drawTree},
 {name:'Snowman',eraserName:'Horizontal rectangle',eraser:{shape:'rect',w:46,h:14},draw:drawSnowman},
 {name:'Bell',eraserName:'Upright triangle',eraser:{shape:'tri',s:26},draw:drawBell}
];

const DAY_MS = 86_400_000;
const firstDay = Date.UTC(2026, 11, 5);
const targets = targetSpans.map(maskFromSpans);

export function challengeFor(now = new Date()) {
  const date = now.toISOString().slice(0, 10);
  const offset = Math.floor((Date.parse(date + 'T00:00:00Z') - firstDay) / DAY_MS);
  const levelIndex = ((offset % LEVELS.length) + LEVELS.length) % LEVELS.length;
  return { date, levelIndex };
}

export const targetFor = levelIndex => targets[levelIndex];
