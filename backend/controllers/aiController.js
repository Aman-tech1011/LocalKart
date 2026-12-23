const axios = require('axios');

const getFairPriceSuggestion = async (req, res) => {
  try {
    const { title, category, condition, price } = req.body || {};

    if (!title || !category) {
      return res.status(400).json({ message: 'Title and category are required' });
    }

    const prompt = `
      Suggest a fair resale price in INR for a student marketplace item.
      Item: ${title}
      Category: ${category}
      Condition: ${condition || 'Good'}
      Current price hint: ${price || 0}
      Return only a JSON object with fields: suggestedPrice, marketRange, reason.
    `;

    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return res.status(200).json({
        suggestedPrice: Number(price) || 0,
        marketRange: `${Number(price) || 0} - ${Number(price) || 0}`,
        reason: 'AI key not configured; using provided estimate as fallback.',
      });
    }

    const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
    const response = await axios.post(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        contents: [{
          parts: [{ text: prompt }],
        }],
        generationConfig: { responseMimeType: 'application/json' },
      },
      {
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        timeout: 20000,
      }
    );

    const text = response.data?.candidates?.[0]?.content?.parts?.[0]?.text || '';

    let parsed = null;
    try {
      parsed = JSON.parse(text.replace(/```json|```/g, '').trim());
    } catch (error) {
      parsed = null;
    }

    const suggestedPrice = Number(parsed?.suggestedPrice);
    if (!Number.isFinite(suggestedPrice) || suggestedPrice <= 0) {
      return res.status(200).json({
        suggestedPrice: Number(price) || 0,
        marketRange: `${Number(price) || 0} - ${Number(price) || 0}`,
        reason: 'AI returned an unstructured response; using fallback estimate.',
      });
    }

    res.status(200).json({
      suggestedPrice: Math.round(suggestedPrice),
      marketRange: String(parsed.marketRange || ''),
      reason: String(parsed.reason || 'AI resale price estimate.'),
    });
  } catch (error) {
    console.error('AI price suggestion failed:', error.response?.data?.error?.message || error.message);
    res.status(502).json({
      message: 'AI price suggestion is temporarily unavailable.',
      suggestedPrice: Number(req.body.price) || 0,
    });
  }
};


const callGeminiJson = async (prompt) => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const response = await axios.post(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json' },
    },
    {
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      timeout: 20000,
    }
  );
  const text = response.data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  try {
    return JSON.parse(text.replace(/```json|```/g, '').trim());
  } catch (error) {
    return null;
  }
};

const getListingDraft = async (req, res) => {
  try {
    const { title, category, condition, keywords } = req.body || {};
    const cleanTitle = String(title || '').trim().slice(0, 100);
    const cleanCategory = String(category || '').trim().slice(0, 40);
    const cleanCondition = String(condition || 'Good').trim().slice(0, 40);
    const cleanKeywords = String(keywords || '').trim().slice(0, 200);

    if (!cleanTitle && !cleanKeywords) {
      return res.status(400).json({ message: 'Enter an item name or a few keywords first.' });
    }
    if (!cleanCategory) {
      return res.status(400).json({ message: 'Category is required' });
    }

    const fallback = {
      title: cleanTitle || cleanKeywords.slice(0, 100),
      description: `${cleanTitle || cleanKeywords} in ${cleanCondition.toLowerCase()} condition. `
        + 'Bought for campus use and no longer needed. '
        + 'Meet on campus to check the item before paying.',
      source: 'fallback',
    };

    const prompt = `
      Write a short marketplace listing for a student selling a used item on campus.
      Item: ${cleanTitle || cleanKeywords}
      Category: ${cleanCategory}
      Condition: ${cleanCondition}
      Extra details from the seller: ${cleanKeywords || 'none'}
      Rules: title under 80 characters, description 2-3 short sentences, honest tone,
      no invented brand, model, age, or accessories that were not given.
      Return only a JSON object with fields: title, description.
    `;

    const parsed = await callGeminiJson(prompt);
    const aiTitle = String(parsed?.title || '').trim().slice(0, 100);
    const aiDescription = String(parsed?.description || '').trim().slice(0, 2000);
    if (!aiTitle || !aiDescription) {
      return res.status(200).json(fallback);
    }

    res.status(200).json({ title: aiTitle, description: aiDescription, source: 'ai' });
  } catch (error) {
    console.error('AI listing draft failed:', error.response?.data?.error?.message || error.message);
    res.status(502).json({ message: 'AI listing draft is temporarily unavailable.' });
  }
};

module.exports = {
  getFairPriceSuggestion,
  getListingDraft,
};
