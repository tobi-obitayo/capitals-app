// @vitest-environment jsdom
import {act,cleanup,renderHook} from "@testing-library/react";
import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";

/** a fresh page load with whatever is in storage now */
const visit=async()=>{
  vi.resetModules();
  const hints=await import("../src/hints");
  const {loadPrefs}=await import("../src/prefs");
  return{...hints,loadPrefs};
};
const shown=(v:Awaited<ReturnType<typeof visit>>)=>(["continent","find","grade"] as const).filter(id=>renderHook(()=>v.useHint(id)).result.current);

beforeEach(()=>localStorage.clear());
afterEach(cleanup);

describe("newcomer hints",()=>{
  it("a new player sees each hint until it is done, and never again",async()=>{
    const first=await visit();
    expect(shown(first)).toEqual(["continent","find","grade"]);
    const {result}=renderHook(()=>first.useHint("continent"));
    act(()=>first.finishHint("continent"));
    expect(result.current).toBe(false);
    expect(shown(await visit())).toEqual(["find","grade"]);
  });

  it("someone who already had progress or settings sees none",async()=>{
    for(const [k,v] of [["capitals.progress.v1",'{"Mali":1}'],["capitals.flagprogress.v1",'{"Mali":1}'],["capitals.usprogress.v1",'{"Texas":1}'],["capitals.prefs.v1",'{"tab":"quiz"}']]){
      localStorage.clear();localStorage.setItem(k,v);
      expect(shown(await visit()),k).toEqual([]);
    }
  });

  it("damaged storage does not break the page",async()=>{
    localStorage.setItem("capitals.hints.v1","{oops");
    expect(shown(await visit())).toEqual(["continent","find","grade"]);
  });
});

describe("first drill size",()=>{
  it("is 10 random cards for a new player, also after playing the Daily first",async()=>{
    expect((await visit()).loadPrefs().batch).toBe("rand");
    localStorage.setItem("capitals.progress.v1",'{"Mali":1}');   // the Daily records progress but saves no settings
    expect((await visit()).loadPrefs().batch).toBe("rand");
  });
  it("stays as it was for everyone else",async()=>{
    localStorage.setItem("capitals.progress.v1",'{"Mali":1}');
    expect((await visit()).loadPrefs().batch).toBe("all");
    localStorage.clear();localStorage.setItem("capitals.prefs.v1",'{"tab":"quiz"}');
    expect((await visit()).loadPrefs().batch).toBe("all");
    localStorage.setItem("capitals.prefs.v1",'{"batch":"weak"}');
    expect((await visit()).loadPrefs().batch).toBe("weak");
  });
});
