import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Twelve Data থেকে প্রাইস আনার এপিআই
app.get('/api/price', async (req, res) => {
  try {
    const { symbol } = req.query;
    if (!symbol) {
      return res.status(400).json({ error: 'Symbol is required' });
    }

    const apiKey = process.env.TWELVE_DATA_API_KEY;
    // Twelve Data API Call
    const response = await fetch(`https://api.twelvedata.com/quote?symbol=${symbol}&apikey=${apiKey}`);
    const data = await response.json();

    if (data.status === 'error') {
      throw new Error(data.message);
    }

    // ফ্রন্টএন্ডের জন্য ডেটা ফরম্যাট করা
    const price = parseFloat(data.close || data.price || 0);
    const change = parseFloat(data.change || 0);
    const changePct = parseFloat(data.percent_change || 0);
    const bid = parseFloat(data.bid || price - 0.0001);
    const ask = parseFloat(data.ask || price + 0.0001);
    const spread = parseFloat(((ask - bid) * (price > 100 ? 100 : 10000)).toFixed(1)) || 1.2;

    res.json({
      price,
      change,
      changePct,
      bid,
      ask,
      spread: Math.abs(spread)
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Gemini AI দিয়ে লাইভ ডেটার ওপর অ্যানালাইসিস তৈরি
app.post('/api/analysis', async (req, res) => {
  try {
    const { symbol, price, changePct } = req.body;
    const geminiKey = process.env.GEMINI_API_KEY;

    if (!symbol || !price) {
      return res.status(400).json({ error: 'Missing analysis details' });
    }

    const prompt = `You are an institutional Forex analyst agent.
Provide a professional market analysis report for the pair ${symbol} with current price ${price} and 24h change ${changePct}%.
Format your response strictly as a JSON array containing exactly 5 HTML string paragraphs (using <strong> tags where necessary), following this structure:
Paragraph 1: Clear signal recommendation (e.g., "🟢 BUY Opportunity — 75% Probability" or "🔴 SELL Opportunity") and short thesis.
Paragraph 2: Momentum indicators details (RSI, MACD levels based on this price state).
Paragraph 3: Trend structure, supply/demand levels, and market state confluence.
Paragraph 4: Suggested trading plan including entry zone, stop loss, and target areas.
Paragraph 5: Caution note regarding upcoming session overlaps or risk warnings.
Ensure the final output is only a valid JSON array of 5 strings, with no markdown code blocks (like \`\`\`json) or wrapping text.`;

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }]
        })
      }
    );

    const result = await response.json();
    const rawText = result.candidates[0].content.parts[0].text.trim();
    
    // Clean JSON response in case Gemini includes markdown wrappers
    const cleanJSONText = rawText.replace(/```json/g, '').replace(/```/g, '').trim();
    const parsedAnalysis = JSON.parse(cleanJSONText);

    res.json({ analysis: parsedAnalysis });
  } catch (error) {
    // Fallback if AI fails
    res.json({
      analysis: [
        `<strong>🟢 Analysis Status</strong>`,
        `AI Analysis temporarily unavailable. Live price feed is functional at ${req.body.price || ''}.`,
        `RSI and MACD calculations are ongoing.`,
        `Check connection settings and Gemini API Key configuration in your environment.`,
        `⚠️ Always manage your risk properly using strict stop-loss rules.`
      ]
    });
  }
});

// Serve frontend on fallback
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`ForexFlow Server running on port ${PORT}`);
});
