import {useEffect,useRef} from "react";
import {flushSync} from "react-dom";

/**
 * The phone's back gesture (and the browser's Back button) closes what is open over the map instead of leaving the site.
 *
 * Everything that can be closed registers as a layer while it is open, and there is one browser history entry per layer
 * (same address, so links and page counts are untouched). Back removes one entry and closes the top layer; closing a layer
 * any other way takes its entry out again.
 *
 * Browsers skip entries that a page adds without a tap or key press, so those wait for the next one (see `mayPush`).
 */
export const LEVEL={screen:0,inner:1,sheet:2,ask:3} as const;

interface Layer{level:number;close:()=>void}
const layers:Layer[]=[];

const depthNow=()=>{const d=(history.state as {capDepth?:unknown}|null)?.capDepth;return typeof d==="number"&&d>0?d:0};
const mayPush=()=>{const a=(navigator as {userActivation?:{isActive:boolean}}).userActivation;return !a||a.isActive};

/** how many entries deep we are, as far as we have been told (history moves are asynchronous) */
let depth=0;
/** we asked the browser to go back ourselves: the popstate that follows is not the player's */
let moving=0;

const sync=()=>{
  if(moving)return;
  depth=depthNow();
  const want=layers.length;
  if(want<depth){
    // no popstate within a second: the entries are gone, so just correct the count
    moving=window.setTimeout(()=>{moving=0;if(depthNow()>layers.length)history.replaceState({...history.state,capDepth:layers.length},"");sync()},1000);
    history.go(want-depth);
    return;
  }
  while(depth<want&&mayPush()){depth++;history.pushState({...history.state,capDepth:depth},"")}
};
let queued=false;
/** after React has finished swapping screens, so going from one to the next does not touch the history twice */
const syncSoon=()=>{
  if(queued)return;
  queued=true;
  queueMicrotask(()=>{queued=false;sync()});
};

if(typeof window!=="undefined"){
  window.addEventListener("popstate",()=>{
    const was=depth;
    depth=depthNow();
    if(moving){window.clearTimeout(moving);moving=0;syncSoon();return}
    // forward into an entry whose screen has been closed: sync steps back out of it
    if(depth<was)flushSync(()=>layers.at(-1)?.close());
    syncSoon();
  });
  // entries that had to wait for a tap or a key; also drops what a reload left behind
  for(const t of ["click","keydown"])window.addEventListener(t,()=>{if(layers.length!==depth)syncSoon()},true);
  if(depthNow())syncSoon();
}

/** while `open`, back calls `close`. The highest level goes first; within a level, the one opened last */
export function useBack(open:boolean,close:()=>void,level:number=LEVEL.screen){
  const latest=useRef(close);
  latest.current=close;
  useEffect(()=>{
    if(!open)return;
    const l:Layer={level,close:()=>latest.current()};
    // effects run children first, so order comes from the level, not from who registered first
    const at=layers.findIndex(x=>x.level>level);
    layers.splice(at<0?layers.length:at,0,l);
    syncSoon();
    return()=>{layers.splice(layers.indexOf(l),1);syncSoon()};
  },[open,level]);
}
