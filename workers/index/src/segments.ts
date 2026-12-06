export async function remainingSegments(durationMs:number,committed:ReadonlySet<number>,process:(segment:number)=>Promise<void>){
  const count=Math.ceil(durationMs/600000);
  const pending=Array.from({length:count},(_,i)=>i).filter(i=>!committed.has(i));
  for(let i=0;i<pending.length;i+=2){
    const results=await Promise.allSettled(pending.slice(i,i+2).map(process));
    for(const result of results)if(result.status==='rejected')throw result.reason;
  }
}
