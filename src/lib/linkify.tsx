import type { ReactNode } from "react";
import { safeHref } from "@/lib/safeLink";

const LINK = /(https?:\/\/[^\s<>"]+)/gi;

/** Message text with its web addresses as links. Plain React text, so nothing in it runs as HTML. */
export function linkify(text: string): ReactNode[] {
  return text.split(LINK).map((part, i) => {
    if (i % 2 === 0) return part;
    // The dot or bracket that ends the sentence is not part of the address.
    const url = part.replace(/[.,!?;:)\]»]+$/, "");
    const href = safeHref(url);
    if (!href) return part;
    return (
      <span key={i}>
        <a href={href} target="_blank" rel="noopener noreferrer" className="break-all underline underline-offset-2">
          {url}
        </a>
        {part.slice(url.length)}
      </span>
    );
  });
}
