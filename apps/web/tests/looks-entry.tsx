import {createRoot} from 'react-dom/client';
import {useStore} from 'zustand';
import {createEmptyTimeline,captionLines,type AssetView,type Clip,type Filter} from '@forgecut/shared';
import {editorStore} from '../src/features/editor/store.js';
import {Preview} from '../src/features/editor/Preview.js';
import '../src/features/editor/editor.css';
const shot:Clip={id:'shot',trackId:'video-1',assetId:'source',kind:'video',name:'Shot',origin:'upload',startMs:0,endMs:1000,sourceStartMs:0,sourceEndMs:1000,speed:1,opacity:1,volume:0};
const store=editorStore(createEmptyTimeline('parity',{title:'Parity',fps:30,aspectRatio:'16:9'}));
store.getState().edit({type:'ADD_CLIP',clip:shot});
store.getState().edit({type:'SET_CAPTIONS',clips:captionLines(shot,[{word:'ONE',startMs:300,endMs:600}],'hormozi',()=>'line')});
const assets=[{id:'source',proxyUrl:'/fixture.mp4'}] as AssetView[];
function Fixture(){const timeline=useStore(store,s=>s.timeline);return <Preview timeline={timeline} assets={assets} store={store} playing={false}/>;}
Object.assign(window,{fixture:{seek:(playheadMs:number)=>store.setState({playheadMs}),grade:(filter:Filter)=>store.getState().edit({type:'GRADE_CLIP',clipId:'shot',filter}),snapshot:()=>store.getState().timeline}});
createRoot(document.getElementById('root')!).render(<Fixture/>);
