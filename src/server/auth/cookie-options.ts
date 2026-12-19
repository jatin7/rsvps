import { env } from "@/server/env";

/** Session cookies are `Secure` whenever the app is served over HTTPS. */
export const secureCookies = () => env().APP_URL.startsWith("https://");
