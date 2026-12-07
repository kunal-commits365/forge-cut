import {useCallback,useEffect,useState} from 'react';
import {useAuth} from '@clerk/react';
import {io} from 'socket.io-client';
import {requestApi} from '../../lib/api.js';
import type {AssetView,Clip} from '@forgecut/shared';
type Span={startMs:number;endMs:number};
type Transcript={status:string;stage:string;pct:number;words:(Span&{word:string})[];silences:Span[]};
type ExportRow={id:string;status:string;stage:string;pct:number;downloadUrl:string|null;expiresAt:number|null;eta?:number};
export function Processing({projectId,clip,assets,seek,cut,saveVersion}:{projectId:string;clip?:Clip;assets:AssetView[];seek:(t:number)=>void;cut:(ranges:Span[])=>void;saveVersion:()=>Promise<string>}){
  const {getToken}=useAuth(),[transcript,setTranscript]=useState<Transcript>(),[exports,setExports]=useState<ExportRow[]>([]);
  const [error,setError]=useState(''),[query,search]=useState(''),[anchor,select]=useState<number>(),[end,extend]=useState<number>(),[review,setReview]=useState(false);
  const assetId=clip?.assetId??assets.find(a=>a.status==='indexed')?.id;
  const api=useCallback(async(path:string,data?:unknown)=>requestApi(path,await getToken(),data===undefined?{}:{method:'POST',body:JSON.stringify(data)}),[getToken]);
  const root='/api/projects/'+projectId;
  const refresh=useCallback(async()=>setExports(await api(root+'/exports') as ExportRow[]),[api,root]);
  useEffect(()=>{
    let active=true;select(undefined);extend(undefined);setTranscript(undefined);setReview(false);
    let generation=0;
    async function load(){if(assetId){const request=++generation;const value=await api('/api/assets/'+assetId+'/transcript') as Transcript;if(active&&request===generation)setTranscript(value);}}
    const fail=(e:Error)=>{if(active)setError(e.message);};
    void load().catch(fail);void refresh().catch(fail);
    const socket=io({transports:['websocket'],auth:async cb=>cb({token:await getToken()})});
    socket.on('connect',()=>socket.emit('project:join',projectId,()=>{void load().catch(fail);void refresh().catch(fail);}));
    socket.on('job:progress',event=>{
      if(event.projectId!==projectId)return;
      if(event.type==='index'&&event.assetId===assetId){
        if(event.status==='running'&&Number.isFinite(event.pct)){
          generation++;
          setTranscript(old=>({words:old?.words??[],silences:old?.silences??[],status:'running',stage:event.stage,pct:event.pct}));
        }else void load().catch(fail);
      }
      if(event.type==='render'){if(event.status==='running')setExports(rows=>rows.map(r=>r.id===event.exportId?{...r,...event}:r));else void refresh().catch(fail);}
    });return()=>{active=false;socket.disconnect();};
  },[api,assetId,getToken,projectId,refresh]);
  const words=transcript?.words.filter(w=>!clip||w.endMs>clip.sourceStartMs&&w.startMs<clip.sourceEndMs)??[];
  const selected=words.slice(Math.min(anchor??0,end??anchor??0),Math.max(anchor??0,end??anchor??0)+1);
  const run=(fn:()=>Promise<unknown>)=>{setError('');void fn().catch(e=>setError(e.message));};
  return <section aria-label="Transcript and exports"><h2>Transcript</h2>
        {assetId&&(!transcript?<p role="status">Loading transcript&#8230;</p>:transcript.status==='running'||transcript.status==='queued'?
      <div className="index-progress"><p role="status">{transcript.status==='queued'?'Queued':'Indexing'}: {transcript.pct}%, {transcript.stage}</p>
      <progress aria-label="Transcript indexing" max={100} value={transcript.pct}/></div>:<p role="status">{transcript.stage}</p>)}
    {['failed','pending'].includes(transcript?.status??'')&&<button onClick={()=>run(()=>api('/api/assets/'+assetId+'/index',{}))}>Index audio</button>}
    <label>Search transcript <input value={query} onChange={e=>search(e.target.value)}/></label>
    <div style={{maxHeight:180,overflow:'auto'}}>{words.map((w,i)=><button key={i} aria-pressed={anchor!==undefined&&i>=Math.min(anchor,end??anchor)&&i<=Math.max(anchor,end??anchor)} onClick={e=>{if(!e.shiftKey||anchor===undefined)select(i);extend(i);if(clip)seek(clip.startMs+Math.max(0,w.startMs-clip.sourceStartMs)/clip.speed);}}>{i>0&&w.startMs-words[i-1].endMs>=700&&transcript?.silences.some(s=>s.endMs>words[i-1].endMs&&s.startMs<w.startMs)&&<mark aria-label="Silence before word">? </mark>}{query&&w.word.toLowerCase().includes(query.toLowerCase())?<mark>{w.word}</mark>:w.word}</button>)}</div>
    {words.length>0&&<p>Click a word to seek. Shift-click to extend the cut.</p>}
    <button disabled={!clip||anchor===undefined||!selected.length} onClick={()=>{cut([{startMs:selected[0].startMs,endMs:selected[selected.length-1].endMs}]);select(undefined);}}>Cut selection</button>
    {!!transcript?.silences.length&&<><button onClick={()=>setReview(!review)}>Review silences ({transcript.silences.length})</button>{review&&<div>{transcript.silences.map(s=><mark key={s.startMs}>{(s.startMs/1000).toFixed(2)}–{(s.endMs/1000).toFixed(2)} s </mark>)}<button disabled={!clip} onClick={()=>cut(transcript.silences)}>Remove silences from clip</button></div>}</>}
    <h2>Exports</h2><button onClick={()=>run(async()=>{const timelineVersionId=await saveVersion();await api(root+'/export',{timelineVersionId,resolution:'1080p'});await refresh();})}>Export 1080p MP4</button>
    {exports.map(r=><p key={r.id}>{r.stage} · {r.pct}% {r.eta!=null&&r.status==='running'&&r.eta+'s remaining'} {r.downloadUrl&&<><a href={r.downloadUrl} onClick={e=>{if(r.expiresAt&&r.expiresAt<=Date.now()){e.preventDefault();setError('This download link has expired. Choose Regenerate link.');}}}>Download MP4</a> <button onClick={()=>run(refresh)}>Regenerate link</button></>}{r.status==='failed'&&<button onClick={()=>run(async()=>{await api(root+'/exports/'+r.id+'/retry',{});await refresh();})}>Retry export</button>}</p>)}
    {error&&<p role="alert">{error}</p>}</section>;
}
