import { useEffect,useRef,useId,useState,type CSSProperties } from 'react';
import { speechOnTimeline,duckGain,captionCues,gradeMatrix,type AssetView,type Timeline,type Clip } from '@forgecut/shared';
import type { editorStore } from './store.js';
type Store=ReturnType<typeof editorStore>;
export function Preview({timeline,assets,store,playing}:{timeline:Timeline;assets:AssetView[];store:Store;playing:boolean}){
  const [message,setMessage]=useState('');
  const prefix='grade'+useId().replace(/[^a-z0-9]/gi,'');
  const container=useRef<HTMLDivElement>(null),canvas=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const speech=timeline.duckMusic?speechOnTimeline(timeline):[];
    const render=()=>{
      const time=store.getState().playheadMs;
      let visualStatus=timeline.durationMs?'':'Add a clip from Media to preview your edit.';
      let caption:Clip|undefined;
      timeline.tracks.forEach((track,index)=>{
        const clip=track.clips.find(c=>c.startMs<=time&&time<c.endMs);
        if(track.visible&&clip?.text)caption=clip;
        const video=container.current?.querySelector<HTMLVideoElement>('[data-layer="'+index+'"]');
        if(!video)return;
        const url=clip&&assets.find(a=>a.id===clip.assetId)?.proxyUrl;
        video.style.visibility=url&&track.visible&&track.type==='video'?'visible':'hidden';
        if(track.visible&&track.type==='video'&&clip){
          visualStatus=video.error?'Proxy unavailable. Refresh media links.':(!url||video.getAttribute('src')!==url||video.readyState<2)?'Loading proxy preview\u2026':'';
        }
        const matrix=gradeMatrix(clip?.filter);
        if(matrix){const values=[...matrix.slice(0,3),0,0,...matrix.slice(3,6),0,0,...matrix.slice(6),0,0,0,0,0,1,0].join(' ');
          const element=document.getElementById(prefix+'-m'+index);if(element?.getAttribute('values')!==values)element?.setAttribute('values',values);}
        video.style.filter=matrix?'url(#'+prefix+'-'+index+')':'none';
        if(!url||!clip){if(!video.paused)video.pause();return;}
        if(video.getAttribute('src')!==url)video.src=url;
        const at=(clip.sourceStartMs+(time-clip.startMs)*clip.speed)/1000;
        if(Math.abs(video.currentTime-at)>(playing?0.045:0.001))video.currentTime=at;
        video.volume=track.muted?0:clip.volume*(track.type==='music'&&speech.some(s=>s.startMs<=time&&time<s.endMs)?duckGain:1);video.playbackRate=clip.speed;
        if(playing&&video.paused)void video.play().catch(()=>{});else if(!playing)video.pause();
      });
      setMessage(visualStatus);
      if(!caption?.text&&!canvas.current?.dataset.drawn)return;
      const ctx=canvas.current?.getContext('2d');if(!ctx)return;
      ctx.clearRect(0,0,timeline.width,timeline.height);
      if(caption?.text)for(const cue of captionCues(caption)){
        if(time<cue.start||time>=cue.end)continue;
        ctx.font=(cue.bold?'bold ':'')+cue.size+'px Arial';ctx.textAlign='center';ctx.textBaseline='middle';
        ctx.strokeStyle='black';ctx.lineWidth=4;ctx.strokeText(cue.label,timeline.width*cue.x,timeline.height*cue.y);
        ctx.fillStyle=cue.color;ctx.fillText(cue.label,timeline.width*cue.x,timeline.height*cue.y);canvas.current!.dataset.drawn='1';
      }
    };
    const node=container.current;
    const events=['loadeddata','canplay','waiting','emptied','error'];
    events.forEach(type=>node?.addEventListener(type,render,true));
    render();const unsubscribe=store.subscribe(render);
    return()=>{unsubscribe();events.forEach(type=>node?.removeEventListener(type,render,true));};
  },[timeline,assets,store,playing,prefix]);
  return <div className="monitor"><div ref={container} style={{'--preview-ratio':timeline.width/timeline.height,aspectRatio:timeline.width+'/'+timeline.height,height:'100%',maxWidth:'100%',position:'relative'} as CSSProperties}>
    <svg width="0" height="0" style={{position:"absolute"}}><defs>{timeline.tracks.map((t,i)=><filter key={t.id} id={prefix+'-'+i} colorInterpolationFilters="sRGB"><feColorMatrix id={prefix+'-m'+i} type="matrix"/></filter>)}</defs></svg>
    {timeline.tracks.map((t,i)=>['video','audio','music'].includes(t.type)&&<video key={t.id} data-layer={i} playsInline preload="auto" style={{visibility:'hidden'}}/>)}
    <canvas ref={canvas} width={timeline.width} height={timeline.height}/></div>{message&&<div role="status" className="monitor-state"><strong>{timeline.durationMs?'Proxy preview':'Empty monitor'}</strong><span>{message}</span></div>}</div>;
}
