import {remainingSegments} from './segments.js';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {connection as sql} from '@forgecut/backend/db';
import {download} from '@forgecut/backend/processing';
import {ffmpegPath} from '../../ingest/src/binaries.js';
import {runBinary} from '../../ingest/src/media.js';
export type Span={startMs:number;endMs:number};
export function detectSilences(samples:Buffer,offset:number){
  const silences:Span[]=[];let start=-1;
  for(let i=0;i<=samples.length;i+=640){
    const stop=Math.min(i+640,samples.length);let power=0;
    for(let j=i;j+1<stop;j+=2)power+=(samples.readInt16LE(j)/32768)**2;
    const quiet=stop>i&&power/((stop-i)/2)<10**(-35/10);
    if(quiet&&start<0)start=i;
    if(!quiet&&start>=0){silences.push({startMs:offset+start/32,endMs:offset+i/32});start=-1;}
  }
  if(start>=0)silences.push({startMs:offset+start/32,endMs:offset+samples.length/32});
  return silences;
}
interface ProviderWord {word:string;punctuated_word?:string;start:number;end:number;speaker?:number}
async function transcribe(audio:Buffer,offset:number){
  const key=process.env.DEEPGRAM_API_KEY;if(!key)throw Error('Transcription needs DEEPGRAM_API_KEY');
  const response=await fetch('https://api.deepgram.com/v1/listen?model=nova-2&detect_language=true&punctuate=true&diarize=true&encoding=linear16&sample_rate=16000&channels=1',{method:'POST',headers:{Authorization:'Token '+key,'Content-Type':'application/octet-stream'},body:new Uint8Array(audio),signal:AbortSignal.timeout(240000)});
  if(!response.ok)throw Error('Deepgram transcription failed (HTTP '+response.status+')');
  const data=await response.json() as {results:{channels:{detected_language?:string;alternatives:{words:ProviderWord[]}[]}[]}};
  const channel=data.results.channels[0];
  return {language:channel.detected_language??null,words:channel.alternatives[0].words.map((w:ProviderWord)=>({word:w.punctuated_word||w.word,startMs:offset+Math.round(w.start*1000),endMs:offset+Math.round(w.end*1000),speaker:w.speaker??null}))};
}
export async function analyze(id:string,stage:(pct:number,label:string)=>Promise<void>){
  const [asset]=await sql`select proxy_key,duration_ms,has_audio from assets where id=${id}`;
  const dir=await mkdtemp(join(tmpdir(),'forge-index-')),source=join(dir,'proxy.mp4');
  try{
    await stage(1,'Loading proxy');await download(asset.proxy_key,source);
    const done=new Set((await sql`select segment from index_segments where asset_id=${id}`).map(r=>r.segment));
    const count=Math.ceil(asset.duration_ms/600000);let completed=done.size;
    async function segment(i:number){
      const offset=i*600000,seconds=Math.min(600,(asset.duration_ms-offset)/1000);
      const args=['-nostdin','-v','error','-ss',String(offset/1000),'-t',String(seconds),'-i',source];
      const metadata=await runBinary(ffmpegPath!,[...args,'-an','-vf',"scale=160:-2,select='gt(scene,0.3)',metadata=mode=print:file=-",'-f','null','-']);
      const cuts=Array.from(metadata.matchAll(/pts_time:([\d.]+)/g),m=>offset+Math.round(Number(m[1])*1000));
      let result:Awaited<ReturnType<typeof transcribe>>={language:null,words:[]};let silences:Span[]=[];
      if(asset.has_audio){
        const path=join(dir,i+'.pcm');await runBinary(ffmpegPath!,[...args,'-vn','-ac','1','-ar','16000','-f','s16le',path]);
        const audio=await readFile(path);silences=detectSilences(audio,offset);result=await transcribe(audio,offset);await rm(path);
      }
      await sql`insert into index_segments(asset_id,segment,payload) values(${id},${i},${JSON.stringify({...result,silences,cuts})}::jsonb) on conflict do nothing`;
      await stage(Math.round(++completed/count*98),'Indexed segment '+completed+' of '+count);
    }
    await remainingSegments(asset.duration_ms,done,segment);
  }finally{await rm(dir,{recursive:true,force:true});}
}
