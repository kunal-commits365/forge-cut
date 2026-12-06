import {z} from 'zod';

export const providerName=z.enum(['pixabay','pexels']);
type Provider=z.infer<typeof providerName>;
interface Video {
  provider:Provider;
  id:number;
  author:string;
  url:string;
  duration:number;
  files:{width:number;link:string}[];
}
const common={id:z.number().int().positive(),duration:z.number().positive()};
const pixabayVideo=z.object({...common,user:z.string(),pageURL:z.string().url(),
  videos:z.record(z.object({width:z.number(),url:z.string()}))});
const pexelsVideo=z.object({...common,url:z.string().url(),user:z.object({name:z.string()}),
  video_files:z.array(z.object({file_type:z.string(),width:z.number().nullable(),link:z.string().url()}))});
const unavailable=(message:string,statusCode=502)=>Object.assign(Error(message),{statusCode});

async function request(url:URL,headers:Record<string,string>={}){
  // Transport errors can include the full Pixabay request URL with its credential.
  let response;
  try{response=await fetch(url.toString(),{headers,signal:AbortSignal.timeout(15000),redirect:'error'});}
  catch{throw unavailable('Stock provider unavailable');}
  if(!response.ok)throw unavailable('Stock provider request failed ('+response.status+')');
  return response.json();
}
const cache=new Map<string,{expires:number;videos:Video[]}>();
async function pixabay(params:Record<string,string>):Promise<Video[]>{
  const key=process.env.PIXABAY_API_KEY;
  if(!key)throw unavailable('Configure PIXABAY_API_KEY on the API server',503);
  const query=new URLSearchParams(params),cacheId=query.toString();
  const entry=cache.get(cacheId);
  if(entry&&entry.expires>Date.now())return entry.videos;
  const url=new URL('https://pixabay.com/api/videos/');
  query.set('key',key);url.search=query.toString();
  const data=z.object({hits:z.array(pixabayVideo)}).parse(await request(url));
  const videos=data.hits.map(v=>({provider:'pixabay' as const,id:v.id,duration:v.duration,author:v.user,url:v.pageURL,
    files:Object.values(v.videos).filter(f=>f.url&&f.width>0).map(f=>({width:f.width,link:f.url}))})).filter(v=>v.files.length);
  if(cache.size>=512)cache.delete(cache.keys().next().value!);
  cache.set(cacheId,{videos,expires:Date.now()+86400000});
  return videos;
}
async function pexels(path:string){
  const key=process.env.PEXELS_API_KEY;
  if(!key)throw unavailable('Configure PEXELS_API_KEY for Pexels imports',503);
  return request(new URL('https://api.pexels.com/videos/'+path),{Authorization:key});
}
function fromPexels(v:z.infer<typeof pexelsVideo>):Video{
  return {provider:'pexels',id:v.id,author:v.user.name,url:v.url,duration:v.duration,
    files:v.video_files.filter(f=>f.file_type==='video/mp4').map(f=>({width:f.width??0,link:f.link}))};
}
export async function searchStock(keyword:string){
  let videos:Video[];
  try{videos=await pixabay({q:keyword,per_page:'6'});}
  catch(error){
    if(!process.env.PEXELS_API_KEY)throw error;
    const data=z.object({videos:z.array(pexelsVideo)}).parse(await pexels('search?per_page=6&query='+encodeURIComponent(keyword)));
    videos=data.videos.map(fromPexels).filter(v=>v.files.length);
  }
  return videos.map(({provider,id,author,url,duration})=>({provider,id,author,url,duration}));
}
export async function stockDownload(provider:Provider,id:number){
  const video=provider==='pixabay'?(await pixabay({id:String(id)})).find(v=>v.id===id):fromPexels(pexelsVideo.parse(await pexels('videos/'+id)));
  if(!video||video.id!==id)throw unavailable('Stock video unavailable',404);
  const file=[...video.files].sort((a,b)=>Math.abs(a.width-1280)-Math.abs(b.width-1280))[0];
  if(!file)throw unavailable('No video rendition available');
  const url=new URL(file.link);
  const hosts=provider==='pixabay'?['cdn.pixabay.com']:['videos.pexels.com','player.vimeo.com'];
  if(url.protocol!=='https:'||!hosts.includes(url.hostname))throw unavailable('Unsupported stock download host');
  return url;
}
