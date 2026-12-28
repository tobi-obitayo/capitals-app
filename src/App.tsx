import {useCallback,useEffect,useLayoutEffect,useRef,useState} from "react";
import {CONT_NAMES,US,WORLD,dataByName,type ContinentName,type Country,type Scope} from "./data";
import {countriesIn,itemByName} from "./sets";
import {withFlags} from "./flags";
import {worldUnlocked} from "./unlock";
import {quizKindFor,type QuizCfg,type QuizResult} from "./quiz";
import type {Topic} from "./progress";
import {loadPrefs,savePrefs,type Prefs} from "./prefs";
import {finishHint,useHint} from "./hints";
import {LEVEL,useBack} from "./back";
import {loadWorld50} from "./geo";
import {WorldMap,type View} from "./components/WorldMap";
import {Dock} from "./components/Dock";
import {AboutPanel} from "./components/Panel";
import {CountryCard} from "./components/CountryCard";
import {DrillModal} from "./components/DrillModal";
import {FindQuiz} from "./components/FindQuiz";
import {CapitalQuiz} from "./components/CapitalQuiz";
import {QuizResults} from "./components/QuizResults";
import {recordRun,type Comparison} from "./history";
import {DailyGame} from "./components/DailyGame";
import {DailyResults} from "./components/DailyResults";
import {DailyButton} from "./components/DailyButton";
import {dayNumber,getDaily,type DailyRecord} from "./daily";
import {ChevronUpIcon,GlobeIcon,MapIcon} from "lucide-react";
import {InfoIcon,Seg} from "./components/ui";
import {Button} from "./components/ui/button";
import {Toaster} from "./components/ui/sonner";

const MOBILE_MQ="(max-width:900px)";

type Overlay=
  |null
  |{t:"drill";cn:Scope}
  |{t:"find"|"capital"|"flag";cn:Scope;cfg:QuizCfg;items:Country[];run:number}
  |{t:"results";cn:Scope;result:QuizResult;cmp:Comparison}
  |{t:"daily";day:number}
  |{t:"dailyResults";day:number;rec:DailyRecord};

/** dev only: ?daily plays today's puzzle again (even if done), ?daily&dailyDate=2026-12-14 another day's */
function devDailyDay():number|null{
  if(!import.meta.env.DEV)return null;
  const q=new URLSearchParams(location.search);
  if(!q.has("daily"))return null;
  const d=q.get("dailyDate");
  const m=d&&/^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  return Math.max(1,dayNumber(m?new Date(+m[1],+m[2]-1,+m[3]):new Date()));   // before launch: puzzle #1
}

/** phones held sideways: the screen is short, so the buttons fade away and the map gets all of it */
function useMedia(q:string){
  const [m,setM]=useState(()=>matchMedia(q).matches);
  useEffect(()=>{
    const mq=matchMedia(q),sync=()=>setM(mq.matches);
    sync();mq.addEventListener("change",sync);
    return()=>mq.removeEventListener("change",sync);
  },[q]);
  return m;
}

export default function App(){
  const [view,setView]=useState<View>("globe");
  const [autoSpin,setAutoSpin]=useState(()=>!matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [resetKey,setResetKey]=useState(0);
  const [panelOpen,setPanelOpen]=useState(false);
  const [dockOpen,setDockOpen]=useState(false);
  const [dockH,setDockH]=useState(90);
  const [highlight,setHighlight]=useState<ContinentName|null>(null);
  const [overlay,setOverlay]=useState<Overlay>(()=>{const day=devDailyDay();return day?{t:"daily",day}:null});
  const continentHint=useHint("continent");
  const [country,setCountry]=useState<string|null>(null);
  const [idle,setIdle]=useState(false);
  const landscapePhone=useMedia("(orientation: landscape) and (max-height: 520px)");
  const mobile=useMedia(MOBILE_MQ);
  const [prefs,setPrefsState]=useState<Prefs>(loadPrefs);
  const dockRef=useRef<HTMLDivElement>(null);
  const runCounter=useRef(0);

  const prefsRef=useRef(prefs);
  prefsRef.current=prefs;
  const setPrefs=useCallback((p:Prefs)=>{prefsRef.current=p;setPrefsState(p);savePrefs(p)},[]);

  // warm up the detailed map so drills open instantly
  useEffect(()=>{const id=setTimeout(()=>{loadWorld50()},600);return()=>clearTimeout(id)},[]);

  /* continent list: the map gives up room at the bottom while it is open */
  useLayoutEffect(()=>{
    if(!dockOpen)return;
    const h=dockRef.current?.offsetHeight??90;
    setDockH(h);
    document.documentElement.style.setProperty("--dock-h",h+"px");
  },[dockOpen]);
  const inset=dockOpen?dockH+16+52:0;   // the list, its margin, and the button riding on top

  /** blurs first: a focused button inside the list would keep it open (:focus-within) */
  const closeDock=()=>{(document.activeElement as HTMLElement|null)?.blur?.();setDockOpen(false)};
  const closeAll=()=>{setPanelOpen(false);setDockOpen(false)};
  const openDrill=useCallback((cn:Scope,topic?:Topic)=>{
    if(cn===WORLD&&!worldUnlocked())return;   // World opens at 80% mastered or via the hidden circle
    if(cn===US)topic="capitals";   // there are no state flags
    const cur=prefsRef.current;
    if(topic&&topic!==cur.topic)setPrefs({...cur,topic,cfg:{...cur.cfg,kind:quizKindFor(topic,cur.cfg.kind)}});
    closeAll();setHighlight(null);setCountry(null);
    finishHint("continent");
    setOverlay({t:"drill",cn});
  },[setPrefs]);

  const startQuiz=useCallback((cn:Scope,cfg:QuizCfg,items?:Country[])=>{
    // a hand-picked list (review missed, practice from History) may span continents; only the full World quiz is locked
    if(cn===WORLD&&!items&&!worldUnlocked())return;
    setPrefs({...prefs,tab:"quiz",cfg,topic:cfg.kind==="flag"?"flags":"capitals"});
    const all=cfg.kind==="flag"?withFlags(countriesIn(cn)):countriesIn(cn);
    setOverlay({t:cfg.kind,cn,cfg,items:items??all,run:++runCounter.current});
  },[prefs,setPrefs]);

  /** today's puzzle: played once a day, so a finished one opens its results */
  const openDaily=useCallback((day=dayNumber())=>{
    closeAll();setHighlight(null);setCountry(null);
    const rec=getDaily(day);
    setOverlay(rec?{t:"dailyResults",day,rec}:day===dayNumber()?{t:"daily",day}:null);
  },[]);
  /* the /daily share link (daily/index.html) opens today's puzzle, then the address goes back to the home page */
  useEffect(()=>{
    if(!/^\/daily\/?$/.test(location.pathname))return;
    history.replaceState(history.state,"","/"+location.search+location.hash);
    document.title="Learn Capitals — World Capitals on a Map";
    openDaily();
  },[openDaily]);

  /* the /us link (us/index.html) opens the US state capitals, then the address goes back to the home page */
  useEffect(()=>{
    if(!/^\/us\/?$/.test(location.pathname))return;
    history.replaceState(history.state,"","/"+location.search+location.hash);
    document.title="Learn Capitals — World Capitals on a Map";
    openDrill(US);
  },[openDrill]);

  /** back from a quiz to its continent; a practice mix under a still-locked World goes back to the map */
  const toDrill=(cn:Scope)=>setOverlay(cn===WORLD&&!worldUnlocked()?null:{t:"drill",cn});

  /* the back gesture: a running quiz asks first (it handles that itself), results go to their continent, the rest to the map */
  useBack(overlay!==null,()=>setOverlay(null));
  useBack(overlay?.t==="results",()=>{if(overlay?.t==="results")toDrill(overlay.cn)},LEVEL.inner);
  useBack(panelOpen,()=>setPanelOpen(false));
  useBack(dockOpen,()=>closeDock());

  /** History tab: quiz the countries missed most, under their continent when they share one */
  const practice=useCallback((topic:Topic,names:string[])=>{
    const items=names.map(n=>dataByName[n]).filter(Boolean);
    if(!items.length)return;
    const cns=new Set(items.map(c=>c.cn));
    const cn:Scope=cns.size===1?items[0].cn:WORLD;
    closeAll();setHighlight(null);setCountry(null);
    startQuiz(cn,{...prefsRef.current.cfg,kind:topic==="flags"?"flag":"capital"},items);
  },[startQuiz]);

  useEffect(()=>{if(view!=="flat"||panelOpen)setCountry(null)},[view,panelOpen]);

  /* landscape phone on the flat map: buttons fade after a moment, any touch brings them back */
  const immersive=landscapePhone&&view==="flat"&&!overlay&&!panelOpen&&!dockOpen&&!country;
  useEffect(()=>{
    if(!immersive){setIdle(false);return}
    let t=window.setTimeout(()=>setIdle(true),2500);
    const wake=()=>{setIdle(false);window.clearTimeout(t);t=window.setTimeout(()=>setIdle(true),2500)};
    window.addEventListener("pointerdown",wake);window.addEventListener("pointermove",wake);
    return()=>{window.clearTimeout(t);window.removeEventListener("pointerdown",wake);window.removeEventListener("pointermove",wake)};
  },[immersive]);
  useEffect(()=>{document.body.classList.toggle("chrome-idle",idle)},[idle]);

  /* outside click closes the desktop (i) inspector (the bottom drawer handles mobile) */
  useEffect(()=>{
    if(!panelOpen||mobile)return;
    const onDown=(e:PointerEvent)=>{
      // popovers / dialogs render in portals, so they count as inside too
      if(!(e.target as HTMLElement).closest("#panel,#info-btn,[data-slot=popover-content],dialog")){
        setPanelOpen(false);
      }
    };
    document.addEventListener("pointerdown",onDown);
    return()=>document.removeEventListener("pointerdown",onDown);
  },[panelOpen,mobile]);

  /* keyboard */
  useEffect(()=>{
    const onKey=(e:KeyboardEvent)=>{
      if(e.metaKey||e.ctrlKey||e.altKey)return;
      if(e.defaultPrevented)return;   // an info popover already used this Esc to close itself
      if(document.querySelector("[data-slot=popover-content][data-state=open]"))return;
      if(document.querySelector("dialog[open]"))return;   // modals and drawers handle their own keys and Esc
      const tag=(e.target as HTMLElement).tagName;
      const inField=tag==="INPUT"||tag==="SELECT"||tag==="TEXTAREA";
      if(e.key==="Escape"){
        if(overlay)return;
        if(panelOpen){e.preventDefault();setPanelOpen(false);document.getElementById("info-btn")?.focus()}
        else if(dockOpen){e.preventDefault();setDockOpen(false)}
        return;
      }
      if(overlay||inField)return;
      const k=e.key.toLowerCase();
      if(k==="f")setView(v=>v==="flat"?"globe":"flat");
      else if(k==="i")setPanelOpen(o=>!o);
      else if(k==="c")setDockOpen(o=>!o);
      else if(/^[1-6]$/.test(e.key))openDrill(CONT_NAMES[+e.key-1]);
      else if(e.key==="7")openDrill(WORLD);
    };
    window.addEventListener("keydown",onKey);
    return()=>window.removeEventListener("keydown",onKey);
  },[overlay,panelOpen,dockOpen,openDrill]);

  const paused=overlay!==null;

  return(
    <>
      <h1 className="sr-only">Learn Capitals — world capitals on a map</h1>
      <WorldMap view={view} inset={inset} autoSpin={autoSpin} resetKey={resetKey} paused={paused}
        highlight={highlight} onPick={openDrill} onCountry={setCountry}/>
      {country&&!paused&&<CountryCard name={country} onOpen={openDrill} onClose={()=>setCountry(null)}/>}

      <Toaster position="top-center"/>
      <div className="float tl flex items-center gap-2">
        <button id="info-btn" className="icon-btn" aria-label="About and progress" aria-expanded={panelOpen}
          aria-controls={mobile?undefined:"panel"}
          onClick={()=>setPanelOpen(o=>!o)}><InfoIcon size={18}/></button>
        {!paused&&<DailyButton onOpen={()=>openDaily()}/>}
      </div>
      <AboutPanel open={panelOpen} onOpenChange={setPanelOpen} onOpen={openDrill} onHover={setHighlight} onPractice={practice} onOpenDaily={openDaily} mobile={mobile}/>

      <div className="float tr">
        {mobile?(
          // phones: one button that says what it switches to
          <Button type="button" variant="outline" className="h-11 rounded-xl bg-background/95 px-3 font-semibold text-primary shadow-none"
            aria-label={view==="globe"?"Switch to flat map":"Switch to globe"} onClick={()=>setView(view==="globe"?"flat":"globe")}>
            {view==="globe"?<><MapIcon aria-hidden="true"/>Flat map</>:<><GlobeIcon aria-hidden="true"/>Globe</>}
          </Button>
        ):(
          <Seg label="Map view" value={view} onChange={setView}
            options={[{value:"flat",label:"Flat"},{value:"globe",label:"Globe"}]}/>
        )}
      </div>

      {view==="globe"&&!paused&&!dockOpen&&(
        <div className="tools">
          <button className="icon-btn" aria-label="Toggle auto-spin" title="Toggle auto-spin" aria-pressed={autoSpin} onClick={()=>setAutoSpin(a=>!a)}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M13 8a5 5 0 1 1-1.6-3.7"/><path d="M13 2.5v3h-3"/></svg>
          </button>
          <button className="icon-btn" aria-label="Reset view" title="Reset view" onClick={()=>setResetKey(k=>k+1)}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><circle cx="8" cy="8" r="2.2"/><path d="M8 1.5v2.3M8 12.2v2.3M1.5 8h2.3M12.2 8h2.3"/></svg>
          </button>
        </div>
      )}

      {continentHint&&!paused&&!dockOpen&&!panelOpen&&!country&&<div className="hint">Tap a continent to begin</div>}
      {!paused&&(
        <Button type="button" variant="outline" className={"handle h-11 rounded-xl px-4 font-semibold text-primary shadow-sm"+(dockOpen?" riding":"")}
          aria-expanded={dockOpen} aria-controls="dock" onClick={()=>dockOpen?closeDock():setDockOpen(true)}>
          Continents<ChevronUpIcon aria-hidden="true"/>
        </Button>
      )}
      <Dock ref={dockRef} open={dockOpen&&!paused} onOpen={openDrill} onHover={setHighlight}/>

      {overlay?.t==="drill"&&(
        <DrillModal key={overlay.cn} cn={overlay.cn} prefs={prefs} setPrefs={setPrefs} onClose={()=>setOverlay(null)} onOpenUs={()=>openDrill(US)}
          onStartQuiz={(cfg,items)=>startQuiz(overlay.cn,cfg,items)}/>
      )}
      {overlay?.t==="find"&&(
        <FindQuiz key={overlay.run} cn={overlay.cn} cfg={overlay.cfg} items={overlay.items}
          onFinish={result=>setOverlay({t:"results",cn:overlay.cn,result,cmp:recordRun(result)})}
          onExit={()=>toDrill(overlay.cn)}/>
      )}
      {(overlay?.t==="capital"||overlay?.t==="flag")&&(
        <CapitalQuiz key={overlay.run} cn={overlay.cn} cfg={overlay.cfg} items={overlay.items}
          showMap={prefs.quizMap} onShowMap={v=>setPrefs({...prefs,quizMap:v})}
          onFinish={result=>setOverlay({t:"results",cn:overlay.cn,result,cmp:recordRun(result)})}
          onExit={()=>toDrill(overlay.cn)}/>
      )}
      {overlay?.t==="daily"&&(
        <DailyGame key={overlay.day} day={overlay.day} onExit={()=>setOverlay(null)}
          onDone={rec=>setOverlay({t:"dailyResults",day:overlay.day,rec})}/>
      )}
      {overlay?.t==="dailyResults"&&(
        <DailyResults day={overlay.day} rec={overlay.rec} onClose={()=>setOverlay(null)}/>
      )}
      {overlay?.t==="results"&&(
        <QuizResults result={overlay.result} cmp={overlay.cmp}
          onRetry={()=>startQuiz(overlay.cn,overlay.result.cfg,overlay.result.items.map(i=>itemByName(overlay.cn,i.k)!))}
          onReview={missed=>startQuiz(overlay.cn,overlay.result.cfg,missed)}
          backTo={overlay.cn===WORLD&&!worldUnlocked()?"map":overlay.cn}
          onBack={()=>toDrill(overlay.cn)}/>
      )}
    </>
  );
}

