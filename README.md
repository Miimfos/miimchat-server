# Miimchat real AI backend

This server makes tinyurl.com/miimchat answer with a real AI model (like ChatGPT)
instead of templates, and also powers the WhatsApp contact bot.

## Step 1: Get a free AI API key (choose one)
- Google Gemini (recommended, free tier): https://aistudio.google.com/apikey
  Sign in with Google, click "Create API key".
- Groq (free tier, very fast): https://console.groq.com/keys

Keep the key secret. Never paste it in normal chat; give it to Edith through
the secure entry card, or paste it directly into your hosting dashboard.

## Step 2: Host the server (free tiers available)
Render (https://render.com) or Railway (https://railway.app):
1. Create account, create a new Web Service from this folder
   (or upload/drag the folder where supported).
2. Build command: `npm install`  Start command: `npm start`
3. Environment variables:
   - `GEMINI_API_KEY` = your key (or `GROQ_API_KEY`)
   - Later for WhatsApp: `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `VERIFY_TOKEN`
4. Deploy. You get an address like `https://miimchat.onrender.com`.
5. Check `https://YOUR-ADDRESS/health` shows `{"ok":true,"ai":true}`.

## Step 3: Connect the website
Give Edith the server address. She will point the Miimchat website at
`POST https://YOUR-ADDRESS/api/chat`, republish, and tinyurl.com/miimchat
will answer with the real AI model, including final year projects.

## WhatsApp contact (same server)
Meta developer app > WhatsApp > Configuration webhook:
- Callback URL: `https://YOUR-ADDRESS/webhook`
- Verify token: same value as `VERIFY_TOKEN`
- Subscribe to `messages`.
Then people save the bot number as a contact and chat with Miimchat.
