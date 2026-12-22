import {geoCentroid,geoContains} from "d3";
import {MARK} from "../src/data";
import type {World} from "../src/geo";
import {hitTest,panelProjection,setMagnifier,type Scene,type View} from "../src/map/find";
import {lonLatBoxOverlaps,markersFor} from "../src/map/scene";
import {shapeInScope} from "../src/sets";

function eachPoly(geom:any):[number,number][][][]{
  if(!geom)return[];
  if(geom.type==="Polygon")return[geom.coordinates];
  if(geom.type==="MultiPolygon")return geom.coordinates;
  return[];
}

/**
 * a screen point that really lands on `name` (in its magnifier first when the country lives in one).
 * `popup:false` looks on the main map only: what a player can hit while no magnifier is showing
 */
export function clickPointFor(world:World,scene:Scene,view:View,name:string,{popup=true}={}):{p:[number,number];panel:string}{
  const shapes=world.shapes.filter(s=>s.n===name&&shapeInScope(s,scene.cn));
  const mark=markersFor(world,scene.cn).find(m=>m.n===name)||(MARK[name]?{n:name,ll:MARK[name] as [number,number]}:null);
  const lls:[number,number][]=[];
  for(const s of shapes){
    for(const coords of eachPoly(s.feat.geometry)){
      const feat={type:"Feature",properties:{},geometry:{type:"Polygon",coordinates:coords}};
      const c=geoCentroid(feat as any) as [number,number];
      if(geoContains(feat as any,c))lls.push(c);
      const ring=coords[0];
      const step=Math.max(1,Math.floor(ring.length/8));
      for(let i=0;i<ring.length;i+=step)lls.push(ring[i]);
    }
    const [[w,so],[e,n]]=s.bounds;
    if(e>=w&&e-w<90){
      for(let i=1;i<12;i++)for(let j=1;j<12;j++){
        const ll:[number,number]=[w+(e-w)*i/12,so+(n-so)*j/12];
        if(geoContains(s.feat as any,ll))lls.push(ll);
      }
    }
  }
  if(mark)lls.push(mark.ll);

  // the magnifier of a cluster first (it is shown by popping it up in a free corner), then the plain main map
  const tries:{id:string;box?:[number,number,number,number];show:()=>void}[]=[
    ...(popup?scene.clusters:[]).map(c=>({id:c.id,box:c.box,show:()=>{setMagnifier(scene,{id:c.id,rect:{x:scene.W-14-c.w,y:scene.H-14-c.h,w:c.w,h:c.h}})}})),
    {id:"main",show:()=>{setMagnifier(scene,null)}},
  ];
  for(const tr of tries){
    if(tr.box){
      const inBox=shapes.some(s=>lonLatBoxOverlaps(s.bounds,tr.box!))
        ||(mark?lonLatBoxOverlaps([[mark.ll[0],mark.ll[1]],[mark.ll[0],mark.ll[1]]],tr.box):false);
      if(!inBox)continue;
    }
    tr.show();
    const panel=scene.panels[scene.panels.length-1];
    const [sx,sy]=panel.shift??[0,0];
    const P=panelProjection(panel,view);
    for(const ll of lls){
      const q=P(ll) as [number,number]|null;
      if(!q||!isFinite(q[0]))continue;
      const p:[number,number]=[q[0]+(panel.rect?sx:0),q[1]+(panel.rect?sy:0)];
      if(panel.rect&&(p[0]<panel.rect.x+2||p[0]>panel.rect.x+panel.rect.w-2||p[1]<panel.rect.y+2||p[1]>panel.rect.y+panel.rect.h-2))continue;
      if(!panel.rect&&(p[0]<0||p[0]>scene.W||p[1]<0||p[1]>scene.H))continue;
      if(hitTest(world,scene,view,p[0],p[1])===name)return{p,panel:panel.id};
    }
  }
  setMagnifier(scene,null);
  throw new Error("no click point for "+name);
}
