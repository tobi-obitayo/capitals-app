import {useSyncExternalStore} from "react";
import {geoContains,geoDistance} from "d3";
import type {Geometry,Position} from "geojson";
import type {Shape} from "./geo";
import {THEMES,THEME_NAMES,TIERS,TIER_OF,type DailyTier,type ThemeName} from "./dailyTiers";

/**
 * Daily Capitals: five capitals a day, easy to hard, the same for everyone. The puzzle comes from
 * the date alone, with no server, and results are kept in localStorage (src/compare.ts compares scores anonymously). Everything here is pure except the store at the bottom.
 */

/* ---------- day numbers ---------- */

/** puzzle #1 is played on this local date (a Monday) */
export const LAUNCH_DATE:readonly [year:number,month:number,day:number]=[2026,12,13];
const DAY_MS=86_400_000;
const LAUNCH_UTC=Date.UTC(LAUNCH_DATE[0],LAUNCH_DATE[1]-1,LAUNCH_DATE[2]);

/** the puzzle number for a moment: it changes at local midnight (DST-safe: compares calendar dates) */
export function dayNumber(date:Date=new Date()):number{
  return Math.round((Date.UTC(date.getFullYear(),date.getMonth(),date.getDate())-LAUNCH_UTC)/DAY_MS)+1;
}
/** local midnight at the start of puzzle `day` */
export const dateOf=(day:number):Date=>new Date(LAUNCH_DATE[0],LAUNCH_DATE[1]-1,LAUNCH_DATE[2]+day-1);

const weekdayOf=(day:number)=>dateOf(day).getDay();
export const isSunday=(day:number)=>weekdayOf(day)===0;
/** how many Sundays fall on puzzles 1..day */
function sundaysThrough(day:number):number{
  const first=(7-weekdayOf(1))%7+1;
  return day>=first?Math.floor((day-first)/7)+1:0;
}

/* ---------- seeded randomness ---------- */

/** mulberry32: a tiny seeded PRNG, returns floats in [0,1) */
export function mulberry32(seed:number):()=>number{
  let a=seed>>>0;
  return()=>{
    a=(a+0x6D2B79F5)>>>0;
    let t=a;
    t=Math.imul(t^(t>>>15),t|1);
    t^=t+Math.imul(t^(t>>>7),t|61);
    return((t^(t>>>14))>>>0)/4294967296;
  };
}
/** a fixed seed from a few small integers */
const seedOf=(...n:number[])=>n.reduce((h,x)=>Math.imul(h^(x+0x9E3779B9),0x85EBCA6B)>>>0,0x1234567);

function shuffled<T>(list:readonly T[],seed:number):T[]{
  const a=[...list],r=mulberry32(seed);
  for(let i=a.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]]}
  return a;
}

/* ---------- the puzzle ---------- */

export interface DailyRoundSpec{k:string;tier:DailyTier}
export interface Puzzle{
  day:number;
  /** set on Sundays */
  theme:ThemeName|null;
  /** five countries, easiest first */
  rounds:DailyRoundSpec[];
}
export const ROUNDS=5;
export const MAX_POINTS=1000;
export const MAX_TOTAL=ROUNDS*MAX_POINTS;
const TIER_LIST=[1,2,3,4,5] as const;

/** each tier's order for one cycle; a new cycle never starts with the country the last one ended on */
const permCache=new Map<string,string[]>();
function tierPerm(t:DailyTier,cycle:number):string[]{
  const key=`${t}:${cycle}`;
  let p=permCache.get(key);
  if(!p){
    p=shuffled(TIERS[t],seedOf(1,t,cycle));
    if(cycle>0&&p.length>1&&p[0]===tierPerm(t,cycle-1).at(-1))[p[0],p[1]]=[p[1],p[0]];
    permCache.set(key,p);
  }
  return p;
}

/** Sunday: the theme's countries bucketed by tier; each round takes its own tier or the nearest one with any left (ties: the easier) */
function themedRounds(theme:ThemeName,seed:number):DailyRoundSpec[]{
  const buckets=new Map<DailyTier,string[]>(TIER_LIST.map(t=>[t,shuffled(THEMES[theme].filter(k=>TIER_OF[k]===t),seedOf(seed,t))]));
  const rounds:DailyRoundSpec[]=[];
  for(const want of TIER_LIST){
    const order=[...TIER_LIST].sort((a,b)=>Math.abs(a-want)-Math.abs(b-want)||a-b);
    const t=order.find(t=>buckets.get(t)!.length);
    if(t)rounds.push({k:buckets.get(t)!.shift()!,tier:t});
  }
  return rounds.sort((a,b)=>a.tier-b.tier);
}

/** the five countries for puzzle `day` (UN members only, whatever the player's country settings) */
export function puzzleFor(day:number):Puzzle{
  if(isSunday(day)){
    const n=sundaysThrough(day)-1;
    const theme=THEME_NAMES[n%THEME_NAMES.length];
    return{day,theme,rounds:themedRounds(theme,seedOf(2,n))};
  }
  /** weekdays only, so Sundays don't use up countries */
  const i=day-1-sundaysThrough(day);
  return{day,theme:null,rounds:TIER_LIST.map(t=>{
    const n=TIERS[t].length,cycle=Math.floor(i/n);
    return{k:tierPerm(t,cycle)[i-cycle*n],tier:t};
  })};
}

/* ---------- scoring ---------- */

/** 1000 inside the country, otherwise 900·e^(−km/1000), rounded */
export const points=(km:number,inside:boolean)=>inside?MAX_POINTS:Math.round(900*Math.exp(-km/1000));

const EARTH_KM=6371;
function eachVertex(g:Geometry,f:(p:Position)=>void){
  switch(g.type){
    case "Point":f(g.coordinates);break;
    case "MultiPoint":case "LineString":g.coordinates.forEach(f);break;
    case "MultiLineString":case "Polygon":g.coordinates.forEach(r=>r.forEach(f));break;
    case "MultiPolygon":g.coordinates.forEach(p=>p.forEach(r=>r.forEach(f)));break;
    case "GeometryCollection":g.geometries.forEach(c=>eachVertex(c,f));break;
  }
}
/** the nearest vertex of the country's outline to a [lon, lat] point and the great-circle km to it (0, and no point, inside it) */
export function nearestPoint(lonLat:[number,number],shape:Pick<Shape,"feat">):{km:number;at:[number,number]|null}{
  if(geoContains(shape.feat as any,lonLat))return{km:0,at:null};
  let best=Infinity,at:[number,number]|null=null;
  eachVertex(shape.feat.geometry,p=>{const d=geoDistance(lonLat,p as [number,number]);if(d<best){best=d;at=[p[0],p[1]]}});
  return{km:best*EARTH_KM,at};
}
/** great-circle km from a [lon, lat] point to the nearest vertex of the country's outline (0 inside it) */
export const kmToCountry=(lonLat:[number,number],shape:Pick<Shape,"feat">):number=>nearestPoint(lonLat,shape).km;

/* ---------- the store (capitals.daily.v1) ---------- */

export interface DailyRound{
  k:string;
  /** where the player tapped, [lon, lat], or null if they gave up / ran out of time */
  tapped:[number,number]|null;
  km:number;
  pts:number;
}
export interface DailyRecord{
  rounds:DailyRound[];
  /** sum of the five rounds' points */
  total:number;
  /** seconds taken */
  sec:number;
  /** finished at (ms since epoch) */
  at:number;
}
export type DailyStore=Readonly<Record<number,DailyRecord>>;

const KEY="capitals.daily.v1";
const validRound=(r:unknown):r is DailyRound=>{
  const x=r as DailyRound;
  return !!x&&typeof x==="object"&&typeof x.k==="string"&&typeof x.km==="number"&&typeof x.pts==="number";
};
const validRecord=(r:unknown):r is DailyRecord=>{
  const x=r as DailyRecord;
  return !!x&&typeof x==="object"&&Array.isArray(x.rounds)&&x.rounds.every(validRound)
    &&typeof x.total==="number"&&typeof x.sec==="number"&&typeof x.at==="number";
};
/** results saved before the bonus round was dropped carry it as `bonus`: those days lose it on load */
let hadBonus=false;
const withoutBonus=(r:DailyRecord):DailyRecord=>{
  if(!("bonus" in r))return r;
  hadBonus=true;
  const {bonus:_,...rest}=r as DailyRecord&{bonus?:unknown};
  return rest;
};
const load=():DailyStore=>{
  try{
    const raw=JSON.parse(localStorage.getItem(KEY)||"{}");
    if(!raw||typeof raw!=="object"||Array.isArray(raw))return{};
    return Object.fromEntries(Object.entries(raw as Record<string,unknown>)
      .filter(([d,r])=>Number.isInteger(Number(d))&&validRecord(r))
      .map(([d,r])=>[d,withoutBonus(r as DailyRecord)])) as DailyStore;
  }catch{return{}}
};
let store:DailyStore=load();

const listeners=new Set<()=>void>();
const persist=()=>{try{localStorage.setItem(KEY,JSON.stringify(store))}catch{/* ignore */}};
if(hadBonus)persist();   // write the cleaned results back, so the bonus rounds are gone from storage too
const emit=()=>listeners.forEach(l=>l());

/** save (or replace) the result for puzzle `day` */
export function saveDaily(day:number,rec:DailyRecord){
  store={...store,[day]:rec};
  persist();emit();
}
/** the result for one puzzle, or null if it hasn't been played */
export const getDaily=(day:number):DailyRecord|null=>store[day]??null;
/** every saved result, keyed by puzzle number */
export const getDailyAll=():DailyStore=>store;
/** add results from a restored backup; a day played in both places keeps the first go. Returns how many days were new */
export function mergeDaily(more:DailyStore):number{
  const next={...store};
  let added=0,changed=false;
  for(const [d,rec] of Object.entries(more)){
    const day=+d,here=next[day];
    if(here&&here.at<=rec.at)continue;
    if(!here)added++;
    (next as Record<number,DailyRecord>)[day]=rec;changed=true;
  }
  if(changed){store=next;persist();emit()}
  return added;
}
export function clearDaily(){store={};persist();emit()}

const subscribe=(cb:()=>void)=>{listeners.add(cb);return()=>{listeners.delete(cb)}};
/** the saved result for `day` (re-renders when it's saved) */
export const useDaily=(day:number):DailyRecord|null=>useSyncExternalStore(subscribe,()=>getDaily(day));
/** every saved result */
export const useDailyAll=():DailyStore=>useSyncExternalStore(subscribe,getDailyAll);

/* ---------- streak and sharing ---------- */

/** consecutive days played up to `today`; until today is played, yesterday's streak still stands */
export function streak(today:number,played:DailyStore=store):number{
  let d=played[today]?today:today-1,n=0;
  while(played[d]){n++;d--}
  return n;
}

/** 🟩 inside the country · 🟨 500+ points · 🟥 under 500 */
export const roundEmoji=(r:Pick<DailyRound,"pts">)=>r.pts>=MAX_POINTS?"🟩":r.pts>=500?"🟨":"🟥";

const fmt=(n:number)=>n.toLocaleString("en-US");
/** the Daily's own page (its link preview is the Daily card), with the scheme so messaging apps make it tappable */
export const SHARE_URL="https://learncapitals.vercel.app/daily";

/**
 * Daily Capitals #12 · 3,840 / 5,000 · Islands
 * 🟩🟩🟨🟩🟥
 * 🔥 5 day streak
 * https://learncapitals.vercel.app/daily
 */
export function shareText(day:number,rec:DailyRecord,days:number=streak(day)):string{
  const theme=puzzleFor(day).theme;
  return[
    `Daily Capitals #${day} · ${fmt(rec.total)} / ${fmt(MAX_TOTAL)}${theme?` · ${theme}`:""}`,
    rec.rounds.map(roundEmoji).join(""),
    `🔥 ${days} day streak`,
    SHARE_URL,
  ].join("\n");
}

/* ---------- a puzzle in progress (capitals.dailyrun.v1) ---------- */

/**
 * The rounds played so far today, saved after every answer, so leaving halfway and coming back resumes where
 * the player left off instead of starting over with the answers already seen.
 */
export interface DailyRun{
  day:number;
  /** the countries in play order, fixed when the run starts */
  keys:string[];
  rounds:DailyRound[];
  /** seconds played before the current sitting */
  sec:number;
}
const RUN_KEY="capitals.dailyrun.v1";
const validRun=(r:unknown):r is DailyRun=>{
  const x=r as DailyRun;
  return !!x&&typeof x==="object"&&Number.isInteger(x.day)&&Array.isArray(x.keys)&&x.keys.every(k=>typeof k==="string")
    &&Array.isArray(x.rounds)&&x.rounds.every(validRound)&&typeof x.sec==="number";
};
/** the saved run for `day`, or null (a run from another day is ignored) */
export function getRun(day:number):DailyRun|null{
  try{
    const r=JSON.parse(localStorage.getItem(RUN_KEY)||"null");
    return validRun(r)&&r.day===day?r:null;
  }catch{return null}
}
export function saveRun(run:DailyRun){try{localStorage.setItem(RUN_KEY,JSON.stringify(run))}catch{/* ignore */}}
export function clearRun(){try{localStorage.removeItem(RUN_KEY)}catch{/* ignore */}}
