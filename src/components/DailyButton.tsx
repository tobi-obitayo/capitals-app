import {useEffect,useState} from "react";
import {CalendarDaysIcon,CircleCheckIcon,FlameIcon} from "lucide-react";
import {dayNumber,getRun,streak,useDailyAll} from "../daily";

/** today's puzzle number, rechecked every minute so the button rolls over at midnight */
export function useToday(){
  const [day,setDay]=useState(dayNumber);
  useEffect(()=>{const id=setInterval(()=>setDay(dayNumber()),60_000);return()=>clearInterval(id)},[]);
  return day;
}

/**
 * Today's Daily Capitals, next to the (i) button. Not yet played: navy, the page's one call to action.
 * Played: quiet, with the score and the streak; it opens the results.
 */
export function DailyButton({onOpen}:{onOpen:()=>void}){
  const day=useToday();
  const all=useDailyAll();
  const rec=all[day]??null;
  const days=streak(day,all);
  const started=!rec&&!!getRun(day)?.rounds.length;
  if(day<1)return null;   // before launch day

  if(rec){
    // played: the same "Daily" button, quiet, with a green tick badge; the score is on the results it opens
    return(
      <button type="button" onClick={onOpen} title="Today's puzzle is done. See your result" aria-label={`Daily Capitals #${day} done: ${rec.total} points. See your result`}
        className="relative inline-flex h-11 items-center gap-1.5 rounded-xl border border-border bg-background/95 px-3 text-sm font-semibold text-primary transition-colors hover:border-muted-foreground">
        <CalendarDaysIcon size={17} strokeWidth={2} aria-hidden="true"/>
        Daily
        {days>1&&<span className="inline-flex items-center gap-0.5 text-[#C2410C]"><FlameIcon size={14} strokeWidth={2.2} aria-hidden="true"/>{days}</span>}
        <CircleCheckIcon aria-hidden="true" size={16} strokeWidth={2.6} color="#fff" fill="#15803D" className="absolute -top-1.5 -right-1.5"/>
      </button>
    );
  }
  return(
    <button type="button" onClick={onOpen} aria-label={`${started?"Continue":"Play"} Daily Capitals #${day}`}
      className="relative inline-flex h-11 items-center gap-1.5 rounded-xl border border-primary bg-primary px-3 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90">
      <CalendarDaysIcon size={17} strokeWidth={2} aria-hidden="true"/>
      {started?"Continue":"Daily"}<span className="hidden sm:inline"> #{day}</span>
      {days>1&&<span className="inline-flex items-center gap-0.5 text-[#FDBA74]"><FlameIcon size={14} strokeWidth={2.2} aria-hidden="true"/>{days}</span>}
      {/* new puzzle waiting */}
      <span aria-hidden="true" className="absolute -top-1 -right-1 size-2.5 rounded-full border-2 border-background bg-[var(--gold)]"/>
    </button>
  );
}
