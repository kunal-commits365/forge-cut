import {TimelineOpSchema,type TimelineOp} from './ops.js';
import type {Span} from './soundtrack.js';
import type { Clip, Filter, Timeline, Track } from './timeline.js';
export type Edit =
  | { type:'BATCH'; operations:Edit[] }
  | { type:'SET_CAPTIONS'; clips:Clip[] }
  | { type:'GRADE_CLIP'; clipId:string; filter:Filter }
  | {type:'INSERT_STOCK'; op:Extract<TimelineOp,{type:'INSERT_BROLL'}>; clipId:string; assetDuration:number; name:string}
  | {type:'DUCK_MUSIC'; enabled:boolean; speech:Record<string,Span[]>}
  | {type:'NORMALIZE_LOUDNESS'; enabled:boolean}
  | { type:'OPEN_TRACKS' }
  | { type:'RESTORE'; snapshot:Timeline }
  | { type:'ADD_CLIP'; clip:Clip }
  | { type:'TRIM_CLIP'; clipId:string; newStartMs?:number; newEndMs?:number }
  | { type:'SPLIT_CLIP'; clipId:string; atMs:number; rightId:string }
  | { type:'DELETE_CLIP'; clipId:string }
  | { type:'MOVE_CLIP'; clipId:string; toTrackId:string; toStartMs:number };
export function applyOperation(timeline:Timeline, op:Edit):Timeline {
  if(op.type==='BATCH')return op.operations.reduce(applyOperation,timeline);
  if(op.type==='RESTORE') return op.snapshot;
  if(op.type==='NORMALIZE_LOUDNESS')return {...timeline,normalizeLoudness:op.enabled};
  if(op.type==='DUCK_MUSIC')return {...timeline,duckMusic:op.enabled,tracks:timeline.tracks.map(t=>({...t,clips:t.clips.map(c=>
    c.assetId && Object.hasOwn(op.speech,c.assetId)?{...c,speech:op.speech[c.assetId]}:c)}))};
  if(op.type==='INSERT_STOCK'){
    const insert=op.op;TimelineOpSchema.parse(insert);
    if(insert.atMs+insert.durationMs>timeline.durationMs||insert.sourceStartMs+insert.durationMs>op.assetDuration)throw Error('B-roll extends beyond available footage');
    return applyOperation(timeline,{type:'ADD_CLIP',clip:{id:op.clipId,assetId:insert.assetId,trackId:insert.trackId,name:op.name,
      startMs:insert.atMs,endMs:insert.atMs+insert.durationMs,sourceStartMs:insert.sourceStartMs,sourceEndMs:insert.sourceStartMs+insert.durationMs,
      speed:1,opacity:1,volume:0,kind:'video',origin:'user'}});
  }
  let tracks:Track[]=timeline.tracks;
  if(op.type==='SET_CAPTIONS'){
    const existing=tracks.find(t=>t.id==='caption-1');
    if(existing&&(existing.locked||existing.type!=='caption'))throw Error('Captions track unavailable');
    const clips=[...op.clips].sort((a,b)=>a.startMs-b.startMs);
    if(clips.some((c,i)=>!c.text||c.trackId!=='caption-1'||c.startMs<0||c.endMs<=c.startMs||(i>0&&clips[i-1].endMs>c.startMs)))throw Error('Caption lines must have distinct, positive time ranges');
    const track:Track=existing??{id:'caption-1',type:'caption',name:'Captions',order:tracks.length+1,visible:true,locked:false,muted:false,clips:[]};
    tracks=existing?tracks.map(t=>t===existing?{...track,clips}:t):[...tracks,{...track,clips}];
  }else if(op.type==='OPEN_TRACKS'){
    tracks=[...tracks];
    for(const [id,name,type] of [['video-1','V1','video'],['video-2','V2','video'],['audio-1','A1','audio'],['music-1','Music','music']] as const){
      if(!tracks.some(t=>t.id===id)) tracks.push({id,name,type,order:tracks.length+1,visible:true,locked:false,muted:false,clips:[]});
    }
  } else {
    const clip=op.type==='ADD_CLIP'?op.clip:tracks.flatMap(t=>t.clips).find(c=>c.id===op.clipId);
    if(!clip) throw Error('Select a clip');
    const target=op.type==='MOVE_CLIP'?op.toTrackId:clip.trackId;
    if(!tracks.some(t=>t.id===target)||tracks.some(t=>(t.id===target||t.id===clip.trackId)&&t.locked)) throw Error('Track unavailable');
    let replacements:Clip[]=[];
    if(op.type==='GRADE_CLIP') replacements=[{...clip,filter:op.filter}];
    if(op.type==='ADD_CLIP') replacements=[clip];
    if(op.type==='MOVE_CLIP') replacements=[{...clip,trackId:target,startMs:op.toStartMs,endMs:op.toStartMs+clip.endMs-clip.startMs}];
    if(op.type==='TRIM_CLIP'){
      const startMs=op.newStartMs??clip.startMs,endMs=op.newEndMs??clip.endMs;
      replacements=[{...clip,startMs,endMs,sourceStartMs:clip.sourceStartMs+(startMs-clip.startMs)*clip.speed,sourceEndMs:clip.sourceEndMs+(endMs-clip.endMs)*clip.speed}];
    }
    if(op.type==='SPLIT_CLIP'){
      if(!(clip.startMs<op.atMs&&op.atMs<clip.endMs)) throw Error('Place the playhead inside the selected clip');
      const source=clip.sourceStartMs+(op.atMs-clip.startMs)*clip.speed;
      replacements=[{...clip,endMs:op.atMs,sourceEndMs:source},{...clip,id:op.rightId,startMs:op.atMs,sourceStartMs:source}];
    }
    tracks=tracks.map(track=>{
      if(track.id!==target&&track.id!==clip.trackId)return track;
      let clips=track.clips.filter(c=>op.type==='ADD_CLIP'||c.id!==clip.id);
      if(op.type==='DELETE_CLIP') clips=clips.map(c=>c.startMs>=clip.endMs?{...c,startMs:c.startMs-(clip.endMs-clip.startMs),endMs:c.endMs-(clip.endMs-clip.startMs)}:c);
      for(const c of replacements.filter(c=>c.trackId===track.id)){
        if(c.kind!==track.type && !(track.type==='music'&&c.kind==='audio') && !(c.kind==='text'&&track.type==='caption')) throw Error('Choose a compatible track');
        if(!Number.isFinite(c.endMs+c.startMs)||c.startMs<0||c.endMs<=c.startMs||c.sourceStartMs<0) throw Error('Invalid clip boundary');
        if(clips.some(other=>other.startMs<c.endMs&&c.startMs<other.endMs)) throw Error('Clips cannot overlap on one track');
        clips.push(c);
      }
      return {...track,clips:clips.sort((a,b)=>a.startMs-b.startMs)};
    });
  }
  return {...timeline,tracks,durationMs:tracks.reduce((max,t)=>t.clips.reduce((n,c)=>Math.max(n,c.endMs),max),0)};
}
