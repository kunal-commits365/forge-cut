import {expect,it,vi,afterEach} from 'vitest';
import {createEmptyTimeline,applyOperation} from '@forgecut/shared';
import {generatePlan,plannerInput,geminiRequest,type PlannerContext} from './planner.js';
const timeline=applyOperation(applyOperation(createEmptyTimeline('p',{title:'Test',fps:30,aspectRatio:'16:9'}),{type:'OPEN_TRACKS'}),{type:'ADD_CLIP',clip:{id:'c',assetId:'a',trackId:'video-1',name:'https://private.invalid/key',startMs:0,endMs:1000,sourceStartMs:0,sourceEndMs:1000,speed:1,volume:1,opacity:1,kind:'video',origin:'upload'}});
const context:PlannerContext={timeline,assets:[{id:'a',durationMs:1000}],transcript:[]};
const valid={ops:[{type:'SPLIT_CLIP',clipId:'c',atMs:500}],rationale:['Separate the phrases'],confidence:.9};
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
it('retries invalid JSON and invalid context, then returns a validated plan on attempt three',async()=>{
  const request=vi.fn().mockResolvedValueOnce('not json').mockResolvedValueOnce(JSON.stringify({...valid,ops:[{type:'DELETE_CLIP',clipId:'missing'}]})).mockResolvedValueOnce(JSON.stringify(valid));
  expect(await generatePlan(context,'run',request)).toEqual(valid);expect(request).toHaveBeenCalledTimes(3);
});
it('stops after two retries and leaves the timeline untouched',async()=>{
  const before=JSON.stringify(timeline),request=vi.fn().mockResolvedValue('{"ops":[{"type":"EXEC"}]}');
  await expect(generatePlan(context,'run',request)).rejects.toThrow('No changes');
  expect(request).toHaveBeenCalledTimes(3);expect(JSON.stringify(timeline)).toBe(before);
});
it('honors the persisted attempt budget after a restart',async()=>{
  const request=vi.fn().mockResolvedValue('broken'),reserve=vi.fn().mockResolvedValueOnce(true).mockResolvedValue(false);
  await expect(generatePlan(context,'run',request,reserve)).rejects.toThrow();expect(request).toHaveBeenCalledTimes(1);
});
it('omits media names, storage metadata and URLs from context',()=>{
  const input=plannerInput(context,'Cut https://private.invalid/?signature=secret');
  expect(input).not.toContain('private.invalid');expect(input).not.toContain('secret');expect(input).not.toContain('name');
});
it('uses Gemini JSON mode with a server-side key and rejects truncated output',async()=>{
  vi.stubEnv('GEMINI_API_KEY','test-key');
  const fetcher=vi.fn().mockResolvedValue({ok:true,json:async()=>({candidates:[{finishReason:'MAX_TOKENS',content:{parts:[{text:JSON.stringify(valid)}]}}]})});vi.stubGlobal('fetch',fetcher);
  await expect(geminiRequest(context,'Split')('')).rejects.toThrow('Incomplete');
  expect(fetcher.mock.calls[0][0]).not.toContain('test-key');
  expect(JSON.parse(fetcher.mock.calls[0][1].body).generationConfig.responseMimeType).toBe('application/json');
});

it('requires B-roll fields during provider decoding',async()=>{
  const {responseSchema}=await import('./response-schema.js');
  const insert=responseSchema.properties.ops.items.anyOf.find(schema=>schema.properties.type.enum.includes('INSERT_BROLL'));
  expect(insert?.required).toEqual(['type','trackId','atMs','durationMs','assetId','sourceStartMs','reason']);
  expect(insert?.additionalProperties).toBe(false);
});
