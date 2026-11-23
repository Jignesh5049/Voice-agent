// Shared configuration utilities
// Used by both dashboard and API

export const appConfig = {
  name: "Restaurant Operations Platform",
  description: "White-label restaurant management and ordering platform",
  timezone: "Australia/Adelaide",
  currency: "AUD",
  country: "AU",
} as const;

export type AppConfig = typeof appConfig;