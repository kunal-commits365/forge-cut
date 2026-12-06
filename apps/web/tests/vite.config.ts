import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
export default defineConfig({
  root:fileURLToPath(new URL('..',import.meta.url)),plugins:[react()],optimizeDeps:{entries:["tests/upload.html","tests/editor.html"],include:["hash-wasm","zustand","zustand/vanilla"]},
  resolve:{alias:{'@clerk/react':fileURLToPath(new URL('./clerk.ts',import.meta.url))}},
  server:{hmr:false,host:'127.0.0.1',port:3100,strictPort:true,proxy:{'/api':'http://127.0.0.1:4100','/socket.io':{target:'http://127.0.0.1:4100',ws:true}}},
});
