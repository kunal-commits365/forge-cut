import {test,expect} from './fixtures.js';
import {randomUUID} from 'node:crypto';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {connection as sql} from '@forgecut/backend/db';
import {putObject,deleteObject} from '@forgecut/backend/storage';
import {download} from '@forgecut/backend/processing';
import {applyOperation} from '../../packages/shared/src/index.js';
import {projectRepository} from '../../apps/api/src/services/projects.js';
import {runBinary} from '../../workers/ingest/src/media.js';
import {ffmpegPath} from '../../workers/ingest/src/binaries.js';
import {render} from '../../workers/render/src/encode.js';

test('history preview, restore and export use the selected immutable snapshot',async({page,request})=>{
  const owner='upload-e2e-owner',project=await projectRepository.create(owner,{title:'History parity',fps:30,aspectRatio:'16:9'});
  const dir=await mkdtemp(join(tmpdir(),'history-parity-')),id=randomUUID();
  const root='/api/projects/'+project.id,headers={authorization:'Bearer upload-e2e-session'};
  const original='history-test/'+id+'/original.mp4',proxy='history-test/'+id+'/proxy.mp4';
  let exported:string|undefined;
  try{
    const source=join(dir,'source.mp4');
    await runBinary(ffmpegPath!,['-v','error','-f','lavfi','-i','color=c=0x809060:s=320x180:r=30:d=1','-c:v','libx264',source]);
    const bytes=await readFile(source);
    for(const key of [original,proxy])await putObject(key,bytes,'video/mp4',bytes.length);
    await sql`insert into assets(id,project_id,owner_id,request_id,filename,mime,size_bytes,original_key,upload_id,status,proxy_key,duration_ms,has_audio) values(${id},${project.id},${owner},${id},'History.mp4','video/mp4',${bytes.length},${original},'fixture','indexed',${proxy},1000,false)`;
    const lanes=applyOperation(project.timeline,{type:'OPEN_TRACKS'});
    const target=applyOperation(lanes,{type:'ADD_CLIP',clip:{id:'shot',assetId:id,name:'Original cut',trackId:'video-1',kind:'video',origin:'upload',startMs:0,endMs:500,sourceStartMs:100,sourceEndMs:600,speed:1,volume:0,opacity:1,filter:{type:'preset',id:'bw',intensity:1}}});
    const save=async(timeline:typeof target,base:number)=>{
      const response=await request.put(root+'/timeline',{headers,data:{timeline,base}});expect(response.ok()).toBe(true);return response.json();
    };
    const first=await save(target,1),second=await save(applyOperation(target,{type:'DELETE_CLIP',clipId:'shot'}),first.version);
    expect(first.versionId).not.toBe(second.versionId);
    const prior=(await (await request.get(root+'/timeline/versions/'+first.versionId,{headers})).json()).timeline;
    await page.goto('/tests/editor.html#project/'+project.id);await page.getByRole('button',{name:'Version history'}).click();
    const drawer=page.getByRole('dialog',{name:'Version history'});
    await drawer.getByRole('button',{name:'Preview v2',exact:true}).click();
    await expect(drawer.getByText('Previewing v2 · Read-only')).toBeVisible();
    await drawer.locator('video[src]').evaluate(async(v:HTMLVideoElement)=>{if(v.readyState<2)await new Promise<void>(resolve=>v.addEventListener('loadeddata',()=>resolve(),{once:true}));});
    await page.keyboard.press('Delete');
    const image=join(dir,'preview.png');await drawer.locator('.monitor > div').screenshot({path:image});
    await drawer.getByRole('button',{name:'Restore v2'}).click();
    await drawer.getByRole('button',{name:'Confirm restore'}).click();await expect(drawer).toHaveCount(0);
    const versions=await sql`select id,timeline from timeline_versions where project_id=${project.id} order by version_number`;
    expect(versions).toHaveLength(4);expect(versions[1].timeline).toEqual(prior);
    expect(versions[3].timeline).toEqual({...prior,version:second.version+1,updatedAt:versions[3].timeline.updatedAt});
    await page.getByRole('button',{name:'Export 1080p MP4'}).click();
    const jobs=()=>sql`select id,version_id,snapshot from media_exports where project_id=${project.id}`;
    await expect.poll(async()=>(await jobs()).length).toBe(1);const [job]=await jobs();
    expect(job.version_id).toBe(versions[3].id);expect(job.snapshot).toEqual(versions[3].timeline);
    await render(job.id,async()=>{});exported='exports/'+project.id+'/'+job.id+'.mp4';
    const output=join(dir,'output.mp4');await download(exported,output);
    async function pixel(path:string){const raw=path+'.rgb';await runBinary(ffmpegPath!,['-v','error','-i',path,'-frames:v','1','-vf','crop=8:8:iw/2:ih/2,scale=1:1','-pix_fmt','rgb24','-f','rawvideo',raw]);return readFile(raw);}
    const a=await pixel(image),b=await pixel(output);expect(a[0]).toBeGreaterThan(80);expect(a.every((v,i)=>Math.abs(v-b[i])<=6)).toBe(true);
  }finally{
    await page.close();await sql`delete from media_exports where project_id=${project.id}`;await sql`delete from timeline_versions where project_id=${project.id}`;
    await sql`delete from assets where project_id=${project.id}`;await sql`delete from projects where id=${project.id}`;
    await Promise.all([original,proxy,...(exported?[exported]:[])].map(deleteObject));await rm(dir,{recursive:true,force:true});
  }
});

