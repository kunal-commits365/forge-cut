import { useEffect,useRef } from 'react';
import type { AssetView,Timeline,Clip } from '@forgecut/shared';
import type { editorStore } from './store.js';
type Store=ReturnType<typeof editorStore>;
export function Preview({timeline,assets,store,playing}:{timeline:Timeline;assets:AssetView[];store:Store;playing:boolean}){
  const container=useRef<HTMLDivElement>(null),canvas=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const render=()=>{
      const time=store.getState().playheadMs;
      let caption:Clip|undefined;
      timeline.tracks.forEach((track,index)=>{
        const clip=track.clips.find(c=>c.startMs<=time&&time<c.endMs);
        if(track.visible&&clip?.text)caption=clip;
        const video=container.current?.querySelector<HTMLVideoElement>('[data-layer="'+index+'"]');
        if(!video)return;
        const url=clip&&assets.find(a=>a.id===clip.assetId)?.proxyUrl;
        video.style.visibility=url&&track.visible&&track.type==='video'?'visible':'hidden';
        if(!url||!clip){if(!video.paused)video.pause();return;}
        if(video.getAttribute('src')!==url)video.src=url;
        const at=(clip.sourceStartMs+(time-clip.startMs)*clip.speed)/1000;
        if(Math.abs(video.currentTime-at)>(playing?0.12:0.001))video.currentTime=at;
        video.volume=track.muted?0:clip.volume;video.playbackRate=clip.speed;
        if(playing&&video.paused)void video.play().catch(()=>{});else if(!playing)video.pause();
      });
      if(!caption?.text&&!canvas.current?.dataset.drawn)return;
      const ctx=canvas.current?.getContext('2d');if(!ctx)return;
      ctx.clearRect(0,0,timeline.width,timeline.height);
      if(caption?.text){const text=caption.text;ctx.font=text.fontWeight+' '+text.fontSize+'px '+text.fontFamily;ctx.textAlign='center';ctx.fillStyle=text.color;
        const at=caption.sourceStartMs+(time-caption.startMs)*caption.speed;
        const word=text.wordTimings?.find(w=>w.startMs<=at&&at<w.endMs);
        if(word)ctx.fillStyle=text.highlightColor||text.color;
        ctx.fillText(word?.word??text.text,timeline.width/2,timeline.height*({bottom:.89,center:.5,top:.12}[text.position]),timeline.width*.95);canvas.current!.dataset.drawn='1';}
    };
    render();return store.subscribe(render);
  },[timeline,assets,store,playing]);
  return <div className="monitor"><div ref={container} style={{aspectRatio:timeline.width+'/'+timeline.height,height:'100%',maxWidth:'100%',position:'relative'}}>
    {timeline.tracks.map((t,i)=>['video','audio','music'].includes(t.type)&&<video key={t.id} data-layer={i} playsInline preload="auto" style={{visibility:'hidden'}}/>)}
    <canvas ref={canvas} width={timeline.width} height={timeline.height}/></div></div>;
}
