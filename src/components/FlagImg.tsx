import {useRef,useState} from "react";
import {cn} from "cn";
import {flagUrl,markFlagReady} from "../flags";

interface Props{
  /** country name (the key used everywhere in the data) */
  k:string;
  className?:string;
  /** the flag the player is looking at right now: fetched before everything else */
  priority?:boolean;
  /** what a screen reader hears. Leave empty when the flag IS the question, so it is not read out */
  alt?:string;
  /** shown if the file cannot load */
  fallback?:string;
}

/**
 * One flag in a fixed 4:3 box, so nothing moves when it arrives. A soft placeholder shows until the image
 * is decoded, then it fades in (instantly when it was already preloaded, and not at all for reduced motion).
 * A thin ring and shadow keep white flags (Japan, Finland) from melting into the page.
 */
export function FlagImg({k,className,priority=false,alt="",fallback="Flag unavailable"}:Props){
  const url=flagUrl(k);
  const imgRef=useRef<HTMLImageElement>(null);
  const [state,setState]=useState<"loading"|"ok"|"error">(()=>!url?"error":"loading");

  const done=()=>{if(url)markFlagReady(url);setState("ok")};
  // a cached image can finish before React attaches onLoad
  const attach=(el:HTMLImageElement|null)=>{
    imgRef.current=el;
    if(el&&el.complete&&el.naturalWidth>0)done();
  };

  return(
    <span data-slot="flag" data-state={state}
      className={cn("relative block aspect-[4/3] w-full overflow-hidden rounded-xl bg-muted ring-1 ring-black/10 shadow-sm",className)}>
      {url&&state!=="error"&&(
        <img ref={attach} src={url} alt={alt} draggable={false} decoding="async"
          {...(priority?{fetchPriority:"high" as const}:{})}
          onLoad={done} onError={()=>setState("error")}
          className={cn("absolute inset-0 size-full object-cover transition-opacity duration-200 motion-reduce:transition-none",
            state==="ok"?"opacity-100":"opacity-0")}/>
      )}
      {state==="error"&&(
        <span role="img" aria-label={alt||fallback} className="absolute inset-0 grid place-items-center p-2 text-center text-sm font-medium text-muted-foreground">
          {fallback}
        </span>
      )}
    </span>
  );
}
