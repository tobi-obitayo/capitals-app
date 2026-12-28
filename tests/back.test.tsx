// @vitest-environment jsdom
import {afterEach,beforeAll,beforeEach,describe,expect,it,vi} from "vitest";
import {act,cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import App from "../src/App";
import {clearDaily,dayNumber,puzzleFor,saveDaily} from "../src/daily";
import {clearHistory,getHistory} from "../src/history";
import {resetProgress} from "../src/progress";
import {askToLeave,endQuiz} from "./quizui";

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
beforeEach(()=>{localStorage.clear();resetProgress();clearHistory()});
/** jsdom moves through history on a timer */
const settle=()=>act(async()=>{await new Promise(r=>setTimeout(r,40))});
const depth=()=>(history.state?.capDepth??0) as number;
const back=async()=>{await settle();history.back();await settle()};
afterEach(async()=>{cleanup();await settle();clearDaily()});

const click=(name:string|RegExp)=>fireEvent.click(screen.getByRole("button",{name}));
const heading=(name:string)=>screen.queryByRole("heading",{name});
const drill=()=>{render(<App/>);fireEvent.keyDown(window,{key:"1"})};

describe("the back gesture",()=>{
  it("closes a continent, and closing it with ✕ leaves no entry behind",async()=>{
    drill();await settle();
    expect(depth()).toBe(1);
    await back();
    expect(heading("Africa Capitals")).toBeNull();
    expect(depth()).toBe(0);
    fireEvent.keyDown(window,{key:"2"});await settle();
    expect(depth()).toBe(1);
    click("Close");await settle();
    expect(depth()).toBe(0);
  });
  it("a running quiz asks, a second back keeps going, and the quiz is not lost",async()=>{
    drill();click("Quiz");click("Name the capital");click(/^Start quiz/);await settle();
    expect(depth()).toBe(2);
    await back();
    expect(screen.getByRole("dialog",{name:"Stop this quiz?"})).toBeTruthy();
    expect(depth()).toBe(3);                         // both screens and the question can be backed out of
    await back();
    expect(screen.queryByRole("dialog",{name:"Stop this quiz?"})).toBeNull();
    expect(screen.getByText("1 / 10")).toBeTruthy();
    expect(getHistory().length).toBe(0);
    askToLeave();click("Leave without saving");await settle();
    expect(depth()).toBe(1);
  });
  it("results go back to the continent, then to the map",async()=>{
    drill();click("Quiz");click("Find the country");click(/^Start quiz/);endQuiz();
    await back();
    expect(heading("Africa Capitals")).toBeTruthy();
    await back();
    expect(heading("Africa Capitals")).toBeNull();
    expect(depth()).toBe(0);
  });
  it("a drill round goes back to its settings",async()=>{
    drill();click(/^Start drill/);
    await back();
    expect(screen.getByRole("button",{name:/^Start drill/})).toBeTruthy();
  });
  it("a Daily guess goes back to the results; the panel and the continent list close",async()=>{
    const day=dayNumber();
    saveDaily(day,{rounds:puzzleFor(day).rounds.map(r=>({k:r.k,tapped:null,km:0,pts:0})),total:0,sec:9,at:Date.now()});
    render(<App/>);
    click(/^Daily Capitals/);fireEvent.click(screen.getAllByRole("button",{name:/^See your guess for/})[0]);
    await back();
    expect(screen.getAllByRole("button",{name:/^See your guess for/}).length).toBe(5);
    await back();
    expect(document.querySelector(".modal")).toBeNull();
    click("About and progress");await back();
    expect(document.querySelector("#panel")).toBeNull();
    click("Continents");await back();
    expect(document.querySelector("#dock")!.className).not.toContain("show");
    expect(depth()).toBe(0);
  });
  it("/us still opens the states, at the home address, and goes back to the map",async()=>{
    history.replaceState(null,"","/us");
    render(<App/>);await settle();
    expect(location.pathname).toBe("/");
    expect(heading("US State Capitals")).toBeTruthy();
    await back();
    expect(heading("US State Capitals")).toBeNull();
    expect(location.pathname).toBe("/");
  });
  it("forward does not bring a closed screen's entry back",async()=>{
    drill();await back();
    history.forward();await settle();await settle();
    expect(depth()).toBe(0);
  });
  it("a slow phone: our own step back arriving late does not close the screen opened since",async()=>{
    drill();await settle();
    const go=history.go.bind(history);
    const slow=vi.spyOn(history,"go").mockImplementation(n=>{setTimeout(()=>go(n),1300)});
    try{
      click("Close");await settle();
      fireEvent.keyDown(window,{key:"2"});
      await act(async()=>{await new Promise(r=>setTimeout(r,1500))});
      expect(slow).toHaveBeenCalledTimes(1);
      expect(heading("Europe Capitals")).toBeTruthy();
      expect(depth()).toBe(1);
    }finally{slow.mockRestore()}
    await back();
    expect(heading("Europe Capitals")).toBeNull();
  });
  it("without a tap no entry is added, as browsers would skip it; the next tap adds it",async()=>{
    const active={isActive:false};
    Object.defineProperty(navigator,"userActivation",{value:active,configurable:true});
    try{
      drill();await settle();
      expect(depth()).toBe(0);
      active.isActive=true;click("Quiz");await settle();
      expect(depth()).toBe(1);
    }finally{delete (navigator as any).userActivation}
  });
});
