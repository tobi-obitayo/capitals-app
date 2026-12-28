import {useId,useRef} from "react";
import {LEVEL,useBack} from "../back";
import {Button} from "./ui/button";
import {closedByFor,useDialogElement,useModalDialog} from "./useModalDialog";

interface Props{
  answered:number;
  total:number;
  onKeep:()=>void;
  /** end here: the results of what was answered, saved like any other quiz */
  onResults:()=>void;
  onLeave:()=>void;
}

/** what the ✕ of a running quiz opens (mounted only while open; the quiz stops its clock meanwhile) */
export function LeaveQuiz({answered,total,onKeep,onResults,onLeave}:Props){
  const titleId=useId(),descId=useId();
  const keepRef=useRef<HTMLButtonElement>(null);
  const {ref,setRef}=useDialogElement();
  // Esc, back and a tap outside all mean "keep going"
  useModalDialog(ref,{open:true,onClose:onKeep,dismissible:true,lightDismiss:true,initialFocus:()=>keepRef.current});
  useBack(true,onKeep,LEVEL.ask);
  return(
    <dialog ref={setRef} aria-labelledby={titleId} aria-describedby={descId}
      className="m-auto w-[calc(100%-2rem)] max-w-sm gap-5 rounded-2xl border border-border bg-background p-6 text-foreground shadow-lg outline-none open:grid backdrop:bg-black/50"
      {...({closedby:closedByFor(true,true)} as object)}>
      <div className="flex flex-col gap-2 text-center">
        <h2 id={titleId} className="m-0 text-xl leading-tight font-bold text-primary">Stop this quiz?</h2>
        <p id={descId} className="m-0 text-sm text-muted-foreground">You've answered {answered} of {total}. The clock is paused.</p>
      </div>
      <div className="flex flex-col gap-2">
        <Button ref={keepRef} type="button" className="h-12 w-full text-base" onClick={onKeep}>Keep going</Button>
        <Button type="button" variant="outline" className="h-12 w-full text-base text-primary" onClick={onResults}>See results</Button>
        <Button type="button" variant="ghost" className="h-11 w-full text-muted-foreground" onClick={onLeave}>Leave without saving</Button>
      </div>
    </dialog>
  );
}
