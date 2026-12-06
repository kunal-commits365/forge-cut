import {afterEach,expect,it,vi} from 'vitest';
import {searchStock,stockDownload} from '../services/stock-providers.js';
import Fastify from 'fastify';
import {stockRoutes} from './stock.js';
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
it('searches Pexels videos with the server credential and returns attributable MP4 results',async()=>{
  vi.stubEnv('PIXABAY_API_KEY','');
  vi.stubEnv('PEXELS_API_KEY','fixture-key');
  const fetcher=vi.fn().mockResolvedValue({ok:true,json:async()=>({videos:[
    {id:7,duration:4,url:'https://www.pexels.com/video/7/',user:{name:'Creator'},video_files:[{width:1280,file_type:'video/mp4',link:'https://videos.pexels.com/video.mp4'}]}
  ]})});vi.stubGlobal('fetch',fetcher);
  const app=Fastify();stockRoutes(app,()=> 'owner');
  try{
    const result=await app.inject('/api/projects/test/stock?keyword=scaling%20databases');
    expect(result.statusCode).toBe(200);
    expect(result.json()).toEqual([{provider:'pexels',id:7,duration:4,url:'https://www.pexels.com/video/7/',author:'Creator'}]);
    expect(fetcher).toHaveBeenCalledWith('https://api.pexels.com/videos/search?per_page=6&query=scaling%20databases',expect.objectContaining({headers:{Authorization:'fixture-key'}}));
  }finally{await app.close();}
});
const hit={id:7,duration:5,user:'Pix Creator',pageURL:'https://pixabay.com/videos/7/',videos:{
  medium:{width:1280,url:'https://cdn.pixabay.com/video/7.mp4'},large:{width:0,url:''}}};
it('uses Pixabay first, encodes the keyword and fetches the selected rendition by ID',async()=>{
  vi.stubEnv('PIXABAY_API_KEY','pix-fixture');vi.stubEnv('PEXELS_API_KEY','fallback');
  const fetcher=vi.fn().mockResolvedValue({ok:true,json:async()=>({hits:[hit]})});vi.stubGlobal('fetch',fetcher);
  expect(await searchStock('code & data')).toEqual([{provider:'pixabay',id:7,author:hit.user,url:hit.pageURL,duration:5}]);
  expect((await stockDownload('pixabay',7)).href).toBe(hit.videos.medium.url);
  const urls=fetcher.mock.calls.map(call=>new URL(call[0]));
  expect(urls.map(url=>url.origin+url.pathname)).toEqual(Array(2).fill('https://pixabay.com/api/videos/'));
  expect(urls.map(url=>url.searchParams.get('key'))).toEqual(['pix-fixture','pix-fixture']);
  expect(urls[0].searchParams.get('q')).toBe('code & data');expect(urls[1].searchParams.get('id')).toBe('7');
});
it('falls back on Pixabay rate limits but preserves a successful empty search',async()=>{
  vi.stubEnv('PIXABAY_API_KEY','pix');vi.stubEnv('PEXELS_API_KEY','fallback');
  const fetcher=vi.fn().mockResolvedValueOnce({ok:false,status:429}).mockResolvedValueOnce({ok:true,json:async()=>({videos:[]})}).mockResolvedValueOnce({ok:true,json:async()=>({hits:[]})});
  vi.stubGlobal('fetch',fetcher);
  await expect(searchStock('rate limit')).resolves.toEqual([]);
  expect(fetcher.mock.calls[1][0]).toContain('api.pexels.com');
  await expect(searchStock('empty result')).resolves.toEqual([]);expect(fetcher).toHaveBeenCalledTimes(3);
});
