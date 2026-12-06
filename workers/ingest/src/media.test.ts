import { expect,it } from 'vitest';
import { mkdtemp,writeFile,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { metadata,waveformPeaks } from './media.js';
it('checks container and duration instead of trusting filename',()=>{
  expect(()=>metadata({format:{duration:'10801',format_name:'mov'},streams:[{codec_type:'video',width:1920,height:1080}]},'a.mp4')).toThrow();
  expect(()=>metadata({format:{duration:'5',format_name:'hls'},streams:[{codec_type:'video',width:1920,height:1080}]},'a.mp4')).toThrow();
  expect(metadata({format:{duration:'5',format_name:'mov,mp4'},streams:[{codec_type:'video',width:1920,height:1080,avg_frame_rate:'30000/1001',codec_name:'h264'}]},'a.mp4')).toMatchObject({durationMs:5000,hasAudio:false});
});
it('produces peaks at 50ms including a partial final window',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'forgecut-waveform-test-'));
  try{
    const data=Buffer.alloc(401*4);data.writeFloatLE(-0.75,0);data.writeFloatLE(0.25,400*4);
    await writeFile(join(dir,'audio'),data);
    expect(await waveformPeaks(join(dir,'audio'))).toEqual({sampleRate:8000,intervalMs:50,peaks:[0.75,0.25]});
  }finally{await rm(dir,{recursive:true,force:true});}
});
