import {useEffect,useLayoutEffect,useMemo,useRef,useState} from "react";
import {geoContains} from "d3";
import {ChevronLeftIcon,ChevronRightIcon} from "lucide-react";
import {LEVEL,useBack} from "../back";
import {dataByName} from "../data";
import {MAX_POINTS,type DailyRound} from "../daily";
import {useWorld50} from "./DrillMap";
import {GuessMap} from "./GuessMap";
import {ModalShell} from "./ModalShell";
import {Button} from "./ui/button";

const MOBILE_MQ="(max-width:900px)";
function useMobile(){
  const [m,setM]=useState(()=>matchMedia(MOBILE_MQ).matches);
  useEffect(()=>{
    const mq=matchMedia(MOBILE_MQ),sync=()=>setM(mq.matches);
    sync();mq.addEventListener("change",sync);
    return()=>mq.removeEventListener("change",sync);
  },[]);
  return m;
}

/** looking back at a daily: one round at a time on the map. Phones: the map fills the screen under a card; desktop: side by side */
export function DailyReview({day,rounds,hits,i,onRound,onBack}:{
  day:number;rounds:readonly DailyRound[];/** share of players who hit each capital, once enough have played */hits?:number[]|null;i:number;onRound:(i:number)=>void;onBack:()=>void;
}){
  useBack(true,onBack,LEVEL.inner);
  const mobile=useMobile();
  const world=useWorld50("World");
  const r=rounds[i],c=dataByName[r.k],city=c?.c??r.k;
  const hit=r.pts>=MAX_POINTS;
  /** the country under the guess: not saved with the result, so it is looked up again */
  const tapped=useMemo(()=>hit||!r.tapped?null:world?.shapes.find(s=>s.n&&geoContains(s.feat as any,r.tapped!))?.n??null,[world,r,hit]);
  const gap=r.tapped===null?"You passed":hit?"Right on it":`${r.km.toLocaleString("en-US")} km off`;
  const detail=gap+(tapped&&tapped!==r.k?` · you tapped ${tapped}`:"");

  const card=useRef<HTMLDivElement>(null);
  const [cardH,setCardH]=useState(200);
  useLayoutEffect(()=>{if(mobile&&card.current)setCardH(card.current.offsetHeight+24)},[mobile,detail,city,hits]);

  useEffect(()=>{
    const onKey=(e:KeyboardEvent)=>{
      if(e.metaKey||e.ctrlKey||e.altKey)return;
      const to=e.key==="ArrowLeft"?i-1:e.key==="ArrowRight"?i+1:-1;
      if(rounds[to]){e.preventDefault();onRound(to)}
    };
    window.addEventListener("keydown",onKey);
    return()=>window.removeEventListener("keydown",onKey);
  },[i,rounds,onRound]);

  const body=(
    <div ref={card} className={mobile?"absolute inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-[3] mx-auto max-w-md rounded-2xl border border-border bg-background p-4 shadow-lg":""}>
      <div className="flex items-start justify-between gap-3" aria-live="polite">
        <div className="min-w-0">
          <div className="text-xl font-bold text-primary">{city}</div>
          <div className="text-sm">{r.k}</div>
          <div className="mt-0.5 text-xs text-muted-foreground">{detail}</div>
        </div>
        <div className={"shrink-0 text-2xl font-bold tabular-nums "+(hit?"text-[var(--ok)]":r.pts>=500?"text-primary":"text-[var(--bad)]")}>
          {r.pts.toLocaleString("en-US")}<span className="text-sm font-semibold"> pts</span>
        </div>
      </div>
      <div className="mt-3 flex items-center gap-4 text-xs text-muted-foreground">
        {r.tapped&&<span className="flex items-center gap-1.5"><i className="size-2.5 rounded-full" style={{background:hit?"#003057":"#DC2626"}}/>Your guess</span>}
        <span className="flex items-center gap-1.5"><i className="size-2.5 rounded-[3px]" style={{background:"rgba(22,163,74,.62)"}}/>Answer</span>
        {hits&&<span className="ml-auto text-right">{hits[i]}% of players hit it</span>}
      </div>
      <div className="mt-3 flex items-center gap-2">
        <Button type="button" variant="outline" className="size-11" aria-label="Previous round" disabled={i===0} onClick={()=>onRound(i-1)}><ChevronLeftIcon/></Button>
        <span className="flex-1 text-center text-sm font-semibold tabular-nums">Round {i+1} of {rounds.length}</span>
        <Button type="button" variant="outline" className="size-11" aria-label="Next round" disabled={i===rounds.length-1} onClick={()=>onRound(i+1)}><ChevronRightIcon/></Button>
      </div>
      <Button type="button" variant="ghost" className="mt-1 h-11 w-full" onClick={onBack}>Back to results</Button>
    </div>
  );

  return(
    <ModalShell title={`Daily Capitals #${day}`} sub="Your guesses" onClose={onBack} setupMap={mobile}
      right={
        <GuessMap round={r} bottomPad={mobile?cardH:0} label={`Map: ${r.k} in green. ${detail}.`}>
          {mobile&&body}
        </GuessMap>
      }>
      {!mobile&&body}
    </ModalShell>
  );
}
