import {chromium} from '@playwright/test';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {compileRender} from '@forgecut/shared';
import {ffmpegPath} from '../../../workers/ingest/src/binaries.js';
import {runBinary} from '../../../workers/ingest/src/media.js';
import {encode} from '../../../workers/render/src/encode.js';
const dir=await mkdtemp(join(tmpdir(),'forge-parity-'));
const server=await createServer({configFile:false,plugins:[react()],root:fileURLToPath(new URL('../',import.meta.url)),server:{host:'127.0.0.1',port:0}});
const browser=await chromium.launch();
try{
  await server.listen();
  const page=await browser.newPage();
  const source=join(dir,'proxy.mp4');
  await runBinary(ffmpegPath,['-v','error','-f','lavfi','-i','color=c=0x809060:s=320x180:r=30:d=1','-c:v','libx264',source]);
  await page.route('**/fixture.mp4',route=>route.fulfill({path:source,contentType:'video/mp4'}));
  await page.goto(server.resolvedUrls.local[0]+'tests/looks.html');
  await page.waitForFunction(()=>document.querySelector('video')?.readyState>=2);
  async function captionAt(ms){
    return page.evaluate(ms=>{window.fixture.seek(ms);const canvas=document.querySelector('canvas');return canvas.getContext('2d').getImageData(900,840,150,150).data.some((v,i)=>i%4===3&&v>128);},ms);
  }
  for(const [ms,visible] of [[299,false],[300,true],[599,true],[600,false]])assert.equal(await captionAt(ms),visible);
  const samples=[];
  for(const [id,intensity] of [['warm-cinematic',.7],['bw',1],['bw',.3]]){
    await page.evaluate(([id,intensity])=>window.fixture.grade({type:'preset',id,intensity}),[id,intensity]);
    await page.waitForTimeout(150);
    const monitor=page.locator('.monitor > div'),png=join(dir,'preview.png');
    await monitor.screenshot({path:png});
    const timeline=await page.evaluate(()=>window.fixture.snapshot()),texts=[],output=join(dir,'out.mp4');
    await encode([source],compileRender(timeline,[{id:'source',hasAudio:false}],texts),output,1000,()=>{},texts);
    async function rgb(path){const raw=join(dir,'sample.rgb');await runBinary(ffmpegPath,['-v','error','-y','-i',path,'-frames:v','1','-vf','crop=8:8:iw/2:ih/2,scale=1:1','-pix_fmt','rgb24','-f','rawvideo',raw]);return Array.from(await readFile(raw));}
    const preview=await rgb(png),rendered=await rgb(output);
    assert.ok(preview.every((v,i)=>Math.abs(v-rendered[i])<=6),JSON.stringify({id,intensity,preview,rendered}));
    samples.push(preview.join(','));console.log(id,intensity,preview,rendered);
  }
  assert.equal(new Set(samples).size,3);
}finally{await browser.close();await server.close();await rm(dir,{recursive:true,force:true});}
