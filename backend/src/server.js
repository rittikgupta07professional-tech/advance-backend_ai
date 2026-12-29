import app from './app.js';
import mongoose, { model } from 'mongoose';
import { config } from './config.js'

await mongoose.connect(config.mongoUri);
await Promise.all(Object.values(mongoose.models).map((m) => m.init())); //build the unique indexes before taking request


app.listen(config.port, () => {
  console.log(`Api on http://localhost:${config.port}`);
  console.log(
    config.gemini.apiKey ? `AI ${config.gemini.models[0]}` : 'AI: built-in writer (no GEMINI_API_KEY)'
  )
});