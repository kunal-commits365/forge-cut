import {plannerTypes} from '@forgecut/shared';

const text = {type: 'string'};
const number = {type: 'number'};

// Gemini selects fields from one object. PlanSchema enforces each operation's exact shape.
export const responseSchema = {
  type: 'object',
  required: ['ops', 'rationale', 'confidence'],
  properties: {
    ops: {
      type: 'array',
      items: {
        type: 'object',
        required: ['type'],
        properties: {
          type: {type: 'string', enum: plannerTypes},
          toTrackId: text, toStartMs: number, newStartMs: number, newEndMs: number,
          clipId: text, atMs: number, trackId: text, startMs: number, endMs: number, reason: text,
        },
      },
    },
    rationale: {type: 'array', items: text},
    confidence: number,
  },
};
