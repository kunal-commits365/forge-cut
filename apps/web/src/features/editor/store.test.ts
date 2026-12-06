import {expect,it} from 'vitest';
import {createEmptyTimeline,type Clip} from '@forgecut/shared';
import {editorStore} from './store.js';

it('blocks writes during apply and restores the pre-AI timeline in one undo',()=>{
  const store=editorStore(createEmptyTimeline('ai',{title:'AI',fps:30,aspectRatio:'16:9'}));
  const before=store.getState().timeline;
  store.setState({writeLocked:true});
  store.getState().edit({type:'RESTORE',snapshot:{...before,name:'Ignored'}});
  expect(store.getState().timeline).toBe(before);
  store.setState({writeLocked:false});
  store.getState().edit({type:'RESTORE',snapshot:{...before,name:'AI edit'}});
  store.getState().history(false);
  expect(store.getState().timeline).toBe(before);
});

it('retains 100 undo steps and discards redo after a new edit',()=>{
  const store=editorStore(createEmptyTimeline('history',{title:'History',fps:30,aspectRatio:'16:9'}));
  const state=()=>store.getState();
  const clip:Clip={id:'one',trackId:'video-1',name:'One',assetId:'original',startMs:0,endMs:1000,sourceStartMs:0,sourceEndMs:1000,speed:1,volume:1,opacity:1,kind:'video',origin:'upload'};
  state().edit({type:'ADD_CLIP',clip});
  for(let i=1;i<=101;i++)state().edit({type:'MOVE_CLIP',clipId:'one',toTrackId:'video-1',toStartMs:i});
  for(let i=0;i<101;i++)state().history(false);
  expect(state().timeline.tracks[0].clips[0].startMs).toBe(1);
  state().history(true);
  expect(state().timeline.tracks[0].clips[0].startMs).toBe(2);
  state().edit({type:'DELETE_CLIP',clipId:'one'});
  state().history(true);
  expect(state().timeline.durationMs).toBe(0);
});
