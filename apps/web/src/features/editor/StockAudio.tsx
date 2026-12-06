import {useState} from 'react';
import {useAuth} from '@clerk/react';
import {useStore} from 'zustand';
import {matchKeyword,mergeSpeech,type AssetView,type Clip,type WordTiming} from '@forgecut/shared';
import type {editorStore} from './store.js';
import {requestApi} from '../../lib/api.js';

type Stock={provider:'pixabay'|'pexels';id:number;author:string;url:string;duration:number};
export function StockAudio({store,assets,projectId}:{store:ReturnType<typeof editorStore>;assets:AssetView[];projectId:string}){
  const timeline=useStore(store,s=>s.timeline);
  const {getToken}=useAuth();
  const [keyword,setKeyword]=useState(''),[at,setAt]=useState(0),[place,setPlace]=useState('match');
  const [stock,setStock]=useState<Stock[]>([]),[query,setQuery]=useState('');
  const [words,setWords]=useState(new Map<string,WordTiming[]>());
  const [imported,setImported]=useState<Record<string,string>>({}),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
  const clips=timeline.tracks.filter(t=>t.type==='video'||t.type==='audio').flatMap(t=>t.clips.filter(c=>c.volume>0));
  const matches=matchKeyword(clips,words,query);
  const root='/api/projects/'+projectId+'/stock';
  async function transcripts(clips:Clip[]){
    const result=new Map<string,WordTiming[]>(),token=await getToken();
    for(const id of new Set(clips.map(c=>c.assetId).filter((id):id is string=>!!id))){
      const data=await requestApi('/api/assets/'+id+'/transcript',token) as {status:string;words:WordTiming[]};
      if(data.status!=='done')throw Error('Finish indexing the dialogue before using its transcript.');
      result.set(id,data.words);
    }
    return result;
  }
  async function run(fn:()=>Promise<void>){setBusy(true);setNotice('');try{await fn();}catch(e){setNotice((e as Error).message);}finally{setBusy(false);}}
  async function search(){
    setStock([]);setQuery('');
    const term=keyword.trim(),indexed=await transcripts(clips),times=matchKeyword(clips,indexed,term);
    if(!times.length)throw Error('No timeline transcript match for “'+term+'”.');
    const results=await requestApi(root+'?keyword='+encodeURIComponent(term),await getToken()) as Stock[];
    setWords(indexed);setQuery(term);setAt(times[0]);setStock(results);
    if(!results.length)setNotice('No stock clips found for this keyword.');
  }
  function insert(item:Stock,asset:AssetView){
    const start=place==='match'?at:store.getState().playheadMs;
    if(place==='match'&&!matches.includes(start))throw Error('Select a current transcript match.');
    const duration=Math.min(3000,asset.durationMs??0,timeline.durationMs-start);
    if(duration<=0)throw Error('Choose a time before the end of the timeline.');
    store.getState().edit({type:'INSERT_STOCK',op:{type:'INSERT_BROLL',trackId:'video-2',atMs:start,durationMs:duration,
      assetId:asset.id,sourceStartMs:0,reason:'Transcript: '+query},assetDuration:asset.durationMs!,clipId:crypto.randomUUID(),name:(item.provider==='pixabay'?'Pixabay':'Pexels')+' '+item.id+' · '+item.author});
    store.setState({playheadMs:start});setNotice('B-roll inserted at '+(start/1000).toFixed(2)+' s.');
  }
  async function duck(){
    if(timeline.duckMusic){store.getState().edit({type:'DUCK_MUSIC',enabled:false,speech:{}});return;}
    const indexed=await transcripts(timeline.tracks.filter(t=>!t.muted&&['video','audio'].includes(t.type)).flatMap(t=>t.clips.filter(c=>c.volume>0)));
    if(timeline!==store.getState().timeline)throw Error('Timeline changed. Enable ducking again.');
    const speech=Object.fromEntries([...indexed].map(([id,words])=>[id,mergeSpeech(words.filter(w=>w.endMs>w.startMs))]));
    if(!Object.values(speech).some(spans=>spans.length))throw Error('No indexed speech available.');
    store.getState().edit({type:'DUCK_MUSIC',enabled:true,speech});
  }
  return <section aria-label="B-roll and audio"><h2>Stock B-roll</h2>
    <label>Transcript keyword <input maxLength={120} value={keyword} onChange={e=>{setKeyword(e.target.value);setStock([]);setQuery('');}}/></label>
    <button disabled={busy||!keyword.trim()} onClick={()=>void run(search)}>Search stock videos</button>
    {stock.length>0&&<><label>Insert at <select value={place} onChange={e=>setPlace(e.target.value)}><option value="match">Transcript match</option><option value="playhead">Playhead</option></select></label>
    {place==='match'&&<select aria-label="Matched timestamp" value={at} onChange={e=>setAt(+e.target.value)}>{matches.map((t,i)=><option key={i} value={t}>{query} · {(t/1000).toFixed(2)} s</option>)}</select>}
    {stock.map(item=>{const stockKey=item.provider+':'+item.id,id=imported[stockKey],asset=assets.find(a=>a.id===id),ready=asset?.status==='indexed'&&asset.proxyUrl;
      return <p key={stockKey}><a href={item.url} target="_blank" rel="noreferrer">{item.provider==='pixabay'?'Pixabay':'Pexels'} video {item.id} by {item.author}</a> · {item.duration} s{' '}
      <button disabled={busy||Boolean(id&&!ready)} onClick={()=>void run(async()=>{
        if(ready&&asset){insert(item,asset);return;}
        const result=await requestApi(root+'/import',await getToken(),{method:'POST',body:JSON.stringify({videoId:item.id,provider:item.provider})}) as {assetId:string};
        setImported(existing=>({...existing,[stockKey]:result.assetId}));
      })}>{ready?'Insert B-roll':asset?.status==='failed'?'Import failed':id?'Preparing proxy…':'Import clip'}</button></p>;})}</>}
    <h2>Audio mix</h2><p>Choose Music as the destination track, then add an indexed video with a music soundtrack from Media.</p>
    <label><input type="checkbox" disabled={busy} checked={!!timeline.duckMusic} onChange={()=>void run(duck)}/> Duck music under speech</label>
    <label><input type="checkbox" checked={!!timeline.normalizeLoudness} onChange={e=>store.getState().edit({type:'NORMALIZE_LOUDNESS',enabled:e.target.checked})}/> Normalize export to −14 LUFS</label>
    {notice&&<p role="status">{notice}</p>}</section>;
}
