#!/usr/bin/env node
/**
 * The link-preview images (Open Graph, 1200×630) shown when a link is shared in iMessage, WhatsApp and so on.
 *
 *   npm run og   -> public/og.png (main site, light), public/og-daily.png (the Daily, night) and public/og-us.png (US states)
 *
 * The globe is drawn from the same world map the app uses, then the card is screenshotted in Chromium.
 * No pins or highlighted countries: a preview must never give away a puzzle's answers.
 */
import {readFile} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {geoAlbersUsa,geoGraticule10,geoOrthographic,geoPath} from "d3";
import {feature,mesh} from "topojson-client";
import {chromium} from "playwright";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const W=1200,H=630;
const topo=JSON.parse(await readFile(path.join(root,"node_modules/world-atlas/countries-110m.json"),"utf8"));
const land=feature(topo,topo.objects.countries);
const borders=mesh(topo,topo.objects.countries,(a,b)=>a!==b);
const coast=mesh(topo,topo.objects.countries,(a,b)=>a===b);

const usTopo=JSON.parse(await readFile(path.join(root,"node_modules/us-atlas/states-10m.json"),"utf8"));
const usStates=feature(usTopo,{type:"GeometryCollection",geometries:usTopo.objects.states.geometries.filter(g=>+g.id<=56)});

/** the 50 states on the right, unlabelled */
function usMap(){
  const p=geoPath(geoAlbersUsa().fitExtent([[560,130],[1160,520]],usStates));
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" style="position:absolute;inset:0">
    <path d="${p(usStates)}" fill="#fff" stroke="#1E3A55" stroke-width="1.3" stroke-linejoin="round"/></svg>`;
}

/** a big globe, partly off the right and bottom edges, turned to Europe and Africa */
function globe(c){
  const proj=geoOrthographic().scale(340).translate([975,355]).rotate([-12,-22]).clipAngle(90);
  const p=geoPath(proj);
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" style="position:absolute;inset:0">
    <circle cx="975" cy="355" r="352" fill="none" stroke="${c.halo}" stroke-width="10"/>
    <path d="${p({type:"Sphere"})}" fill="${c.sea}"/>
    <path d="${p(geoGraticule10())}" fill="none" stroke="${c.grid}" stroke-width="1"/>
    <path d="${p(land)}" fill="${c.land}"/>
    <path d="${p(borders)}" fill="none" stroke="${c.border}" stroke-width="1"/>
    <path d="${p(coast)}" fill="none" stroke="${c.coast}" stroke-width="1.4"/>
    <path d="${p({type:"Sphere"})}" fill="none" stroke="${c.rim}" stroke-width="3"/>
  </svg>`;
}

const SQ=["#22C55E","#22C55E","#FACC15","#22C55E","#EF4444"];
const squares=`<div style="display:flex;gap:14px;margin-top:40px">${SQ.map(c=>`<span style="width:58px;height:58px;border-radius:13px;background:${c}"></span>`).join("")}</div>`;

const card=({bg,globeColors,body,fade,art=globe(globeColors)})=>`<!doctype html><html><head>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@500;600;700;800&display=block" rel="stylesheet">
<style>
  *{margin:0;box-sizing:border-box}
  body{width:${W}px;height:${H}px;overflow:hidden;font-family:Inter,system-ui,sans-serif;background:${bg};position:relative}
  .fade{position:absolute;inset:0;background:linear-gradient(90deg,${fade} 0%,${fade} 38%,transparent 62%)}
  .txt{position:absolute;left:84px;top:0;bottom:0;display:flex;flex-direction:column;justify-content:center;width:640px}
  .kick{font-size:26px;font-weight:700;letter-spacing:.16em}
  h1{font-size:80px;font-weight:800;line-height:1.02;letter-spacing:-.025em;margin-top:18px}
  p{font-size:32px;font-weight:500;margin-top:22px}
</style></head><body>${art}<div class="fade"></div><div class="txt">${body}</div></body></html>`;

const NIGHT=card({
  bg:"#002445",fade:"rgba(0,36,69,.92)",
  globeColors:{halo:"rgba(212,191,127,.10)",sea:"#003A6B",grid:"rgba(255,255,255,.07)",land:"rgba(255,255,255,.16)",border:"rgba(255,255,255,.20)",coast:"rgba(255,255,255,.38)",rim:"#D4BF7F"},
  body:`<div class="kick" style="color:#D4BF7F">DAILY CAPITALS</div>
    <h1 style="color:#fff">5 capitals.<br>One tap each.</h1>
    <p style="color:#A9BDD1">A new puzzle every day</p>${squares}`,
});
const LIGHT=card({
  bg:"#F4F7FB",fade:"rgba(244,247,251,.94)",
  globeColors:{halo:"rgba(176,160,106,.14)",sea:"#E4ECF5",grid:"rgba(0,48,87,.06)",land:"#FFFFFF",border:"#C3CEDA",coast:"#1E3A55",rim:"#B0A06A"},
  body:`<div class="kick" style="color:#9C8A4E">LEARN CAPITALS</div>
    <h1 style="color:#003057">World capitals<br>on a map</h1>
    <p style="color:#4A6076">Drill · Quiz · Daily puzzle</p>`,
});

const US=card({
  bg:"#E4ECF5",fade:"transparent",art:usMap(),
  body:`<div class="kick" style="color:#857540">LEARN CAPITALS</div>
    <h1 style="color:#003057">US state<br>capitals</h1>
    <p style="color:#4A6076">Learn all 50</p>`,
});

let browser;
try{browser=await chromium.launch({channel:"chrome"})}
catch{browser=await chromium.launch()}
try{
  const page=await browser.newPage({viewport:{width:W,height:H},deviceScaleFactor:1});
  for(const [html,file] of [[NIGHT,"og-daily.png"],[LIGHT,"og.png"],[US,"og-us.png"]]){
    await page.setContent(html,{waitUntil:"networkidle"});
    await page.evaluate(()=>document.fonts.ready);
    await page.screenshot({path:path.join(root,"public",file)});
    console.log("  ✓ public/"+file);
  }
}finally{await browser.close()}
