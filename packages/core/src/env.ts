// Environment variable validation
// Import from packages/types for shared types

export const envSchema = {
  NODE_ENV: process.env.NODE_ENV ?? "development",
  PORT: process.env.PORT ?? "3000",
  // Database
  DATABASE_URL: process.env.DATABASE_URL,
  // Redis
  REDIS_URL: process.env.REDIS_URL,
  // JWT
  JWT_SECRET: process.env.JWT_SECRET,
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN ?? "7d",
  // ElevenLabs
  ELEVENLABS_API_KEY: process.env.ELEVENLABS_API_KEY,
  ELEVENLABS_AGENT_ID: process.env.ELEVENLABS_AGENT_ID,
} as const;

export type Env = typeof envSchema;