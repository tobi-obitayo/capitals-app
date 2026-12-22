import {useSyncExternalStore} from "react";
import {type Scope} from "./data";
import {countriesIn,getSettings,subscribeSettings} from "./sets";
import {withFlags} from "./flags";

/**
 * Per-country level: 0 new, 1 learning, 2-3 mastered. Saved in localStorage.
 * Capitals and flags are learned separately, each with its own levels (a country you know the capital of
 * is not automatically a country whose flag you know). Everything defaults to capitals.
 * US states have their own levels too ("states"): they never count towards the world, and Georgia the state is not Georgia the country.
 */
export type Topic="capitals"|"flags"|"states";
const KEYS:Record<Topic,string>={capitals:"capitals.progress.v1",flags:"capitals.flagprogress.v1",states:"capitals.usprogress.v1"};
const load=(key:string):Record<string,number>=>{
  try{
    const raw=JSON.parse(localStorage.getItem(key)||"{}");
    return raw&&typeof raw==="object"?raw:{};
  }catch{return {}}
};
const prog:Record<Topic,Record<string,number>>={capitals:load(KEYS.capitals),flags:load(KEYS.flags),states:load(KEYS.states)};

let version=0;
const listeners=new Set<()=>void>();
const emit=()=>{version++;listeners.forEach(l=>l())};
const save=(t:Topic)=>{try{localStorage.setItem(KEYS[t],JSON.stringify(prog[t]))}catch{/* ignore */}};

export const subscribeProgress=(cb:()=>void)=>{listeners.add(cb);return()=>{listeners.delete(cb)}};

export const lvl=(k:string,t:Topic="capitals")=>prog[t][k]||0;
export const isMastered=(k:string,t:Topic="capitals")=>lvl(k,t)>=2;

export function record(k:string,ok:boolean,t:Topic="capitals"){
  prog[t][k]=ok?Math.min(3,lvl(k,t)+1):Math.max(0,lvl(k,t)-1);
  save(t);emit();
}
/** wipes every topic: "Reset all progress" means all of it */
export function resetProgress(){prog.capitals={};prog.flags={};prog.states={};save("capitals");save("flags");save("states");emit()}
/** raise levels from a restored backup (never lowers one); returns how many countries changed. Callers pass only known country names. */
export function mergeProgress(levels:ReadonlyMap<string,number>,t:Topic="capitals"):number{
  let n=0;
  for(const[k,v] of levels)if(v>lvl(k,t)){prog[t][k]=Math.min(3,v);n++}
  if(n){save(t);emit()}
  return n;
}

/** the countries a topic drills in a scope (flags skip the two states that have no flag of their own) */
const itemsFor=(cn:Scope,t:Topic)=>t==="flags"?withFlags(countriesIn(cn)):countriesIn(cn);

export function stats(cn:Scope,t:Topic="capitals"){
  const a=itemsFor(cn,t);
  const mastered=a.filter(d=>isMastered(d.k,t)).length;
  const learning=a.filter(d=>lvl(d.k,t)===1).length;
  const frac=a.length?a.reduce((s,d)=>s+lvl(d.k,t)/3,0)/a.length:0;
  return{total:a.length,mastered,learning,frac};
}
export function overall(t:Topic="capitals"){
  const a=itemsFor("World",t);
  const mastered=a.filter(d=>isMastered(d.k,t)).length;
  const learning=a.filter(d=>lvl(d.k,t)===1).length;
  return{total:a.length,mastered,learning};
}

/** re-render when progress or the country settings change (both change the numbers) */
const SET_CODE={un:0,obs:1,all:2} as const;
const snapshot=()=>{const st=getSettings();return version*8+SET_CODE[st.set]*2+(st.cross?1:0)};
const subscribe=(cb:()=>void)=>{listeners.add(cb);const off=subscribeSettings(cb);return()=>{listeners.delete(cb);off()}};
export function useProgress():number{
  return useSyncExternalStore(subscribe,snapshot);
}
