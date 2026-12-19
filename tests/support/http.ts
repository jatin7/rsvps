// Sends real HTTP requests to the app's real route handlers, in process.
//
// A URL is matched to app/**/route.ts the way Next.js matches it (static
// segments first, then [param], then [...catchAll], then [[...optional]]),
// and the handler for the method is called with a real Request and its
// params. Nothing below the handler is replaced: validation, auth checks,
// the ORM and PostgreSQL all run for real.
import { readdirSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";

type Segment =
  | { kind: "static"; value: string }
  | { kind: "dynamic"; name: string }
  | { kind: "catchAll"; name: string }
  | { kind: "optionalCatchAll"; name: string };

type Params = Record<string, string | string[] | undefined>;

interface RouteFile {
  file: string;
  segments: Segment[];
}

type Handler = (
  request: NextRequest,
  context: { params: Promise<Params> },
) => Response | Promise<Response>;

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];
const RANK = { static: 3, dynamic: 2, catchAll: 1, optionalCatchAll: 0 };

function parseSegment(name: string): Segment {
  let match = /^\[\[\.\.\.(.+)\]\]$/.exec(name);
  if (match) return { kind: "optionalCatchAll", name: match[1]! };
  match = /^\[\.\.\.(.+)\]$/.exec(name);
  if (match) return { kind: "catchAll", name: match[1]! };
  match = /^\[(.+)\]$/.exec(name);
  if (match) return { kind: "dynamic", name: match[1]! };
  return { kind: "static", value: name };
}

function findRouteFiles(appDir: string, parents: Segment[] = []): RouteFile[] {
  const found: RouteFile[] = [];
  for (const entry of readdirSync(appDir, { withFileTypes: true })) {
    const full = path.join(appDir, entry.name);
    if (entry.isDirectory()) {
      // _private folders aren't routes; (groups) and @slots add no segment.
      if (entry.name.startsWith("_")) continue;
      const skip = /^\(.+\)$/.test(entry.name) || entry.name.startsWith("@");
      found.push(
        ...findRouteFiles(
          full,
          skip ? parents : [...parents, parseSegment(entry.name)],
        ),
      );
    } else if (/^route\.(ts|js)$/.test(entry.name)) {
      found.push({ file: full, segments: parents });
    }
  }
  return found;
}

/** Most specific first, as Next.js resolves overlapping routes. */
function bySpecificity(a: RouteFile, b: RouteFile): number {
  const length = Math.max(a.segments.length, b.segments.length);
  for (let i = 0; i < length; i++) {
    const rankA = a.segments[i] ? RANK[a.segments[i]!.kind] : -1;
    const rankB = b.segments[i] ? RANK[b.segments[i]!.kind] : -1;
    if (rankA !== rankB) return rankB - rankA;
  }
  return 0;
}

function match(segments: Segment[], parts: string[]): Params | null {
  const [segment, ...restSegments] = segments;
  if (!segment) return parts.length === 0 ? {} : null;
  switch (segment.kind) {
    case "static": {
      if (parts[0] !== segment.value) return null;
      return match(restSegments, parts.slice(1));
    }
    case "dynamic": {
      if (parts.length === 0) return null;
      const rest = match(restSegments, parts.slice(1));
      return rest && { [segment.name]: parts[0], ...rest };
    }
    case "catchAll":
      return parts.length > 0 ? { [segment.name]: parts } : null;
    case "optionalCatchAll":
      return { [segment.name]: parts.length > 0 ? parts : undefined };
  }
}

const routeCache = new Map<string, RouteFile[]>();

function routesIn(appDirs: string[]): RouteFile[] {
  const key = appDirs.join("|");
  let routes = routeCache.get(key);
  if (!routes) {
    routes = appDirs.flatMap((dir) => findRouteFiles(path.resolve(dir)));
    routes.sort(bySpecificity);
    routeCache.set(key, routes);
  }
  return routes;
}

/** Keeps cookies between requests, like a browser, per client. */
class CookieJar {
  private readonly cookies = new Map<string, string>();

  header(): string | undefined {
    if (this.cookies.size === 0) return undefined;
    return [...this.cookies]
      .map(([name, value]) => `${name}=${value}`)
      .join("; ");
  }

  store(response: Response): void {
    for (const setCookie of response.headers.getSetCookie()) {
      const [pair, ...attributes] = setCookie.split(";");
      const separator = pair!.indexOf("=");
      const name = pair!.slice(0, separator).trim();
      const value = pair!.slice(separator + 1).trim();
      const expired = attributes.some((attribute) => {
        const [key, attributeValue = ""] = attribute.trim().split("=");
        if (key!.toLowerCase() === "max-age")
          return Number(attributeValue) <= 0;
        if (key!.toLowerCase() === "expires")
          return Date.parse(attributeValue) <= Date.now();
        return false;
      });
      if (expired) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }

  get(name: string): string | undefined {
    return this.cookies.get(name);
  }

  clear(): void {
    this.cookies.clear();
  }
}

export interface RequestOptions {
  /** Sent as a JSON body with Content-Type: application/json. */
  json?: unknown;
  /** Sent as multipart/form-data (the boundary is set for you). */
  form?: FormData;
  headers?: Record<string, string>;
}

export interface ApiResponse<Body = unknown> {
  status: number;
  headers: Headers;
  /** Parsed JSON when the response is JSON, otherwise the text. */
  body: Body;
  /** The response body as bytes, for images. */
  bytes: Buffer;
}

export interface ApiClientOptions {
  /** Where route files live. Tests can add fixture folders. */
  appDirs?: string[];
  origin?: string;
}

/**
 * A client for the app's HTTP API. Each client has its own cookies, so two
 * clients act like two different browsers.
 */
export function createApiClient(options: ApiClientOptions = {}) {
  const appDirs = options.appDirs ?? ["app"];
  const origin = options.origin ?? "http://localhost:3000";
  const cookies = new CookieJar();

  async function request<Body = unknown>(
    method: string,
    target: string,
    { json, form, headers = {} }: RequestOptions = {},
  ): Promise<ApiResponse<Body>> {
    const url = new URL(target, origin);
    const parts = url.pathname
      .split("/")
      .filter(Boolean)
      .map(decodeURIComponent);

    let route: RouteFile | undefined;
    let params: Params | null = null;
    for (const candidate of routesIn(appDirs)) {
      params = match(candidate.segments, parts);
      if (params) {
        route = candidate;
        break;
      }
    }
    if (!route || !params) {
      throw new Error(
        `No route file under ${appDirs.join(", ")} matches ${url.pathname}.`,
      );
    }

    const routeModule = (await import(
      /* @vite-ignore */ route.file
    )) as Partial<Record<string, Handler>>;
    const handler = routeModule[method];

    let response: Response;
    if (!handler) {
      // What Next.js answers when the route doesn't export the method.
      const allowed = METHODS.filter((name) => routeModule[name]);
      response = new Response(null, {
        status: 405,
        headers: { Allow: allowed.join(", ") },
      });
    } else {
      const requestHeaders = new Headers(headers);
      const cookieHeader = cookies.header();
      if (cookieHeader && !requestHeaders.has("cookie")) {
        requestHeaders.set("cookie", cookieHeader);
      }
      let body: string | FormData | undefined;
      if (json !== undefined) {
        body = JSON.stringify(json);
        requestHeaders.set("content-type", "application/json");
      }
      if (form !== undefined) body = form;
      const nextRequest = new NextRequest(url, {
        method,
        headers: requestHeaders,
        body,
      });
      response = await handler(nextRequest, {
        params: Promise.resolve(params),
      });
    }

    cookies.store(response);
    const bytes =
      method === "HEAD"
        ? Buffer.alloc(0)
        : Buffer.from(await response.arrayBuffer());
    const text = bytes.toString("utf8");
    const isJson = response.headers.get("content-type")?.includes("json");
    return {
      status: response.status,
      headers: response.headers,
      body: (isJson && text ? JSON.parse(text) : text) as Body,
      bytes,
    };
  }

  return {
    request,
    get: <Body = unknown>(target: string, options?: RequestOptions) =>
      request<Body>("GET", target, options),
    post: <Body = unknown>(target: string, options?: RequestOptions) =>
      request<Body>("POST", target, options),
    put: <Body = unknown>(target: string, options?: RequestOptions) =>
      request<Body>("PUT", target, options),
    patch: <Body = unknown>(target: string, options?: RequestOptions) =>
      request<Body>("PATCH", target, options),
    delete: <Body = unknown>(target: string, options?: RequestOptions) =>
      request<Body>("DELETE", target, options),
    cookies,
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
