"use client";
import StarterKit from "@tiptap/starter-kit";
import { ListItem } from "@tiptap/extension-list";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import type { Editor } from "@tiptap/react";
import {
  Bold,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListOrdered,
  type LucideIcon,
} from "lucide-react";
import {
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { Button } from "@/components/ui/button";
import { FieldError, controlClass } from "@/components/ui/field";
import { cn } from "@/lib/utils";

export interface DescriptionValue {
  html: string;
  json: Record<string, unknown>;
}

// Tab must move on to the next control, not indent a list item, or a keyboard
// user would be stuck in the editor. Enter still splits an item; indenting is
// Ctrl/Cmd + ] and outdenting Ctrl/Cmd + [.
const KeyboardSafeListItem = ListItem.extend({
  addKeyboardShortcuts() {
    return {
      Enter: () => this.editor.commands.splitListItem(this.name),
      "Mod-]": () => this.editor.commands.sinkListItem(this.name),
      "Mod-[": () => this.editor.commands.liftListItem(this.name),
    };
  },
});

const LINK_REL = "noopener noreferrer nofollow";

/** An address we allow in a link; a bare "example.com" gets https://. */
export function normalizeLink(input: string): string | null {
  const text = input.trim();
  if (text === "") return null;
  if (/^(https?:\/\/|mailto:)\S+$/i.test(text)) return text;
  if (/^[^\s:/@]+\.[^\s:/@]+(\/\S*)?$/.test(text)) return `https://${text}`;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return `mailto:${text}`;
  return null;
}

interface ToolbarItem {
  label: string;
  icon: LucideIcon;
  active: (editor: Editor) => boolean;
  run: (editor: Editor) => void;
}

const ITEMS: ToolbarItem[] = [
  {
    label: "Bold",
    icon: Bold,
    active: (e) => e.isActive("bold"),
    run: (e) => e.chain().focus().toggleBold().run(),
  },
  {
    label: "Italic",
    icon: Italic,
    active: (e) => e.isActive("italic"),
    run: (e) => e.chain().focus().toggleItalic().run(),
  },
  {
    label: "Heading",
    icon: Heading2,
    active: (e) => e.isActive("heading", { level: 2 }),
    run: (e) => e.chain().focus().toggleHeading({ level: 2 }).run(),
  },
  {
    label: "Subheading",
    icon: Heading3,
    active: (e) => e.isActive("heading", { level: 3 }),
    run: (e) => e.chain().focus().toggleHeading({ level: 3 }).run(),
  },
  {
    label: "Bulleted list",
    icon: List,
    active: (e) => e.isActive("bulletList"),
    run: (e) => e.chain().focus().toggleBulletList().run(),
  },
  {
    label: "Numbered list",
    icon: ListOrdered,
    active: (e) => e.isActive("orderedList"),
    run: (e) => e.chain().focus().toggleOrderedList().run(),
  },
];

interface DescriptionEditorProps {
  label: string;
  hint?: string;
  error?: string;
  initialHtml: string;
  initialJson: Record<string, unknown> | null;
  onChange: (value: DescriptionValue) => void;
}

/**
 * The rich-text editor for an event description: bold, italic, two heading
 * levels, bulleted and numbered lists, and links. It can't make anything else,
 * and the server cleans what it receives anyway (ADR-014).
 */
export function DescriptionEditor({
  label,
  hint,
  error,
  initialHtml,
  initialJson,
  onChange,
}: DescriptionEditorProps) {
  const id = useId();
  const labelId = `${id}-label`;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        blockquote: false,
        code: false,
        codeBlock: false,
        horizontalRule: false,
        strike: false,
        underline: false,
        listItem: false,
        listKeymap: false,
        dropcursor: false,
        link: {
          openOnClick: false,
          autolink: false,
          linkOnPaste: true,
          protocols: ["http", "https", "mailto"],
          HTMLAttributes: { rel: LINK_REL, target: null },
        },
      }),
      KeyboardSafeListItem,
    ],
    content: initialJson ?? initialHtml,
    editorProps: {
      attributes: {
        role: "textbox",
        "aria-multiline": "true",
        "aria-labelledby": labelId,
        ...(describedBy ? { "aria-describedby": describedBy } : {}),
        ...(error ? { "aria-invalid": "true" } : {}),
        class:
          "min-h-40 w-full px-3 py-2 outline-none [&_h2]:text-xl [&_h2]:font-semibold [&_h3]:text-lg [&_h3]:font-semibold [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_a]:text-primary [&_a]:underline [&>*+*]:mt-3",
      },
    },
    onUpdate: ({ editor: e }) =>
      onChange({
        html: e.getHTML(),
        json: e.getJSON() as Record<string, unknown>,
      }),
  });

  return (
    <div className="flex flex-col gap-1.5">
      <span id={labelId} className="text-sm font-medium">
        {label}
      </span>
      {hint ? (
        <p id={hintId} className="text-muted-foreground text-sm">
          {hint}
        </p>
      ) : null}
      <div
        className={cn(
          controlClass,
          "focus-within:ring-ring flex flex-col p-0 focus-within:ring-2",
        )}
        aria-invalid={error ? true : undefined}
      >
        {editor ? <Toolbar editor={editor} /> : null}
        <EditorContent editor={editor} />
      </div>
      <FieldError id={errorId} message={error} />
    </div>
  );
}

function Toolbar({ editor }: { editor: Editor }) {
  const [active, setActive] = useState(0);
  const [linkOpen, setLinkOpen] = useState(false);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  // Re-render when the selection or formatting changes, so pressed states
  // stay right.
  const pressed = useEditorState({
    editor,
    selector: ({ editor: e }) => [
      ...ITEMS.map((item) => item.active(e)),
      e.isActive("link"),
    ],
    equalityFn: (a, b) =>
      a !== null && b !== null && a.every((value, i) => value === b[i]),
  });

  const count = ITEMS.length + 1;
  function onKeyDown(event: ReactKeyboardEvent) {
    const move = (to: number) => {
      event.preventDefault();
      const next = (to + count) % count;
      setActive(next);
      buttons.current[next]?.focus();
    };
    if (event.key === "ArrowRight") move(active + 1);
    else if (event.key === "ArrowLeft") move(active - 1);
    else if (event.key === "Home") move(0);
    else if (event.key === "End") move(count - 1);
  }

  const buttonClass = "min-h-11 min-w-11 px-0";
  return (
    <div className="border-input border-b">
      <div
        role="toolbar"
        aria-label="Formatting"
        aria-orientation="horizontal"
        onKeyDown={onKeyDown}
        className="flex flex-wrap gap-1 p-1"
      >
        {ITEMS.map((item, index) => (
          <Button
            key={item.label}
            ref={(node) => {
              buttons.current[index] = node;
            }}
            type="button"
            variant={pressed?.[index] ? "primary" : "ghost"}
            className={buttonClass}
            aria-label={item.label}
            aria-pressed={pressed?.[index] ?? false}
            title={item.label}
            tabIndex={active === index ? 0 : -1}
            onFocus={() => setActive(index)}
            onClick={() => item.run(editor)}
          >
            <item.icon aria-hidden className="size-5" />
          </Button>
        ))}
        <Button
          ref={(node) => {
            buttons.current[ITEMS.length] = node;
          }}
          type="button"
          variant={pressed?.[ITEMS.length] ? "primary" : "ghost"}
          className={buttonClass}
          aria-label="Link"
          aria-pressed={pressed?.[ITEMS.length] ?? false}
          aria-expanded={linkOpen}
          title="Link"
          tabIndex={active === ITEMS.length ? 0 : -1}
          onFocus={() => setActive(ITEMS.length)}
          onClick={() => setLinkOpen((open) => !open)}
        >
          <Link2 aria-hidden className="size-5" />
        </Button>
      </div>
      {linkOpen ? (
        <LinkPanel
          editor={editor}
          onDone={() => {
            setLinkOpen(false);
            buttons.current[ITEMS.length]?.focus();
          }}
        />
      ) : null}
    </div>
  );
}

function LinkPanel({ editor, onDone }: { editor: Editor; onDone: () => void }) {
  const inputId = useId();
  const [text, setText] = useState(
    () => (editor.getAttributes("link").href as string | undefined) ?? "",
  );
  const [problem, setProblem] = useState<string>();
  const wasLink = editor.isActive("link");

  function apply() {
    const href = normalizeLink(text);
    if (!href) {
      setProblem("Enter a web address like example.com, or an email address.");
      return;
    }
    const chain = editor.chain().focus();
    if (editor.state.selection.empty && !wasLink) {
      chain
        .insertContent({
          type: "text",
          text: href.replace(/^mailto:/i, ""),
          marks: [{ type: "link", attrs: { href } }],
        })
        .run();
    } else {
      chain.extendMarkRange("link").setLink({ href }).run();
    }
    onDone();
  }

  function remove() {
    editor.chain().focus().extendMarkRange("link").unsetLink().run();
    onDone();
  }

  return (
    <div
      role="group"
      aria-label="Link"
      className="border-input flex flex-col gap-2 border-t p-2"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          onDone();
        }
        if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
          event.preventDefault();
          apply();
        }
      }}
    >
      <label htmlFor={inputId} className="text-sm font-medium">
        Link address
      </label>
      <input
        id={inputId}
        autoFocus
        type="text"
        inputMode="url"
        autoComplete="off"
        className={controlClass}
        value={text}
        aria-invalid={problem ? true : undefined}
        aria-describedby={problem ? `${inputId}-error` : undefined}
        onChange={(event) => {
          setText(event.target.value);
          setProblem(undefined);
        }}
      />
      <FieldError id={`${inputId}-error`} message={problem} />
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={apply}>
          Apply
        </Button>
        {wasLink ? (
          <Button type="button" variant="outline" onClick={remove}>
            Remove link
          </Button>
        ) : null}
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
