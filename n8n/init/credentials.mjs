// Prints the n8n credentials LendLoop's workflows reference, built from
// environment variables. The ids and names match the `credentials` blocks in
// n8n/workflows/*.json, which is all those exported files contain: a
// reference, never a secret.

const env = process.env;

const credentials = [
  {
    id: "llWebhookHmacKey",
    name: "LendLoop · Convex → n8n signing key",
    type: "crypto",
    data: { hmacSecret: env.N8N_WEBHOOK_SECRET },
  },
  {
    id: "llAutomationHmac",
    name: "LendLoop · n8n → Convex signing key",
    type: "crypto",
    data: { hmacSecret: env.AUTOMATION_API_SECRET },
  },
  {
    id: "llSmtpOutbound01",
    name: "LendLoop · SMTP",
    type: "smtp",
    data: {
      host: env.SMTP_HOST || "mailpit",
      port: Number(env.SMTP_PORT || 1025),
      user: env.SMTP_USER || "",
      password: env.SMTP_PASSWORD || "",
      secure: env.SMTP_SECURE === "true",
      disableStartTls: env.SMTP_HOST === "mailpit" || !env.SMTP_HOST,
    },
  },
];

process.stdout.write(JSON.stringify(credentials));
