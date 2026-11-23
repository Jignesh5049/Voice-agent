const { flatConfig } = require("eslint/config");
const nestjsConfig = require("@nx/eslint-plugin-nestjs/flat-config");

module.exports = [
  ...nestjsConfig,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_" }],
      "import/order": [
        "error",
        {
          groups: [
            "builtin",
            "external",
            "internal",
            ["parent", "sibling"],
            "index",
          ],
          alphabetize: { order: "asc" },
        },
      ],
    },
  },
];