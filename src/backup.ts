import {ALL,CONT_NAMES,US,WORLD,type Scope} from "./data";
import {countriesIn} from "./sets";
import {dayNumber,getDailyAll,MAX_POINTS,mergeDaily,ROUNDS,type DailyRecord,type DailyRound,type DailyStore} from "./daily";
import {getHistory,mergeHistory,type QuizRun} from "./history";
import {lvl,mergeProgress} from "./progress";
import {unlockWorld,worldUnlocked} from "./unlock";

/**
 * Copy code: your progress as one pasteable line, so it survives clearing the browser or moving to a new phone.
 * Nothing is uploaded and no account exists; the code holds levels (0-3), the World unlock, and the quizzes and Dailies played.
 *
 *   CAP1-<base64url of: 1 flag byte, 3 bytes per country you have started, 2 checksum bytes>
 *
 * Countries are identified by a 22-bit hash of their name instead of a list position, so adding or
 * reordering countries later never scrambles old codes (tests/backup.test.ts guards against hash collisions).
 * A pasted code is untrusted input: strict prefix, size cap, checksum, and only known countries with levels 1-3 are applied.
 *
 * Flag progress has its own code in the same layout with the prefix FLG1-. When there is any, it follows the capitals
 * code after a "." (a character base64url never uses), so there is still one line to copy: CAP1-...FLG1-...
 * US state levels follow the same way as USA1-, and the quiz history and Daily results as LOG1- (a small JSON text with
 * the same checksum). Parts that would be empty are left out, and every older code still restores.
 */
const PREFIX="CAP1-";
const FLAG_PREFIX="FLG1-";
const STATES_PREFIX="USA1-";
const LOG_PREFIX="LOG1-";
const ORDER=[PREFIX,FLAG_PREFIX,STATES_PREFIX,LOG_PREFIX];
const MAX_CHARS=1_000_000;                  // levels take ~1,850 characters at most; the log grows with every Daily played
/** longer than this is awkward to paste into a note or a message, so the player is offered a file */
export const COMFORT_CHARS=5000;
const FLAG_WORLD=1;

const fnv=(s:string)=>{
  let h=0x811c9dc5;
  for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,0x01000193)}
  return h>>>0;
};
export const countryId=(name:string)=>fnv(name)&0x3fffff;
const STATES=countriesIn(US);
const checksum=(b:number[])=>{
  let h=0x811c9dc5;
  for(const x of b){h^=x;h=Math.imul(h,0x01000193)}
  return (h>>>0)&0xffff;
};

const toB64=(b:number[])=>btoa(b.map(x=>String.fromCharCode(x)).join("")).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const fromB64=(s:string):number[]|null=>{
  try{
    const bin=atob(s.replace(/-/g,"+").replace(/_/g,"/"));
    return Array.from(bin,c=>c.charCodeAt(0));
  }catch{return null}
};

/** quizzes and Dailies played, from the LOG1 part of a code */
export interface Log{runs:QuizRun[];daily:DailyStore}
export interface Backup extends Log{/** US state levels, from the USA1 part */stateLevels:Map<string,number>;levels:Map<string,number>;world:boolean;/** flag levels, from the FLG1 part of a code */flagLevels:Map<string,number>}

/** pure: turn levels into a code */
export const encodeBackup=(levelOf:(country:string)=>number,world:boolean):string=>encodeWith(PREFIX,levelOf,world?FLAG_WORLD:0);
/** pure: the same for flag levels */
export const encodeFlagBackup=(levelOf:(country:string)=>number):string=>encodeWith(FLAG_PREFIX,levelOf,0);
/** pure: the same for US states */
export const encodeStatesBackup=(levelOf:(state:string)=>number):string=>encodeWith(STATES_PREFIX,levelOf,0,STATES);

function encodeWith(prefix:string,levelOf:(country:string)=>number,first:number,places=ALL):string{
  const bytes:number[]=[first];
  for(const d of places){
    const l=Math.min(3,Math.max(0,Math.floor(levelOf(d.k)||0)));
    if(!l)continue;
    const v=(countryId(d.k)<<2)|l;                 // 24 bits
    bytes.push((v>>>16)&255,(v>>>8)&255,v&255);
  }
  return seal(prefix,bytes);
}
function seal(prefix:string,bytes:number[]):string{
  const c=checksum(bytes);
  return prefix+toB64([...bytes,c>>>8,c&255]);
}

/* ---------- the log: arrays instead of objects, and ids instead of names, to keep it short ---------- */

const KINDS=["find","capital","flag"] as const,REASONS=["done","time","giveup"] as const,PROMPTS=[undefined,"capital","state"] as const;
const SCOPES:Scope[]=[...CONT_NAMES,WORLD,US];
const round2=(n:number)=>Math.round(n*100)/100;      // about a kilometre

/** pure: the quizzes and Dailies played */
export function encodeLog({runs,daily}:Log):string{
  const h=runs.map(r=>[r.at,SCOPES.indexOf(r.cn),KINDS.indexOf(r.kind),r.n,r.ok,r.sec,REASONS.indexOf(r.reason),r.hard?1:0,PROMPTS.indexOf(r.prompt),...r.missed.map(countryId)]);
  const d=Object.entries(daily).map(([day,r])=>[+day,r.at,r.sec,...r.rounds.map(x=>[countryId(x.k),x.km,x.pts,...(x.tapped?x.tapped.map(round2):[])])]);
  return seal(LOG_PREFIX,Array.from(JSON.stringify({h,d}),c=>c.charCodeAt(0)));
}

const num=(x:unknown,lo:number,hi:number):x is number=>typeof x==="number"&&x>=lo&&x<=hi;
const int=(x:unknown,lo:number,hi:number):x is number=>num(x,lo,hi)&&Number.isInteger(x);

function readRun(x:unknown,soon:number):QuizRun|null{
  if(!Array.isArray(x))return null;
  const [at,cn,kind,n,ok,sec,reason,hard,prompt,...ids]=x;
  if(!int(at,1,soon)||!int(cn,0,SCOPES.length-1)||!int(kind,0,2)||!int(n,1,1000)||!int(ok,0,n)||!num(sec,0,1e7)||!int(reason,0,2)||!int(prompt,0,2))return null;
  const names=SCOPES[cn]===US?stateById:byId;
  return{
    at,cn:SCOPES[cn],kind:KINDS[kind],n,ok,sec,reason:REASONS[reason],hard:hard===1,
    missed:ids.map(i=>names.get(i as number)).filter((k):k is string=>!!k),
    ...(prompt?{prompt:PROMPTS[prompt]}:{}),
  };
}
function readDay(x:unknown,soon:number):[number,DailyRecord]|null{
  if(!Array.isArray(x))return null;
  const [day,at,sec,...rs]=x;
  if(!int(day,1,dayNumber(new Date(soon)))||!int(at,1,soon)||!num(sec,0,1e7)||rs.length!==ROUNDS)return null;
  const rounds:DailyRound[]=[];
  for(const r of rs){
    const [id,km,pts,lon,lat]=Array.isArray(r)?r:[];
    const k=byId.get(id);
    if(!k||!num(km,0,21000)||!int(pts,0,MAX_POINTS))return null;
    rounds.push({k,tapped:num(lon,-180,180)&&num(lat,-90,90)?[lon,lat]:null,km,pts});
  }
  return[day,{rounds,total:rounds.reduce((s,r)=>s+r.pts,0),sec,at}];
}
function decodeLog(t:string):Log|string{
  const body=unseal(t,LOG_PREFIX);
  if(typeof body==="string")return body;
  try{
    const o=JSON.parse(body.map(c=>String.fromCharCode(c)).join(""));
    if(!Array.isArray(o?.h)||!Array.isArray(o?.d))return BAD;
    const soon=Date.now()+864e5;               // a day of slack for a clock that is off
    const has=<T,>(v:T|null):v is T=>v!==null;
    return{
      runs:o.h.map((x:unknown)=>readRun(x,soon)).filter(has),
      daily:Object.fromEntries(o.d.map((x:unknown)=>readDay(x,soon)).filter(has)),
    };
  }catch{return BAD}
}

export type DecodeResult={ok:true;backup:Backup;skipped:number}|{ok:false;error:string};
const BAD="That does not look like a Learn Capitals code. Copy it again in full.";

const byId=new Map(ALL.map(d=>[countryId(d.k),d.k]));
const stateById=new Map(STATES.map(d=>[countryId(d.k),d.k]));

/** prefix, characters and checksum checked: the bytes inside, or what is wrong */
function unseal(t:string,prefix:string):number[]|string{
  if(!t.startsWith(prefix)||!/^[A-Za-z0-9_-]+$/.test(t.slice(prefix.length)))return BAD;
  const b=fromB64(t.slice(prefix.length));
  if(!b||b.length<3)return BAD;
  const body=b.slice(0,-2),want=(b[b.length-2]<<8)|b[b.length-1];
  return checksum(body)===want?body:"The code is damaged or cut short. Copy it again in full.";
}

/** one part of a code: strict prefix, shape, checksum; levels for known countries only */
function decodeOne(t:string,prefix:string,places=byId):{levels:Map<string,number>;world:boolean;skipped:number}|string{
  const body=unseal(t,prefix);
  if(typeof body==="string")return body;
  if((body.length-1)%3!==0||(body.length-1)/3>places.size)return BAD;
  const levels=new Map<string,number>();
  let skipped=0;
  for(let i=1;i<body.length;i+=3){
    const v=(body[i]<<16)|(body[i+1]<<8)|body[i+2];
    const l=v&3,name=places.get(v>>>2);
    if(!name||!l){skipped++;continue}
    levels.set(name,Math.max(l,levels.get(name)??0));
  }
  return{levels,world:(body[0]&FLAG_WORLD)!==0,skipped};
}

/** pure: read a code, never throws */
export function decodeBackup(text:string):DecodeResult{
  const t=text.replace(/\s+/g,"");
  if(!t)return{ok:false,error:"Paste a code first."};
  if(t.length>MAX_CHARS)return{ok:false,error:BAD};
  const parts=t.split(".");
  // each part at most once and in order; the first one is capitals or, on its own, flags
  const at=parts.map(p=>ORDER.findIndex(x=>p.startsWith(x)));
  if(at[0]<0||at[0]>1||(at[0]===1&&parts.length>1)||at.some((x,i)=>i>0&&x<=at[i-1]))return{ok:false,error:BAD};
  const part=(prefix:string)=>parts.find(p=>p.startsWith(prefix));
  const read=(prefix:string,places=byId)=>{const p=part(prefix);return p===undefined?null:decodeOne(p,prefix,places)};
  const caps=read(PREFIX),flags=read(FLAG_PREFIX),states=read(STATES_PREFIX,stateById);
  const logPart=part(LOG_PREFIX),log=logPart===undefined?null:decodeLog(logPart);
  for(const p of [caps,flags,states,log])if(typeof p==="string")return{ok:false,error:p};
  const ok=<T,>(p:T|string|null)=>typeof p==="string"?null:p;
  const c=ok(caps),f=ok(flags),u=ok(states),l=ok(log);
  return{
    ok:true,
    backup:{levels:c?.levels??new Map(),world:c?.world??false,flagLevels:f?.levels??new Map(),stateLevels:u?.levels??new Map(),runs:l?.runs??[],daily:l?.daily??{}},
    skipped:(c?.skipped??0)+(f?.skipped??0)+(u?.skipped??0),
  };
}

/** the code for what is saved in this browser right now; `log` off leaves out the quizzes and Dailies, which keeps it short */
export function currentCode(log=true){
  const parts=[encodeBackup(lvl,worldUnlocked())];
  const flagLvl=(k:string)=>lvl(k,"flags"),stateLvl=(k:string)=>lvl(k,"states");
  if(ALL.some(d=>flagLvl(d.k)>0))parts.push(encodeFlagBackup(flagLvl));
  if(STATES.some(d=>stateLvl(d.k)>0))parts.push(encodeStatesBackup(stateLvl));
  const runs=[...getHistory()],daily=getDailyAll();
  if(log&&(runs.length||Object.keys(daily).length))parts.push(encodeLog({runs,daily}));
  return parts.join(".");
}

export type RestoreResult={ok:true;/** countries and states whose level went up */updated:number;quizzes:number;dailies:number}|{ok:false;error:string};
/**
 * Merge a code into this browser. The higher level wins per country, quizzes are added to the ones here, and a Daily
 * played in both places keeps the first go, so restoring can never lose anything.
 */
export function restoreCode(text:string):RestoreResult{
  const r=decodeBackup(text);
  if(!r.ok)return r;
  const b=r.backup;
  const updated=mergeProgress(b.levels)+mergeProgress(b.flagLevels,"flags")+mergeProgress(b.stateLevels,"states");
  if(b.world)unlockWorld();
  return{ok:true,updated,quizzes:mergeHistory(b.runs),dailies:mergeDaily(b.daily)};
}
