/** just enough of Upstash's REST API (POST /multi-exec) for the comparison: hashes in memory */
export function fakeRedis({flat=true}={}){
  const db=new Map();
  const run=([cmd,key,field,by])=>{
    const h=db.get(key)??{};
    if(cmd==="HINCRBY"){h[field]=(h[field]??0)+by;db.set(key,h);return h[field]}
    if(cmd==="HGETALL")return flat?Object.entries(h).flatMap(([f,v])=>[f,String(v)]):Object.fromEntries(Object.entries(h).map(([f,v])=>[f,String(v)]));
    throw new Error("unexpected command "+cmd);
  };
  return{db,exec:commands=>commands.map(c=>({result:run(c)}))};
}
