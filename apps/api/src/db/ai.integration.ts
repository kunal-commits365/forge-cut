import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import Fastify from 'fastify';
import {connection as sql} from '@forgecut/backend/db';
import {applyOperation,createEmptyTimeline} from '@forgecut/shared';
import {aiRoutes} from '../routes/ai.js';

const id=randomUUID(),assetId=randomUUID(),owner='ai-test-'+randomUUID();
const app=Fastify();await app.register(async scope=>aiRoutes(scope,r=>r.headers.authorization==='Bearer owner'?owner:r.headers.authorization==='Bearer other'?'other':null));
const root='/api/projects/'+id+'/ai-edit';
const headers={authorization:'Bearer owner'};
try{
  let timeline=applyOperation(createEmptyTimeline(id,{title:'AI test',aspectRatio:'16:9',fps:30}),{type:'OPEN_TRACKS'});
  timeline=applyOperation(timeline,{type:'ADD_CLIP',clip:{id:'clip',trackId:'video-1',assetId,name:'Shot',startMs:0,endMs:2000,sourceStartMs:0,sourceEndMs:2000,speed:1,volume:1,opacity:1,kind:'video',origin:'upload'}});
  await sql`insert into projects(id,owner_id,title,aspect_ratio,fps) values(${id},${owner},'AI test','16:9',30)`;
  await sql`insert into assets(id,project_id,owner_id,request_id,filename,mime,size_bytes,original_key,upload_id,duration_ms) values(${assetId},${id},${owner},${randomUUID()},'test.mp4','video/mp4',1,'test','test',2000)`;
  await sql`insert into timeline_versions(id,project_id,version_number,timeline,label,source,created_by) values(${randomUUID()},${id},1,${JSON.stringify(timeline)}::jsonb,'Initial','user',${owner})`;
  assert.equal((await app.inject({method:'GET',url:root})).statusCode,401);
  assert.equal((await app.inject({method:'GET',url:root,headers:{authorization:'Bearer other'}})).statusCode,404);
  assert.equal((await app.inject({method:'POST',url:root,headers,payload:{prompt:' ',baseVersion:0}})).statusCode,400);
  async function proposal(ops:unknown[],baseVersion:number){
    const runId=randomUUID();
    const plan={ops,rationale:ops.map(()=> 'Test reason'),confidence:.9};
    await sql`insert into ai_runs(id,project_id,owner_id,prompt,base_version,snapshot,status,plan) values(${runId},${id},${owner},'Trim and split',${baseVersion},${JSON.stringify(timeline)}::jsonb,'proposed',${JSON.stringify(plan)}::jsonb)`;
    return runId;
  }
  const stockId=randomUUID();
  await sql`insert into assets(id,project_id,owner_id,request_id,filename,mime,size_bytes,original_key,upload_id,duration_ms,status,proxy_key) values(${stockId},${id},${owner},${randomUUID()},'stock.mp4','video/mp4',1,'test','stock',1000,'indexed','test-proxy')`;
  await sql`insert into media_indexes(asset_id,status) values(${assetId},'done')`;
  await sql`insert into index_segments(asset_id,segment,payload) values(${assetId},0,'{"words":[{"word":"databases","startMs":300,"endMs":700,"speaker":0}],"silences":[]}')`;
  const run=await proposal([
    {type:'TRIM_CLIP',clipId:'clip',newEndMs:1800},{type:'SPLIT_CLIP',clipId:'clip',atMs:1000},
    {type:'ADD_CAPTION_LAYER',trackId:'caption-1',styleId:'hormozi',source:'transcript',wordSync:true},
    {type:'INSERT_BROLL',trackId:'video-2',atMs:300,durationMs:400,assetId:stockId,sourceStartMs:0,reason:'Show databases'},
    {type:'APPLY_LUT_FILTER',trackId:'video-1',filterId:'warm-cinematic',intensity:.7},
  ],1);
  const apply=()=>app.inject({method:'POST',url:root+'/'+run+'/apply',headers,payload:{acceptedOpIds:[0,2,3,4]}});
  const [first,second]=await Promise.all([apply(),apply()]);
  assert.equal(first.statusCode,200,first.body);assert.equal(second.statusCode,200,second.body);
  assert.equal(first.json().versionId,second.json().versionId);
  assert.equal(first.json().timeline.tracks[0].clips.length,1);
  assert.equal(first.json().timeline.tracks[0].clips[0].filter.id,'warm-cinematic');
  assert.equal(first.json().timeline.tracks[1].clips[0].assetId,stockId);
  assert.equal(first.json().timeline.tracks.at(-1).clips[0].text.wordTimings[0].word,'databases');
  assert.equal(first.json().timeline.durationMs,1800);
  assert.equal(Number((await sql`select count(*) from timeline_versions where project_id=${id}`)[0].count),2);
  const bad=await proposal([{type:'TRIM_CLIP',clipId:'clip',newEndMs:1600},{type:'DELETE_CLIP',clipId:'unknown'}],2);
  const failure=await app.inject({method:'POST',url:root+'/'+bad+'/apply',headers,payload:{acceptedOpIds:[0,1]}});
  assert.equal(failure.statusCode,422,failure.body);assert.equal(failure.json().failingOp,1);
  assert.equal(Number((await sql`select count(*) from timeline_versions where project_id=${id}`)[0].count),2);
  assert.equal((await sql`select status from ai_runs where id=${bad}`)[0].status,'proposed');
  const discard=await app.inject({method:'POST',url:root+'/'+bad+'/apply',headers,payload:{acceptedOpIds:[]}});assert.equal(discard.statusCode,200);
  const stale=await proposal([{type:'DELETE_CLIP',clipId:'clip'}],2);
  await sql`update timeline_versions set timeline=jsonb_set(timeline,'{version}','3') where id=${first.json().versionId}`;
  assert.equal((await app.inject({method:'POST',url:root+'/'+stale+'/apply',headers,payload:{acceptedOpIds:[0]}})).statusCode,409);
  assert.equal((await app.inject({method:'POST',url:root+'/'+stale+'/apply',headers:{authorization:'Bearer other'},payload:{acceptedOpIds:[0]}})).statusCode,404);
  assert.equal((await app.inject({method:'POST',url:root,headers,payload:{prompt:'Trim the ending',styleRef:'Minimal',baseVersion:3}})).statusCode,202);
  console.log('AI API: ownership, review subset, concurrent idempotency, rollback, discard and stale-base checks passed');
}finally{
  await sql`delete from ai_runs where project_id=${id}`;
  await sql`delete from timeline_versions where project_id=${id}`;
  await sql`delete from assets where project_id=${id}`;
  await sql`delete from projects where id=${id}`;
  await app.close();await sql.end();
}
