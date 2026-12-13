import {useMemo,useRef} from "react";
import {dataByName} from "../data";
import {bonusFor,puzzleFor,ROUNDS,saveDaily,type DailyRecord,type DailyRound} from "../daily";
import {DEFAULT_CFG,type QuizCfg} from "../quiz";
import {FindQuiz} from "./FindQuiz";

/** no time limit; one tap per round is built into the daily mode */
const CFG:QuizCfg={...DEFAULT_CFG,kind:"find",timerOn:false,hard:false};

/**
 * Plays puzzle `day` on the world map: five capitals easy to hard, then the personal bonus round if there is one.
 * The result is saved when the last round is done; leaving early saves nothing.
 */
export function DailyGame({day,onDone,onExit}:{day:number;onDone:(rec:DailyRecord)=>void;onExit:()=>void}){
  const {items,hasBonus}=useMemo(()=>{
    const p=puzzleFor(day),b=bonusFor(day);
    const bonus=b&&dataByName[b]?.tier==="un"?b:null;   // the world map is drawn with UN members named
    const list=[...p.rounds.map(r=>r.k),...(bonus?[bonus]:[])].map(k=>dataByName[k]).filter(Boolean);
    return{items:list,hasBonus:list.length>ROUNDS};
  },[day]);
  const rounds=useRef<DailyRound[]>([]);

  return(
    <FindQuiz cn="World" cfg={CFG} items={items}
      daily={{
        kicker:i=>i<ROUNDS?"Capital":"Bonus · missed before",
        scored:i=>i<ROUNDS,
        onRound:(i,r)=>{rounds.current[i]=r},
      }}
      onFinish={res=>{
        const main=rounds.current.slice(0,ROUNDS);
        const rec:DailyRecord={
          rounds:main,
          ...(hasBonus&&rounds.current[ROUNDS]?{bonus:rounds.current[ROUNDS]}:{}),
          total:main.reduce((s,r)=>s+r.pts,0),
          sec:Math.round(res.elapsed),
          at:Date.now(),
        };
        saveDaily(day,rec);
        onDone(rec);
      }}
      onExit={onExit}/>
  );
}
