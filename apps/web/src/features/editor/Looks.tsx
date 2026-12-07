import {useState} from 'react';
import {useAuth} from '@clerk/react';
import {useStore} from 'zustand';
import {captionLines,captionStyles,captionText,defaultGrade,gradeNames,type CaptionStyle,type Clip,type WordTiming} from '@forgecut/shared';
import {requestApi} from '../../lib/api.js';
import type {editorStore} from './store.js';

export function Looks({store,panel}:{store:ReturnType<typeof editorStore>;panel?:'captions'|'colour'}){
  const timeline=useStore(store,s=>s.timeline),selected=useStore(store,s=>s.selectedClipId);
  const lines=timeline.tracks.find(t=>t.id==='caption-1')?.clips??[];
  const current=useStore(store,s=>lines.find(c=>c.startMs<=s.playheadMs&&c.endMs>s.playheadMs)?.id);
  const videos=timeline.tracks.filter(t=>t.type==='video').flatMap(t=>t.clips);
  const target=videos.find(c=>c.id===selected)??videos[0];
  const filter=target?.filter??defaultGrade;
  const [style,setStyle]=useState<CaptionStyle>('hormozi'),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const {getToken}=useAuth();
  function commit(clips:Clip[]){store.getState().edit({type:'SET_CAPTIONS',clips});}
  function act(fn:()=>void){try{fn();setError('');}catch(e){setError((e as Error).message);}}
  function restyle(next:CaptionStyle){setStyle(next);if(lines.length)commit(lines.map(c=>({...c,text:{...c.text!,...captionText(c.text!.wordTimings??[],next),text:c.text!.text}})));}
  async function generate(){
    setBusy(true);setError('');
    try{
      const source=timeline.tracks.find(t=>t.id===(target?.trackId??'video-1'));
      const token=await getToken(),captions:Clip[]=[],cache=new Map<string,WordTiming[]>();
      for(const clip of source?.clips??[]){
        if(!clip.assetId)continue;
        if(!cache.has(clip.assetId)){
          const data=await requestApi('/api/assets/'+clip.assetId+'/transcript',token) as {words:WordTiming[];status:string};
          if(data.status!=='done')throw Error('Finish transcript indexing before generating captions.');
          cache.set(clip.assetId,data.words);
        }
        captions.push(...captionLines(clip,cache.get(clip.assetId)!,style,()=>crypto.randomUUID()));
      }
      if(!captions.length)throw Error('No transcribed words in this video track.');
      if(store.getState().timeline!==timeline)throw Error('Timeline changed. Generate captions again.');
      commit(captions);
    }catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  function grade(id:string,intensity:number){if(target)store.getState().edit({type:'GRADE_CLIP',clipId:target.id,filter:{type:'preset',id,intensity}});}
  function rebuild(c:Clip,words:WordTiming[],start=c.startMs){
    const offset=words[0].startMs,duration=words[words.length-1].endMs-offset;
    const text=captionText(words.map(w=>({...w,startMs:w.startMs-offset,endMs:w.endMs-offset})),c.text!.styleId as CaptionStyle);
    return {...c,name:text.text,text,startMs:start,endMs:start+duration,sourceStartMs:0,sourceEndMs:duration,speed:1};
  }
  function timelineWords(c:Clip){return (c.text?.wordTimings??[]).map(w=>({...w,startMs:Math.max(c.startMs,c.startMs+(w.startMs-c.sourceStartMs)/c.speed),endMs:Math.min(c.endMs,c.startMs+(w.endMs-c.sourceStartMs)/c.speed)})).filter(w=>w.endMs>w.startMs);}
  return <section aria-label={panel??'Captions and colour'}>{panel!=='colour'&&<><h2>Captions</h2>
    <label>Caption style <select value={style} onChange={e=>act(()=>restyle(e.target.value as CaptionStyle))}>{captionStyles.map(s=><option key={s}>{s}</option>)}</select></label>
    <button disabled={!target||busy} onClick={()=>void generate()}>{busy?'Reading transcript…':lines.length?'Regenerate captions':'Generate captions'}</button>
    {lines.map((c,i)=>{const words=timelineWords(c);return <div key={c.id} aria-current={current===c.id?'time':undefined} style={{borderLeft:current===c.id?'3px solid #b5a5ff':undefined}}>
      <button onClick={()=>store.setState({playheadMs:c.startMs})}>{(c.startMs/1000).toFixed(2)} s</button>
      {(c.text?.wordTimings??[]).map((w,j)=><input key={j} aria-label={'Line '+(i+1)+' word '+(j+1)} value={w.word} size={Math.max(3,w.word.length)} onChange={e=>act(()=>{
        const updated=c.text!.wordTimings!.map((word,k)=>k===j?{...word,word:e.target.value}:word);
        const text={...c.text!,text:updated.map(item=>item.word).join(' '),wordTimings:updated};
        commit(lines.map(line=>line.id===c.id?{...c,name:text.text,text}:line));
      })}/>)}
      <button disabled={words.length<2} onClick={()=>act(()=>{const mid=Math.ceil(words.length/2);commit(lines.flatMap(line=>line===c?[rebuild(c,words.slice(0,mid),words[0].startMs),rebuild({...c,id:crypto.randomUUID()},words.slice(mid),words[mid].startMs)]:[line]));})}>Split line</button>
      <button disabled={!words.length||!lines[i+1]} onClick={()=>act(()=>{const merged=[...words,...timelineWords(lines[i+1])];commit([...lines.slice(0,i),rebuild(c,merged,merged[0].startMs),...lines.slice(i+2)]);})}>Merge next</button>
      {[-100,100].map(ms=><button key={ms} onClick={()=>act(()=>commit(lines.map(line=>line===c?{...c,startMs:c.startMs+ms,endMs:c.endMs+ms}:line)))}>{ms>0?'+':''}{ms} ms</button>)}
    </div>;})}
    </>}{panel!=='captions'&&<><h2>Colour</h2><p>{target?target.name:'Select a video clip'}</p>
    <label>LUT preset <select disabled={!target} value={filter.id} onChange={e=>act(()=>grade(e.target.value,filter.intensity))}>{Object.entries(gradeNames).map(([id,label])=><option value={id} key={id}>{label}</option>)}</select></label>
    <label>Intensity {Math.round(filter.intensity*100)}% <input type="range" min="0" max="100" disabled={!target} value={Math.round(filter.intensity*100)} onChange={e=>act(()=>grade(filter.id,Number(e.target.value)/100))}/></label>
    {!target?.filter&&<button disabled={!target} onClick={()=>act(()=>grade(filter.id,filter.intensity))}>Apply Warm Cinematic</button>}
    </>}{error&&<p role="alert">{error}</p>}</section>;
}
