const { GoogleGenerativeAI } = require('@google/generative-ai');

const FALLBACK_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash',
];

const getGenAI = () => new GoogleGenerativeAI(process.env.GEMINI_API_KEY || '');

const isTransientError = (err) => {
  const msg = String(err?.message || '').toLowerCase();
  const status = err?.status || err?.response?.status;
  return (
    status === 503 ||
    status === 429 ||
    msg.includes('503') ||
    msg.includes('429') ||
    msg.includes('high demand') ||
    msg.includes('service unavailable') ||
    msg.includes('overloaded') ||
    msg.includes('temporarily') ||
    msg.includes('quota') ||
    msg.includes('not found') // skips unavailable fallback model cleanly
  );
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Wraps Gemini model calls with automatic retry + model fallback chain
 * to handle temporary 503 "high demand" spikes smoothly across all routes.
 */
const getModel = (modelName = FALLBACK_MODELS[0], modelOptions = {}) => {
  const candidates = [modelName, ...FALLBACK_MODELS.filter((m) => m !== modelName)];

  return {
    async generateContent(input) {
      const client = getGenAI();
      let lastError = null;

      for (const candidate of candidates) {
        const model = client.getGenerativeModel({ model: candidate, ...modelOptions });
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            return await model.generateContent(input);
          } catch (err) {
            lastError = err;
            if (!isTransientError(err)) throw err;
            console.warn(`Gemini ${candidate} attempt ${attempt + 1} transient error:`, err.message);
            if (attempt === 0) await sleep(900);
          }
        }
      }

      throw lastError || new Error('All Gemini models are temporarily unavailable. Please try again in a moment.');
    },

    startChat(chatOptions) {
      const client = getGenAI();
      const model = client.getGenerativeModel({ model: modelName, ...modelOptions });
      return model.startChat(chatOptions);
    },
  };
};

// Backwards-compatible default export for existing code referencing `genAI`
const genAI = getGenAI();

module.exports = { genAI, getGenAI, getModel, FALLBACK_MODELS };
