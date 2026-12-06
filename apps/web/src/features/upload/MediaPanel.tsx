import { useEffect,useMemo,useState,useCallback } from 'react';
import { useAuth } from '@clerk/react';
import { io } from 'socket.io-client';
import type { AssetView,IngestProgress } from '@forgecut/shared';
import { requestApi } from '../../lib/api.js';
import { recordsFor,type UploadRecord } from './store.js';
import { Uploader } from './uploader.js';
export function MediaPanel({projectId,onAssets,onAdd}:{projectId:string;onAssets?:(assets:AssetView[])=>void;onAdd?:(asset:AssetView)=>void}){
  const {getToken,userId}=useAuth();
  const [uploads,setUploads]=useState<Record<string,{record:UploadRecord;bytes:number;hash?:number}>>({});
  const [assets,setAssets]=useState<AssetView[]>([]);
  const [progress,setProgress]=useState<Record<string,IngestProgress>>({});
  const [error,setError]=useState('');
  const [selected,setSelected]=useState<string>();
  const refresh=useCallback(async()=>{try{setAssets(await requestApi(`/api/projects/${projectId}/assets`,await getToken()) as AssetView[]);}catch(e){setError(e instanceof Error?e.message:'Unable to load media');}},[projectId,getToken]);
  const uploader=useMemo(()=>new Uploader(getToken,(record,bytes,hash)=>setUploads(prev=>({...prev,[record.id]:{record,bytes,hash}})),id=>{
    setUploads(prev=>{const next={...prev};delete next[id];return next;});void refresh();
  }),[getToken,refresh]);
  useEffect(()=>{
    let active=true;
    void recordsFor(userId!,projectId).then(rows=>{if(active)setUploads(Object.fromEntries(rows.map(record=>[record.id,{record:{...record,state:'paused' as const},bytes:record.confirmedBytes}])));}).catch(()=>setError('Browser storage unavailable; uploads cannot resume'));
    void refresh();
    const socket=io({autoConnect:false,transports:['websocket'],auth:async(callback)=>callback({token:await getToken()})});
    socket.on('connect',()=>socket.emit('project:join',projectId,(result:{ok:boolean})=>{if(result.ok)void refresh();else setError('Unable to subscribe to project progress');}));
    socket.on('job:progress',(event:IngestProgress)=>{
      if(event.type!=='ingest'||event.projectId!==projectId)return;
      setProgress(previous=>({...previous,[event.assetId]:event}));
      if(event.stage==='Ready'||event.stage==='Failed'||event.stage==='Metadata ready')void refresh();
    });
    socket.on('connect_error',()=>setError('Progress connection lost. Reconnecting…'));
    socket.connect();
    return()=>{active=false;socket.disconnect();uploader.dispose();};
  },[projectId,userId,getToken,refresh,uploader]);
  useEffect(()=>onAssets?.(assets),[assets,onAssets]);
  const current=assets.find(a=>a.id===selected);
  return <section aria-label="Media" className="space-y-4 rounded border border-slate-700 p-4">
    <h2 className="text-xl">Media</h2>
    <label className="block">Add videos (MP4, MOV, WebM, MKV; up to 5 GB)
      <input aria-label="Add videos" className="mt-2 block" type="file" accept=".mp4,.mov,.webm,.mkv" multiple onChange={event=>{
        const files=Array.from(event.target.files||[]);event.target.value='';setError('');
        for(const file of files)void uploader.add(file,userId!,projectId).catch(e=>setError(e.message));
      }}/>
    </label>
    {error&&<p role="alert">{error}</p>}
    <ul className="space-y-3">{Object.values(uploads).map(({record,bytes,hash})=><li key={record.id}>
      <p>{record.filename} — {record.state}{record.state==='hashing'?` ${Math.round((hash||0)*100)}%`:` ${Math.floor(bytes/record.size*100)}%`}</p>
      <progress aria-label={`Upload ${record.filename}`} value={bytes} max={record.size} className="w-full"/>
      {record.error&&<p role="alert">{record.error}</p>}
      <div className="flex flex-wrap gap-2">
        {['uploading','hashing'].includes(record.state)?<button onClick={()=>uploader.pause(record.id)}>Pause</button>:<button disabled={record.state==='completing'} onClick={()=>void uploader.resume(record)}>Resume</button>}
        <button disabled={record.state==='completing'} onClick={()=>void uploader.cancel(record).catch(e=>setError(e.message))}>Cancel</button>
        {['paused','error'].includes(record.state)&&<label>Reselect original<input aria-label={`Reselect ${record.filename}`} type="file" onChange={e=>{const file=e.target.files?.[0];if(file)void uploader.resume(record,file);}}/></label>}
      </div>
    </li>)}</ul>
    <ul className="space-y-3">{assets.map(asset=><li key={asset.id} className="rounded bg-slate-900 p-3">
      <p>{asset.filename} — {asset.status==='indexed'?'Ready':progress[asset.id]?.stage||asset.status}</p>
      {asset.width&&<p className="text-sm">{asset.width} × {asset.height} · {((asset.durationMs||0)/1000).toFixed(1)}s · {asset.codec} · {asset.fps?.toFixed(2)} fps</p>}
      {progress[asset.id]&&asset.status!=='indexed'&&<progress aria-label={`Ingest ${asset.filename}`} max={100} value={progress[asset.id].pct}/>}
      {asset.error&&<p role="alert">{asset.error}</p>}
      {asset.status==='failed'&&<button onClick={()=>void getToken().then(t=>requestApi(`/api/assets/${asset.id}/retry`,t,{method:'POST',body:'{}'})).then(refresh).catch(e=>setError(e.message))}>Retry ingest</button>}
      {asset.proxyUrl&&onAdd&&<button onClick={()=>onAdd(asset)}>Add to timeline</button>}
      {asset.proxyUrl&&<button onClick={()=>setSelected(asset.id)}>Play proxy: {asset.filename}</button>}
    </li>)}</ul>
    {current?.proxyUrl&&<div>
      <video aria-label="Media proxy preview" controls src={current.proxyUrl} poster={current.posterUrl} className="max-h-96 w-full" onError={()=>setError('Proxy URL may have expired. Refresh media and retry.')}/>
      <button onClick={()=>void refresh()}>Refresh media links</button>
      {current.waveformUrl&&<Waveform url={current.waveformUrl}/>}
    </div>}
  </section>;
}
function Waveform({url}:{url:string}){
  const [peaks,setPeaks]=useState<number[]>([]);
  useEffect(()=>{let active=true;void fetch(url).then(r=>{if(!r.ok)throw Error();return r.json();}).then(data=>{if(active)setPeaks(data.peaks);}).catch(()=>{});return()=>{active=false;};},[url]);
  const sampled=Array.from({length:Math.min(300,peaks.length)},(_,i)=>{
    const start=Math.floor(i*peaks.length/Math.min(300,peaks.length)),end=Math.max(start+1,Math.floor((i+1)*peaks.length/Math.min(300,peaks.length)));
    return Math.max(...peaks.slice(start,end));
  });
  return <svg aria-label="Audio waveform" role="img" viewBox="0 0 300 60" preserveAspectRatio="none" className="h-16 w-full">{sampled.map((p,i)=><line key={i} x1={i*300/sampled.length} x2={i*300/sampled.length} y1={30-p*28} y2={30+p*28} stroke="currentColor"/>)}</svg>;
}

