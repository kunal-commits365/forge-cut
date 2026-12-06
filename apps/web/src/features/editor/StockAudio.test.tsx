// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import {createEmptyTimeline,type AssetView} from '@forgecut/shared';
import {StockAudio} from './StockAudio.js';
import {editorStore} from './store.js';
const {api}=vi.hoisted(()=>({api:vi.fn()}));
vi.mock('../../lib/api.js',()=>({requestApi:api}));
vi.mock('@clerk/react',()=>({useAuth:()=>({getToken:async()=>'test'})}));
afterEach(()=>{cleanup();vi.clearAllMocks();});
it.each(['pixabay','pexels'])('%s imports stock, waits for a project proxy, then inserts at the mapped transcript match',async(provider)=>{
  const store=editorStore(createEmptyTimeline('p',{title:'Stock',fps:30,aspectRatio:'16:9'}));
  store.getState().edit({type:'ADD_CLIP',clip:{id:'talk',assetId:'a',name:'Talk',trackId:'video-1',kind:'video',origin:'upload',startMs:500,endMs:5500,sourceStartMs:1000,sourceEndMs:11000,speed:2,opacity:1,volume:1}});
  api.mockImplementation(async(path:string)=>{
    if(path.endsWith('/transcript'))return {status:'done',words:[{word:'Databases.',startMs:4000,endMs:4500}]};
    if(path.endsWith('/stock/import'))return {assetId:'stock'};
    if(path.endsWith('/stock?keyword=databases'))return [{provider,id:7,author:'Creator',url:'https://'+provider+'.com/videos/7/',duration:8}];
    throw Error('Unexpected request');
  });
  const view=render(<StockAudio store={store} assets={[]} projectId="p"/>);
  fireEvent.change(screen.getByLabelText('Transcript keyword'),{target:{value:'databases'}});
  fireEvent.click(screen.getByText('Search stock videos'));
  fireEvent.click(await screen.findByText('Import clip'));
  expect((await screen.findByText('Preparing proxy…') as HTMLButtonElement).disabled).toBe(true);
  expect(api.mock.calls.find(([path])=>path.endsWith('/stock/import'))?.[2].body).toBe(JSON.stringify({videoId:7,provider}));
  const asset={id:'stock',status:'indexed',durationMs:8000,proxyUrl:'/proxy'} as AssetView;
  view.rerender(<StockAudio store={store} assets={[asset]} projectId="p"/>);
  fireEvent.click(screen.getByText('Insert B-roll'));
  await waitFor(()=>expect(store.getState().timeline.tracks.find(t=>t.id==='video-2')?.clips[0]).toMatchObject({assetId:'stock',startMs:2000,endMs:5000,volume:0}));
});
