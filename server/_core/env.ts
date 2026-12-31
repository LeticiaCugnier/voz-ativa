// Platform values are read at use time. See the Webdev service/authentication skills.
export const ENV = {
  get appId() {
    return process.env.MANUS_PROJECT_ID ?? "";
  },
  get cookieSecret() {
    return process.env.MANUS_JWT_SECRET ?? "";
  },
  get csrfSecret() {
    return process.env.VOZATIVA_CSRF_SECRET ?? "";
  },
  get databaseUrl() {
    return process.env.DATABASE_URL ?? "";
  },
  get oAuthServerUrl() {
    return process.env.MANUS_OAUTH_API_URL ?? "";
  },
  get ownerEmail() {
    return process.env.OWNER_EMAIL ?? "";
  },
  get publicOrigin() {
    return process.env.APP_PUBLIC_ORIGIN ?? "https://vozativa-9xugv9bf.manus.space";
  },
  get configuredPublicOrigin() {
    return process.env.APP_PUBLIC_ORIGIN?.trim() ?? "";
  },
  get brevoApiKey() {
    return process.env.BREVO_API_KEY ?? "";
  },
  get brevoSenderEmail() {
    return process.env.BREVO_SENDER_EMAIL?.trim() ?? "";
  },
  // Preserve the legacy hint for existing database rows; local login never uses it.
  get ownerOpenId() {
    return process.env.OWNER_OPEN_ID ?? "";
  },
  get isProduction() {
    return process.env.NODE_ENV === "production";
  },
  get forgeApiUrl() {
    return process.env.AI_API_URL ?? process.env.MANUS_API_URL ?? "https://generativelanguage.googleapis.com/v1beta/openai";
  },
  get forgeApiKey() {
    return process.env.AI_API_KEY ?? process.env.GEMINI_API_KEY ?? process.env.MANUS_API_KEY ?? "";
  },
};
