import {useSyncExternalStore} from "react";
import {dataByName,type Country} from "./data";

/**
 * Sets you make yourself ("Horn of Africa", "Islands I keep missing"): a name and a handful of countries.
 * They are optional, never pushed: Learn and Quiz cover everything unless you pick one.
 * A set is just country names, so it works for every topic (capitals, flags, find the country) and in
 * every continent; a drill uses the part of the set that sits inside the map it is opened on.
 * Saved in localStorage; this is not part of the copy code (that is progress only).
 */
export interface CustomSet{id:string;name:string;items:string[]}

const KEY="capitals.customsets.v1";
export const MAX_SETS=30;
export const MAX_NAME=40;

const known=(k:unknown):k is string=>typeof k==="string"&&Object.prototype.hasOwnProperty.call(dataByName,k);

const clean=(raw:unknown):CustomSet[]=>{
  if(!Array.isArray(raw))return[];
  const out:CustomSet[]=[],ids=new Set<string>();
  for(const r of raw){
    if(out.length>=MAX_SETS)break;
    if(!r||typeof r.id!=="string"||!r.id||ids.has(r.id)||!Array.isArray(r.items))continue;
    // only countries we know, once each
    const items=[...new Set((r.items as unknown[]).filter(known))];
    if(!items.length)continue;
    ids.add(r.id);
    out.push({id:r.id,name:typeof r.name==="string"&&r.name.trim()?r.name.trim().slice(0,MAX_NAME):"My set",items});
  }
  return out;
};

const load=()=>{
  try{return clean(JSON.parse(localStorage.getItem(KEY)||"[]"))}catch{return[]}
};

let sets:CustomSet[]=load();
const listeners=new Set<()=>void>();
const commit=(next:CustomSet[])=>{
  sets=next;
  try{localStorage.setItem(KEY,JSON.stringify(sets))}catch{/* ignore */}
  listeners.forEach(l=>l());
};

export const getSets=()=>sets;
export const getSet=(id:string)=>sets.find(s=>s.id===id);
const subscribe=(cb:()=>void)=>{listeners.add(cb);return()=>{listeners.delete(cb)}};
export const useCustomSets=():CustomSet[]=>useSyncExternalStore(subscribe,getSets);

/** create (no id) or update a set; returns its id, or null when it would be empty or there is no room */
export function saveSet(s:{id?:string|null;name:string;items:readonly string[]}):string|null{
  const items=[...new Set(s.items.filter(known))];
  if(!items.length)return null;
  const existing=s.id?getSet(s.id):undefined;
  if(!existing&&sets.length>=MAX_SETS)return null;
  const id=existing?.id??`${Date.now().toString(36)}${Math.random().toString(36).slice(2,6)}`;
  const name=s.name.trim().slice(0,MAX_NAME)||`My set ${existing?sets.indexOf(existing)+1:sets.length+1}`;
  commit(existing?sets.map(x=>x.id===id?{id,name,items}:x):[...sets,{id,name,items}]);
  return id;
}

export function deleteSet(id:string){
  if(getSet(id))commit(sets.filter(s=>s.id!==id));
}

/** the part of a set that is inside `pool` (what a drill on this map and topic covers), or null when the id is unknown or none of it is here */
export function setWithin(id:string,pool:readonly Country[]):Country[]|null{
  const s=getSet(id);
  if(!s)return null;
  const mine=new Set(s.items);
  const hit=pool.filter(d=>mine.has(d.k));
  return hit.length?hit:null;
}
