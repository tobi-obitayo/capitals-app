import{useMemo,useState}from"react";
import type{Country}from"../data";
import{MAX_NAME}from"../customSets";
import{isMastered,type Topic}from"../progress";
import{Input}from"./ui/input";

export interface MakerState{
  /** the set being edited, or null for a new one */
  id:string|null;
  name:string;
  /** country names; may include countries outside this map (they are kept as they are) */
  picked:string[];
}

interface Props{
  /** the countries on this map: the ones that can be ticked here */
  pool:Country[];
  topic:Topic;
  value:MakerState;
  onChange:(v:MakerState)=>void;
  onSave:()=>void;
  onCancel:()=>void;
  onDelete?:()=>void;
}

const plain=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();

/**
 * Build or edit your own set of countries. Tick them in the list, or (on a big screen) tap them on the map.
 * Optional and out of the way: it only appears when someone asks for it from the Learn or Quiz setup.
 */
export function SetMaker({pool,topic,value,onChange,onSave,onCancel,onDelete}:Props){
  const[q,setQ]=useState("");
  const[sure,setSure]=useState(false);
  const picked=useMemo(()=>new Set(value.picked),[value.picked]);
  const here=pool.filter(d=>picked.has(d.k)).length;
  const shown=useMemo(()=>{
    const t=plain(q.trim());
    return t?pool.filter(d=>plain(d.k).includes(t)||plain(d.c).includes(t)):pool;
  },[pool,q]);

  const put=(names:string[],on:boolean)=>{
    const next=new Set(value.picked);
    for(const n of names){if(on)next.add(n);else next.delete(n)}
    onChange({...value,picked:[...next]});
  };
  const toggle=(k:string)=>put([k],!picked.has(k));
  const quick="rounded-full border border-border bg-white px-3 min-h-9 text-[13px] font-medium text-[var(--navy)] hover:bg-[var(--navy-soft)] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";

  return(
    <div className="stack" role="group" aria-label={value.id?"Edit set":"Make a set"}>
      <div className="field">
        <label className="lbl" htmlFor="set-name">Name</label>
        <Input id="set-name" value={value.name} maxLength={MAX_NAME} placeholder="e.g. Horn of Africa" autoComplete="off"
          onChange={e=>onChange({...value,name:e.target.value})}/>
      </div>

      <div className="field">
        <div className="lbl">Countries · <span aria-live="polite">{here} of {pool.length} picked</span></div>
        <Input type="search" value={q} placeholder="Search…" aria-label="Search countries" autoComplete="off"
          onChange={e=>setQ(e.target.value)}/>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className={quick} onClick={()=>put(pool.map(d=>d.k),true)}>All</button>
          <button type="button" className={quick} onClick={()=>put(pool.map(d=>d.k),false)}>None</button>
          <button type="button" className={quick}
            onClick={()=>put(pool.filter(d=>!isMastered(d.k,topic)).map(d=>d.k),true)}>Add not mastered</button>
        </div>
        <ul className="m-0 mt-2 max-h-[min(36vh,320px)] list-none overflow-y-auto rounded-xl border border-border bg-white p-0">
          {shown.map(d=>(
            <li key={d.k} className="m-0 border-b border-border/60 last:border-b-0">
              <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-[var(--navy-soft)]">
                <input type="checkbox" className="size-4 accent-[var(--navy)]" checked={picked.has(d.k)} onChange={()=>toggle(d.k)}/>
                <span className="flex-1">{d.k}</span>
                {topic==="capitals"&&<span className="text-xs text-muted-foreground">{d.c}</span>}
              </label>
            </li>
          ))}
          {shown.length===0&&<li className="px-3 py-3 text-sm text-muted-foreground">Nothing matches “{q}”.</li>}
        </ul>
      </div>

      <button type="button" className="btn" disabled={value.picked.length===0} onClick={onSave}>
        {value.id?"Save changes":"Save set"}
      </button>
      <button type="button" className="btn ghost" onClick={onCancel}>Cancel</button>
      {onDelete&&(
        <button type="button" className="btn plain" onClick={()=>{if(sure)onDelete();else setSure(true)}}>
          {sure?"Tap again to delete this set":"Delete set"}
        </button>
      )}
    </div>
  );
}
