import { openDB } from 'idb';
import type { UploadSession } from '@forgecut/shared';
export type UploadRecord={
  id:string;ownerId:string;projectId:string;filename:string;size:number;mime:string;
  checksum?:string;session?:UploadSession;state:'paused'|'hashing'|'uploading'|'completing'|'error';
  error?:string;confirmedBytes:number;
};
let opened:ReturnType<typeof openDB>|undefined;
const database=()=>opened ??= openDB('forgecut-uploads',1,{upgrade(db){db.createObjectStore('records',{keyPath:'id'});db.createObjectStore('files');}});
export async function saveRecord(record:UploadRecord){const db=await database();await db.put('records',record);}
export async function recordsFor(ownerId:string,projectId:string):Promise<UploadRecord[]>{
  const db=await database();return (await db.getAll('records')).filter((r:UploadRecord)=>r.ownerId===ownerId && r.projectId===projectId);
}
export async function saveFile(id:string,file:File){const db=await database();await db.put('files',file,id);}
export async function loadFile(id:string):Promise<File|undefined>{const db=await database();return db.get('files',id);}
export async function forgetUpload(id:string){
  const db=await database();const tx=db.transaction(['records','files'],'readwrite');
  await tx.objectStore('records').delete(id);await tx.objectStore('files').delete(id);await tx.done;
}

