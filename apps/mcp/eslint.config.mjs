import js from "@eslint/js";
import tseslint from "typescript-eslint";

/**
 * Flat config, self-contained on purpose.
 *
 * This file previously extended `@repo/eslint/base`, which is legacy eslintrc
 * format — it declares `plugins` as strings, which ESLint 9 flat config
 * rejects outright. Combined with eslint not being a dependency of this package
 * at all, `npm run lint` failed with "eslint is not recognized" and the rule
 * below had never executed once.
 *
 * That matters more here than it looks. The whole point of the rule is to stop
 * silent-fallback regressions — the class of bug that produced fabricated menus,
 * a fake ORD-101 order status, and create_customer reporting success on a failed
 * write. A guard against those that has never run is not a guard.
 */
export default tseslint.config(
  {
    ignores: ["dist/**", "node_modules/**", "*.config.mjs"],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["src/**/*.ts", "scripts/**/*.ts"],
    languageOptions: {
      parserOptions: { ecmaVersion: 2022, sourceType: "module" },
      globals: { process: "readonly", console: "readonly", Buffer: "readonly" },
    },
    rules: {
      // The rule this config exists for. A catch that does nothing turns a
      // failure into a success the caller cannot distinguish from a real one.
      "no-empty": ["error", { allowEmptyCatch: false }],

      // `any` is load-bearing in the MCP tool handlers (tool args arrive
      // untyped from the protocol), so this is a warning rather than an error.
      "@typescript-eslint/no-explicit-any": "warn",
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      "no-var": "error",
      eqeqeq: ["error", "always"],

      // Warn, not error. It fires on `let x: any = null; try { x = await … }`,
      // which is deliberate and readable here — dropping the initialiser would
      // trip TypeScript's definite-assignment check instead. Left visible so a
      // genuinely dead assignment still gets noticed.
      "no-useless-assignment": "warn",
      // Same: flags rethrows that do not set `cause`. Worth knowing, not worth
      // blocking a build over.
      "preserve-caught-error": "warn",
    },
  },
  {
    // Tests stub globals and assert on shapes; the strictness above gets in the
    // way without catching anything real.
    files: ["**/*.test.ts"],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-unused-vars": "off",
    },
  },
);
