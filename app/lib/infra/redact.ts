// Redaction rules that logs and error reports share. Pure, so the browser can use them too.

// Keys whose values are personal data or secrets, wherever a caller passes them by mistake.
export const SENSITIVE_KEYS = [
  "email",
  "safeId",
  "token",
  "password",
  "authorization",
  "cookie",
  "url",
  "surveyUrl",
];

// Error messages of mail servers and databases can quote the address they rejected.
// Its domain must end in letters, so package paths in stacks (pino@10.4.0/lib/x.js) stay.
const EMAIL = /[\w.+-]+@[a-z\d-]+(?:\.[a-z\d-]+)*\.[a-z]{2,}(?![\w-])/gi;

export function scrubEmails(text: string): string {
  return text.replaceAll(EMAIL, "[email]");
}

// The fields of a log line without the sensitive keys, at the top and one level down: the same
// paths that pino redacts.
const isSensitive = (key: string) => SENSITIVE_KEYS.includes(key);

export function withoutSensitiveKeys(fields: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(fields)
      .filter(([key]) => !isSensitive(key))
      .map(([key, value]) => {
        const isPlainObject =
          value !== null &&
          typeof value === "object" &&
          !Array.isArray(value) &&
          !(value instanceof Error);
        if (!isPlainObject) return [key, value];
        return [
          key,
          Object.fromEntries(Object.entries(value).filter(([inner]) => !isSensitive(inner))),
        ];
      }),
  );
}
