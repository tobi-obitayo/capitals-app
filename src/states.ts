import type {Country} from "./data";

/**
 * The 50 US states and their capitals, for the "United States" extra.
 * They use the Country shape so every drill and quiz works on them, but they are never part of ALL or dataByName:
 * Georgia is both a state and a country. Look one up with `itemByName(scope, name)` (sets.ts).
 */
const S=(k:string,c:string,r:string,ac:string[]=[]):Country=>({k,c,ak:[],ac,r,cn:"North America",tier:"un"});

export const STATES:Country[]=[
  S("Connecticut","Hartford","Northeast"),S("Maine","Augusta","Northeast"),S("Massachusetts","Boston","Northeast"),
  S("New Hampshire","Concord","Northeast"),S("New Jersey","Trenton","Northeast"),S("New York","Albany","Northeast"),
  S("Pennsylvania","Harrisburg","Northeast"),S("Rhode Island","Providence","Northeast"),S("Vermont","Montpelier","Northeast"),

  S("Illinois","Springfield","Midwest"),S("Indiana","Indianapolis","Midwest"),S("Iowa","Des Moines","Midwest"),
  S("Kansas","Topeka","Midwest"),S("Michigan","Lansing","Midwest"),S("Minnesota","Saint Paul","Midwest",["St. Paul"]),
  S("Missouri","Jefferson City","Midwest"),S("Nebraska","Lincoln","Midwest"),S("North Dakota","Bismarck","Midwest"),
  S("Ohio","Columbus","Midwest"),S("South Dakota","Pierre","Midwest"),S("Wisconsin","Madison","Midwest"),

  S("Alabama","Montgomery","South"),S("Arkansas","Little Rock","South"),S("Delaware","Dover","South"),
  S("Florida","Tallahassee","South"),S("Georgia","Atlanta","South"),S("Kentucky","Frankfort","South"),
  S("Louisiana","Baton Rouge","South"),S("Maryland","Annapolis","South"),S("Mississippi","Jackson","South"),
  S("North Carolina","Raleigh","South"),S("Oklahoma","Oklahoma City","South"),S("South Carolina","Columbia","South"),
  S("Tennessee","Nashville","South"),S("Texas","Austin","South"),S("Virginia","Richmond","South"),
  S("West Virginia","Charleston","South"),

  S("Alaska","Juneau","West"),S("Arizona","Phoenix","West"),S("California","Sacramento","West"),
  S("Colorado","Denver","West"),S("Hawaii","Honolulu","West"),S("Idaho","Boise","West"),
  S("Montana","Helena","West"),S("Nevada","Carson City","West"),S("New Mexico","Santa Fe","West"),
  S("Oregon","Salem","West"),S("Utah","Salt Lake City","West"),S("Washington","Olympia","West"),
  S("Wyoming","Cheyenne","West"),
];
export const stateByName:Record<string,Country>=Object.fromEntries(STATES.map(s=>[s.k,s]));
