import express from 'express';
import dotenv from 'dotenv';
import OpenAI from 'openai';

dotenv.config();
const app = express();
const port = process.env.PORT || 3000;
app.use(express.json({ limit: '12mb' }));
app.use(express.static('public'));

// Bound the public API surface without retaining farmer data.
const requestLog = new Map();
app.use('/api', (req, res, next) => {
  const key = req.ip || 'unknown'; const now = Date.now();
  const recent = (requestLog.get(key) || []).filter(t => now - t < 60_000);
  if (recent.length >= 30) return res.status(429).json({ error: 'Too many requests. Please wait a minute and try again.' });
  recent.push(now); requestLog.set(key, recent); next();
});

app.get('/api/health', (_req, res) => res.json({ status: 'ok', service: 'KisanGuard AI' }));

const weatherUrl = process.env.WEATHER_API_URL || 'https://api.open-meteo.com/v1/forecast';
const demoByLanguage = {
  en: { diagnosis: 'Possible fungal leaf disease', symptoms: ['Dark or brown leaf spots are visible.', 'Some tissue around the spots appears yellowed.', 'The pattern may be consistent with a fungal leaf issue.'], actions: ['Remove severely affected leaves and keep them away from healthy plants.', 'Inspect 10–20 nearby plants for similar symptoms.', 'Avoid overhead irrigation and improve airflow around the crop.', 'If disease is confirmed, use only a locally approved treatment according to its product label.'], treatmentCategory: 'Crop- and disease-approved fungal disease treatment, only after local confirmation.', monitoring: 'Inspect the same plants again in 48–72 hours. Upload a clearer photo if symptoms spread quickly.' },
  te: { diagnosis: 'సంభావ్య శిలీంధ్ర ఆకు వ్యాధి', symptoms: ['ఆకులపై ముదురు లేదా గోధుమ రంగు మచ్చలు కనిపిస్తున్నాయి.', 'మచ్చల చుట్టూ కొంత పసుపుదనం ఉంది.', 'ఈ నమూనా శిలీంధ్ర ఆకు సమస్యకు అనుగుణంగా ఉండవచ్చు.'], actions: ['తీవ్రంగా ప్రభావితమైన ఆకులను తొలగించి ఆరోగ్యకరమైన మొక్కలకు దూరంగా వేయండి.', 'ఇలాంటి లక్షణాల కోసం సమీపంలోని 10–20 మొక్కలను పరిశీలించండి.', 'పై నుండి నీరు పెట్టడం మానండి; పంటలో గాలి ప్రసరణ మెరుగుపరచండి.', 'వ్యాధి నిర్ధారణ అయితేనే, స్థానికంగా అనుమతించబడిన ఉత్పత్తిని లేబుల్ ప్రకారం వాడండి.'], treatmentCategory: 'స్థానిక నిర్ధారణ తర్వాత మాత్రమే పంటకు అనుమతించిన శిలీంధ్ర వ్యాధి చికిత్స.', monitoring: '48–72 గంటల్లో అదే మొక్కలను మళ్లీ పరిశీలించండి. లక్షణాలు వేగంగా వ్యాపిస్తే స్పష్టమైన ఫోటో అప్లోడ్ చేయండి.' },
  hi: { diagnosis: 'संभावित फफूंदजनित पत्ती रोग', symptoms: ['पत्तियों पर गहरे या भूरे धब्बे दिखाई दे रहे हैं।', 'धब्बों के आसपास कुछ पीलापन है।', 'यह पैटर्न फफूंदजनित पत्ती समस्या से मेल खा सकता है।'], actions: ['बहुत प्रभावित पत्तियों को हटाकर स्वस्थ पौधों से दूर रखें।', 'मिलते-जुलते लक्षणों के लिए पास के 10–20 पौधों की जाँच करें।', 'ऊपर से सिंचाई न करें और फसल में हवा का प्रवाह बढ़ाएँ।', 'पुष्टि होने पर ही स्थानीय रूप से अनुमोदित उपचार को लेबल के अनुसार उपयोग करें।'], treatmentCategory: 'स्थानीय पुष्टि के बाद ही फसल के लिए अनुमोदित फफूंद रोग उपचार।', monitoring: '48–72 घंटे में उन्हीं पौधों की फिर जाँच करें। लक्षण तेजी से फैलें तो साफ़ फोटो अपलोड करें।' }
};

function decision(weather, confidence = 70) {
  const current = weather?.current || {}; const hourly = weather?.hourly || {}; const daily = weather?.daily || {};
  const rainSoon = (hourly.precipitation_probability || []).slice(0, 7).some(x => x >= 45);
  const highWind = (current.wind_speed_10m || 0) > 20;
  const humid = (current.relative_humidity_2m || 0) >= 88;
  let future = 1;
  for (let i = 1; i < Math.min(5, (daily.time || []).length); i++) if ((daily.precipitation_probability_max[i] || 100) < 30) { future = i; break; }
  const day = daily.time?.[future] ? new Date(`${daily.time[future]}T10:00`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' }) : 'the next dry period';
  if (confidence < 50) return { status: 'INSPECT FIRST', bestWindow: 'After a clearer photo and field inspection', reason: 'The image assessment is not confident enough to support a treatment-timing recommendation.' };
  if (rainSoon || highWind || humid) return { status: future > 0 && (daily.precipitation_probability_max?.[future] ?? 100) < 30 ? 'SAFE WINDOW' : 'WAIT', bestWindow: `${day}, 9 AM – 1 PM`, reason: rainSoon ? 'Rain is likely soon. Treatment on wet leaves can wash off and leaf wetness can worsen fungal pressure.' : highWind ? 'Wind is currently too high for most foliar applications. Wait for calmer conditions.' : 'Humidity is very high. Let leaves dry before applying any label-approved treatment.' };
  return { status: 'ACT NOW', bestWindow: 'This morning or the next dry, calm period', reason: 'Rain risk is low and wind is acceptable. Conditions are more suitable for careful, label-approved action.' };
}

app.get('/api/weather', async (req, res) => {
  const latitude = req.query.latitude || req.query.lat;
  const longitude = req.query.longitude || req.query.lon;
  if (!latitude || !longitude) return res.status(400).json({ error: 'latitude and longitude are required' });
  try {
    const params = new URLSearchParams({ latitude, longitude, current: 'temperature_2m,relative_humidity_2m,precipitation,rain,wind_speed_10m,weather_code', hourly: 'temperature_2m,precipitation_probability,precipitation,wind_speed_10m', daily: 'weather_code,temperature_2m_max,precipitation_probability_max,precipitation_sum', timezone: 'auto', forecast_days: '5' });
    const [weatherResponse, placeResponse] = await Promise.all([fetch(`${weatherUrl}?${params}`), fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude}&lon=${longitude}`, { headers: { 'User-Agent': 'FarmGuardAI/1.0 contact@example.com' } }).catch(() => null)]);
    if (!weatherResponse.ok) throw new Error('Weather service error');
    const weather = await weatherResponse.json(); let place = null;
    if (placeResponse?.ok) { const p = await placeResponse.json(); const a = p.address || {}; place = [a.city || a.town || a.village || a.county, a.state].filter(Boolean).join(', ') || p.display_name; }
    res.json({ ...weather, location: { latitude: Number(latitude), longitude: Number(longitude), name: place }, updatedAt: new Date().toISOString() });
  } catch { res.status(502).json({ error: 'Weather temporarily unavailable. Diagnosis can continue, but treatment timing cannot be confirmed until weather is restored.' }); }
});

app.post('/api/analyze', async (req, res) => {
  const { image, crop = 'Unknown', growthStage = 'Unknown', observations = '', location = {}, weather, language = 'en', demoMode = false } = req.body;
  if (!/^data:image\/(jpeg|png|webp);base64,/i.test(image || '')) return res.status(400).json({ error: 'Please upload a JPG, PNG, or WEBP leaf image.' });
  // Refresh weather on the server immediately before analysis. The browser view
  // is for display only; its values are never trusted for timing advice.
  let liveWeather = weather;
  if (Number.isFinite(Number(location.latitude)) && Number.isFinite(Number(location.longitude))) {
    try {
      const params = new URLSearchParams({ latitude: location.latitude, longitude: location.longitude, current: 'temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,weather_code', hourly: 'temperature_2m,relative_humidity_2m,precipitation_probability,precipitation,wind_speed_10m', daily: 'weather_code,temperature_2m_min,temperature_2m_max,precipitation_probability_max,precipitation_sum,wind_speed_10m_max', timezone: 'auto', forecast_days: '5' });
      const refreshed = await fetch(`${weatherUrl}?${params}`, { signal: AbortSignal.timeout(10_000) });
      if (!refreshed.ok) throw new Error('Weather service error');
      liveWeather = await refreshed.json();
    } catch { return res.status(502).json({ error: 'LIVE WEATHER UNAVAILABLE. We cannot calculate a reliable action window until weather data is available.' }); }
  }
  if (!liveWeather) return res.status(400).json({ error: 'LOCATION REQUIRED — allow location access so live weather can be checked.' });
  const fallback = demoByLanguage[language] || demoByLanguage.en;
  if (demoMode || !process.env.OPENAI_API_KEY) return res.json({ ...fallback, confidence: 78, severity: 'Moderate', alternatives: ['Nutrient deficiency', 'Pest damage'], imageQuality: 'Adequate for a preliminary assessment', weather: liveWeather, weatherDecision: decision(liveWeather, 78), disclaimer: 'DEMO MODE: image diagnosis is a sample advisory. Confirm with a qualified local agricultural professional before treatment.', demo: true });
  try {
    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const instruction = `You are a cautious agricultural decision-support assistant. Respond in ${language === 'te' ? 'Telugu' : language === 'hi' ? 'Hindi' : 'English'}. Analyze a ${crop} leaf at ${growthStage} stage. Farmer observations: ${observations || 'none'}. A photograph cannot provide laboratory certainty. Do not give pesticide doses, mixtures, or claim certainty. If image is unclear return diagnosis exactly "INSUFFICIENT IMAGE QUALITY" and confidence below 40. Return only JSON with diagnosis, confidence (0-100), severity (Low|Moderate|High|Unknown), alternatives (array), symptoms (array), actions (array), treatmentCategory, monitoring, disclaimer. The disclaimer must say treatment requires local confirmation and the product label.`;
    const response = await client.responses.create({ model: process.env.OPENAI_MODEL || 'gpt-4.1-mini', input: [{ role: 'user', content: [{ type: 'input_text', text: instruction }, { type: 'input_image', image_url: image }] }] });
    const ai = JSON.parse(response.output_text.replace(/```json|```/g, '').trim());
    res.json({ ...ai, weather: liveWeather, weatherDecision: decision(liveWeather, ai.confidence), demo: false });
  } catch { res.status(502).json({ error: 'We could not complete the analysis. Please check your connection and try again.' }); }
});
app.post('/api/followup', (req, res) => {
  const rank = { low: 1, moderate: 2, high: 3 };
  const before = rank[String(req.body.previousSeverity || '').toLowerCase()] || 2;
  const after = rank[String(req.body.currentSeverity || '').toLowerCase()] || 2;
  res.json({ trend: after < before ? 'IMPROVING' : after > before ? 'WORSENING' : 'STABLE', note: 'Approximate comparison based on two image-assisted assessments; confirm in the field.' });
});
app.listen(port, () => console.log(`KisanGuard AI running at http://localhost:${port}`));
