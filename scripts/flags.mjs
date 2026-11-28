#!/usr/bin/env node
/**
 * Copies the flags we drill from the `flag-icons` package into src/assets/flags/<code>.svg, optimised with SVGO.
 * Only the codes listed in src/flagcodes.json are copied, so the app never ships the whole 4 MB package.
 * Run `npm run flags` after changing the list. The copied files are committed; nothing is read from node_modules at build time.
 */
import {mkdir,readFile,readdir,rm,writeFile} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {optimize} from "svgo";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const src=path.join(root,"node_modules/flag-icons/flags/4x3");
const out=path.join(root,"src/assets/flags");
const codes=JSON.parse(await readFile(path.join(root,"src/flagcodes.json"),"utf8"));

await mkdir(out,{recursive:true});
for(const f of await readdir(out))if(f.endsWith(".svg"))await rm(path.join(out,f));

const unique=[...new Set(Object.values(codes))].sort();
let before=0,after=0;
for(const code of unique){
  const from=path.join(src,code+".svg");
  const raw=await readFile(from,"utf8");
  // preset-default keeps the viewBox (needed so the flag scales); the 4:3 box and sizing come from CSS
  const res=optimize(raw,{path:from,multipass:true,plugins:["preset-default"]});
  await writeFile(path.join(out,code+".svg"),res.data);
  before+=raw.length;after+=res.data.length;
}
console.log(`${unique.length} flags, ${(before/1024).toFixed(0)} KB -> ${(after/1024).toFixed(0)} KB`);
