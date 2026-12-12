// @vitest-environment jsdom
import {beforeEach,describe,expect,it} from "vitest";
import {clearHistory,getHistory,MAX_RUNS,recordRun} from "../src/history";
import {DEFAULT_CFG,type QuizResult} from "../src/quiz";

beforeEach(()=>{localStorage.clear();clearHistory()});

const quiz=(ok:number,total:number,elapsed:number,over:Partial<QuizResult>={}):QuizResult=>({
  cn:"Europe",cfg:{...DEFAULT_CFG,kind:"capital"},reason:"done",elapsed,
  items:Array.from({length:total},(_,i)=>({k:`C${i}`,status:i<ok?"ok":"bad",attempts:0})),
  ...over,
});

describe("quiz history",()=>{
  it("saves each finished quiz, newest first, with the missed countries",()=>{
    recordRun(quiz(3,5,60),1);
    recordRun(quiz(5,5,50),2);
    const h=getHistory();
    expect(h.map(r=>r.at)).toEqual([2,1]);
    expect(h[1]).toMatchObject({cn:"Europe",kind:"capital",n:5,ok:3,sec:60,missed:["C3","C4"]});
    expect(JSON.parse(localStorage.getItem("capitals.history.v1")!)).toHaveLength(2);
  });

  it("the first run has nothing to compare with",()=>{
    expect(recordRun(quiz(3,5,1000))).toEqual({prev:null,best:null,newBest:false});
  });

  it("a new best is more right, or as many right and faster",()=>{
    recordRun(quiz(3,5,60));
    expect(recordRun(quiz(4,5,90)).newBest).toBe(true);
    expect(recordRun(quiz(4,5,95)).newBest).toBe(false);
    const c=recordRun(quiz(4,5,80));
    expect(c.newBest).toBe(true);
    expect(c.prev?.sec).toBe(95);
    expect(c.best?.sec).toBe(90);
  });

  it("only compares the same quiz (place, kind, size, hard mode)",()=>{
    recordRun(quiz(5,5,1000));
    expect(recordRun(quiz(1,5,1000,{cn:"Asia"})).best).toBeNull();
    expect(recordRun(quiz(1,3,1000)).best).toBeNull();                         // review of 3 missed is not the full quiz
    expect(recordRun(quiz(1,5,1000,{cfg:{...DEFAULT_CFG,kind:"find",hard:true}})).best).toBeNull();
    expect(recordRun(quiz(1,5,1000,{cfg:{...DEFAULT_CFG,kind:"find",hard:false}})).best).toBeNull();
  });

  it("keeps only the latest runs",()=>{
    for(let i=0;i<MAX_RUNS+5;i++)recordRun(quiz(1,1,1),i);
    expect(getHistory()).toHaveLength(MAX_RUNS);
    expect(getHistory()[0].at).toBe(MAX_RUNS+4);
  });
});
