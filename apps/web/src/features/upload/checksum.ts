export function checksum(file:File,signal:AbortSignal,onProgress:(fraction:number)=>void):Promise<string>{
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('../../workers/checksum.ts',import.meta.url),{type:'module'});
    const stop=()=>{worker.terminate();signal.removeEventListener('abort',abort);};
    const abort=()=>{stop();reject(new DOMException('Paused','AbortError'));};
    signal.addEventListener('abort',abort,{once:true});
    if(signal.aborted){abort();return;}
    worker.onmessage=(event:MessageEvent<{checksum?:string;error?:string;progress?:number}>)=>{
      if(event.data.checksum){stop();resolve(event.data.checksum);}
      else if(event.data.error){stop();reject(new Error(event.data.error));}
      else if(event.data.progress!==undefined)onProgress(event.data.progress);
    };
    worker.onerror=()=>{stop();reject(new Error('Checksum worker failed'));};
    worker.postMessage(file);
  });
}

