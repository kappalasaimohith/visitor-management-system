import { checkSupabase } from '../scripts/supabase_check.js';

describe('Supabase Check', () => {
  test('should return a result object', async () => {
    const result = await checkSupabase();

    expect(result).toBeDefined();
    expect(result).toHaveProperty('dns');
    expect(result).toHaveProperty('tls');
  });
});