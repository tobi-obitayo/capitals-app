import {geoPath,type GeoProjection} from "d3";
import type {Shape} from "../geo";
import {nearestPoint} from "../daily";
import {panelProjection,type Scene,type View} from "./scene";

/**
 * The daily's "how far off were you" picture, shared by the quiz and the results: which part of the map to show,
 * and the guess, the answer's ring and the line between them. The answer's own green fill comes from drawFind.
 */
type LonLat=[number,number];
export interface Guess{
  /** where the player tapped, or null if they passed */
  tap:LonLat|null;
  /** the nearest point of the answer, or null when the tap was inside it */
  at:LonLat|null;
}
export interface FrameArea{W:number;H:number;/** kept clear at the top and the bottom */top:number;bottom:number}

/** the map's full width on screen: how far apart the same place is on two copies of the world */
function worldWidth(P:GeoProjection):number{
  const lon=-P.rotate()[0],a=P([lon,0]),b=P([lon+90,0]);
  return a&&b?Math.abs(b[0]-a[0])*4:Infinity;
}

/**
 * The part of the answer the picture is about, and the point of it the line goes to. Usually the whole country; one
 * cut by the map's edge (Fiji, Russia, New Zealand) is "as wide as the world", so it is its mainland, or the island
 * nearest the guess when that is closer on screen.
 */
function aim(P:GeoProjection,shape:Pick<Shape,"feat">,{tap,at}:Guess):{feat:any;at:LonLat|null}{
  const feat=shape.feat as any,path=geoPath(P),[[x0],[x1]]=path.bounds(feat);
  if(!(x1-x0>worldWidth(P)/2)||feat.geometry?.type!=="MultiPolygon")return{feat,at};
  const parts=(feat.geometry.coordinates as LonLat[][][]).map(coordinates=>({type:"Polygon",coordinates} as any));
  const main=parts.reduce((a,b)=>path.area(b)>path.area(a)?b:a);
  if(!tap||!at)return{feat:main,at};
  const mainAt=nearestPoint(tap,{feat:{type:"Feature",properties:{},geometry:main} as any}).at??at;
  const near=parts.find(p=>p.coordinates.some((ring:LonLat[])=>ring.some(v=>v[0]===at[0]&&v[1]===at[1])))??main;
  const t=P(tap),a=P(at),m=P(mainAt);
  if(!t||!a||!m)return{feat:main,at:mainAt};
  return Math.hypot(a[0]-t[0],a[1]-t[1])<Math.hypot(m[0]-t[0],m[1]-t[1])?{feat:near,at}:{feat:main,at:mainAt};
}

/** how far a far-off guess may zoom out: undoes the 2.4x a phone's world map is drawn at, so both ends fit */
const MIN_FRAME=1/2.4;

/** zoom so the answer, and the guess if there is one, fit in the free part of the pane */
export function frameGuess(scene:Scene,shape:Pick<Shape,"feat">,guess:Guess,{W,H,top,bottom}:FrameArea):View|null{
  const P=panelProjection(scene.panels[0],{k:1,tx:0,ty:0});
  const {tap}=guess;
  let [[x0,y0],[x1,y1]]=geoPath(P).bounds(aim(P,shape,guess).feat);
  const p=tap&&P(tap);
  if(p){x0=Math.min(x0,p[0]);y0=Math.min(y0,p[1]);x1=Math.max(x1,p[0]);y1=Math.max(y1,p[1])}
  if(![x0,y0,x1,y1].every(Number.isFinite))return null;
  const pad=40,h=H-top-bottom;
  const k=Math.max(MIN_FRAME,Math.min(6,(W-2*pad)/Math.max(x1-x0,30),(h-2*pad)/Math.max(y1-y0,30)));
  return{k,tx:W/2-k*(x0+x1)/2,ty:top+h/2-k*(y0+y1)/2};
}

/** the line from the guess to the answer: two pieces when the short way crosses the map's edge */
export function guessLine(P:GeoProjection,tap:LonLat,at:LonLat):[LonLat,LonLat][]{
  const a=P(tap),b=P(at);
  if(!a||!b)return[];
  const w=worldWidth(P),dx=b[0]-a[0];
  if(Math.abs(dx)<=w/2)return[[a,b]];
  const s=dx>0?-w:w;
  return[[a,[b[0]+s,b[1]]],[[a[0]-s,a[1]],b]];
}

/** over the drawn map: a ring round an answer too small to see, a dashed line, and a marker where the guess landed */
export function drawGuess(ctx:CanvasRenderingContext2D,scene:Scene,view:View,shape:Pick<Shape,"feat">|null,guess:Guess,hit:boolean){
  const P=panelProjection(scene.panels[0],view);
  const {tap}=guess,to=shape?aim(P,shape,guess):null,at=to?.at??null;
  const [[bx0,by0],[bx1,by1]]=to?geoPath(P).bounds(to.feat):[[NaN,NaN],[NaN,NaN]];
  if(Number.isFinite(bx0)&&Math.max(bx1-bx0,by1-by0)<14){
    ctx.beginPath();ctx.arc((bx0+bx1)/2,(by0+by1)/2,13,0,Math.PI*2);
    ctx.lineWidth=3;ctx.strokeStyle="#15803D";ctx.stroke();
  }
  if(!tap)return;
  if(!hit&&at){
    ctx.save();ctx.setLineDash([6,5]);ctx.lineWidth=2;ctx.strokeStyle="#003057";
    for(const [a,b] of guessLine(P,tap,at)){ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.stroke()}
    ctx.restore();
  }
  const a=P(tap);
  if(!a)return;
  ctx.beginPath();ctx.arc(a[0],a[1],7,0,Math.PI*2);
  ctx.fillStyle=hit?"#003057":"#DC2626";ctx.fill();ctx.lineWidth=2.5;ctx.strokeStyle="#fff";ctx.stroke();
}
