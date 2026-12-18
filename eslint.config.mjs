import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier/flat";

const STRING_SQL =
  "Don't build SQL from strings. Use Drizzle's query builder or the sql`` template, which sends every value as a parameter (docs/database.md).";

// Selectors for no-restricted-syntax. A later config block that sets the
// rule replaces the whole list for its files, so blocks spread these.
const SQL_SELECTORS = [
  {
    selector:
      "CallExpression[callee.object.name='sql'][callee.property.name='raw']",
    message:
      "sql.raw() puts text into SQL unescaped. Use the sql`` template, which sends values as parameters.",
  },
  {
    // db.execute(`... ${value}`) or client.query(`... ${value}`)
    selector:
      "CallExpression[callee.property.name=/^(query|execute)$/] > TemplateLiteral.arguments[expressions.length>0]",
    message: STRING_SQL,
  },
  {
    // client.query("... " + value)
    selector:
      "CallExpression[callee.property.name=/^(query|execute)$/] > BinaryExpression.arguments[operator='+']",
    message: STRING_SQL,
  },
];

const CLOCK =
  "Don't read the clock here. Take `now: Date` as a parameter; route handlers read the time once per request and pass it down (docs/testing.md).";

const CLOCK_SELECTORS = [
  {
    selector: "NewExpression[callee.name='Date'][arguments.length=0]",
    message: CLOCK,
  },
  {
    selector:
      "CallExpression[callee.object.name='Date'][callee.property.name='now']",
    message: CLOCK,
  },
];

const PG_PATH = {
  name: "pg",
  message:
    "Query through Drizzle: db() from @/server/db/client. Only src/server/db uses pg directly.",
};

const NODEMAILER_PATH = {
  name: "nodemailer",
  message:
    "Send through the email port: emailPort() from @/server/email. Only src/server/email uses a mail library (ticket 07).",
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Parameterized queries only (ticket 03, HLR §5 Security).
    name: "rsvps/parameterized-sql",
    rules: {
      "no-restricted-syntax": ["error", ...SQL_SELECTORS],
      "no-restricted-imports": [
        "error",
        {
          paths: [PG_PATH, NODEMAILER_PATH],
        },
      ],
    },
  },
  {
    // The clock is a parameter (ticket 04, spec "Testing Decisions"): code
    // in src/ never reads the time itself, so tests can pass any instant.
    name: "rsvps/clock-as-parameter",
    files: ["src/**"],
    rules: {
      "no-restricted-syntax": ["error", ...SQL_SELECTORS, ...CLOCK_SELECTORS],
    },
  },
  {
    name: "rsvps/db-layer",
    files: ["src/server/db/**"],
    rules: {
      "no-restricted-imports": ["error", { paths: [NODEMAILER_PATH] }],
    },
  },
  {
    // The email adapters are the only code that may use a mail library.
    name: "rsvps/email-layer",
    files: ["src/server/email/**"],
    rules: { "no-restricted-imports": ["error", { paths: [PG_PATH] }] },
  },
  // Turns off style rules that Prettier handles. Keep last.
  prettier,
  globalIgnores([
    ".next/**",
    "dist/**",
    "out/**",
    "build/**",
    "coverage/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
