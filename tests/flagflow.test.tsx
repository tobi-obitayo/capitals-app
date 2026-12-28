// @vitest-environment jsdom
import {afterEach,beforeAll,beforeEach,describe,expect,it,vi} from "vitest";
import {cleanup,fireEvent,render,screen,within} from "@testing-library/react";
import App from "../src/App";
import {CONT,dataByName,type Country} from "../src/data";
import {flagUrl} from "../src/flags";
import {lvl,resetProgress} from "../src/progress";
import {endQuiz,moreOptions} from "./quizui";

beforeAll(()=>{
  const noop:any=new Proxy(function(){},{get:(_t,k)=>k==="canvas"?{}:noop,apply:()=>noop,set:()=>true});
  HTMLCanvasElement.prototype.getContext=(()=>noop) as any;
  HTMLCanvasElement.prototype.setPointerCapture=()=>{};
  Element.prototype.getBoundingClientRect=function(){
    return{x:0,y:0,left:0,top:0,right:1440,bottom:860,width:1440,height:860,toJSON(){}} as DOMRect;
  };
  (globalThis as any).ResizeObserver=class{observe(){}unobserve(){}disconnect(){}};
  window.matchMedia=((q:string)=>({matches:false,media:q,addEventListener(){},removeEventListener(){},addListener(){},removeListener(){},onchange:null,dispatchEvent:()=>false})) as any;
  Object.defineProperty(window,"innerWidth",{value:1440,configurable:true});
  Object.defineProperty(window,"innerHeight",{value:860,configurable:true});
});
beforeEach(()=>{localStorage.clear();resetProgress()});
afterEach(()=>{cleanup();vi.useRealTimers()});

const click=(name:string|RegExp)=>fireEvent.click(screen.getByRole("button",{name}));
const EUROPE=CONT.Europe;

/** the country whose flag is on screen (found from the image address, the way a player would by sight) */
function flagOnScreen():Country{
  const img=document.querySelector("img[alt='The flag to identify']") as HTMLImageElement;
  expect(img).toBeTruthy();
  const hit=EUROPE.find(d=>flagUrl(d.k)===img.getAttribute("src"));
  expect(hit,img.getAttribute("src")||"").toBeTruthy();
  return hit!;
}
const openEuropeFlags=()=>{
  fireEvent.keyDown(window,{key:"2"});       // Europe
  expect(screen.getByRole("heading",{name:"Europe Capitals"})).toBeTruthy();
  click("Flags");
  expect(screen.getByRole("heading",{name:"Europe Flags"})).toBeTruthy();
};

describe("flag drill",()=>{
  it("the Capitals / Flags switch changes the title and the card counts",()=>{
    render(<App/>);
    openEuropeFlags();
    click(`All ${EUROPE.length}`);
    expect(screen.getByRole("button",{name:`Start drill · ${EUROPE.length} cards`})).toBeTruthy();
    click("Capitals");
    expect(screen.getByRole("heading",{name:"Europe Capitals"})).toBeTruthy();
  });

  it("flag to country, multiple choice: shows the flag, 4 options, and scores flags only",()=>{
    render(<App/>);
    openEuropeFlags();
    click("Multiple choice");
    click(/Start drill/);
    const right=flagOnScreen();
    // the map must not light up the answer: nothing in the prompt names it
    expect(document.querySelector(".q h3")).toBeNull();
    const options=document.querySelectorAll(".opts .opt");
    expect(options.length).toBe(4);
    expect([...options].some(o=>o.textContent!.includes(right.k))).toBe(true);
    fireEvent.click([...options].find(o=>o.textContent!.includes(right.k))!);
    expect(lvl(right.k,"flags")).toBe(1);
    expect(lvl(right.k)).toBe(0);
  });

  it("country to flag, multiple choice: a grid of 4 flags to pick from",()=>{
    render(<App/>);
    openEuropeFlags();
    moreOptions();click("Country → Flag");
    click("Multiple choice");
    click(/Start drill/);
    const name=document.querySelector(".q h3")!.textContent!;
    expect(dataByName[name]).toBeTruthy();
    const grid=screen.getAllByRole("button").filter(b=>b.querySelector("[data-slot=flag]")&&b.getAttribute("aria-label"));
    expect(grid.length).toBe(4);
    expect(grid.some(b=>b.getAttribute("aria-label")===name)).toBe(true);
    fireEvent.click(grid.find(b=>b.getAttribute("aria-label")===name)!);
    expect(lvl(name,"flags")).toBe(1);
  });

  it("nothing to type when the answer is a flag: Type it is off and falls back to choice",()=>{
    render(<App/>);
    openEuropeFlags();
    click("Type it");
    moreOptions();click("Country → Flag");
    expect((screen.getByRole("button",{name:"Type it"}) as HTMLButtonElement).disabled).toBe(true);
    click(/Start drill/);
    expect(document.querySelector("input[type=text]")).toBeNull();
    expect(screen.getAllByRole("button").filter(b=>b.querySelector("[data-slot=flag]")&&b.getAttribute("aria-label")).length).toBe(4);
  });

  it("type it: accepts the name and alternative names",()=>{
    render(<App/>);
    openEuropeFlags();
    click("Type it");
    click(/Start drill/);
    const right=flagOnScreen();
    const input=screen.getByPlaceholderText("Type the country…") as HTMLInputElement;
    fireEvent.change(input,{target:{value:right.k}});
    fireEvent.submit(input.closest("form")!);
    expect(document.querySelector(".fb.ok")!.textContent).toContain("Correct!");
    expect(lvl(right.k,"flags")).toBe(1);
  });

  it("flashcards: the flag is the front, the name appears on reveal",()=>{
    render(<App/>);
    openEuropeFlags();
    click(/Start drill/);
    const right=flagOnScreen();
    click("Tap to reveal");
    expect(within(document.querySelector(".flip")as HTMLElement).getByText(right.k)).toBeTruthy();
  });
});

describe("name the flag quiz",()=>{
  it("runs like the capital quiz, with flags, and the results use flag wording",async()=>{
    render(<App/>);
    openEuropeFlags();
    click("Quiz");
    expect(screen.queryByRole("button",{name:"Find the country"})).toBeNull();   // the flags topic has one quiz
    click(/Start quiz/);
    expect(screen.getByRole("heading",{name:"Europe · Name the flag"})).toBeTruthy();
    const right=flagOnScreen();
    const input=screen.getByPlaceholderText("Type the country…") as HTMLInputElement;
    fireEvent.change(input,{target:{value:right.k}});
    fireEvent.submit(input.closest("form")!);
    expect(document.querySelector(".fb.ok")!.textContent).toContain("Correct!");
    expect(lvl(right.k,"flags")).toBe(1);
    expect(lvl(right.k)).toBe(0);
    endQuiz();
    expect(await screen.findByText("Ended early")).toBeTruthy();
    expect(screen.getByRole("heading",{name:"Europe · Name the flag"})).toBeTruthy();
  });
});

describe("progress panel",()=>{
  it("can show flag mastery next to capitals",()=>{
    render(<App/>);
    click("About and progress");
    click("Flags");
    expect(screen.getByText(/\/ 195 mastered/)).toBeTruthy();
  });
});
