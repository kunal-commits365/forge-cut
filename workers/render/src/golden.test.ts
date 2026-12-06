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
