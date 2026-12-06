import type {Clip,Timeline,WordTiming} from './timeline.js';
export type Span={startMs:number;endMs:number};

export function placedWords(clip:Clip,words:WordTiming[]):WordTiming[]{
  return words.filter(w=>w.endMs>clip.sourceStartMs&&w.startMs<clip.sourceEndMs).map(w=>({
    word:w.word,startMs:clip.startMs+(Math.max(w.startMs,clip.sourceStartMs)-clip.sourceStartMs)/clip.speed,
    endMs:Math.min(clip.endMs,clip.startMs+(w.endMs-clip.sourceStartMs)/clip.speed)
  })).filter(w=>w.endMs>w.startMs);
}
const tokens=(text:string)=>text.toLowerCase().match(/[\p{L}\p{N}]+/gu)??[];
export function matchKeyword(clips:Clip[],transcripts:Map<string,WordTiming[]>,keyword:string){
  const query=tokens(keyword);
  if(!query.length)return [];
  return clips.flatMap(clip=>{
    const words=placedWords(clip,transcripts.get(clip.assetId??'')??[]).flatMap(w=>tokens(w.word).map(token=>({token,startMs:w.startMs})));
    return words.filter((_,i)=>query.every((token,j)=>words[i+j]?.token===token)).map(w=>w.startMs);
  }).sort((a,b)=>a-b);
}
export function mergeSpeech(spans:Span[]){
  const result:Span[]=[];
  for(const {startMs,endMs} of [...spans].sort((a,b)=>a.startMs-b.startMs)){
    const last=result.at(-1);
    if(last&&startMs-last.endMs<=150)last.endMs=Math.max(last.endMs,endMs);
    else result.push({startMs,endMs});
  }
  return result;
}
export function speechOnTimeline(timeline:Timeline){
  return mergeSpeech(timeline.tracks.filter(t=>!t.muted&&t.type!=='music').flatMap(t=>t.clips.filter(c=>c.volume>0).flatMap(c=>
    placedWords(c,(c.speech??[]).map(w=>({...w,word:''}))))));
}
export const duckGain=.2;
