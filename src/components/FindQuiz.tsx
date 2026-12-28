import {useEffect,useLayoutEffect,useMemo,useReducer,useRef,useState} from "react";
import {geoPath} from "d3";
import NumberFlow from "@number-flow/react";
import {CONT_NAMES,US,dataByName,nounOf,type ContinentName,type Country,type Scope} from "../data";
import {MAX_POINTS,nearestPoint,points,type DailyRound} from "../daily";
import {record} from "../progress";
import {useSettings} from "../sets";
import {finishHint,useHint} from "../hints";
import type {World} from "../geo";
import {buildScene,currentMagnifier,drawFind,hitTest,insetAt,MAX_ZOOM,panelProjection,pickMagnifier,setMagnifier,zoomView,type Scene,type View} from "../map/find";
import {Gestures,type Camera} from "../map/gesture";
import {useQuizClock,type QuizCfg,type QuizClock,type QuizResult,type Status} from "../quiz";
import {shuffle,TAP_SLOP} from "../util";
import {useWorld50} from "./DrillMap";
import {ClockPill} from "./ui";
import {Button} from "./ui/button";

/**
 * Daily Capitals: rounds in the given order, the capital is shown, one tap per round scored by distance,
 * then the answer is revealed on the map until the player moves on.
 */
export interface DailyMode{
  /** the small line above the capital for round i ("Round 2 of 5", "Bonus") */
  kicker:(i:number)=>string;
  /** rounds that add to the score */
  scored:(i:number)=>boolean;
  onRound:(i:number,r:DailyRound)=>void;
  /** rounds already played in an earlier sitting: the quiz resumes after them */
  done?:readonly DailyRound[];
}

interface Props{
  cn:Scope;
  cfg:QuizCfg;
  items:Country[];
  onFinish:(r:QuizResult)=>void;
  onExit:()=>void;
  daily?:DailyMode;
}

/** daily: where the player dropped their pin, waiting for Guess (lon, lat, and the country under it) */
interface Pin{ll:[number,number];name:string|null}

/** what a daily round's reveal shows: the answer, where the player tapped and the nearest point of the answer */
interface Reveal{k:string;tap:[number,number]|null;at:[number,number]|null;km:number;pts:number;tapped:string|null;passed:boolean}
/** room the reveal card takes at the bottom, kept clear when framing the answer */
const REVEAL_H=190;
/** height kept for the daily continent bar */
const DAILY_BAR_H=110;   // two rows on phones
const CONT_SHORT:Record<ContinentName,string>={Africa:"Africa",Europe:"Europe",Asia:"Asia","North America":"N. America","South America":"S. America",Oceania:"Oceania"};

/** counts up from 0 to `value` once shown */
function CountUp({value}:{value:number}){
  const [v,setV]=useState(0);
  useEffect(()=>{const id=requestAnimationFrame(()=>setV(value));return()=>cancelAnimationFrame(id)},[value]);
  return <NumberFlow value={v} format={{useGrouping:true}}/>;
}

const FLASH_MS=800;
const QUIZ_BAR_FALLBACK=84;
/** smallest a country name shrinks to (to stay on one line) before it wraps instead */
const NAME_MIN_PX=15;
/** size used when a name has to wrap anyway */
const NAME_WRAP_PX=20;
const RESET_BTN=44;

/** Full-screen "tap the country" quiz on a pan/zoom map. */
export function FindQuiz({cn,cfg,items,onFinish,onExit,daily}:Props){
  const world=useWorld50(cn);
  const [order]=useState(()=>daily?[...items]:shuffle(items));
  /** the map on screen: the quiz's scope, or in the daily the world first and then the continent the player picked */
  const [mapCn,setMapCn]=useState<Scope>(cn);
  /** daily: the hint goes once the player has dropped a pin or picked a continent */
  const [picked,setPicked]=useState(false);
  /** daily, from Settings: a tap on the world map opens that continent's map instead of dropping a pin */
  const continentFirst=!!useSettings().dailyContinentFirst;
  /** daily: the dropped pin, moved by tapping again, scored only on Guess */
  const [pin,setPinState]=useState<Pin|null>(null);
  const pinRef=useRef<Pin|null>(null);
  const setPin=(p:Pin|null)=>{pinRef.current=p;setPinState(p);dirty.current=true};
  /** daily: an answer to frame once the next map has been laid out */
  const pendingFrame=useRef<{k:string;tap:[number,number]|null}|null>(null);
  const [,force]=useReducer((n:number)=>n+1,0);
  const idx=useRef(daily?.done?.length??0);
  const status=useRef<Record<string,Status>>(Object.fromEntries((daily?.done??[]).map(r=>[r.k,r.pts>=MAX_POINTS?"ok":"bad"])));
  const attempts=useRef<Record<string,number>>({});
  const flash=useRef<{name:string;t0:number}|null>(null);
  const finished=useRef(false);
  const tapHint=useHint("find")&&!daily;
  const [toast,setToast]=useState<string|null>(null);
  const toastTimer=useRef<number>(0);
  /* daily mode */
  const [reveal,setRevealState]=useState<Reveal|null>(null);
  const revealRef=useRef<Reveal|null>(null);
  const setReveal=(r:Reveal|null)=>{revealRef.current=r;setRevealState(r);dirty.current=true};
  const [score,setScore]=useState(()=>(daily?.done??[]).reduce((s,r,i)=>s+(daily!.scored(i)?r.pts:0),0));

  const canvasRef=useRef<HTMLCanvasElement>(null);
  const hudRef=useRef<HTMLDivElement>(null);
  const promptRef=useRef<HTMLDivElement>(null);
  const nameRef=useRef<HTMLSpanElement>(null);
  const screenRef=useRef<HTMLDivElement>(null);
  const topInset=useRef(QUIZ_BAR_FALLBACK);
  const [toastTop,setToastTop]=useState(92);
  const view=useRef<View>({k:1,tx:0,ty:0});
  const [zoomed,setZoomed]=useState(false);
  const syncZoomed=()=>{const v=view.current;setZoomed(v.k!==1||v.tx!==0||v.ty!==0)};
  const dirty=useRef(true);
  /** mouse position over the map (null when away or dragging), for the hover magnifier */
  const hoverPt=useRef<[number,number]|null>(null);
  const size=useRef({W:0,H:0});

  /* ---------- finishing ---------- */
  const clockRef=useRef<QuizClock|null>(null);
  const finishRef=useRef<(r:QuizResult["reason"])=>void>(()=>{});
  const clock=useQuizClock(cfg,()=>finishRef.current("time"));
  clockRef.current=clock;
  finishRef.current=(reason)=>{
    if(finished.current)return;
    finished.current=true;
    const elapsed=clockRef.current?.stop()??0;
    onFinish({
      cn,cfg,reason,elapsed,
      items:items.map(c=>({k:c.k,status:status.current[c.k]??((attempts.current[c.k]??0)>0?"bad":"unseen"),attempts:attempts.current[c.k]??0})),
    });
  };

  const target=order[idx.current] as Country|undefined;
  const noun=nounOf(cn).one;
  /** shown the capital (the default) or the name; only the capital tests what mastery is about, so only it is recorded */
  const byCapital=!daily&&cfg.prompt!=="state";
  /** a country's first answer is the one that counts: later taps on the same one are not recorded */
  const recordFirst=(k:string,ok:boolean)=>{
    if(byCapital&&!(attempts.current[k]??0))record(k,ok,cn===US?"states":"capitals");
  };
  const answered=Object.keys(status.current).length;
  const okCount=Object.values(status.current).filter(s=>s==="ok").length;

  const advance=()=>{
    idx.current+=1;
    if(idx.current>=order.length)finishRef.current("done");
    force();dirty.current=true;
  };
  const say=(msg:string)=>{
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current=window.setTimeout(()=>setToast(null),1800);
  };
  const skip=()=>{
    if(!target||finished.current)return;
    recordFirst(target.k,false);
    status.current[target.k]="bad";
    advance();
  };

  /** the player tapped `name` (a country in this continent) */
  const guess=(name:string)=>{
    if(!target||finished.current)return;
    finishHint("find");
    recordFirst(target.k,name===target.k);
    if(name===target.k){
      status.current[target.k]=(attempts.current[target.k]??0)>0?"bad":"ok";
      advance();return;
    }
    attempts.current[target.k]=(attempts.current[target.k]??0)+1;
    flash.current={name,t0:performance.now()};dirty.current=true;
    if(cfg.hard){
      status.current[target.k]="bad";
      say(byCapital?`That's ${name}. ${target.c} is the capital of ${target.k}.`:`That's ${name}. ${target.k} marked as missed.`);
      advance();
    }else{
      say(`That's ${name}. Keep looking.`);
      force();
    }
  };
  const guessRef=useRef(guess);guessRef.current=guess;

  /* ---------- daily mode: one tap, scored by distance, then the answer is shown ---------- */
  /** screen point to [lon, lat] (insets and the magnifier included) */
  const toLonLat=(x:number,y:number):[number,number]|null=>{
    const sc=scene.current;if(!sc)return null;
    const ins=insetAt(sc,x,y);
    const ll=ins
      ?ins.P.invert?.([x-(ins.shift?.[0]??0),y-(ins.shift?.[1]??0)])
      :panelProjection(sc.panels[0],view.current).invert?.([x,y]);
    return ll&&Number.isFinite(ll[0])&&Number.isFinite(ll[1])?[ll[0],ll[1]]:null;
  };
  const shapeOf=(k:string)=>worldRef.current?.shapes.find(s=>s.n===k)??null;
  /** zoom so the answer (and the tap, if any) fit above the reveal card */
  const frame=(name:string,tap:[number,number]|null)=>{
    const sc=scene.current,shape=shapeOf(name);if(!sc||!shape)return;
    const P0=panelProjection(sc.panels[0],{k:1,tx:0,ty:0});
    let [[x0,y0],[x1,y1]]=geoPath(P0).bounds(shape.feat as any);
    const p=tap&&P0(tap);
    if(p){x0=Math.min(x0,p[0]);y0=Math.min(y0,p[1]);x1=Math.max(x1,p[0]);y1=Math.max(y1,p[1])}
    if(![x0,y0,x1,y1].every(Number.isFinite))return;
    const {W,H}=size.current,top=topInset.current,pad=40,h=H-top-REVEAL_H;
    const k=Math.max(1,Math.min(6,(W-2*pad)/Math.max(x1-x0,30),(h-2*pad)/Math.max(y1-y0,30)));
    gest.current.stop();
    view.current={k,tx:W/2-k*(x0+x1)/2,ty:top+h/2-k*(y0+y1)/2};
    dirty.current=true;syncZoomed();
  };
  const settle=(t:Country,r:Reveal)=>{
    if(!daily)return;
    status.current[t.k]="ok";          // the answer lights up while it's shown
    if(daily.scored(idx.current))setScore(s=>s+r.pts);
    record(t.k,r.pts>=MAX_POINTS,"capitals");
    daily.onRound(idx.current,{k:t.k,tapped:r.tap,km:Math.round(r.km),pts:r.pts});
    setPin(null);
    setReveal(r);
    if(r.pts>=MAX_POINTS)return;
    // the answer is on another continent (or the player passed from the world map): show both on the world map
    if(mapCn!==t.cn&&mapCn!=="World"){pendingFrame.current={k:t.k,tap:r.tap};gest.current.stop();view.current={k:1,tx:0,ty:0};setMapCn("World")}
    else frame(t.k,r.tap);
  };
  /** daily: open a continent's map (or go back to the world) */
  const goTo=(c:Scope)=>{
    setPicked(true);
    if(revealRef.current||c===mapCn)return;
    resetView();setMapCn(c);
  };
  /** daily: score a guess at `tap` (lon, lat), with `name` the country under it */
  const dailyGuess=(name:string|null,tap:[number,number]|null)=>{
    if(!target||finished.current||revealRef.current)return;
    const shape=shapeOf(target.k);
    const near=name===target.k||!tap||!shape?{km:0,at:null}:nearestPoint(tap,shape);
    // a tap inside the answer counts even where this map doesn't name it (a transcontinental country seen from the other side)
    const inside=name===target.k||(!!tap&&!!shape&&near.at===null);
    const {km,at}=near;
    if(name&&!inside)flash.current={name,t0:performance.now()};
    settle(target,{k:target.k,tap,at,km,pts:inside||tap?points(km,inside):0,tapped:name,passed:false});
  };
  /** daily: Guess, at the dropped pin */
  const confirmPin=()=>{const p=pinRef.current;if(p)dailyGuess(p.name,p.ll)};
  const pass=()=>{
    if(!target||finished.current||revealRef.current)return;
    settle(target,{k:target.k,tap:null,at:null,km:0,pts:0,tapped:null,passed:true});
  };
  const nextRound=()=>{
    const r=revealRef.current;if(!r)return;
    status.current[r.k]=r.pts>=MAX_POINTS?"ok":"bad";
    setReveal(null);resetView();setMapCn("World");advance();
  };
  /** a tap on the map: a daily round takes any point (ocean included); the find quiz needs a country */
  const tapRef=useRef<(name:string|null,x:number,y:number)=>void>(()=>{});
  tapRef.current=(name,x,y)=>{
    if(!daily){if(name)guess(name);return}
    if(revealRef.current)return;
    if(!continentFirst){
      // drop (or move) the pin; Guess scores it, so a stray tap costs nothing
      const ll=toLonLat(x,y);
      if(ll){setPicked(true);setPin({ll,name})}
      return;
    }
    if(mapCn!=="World"){dailyGuess(name,toLonLat(x,y));return}
    // continent first (from Settings), world map: the first tap only picks the continent
    setPicked(true);
    const c=name?dataByName[name]?.cn:null;
    if(c)goTo(c);else say("Tap a continent first");
  };

  /* ---------- projection with pan/zoom ---------- */
  const scene=useRef<Scene|null>(null);
  const layout=()=>{
    const {W,H}=size.current;
    if(worldRef.current&&W>0){
      // phones: keep the magnifier out from under the floating "reset view" button
      // desktop world map: the zoom buttons (bottom left) stay clear of it
      const reserved=W<=700?[{x:W-RESET_BTN-16,y:topInset.current,w:RESET_BTN+16,h:RESET_BTN+16}]
        :mapCn==="World"?[{x:0,y:H-176,w:76,h:176}]:[];
      // daily: the continent bar runs along the bottom
      if(daily)reserved.push({x:0,y:H-DAILY_BAR_H,w:W,h:DAILY_BAR_H});
      scene.current=buildScene(worldRef.current,mapCn,W,H,{top:topInset.current,reserved,cover:true});
      const pf=pendingFrame.current;
      if(pf){pendingFrame.current=null;frame(pf.k,pf.tap)}
    }
    dirty.current=true;
  };
  const zoomAt=(px:number,py:number,nk:number)=>{
    view.current=zoomView(view.current,px,py,nk);
    dirty.current=true;
    syncZoomed();
  };
  const cam:Camera={
    zoom:()=>view.current.k,
    range:()=>[1,MAX_ZOOM],
    zoomAt:(x,y,z)=>zoomAt(x,y,z),
    panBy:(dx,dy)=>{view.current={...view.current,tx:view.current.tx+dx,ty:view.current.ty+dy};dirty.current=true;syncZoomed()},
  };
  /* input is recorded by the handlers and applied once per frame (eased wheel zoom, direct pinch, pan momentum) */
  const gest=useRef<Gestures>(null!);
  if(!gest.current)gest.current=new Gestures(cam);
  const zoomBy=(f:number)=>gest.current.zoomBy(f,size.current.W/2,size.current.H/2);
  const resetView=()=>{gest.current.stop();view.current={k:1,tx:0,ty:0};dirty.current=true;syncZoomed()};

  useLayoutEffect(()=>{
    const hud=hudRef.current;
    if(!hud)return;
    const measure=()=>{
      // offsetHeight is 0 before layout / in some test mocks — keep the fallback so the map isn't crushed
      const h=hud.offsetHeight,y=hud.offsetTop;
      const top=h>0?Math.ceil(y+h+8):QUIZ_BAR_FALLBACK;
      topInset.current=top;
      setToastTop(h>0?Math.ceil(y+h+10):92);
      layout();
    };
    const ro=new ResizeObserver(measure);ro.observe(hud);
    measure();
    return()=>ro.disconnect();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[mapCn,cfg.hard,answered]);

  /* long names shrink to stay on one line (down to NAME_MIN_PX); beyond that they wrap at NAME_WRAP_PX */
  useLayoutEffect(()=>{
    const p=promptRef.current,t=nameRef.current;
    if(!p||!t)return;
    const phone=()=>typeof matchMedia==="function"&&matchMedia("(max-width:1000px)").matches;
    const fit=()=>{
      p.classList.remove("fit");t.style.fontSize="";
      if(!phone()||t.getClientRects().length<=1)return;       // already one line at full size
      p.classList.add("fit");
      const cs=getComputedStyle(p),kicker=p.querySelector<HTMLElement>(".qh-kicker");
      const base=parseFloat(getComputedStyle(t).fontSize);
      const room=p.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight)-(kicker?kicker.offsetWidth+parseFloat(getComputedStyle(kicker).marginRight):0);
      const w=t.getBoundingClientRect().width;
      const px=Math.floor(Math.min(base,base*room/w)*10)/10;
      if(px>=NAME_MIN_PX)t.style.fontSize=px+"px";
      else{p.classList.remove("fit");t.style.fontSize=NAME_WRAP_PX+"px"}   // too long even when small: wrap onto two lines instead
    };
    let lastW=0;
    const ro=new ResizeObserver(()=>{const w=p.clientWidth;if(w!==lastW){lastW=w;fit()}});
    ro.observe(p);
    const mo=new MutationObserver(fit);                         // the name changed
    mo.observe(t,{childList:true,characterData:true,subtree:true});
    fit();
    void document.fonts?.ready.then(fit);
    return()=>{ro.disconnect();mo.disconnect()};
  },[]);

  /* ---------- draw + input ---------- */
  useEffect(()=>{
    const canvas=canvasRef.current!,ctx=canvas.getContext("2d")!;
    let raf=0,alive=true,dpr=1;
    const resize=()=>{
      const r=canvas.getBoundingClientRect();
      size.current={W:r.width,H:r.height};dpr=Math.min(devicePixelRatio||1,2);
      canvas.width=Math.round(r.width*dpr);canvas.height=Math.round(r.height*dpr);
      layout();
    };
    const touch=()=>typeof matchMedia==="function"&&matchMedia("(pointer: coarse)").matches;
    /** crowded islands/micro-states are magnified in a popup only on demand: zoomed in (touch) or hovered (mouse) */
    const updateMag=()=>{
      const sc=scene.current;if(!sc)return false;
      return setMagnifier(sc,pickMagnifier(sc,view.current,{touch:touch(),pt:hoverPt.current,current:currentMagnifier(sc)}));
    };
    const draw=(wd:World)=>{
      const sc=scene.current;if(!sc)return;
      dirty.current=false;
      updateMag();
      ctx.setTransform(dpr,0,0,dpr,0,0);
      const f=flash.current,fa=f?1-(performance.now()-f.t0)/FLASH_MS:0;
      drawFind(ctx,wd,sc,view.current,status.current,f&&fa>0?{name:f.name,alpha:fa}:null);
      // daily reveal: a pin where the player tapped and a dashed line to the nearest edge of the answer
      const rv=revealRef.current;
      const pn=pinRef.current;
      if(pn&&!rv){
        const a=panelProjection(sc.panels[0],view.current)(pn.ll);
        if(a){
          // a map pin: a navy head on a short stem, its point on the spot
          const [px,py]=a;
          ctx.beginPath();ctx.moveTo(px,py);ctx.lineTo(px,py-14);
          ctx.lineWidth=2.5;ctx.strokeStyle="#003057";ctx.stroke();
          ctx.beginPath();ctx.arc(px,py-18,7,0,Math.PI*2);
          ctx.fillStyle="#003057";ctx.fill();ctx.lineWidth=2.5;ctx.strokeStyle="#fff";ctx.stroke();
          ctx.beginPath();ctx.arc(px,py,2.5,0,Math.PI*2);ctx.fillStyle="#003057";ctx.fill();
        }
      }
      if(rv){
        ctx.setTransform(dpr,0,0,dpr,0,0);
        const P=panelProjection(sc.panels[0],view.current);
        // a speck of an answer (Nauru, Tuvalu…) can't be seen even zoomed in: ring it
        const shape=wd.shapes.find(s=>s.n===rv.k);
        const [[bx0,by0],[bx1,by1]]=shape?geoPath(P).bounds(shape.feat as any):[[NaN,NaN],[NaN,NaN]];
        if(Number.isFinite(bx0)&&Math.max(bx1-bx0,by1-by0)<14){
          ctx.beginPath();ctx.arc((bx0+bx1)/2,(by0+by1)/2,13,0,Math.PI*2);
          ctx.lineWidth=3;ctx.strokeStyle="#15803D";ctx.stroke();
        }
      }
      if(rv?.tap&&rv.pts<MAX_POINTS){   // a miss: where the tap landed (a hit is already green)
        const P=panelProjection(sc.panels[0],view.current);
        const a=P(rv.tap),b=rv.at?P(rv.at):null;
        if(a&&b){
          ctx.save();ctx.setLineDash([6,5]);ctx.lineWidth=2;ctx.strokeStyle="#003057";
          ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.stroke();ctx.restore();
        }
        if(a){
          ctx.beginPath();ctx.arc(a[0],a[1],7,0,Math.PI*2);
          ctx.fillStyle="#DC2626";ctx.fill();ctx.lineWidth=2.5;ctx.strokeStyle="#fff";ctx.stroke();
        }
      }
    };
    const hit=(wd:World,x:number,y:number):string|null=>{
      const sc=scene.current;
      return sc?hitTest(wd,sc,view.current,x,y):null;
    };

    const g=gest.current;
    const reduced=typeof matchMedia==="function"&&matchMedia("(prefers-reduced-motion: reduce)").matches;
    const pointers=new Map<number,{x:number;y:number}>();
    let drag:{x:number;y:number;moved:boolean;onInset:boolean}|null=null;
    let pinchOk=false;   // a pinch that starts on an inset box does nothing: insets are already magnified
    const pos=(e:PointerEvent|WheelEvent):[number,number]=>{const r=canvas.getBoundingClientRect();return[e.clientX-r.left,e.clientY-r.top]};
    const two=()=>{
      const pts=[...pointers.values()];
      return pts.length>=2?[pts[0],pts[1]] as const:null;
    };
    const startPinch=()=>{
      const t=two();if(!t)return;
      drag=null;canvas.classList.remove("panning");
      const mx=(t[0].x+t[1].x)/2,my=(t[0].y+t[1].y)/2;
      pinchOk=!(scene.current&&insetAt(scene.current,mx,my));
      if(pinchOk)g.pinchBegin(t[0].x,t[0].y,t[1].x,t[1].y);
    };
    const down=(e:PointerEvent)=>{
      const [x,y]=pos(e);
      pointers.set(e.pointerId,{x,y});
      canvas.setPointerCapture(e.pointerId);
      g.stop();
      if(pointers.size>=2){startPinch();return}
      const onInset=!!(scene.current&&insetAt(scene.current,x,y));
      drag={x,y,moved:false,onInset};
      if(!onInset)g.dragBegin(x,y);
    };
    const move=(e:PointerEvent)=>{
      const [x,y]=pos(e);
      if(!pointers.has(e.pointerId)){
        // a mouse with no button held: hovering a crowded area opens its magnifier
        if(e.pointerType==="mouse"&&!pointers.size){hoverPt.current=[x,y];if(updateMag())dirty.current=true}
        return;
      }
      pointers.set(e.pointerId,{x,y});
      if(pointers.size>=2){
        const t=two();
        if(t&&pinchOk&&g.pinching())g.pinchTo(t[0].x,t[0].y,t[1].x,t[1].y);
        return;
      }
      if(!drag)return;
      if(!drag.onInset&&!drag.moved&&Math.hypot(x-drag.x,y-drag.y)>TAP_SLOP){
        drag.moved=true;canvas.classList.add("panning");g.dragGo();
        hoverPt.current=null;
      }
      if(drag.moved)g.dragTo(x,y,performance.now());
    };
    const up=(e:PointerEvent)=>{
      const wasClick=drag&&!drag.moved&&pointers.size<=1;
      pointers.delete(e.pointerId);
      if(pointers.size<2){g.pinchEnd();pinchOk=false}
      if(pointers.size===1){
        // one finger left after a pinch: it carries on as a pan, and lifting it later is not a tap
        const p=[...pointers.values()][0];
        drag={x:p.x,y:p.y,moved:true,onInset:false};
        g.dragBegin(p.x,p.y);g.dragGo();canvas.classList.add("panning");
      }else{
        const click=wasClick;
        g.dragEnd(performance.now(),!reduced);
        drag=null;canvas.classList.remove("panning");
        const wd=peek.current;
        if(click&&wd){const [x,y]=pos(e);tapRef.current(hit(wd,x,y),x,y)}
      }
    };
    const cancel=(e:PointerEvent)=>{
      pointers.delete(e.pointerId);
      if(pointers.size<2){g.pinchEnd();pinchOk=false}
      if(pointers.size===0){g.dragEnd(performance.now(),false);drag=null;canvas.classList.remove("panning")}
    };
    const leave=(e:PointerEvent)=>{
      if(e.pointerType!=="mouse"||pointers.size)return;
      hoverPt.current=null;if(updateMag())dirty.current=true;
    };
    const wheel=(e:WheelEvent)=>{
      e.preventDefault();
      const [x,y]=pos(e);
      if(scene.current&&insetAt(scene.current,x,y))return;   // the magnifier is already magnified
      hoverPt.current=[x,y];
      g.wheel(e,x,y);
    };
    canvas.addEventListener("pointerdown",down);
    canvas.addEventListener("pointermove",move);
    canvas.addEventListener("pointerup",up);
    canvas.addEventListener("pointerleave",leave);
    canvas.addEventListener("pointercancel",cancel);
    canvas.addEventListener("wheel",wheel,{passive:false});
    const ro=new ResizeObserver(resize);ro.observe(canvas);
    resize();

    const peek={current:null as World|null};
    const loop=()=>{
      if(!alive)return;
      peek.current=worldRef.current;
      const f=flash.current;
      if(f){if(performance.now()-f.t0>FLASH_MS)flash.current=null;dirty.current=true}
      g.tick(performance.now());
      if(dirty.current&&peek.current)draw(peek.current);
      raf=requestAnimationFrame(loop);
    };
    raf=requestAnimationFrame(loop);
    return()=>{
      alive=false;cancelAnimationFrame(raf);ro.disconnect();
      canvas.removeEventListener("pointerdown",down);canvas.removeEventListener("pointermove",move);
      canvas.removeEventListener("pointerup",up);canvas.removeEventListener("pointerleave",leave);canvas.removeEventListener("pointercancel",cancel);
      canvas.removeEventListener("wheel",wheel);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[mapCn]);
  const worldRef=useRef<World|null>(null);
  worldRef.current=world;
  useEffect(()=>{layout()},[world]); // eslint-disable-line react-hooks/exhaustive-deps

  /* keys: S skip, + / - zoom */
  useEffect(()=>{
    const onKey=(e:KeyboardEvent)=>{
      if(e.metaKey||e.ctrlKey||e.altKey)return;
      if(e.key==="s"||e.key==="S"){if(daily)pass();else skip()}
      else if(daily&&e.key==="Enter"&&pinRef.current&&!(e.target instanceof HTMLButtonElement)){e.preventDefault();confirmPin()}
      else if(daily&&/^[1-6]$/.test(e.key))goTo(CONT_NAMES[+e.key-1]);
      else if(daily&&(e.key==="0"||e.key==="w"||e.key==="W"))goTo("World");
      else if(e.key==="+"||e.key==="=")zoomBy(1.5);
      else if(e.key==="-"||e.key==="_")zoomBy(1/1.5);
    };
    window.addEventListener("keydown",onKey);
    return()=>window.removeEventListener("keydown",onKey);
  });
  useEffect(()=>()=>window.clearTimeout(toastTimer.current),[]);

  const total=order.length;
  const progressLabel=useMemo(()=>`${Math.min(answered+1,total)} / ${total}`,[answered,total]);
  const roundLabel=`${Math.min(idx.current+1,total)} / ${total}`;
  const last=idx.current+1>=total;

  return(
    <div className="quiz-screen" ref={screenRef}>
      <canvas ref={canvasRef} className="qcanvas"
        aria-label={daily
          ?continentFirst
            ?mapCn==="World"?"World map. Tap the continent this city is in, or pick one below.":`Map of ${mapCn}. Tap the country this city is the capital of.`
            :`Map of ${mapCn}. Tap to drop a pin on the country this city is the capital of, then press Guess.`
          :`Map of ${cn}. Tap the ${noun} ${byCapital?"this city is the capital of":"you are asked to find"}.`}/>

      <div className="qhud" ref={hudRef} role="region" aria-label="Quiz status">
        <div className="qh-prompt" ref={promptRef}>
          <span className="qh-kicker">{daily?daily.kicker(idx.current):byCapital?"Capital":"Find"}</span>
          <span className="qh-target" ref={nameRef} aria-live="polite">{(daily||byCapital?target?.c:target?.k)??"…"}</span>
        </div>
        <div className="qh-meta">
          <b>{daily?roundLabel:progressLabel}</b>
          {daily
            ?<span className="qh-pts"><NumberFlow value={score} format={{useGrouping:true}}/> pts</span>
            :<span className="qh-ok">{okCount} correct</span>}
          {cfg.hard&&!daily&&<span className="badge">Hard</span>}
        </div>
        <ClockPill clock={clock} timerConfigured={cfg.timerOn}/>
        <button className="icon-btn qh-close" aria-label="Exit quiz without results" title="Exit quiz" onClick={onExit}>✕</button>
        <div className="qh-actions">
          {daily
            ?<button className="btn small ghost" onClick={pass} disabled={!!reveal} title="Show the answer (0 points)">Pass<span className="kbd-only"><kbd>S</kbd></span></button>
            :<>
              <button className="btn small ghost" onClick={skip} title={`Skip this ${noun} (counts as missed)`}>Skip<span className="kbd-only"><kbd>S</kbd></span></button>
              <button className="btn small danger" onClick={()=>finishRef.current("giveup")}>Give up</button>
            </>}
        </div>
      </div>

      {toast&&<div className="qtoast" style={{top:toastTop}} role="status">{toast}</div>}

      {!world&&<div className="qloading">Loading map…</div>}

      {/* first quiz only; taps go through it to the map */}
      {tapHint&&world&&(
        <div className="pointer-events-none absolute inset-x-0 bottom-[max(16px,env(safe-area-inset-bottom))] z-20 flex justify-center px-3">
          <span className="rounded-[10px] border border-border bg-background/95 px-3 py-1.5 text-xs font-medium text-muted-foreground shadow-sm">Tap the {noun} on the map</span>
        </div>
      )}

      {daily&&!reveal&&(
        <nav aria-label="Continents" className="absolute inset-x-0 bottom-[max(10px,env(safe-area-inset-bottom))] z-20 flex flex-col items-center gap-2 px-3">
          {/* the hint sits above the bar, which is anchored to the bottom, so dropping it moves nothing */}
          {pin
            ?<Button type="button" className="h-11 w-full max-w-[380px] text-base shadow-sm" onClick={confirmPin}>
              Guess<span className="kbd-only"><kbd>Enter</kbd></span>
            </Button>
            :!picked&&<span className="rounded-[10px] border border-border bg-background/95 px-3 py-1.5 text-xs font-medium text-muted-foreground shadow-sm">
              {continentFirst?"Pick a continent, then tap the country":"Tap to drop a pin, then press Guess"}
            </span>}
          {/* the app's segmented control, laid out on a fixed grid so the buttons never move */}
          <div className="seg grid w-full max-w-[380px] grid-cols-4 shadow-sm sm:max-w-[680px] sm:grid-cols-7">
            {(["World",...CONT_NAMES] as (ContinentName|"World")[]).map(c=>(
              <button key={c} type="button" aria-pressed={mapCn===c} onClick={()=>goTo(c)}
                className="!px-1 whitespace-nowrap">
                {c==="World"?"World":CONT_SHORT[c]}
              </button>
            ))}
          </div>
        </nav>
      )}

      {daily&&reveal&&target&&(
        <div role="status" className="absolute inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-20 mx-auto max-w-md rounded-2xl border border-border bg-background p-4 shadow-lg">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs text-muted-foreground">{target.c} is the capital of</div>
              <div className="truncate text-xl font-bold text-primary">{target.k}</div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                {reveal.passed?"Passed":reveal.pts>=MAX_POINTS?"Right on it":`${Math.round(reveal.km).toLocaleString("en-US")} km off`}
                {reveal.tapped&&reveal.tapped!==target.k?` · you tapped ${reveal.tapped}`:""}
              </div>
            </div>
            <div className={"shrink-0 text-2xl font-bold tabular-nums "+(reveal.pts>=MAX_POINTS?"text-[var(--ok)]":reveal.pts>=500?"text-primary":"text-[var(--bad)]")}>
              +<CountUp value={reveal.pts}/>
            </div>
          </div>
          <Button type="button" className="mt-3 h-11 w-full text-base" autoFocus onClick={nextRound}>{last?"See results":"Next"}</Button>
        </div>
      )}

      <div className="zoom-tools">
        <button className="icon-btn" aria-label="Zoom in" onClick={()=>zoomBy(1.5)}>+</button>
        <button className="icon-btn" aria-label="Zoom out" onClick={()=>zoomBy(1/1.5)}>−</button>
        <button className="icon-btn" aria-label="Reset zoom" title="Reset view" onClick={resetView}>⌖</button>
      </div>
      {zoomed&&(
        <button className="icon-btn reset-view" style={{top:toastTop}} aria-label="Reset view" title="Reset view" onClick={resetView}>⌖</button>
      )}
    </div>
  );
}
