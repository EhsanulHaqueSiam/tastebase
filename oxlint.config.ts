import { defineConfig } from "oxlint";

// Every rule is an error or off, never a warning. `pnpm lint` runs it, and `pnpm check` runs that.
export default defineConfig({
  plugins: ["eslint", "typescript", "unicorn", "oxc", "import", "promise", "react"],
  options: { typeAware: true, reportUnusedDisableDirectives: "error" },
  ignorePatterns: ["site/.astro", "site/site/.astro"],
  categories: { correctness: "error", suspicious: "error" },
  rules: {
    // Bug rules outside those two categories.
    "array-callback-return": "error",
    eqeqeq: ["error", "always", { null: "ignore" }],
    "import/no-cycle": "error",
    "no-fallthrough": "error",
    "no-self-compare": "error",
    "react/button-has-type": "error",
    "react/jsx-no-target-blank": "error",
    "typescript/no-misused-promises": ["error", { checksVoidReturn: { attributes: false } }],
    "typescript/only-throw-error": "error",
    "typescript/prefer-promise-reject-errors": ["error", { allowThrowingUnknown: true }],
    "typescript/return-await": "error",
    "typescript/switch-exhaustiveness-check": "error",

    // Narrowed to the mistakes they are for.
    "no-unused-vars": ["error", { ignoreRestSiblings: true }],
    "promise/always-return": ["error", { ignoreLastCallback: true }],
    "typescript/no-floating-promises": ["error", { allowForKnownSafeCalls: [{ from: "package", package: "node:test", name: "test" }, { from: "package", package: "motion-dom", name: "start" }] }],
    "typescript/no-misused-spread": ["error", { allow: [{ from: "lib", name: "string" }] }],

    // Style, or meant for another setup.
    "import/no-unassigned-import": "off",
    "no-underscore-dangle": "off",
    "react/react-in-jsx-scope": "off",
    "typescript/no-meaningless-void-operator": "off",
    "typescript/no-unnecessary-type-conversion": "off",
    "typescript/no-unnecessary-type-parameters": "off",
    "unicorn/consistent-function-scoping": "off",
    "unicorn/prefer-add-event-listener": "off",
    "unicorn/prefer-string-starts-ends-with": "off",

    // They fire on code that is right here.
    "no-shadow": "off",
    "no-unused-expressions": "off",
    "promise/no-callback-in-promise": "off",
    "promise/no-promise-in-callback": "off",
    "react/exhaustive-effect-dependencies": "off",
    "react/set-state-in-effect": "off",
    "typescript/consistent-return": "off",
    "typescript/no-unnecessary-type-assertion": "off",
    "typescript/no-unsafe-type-assertion": "off",
    "unicorn/no-array-sort": "off",
  },
  overrides: [
    // The recorded evals hash these files, so any edit, even a disable comment, makes every result stale. Both hits are harmless.
    { files: ["evals/design/page.ts", "evals/shared/checks.ts"], rules: { "typescript/no-base-to-string": "off", "typescript/restrict-template-expressions": "off" } },
  ],
});
