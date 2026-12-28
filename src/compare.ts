import {useEffect,useState} from "react";
import {MAX_TOTAL,ROUNDS,type DailyRecord} from "./daily";
import {getSettings,useSettings} from "./sets";

/**
 * "Better than 72% of players" for the Daily (or of all Daily scores, while few have played this one), without accounts. A finished puzzle sends its number and five round scores
 * to /api/daily, once, and gets back how the total compares. Nothing says who sent it. This browser remembers what it has
 * sent; offline, or with the service down, the results simply look as they did before.
 */
export interface Compared{
  /** compared with everyone who finished this puzzle, or with every Daily score so far while this one has few players */
  of:"puzzle"|"all";
  /** how many scores that is */
  count:number;
  /** share of the others this total beats, 0-99 */
  better:number;
  /** share of players who hit each round's capital, 0-100; null when compared with all scores */
  hits:number[]|null;
}

const KEY="capitals.compare.v1";
const KEEP=30;
const PENDING=0,SENT=1;
type Sent=Record<string,number>;
const load=():Sent=>{
  try{const r=JSON.parse(localStorage.getItem(KEY)||"{}");return r&&typeof r==="object"&&!Array.isArray(r)?r:{}}catch{return{}}
};
const mark=(day:number,v:number)=>{
  const all=Object.entries({...load(),[day]:v}).sort((a,b)=>+b[0]-+a[0]).slice(0,KEEP);
  try{localStorage.setItem(KEY,JSON.stringify(Object.fromEntries(all)))}catch{/* ignore */}
};

/** a puzzle was just finished here: it may be counted. Results restored from a backup never are, as they were counted already */
export function queueCompare(day:number){if(!getSettings().compareOff)mark(day,PENDING)}

const pct=(x:unknown):x is number=>typeof x==="number"&&x>=0&&x<=100;
const read=(x:any):Compared|null=>
  x&&(x.of==="puzzle"||x.of==="all")&&typeof x.count==="number"&&pct(x.better)
    &&(x.hits===null||Array.isArray(x.hits)&&x.hits.length===ROUNDS&&x.hits.every(pct))
    ?{of:x.of,count:x.count,better:x.better,hits:x.hits}:null;

/** one request per day at a time: React may run the effect twice, and a result must never be counted twice */
const running=new Map<number,Promise<Compared|null>>();
const known=new Map<number,Compared>();

export function compareDaily(day:number,rec:DailyRecord):Promise<Compared|null>{
  const have=known.get(day);
  if(have)return Promise.resolve(have);
  let p=running.get(day);
  if(!p){
    p=ask(day,rec).then(c=>{if(c)known.set(day,c);return c}).finally(()=>running.delete(day));
    running.set(day,p);
  }
  return p;
}
async function ask(day:number,rec:DailyRecord):Promise<Compared|null>{
  if(rec.rounds.length!==ROUNDS||rec.total>MAX_TOTAL)return null;
  const send=load()[day]===PENDING;
  const signal=AbortSignal.timeout(8000);
  try{
    const r=await (send
      ?fetch("/api/daily",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({day,scores:rec.rounds.map(x=>x.pts)}),credentials:"omit",keepalive:true,signal})
      :fetch(`/api/daily?day=${day}&total=${rec.total}`,{credentials:"omit",signal}));
    // busy or down: it was not counted, so the next look at the results tries again
    if(send&&r.status!==429&&r.status<500)mark(day,SENT);
    return r.ok?read(await r.json()):null;
  }catch(e){
    // no answer in time: it may have been counted, and leaving one out is better than counting it twice
    if(send&&(e as Error).name==="TimeoutError")mark(day,SENT);
    return null;
  }
}

/** how this result compares, or null (not enough players yet, offline, or switched off) */
export function useCompare(day:number,rec:DailyRecord):Compared|null{
  const off=!!useSettings().compareOff;
  const [c,setC]=useState<Compared|null>(()=>known.get(day)??null);
  useEffect(()=>{
    if(off)return;
    let on=true;
    void compareDaily(day,rec).then(x=>{if(on)setC(x)});
    return()=>{on=false};
  },[day,rec,off]);
  return off?null:c;
}
/** tests only */
export const forgetCompared=()=>{known.clear();running.clear()};
