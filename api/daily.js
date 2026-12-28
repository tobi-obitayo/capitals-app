/**
 * Anonymous Daily comparison (a Vercel Function, backed by Upstash Redis over its REST API).
 *
 *   POST /api/daily  {"day":15,"scores":[1000,640,0,1000,212]}   adds one finished puzzle, then answers like GET
 *   GET  /api/daily?day=15&total=2852                            how that total compares
 *   -> {"of":"puzzle","count":812,"better":72,"hits":[81,64,40,22,9]}   against everyone who finished this puzzle, or
 *      {"of":"all","count":340,"better":72,"hits":null}                 against every Daily score so far, while this puzzle has
 *                                                                       fewer than 20 players, or
 *      {"of":null}                                                      while there are fewer than 20 scores in all
 *
 * All that is stored is counts, one hash per puzzle and one for all of them: n (scores), t:<total> (scores with that total)
 * and, per puzzle, h0..h4 (players who hit each capital). No name, account, cookie, player id or IP address is read or saved, so nobody can be picked out.
 *
 * Plain JavaScript on purpose: it then does not depend on which TypeScript version the host's builder supports.
 */
const LAUNCH_UTC=Date.UTC(2026,11,13);      // puzzle #1; the same date as LAUNCH_DATE in src/daily.ts (tests/compare.test.tsx checks)
const DAY=86_400_000,HOUR=3_600_000;
const MIN=20;                               // fewer scores than this make a percentage misleading
const ROUNDS=5,MAX=1000,MAX_MISS=900;       // a miss scores at most 900 (see points() in src/daily.ts)

const json=(body,status=200,cache="no-store")=>
  new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json","cache-control":cache}});
const int=(x,lo,hi)=>Number.isInteger(x)&&x>=lo&&x<=hi;
const dayAt=ms=>Math.floor((ms-LAUNCH_UTC)/DAY)+1;

/** production, preview and local counts never mix, even in one database */
const keyFor=day=>`${process.env.VERCEL_ENV||"development"}:daily:${day}`;
const ALL="all";

/** runs the commands as one transaction and returns their results; throws if anything went wrong */
async function redis(commands){
  const url=process.env.KV_REST_API_URL||process.env.UPSTASH_REDIS_REST_URL;
  const token=process.env.KV_REST_API_TOKEN||process.env.UPSTASH_REDIS_REST_TOKEN;
  if(!url||!token)throw new Error("no database");
  const r=await fetch(`${url.replace(/\/$/,"")}/multi-exec`,{
    method:"POST",headers:{authorization:`Bearer ${token}`,"content-type":"application/json"},
    body:JSON.stringify(commands),signal:AbortSignal.timeout(4000),
  });
  const out=await r.json();
  if(!r.ok||!Array.isArray(out)||out.some(x=>x.error))throw new Error("database error");
  return out.map(x=>x.result);
}

/** HGETALL as an object of numbers (the REST API may give a flat [field, value, ...] list) */
function counts(raw){
  const pairs=Array.isArray(raw)?raw.flatMap((f,i)=>i%2?[]:[[f,raw[i+1]]]):Object.entries(raw??{});
  return Object.fromEntries(pairs.map(([f,v])=>[f,Number(v)||0]));
}

/** the player asking is one of the counted ones, so they are left out of the comparison; ties count half */
function compare(rawPuzzle,rawAll,total){
  const puzzle=counts(rawPuzzle),own=(puzzle.n??0)>=MIN;
  const c=own?puzzle:counts(rawAll),n=c.n??0;
  if(n<MIN)return{of:null};
  let below=0;
  for(const [f,v] of Object.entries(c))if(f.startsWith("t:")&&Number(f.slice(2))<total)below+=v;
  const ties=Math.max(0,(c[`t:${total}`]??0)-1);
  return{
    of:own?"puzzle":"all",
    count:n,
    better:Math.min(99,Math.floor((below+ties/2)/(n-1)*100)),
    hits:own?Array.from({length:ROUNDS},(_,i)=>Math.round((c[`h${i}`]??0)/n*100)):null,
  };
}

export async function GET(request){
  const q=new URL(request.url,"http://localhost").searchParams;
  const day=Number(q.get("day")||NaN),total=Number(q.get("total")||NaN);
  if(!int(day,1,dayAt(Date.now()+14*HOUR))||!int(total,0,ROUNDS*MAX))return json({error:"bad request"},400);
  try{
    const [puzzle,all]=await redis([["HGETALL",keyFor(day)],["HGETALL",keyFor(ALL)]]);
    return json(compare(puzzle,all,total),200,"public, max-age=60, s-maxage=60");
  }catch{return json({error:"unavailable"},503)}
}

export async function POST(request){
  // a JSON body makes browsers ask first before another site may send one, and that request is never allowed
  if(!/^application\/json\b/i.test(request.headers.get("content-type")||""))return json({error:"bad request"},400);
  let body=null;
  try{const text=await request.text();if(text.length<=200)body=JSON.parse(text)}catch{/* answered below */}
  const day=body?.day,scores=body?.scores,now=Date.now();
  // only a puzzle whose date is today somewhere in the world (UTC-12 to UTC+14)
  if(!int(day,Math.max(1,dayAt(now-12*HOUR)),dayAt(now+14*HOUR))
    ||!Array.isArray(scores)||scores.length!==ROUNDS||!scores.every(s=>s===MAX||int(s,0,MAX_MISS)))return json({error:"bad request"},400);
  const total=scores.reduce((a,b)=>a+b,0),key=keyFor(day),every=keyFor(ALL);
  try{
    const out=await redis([
      ["HINCRBY",key,"n",1],["HINCRBY",key,`t:${total}`,1],
      ["HINCRBY",every,"n",1],["HINCRBY",every,`t:${total}`,1],
      ...scores.flatMap((s,i)=>s===MAX?[["HINCRBY",key,`h${i}`,1]]:[]),
      ["HGETALL",key],["HGETALL",every],
    ]);
    return json(compare(out.at(-2),out.at(-1),total));
  }catch{return json({error:"unavailable"},503)}
}
