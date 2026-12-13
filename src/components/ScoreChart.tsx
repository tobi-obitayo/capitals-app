import {line,scaleLinear} from "d3";
import {pctOf,type QuizRun} from "../history";
import {fmtTime} from "../util";

const W=320,H=132,L=34,R=10,T=10,B=22;

/** score % of one quiz's runs, oldest to newest, with a faint line at the best */
export function ScoreChart({runs}:{runs:readonly QuizRun[]}){
  if(runs.length<2){
    return <p className="m-0 rounded-lg bg-muted px-3 py-4 text-center text-xs text-muted-foreground">Play this quiz again to see a trend.</p>;
  }
  const pts=runs.map(pctOf);
  const best=Math.max(...pts);
  const x=scaleLinear().domain([0,runs.length-1]).range([L,W-R]);
  const y=scaleLinear().domain([0,100]).range([H-B,T]);
  const path=line<number>().x((_,i)=>x(i)).y(p=>y(p))(pts)??"";
  const first=pts[0],last=pts[pts.length-1];
  const label=`Score over the last ${runs.length} runs: from ${first}% to ${last}%, best ${best}%.`;
  return(
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={label}>
      {[0,50,100].map(v=>(
        <g key={v}>
          <line x1={L} x2={W-R} y1={y(v)} y2={y(v)} stroke="var(--line)"/>
          <text x={L-6} y={y(v)} dy="0.32em" textAnchor="end" fontSize="10" fill="var(--muted)">{v}%</text>
        </g>
      ))}
      <line x1={L} x2={W-R} y1={y(best)} y2={y(best)} stroke="var(--gold)" strokeDasharray="3 3"/>
      <text x={W-R} y={y(best)-4} textAnchor="end" fontSize="10" fontWeight="600" fill="#8F8254">Best {best}%</text>
      <path d={path} fill="none" stroke="var(--navy)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round"/>
      {runs.map((r,i)=>(
        <circle key={r.at} cx={x(i)} cy={y(pts[i])} r={i===runs.length-1?4:3}
          fill={i===runs.length-1?"var(--navy)":"#fff"} stroke="var(--navy)" strokeWidth="1.5">
          <title>{`${pts[i]}% · ${r.ok}/${r.n} · ${fmtTime(r.sec)} · ${new Date(r.at).toLocaleDateString()}`}</title>
        </circle>
      ))}
      <text x={L} y={H-6} fontSize="10" fill="var(--muted)">Oldest</text>
      <text x={W-R} y={H-6} textAnchor="end" fontSize="10" fill="var(--muted)">Latest</text>
    </svg>
  );
}
