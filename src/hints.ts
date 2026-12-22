import {useSyncExternalStore} from "react";

/**
 * One-time hints for newcomers: each shows until the player has done the thing it describes, then never again.
 * Whether someone is new is decided once, on their first visit, and remembered. Anyone who already had
 * progress or settings saved by then is not new and sees no hints.
 */
export type HintId="continent"|"find"|"grade";
const KEY="capitals.hints.v1";
/** saved by prefs.ts and progress.ts */
const EARLIER=["capitals.prefs.v1","capitals.progress.v1","capitals.flagprogress.v1","capitals.usprogress.v1"];

interface Store{isNew:boolean;done:HintId[]}
let store:Store={isNew:false,done:[]};
const listeners=new Set<()=>void>();
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(store))}catch{/* ignore */}};
const playedBefore=()=>EARLIER.some(k=>{const v=localStorage.getItem(k);return !!v&&v!=="{}"});

const load=()=>{
  try{
    const raw=JSON.parse(localStorage.getItem(KEY)||"null");
    if(raw&&typeof raw==="object"){store={isNew:raw.isNew===true,done:Array.isArray(raw.done)?raw.done:[]};return}
  }catch{/* unreadable: decide again */}
  try{store={isNew:!playedBefore(),done:[]};save()}catch{/* no storage: no hints */}
};
load();

export const isNewPlayer=()=>store.isNew;
const showing=(id:HintId)=>store.isNew&&!store.done.includes(id);

/** the player did it: this hint is gone for good */
export function finishHint(id:HintId){
  if(!showing(id))return;
  store={...store,done:[...store.done,id]};
  save();listeners.forEach(l=>l());
}

const subscribe=(cb:()=>void)=>{listeners.add(cb);return()=>{listeners.delete(cb)}};
export const useHint=(id:HintId):boolean=>useSyncExternalStore(subscribe,()=>showing(id));
