import {test,expect} from './fixtures.js';
import {join,resolve} from 'node:path';
import {stat,readFile} from 'node:fs/promises';
import {ffmpegPath,ffprobePath} from '../../workers/ingest/src/binaries.js';
import {runBinary} from '../../workers/ingest/src/media.js';
import {projectRepository} from '../../apps/api/src/services/projects.js';
import {connection as sql} from '@forgecut/backend/db';
import {deleteObject} from '@forgecut/backend/storage';
import {download} from '@forgecut/backend/processing';

test('generated speech upload, transcript cut and signed 1080p export',async({page,request})=>{
  test.skip(process.env.FORGECUT_SPEECH_TEST!=='1','Uses configured Deepgram credentials and the generated speech fixture');
  const dir=resolve('.test-artifacts'),source=join(dir,'generated-speech.mp4');
  await stat(join(dir,'generated-speech.wav'));
  await runBinary(ffmpegPath!,['-v','error','-y','-f','lavfi','-i','testsrc2=size=320x180:rate=30','-i',join(dir,'generated-speech.wav'),'-shortest','-c:v','libx264','-c:a','aac',source]);
  const p=await projectRepository.create('upload-e2e-owner',{title:'Speech acceptance',fps:30,aspectRatio:'16:9'});
  try{
    await page.goto('/tests/editor.html#project/'+p.id);
    await page.getByLabel('Add videos',{exact:true}).setInputFiles(source);
    await page.getByRole('button',{name:'Add to timeline'}).click({timeout:120000});
    const panel=page.getByLabel('Transcript and exports'),word=panel.getByRole('button',{name:/^studio[.!?,]?$/i});
    await expect(word).toBeVisible({timeout:180000});await word.click();
    const video=page.locator('.monitor video[src]').first();await expect.poll(()=>video.evaluate((v:HTMLVideoElement)=>v.currentTime)).toBeGreaterThan(0);
    await panel.getByRole('button',{name:'Cut selection'}).click();await expect(page.locator('.segment')).toHaveCount(2);
    await panel.getByRole('button',{name:'Export 1080p MP4'}).click();
    const link=panel.getByRole('link',{name:'Download MP4'});await expect(link).toBeVisible({timeout:180000});
    const url=await link.getAttribute('href');expect(new URL(url!).searchParams.get('X-Amz-Expires')).toBe('86400');
    expect((await request.get(url!,{headers:{Range:'bytes=0-127'}})).status()).toBe(206);
    const [row]=await sql`select snapshot,object_key from media_exports where project_id=${p.id}`;
    const output=join(dir,'generated-speech-export.mp4');await download(row.object_key,output);
    const info=JSON.parse(await runBinary(ffprobePath,['-v','error','-show_streams','-show_format','-of','json',output]));
    expect(info.streams[0]).toMatchObject({width:1920,height:1080,codec_name:'h264'});
    expect(Math.abs(Number(info.format.duration)*1000-row.snapshot.durationMs)).toBeLessThan(100);
    const [asset]=await sql`select proxy_key from assets where project_id=${p.id}`;
    const proxy=join(dir,'generated-preview.mp4');await download(asset.proxy_key,proxy);
    for(const clip of row.snapshot.tracks[0].clips){
      const mid=(clip.endMs-clip.startMs)/2;
      const samples=[];
      for(const [file,ms] of [[proxy,clip.sourceStartMs+mid],[output,clip.startMs+mid]] as const){
        const rgb=file+'.rgb';
        await runBinary(ffmpegPath!,['-v','error','-y','-ss',String(ms/1000),'-i',file,'-frames:v','1','-vf','scale=16:9','-pix_fmt','rgb24','-f','rawvideo',rgb]);
        samples.push(await readFile(rgb));
      }
      expect(samples[0].length).toBe(432);
      const difference=samples[0].reduce((sum,x,i)=>sum+Math.abs(x-samples[1][i]),0)/432;
      expect(difference).toBeLessThan(12);
    }
  }finally{
    await page.close();
    const artifacts=await sql`select object_key from media_exports where project_id=${p.id}`;
    const media=await sql`select original_key,proxy_key,waveform_key,poster_key,sprite_key from assets where project_id=${p.id}`;
    for(const row of [...media,...artifacts])for(const key of Object.values(row))if(key)await deleteObject(String(key)).catch(()=>{});
    await sql`delete from media_exports where project_id=${p.id}`;await sql`delete from assets where project_id=${p.id}`;
    await sql`delete from timeline_versions where project_id=${p.id}`;await sql`delete from projects where id=${p.id}`;
  }
});
