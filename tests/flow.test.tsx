// @vitest-environment jsdom
import {afterEach,beforeAll,beforeEach,describe,expect,it,vi} from "vitest";
import {act,cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import App from "../src/App";
import {CONT,dataByName} from "../src/data";
import {loadWorld50} from "../src/geo";
import {buildScene,hitTest,insetAt,panelProjection,pickMagnifier,setMagnifier} from "../src/map/find";
import {sceneFor} from "../src/map/mini";
import {AUTO_ADVANCE_MS} from "../src/util";
import {clickPointFor} from "./helpers";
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
  window.confirm=()=>true;
  Object.defineProperty(window,"innerWidth",{value:1440,configurable:true});
  Object.defineProperty(window,"innerHeight",{value:860,configurable:true});
  if(typeof (window as any).PointerEvent==="undefined"){
    (window as any).PointerEvent=class extends MouseEvent{pointerId:number;constructor(t:string,i:any={}){super(t,i);this.pointerId=i.pointerId??1}};
  }
});
/** a returning player: whole quizzes with a five minute limit (newcomers start with 10 and no clock: tests/fairquiz.test.tsx) */
const RETURNING=JSON.stringify({batch:"rand"});
beforeEach(()=>{localStorage.clear();localStorage.setItem("capitals.prefs.v1",RETURNING)});
afterEach(()=>{cleanup();vi.useRealTimers()});

const V1={k:1,tx:0,ty:0};
const click=(name:string|RegExp)=>fireEvent.click(screen.getByRole("button",{name}));
/** what Esc does to the topmost open modal: a cancelable `cancel` event */
const pressEscOnDialog=()=>{
  const open=[...document.querySelectorAll("dialog[open]")];
  open.at(-1)?.dispatchEvent(new Event("cancel",{cancelable:true}));
};

function openNorthAmericaQuiz(kind:"Find the country"|"Name the capital"){
  fireEvent.keyDown(window,{key:"4"});
  click("Quiz");
  click(kind);
}

describe("name the capital quiz",()=>{
  it("answering everything gives 100% and an all-green results screen",()=>{
    render(<App/>);
    openNorthAmericaQuiz("Name the capital");
    click(/Start quiz/);
    for(let n=0;n<CONT["North America"].length;n++){
      const country=document.querySelector(".q h3")!.textContent!;
      const input=screen.getByPlaceholderText("Type the capital…") as HTMLInputElement;
      fireEvent.change(input,{target:{value:dataByName[country].c}});
      fireEvent.submit(input.closest("form")!);
      // the green "Correct!" state shows, and Enter (or the timer) moves on
      expect(document.querySelector(".fb.ok")!.textContent).toContain("Correct!");
      fireEvent.keyDown(input,{key:"Enter"});
    }
    expect(screen.getByText("100%")).toBeTruthy();
    expect(screen.getByText("Quiz complete")).toBeTruthy();
    expect(screen.getByText(/23 of 23 correct/)).toBeTruthy();
    expect(screen.queryByText(/^Missed \(/)).toBeNull();
  });

  it("giving up shows the percentage, misses and the correct answers",async()=>{
    render(<App/>);
    openNorthAmericaQuiz("Name the capital");
    click(/Start quiz/);
    const country=document.querySelector(".q h3")!.textContent!;
    const input=screen.getByPlaceholderText("Type the capital…") as HTMLInputElement;
    fireEvent.change(input,{target:{value:dataByName[country].c}});
    fireEvent.submit(input.closest("form")!);
    endQuiz();
    expect(await screen.findByText("Ended early")).toBeTruthy();
    expect(screen.getByText("4%")).toBeTruthy();            // 1 of 23
    expect(screen.getByText(/1 of 23 correct/)).toBeTruthy();
    expect(screen.queryByText(/^Missed \(/)).toBeNull();     // nothing was answered wrong
    expect(screen.queryByRole("button",{name:/Review missed/})).toBeNull();
    click("Not reached (22)");
    expect(screen.getAllByText("Not reached",{selector:".why"}).length).toBe(22); // everything after the first answer, including the one on screen
  });

  it("correct answers show green, then keep the input enabled and focused",()=>{
    render(<App/>);
    openNorthAmericaQuiz("Name the capital");
    click(/Start quiz/);
    const first=document.querySelector(".q h3")!.textContent!;
    const input=screen.getByPlaceholderText("Type the capital…") as HTMLInputElement;
    fireEvent.change(input,{target:{value:dataByName[first].c}});
    fireEvent.submit(input.closest("form")!);
    expect(document.querySelector(".fb.ok")).toBeTruthy();
    fireEvent.keyDown(input,{key:"Enter"});
    const again=screen.getByPlaceholderText("Type the capital…") as HTMLInputElement;
    expect(again.readOnly).toBe(false);
    expect(again.disabled).toBe(false);
    expect(document.activeElement).toBe(again);
    expect(screen.getByText("2 / 23")).toBeTruthy();
  });

  it("a wrong answer is shown with the correct capital and counted as missed",async()=>{
    render(<App/>);
    openNorthAmericaQuiz("Name the capital");
    click(/Start quiz/);
    const country=document.querySelector(".q h3")!.textContent!;
    const input=screen.getByPlaceholderText("Type the capital…") as HTMLInputElement;
    fireEvent.change(input,{target:{value:"zzzzzz"}});
    fireEvent.submit(input.closest("form")!);
    expect(document.querySelector(".fb.bad")!.textContent).toContain(dataByName[country].c);
    fireEvent.keyDown(input,{key:"Enter"});                 // Enter moves past a wrong answer
    expect(screen.getByText("2 / 23")).toBeTruthy();
    endQuiz();
    expect(await screen.findByText(`You typed “zzzzzz”`)).toBeTruthy();
  });
});

describe("name the capital quiz: map frame",()=>{
  const savedMap=()=>JSON.parse(localStorage.getItem("capitals.prefs.v1")||"{}").quizMap;

  it("desktop: shows the map and legend, the Map toggle hides it and the choice is remembered",()=>{
    render(<App/>);
    openNorthAmericaQuiz("Name the capital");
    click(/Start quiz/);
    expect(document.querySelector(".modal #mini")).toBeTruthy();
    expect(document.querySelector(".modal .mlegend")!.textContent).toMatch(/Correct.*Missed.*Current/);
    const toggle=screen.getByRole("button",{name:"Map"});
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(toggle);
    expect(document.querySelector(".modal #mini")).toBeNull();
    expect(screen.getByRole("button",{name:"Map"}).getAttribute("aria-pressed")).toBe("false");
    expect(savedMap()).toBe(false);
    // typing still works with the map hidden
    const country=document.querySelector(".q h3")!.textContent!;
    const input=screen.getByPlaceholderText("Type the capital…") as HTMLInputElement;
    fireEvent.change(input,{target:{value:dataByName[country].c}});
    fireEvent.submit(input.closest("form")!);
    expect(document.querySelector(".fb.ok")).toBeTruthy();
    fireEvent.click(screen.getByRole("button",{name:"Map"}));
    expect(document.querySelector(".modal #mini")).toBeTruthy();
    expect(savedMap()).toBe(true);
  });

  it("desktop: a remembered 'off' starts the next quiz without the map",()=>{
    localStorage.setItem("capitals.prefs.v1",JSON.stringify({quizMap:false}));
    render(<App/>);
    openNorthAmericaQuiz("Name the capital");
    click(/Start quiz/);
    expect(document.querySelector(".modal #mini")).toBeNull();
    expect(screen.getByRole("button",{name:"Map"}).getAttribute("aria-pressed")).toBe("false");
  });

  it("phones: no map and no toggle",()=>{
    const desktop=window.matchMedia;
    window.matchMedia=((q:string)=>({
      matches:/max-width:\s*900px/.test(q),media:q,addEventListener(){},removeEventListener(){},
      addListener(){},removeListener(){},onchange:null,dispatchEvent:()=>false,
    })) as any;
    try{
      render(<App/>);
      fireEvent.keyDown(window,{key:"4"});
      click("Settings");
      click("Quiz");
      click("Name the capital");
      fireEvent.click(screen.getAllByRole("button",{name:/Start quiz/})[0]);
      expect(screen.getByPlaceholderText("Type the capital…")).toBeTruthy();
      expect(document.querySelector(".modal #mini")).toBeNull();
      expect(screen.queryByRole("button",{name:"Map"})).toBeNull();
    }finally{window.matchMedia=desktop}
  });
});

describe("auto-check (spell check off)",()=>{
  const fake=()=>vi.useFakeTimers({toFake:["setInterval","clearInterval","setTimeout","clearTimeout","performance","Date"]});
  const typeIn=(v:string)=>fireEvent.change(screen.getByPlaceholderText(/Type the/) as HTMLInputElement,{target:{value:v}});

  it("quiz: the right answer shows green, then moves on by itself",()=>{
    fake();
    render(<App/>);
    openNorthAmericaQuiz("Name the capital");
    moreOptions();fireEvent.click(screen.getByRole("switch",{name:"Spell check"}));
    click(/Start quiz/);
    expect(screen.queryByRole("button",{name:/Check/})).toBeNull(); // auto-check — no Check button
    const first=document.querySelector(".q h3")!.textContent!;
    typeIn(dataByName[first].c.slice(0,3));                // not there yet
    expect(document.querySelector(".fb")).toBeNull();
    typeIn(dataByName[first].c);                           // now exact — green, then advances on its own
    expect(document.querySelector(".fb.ok")).toBeTruthy();
    expect(screen.getByText("1 / 23")).toBeTruthy();
    act(()=>{vi.advanceTimersByTime(AUTO_ADVANCE_MS)});
    expect(screen.getByText("2 / 23")).toBeTruthy();
    expect(screen.getByText("1 correct")).toBeTruthy();
    expect(document.querySelector(".fb")).toBeNull();
    const input=screen.getByPlaceholderText("Type the capital…") as HTMLInputElement;
    expect(input.readOnly).toBe(false);
    expect(document.activeElement).toBe(input);
  });

  it("quiz: a near miss does not auto-check, and spell check on never auto-checks",()=>{
    fake();
    render(<App/>);
    openNorthAmericaQuiz("Name the capital");
    click(/Start quiz/);                                    // spell check on (default)
    const first=document.querySelector(".q h3")!.textContent!;
    typeIn(dataByName[first].c);
    expect(document.querySelector(".fb")).toBeNull();      // waits for Enter
    act(()=>{vi.advanceTimersByTime(2000)});
    expect(screen.getByText("1 / 23")).toBeTruthy();
  });

  it("learn drill: Type it with spell check off checks as you type",()=>{
    fake();
    render(<App/>);
    fireEvent.keyDown(window,{key:"4"});
    click("Type it");
    moreOptions();fireEvent.click(screen.getByRole("switch",{name:"Spell check"}));
    click(/Start drill/);
    const country=document.querySelector(".q h3")!.textContent!;
    typeIn(dataByName[country].c);
    expect(document.querySelector(".fb.ok")!.textContent).toContain("Correct!");
    expect(screen.getByText("1 / 10")).toBeTruthy();
    act(()=>{vi.advanceTimersByTime(AUTO_ADVANCE_MS)});
    expect(screen.getByText("2 / 10")).toBeTruthy();
    expect(document.querySelector(".fb")).toBeNull();
  });

  it("tapping the setup map collapses settings to a compact start panel",()=>{
    render(<App/>);
    fireEvent.keyDown(window,{key:"4"});
    expect(screen.getByText(/Tap the map to hide these settings/)).toBeTruthy();
    fireEvent.pointerDown(document.querySelector(".right")!,{clientX:10,clientY:10,pointerId:1});
    fireEvent.pointerUp(document.querySelector(".right")!,{clientX:10,clientY:10,pointerId:1});
    expect(screen.getByRole("button",{name:"Settings"})).toBeTruthy();
    expect(screen.getByRole("button",{name:/Start drill/})).toBeTruthy();
    expect(screen.queryByText(/Tap the map to hide these settings/)).toBeNull();
  });

  it("learn drill: the spelling switch only shows for Type it",()=>{
    render(<App/>);
    fireEvent.keyDown(window,{key:"4"});
    moreOptions();
    expect(screen.queryByRole("switch",{name:"Spell check"})).toBeNull();
    click("Type it");
    expect(screen.getByRole("switch",{name:"Spell check"})).toBeTruthy();
  });
});

describe("timer",()=>{
  it("stops the quiz when time runs out",()=>{
    vi.useFakeTimers({toFake:["setInterval","clearInterval","setTimeout","clearTimeout","performance","Date"]});
    render(<App/>);
    openNorthAmericaQuiz("Name the capital");
    setMinutes(1);
    click(/Start quiz/);
    expect(screen.getByText("1:00")).toBeTruthy();
    act(()=>{vi.advanceTimersByTime(30_000)});
    expect(screen.getByText("0:30")).toBeTruthy();
    act(()=>{vi.advanceTimersByTime(31_000)});
    expect(screen.getByText("Time's up")).toBeTruthy();
    expect(screen.getByText("0%")).toBeTruthy();
  });

  it("can be switched off during the quiz, which lifts the limit",()=>{
    vi.useFakeTimers({toFake:["setInterval","clearInterval","setTimeout","clearTimeout","performance","Date"]});
    render(<App/>);
    openNorthAmericaQuiz("Name the capital");
    setMinutes(1);
    click(/Start quiz/);
    click(/Countdown/);                                       // a single click does nothing
    expect(screen.getByRole("button",{name:/^Countdown/})).toBeTruthy();
    act(()=>{vi.advanceTimersByTime(1_000)});
    doubleClick(/Countdown/);
    expect(screen.getByRole("button",{name:/^Stopwatch/})).toBeTruthy();
    act(()=>{vi.advanceTimersByTime(119_000)});               // 1s already ran above
    expect(screen.queryByText("Time's up")).toBeNull();
    expect(screen.getByText("2:00")).toBeTruthy();         // counts up while the limit is off
    doubleClick(/Stopwatch/);
    act(()=>{vi.advanceTimersByTime(61_000)});
    expect(screen.getByText("Time's up")).toBeTruthy();
  });

  it("with the timer off from the start there is no limit and no toggle",()=>{
    vi.useFakeTimers({toFake:["setInterval","clearInterval","setTimeout","clearTimeout","performance","Date"]});
    render(<App/>);
    openNorthAmericaQuiz("Name the capital");
    moreOptions();fireEvent.click(screen.getByRole("switch",{name:"Time limit"}));
    click(/Start quiz/);
    expect(screen.queryByRole("button",{name:/limit/i})).toBeNull();
    act(()=>{vi.advanceTimersByTime(900_000)});
    expect(screen.queryByText("Time's up")).toBeNull();
  });
});

function setMinutes(n:number){
  if(!screen.queryByLabelText("Custom minutes"))moreOptions();
  fireEvent.change(screen.getByLabelText("Custom minutes"),{target:{value:String(n)}});
}
function doubleClick(name:RegExp){
  const b=screen.getByRole("button",{name});
  fireEvent.click(b);fireEvent.click(b);
}

describe("quiz setup timer row",()=>{
  it("has two presets and a typed box on one row, and the typed minutes become the limit",()=>{
    render(<App/>);
    openNorthAmericaQuiz("Name the capital");
    moreOptions();
    const row=document.querySelector(".presets")!;
    expect(row.querySelectorAll("button.preset").length).toBe(2);
    expect(row.querySelectorAll("input").length).toBe(1);
    expect(screen.getByRole("button",{name:"5 min"}).getAttribute("aria-pressed")).toBe("true");
    setMinutes(50);
    expect(screen.getByRole("button",{name:"5 min"}).getAttribute("aria-pressed")).toBe("false");
    expect((screen.getByLabelText("Custom minutes") as HTMLInputElement).value).toBe("50");
    click("10 min");
    expect((screen.getByLabelText("Custom minutes") as HTMLInputElement).value).toBe("");
  });
});

describe("no hidden tooltips in the drill and quiz modals",()=>{
  it("setup screens have no hover tooltips; spelling is explained behind an (i) button, the rest in one line",()=>{
    render(<App/>);
    fireEvent.keyDown(window,{key:"4"});
    expect(document.querySelector(".modal .info")).toBeNull();
    moreOptions();
    click("Type it");
    expect(document.querySelector(".modal .info")).toBeNull();
    expect(screen.queryByText(/small typos and missing accents are forgiven/i)).toBeNull();
    fireEvent.click(screen.getByRole("button",{name:"About spelling"}));
    expect(screen.getByText(/small typos and missing accents are forgiven/i)).toBeTruthy();
    expect(screen.getByText(/checks the moment you type it right/)).toBeTruthy();
    fireEvent.keyDown(document.activeElement??document.body,{key:"Escape"});
    click("Quiz");
    expect(document.querySelector(".modal .info")).toBeNull();
    click("Find the country");
    expect(screen.queryByText(/keep tapping until you find it/i)).toBeNull();
    fireEvent.click(screen.getByRole("button",{name:"About mode"}));
    expect(screen.getByText(/keep tapping until you find it/i)).toBeTruthy();
    expect(screen.getByText(/one try per country/i)).toBeTruthy();
  });
});

describe("results: list and map highlight each other",()=>{
  async function giveUpResults(){
    render(<App/>);
    openNorthAmericaQuiz("Name the capital");
    click(/Start quiz/);
    endQuiz();
    await screen.findByText("Ended early");
  }
  it("hovering a row marks it, and leaving clears it",async()=>{
    await giveUpResults();
    const row=screen.getByText("Canada").closest("li")!;
    fireEvent.pointerEnter(row);
    expect(row.className).toContain("hot");
    fireEvent.pointerLeave(row);
    expect(row.className).not.toContain("hot");
  });
  it("hovering a country on the map marks its row (tiny islands included)",async()=>{
    await giveUpResults();
    const world=await loadWorld50();
    const scene=sceneFor(world,1440,860,{cn:"North America",reserved:[{x:0,y:860-64,w:400,h:64}]});
    const map=document.querySelector(".right")!;
    for(const name of ["Canada","Barbados"]){
      const {p}=clickPointFor(world,scene,V1,name,{popup:false});   // the results map has no magnifier
      fireEvent.pointerMove(map,{clientX:p[0],clientY:p[1]});
      const row=screen.getByText(name).closest("li")!;
      await waitFor(()=>expect(row.className,name).toContain("hot"));
    }
    fireEvent.pointerLeave(map);
    expect(document.querySelector(".reslist li.hot")).toBeNull();
  });
});

describe("quiz availability",()=>{
  it("every continent has an enabled Quiz tab",()=>{
    render(<App/>);
    for(const key of ["1","2","3","4","5","6"]){
      fireEvent.keyDown(window,{key});
      expect((screen.getByRole("button",{name:"Quiz"}) as HTMLButtonElement).disabled,`key ${key}`).toBe(false);
      act(pressEscOnDialog);
    }
  });
  it("hard mode and spell check toggles live in the quiz setup",()=>{
    render(<App/>);
    openNorthAmericaQuiz("Find the country");
    expect(screen.queryByRole("switch",{name:"Hard mode"})).toBeNull();
    moreOptions();
    expect(screen.getByRole("switch",{name:"Hard mode"})).toBeTruthy();
    click("Name the capital");
    expect(screen.getByRole("switch",{name:"Spell check"})).toBeTruthy();
  });
  it("Africa can start a capital quiz and give up to results",async()=>{
    render(<App/>);
    fireEvent.keyDown(window,{key:"1"});
    click("Quiz");
    click("Name the capital");
    click(/Start quiz/);
    expect(document.querySelector(".q h3")).toBeTruthy();
    endQuiz();
    expect(await screen.findByText("Ended early")).toBeTruthy();
    expect(screen.getByText(/of 54 correct/)).toBeTruthy();
  });
});

/* ---------- find the country: click on the map ---------- */
async function sceneNow(){
  const world=await loadWorld50();
  return{world,scene:buildScene(world,"North America",1440,860,{top:84})};
}
async function pixelFor(name:string){
  const {world,scene}=await sceneNow();
  return clickPointFor(world,scene,V1,name,{popup:false}).p;   // these taps never hover, so no magnifier is open
}
const clickAt=(canvas:Element,p:[number,number])=>{
  act(()=>{
    fireEvent.pointerDown(canvas,{clientX:p[0],clientY:p[1],pointerId:1});
    fireEvent.pointerUp(canvas,{clientX:p[0],clientY:p[1],pointerId:1});
  });
};
/** the country being asked for: the quiz shows its capital */
const target=()=>{
  const cap=document.querySelector(".qh-target")!.textContent!;
  return CONT["North America"].find(d=>d.c===cap)!.k;
};

describe("find the country quiz",()=>{
  async function start(hard=false){
    render(<App/>);
    openNorthAmericaQuiz("Find the country");
    if(hard)moreOptions();
    if(hard)fireEvent.click(screen.getByRole("switch",{name:"Hard mode"}));
    click(/Start quiz/);
    await waitFor(()=>expect(document.querySelector(".qloading")).toBeNull());
    // let the draw loop run once so small-island targets exist
    await act(async()=>{await new Promise(r=>setTimeout(r,60))});
    return document.querySelector(".qcanvas")!;
  }

  it("clicking the right country advances; a wrong first click makes it red even if found later",async()=>{
    const canvas=await start();
    expect(screen.getByText("1 / 23")).toBeTruthy();

    const first=target();
    clickAt(canvas,await pixelFor(first));
    expect(screen.getByText("2 / 23")).toBeTruthy();
    expect(screen.getByText("1 correct")).toBeTruthy();

    const second=target();
    const decoy=["Canada","Mexico","Cuba","Panama"].find(n=>n!==second&&n!==first)!;
    clickAt(canvas,await pixelFor(decoy));
    expect(screen.getByRole("status").textContent).toContain(`That's ${decoy}`);
    expect(target()).toBe(second);                       // normal mode: keep trying
    clickAt(canvas,await pixelFor(second));
    expect(screen.getByText("3 / 23")).toBeTruthy();
    expect(screen.getByText("1 correct")).toBeTruthy();    // found, but not on the first try

    endQuiz();
    expect(await screen.findByText("Ended early")).toBeTruthy();
    expect(screen.getByText("4%")).toBeTruthy();
    expect(screen.getByText(/1 wrong tap/)).toBeTruthy();
  });

  it("hard mode: one wrong tap marks the country missed and moves on",async()=>{
    const canvas=await start(true);
    const first=target();
    const decoy=["Canada","Mexico","Cuba"].find(n=>n!==first)!;
    clickAt(canvas,await pixelFor(decoy));
    expect(target()).not.toBe(first);
    expect(screen.getByText("0 correct")).toBeTruthy();
    expect(screen.getByText("Hard")).toBeTruthy();
    endQuiz();
    await screen.findByText("Ended early");
    expect(screen.getByText(/Hard mode/)).toBeTruthy();
  });

  it("skip counts as missed; clicking the ocean or another continent is ignored",async()=>{
    const canvas=await start();
    const first=target();
    const {world,scene}=await sceneNow();
    const ocean=([[6,430],[1434,430],[720,852],[6,200]] as [number,number][])
      .find(p=>!insetAt(scene,p[0],p[1])&&hitTest(world,scene,V1,p[0],p[1])===null)!;
    clickAt(canvas,ocean);                                  // open ocean, no penalty
    expect(target()).toBe(first);
    expect(screen.queryByRole("status")).toBeNull();
    click(/Skip/);
    expect(target()).not.toBe(first);
    endQuiz();
    await screen.findByText("Ended early");
    expect(screen.getAllByText("Skipped").length).toBe(1);
  });

  it("hovering the Lesser Antilles opens the magnifier, and a tiny island (Barbados) can be clicked in it",async()=>{
    const canvas=await start();
    for(let guard=0;guard<30&&target()!=="Barbados";guard++)click(/Skip/);
    expect(target()).toBe("Barbados");
    const {world,scene}=await sceneNow();
    const over=panelProjection(scene.panels[0],V1)([-61,14]) as [number,number];
    setMagnifier(scene,pickMagnifier(scene,V1,{touch:false,pt:over,current:null}));
    const popup=scene.panels[1];
    expect(popup.id).toBe("antilles");
    const q=panelProjection(popup,V1)([-59.55,13.18]) as [number,number];
    const p:[number,number]=[q[0]+popup.shift![0]+3,q[1]+popup.shift![1]+2];
    expect(hitTest(world,scene,V1,p[0],p[1])).toBe("Barbados");
    setMagnifier(scene,null);
    expect(hitTest(world,scene,V1,p[0],p[1])).not.toBe("Barbados");   // so the click below only counts if the popup opened
    const hover=([x,y]:[number,number])=>act(()=>{
      const e=new PointerEvent("pointermove",{clientX:x,clientY:y,pointerId:1,bubbles:true});
      Object.defineProperty(e,"pointerType",{value:"mouse"});
      canvas.dispatchEvent(e);
    });
    hover(over);hover(p);
    clickAt(canvas,p);
    // if Barbados was the last prompt the quiz has already finished on its own
    if(document.querySelector(".qh-close"))endQuiz();
    await screen.findByText(/Ended early|Quiz complete/);
    fireEvent.click(screen.getByRole("button",{name:/^Got it \(/}));   // the right answers sit on their own tab
    const row=screen.getAllByText("Barbados")[0].closest("li")!;
    expect(row.className).toBe("ok");
  });
});

describe("find the country top bar and zoom controls",()=>{
  async function startFind(){
    render(<App/>);
    openNorthAmericaQuiz("Find the country");
    click(/Start quiz/);
    await waitFor(()=>expect(document.querySelector(".qloading")).toBeNull());
  }

  it("the bar has Skip and one way out",async()=>{
    await startFind();
    const actions=document.querySelector(".qh-actions")!;
    const labels=[...actions.querySelectorAll("button")].map(b=>b.textContent!.replace(/S$/,"").trim());
    expect(labels).toEqual(["Skip"]);
    const exit=screen.getByRole("button",{name:"Leave quiz"});
    expect(actions.contains(exit)).toBe(false);
    expect(exit.classList.contains("qh-close")).toBe(true);
  });

  it("the floating Reset view button only exists while the map is zoomed",async()=>{
    await startFind();
    expect(screen.queryByRole("button",{name:"Reset view"})).toBeNull();
    fireEvent.click(screen.getByRole("button",{name:"Zoom in"}));
    const reset=await screen.findByRole("button",{name:"Reset view"});
    expect(reset.classList.contains("reset-view")).toBe(true);
    fireEvent.click(reset);
    await waitFor(()=>expect(screen.queryByRole("button",{name:"Reset view"})).toBeNull());
  });
});

describe("mobile map-first setup",()=>{
  const desktopMatchMedia=window.matchMedia;
  beforeEach(()=>{
    Object.defineProperty(window,"innerWidth",{value:390,configurable:true});
    Object.defineProperty(window,"innerHeight",{value:844,configurable:true});
    window.matchMedia=((q:string)=>({
      matches:/max-width:\s*900px/.test(q),
      media:q,
      addEventListener(){},
      removeEventListener(){},
      addListener(){},
      removeListener(){},
      onchange:null,
      dispatchEvent:()=>false,
    })) as any;
  });
  afterEach(()=>{
    Object.defineProperty(window,"innerWidth",{value:1440,configurable:true});
    Object.defineProperty(window,"innerHeight",{value:860,configurable:true});
    window.matchMedia=desktopMatchMedia;
  });

  it("Learn and Quiz each start in one tap, and the last one used is remembered",()=>{
    render(<App/>);
    fireEvent.keyDown(window,{key:"1"});
    click(/^Quiz, /);
    expect(document.querySelector(".qhud")).toBeTruthy();
    expect(JSON.parse(localStorage.getItem("capitals.prefs.v1")!).tab).toBe("quiz");
    click("Leave quiz");click("Leave without saving");
    expect(screen.getByRole("button",{name:/^Learn, /}).className).toContain("ghost");
    click(/^Learn, /);
    expect(screen.getByText("1 / 10")).toBeTruthy();
    expect(JSON.parse(localStorage.getItem("capitals.prefs.v1")!).tab).toBe("learn");
  });

  it("the buttons say what they start, and follow the settings",()=>{
    render(<App/>);
    fireEvent.keyDown(window,{key:"1"});
    click("Settings");
    click("Multiple choice");
    click("Quiz");
    click("Name the capital");
    expect(screen.getByRole("button",{name:"Learn, Multiple choice, 10 cards"})).toBeTruthy();
    expect(screen.getByRole("button",{name:/^Quiz, Name capitals, /})).toBeTruthy();
    click("Flags");
    expect(screen.getByRole("button",{name:/^Quiz, Name flags, /})).toBeTruthy();
  });

  it("the US map offers the same two buttons, counted in states",()=>{
    history.replaceState(null,"","/us");
    render(<App/>);
    expect(screen.getByRole("button",{name:"Learn, Flashcards, 10 cards"})).toBeTruthy();
    expect(screen.getByRole("button",{name:"Quiz, Find on map, 50 states"})).toBeTruthy();
  });

  it("opens as a full map with Learn, Quiz and gear; settings live in a drawer",()=>{
    render(<App/>);
    fireEvent.keyDown(window,{key:"1"});
    expect(document.querySelector(".mbody.setup-map")).toBeTruthy();
    expect(screen.queryByText(/Tap the map to hide/)).toBeNull();
    expect(screen.getByRole("button",{name:"Learn, Flashcards, 10 cards"})).toBeTruthy();
    expect(screen.getByRole("button",{name:/^Quiz, Find on map, \d+ countries$/})).toBeTruthy();
    expect(screen.getByRole("button",{name:"Settings"})).toBeTruthy();
    // modals are solid on phones (the stylesheet drops the blurred backdrop at this width)
    expect(document.querySelector("dialog.modal[open]")).toBeTruthy();
    // Learn/Quiz controls are not sitting in the modal body
    expect(document.querySelector(".modal .left")).toBeNull();
    click("Settings");
    expect(screen.getByRole("heading",{name:"Settings"})).toBeTruthy();
    expect(screen.getByRole("button",{name:"Learn"})).toBeTruthy();
    expect(screen.getByRole("button",{name:"Quiz"})).toBeTruthy();
  });
});
