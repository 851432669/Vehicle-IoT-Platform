import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "public/portal/**",
    "public/globe/**",
    "build/**",
    "next-env.d.ts",
    ".tmp*/**",
    ".tmp*",
    ".prof*/**",
    ".p2-*/**",
    ".pm-*/**",
    ".shots/**",
  ]),
]);

export default eslintConfig;
