import {DEFAULT_CFG,QUIZ_LENS,quizKindFor,type QuizCfg,type QuizLen} from "./quiz";
import type {Topic} from "./progress";
import {isNewPlayer} from "./hints";

export interface Prefs{
  /** what the drill modal teaches: capitals or flags */
  topic:Topic;
  tab:"learn"|"quiz";
  /** 0 flashcards · 1 multiple choice · 2 type it */
  mi:0|1|2;
  dir:"c2k"|"k2c";
  /** what Learn covers: all, random 10 or 20, weakest 10, a region, a set of 10, or one of your own sets (`u:<id>`) */
  batch:string;
  /** drills: a missed card comes back later in the same round */
  repeat:boolean;
  /** what a quiz covers: every country, or the id of one of your own sets */
  quizSet:string;
  /** how many of those a quiz asks */
  quizLen:QuizLen;
  cfg:QuizCfg;
  /** name-the-capital quiz: show the map frame (desktop only) */
  quizMap:boolean;
}
const KEY="capitals.prefs.v1";
const DEFAULT:Prefs={topic:"capitals",tab:"learn",mi:0,dir:"c2k",batch:"all",repeat:true,quizSet:"all",quizLen:0,cfg:DEFAULT_CFG,quizMap:true};

export function loadPrefs():Prefs{
  try{
    const raw=JSON.parse(localStorage.getItem(KEY)||"null");
    if(raw){
      const p={...DEFAULT,...raw,cfg:{...DEFAULT_CFG,...raw.cfg}};
      if(p.topic!=="capitals"&&p.topic!=="flags")p.topic="capitals";
      if(!QUIZ_LENS.includes(p.quizLen))p.quizLen=0;
      // the flag quiz belongs to the flags topic only
      p.cfg.kind=quizKindFor(p.topic,p.cfg.kind);
      return p;
    }
  }catch{/* ignore */}
  // a first drill of 10 cards and a first quiz of 10 without a clock; a whole continent is a lot for a first try
  return isNewPlayer()?{...DEFAULT,batch:"rand",quizLen:10,cfg:{...DEFAULT_CFG,timerOn:false}}:DEFAULT;
}
export function savePrefs(p:Prefs){try{localStorage.setItem(KEY,JSON.stringify(p))}catch{/* ignore */}}
