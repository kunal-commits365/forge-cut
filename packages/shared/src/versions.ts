import type {Timeline} from './timeline.js';

export interface VersionCard {
  id:string; versionNumber:number; label:string; source:string; createdAt:string; createdBy:string;
  summary:string; thumbnailAssetId:string|null;
}
export function versionDiff(before:Timeline|undefined,after:Timeline,acceptedTypes:string[]=[]){
  if(!before)return 'Initial timeline';
  if(acceptedTypes.length){
    const counts=new Map<string,number>();
    const names:Record<string,string>={CUT_RANGE:'cut',SPLIT_CLIP:'split',TRIM_CLIP:'trim',DELETE_CLIP:'deletion',MOVE_CLIP:'move',INSERT_BROLL:'B-roll insertion'};
    for(const type of acceptedTypes){const name=names[type]??type;counts.set(name,1+(counts.get(name)??0));}
    return [...counts].map(([name,n])=>n+' '+name+(n===1?'':'s')).join(', ');
  }
  const changes=new Map<string,number>();
  const count=(label:string)=>changes.set(label,1+(changes.get(label)??0));
  const flatten=(t:Timeline)=>new Map(t.tracks.flatMap(track=>track.clips.map(c=>[c.id,c] as const)));
  const old=flatten(before),current=flatten(after);
  for(const [id,c] of current){
    const prev=old.get(id),kind=c.text?'caption':c.trackId==='video-2'?'B-roll clip':'clip';
    if(!prev){count(kind+' added');continue;}
    if(JSON.stringify(prev)===JSON.stringify(c))continue;
    if(prev.sourceStartMs!==c.sourceStartMs||prev.sourceEndMs!==c.sourceEndMs)count('trim');
    else if(prev.startMs!==c.startMs||prev.trackId!==c.trackId)count('move');
    else count(kind+' edited');
  }
  for(const [id,c] of old)if(!current.has(id))count((c.text?'caption':'clip')+' removed');
  const settings=(t:Timeline)=>t.tracks.map(({id,name,type,order,locked,muted,visible})=>({id,name,type,order,locked,muted,visible}));
  if(JSON.stringify(settings(before))!==JSON.stringify(settings(after)))count('track layout change');
  if(before.duckMusic!==after.duckMusic||before.normalizeLoudness!==after.normalizeLoudness)count('mix change');
  if(['width','height','name','fps','aspectRatio'].some(k=>before[k as keyof Timeline]!==after[k as keyof Timeline]))count('project settings change');
  return [...changes].map(([label,n])=>n+' × '+label).join(', ')||'No editing changes';
}
