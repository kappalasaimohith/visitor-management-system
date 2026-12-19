import { seedDatabase } from '../scripts/seed.js';

describe('Seed Script', () => {
  test('should run without crashing', async () => {
    const result = await seedDatabase();

    expect(result).toBeDefined();
    expect(result.household).toBeDefined();
  });
});