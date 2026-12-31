import { useContext, useState } from "react";
import { cn } from "@/lib/utils";
import { crestFor } from "@/lib/crests";
import { searchKey } from "@/lib/club-search";
import { DashboardStateContext } from "@/pages/app/use-dashboard-state";

const SIZES = {
  xs: "size-5 text-[8px]",
  sm: "size-8 text-xs",
  md: "size-11 text-xs",
  lg: "size-14 text-sm",
  xl: "size-20 text-lg",
} as const;

type CrestProps = {
  name: string;
  shortName?: string;
  colors?: [string, string];
  crestUrl?: string | null;
  size?: keyof typeof SIZES;
  className?: string;
  decorative?: boolean;
};

// Some views only receive a name. Never guess a club from a partial match.
export function Crest(props: CrestProps) {
  const state = useContext(DashboardStateContext);
  const key = searchKey(props.name);
  const club = state?.clubs?.find(c => c.name === props.name)
    ?? state?.clubs?.find(c => searchKey(c.name) === key);
  const urls = [...new Set([
    props.crestUrl,
    club?.crestUrl,
    state?.club?.name === props.name ? state.club.crestUrl : null,
    crestFor(props.name),
    !props.crestUrl && !club?.crestUrl ? state?.teamCatalog?.find(team => team.name === props.name)?.crestUrl : null,
  ].filter((url): url is string => !!url?.trim()))];
  return (
    <CrestArt
      key={JSON.stringify([props.name, ...urls])}
      {...props}
      sources={urls}
      shortName={club?.shortName || props.shortName}
      colors={club ? [club.colorPrimary, club.colorSecondary] : props.colors}
    />
  );
}

function CrestArt({
  name, shortName, colors, size = "md", className, decorative, sources,
}: CrestProps & { sources: string[] }) {
  const [index, setIndex] = useState(0);
  const src = sources[index];
  const [loaded, setLoaded] = useState(false);
  const initials = (shortName || name.split(/\s+/).map(word => word[0]).join("") || "FC")
    .slice(0, 3).toUpperCase();
  const [primary, secondary] = colors ?? ["#1e3a8a", "#0f172a"];

  return (
    <span
      role={decorative ? undefined : "img"}
      aria-hidden={decorative || undefined}
      aria-label={decorative ? undefined : `Escudo de ${name}`}
      title={src ? name : `${name} · Escudo provisional`}
      className={cn(
        "display relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full align-middle text-white",
        "ring-1 ring-black/10 dark:ring-white/25",
        SIZES[size],
        className,
      )}
      style={{ backgroundImage: `linear-gradient(140deg, ${primary}, ${secondary})` }}
    >
      <span className="absolute inset-[5%] flex items-center justify-center rounded-full bg-white">
        {!loaded && (
          <span
            className="flex size-[90%] items-center justify-center bg-slate-900 pb-[7%] font-bold leading-none"
            style={{ clipPath: "polygon(50% 0, 96% 15%, 90% 70%, 50% 100%, 10% 70%, 4% 15%)" }}
          >
            {initials}
          </span>
        )}
        {src && (
          <img
            key={src}
            src={src}
            alt=""
            loading="lazy"
            decoding="async"
            onLoad={() => setLoaded(true)}
            onError={() => setIndex(index + 1)}
            className={cn("absolute size-[88%] object-contain", !loaded && "opacity-0")}
          />
        )}
      </span>
    </span>
  );
}

/** For text rows where the adjacent club name already supplies the accessible label. */
export function ClubName({ name }: { name: string | null | undefined }) {
  if (!name?.trim()) return null;
  return (
    <>
      <Crest name={name} decorative size="xs" className="mr-1.5" />
      {name}
    </>
  );
}
