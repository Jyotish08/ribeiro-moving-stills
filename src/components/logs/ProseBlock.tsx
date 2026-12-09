import type { ReactNode } from "react";

function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\(https?:\/\/[^)]+\))/g).filter(Boolean).map((part, index) => {
    const link = part.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/);
    if (link) return <a key={index} href={link[2]} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">{link[1]}</a>;
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={index}>{part.slice(2, -2)}</strong>;
    return part;
  });
}

export function ProseBlock({ content }: { content: string }) {
  return (
    <section className="mx-auto max-w-[520px] space-y-5 px-6 text-[15.5px] leading-[1.8] text-[#333333]">
      {content.split(/\n{2,}/).filter(Boolean).map((part, index) => {
        const value = part.trim();
        if (value.startsWith("### ")) return <h3 key={index} className="pt-3 text-base font-semibold text-[#111111]">{inline(value.slice(4))}</h3>;
        if (value.startsWith("## ")) return <h2 key={index} className="pt-3 text-lg font-semibold text-[#111111]">{inline(value.slice(3))}</h2>;
        return <p key={index}>{inline(value)}</p>;
      })}
    </section>
  );
}
