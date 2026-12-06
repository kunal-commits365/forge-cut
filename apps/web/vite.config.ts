import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins:[react()], envDir:'../..',
  server:{port:3000,strictPort:true,proxy:{'/api':process.env.API_PROXY_TARGET || 'http://localhost:4000','/socket.io':{target:process.env.API_PROXY_TARGET || 'http://localhost:4000',ws:true}}},
});

