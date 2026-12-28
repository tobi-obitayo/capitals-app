// @vitest-environment jsdom
import {afterEach,beforeAll,beforeEach,describe,expect,it,vi} from "vitest";
import {act,cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {GET,POST} from "../api/daily.js";
import App from "../src/App";
import {trackDaily} from "../src/analytics";
import {compareDaily,forgetCompared,queueCompare} from "../src/compare";
import {clearDaily,dateOf,dayNumber,LAUNCH_DATE,points,puzzleFor,saveDaily,type DailyRecord} from "../src/daily";
import {updateSettings} from "../src/sets";
import {fakeRedis} from "./fakeredis.mjs";

beforeAll(()=>{
  const noop:any=new Proxy(function(){},{get:(_t,k)=>k==="canvas"?{}:noop,apply:()=>noop,set:()=>true});
  HTMLCanvasElement.prototype.getContext=(()=>noop) as any;
  Element.prototype.getBoundingClientRect=function(){
    return{x:0,y:0,left:0,top:0,right:1440,bottom:860,width:1440,height:860,toJSON(){}} as DOMRect;
  };
  Element.prototype.scrollIntoView=()=>{};
  (globalThis as any).ResizeObserver=class{observe(){}unobserve(){}disconnect(){}};
  window.matchMedia=((q:string)=>({matches:false,media:q,addEventListener(){},removeEventListener(){}})) as any;
});

const HOUR=3_600_000;
const NOON=Date.UTC(2026,11,27,12);        // puzzle #15 everywhere between UTC-12 and UTC+11
let redis:ReturnType<typeof fakeRedis>,down=false;
const sent:{url:string;auth:string|null;body:any}[]=[];
/** what the function's own fetch reaches: the stand-in database */
const database=async(url:any,init:any)=>{
  sent.push({url:String(url),auth:new Headers(init.headers).get("authorization"),body:JSON.parse(init.body)});
  if(down)throw new TypeError("network");
  return new Response(JSON.stringify(redis.exec(JSON.parse(init.body))));
};
beforeEach(()=>{
  localStorage.clear();clearDaily();forgetCompared();updateSettings({compareOff:undefined});
  redis=fakeRedis();down=false;sent.length=0;
  process.env.KV_REST_API_URL="https://db.test/";process.env.KV_REST_API_TOKEN="secret";delete process.env.VERCEL_ENV;
});
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.useRealTimers()});

const at=(ms:number)=>vi.useFakeTimers({toFake:["Date"],now:ms});
const post=(body:unknown,type="application/json")=>POST(new Request("https://x.test/api/daily",{method:"POST",headers:{"content-type":type},body:typeof body==="string"?body:JSON.stringify(body)}));
const get=(q:string)=>GET(new Request("https://x.test/api/daily?"+q));
/** n players on `day`, the i-th with scores(i) */
const seed=(day:number,n:number,scores:(i:number)=>number[],env="development")=>{
  for(let i=0;i<n;i++){
    const s=scores(i),key=`${env}:daily:${day}`,all=`${env}:daily:all`;
    redis.exec([["HINCRBY",all,"n",1],["HINCRBY",all,"t:"+s.reduce((a,b)=>a+b,0),1],["HINCRBY",key,"n",1],["HINCRBY",key,"t:"+s.reduce((a,b)=>a+b,0),1],...s.flatMap((x,r)=>x===1000?[["HINCRBY",key,"h"+r,1]]:[])] as any);
  }
};

describe("the server function",()=>{
  beforeEach(()=>{vi.stubGlobal("fetch",database)});

  it("shows nothing before 20 scores, then the share beaten with ties as half",async()=>{
    at(NOON);
    seed(15,18,i=>[1000,i<9?0:900,0,0,0]);
    expect(await (await post({day:15,scores:[1000,500,0,0,0]})).json()).toEqual({of:null});
    // 20th player: 9 below, 9 above, one tie
    const r=await post({day:15,scores:[1000,500,0,0,0]});
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({of:"puzzle",count:20,better:50,hits:[100,0,0,0,0]});
    expect(await (await get("day=15&total=1500")).json()).toEqual({of:"puzzle",count:20,better:50,hits:[100,0,0,0,0]});
  });
  it("compares with all days' scores while this puzzle has few players, then with its own",async()=>{
    at(NOON);
    for(const d of [11,12,13])seed(d,6,()=>[0,0,0,0,0]);                       // 18 low scores on other days
    expect(await (await post({day:15,scores:[900,0,0,0,0]})).json()).toEqual({of:null});
    expect(await (await post({day:15,scores:[1000,0,0,0,0]})).json()).toEqual({of:"all",count:20,better:99,hits:null});
    seed(15,17,()=>[1000,1000,1000,1000,1000]);
    expect(await (await get("day=15&total=1000")).json()).toMatchObject({of:"all",count:37});
    seed(15,1,()=>[1000,1000,1000,1000,1000]);                                 // the 20th player of this puzzle
    expect(await (await get("day=15&total=1000")).json()).toEqual({of:"puzzle",count:20,better:5,hits:[95,90,90,90,90]});
  });
  it("never says 100%, and the last one gets 0",async()=>{
    at(NOON);seed(15,60,()=>[500,500,0,0,0]);
    expect((await (await post({day:15,scores:[1000,1000,1000,1000,1000]})).json()).better).toBe(99);
    expect((await (await post({day:15,scores:[0,0,0,0,0]})).json()).better).toBe(0);
  });
  it("reads both shapes a database may answer with",async()=>{
    at(NOON);redis=fakeRedis({flat:false});seed(15,60,()=>[1000,0,0,0,0]);
    expect((await (await get("day=15&total=2000")).json()).count).toBe(60);
  });
  it("stores counts and nothing else",async()=>{
    at(NOON);await post({day:15,scores:[1000,640,0,1000,212]});
    expect(Object.fromEntries(redis.db)).toEqual({"development:daily:15":{n:1,"t:2852":1,h0:1,h3:1},"development:daily:all":{n:1,"t:2852":1}});
    expect(sent.length).toBe(1);
    expect(sent[0]).toMatchObject({url:"https://db.test/multi-exec",auth:"Bearer secret"});
  });
  it("keeps production, preview and local counts apart",async()=>{
    at(NOON);
    for(const env of ["production","preview"]){process.env.VERCEL_ENV=env;await post({day:15,scores:[0,0,0,0,0]})}
    expect([...redis.db.keys()]).toEqual(["production:daily:15","production:daily:all","preview:daily:15","preview:daily:all"]);
  });
  it("takes only a puzzle that is today's somewhere in the world",async()=>{
    expect(LAUNCH_DATE).toEqual([2026,12,13]);
    const ok=async(ms:number,day:number)=>{at(ms);return (await post({day,scores:[0,0,0,0,0]})).status===200};
    expect([await ok(NOON,14),await ok(NOON,15),await ok(NOON,16),await ok(NOON,17)]).toEqual([false,true,true,false]);
    expect([await ok(NOON-HOUR,14),await ok(NOON-HOUR,15)]).toEqual([true,true]);
    expect([await ok(NOON-3*HOUR,16)]).toEqual([false]);
    expect(await ok(Date.UTC(2026,11,12,12),0)).toBe(false);
    // the player's own calendar always agrees with the server, at any hour of the day
    for(let h=0;h<24;h++){const d=dateOf(20);d.setHours(h);expect(await ok(d.getTime(),dayNumber(d)),String(h)).toBe(true)}
  });
  it("turns away anything that is not five possible scores, without touching the database",async()=>{
    at(NOON);
    const good=[0,0,0,0,0];
    for(const b of ["","{","null","[]",{day:"15",scores:good},{day:15},{day:15,scores:[0,0,0,0]},{day:15,scores:[0,0,0,0,901]},{day:15,scores:[0,0,0,0,999]},
      {day:15,scores:[0,0,0,0,-1]},{day:15,scores:[0,0,0,0,1.5]},{day:15,scores:[0,0,0,0,"1000"]},{day:1.5,scores:good},{day:15,scores:good,x:"y".repeat(300)}])
      expect((await post(b)).status,JSON.stringify(b)).toBe(400);
    expect((await post({day:15,scores:good},"text/plain")).status).toBe(400);
    for(const q of ["","day=15","total=5","day=15&total=5001","day=0&total=0","day=99&total=0","day=15&total=x","day=&total="])expect((await get(q)).status,q).toBe(400);
    expect(sent.length).toBe(0);
    expect(points(0,false)).toBe(900);       // the highest score for a miss, as the function assumes
  });
  it("without a database, or with it down, it says so and nothing more",async()=>{
    at(NOON);down=true;
    let r=await post({day:15,scores:[0,0,0,0,0]});
    expect([r.status,await r.json()]).toEqual([503,{error:"unavailable"}]);
    delete process.env.KV_REST_API_URL;
    r=await get("day=15&total=0");
    expect([r.status,r.headers.get("cache-control")]).toEqual([503,"no-store"]);
  });
});

describe("in the app",()=>{
  const day=dayNumber();
  const rec:DailyRecord={rounds:puzzleFor(day).rounds.map((r,i)=>({k:r.k,tapped:i?[10,10] as [number,number]:null,km:i?300:0,pts:i?600:0})),total:2400,sec:50,at:Date.now()};
  let calls:{method:string;url:string;body:any}[]=[],reply:()=>Promise<Response>;
  const good=()=>Promise.resolve(new Response(JSON.stringify({of:"puzzle",count:812,better:72,hits:[81,64,40,22,9]})));
  beforeEach(()=>{
    calls=[];reply=good;
    vi.stubGlobal("fetch",(url:any,init:any={})=>{
      calls.push({method:init.method??"GET",url:String(url),body:init.body?JSON.parse(init.body):null});
      expect(init.credentials).toBe("omit");
      return reply();
    });
  });
  const open=async()=>{
    saveDaily(day,rec);render(<App/>);
    fireEvent.click(screen.getByRole("button",{name:/^Daily Capitals/}));
    await act(async()=>{await new Promise(r=>setTimeout(r,20))});
  };

  it("sends a finished puzzle once: the number and five scores, nothing else",async()=>{
    queueCompare(day);
    await Promise.all([compareDaily(day,rec),compareDaily(day,rec)]);
    forgetCompared();
    await compareDaily(day,rec);
    expect(calls).toEqual([
      {method:"POST",url:"/api/daily",body:{day,scores:[0,600,600,600,600]}},
      {method:"GET",url:`/api/daily?day=${day}&total=2400`,body:null},
    ]);
  });
  it("a result from a backup is compared but never counted again",async()=>{
    await compareDaily(day,rec);
    expect(calls.map(c=>c.method)).toEqual(["GET"]);
  });
  it("offline or down it tries again later; no answer in time counts as sent",async()=>{
    queueCompare(day);
    reply=()=>Promise.reject(new TypeError("offline"));expect(await compareDaily(day,rec)).toBeNull();
    reply=()=>Promise.resolve(new Response("{}",{status:503}));expect(await compareDaily(day,rec)).toBeNull();
    reply=()=>Promise.reject(new DOMException("slow","TimeoutError"));expect(await compareDaily(day,rec)).toBeNull();
    reply=good;expect((await compareDaily(day,rec))!.better).toBe(72);
    expect(calls.map(c=>c.method)).toEqual(["POST","POST","POST","GET"]);
  });
  it("the results say how it compares, and each guess says how many hit it",async()=>{
    await open();
    expect(screen.getByText("Better than 72% of players")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button",{name:/^See your guess for/})[1]);
    expect(screen.getByText("64% of players hit it")).toBeTruthy();
  });
  it("with few players on this puzzle it says Daily scores, and leaves out who hit what",async()=>{
    reply=()=>Promise.resolve(new Response(JSON.stringify({of:"all",count:140,better:72,hits:null})));
    await open();
    expect(screen.getByText("Better than 72% of Daily scores")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button",{name:/^See your guess for/})[1]);
    expect(screen.queryByText(/of players hit it/)).toBeNull();
  });
  it("too few players, a broken answer or no service: the results look as before",async()=>{
    for(const r of ['{"of":null}',"<!doctype html>",'{"of":"all","count":60,"better":"x","hits":null}']){
      forgetCompared();reply=()=>Promise.resolve(new Response(r));
      await open();
      expect(screen.queryByText(/of players|of Daily scores|so far/)).toBeNull();
      expect(screen.getByRole("button",{name:"Share result"})).toBeTruthy();
      cleanup();
    }
  });
  it("switched off in Settings, nothing is sent and nothing shows",async()=>{
    render(<App/>);
    fireEvent.click(screen.getByRole("button",{name:"About and progress"}));fireEvent.click(screen.getByRole("button",{name:"Settings"}));
    const sw=screen.getByRole("switch",{name:"Compare anonymously"});
    expect(sw.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(sw);
    expect(JSON.parse(localStorage.getItem("capitals.settings.v1")!).compareOff).toBe(true);
    cleanup();queueCompare(day);
    const va=vi.fn();(window as any).va=va;trackDaily({name:"daily_complete",day,score:2400,passed:1});delete (window as any).va;
    expect(va).not.toHaveBeenCalled();
    await open();
    expect(calls).toEqual([]);
    expect(localStorage.getItem("capitals.compare.v1")).toBeNull();
    expect(screen.queryByText(/of players/)).toBeNull();
  });
});
