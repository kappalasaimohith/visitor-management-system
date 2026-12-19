import axios from 'axios';

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const DEFAULT_MODEL = process.env.GEMINI_MODEL || 'models/gemini-2.5-flash';

export default async function callGemini(prompt, structuredSchema = null) {
  if (!GEMINI_API_KEY) {
    throw new Error('Missing GEMINI_API_KEY');
  }

  const modelName = DEFAULT_MODEL.startsWith('models/') ? DEFAULT_MODEL : `models/${DEFAULT_MODEL}`;
  const url = `https://generativelanguage.googleapis.com/v1beta/${modelName}:generateContent`;

  const generationConfig = {
    temperature: 0.2,
  };
  if (structuredSchema?.json_schema) {
    generationConfig.response_mime_type = 'application/json';
    generationConfig.response_schema = structuredSchema.json_schema;
  }

  const requestBody = {
    contents: [
      {
        role: 'user',
        parts: [{ text: prompt }],
      },
    ],
    generationConfig,
  };

  try {
    const res = await axios.post(url, requestBody, {
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': GEMINI_API_KEY,
      },
      timeout: 30000,
    });
    return res.data;
  } catch (err) {
    console.error('Gemini API error:', err.response?.data || err.message);
    throw new Error(`Gemini API failed: ${err.response?.data?.error?.message || err.message}`);
  }
}
