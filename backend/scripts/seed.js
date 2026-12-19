import 'dotenv/config';
import supabaseAdmin from '../src/supabaseClient.js';

export async function seedDatabase() {
  const { data: household, error } = await supabaseAdmin
    .from('households')
    .insert([{ name: 'Block A', flat_no: 'A-101' }])
    .select()
    .maybeSingle();

  if (error) throw error;

  return { household };
}

// CLI support
if (process.argv[1].includes('seed.js')) {
  seedDatabase()
    .then(console.log)
    .catch(console.error);
}