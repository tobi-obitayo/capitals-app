import {useEffect,useRef,useState} from "react";
import {nounOf,type Country} from "../data";
import {itemByName} from "../sets";
import {score,type ItemResult,type QuizResult} from "../quiz";
import {BAD_FILL,OK_FILL} from "../map/mini";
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

/** Percentage, every answer (missed first) and the map in green and red. */
export function QuizResults({result,cmp,onRetry,onReview,onSetup,onClose}:Props){
  const {ok,total,pct}=score(result);
  const missed=result.items.filter(i=>i.status!=="ok");
  const got=result.items.filter(i=>i.status==="ok");
  const statusOf=new Map(result.items.map(i=>[i.k,i.status]));
  const fill=(n:string)=>statusOf.get(n)==="ok"?OK_FILL:statusOf.has(n)?BAD_FILL:"#FFFFFF";
  // tap/hover a row lifts its country on the map; map tap sticks the highlight
  const [hover,setHover]=useState<{k:string;from:"list"|"map"}|null>(null);
  const rows=useRef(new Map<string,HTMLLIElement>());
  useEffect(()=>{
    if(hover?.from==="map")rows.current.get(hover.k)?.scrollIntoView?.({block:"nearest",behavior:"smooth"});
  },[hover]);
  const [tab,setTab]=useState<"missed"|"got">("missed");
  const kindName=result.cfg.kind==="find"?`Find the ${nounOf(result.cn).one}`:result.cfg.kind==="flag"?"Name the flag":"Name the capital";
  const flags=result.cfg.kind==="flag";

  const select=(k:string,from:"list"|"map")=>{
    setHover(h=>h?.k===k&&from==="list"?null:{k,from});
  };

  const row=(it:ItemResult)=>{
    const c=itemByName(result.cn,it.k)!;
    const good=it.status==="ok";
    return(
      <li key={it.k} className={(good?"ok":"bad")+(hover?.k===it.k?" hot":"")} tabIndex={0}
        ref={el=>{if(el)rows.current.set(it.k,el);else rows.current.delete(it.k)}}
        onPointerEnter={e=>{if(e.pointerType!=="touch")setHover({k:it.k,from:"list"})}}
        onPointerLeave={e=>{if(e.pointerType!=="touch")setHover(h=>h?.k===it.k&&h.from==="list"?null:h)}}
        onClick={()=>select(it.k,"list")}
        onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();select(it.k,"list")}}}
        onFocus={()=>setHover({k:it.k,from:"list"})}
        onBlur={()=>setHover(h=>h?.k===it.k&&h.from==="list"?null:h)}>
        <span className="mk" aria-label={good?"Correct":"Missed"}>{good?"✓":"✗"}</span>
        {flags&&<FlagImg k={c.k} alt="" className="w-11 shrink-0 rounded-md"/>}
        <span className="who"><b>{c.k}</b>{!flags&&<span className="cap">{c.c}</span>}</span>
        <span className="why">{detail(result,it)}</span>
      </li>
    );
  };

  const both=missed.length>0&&got.length>0;
  const shown=tab==="missed"&&missed.length>0||got.length===0?missed:got;
  const shownName=shown===missed?"Missed":"Got it";

  return(
    <ModalShell title={`${result.cn} · ${kindName}`} sub="Results" onClose={onClose}
      right={(
        <DrillMap cn={result.cn} fill={fill} hl={null} emph={hover?.k??null}
          onHover={n=>{
            if(n&&statusOf.has(n))setTab(statusOf.get(n)==="ok"?"got":"missed");
            setHover(n&&statusOf.has(n)?{k:n,from:"map"}:null);
          }}>
          <div className="mlegend">
            <span><i className="sw" style={{background:OK_FILL}}/>Got it</span>
            <span><i className="sw" style={{background:BAD_FILL}}/>Missed</span>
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
          <i className="g" style={{width:`${ok/total*100}%`}}/><i className="r" style={{width:`${(total-ok)/total*100}%`}}/>
        </div>

        {both
          ?<div className="res-tabs"><Seg full label="Missed or got it" value={shown===missed?"missed":"got"} onChange={setTab}
              options={[{value:"missed",label:`Missed (${missed.length})`},{value:"got",label:`Got it (${got.length})`}]}/></div>
          :<h4 className="res-title">{shownName} ({shown.length})</h4>}
        <div className="reslist"><ul>{shown.map(row)}</ul></div>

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
