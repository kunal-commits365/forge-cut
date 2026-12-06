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
export function compileRender(t:Timeline,inputs:RenderInput[]){
  if(!t.durationMs)throw Error('Add media before exporting');
  const [w,h]=t.aspectRatio==='16:9'?[1920,1080]:t.aspectRatio==='9:16'?[1080,1920]:[1080,1080];
  const duration=seconds(t.durationMs);
  const graph=['color=c=black:s='+w+'x'+h+':r='+t.fps+':d='+duration+'[v0]','anullsrc=r=48000:cl=stereo,atrim=duration='+duration+'[a0]'];
  let video=0,audio=0;
  for(const track of t.tracks)for(const c of track.clips){
    const i=inputs.findIndex(a=>a.id===c.assetId);
    if(i<0)throw Error('Missing media for '+c.name);
    const range='start='+seconds(c.sourceStartMs)+':end='+seconds(c.sourceEndMs);
    if(track.visible&&track.type==='video'){
      graph.push('['+i+':v]trim='+range+',setpts=(PTS-STARTPTS)/'+c.speed+'+'+seconds(c.startMs)+'/TB,scale='+w+':'+h+':force_original_aspect_ratio=decrease,pad='+w+':'+h+':(ow-iw)/2:(oh-ih)/2,setsar=1[layer'+video+']');
      graph.push('[v'+video+'][layer'+video+']overlay=eof_action=pass:repeatlast=0:enable=\'gte(t,'+seconds(c.startMs)+')*lt(t,'+seconds(c.endMs)+')\'[v'+(++video)+']');
    }
    if(!track.muted&&c.volume&&inputs[i].hasAudio){
      graph.push('['+i+':a]atrim='+range+',asetpts=PTS-STARTPTS,'+tempo(c.speed)+',volume='+c.volume+',aresample=48000,adelay='+Math.round(c.startMs)+':all=1[a'+(++audio)+']');
    }
  }
  graph.push('[v'+video+']format=yuv420p[outv]');
  graph.push(Array.from({length:audio+1},(_,i)=>'[a'+i+']').join('')+'amix=inputs='+(audio+1)+':normalize=0:duration=first[outa]');
  return graph.join(';\n');
}
