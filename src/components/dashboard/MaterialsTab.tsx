import { useMemo, useState } from "react";
import {
  ChevronRight, Copy, Download, FileText, Folder, Home, Link, Loader2, Lock, Type, Video,
} from "lucide-react";
import { toast } from "sonner";
import ProductSwitcher from "@/components/creator/ProductSwitcher";
import BookmarkStars from "@/components/materials/BookmarkStars";
import SectionHeader from "@/components/layout/SectionHeader";
import MaterialsSearchBar from "@/components/materials/MaterialsSearchBar";
import MaterialsSectionsNav, { type MaterialsSection } from "@/components/materials/MaterialsSectionsNav";
import TextMaterialDialog from "@/components/materials/TextMaterialDialog";
import { downloadMaterialFiles, isDownloadableMaterial, materialActionClass, materialCardTitle, startMaterialDownloads } from "@/components/materials/materialCard";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useLanguage } from "@/contexts/LanguageContext";
import { useSimpleAuth } from "@/contexts/SimpleAuthContext";
import { PENDING_BOOKMARK_PREFIX, indexBookmarks, useMaterialBookmarks, useToggleBookmark, type BookmarkViewer } from "@/hooks/useMaterialBookmarks";
import { useSimpleMaterials, useSimplePurchases, type SimpleMaterial } from "@/hooks/useSimplePurchases";
import { rememberLastOpenedMaterial, touchRecentProduct } from "@/lib/buyerActivity";
import { buildS3RedirectUrl, buildStorageRedirectUrl, isOfficeDocument, isS3Path, parseStoragePath } from "@/lib/fileRedirect";
import { orderMaterials } from "@/lib/materialOrder";
import { openLink } from "@/lib/safeLink";
import { buildProxyUrl, requestMaterialToken } from "@/lib/materialToken";

const materialIcons = { folder: Folder, link: Link, text: Type, video: Video };

function videoEmbedUrl(url: string) {
  const youtube = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/);
  if (youtube) return `https://www.youtube.com/embed/${youtube[1]}?autoplay=1`;
  const vimeo = url.match(/vimeo\.com\/(\d+)/);
  return vimeo ? `https://player.vimeo.com/video/${vimeo[1]}?autoplay=1` : null;
}

function MaterialsTab() {
  const { data: materials = [], isLoading } = useSimpleMaterials();
  const { data: purchases = [], isLoading: purchasesLoading } = useSimplePurchases();
  const { t, language } = useLanguage();
  const { user } = useSimpleAuth();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [section, setSection] = useState<MaterialsSection>("library");
  const [query, setQuery] = useState("");
  const [folderId, setFolderId] = useState<string | null>(null);
  const [openedText, setOpenedText] = useState<SimpleMaterial | null>(null);
  const [openedVideo, setOpenedVideo] = useState<{ title: string; url: string; embed: boolean } | null>(null);

  const viewer = useMemo<BookmarkViewer | null>(() => user?.id
    ? { userType: "student", userRef: user.id }
    : null, [user?.id]);
  const { data: bookmarkRows } = useMaterialBookmarks(viewer);
  const bookmarks = useMemo(() => indexBookmarks(bookmarkRows ?? [], viewer), [bookmarkRows, viewer]);
  const toggleBookmark = useToggleBookmark(viewer);

  const products = [...new Map(purchases.flatMap(({ product }) => product ? [[product.id, product] as const] : [])).values()];
  const product = products.find(({ id }) => id === selectedId) ?? products[0];
  const productMaterials = materials.filter((material) => material.product_id === product?.id);
  const ordered = orderMaterials(productMaterials, productMaterials[0]?.sortMode ?? "manual");
  const path: SimpleMaterial[] = [];
  for (let id = folderId; id;) {
    const folder = ordered.find((material) => material.id === id && material.type === "folder");
    if (!folder || path.some((ancestor) => ancestor.id === id)) break;
    path.unshift(folder);
    id = folder.parent_id;
  }

  const search = query.trim().toLocaleLowerCase();
  const visible = ordered.filter((material) => {
    if (section === "bookmarks" && !bookmarks.get(material.id)?.mine) return false;
    if (search) return materialCardTitle(material).toLocaleLowerCase().includes(search);
    return section === "bookmarks" || (material.parent_id ?? null) === (path[path.length - 1]?.id ?? null);
  });

  function switchProduct(id: string) {
    setSelectedId(id);
    setSection("library");
    setFolderId(null);
    setQuery("");
  }

  function openFolder(id: string | null) {
    setSection("library");
    setFolderId(id);
    setQuery("");
  }

  function trackOpen(material: SimpleMaterial) {
    if (!user?.id) return;
    const files = ordered.filter((item) => item.type !== "folder");
    const index = files.findIndex((item) => item.id === material.id);
    rememberLastOpenedMaterial(user.id, {
      materialId: material.id,
      materialTitle: materialCardTitle(material),
      productId: material.product_id,
      productTitle: product?.title ?? "",
      openedAt: new Date().toISOString(),
      progressPercent: index >= 0 ? Math.round((index + 1) * 100 / files.length) : 0,
    });
    touchRecentProduct(user.id, material.product_id);
  }

  function fileUrl(path: string, downloadName?: string) {
    if (isS3Path(path)) return buildS3RedirectUrl(path, "student", user?.id, downloadName);
    const storagePath = parseStoragePath(path);
    return storagePath ? buildStorageRedirectUrl(storagePath, downloadName) : /^https?:\/\//i.test(path) ? path : null;
  }

  function downloadUrl(material: SimpleMaterial) {
    if (!material.file_url || material.allow_download === false || material.trial_locked ||
      (material.available_at && Date.parse(material.available_at) > Date.now())) return null;
    return fileUrl(material.file_url, materialCardTitle(material));
  }

  async function openMaterial(material: SimpleMaterial) {
    if (material.type === "folder") {
      openFolder(material.id);
      return;
    }
    trackOpen(material);
    if (material.type === "text") {
      setOpenedText(material);
      return;
    }
    const url = material.file_url;
    if (!url) return;
    if (material.type === "link") {
      openLink(url);
    } else if (material.type === "video") {
      const embed = videoEmbedUrl(url);
      if (embed || /\.(mp4|webm|ogg|mov)([?#]|$)/i.test(url) || isS3Path(url)) {
        const playable = embed ?? (isS3Path(url) ? fileUrl(url) : url);
        if (playable) setOpenedVideo({ title: material.title, url: playable, embed: !!embed });
      } else {
        openLink(url);
      }
    } else if (material.type === "file" && isS3Path(url) && isOfficeDocument(material.title)) {
      const loading = toast.loading(t("materialsPreparingFile"));
      try {
        const token = await requestMaterialToken(url, "student");
        const proxyUrl = buildProxyUrl(token);
        window.open(`https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(proxyUrl)}`, "_blank", "noopener,noreferrer");
      } catch {
        toast.error(t("materialsOpenFailed"));
      } finally {
        toast.dismiss(loading);
      }
    } else {
      const redirect = fileUrl(url);
      if (redirect) window.open(redirect, "_blank", "noopener,noreferrer");
    }
  }

  if (isLoading || purchasesLoading) {
    return <Loader2 aria-label={t("loading")} className="mx-auto my-12 h-8 w-8 animate-spin text-primary" />;
  }

  return (
    <div className="space-y-3">
      <SectionHeader title={t("myMaterials")} />
      <div className="flex items-center gap-2">
        {product && (
          <ProductSwitcher
            products={products}
            selectedId={product.id}
            onChange={switchProduct}
            className="min-w-0 flex-1 sm:flex-initial"
            fullTitleOnDesktop
          />
        )}
        <MaterialsSectionsNav value={section} onChange={setSection} showAdd={false} fitContent />
      </div>

      <MaterialsSearchBar value={query} onChange={setQuery} resultCount={visible.length} />
      {section === "library" && (
        <nav className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground" aria-label={t("myMaterials")}>
          <button type="button" onClick={() => openFolder(null)} className="inline-flex items-center gap-1 rounded-md px-2 py-1 hover:bg-muted hover:text-foreground">
            <Home className="h-3.5 w-3.5" />
            {t("home")}
          </button>
          {!search && path.map((folder) => (
            <span key={folder.id} className="inline-flex min-w-0 items-center gap-1">
              <ChevronRight className="h-3.5 w-3.5 shrink-0" />
              <button type="button" onClick={() => openFolder(folder.id)} className="truncate rounded-md px-2 py-1 hover:bg-muted hover:text-foreground" title={folder.title}>
                {folder.title}
              </button>
            </span>
          ))}
        </nav>
      )}

      {visible.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">
          {search ? t("materialsNoResults") : section === "bookmarks" ? t("materialsNoBookmarks") : t("materialsEmpty")}
        </p>
      ) : (
        <div className="space-y-2">
          {visible.map((material) => {
            const Icon = materialIcons[material.type as keyof typeof materialIcons] ?? FileText;
            // On a trial: listed, dimmed, with a lock, and does not open.
            const trialLocked = Boolean(material.trial_locked);
            const timeLocked = !!material.available_at && Date.parse(material.available_at) > Date.now();
            const locked = trialLocked || timeLocked;
            const canOpen = !locked && material.allow_view !== false;
            const cover = material.cover_url ? fileUrl(material.cover_url) : null;
            const title = materialCardTitle(material);
            const isFolder = material.type === "folder";
            const canDownload = isDownloadableMaterial(material);
            const download = canDownload ? downloadUrl(material) : null;
            const copyValue = material.type === "text" ? material.content : material.file_url;
            const bookmark = bookmarks.get(material.id);

            return (
              <Card key={material.id} className={`flex items-center gap-1 px-2 sm:px-3 ${trialLocked ? "opacity-50" : "hover:bg-muted/70"}`}>
                <button
                  type="button"
                  disabled={!canOpen}
                  onClick={() => void openMaterial(material)}
                  className="flex min-w-0 flex-1 items-center gap-2 py-3 text-left"
                  title={title}
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded bg-primary/10 text-primary">
                    {cover ? <img src={cover} alt="" className="h-full w-full object-cover" /> : <Icon className="h-4 w-4" />}
                  </span>
                  <span className="truncate text-sm font-medium">{title}</span>
                </button>
                {locked && (
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Lock className="h-4 w-4" />
                    {timeLocked && !trialLocked && new Intl.DateTimeFormat(language, {
                      day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
                    }).format(new Date(material.available_at!))}
                  </span>
                )}
                {download ? (
                  <a href={download} download className={materialActionClass} aria-label={t("materialsDownload")} title={t("materialsDownload")}>
                    <Download className="h-4 w-4" />
                  </a>
                ) : isFolder || canDownload ? (
                  <button type="button" className={materialActionClass} disabled={!isFolder || !canOpen}
                    aria-label={t("materialsDownload")} title={t("materialsDownload")}
                    onClick={() => {
                      const urls = downloadMaterialFiles(ordered, material.id, downloadUrl, (folder) =>
                        folder.allow_view !== false && !folder.trial_locked && (!folder.available_at || Date.parse(folder.available_at) <= Date.now()));
                      if (!urls.length) { toast.info(t("materialsNothingToDownload")); return; }
                      void startMaterialDownloads(urls);
                    }}>
                    <Download className="h-4 w-4" />
                  </button>
                ) : (
                  <button
                    type="button" className={materialActionClass} disabled={!canOpen || !copyValue}
                    aria-label={t("copy")}
                    title={t("copy")}
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(copyValue ?? "");
                        toast.success(t("materialsCopied"));
                      } catch {
                        toast.error(t("materialsCopyFailed"));
                      }
                    }}
                  >
                    <Copy className="h-4 w-4" />
                  </button>
                )}
                {/* The star comes last, after «Скачать» / «Скопировать». */}
                {viewer && !trialLocked && (
                  <BookmarkStars
                    viewerType="student"
                    state={bookmark}
                    onToggleMine={() => {
                      // The previous click is still being saved.
                      if (bookmark?.mine?.id.startsWith(PENDING_BOOKMARK_PREFIX)) return;
                      toggleBookmark.mutate({ materialId: material.id, existingId: bookmark?.mine?.id ?? null });
                    }}
                  />
                )}
              </Card>
            );
          })}
        </div>
      )}

      <TextMaterialDialog material={openedText} onClose={() => setOpenedText(null)} />
      <Dialog open={!!openedVideo} onOpenChange={(open) => !open && setOpenedVideo(null)}>
        <DialogContent hideCloseButton className="w-[calc(100%-2rem)] max-w-4xl rounded-2xl" aria-describedby={undefined}>
          <DialogTitle className="break-words">{openedVideo?.title}</DialogTitle>
          {openedVideo && (openedVideo.embed ? (
            <iframe src={openedVideo.url} title={openedVideo.title} allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen className="aspect-video w-full rounded-lg" />
          ) : (
            <video src={openedVideo.url} controls autoPlay className="max-h-[70vh] w-full rounded-lg" />
          ))}
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default MaterialsTab;
