import { z } from 'zod';
export const PART_SIZE = 8 * 1024 * 1024;
export const MAX_FILE_SIZE = 5 * 1024 ** 3;
export const MAX_DURATION_MS = 3 * 60 * 60 * 1000;
export const MAX_PROJECT_FILES = 10;
export const mediaTypes: Record<string, readonly string[]> = {
  mp4:['video/mp4'], mov:['video/quicktime'], webm:['video/webm'], mkv:['video/x-matroska','video/matroska'],
};
export function mediaMime(filename:string, mime:string) {
  const allowed = mediaTypes[filename.split('.').pop()?.toLowerCase() || ''];
  return allowed && (allowed.includes(mime) || mime === '' || mime === 'application/octet-stream') ? allowed[0] : undefined;
}
export const InitUploadSchema = z.object({
  projectId:z.string().uuid(), filename:z.string().min(1).max(255).refine(v=>!/[\\/]/.test(v) && [...v].every(c=>c.charCodeAt(0)>=32),'Invalid filename'),
  size:z.number().int().positive().max(MAX_FILE_SIZE), mime:z.string(),
  checksum:z.string().regex(/^[a-f0-9]{64}$/).optional(),
}).strict().superRefine((v,c)=>{if(!mediaMime(v.filename,v.mime))c.addIssue({code:'custom',message:'Use MP4, MOV, WebM or MKV video'});});
export const UploadSessionSchema = z.object({assetId:z.string().uuid(),uploadId:z.string(),key:z.string(),partSize:z.literal(PART_SIZE),partCount:z.number().int().positive()});
export type UploadSession = z.infer<typeof UploadSessionSchema>;
export const PartSchema = z.object({partNumber:z.number().int().positive(),etag:z.string().min(1),size:z.number().int().nonnegative().optional()}).strict();
export const CompleteUploadSchema = z.object({uploadId:z.string().min(1),parts:z.array(PartSchema).min(1).max(640)}).strict();
export const PartUrlsSchema = z.object({uploadId:z.string().min(1),partNumbers:z.array(z.number().int().positive()).min(1).max(4)}).strict();
export type UploadedPart = z.infer<typeof PartSchema>;
export type AssetView = {
  id:string; projectId:string; filename:string; sizeBytes:number;
  status:string; error:string|null; durationMs:number|null; width:number|null; height:number|null;
  fps:number|null; codec:string|null; hasAudio:boolean|null; checksum:string|null;
  proxyUrl?:string; posterUrl?:string; spriteUrl?:string; waveformUrl?:string;
};
export type IngestProgress = {jobId:string;assetId:string;projectId:string;type:'ingest';pct:number;stage:string};
export function expectedPartSize(size:number, part:number) { return Math.min(PART_SIZE,size-(part-1)*PART_SIZE); }
export function validateParts(size:number, parts:UploadedPart[]) {
  const count=Math.ceil(size/PART_SIZE);
  if(parts.length!==count)throw new Error('Upload is missing parts');
  const sorted=[...parts].sort((a,b)=>a.partNumber-b.partNumber);
  sorted.forEach((p,i)=>{
    if(p.partNumber!==i+1 || p.size!==expectedPartSize(size,i+1))throw new Error('Part number or size mismatch');
  });
  return sorted;
}

