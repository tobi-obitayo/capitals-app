import {fireEvent,screen} from "@testing-library/react";

/** open the settings that sit under "More options" */
export const moreOptions=()=>fireEvent.click(screen.getByRole("button",{name:/^More options/}));
/** the ✕ of a running quiz: on the map bar, or on the window of a typing quiz */
export const askToLeave=()=>fireEvent.click(document.querySelector(".qh-close")??screen.getByRole("button",{name:"Close"}));
/** stop a quiz early and see the results */
export const endQuiz=()=>{askToLeave();fireEvent.click(screen.getByRole("button",{name:"See results"}))};
