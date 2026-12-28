// @vitest-environment jsdom
import {beforeEach,describe,expect,it} from "vitest";
import {currentCode,decodeBackup,encodeBackup,encodeFlagBackup,restoreCode} from "../src/backup";
import {lvl,overall,record,resetProgress,stats} from "../src/progress";
import {loadPrefs,savePrefs} from "../src/prefs";
import {lockWorld} from "../src/unlock";
import {quizKindFor} from "../src/quiz";

beforeEach(()=>{localStorage.clear();resetProgress();lockWorld()});
const levels=(m:Record<string,number>)=>(k:string)=>m[k]??0;

describe("flag progress is separate from capitals",()=>{
  it("a flag answer does not touch the capital level, and the other way round",()=>{
    record("France",true,"flags");record("France",true,"flags");
    expect(lvl("France","flags")).toBe(2);
    expect(lvl("France")).toBe(0);
    record("Japan",true);
    expect(lvl("Japan")).toBe(1);
    expect(lvl("Japan","flags")).toBe(0);
  });

  it("is saved under its own key and survives a reload of the saved data",()=>{
    record("Peru",true,"flags");
    expect(JSON.parse(localStorage.getItem("capitals.flagprogress.v1")!)).toEqual({Peru:1});
    expect(JSON.parse(localStorage.getItem("capitals.progress.v1")||"{}")).toEqual({});
  });

  it("counts only the countries that have a flag, per topic",()=>{
    const caps=stats("World");
    const flags=stats("World","flags");
    expect(caps.total).toBe(195);
    expect(flags.total).toBe(195);                       // both skipped states are outside the default 195
    record("Chad",true,"flags");record("Chad",true,"flags");
    expect(stats("Africa","flags").mastered).toBe(1);
    expect(stats("Africa").mastered).toBe(0);
    expect(overall("flags").mastered).toBe(1);
    expect(overall().mastered).toBe(0);
  });

  it("Reset all progress clears both",()=>{
    record("Chad",true);record("Chad",true,"flags");
    resetProgress();
    expect(lvl("Chad")).toBe(0);
    expect(lvl("Chad","flags")).toBe(0);
  });
});

describe("copy code with flags",()=>{
  it("stays a single CAP1 code until a flag is started",()=>{
    record("France",true);
    expect(currentCode()).not.toContain(".");
    expect(currentCode().startsWith("CAP1-")).toBe(true);
  });

  it("adds the flag part after a dot and restores both on a clean browser",()=>{
    record("Peru",true);record("Peru",true);
    record("Chad",true,"flags");record("Japan",true,"flags");record("Japan",true,"flags");
    const code=currentCode();
    expect(code.split(".")).toHaveLength(2);
    expect(code.split(".")[1].startsWith("FLG1-")).toBe(true);
    resetProgress();
    expect(restoreCode(code)).toMatchObject({ok:true,updated:3});
    expect(lvl("Peru")).toBe(2);
    expect(lvl("Chad","flags")).toBe(1);
    expect(lvl("Japan","flags")).toBe(2);
    expect(lvl("Chad")).toBe(0);
  });

  it("restores a flags-only code and tolerates pasted line breaks",()=>{
    const f=encodeFlagBackup(levels({Chad:1}));
    expect(restoreCode(`${f.slice(0,9)}\n${f.slice(9)}\n`)).toMatchObject({ok:true,updated:1});
    expect(lvl("Chad","flags")).toBe(1);
  });

  it("never lowers a flag level",()=>{
    for(let n=0;n<3;n++)record("Chad",true,"flags");
    expect(restoreCode(encodeFlagBackup(levels({Chad:1})))).toMatchObject({ok:true,updated:0});
    expect(lvl("Chad","flags")).toBe(3);
  });

  it("rejects mixed up or damaged codes without changing anything",()=>{
    const c=encodeBackup(levels({France:2}),false),f=encodeFlagBackup(levels({Chad:2}));
    for(const bad of [f+"."+c,c+"."+c,f+"."+f,c+".",c+".FLG1-",c+".junk",f.slice(0,-3)])expect(decodeBackup(bad).ok,bad.slice(0,20)).toBe(false);
    expect(restoreCode(f+"."+c).ok).toBe(false);
    expect(lvl("Chad","flags")).toBe(0);
    expect(lvl("France")).toBe(0);
  });

  it("a code with both parts still fits the size cap",()=>{
    const all=(k:string)=>k?3:0;
    expect((encodeBackup(all,true)+"."+encodeFlagBackup(all)).length).toBeLessThan(2000);
  });
});

describe("topic preference",()=>{
  it("defaults to capitals and ignores nonsense",()=>{
    expect(loadPrefs().topic).toBe("capitals");
    localStorage.setItem("capitals.prefs.v1",JSON.stringify({topic:"banana"}));
    expect(loadPrefs().topic).toBe("capitals");
  });

  it("remembers flags, and keeps the quiz kind in step with the topic",()=>{
    const p=loadPrefs();
    savePrefs({...p,topic:"flags"});
    expect(loadPrefs().topic).toBe("flags");
    expect(loadPrefs().cfg.kind).toBe("flag");
    savePrefs({...p,topic:"capitals",cfg:{...p.cfg,kind:"flag"}});
    expect(loadPrefs().cfg.kind).toBe("find");
    expect(quizKindFor("capitals","capital")).toBe("capital");
  });
});
