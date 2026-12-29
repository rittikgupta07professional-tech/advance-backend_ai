const need = (name) => {
   if (!process.env[name]) throw new Error(`Missing ${name}. Copy .env.example to .env and fill it in`);
   return process.env[name];
}

const MODELS = 'gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-3.8-flash';

export const config = {
    port: Number(process.env.PORT) || 4000,
    mongoUri: need("MONGO_URI"), 
    jwtSecret: need("JWT_SECRET"), 
    production: process.env.NODE_ENV === 'production',
    gemini: {
        apiKey: process.env.GEMINI_API_KEY || null,
        models: (process.env.GEMINI_MODELS || MODELS).split(","),
    }
}
