// @vitest-environment jsdom
import {afterEach,beforeAll,beforeEach,describe,expect,it,vi} from "vitest";
import {act,cleanup,fireEvent,render,screen,within} from "@testing-library/react";
import App from "../src/App";
import {dataByName} from "../src/data";
import {clearHistory,getHistory} from "../src/history";
import {resetProgress} from "../src/progress";
import {AUTO_ADVANCE_MS} from "../src/util";
import {askToLeave,moreOptions} from "./quizui";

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
const fake=()=>vi.useFakeTimers({toFake:["setInterval","clearInterval","setTimeout","clearTimeout","performance","Date"]});
const pass=(ms:number)=>act(()=>{vi.advanceTimersByTime(ms)});
const clock=()=>document.querySelector(".clock .t")!.textContent;
const dialog=()=>screen.queryByRole("dialog",{name:"Stop this quiz?"});
function quiz(kind:"Name the capital"|"Find the country"){
  render(<App/>);
  fireEvent.keyDown(window,{key:"1"});click("Quiz");click(kind);click(/^Start quiz/);
}
const answer=()=>{
  const input=screen.getByPlaceholderText("Type the capital…") as HTMLInputElement;
  fireEvent.change(input,{target:{value:dataByName[document.querySelector(".q h3")!.textContent!].c}});
  fireEvent.submit(input.closest("form")!);
};

describe("one way out of a quiz",()=>{
  for(const kind of ["Name the capital","Find the country"] as const){
    it(`${kind}: the ✕ asks, the clock waits, and Keep going carries on`,()=>{
      fake();quiz(kind);
      expect(screen.queryByRole("button",{name:"Give up"})).toBeNull();
      pass(5000);expect(clock()).toBe("0:05");
      askToLeave();
      expect(dialog()!.textContent).toContain("You've answered 0 of 10");
      pass(60_000);expect(clock()).toBe("0:05");
      click("Keep going");
      expect(dialog()).toBeNull();
      expect(clock()).toBe("0:05");
      pass(2000);expect(clock()).toBe("0:07");
    });
    it(`${kind}: See results shows and saves them; leaving saves nothing`,()=>{
      quiz(kind);fireEvent.click(screen.getByRole("button",{name:/^Skip/}));
      askToLeave();click("Leave without saving");
      expect(screen.getByRole("heading",{name:"Africa Capitals"})).toBeTruthy();
      expect(getHistory().length).toBe(0);
      click(/^Start quiz/);askToLeave();click("See results");
      expect(screen.getByText("Ended early")).toBeTruthy();
      expect(getHistory().length).toBe(1);
    });
  }
  it("a countdown is held too, and does not run out behind the question",()=>{
    localStorage.setItem("capitals.prefs.v1",JSON.stringify({cfg:{kind:"capital",timerOn:true,seconds:60}}));
    fake();quiz("Name the capital");
    pass(50_000);expect(clock()).toBe("0:10");
    askToLeave();pass(120_000);
    expect(screen.queryByText("Time's up")).toBeNull();
    click("Keep going");pass(11_000);
    expect(screen.getByText("Time's up")).toBeTruthy();
  });
  it("nothing moves on behind the question: not a right answer, not the S and Enter keys",()=>{
    fake();quiz("Name the capital");
    answer();askToLeave();pass(AUTO_ADVANCE_MS*3);
    fireEvent.keyDown(screen.getByRole("button",{name:"Keep going"}),{key:"Enter"});
    expect(screen.getByText("1 / 10")).toBeTruthy();
    click("Keep going");pass(AUTO_ADVANCE_MS);
    expect(screen.getByText("2 / 10")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByPlaceholderText("Type the capital…"));
    cleanup();quiz("Find the country");
    askToLeave();fireEvent.keyDown(window,{key:"s"});
    expect(document.querySelector(".qh-meta b")!.textContent).toBe("1 / 10");
  });
});

describe("short settings",()=>{
  const more=()=>screen.getByRole("button",{name:/^More options/});
  it("Learn shows mode, how many and missed cards; the rest is one tap away and summed up",()=>{
    render(<App/>);fireEvent.keyDown(window,{key:"1"});
    expect([...document.querySelectorAll(".left .lbl")].map(l=>l.textContent)).toEqual(["Study mode","How many","Missed cards"]);
    expect(more().textContent).toContain("Country → Capital · Any country");
    moreOptions();
    click("Capital → Country");
    fireEvent.change(screen.getByLabelText("Which countries"),{target:{value:"r:West"}});
    fireEvent.click(more());
    expect(more().textContent).toContain("Capital → Country · West Africa");
    expect(screen.queryByRole("group",{name:"Direction"})).toBeNull();
  });
  it("10, 20 or all cards; a region has its own number until a length is picked again",()=>{
    render(<App/>);fireEvent.keyDown(window,{key:"1"});
    const pressed=()=>within(screen.getByRole("group",{name:"How many"})).queryAllByRole("button",{pressed:true}).map(b=>b.textContent);
    for(const [n,cards] of [["10",10],["20",20],["All 54",54]] as const){
      click(n);expect(pressed()).toEqual([n]);
      expect(screen.getByRole("button",{name:`Start drill · ${cards} cards`})).toBeTruthy();
    }
    moreOptions();
    fireEvent.change(screen.getByLabelText("Which countries"),{target:{value:"weak"}});
    expect(pressed()).toEqual([]);
    click("20");
    expect((screen.getByLabelText("Which countries") as HTMLSelectElement).value).toBe("any");
  });
  it("Quiz shows its kind and how many; the summary follows the choices",()=>{
    render(<App/>);fireEvent.keyDown(window,{key:"1"});click("Quiz");
    expect([...document.querySelectorAll(".left .lbl")].map(l=>l.textContent)).toEqual(["Quiz","How many"]);
    expect(more().textContent).toContain("No time limit · Shows the capital");
    moreOptions();
    fireEvent.click(screen.getByRole("switch",{name:"Time limit"}));
    fireEvent.click(screen.getByRole("switch",{name:"Hard mode"}));
    click("The country");fireEvent.click(more());
    expect(more().textContent).toContain("5 min limit · Shows the country · Hard mode");
  });
});

describe("home",()=>{
  it("a labelled Continents button opens and closes the list",()=>{
    render(<App/>);
    const b=screen.getByRole("button",{name:"Continents"});
    expect(b.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(b);
    expect(document.querySelector("#dock")!.className).toContain("show");
    fireEvent.click(screen.getByRole("button",{name:"Continents"}));
    expect(document.querySelector("#dock")!.className).not.toContain("show");
  });
  it("phones: one button switches the map",()=>{
    const was=window.matchMedia;
    window.matchMedia=((q:string)=>({matches:/max-width:\s*900px/.test(q),media:q,addEventListener(){},removeEventListener(){}})) as any;
    try{
      render(<App/>);
      click("Switch to flat map");
      expect(screen.queryByRole("button",{name:"Switch to flat map"})).toBeNull();
      click("Switch to globe");
      expect(screen.getByRole("button",{name:"Switch to flat map"})).toBeTruthy();
    }finally{window.matchMedia=was}
  });
});
