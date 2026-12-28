import {useEffect,useRef,type ReactNode} from "react";
import {MAX_POINTS,nearestPoint,type DailyRound} from "../daily";
import {buildScene,drawFind,type Scene} from "../map/find";
import {drawGuess,frameGuess} from "../map/reveal";
import {useWorld50} from "./DrillMap";

/** the world map zoomed to one daily round: the answer in green, where the player tapped, and the gap between them */
export function GuessMap({round,label,bottomPad=0,children}:{
  round:DailyRound;label:string;
  /** room a card over the bottom of the map takes */
  bottomPad?:number;
  children?:ReactNode;
}){
  const world=useWorld50("World");
  const wrap=useRef<HTMLDivElement>(null);
  const cv=useRef<HTMLCanvasElement>(null);
  const scene=useRef<{key:string;scene:Scene}|null>(null);

  const paint=()=>{
    const el=wrap.current,canvas=cv.current;
    if(!el||!canvas||!world)return;
    const {width:W,height:H}=el.getBoundingClientRect();
    if(W<20||H<20)return;
    const dpr=Math.min(devicePixelRatio||1,2);
    canvas.width=Math.round(W*dpr);canvas.height=Math.round(H*dpr);
    const ctx=canvas.getContext("2d")!;
    ctx.setTransform(dpr,0,0,dpr,0,0);
    const key=`${W}|${H}`;
    if(scene.current?.key!==key)scene.current={key,scene:buildScene(world,"World",W,H,{cover:true})};
    const sc=scene.current.scene,shape=world.shapes.find(s=>s.n===round.k)??null;
    const hit=round.pts>=MAX_POINTS;
    const guess={tap:round.tapped,at:round.tapped&&shape&&!hit?nearestPoint(round.tapped,shape).at:null};
    const view=(shape&&frameGuess(sc,shape,guess,{W,H,top:0,bottom:bottomPad}))||{k:1,tx:0,ty:0};
    drawFind(ctx,world,sc,view,{[round.k]:"ok"},null);
    ctx.setTransform(dpr,0,0,dpr,0,0);
    drawGuess(ctx,sc,view,shape,guess,hit);
  };
  const latest=useRef(paint);
  latest.current=paint;
  useEffect(()=>{latest.current()},[world,round,bottomPad]);
  useEffect(()=>{
    const ro=new ResizeObserver(()=>latest.current());
    ro.observe(wrap.current!);
    return()=>ro.disconnect();
  },[]);

  return(
    <div className="right" ref={wrap}>
      <canvas ref={cv} role="img" aria-label={label} className="absolute inset-0 block size-full"/>
      {!world&&<div className="qloading">Loading map…</div>}
      {children}
    </div>
  );
}
