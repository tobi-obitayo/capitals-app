import {useSyncExternalStore} from "react";
import {score,type QuizKind,type QuizResult} from "./quiz";
import type {Scope} from "./data";
import type {Topic} from "./progress";

/**
 * Quiz history: one small record per finished quiz, newest first, saved in localStorage.
 * Like progress it never leaves the browser. It keeps the last MAX_RUNS runs and only what later features
 * need (score, time, which countries were missed), not every answer.
 */
export interface QuizRun{
  /** finished at (ms since epoch) */
  at:number;
  cn:Scope;
  kind:QuizKind;
  /** how many questions the quiz had, and how many were right */
  n:number;
  ok:number;
  /** time taken (seconds) */
  sec:number;
  reason:QuizResult["reason"];
  hard:boolean;
  /** countries answered wrong or not reached */
  missed:string[];
}

const KEY="capitals.history.v1";
export const MAX_RUNS=100;

const valid=(r:unknown):r is QuizRun=>{
  const x=r as QuizRun;
  return !!x&&typeof x==="object"&&typeof x.at==="number"&&typeof x.cn==="string"&&typeof x.kind==="string"
    &&typeof x.n==="number"&&typeof x.ok==="number"&&typeof x.sec==="number"&&Array.isArray(x.missed);
};
const load=():QuizRun[]=>{
  try{
    const raw=JSON.parse(localStorage.getItem(KEY)||"[]");
    return Array.isArray(raw)?raw.filter(valid).slice(0,MAX_RUNS):[];
  }catch{return []}
};
let runs:QuizRun[]=load();

const listeners=new Set<()=>void>();
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(runs))}catch{/* ignore */}};
const emit=()=>listeners.forEach(l=>l());

export const topicOf=(kind:QuizKind):Topic=>kind==="flag"?"flags":"capitals";

/** runs are comparable when they are the same quiz: same place, kind, size and hard mode */
const same=(a:Pick<QuizRun,"cn"|"kind"|"n"|"hard">,b:Pick<QuizRun,"cn"|"kind"|"n"|"hard">)=>
  a.cn===b.cn&&a.kind===b.kind&&a.n===b.n&&a.hard===b.hard;

/** better = more right, then faster */
const better=(a:QuizRun,b:QuizRun)=>a.ok!==b.ok?a.ok>b.ok:a.sec<b.sec;

export interface Comparison{
  /** the last time this same quiz was played, if ever */
  prev:QuizRun|null;
  /** the best earlier run of this same quiz, if any */
  best:QuizRun|null;
  /** this run beat every earlier one (false on the first ever run) */
  newBest:boolean;
}

/** how a run stands against the earlier runs of the same quiz (pure: pass the history to compare with) */
export function compare(run:QuizRun,earlier:readonly QuizRun[]):Comparison{
  const mine=earlier.filter(r=>same(r,run));
  const best=mine.reduce<QuizRun|null>((b,r)=>!b||better(r,b)?r:b,null);
  return{prev:mine[0]??null,best,newBest:!!best&&better(run,best)};
}

export function toRun(r:QuizResult,at=Date.now()):QuizRun{
  const {ok,total}=score(r);
  return{
    at,cn:r.cn,kind:r.cfg.kind,n:total,ok,sec:Math.round(r.elapsed*10)/10,reason:r.reason,
    hard:r.cfg.kind==="find"&&r.cfg.hard,
    missed:r.items.filter(i=>i.status!=="ok").map(i=>i.k),
  };
}

/** save a finished quiz; returns how it compares with earlier runs of the same quiz */
export function recordRun(r:QuizResult,at=Date.now()):Comparison{
  const run=toRun(r,at);
  const cmp=compare(run,runs);
  runs=[run,...runs].slice(0,MAX_RUNS);
  save();emit();
  return cmp;
}

export const getHistory=():readonly QuizRun[]=>runs;
export function clearHistory(){runs=[];save();emit()}

const subscribe=(cb:()=>void)=>{listeners.add(cb);return()=>{listeners.delete(cb)}};
export const useHistory=():readonly QuizRun[]=>useSyncExternalStore(subscribe,getHistory);
