import {useState} from "react";
import {US,dataByName} from "../data";
import {KIND_NAME,oftenMissed,pctOf,quizKeys,runsFor,summary,topicOf,useHistory,type QuizRun} from "../history";
import type {Topic} from "../progress";
import {fmtTime} from "../util";
import {FlagImg} from "./FlagImg";
import {ScoreChart} from "./ScoreChart";
import {DailyHistory} from "./DailyHistory";
import {Seg} from "./ui";
import {Button} from "./ui/button";

const DAY=864e5;
/** Today, Yesterday, 3 days ago, then a short date */
export function when(at:number,now=Date.now()){
  const days=Math.round((new Date(now).setHours(0,0,0,0)-new Date(at).setHours(0,0,0,0))/DAY);
  if(days<=0)return"Today";
  if(days===1)return"Yesterday";
  if(days<7)return`${days} days ago`;
  return new Date(at).toLocaleDateString(undefined,{day:"numeric",month:"short"});
}

const PAGE=20;

const Stat=({n,label}:{n:string;label:string})=>(
  <div className="rounded-lg border border-border px-2 py-2.5 text-center">
    <div className="text-lg leading-none font-bold tabular-nums text-primary">{n}</div>
    <div className="mt-1 text-[11px] text-muted-foreground">{label}</div>
  </div>
);

/** past quizzes: totals, a score chart per quiz, the countries missed most, every run */
export function HistoryTab({onPractice,onOpenDaily}:{onPractice:(topic:Topic,countries:string[])=>void;onOpenDaily:(day:number)=>void}){
  const [topic,setTopic]=useState<Topic>("capitals");
  const all=useHistory();
  const runs=all.filter(r=>r.cn!==US&&topicOf(r.kind)===topic)   /* the US states are an extra, kept out of the world's history */;
  const keys=quizKeys(runs);
  const [picked,setPicked]=useState<string|null>(null);
  const key=keys.some(([k])=>k===picked)?picked!:keys[0]?.[0];
  const [shown,setShown]=useState(PAGE);
  const s=summary(runs);
  const missed=oftenMissed(runs);

  const toggle=(
    <div className="mb-3">
      <Seg full label="Capitals or flags" value={topic} onChange={t=>{setTopic(t);setPicked(null);setShown(PAGE)}}
        options={[{value:"capitals" as Topic,label:"Capitals"},{value:"flags" as Topic,label:"Flags"}]}/>
    </div>
  );

  const daily=topic==="capitals"&&<DailyHistory onOpenDaily={onOpenDaily}/>;

  if(!runs.length){
    return(
      <>
        {toggle}
        {daily}
        <p className="mt-6 text-center text-sm text-muted-foreground">
          No {topic==="flags"?"flag ":""}quizzes yet. Finish a quiz and it shows up here.
        </p>
      </>
    );
  }

  // group the visible runs by day
  const groups:{day:string;runs:QuizRun[]}[]=[];
  for(const r of runs.slice(0,shown)){
    const d=when(r.at);
    if(groups.at(-1)?.day===d)groups.at(-1)!.runs.push(r);else groups.push({day:d,runs:[r]});
  }

  return(
    <>
      {toggle}
      {daily&&<div className="mb-4">{daily}</div>}
      <div className="grid grid-cols-3 gap-2">
        <Stat n={String(s.played)} label={s.played===1?"Quiz":"Quizzes"}/>
        <Stat n={`${s.avg}%`} label="Average"/>
        <Stat n={`${s.best}%`} label="Best"/>
      </div>

      <div className="p-sec">
        <div className="lbl">Score over time</div>
        {keys.length>1&&(
          <select aria-label="Which quiz" className="mb-2 !py-2 !text-sm" value={key} onChange={e=>setPicked(e.target.value)}>
            {keys.map(([k,label])=><option key={k} value={k}>{label}</option>)}
          </select>
        )}
        {keys.length===1&&<div className="mb-2 text-[13px] font-semibold">{keys[0][1]}</div>}
        <ScoreChart runs={runsFor(runs,key)}/>
      </div>

      {missed.length>0&&(
        <div className="p-sec">
          <div className="lbl">Often missed</div>
          <ul className="m-0 grid list-none gap-1.5 p-0">
            {missed.map(({k,count})=>(
              <li key={k} className="flex items-center gap-2 text-[13px]">
                {topic==="flags"&&<FlagImg k={k} alt="" className="w-7 shrink-0 rounded-sm"/>}
                <span className="min-w-0 flex-1 truncate">
                  <b className="font-semibold">{k}</b>
                  {topic==="capitals"&&dataByName[k]&&<span className="text-muted-foreground"> · {dataByName[k].c}</span>}
                </span>
                <span className="text-xs tabular-nums text-muted-foreground">×{count}</span>
              </li>
            ))}
          </ul>
          <Button type="button" size="sm" className="mt-3 w-full" onClick={()=>onPractice(topic,missed.map(m=>m.k))}>
            Practice these ({missed.length})
          </Button>
        </div>
      )}

      <div className="p-sec">
        <div className="lbl">All quizzes</div>
        {groups.map(g=>(
          <div key={g.day} className="mb-3 last:mb-0">
            <div className="mb-1.5 text-[11px] font-semibold text-muted-foreground">{g.day}</div>
            <ul className="m-0 grid list-none gap-2 p-0">
              {g.runs.map(r=>(
                <li key={r.at} className="grid grid-cols-[1fr_auto] items-baseline gap-x-3">
                  <span className="truncate text-[13px] font-semibold">{r.cn} · {KIND_NAME[r.kind]}</span>
                  <span className="text-[13px] font-semibold tabular-nums">{pctOf(r)}%</span>
                  <span className="text-xs text-muted-foreground">{r.reason==="giveup"?"Ended early":r.reason==="time"?"Time's up":"Finished"}{r.hard?" · Hard":""}</span>
                  <span className="text-xs tabular-nums text-muted-foreground">{r.ok}/{r.n} · {fmtTime(r.sec)}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
        {runs.length>shown&&(
          <Button type="button" variant="outline" size="sm" className="mt-3 w-full" onClick={()=>setShown(n=>n+PAGE)}>Show more</Button>
        )}
      </div>
    </>
  );
}
