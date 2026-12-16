import { useLanguage } from "@/contexts/LanguageContext";
import { shortPersonName } from "@/lib/nickname";
import { cn } from "@/lib/utils";

interface BuyerNameProps {
  name?: string | null;
  nickname?: string | null;
  /** Cards list: "Асель Ж."; opened card: full name. */
  short?: boolean;
  className?: string;
}

/** Buyer name with a gray @nickname next to it; no name → @nickname takes its place. */
const BuyerName = ({ name, nickname, short, className }: BuyerNameProps) => {
  const { t } = useLanguage();
  const shown = short ? shortPersonName(name || "") : (name || "").trim();

  if (!shown) {
    return <span className={cn("block truncate", className)}>{nickname ? `@${nickname}` : t("student")}</span>;
  }
  return (
    <span className={cn("flex min-w-0 items-baseline gap-1.5", className)}>
      {/* The name stays whole (up to 70%); the nickname gives way first and ends with "…". */}
      <span className="max-w-[70%] shrink-0 truncate">{shown}</span>
      {nickname && (
        <span className="min-w-0 truncate font-normal text-muted-foreground">@{nickname}</span>
      )}
    </span>
  );
};

export default BuyerName;
