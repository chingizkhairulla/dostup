import { cn } from "@/lib/utils";

/** The seller's wide picture, in the same 4:1 shape it was cropped to. */
const ProfileCover = ({ url, className }: { url: string; className?: string }) => (
  <img src={url} alt="" data-testid="profile-cover" className={cn("aspect-[4/1] w-full rounded-2xl bg-muted object-cover", className)} />
);

export default ProfileCover;
