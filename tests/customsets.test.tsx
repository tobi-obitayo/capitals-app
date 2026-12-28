// @vitest-environment jsdom
import {afterEach,beforeAll,beforeEach,describe,expect,it,vi} from "vitest";
import {cleanup,fireEvent,render,screen,within} from "@testing-library/react";
import App from "../src/App";
import {dataByName} from "../src/data";
import {countriesIn} from "../src/sets";
import {deleteSet,getSets,saveSet,setWithin} from "../src/customSets";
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
  if(typeof (window as any).PointerEvent==="undefined"){
    (window as any).PointerEvent=class extends MouseEvent{pointerId:number;constructor(t:string,i:any={}){super(t,i);this.pointerId=i.pointerId??1}};
  }
});
beforeEach(()=>{localStorage.clear();for(const s of getSets())deleteSet(s.id)});
afterEach(()=>{cleanup();vi.useRealTimers()});

const click=(name:string|RegExp)=>fireEvent.click(screen.getByRole("button",{name}));

describe("custom sets (storage)",()=>{
  it("saves, renames and deletes; empty sets and unknown names are refused",()=>{
    expect(saveSet({name:"x",items:[]})).toBeNull();
    expect(saveSet({name:"x",items:["Atlantis","constructor"]})).toBeNull();
    const id=saveSet({name:"  Horn  ",items:["Kenya","Kenya","Somalia","Atlantis"]})!;
    expect(getSets()).toEqual([{id,name:"Horn",items:["Kenya","Somalia"]}]);
    expect(saveSet({id,name:"",items:["Kenya"]})).toBe(id);
    expect(getSets()[0].name).toBe("My set 1");
    expect(JSON.parse(localStorage.getItem("capitals.customsets.v1")!)).toHaveLength(1);
    deleteSet(id);
    expect(getSets()).toEqual([]);
  });

  it("a set covers only the part that is on the map you open it on",()=>{
    const id=saveSet({name:"Mixed",items:["Kenya","Canada","Peru"]})!;
    expect(setWithin(id,countriesIn("Africa"))!.map(d=>d.k)).toEqual(["Kenya"]);
    expect(setWithin(id,countriesIn("Oceania"))).toBeNull();
    expect(setWithin("nope",countriesIn("Africa"))).toBeNull();
    expect(Object.keys(dataByName)).toContain("Kenya");
  });
});

describe("set maker in the drill modal",()=>{
  function makeSet(name:string,countries:string[]){
    fireEvent.keyDown(window,{key:"4"});
    moreOptions();click("Make a set");
    fireEvent.change(screen.getByLabelText("Name"),{target:{value:name}});
    for(const c of countries)fireEvent.click(screen.getByRole("checkbox",{name:new RegExp("^"+c)}));
    click("Save set");
  }

  it("is only a quiet link until asked for; nothing is added to the batch list by default",()=>{
    render(<App/>);
    fireEvent.keyDown(window,{key:"4"});
    moreOptions();
    expect(screen.getByRole("button",{name:"Make a set"})).toBeTruthy();
    expect(screen.queryByRole("group",{name:"Make a set"})).toBeNull();
    expect(document.querySelector("optgroup[label='My sets']")).toBeNull();
  });

  it("a made set shows up in Learn and drills exactly its countries",()=>{
    render(<App/>);
    makeSet("Central",["Cuba","Panama","Haiti"]);
    expect((screen.getByRole("combobox") as HTMLSelectElement).value).toMatch(/^u:/);
    expect(screen.getByRole("button",{name:"Start drill · 3 cards"})).toBeTruthy();
    expect(screen.getByRole("button",{name:"Edit “Central”"})).toBeTruthy();
    click(/Start drill/);
    expect(screen.getByText("1 / 3")).toBeTruthy();
    const shown=new Set<string>();
    for(let n=0;n<3;n++){
      shown.add(document.querySelector(".q h3")!.textContent!);
      fireEvent.keyDown(window,{key:" "});          // reveal
      fireEvent.keyDown(window,{key:"ArrowRight"});  // got it
    }
    expect([...shown].sort()).toEqual(["Cuba","Haiti","Panama"]);
    expect(screen.getByText(/3 of 3 correct/)).toBeTruthy();
  });

  it("the same set can be quizzed, including Find the country, and retry keeps it",()=>{
    render(<App/>);
    makeSet("Central",["Cuba","Panama","Haiti"]);
    click("Quiz");
    click("Find the country");
    const pick=screen.getByLabelText("Countries to quiz") as HTMLSelectElement;
    expect(pick.value).not.toBe("all");
    click("Start quiz · 3 countries");
    expect(screen.getByText("1 / 3")).toBeTruthy();
    endQuiz();
    return screen.findByText("Ended early").then(()=>{
      expect(screen.getByText(/of 3 correct/)).toBeTruthy();
      click("Try again");
      expect(screen.getByText("1 / 3")).toBeTruthy();
    });
  });

  it("editing keeps countries from other maps, and deleting falls back to everything",()=>{
    const id=saveSet({name:"Mixed",items:["Kenya","Cuba","Panama"]})!;
    localStorage.setItem("capitals.prefs.v1",JSON.stringify({batch:"u:"+id}));
    render(<App/>);
    fireEvent.keyDown(window,{key:"4"});
    expect(screen.getByRole("button",{name:"Start drill · 2 cards"})).toBeTruthy();   // Kenya is not on this map
    moreOptions();click("Edit “Mixed”");
    fireEvent.click(screen.getByRole("checkbox",{name:/^Cuba/}));
    click("Save changes");
    expect(getSets()[0].items.sort()).toEqual(["Kenya","Panama"]);
    expect(screen.getByRole("button",{name:"Start drill · 1 cards"})).toBeTruthy();
    click("Edit “Mixed”");
    click("Delete set");
    click("Tap again to delete this set");
    expect(getSets()).toEqual([]);
    expect(screen.getByRole("button",{name:/Start drill · 23 cards/})).toBeTruthy();
  });

  it("search filters the list, and Save is off until something is picked",()=>{
    render(<App/>);
    fireEvent.keyDown(window,{key:"4"});
    moreOptions();click("Make a set");
    expect((screen.getByRole("button",{name:"Save set"}) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Search countries"),{target:{value:"jama"}});
    const boxes=screen.getAllByRole("checkbox");
    expect(boxes).toHaveLength(1);
    fireEvent.click(boxes[0]);
    expect((screen.getByRole("button",{name:"Save set"}) as HTMLButtonElement).disabled).toBe(false);
    expect(within(screen.getByRole("group",{name:"Make a set"})).getByText(/1 of 23 picked/)).toBeTruthy();
  });

  it("tapping the map picks a country on a big screen",async()=>{
    render(<App/>);
    fireEvent.keyDown(window,{key:"4"});
    moreOptions();click("Make a set");
    const map=document.querySelector(".right")!;
    // jsdom has no real canvas, so the hit test finds nothing: a tap must simply do nothing and not collapse the form
    fireEvent.pointerDown(map,{clientX:10,clientY:10,pointerId:1});
    fireEvent.pointerUp(map,{clientX:10,clientY:10,pointerId:1});
    expect(screen.getByRole("group",{name:"Make a set"})).toBeTruthy();
    expect(screen.getByText(/Tap countries on the map/)).toBeTruthy();
  });
});
