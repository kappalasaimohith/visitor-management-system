import 'dotenv/config';

describe('Environment Variables Check', () => {
  test('SUPABASE_API_URL should be defined', () => {
    expect(process.env.SUPABASE_API_URL).toBeTruthy();
  });

  test('SUPABASE_API_SERVICE_ROLE_KEY should be defined', () => {
    expect(process.env.SUPABASE_API_SERVICE_ROLE_KEY).toBeTruthy();
  });

  test('SUPABASE_ANON_KEY should be defined', () => {
    expect(process.env.SUPABASE_ANON_KEY).toBeTruthy();
  });

  test('GEMINI_API_KEY should be defined', () => {
    expect(process.env.GEMINI_API_KEY).toBeTruthy();
  });

  test('GEMINI_MODEL should be defined', () => {
    expect(process.env.GEMINI_MODEL).toBeTruthy();
  });

  test('PORT should be defined', () => {
    expect(process.env.PORT).toBeTruthy();
  });
});