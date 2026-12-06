import {spawn} from 'node:child_process';
import {mkdtemp,writeFile,rm,stat} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {join,dirname,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {compileRender,TimelineSchema} from '@forgecut/shared';
import {connection as sql} from '@forgecut/backend/db';
import {download} from '@forgecut/backend/processing';
import {putObject} from '@forgecut/backend/storage';
import {ffmpegPath} from '../../ingest/src/binaries.js';
export async function encode(inputs:string[],graph:string,output:string,durationMs:number,progress:(ms:number)=>void,captionFiles:string[]=[]){
  output=resolve(output);inputs=inputs.map(path=>resolve(path));
  for(const [index,text] of captionFiles.entries())await writeFile(join(dirname(output),'caption-'+index+'.txt'),text);
  const script=output+'.graph';
  // Measure the edited mix, including ducking, before normalizing the export.
  const target='loudnorm=I=-14:TP=-1.5:LRA=11';
  if(graph.includes(target)){
    const analysis=graph.replace(target,target+':print_format=json')+';[outv]nullsink';
    await writeFile(script,analysis);
    const report=await new Promise<string>((resolve,reject)=>{
      const child=spawn(ffmpegPath!,['-nostdin','-hide_banner','-filter_complex_threads','2',...inputs.flatMap(path=>['-protocol_whitelist','file,pipe','-i',path]),'-filter_complex_script',script,'-map','[outa]','-f','null','-'],{cwd:dirname(output),windowsHide:true,stdio:['ignore','ignore','pipe']});
      const timeout=setTimeout(()=>child.kill('SIGKILL'),Math.max(120000,durationMs*8));
      let tail='';child.stderr.on('data',chunk=>{tail=(tail+chunk).slice(-16000);});
      child.on('error',error=>{clearTimeout(timeout);reject(error);});
      child.on('close',code=>{clearTimeout(timeout);if(code===0)resolve(tail);else reject(Error('Loudness measurement failed'));});
    });
    const stats=report.match(/\{[^{}]*"input_i"[^{}]*\}/)?.[0];
    if(!stats)throw Error('Missing loudness measurement');
    const measured=JSON.parse(stats);
    const values=['input_i','input_tp','input_lra','input_thresh','target_offset'].map(key=>Number(measured[key]));
    if(values.every(Number.isFinite)){
      const [i,tp,lra,threshold,offset]=values;
      graph=graph.replace(target,target+':measured_I='+i+':measured_TP='+tp+':measured_LRA='+lra+':measured_thresh='+threshold+':offset='+offset+':linear=true');
    }
  }
  await writeFile(script,graph);
  const args=['-nostdin','-v','error','-y','-filter_complex_threads','2',...inputs.flatMap(path=>['-protocol_whitelist','file,pipe','-i',path]),'-filter_complex_script',script,'-map','[outv]','-map','[outa]','-t',String(durationMs/1000),'-c:v','libx264','-threads','2','-preset','veryfast','-crf','20','-c:a','aac','-movflags','+faststart','-progress','pipe:1',output];
  await new Promise<void>((resolve,reject)=>{
    const child=spawn(ffmpegPath!,args,{cwd:dirname(output),windowsHide:true,shell:false,stdio:['ignore','pipe','pipe']});
    const timeout=setTimeout(()=>child.kill('SIGKILL'),Math.max(120000,durationMs*8));let buffer='';
    child.stdout.on('data',chunk=>{buffer+=chunk;const lines=buffer.split('\n');buffer=lines.pop()!;for(const line of lines)if(line.startsWith('out_time_us='))progress(Number(line.slice(12))/1000||0);});
    child.stderr.resume();child.on('error',e=>{clearTimeout(timeout);reject(e);});
    child.on('close',code=>{clearTimeout(timeout);if(code===0)resolve();else reject(Error('MP4 encoding failed'));});
  });
}
export async function render(id:string,stage:(pct:number,name:string,eta?:number)=>Promise<void>){
  const [job]=await sql`select project_id,snapshot from media_exports where id=${id}`;
  const timeline=TimelineSchema.parse(job.snapshot),dir=await mkdtemp(join(tmpdir(),'forge-render-'));
  try{
    await stage(1,'Loading originals');
    const ids=[...new Set(timeline.tracks.flatMap(t=>t.clips.map(c=>c.assetId)).filter((s):s is string=>!!s))];
    const inputs=[],paths=[];
    for(const assetId of ids){
      const [a]=await sql`select original_key,has_audio from assets where id=${assetId} and project_id=${job.project_id}`;
      if(!a)throw Error('Original unavailable');
      const path=join(dir,String(paths.length));await download(a.original_key,path);paths.push(path);inputs.push({id:assetId,hasAudio:a.has_audio});
    }
    const path=join(dir,'export.mp4'),start=Date.now();let elapsed=0;
    const tick=()=>stage(Math.min(98,Math.round(5+elapsed/timeline.durationMs*92)),'Rendering',elapsed?Math.max(0,Math.round((Date.now()-start)*(timeline.durationMs/elapsed-1)/1000)):undefined);
    await tick();let update=Promise.resolve();const timer=setInterval(()=>{update=update.then(tick).catch(()=>{});},1500);
    const captions:string[]=[];
    try{await encode(paths,compileRender(timeline,inputs,captions),path,timeline.durationMs,ms=>{elapsed=ms;},captions);}finally{clearInterval(timer);await update;}
    await stage(99,'Uploading MP4');const key='exports/'+job.project_id+'/'+id+'.mp4';
    await putObject(key,createReadStream(path),'video/mp4',(await stat(path)).size);
    await sql`update media_exports set object_key=${key} where id=${id}`;
  }finally{await rm(dir,{recursive:true,force:true});}
}
