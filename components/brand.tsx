/** The gym's emblem next to its name, coloured like the logo: "FITNESS" red, the rest white or ink. */
export function Brand({ name, inverted = false }: { name: string; inverted?: boolean }) {
  const [first, ...rest] = name.split(" ");
  return (
    <span className="flex items-center gap-2.5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icons/emblem.png" alt="" width={40} height={40} className="size-10 shrink-0 rounded-xl" />
      <span className={`font-display text-xl font-bold uppercase leading-none ${inverted ? "text-white" : "text-ink"}`}>
        <span className="text-accent">{first}</span> {rest.join(" ")}
      </span>
    </span>
  );
}
