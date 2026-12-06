import {createEmptyTimeline,applyOperation} from '@forgecut/shared';
import {geminiRequest,generatePlan,type PlannerContext} from './planner.js';
// Explicit provider smoke test: synthetic metadata only; no project media or transcripts.
const timeline=applyOperation(applyOperation(createEmptyTimeline('synthetic',{title:'Synthetic',fps:30,aspectRatio:'16:9'}),{type:'OPEN_TRACKS'}),{type:'ADD_CLIP',clip:{id:'clip',assetId:'asset',trackId:'video-1',name:'Synthetic shot',startMs:0,endMs:10000,sourceStartMs:0,sourceEndMs:10000,speed:1,volume:1,opacity:1,kind:'video',origin:'upload'}});
const context:PlannerContext={timeline,assets:[{id:'asset',durationMs:10000}],transcript:[{assetId:"asset",words:[{word:"Welcome",startMs:0,endMs:2000},{word:"back",startMs:4000,endMs:4600}],silences:[{startMs:2000,endMs:4000}]}]};
try{
  const providerFetch = globalThis.fetch;
  globalThis.fetch = async (...args) => {
    const response = await providerFetch(...args);
    console.log('HTTP', response.status, await response.clone().text());
    return response;
  };
  const request = geminiRequest(context, 'Cut the silences and remove the boring parts, keep only the best moments', 'Minimal');
  const plan = await generatePlan(context, 'smoke', async feedback => {
    const raw = await request(feedback);
    console.log(raw);
    return raw;
  });
  if (!plan.ops.every(op => ['CUT_RANGE','TRIM_CLIP','DELETE_CLIP'].includes(op.type))) throw Error('Unexpected operation');
  console.log('Cut-only plan validated.');
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Smoke test failed');
  process.exitCode = 1;
}
