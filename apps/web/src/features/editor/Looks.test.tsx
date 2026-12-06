
// @vitest-environment jsdom
import {fireEvent,render,screen,cleanup} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import {createEmptyTimeline,captionCues} from '@forgecut/shared';
import {editorStore} from './store.js';
import {Looks} from './Looks.js';
vi.mock('@clerk/react',()=>({useAuth:()=>({getToken:async()=>'test'})}));
vi.mock('../../lib/api.js',()=>({requestApi:async()=>({status:'done',words:[{word:'one',startMs:100,endMs:350},{word:'two',startMs:400,endMs:650}]})}));
afterEach(cleanup);
it('preserves word timing through correction, split, merge, nudge and style changes',async()=>{
  const store=editorStore(createEmptyTimeline('p',{title:'Captions',aspectRatio:'16:9',fps:30}));
  store.getState().edit({type:'ADD_CLIP',clip:{id:'shot',assetId:'a',trackId:'video-1',name:'Shot',startMs:0,endMs:1000,sourceStartMs:0,sourceEndMs:1000,speed:1,volume:1,opacity:1,kind:'video',origin:'upload'}});
  render(<Looks store={store}/>);
  fireEvent.click(screen.getByText('Generate captions'));
  fireEvent.change(await screen.findByLabelText('Line 1 word 1'),{target:{value:'edited'}});
  const lines=()=>store.getState().timeline.tracks.find(t=>t.type==='caption')!.clips;
  expect(lines()[0].text!.text).toBe('edited two');
  fireEvent.click(screen.getByText('Split line'));
  expect(lines().map(c=>c.startMs)).toEqual([100,400]);
  fireEvent.click(screen.getAllByText('Merge next')[0]);
  fireEvent.click(screen.getByText('+100 ms'));
  fireEvent.change(screen.getByLabelText('Caption style'),{target:{value:'karaoke'}});
  expect(captionCues(lines()[0]).filter(c=>c.color==='#65eeff').map(c=>[c.label,c.start,c.end])).toEqual([['edited',200,450],['two',500,750]]);
});
