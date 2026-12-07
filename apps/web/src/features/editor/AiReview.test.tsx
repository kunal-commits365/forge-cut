// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import {AiReview} from './AiReview.js';
import {createEmptyTimeline} from '@forgecut/shared';
const {api,getToken}=vi.hoisted(()=>({api:vi.fn(),getToken:vi.fn(async()=> 'token')}));
vi.mock('../../lib/api.js',()=>({requestApi:api}));
vi.mock('@clerk/react',()=>({useAuth:()=>({getToken})}));
vi.mock('socket.io-client',()=>({io:()=>({on:vi.fn(),disconnect:vi.fn()})}));
afterEach(()=>{cleanup();vi.clearAllMocks();});
const proposal={id:'run',prompt:'Trim and split',status:'proposed',stage:'Ready for review',baseVersion:1,plan:{ops:[{type:'TRIM_CLIP',clipId:'a',newEndMs:800},{type:'SPLIT_CLIP',clipId:'b',atMs:1500}],rationale:['Remove trailing pause','Separate ideas'],confidence:.9}};
it('shows rationale, accepts by default and submits only accepted operations',async()=>{
  api.mockImplementation(async(_path:string,token:string,options?:{body?:string})=>{expect(token).toBe('token');return options?.body?{timeline:createEmptyTimeline('p',{title:'Test',fps:30,aspectRatio:'16:9'}),versionId:'v'}:[proposal];});
  const apply=vi.fn(async(action:()=>Promise<unknown>)=>{await action();});
  render(<AiReview projectId="p" prepare={async()=>1} apply={apply}/>);
  expect(await screen.findByText('Remove trailing pause')).toBeTruthy();
  const group=within(screen.getByRole('group',{name:'Operation 1'}));
  expect(group.getByRole('button',{name:'Accept'}).getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(group.getByRole('button',{name:'Reject'}));
  fireEvent.click(screen.getByRole('button',{name:'Apply 1 of 2 changes'}));
  await waitFor(()=>expect(apply).toHaveBeenCalledTimes(1));
  expect(api.mock.calls.find(c=>c[0].endsWith('/apply'))?.[2]).toMatchObject({method:'POST',body:JSON.stringify({acceptedOpIds:[1]})});
});
it('blocks empty prompts and sends prompt, style, and saved base together',async()=>{
  api.mockImplementation(async(_path:string,_token:string,options?:{body?:string})=>options?.body?{aiRunId:'run'}:[]);
  const prepare=vi.fn(async()=>7);
  render(<AiReview projectId="p" prepare={prepare} apply={vi.fn()}/>);
  expect((screen.getByRole('button',{name:'Generate edit'}) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('Edit prompt'),{target:{value:' Split at 5 seconds '}});
  fireEvent.change(screen.getByLabelText('Style reference'),{target:{value:'Podcast'}});
  fireEvent.click(screen.getByRole('button',{name:'Generate edit'}));
  await waitFor(()=>expect(api.mock.calls.some(c=>c[2]?.method==='POST')).toBe(true));
  expect(prepare).toHaveBeenCalledTimes(1);
  expect(JSON.parse(api.mock.calls.find(c=>c[2]?.method==='POST')![2].body)).toEqual({prompt:'Split at 5 seconds',styleRef:'Podcast',baseVersion:7});
});

it('retains each caption, B-roll and grade decision when switching review cards',async()=>{
  const ops=[
    {type:'ADD_CAPTION_LAYER',trackId:'caption-1',source:'transcript',styleId:'hormozi',wordSync:true},
    {type:'INSERT_BROLL',trackId:'video-2',assetId:'stock',atMs:500,durationMs:1000,sourceStartMs:0,reason:'Illustrate the topic'},
    {type:'APPLY_LUT_FILTER',trackId:'video-1',filterId:'warm-cinematic',intensity:.7},
  ];
  api.mockResolvedValue([{...proposal,plan:{ops,rationale:['Caption speech','Illustrate databases','Warm the scene'],confidence:.9}}]);
  render(<AiReview projectId="p" prepare={async()=>1} apply={vi.fn()}/>);
  const selector=await screen.findByLabelText('Review operation');
  for(const [index,label] of [/hormozi captions/,/Insert B-roll/,/warm-cinematic/].entries()){
    fireEvent.change(selector,{target:{value:String(index)}});
    expect(screen.getByRole('article').textContent).toMatch(label);
    fireEvent.click(screen.getByRole('button',{name:'Reject'}));
  }
  expect((screen.getByRole('button',{name:'Apply 0 of 3 changes'}) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(selector,{target:{value:'1'}});
  fireEvent.click(screen.getByRole('button',{name:'Accept'}));
  expect((screen.getByRole('button',{name:'Apply 1 of 3 changes'}) as HTMLButtonElement).disabled).toBe(false);
});
it('keeps review visible and reports an atomic apply failure',async()=>{
  api.mockResolvedValue([proposal]);
  render(<AiReview projectId="p" prepare={async()=>1} apply={async()=>{throw Error('Operation 2: clips overlap. No changes applied.');}}/>);
  fireEvent.click(await screen.findByRole('button',{name:'Apply 2 of 2 changes'}));
  expect((await screen.findByRole('alert')).textContent).toContain('Operation 2');
  fireEvent.change(screen.getByLabelText('Review operation'),{target:{value:'1'}});
  expect(screen.getByText('Separate ideas')).toBeTruthy();
});
