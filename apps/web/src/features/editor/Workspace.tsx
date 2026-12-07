import {VersionHistory} from './VersionHistory.js';
import {StockAudio} from './StockAudio.js';
import {Looks} from './Looks.js';
import {defaultGrade} from '@forgecut/shared';
import {Processing} from './Processing.js';
import {AiReview} from './AiReview.js';
import { useEffect,useRef,useState,useCallback } from 'react';
import { useStore } from 'zustand';
import { useAuth } from '@clerk/react';
import type { AssetView,Clip,Edit,Project } from '@forgecut/shared';
import { MediaPanel } from '../upload/MediaPanel.js';
import { requestApi } from '../../lib/api.js';
import { editorStore } from './store.js';
import { Preview } from './Preview.js';
import './editor.css';

export function Workspace({project,onBack}:{project:Project;onBack:()=>void}){
  const [store]=useState(()=>editorStore(project.timeline));
  const timeline=useStore(store,s=>s.timeline),selected=useStore(store,s=>s.selectedClipId);
  const [assets,setAssets]=useState<AssetView[]>([]),[track,setTrack]=useState('video-1');
  const [playing,play]=useState(false),[loop,setLoop]=useState(false),[zoom,setZoom]=useState(.08);
  const [left,scroll]=useState(0),[width,resize]=useState(1200),[message,report]=useState(''),[status,setStatus]=useState('Saved');
  const viewport=useRef<HTMLDivElement>(null),needle=useRef<HTMLDivElement>(null),display=useRef<HTMLOutputElement>(null);
  const {getToken}=useAuth(),base=useRef(timeline.version),queue=useRef(Promise.resolve()),lastCheckpoint=useRef(Date.now());
  const pendingCheckpoint=useRef(false),savedVersion=useRef('');
  const tabs=['AI Ops','Captions','Colour'] as const;
  const [inspector,setInspector]=useState<typeof tabs[number]>('AI Ops');
  const [historyOpen,setHistoryOpen]=useState(false);
  const historyLock=useRef(false);
  const aiApplying=useRef(false);
  const save=useCallback((explicit:boolean)=>{
    const task=queue.current.then(async()=>{
      if(aiApplying.current||historyLock.current)return;
      const state=store.getState();if(!state.dirty&&!explicit)return;
      setStatus('Saving…');
      const checkpoint=explicit||Date.now()-lastCheckpoint.current>=30000;
      const result=await requestApi('/api/projects/'+project.id+(checkpoint?'/timeline/versions':'/timeline'),await getToken(),{method:checkpoint?'POST':'PUT',body:JSON.stringify({timeline:state.timeline,base:base.current,checkpoint})}) as {version:number;versionId:string};
      savedVersion.current=result.versionId;
      base.current=result.version;pendingCheckpoint.current=!checkpoint;if(checkpoint)lastCheckpoint.current=Date.now();
      if(store.getState().timeline===state.timeline){store.setState({dirty:false});setStatus('Saved ✓');}
    });
    queue.current=task.catch(e=>{report(e.message);setStatus('Save failed');});return task;
  },[store,getToken,project.id]);
  useEffect(()=>{const timer=setInterval(()=>{if(pendingCheckpoint.current||store.getState().dirty)void save(true).catch(()=>{});},30000);return()=>clearInterval(timer);},[store,save]);
  useEffect(()=>{if(!store.getState().dirty)return;setStatus('Unsaved');const timer=setTimeout(()=>void save(false).catch(()=>{}),500);return()=>clearTimeout(timer);},[timeline,save,store]);
  useEffect(()=>{const el=viewport.current;if(!el||typeof ResizeObserver==='undefined')return;const observer=new ResizeObserver(()=>resize(el.clientWidth));observer.observe(el);return()=>observer.disconnect();},[]);
  useEffect(()=>{
    function draw(){const t=store.getState().playheadMs;if(needle.current)needle.current.style.transform='translateX('+t*zoom+'px)';if(display.current)display.current.value=(t/1000).toFixed(2)+' s';}
    draw();return store.subscribe(draw);
  },[zoom,store]);
  useEffect(()=>{
    if(!playing)return;let previous=performance.now(),id=0;
    const tick=(now:number)=>{let time=store.getState().playheadMs+now-previous;previous=now;
      if(time>=timeline.durationMs){time=loop?0:timeline.durationMs;if(!loop)play(false);}
      store.setState({playheadMs:time});id=requestAnimationFrame(tick);};id=requestAnimationFrame(tick);return()=>cancelAnimationFrame(id);
  },[playing,loop,timeline.durationMs,store]);
  function edit(op:Edit){try{store.getState().edit(op);report('');}catch(e){report((e as Error).message);}}
  function split(){edit({type:'SPLIT_CLIP',clipId:selected,atMs:store.getState().playheadMs,rightId:crypto.randomUUID()});}
  function remove(){edit({type:'DELETE_CLIP',clipId:selected});}
  function seek(t:number){store.setState({playheadMs:Math.max(0,Math.min(timeline.durationMs,t))});}
  function toggle(){if(store.getState().playheadMs>=timeline.durationMs)seek(0);play(!playing&&timeline.durationMs>0);}
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{if(historyLock.current|| (e.target as HTMLElement).matches('input,select,textarea'))return;
      const k=e.key.toLowerCase(),mod=e.ctrlKey||e.metaKey;
      if(mod&&k==='s')void save(true).catch(()=>{});else if(mod&&k==='z')store.getState().history(e.shiftKey);
      else if(mod&&['+','=','-'].includes(k))setZoom(z=>Math.min(timeline.fps/1000*20,Math.max(.002,z*(k==='-'?.8:1.25))));else if(k==='s')split();else if(k==='delete'||k==='backspace')remove();else if(k===' ')toggle();
      else if(k==='arrowright'||k==='arrowleft')seek(store.getState().playheadMs+(k==='arrowright'?1:-1)*1000/timeline.fps);else return;e.preventDefault();};
    window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);
  });
  function add(asset:AssetView){
    const lane=timeline.tracks.find(t=>t.id===track)??{type:'video',clips:[]};if(!asset.durationMs)return;
    if(lane.type==='music'&&!asset.hasAudio){report('Choose an asset with an audio stream for Music');return;}
    const startMs=Math.max(0,...lane.clips.map(c=>c.endMs)),id=crypto.randomUUID();
    const addition:Edit={type:'ADD_CLIP',clip:{id,trackId:track,assetId:asset.id,name:asset.filename,startMs,endMs:startMs+asset.durationMs,sourceStartMs:0,sourceEndMs:asset.durationMs,speed:1,volume:1,opacity:1,filter:lane.type==='video'?defaultGrade:undefined,kind:lane.type==='video'?'video':'audio',origin:'upload'}};
    edit(timeline.tracks.some(t=>t.id===track)?addition:{type:'BATCH',operations:[{type:'OPEN_TRACKS'},addition]});
    store.setState({selectedClipId:id});
  }
  function snap(time:number, lane:string, except:string){
    const edges=[0,store.getState().playheadMs,...(timeline.tracks.find(t=>t.id===lane)?.clips.filter(c=>c.id!==except).flatMap(c=>[c.startMs,c.endMs])??[])];
    const nearest=edges.reduce((best,x)=>Math.abs(x-time)<Math.abs(best-time)?x:best);return Math.abs(nearest-time)*zoom<=6?nearest:time;
  }
  const activeClip=timeline.tracks.flatMap(t=>t.clips).find(c=>c.id===selected)??timeline.tracks.flatMap(t=>t.clips).find(c=>c.assetId);
  function cutSource(ranges:{startMs:number;endMs:number}[]){
    const c=activeClip;if(!c)return;
    const ops:Edit[]=[];let right=c.endMs;
    for(const range of [...ranges].sort((a,b)=>b.startMs-a.startMs)){
      const start=Math.max(c.startMs,c.startMs+(range.startMs-c.sourceStartMs)/c.speed);
      const end=Math.min(right,c.startMs+(range.endMs-c.sourceStartMs)/c.speed);
      if(end<=start)continue;
      if(end<right)ops.push({type:'SPLIT_CLIP',clipId:c.id,atMs:end,rightId:crypto.randomUUID()});
      let remove=c.id;if(start>c.startMs){remove=crypto.randomUUID();ops.push({type:'SPLIT_CLIP',clipId:c.id,atMs:start,rightId:remove});}
      ops.push({type:'DELETE_CLIP',clipId:remove});right=start;
    }
    if(ops.length)edit({type:'BATCH',operations:ops});
  }
  const gesture=useRef<{clip:Clip;x:number;edge:string}|null>(null);
  function finish(e:React.PointerEvent){
    const drag=gesture.current;gesture.current=null;if(!drag)return;
    const delta=Math.round((e.clientX-drag.x)/zoom);if(!delta)return;
    const c=drag.clip;
    if(drag.edge==='left')edit({type:'TRIM_CLIP',clipId:c.id,newStartMs:Math.max(0,c.startMs+delta)});
    else if(drag.edge==='right'){const duration=assets.find(a=>a.id===c.assetId)?.durationMs??c.sourceEndMs;
      edit({type:'TRIM_CLIP',clipId:c.id,newEndMs:Math.min(c.endMs+(duration-c.sourceEndMs)/c.speed,c.endMs+delta)});}
    else {const lane=document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>('[data-track]')?.dataset.track??c.trackId;edit({type:'MOVE_CLIP',clipId:c.id,toTrackId:lane,toStartMs:Math.max(0,snap(c.startMs+delta,lane,c.id))});}
  }
  async function openHistory(){
    if(aiApplying.current||historyLock.current)return;
    play(false);store.setState({writeLocked:true});
    try{await save(false);historyLock.current=true;setHistoryOpen(true);}
    catch{store.setState({writeLocked:false});}
  }
  function closeHistory(){historyLock.current=false;setHistoryOpen(false);store.setState({writeLocked:false});}
  async function restore(versionId:string){
    const result=await requestApi('/api/projects/'+project.id+'/timeline/revert',await getToken(),{method:'POST',body:JSON.stringify({versionId,base:base.current})}) as {versionId:string;timeline:Project['timeline']};
    base.current=result.timeline.version;savedVersion.current=result.versionId;
    store.setState({writeLocked:false});store.getState().edit({type:'RESTORE',snapshot:result.timeline});
    store.setState({dirty:false,writeLocked:true,playheadMs:0,selectedClipId:''});
    setTrack(result.timeline.tracks.find(t=>t.type==='video')?.id??'video-1');
    pendingCheckpoint.current=false;lastCheckpoint.current=Date.now();setStatus('Saved');
  }
  return <main className="cut">{historyOpen&&<VersionHistory projectId={project.id} assets={assets} close={closeHistory} restore={restore}/>}<header><button onClick={()=>void save(false).then(onBack).catch(()=>{})}>‹ Projects</button><h1>{project.title}</h1><span role="status">{status}</span><button className="primary" onClick={()=>void save(true).catch(()=>{})}>Save</button><button onClick={()=>void openHistory()}>Version history</button></header>
    <div className="editor-grid">
      <aside className="library" aria-label="Project media">
        <MediaPanel projectId={project.id} onAssets={setAssets} onAdd={add}/>
        <Processing projectId={project.id} assets={assets} clip={activeClip} seek={seek} cut={cutSource} saveVersion={async()=>{await save(!savedVersion.current);return savedVersion.current;}}/>
        <StockAudio store={store} assets={assets} projectId={project.id}/>
      </aside>
      <div className="workbench"><section className="program"><h2>Program monitor</h2><Preview {...{timeline,assets,store,playing}}/><nav><button onClick={toggle}>{playing?'Pause':'Play'}</button><output ref={display}/><label><input type="checkbox" checked={loop} onChange={e=>setLoop(e.target.checked)}/> Loop</label></nav></section><section className="edit-timeline" aria-label="Timeline"><nav><h2>Timeline</h2><select aria-label="Destination track" value={track} onChange={e=>setTrack(e.target.value)}>{timeline.tracks.filter(t=>['audio','video','music'].includes(t.type)).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select><button onClick={split}>Split (S)</button><button onClick={remove}>Ripple delete</button><button onClick={()=>store.getState().history(false)}>Undo</button><button onClick={()=>store.getState().history(true)}>Redo</button><label>Zoom <input type="range" min=".002" max="1" step=".002" value={zoom} onChange={e=>setZoom(+e.target.value)}/></label></nav>
    {!timeline.durationMs&&<p>Empty timeline · Add a clip from Media</p>}{message&&<p role="alert">{message}</p>}
    <div ref={viewport} className="scroll" onScroll={e=>scroll(e.currentTarget.scrollLeft)}><div style={{width:Math.max(width,timeline.durationMs*zoom+100),position:'relative'}}>
    <div className="ruler" aria-label="Scrub timeline" onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);play(false);seek((e.clientX-e.currentTarget.getBoundingClientRect().left)/zoom);}} onPointerMove={e=>{if(e.buttons===1)seek((e.clientX-e.currentTarget.getBoundingClientRect().left)/zoom);}}>{Array.from({length:Math.ceil(width/100)+2},(_,i)=>{const x=(Math.floor(left/100)+i)*100;return <small key={x} style={{left:x}}>{(x/zoom/1000).toFixed(1)}s</small>;})}</div>
    {timeline.tracks.map(t=><div key={t.id} data-track={t.id} className="lane"><b>{t.name}</b>{t.clips.filter(c=>c.endMs*zoom>=left-60&&c.startMs*zoom<=left+width+60).map(c=><div key={c.id} role="button" aria-label={c.name} className={'segment '+(selected===c.id?'active':'')} style={{left:c.startMs*zoom,width:(c.endMs-c.startMs)*zoom,backgroundImage:assets.find(a=>a.id===c.assetId)?.posterUrl?'linear-gradient(#12121866,#121218bb),url("'+assets.find(a=>a.id===c.assetId)?.posterUrl+'")':undefined}} onPointerDown={e=>{store.setState({selectedClipId:c.id});if(t.type==='video'||t.type==='audio')setTrack(t.id);gesture.current={clip:c,x:e.clientX,edge:(e.target as HTMLElement).dataset.edge||'move'};e.currentTarget.setPointerCapture(e.pointerId);}} onPointerCancel={()=>{gesture.current=null;}} onPointerUp={finish}><i data-edge="left"/>{c.name}<i data-edge="right"/></div>)}</div>)}<div ref={needle} className="needle"/></div></div></section></div>
      <aside className="inspector" aria-label="Inspector">
        <div role="tablist" aria-label="Inspector panels">{tabs.map((tab,i)=><button key={tab} id={'tab-'+i} role="tab" aria-selected={inspector===tab} aria-controls={'panel-'+i} tabIndex={inspector===tab?0:-1} onClick={()=>setInspector(tab)} onKeyDown={e=>{
          const next=e.key==='ArrowRight'?(i+1)%3:e.key==='ArrowLeft'?(i+2)%3:e.key==='Home'?0:e.key==='End'?2:-1;
          if(next>=0){e.preventDefault();e.stopPropagation();setInspector(tabs[next]);document.getElementById('tab-'+next)?.focus();}
        }}>{tab}</button>)}</div>
        <div className="ai-panel" role="tabpanel" id="panel-0" aria-labelledby="tab-0" hidden={inspector!=='AI Ops'}><AiReview projectId={project.id} prepare={async()=>{await save(true);return base.current;}} apply={async action=>{
      aiApplying.current=true;store.setState({writeLocked:true});play(false);
      try{
        await queue.current;
        if(store.getState().dirty)throw Error('Timeline has unsaved changes. Save and generate a new edit.');
        const previous=store.getState().timeline;
        const result=await action();
        if(store.getState().timeline!==previous)throw Error('AI edit was saved, but local edits changed during apply. Reload the project to review the saved version.');
        base.current=result.timeline.version;savedVersion.current=result.versionId;
        store.setState({writeLocked:false});store.getState().edit({type:'RESTORE',snapshot:result.timeline});store.setState({dirty:false,playheadMs:0});
        pendingCheckpoint.current=false;lastCheckpoint.current=Date.now();setStatus('Saved ✓');
      }finally{aiApplying.current=false;store.setState({writeLocked:false});}
    }}/></div>
        {tabs.slice(1).map((tab,i)=><div className="looks-panel" role="tabpanel" key={tab} id={'panel-'+(i+1)} aria-labelledby={'tab-'+(i+1)} hidden={inspector!==tab}><Looks store={store} panel={tab==='Captions'?'captions':'colour'}/></div>)}
      </aside>
    </div></main>;
}
