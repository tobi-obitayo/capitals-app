// @vitest-environment jsdom
import {afterEach,beforeAll,beforeEach,describe,expect,it,vi} from "vitest";
import {act,cleanup,fireEvent,render,screen} from "@testing-library/react";
import App from "../src/App";
import {dataByName} from "../src/data";
import {clearHistory} from "../src/history";
import {lvl,record,resetProgress} from "../src/progress";
import {AUTO_ADVANCE_MS} from "../src/util";
import {endQuiz} from "./quizui";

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
afterEach(()=>{cleanup();vi.useRealTimers()});

const click=(name:string|RegExp)=>fireEvent.click(screen.getByRole("button",{name}));
const card=()=>document.querySelector(".q h3")!.textContent!;
const count=()=>document.querySelector(".count")!.textContent;
const done=()=>!!screen.queryByText("Round complete");
/** a drill of 10 from Africa */
function start({repeat=true,mode="Flashcards",topic}:{repeat?:boolean;mode?:string;topic?:string}={}){
  render(<App/>);
  fireEvent.keyDown(window,{key:"1"});
  if(topic)click(topic);
  click(mode);
  const sw=screen.getByRole("switch",{name:"Bring missed cards back"});
  expect(sw.getAttribute("aria-checked")).toBe("true");
  if(!repeat)fireEvent.click(sw);
  click(/Start drill/);
}
const grade=(ok:boolean)=>{click("Tap to reveal");click(ok?/^Got it/:/^Missed/)};

describe("bring missed cards back",()=>{
  it("a missed card returns four cards later; score and progress keep the first answer",()=>{
    start();
    const first=card();
    record(first,true);record(first,true);
    grade(false);
    expect(lvl(first)).toBe(1);
    const order:string[]=[];
    for(let n=0;n<3;n++){order.push(card());grade(true)}
    expect(order).not.toContain(first);
    expect(card()).toBe(first);
    expect(screen.getByText("Missed earlier")).toBeTruthy();
    expect(count()).toBe("4 / 10");                 // a card that is back is not a new one
    grade(true);
    expect(lvl(first)).toBe(1);
    expect(count()).toBe("5 / 10");
    let left=0;while(!done()){grade(true);left++}
    expect(left).toBe(6);
    expect(screen.getByText("90%")).toBeTruthy();
    expect(screen.getByText("9 of 10 correct")).toBeTruthy();
  });
  it("comes back at most twice, also for the last card",()=>{
    start();
    const shown:Record<string,number>={};
    for(let n=0;!done()&&n<60;n++){shown[card()]=(shown[card()]??0)+1;grade(false)}
    expect(Object.values(shown)).toEqual(Array(10).fill(3));
    expect(screen.getByText("0 of 10 correct")).toBeTruthy();
    expect(document.querySelectorAll(".review li").length).toBe(10);
    click("Retry batch");
    expect(count()).toBe("1 / 10");
  });
  it("switched off, every card comes up once, and the choice is remembered",()=>{
    start({repeat:false});
    let n=0;while(!done()){grade(false);n++}
    expect(n).toBe(10);
    expect(JSON.parse(localStorage.getItem("capitals.prefs.v1")!).repeat).toBe(false);
  });
  it("is not offered for quizzes",()=>{
    render(<App/>);fireEvent.keyDown(window,{key:"1"});click("Quiz");
    expect(screen.queryByRole("switch",{name:"Bring missed cards back"})).toBeNull();
  });
});

describe("multiple choice",()=>{
  const opts=()=>[...document.querySelectorAll<HTMLButtonElement>(".opt")];
  const text=(b:HTMLElement)=>b.textContent!.slice(1);
  const pick=(ok:boolean)=>fireEvent.click(opts().find(b=>(text(b)===dataByName[card()].c)===ok)!);
  const fake=()=>vi.useFakeTimers({toFake:["setTimeout","clearTimeout"]});
  it("a right answer moves on by itself",()=>{
    fake();start({mode:"Multiple choice"});
    const first=card();
    pick(true);
    expect(card()).toBe(first);
    expect(screen.queryByRole("button",{name:/^Next/})).toBeNull();
    act(()=>{vi.advanceTimersByTime(AUTO_ADVANCE_MS)});
    expect(count()).toBe("2 / 10");
    act(()=>{vi.advanceTimersByTime(5000)});
    expect(count()).toBe("2 / 10");
  });
  it("Enter right after a right answer does not skip a card",()=>{
    fake();start({mode:"Multiple choice"});
    pick(true);fireEvent.keyDown(window,{key:"Enter"});
    act(()=>{vi.advanceTimersByTime(5000)});
    expect(count()).toBe("2 / 10");
  });
  it("a wrong answer waits for Next, whose space was kept all along",()=>{
    fake();start({mode:"Multiple choice"});
    const next=()=>document.querySelector<HTMLButtonElement>(".opts + .btn")!;
    expect(next().style.visibility).toBe("hidden");
    pick(false);
    act(()=>{vi.advanceTimersByTime(5000)});
    expect(count()).toBe("1 / 10");
    expect(next().style.visibility).toBe("visible");
    click(/^Next/);
    expect(count()).toBe("2 / 10");
  });
  it("a missed flag comes back with the same four flags to pick from",()=>{
    fake();start({mode:"Multiple choice",topic:"Flags"});
    const answer=()=>document.querySelector(".opt.correct")!;
    const set=()=>opts().map(text).sort();
    const first=set();
    fireEvent.click(opts()[0]);
    if(!document.querySelector(".opt.wrong"))return;      // guessed it by luck: nothing comes back
    expect(answer()).toBeTruthy();
    click(/^Next/);
    for(let n=0;n<3;n++){
      fireEvent.click(opts()[0]);
      if(document.querySelector(".opt.wrong"))click(/^Next/);else act(()=>{vi.advanceTimersByTime(AUTO_ADVANCE_MS)});
    }
    expect(screen.getByText("Missed earlier")).toBeTruthy();
    expect(set()).toEqual(first);
  });
});

it("a finished quiz goes back to its continent, by the button or the ✕",()=>{
  for(const how of ["Back to Africa","Close"]){
    render(<App/>);
    fireEvent.keyDown(window,{key:"1"});click("Quiz");click("Name the capital");click(/Start quiz/);
    endQuiz();click(how);
    expect(screen.getByRole("heading",{name:"Africa Capitals"})).toBeTruthy();
    cleanup();
  }
});
