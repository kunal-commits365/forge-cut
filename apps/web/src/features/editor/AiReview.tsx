import {useCallback,useEffect,useState} from 'react';
import {useAuth} from '@clerk/react';
import {io} from 'socket.io-client';
import type {PlannerRun,Timeline,TimelineOp} from '@forgecut/shared';
import {requestApi} from '../../lib/api.js';

export function describeOp(op:TimelineOp){
  const time=(ms:number)=>(ms/1000).toFixed(2)+'s';
  switch(op.type){
    case 'CUT_RANGE':return `Cut ${time(op.startMs)}–${time(op.endMs)} on ${op.trackId}`;
    case 'TRIM_CLIP':return `Trim ${op.clipId}${op.newStartMs!==undefined?' from '+time(op.newStartMs):''}${op.newEndMs!==undefined?' to '+time(op.newEndMs):''}`;
    case 'SPLIT_CLIP':return `Split ${op.clipId} at ${time(op.atMs)}`;
    case 'DELETE_CLIP':return `Delete ${op.clipId} and close its gap`;
    case 'ADD_CAPTION_LAYER':return `Generate ${op.styleId} captions from V1${op.wordSync?' with word sync':''}`;
    case 'INSERT_BROLL':return `Insert B-roll on ${op.trackId} at ${time(op.atMs)} for ${time(op.durationMs)}`;
    case 'APPLY_LUT_FILTER':return `Grade ${op.clipId??op.trackId} with ${op.filterId} at ${Math.round(op.intensity*100)}%`;
    case 'MOVE_CLIP':return `Move ${op.clipId} to ${op.toTrackId} at ${time(op.toStartMs)}`;
    default:return op.type;
  }
}
export function AiReview({projectId,prepare,apply}:{projectId:string;prepare:()=>Promise<number>;apply:(action:()=>Promise<{timeline:Timeline;versionId:string}>)=>Promise<void>}){
  const {getToken}=useAuth();
  const [prompt,setPrompt]=useState(''),[style,setStyle]=useState('Minimal'),[runs,setRuns]=useState<PlannerRun[]>([]);
  const [selected,setSelected]=useState(''),[rejected,setRejected]=useState<number[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [card,setCard]=useState(0);
  const root='/api/projects/'+projectId+'/ai-edit';
  const api=useCallback(async(path:string,body?:unknown)=>requestApi(path,await getToken(),body===undefined?{}:{method:'POST',body:JSON.stringify(body)}),[getToken]);
  const refresh=useCallback(async()=>setRuns(await api(root) as PlannerRun[]),[api,root]);
  useEffect(()=>{
    let active=true;
    const load=()=>{if(active)void refresh().catch(e=>{if(active)setError(e.message);});};
    load();
    const socket=io({transports:['websocket'],auth:async cb=>cb({token:await getToken()})});
    socket.on('connect',()=>socket.emit('project:join',projectId,load));
    socket.on('job:progress',event=>{if(event.projectId===projectId&&event.type==='ai-plan')load();});
    return()=>{active=false;socket.disconnect();};
  },[refresh,getToken,projectId]);
  const run=runs.find(r=>r.id===selected)??runs[0];
  const index=Math.min(card,Math.max(0,(run?.plan?.ops.length??1)-1));
  const active=runs.some(r=>['queued','running'].includes(r.status));
  const accepted=run?.plan?.ops.map((_,i)=>i).filter(i=>!rejected.includes(i))??[];
  async function perform(fn:()=>Promise<void>){setBusy(true);setError('');try{await fn();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  return <section aria-label="AI edit" className="ai-review"><h2>AI edit</h2>
    <details key={run?.id??'new'} open={!run?.plan}><summary>Edit prompt</summary>
    <label>Edit prompt<textarea value={prompt} maxLength={4000} placeholder="Cut the pauses from my first video track" onChange={e=>setPrompt(e.target.value)}/></label>
    <label>Style reference<select value={style} onChange={e=>setStyle(e.target.value)}>{['Hormozi','Minimal','Cinematic','Podcast'].map(s=><option key={s}>{s}</option>)}</select></label>
    {!prompt.trim()&&<p>Enter the change you want to make.</p>}
    <button disabled={busy||active||!prompt.trim()} onClick={()=>void perform(async()=>{const baseVersion=await prepare();const result=await api(root,{prompt:prompt.trim(),styleRef:style,baseVersion}) as {aiRunId:string};setCard(0);setSelected(result.aiRunId);setRejected([]);await refresh();})}>Generate edit</button></details>
    {runs.length>0&&<label>AI runs<select value={run?.id??''} disabled={busy} onChange={e=>{setCard(0);setSelected(e.target.value);setRejected([]);setError('');}}>{runs.map(r=><option key={r.id} value={r.id}>{r.prompt} · {r.status}</option>)}</select></label>}
    {run&&<><p role="status">{run.stage}</p>{run.plan&&<div className="op-review">
      <label>Operation <select aria-label="Review operation" value={index} onChange={e=>setCard(Number(e.target.value))}>{run.plan.ops.map((op,i)=><option key={i} value={i}>{i+1} of {run.plan!.ops.length} / {describeOp(op)}</option>)}</select></label>
      <article className="op-card"><small>AI / {Math.round(run.plan.confidence*100)}% run confidence</small><strong>{describeOp(run.plan.ops[index])}</strong><p>{run.plan.rationale[index]}</p>
      {run.status==='proposed'&&<span role="group" aria-label={'Operation '+(index+1)}><button disabled={busy} aria-pressed={!rejected.includes(index)} onClick={()=>setRejected(ids=>ids.filter(id=>id!==index))}>Accept</button><button disabled={busy} aria-pressed={rejected.includes(index)} onClick={()=>setRejected(ids=>[...new Set([...ids,index])])}>Reject</button></span>}</article>
    </div>}
    {run.status==='proposed'&&<footer><button disabled={busy||!accepted.length} onClick={()=>void perform(async()=>{await apply(async()=>await api(root+'/'+run.id+'/apply',{acceptedOpIds:accepted}) as {timeline:Timeline;versionId:string});await refresh();})}>Apply {accepted.length} of {run.plan?.ops.length} changes</button><button disabled={busy} onClick={()=>void perform(async()=>{await api(root+'/'+run.id+'/apply',{acceptedOpIds:[]});await refresh();})}>Discard</button></footer>}</>}
    {error&&<p role="alert">{error}</p>}
  </section>;
}
