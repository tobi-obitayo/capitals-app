import {useEffect,useRef,useState} from "react";
import {US,nounOf,type Country} from "../data";
import {itemByName} from "../sets";
import {score,type ItemResult,type QuizResult,type Status} from "../quiz";
import {BAD_FILL,NONE_FILL,OK_FILL} from "../map/palette";
import {fmtTime} from "../util";
import {DrillMap} from "./DrillMap";
import {Seg} from "./ui";
import {ModalShell} from "./ModalShell";
import {FlagImg} from "./FlagImg";
import type {Comparison,QuizRun} from "../history";

interface Props{
  result:QuizResult;
  /** how this run compares with earlier runs of the same quiz */
  cmp?:Comparison;
  onRetry:()=>void;
  onReview:(missed:Country[])=>void;
  onSetup:()=>void;
  onClose:()=>void;
}

const REASON={done:"Quiz complete",time:"Time's up",giveup:"You gave up"} as const;

const pctOf=(r:QuizRun)=>r.n?Math.round(r.ok/r.n*100):0;

/** one quiet line under the score: a new best, or the best and last scores of this same quiz */
function CompareLine({cmp}:{cmp?:Comparison}){
  if(!cmp?.best)return null;
  if(cmp.newBest)return <div className="res-cmp best">New best · was {pctOf(cmp.best)}% in {fmtTime(cmp.best.sec)}</div>;
  const last=cmp.prev&&cmp.prev!==cmp.best?` · Last ${pctOf(cmp.prev)}%`:"";
  return <div className="res-cmp">Best {pctOf(cmp.best)}% in {fmtTime(cmp.best.sec)}{last}</div>;
}

function detail(r:QuizResult,it:ItemResult){
  if(it.status==="ok")return r.cfg.kind==="find"&&it.attempts===0?"First try":"";
  if(it.status==="unseen")return "Not reached";
  if(r.cfg.kind!=="find")return it.typed?`You typed “${it.typed}”`:"Skipped";
  if(it.attempts>0)return `${it.attempts} wrong tap${it.attempts>1?"s":""}`;
  return "Skipped";
}

type Group=Status|"unseen";
const GROUPS:{id:Group;name:string}[]=[{id:"bad",name:"Missed"},{id:"ok",name:"Got it"},{id:"unseen",name:"Not reached"}];
const FILL:Record<Group,string>={ok:OK_FILL,bad:BAD_FILL,unseen:NONE_FILL};

/** the legend with "Not reached" is wide enough to cover the south of a continent on phones, so the map stays above it (the US map always does) */
const LEGEND_H=44;
const MOBILE_MQ="(max-width:900px)";

/** Percentage, every answer (missed first) and the map in green and red; countries the quiz never got to are grey, not missed. */
export function QuizResults({result,cmp,onRetry,onReview,onSetup,onClose}:Props){
  const {ok,total,pct}=score(result);
  const missed=result.items.filter(i=>i.status==="bad");
  const groups=GROUPS.map(g=>({...g,items:result.items.filter(i=>i.status===g.id)})).filter(g=>g.items.length>0);
  const unseen=groups.some(g=>g.id==="unseen");
  const statusOf=new Map(result.items.map(i=>[i.k,i.status]));
  const fill=(n:string)=>statusOf.has(n)?FILL[statusOf.get(n)!]:"#FFFFFF";
  // tap/hover a row lifts its country on the map; map tap sticks the highlight
  const [hover,setHover]=useState<{k:string;from:"list"|"map"}|null>(null);
  const rows=useRef(new Map<string,HTMLLIElement>());
  useEffect(()=>{
    if(hover?.from==="map")rows.current.get(hover.k)?.scrollIntoView?.({block:"nearest",behavior:"smooth"});
  },[hover]);
  const [tab,setTab]=useState<Group>("bad");
  const kindName=result.cfg.kind==="find"?`Find the ${nounOf(result.cn).one}`:result.cfg.kind==="flag"?"Name the flag":"Name the capital";
  const flags=result.cfg.kind==="flag";

  const select=(k:string,from:"list"|"map")=>{
    setHover(h=>h?.k===k&&from==="list"?null:{k,from});
  };

  const row=(it:ItemResult)=>{
    const c=itemByName(result.cn,it.k)!;
    const good=it.status==="ok";
    return(
      <li key={it.k} className={it.status+(hover?.k===it.k?" hot":"")} tabIndex={0}
        ref={el=>{if(el)rows.current.set(it.k,el);else rows.current.delete(it.k)}}
        onPointerEnter={e=>{if(e.pointerType!=="touch")setHover({k:it.k,from:"list"})}}
        onPointerLeave={e=>{if(e.pointerType!=="touch")setHover(h=>h?.k===it.k&&h.from==="list"?null:h)}}
        onClick={()=>select(it.k,"list")}
        onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();select(it.k,"list")}}}
        onFocus={()=>setHover({k:it.k,from:"list"})}
        onBlur={()=>setHover(h=>h?.k===it.k&&h.from==="list"?null:h)}>
        <span className="mk" aria-label={good?"Correct":it.status==="bad"?"Missed":"Not reached"}>{good?"✓":it.status==="bad"?"✗":"–"}</span>
        {flags&&<FlagImg k={c.k} alt="" className="w-11 shrink-0 rounded-md"/>}
        <span className="who"><b>{c.k}</b>{!flags&&<span className="cap">{c.c}</span>}</span>
        <span className="why">{detail(result,it)}</span>
      </li>
    );
  };

  const shown=groups.find(g=>g.id===tab)??groups[0];

  return(
    <ModalShell title={`${result.cn} · ${kindName}`} sub="Results" onClose={onClose}
      right={(
        <DrillMap cn={result.cn} fill={fill} hl={null} emph={hover?.k??null}
          bottomPad={unseen&&result.cn!==US&&matchMedia(MOBILE_MQ).matches?LEGEND_H:0}
          onHover={n=>{
            if(n&&statusOf.has(n))setTab(statusOf.get(n)!);
            setHover(n&&statusOf.has(n)?{k:n,from:"map"}:null);
          }}>
          <div className="mlegend">
            {groups.map(g=><span key={g.id}><i className="sw" style={{background:FILL[g.id]}}/>{g.name}</span>)}
          </div>
        </DrillMap>
      )}>
      <div className="res-wrap">
        <div className="res-sum">
          <div className="pct">{pct}%</div>
          <div className="res-meta">
            <div className="eyebrow">{REASON[result.reason]}</div>
            <div className="res-sub">
              {ok} of {total} correct · {fmtTime(result.elapsed)}{result.cfg.hard&&result.cfg.kind==="find"?" · Hard mode":""}
            </div>
            <CompareLine cmp={cmp}/>
          </div>
        </div>
        <div className="resbar" aria-hidden="true">
          <i className="g" style={{width:`${ok/total*100}%`}}/><i className="r" style={{width:`${missed.length/total*100}%`}}/>
        </div>

        {groups.length>1
          ?<div className="res-tabs"><Seg full label="Which answers" value={shown.id} onChange={setTab}
              options={groups.map(g=>({value:g.id,label:`${g.name} (${g.items.length})`}))}/></div>
          :shown&&<h4 className="res-title">{shown.name} ({shown.items.length})</h4>}
        <div className="reslist"><ul>{shown?.items.map(row)}</ul></div>

        <div className="res-actions">
          {missed.length>0&&(
            <button className="btn" autoFocus onClick={()=>onReview(missed.map(m=>itemByName(result.cn,m.k)!))}>Review missed ({missed.length})</button>
          )}
          <div className="res-row">
            <button className="btn ghost" autoFocus={missed.length===0} onClick={onRetry}>Try again</button>
            <button className="btn ghost" onClick={onSetup}>Quiz settings</button>
            <button className="btn plain" onClick={onClose}>Back to map</button>
          </div>
        </div>
      </div>
    </ModalShell>
  );
}
