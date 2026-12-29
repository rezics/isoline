// Offline map queries use the same rules as the browser, including historical releases.
import {readFileSync,existsSync} from "node:fs";
import {resolve as path} from "node:path";
import {fileURLToPath} from "node:url";
import {createHash} from "node:crypto";
import {parseArgs} from "node:util";
import {database,resolve,report,history,milestone,audiences} from "../src/engine.ts";
const root=fileURLToPath(new URL("../",import.meta.url));
const published=path(root,"public/data");
const pending=path(root,".isoline");
const hash=(blob)=>createHash("sha256").update(blob).digest("hex");
function read(dir,kind,key){
 if(!/^[a-f0-9]{64}$/.test(key))throw Error("Pass a full release hash");
 const bytes=readFileSync(path(dir,kind,key+".json"));
 if(hash(bytes)!==key)throw Error("Corrupt "+kind+" object "+key);
 return JSON.parse(bytes);
}
function query(){
 const {values:opt,positionals:[command,value]}=parseArgs({allowPositionals:true,options:{
  release:{type:"string"},at:{type:"string"},system:{type:"string"},map:{type:"string"},
  measured:{type:"boolean"},timeline:{type:"boolean"},reference:{type:"string"},target:{type:"string"},missing:{type:"boolean"},search:{type:"string"},
 }});
 const release=opt.release??JSON.parse(readFileSync(path(published,"latest.json"),"utf8")).release;
 const dir=existsSync(path(published,"releases",release+".json"))?published:pending;
 const m=read(dir,"releases",release);
 if(m.schema!==2)throw Error("Map queries require a version 2 release");
 const maps=m.maps.map(ref=>read(dir,"parts",ref.hash));
 const db=database(maps,read(dir,"parts",m.observations.hash));
 const date=opt.at||m.to;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||new Date(date).toISOString().slice(0,10)!==date)throw Error("Expected a valid YYYY-MM-DD");
 const family=opt.reference||((value==="professions"||value?.startsWith("professions/"))?"work":"raw");
 if(!["raw","mean","p50","p90","ratio",...audiences].includes(family))throw Error("Invalid reference");
 const filters={date,system:opt.system||"",strict:!!opt.measured,family,...(opt.timeline?{timeline:true}:{})};
 const target=opt.map??(['explain','diff','history'].includes(command)?undefined:value);
 const selected=target?maps.filter(item=>item.id===target):maps;
 if(!selected.length)throw Error("Unknown map");
 const common={ok:true,release,filters};
 if(command==="list")return {...common,maps:selected.map(({id,name,metric,source,cells})=>({id,name,metric,source,count:cells.length}))};
 if(command==="match"){
  const terms=(opt.search||"").toLowerCase().split(/\s+/);
  const cells=[];
  for(const map of selected)for(const c of map.cells){
   const id=map.id+"/"+c.id;
   const record=[id,c.label,c.detail,c.group].join(" ").toLowerCase();
   if(!terms.every(t=>record.includes(t)))continue;
   if(opt.target&&!c.links?.includes(opt.target)&&c.direct!==opt.target&&c.series!==opt.target)continue;
   cells.push({id,name:c.label,group:c.group,detail:c.detail,links:c.links??[],direct:c.direct,series:c.series});
  }
  return {...common,cells};
 }
 if(command==="coverage")return {...common,maps:selected.map(item=>report(item,db,filters))};
 if(command==="estimate"){
  const cells=[];
  for(const map of selected)for(const cell of map.cells){
   const key=map.id+"/"+cell.id;
   const item=resolve(db,db.get(key),filters);
   if(item.status==="measured"||(!opt.missing&&item.status==="unknown"))continue;
   cells.push({key,status:item.status,estimate:item.score,range:item.range,donors:item.samples.length});
  }
  return {...common,cells};
 }
 if(command==="diff"){
  const before=read(existsSync(path(published,"releases",value+".json"))?published:pending,"releases",value);
  const changes=[...new Set([...m.maps,...(before.maps??[])].map(r=>r.id))].map(id=>({id,before:before.maps?.find(r=>r.id===id)?.hash,after:m.maps.find(r=>r.id===id)?.hash})).filter(c=>c.before!==c.after);
  return {...common,previous:value,changedMaps:changes,observationsChanged:before.observations?.hash!==m.observations.hash,evidenceChanged:before.atlas.hash!==m.atlas.hash};
 }
 const row=db.get(value);
 if(!row)throw Error("Use a map/cell ID from ./isoline match");
 if(command==="history")return {...common,cell:value,label:row.cell.label,points:history(db,row,filters)};
 const answer=resolve(db,row,filters);
 const {human,population,humanN,humanUrl,humanRef,unitMax}=row.cell;
 return {...common,cell:value,label:row.cell.label,source:row.map.source,metric:row.map.metric,...answer,
  ...(row.cell.opponent?{opponent:row.cell.opponent,milestone:milestone(row.cell,filters)??null}:{}),
  ...(human||row.cell.opponent?{human,population,humanN,humanUrl,humanRef,unitMax,detail:row.cell.detail}:{}),
  samples:answer.samples.map(s=>({...s,source:s.event.url??db.get(s.key)?.map.source,credit:db.get(s.key)?.map.credit}))};
}
try{console.log(JSON.stringify(query()))}catch(e){console.log(JSON.stringify({ok:false,error:e.message}));process.exitCode=1}
