// @vitest-environment jsdom
import {afterEach,beforeAll,beforeEach,describe,expect,it,vi} from "vitest";
import {cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {geoPath} from "d3";
import App from "../src/App";
import {DailyResults} from "../src/components/DailyResults";
import {clearDaily,dayNumber,nearestPoint,saveDaily,type DailyRecord,type DailyRound} from "../src/daily";
import {loadWorld50,type World} from "../src/geo";
import {buildScene,panelProjection} from "../src/map/find";
import {frameGuess,guessLine} from "../src/map/reveal";

let world:World;
beforeAll(async()=>{
  const noop:any=new Proxy(function(){},{get:(_t,k)=>k==="canvas"?{}:noop,apply:()=>noop,set:()=>true});
  HTMLCanvasElement.prototype.getContext=(()=>noop) as any;
  Element.prototype.getBoundingClientRect=function(){
    return{x:0,y:0,left:0,top:0,right:390,bottom:760,width:390,height:760,toJSON(){}} as DOMRect;
  };
  (globalThis as any).ResizeObserver=class{observe(){}unobserve(){}disconnect(){}};
  window.matchMedia=((q:string)=>({matches:false,media:q,addEventListener(){},removeEventListener(){}})) as any;
  world=await loadWorld50();
});
beforeEach(()=>{localStorage.clear();clearDaily()});
afterEach(cleanup);

const round=(k:string,tapped:[number,number]|null,km:number,pts:number):DailyRound=>({k,tapped,km,pts});
const rec:DailyRecord={sec:60,at:1,total:1667,rounds:[
  round("Ireland",[-8,53.2],0,1000),round("Slovenia",[19.5,48.7],302,667),round("Fiji",null,0,0)]};
const click=(name:string|RegExp)=>fireEvent.click(screen.getByRole("button",{name}));

describe("looking back at a daily",()=>{
  it("a round opens its guess; previous, next and the arrow keys move between rounds",async()=>{
    render(<DailyResults day={1} rec={rec} onClose={()=>{}}/>);
    click("See your guess for Ljubljana on the map");
    expect(screen.getByText("Round 2 of 3")).toBeTruthy();
    await waitFor(()=>expect(screen.getByText("302 km off · you tapped Slovakia")).toBeTruthy());
    click("Previous round");
    expect(screen.getByText("Dublin")).toBeTruthy();
    expect(screen.getByText("Right on it")).toBeTruthy();
    expect((screen.getByRole("button",{name:"Previous round"}) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(window,{key:"ArrowRight"});fireEvent.keyDown(window,{key:"ArrowRight"});fireEvent.keyDown(window,{key:"ArrowRight"});
    expect(screen.getByText("Round 3 of 3")).toBeTruthy();
  });
  it("a passed round shows only the answer",()=>{
    render(<DailyResults day={1} rec={rec} onClose={()=>{}}/>);
    click("See your guess for Suva on the map");
    expect(screen.getByText("You passed")).toBeTruthy();
    expect(screen.queryByText("Your guess")).toBeNull();
    expect(screen.getByText("Answer")).toBeTruthy();
  });
  it("going back returns to the list, not out of the results",()=>{
    const close=vi.fn();
    render(<DailyResults day={1} rec={rec} onClose={close}/>);
    click(/for Dublin/);click("Back to results");
    expect(screen.getByRole("button",{name:/Share result/})).toBeTruthy();
    click(/for Dublin/);click("Close");
    expect(screen.getByRole("button",{name:/Share result/})).toBeTruthy();
    expect(close).not.toHaveBeenCalled();
  });
  it("works for an earlier day opened from History",()=>{
    const day=dayNumber()-1;
    if(day<1)return;
    saveDaily(day,rec);
    render(<App/>);
    click("About and progress");click("History");
    fireEvent.click(screen.getByRole("button",{name:/1,667 points/}));
    click(/for Dublin/);
    expect(screen.getByText("Round 1 of 3")).toBeTruthy();
  });
});

describe("framing a guess",()=>{
  const area={W:390,H:760,top:0,bottom:220};
  const at=(k:string,tap:[number,number]|null)=>{
    const scene=buildScene(world,"World",area.W,area.H,{cover:true}),shape=world.shapes.find(s=>s.n===k)!;
    const g={tap,at:tap&&nearestPoint(tap,shape).at};
    return{scene,shape,g,view:frameGuess(scene,shape,g,area)!};
  };
  it("the guess and the whole answer are on screen, clear of the card",()=>{
    const {scene,shape,view}=at("Slovenia",[19.5,48.7]);
    const P=panelProjection(scene.panels[0],view),[[x0,y0],[x1,y1]]=geoPath(P).bounds(shape.feat as any),p=P([19.5,48.7])!;
    for(const [x,y] of [[x0,y0],[x1,y1],p]){
      expect(x).toBeGreaterThan(0);expect(x).toBeLessThan(area.W);
      expect(y).toBeGreaterThan(0);expect(y).toBeLessThan(area.H-area.bottom);
    }
  });
  it("a country on both edges of the map is still zoomed in on",()=>{
    expect(at("Fiji",[175,-20]).view.k).toBeGreaterThan(3);
    expect(at("Fiji",null).view.k).toBeGreaterThan(3);
  });
  it("a guess on the far side of the world still shows both ends",()=>{
    for(const [k,tap] of [["New Zealand",[3,28]],["Japan",[-150,64]],["Chile",[105,60]]] as [string,[number,number]][]){
      const {scene,shape,view}=at(k,tap),P=panelProjection(scene.panels[0],view),p=P(tap)!;
      const lands=(shape.feat.geometry as any).coordinates.map((c:any)=>geoPath(P).centroid({type:"Polygon",coordinates:c.length&&typeof c[0][0][0]==="number"?c:[c]} as any));
      expect(p[0],k).toBeGreaterThan(0);expect(p[0],k).toBeLessThan(area.W);
      expect(lands.some(([x,y]:number[])=>x>0&&x<area.W&&y>0&&y<area.H-area.bottom),k).toBe(true);
    }
  });
  it("the line takes the short way round the world",()=>{
    const {scene}=at("Fiji",null),P=panelProjection(scene.panels[0],{k:1,tx:0,ty:0});
    const len=(ls:[number,number][][])=>Math.max(...ls.map(([a,b])=>Math.hypot(b[0]-a[0],b[1]-a[1])));
    expect(guessLine(P,[10,50],[20,45]).length).toBe(1);
    const lon=-P.rotate()[0],east:[number,number]=[lon+175,-15],west:[number,number]=[lon-175,-15];
    const lines=guessLine(P,east,west);
    expect(lines.length).toBe(2);
    expect(len(lines)).toBeLessThan(100);
  });
});
