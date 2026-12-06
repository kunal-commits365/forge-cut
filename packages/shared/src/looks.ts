import type {Clip, Filter, TextClip, WordTiming} from './timeline.js';

export const captionStyles = ['hormozi','minimal','karaoke'] as const;
export type CaptionStyle = typeof captionStyles[number];
export const gradeNames = {'warm-cinematic':'Warm Cinematic',cool:'Cool',bw:'Black & White',vivid:'Vivid'};
export const defaultGrade: Filter = {type:'preset',id:'warm-cinematic',intensity:0.7};
const matrices: Record<string, number[]> = {
  'warm-cinematic':[1.08,.04,0, 0,1.01,0, 0,.01,.87],
  cool:[.88,0,0, 0,1,.02, 0,.04,1.08],
  bw:[.2126,.7152,.0722, .2126,.7152,.0722, .2126,.7152,.0722],
  vivid:[1.16,-.12,-.04, -.04,1.08,-.04, -.04,-.12,1.16],
};
export function gradeMatrix(filter?:Filter){
  const preset=filter && Object.hasOwn(matrices,filter.id) && matrices[filter.id];
  if(!preset || !filter?.intensity)return undefined;
  return preset.map((v,i)=>{const identity=i%4===0?1:0;return +(identity+(v-identity)*filter.intensity).toFixed(6);});
}
export function captionText(words:WordTiming[],style:CaptionStyle):TextClip {
  return {text:words.map(w=>w.word).join(' '),wordTimings:words,styleId:style,fontFamily:'Arial',fontWeight:style==='minimal'?400:700,fontSize:style==='minimal'?48:66,color:'#ffffff',highlightColor:style==='karaoke'?'#65eeff':'#ffdc36',position:'bottom',animation:style==='hormozi'?'pop':'none'};
}
export function captionLines(clip:Clip,words:WordTiming[],style:CaptionStyle,newId:()=>string):Clip[]{
  const mapped=words.filter(w=>w.endMs>clip.sourceStartMs && w.startMs<clip.sourceEndMs).map(w=>({
    word:w.word,startMs:Math.max(0,(w.startMs-clip.sourceStartMs)/clip.speed),endMs:Math.min(clip.endMs-clip.startMs,(w.endMs-clip.sourceStartMs)/clip.speed)
  })).filter(w=>w.endMs>w.startMs);
  const lines:Clip[]=[];
  for(let i=0;i<mapped.length;i+=4){
    const group=mapped.slice(i,i+4),start=group[0].startMs,end=group[group.length-1].endMs;
    const text=captionText(group.map(w=>({...w,startMs:w.startMs-start,endMs:w.endMs-start})),style);
    lines.push({id:newId(),trackId:'caption-1',assetId:null,name:text.text,kind:'text',origin:'generated',text,startMs:clip.startMs+start,endMs:clip.startMs+end,sourceStartMs:0,sourceEndMs:end-start,speed:1,volume:0,opacity:1});
  }
  return lines;
}
// All cue intervals are half-open timeline milliseconds. x/y are normalized centers.
export function captionCues(clip:Clip){
  const text=clip.text!;
  const words=text.wordTimings??[], y={bottom:.86,center:.5,top:.14}[text.position];
  const cues:{start:number;end:number;label:string;color:string;size:number;x:number;y:number;bold:boolean}[]=[];
  function cue(a:number,b:number,label:string,color:string,size:number,x=.5){
    const start=Math.max(clip.startMs,clip.startMs+(a-clip.sourceStartMs)/clip.speed);
    const end=Math.min(clip.endMs,clip.startMs+(b-clip.sourceStartMs)/clip.speed);
    if(end>start)cues.push({start,end,label,color,size,x,y,bold:text.fontWeight>=600});
  }
  if(!words.length)cue(clip.sourceStartMs,clip.sourceEndMs,text.text,text.color,text.fontSize);
  else if(text.styleId==='karaoke'){
    const weights=words.map(w=>Math.max(2,Array.from(w.word).length+1)),total=weights.reduce((a,b)=>a+b,0);
    let offset=0;
    words.forEach((w,i)=>{
      const x=.1+.8*(offset+weights[i]/2)/total;offset+=weights[i];
      const size=Math.min(text.fontSize,Math.floor(1200/total));
      cue(clip.sourceStartMs,w.startMs,w.word,text.color,size,x);
      cue(w.startMs,w.endMs,w.word,text.highlightColor??text.color,size,x);
      cue(w.endMs,clip.sourceEndMs,w.word,text.color,size,x);
    });
  }else for(const word of words){
    const pop=text.styleId==='hormozi',color=pop?(text.highlightColor??text.color):text.color;
    const boundary=pop?Math.min(word.startMs+75,word.endMs):word.startMs;
    cue(word.startMs,boundary,word.word,color,Math.round(text.fontSize*1.18));
    cue(boundary,word.endMs,word.word,color,text.fontSize);
  }
  return cues;
}
