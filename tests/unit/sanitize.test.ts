// Ticket 17: the description sanitizer against hostile input (ADR-014).
import { describe, expect, it } from "vitest";
import {
  descriptionText,
  sanitizeDescriptionHtml,
  sanitizeDescriptionJson,
} from "@/server/events/sanitize";

const REL = 'rel="noopener noreferrer nofollow"';

describe("what is kept", () => {
  it("keeps the supported formatting", () => {
    const html =
      "<h2>Plan</h2><h3>Food</h3><p>Some <strong>bold</strong> and <em>italic</em><br />text.</p>" +
      "<ul><li>One</li><li>Two</li></ul><ol><li>First</li></ol>";
    expect(sanitizeDescriptionHtml(html)).toBe(html);
  });

  it("keeps http, https and mailto links and adds rel", () => {
    expect(
      sanitizeDescriptionHtml('<a href="https://example.com/a?b=1">x</a>'),
    ).toBe(`<a href="https://example.com/a?b=1" ${REL}>x</a>`);
    expect(
      sanitizeDescriptionHtml('<a href="http://example.com">x</a>'),
    ).toContain("http://example.com");
    expect(
      sanitizeDescriptionHtml('<a href="mailto:a@example.com">x</a>'),
    ).toContain("mailto:a@example.com");
  });

  it("replaces any rel and target the author supplied", () => {
    const out = sanitizeDescriptionHtml(
      '<a href="https://e.com" rel="opener" target="_blank">x</a>',
    );
    expect(out).toBe(`<a href="https://e.com" ${REL}>x</a>`);
  });

  it("is idempotent", () => {
    const once = sanitizeDescriptionHtml(
      '<p onclick="x()">Hi <a href="https://e.com">a</a><script>1</script></p>',
    );
    expect(sanitizeDescriptionHtml(once)).toBe(once);
  });
});

const BAD: [string, string][] = [
  ["script tag", "<p>hi</p><script>alert(1)</script>"],
  ["script in a paragraph", "<p>a<script>alert(1)</script>b</p>"],
  ["script with src", '<script src="https://evil.example/x.js"></script>'],
  ["uppercase script", "<SCRIPT>alert(1)</SCRIPT>"],
  ["broken script", "<scr<script>ipt>alert(1)</scr</script>ipt>"],
  ["style element", "<style>body{display:none}</style><p>x</p>"],
  ["inline style", '<p style="position:fixed;top:0">x</p>'],
  ["style on a link", '<a href="https://e.com" style="color:red">x</a>'],
  ["iframe", '<iframe src="https://evil.example"></iframe>'],
  ["iframe srcdoc", '<iframe srcdoc="<script>alert(1)</script>"></iframe>'],
  ["object and embed", '<object data="x.swf"></object><embed src="x.swf">'],
  ["img onerror", '<img src=x onerror="alert(1)">'],
  ["img in a paragraph", '<p><img src="https://e.com/x.png"></p>'],
  ["event handler on p", '<p onclick="alert(1)">x</p>'],
  [
    "event handler on link",
    '<a href="https://e.com" onmouseover="alert(1)">x</a>',
  ],
  ["onload on body", '<body onload="alert(1)">x</body>'],
  ["javascript: link", '<a href="javascript:alert(1)">x</a>'],
  ["JaVaScRiPt: link", '<a href="JaVaScRiPt:alert(1)">x</a>'],
  ["javascript with newline", '<a href="java\nscript:alert(1)">x</a>'],
  ["javascript with tab", '<a href="java\tscript:alert(1)">x</a>'],
  ["javascript with entities", '<a href="&#106;avascript:alert(1)">x</a>'],
  ["javascript with hex entities", '<a href="&#x6A;avascript:alert(1)">x</a>'],
  ["javascript with leading space", '<a href="  javascript:alert(1)">x</a>'],
  [
    "javascript with control chars",
    '<a href="\u0001javascript:alert(1)">x</a>',
  ],
  ["data: link", '<a href="data:text/html,<script>alert(1)</script>">x</a>'],
  ["vbscript: link", '<a href="vbscript:msgbox(1)">x</a>'],
  ["file: link", '<a href="file:///etc/passwd">x</a>'],
  ["relative link", '<a href="/admin">x</a>'],
  ["protocol-relative link", '<a href="//evil.example/x">x</a>'],
  ["empty link", '<a href="">x</a>'],
  ["svg with script", "<svg><script>alert(1)</script></svg>"],
  ["svg onload", '<svg onload="alert(1)"></svg>'],
  [
    "svg animate",
    '<svg><animate onbegin="alert(1)" attributeName="x" dur="1s"/></svg>',
  ],
  [
    "svg foreignObject",
    "<svg><foreignObject><p onclick=alert(1)>x</p></foreignObject></svg>",
  ],
  ["math", '<math><mi xlink:href="javascript:alert(1)">x</mi></math>'],
  [
    "form",
    '<form action="https://evil.example"><input name="password"></form>',
  ],
  [
    "button with formaction",
    '<button formaction="javascript:alert(1)">x</button>',
  ],
  [
    "meta refresh",
    '<meta http-equiv="refresh" content="0;url=https://evil.example">',
  ],
  ["base", '<base href="https://evil.example/">'],
  [
    "link stylesheet",
    '<link rel="stylesheet" href="https://evil.example/x.css">',
  ],
  ["template", "<template><script>alert(1)</script></template>"],
  [
    "noscript",
    '<noscript><p title="</noscript><img src=x onerror=alert(1)>"></noscript>',
  ],
  ["comment", "<!--<img src=x onerror=alert(1)>-->"],
  ["cdata", "<![CDATA[<script>alert(1)</script>]]>"],
  ["unclosed tag", '<a href="https://e.com" onclick="alert(1)'],
  ["attribute without quotes", "<p onclick=alert(1)>x</p>"],
  ["backtick attribute", "<p onclick=`alert(1)`>x</p>"],
  ["null byte", "<scr\u0000ipt>alert(1)</scr\u0000ipt>"],
  ["h1 with handler", '<h1 onclick="alert(1)">x</h1>'],
  ["div with handler", '<div onclick="alert(1)">x</div>'],
  ["class and id", '<p class="x" id="y" data-x="z" aria-label="q">x</p>'],
];

describe("hostile input", () => {
  for (const [name, payload] of BAD) {
    it(`neutralizes: ${name}`, () => {
      const out = sanitizeDescriptionHtml(payload);
      expect(out, out).not.toMatch(
        /<\s*\/?\s*(script|style|iframe|object|embed|svg|math|img|form|input|button|meta|base|link|template|noscript|body|div|h1)\b/i,
      );
      expect(out, out).not.toMatch(/\son\w+\s*=/i);
      expect(out, out).not.toMatch(/\sstyle\s*=/i);
      expect(out, out).not.toMatch(
        /\s(class|id|data-\w+|aria-\w+|target|srcdoc|formaction)\s*=/i,
      );
      expect(out.toLowerCase(), out).not.toContain("javascript:");
      expect(out.toLowerCase(), out).not.toContain("vbscript:");
      expect(out.toLowerCase(), out).not.toContain("data:text");
      expect(out, out).not.toContain("alert(1)</");
      // Every remaining link is allowed and carries rel.
      for (const a of out.matchAll(/<a\b[^>]*>/g)) {
        expect(a[0]).toMatch(/href="(https?:\/\/|mailto:)/);
        expect(a[0]).toContain(REL);
      }
      // Running it again changes nothing.
      expect(sanitizeDescriptionHtml(out)).toBe(out);
    });
  }

  it("drops script and style contents but keeps the words around them", () => {
    expect(sanitizeDescriptionHtml("<p>a<script>alert(1)</script>b</p>")).toBe(
      "<p>ab</p>",
    );
    expect(sanitizeDescriptionHtml("<style>x{}</style>hello")).toBe("hello");
  });

  it("keeps the words of a link that isn't allowed", () => {
    expect(
      sanitizeDescriptionHtml(
        '<p><a href="javascript:alert(1)">click me</a></p>',
      ),
    ).toBe("<p>click me</p>");
  });

  it("turns markup typed as text into harmless text", () => {
    const out = sanitizeDescriptionHtml(
      "<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>",
    );
    expect(out).toBe("<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>");
    expect(descriptionText(out)).toBe("<script>alert(1)</script>");
  });
});

describe("descriptionText", () => {
  it("counts the words, not the markup", () => {
    expect(
      descriptionText("<h2>Hi</h2><p>a <strong>b</strong> &amp; c</p>"),
    ).toBe("Hia b & c");
    expect(descriptionText("<p></p>")).toBe("");
  });
});

describe("sanitizeDescriptionJson", () => {
  const doc = {
    type: "doc",
    content: [
      {
        type: "heading",
        attrs: { level: 3, id: "x" },
        content: [{ type: "text", text: "Hi" }],
      },
      {
        type: "paragraph",
        attrs: { class: "evil" },
        content: [
          {
            type: "text",
            text: "a",
            marks: [{ type: "bold" }, { type: "underline" }],
          },
          {
            type: "text",
            text: "link",
            marks: [
              {
                type: "link",
                attrs: { href: "https://e.com", target: "_blank" },
              },
            ],
          },
          {
            type: "text",
            text: "bad",
            marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }],
          },
        ],
      },
      { type: "script", content: [{ type: "text", text: "alert(1)" }] },
      {
        type: "bulletList",
        content: [{ type: "listItem", content: [{ type: "paragraph" }] }],
      },
    ],
  };

  it("keeps supported nodes and marks, and strips the rest", () => {
    expect(sanitizeDescriptionJson(doc)).toEqual({
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 3 },
          content: [{ type: "text", text: "Hi" }],
        },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "a", marks: [{ type: "bold" }] },
            {
              type: "text",
              text: "link",
              marks: [{ type: "link", attrs: { href: "https://e.com" } }],
            },
            { type: "text", text: "bad" },
          ],
        },
        {
          type: "bulletList",
          content: [{ type: "listItem", content: [{ type: "paragraph" }] }],
        },
      ],
    });
  });

  it("refuses what isn't an editor document, and absurd nesting", () => {
    for (const bad of [
      null,
      "x",
      5,
      [],
      {},
      { type: "paragraph" },
      { type: "doc", content: "x" },
    ]) {
      const result = sanitizeDescriptionJson(bad);
      expect(
        result === null || (result as { type: string }).type === "doc",
      ).toBe(true);
    }
    expect(sanitizeDescriptionJson({ type: "paragraph" })).toBeNull();
    let deep: Record<string, unknown> = { type: "paragraph" };
    for (let i = 0; i < 50; i++) deep = { type: "listItem", content: [deep] };
    const out = JSON.stringify(
      sanitizeDescriptionJson({ type: "doc", content: [deep] }),
    );
    expect(out.length).toBeLessThan(1000);
  });
});
