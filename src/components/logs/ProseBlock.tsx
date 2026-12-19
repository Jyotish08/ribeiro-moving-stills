import { Fragment, type ReactNode } from "react";

interface ProseBlockProps {
  content: string;
}

function renderInline(text: string): ReactNode[] {
  // Parse [label](url), **bold**, *italic*, and `code`
  const tokenRegex = /(\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  const parts = text.split(tokenRegex);

  return parts.map((part, idx) => {
    if (!part) return null;

    const linkMatch = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (linkMatch) {
      const [, label, href] = linkMatch;
      const isExternal = /^https?:\/\//i.test(href);
      return (
        <a
          key={idx}
          href={href}
          target={isExternal ? "_blank" : undefined}
          rel={isExternal ? "noopener noreferrer" : undefined}
          className="text-[#111111] underline underline-offset-4 decoration-[#CCCCCC] hover:decoration-[#111111] transition-colors"
        >
          {label}
        </a>
      );
    }

    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#111111]">
          {part.slice(2, -2)}
        </strong>
      );
    }

    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return (
        <em key={idx} className="italic">
          {part.slice(1, -1)}
        </em>
      );
    }

    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-[#F5F5F5] px-1.5 py-0.5 text-[13.5px] font-mono text-[#111111]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }

    return <Fragment key={idx}>{part}</Fragment>;
  });
}

export function ProseBlock({ content }: ProseBlockProps) {
  const blocks = content
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  return (
    <div className="max-w-[520px] mx-auto px-6 space-y-5 text-[15.5px] leading-[1.65] tracking-[-0.01em] text-[#111111]">
      {blocks.map((block, index) => {
        if (block.startsWith("## ")) {
          return (
            <h2
              key={index}
              className="text-[17px] font-semibold tracking-[-0.015em] text-[#111111] pt-2"
              style={{ fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif" }}
            >
              {renderInline(block.slice(3))}
            </h2>
          );
        }

        if (block.startsWith("### ")) {
          return (
            <h3
              key={index}
              className="text-[15.5px] font-semibold tracking-[-0.01em] text-[#111111] pt-1"
              style={{ fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif" }}
            >
              {renderInline(block.slice(4))}
            </h3>
          );
        }

        return (
          <p key={index} className="text-[#111111]/90 whitespace-pre-line">
            {renderInline(block)}
          </p>
        );
      })}
    </div>
  );
}
