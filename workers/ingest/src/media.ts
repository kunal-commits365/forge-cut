import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { readFile,writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { MAX_DURATION_MS } from '@forgecut/shared';
import { ffmpegPath,ffprobePath } from './binaries.js';
export async function runBinary(binary:string,args:string[],timeout=30*60*1000):Promise<string> {
  return new Promise((resolve,reject)=>{
    const child=spawn(binary,args,{shell:false,windowsHide:true,stdio:['ignore','pipe','pipe']});
    let output='',size=0,settled=false;
    const timer=setTimeout(()=>{child.kill('SIGKILL');finish(new Error('Media processing timed out'));},timeout);
    function finish(error?:Error) {if(settled)return;settled=true;clearTimeout(timer);if(error)reject(error);else resolve(output);}
    child.stdout.on('data',(data:Buffer)=>{size+=data.length;if(size>2*1024*1024){child.kill('SIGKILL');finish(new Error('Media output limit exceeded'));}else output+=data.toString();});
    child.stderr.resume();
    child.on('error',()=>finish(new Error('Media binary unavailable')));
    child.on('close',code=>finish(code===0?undefined:new Error('Media conversion failed')));
  });
}
type Probe={format?:{duration?:string;format_name?:string};streams?:{codec_type?:string;width?:number;height?:number;codec_name?:string;avg_frame_rate?:string;duration?:string}[]};
export function metadata(probe:Probe,filename:string) {
  const stream=probe.streams?.find(s=>s.codec_type==='video');
  const durationMs=Math.round(Number(probe.format?.duration || stream?.duration)*1000);
  const names=probe.format?.format_name?.split(',') || [];
  const ext=filename.split('.').pop()?.toLowerCase();
  const validContainer=ext==='mp4'||ext==='mov'?names.includes('mov')||names.includes('mp4'):names.includes('matroska')||names.includes('webm');
  if(!validContainer || !stream?.width || !stream.height || !Number.isFinite(durationMs) || durationMs<=0 || durationMs>MAX_DURATION_MS)throw new Error('Unsupported video or duration exceeds 3 hours');
  if(stream.width>16384 || stream.height>16384)throw new Error('Video dimensions are too large');
  const [n,d]=(stream.avg_frame_rate || '0/1').split('/').map(Number);
  return {durationMs,width:stream.width,height:stream.height,fps:Number.isFinite(n/d)?n/d:0,codec:stream.codec_name || 'unknown',hasAudio:!!probe.streams?.some(s=>s.codec_type==='audio')};
}
export async function probeVideo(input:string,filename:string) {
  return metadata(JSON.parse(await runBinary(ffprobePath,['-v','error','-protocol_whitelist','file,pipe','-show_format','-show_streams','-of','json',input],60_000)),filename);
}
export async function waveformPeaks(path:string) {
  const peaks:number[]=[];let remainder=Buffer.alloc(0),peak=0,samples=0;
  for await(const chunk of createReadStream(path)) {
    const data=Buffer.concat([remainder,Buffer.from(chunk)]);let offset=0;
    for(;offset+4<=data.length;offset+=4) {
      const sample=data.readFloatLE(offset);peak=Math.max(peak,Number.isFinite(sample)?Math.min(1,Math.abs(sample)):0);
      if(++samples===400){peaks.push(Number(peak.toFixed(4)));peak=0;samples=0;}
    }
    remainder=data.subarray(offset);
  }
  if(samples)peaks.push(Number(peak.toFixed(4)));
  return {sampleRate:8000,intervalMs:50,peaks};
}
export async function buildMedia(input:string,directory:string,info:ReturnType<typeof metadata>,stage:(pct:number,name:string)=>Promise<void>) {
  if(!ffmpegPath)throw new Error('FFmpeg binary unavailable');
  const proxy=join(directory,'proxy.mp4'),poster=join(directory,'poster.jpg'),sprite=join(directory,'sprite.jpg'),waveform=join(directory,'waveform.json');
  // Fixed, reviewed argument arrays. No shell, user-supplied filters, or AI command execution.
  await stage(25,'Creating 720p proxy');
  await runBinary(ffmpegPath,['-nostdin','-y','-v','error','-protocol_whitelist','file,pipe','-i',input,'-map','0:v:0','-map','0:a:0?','-vf','scale=1280:720:force_original_aspect_ratio=decrease:force_divisible_by=2','-c:v','libx264','-preset','veryfast','-crf','23','-pix_fmt','yuv420p','-c:a','aac','-b:a','128k','-movflags','+faststart',proxy]);
  await stage(65,'Creating poster and thumbnail sprite');
  await runBinary(ffmpegPath,['-nostdin','-y','-v','error','-protocol_whitelist','file,pipe','-i',proxy,'-frames:v','1',poster]);
  const spriteFilter=`fps=100/${info.durationMs/1000},scale=160:90:force_original_aspect_ratio=decrease,pad=160:90:(ow-iw)/2:(oh-ih)/2,tile=10x10`;
  await runBinary(ffmpegPath,['-nostdin','-y','-v','error','-protocol_whitelist','file,pipe','-i',proxy,'-vf',spriteFilter,'-frames:v','1',sprite]);
  await stage(80,'Generating waveform');
  let peaks:{sampleRate:number;intervalMs:number;peaks:number[]}={sampleRate:8000,intervalMs:50,peaks:[]};
  if(info.hasAudio){
    const pcm=join(directory,'audio.f32');
    await runBinary(ffmpegPath,['-nostdin','-y','-v','error','-protocol_whitelist','file,pipe','-i',input,'-vn','-map','0:a:0','-ac','1','-ar','8000','-f','f32le',pcm]);
    peaks=await waveformPeaks(pcm);
  }
  await writeFile(waveform,JSON.stringify(peaks));
  // Ensure image generation produced actual output even on unusual frame timings.
  if(!(await readFile(sprite)).length)throw new Error('Thumbnail generation failed');
  return {proxy,poster,sprite,waveform};
}

