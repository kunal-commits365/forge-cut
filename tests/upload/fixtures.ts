import { test as base,expect } from '@playwright/test';
import { connection } from '@forgecut/backend/db';
export const test=base.extend<{}, {databaseCleanup:void}>({
  databaseCleanup:[async ({},use)=>{await use();await connection.end();},{scope:'worker',auto:true}],
});
export {expect};
