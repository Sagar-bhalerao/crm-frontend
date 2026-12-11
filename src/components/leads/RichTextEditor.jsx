"use client";

import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Bold, Heading3, Italic, List, ListOrdered, Pilcrow, Redo2, Undo2 } from "lucide-react";
import { cx } from "@/lib/utils";

/**
 * Small rich-text box: paragraphs, bold, italic, a heading and lists. Only
 * what survives in an email; the server strips anything else before sending.
 * Set `key` on it to start again from a new `value`.
 */
export default function RichTextEditor({ value, onChange, label, minHeight = 110 }) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [3] },
        code: false,
        codeBlock: false,
        horizontalRule: false,
      }),
    ],
    content: value,
    immediatelyRender: false, // Next renders on the server first
    shouldRerenderOnTransaction: true, // keeps the toolbar's pressed states current
    editorProps: {
      attributes: {
        class: "rich-text px-3 py-2.5 text-sm text-body outline-none",
        style: `min-height:${minHeight}px`,
        "aria-label": label,
        "aria-multiline": "true",
        role: "textbox",
      },
    },
    onUpdate: ({ editor: e }) => onChange(e.getHTML()),
  });

  const tools = editor
    ? [
        { label: "Paragraph", icon: Pilcrow, active: editor.isActive("paragraph"), run: (c) => c.setParagraph() },
        { label: "Heading", icon: Heading3, active: editor.isActive("heading"), run: (c) => c.toggleHeading({ level: 3 }) },
        { label: "Bold", icon: Bold, active: editor.isActive("bold"), run: (c) => c.toggleBold() },
        { label: "Italic", icon: Italic, active: editor.isActive("italic"), run: (c) => c.toggleItalic() },
        { label: "Bulleted list", icon: List, active: editor.isActive("bulletList"), run: (c) => c.toggleBulletList() },
        { label: "Numbered list", icon: ListOrdered, active: editor.isActive("orderedList"), run: (c) => c.toggleOrderedList() },
      ]
    : [];

  return (
    <div className="rounded-md border border-line-strong bg-surface focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/20">
      <div className="flex flex-wrap items-center gap-0.5 border-b border-line px-1.5 py-1" role="toolbar" aria-label={`${label} formatting`}>
        {tools.map((t) => (
          <ToolButton key={t.label} label={t.label} icon={t.icon} active={t.active} onClick={() => t.run(editor.chain().focus()).run()} />
        ))}
        <span className="mx-1 h-5 w-px bg-line" aria-hidden />
        <ToolButton label="Undo" icon={Undo2} disabled={!editor?.can().undo()} onClick={() => editor.chain().focus().undo().run()} />
        <ToolButton label="Redo" icon={Redo2} disabled={!editor?.can().redo()} onClick={() => editor.chain().focus().redo().run()} />
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}

function ToolButton({ label, icon: Icon, active, disabled, onClick }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active ?? undefined}
      disabled={disabled}
      // Keep the cursor in the text while clicking the toolbar
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cx(
        "grid h-7 w-7 place-items-center rounded text-muted transition-colors",
        "hover:bg-subtle hover:text-ink disabled:opacity-40 disabled:hover:bg-transparent",
        active && "bg-accent-soft text-accent hover:bg-accent-soft hover:text-accent"
      )}
    >
      <Icon size={15} />
    </button>
  );
}
