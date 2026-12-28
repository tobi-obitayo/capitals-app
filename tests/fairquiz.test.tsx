// @vitest-environment jsdom
import {afterEach,beforeAll,beforeEach,describe,expect,it,vi} from "vitest";
import {act,cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import App from "../src/App";
import {FindQuiz} from "../src/components/FindQuiz";
import {QuizResults} from "../src/components/QuizResults";
import {CONT,US,dataByName,type Country} from "../src/data";
import {loadWorld50} from "../src/geo";
import {clearHistory,oftenMissed,toRun} from "../src/history";
import {buildScene} from "../src/map/find";
import {loadPrefs} from "../src/prefs";
import {lvl,record,resetProgress} from "../src/progress";
import {DEFAULT_CFG,lenFor,type QuizCfg,type QuizResult} from "../src/quiz";
import {countriesIn} from "../src/sets";
import {clickPointFor} from "./helpers";
import {endQuiz} from "./quizui";

beforeAll(()=>{
  const noop:any=new Proxy(function(){},{get:(_t,k)=>k==="canvas"?{}:noop,apply:()=>noop,set:()=>true});
  HTMLCanvasElement.prototype.getContext=(()=>noop) as any;
  HTMLCanvasElement.prototype.setPointerCapture=()=>{};
  Element.prototype.getBoundingClientRect=function(){
    return{x:0,y:0,left:0,top:0,right:1440,bottom:860,width:1440,height:860,toJSON(){}} as DOMRect;
  };
  (globalThis as any).ResizeObserver=class{observe(){}unobserve(){}disconnect(){}};
  window.matchMedia=((q:string)=>({matches:false,media:q,addEventListener(){},removeEventListener(){}})) as any;
  if(typeof (window as any).PointerEvent==="undefined"){
    (window as any).PointerEvent=class extends MouseEvent{pointerId:number;constructor(t:string,i:any={}){super(t,i);this.pointerId=i.pointerId??1}};
  }
});
beforeEach(()=>{localStorage.clear();resetProgress();clearHistory()});
afterEach(cleanup);
const click=(name:string|RegExp)=>fireEvent.click(screen.getByRole("button",{name}));

describe("find on the map and mastery",()=>{
  async function play(name:string,cfg:Partial<QuizCfg>={}){
    const onFinish=vi.fn();
    render(<FindQuiz cn="North America" cfg={{...DEFAULT_CFG,...cfg}} items={[dataByName[name]]} onFinish={onFinish} onExit={()=>{}}/>);
    await waitFor(()=>expect(document.querySelector(".qloading")).toBeNull());
    await act(async()=>{await new Promise(r=>setTimeout(r,60))});
    return onFinish;
  }
  async function tap(name:string){
    const world=await loadWorld50(),scene=buildScene(world,"North America",1440,860,{top:84});
    const {p}=clickPointFor(world,scene,{k:1,tx:0,ty:0},name,{popup:false});
    const cv=document.querySelector(".qcanvas")!,o={clientX:p[0],clientY:p[1],pointerId:1};
    act(()=>{fireEvent.pointerDown(cv,o);fireEvent.pointerUp(cv,o)});
  }

  it("shows the capital, and the right country first time moves it up",async()=>{
    await play("Mexico");
    expect(document.querySelector(".qh-target")!.textContent).toBe("Mexico City");
    await tap("Mexico");
    expect(lvl("Mexico")).toBe(1);
  });
  it("a wrong first tap moves it down once, however it ends",async()=>{
    record("Mexico",true);record("Mexico",true);record("Mexico",true);
    await play("Mexico");
    await tap("Canada");await tap("Cuba");
    expect(lvl("Mexico")).toBe(2);
    await tap("Mexico");
    expect(lvl("Mexico")).toBe(2);
    expect(lvl("Canada")).toBe(0);
  });
  it("a skip moves it down, but not on top of a wrong tap",async()=>{
    record("Mexico",true);record("Mexico",true);record("Mexico",true);
    await play("Mexico");
    await tap("Canada");click(/Skip/);
    expect(lvl("Mexico")).toBe(2);
    cleanup();
    await play("Mexico");click(/Skip/);
    expect(lvl("Mexico")).toBe(1);
  });
  it("asked by name it is practice only",async()=>{
    await play("Mexico",{prompt:"state"});
    expect(document.querySelector(".qh-target")!.textContent).toBe("Mexico");
    await tap("Mexico");
    expect(lvl("Mexico")).toBe(0);
  });
  it("tapped wrong and then given up is missed, not unreached",async()=>{
    const done=await play("Mexico");
    await tap("Canada");endQuiz();
    expect(done.mock.calls[0][0].items).toEqual([{k:"Mexico",status:"bad",attempts:1}]);
  });
});

describe("a gentler first quiz",()=>{
  it("newcomers get 10 countries and no clock; saved settings keep whole quizzes and the limit",()=>{
    expect(loadPrefs()).toMatchObject({quizLen:10,cfg:{timerOn:false}});
    localStorage.setItem("capitals.prefs.v1",JSON.stringify({tab:"quiz"}));
    expect(loadPrefs()).toMatchObject({quizLen:0,cfg:{timerOn:true,seconds:300}});
    localStorage.setItem("capitals.prefs.v1",JSON.stringify({quizLen:7}));
    expect(loadPrefs().quizLen).toBe(0);
  });
  it("a length that would not shorten the quiz means all of them",()=>{
    expect([lenFor(10,54),lenFor(20,14),lenFor(10,10),lenFor(0,54)]).toEqual([10,0,0,0]);
  });
  it("10, 20 or all; Try again asks the same ones",()=>{
    render(<App/>);
    fireEvent.keyDown(window,{key:"1"});click("Quiz");click("Name the capital");
    expect(screen.getByRole("button",{name:"Start quiz · 10 countries"})).toBeTruthy();
    click("20");
    expect(screen.getByRole("button",{name:"Start quiz · 20 countries"})).toBeTruthy();
    click("All 54");
    expect(screen.getByRole("button",{name:"Start quiz · 54 countries"})).toBeTruthy();
    click("10");click(/Start quiz/);
    const names=()=>[...document.querySelectorAll(".reslist .who b")].map(b=>b.textContent!).sort();
    endQuiz();
    const first=names();
    expect(first.length).toBe(10);
    expect(first.every(n=>CONT.Africa.some(d=>d.k===n))).toBe(true);
    click("Try again");endQuiz();
    expect(names()).toEqual(first);
  });
  it("US states have lengths too",()=>{
    history.replaceState(null,"","/us");
    render(<App/>);click("Quiz");
    expect(countriesIn(US).length).toBe(50);
    expect(screen.getByRole("button",{name:"Start quiz · 10 states"})).toBeTruthy();
  });
});

describe("not reached is not missed",()=>{
  const result:QuizResult={cn:"North America",cfg:DEFAULT_CFG,reason:"giveup",elapsed:9,items:[
    {k:"Canada",status:"ok",attempts:0},{k:"Mexico",status:"bad",attempts:1},
    {k:"Cuba",status:"unseen",attempts:0},{k:"Panama",status:"unseen",attempts:0}]};
  it("results list it apart, and Review missed leaves it out",()=>{
    const review=vi.fn();
    render(<QuizResults result={result} onRetry={()=>{}} onReview={review} onBack={()=>{}} backTo="North America"/>);
    expect(screen.getByText("25%")).toBeTruthy();
    for(const n of ["Missed (1)","Got it (1)","Not reached (2)"])expect(screen.getByRole("button",{name:n})).toBeTruthy();
    click("Not reached (2)");
    expect(document.querySelectorAll(".reslist li").length).toBe(2);
    click("Review missed (1)");
    expect(review.mock.calls[0][0].map((c:Country)=>c.k)).toEqual(["Mexico"]);
  });
  it("history and Often missed leave it out",()=>{
    const run=toRun(result);
    expect(run.missed).toEqual(["Mexico"]);
    expect(run).toMatchObject({n:4,ok:1,prompt:"capital"});
    expect(oftenMissed([run]).map(m=>m.k)).toEqual(["Mexico"]);
  });
});
