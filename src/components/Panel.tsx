import {useEffect,useId,useRef,useState} from "react";
import {toast} from "sonner";
import {ArrowUpRightIcon,CoffeeIcon} from "lucide-react";
import {CONT_NAMES,type ContinentName} from "../data";
import {COMFORT_CHARS,currentCode,restoreCode} from "../backup";
import {useDailyAll} from "../daily";
import {useHistory} from "../history";
import {overall,stats,useProgress,type Topic} from "../progress";
import {CROSS,SET_INFO,updateSettings,useSettings,type CountrySet} from "../sets";
import {useWorldUnlocked} from "../unlock";
import {HistoryTab} from "./HistoryTab";
import {BottomDrawer} from "./Drawer";
import {InfoPopover} from "./InfoPopover";
import {ResetProgressDialog} from "./ResetProgressDialog";
import {Kbd,Seg,Switch} from "./ui";
import {Button} from "./ui/button";
import {Textarea} from "./ui/textarea";
import {ToggleGroup,ToggleGroupItem} from "./ui/toggle-group";

const SET_NOTE:Record<CountrySet,string>={
  un:"UN members only",
  obs:"UN members + Vatican City, Palestine",
  all:"Everyone above + 7 more states",
};

type View="progress"|"history"|"settings";
const TABS:{value:View;label:string}[]=[{value:"progress",label:"Progress"},{value:"history",label:"History"},{value:"settings",label:"Settings"}];

interface SharedProps{
  /** open a continent's drill; `topic` is the Capitals / Flags view the player was looking at */
  onOpen:(cn:ContinentName,topic?:Topic)=>void;
  onHover:(cn:ContinentName|null)=>void;
}

interface AboutProps extends SharedProps{
  /** History tab: start a quiz on the countries missed most */
  onPractice:(topic:Topic,countries:string[])=>void;
  /** History tab: a day's Daily Capitals results */
  onOpenDaily:(day:number)=>void;
  open:boolean;
  onOpenChange:(open:boolean)=>void;
  mobile:boolean;
}

const Bar=({mastered,learning,total}:{mastered:number;learning:number;total:number})=>(
  <span className="bar">
    <i className="learn" style={{width:`${(mastered+learning)/total*100}%`}}/>
    <i style={{width:`${mastered/total*100}%`}}/>
  </span>
);

/** one number, one bar; the rules of mastery live in the (i) next to the title */
const ProgressInfo=()=>(
  <InfoPopover label="How progress works">
    <p>Darker continents on the map are ones you know better. Capitals and flags are tracked separately, and the map shows your capitals.</p>
    <p className="mt-2">Each correct answer moves a country up a step and each miss moves it back one. Two steps up and it is mastered. Progress is saved in this browser.</p>
  </InfoPopover>
);

function ProgressBody({onOpen,onHover}:SharedProps){
  const [topic,setTopic]=useState<Topic>("capitals");
  const o=overall(topic);
  return(
    <>
      <div className="mb-3">
        <Seg full label="Capitals or flags" value={topic} onChange={setTopic}
          options={[{value:"capitals" as Topic,label:"Capitals"},{value:"flags" as Topic,label:"Flags"}]}/>
      </div>
      <div className="p-hero">
        <div className="p-big">{o.mastered}<span> / {o.total} mastered</span><ProgressInfo/></div>
        <span className="p-learning"><i aria-hidden="true"/>{o.learning} learning</span>
      </div>
      <Bar mastered={o.mastered} learning={o.learning} total={o.total}/>
      <div className="p-sec" style={{marginTop:14,paddingTop:6}}>
        {CONT_NAMES.map(cn=>{
          const s=stats(cn,topic);
          return(
            <button key={cn} type="button" className="p-row" onClick={()=>onOpen(cn,topic)}
              onMouseEnter={()=>onHover(cn)} onMouseLeave={()=>onHover(null)}>
              <span className="nm">{cn}</span><span className="ct">{s.mastered} / {s.total}</span>
              <Bar mastered={s.mastered} learning={s.learning} total={s.total}/>
            </button>
          );
        })}
      </div>
      <SupportCreator/>
    </>
  );
}

const REPO_URL="https://github.com/tobi-obitayo/capitals-app";

const GitHubMark=()=>(
  <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
    <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z"/>
  </svg>
);

/** set to your Ko-fi page (e.g. "https://ko-fi.com/yourname"); the button only shows once this is filled in */
const KOFI_URL="https://ko-fi.com/tobiobitayo";

const supportLink="text-foreground no-underline hover:text-accent-foreground";

/** quiet footer of the Progress tab: one sentence, one or two links */
function SupportCreator(){
  return(
    <div className="p-sec">
      <div className="lbl">Support the creator</div>
      <p className="text-xs leading-relaxed text-muted-foreground">
        Learn Capitals is free, open source and has no ads. If it helped you learn, {KOFI_URL?"a star or a coffee":"a star on GitHub"} means a lot.
      </p>
      <div className={"mt-3 grid gap-2"+(KOFI_URL?" grid-cols-2":"")}>
        <Button asChild variant="outline" size="sm" className={supportLink}>
          <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
            <GitHubMark/>{KOFI_URL?"GitHub":"Star on GitHub"}<ArrowUpRightIcon className="text-muted-foreground"/>
          </a>
        </Button>
        {KOFI_URL&&(
          <Button asChild variant="outline" size="sm" className={supportLink}>
            <a href={KOFI_URL} target="_blank" rel="noopener noreferrer">
              <CoffeeIcon/>Ko-fi<ArrowUpRightIcon className="text-muted-foreground"/>
            </a>
          </Button>
        )}
      </div>
    </div>
  );
}

const count=(n:number,one:string,many:string)=>n?[`${n} ${n===1?one:many}`]:[];

/** the backup as a text file: phones get the share sheet (Save to Files, AirDrop), computers a download */
async function saveFile(code:string){
  const d=new Date(),pad=(n:number)=>String(n).padStart(2,"0");
  const name=`learn-capitals-backup-${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}.txt`;
  const file=new File([code],name,{type:"text/plain"});
  if(matchMedia("(pointer: coarse)").matches&&navigator.canShare?.({files:[file]})){
    try{await navigator.share({files:[file]});return}
    catch(e){if((e as Error).name==="AbortError")return}   // closed the sheet: nothing to do
  }
  const a=document.createElement("a");
  a.href=URL.createObjectURL(file);a.download=name;
  document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),10_000);
}

/** copy code: back up progress as one pasteable line (see src/backup.ts for the format and the privacy notes) */
function BackupSection(){
  const [mode,setMode]=useState<"copy"|"restore"|null>(null);
  const [shown,setShown]=useState("");
  const [error,setError]=useState("");
  const areaRef=useRef<HTMLTextAreaElement>(null);
  const areaId=useId();
  const fileRef=useRef<HTMLInputElement>(null);
  useProgress();useHistory();useDailyAll();
  /** many Dailies and quizzes make a long code: a file is easier to keep */
  const long=currentCode().length>COMFORT_CHARS;

  const copy=async(log=true)=>{
    const code=currentCode(log);
    setError("");
    try{
      await navigator.clipboard.writeText(code);
      setMode(null);
      toast("Code copied. Keep it somewhere safe.");
    }catch{
      // clipboard blocked: show the code so it can be copied by hand
      setShown(code);setMode("copy");
      requestAnimationFrame(()=>areaRef.current?.select());
    }
  };
  const restore=(text=areaRef.current?.value??"")=>{
    const r=restoreCode(text);
    if(!r.ok){setError(r.error);return}
    setMode(null);setError("");
    const got=[...count(r.updated,"place","places"),...count(r.quizzes,"quiz","quizzes"),...count(r.dailies,"Daily","Dailies")];
    toast(got.length?`Restored ${got.join(", ")}`:"Already up to date");
  };
  const pickFile=async(f:File|undefined)=>{
    if(!f)return;
    if(f.size>1_000_000){setError("That file is too big to be a Learn Capitals backup.");return}
    try{restore(await f.text())}catch{setError("That file could not be read.")}
  };

  return(
    <div className="p-sec">
      <div className="lbl">Back up progress
        <InfoPopover label="About backup codes">
          <p>Progress lives only in this browser. Copy a code, keep it in your notes, and paste it on another device or after clearing your data. A long one is saved as a file instead.</p>
          <p className="mt-2">Making a backup uploads nothing. It holds your levels for countries, flags and US states, your quiz history, and your Daily results with where you tapped.</p>
          <p className="mt-2">Restoring adds to what is here: the higher level wins, and a Daily played twice keeps the first go.</p>
        </InfoPopover>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {long
          ?<Button type="button" variant="outline" size="sm" onClick={()=>saveFile(currentCode())}>Save file</Button>
          :<Button type="button" variant="outline" size="sm" onClick={()=>copy()}>Copy code</Button>}
        <Button type="button" variant="outline" size="sm" aria-expanded={mode==="restore"}
          onClick={()=>{setError("");setShown("");setMode(m=>m==="restore"?null:"restore")}}>Restore</Button>
      </div>
      {long&&!mode&&<Button type="button" variant="link" size="sm" className="mt-1 h-9 px-0 text-xs" onClick={()=>copy(false)}>Copy a short code (levels only)</Button>}
      {mode&&(
        <div className="mt-3 grid gap-2">
          <Textarea key={mode} ref={areaRef} id={areaId} rows={3} spellCheck={false} autoCapitalize="off" autoCorrect="off" autoComplete="off"
            aria-label={mode==="copy"?"Your code":"Paste your code"} aria-invalid={!!error} aria-describedby={error?areaId+"-err":undefined}
            readOnly={mode==="copy"} defaultValue={shown} placeholder="CAP1-…" autoFocus={mode==="restore"}
            onChange={()=>setError("")}
            className="min-h-0 resize-none break-all font-mono text-base md:text-xs"/>
          {error&&<p id={areaId+"-err"} role="alert" className="text-xs text-destructive">{error}</p>}
          {mode==="restore"
            ?<div className="grid grid-cols-2 gap-2">
              <Button type="button" size="sm" onClick={()=>restore()}>Restore progress</Button>
              <Button type="button" variant="outline" size="sm" onClick={()=>fileRef.current?.click()}>Choose a file</Button>
              <input ref={fileRef} type="file" accept=".txt,text/plain" hidden aria-label="Backup file"
                onChange={e=>{void pickFile(e.target.files?.[0]);e.target.value=""}}/>
            </div>
            :<p className="text-xs text-muted-foreground">This browser blocked copying. Select the code above and copy it.</p>}
        </div>
      )}
    </div>
  );
}

function SettingsBody({onReset}:{onReset:()=>void}){
  const settings=useSettings();
  const worldOpen=useWorldUnlocked();
  return(
    <>
      <div className="lbl">Countries
        <InfoPopover label="About the country sets">
          <p>Applies to the map, the drills and every quiz. Progress is kept per country, so you can switch back and forth.</p>
          <p className="mt-2"><b className="text-foreground">195</b> adds the UN observers Vatican City and Palestine. <b className="text-foreground">202</b> also adds Kosovo, Taiwan, Western Sahara, Somaliland, Northern Cyprus, Cook Islands and Niue.</p>
          <p className="mt-2">Anyone left out is greyed on the map. Somaliland counts as Somalia and Northern Cyprus as Cyprus until all states are on.</p>
        </InfoPopover>
      </div>
      <ToggleGroup type="single" spacing={1} value={settings.set} aria-label="Which countries count"
        onValueChange={v=>{if(v)updateSettings({set:v as CountrySet})}}
        className="w-full rounded-[10px] border border-border bg-muted p-[3px]">
        {(Object.keys(SET_INFO) as CountrySet[]).map(k=>(
          <ToggleGroupItem key={k} value={k}
            className="h-10 flex-1 rounded-[7px] font-semibold tabular-nums text-muted-foreground hover:bg-transparent hover:text-primary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
            aria-label={`${SET_INFO[k].label}, ${SET_INFO[k].total} countries`}>
            {SET_INFO[k].short}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <div className="p-sub">{SET_NOTE[settings.set]}</div>
      <div className="toggle-row p-toggle">
        <Switch on={settings.cross} onChange={v=>updateSettings({cross:v})} label="Transcontinental"/>
        <span>Transcontinental</span>
        <InfoPopover label="About transcontinental countries">
          <p>Also quizzed in the neighbouring continent: {Object.entries(CROSS).map(([k,cn])=>`${k} (${cn})`).join(", ")}.</p>
          <p className="mt-2">Off, each one stays in a single continent (Russia in Europe, Turkey in Asia).</p>
        </InfoPopover>
      </div>

      <div className="toggle-row p-toggle">
        <Switch on={!!settings.dailyContinentFirst} onChange={v=>updateSettings({dailyContinentFirst:v})} label="Daily: continent first"/>
        <span>Daily: continent first</span>
        <InfoPopover label="About continent first">
          <p>On, a tap on the Daily's world map opens that continent's map, and your next tap there is your guess.</p>
          <p className="mt-2">Off, a tap drops a pin you can move, and Guess locks it in. The continent buttons still zoom in either way.</p>
        </InfoPopover>
      </div>

      <div className="toggle-row p-toggle">
        <Switch on={!settings.compareOff} onChange={v=>updateSettings({compareOff:!v})} label="Compare anonymously"/>
        <span>Compare anonymously</span>
        <InfoPopover label="About comparing anonymously">
          <p>On, finishing a Daily sends its number and your five round scores, so your results can say how you did against everyone else.</p>
          <p className="mt-2">They are only added to totals: no name, account, cookie, or where you tapped. The comparison shows once there are 20 scores to compare with.</p>
          <p className="mt-2">Off, your scores are not sent and no comparison shows.</p>
        </InfoPopover>
      </div>

      <div className="p-sec kbd-only">
        <div className="lbl">Shortcuts
          <InfoPopover label="Map gestures">
            <p>Globe: drag to spin in any direction, scroll or pinch to zoom.</p>
          </InfoPopover>
        </div>
        <div className="keys2">
          <div><span className="k"><Kbd>1</Kbd>–<Kbd>6</Kbd></span>Continent</div>
          {worldOpen&&<div><span className="k"><Kbd>7</Kbd></span>World</div>}
          <div><span className="k"><Kbd>C</Kbd></span>List</div>
          <div><span className="k"><Kbd>F</Kbd></span>Flat / Globe</div>
          <div><span className="k"><Kbd>I</Kbd></span>This panel</div>
          <div><span className="k"><Kbd>Esc</Kbd></span>Close</div>
        </div>
      </div>
      <div className="p-sec touch-only">
        <div className="p-sub" style={{marginTop:0}}>Tap a continent · drag to spin · pinch to zoom</div>
      </div>

      <BackupSection/>

      <button type="button" className="link reset-link" onClick={onReset}>Reset all progress</button>
    </>
  );
}

/** One surface, three tabs: Progress (default), History and Settings. bottom drawer on mobile, left inspector on desktop. */
export function AboutPanel({open,onOpenChange,onOpen,onHover,onPractice,onOpenDaily,mobile}:AboutProps){
  useProgress();
  const [view,setView]=useState<View>("progress");
  const [resetOpen,setResetOpen]=useState(false);

  // always reopens on Progress (after the sheet has slid away, so its content does not jump)
  useEffect(()=>{
    if(open)return;
    setResetOpen(false);
    const id=window.setTimeout(()=>setView("progress"),300);
    return()=>window.clearTimeout(id);
  },[open]);

  const tabs=(full:boolean)=><Seg full={full} label="Progress, history or settings" value={view} onChange={setView} options={TABS}/>;

  const body=view==="progress"
    ?<ProgressBody onOpen={onOpen} onHover={onHover}/>
    :view==="history"
      ?<HistoryTab onPractice={onPractice} onOpenDaily={onOpenDaily}/>
      :<SettingsBody onReset={()=>setResetOpen(true)}/>;

  const dialog=<ResetProgressDialog open={resetOpen} onOpenChange={setResetOpen}/>;

  if(mobile){
    return(
      <BottomDrawer open={open} onOpenChange={onOpenChange} title="About and progress" header={tabs(true)}>
        {body}
        {/* inside the sheet, so opening it does not count as an outside interaction that closes the sheet */}
        {dialog}
      </BottomDrawer>
    );
  }

  if(!open)return null;

  return(
    <>
      <div className="panel" id="panel" role="dialog" aria-label="About and progress">
        <div className="p-head">
          {tabs(false)}
          <button type="button" className="icon-btn panel-x" aria-label="Close" onClick={()=>onOpenChange(false)}>✕</button>
        </div>
        {body}
      </div>
      {dialog}
    </>
  );
}
