import { startProcessor } from '@forgecut/backend/processing';
import { analyze } from './analyze.js';
await startProcessor('index',analyze);
