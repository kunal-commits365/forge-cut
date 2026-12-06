export function putPart(url:string,blob:Blob,signal:AbortSignal,progress:(bytes:number)=>void):Promise<string>{
  return new Promise((resolve,reject)=>{
    const xhr=new XMLHttpRequest();
    const cleanup=()=>signal.removeEventListener('abort',abort);
    const abort=()=>xhr.abort();
    xhr.open('PUT',url);xhr.timeout=120_000;
    xhr.upload.onprogress=event=>progress(event.loaded);
    xhr.onload=()=>{cleanup();const etag=xhr.getResponseHeader('ETag');if(xhr.status>=200&&xhr.status<300&&etag)resolve(etag);else reject(new Error('Part upload failed; check storage CORS and retry'));};
    xhr.onerror=xhr.ontimeout=()=>{cleanup();reject(new Error('Network interrupted'));};
    xhr.onabort=()=>{cleanup();reject(new DOMException('Paused','AbortError'));};
    signal.addEventListener('abort',abort,{once:true});
    if(signal.aborted){cleanup();reject(new DOMException('Paused','AbortError'));return;}
    xhr.send(blob);
  });
}
export async function delay(ms:number,signal:AbortSignal){
  await new Promise<void>((resolve,reject)=>{
    const abort=()=>{clearTimeout(timer);reject(new DOMException('Paused','AbortError'));};
    const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve();},ms);
    signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();
  });
}

