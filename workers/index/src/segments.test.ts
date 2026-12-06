import {it,expect} from 'vitest';
import {remainingSegments} from './segments.js';
import {detectSilences} from './analyze.js';
it('resumes a three-hour schedule after a failed segment without repeating committed segments',async()=>{
  const done=new Set<number>();let active=0,peak=0;
  async function process(i:number){peak=Math.max(peak,++active);await Promise.resolve();active--;if(i===2)throw Error('provider');done.add(i);}
  await expect(remainingSegments(10800000,done,process)).rejects.toThrow('provider');
  expect([...done]).toEqual([0,1,3]);const processed:number[]=[];
  await remainingSegments(10800000,done,async i=>{processed.push(i);done.add(i);});
  expect(peak).toBe(2);expect(processed).not.toContain(3);expect(done.size).toBe(18);
});
it('places a pause on the source clock after the ten-minute boundary',()=>{
  const pcm=Buffer.alloc(32000);for(let i=25600;i<pcm.length;i+=2)pcm.writeInt16LE(10000,i);
  expect(detectSilences(pcm,600000)).toEqual([{startMs:600000,endMs:600800}]);
});
