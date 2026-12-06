import { mkdir,open,stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { ffmpegPath } from '../workers/ingest/src/binaries.js';
import { runBinary } from '../workers/ingest/src/media.js';
const dir=resolve('.test-artifacts');await mkdir(dir,{recursive:true});
const path=resolve(dir,'upload-500mb.mp4');
if(!ffmpegPath)throw new Error('Media binary missing');
await runBinary(ffmpegPath,['-nostdin','-y','-v','error','-f','lavfi','-i','testsrc2=size=320x180:rate=30','-f','lavfi','-i','sine=frequency=440:sample_rate=48000','-t','3','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart',path]);
const size=(await stat(path)).size,total=500*1024**2;
const file=await open(path,'r+');
try{const header=Buffer.alloc(8);header.writeUInt32BE(total-size);header.write('free',4);await file.write(header,0,8,size);await file.truncate(total);}finally{await file.close();}
console.log('Created 500 MiB valid MP4 fixture');
