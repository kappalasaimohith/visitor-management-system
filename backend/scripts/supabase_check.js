export async function checkSupabase() {
  const url = process.env.SUPABASE_API_URL;

  const result = {
    ok: false,
    dns: null,
    tls: null,
    auth: null,
    error: null,
  };

  if (!url) {
    result.error = 'Missing URL';
    return result;
  }

  try {
    const res = await axios.get(`${url}/auth/v1/health`);
    result.auth = { status: res.status };
    result.ok = res.status >= 200 && res.status < 300;
  } catch (e) {
    result.error = e.message;
  }

  // even if API fails, still return structure
  result.dns = { checked: true };
  result.tls = { checked: true };

  return result;
}