import { expect,it } from 'vitest';
import { InitUploadSchema,PART_SIZE,validateParts } from './uploads.js';
const base={projectId:'97df24e1-45c4-4fb8-989d-fb94a212602f',filename:'clip.mp4',mime:'video/mp4',size:500*1024**2};
it('rejects unsupported formats, path names and size limits',()=>{
  expect(InitUploadSchema.safeParse(base).success).toBe(true);
  for(const change of [{filename:'../clip.mp4'},{filename:'clip.exe'},{size:0},{size:6*1024**3},{mime:'text/html'}])
    expect(InitUploadSchema.safeParse({...base,...change}).success).toBe(false);
});
it('requires contiguous parts and correct byte lengths',()=>{
  const parts=[{partNumber:1,etag:'a',size:PART_SIZE},{partNumber:2,etag:'b',size:1}];
  expect(validateParts(PART_SIZE+1,parts.reverse()).map(p=>p.partNumber)).toEqual([1,2]);
  expect(()=>validateParts(PART_SIZE+1,parts.slice(0,1))).toThrow();
  expect(()=>validateParts(PART_SIZE+1,[{partNumber:1,etag:'a',size:PART_SIZE},{partNumber:1,etag:'a',size:1}])).toThrow();
});
