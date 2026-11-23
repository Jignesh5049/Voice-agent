const { flatConfig } = require("eslint/config");
const baseConfig = require("./base");

const nextConfig = flatConfig.configure(
  { ignores: [".next/**", "out/**", "build/**", "node_modules/**"] },
  { rules: { "@typescript-eslint/no-unused-vars": "warn" } }
);

module.exports = [...baseConfig, nextConfig];