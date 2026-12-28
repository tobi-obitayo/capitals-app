import{useEffect,useId,useRef,useState,type ReactNode}from"react";
import{ArrowRightIcon,ChevronDownIcon}from"lucide-react";
import{US,nounOf,type Country,type Scope}from"../data";
import{countriesIn}from"../sets";
import{lvl,record,stats,useProgress,type Topic}from"../progress";
import{flagDistractors,preloadFlags,warmFlags,withFlags}from"../flags";
import{AUTO_ADVANCE_MS,autoMatches,checkAnswer,shuffle}from"../util";
import{QUIZ_LENS,TIMER_PRESETS,lenFor,quizKindFor,type QuizCfg,type QuizLen}from"../quiz";
import{lvlFill}from"../map/mini";
import{deleteSet,getSet,saveSet,setWithin,useCustomSets,type CustomSet}from"../customSets";
import type{Prefs}from"../prefs";
import{finishHint,useHint}from"../hints";
import{LEVEL,useBack}from"../back";
import{BottomDrawer}from"./Drawer";
import{DrillMap}from"./DrillMap";
import{FlagImg}from"./FlagImg";
import{ModalShell}from"./ModalShell";
import{SetMaker,type MakerState}from"./SetMaker";
import{Field,GearIcon,Kbd,Seg,Switch}from"./ui";

const MODE_NAMES=["Flashcards","Multiple choice","Type it"]as const;
const MODE_SHORT=["Cards","Choice","Type"]as const;
const MOBILE_MQ="(max-width:900px)";
/** room the bottom bar takes on the phone setup screen: the Capitals / Flags switch, then the gear, Learn and Quiz */
const SETUP_CTA_PAD=140;
/** the US has no Capitals / Flags switch, so its bar is one row */
const US_CTA_PAD=82;
/** a missed card comes back this many cards later (or at the end), and at most this many times */
const REPEAT_GAP=4;
const MAX_REPEATS=2;
const REPEAT_INFO=(
  <>
    <p>A card you miss comes back a few cards later, up to twice, until you get it right.</p>
    <p className="mt-2">Only your first answer counts towards your score and your progress.</p>
  </>
);
const SPELL_INFO=(
  <>
    <p><b className="text-foreground">On:</b> small typos and missing accents are forgiven. Press Enter to check.</p>
    <p className="mt-2"><b className="text-foreground">Off:</b> needs the exact spelling (capitals and accents don't matter) and checks the moment you type it right.</p>
  </>
);

const TIMER_INFO=(
  <>
    <p>During the quiz, double-click the clock to turn the countdown into a stopwatch. Double-click again to bring the countdown back.</p>
    <p className="mt-2">A single click does nothing.</p>
  </>
);
const promptInfo=(noun:string)=>(
  <>
    <p><b className="text-foreground">The capital:</b> find the {noun} it belongs to. Your first answer counts towards mastery.</p>
    <p className="mt-2"><b className="text-foreground">The {noun}:</b> practice for the map. It doesn't change your progress, because it doesn't test the capital.</p>
  </>
);
const modeInfo=(noun:string)=>(
  <>
    <p><b className="text-foreground">Normal:</b> keep tapping until you find it. It only counts as correct if your first tap was right.</p>
    <p className="mt-2"><b className="text-foreground">Hard:</b> one try per {noun}. A wrong tap marks it missed and moves on.</p>
  </>
);

function useMobile(){
  const[m,setM]=useState(()=>typeof matchMedia==="function"&&matchMedia(MOBILE_MQ).matches);
  useEffect(()=>{
    const mq=matchMedia(MOBILE_MQ);
    const sync=()=>setM(mq.matches);
    sync();
    mq.addEventListener("change",sync);
    return()=>mq.removeEventListener("change",sync);
  },[]);
  return m;
}

/** every country the topic can drill here (flags skip the states that have no flag of their own) */
const itemsOf=(cn:Scope,t:Topic)=>t==="flags"?withFlags(countriesIn(cn)):countriesIn(cn);

/** the saved batch is shared by every map; one that means nothing on the US map (another region, your own set, a set past the last) falls back to all */
const usBatch=(k:string)=>["all","rand","rand20","weak"].includes(k)||(k.startsWith("r:")&&countriesIn(US).some(d=>d.r===k.slice(2)))||(k.startsWith("s:")&&+k.slice(2)*10<countriesIn(US).length)?k:"all";

/** Learn has the quiz's lengths; as a batch they are "rand", "rand20" and "all" */
const LEN_BATCH:Record<QuizLen,string>={10:"rand",20:"rand20",0:"all"};
/** the length a batch stands for on a map of `total`, or null for a region, a set or the weakest ones */
const batchLen=(k:string,total:number):QuizLen|null=>k==="all"?0:k==="rand"?lenFor(10,total):k==="rand20"?lenFor(20,total):null;

/** flags: "Country to flag" has nothing to type, so Type it steps aside for Multiple choice */
const studyMode=(p:Prefs)=>p.topic==="flags"&&p.dir==="k2c"&&p.mi===2?1:p.mi;

function batchItems(cn:Scope,k:string,t:Topic):Country[]{
  const a=itemsOf(cn,t);
  if(k==="all")return a;
  if(k==="rand"||k==="rand20")return shuffle(a).slice(0,k==="rand"?10:20);
  if(k==="weak")return[...a].sort((x,y)=>lvl(x.k,t)-lvl(y.k,t)||Math.random()-.5).slice(0,10);
  if(k.startsWith("r:"))return a.filter(d=>d.r===k.slice(2));
  if(k.startsWith("u:"))return setWithin(k.slice(2),a)??a;     // one of your own sets (a deleted one, or one with nothing here, means all)
  const n=+k.slice(2);
  return a.slice(n*10,n*10+10);
}

interface Props{
  cn:Scope;
  prefs:Prefs;
  setPrefs:(p:Prefs)=>void;
  onClose:()=>void;
  /** North America: open the US state capitals */
  onOpenUs:()=>void;
  onStartQuiz:(cfg:QuizCfg,items?:Country[])=>void;
}

/** Learn drills (flashcards, multiple choice, type it) plus the entry point for quizzes. */
export function DrillModal({cn,prefs,setPrefs,onClose,onOpenUs,onStartQuiz}:Props){
  useProgress();
  const us=cn===US,noun=nounOf(cn);
  const sets=useCustomSets();
  const mobile=useMobile();
  const{dir,tab,cfg}=prefs;
  /** the US states keep their own levels; that topic is never saved as the picked one */
  const topic:Topic=us?"states":prefs.topic;
  const batch=us?usBatch(prefs.batch):prefs.batch;
  const mi=studyMode(prefs);
  const set=(p:Partial<Prefs>)=>setPrefs({...prefs,...p});
  const c2k=dir==="c2k";
  const flagsOn=topic==="flags";
  /** flags, shown the flag and asked the country (the default) */
  const flagShown=flagsOn&&c2k;
  /** flags, shown the country and asked to pick its flag */
  const flagPick=flagsOn&&!c2k;
  const pickTopic=(t:Topic)=>{
    if(t===topic)return;
    setPrefs({...prefs,topic:t,cfg:{...cfg,kind:quizKindFor(t,cfg.kind)}});
    setMapFocus(false);
  };

  const[screen,setScreen]=useState<"setup"|"run"|"done">("setup");
  const[queue,setQueue]=useState<Country[]>([]);
  const[i,setI]=useState(0);
  const[res,setRes]=useState<{it:Country;ok:boolean}[]>([]);
  const[flipped,setFlipped]=useState(false);
  const[sel,setSel]=useState<string|null>(null);
  const[fb,setFb]=useState<{ok:boolean;close:boolean;auto?:boolean}|null>(null);
  const[opts,setOpts]=useState<string[]>([]);
  const[mapFocus,setMapFocus]=useState(false);
  const[settingsOpen,setSettingsOpen]=useState(false);
  /** "More options" in the settings, shared by Learn and Quiz */
  const[more,setMore]=useState(false);
  /** the set maker, while it is open (it takes the place of the settings) */
  const[maker,setMaker]=useState<MakerState|null>(null);
  const inputRef=useRef<HTMLInputElement>(null);
  const gradeHint=useHint("grade");

  const q=queue[i] as Country|undefined;
  /** what counts as the answer: a capital, or a country's name (flags are always answered with the name, or picked by it) */
  const answerOf=(c:Country)=>flagsOn?c.k:c2k?c.c:c.k;
  const makeOpts=(c:Country)=>{
    if(flagsOn)return shuffle([c,...flagDistractors(c,withFlags(countriesIn("World")),3)]).map(d=>d.k);
    const pool=shuffle((us?countriesIn(US):countriesIn("World").filter(d=>d.cn===c.cn)).filter(d=>d!==c)).slice(0,3);
    return shuffle([c,...pool]).map(d=>c2k?d.c:d.k);
  };
  /** flag options are worked out for the whole run up front, so the next question's four flags can be loaded in advance */
  const optPlan=useRef<string[][]>([]);
  const keepTyping=(clear:boolean)=>{
    const el=inputRef.current;if(!el)return;
    if(clear)el.value="";
    el.readOnly=false;el.focus({preventScroll:true});
  };
  const resetCard=(c?:Country,idx=0)=>{
    setFlipped(false);setSel(null);setFb(null);
    setOpts(mi===1&&c?(flagsOn?optPlan.current[idx]??makeOpts(c):makeOpts(c)):[]);
  };
  const startRun=(items:Country[])=>{
    const sh=shuffle(items);
    optPlan.current=flagsOn&&mi===1?sh.map(makeOpts):[];
    setQueue(sh);setI(0);setRes([]);resetCard(sh[0],0);setScreen("run");setMapFocus(false);setSettingsOpen(false);
  };
  /** this card was missed earlier in the round and is back for another go */
  const again=!!q&&queue.indexOf(q)<i;
  /** how many different cards have come up, this one included */
  const seen=new Set(queue.slice(0,i+1)).size,total=new Set(queue).size;
  /** note the answer; returns the queue, with the card put back in if it was missed */
  const mark=(ok:boolean):Country[]=>{
    if(!q)return queue;
    if(!again){setRes(r=>[...r,{it:q,ok}]);record(q.k,ok,topic)}
    if(ok||!prefs.repeat||queue.filter(c=>c===q).length>MAX_REPEATS)return queue;
    const at=Math.min(i+REPEAT_GAP,queue.length);
    const opt=optPlan.current;
    if(opt.length)opt.splice(at,0,shuffle(opt[i]));
    const longer=[...queue.slice(0,at),q,...queue.slice(at)];
    setQueue(longer);
    return longer;
  };
  const next=(list=queue)=>{
    if(i+1>=list.length){setScreen("done");return}
    setI(i+1);resetCard(list[i+1],i+1);
    if(mi===2){keepTyping(true);requestAnimationFrame(()=>keepTyping(false))}
  };
  const flip=()=>{if(mi===0&&!flipped)setFlipped(true)};
  const gradeFlash=(ok:boolean)=>{finishHint("grade");next(mark(ok))};
  const choose=(o:string)=>{if(sel!==null||!q)return;setSel(o);mark(o===answerOf(q))};
  const accepted=q?(flagsOn||!c2k?[q.k,...q.ak]:[q.c,...q.ac]):[];
  const gradeTyped=()=>{
    if(fb||!q)return;
    const r=checkAnswer(accepted,inputRef.current?.value??"",cfg.spell);
    if(r.empty)return;
    mark(r.ok);
    setFb({ok:r.ok,close:r.close});
  };
  const submitTyped=(e:React.FormEvent)=>{
    e.preventDefault();
    if(fb){next();return}
    gradeTyped();
  };
  /** spell check off: accept the moment the typed text is exactly right */
  const onTyping=(e:React.ChangeEvent<HTMLInputElement>)=>{
    if(!cfg.spell&&!fb&&autoMatches(accepted,e.target.value))gradeTyped();
  };

  /** multiple choice: the picked option is the answer */
  const right=sel!==null&&!!q&&sel===answerOf(q);

  // show the green "correct" state briefly, then move on while keeping the keyboard up
  const nextRef=useRef<()=>void>(()=>{});
  nextRef.current=()=>next();
  useEffect(()=>{
    if(screen!=="run"||!(mi===2?fb?.ok:mi===1&&right))return;
    const t=setTimeout(()=>nextRef.current(),AUTO_ADVANCE_MS);
    return()=>clearTimeout(t);
  },[screen,mi,fb,right]);

  useEffect(()=>{
    if(screen==="run"&&mi===2&&!fb)keepTyping(false);
  },[screen,mi,i,fb]);

  /* flags: load the next few before they are needed (and their answer options when the answers are flags) */
  useEffect(()=>{
    if(screen!=="run"||!flagsOn)return;
    for(const j of[i,i+1,i+2]){
      if(flagPick&&mi===1)preloadFlags(optPlan.current[j]??[],4);
      else if(queue[j])preloadFlags([queue[j]],1);
    }
  },[screen,i,queue,flagsOn,flagPick,mi]);
  /* flags: on the setup screen of a continent, quietly fetch the whole batch while the browser is idle */
  useEffect(()=>{
    if(screen!=="setup"||!flagsOn)return;
    const a=itemsOf(cn,"flags");
    if(a.length>60)return;       // the whole world is ~1 MB: fetch just what a run needs instead
    return warmFlags(a);
  },[screen,flagsOn,cn]);

  /* keyboard inside a run */
  useEffect(()=>{
    if(screen!=="run"||!q)return;
    const onKey=(e:KeyboardEvent)=>{
      if(e.metaKey||e.ctrlKey||e.altKey)return;
      const tag=(e.target as HTMLElement).tagName;
      if(tag==="INPUT"||tag==="SELECT")return;
      if(mi===0){
        if(!flipped&&(e.key===" "||e.key==="Enter")){e.preventDefault();flip()}
        else if(flipped&&e.key==="ArrowLeft"){e.preventDefault();gradeFlash(false)}
        else if(flipped&&e.key==="ArrowRight"){e.preventDefault();gradeFlash(true)}
      }else if(mi===1){
        if(sel===null&&/^[1-4]$/.test(e.key)){const o=opts[+e.key-1];if(o)choose(o)}
        else if(sel!==null&&(e.key===" "||e.key==="Enter")){e.preventDefault();next()}
      }else if(fb&&(e.key===" "||e.key==="Enter")){e.preventDefault();next()}
    };
    window.addEventListener("keydown",onKey);
    return()=>window.removeEventListener("keydown",onKey);
  });

  const s=stats(cn,topic),usStats=stats(US,"states");
  const dirName=flagsOn?(c2k?"Flag → Country":"Country → Flag"):(c2k?`${noun.One} → Capital`:`Capital → ${noun.One}`);
  const revealed=flipped||sel!==null||!!fb;
  // never light up the answer on the map while the flag it belongs to is still the question
  const hl=screen==="run"&&q?((flagShown?revealed:c2k||revealed)?q.k:null):null;
  const fill=(n:string)=>screen==="run"?"#FFFFFF":inMaker?(inMaker.has(n)?"rgba(0,48,87,.7)":"#FFFFFF"):lvlFill(lvl(n,topic));

  const learnCount=batchItems(cn,batch,topic).length;
  const startLearn=()=>{const it=batchItems(cn,batch,topic);if(it.length)startRun(it)};
  /** your own set for the quiz (what is in it on this map), or null for every country */
  const quizPick=us||prefs.quizSet==="all"?null:setWithin(prefs.quizSet,itemsOf(cn,topic));
  const quizPool=quizPick?.length??itemsOf(cn,topic).length;
  const quizLen=lenFor(prefs.quizLen,quizPool);
  const quizCount=quizLen||quizPool;
  const startQuiz=()=>{
    setSettingsOpen(false);
    onStartQuiz(cfg,quizLen?shuffle(quizPick??itemsOf(cn,topic)).slice(0,quizLen):quizPick??undefined);
  };

  const sub=screen==="setup"
    ?(tab==="quiz"&&!mobile?`Quiz · ${quizCount} ${noun.many}`:`${s.total} ${noun.many} · ${s.mastered} mastered · ${s.learning} learning`)
    :`${MODE_NAMES[mi]} · ${dirName}`;

  const makerPool=itemsOf(cn,topic);
  const openMaker=(id:string|null)=>{
    const cur=id?getSet(id):undefined;
    setMaker({id:cur?.id??null,name:cur?.name??"",picked:cur?.items??[]});
    setMapFocus(false);setSettingsOpen(true);
  };
  const saveMaker=()=>{
    if(!maker)return;
    const id=saveSet({id:maker.id,name:maker.name,items:maker.picked});
    if(id)set({batch:"u:"+id,quizSet:id});     // a set you just made is picked for both Learn and Quiz
    setMaker(null);
  };
  const removeMaker=()=>{
    if(!maker?.id)return;
    deleteSet(maker.id);
    set(prefs.batch==="u:"+maker.id?{batch:"all"}:prefs.quizSet===maker.id?{quizSet:"all"}:{});
    setMaker(null);
  };
  const pickOnMap=(n:string)=>{
    if(!maker||!makerPool.some(d=>d.k===n))return;
    const has=maker.picked.includes(n);
    setMaker({...maker,picked:has?maker.picked.filter(x=>x!==n):[...maker.picked,n]});
  };
  const inMaker=maker?new Set(maker.picked):null;

  const setupMap=mobile&&screen==="setup";
  // the back gesture: the set maker, then the settings sheet, then a round, and only then the continent
  useBack(screen!=="setup",()=>setScreen("setup"),LEVEL.inner);
  useBack(setupMap&&settingsOpen,()=>{setSettingsOpen(false);setMaker(null)},LEVEL.sheet);
  useBack(!!maker,()=>setMaker(null),LEVEL.ask);
  const startLabel=tab==="learn"
    ?`Start drill · ${learnCount} cards`
    :`Start quiz · ${quizCount} ${noun.many}`;
  const onStart=tab==="learn"?startLearn:startQuiz;

  /** phones: Learn and Quiz side by side, each starts in one tap and says what it starts; the one used last is the solid one */
  const quizName=flagsOn?"Name flags":cfg.kind==="find"?"Find on map":"Name capitals";
  const ctaBtn=(t:Prefs["tab"],label:string,mode:string,n:number,unit:string,start:()=>void)=>(
    <button type="button" className={"btn flex h-12 min-w-0 flex-col items-center justify-center gap-0 px-1 py-0 leading-tight"+(tab===t?"":" ghost")}
      aria-label={`${label}, ${mode}, ${n} ${unit}`} autoFocus={tab===t} onClick={start}>
      {label}<span className="whitespace-nowrap text-xs font-medium opacity-80 max-[359px]:text-[11px]">{mode} · {n}</span>
    </button>
  );

  const topicSeg=(full:boolean)=>(
    <Seg full={full} label="Topic" value={topic} onChange={pickTopic}
      options={[{value:"capitals" as Topic,label:"Capitals"},{value:"flags" as Topic,label:"Flags"}]}/>
  );

  const settingsBody=maker?(
    <SetMaker pool={makerPool} topic={topic} value={maker} onChange={setMaker} onSave={saveMaker}
      onCancel={()=>setMaker(null)} onDelete={maker.id?removeMaker:undefined}/>
  ):(
    <>
      {!mobile&&!us&&<div className="field">{topicSeg(true)}</div>}
      <div className="field">
        <Seg full label="Learn or quiz" value={tab} onChange={v=>{set({tab:v});setMapFocus(false)}}
          options={[
            {value:"learn",label:"Learn"},
            {value:"quiz",label:"Quiz"},
          ]}/>
      </div>
      {tab==="learn"
        ?<LearnSetup more={more} onMore={setMore} cn={cn} topic={topic} prefs={us?{...prefs,batch}:prefs} set={set} userSets={sets} onMaker={openMaker} onStart={startLearn}/>
        :<QuizSetup more={more} onMore={setMore} cn={cn} topic={topic} cfg={cfg} setCfg={c=>set({cfg:c})} sets={sets} setId={quizPick?prefs.quizSet:"all"} count={quizCount} total={quizPool} len={quizLen} onLen={v=>set({quizLen:v})}
          pool={itemsOf(cn,topic)} onSet={id=>set({quizSet:id})} onMaker={openMaker} onStart={startQuiz}/>}
    </>
  );

  const legend=screen!=="run"&&(
    <div className={"mlegend"+(us&&setupMap?" bottom-[calc(76px+env(safe-area-inset-bottom))]!":"")}>
      {maker?(
        <>
          <span><i className="sw" style={{background:"#fff"}}/>Not in the set</span>
          <span><i className="sw" style={{background:"rgba(0,48,87,.7)"}}/>In the set</span>
        </>
      ):(
        <>
          <span><i className="sw" style={{background:"#fff"}}/>Not started</span>
          <span><i className="sw" style={{background:"rgba(179,163,105,.55)"}}/>Learning</span>
          <span><i className="sw" style={{background:"rgba(0,48,87,.7)"}}/>Mastered</span>
        </>
      )}
    </div>
  );

  return(
    <>
      <ModalShell title={us?"US State Capitals":`${cn} ${flagsOn?"Flags":"Capitals"}`} sub={sub} onClose={onClose}
        // phones: flag rounds have no map at all, so the flag and the answer controls fit without scrolling
        hideMap={screen==="run"&&(mi===2||(mobile&&flagsOn))}
        setupMap={setupMap}
        drill={screen==="run"&&mi!==2}
        right={
          <DrillMap cn={cn} fill={fill} hl={hl} showLegend={screen!=="run"} bottomPad={setupMap?us?US_CTA_PAD:SETUP_CTA_PAD:0}
            onTap={!mobile&&screen==="setup"&&!maker?()=>setMapFocus(true):undefined}
            onPick={maker&&screen==="setup"?pickOnMap:undefined}>
            {legend}
            {cn==="North America"&&screen==="setup"&&!flagsOn&&!maker&&(
              // looks like the continent list's chips; a press here is not a tap on the map underneath
              <button type="button" className="chip absolute right-3 top-3 z-[3] min-w-[176px] shadow-sm transition-colors"
                aria-label={`US state capitals, ${usStats.mastered} of ${usStats.total} mastered`}
                onPointerDown={e=>e.stopPropagation()} onClick={onOpenUs}>
                <span className="top"><span className="nm">US state capitals</span><ArrowRightIcon size={14} className="self-center" aria-hidden="true"/></span>
                <span className="ct">{usStats.mastered} / {usStats.total} mastered</span>
                <span className="bar">
                  <i className="learn" style={{width:`${(usStats.mastered+usStats.learning)/usStats.total*100}%`}}/>
                  <i style={{width:`${usStats.mastered/usStats.total*100}%`}}/>
                </span>
              </button>
            )}
            {setupMap&&(
              <div className="setup-cta flex-wrap">
                {!us&&<div className="basis-full">{topicSeg(true)}</div>}
                <button type="button" className="icon-btn setup-gear" aria-label="Settings" onClick={()=>setSettingsOpen(true)}>
                  <GearIcon/>
                </button>
                {ctaBtn("learn","Learn",MODE_NAMES[mi],learnCount,"cards",()=>{if(tab!=="learn")set({tab:"learn"});startLearn()})}
                {ctaBtn("quiz","Quiz",quizName,quizCount,noun.many,startQuiz)}
              </div>
            )}
          </DrillMap>
        }>
        {screen==="setup"&&!mobile&&(
          mapFocus?(
            <div className="setup-compact">
              <p className="note">Tap Settings to change options.</p>
              <button type="button" className="btn ghost" onClick={()=>setMapFocus(false)}>Settings</button>
              <button className="btn" autoFocus onClick={onStart}>{startLabel}</button>
            </div>
          ):(
            <>
              {settingsBody}
              <p className="note map-tip">{maker?"Tap countries on the map to add or remove them.":"Tap the map to hide these settings."}</p>
            </>
          )
        )}

        {screen==="run"&&q&&(
          <>
            <div className="run-top">
              <button className="btn plain" onClick={()=>setScreen("setup")}>← Exit</button>
              <div className="prog"><i style={{width:`${(again?seen:seen-1)/total*100}%`}}/></div>
              <span className="count">{seen} / {total}</span>
            </div>
            <div className="q">
              {again&&<span className="tag">Missed earlier</span>}
              {!again&&q.r&&q.cn==="Africa"&&<span className="tag">{q.r} Africa</span>}
              {flagShown?(
                <>
                  <div className="kind">Which country's flag is this?</div>
                  <FlagImg key={q.k} k={q.k} priority alt="The flag to identify"
                    className="mx-auto mt-3 w-[min(100%,460px,calc(var(--vvh,100dvh)*.3))]"/>
                </>
              ):(
                <>
                  <div className="kind">{flagPick?"Find the flag of":c2k?"Capital of":`Which ${noun.one} has the capital`}</div>
                  <h3>{c2k||flagPick?q.k:q.c}</h3>
                </>
              )}
            </div>

            {mi===0&&(
              <>
                <button key={i} className={"flip"+(flipped?" on":"")} autoFocus={!flipped} onClick={flip}>
                  {flipped
                    ?(flagPick?<FlagImg k={q.k} alt={q.k} className="w-[min(60%,240px)] ring-white/40"/>:answerOf(q))
                    :"Tap to reveal"}
                </button>
                {gradeHint&&<p style={{visibility:flipped?"visible":"hidden"}} className="mt-3 mb-0 text-center text-sm text-muted-foreground">Did you know it?</p>}
                {/* always there, so nothing moves when the card is turned */}
                  <div className="row2" style={{marginTop:12,visibility:flipped?"visible":"hidden"}}>
                    <button className="btn bad" onClick={()=>gradeFlash(false)}>Missed<span className="kbd-only"><kbd>←</kbd></span></button>
                    <button className="btn ok" ref={el=>{if(el&&flipped){el.focus({preventScroll:true});el.scrollIntoView({block:"nearest"})}}} onClick={()=>gradeFlash(true)}>Got it<span className="kbd-only"><kbd>→</kbd></span></button>
                  </div>
              </>
            )}

            {mi===0&&<p className="kbd-hint"><Kbd>Space</Kbd> reveal · <Kbd>←</Kbd> missed · <Kbd>→</Kbd> got it</p>}
            {mi===1&&(
              <>
                {flagPick?(
                  <div className="grid grid-cols-2 gap-2.5">
                    {opts.map((o,n)=>{
                      const done=sel!==null,right=done&&o===answerOf(q),wrong=done&&sel===o&&o!==answerOf(q);
                      return(
                        <button key={o} type="button" aria-label={o} disabled={done} onClick={()=>choose(o)}
                          className={"relative rounded-2xl border-2 bg-white p-1.5 outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 "
                            +(right?"border-[var(--ok)] bg-[var(--ok-soft)]":wrong?"border-[var(--bad)] bg-[var(--bad-soft)]":done?"border-transparent opacity-60":"border-transparent hover:border-[var(--navy)]")}>
                          <FlagImg k={o} alt="" priority={n<2}/>
                          <span className="kbd-only absolute left-3 top-3 rounded bg-black/55 px-1.5 text-[11px] font-semibold text-white">{n+1}</span>
                          {done&&(right||wrong)&&(
                            <span className={"absolute inset-x-1.5 bottom-1.5 truncate rounded-b-[10px] px-2 py-1 text-center text-xs font-semibold text-white "+(right?"bg-[var(--ok)]":"bg-[var(--bad)]")}>{o}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ):(
                  <div className="opts">
                    {opts.map((o,n)=>{
                      const done=sel!==null,right=done&&o===answerOf(q),wrong=done&&sel===o&&o!==answerOf(q);
                      return(
                        <button key={o} className={"opt"+(right?" correct":"")+(wrong?" wrong":"")} disabled={done} onClick={()=>choose(o)}>
                          <span className="n">{n+1}</span>{o}
                        </button>
                      );
                    })}
                  </div>
                )}
                {/* a right answer moves on by itself; the space is always kept, so the options never shift */}
                <button className="btn" ref={el=>{if(el&&sel!==null&&!right){el.focus({preventScroll:true});el.scrollIntoView({block:"nearest"})}}}
                  style={{marginTop:12,visibility:sel!==null&&!right?"visible":"hidden"}} onClick={()=>next()}>{i+1>=queue.length?"Finish":"Next"}<span className="kbd-only"><kbd>↵</kbd></span></button>
              </>
            )}

            {mi===2&&(
              <form className="stack" onSubmit={submitTyped}>
                <input ref={inputRef} type="text" readOnly={!!fb&&!fb.ok} placeholder={c2k&&!flagsOn?"Type the capital…":`Type the ${noun.one}…`}
                  autoComplete="off" autoCapitalize="off" spellCheck={false} enterKeyHint="next" inputMode="text" onChange={onTyping}
                  onKeyDown={e=>{if(fb&&e.key==="Enter"){e.preventDefault();if(e.nativeEvent.isComposing||e.keyCode===229)return;next()}}}/>
                {fb&&(
                  <div className={"fb "+(fb.ok?"ok":"bad")}>
                    {fb.ok
                      ?(fb.close?<>Close enough. It's spelled <b>{answerOf(q)}</b></>:"Correct!")
                      :<>The answer is <b>{answerOf(q)}</b></>}
                  </div>
                )}
                {fb
                  ?<button type="button" className="btn next-btn" ref={el=>el?.scrollIntoView({block:"nearest"})} onClick={()=>next()}>{i+1>=queue.length?"Finish":"Next"}<span className="kbd-only"><kbd>↵</kbd></span></button>
                  :cfg.spell&&<button type="submit" className="btn">Check<span className="kbd-only"><kbd>↵</kbd></span></button>}
              </form>
            )}
          </>
        )}

        {screen==="done"&&<LearnDone res={res} topic={topic} onMissed={bad=>startRun(bad)} onRetry={()=>startRun(res.map(r=>r.it))} onNew={()=>setScreen("setup")} onClose={onClose}/>}
      </ModalShell>

      {setupMap&&(
        <BottomDrawer open={settingsOpen} onOpenChange={v=>{setSettingsOpen(v);if(!v)setMaker(null)}}
          title={maker?(maker.id?"Edit set":"Make a set"):"Settings"}>
          {settingsBody}
        </BottomDrawer>
      )}
    </>
  );
}

/** the settings few people change, folded away; what they are set to stays readable on the button */
function MoreOptions({open,onOpen,summary,children}:{open:boolean;onOpen:(v:boolean)=>void;summary:string[];children:ReactNode}){
  const id=useId();
  return(
    <>
      <button type="button" aria-expanded={open} aria-controls={open?id:undefined} onClick={()=>onOpen(!open)}
        className="mb-[22px] flex min-h-12 w-full items-center justify-between gap-3 rounded-[11px] border border-border bg-background px-3.5 py-2 text-left outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-primary">More options</span>
          {!open&&<span className="block text-xs text-muted-foreground">{summary.join(" · ")}</span>}
        </span>
        <ChevronDownIcon size={18} aria-hidden="true" className={"shrink-0 text-muted-foreground transition-transform"+(open?" rotate-180":"")}/>
      </button>
      {open&&<div id={id} className="[&>.field:last-child]:mb-[22px]!">{children}</div>}
    </>
  );
}

/** 10, 20 or all; nothing is pressed while a region or a set decides how many */
function HowMany({value,total,onChange}:{value:QuizLen|null;total:number;onChange:(v:QuizLen)=>void}){
  return total>QUIZ_LENS[0]&&(
    <Field label="How many">
      <Seg full label="How many" value={value??-1} onChange={v=>onChange(v as QuizLen)}
        options={QUIZ_LENS.filter(n=>n<total).map(n=>({value:n as number,label:n?String(n):`All ${total}`}))}/>
    </Field>
  );
}

/** quiet text buttons under a picker: make a set, or change the one in use */
function SetLinks({current,onMaker}:{current?:CustomSet;onMaker:(id:string|null)=>void}){
  const link="min-h-9 border-0 bg-transparent p-0 text-[13px] font-medium text-[var(--navy)] underline-offset-2 hover:underline outline-none focus-visible:underline";
  return(
    <div className="mt-1 flex flex-wrap gap-x-4">
      <button type="button" className={link} onClick={()=>onMaker(null)}>Make a set</button>
      {current&&<button type="button" className={link} onClick={()=>onMaker(current.id)}>Edit “{current.name}”</button>}
    </div>
  );
}

function LearnSetup({more,onMore,cn,topic,prefs,set,userSets,onMaker,onStart}:{
  more:boolean;onMore:(v:boolean)=>void;
  cn:Scope;topic:Topic;prefs:Prefs;set:(p:Partial<Prefs>)=>void;userSets:CustomSet[];onMaker:(id:string|null)=>void;onStart:()=>void;
}){
  const us=cn===US,noun=nounOf(cn),flagsOn=topic==="flags";
  const mi=studyMode(prefs);
  const a=itemsOf(cn,topic);
  const sets=Math.ceil(a.length/10);
  // sub-regions only exist for Africa, so they would be unlabelled on the world list
  const regions=cn=="World"?[]:[...new Set(a.map(d=>d.r).filter(Boolean))] as string[];
  // your own sets, with how many of their countries are on this map (a set with none here is not offered)
  const mine=us?[]:userSets.map(s=>({s,n:setWithin(s.id,a)?.length??0})).filter(x=>x.n>0);
  const valid=batchLen(prefs.batch,a.length)!==null||prefs.batch==="weak"||
    regions.some(r=>prefs.batch==="r:"+r)||(prefs.batch.startsWith("s:")&&+prefs.batch.slice(2)<sets)||
    mine.some(x=>prefs.batch==="u:"+x.s.id);
  const batch=valid?prefs.batch:"all";
  const count=batchItems(cn,batch,topic).length;
  const len=batchLen(batch,a.length);
  const region=batch.startsWith("r:")?batch.slice(2):null,mySet=mine.find(x=>batch==="u:"+x.s.id)?.s;
  const dirs=flagsOn?{c2k:"Flag → Country",k2c:"Country → Flag"}:{c2k:`${noun.One} → Capital`,k2c:`Capital → ${noun.One}`};
  const summary=[
    dirs[prefs.dir],
    len!==null?`Any ${noun.one}`:batch==="weak"?"Weakest 10":(region&&`${region} Africa`)??mySet?.name??`Set ${+batch.slice(2)+1}`,
    ...(mi===2?[prefs.cfg.spell?"Spell check on":"Spell check off"]:[]),
  ];
  const noType=flagsOn&&prefs.dir==="k2c";    // nothing to type when the answer is a flag
  return(
    <>
      <Field label="Study mode">
        <Seg full label="Study mode" value={mi} onChange={v=>set({mi:v})}
          options={MODE_NAMES.map((n,idx)=>({
            value:idx as 0|1|2,
            label:n,
            shortLabel:MODE_SHORT[idx],
            disabled:idx===2&&noType,
            title:idx===2&&noType?"Nothing to type when you pick the flag":undefined,
          }))}/>
      </Field>
      <HowMany value={len} total={a.length} onChange={v=>set({batch:LEN_BATCH[v]})}/>
      <Field label="Missed cards" info={REPEAT_INFO}>
        <div className="toggle-row">
          <Switch on={prefs.repeat} onChange={v=>set({repeat:v})} label="Bring missed cards back"/>
          <span>Bring missed cards back</span>
        </div>
      </Field>
      <MoreOptions open={more} onOpen={onMore} summary={summary}>
        <Field label="Direction">
          <Seg full label="Direction" value={prefs.dir} onChange={v=>set({dir:v})}
            options={[{value:"c2k",label:dirs.c2k},{value:"k2c",label:dirs.k2c}]}/>
        </Field>
        <Field label={us?"Which states":"Which countries"}>
          <select aria-label={us?"Which states":"Which countries"} value={len===null?batch:"any"} onChange={e=>set({batch:e.target.value==="any"?"rand":e.target.value})}>
            <option value="any">Any of the {a.length} {noun.many}</option>
            <option value="weak">Weakest 10 (needs practice)</option>
            {regions.length>0&&(
              <optgroup label="By region">
                {regions.map(r=><option key={r} value={"r:"+r}>{r} ({a.filter(d=>d.r===r).length})</option>)}
              </optgroup>
            )}
            <optgroup label="Sets of 10">
              {Array.from({length:sets},(_,n)=><option key={n} value={"s:"+n}>Set {n+1} ({n*10+1}–{Math.min(a.length,n*10+10)})</option>)}
            </optgroup>
            {mine.length>0&&(
              <optgroup label="My sets">
                {mine.map(({s,n})=><option key={s.id} value={"u:"+s.id}>{s.name} ({n})</option>)}
              </optgroup>
            )}
          </select>
          {!us&&<SetLinks current={mySet} onMaker={onMaker}/>}
        </Field>
        {mi===2&&(
          <Field label="Spelling" info={SPELL_INFO}>
            <div className="toggle-row">
              <Switch on={prefs.cfg.spell} onChange={v=>set({cfg:{...prefs.cfg,spell:v}})} label="Spell check"/>
              <span>{prefs.cfg.spell?"Spell check on":"Spell check off"}</span>
            </div>
          </Field>
        )}
      </MoreOptions>
      <button className="btn" autoFocus onClick={onStart}>Start drill · {count} cards</button>
    </>
  );
}

function QuizSetup({more,onMore,cn,topic,cfg,setCfg,sets,setId,count,total,len,onLen,pool,onSet,onMaker,onStart}:{
  more:boolean;onMore:(v:boolean)=>void;cn:Scope;topic:Topic;cfg:QuizCfg;setCfg:(c:QuizCfg)=>void;
  sets:CustomSet[];setId:string;count:number;/** how many there are to pick from */total:number;len:QuizLen;onLen:(v:QuizLen)=>void;pool:Country[];onSet:(id:string)=>void;onMaker:(id:string|null)=>void;onStart:()=>void;
}){
  const us=cn===US,noun=nounOf(cn);
  // your own sets, with how many of their countries are on this map (a set with none here is not offered)
  const mine=sets.map(s=>({s,n:setWithin(s.id,pool)?.length??0})).filter(x=>x.n>0);
  const up=(p:Partial<QuizCfg>)=>setCfg({...cfg,...p});
  const minutes=Math.round(cfg.seconds/60);
  const finding=topic!=="flags"&&cfg.kind==="find";
  const mySet=mine.find(x=>x.s.id===setId)?.s;
  const summary=[
    cfg.timerOn?`${minutes} min limit`:"No time limit",
    ...(finding?[cfg.prompt==="state"?`Shows the ${noun.one}`:"Shows the capital",...(cfg.hard?["Hard mode"]:[])]:[cfg.spell?"Spell check on":"Spell check off"]),
    ...(mySet?[mySet.name]:[]),
  ];
  const isPreset=TIMER_PRESETS.includes(cfg.seconds);
  // what is typed in the box; kept apart from the setting so "50" can be typed through "5"
  const [typed,setTyped]=useState(isPreset?"":String(minutes));
  return(
    <>
      {topic!=="flags"&&(
        <Field label="Quiz">
          <Seg full label="Quiz type" value={cfg.kind} onChange={v=>up({kind:v})}
            options={[{value:"find",label:`Find the ${noun.one}`},{value:"capital",label:"Name the capital"}]}/>
        </Field>
      )}

      <HowMany value={len} total={total} onChange={onLen}/>
      <MoreOptions open={more} onOpen={onMore} summary={summary}>
        {topic!=="flags"&&cfg.kind==="find"&&(
          <Field label="Show me" info={promptInfo(noun.one)}>
            <Seg full label="Show me" value={cfg.prompt??"capital"} onChange={v=>up({prompt:v})}
              options={[{value:"capital",label:"The capital"},{value:"state",label:`The ${noun.one}`}]}/>
          </Field>
        )}
        <Field label="Timer" info={TIMER_INFO}>
          <div className="toggle-row">
            <Switch on={cfg.timerOn} onChange={v=>up({timerOn:v})} label="Time limit"/>
            <span>{cfg.timerOn?"Time limit on":"No time limit"}</span>
          </div>
          {cfg.timerOn&&(
            <div className="presets">
              {TIMER_PRESETS.map(sec=>(
                <button key={sec} type="button" className="preset" aria-pressed={cfg.seconds===sec}
                  onClick={()=>{setTyped("");up({seconds:sec})}}>{sec/60} min</button>
              ))}
              <label className={"preset custom"+(isPreset?"":" on")}>
                <input type="number" inputMode="numeric" min={1} max={180} placeholder="Other" value={typed} aria-label="Custom minutes"
                  onChange={e=>{
                    setTyped(e.target.value);
                    const v=Math.round(+e.target.value);
                    if(v>=1)up({seconds:Math.min(180,v)*60});
                  }}
                  onBlur={()=>setTyped(isPreset?"":String(minutes))}/>
                <span>min</span>
              </label>
            </div>
          )}
        </Field>

        {cfg.kind==="find"&&topic!=="flags"?(
          <Field label="Mode" info={modeInfo(noun.one)}>
            <div className="toggle-row">
              <Switch on={cfg.hard} onChange={v=>up({hard:v})} label="Hard mode"/>
              <span>{cfg.hard?"Hard mode":"Normal"}</span>
            </div>
          </Field>
        ):(
          <Field label="Spelling" info={SPELL_INFO}>
            <div className="toggle-row">
              <Switch on={cfg.spell} onChange={v=>up({spell:v})} label="Spell check"/>
              <span>{cfg.spell?"Spell check on":"Spell check off"}</span>
            </div>
          </Field>
        )}
        {!us&&<Field label="Countries">
          {mine.length>0&&(
            <select aria-label="Countries to quiz" value={setId} onChange={e=>onSet(e.target.value)}>
              <option value="all">All {pool.length} countries</option>
              <optgroup label="My sets">
                {mine.map(({s,n})=><option key={s.id} value={s.id}>{s.name} ({n})</option>)}
              </optgroup>
            </select>
          )}
          <SetLinks current={mySet} onMaker={onMaker}/>
        </Field>}
      </MoreOptions>
      <button className="btn" autoFocus onClick={onStart}>Start quiz · {count} {noun.many}</button>
    </>
  );
}

function LearnDone({res,topic,onMissed,onRetry,onNew,onClose}:{
  res:{it:Country;ok:boolean}[];topic:Topic;onMissed:(bad:Country[])=>void;onRetry:()=>void;onNew:()=>void;onClose:()=>void;
}){
  const ok=res.filter(r=>r.ok).length,bad=res.filter(r=>!r.ok);
  const pct=res.length?Math.round(ok/res.length*100):0;
  return(
    <>
      <div className="done">
        <div className="eyebrow">Round complete</div>
        <div className="pct">{pct}%</div>
        <div style={{color:"var(--muted)",fontSize:14}}>{ok} of {res.length} correct</div>
      </div>
      {bad.length>0&&(
        <div className="review">
          <h4>To review</h4>
          <ul>{bad.map(r=>topic==="flags"
            ?<li key={r.it.k} className="flex items-center gap-3"><FlagImg k={r.it.k} alt="" className="w-12 shrink-0 rounded-md"/><b>{r.it.k}</b></li>
            :<li key={r.it.k}><b>{r.it.c}</b> · {r.it.k}</li>)}</ul>
        </div>
      )}
      <div className="stack">
        {bad.length>0&&<button className="btn" autoFocus onClick={()=>onMissed(bad.map(r=>r.it))}>Drill missed ({bad.length})</button>}
        <div className="row2">
          <button className="btn ghost" onClick={onRetry}>Retry batch</button>
          <button className="btn ghost" autoFocus={!bad.length} onClick={onNew}>New batch</button>
        </div>
        <button className="btn plain" onClick={onClose}>Back to map</button>
      </div>
    </>
  );
}
