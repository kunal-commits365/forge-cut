import type {FastifyInstance,FastifyRequest} from 'fastify';
import {randomUUID} from 'node:crypto';
import {createReadStream,createWriteStream} from 'node:fs';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Readable,Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {z} from 'zod';
import {connection as sql} from '@forgecut/backend/db';
import {putObject,deleteObject} from '@forgecut/backend/storage';
import {MAX_PROJECT_FILES} from '@forgecut/shared';
import {searchStock,stockDownload,providerName} from '../services/stock-providers.js';
// Registered inside processingRoutes so the project ownership hook covers both endpoints.
export function stockRoutes(app:FastifyInstance,user:(r:FastifyRequest)=>string|null){
  app.get<{Params:{id:string}}>('/api/projects/:id/stock',async(req,reply)=>{
    const query=z.object({keyword:z.string().trim().min(1).max(120)}).safeParse(req.query);
    if(!query.success)return reply.code(400).send({error:'Enter a transcript keyword'});
    return searchStock(query.data.keyword);
  });
  app.post<{Params:{id:string}}>('/api/projects/:id/stock/import',async(req,reply)=>{
    const body=z.object({videoId:z.number().int().positive(),provider:providerName.default('pexels')}).strict().safeParse(req.body);
    if(!body.success)return reply.code(400).send({error:'Choose a stock video'});
    const {provider,videoId}=body.data;
    const project=req.params.id,filename=(provider==='pixabay'?'Pixabay':'Pexels')+'-'+videoId+'.mp4',tag=provider+':'+videoId;
    const lookup=await sql`select id from assets where project_id=${project} and upload_id=${tag}`;
    if(lookup.length)return {assetId:lookup[0].id};
    const url=await stockDownload(provider,videoId);
    const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(90000)});
    if(!response.ok||!response.body)throw Error('Stock download unavailable');
    const maximum=128*1024*1024;
    const dir=await mkdtemp(join(tmpdir(),'forge-stock-')),path=join(dir,'original.mp4');
    const id=randomUUID(),key='projects/'+project+'/originals/'+id+'/'+filename;
    let size=0,stored=false;
    try{
      await pipeline(Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]),new Transform({transform(chunk:Buffer,_encoding,done){
        size+=chunk.length;done(size>maximum?Error('Stock video exceeds 128 MB'):null,chunk);
      }}),createWriteStream(path));
      const assetId=await sql.begin(async tx=>{
        await tx`select id from projects where id=${project} for update`;
        const existing=await tx`select id,upload_id from assets where project_id=${project} and status<>'aborted'`;
        const duplicate=existing.find(a=>a.upload_id===tag);if(duplicate)return duplicate.id;
        if(existing.length>=MAX_PROJECT_FILES)throw Object.assign(Error('Project media limit reached'),{statusCode:409});
        await putObject(key,createReadStream(path),'video/mp4',size);stored=true;
        await tx`insert into assets(id,project_id,owner_id,request_id,filename,mime,size_bytes,original_key,upload_id,status) values(${id},${project},${user(req)!},${id},${filename},'video/mp4',${size},${key},${tag},'uploaded')`;
        return id;
      });
      return {assetId};
    }catch(error){if(stored)await deleteObject(key);throw error;}finally{await rm(dir,{recursive:true,force:true});}
  });
}
