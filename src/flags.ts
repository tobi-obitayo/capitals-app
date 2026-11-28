import codes from "./flagcodes.json";
import type {Country} from "./data";
import {shuffle} from "./util";

/**
 * Flag images. The SVGs are copied (and optimised) from the `flag-icons` package into src/assets/flags by
 * `npm run flags`. `?no-inline` keeps every flag a separate hashed file (Vite would otherwise inline the
 * small ones into the JS as base64), so they cost no JS and are cached for good once seen.
 */
const URLS=import.meta.glob<string>("./assets/flags/*.svg",{query:"?no-inline",import:"default",eager:true});
const CODES=codes as Record<string,string>;

export const flagCode=(k:string):string|undefined=>CODES[k];
export const flagUrl=(k:string):string|undefined=>{
  const c=CODES[k];
  return c?URLS[`./assets/flags/${c}.svg`]:undefined;
};
export const hasFlag=(k:string)=>flagUrl(k)!==undefined;
/** the countries a flag drill can use (Somaliland and Northern Cyprus have no flag of their own) */
export const withFlags=(a:readonly Country[])=>a.filter(d=>hasFlag(d.k));

/* ---- loading: fetch and decode ahead of the card so it appears already painted ---- */

const ready=new Set<string>();          // urls decoded in this session
const pending=new Map<string,Promise<void>>();   // kept so a preloaded image is not garbage collected mid-flight

export const isFlagReady=(k:string)=>{const u=flagUrl(k);return !!u&&ready.has(u)};
export const markFlagReady=(url:string)=>{ready.add(url)};

function preloadOne(k:string,priority:"high"|"low"|"auto"):Promise<void>{
  const url=flagUrl(k);
  if(!url||typeof Image==="undefined")return Promise.resolve();
  const have=pending.get(url);
  if(have)return have;
  const img=new Image();
  (img as HTMLImageElement&{fetchPriority:string}).fetchPriority=priority;
  img.decoding="async";
  img.src=url;
  const p=(typeof img.decode==="function"?img.decode():Promise.resolve())
    .then(()=>{ready.add(url)})
    .catch(()=>{pending.delete(url)});     // a failed one can be tried again later
  pending.set(url,p);
  return p;
}

/** the next few flags of a run, at normal priority */
export function preloadFlags(items:readonly (string|Country)[],count=4){
  for(const it of items.slice(0,count))void preloadOne(typeof it==="string"?it:it.k,"auto");
}

/** a whole batch, a few at a time while the browser is idle and at low priority, so it never competes with the screen the player is on */
export function warmFlags(items:readonly (string|Country)[]):()=>void{
  const names=items.map(it=>typeof it==="string"?it:it.k);
  let i=0,stopped=false;
  /** run `cb` when the browser is idle (Safari has no requestIdleCallback: a short timer does) */
  const idle=(cb:()=>void):(()=>void)=>{
    if(typeof window.requestIdleCallback==="function"){
      const h=window.requestIdleCallback(cb,{timeout:1500});
      return()=>window.cancelIdleCallback(h);
    }
    const h=window.setTimeout(cb,150);
    return()=>window.clearTimeout(h);
  };
  let cancel=()=>{};
  const step=()=>{
    if(stopped||i>=names.length)return;
    for(const n of names.slice(i,i+4))void preloadOne(n,"low");
    i+=4;
    cancel=idle(step);
  };
  cancel=idle(step);
  return()=>{stopped=true;cancel()};
}

/* ---- distractors: wrong answers that really look like the right one ---- */

/** flags people mix up; wrong options are drawn from the group of the right answer first */
export const LOOKALIKES:string[][]=[
  ["Chad","Romania","Andorra","Moldova"],
  ["Indonesia","Monaco","Poland"],
  ["Ireland","Côte d'Ivoire","Italy","Mexico","Hungary"],
  ["Norway","Iceland","Denmark","Finland","Sweden"],
  ["Netherlands","Luxembourg","Russia","Slovenia","Slovakia","Serbia","Croatia"],
  ["Australia","New Zealand","Fiji","Tuvalu"],
  ["Mali","Guinea","Senegal","Ghana","Cameroon","Bolivia","Burkina Faso"],
  ["Venezuela","Colombia","Ecuador"],
  ["Yemen","Egypt","Syria","Iraq","Sudan"],
  ["Bangladesh","Japan","Palau"],
  ["Turkey","Tunisia","Algeria","Pakistan"],
  ["United States","Liberia","Malaysia","Cuba"],
  ["Austria","Latvia","Lebanon","Peru"],
  ["Argentina","Uruguay","Honduras","Nicaragua","El Salvador","Guatemala"],
  ["Belgium","Germany","Uganda","Lithuania"],
  ["Jordan","Palestine","Kuwait","United Arab Emirates"],
  ["Sierra Leone","Gabon","Lesotho","Bulgaria"],
  ["Czechia","Philippines","Thailand","Costa Rica"],
  ["Estonia","Botswana","Honduras"],
  ["Ethiopia","Benin","Guinea","Bolivia"],
  ["Slovakia","Slovenia","Russia","Serbia"],
  ["Rep. of the Congo","DR Congo","Mozambique","Zimbabwe"],
];

/**
 * `n` wrong answers for `c`: up to two look-alikes (from anywhere in `pool`), the rest from the same continent,
 * and anything else from the pool if the continent runs short.
 */
export function flagDistractors(c:Country,pool:readonly Country[],n=3):Country[]{
  const byName=new Map(pool.map(d=>[d.k,d]));
  const similar=shuffle(LOOKALIKES.filter(g=>g.includes(c.k)).flat())
    .filter((k,i,a)=>k!==c.k&&a.indexOf(k)===i&&byName.has(k))
    .map(k=>byName.get(k)!);
  const out:Country[]=similar.slice(0,Math.min(2,n));
  const taken=()=>new Set([c.k,...out.map(d=>d.k)]);
  for(const d of shuffle(pool.filter(d=>d.cn===c.cn))){
    if(out.length>=n)break;
    if(!taken().has(d.k))out.push(d);
  }
  for(const d of shuffle(pool)){
    if(out.length>=n)break;
    if(!taken().has(d.k))out.push(d);
  }
  return out;
}
