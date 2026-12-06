import type { Clip, Timeline, Track } from './timeline.js';
export type Edit =
  | { type:'BATCH'; operations:Edit[] }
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
  let tracks:Track[]=timeline.tracks;
  if(op.type==='OPEN_TRACKS'){
    tracks=[...tracks];
    for(const [id,name,type] of [['video-1','V1','video'],['video-2','V2','video'],['audio-1','A1','audio']] as const){
      if(!tracks.some(t=>t.id===id)) tracks.push({id,name,type,order:tracks.length+1,visible:true,locked:false,muted:false,clips:[]});
    }
  } else {
    const clip=op.type==='ADD_CLIP'?op.clip:tracks.flatMap(t=>t.clips).find(c=>c.id===op.clipId);
    if(!clip) throw Error('Select a clip');
    const target=op.type==='MOVE_CLIP'?op.toTrackId:clip.trackId;
    if(!tracks.some(t=>t.id===target)||tracks.some(t=>(t.id===target||t.id===clip.trackId)&&t.locked)) throw Error('Track unavailable');
    let replacements:Clip[]=[];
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
        if(c.kind!==track.type && !(c.kind==='text'&&track.type==='caption')) throw Error('Choose a compatible track');
        if(!Number.isFinite(c.endMs+c.startMs)||c.startMs<0||c.endMs<=c.startMs||c.sourceStartMs<0) throw Error('Invalid clip boundary');
        if(clips.some(other=>other.startMs<c.endMs&&c.startMs<other.endMs)) throw Error('Clips cannot overlap on one track');
        clips.push(c);
      }
      return {...track,clips:clips.sort((a,b)=>a.startMs-b.startMs)};
    });
  }
  return {...timeline,tracks,durationMs:tracks.reduce((max,t)=>t.clips.reduce((n,c)=>Math.max(n,c.endMs),max),0)};
}
