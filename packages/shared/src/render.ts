import {speechOnTimeline,duckGain} from './soundtrack.js';
import {captionCues,gradeMatrix} from './looks.js';
import type {Timeline} from './timeline.js';
export interface RenderInput {id:string;hasAudio:boolean}
const seconds=(ms:number)=>Number((ms/1000).toFixed(6));
function tempo(speed:number){
  const stages:string[]=[];
  while(speed>2){stages.push('atempo=2');speed/=2;}
  while(speed<0.5){stages.push('atempo=0.5');speed*=2;}
  return [...stages,'atempo='+speed].join(',');
}
// Inputs are local files supplied separately. Only numeric timeline values enter this graph.
export function compileRender(t:Timeline,inputs:RenderInput[],captionFiles?:string[]){
  if(!t.durationMs)throw Error('Add media before exporting');
  const [w,h]=t.aspectRatio==='16:9'?[1920,1080]:t.aspectRatio==='9:16'?[1080,1920]:[1080,1080];
  const duration=seconds(t.durationMs);
  const graph=['color=c=black:s='+w+'x'+h+':r='+t.fps+':d='+duration+'[v0]','anullsrc=r=48000:cl=stereo,atrim=duration='+duration+'[a0]'];
  const speech=t.duckMusic?speechOnTimeline(t):[];
  let video=0,audio=0;
  for(const track of t.tracks)for(const c of track.clips){
    if(track.type==='caption' && c.text)continue;
    const i=inputs.findIndex(a=>a.id===c.assetId);
    if(i<0)throw Error('Missing media for '+c.name);
    const range='start='+seconds(c.sourceStartMs)+':end='+seconds(c.sourceEndMs);
    if(track.visible&&track.type==='video'){
      const matrix=gradeMatrix(c.filter);
      const grade=matrix?',format=gbrp,colorchannelmixer='+matrix.map((v,k)=>['rr','rg','rb','gr','gg','gb','br','bg','bb'][k]+'='+v).join(':'):'';
      graph.push('['+i+':v]trim='+range+',setpts=(PTS-STARTPTS)/'+c.speed+'+'+seconds(c.startMs)+'/TB'+grade+',scale='+w+':'+h+':force_original_aspect_ratio=decrease,pad='+w+':'+h+':(ow-iw)/2:(oh-ih)/2,setsar=1[layer'+video+']');
      graph.push('[v'+video+'][layer'+video+']overlay=eof_action=pass:repeatlast=0:enable=\'gte(t,'+seconds(c.startMs)+')*lt(t,'+seconds(c.endMs)+')\'[v'+(++video)+']');
    }
    if(!track.muted&&c.volume&&inputs[i].hasAudio){
      const spans=track.type==='music'?speech.filter(s=>s.endMs>c.startMs&&s.startMs<c.endMs):[];
      const active=spans.map(s=>'gte(t,'+seconds(s.startMs-c.startMs)+')*lt(t,'+seconds(s.endMs-c.startMs)+')').join('+');
      const gain=active?"'if("+active+","+c.volume*duckGain+","+c.volume+")':eval=frame":String(c.volume);
      graph.push('['+i+':a]atrim='+range+',asetpts=PTS-STARTPTS,'+tempo(c.speed)+',volume='+gain+',aresample=48000,adelay='+Math.round(c.startMs)+':all=1[a'+(++audio)+']');
    }
  }
  for(const track of t.tracks.filter(t=>t.type==='caption'&&t.visible))for(const clip of track.clips){
    if(!clip.text)continue;
    for(const cue of captionCues(clip)){
      if(!captionFiles)throw Error('Caption text files required');
      const index=captionFiles.push(cue.label)-1;
      const color=/^#[0-9a-f]{6}$/i.test(cue.color)?cue.color.slice(1):'ffffff';
      graph.push(`[v${video}]drawtext=textfile=caption-${index}.txt:expansion=none:font='${cue.bold?'Arial Bold':'Arial'}':fontsize=${Math.max(1,cue.size*h/t.height)}:fontcolor=0x${color}:borderw=2:bordercolor=black:x=w*${cue.x}-tw/2:y=h*${cue.y}-th/2:enable='gte(t,${seconds(cue.start)})*lt(t,${seconds(cue.end)})'[v${++video}]`);
    }
  }
  graph.push('[v'+video+']format=yuv420p[outv]');
  graph.push(Array.from({length:audio+1},(_,i)=>'[a'+i+']').join('')+'amix=inputs='+(audio+1)+':normalize=0:duration=first'+(t.normalizeLoudness?',loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000':'')+'[outa]');
  return graph.join(';\n');
}
