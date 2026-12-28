#!/usr/bin/env node
/**
 * Headless iPhone screenshots of the key mobile screens.
 *
 *   npm run shots                 -> shots/<timestamp>/ and shots/latest/
 *   npm run shots -- --baseline   -> also saves shots/baseline/ (the "before" to compare against)
 *
 * Every screen has a stable ID (01-landing, 02-drill-map-africa, ...) so you can say "shot 03".
 * shots/latest/index.html shows baseline and latest side by side.
 */
import {cp,mkdir,readdir,rm,writeFile} from "node:fs/promises";
import {existsSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {createServer} from "vite";
import {chromium,devices} from "playwright";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const outRoot=path.join(root,"shots");
const baseline=process.argv.includes("--baseline");
const stamp=new Date().toISOString().replace(/[:.]/g,"-").slice(0,19);
const runDir=path.join(outRoot,stamp);
const latestDir=path.join(outRoot,"latest");
const baselineDir=path.join(outRoot,"baseline");

const {defaultBrowserType:_ignored,...iphone}=devices["iPhone 14"];
const VIEW={width:390,height:844};
const KEYBOARD_VIEW={width:390,height:430};   // roughly what is left above the iOS keyboard
const pause=ms=>new Promise(r=>setTimeout(r,ms));

const taken=[];
async function main(){
  await mkdir(runDir,{recursive:true});
  const server=await createServer({root,logLevel:"error",server:{port:0,host:"127.0.0.1"}});
  await server.listen();
  const url=server.resolvedUrls.local[0];

  let browser;
  try{browser=await chromium.launch({channel:"chrome"})}
  catch{browser=await chromium.launch()}

  const newPage=async()=>{
    const ctx=await browser.newContext({...iphone,viewport:VIEW,deviceScaleFactor:2});
    const page=await ctx.newPage();
    page.on("pageerror",e=>console.warn("  page error:",e.message));
    return{ctx,page};
  };
  const shot=async(page,id,note)=>{
    await page.screenshot({path:path.join(runDir,id+".png")});
    taken.push({id,note});
    console.log("  ✓",id);
  };
  const openAfricaDrill=async page=>{
    await page.goto(url);
    await page.waitForSelector("#map",{state:"attached"});
    await pause(1300);
  };

  // --- landing, drill map, settings drawer, find quiz, results ---
  {
    const {ctx,page}=await newPage();
    await openAfricaDrill(page);
    await shot(page,"01-landing","World map on open");

    await page.getByRole("button",{name:"Continents"}).click();
    await pause(600);
    await shot(page,"01b-continents","The continent list, open");
    await page.keyboard.press("1");           // Africa
    await page.waitForSelector(".modal");
    await pause(1500);
    await shot(page,"02-drill-map-africa","Continent map with gear, Learn and Quiz");

    await page.getByRole("button",{name:"Settings",exact:true}).click();
    await pause(700);
    await shot(page,"03-settings-drawer","Settings drawer (Learn / Quiz)");

    await page.getByRole("button",{name:"Quiz",exact:true}).click();
    await page.getByRole("button",{name:"Find the country",exact:true}).click();
    await pause(300);
    await shot(page,"03b-quiz-settings","Quiz settings: kind and how many");
    await page.getByRole("button",{name:/^More options/}).click();
    await pause(300);
    await shot(page,"03c-more-options","Quiz settings with More options open");
    await page.mouse.click(195,20);   // tap the backdrop above the drawer to close it
    await pause(500);
    await page.getByRole("button",{name:/^Quiz, /}).click();
    await page.waitForSelector(".qhud");
    await pause(1500);
    await shot(page,"04-find-quiz-africa","Find the country: top bar, insets, controls, first-time hint");

    const c=page.locator(".qcanvas");
    const box=await c.boundingBox();
    await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
    await page.mouse.wheel(0,-700);
    await pause(500);
    await shot(page,"05-find-quiz-zoomed","Find the country after zooming in");

    for(let i=0;i<3;i++)await page.keyboard.press("s");   // three missed, the rest not reached
    await page.getByRole("button",{name:"Leave quiz"}).click();
    await pause(300);
    await shot(page,"05b-leave-quiz","The ✕ of a quiz: keep going, see results or leave");
    await page.getByRole("button",{name:"See results"}).click();
    await page.waitForSelector(".reslist");
    await pause(1500);
    await shot(page,"07-results","Results with map");
    await ctx.close();
  }

  // --- name the capital with the keyboard up ---
  {
    const {ctx,page}=await newPage();
    await openAfricaDrill(page);
    await page.keyboard.press("1");
    await page.waitForSelector(".modal");
    await pause(1200);
    await page.getByRole("button",{name:"Settings",exact:true}).click();
    await pause(700);
    await page.getByRole("button",{name:"Quiz",exact:true}).click();
    await page.getByRole("button",{name:"Name the capital",exact:true}).click();
    await page.mouse.click(195,20);
    await pause(500);
    await page.getByRole("button",{name:/^Quiz, /}).click();
    await page.waitForSelector("input[type=text]");
    await page.setViewportSize(KEYBOARD_VIEW);
    await pause(600);
    await shot(page,"06-capital-quiz-keyboard","Name the capital, keyboard-sized viewport");
    await ctx.close();
  }

  // --- flags: topic switch, flag card, flag grid, flag quiz with the keyboard up ---
  const openFlagsDrill=async page=>{
    await openAfricaDrill(page);
    await page.keyboard.press("1");
    await page.waitForSelector(".modal");
    await pause(1200);
    await page.getByRole("button",{name:"Flags",exact:true}).click();
    await pause(400);
  };
  const openSettings=async page=>{
    await page.getByRole("button",{name:"Settings",exact:true}).click();
    await pause(700);
  };
  const closeSettings=async page=>{
    await page.mouse.click(195,20);
    await pause(500);
  };
  {
    const {ctx,page}=await newPage();
    await openFlagsDrill(page);
    await shot(page,"08-flag-setup","Flags topic on the continent map (switch top left)");
    await openSettings(page);
    await page.getByRole("button",{name:"Multiple choice",exact:true}).click();
    await closeSettings(page);
    await page.getByRole("button",{name:/^Learn, /}).click();
    await page.waitForSelector("[data-slot=flag] img");
    await pause(900);
    await shot(page,"09-flag-choice","Flag to country, multiple choice");
    await page.locator(".opt").last().click();   // answer with the 4th option: the layout must not scroll
    await pause(500);
    await shot(page,"09b-flag-choice-answered","After answering with option 4 (nothing should move; a right answer moves on by itself)");
    await ctx.close();
  }
  {
    const {ctx,page}=await newPage();
    await openFlagsDrill(page);
    await openSettings(page);
    await page.getByRole("button",{name:/^More options/}).click();
    await page.getByRole("button",{name:"Country → Flag",exact:true}).click();
    await page.getByRole("button",{name:"Multiple choice",exact:true}).click();
    await closeSettings(page);
    await page.getByRole("button",{name:/^Learn, /}).click();
    await page.waitForSelector("[data-slot=flag] img");
    await pause(900);
    await shot(page,"10-flag-grid","Country to flag, 2x2 grid of flags");
    await ctx.close();
  }
  {
    const {ctx,page}=await newPage();
    await openFlagsDrill(page);
    await openSettings(page);
    await page.getByRole("button",{name:"Quiz",exact:true}).click();
    await closeSettings(page);
    await page.getByRole("button",{name:/^Quiz, /}).click();
    await page.waitForSelector("input[type=text]");
    await page.setViewportSize(KEYBOARD_VIEW);
    await pause(700);
    await shot(page,"11-flag-quiz-keyboard","Name the flag, keyboard-sized viewport");
    await ctx.close();
  }

  // --- Daily Capitals: one fixed date so the puzzle is the same every run ---
  {
    const {ctx,page}=await newPage();
    await page.clock.setFixedTime(new Date("2026-12-13T10:00:00"));
    await openAfricaDrill(page);
    await shot(page,"12-daily-button","Landing on launch day: the Daily button, not yet played");
    await page.getByRole("button",{name:/Daily Capitals/}).click();
    await pause(1200);
    await shot(page,"13-daily-round","Daily: pick a continent, then tap the country");
    await page.getByRole("button",{name:"Europe",exact:true}).click();
    await pause(900);
    await page.keyboard.press("s");   // pass: shows the answer
    await pause(1200);
    await shot(page,"14-daily-reveal","Daily: the answer revealed");
    for(let i=1;i<5;i++){
      await page.keyboard.press("Enter");await pause(400);
      await page.keyboard.press("s");await pause(400);
    }
    await page.keyboard.press("Enter");
    await page.waitForSelector(".modal");
    await pause(1500);
    await shot(page,"15-daily-results","Daily results: score, rounds, share");
    await page.getByRole("button",{name:/^See your guess for/}).first().click();
    await pause(700);
    await shot(page,"15b-daily-review","Daily: looking back at one round on the map");
    await page.getByRole("button",{name:"Back to results"}).click();
    await page.getByRole("button",{name:"Back to map"}).click();
    await pause(600);
    await shot(page,"16-daily-done","Landing after playing: score and streak on the Daily button");
    await ctx.close();
  }

  // --- US state capitals: the /us link, the map quiz and its small states, the drill with the keyboard up ---
  {
    const {ctx,page}=await newPage();
    await page.goto(url+"us/");
    await page.waitForSelector(".modal");
    await pause(1500);
    await shot(page,"17-us-setup","US states: setup map");
    await page.getByRole("button",{name:"Settings",exact:true}).click();
    await pause(700);
    await page.getByRole("button",{name:"Quiz",exact:true}).click();
    await pause(300);
    await shot(page,"18-us-settings","US states: quiz settings");
    await page.mouse.click(195,20);
    await pause(500);
    await page.getByRole("button",{name:/^Quiz, /}).click();
    await page.waitForSelector(".qhud");
    await pause(1200);
    await shot(page,"19-us-find-quiz","Find the state, by its capital");
    await page.mouse.move(350,410);
    await page.mouse.wheel(0,-900);
    await pause(700);
    await shot(page,"20-us-northeast","Zoomed in on the small north-eastern states");
    await page.getByRole("button",{name:"Leave quiz"}).click();await page.getByRole("button",{name:"See results"}).click();
    await page.waitForSelector(".reslist");
    await pause(900);
    await shot(page,"21-us-results","US states: results");
    await ctx.close();
  }

  await browser.close();
  await server.close();
}

async function publish(){
  await rm(latestDir,{recursive:true,force:true});
  await cp(runDir,latestDir,{recursive:true});
  if(baseline){
    await rm(baselineDir,{recursive:true,force:true});
    await cp(runDir,baselineDir,{recursive:true});
  }
  const hasBase=existsSync(baselineDir);
  const rows=taken.sort((a,b)=>a.id.localeCompare(b.id)).map(t=>`
    <section>
      <h2>${t.id} <small>${t.note}</small></h2>
      <div class="pair">
        ${hasBase&&existsSync(path.join(baselineDir,t.id+".png"))
          ?`<figure><figcaption>baseline</figcaption><img src="../baseline/${t.id}.png"></figure>`:""}
        <figure><figcaption>latest</figcaption><img src="${t.id}.png"></figure>
      </div>
    </section>`).join("");
  await writeFile(path.join(latestDir,"index.html"),`<!doctype html><meta charset="utf-8"><title>Mobile shots</title>
<style>
body{font:14px system-ui;margin:24px;background:#f4f6f9;color:#0f172a}
h2{margin:28px 0 8px;font-size:16px}h2 small{font-weight:400;color:#64748b;margin-left:8px}
.pair{display:flex;gap:20px;align-items:flex-start;flex-wrap:wrap}
figure{margin:0}figcaption{font-size:12px;color:#64748b;margin-bottom:4px}
img{width:260px;border:1px solid #cbd5e1;border-radius:14px;background:#fff}
</style><h1>Mobile shots ${stamp}</h1>${rows}`);
  const prev=(await readdir(outRoot)).filter(n=>/^\d{4}-/.test(n)).sort();
  for(const old of prev.slice(0,-5))await rm(path.join(outRoot,old),{recursive:true,force:true});
}

console.log(baseline?"Taking BASELINE shots…":"Taking shots…");
await main();
await publish();
console.log(`\nSaved to ${path.relative(root,latestDir)}/ (open index.html)${baseline?"\nBaseline updated.":""}`);
