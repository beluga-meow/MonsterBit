import { beforeAll } from 'vitest';
import { migrateFresh } from './helpers.js';

beforeAll(async () => {
  await migrateFresh();
});
