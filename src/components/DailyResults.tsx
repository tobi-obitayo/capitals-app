import {useEffect,useState} from "react";
import NumberFlow from "@number-flow/react";
import {toast} from "sonner";
import {trackDaily} from "../analytics";
import {ChevronRightIcon,CircleCheckIcon,CircleDotIcon,CircleMinusIcon,CircleXIcon,Share2Icon} from "lucide-react";
import {dataByName} from "../data";
import {dateOf,dayNumber,MAX_POINTS,MAX_TOTAL,puzzleFor,shareText,streak,type DailyRecord,type DailyRound} from "../daily";
import {BAD_FILL,NONE_FILL,OK_FILL} from "../map/palette";
import {fmtTime} from "../util";
import {useCompare} from "../compare";
import {DrillMap} from "./DrillMap";
import {InfoPopover} from "./InfoPopover";
import {ModalShell} from "./ModalShell";
import {DailyReview} from "./DailyReview";
import {Button} from "./ui/button";

const MID_FILL="rgba(234,179,8,.6)";

/** one round at a glance: a hit, close (500+), far, or passed */
function RoundIcon({r,size=18}:{r:DailyRound;size?:number}){
  const [Icon,color,label]=r.pts>=MAX_POINTS?[CircleCheckIcon,"#15803D","Right on it"] as const
    :r.tapped===null?[CircleMinusIcon,"#94A3B8","Passed"] as const
    :r.pts>=500?[CircleDotIcon,"#CA8A04","Close"] as const
    :[CircleXIcon,"#DC2626","Far"] as const;
  return <Icon size={size} strokeWidth={2.2} color={color} aria-label={label} role="img" className="shrink-0"/>;
}
const fillOf=(r:DailyRound)=>r.pts>=MAX_POINTS?OK_FILL:r.tapped===null?NONE_FILL:r.pts>=500?MID_FILL:BAD_FILL;

/** "in 5h 12m" until the next puzzle (local midnight), updated every minute */
function useNextIn(day:number){
  const [now,setNow]=useState(()=>Date.now());
  useEffect(()=>{const id=setInterval(()=>setNow(Date.now()),30_000);return()=>clearInterval(id)},[]);
  const ms=dateOf(day+1).getTime()-now;
  if(ms<=0)return null;
  const h=Math.floor(ms/3_600_000),m=Math.floor(ms%3_600_000/60_000);
  return h?`${h}h ${m}m`:`${m}m`;
}

/** the share line: the phone's share sheet where there is one, otherwise the clipboard */
async function share(day:number,text:string){
  if(typeof navigator.share==="function"&&matchMedia("(pointer: coarse)").matches){
    try{await navigator.share({text});trackDaily({name:"daily_share",day,method:"share_sheet"});return}
    catch(e){if((e as Error).name==="AbortError")return}   // closed the sheet: nothing to do
  }
  try{await navigator.clipboard.writeText(text);toast("Copied. Paste it anywhere to share.");trackDaily({name:"daily_share",day,method:"clipboard"})}
  catch{toast("This browser blocked copying.")}
}

/** a daily puzzle's result: score, the grid, every round on a list and the map, and sharing */
export function DailyResults({day,rec,onClose}:{day:number;rec:DailyRecord;onClose:()=>void}){
  const theme=puzzleFor(day).theme;
  const days=streak(day);
  const text=shareText(day,rec,days);
  const compared=useCompare(day,rec);
  const what=compared?.of==="puzzle"?"players":"Daily scores";
  const countdown=useNextIn(day);
  const nextIn=day===dayNumber()?countdown:null;
  const [hover,setHover]=useState<string|null>(null);
  /** the round being looked back at, or null for the list */
  const [review,setReview]=useState<number|null>(null);
  const byK=new Map(rec.rounds.map(r=>[r.k,r]));
  const fill=(n:string)=>{const r=byK.get(n);return r?fillOf(r):"#FFFFFF"};
  const dateLabel=dateOf(day).toLocaleDateString(undefined,{weekday:"long",day:"numeric",month:"long"});

  if(review!==null)return <DailyReview day={day} rounds={rec.rounds} hits={compared?.hits} i={review} onRound={setReview} onBack={()=>{setHover(null);setReview(null)}}/>;

  const row=(r:DailyRound,i:number)=>{
    const c=dataByName[r.k];
    return(
      <li key={r.k} className={"!grid-cols-[22px_1fr_auto_20px]"+(hover===r.k?" hot":"")}
        onPointerEnter={e=>{if(e.pointerType!=="touch")setHover(r.k)}}
        onPointerLeave={e=>{if(e.pointerType!=="touch")setHover(h=>h===r.k?null:h)}}
        onClick={()=>setReview(i)}
        onFocus={()=>setHover(r.k)} onBlur={()=>setHover(h=>h===r.k?null:h)}>
        <span className="self-center"><RoundIcon r={r}/></span>
        <span className="who">
          <b>{c?.c??r.k}</b>
          <span className="cap">{r.k}</span>
        </span>
        <span className="text-right">
          <b className="tabular-nums">{r.pts.toLocaleString("en-US")}</b>
          <span className="block text-xs text-muted-foreground">
            {r.pts>=MAX_POINTS?"Right on it":r.tapped===null?"Passed":`${r.km.toLocaleString("en-US")} km off`}
          </span>
        </span>
        <button type="button" aria-label={`See your guess for ${c?.c??r.k} on the map`}
          className="grid h-full min-h-8 place-items-center self-center border-0 bg-transparent p-0 text-muted-foreground">
          <ChevronRightIcon size={18} aria-hidden="true"/>
        </button>
      </li>
    );
  };

  return(
    <ModalShell title={`Daily Capitals #${day}`} sub={theme?`${dateLabel} · ${theme}`:dateLabel} onClose={onClose}
      right={(
        <DrillMap cn="World" fill={fill} hl={null} emph={hover} onHover={n=>setHover(n&&byK.has(n)?n:null)}>
          <div className="mlegend">
            <span><i className="sw" style={{background:OK_FILL}}/>Right on it</span>
            <span><i className="sw" style={{background:MID_FILL}}/>Close</span>
            <span><i className="sw" style={{background:BAD_FILL}}/>Far</span>
            {rec.rounds.some(r=>r.tapped===null)&&<span><i className="sw" style={{background:NONE_FILL}}/>Passed</span>}
          </div>
        </DrillMap>
      )}>
      <div className="res-wrap">
        <div className="flex flex-none flex-col items-center gap-1 text-center">
          <div className="text-[44px] [@media(max-height:700px)]:text-[34px] leading-none font-bold tracking-tight text-primary tabular-nums">
            <NumberFlow value={rec.total} format={{useGrouping:true}}/>
            <span className="text-lg font-semibold text-muted-foreground"> / {MAX_TOTAL.toLocaleString("en-US")}</span>
          </div>
          <div className="mt-2 flex gap-2 [@media(max-height:700px)]:mt-0" role="list" aria-label="Rounds">
            {rec.rounds.map(r=><span key={r.k} role="listitem"><RoundIcon r={r} size={28}/></span>)}
          </div>
          {compared&&(
            <div className="mt-1 flex items-center gap-1 text-sm [@media(max-height:700px)]:-my-1 font-semibold text-primary animate-in fade-in" role="status">
              {compared.better>0?`Better than ${compared.better}% of ${what}`:`${compared.count.toLocaleString("en-US")} ${what} so far`}
              <InfoPopover label="About the comparison">
                <p>{compared.of==="puzzle"?`Compared with the ${compared.count.toLocaleString("en-US")} people who finished this puzzle.`:`Compared with all ${compared.count.toLocaleString("en-US")} Daily scores so far, from every day. Once 20 people have finished this puzzle, it compares you with them instead.`} A tie counts as half.</p>
                <p className="mt-2">The comparison uses only the puzzle number and your five round scores, with nothing that says who you are. You can turn it off in Settings.</p>
              </InfoPopover>
            </div>
          )}
          <div className="text-sm text-muted-foreground">
            🔥 {days} day streak · {fmtTime(rec.sec)}{nextIn?` · next puzzle in ${nextIn}`:""}
          </div>
        </div>

        <div className="reslist">
          <p className="m-0 text-center text-xs text-muted-foreground [@media(max-height:700px)]:hidden">Tap a round to see your guess on the map</p>
          <ul>{rec.rounds.map(row)}</ul>
        </div>

        <div className="res-actions">
          <Button type="button" className="h-11 w-full text-base" autoFocus onClick={()=>void share(day,text)}>
            <Share2Icon/>Share result
          </Button>
          <Button type="button" variant="ghost" className="h-11 w-full" onClick={onClose}>Back to map</Button>
        </div>
      </div>
    </ModalShell>
  );
}
