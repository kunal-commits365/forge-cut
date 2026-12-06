import { PART_SIZE,MAX_FILE_SIZE,mediaMime,type UploadSession,type UploadedPart } from '@forgecut/shared';
import { requestApi } from '../../lib/api.js';
import { checksum } from './checksum.js';
import { putPart,delay } from './transport.js';
import { saveRecord,saveFile,loadFile,forgetUpload,recordsFor,type UploadRecord } from './store.js';
type Listener=(record:UploadRecord,transferred:number,hashProgress?:number)=>void;
export class Uploader {
  private controllers=new Map<string,AbortController>();
  private tasks=new Map<string,Promise<void>>();
  private activeParts=0;
  constructor(private token:()=>Promise<string|null>,private notify:Listener,private completed:(id:string)=>void){}
  private api(path:string,init?:RequestInit){return this.token().then(token=>requestApi(path,token,init));}
  async add(file:File,ownerId:string,projectId:string){
    if(file.size<=0||file.size>MAX_FILE_SIZE||!mediaMime(file.name,file.type))throw new Error('Choose MP4, MOV, WebM or MKV, up to 5 GB');
    const record:UploadRecord={id:crypto.randomUUID(),ownerId,projectId,filename:file.name,size:file.size,mime:mediaMime(file.name,file.type)!,state:'paused',confirmedBytes:0};
    await saveRecord(record);
    try{await saveFile(record.id,file);}catch(error){console.warn('File retention unavailable',error instanceof Error?error.name:'Storage error');record.error='This browser could not retain the file. Reselect it to resume after closing the tab.';await saveRecord(record);}
    this.notify(record,0);void this.resume(record,file);return record;
  }
  pause(id:string){this.controllers.get(id)?.abort();}
  dispose(){for(const c of this.controllers.values())c.abort();}
  async cancel(record:UploadRecord){
    this.pause(record.id);await this.tasks.get(record.id);
    const saved=(await recordsFor(record.ownerId,record.projectId)).find(r=>r.id===record.id);
    record=saved || record;
    if(record.session)await this.api(`/api/assets/${record.session.assetId}/abort`,{method:'POST',body:'{}'});
    await forgetUpload(record.id);this.completed(record.id);
  }
  async resume(record:UploadRecord,selected?:File){
    if(this.tasks.has(record.id))return this.tasks.get(record.id);
    const controller=new AbortController();this.controllers.set(record.id,controller);
    const task=this.run(record,selected,controller).finally(()=>{this.controllers.delete(record.id);this.tasks.delete(record.id);});
    this.tasks.set(record.id,task);return task;
  }
  private async run(record:UploadRecord,selected:File|undefined,controller:AbortController){
    const signal=controller.signal;const inFlight=new Map<number,number>();
    const emit=()=>this.notify({...record},record.confirmedBytes+[...inFlight.values()].reduce((a,b)=>a+b,0));
    const check=()=>{if(signal.aborted)throw new DOMException('Paused','AbortError');};
    try{
      const file=selected || await loadFile(record.id);
      if(!file)throw new Error('Reselect the original file to resume');
      if(file.size!==record.size||file.name!==record.filename)throw new Error('Select the same file name and size');
      record.state='hashing';emit();
      const digest=await checksum(file,signal,fraction=>this.notify({...record},record.confirmedBytes,fraction));
      if(record.checksum && digest!==record.checksum)throw new Error('Selected file checksum does not match the original');
      record.checksum=digest;await saveRecord(record);check();
      if(!record.session){
        record.session=await this.api('/api/assets/init-upload',{method:'POST',headers:{'Idempotency-Key':record.id},body:JSON.stringify({projectId:record.projectId,filename:record.filename,size:record.size,mime:record.mime,checksum:digest})}) as UploadSession;
        await saveRecord(record);
      }
      check();
      const session=record.session;
      const remote=await this.api(`/api/assets/${session.assetId}/parts`) as {status:string;parts:UploadedPart[]};
      if(remote.status!=='uploading'){
        if(remote.status==='aborted')throw new Error('This upload was cancelled');
        await forgetUpload(record.id);this.completed(record.id);return;
      }
      const done=new Map(remote.parts.map(p=>[p.partNumber,p]));
      record.confirmedBytes=remote.parts.reduce((sum,p)=>sum+(p.size||0),0);
      record.state='uploading';record.error=undefined;await saveRecord(record);emit();
      const pending=Array.from({length:session.partCount},(_,i)=>i+1).filter(n=>!done.has(n));
      let next=0;let firstFailure:unknown;
      const upload=async()=>{
        while(next<pending.length){
          check();const partNumber=pending[next++];
          while(this.activeParts>=4)await delay(50,signal);
          check();this.activeParts++;
          try{
            for(let attempt=0;attempt<4;attempt++){
              check();
              try{
                const result=await this.api(`/api/assets/${session.assetId}/part-urls`,{method:'POST',body:JSON.stringify({uploadId:session.uploadId,partNumbers:[partNumber]})}) as {urls:{url:string}[]};
                check();const blob=file.slice((partNumber-1)*PART_SIZE,partNumber*PART_SIZE);
                const etag=await putPart(result.urls[0].url,blob,signal,bytes=>{inFlight.set(partNumber,bytes);emit();});
                done.set(partNumber,{partNumber,etag,size:blob.size});inFlight.delete(partNumber);
                record.confirmedBytes+=blob.size;await saveRecord({...record});emit();break;
              }catch(error){inFlight.delete(partNumber);if(signal.aborted||attempt===3)throw error;await delay(500*2**attempt,signal);}
            }
          }finally{this.activeParts--;}
        }
      };
      const results=await Promise.allSettled(Array.from({length:3},()=>upload().catch(error=>{if(firstFailure===undefined)firstFailure=error;controller.abort();throw error;})));
      const failure=results.find(r=>r.status==='rejected');
      if(failure?.status==='rejected')throw firstFailure || failure.reason;
      check();record.state='completing';emit();await saveRecord(record);
      await this.api(`/api/assets/${session.assetId}/complete`,{method:'POST',body:JSON.stringify({uploadId:session.uploadId,parts:[...done.values()].sort((a,b)=>a.partNumber-b.partNumber).map(({partNumber,etag})=>({partNumber,etag}))})});
      await forgetUpload(record.id);this.completed(record.id);
    }catch(error){
      record.state=error instanceof DOMException&&error.name==='AbortError'?'paused':'error';
      record.error=record.state==='error'?(error instanceof Error?error.message:'Upload failed'):undefined;
      await saveRecord(record).catch(()=>{});inFlight.clear();emit();
    }
  }
}

