import { S3Client, CreateMultipartUploadCommand, UploadPartCommand, ListPartsCommand, CompleteMultipartUploadCommand, AbortMultipartUploadCommand, HeadObjectCommand, GetObjectCommand, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { expectedPartSize, type UploadedPart } from '@forgecut/shared';
export const bucket=process.env.S3_BUCKET || 'forgecut';
const endpoint=process.env.S3_ENDPOINT || 'http://localhost:9000';
const credentials={accessKeyId:process.env.S3_ACCESS_KEY || 'forgecut',secretAccessKey:process.env.S3_SECRET_KEY || 'forgecut-local-only'};
export const storage=new S3Client({endpoint,region:process.env.S3_REGION || 'auto',credentials,forcePathStyle:true,requestChecksumCalculation:'WHEN_REQUIRED',responseChecksumValidation:'WHEN_REQUIRED'});
const signing=new S3Client({endpoint:process.env.S3_PUBLIC_ENDPOINT || endpoint,region:process.env.S3_REGION || 'auto',credentials,forcePathStyle:true,requestChecksumCalculation:'WHEN_REQUIRED'});
export async function startMultipart(key:string,mime:string) {
  const result=await storage.send(new CreateMultipartUploadCommand({Bucket:bucket,Key:key,ContentType:mime}));
  if(!result.UploadId)throw new Error('Storage did not create an upload');
  return result.UploadId;
}
export async function partUrl(key:string,uploadId:string,partNumber:number,size:number) {
  return getSignedUrl(signing,new UploadPartCommand({Bucket:bucket,Key:key,UploadId:uploadId,PartNumber:partNumber,ContentLength:expectedPartSize(size,partNumber)}),{expiresIn:900});
}
export async function listParts(key:string,uploadId:string):Promise<UploadedPart[]> {
  const parts:UploadedPart[]=[]; let marker:string|undefined;
  do {
    const response=await storage.send(new ListPartsCommand({Bucket:bucket,Key:key,UploadId:uploadId,PartNumberMarker:marker}));
    for(const p of response.Parts || []) if(p.PartNumber && p.ETag)parts.push({partNumber:p.PartNumber,etag:p.ETag,size:p.Size});
    marker=response.IsTruncated ? response.NextPartNumberMarker : undefined;
  } while(marker);
  return parts;
}
export const finishMultipart=(key:string,uploadId:string,parts:UploadedPart[])=>storage.send(new CompleteMultipartUploadCommand({Bucket:bucket,Key:key,UploadId:uploadId,MultipartUpload:{Parts:parts.map(p=>({PartNumber:p.partNumber,ETag:p.etag}))}}));
export const abortMultipart=(key:string,uploadId:string)=>storage.send(new AbortMultipartUploadCommand({Bucket:bucket,Key:key,UploadId:uploadId}));
export const headObject=(key:string)=>storage.send(new HeadObjectCommand({Bucket:bucket,Key:key}));
export const getObject=(key:string)=>storage.send(new GetObjectCommand({Bucket:bucket,Key:key}));
export const deleteObject=(key:string)=>storage.send(new DeleteObjectCommand({Bucket:bucket,Key:key}));
export async function putObject(key:string,body:import('node:stream').Readable|Uint8Array,contentType:string,contentLength:number) {
  await storage.send(new PutObjectCommand({Bucket:bucket,Key:key,Body:body,ContentType:contentType,ContentLength:contentLength}));
}
export const playbackUrl=(key:string,expiresIn=3600)=>getSignedUrl(signing,new GetObjectCommand({Bucket:bucket,Key:key}),{expiresIn});


export const exportDownloadUrl=(key:string)=>getSignedUrl(signing,new GetObjectCommand({Bucket:bucket,Key:key,ResponseContentDisposition:'attachment; filename="forgecut-export.mp4"'}),{expiresIn:86400});
