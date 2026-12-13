import {useEffect,useMemo,useRef} from "react";
import {dataByName} from "../data";
import {bonusFor,clearRun,getRun,puzzleFor,ROUNDS,saveDaily,saveRun,type DailyRecord,type DailyRun} from "../daily";
import {DEFAULT_CFG,type QuizCfg} from "../quiz";
import {FindQuiz} from "./FindQuiz";
import {trackDaily} from "../analytics";

/** no time limit; one tap per round is built into the daily mode */
const CFG:QuizCfg={...DEFAULT_CFG,kind:"find",timerOn:false,hard:false};

/** the countries for puzzle `day`: the five, then the bonus (a UN member, as the world map names only those) */
function startRun(day:number):DailyRun{
  const b=bonusFor(day);
  const bonus=b&&dataByName[b]?.tier==="un"?b:null;
  return{day,keys:[...puzzleFor(day).rounds.map(r=>r.k),...(bonus?[bonus]:[])],rounds:[],sec:0};
}

/**
 * Plays puzzle `day` on the world map: five capitals easy to hard, then the personal bonus round if there is one.
 * Every answer is saved as it is given, so leaving and coming back resumes the same puzzle at the next round.
 */
export function DailyGame({day,onDone,onExit}:{day:number;onDone:(rec:DailyRecord)=>void;onExit:()=>void}){
  const run=useRef<DailyRun>(null!);
  if(!run.current){
    const saved=getRun(day);
    if(!saved)trackDaily({name:"daily_start",day});   // a fresh start, not a "Continue"
    run.current=saved??startRun(day);
  }
  /** time played: earlier sittings plus this one */
  const base=useRef(run.current.sec);
  const started=useRef(performance.now());
  const items=useMemo(()=>run.current.keys.map(k=>dataByName[k]).filter(Boolean),[]);
  const played=()=>base.current+(performance.now()-started.current)/1000;

  const finish=()=>{
    const {rounds}=run.current;
    const main=rounds.slice(0,ROUNDS);
    const rec:DailyRecord={
      rounds:main,
      ...(rounds[ROUNDS]?{bonus:rounds[ROUNDS]}:{}),
      total:main.reduce((s,r)=>s+r.pts,0),
      sec:Math.round(played()),
      at:Date.now(),
    };
    saveDaily(day,rec);
    clearRun();
    trackDaily({name:"daily_complete",day,score:rec.total,passed:main.filter(r=>r.tapped===null).length});
    onDone(rec);
  };
  // closed on the last reveal before seeing the results: every round is answered, so just finish
  const complete=run.current.rounds.length>=items.length;
  useEffect(()=>{if(complete)finish()},[]);   // eslint-disable-line react-hooks/exhaustive-deps
  if(complete)return null;

  return(
    <FindQuiz cn="World" cfg={CFG} items={items}
      daily={{
        kicker:i=>i<ROUNDS?"Capital":"Bonus · missed before",
        scored:i=>i<ROUNDS,
        done:run.current.rounds,
        onRound:(i,r)=>{
          const rounds=[...run.current.rounds];rounds[i]=r;
          saveRun(run.current={...run.current,rounds,sec:Math.round(played())});
        },
      }}
      onFinish={finish}
      onExit={onExit}/>
  );
}
