import {beforeAll,describe,expect,it} from "vitest";
import {ALL,US,dataByName} from "../src/data";
import {loadUsStates,type World} from "../src/geo";
import {toRun,compare,quizKey} from "../src/history";
import {buildScene,hitTest} from "../src/map/find";
import {clusterOnScreen,zoomView} from "../src/map/scene";
import {lvl,overall,record,resetProgress,stats} from "../src/progress";
import {DEFAULT_CFG,type QuizResult} from "../src/quiz";
import {countriesIn,itemByName} from "../src/sets";
import {STATES,stateByName} from "../src/states";
import {worldUnlocked} from "../src/unlock";
import {checkAnswer} from "../src/util";
import {clickPointFor} from "./helpers";

const V1={k:1,tx:0,ty:0};
let world:World;
beforeAll(async()=>{world=await loadUsStates()});

describe("the 50 states",()=>{
  it("are 50 different states with 50 different capitals, all on the map",()=>{
    expect(STATES.length).toBe(50);
    expect(new Set(STATES.map(s=>s.k)).size).toBe(50);
    expect(new Set(STATES.map(s=>s.c)).size).toBe(50);
    const drawn=world.shapes.map(s=>s.n).filter(Boolean).sort();
    expect(drawn).toEqual(STATES.map(s=>s.k).sort());
    expect(world.shapes.filter(s=>!s.n).length).toBe(1);     // DC, grey
  });
  it("accepts both spellings of Saint Paul",()=>{
    const mn=stateByName.Minnesota;
    for(const t of ["Saint Paul","St. Paul","st paul"])expect(checkAnswer([mn.c,...mn.ac],t,false).ok,t).toBe(true);
  });
  it("every state can be tapped, on a phone and on a desktop",()=>{
    for(const [w,h] of [[390,844],[844,390],[1440,860]]){
      const scene=buildScene(world,US,w,h,{top:84,cover:true});
      for(const s of STATES){
        const {p}=clickPointFor(world,scene,V1,s.k);
        expect(hitTest(world,scene,V1,p[0],p[1]),`${s.k} at ${w}x${h}`).toBe(s.k);
      }
    }
  });
  it("the whole map fits the pane, Alaska and Hawaii included",()=>{
    const scene=buildScene(world,US,390,844,{top:84});
    const P=scene.panels[0].P;
    for(const ll of [[-149.9,61.2],[-157.86,21.3],[-68,47],[-80.2,25.8],[-124.6,48.3]] as [number,number][]){
      const q=P(ll)!;
      expect(q[0]>0&&q[0]<390&&q[1]>84&&q[1]<844,String(ll)).toBe(true);
    }
  });
  it("on a phone the Northeast popup is worth showing at the zoom where it appears",()=>{
    const scene=buildScene(world,US,390,844,{top:84});
    const v=zoomView(V1,330,420,2.5);
    expect(clusterOnScreen(scene,v,scene.clusters[0])!.mag).toBeGreaterThan(1.8);
  });
});

describe("kept apart from the world",()=>{
  it("Georgia the state and Georgia the country are different",()=>{
    resetProgress();
    expect(itemByName(US,"Georgia")!.c).toBe("Atlanta");
    expect(itemByName("Asia","Georgia")!.c).toBe("Tbilisi");
    expect(dataByName.Georgia.c).toBe("Tbilisi");
    record("Georgia",true,"states");
    expect([lvl("Georgia","states"),lvl("Georgia")]).toEqual([1,0]);
    record("Georgia",true);record("Georgia",true);
    expect([lvl("Georgia","states"),lvl("Georgia")]).toEqual([1,2]);
    resetProgress();
    expect([lvl("Georgia","states"),lvl("Georgia")]).toEqual([0,0]);
  });
  it("mastering every state changes no world number and does not unlock World",()=>{
    resetProgress();
    const before=overall();
    for(const s of STATES){record(s.k,true,"states");record(s.k,true,"states")}
    expect(stats(US,"states").mastered).toBe(50);
    expect(overall()).toEqual(before);
    expect(worldUnlocked()).toBe(false);
    expect(ALL.some(c=>c.k==="Texas")).toBe(false);
    resetProgress();
  });
  it("the country set never changes the states",()=>{
    for(const set of ["un","obs","all"] as const)expect(countriesIn(US,{set,cross:true}).length).toBe(50);
  });
  it("best scores compare the same prompt only",()=>{
    const r=(prompt?:"capital"|"state"):QuizResult=>({cn:US,cfg:{...DEFAULT_CFG,prompt},items:[{k:"Texas",status:"ok",attempts:0}],reason:"done",elapsed:5});
    const byCap=toRun(r()),byState=toRun(r("state"));
    expect([byCap.prompt,byState.prompt]).toEqual(["capital","state"]);
    expect(compare(byCap,[byState]).prev).toBeNull();
    expect(compare(byCap,[toRun(r("capital"))]).prev).not.toBeNull();
    // world runs too; the ones saved before the choice existed showed the name
    const africa=(p:"capital"|"state")=>toRun({...r(p),cn:"Africa"});
    const {prompt:_,...old}=africa("state");
    expect(compare(africa("state"),[old]).prev).not.toBeNull();
    expect(compare(africa("capital"),[old]).prev).toBeNull();
    expect(quizKey(africa("state"))).toBe(quizKey(old));
    expect(quizKey(africa("capital"))).not.toBe(quizKey(old));
  });
});
