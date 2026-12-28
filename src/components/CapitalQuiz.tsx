import {useEffect,useReducer,useRef,useState} from "react";
import {US,type Country,type Scope} from "../data";
import {record} from "../progress";
import {LEVEL,useBack} from "../back";
import {useQuizClock,type ItemResult,type QuizCfg,type QuizClock,type QuizResult} from "../quiz";
import {AUTO_ADVANCE_MS,autoMatches,checkAnswer,shuffle} from "../util";
import {MapIcon} from "lucide-react";
import {preloadFlags} from "../flags";
import {FlagImg} from "./FlagImg";
import {BAD_FILL,NAVY,OK_FILL} from "../map/palette";
import {DrillMap} from "./DrillMap";
import {LeaveQuiz} from "./LeaveQuiz";
import {ModalShell} from "./ModalShell";
import {ClockPill} from "./ui";
import {Button} from "./ui/button";

const MOBILE_MQ="(max-width:900px)";

function useMobile(){
  const [m,setM]=useState(()=>typeof matchMedia==="function"&&matchMedia(MOBILE_MQ).matches);
  useEffect(()=>{
    const mq=matchMedia(MOBILE_MQ),sync=()=>setM(mq.matches);
    sync();mq.addEventListener("change",sync);
    return()=>mq.removeEventListener("change",sync);
  },[]);
  return m;
}

interface Props{
  cn:Scope;
  cfg:QuizCfg;
  items:Country[];
  /** desktop map frame on/off (remembered) */
  showMap:boolean;
  onShowMap:(v:boolean)=>void;
  onFinish:(r:QuizResult)=>void;
  onExit:()=>void;
}

/** keep the Next / Finish button on screen when feedback appears under a tall question */
const revealNext=(el:HTMLElement|null)=>{el?.scrollIntoView({block:"nearest"})};

/**
 * Timed "type the answer" quiz: the capital of a country, or the country a flag belongs to (cfg.kind "flag").
 * The map frame is desktop only: on phones typing needs the room.
 */
export function CapitalQuiz({cn,cfg,items,showMap,onShowMap,onFinish,onExit}:Props){
  const mobile=useMobile();
  const flags=cfg.kind==="flag";
  const topic=flags?"flags":cn===US?"states":"capitals";
  /** the names that count as right */
  const acceptedFor=(c:Country)=>flags?[c.k,...c.ak]:[c.c,...c.ac];
  const mapOn=showMap&&!mobile;
  const [order]=useState(()=>shuffle(items));
  const [i,setI]=useState(0);
  const [,force]=useReducer((n:number)=>n+1,0);
  const res=useRef<Record<string,ItemResult>>({});
  const [fb,setFb]=useState<{ok:boolean;close:boolean;skipped:boolean}|null>(null);
  const inputRef=useRef<HTMLInputElement>(null);
  const finished=useRef(false);

  const clockRef=useRef<QuizClock|null>(null);
  const finishRef=useRef<(r:QuizResult["reason"])=>void>(()=>{});
  const clock=useQuizClock(cfg,()=>finishRef.current("time"));
  clockRef.current=clock;
  finishRef.current=(reason)=>{
    if(finished.current)return;
    finished.current=true;
    const elapsed=clockRef.current?.stop()??0;
    onFinish({
      cn,cfg,reason,elapsed,
      items:items.map(c=>res.current[c.k]??{k:c.k,status:"unseen",attempts:0}),
    });
  };

  const [leaving,setLeaving]=useState(false);
  const askLeave=(on:boolean)=>{setLeaving(on);clock.setPaused(on)};
  useBack(true,()=>askLeave(true),LEVEL.inner);

  const q=order[i] as Country|undefined;
  const answer=q?(flags?q.k:q.c):"";
  const okCount=Object.values(res.current).filter(r=>r.status==="ok").length;

  /** keep the soft keyboard up across correct answers */
  const keepTyping=(clear:boolean)=>{
    const el=inputRef.current;
    if(!el)return;
    if(clear)el.value="";
    el.disabled=false;
    el.focus({preventScroll:true});
  };

  const grade=()=>{
    if(!q||fb||finished.current)return;
    const typed=inputRef.current?.value??"";
    const r=checkAnswer(acceptedFor(q),typed,cfg.spell);
    if(r.empty)return;
    res.current[q.k]={k:q.k,status:r.ok?"ok":"bad",attempts:1,typed:typed.trim()};
    record(q.k,r.ok,topic);
    setFb({ok:r.ok,close:r.close,skipped:false});
  };
  const submit=(e:React.FormEvent)=>{e.preventDefault();if(fb){next();return}grade()};
  /** spell check off: accept the moment the typed text is exactly right */
  const onTyping=(e:React.ChangeEvent<HTMLInputElement>)=>{
    if(q&&!cfg.spell&&!fb&&autoMatches(acceptedFor(q),e.target.value))grade();
  };
  const skip=()=>{
    if(!q||fb||finished.current)return;
    res.current[q.k]={k:q.k,status:"bad",attempts:0,typed:""};
    record(q.k,false,topic);
    setFb({ok:false,close:false,skipped:true});
  };
  const next=()=>{
    if(i+1>=order.length){finishRef.current("done");return}
    setI(i+1);setFb(null);force();
    keepTyping(true);
    requestAnimationFrame(()=>keepTyping(false));
  };

  // show the green "correct" state briefly, then move on while keeping the keyboard up
  const nextRef=useRef<()=>void>(()=>{});
  nextRef.current=next;
  useEffect(()=>{
    if(!fb?.ok||leaving)return;
    const t=setTimeout(()=>nextRef.current(),AUTO_ADVANCE_MS);
    return()=>clearTimeout(t);
  },[fb,leaving]);

  useEffect(()=>{
    if(!fb&&!leaving)keepTyping(false);   // also after "Keep going", so the keyboard comes back
  },[i,fb,leaving]);

  // flags: have the next few downloaded and decoded before they come up
  useEffect(()=>{if(flags)preloadFlags(order.slice(i+1),4)},[flags,order,i]);

  useEffect(()=>{
    const onKey=(e:KeyboardEvent)=>{
      if(leaving||e.metaKey||e.ctrlKey||e.altKey)return;
      if((e.target as HTMLElement).tagName==="INPUT")return;
      if(fb&&(e.key===" "||e.key==="Enter")){e.preventDefault();next()}
    };
    window.addEventListener("keydown",onKey);
    return()=>window.removeEventListener("keydown",onKey);
  });

  const fill=(n:string)=>{
    const r=res.current[n];
    return r?(r.status==="ok"?OK_FILL:r.status==="bad"?BAD_FILL:"#FFFFFF"):"#FFFFFF";
  };
  const toggleMap=()=>{onShowMap(!showMap);requestAnimationFrame(()=>keepTyping(false))};

  return(
    <ModalShell title={`${cn} · ${flags?"Name the flag":"Name the capital"}`} dismissible={false} hideMap={!mapOn}
      sub={cfg.spell?"Spell check on":"Spell check off · checks as you type"} onClose={()=>askLeave(true)}
      headExtra={!mobile&&(
        <Button type="button" variant="outline" size="sm" aria-pressed={showMap} onClick={toggleMap}
          onMouseDown={e=>e.preventDefault()}>
          <MapIcon/>Map
        </Button>
      )}
      right={mapOn&&(
        <DrillMap cn={cn} fill={fill} hl={flags&&!fb?null:q?.k??null} showLegend>
          <div className="mlegend">
            <span><i className="sw" style={{background:OK_FILL}}/>Correct</span>
            <span><i className="sw" style={{background:BAD_FILL}}/>Missed</span>
            <span><i className="sw" style={{background:NAVY}}/>Current</span>
          </div>
        </DrillMap>
      )}>
      <div className="run-top">
        <div className="prog"><i style={{width:`${i/order.length*100}%`}}/></div>
        <span className="count">{i+1} / {order.length}</span>
      </div>
      <div className="clock-row">
        <ClockPill clock={clock} timerConfigured={cfg.timerOn}/>
        <span className="qscore">{okCount} correct</span>
      </div>

      {q&&(
        <>
          <div className="q">
            {flags?(
              <>
                <div className="kind">Which country's flag is this?</div>
                <FlagImg key={q.k} k={q.k} priority alt="The flag to identify"
                  className="mx-auto mt-3 w-[min(100%,420px,calc(var(--vvh,100dvh)*.4_-_40px))]"/>
              </>
            ):(
              <>
                <div className="kind">Capital of</div>
                <h3>{q.k}</h3>
              </>
            )}
          </div>
          <form className="stack" onSubmit={submit}>
            <input ref={inputRef} type="text" readOnly={!!fb&&!fb.ok} placeholder={flags?"Type the country…":"Type the capital…"}
              autoComplete="off" autoCapitalize="off" spellCheck={false} enterKeyHint="next"
              inputMode="text" onChange={onTyping}
              onKeyDown={e=>{if(fb&&e.key==="Enter"){e.preventDefault();if(e.nativeEvent.isComposing||e.keyCode===229)return;next()}}}/>
            {fb&&(
              <div className={"fb "+(fb.ok?"ok":"bad")}>
                {fb.ok
                  ?(fb.close?<>Close enough. It's spelled <b>{answer}</b></>:"Correct!")
                  :<>{fb.skipped?"Skipped. ":""}The answer is <b>{answer}</b></>}
              </div>
            )}
            {fb
              ?<button type="button" className="btn next-btn" ref={revealNext} onClick={next}>{i+1>=order.length?"Finish":"Next"}<span className="kbd-only"><kbd>↵</kbd></span></button>
              :cfg.spell&&<button type="submit" className="btn">Check<span className="kbd-only"><kbd>↵</kbd></span></button>}
          </form>
        </>
      )}

      <div className="quiz-foot sticky-foot">
        <button className="btn small ghost" onClick={skip} disabled={!!fb}>Skip</button>
      </div>
      {leaving&&<LeaveQuiz answered={Object.keys(res.current).length} total={order.length} onKeep={()=>askLeave(false)}
        onResults={()=>finishRef.current("giveup")} onLeave={onExit}/>}
    </ModalShell>
  );
}
