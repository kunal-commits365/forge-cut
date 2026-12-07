import {plannerTypes} from '@forgecut/shared';

const text = {type: 'string'};
const number = {type: 'number'};

// Constrain provider decoding to the fields for the chosen operation.
// Zod remains authoritative for bounds, exclusive targets and project validation.
function operation(type:typeof plannerTypes[number],fields:Record<string,unknown>,required=Object.keys(fields)){
  return {type:'object',properties:{type:{type:'string',enum:[type]},...fields},required:['type',...required],additionalProperties:false};
}
export const responseSchema = {
  type:'object',
  required:['ops','rationale','confidence'],
  properties:{
    ops:{type:'array',items:{anyOf:[
      operation('CUT_RANGE',{trackId:text,startMs:number,endMs:number,reason:text},['trackId','startMs','endMs']),
      operation('SPLIT_CLIP',{clipId:text,atMs:number}),
      operation('TRIM_CLIP',{clipId:text,newStartMs:number,newEndMs:number},['clipId']),
      operation('DELETE_CLIP',{clipId:text}),
      operation('MOVE_CLIP',{clipId:text,toTrackId:text,toStartMs:number}),
      operation('ADD_CAPTION_LAYER',{trackId:text,styleId:text,source:{type:'string',enum:['transcript']},wordSync:{type:'boolean'}}),
      operation('INSERT_BROLL',{trackId:text,atMs:number,durationMs:number,assetId:text,sourceStartMs:number,reason:text}),
      operation('APPLY_LUT_FILTER',{trackId:text,clipId:text,filterId:text,intensity:number},['filterId','intensity']),
    ]}},
    rationale: {type: 'array', items: text},
    confidence: number,
  },
};
