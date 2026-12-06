import { createStore } from 'zustand/vanilla';
import { applyOperation,type Edit,type Timeline } from '@forgecut/shared';
export function editorStore(initial:Timeline){
  const history:Timeline[]=[], future:Timeline[]=[];
  return createStore<{timeline:Timeline; playheadMs:number; selectedClipId:string; dirty:boolean; writeLocked:boolean; edit:(op:Edit)=>void; history:(redo:boolean)=>void}>()((set,get)=>({timeline:applyOperation(initial,{type:'OPEN_TRACKS'}),playheadMs:0,selectedClipId:'',dirty:false,writeLocked:false,
    edit(op:Edit){if(get().writeLocked)return;const previous=get().timeline,next=applyOperation(previous,op); history.push(previous);if(history.length>100)history.shift();future.length=0;set({timeline:next,dirty:true});},
    history(redo:boolean){if(get().writeLocked)return;const from=redo?future:history,to=redo?history:future;const snapshot=from.pop();if(snapshot){to.push(get().timeline);set({timeline:applyOperation(get().timeline,{type:'RESTORE',snapshot}),dirty:true});}}
  }));
}
