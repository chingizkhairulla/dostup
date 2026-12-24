import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import CoverCropEditor from "@/components/creator/CoverCropEditor";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useLanguage } from "@/contexts/LanguageContext";
import { PROFILE_COVER_FRAME, useCoverCrop } from "@/hooks/useCoverCrop";
import { invalidateAvatarQueries, saveProfileCover } from "@/lib/avatarUpload";
import { marketplaceText } from "@/lib/marketplaceText";
import { invokeApi } from "@/lib/sessionApi";
import { cn } from "@/lib/utils";

const MIME = ["image/jpeg", "image/png", "image/webp"];
const MAX_BYTES = 20 * 1024 * 1024;

/** The seller's cover: shown on the storefront and above the purchase card. */
const CoverSettings = () => {
  const { t, language } = useLanguage();
  const text = marketplaceText(language);
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const crop = useCoverCrop(PROFILE_COVER_FRAME);
  const [saving, setSaving] = useState(false);
  const profileId = localStorage.getItem("profile_id");
  const queryKey = ["profile-cover", profileId];

  const { data: coverUrl = null } = useQuery({
    queryKey,
    queryFn: async () => {
      const profile = await invokeApi<{ coverUrl?: string | null }>("manage-profile", {
        action: "get_handle", token: localStorage.getItem("creator_token") || "", profileId,
      });
      return profile.coverUrl ?? null;
    },
  });

  const onFile = (file: File | undefined) => {
    if (!file) return;
    if (!MIME.includes(file.type)) toast.error(t("avatarInvalidType"));
    else if (file.size > MAX_BYTES) toast.error(text.coverError);
    else crop.loadFile(file);
  };

  const save = async (remove = false) => {
    if (saving) return;
    setSaving(true);
    try {
      const file = remove ? null : (await crop.cropResult()).file;
      queryClient.setQueryData(queryKey, await saveProfileCover(file, profileId));
      invalidateAvatarQueries(queryClient);
      toast.success(remove ? text.coverRemoved : text.coverSaved);
      crop.resetCrop();
    } catch (error) {
      console.error("Failed to save cover:", error);
      toast.error(text.coverError);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">{text.cover}</p>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={saving}
        aria-label={text.cover}
        className={cn(
          "flex aspect-[4/1] w-full max-w-md items-center justify-center overflow-hidden rounded-2xl bg-muted text-muted-foreground transition-colors focus-ring hover:text-primary",
          !coverUrl && "border-2 border-dashed border-primary/40 hover:border-primary",
        )}
      >
        {coverUrl ? <img src={coverUrl} alt="" className="h-full w-full object-cover" /> : <ImagePlus className="h-6 w-6" aria-hidden />}
      </button>
      {coverUrl && (
        <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => void save(true)}
          className="rounded-xl text-destructive hover:bg-destructive/10 hover:text-destructive">
          {saving ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Trash2 className="mr-1.5 h-3.5 w-3.5" />}
          {t("delete")}
        </Button>
      )}
      <input ref={inputRef} type="file" accept={MIME.join(",")} className="hidden" data-testid="cover-input"
        onChange={(event) => { onFile(event.target.files?.[0]); event.target.value = ""; }} />

      <Dialog open={Boolean(crop.source)} onOpenChange={(open) => { if (!open && !saving) crop.resetCrop(); }}>
        {/* Above the settings window, which sits higher than ordinary dialogs. */}
        <DialogContent hideCloseButton overlayClassName="z-[95]" className="z-[96] w-[calc(100%-2rem)] max-w-md rounded-2xl">
          <DialogTitle className="text-center text-lg">{text.cover}</DialogTitle>
          <DialogDescription className="sr-only">{text.cover}</DialogDescription>
          {crop.source && (
            <CoverCropEditor frame={PROFILE_COVER_FRAME} source={crop.source} mediaType="image" previewStyle={crop.previewStyle}
              zoom={crop.zoom} onZoom={crop.setZoom} onPointerDown={crop.onPointerDown} onPointerMove={crop.onPointerMove}
              onPointerUp={crop.onPointerUp} saving={saving} onSave={() => void save()} language={language} />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default CoverSettings;
