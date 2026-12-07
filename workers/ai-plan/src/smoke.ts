import {createEmptyTimeline,applyOperation,applyPlan} from '@forgecut/shared';
import {geminiRequest,generatePlan,type PlannerContext} from './planner.js';
// Explicit provider smoke test: synthetic metadata only; no project media or transcripts.
const timeline=applyOperation(applyOperation(createEmptyTimeline('synthetic',{title:'Synthetic',fps:30,aspectRatio:'16:9'}),{type:'OPEN_TRACKS'}),{type:'ADD_CLIP',clip:{id:'clip',assetId:'asset',trackId:'video-1',name:'Synthetic shot',startMs:0,endMs:10000,sourceStartMs:0,sourceEndMs:10000,speed:1,volume:1,opacity:1,kind:'video',origin:'upload'}});
const context:PlannerContext={timeline,assets:[{id:'asset',durationMs:10000,brollReady:true},{id:'server-room',durationMs:5000,brollReady:true}],transcript:[{
  assetId:'asset',words:[{word:'Welcome',startMs:0,endMs:2000},{word:'Scaling',startMs:4000,endMs:4500},{word:'databases',startMs:4500,endMs:5200}],silences:[{startMs:2000,endMs:4000}],
}]};
const prompt='Cut the silences, add Hormozi-style captions, insert B-roll when I talk about scaling databases, warm cinematic grade';
try{
  const request=geminiRequest(context,prompt,'Minimal');
  const plan=await generatePlan(context,'smoke',async feedback=>{
    try{return await request(feedback);}
    catch(error){console.error(error instanceof Error?error.message:'Provider unavailable');throw error;}
  });
  const result=applyPlan(timeline,plan,context.assets,'smoke',undefined,context.transcript);
  if(result.durationMs>=timeline.durationMs ||
    !result.tracks.find(t=>t.id==='caption-1')?.clips.some(c=>c.text?.styleId==='hormozi' && c.text.wordTimings?.length) ||
    !result.tracks.find(t=>t.id==='video-2')?.clips.some(c=>c.assetId==='server-room' && c.startMs<3200 && c.endMs>2000) ||
    !result.tracks.find(t=>t.id==='video-1')?.clips.every(c=>c.filter?.id==='warm-cinematic' && c.filter.intensity>0))
    throw Error('Generated timeline did not satisfy the full example prompt');
  console.log('Full example validated:',plan.ops.map(op=>op.type).join(', '));
}catch(error){
  console.error(error instanceof Error?error.message:'Smoke test failed');
  process.exitCode=1;
}
