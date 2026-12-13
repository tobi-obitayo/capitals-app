// @vitest-environment jsdom
import {beforeEach,describe,expect,it} from "vitest";
import type {Feature,Geometry} from "geojson";
import topo from "world-atlas/countries-110m.json";
import {DATA} from "../src/data";
import {buildWorld} from "../src/geo";
import type {QuizRun} from "../src/history";
import {TIERS,TIER_OF,THEMES,THEME_NAMES} from "../src/dailyTiers";
import {
  bonusFor,clearDaily,dateOf,dayNumber,getDaily,isSunday,kmToCountry,mulberry32,points,puzzleFor,
  saveDaily,shareText,streak,type DailyRecord,type DailyStore,
} from "../src/daily";

beforeEach(()=>{localStorage.clear();clearDaily()});

const rec=(pts:number[],over:Partial<DailyRecord>={}):DailyRecord=>({
  rounds:pts.map((p,i)=>({k:`C${i}`,tapped:[0,0],km:p>=1000?0:100,pts:p})),
  total:pts.reduce((a,b)=>a+b,0),sec:60,at:1,...over,
});
const played=(...days:number[]):DailyStore=>Object.fromEntries(days.map(d=>[d,rec([1000])]));
const run=(missed:string[],over:Partial<QuizRun>={}):QuizRun=>({
  at:1,cn:"World",kind:"find",n:10,ok:10-missed.length,sec:60,reason:"done",hard:false,missed,...over,
});

describe("tiers",()=>{
  it("puts every UN member in exactly one tier, and nothing else",()=>{
    const un=DATA.filter(d=>d.tier==="un").map(d=>d.k).sort();
    const all=Object.values(TIERS).flat();
    expect(un).toHaveLength(193);
    expect([...all].sort()).toEqual(un);
    expect(new Set(all).size).toBe(all.length);
  });

  it("theme lists name only UN members",()=>{
    for(const ks of Object.values(THEMES))for(const k of ks)expect(TIER_OF[k],k).toBeDefined();
  });
});

describe("day numbers",()=>{
  it("puzzle #1 is the launch date and the day rolls over at local midnight",()=>{
    expect(dayNumber(new Date(2026,11,13,0,0,0))).toBe(1);
    expect(dayNumber(new Date(2026,11,13,23,59,59))).toBe(1);
    expect(dayNumber(new Date(2026,11,14,0,0,0))).toBe(2);
    expect(dayNumber(new Date(2026,11,12,23,59))).toBe(0);
  });

  it("dateOf is local midnight and round-trips for years",()=>{
    expect(dateOf(1)).toEqual(new Date(2026,11,13));
    for(let d=-30;d<800;d++){
      const at=dateOf(d);
      expect(at.getHours()).toBe(0);
      expect(dayNumber(at)).toBe(d);
      expect(dayNumber(new Date(dateOf(d+1).getTime()-1))).toBe(d);
    }
  });
});

describe("puzzleFor",()=>{
  it("mulberry32 is deterministic",()=>{
    const a=mulberry32(42),b=mulberry32(42);
    const xs=Array.from({length:5},a);
    expect(Array.from({length:5},b)).toEqual(xs);
    expect(xs.every(x=>x>=0&&x<1)).toBe(true);
  });

  it("the same date gives the same puzzle",()=>{
    const day=dayNumber(new Date(2027,2,3,9));
    expect(puzzleFor(day)).toEqual(puzzleFor(dayNumber(new Date(2027,2,3,22))));
  });

  it("weekdays go tier 1 to 5, one per tier; every day has five different UN members",()=>{
    for(let d=1;d<=400;d++){
      const p=puzzleFor(d);
      const ks=p.rounds.map(r=>r.k);
      expect(ks).toHaveLength(5);
      expect(new Set(ks).size).toBe(5);
      ks.forEach((k,i)=>expect(TIER_OF[k]).toBe(p.rounds[i].tier));
      const tiers=p.rounds.map(r=>r.tier);
      if(isSunday(d))expect([...tiers].sort()).toEqual(tiers);
      else expect(tiers).toEqual([1,2,3,4,5]);
    }
  });

  it("no country repeats within a tier until the whole tier has been used",()=>{
    const weekdays=Array.from({length:500},(_,i)=>i+1).filter(d=>!isSunday(d));
    for(const t of [1,2,3,4,5] as const){
      const n=TIERS[t].length;
      const seq=weekdays.map(d=>puzzleFor(d).rounds[t-1].k);
      for(let c=0;(c+1)*n<=seq.length;c++){
        const cycle=seq.slice(c*n,(c+1)*n);
        expect([...cycle].sort()).toEqual([...TIERS[t]].sort());
        if(c>0)expect(cycle[0]).not.toBe(seq[c*n-1]);
      }
    }
  });

  it("past puzzles never change",()=>{
    const lines=Array.from({length:14},(_,i)=>{
      const p=puzzleFor(i+1);
      return `#${p.day}${p.theme?` [${p.theme}]`:""}: ${p.rounds.map(r=>r.k).join(", ")}`;
    });
    expect(lines).toMatchInlineSnapshot(`
      [
        "#1 [Islands]: Ireland, Iceland, Bahrain, Fiji, Nauru",
        "#2: Russia, Peru, Latvia, Barbados, Saint Kitts and Nevis",
        "#3: Germany, Brazil, Belarus, Turkmenistan, Samoa",
        "#4: Portugal, Turkey, Ecuador, Andorra, South Sudan",
        "#5: Greece, Nepal, Guatemala, Sierra Leone, Equatorial Guinea",
        "#6: Mexico, South Korea, Ghana, Malawi, Seychelles",
        "#7: Hungary, Kenya, Georgia, Moldova, Nauru",
        "#8 [Landlocked]: Hungary, Afghanistan, Slovakia, Turkmenistan, Burundi",
        "#9: United States, Indonesia, Dominican Republic, Cameroon, Solomon Islands",
        "#10: United Kingdom, North Korea, Bulgaria, Gabon, Côte d'Ivoire",
        "#11: Japan, Venezuela, South Africa, Tajikistan, Antigua and Barbuda",
        "#12: Netherlands, Colombia, Slovenia, Honduras, Sri Lanka",
        "#13: Austria, Syria, Paraguay, El Salvador, Benin",
        "#14: Poland, Norway, Yemen, Fiji, Saint Vincent and the Grenadines",
      ]
    `);
  });
});

describe("Sunday themes",()=>{
  const sundays=Array.from({length:84},(_,i)=>i+1).filter(isSunday);

  it("Sundays rotate through the themes, and only Sundays are themed",()=>{
    expect(sundays[0]).toBe(1);   // launch day, 13 Dec 2026, is a Sunday
    expect(sundays.slice(0,7).map(d=>puzzleFor(d).theme)).toEqual([...THEME_NAMES,THEME_NAMES[0]]);
    expect(puzzleFor(2).theme).toBeNull();
  });

  it("every round comes from the theme, easy to hard",()=>{
    for(const d of sundays){
      const p=puzzleFor(d);
      expect(p.rounds).toHaveLength(5);
      for(const r of p.rounds)expect(THEMES[p.theme!]).toContain(r.k);
    }
  });

  it("a tier the theme lacks is filled from the nearest tier",()=>{
    const ussr=puzzleFor(sundays[THEME_NAMES.indexOf("Former USSR")]);
    expect(ussr.theme).toBe("Former USSR");
    expect(ussr.rounds.map(r=>r.tier)).toEqual([1,1,3,4,4]);
    const carib=puzzleFor(sundays[THEME_NAMES.indexOf("Caribbean & Pacific")]);
    expect(carib.rounds.map(r=>r.tier)).toEqual([2,2,3,4,5]);
  });
});

describe("scoring",()=>{
  it("1000 inside, then decays with distance",()=>{
    expect(points(0,true)).toBe(1000);
    expect(points(5000,true)).toBe(1000);
    expect(points(100,false)).toBe(814);
    expect(points(500,false)).toBe(546);
    expect(points(1000,false)).toBe(331);
    expect(points(3000,false)).toBe(45);
    expect(points(0,false)).toBe(900);
  });

  it("measures great-circle km to the nearest vertex of the outline",()=>{
    const sq:Feature<Geometry>={type:"Feature",properties:{},geometry:{type:"Polygon",coordinates:[[[10,0],[10,1],[11,1],[11,0],[10,0]]]}};
    expect(kmToCountry([12,0],{feat:sq})).toBeCloseTo(111.19,1);
    expect(kmToCountry([10.5,0.5],{feat:sq})).toBe(0);
  });

  it("works on the real map: Madrid is in Spain, London is a short hop from France",()=>{
    const world=buildWorld(topo,{landing:false,quiet:true,set:"un"});
    const shape=(n:string)=>world.shapes.find(s=>s.n===n)!;
    expect(kmToCountry([-3.70,40.42],shape("Spain"))).toBe(0);
    const km=kmToCountry([-0.13,51.51],shape("France"));
    expect(km).toBeGreaterThan(120);
    expect(km).toBeLessThan(300);
  });
});

describe("store and streak",()=>{
  it("saves a result per day in capitals.daily.v1",()=>{
    expect(getDaily(3)).toBeNull();
    saveDaily(3,rec([1000,814,546,331,45]));
    expect(getDaily(3)?.total).toBe(2736);
    expect(JSON.parse(localStorage.getItem("capitals.daily.v1")!)["3"].rounds).toHaveLength(5);
  });

  it("counts consecutive days played",()=>{
    expect(streak(10,{})).toBe(0);
    expect(streak(10,played(8,9,10))).toBe(3);
    expect(streak(10,played(6,7,9,10))).toBe(2);
  });

  it("yesterday's streak stands until today is over",()=>{
    expect(streak(10,played(7,8,9))).toBe(3);
    expect(streak(10,played(7,8))).toBe(0);
  });
});

describe("bonus round",()=>{
  it("is the most recently missed capital not in today's five",()=>{
    const today=puzzleFor(20).rounds.map(r=>r.k);
    const notToday=Object.values(TIERS).flat().filter(k=>!today.includes(k));
    expect(bonusFor(20,[run([today[0],notToday[0]]),run([notToday[1]])])).toBe(notToday[0]);
    expect(bonusFor(20,[run([today[0]]),run([notToday[1]])])).toBe(notToday[1]);
  });

  it("skips flag quizzes, and is null with no misses",()=>{
    expect(bonusFor(20,[])).toBeNull();
    expect(bonusFor(20,[run([])])).toBeNull();
    expect(bonusFor(20,[run(["Chad"],{kind:"flag"})])).toBeNull();
  });
});

describe("shareText",()=>{
  it("formats a weekday result",()=>{
    expect(shareText(12,rec([1000,1000,640,1000,200]),5)).toBe(
      "Daily Capitals #12 · 3,840 / 5,000\n🟩🟩🟨🟩🟥\n🔥 5 day streak\nlearncapitals.vercel.app",
    );
  });

  it("names the theme on Sundays and uses the saved streak by default",()=>{
    saveDaily(7,rec([1000]));
    const r=rec([1000,900,499,500,0]);
    saveDaily(8,r);
    expect(shareText(8,r)).toBe(
      "Daily Capitals #8 · 2,899 / 5,000 · Landlocked\n🟩🟨🟥🟨🟥\n🔥 2 day streak\nlearncapitals.vercel.app",
    );
  });
});

describe("a puzzle in progress",()=>{
  it("is kept for its own day only and can be cleared",async()=>{
    const {clearRun,getRun,saveRun}=await import("../src/daily");
    clearRun();
    expect(getRun(6)).toBeNull();
    saveRun({day:6,keys:["Hungary","Kenya"],rounds:[{k:"Hungary",tapped:[19,47],km:0,pts:1000}],sec:12});
    expect(getRun(6)?.rounds).toHaveLength(1);
    expect(getRun(7)).toBeNull();
    clearRun();
    expect(getRun(6)).toBeNull();
  });
  it("ignores damaged data",async()=>{
    const {getRun}=await import("../src/daily");
    localStorage.setItem("capitals.dailyrun.v1","{\"day\":6,\"keys\":\"x\"}");
    expect(getRun(6)).toBeNull();
    localStorage.setItem("capitals.dailyrun.v1","not json");
    expect(getRun(6)).toBeNull();
  });
});
