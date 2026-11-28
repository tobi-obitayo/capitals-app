// @vitest-environment jsdom
import {readdirSync} from "node:fs";
import path from "node:path";
import {describe,expect,it} from "vitest";
import {ALL,dataByName} from "../src/data";
import codes from "../src/flagcodes.json";
import {LOOKALIKES,flagCode,flagDistractors,flagUrl,hasFlag,withFlags} from "../src/flags";

/** the two limited-recognition states that have no flag of their own in the flag set */
const NO_FLAG=["Somaliland","Northern Cyprus"];

describe("flag data",()=>{
  it("every state has a flag except the two without one",()=>{
    const missing=ALL.filter(d=>!hasFlag(d.k)).map(d=>d.k).sort();
    expect(missing).toEqual([...NO_FLAG].sort());
    expect(withFlags(ALL).length).toBe(ALL.length-NO_FLAG.length);
  });

  it("only names that are real countries are listed",()=>{
    for(const k of Object.keys(codes))expect(dataByName[k],k).toBeDefined();
  });

  it("gives every country its own code, and every code has an svg file",()=>{
    const list=Object.values(codes);
    expect(new Set(list).size).toBe(list.length);
    const dir=path.resolve(process.cwd(),"src/assets/flags");
    const files=new Set(readdirSync(dir).filter(f=>f.endsWith(".svg")).map(f=>f.slice(0,-4)));
    expect(files).toEqual(new Set(list));
    for(const k of Object.keys(codes)){
      expect(flagCode(k),k).toBeTruthy();
      expect(flagUrl(k),k).toMatch(/\.svg(\?no-inline)?$/);
    }
  });

  it("serves flags as separate files (not inlined into the JS)",()=>{
    for(const k of ["France","Japan","Chad","Nauru"])expect(flagUrl(k)!.startsWith("data:"),k).toBe(false);
  });
});

describe("look-alike distractors",()=>{
  const pool=withFlags(ALL);
  it("only name real, flagged countries",()=>{
    for(const g of LOOKALIKES)for(const k of g)expect(hasFlag(k),k).toBe(true);
  });

  it("give 3 distinct wrong answers, never the right one",()=>{
    for(const c of pool){
      const d=flagDistractors(c,pool,3);
      expect(d.length,c.k).toBe(3);
      expect(new Set(d.map(x=>x.k)).size,c.k).toBe(3);
      expect(d.some(x=>x.k===c.k),c.k).toBe(false);
    }
  });

  it("put a look-alike among the wrong answers when there is one",()=>{
    const groupMates=(k:string)=>new Set(LOOKALIKES.filter(g=>g.includes(k)).flat());
    for(let n=0;n<20;n++){
      for(const name of ["Chad","Indonesia","Ireland","Norway","Venezuela"]){
        const mates=groupMates(name);
        expect(flagDistractors(dataByName[name],pool,3).some(x=>mates.has(x.k)),name).toBe(true);
      }
    }
  });

  it("falls back to other countries when the pool is small",()=>{
    const small=pool.filter(d=>d.cn==="Oceania").slice(0,3);
    expect(flagDistractors(small[0],small,3).length).toBe(2);
  });
});
