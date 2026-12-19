// Ticket 17: the description is sanitized on the server, whatever the client sends.
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { events } from "@/server/db/schema";
import { createApiClient, createVerifiedUser, signedIn } from "../support";

const api = createApiClient({ appDirs: ["app"] });

type Body = { event: Record<string, unknown> & { id: string } };
type Errors = { error: { code: string; fields?: Record<string, string[]> } };

const REL = 'rel="noopener noreferrer nofollow"';
const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

async function host() {
  const user = await createVerifiedUser();
  return { user, headers: await signedIn(user) };
}

async function create(extra: Record<string, unknown> = {}) {
  const { headers } = await host();
  const response = await api.post<Body>("/api/v1/events", {
    headers,
    json: { title: "Party", ...extra },
  });
  return { headers, response };
}

describe("descriptions on create", () => {
  it("stores sanitized HTML and a cleaned editor document", async () => {
    const { response } = await create({
      descriptionHtml:
        '<h2>Plan</h2><p onclick="x()">Hi <strong>there</strong><script>alert(1)</script> ' +
        '<a href="javascript:alert(1)">bad</a> <a href="https://example.com" target="_blank" style="x:y">ok</a></p>',
      descriptionJson: {
        type: "doc",
        content: [
          { type: "script", content: [] },
          {
            type: "paragraph",
            attrs: { onclick: "x()" },
            content: [
              {
                type: "text",
                text: "ok",
                marks: [
                  { type: "link", attrs: { href: "javascript:alert(1)" } },
                ],
              },
            ],
          },
        ],
      },
    });
    expect(response.status).toBe(201);
    expect(response.body.event.descriptionHtml).toBe(
      `<h2>Plan</h2><p>Hi <strong>there</strong> <span>bad</span> <a href="https://example.com" ${REL}>ok</a></p>`.replace(
        "<span>bad</span>",
        "bad",
      ),
    );
    expect(response.body.event.descriptionJson).toEqual({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "ok" }] }],
    });
    const [row] = await db().select().from(events);
    expect(row!.descriptionHtml).toBe(response.body.event.descriptionHtml);
    expect(
      JSON.stringify([row!.descriptionHtml, row!.descriptionJson]),
    ).not.toMatch(/script|onclick|javascript:/i);
  });

  const payloads = [
    "<script>alert(1)</script>",
    "<img src=x onerror=alert(1)>",
    '<svg onload="alert(1)"></svg>',
    '<iframe src="https://evil.example"></iframe>',
    '<a href="javascript:alert(1)">x</a>',
    '<a href="data:text/html;base64,PHNjcmlwdD4=">x</a>',
    '<p style="position:fixed">x</p>',
    '<p onmouseover="alert(1)">x</p>',
  ];
  for (const payload of payloads) {
    it(`strips ${payload.slice(0, 30)}`, async () => {
      const { response } = await create({
        descriptionHtml: `<p>safe</p>${payload}`,
        descriptionJson: doc("safe"),
      });
      expect(response.status).toBe(201);
      const html = String(response.body.event.descriptionHtml);
      expect(html).toMatch(/^<p>safe<\/p>/);
      expect(html).not.toMatch(
        /<(script|img|svg|iframe)|\son\w+=|\sstyle=|javascript:|data:/i,
      );
    });
  }

  it("stores an empty description as none", async () => {
    for (const html of ["", "<p></p>", "<p> </p><script>x</script>"]) {
      const { response } = await create({
        descriptionHtml: html,
        descriptionJson: doc(""),
      });
      expect(response.body.event.descriptionHtml).toBeNull();
      expect(response.body.event.descriptionJson).toBeNull();
    }
  });

  it("refuses a description that is too long, on the field", async () => {
    const { response } = await create({
      descriptionHtml: `<p>${"a".repeat(10_001)}</p>`,
      descriptionJson: doc("a"),
    });
    expect(response.status).toBe(422);
    const body = response.body as unknown as Errors;
    expect(body.error.fields?.descriptionHtml?.[0]).toContain("too long");
  });

  it("accepts exactly the limit", async () => {
    const { response } = await create({
      descriptionHtml: `<p>${"a".repeat(10_000)}</p>`,
      descriptionJson: doc("a"),
    });
    expect(response.status).toBe(201);
  });

  it("refuses an enormous request body field before parsing it", async () => {
    const { response } = await create({
      descriptionHtml: "<p>" + "a".repeat(100_001) + "</p>",
      descriptionJson: doc("a"),
    });
    expect(response.status).toBe(422);
  });

  it("wants the HTML and the document together", async () => {
    const onlyHtml = await create({ descriptionHtml: "<p>x</p>" });
    expect(onlyHtml.response.status).toBe(422);
    const onlyJson = await create({ descriptionJson: doc("x") });
    expect(onlyJson.response.status).toBe(422);
  });

  it("refuses a description that isn't an object", async () => {
    const { response } = await create({
      descriptionHtml: "<p>x</p>",
      descriptionJson: "not an object",
    });
    expect(response.status).toBe(422);
  });
});

describe("descriptions on update", () => {
  it("sanitizes on every save, and leaves it alone when not sent", async () => {
    const { headers, response } = await create({
      descriptionHtml: "<p>one</p>",
      descriptionJson: doc("one"),
    });
    const id = response.body.event.id;

    const changed = await api.patch<Body>(`/api/v1/events/${id}`, {
      headers,
      json: {
        descriptionHtml: '<p>two</p><img src=x onerror="alert(1)">',
        descriptionJson: doc("two"),
      },
    });
    expect(changed.status).toBe(200);
    expect(changed.body.event.descriptionHtml).toBe("<p>two</p>");

    const renamed = await api.patch<Body>(`/api/v1/events/${id}`, {
      headers,
      json: { title: "New title" },
    });
    expect(renamed.body.event.descriptionHtml).toBe("<p>two</p>");
    expect(renamed.body.event.descriptionJson).toEqual(doc("two"));
  });

  it("clears the description with nulls", async () => {
    const { headers, response } = await create({
      descriptionHtml: "<p>one</p>",
      descriptionJson: doc("one"),
    });
    const cleared = await api.patch<Body>(
      `/api/v1/events/${response.body.event.id}`,
      { headers, json: { descriptionHtml: null, descriptionJson: null } },
    );
    expect(cleared.status).toBe(200);
    expect(cleared.body.event.descriptionHtml).toBeNull();
    const [row] = await db()
      .select()
      .from(events)
      .where(eq(events.id, response.body.event.id));
    expect(row!.descriptionJson).toBeNull();
  });

  it("refuses a too-long description and keeps the old one", async () => {
    const { headers, response } = await create({
      descriptionHtml: "<p>keep</p>",
      descriptionJson: doc("keep"),
    });
    const id = response.body.event.id;
    const refused = await api.patch<Errors>(`/api/v1/events/${id}`, {
      headers,
      json: {
        descriptionHtml: `<p>${"a".repeat(10_001)}</p>`,
        descriptionJson: doc("a"),
      },
    });
    expect(refused.status).toBe(422);
    const read = await api.get<Body>(`/api/v1/events/${id}`, { headers });
    expect(read.body.event.descriptionHtml).toBe("<p>keep</p>");
  });

  it("refuses HTML without the document", async () => {
    const { headers, response } = await create();
    const refused = await api.patch<Errors>(
      `/api/v1/events/${response.body.event.id}`,
      { headers, json: { descriptionHtml: "<p>x</p>" } },
    );
    expect(refused.status).toBe(422);
  });
});
