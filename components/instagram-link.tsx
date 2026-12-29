import { AtSign } from "lucide-react";

/** Shows the gym's Instagram handle. Renders nothing when no link is set. */
export function InstagramLink({ url, className = "" }: { url: string | null | undefined; className?: string }) {
  if (!url?.startsWith("https://")) return null;
  const handle = url.replace(/[?#].*$/, "").replace(/\/+$/, "").split("/").pop();
  return (
    <a href={url} target="_blank" rel="noreferrer" className={`inline-flex items-center gap-1 text-sm font-semibold ${className}`}>
      <AtSign className="size-4" aria-hidden />{handle}
      <span className="sr-only">Instagram</span>
    </a>
  );
}
