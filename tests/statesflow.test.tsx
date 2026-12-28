// @vitest-environment jsdom
import {afterEach,beforeAll,beforeEach,describe,expect,it,vi} from "vitest";
import {act,cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import App from "../src/App";
import {CountryCard} from "../src/components/CountryCard";
import {HistoryTab} from "../src/components/HistoryTab";
import {US} from "../src/data";
import {loadUsStates} from "../src/geo";
import {clearHistory,getHistory} from "../src/history";
import {buildScene,hitTest,panelProjection,pickMagnifier,setMagnifier} from "../src/map/find";
import {lvl,resetProgress} from "../src/progress";
import {STATES,stateByName} from "../src/states";
import {clickPointFor} from "./helpers";
import {endQuiz,moreOptions} from "./quizui";

beforeAll(async()=>{
  const noop:any=new Proxy(function(){},{get:(_t,k)=>k==="canvas"?{}:noop,apply:()=>noop,set:()=>true});
  HTMLCanvasElement.prototype.getContext=(()=>noop) as any;
  HTMLCanvasElement.prototype.setPointerCapture=()=>{};
  Element.prototype.scrollIntoView=()=>{};
  Element.prototype.getBoundingClientRect=function(){
    return{x:0,y:0,left:0,top:0,right:1440,bottom:860,width:1440,height:860,toJSON(){}} as DOMRect;
  };
  (globalThis as any).ResizeObserver=class{observe(){}unobserve(){}disconnect(){}};
  window.matchMedia=((q:string)=>({matches:false,media:q,addEventListener(){},removeEventListener(){},addListener(){},removeListener(){},onchange:null,dispatchEvent:()=>false})) as any;
  Object.defineProperty(window,"innerWidth",{value:1440,configurable:true});
  Object.defineProperty(window,"innerHeight",{value:860,configurable:true});
  if(typeof (window as any).PointerEvent==="undefined"){
    (window as any).PointerEvent=class extends MouseEvent{pointerId:number;constructor(t:string,i:any={}){super(t,i);this.pointerId=i.pointerId??1}};
  }
  await loadUsStates();
});
/** a returning player: whole quizzes with a five minute limit (newcomers start with 10 and no clock: tests/fairquiz.test.tsx) */
const RETURNING=JSON.stringify({batch:"rand"});
beforeEach(()=>{localStorage.clear();localStorage.setItem("capitals.prefs.v1",RETURNING);resetProgress();clearHistory();history.replaceState(null,"","/")});
afterEach(cleanup);

const click=(name:string|RegExp)=>fireEvent.click(screen.getByRole("button",{name}));
const openUs=()=>{history.replaceState(null,"","/us");render(<App/>)};

describe("ways in",()=>{
  it("/us opens the states and puts the address back",()=>{
    openUs();
    expect(screen.getByText("US State Capitals")).toBeTruthy();
    expect(screen.getByText(/50 states · 0 mastered/)).toBeTruthy();
    expect(location.pathname).toBe("/");
    expect(screen.queryByRole("button",{name:"Flags"})).toBeNull();
    moreOptions();
    expect(screen.queryByRole("button",{name:"Make a set"})).toBeNull();
  });
  it("North America has a US state capitals button; other continents do not",()=>{
    render(<App/>);
    fireEvent.keyDown(window,{key:"4"});
    click(/^US state capitals/);
    expect(screen.getByText("US State Capitals")).toBeTruthy();
    cleanup();render(<App/>);
    fireEvent.keyDown(window,{key:"1"});
    expect(screen.queryByRole("button",{name:/^US state capitals/})).toBeNull();
  });
  it("the USA's country card offers its state capitals; other countries' do not",()=>{
    const onOpen=vi.fn();
    render(<CountryCard name="United States" onOpen={onOpen} onClose={()=>{}}/>);
    click("State capitals");
    expect(onOpen).toHaveBeenCalledWith(US);
    cleanup();
    render(<CountryCard name="Canada" onOpen={onOpen} onClose={()=>{}}/>);
    expect(screen.queryByRole("button",{name:"State capitals"})).toBeNull();
  });
  it("a batch or topic saved elsewhere does not leave the US with nothing to learn",()=>{
    localStorage.setItem("capitals.prefs.v1",JSON.stringify({topic:"flags",batch:"r:Southern",tab:"learn"}));
    openUs();
    expect(screen.getByRole("button",{name:"Start drill · 50 cards"})).toBeTruthy();
  });
});

describe("learn and quiz",()=>{
  it("multiple choice offers capitals of states only and moves the state's own level",()=>{
    openUs();
    click(/^(Choice|Multiple choice)/);click(/Start drill/);
    const state=document.querySelector(".q h3")!.textContent!;
    const opts=[...document.querySelectorAll(".opt")];
    const caps=new Set(STATES.map(s=>s.c));
    expect(opts.length).toBe(4);
    for(const o of opts)expect(caps.has(o.textContent!.slice(1)),o.textContent!).toBe(true);
    fireEvent.click(opts.find(o=>o.textContent!.slice(1)===stateByName[state].c)!);
    expect(lvl(state,"states")).toBe(1);
    expect(lvl(state)).toBe(0);
  });

  it("name the capital: 100%, then the run stays out of the History tab",()=>{
    openUs();
    click("Quiz");click("Name the capital");click("Start quiz · 50 states");
    for(let n=0;n<50;n++){
      const state=document.querySelector(".q h3")!.textContent!;
      const input=screen.getByPlaceholderText("Type the capital…") as HTMLInputElement;
      fireEvent.change(input,{target:{value:stateByName[state].c}});
      fireEvent.submit(input.closest("form")!);
      fireEvent.keyDown(input,{key:"Enter"});
    }
    expect(screen.getByText("100%")).toBeTruthy();
    expect(lvl("Georgia","states")).toBe(1);
    expect(lvl("Georgia")).toBe(0);
    expect(getHistory().length).toBe(1);
    cleanup();
    render(<HistoryTab onPractice={()=>{}} onOpenDaily={()=>{}}/>);
    expect(screen.getByText(/No quizzes yet/)).toBeTruthy();
  });

  it("review missed and try again keep the states, Georgia included",async()=>{
    openUs();
    click("Quiz");click("Name the capital");click(/Start quiz/);
    for(let n=0;n<50;n++){click("Skip");click(/^(Next|Finish)/)}
    expect(await screen.findByText("Atlanta")).toBeTruthy();
    expect(screen.queryByText("Tbilisi")).toBeNull();
    click("Review missed (50)");
    expect(stateByName[document.querySelector(".q h3")!.textContent!]).toBeTruthy();
    endQuiz();click("Try again");
    expect(stateByName[document.querySelector(".q h3")!.textContent!]).toBeTruthy();
  });

  const tapState=async(name:string)=>{
    const world=await loadUsStates();
    const scene=buildScene(world,US,1440,860,{top:84,cover:true});
    const {p}=clickPointFor(world,scene,{k:1,tx:0,ty:0},name);
    const cv=document.querySelector(".qcanvas")!;
    const o={clientX:p[0],clientY:p[1],pointerId:1,bubbles:true,button:0};
    await act(async()=>{fireEvent.pointerDown(cv,o);fireEvent.pointerUp(cv,o)});
  };
  it("find the state shows the capital by default, and the name when asked to",async()=>{
    openUs();
    click("Quiz");click("Find the state");click(/Start quiz/);
    await waitFor(()=>expect(document.querySelector(".qloading")).toBeNull());
    const cap=document.querySelector(".qh-target")!.textContent!;
    const st=STATES.find(s=>s.c===cap)!;
    expect(st).toBeTruthy();
    // Texas, or Kansas when Texas is the answer: both are large enough to tap without the popup
    const wrong=st.k==="Texas"?"Kansas":"Texas";
    await tapState(wrong);
    expect(screen.getByRole("status").textContent).toBe(`That's ${wrong}. Keep looking.`);
    expect(document.querySelector(".qh-target")!.textContent).toBe(cap);
    endQuiz();click("Back to United States");
    moreOptions();click("The state");click(/Start quiz/);
    expect(stateByName[document.querySelector(".qh-target")!.textContent!]).toBeTruthy();
  });

  it("desktop: hovering the Northeast (no button held) opens the popup, and a click in it picks the magnified state",async()=>{
    openUs();
    click("Quiz");click("Find the state");click(/Start quiz/);
    await waitFor(()=>expect(document.querySelector(".qloading")).toBeNull());
    const world=await loadUsStates(),V={k:1,tx:0,ty:0};
    const scene=buildScene(world,US,1440,860,{top:84,cover:true});
    const at=panelProjection(scene.panels[0],V)([-71.5,41.7]) as [number,number];
    // a spot in the popup that shows one state while the map underneath shows another (or none)
    const m=pickMagnifier(scene,V,{touch:false,pt:at,current:null})!;
    const names=(on:boolean,x:number,y:number)=>{setMagnifier(scene,on?m:null);return hitTest(world,scene,V,x,y)};
    const asked=STATES.find(s=>s.c===document.querySelector(".qh-target")!.textContent)!.k;
    let spot:[number,number,string]|null=null;
    for(let y=m.rect.y+30;y<m.rect.y+m.rect.h-10&&!spot;y+=12)for(let x=m.rect.x+10;x<m.rect.x+m.rect.w-10;x+=12){
      const a=names(true,x,y);
      if(a&&a!==asked&&a!==names(false,x,y)){spot=[x,y,a];break}
    }
    const cv=document.querySelector(".qcanvas")!;
    const fire=(type:string,x:number,y:number)=>{
      const e=new PointerEvent(type,{clientX:x,clientY:y,pointerId:1,bubbles:true,button:0} as any);
      Object.defineProperty(e,"pointerType",{value:"mouse"});
      cv.dispatchEvent(e);
    };
    await act(async()=>{fire("pointermove",...at);fire("pointermove",spot![0],spot![1]);fire("pointerdown",spot![0],spot![1]);fire("pointerup",spot![0],spot![1])});
    expect(screen.getByRole("status").textContent).toBe(`That's ${spot![2]}. Keep looking.`);
  });
});
