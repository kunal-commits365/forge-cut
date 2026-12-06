import {beforeAll,afterAll,it,expect} from 'vitest';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {compileRender,createEmptyTimeline,applyOperation,type Timeline,type Clip} from '@forgecut/shared';
import {runBinary} from '../../ingest/src/media.js';
import {ffmpegPath,ffprobePath} from '../../ingest/src/binaries.js';
import {encode} from './encode.js';
let dir:string;
beforeAll(async()=>{dir=await mkdtemp(join(tmpdir(),'forge-golden-'));
  for(const color of ['red','blue'])await runBinary(ffmpegPath!,['-v','error','-f','lavfi','-i','color=c='+color+':s=160x90:r=30:d=1','-f','lavfi','-i','sine=frequency=440:duration=1',...(color==='red'?['-vf',"drawbox=color=lime:t=fill:enable='gte(t,0.75)'"]:[]),'-c:v','libx264','-c:a','aac',join(dir,color+'.mp4')]);
},60000);
afterAll(async()=>{if(dir)await rm(dir,{recursive:true,force:true});});
function clip(id:string,asset:string,startMs:number,endMs:number,trackId='video-1'):Clip{return {id,assetId:asset,trackId,name:id,startMs,endMs,sourceStartMs:0,sourceEndMs:endMs-startMs,speed:1,volume:1,opacity:1,kind:'video',origin:'upload'};}
const red=clip('a','red',0,500),blue=clip('b','blue',500,1000);
type Sample=[number,'red'|'blue'|'green'|'black'];
const fixtures:{name:string;clips:Clip[];samples:Sample[];mute?:boolean}[]=[
  {name:'trimmed source',clips:[{...red,sourceStartMs:500,sourceEndMs:1000}],samples:[[100,'red'],[400,'green']]},
  {name:'hard cut',clips:[red,blue],samples:[[200,'red'],[700,'blue']]},
  {name:'leading gap',clips:[blue],samples:[[200,'black'],[700,'blue']]},
  {name:'upper video layer',clips:[{...red,endMs:1000,sourceEndMs:1000},{...blue,startMs:200,endMs:700,trackId:'video-2'}],samples:[[100,'red'],[400,'blue'],[800,'green']]},
  {name:'double speed muted',clips:[{...blue,startMs:0,endMs:500,sourceEndMs:1000,speed:2}],mute:true,samples:[[300,'blue']]},
];
for(const f of fixtures)it(f.name,async()=>{
  let t:Timeline=applyOperation(createEmptyTimeline('gold',{title:f.name,fps:30,aspectRatio:'16:9'}),{type:'OPEN_TRACKS'});
  for(const c of f.clips)t=applyOperation(t,{type:'ADD_CLIP',clip:c});
  if(f.mute)t.tracks[0].muted=true;
  const graph=compileRender(t,['red','blue'].map(id=>({id,hasAudio:true}))),out=join(dir,f.name+'.mp4');
  await encode(['red','blue'].map(c=>join(dir,c+'.mp4')),graph,out,t.durationMs,()=>{});
  const metadata=JSON.parse(await runBinary(ffprobePath,['-v','error','-show_streams','-show_format','-of','json',out]));
  expect(Math.abs(Number(metadata.format.duration)*1000-t.durationMs)).toBeLessThanOrEqual(100);
  expect(metadata.streams[0]).toMatchObject({width:1920,height:1080,codec_name:'h264'});
  const pcm=out+'.pcm';await runBinary(ffmpegPath!,['-v','error','-i',out,'-vn','-ac','1','-ar','8000','-f','s16le',pcm]);
  const audio=await readFile(pcm);let peak=0;for(let i=0;i<audio.length;i+=2)peak=Math.max(peak,Math.abs(audio.readInt16LE(i)));expect(peak>100).toBe(!f.mute);
  for(const [ms,color] of f.samples){
    const path=out+ms+'.rgb';await runBinary(ffmpegPath!,['-v','error','-ss',String(ms/1000),'-i',out,'-frames:v','1','-vf','scale=1:1','-pix_fmt','rgb24','-f','rawvideo',path]);
    const [r,g,b]=await readFile(path);expect(r>150?'red':b>150?'blue':g>150?'green':'black').toBe(color);
  }
},90000);
it('burns the timed word and applies the same monochrome RGB transform used in preview',async()=>{
  const {captionLines,gradeMatrix}=await import('@forgecut/shared');
  let timeline=applyOperation(createEmptyTimeline('looks',{title:'Looks',fps:30,aspectRatio:'16:9'}),{type:'OPEN_TRACKS'});
  const shot={...blue,startMs:0,endMs:1000,sourceEndMs:1000,filter:{type:'preset' as const,id:'bw',intensity:1}};
  timeline=applyOperation(timeline,{type:'ADD_CLIP',clip:shot});
  timeline=applyOperation(timeline,{type:'SET_CAPTIONS',clips:captionLines(shot,[{word:'EDITED',startMs:300,endMs:600}],'hormozi',()=>'line')});
  const texts:string[]=[],file=join(dir,'looks.mp4');
  await encode([join(dir,'blue.mp4')],compileRender(timeline,[{id:'blue',hasAudio:true}],texts),file,1000,()=>{},texts);
  const raw=file+'.rgb';
  await runBinary(ffmpegPath!,['-v','error','-i',file,'-vf','crop=400:120:760:870,scale=100:30','-pix_fmt','rgb24','-f','rawvideo',raw]);
  const pixels=await readFile(raw),frameSize=100*30*3,activeTimes:number[]=[];
  const expected=255*gradeMatrix(shot.filter)![2];
  for(let i=0;i<pixels.length;i+=frameSize){
    for(let ch=0;ch<3;ch++)expect(Math.abs(pixels[i+ch]-expected)).toBeLessThan(7);
    let highlighted=0;for(let j=i;j<i+frameSize;j+=3)if(pixels[j]>160&&pixels[j+1]>150&&pixels[j+2]<130)highlighted++;
    if(highlighted>5)activeTimes.push(i/frameSize*1000/30);
  }
  expect(Math.abs(activeTimes[0]-300)).toBeLessThanOrEqual(80);
  expect(Math.abs(activeTimes.at(-1)!+1000/30-600)).toBeLessThanOrEqual(80);
},90000);
it('ducks music only during mapped speech and measures the normalized master',async()=>{
  const music=join(dir,'tone.wav');
  await runBinary(ffmpegPath!,['-v','error','-f','lavfi','-i','sine=frequency=330:duration=6',music]);
  let t=applyOperation(createEmptyTimeline('mix',{title:'Mix',fps:30,aspectRatio:'16:9'}),{type:'OPEN_TRACKS'});
  const speaker={...red,startMs:2000,endMs:3000,sourceStartMs:0,sourceEndMs:1000};
  t=applyOperation(t,{type:'ADD_CLIP',clip:speaker});
  t=applyOperation(t,{type:'ADD_CLIP',clip:{...clip('music','tone',0,6000,'music-1'),kind:'audio'}});
  t=applyOperation(t,{type:'DUCK_MUSIC',enabled:true,speech:{red:[{startMs:0,endMs:1000}]}});
  t=applyOperation(t,{type:'NORMALIZE_LOUDNESS',enabled:true});
  const file=join(dir,'mixed.mp4'),pcm=file+'.pcm';
  await encode([join(dir,'red.mp4'),music],compileRender(t,[{id:'red',hasAudio:true},{id:'tone',hasAudio:true}]),file,6000,()=>{});
  await runBinary(ffmpegPath!,['-v','error','-i',file,'-vn','-ac','1','-ar','8000','-f','s16le',pcm]);
  const bytes=await readFile(pcm);
  function amplitude(second:number){
    let re=0,im=0;for(let i=0;i<2000;i++){const sample=bytes.readInt16LE(2*(second*8000+i));const phase=2*Math.PI*330*i/8000;re+=sample*Math.cos(phase);im+=sample*Math.sin(phase);}return Math.hypot(re,im);
  }
  expect(amplitude(2.5)/amplitude(1)).toBeCloseTo(.2,1);
  expect(amplitude(4)/amplitude(1)).toBeCloseTo(1,1);
  const {execFile}=await import('node:child_process');
  const {promisify}=await import('node:util');
  const {stderr}=await promisify(execFile)(ffmpegPath!,['-nostdin','-i',file,'-vn','-af','loudnorm=print_format=json','-f','null','-']);
  const measured=JSON.parse(stderr.match(/\{[^{}]*"input_i"[^{}]*\}/)![0]);
  expect(Math.abs(Number(measured.input_i)+14)).toBeLessThanOrEqual(1);
},90000);
