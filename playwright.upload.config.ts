import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir:'./tests/upload',timeout:600_000,workers:1,use:{baseURL:'http://localhost:3100',headless:true,trace:'retain-on-failure',screenshot:'only-on-failure'},
  outputDir:'.test-artifacts/playwright',
  webServer:[
    {command:'pnpm --filter @forgecut/api test:upload-server',url:'http://127.0.0.1:4100/health',timeout:120_000,reuseExistingServer:false},
    {command:'pnpm --filter @forgecut/web exec vite --config tests/vite.config.ts',url:'http://localhost:3100/tests/upload.html',timeout:120_000,reuseExistingServer:false}
  ],
});
