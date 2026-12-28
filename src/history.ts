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
  /** countries answered wrong or skipped (runs saved before 27 Dec 2026 also list the ones not reached) */
  missed:string[];
  /** find on the map only: what was shown. World runs saved before the choice existed have none: they showed the name */
  prompt?:"capital"|"state";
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

/** what a find quiz showed; undefined for the typed quizzes */
const promptOf=(r:Pick<QuizRun,"kind"|"prompt">)=>r.kind==="find"?r.prompt??"state":undefined;

/** runs are comparable when they are the same quiz: same place, kind, size, hard mode and prompt */
const same=(a:Pick<QuizRun,"cn"|"kind"|"n"|"hard"|"prompt">,b:Pick<QuizRun,"cn"|"kind"|"n"|"hard"|"prompt">)=>
  a.cn===b.cn&&a.kind===b.kind&&a.n===b.n&&a.hard===b.hard&&promptOf(a)===promptOf(b);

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
    missed:r.items.filter(i=>i.status==="bad").map(i=>i.k),
    ...(r.cfg.kind==="find"?{prompt:r.cfg.prompt??"capital"}:{}),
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

/** add runs from a restored backup, newest first and never twice; returns how many of them were new and kept */
export function mergeHistory(more:readonly QuizRun[]):number{
  const id=(r:QuizRun)=>`${r.at}|${quizKey(r)}`;
  const have=new Set(runs.map(id));
  const fresh=more.filter(r=>!have.has(id(r))&&!!have.add(id(r)));
  if(!fresh.length)return 0;
  runs=[...runs,...fresh].sort((a,b)=>b.at-a.at).slice(0,MAX_RUNS);
  save();emit();
  return fresh.filter(r=>runs.includes(r)).length;
}

/* ---------- summaries for the History tab (pure: pass the runs in) ---------- */

export const pctOf=(r:Pick<QuizRun,"ok"|"n">)=>r.n?Math.round(r.ok/r.n*100):0;
export const KIND_NAME:Record<QuizKind,string>={find:"Find the country",capital:"Name the capital",flag:"Name the flag"};

/** one id per distinct quiz (the runs `compare` treats as the same) */
export const quizKey=(r:Pick<QuizRun,"cn"|"kind"|"n"|"hard"|"prompt">)=>`${r.cn}|${r.kind}|${r.n}|${r.hard?1:0}${promptOf(r)==="capital"?"|capital":""}`;
export const quizLabel=(r:Pick<QuizRun,"cn"|"kind"|"n"|"hard"|"prompt">)=>
  `${r.cn} · ${KIND_NAME[r.kind]} (${r.n})${promptOf(r)==="capital"?" · By capital":""}${r.hard?" · Hard":""}`;

/** the distinct quizzes played, most recently played first: [key, label] */
export function quizKeys(list:readonly QuizRun[]):[string,string][]{
  const seen=new Map<string,string>();
  for(const r of list){const k=quizKey(r);if(!seen.has(k))seen.set(k,quizLabel(r))}
  return [...seen];
}

/** the last `max` runs of one quiz, oldest first (the order a chart reads) */
export const runsFor=(list:readonly QuizRun[],key:string,max=20)=>
  list.filter(r=>quizKey(r)===key).slice(0,max).reverse();

/** quizzes played, average and best score */
export function summary(list:readonly QuizRun[]){
  if(!list.length)return{played:0,avg:0,best:0};
  const p=list.map(pctOf);
  return{played:list.length,avg:Math.round(p.reduce((a,b)=>a+b,0)/p.length),best:Math.max(...p)};
}

/** the countries missed most often, ties broken by the most recent miss */
export function oftenMissed(list:readonly QuizRun[],n=8):{k:string;count:number}[]{
  const count=new Map<string,number>(),last=new Map<string,number>();
  list.forEach((r,i)=>{for(const k of r.missed){count.set(k,(count.get(k)??0)+1);if(!last.has(k))last.set(k,i)}});
  return [...count].sort((a,b)=>b[1]-a[1]||last.get(a[0])!-last.get(b[0])!).slice(0,n).map(([k,c])=>({k,count:c}));
}

export const getHistory=():readonly QuizRun[]=>runs;
export function clearHistory(){runs=[];save();emit()}

const subscribe=(cb:()=>void)=>{listeners.add(cb);return()=>{listeners.delete(cb)}};
export const useHistory=():readonly QuizRun[]=>useSyncExternalStore(subscribe,getHistory);
