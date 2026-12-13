import {FlameIcon} from "lucide-react";
import {dateOf,MAX_TOTAL,streak,useDailyAll,type DailyRecord} from "../daily";
import {useToday} from "./DailyButton";

const WEEKS=5;
const WEEKDAYS=["M","T","W","T","F","S","S"];

/** a day's square: darker green for higher scores */
const shade=(r:DailyRecord)=>{
  const f=r.total/MAX_TOTAL;
  return f>=.8?"bg-[#15803D] text-white":f>=.5?"bg-[#4ADE80]/70 text-[#14532D]":f>=.25?"bg-[#FDE68A] text-[#713F12]":"bg-[#FECACA] text-[#7F1D1D]";
};

/** the longest run of consecutive days played */
function bestStreak(days:number[]){
  let best=0,run=0,prev=NaN;
  for(const d of days.sort((a,b)=>a-b)){run=d===prev+1?run+1:1;best=Math.max(best,run);prev=d}
  return best;
}

/** History tab, top: the daily streak, best score and a calendar of the last five weeks */
export function DailyHistory({onOpenDaily}:{onOpenDaily:(day:number)=>void}){
  const today=useToday();
  const all=useDailyAll();
  const days=Object.keys(all).map(Number).filter(d=>d<=today);
  if(!days.length)return null;
  const recs=days.map(d=>all[d]);
  const best=Math.max(...recs.map(r=>r.total));
  // the calendar ends with the week holding today; weeks start on Monday
  const todayDow=(dateOf(today).getDay()+6)%7;
  // up to five weeks back, but no empty weeks from before puzzle #1
  const weeks=Math.min(WEEKS,Math.ceil((today-todayDow-1)/7)+1);
  const first=today-todayDow-(weeks-1)*7;
  const cells=Array.from({length:weeks*7},(_,i)=>first+i);
  const fmt=(d:number)=>dateOf(d).toLocaleDateString(undefined,{day:"numeric",month:"short"});

  return(
    <div className="p-sec !mt-0 !border-t-0 !pt-0">
      <div className="lbl">Daily Capitals</div>
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-lg border border-border px-2 py-2.5 text-center">
          <div className="inline-flex items-center gap-1 text-lg leading-none font-bold tabular-nums text-[#C2410C]">
            <FlameIcon size={16} strokeWidth={2.4} aria-hidden="true"/>{streak(today,all)}
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground">Streak · best {bestStreak(days)}</div>
        </div>
        <div className="rounded-lg border border-border px-2 py-2.5 text-center">
          <div className="text-lg leading-none font-bold tabular-nums text-primary">{best.toLocaleString("en-US")}</div>
          <div className="mt-1 text-[11px] text-muted-foreground">Best score</div>
        </div>
        <div className="rounded-lg border border-border px-2 py-2.5 text-center">
          <div className="text-lg leading-none font-bold tabular-nums text-primary">{days.length}</div>
          <div className="mt-1 text-[11px] text-muted-foreground">{days.length===1?"Day played":"Days played"}</div>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-7 gap-1.5" role="grid" aria-label={`Last ${weeks===1?"week":weeks+" weeks"}`}>
        {WEEKDAYS.map((w,i)=><div key={i} className="text-center text-[10px] font-semibold text-muted-foreground" aria-hidden="true">{w}</div>)}
        {cells.map(d=>{
          const r=d>=1?all[d]:undefined;
          const future=d>today;
          const label=`${fmt(d)}: ${r?`${r.total.toLocaleString("en-US")} points`:future?"not yet":"not played"}`;
          return(
            <button key={d} type="button" disabled={!r} title={label} aria-label={label} onClick={()=>r&&onOpenDaily(d)}
              className={"aspect-square rounded-[6px] border-0 p-0 text-[10px] font-semibold tabular-nums transition-transform "
                +(r?shade(r)+" cursor-pointer hover:scale-110":future||d<1?"bg-transparent":"bg-[var(--soft)] ring-1 ring-inset ring-border")
                +(d===today?" ring-2 ring-primary ring-offset-1":"")}>
              {r?Math.round(r.total/100)/10+"k":""}
            </button>
          );
        })}
      </div>
      <p className="mt-2 mb-0 text-[11px] text-muted-foreground">Tap a day to see how it went.</p>
    </div>
  );
}
