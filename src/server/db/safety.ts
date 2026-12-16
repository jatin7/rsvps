// Guards for the database scripts, so a mistyped DATABASE_URL can't wipe a
// shared database or put sample accounts into production.

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

export function isLocalDatabase(databaseUrl: string): boolean {
  return LOCAL_HOSTS.has(new URL(databaseUrl).hostname);
}

/** The database's host and name, for messages. Never the password. */
export function describeDatabase(databaseUrl: string): string {
  const url = new URL(databaseUrl);
  return `"${url.pathname.replace(/^\//, "")}" on ${url.hostname}`;
}

/** Why `db:reset` must not run here, or undefined if it may. */
export function resetRefusal(options: {
  databaseUrl: string;
  nodeEnv: string;
  allowRemote: boolean;
}): string | undefined {
  if (options.nodeEnv === "production") {
    return "Refusing to reset: NODE_ENV is production.";
  }
  if (!isLocalDatabase(options.databaseUrl) && !options.allowRemote) {
    return `Refusing to reset ${describeDatabase(options.databaseUrl)}: resets are for a local database. Pass --allow-remote if you really mean it.`;
  }
  return undefined;
}

/** Why the seed must skip the sample data, or undefined if it may add it. */
export function sampleDataRefusal(options: {
  databaseUrl: string;
  nodeEnv: string;
  requested: boolean;
}): string | undefined {
  if (!options.requested) return "--no-sample-data was given.";
  if (options.nodeEnv === "production") return "NODE_ENV is production.";
  if (!isLocalDatabase(options.databaseUrl)) {
    return "the database is not on this machine.";
  }
  return undefined;
}
