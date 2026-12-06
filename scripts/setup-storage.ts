import { CreateBucketCommand,HeadBucketCommand,PutBucketCorsCommand } from '@aws-sdk/client-s3';
import { storage,bucket } from '@forgecut/backend/storage';
try {await storage.send(new HeadBucketCommand({Bucket:bucket}));}
catch(error){if((error as {$metadata?:{httpStatusCode?:number}}).$metadata?.httpStatusCode!==404)throw error;await storage.send(new CreateBucketCommand({Bucket:bucket}));}
try {
  await storage.send(new PutBucketCorsCommand({Bucket:bucket,CORSConfiguration:{CORSRules:[{AllowedOrigins:[process.env.WEB_ORIGIN || 'http://localhost:3000'],AllowedMethods:['PUT','GET','HEAD'],AllowedHeaders:['*'],ExposeHeaders:['ETag'],MaxAgeSeconds:3600}]}}));
} catch(error) {
  // MinIO uses the Compose MINIO_API_CORS_ALLOW_ORIGIN setting instead of per-bucket CORS.
  if(!['NotImplemented','NotImplementedException'].includes((error as {name:string}).name))throw error;
}
console.log('Private storage bucket and upload CORS configured');
storage.destroy();
