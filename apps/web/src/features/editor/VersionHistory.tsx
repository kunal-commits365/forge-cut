import {useCallback,useEffect,useRef,useState} from 'react';
import {useStore} from 'zustand';
import {useAuth} from '@clerk/react';
import type {AssetView,Timeline,VersionCard} from '@forgecut/shared';
import {Preview} from './Preview.js';
import {editorStore} from './store.js';
import {requestApi} from '../../lib/api.js';

function Snapshot({timeline,assets}:{timeline:Timeline;assets:AssetView[]}){
  const [store]=useState(()=>editorStore(timeline));
  const time=useStore(store,s=>s.playheadMs);
  const [playing,setPlaying]=useState(false);
  useEffect(()=>{
    if(!playing)return;
    const start=performance.now()-store.getState().playheadMs;
    let frame=0;
    function tick(now:number){
      const playheadMs=Math.min(timeline.durationMs,now-start);
      store.setState({playheadMs});
      if(playheadMs>=timeline.durationMs)setPlaying(false);else frame=requestAnimationFrame(tick);
    }
    frame=requestAnimationFrame(tick);return()=>cancelAnimationFrame(frame);
  },[playing,store,timeline.durationMs]);
  return <><Preview {...{timeline,assets,store,playing}}/>
    <button disabled={!timeline.durationMs} onClick={()=>{if(time>=timeline.durationMs)store.setState({playheadMs:0});setPlaying(!playing);}}>{playing?'Pause':'Play'}</button>
    <label>Preview time <input type="range" min="0" max={timeline.durationMs} value={time} onChange={e=>{setPlaying(false);store.setState({playheadMs:Number(e.target.value)});}}/></label>
    <output>{(time/1000).toFixed(2)} s</output>
    {timeline.tracks.map(track=><p key={track.id}><strong>{track.name}</strong> · {track.clips.map(c=>c.name).join(' · ')||'Empty'}</p>)}</>;
}

export function VersionHistory({projectId,assets,close,restore}:{projectId:string;assets:AssetView[];close:()=>void;restore:(id:string)=>Promise<void>}){
  const dialog=useRef<HTMLDialogElement>(null),{getToken}=useAuth();
  const [cards,setCards]=useState<VersionCard[]>([]),[cursor,setCursor]=useState<number|null>(null);
  const [snapshot,setSnapshot]=useState<{card:VersionCard;timeline:Timeline}>();
  const [confirm,setConfirm]=useState<VersionCard>(),[busy,setBusy]=useState(true),[error,setError]=useState('');
  const root='/api/projects/'+projectId+'/timeline/versions';
  const load=useCallback(async(before?:number)=>{
    const data=await requestApi(root+(before?'?before='+before:''),await getToken()) as {versions:VersionCard[];next:number|null};
    setCards(old=>before?[...old,...data.versions]:data.versions);setCursor(data.next);
  },[root,getToken]);
  useEffect(()=>{dialog.current?.showModal();void load().catch(e=>setError(e.message)).finally(()=>setBusy(false));},[load]);
  async function act(fn:()=>Promise<void>){setBusy(true);setError('');try{await fn();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  return <dialog className="version-drawer" ref={dialog} aria-label="Version history" onCancel={e=>{e.preventDefault();if(!busy)close();}}>
    <header><h2>Version history</h2><button disabled={busy} onClick={close}>Close</button></header>
    {error&&<p role="alert">{error}</p>}
    {snapshot&&<section><h3>Previewing v{snapshot.card.versionNumber} · Read-only</h3>
      <Snapshot key={snapshot.card.id} timeline={snapshot.timeline} assets={assets}/></section>}
    {confirm&&<section><p>Restore v{confirm.versionNumber} as the current timeline? Your current version stays in history.</p>
      <button disabled={busy} onClick={()=>void act(async()=>{await restore(confirm.id);close();})}>Confirm restore</button>
      <button disabled={busy} onClick={()=>setConfirm(undefined)}>Cancel</button></section>}
    {cards.length===1&&<p>Edits will appear here.</p>}
    <ol>{cards.map((card,i)=>{const poster=assets.find(a=>a.id===card.thumbnailAssetId)?.posterUrl;return <li key={card.id}>
      {poster&&<img width="64" alt="" src={poster}/>} <strong>v{card.versionNumber} · {card.label}</strong> {i===0&&'(current)'}
      <p>{card.source} · {card.createdBy} · <time dateTime={card.createdAt}>{new Date(card.createdAt).toLocaleString()}</time></p><p>{card.summary}</p>
      <button disabled={busy} onClick={()=>void act(async()=>{const data=await requestApi(root+'/'+card.id,await getToken()) as {timeline:Timeline};setConfirm(undefined);setSnapshot({card,timeline:data.timeline});})}>Preview v{card.versionNumber}</button>
      <button disabled={busy||i===0} onClick={()=>setConfirm(card)}>Restore v{card.versionNumber}</button></li>;})}</ol>
    {cursor&&<button disabled={busy} onClick={()=>void act(()=>load(cursor))}>Older versions</button>}
    {busy&&<p role="status">Loading…</p>}
  </dialog>;
}
