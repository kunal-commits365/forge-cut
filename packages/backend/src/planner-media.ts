import type {Sql} from 'postgres';
import type {PlannerAsset,PlannerTranscript} from '@forgecut/shared';

export async function plannerMedia(sql:Sql,projectId:string){
  const rows=await sql`select id,duration_ms,(mime like 'video/%' and proxy_key is not null and status='indexed') as ready from assets where project_id=${projectId}`;
  const segments=await sql`select s.asset_id,s.payload from index_segments s join assets a on a.id=s.asset_id where a.project_id=${projectId} order by s.asset_id,s.segment`;
  const assets:PlannerAsset[]=rows.map(a=>({id:a.id,durationMs:a.duration_ms??0,brollReady:a.ready&&a.duration_ms>0}));
  const transcript:PlannerTranscript[]=segments.map(s=>({
    assetId:s.asset_id,
    words:s.payload.words.map(({word,startMs,endMs}:PlannerTranscript['words'][number])=>({word,startMs,endMs})),
    silences:s.payload.silences.map(({startMs,endMs}:PlannerTranscript['silences'][number])=>({startMs,endMs})),
  }));
  return {assets,transcript};
}
