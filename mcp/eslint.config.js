import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist/", "proto-gen/"] },
  js.configs.recommended,
  {
    files: ["src/**/*.ts"],
    ignores: ["src/__tests__/**"],
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
  },
  {
    // tsconfig.json excludes tests, so they get the rules that don't need types.
    files: ["src/__tests__/**/*.ts", "*.config.ts"],
    extends: [tseslint.configs.recommended],
  },
  {
    rules: {
      eqeqeq: ["error", "always", { null: "ignore" }],
    },
  },
);
