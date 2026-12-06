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
    case 'MOVE_CLIP':return `Move ${op.clipId} to ${op.toTrackId} at ${time(op.toStartMs)}`;
    default:return op.type;
  }
}
export function AiReview({projectId,prepare,apply}:{projectId:string;prepare:()=>Promise<number>;apply:(action:()=>Promise<{timeline:Timeline;versionId:string}>)=>Promise<void>}){
  const {getToken}=useAuth();
  const [prompt,setPrompt]=useState(''),[style,setStyle]=useState('Minimal'),[runs,setRuns]=useState<PlannerRun[]>([]);
  const [selected,setSelected]=useState(''),[rejected,setRejected]=useState<number[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState('');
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
  const active=runs.some(r=>['queued','running'].includes(r.status));
  const accepted=run?.plan?.ops.map((_,i)=>i).filter(i=>!rejected.includes(i))??[];
  async function perform(fn:()=>Promise<void>){setBusy(true);setError('');try{await fn();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  return <section aria-label="AI edit" className="ai-review"><h2>AI edit</h2>
    <p>Describe a cut, trim, split, delete, or move. Review every change before applying. Styles guide pacing only in this release.</p>
    <label>Edit prompt<textarea value={prompt} maxLength={4000} placeholder="Cut the pauses from my first video track" onChange={e=>setPrompt(e.target.value)}/></label>
    <label>Style reference<select value={style} onChange={e=>setStyle(e.target.value)}>{['Hormozi','Minimal','Cinematic','Podcast'].map(s=><option key={s}>{s}</option>)}</select></label>
    {!prompt.trim()&&<p>Enter the change you want to make.</p>}
    <button disabled={busy||active||!prompt.trim()} onClick={()=>void perform(async()=>{const baseVersion=await prepare();const result=await api(root,{prompt:prompt.trim(),styleRef:style,baseVersion}) as {aiRunId:string};setSelected(result.aiRunId);setRejected([]);await refresh();})}>Generate edit</button>
    {runs.length>0&&<label>AI runs<select value={run?.id??''} disabled={busy} onChange={e=>{setSelected(e.target.value);setRejected([]);setError('');}}>{runs.map(r=><option key={r.id} value={r.id}>{r.prompt} · {r.status}</option>)}</select></label>}
    {run&&<><p role="status">{run.stage}</p>{run.plan&&<><p>Confidence: {Math.round(run.plan.confidence*100)}%</p><ol>{run.plan.ops.map((op,i)=><li key={run.id+'-'+i}><strong>{describeOp(op)}</strong><p>{run.plan!.rationale[i]}</p>{run.status==='proposed'&&<span role="group" aria-label={'Operation '+(i+1)}><button disabled={busy} aria-pressed={!rejected.includes(i)} onClick={()=>setRejected(ids=>ids.filter(id=>id!==i))}>Accept</button><button disabled={busy} aria-pressed={rejected.includes(i)} onClick={()=>setRejected(ids=>[...new Set([...ids,i])])}>Reject</button></span>}</li>)}</ol></>}
    {run.status==='proposed'&&<><button disabled={busy||!accepted.length} onClick={()=>void perform(async()=>{await apply(async()=>await api(root+'/'+run.id+'/apply',{acceptedOpIds:accepted}) as {timeline:Timeline;versionId:string});await refresh();})}>Apply {accepted.length} of {run.plan?.ops.length} changes</button><button disabled={busy} onClick={()=>void perform(async()=>{await api(root+'/'+run.id+'/apply',{acceptedOpIds:[]});await refresh();})}>Discard</button></>}</>}
    {error&&<p role="alert">{error}</p>}
  </section>;
}
