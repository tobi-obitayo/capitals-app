import {track} from "@vercel/analytics";
import {getSettings} from "./sets";

/**
 * Anonymous usage counts for the daily, sent to Vercel Analytics (already on the page through <Analytics/>).
 * Only the puzzle number, score and share method: nothing about the player. Custom events are recorded on
 * Vercel's paid plans; elsewhere (and on the dev server) the call does nothing. Switching off "Compare anonymously" stops these too.
 */
type DailyEvent=
  |{name:"daily_start";day:number}
  |{name:"daily_complete";day:number;score:number;passed:number}
  |{name:"daily_share";day:number;method:"share_sheet"|"clipboard"};

export function trackDaily({name,...props}:DailyEvent){
  if(getSettings().compareOff)return;
  try{track(name,props)}catch{/* never let analytics break the game */}
}
