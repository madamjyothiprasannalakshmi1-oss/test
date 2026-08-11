# KisanGuard AI

KisanGuard AI turns a crop-leaf photo, field GPS location, and live weather into a safety-aware farmer advisory. It works in **Demo mode** without an AI key; weather remains live.

## 1. Install dependencies

Install [Node.js LTS](https://nodejs.org/), then open a terminal in this folder and run:

```powershell
npm.cmd install
```

## 2. Create `.env`

Copy `.env.example` and rename the copy to `.env`. Do not share or upload this file.

```env
OPENAI_API_KEY=your_key_here
OPENAI_MODEL=gpt-4.1-mini
WEATHER_API_URL=https://api.open-meteo.com/v1/forecast
PORT=3000
```

## 3. Add the OpenAI API key

Create an API key at [OpenAI Platform](https://platform.openai.com/api-keys), then place it after `OPENAI_API_KEY=` in `.env`. It stays on the server—never put it in frontend files. Leave it blank to use the labelled demo advisory.

## 4. Start the application

```powershell
npm.cmd start
```

Open http://localhost:3000 in your browser.

## 5. Test location

Click **Use my current location** and choose **Allow** in the browser prompt. Coordinates and a readable place name should appear. Use HTTPS when deployed; browsers allow GPS on `localhost` during local development.

## 6. Test image upload

Tap the upload area, choose or take a JPG, PNG, or WEBP leaf photo smaller than 10 MB, and confirm the preview appears. On mobile, the camera option is offered automatically.

## 7. Test weather

After location is shared, FarmGuard retrieves current conditions plus a five-day forecast from Open-Meteo. Use **Refresh weather** to retrieve it again. If the service is unavailable, image analysis can still run but weather timing will be marked unavailable.

## 8. Deploy

Deploy the Node.js app to any platform that supports a persistent Node web service (Render, Railway, Fly.io, or a VPS). Set `OPENAI_API_KEY`, `WEATHER_API_URL`, and `PORT` in that platform’s secret/environment settings. Use HTTPS so mobile location access works.

## 9. Troubleshooting

- **`npm` is blocked in PowerShell:** use `npm.cmd install` and `npm.cmd start`.
- **Location is denied:** use the browser’s site settings to allow location, reload, and press Change location.
- **No live analysis:** make sure `.env` exists, contains a valid key, then restart the app. Otherwise leave Demo mode enabled.
- **Weather fails:** check your internet connection and press Refresh weather.
- **Image is rejected:** use a clear JPG, PNG, or WEBP under 10 MB.

## Hackathon demo

Show the journey: upload a diseased-leaf photo → share GPS → show the real forecast → click Analyze → focus on the prominent **ACT NOW / WAIT** weather decision and its recommended safer action window. Explain that FarmGuard turns field signals into a practical decision, rather than only naming a disease.
