import { tri } from "@/lib/tri";
import { useState, useMemo, useCallback, useEffect } from "react";
import MaterialAddForm from "@/components/materials/MaterialAddForm";
import MaterialScheduleControl from "@/components/materials/MaterialScheduleControl";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useProductMaterials, useUpdateMaterial, useDeleteMaterial } from "@/hooks/useMaterials";
import { useLanguage } from "@/contexts/LanguageContext";
import { Plus, FileText, Folder, Trash2, Edit, Loader2, GripVertical, ChevronLeft, FolderOpen, Download, X, Link as LinkIcon, Type, Eye } from "lucide-react";
import { ExternalLink } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { requestMaterialToken, buildProxyUrl } from "@/lib/materialToken";
import { isS3Path, isOfficeDocument, buildS3RedirectUrl, buildStorageRedirectUrl, parseStoragePath } from "@/lib/fileRedirect";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { TooltipProvider } from "@/components/ui/tooltip";
import { localMaterialDateTime, scheduledMaterialDate } from "@/lib/materialDraft";
import { safeHref } from "@/lib/safeLink";
  import MaterialsSearchBar from "@/components/materials/MaterialsSearchBar";
  import {
    ContextMenu,
    ContextMenuTrigger,
    ContextMenuContent,
    ContextMenuItem,
  } from "@/components/ui/context-menu";

 
 interface ProductMaterialsManagerProps {
   productId: string;
   productTitle: string;
   isOpen: boolean;
   onClose: () => void;
   mode?: "add" | "edit";
   initialFolderId?: string | null;
 }
 
 type ItemType = "file" | "folder" | "link" | "text";
 
  interface Material {
    id: string;
    product_id: string;
    title: string;
    type: "file" | "video" | "text" | "folder" | "link";
    content: string | null;
    file_url: string | null;
    cover_url?: string | null;
    order_index: number;
    created_at: string;
     parent_id?: string | null;
    allow_view?: boolean;
    allow_download?: boolean;
    available_at?: string | null;
    teacher_allow_download?: boolean;
    show_on_trial?: boolean;
  }
 
interface FormData {
   title: string;
   itemType: ItemType;
   allow_download: boolean;
   teacher_allow_download: boolean;
   scheduleAccess: boolean;
   availableAt: string;
   linkUrl: string;
   content: string;
   showOnTrial: boolean;
 }
 
 const ProductMaterialsManager = ({ productId, productTitle, isOpen, onClose, mode = "edit", initialFolderId = null }: ProductMaterialsManagerProps) => {
   const { t, language } = useLanguage();
   const { data: allMaterials = [], isLoading } = useProductMaterials(productId, { creatorOnly: true });
   const updateMaterial = useUpdateMaterial();
   const deleteMaterial = useDeleteMaterial();
   
   const [isAdding, setIsAdding] = useState(false);
   const [editingId, setEditingId] = useState<string | null>(null);
   const [deletingMaterial, setDeletingMaterial] = useState<{ id: string; title: string; file_url?: string | null } | null>(null);
    const [isUploading, setIsUploading] = useState(false);
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [renamingFolder, setRenamingFolder] = useState(false);
  const [folderRenameValue, setFolderRenameValue] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [addTargetFolderId, setAddTargetFolderId] = useState<string | null>(null);

    const [formData, setFormData] = useState<FormData>({
      title: "",
      itemType: "file",
      allow_download: true,
      teacher_allow_download: false,
      scheduleAccess: false,
      availableAt: "",
      linkUrl: "",
      content: "",
      showOnTrial: false,
    });

  // Auto-open add form when in "add" mode
  useEffect(() => {
    if (!isOpen) return;
    if (mode === "add") {
      setIsAdding(true);
      setEditingId(null);
    } else {
      setIsAdding(false);
    }
  }, [isOpen, mode]);

  // Apply initial folder when dialog opens
  useEffect(() => {
    if (isOpen) {
      setCurrentFolderId(initialFolderId ?? null);
    }
  }, [isOpen, initialFolderId]);

  // Sync the add-form target folder with the current folder whenever the form opens
  useEffect(() => {
    if (isAdding) {
      setAddTargetFolderId(currentFolderId);
    }
  }, [isAdding, currentFolderId]);
 
   // Filter materials for current folder level
   const materials = useMemo(() => {
     const q = searchQuery.trim().toLowerCase();
     if (q) {
       return (allMaterials as Material[]).filter(m => m.title.toLowerCase().includes(q));
     }
     return (allMaterials as Material[]).filter(m => 
       currentFolderId ? m.parent_id === currentFolderId : !m.parent_id
     );
   }, [allMaterials, currentFolderId, searchQuery]);
 
   // Get current folder info
   const currentFolder = useMemo(() => {
     if (!currentFolderId) return null;
     return (allMaterials as Material[]).find(m => m.id === currentFolderId);
   }, [allMaterials, currentFolderId]);
 
   // Get breadcrumb path
   const getBreadcrumbPath = (): Material[] => {
     const path: Material[] = [];
     let folderId = currentFolderId;
     while (folderId) {
       const folder = (allMaterials as Material[]).find(m => m.id === folderId);
       if (folder) {
         path.unshift(folder);
         folderId = folder.parent_id || null;
       } else {
         break;
       }
     }
     return path;
   };
 
    const resetForm = () => {
      setFormData({ title: "", itemType: "file", allow_download: true, teacher_allow_download: false, scheduleAccess: false, availableAt: "", linkUrl: "", content: "", showOnTrial: false });
    };
 
     const handleEdit = (material: Material) => {
       setEditingId(material.id);
        setFormData({
          title: material.title,
          itemType: (material.type === "folder" || material.type === "link" || material.type === "text") ? material.type as ItemType : "file",
          allow_download: material.allow_download !== false,
          teacher_allow_download: material.teacher_allow_download !== false,
          scheduleAccess: !!material.available_at,
          availableAt: material.available_at ? localMaterialDateTime(new Date(material.available_at)) : "",
          linkUrl: material.type === "link" ? (material.file_url || "") : "",
          content: material.type === "text" ? (material.content || "") : "",
          showOnTrial: material.show_on_trial === true,
        });
     };
 
    const handleUpdate = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!editingId || !formData.title) return;
       try {
          const updateData: Partial<Material> & { id: string; productId: string } = {
            id: editingId,
            productId: productId,
            title: formData.title,
            allow_view: true,
            allow_download: formData.allow_download,
            teacher_allow_download: false,
            show_on_trial: formData.showOnTrial,
            ...((formData.itemType === "file" || formData.itemType === "link") ? { available_at: scheduledMaterialDate(formData.scheduleAccess, formData.availableAt) } : {}),
          };

          if (formData.itemType === "link") {
            updateData.file_url = formData.linkUrl;
          }
          if (formData.itemType === "text") {
            updateData.content = formData.content;
          }

          await updateMaterial.mutateAsync(updateData);
  
       toast.success(tri(language, "Изменения сохранены!", "Өзгерістер сақталды!", "Changes saved!"));
        setEditingId(null);
        resetForm();
      } catch (err) {
        console.error(err);
        toast.error(tri(language, "Ошибка при обновлении", "Жаңарту кезінде қате", "Could not save changes"));
      }
    };
 
   const handleDelete = async () => {
     if (!deletingMaterial) return;
 
     try {
       await deleteMaterial.mutateAsync({
         id: deletingMaterial.id,
         productId: productId,
         file_url: deletingMaterial.file_url,
       });
       toast.success(tri(language, "Удалено!", "Жойылды!", "Deleted!"));
       setDeletingMaterial(null);
     } catch (err) {
       console.error(err);
       toast.error(tri(language, "Ошибка при удалении", "Жою кезінде қате", "Could not delete"));
     }
   };
 
    const getItemIcon = (type: string) => {
      if (type === "folder") return <Folder className="w-4 h-4 text-primary" />;
      if (type === "link") return <LinkIcon className="w-4 h-4 text-primary" />;
      if (type === "text") return <Type className="w-4 h-4 text-primary" />;
      return <FileText className="w-4 h-4 text-primary" />;
    };
 
   const handleOpenFolder = (folderId: string) => {
     setCurrentFolderId(folderId);
     setIsAdding(false);
     setEditingId(null);
   };
 
  const getFileUrl = useCallback((material: Material, action: 'view' | 'download'): string | null => {
    if (!material.file_url) return null;
    if (isS3Path(material.file_url)) {
      if (action === 'view' && isOfficeDocument(material.title)) return null;
      return buildS3RedirectUrl(material.file_url, 'creator', undefined, action === 'download' ? material.title : undefined);
    } else {
      const path = parseStoragePath(material.file_url);
      if (!path) return null;
      return buildStorageRedirectUrl(path, action === 'download' ? material.title : undefined);
    }
  }, []);

  const handleOfficeView = useCallback(async (material: Material) => {
    if (!material.file_url) return;
    const loadingToast = toast.loading(tri(language, "Подготовка файла...", "Файл дайындалуда...", "Preparing the file..."));
    try {
      const token = await requestMaterialToken(material.file_url, 'creator');
      const proxyUrl = buildProxyUrl(token);
      const viewerUrl = `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(proxyUrl)}`;
      window.open(viewerUrl, '_blank');
    } catch (err) {
      console.error('Error opening office doc:', err);
      const errMsg = err instanceof Error ? err.message : String(err);
      toast.error(`${tri(language, "Ошибка", "Қате", "Error")}: ${errMsg}`);
    } finally {
      toast.dismiss(loadingToast);
    }
  }, [language]);

   const renderEditForm = () => (
     <form onSubmit={handleUpdate} className="space-y-4">
       <div className="space-y-2">
         <Label>{tri(language, "Название", "Атауы", "Title")} <span className="text-primary">*</span></Label>
         <Input
           placeholder={formData.title || tri(language, "Введите название", "Атауын енгізіңіз", "Enter a title")}
           value={formData.title}
           onChange={(e) => setFormData(prev => ({ ...prev, title: e.target.value }))}
           required
         />
       </div>
 
      {formData.itemType === "file" && (
        <div className="space-y-3">
          <Label>{tri(language, "Доступ", "Қолжетімділік", "Access")}</Label>
          <div className="flex flex-col gap-2">
            <p className="text-xs font-medium text-muted-foreground">{tri(language, "Для покупателя", "Сатып алушы үшін", "For the buyer")}</p>
            <label className="flex items-center justify-between gap-3 text-sm">
              <span>{tri(language, "Возможность скачать", "Жүктеп алу мүмкіндігі", "Allow download")}</span>
              <Switch checked={formData.allow_download} onCheckedChange={checked => setFormData(prev => ({ ...prev, allow_download: checked }))} />
            </label>
           </div>
         </div>
       )}

      {formData.itemType === "link" && editingId && (
        <div className="space-y-2">
          <Label>{tri(language, "URL ссылки", "Сілтеме URL-і", "Link URL")} <span className="text-primary">*</span></Label>
          <Input
            placeholder="https://..."
            value={formData.linkUrl}
            onChange={(e) => setFormData(prev => ({ ...prev, linkUrl: e.target.value }))}
            required
          />
        </div>
      )}

      {formData.itemType === "text" && editingId && (
        <div className="space-y-2">
          <Label>{tri(language, "Текст *", "Мәтін *", "Text *")}</Label>
          <Textarea
            placeholder={tri(language, "Введите текст...", "Мәтін енгізіңіз...", "Enter text...")}
            value={formData.content}
            onChange={(e) => setFormData(prev => ({ ...prev, content: e.target.value }))}
            rows={4}
            required
          />
        </div>
      )}


      {/* On a trial the buyer opens only materials marked here; the rest are listed locked. */}
      <label className="flex items-center justify-between gap-3 text-sm">
        <span className="flex items-center gap-2">
          <Eye className="h-4 w-4 text-primary" />
          {t("materialShowOnTrial")}
        </span>
        <Switch checked={formData.showOnTrial} onCheckedChange={checked => setFormData(prev => ({ ...prev, showOnTrial: checked }))} />
      </label>

       {(formData.itemType === "file" || formData.itemType === "link") && (
         <MaterialScheduleControl enabled={formData.scheduleAccess} value={formData.availableAt}
           onChange={(scheduleAccess, availableAt) => setFormData(previous => ({ ...previous, scheduleAccess, availableAt }))} />
       )}

        <div className="flex gap-2 pt-2">
         <Button
           type="button"
           variant="outline"
           className="flex-1"
           onClick={() => { setEditingId(null); resetForm(); }}
         >
           {t("cancel")}
         </Button>
         <Button
           type="submit"
           variant="cta"
           className="flex-1"
           disabled={updateMaterial.isPending}
         >
           {updateMaterial.isPending ? (
             <span className="flex items-center gap-2">
               <Loader2 className="w-4 h-4 animate-spin" />
               {tri(language, "Сохранение...", "Сақталуда...", "Saving...")}
             </span>
           ) : (
             t("save")
           )}
         </Button>
       </div>
     </form>
   );
 
   const closeWindow = () => {
     if (isUploading) return;
     resetForm();
     setIsAdding(false);
     setEditingId(null);
     setCurrentFolderId(null);
     onClose();
   };

   const [settingsTarget, setSettingsTarget] = useState<HTMLSpanElement | null>(null);
   const addingMode = mode === "add" || isAdding;

   return (
    <TooltipProvider delayDuration={250}>
     <>
        <Dialog open={isOpen} onOpenChange={(open) => { if (!open) closeWindow(); }}>
        <DialogContent
          mobileFullScreen={!addingMode}
          hideCloseButton
          onInteractOutside={event => {
            // A click on a notification must not close the window.
            const onToast = (event.target as Element | null)?.closest?.("[data-sonner-toaster]");
            if (!addingMode || onToast) event.preventDefault();
          }}
          onEscapeKeyDown={event => { if (!addingMode) event.preventDefault(); }}
          className={addingMode
            ? "flex max-h-[90dvh] w-[calc(100%-2rem)] max-w-3xl min-w-0 flex-col overflow-hidden rounded-lg p-4 sm:w-[95vw] sm:p-6"
            : "max-w-3xl sm:w-[95vw]"}
        >
           <div className="group absolute right-3 top-3 z-10">
             <Button type="button" variant="ghost" size="icon" aria-label={tri(language, "Закрыть окно", "Терезені жабу", "Close window")} disabled={isUploading}
               onClick={closeWindow} className="h-8 w-8 min-h-0 hover:bg-primary/15 hover:text-primary"><X className="h-4 w-4" /></Button>
             {addingMode && !isUploading && <span className="pointer-events-none absolute right-full top-1/2 mr-2 hidden -translate-y-1/2 whitespace-nowrap rounded-md bg-popover px-2 py-1 text-xs shadow-md group-hover:block">{tri(language, "Изменения не сохранятся", "Өзгерістер сақталмайды", "Changes will not be saved")}</span>}
           </div>
           <DialogHeader>
              <DialogTitle className="flex items-center gap-2 pr-8">
                {addingMode
                  ? (tri(language, "Добавить материалы", "Материал қосу", "Add materials"))
                  : (tri(language, "Редактировать материалы", "Материалдарды өңдеу", "Edit materials"))}
                {addingMode && <span ref={setSettingsTarget} className="inline-flex" />}
              </DialogTitle>
           </DialogHeader>
 
           <div className={isAdding ? "flex min-h-0 min-w-0 flex-col" : "min-w-0 space-y-4 mt-4"}>
              {/* Breadcrumb navigation — hidden when adding to avoid duplicate "Home" label */}
              {!isAdding && (
                <>
                  {currentFolderId ? (
                    <div className="flex items-center gap-2 text-sm">
                      {!(mode === "add" && initialFolderId) && (
                        <>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => { setRenamingFolder(false); setCurrentFolderId(currentFolder?.parent_id || null); }}
                            className="h-auto p-1"
                          >
                            <ChevronLeft className="w-4 h-4 mr-1" />
                            {tri(language, "Назад", "Артқа", "Back")}
                          </Button>
                          <span className="text-muted-foreground">/</span>
                        </>
                      )}
                      {getBreadcrumbPath().map((folder, idx) => {
                        const isCurrent = idx === getBreadcrumbPath().length - 1;
                        return (
                          <div key={folder.id} className="flex items-center gap-2">
                            {isCurrent && renamingFolder && mode === "edit" ? (
                              <form
                                onSubmit={async (e) => {
                                  e.preventDefault();
                                  const newTitle = folderRenameValue.trim();
                                  if (!newTitle) return;
                                  try {
                                    await updateMaterial.mutateAsync({ id: folder.id, productId, title: newTitle });
                                    toast.success(tri(language, "Сохранено", "Сақталды", "Saved"));
                                    setRenamingFolder(false);
                                  } catch {
                                    toast.error(tri(language, "Ошибка", "Қате", "Something went wrong"));
                                  }
                                }}
                                className="flex items-center gap-1"
                              >
                                <FolderOpen className="w-4 h-4" />
                                <Input
                                  value={folderRenameValue}
                                  onChange={(e) => setFolderRenameValue(e.target.value)}
                                  autoFocus
                                  className="h-7 w-40 text-sm"
                                />
                                <Button type="submit" size="icon" variant="ghost" className="h-7 w-7" disabled={updateMaterial.isPending}>
                                  {updateMaterial.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <span className="text-xs">OK</span>}
                                </Button>
                                <Button type="button" size="icon" variant="ghost" className="h-7 w-7" onClick={() => setRenamingFolder(false)}>
                                  <X className="w-3.5 h-3.5" />
                                </Button>
                              </form>
                            ) : (
                              <>
                                <button
                                  onClick={() => setCurrentFolderId(folder.id)}
                                  className="hover:text-primary transition-colors flex items-center gap-1"
                                >
                                  <FolderOpen className="w-4 h-4" />
                                  {folder.title}
                                </button>
                                {isCurrent && mode === "edit" && (
                                  <Button
                                    type="button"
                                    size="icon"
                                    variant="ghost"
                                    className="h-6 w-6"
                                    title={tri(language, "Переименовать папку", "Қалтаның атын өзгерту", "Rename folder")}
                                    onClick={() => { setFolderRenameValue(folder.title); setRenamingFolder(true); }}
                                  >
                                    <Edit className="w-3.5 h-3.5" />
                                  </Button>
                                )}
                              </>
                            )}
                            {idx < getBreadcrumbPath().length - 1 && (
                              <span className="text-muted-foreground">/</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 text-sm">
                      <FolderOpen className="w-4 h-4 text-primary" />
                      <span className="font-medium">{tri(language, "Главная", "Басты бет", "Home")}</span>
                    </div>
                  )}
                </>
              )}

              {/* Add button */}
              {mode === "edit" && !isAdding && !editingId && (
                <Button onClick={() => setIsAdding(true)} variant="outline" className="w-full">
                  <Plus className="w-4 h-4 mr-2" />
                  {currentFolder
                    ? (tri(language, `Добавить в «${currentFolder.title}»`, `«${currentFolder.title}» қалтасына қосу`, `Add to “${currentFolder.title}”`))
                    : (tri(language, "Добавить на главную", "Басты бетке қосу", "Add to Home"))}
                </Button>
              )}
 
             {/* Add form */}
             {isAdding && (
               <MaterialAddForm productId={productId} parentId={addTargetFolderId} materials={allMaterials} settingsTarget={settingsTarget}
                 onBusyChange={setIsUploading} onComplete={() => { setIsAdding(false); if (mode === "add") onClose(); }} />
             )}
 
             {/* Materials list */}
              {addingMode ? null : (
                <MaterialsSearchBar value={searchQuery} onChange={setSearchQuery} resultCount={materials.length} />
              )}
              {addingMode ? null : isLoading ? (
               <div className="flex justify-center py-8">
                 <Loader2 className="w-6 h-6 animate-spin text-primary" />
               </div>
             ) : materials.length === 0 && !isAdding ? (
               <div className="text-center py-8 text-muted-foreground">
                  {searchQuery.trim() ? (
                    <p>{tri(language, "Ничего не найдено", "Ештеңе табылмады", "No results")}</p>
                  ) : currentFolderId ? (
                   <>
                     <FolderOpen className="w-10 h-10 mx-auto mb-2 opacity-50" />
                     <p>{tri(language, "Папка пуста", "Қалта бос", "The folder is empty")}</p>
                   </>
                 ) : (
                   <>
                     <FileText className="w-10 h-10 mx-auto mb-2 opacity-50" />
                     <p>{tri(language, "Материалов пока нет", "Әзірге материалдар жоқ", "No materials yet")}</p>
                   </>
                 )}
               </div>
             ) : (
               <div className="space-y-2">
                 {materials.map((material) => (
                    <Card 
                      key={material.id} 
                      className={`overflow-hidden transition-colors hover:bg-muted/70 ${material.type === "folder" ? "cursor-pointer" : ""}`}
                    >
                       <CardContent className="p-2 sm:p-3">
                         {editingId === material.id ? (
                           renderEditForm()
                         ) : (
                            <div 
                                className="flex flex-col gap-1.5 min-w-0 w-full"
                                onClick={() => material.type === "folder" && handleOpenFolder(material.id)}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <div className="text-muted-foreground cursor-grab flex-shrink-0 hidden sm:block">
                                    <GripVertical className="w-4 h-4" />
                                  </div>
                                  <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                                    {getItemIcon(material.type)}
                                  </div>
                                  <div className="flex-1 min-w-0 overflow-hidden">
                                    <p className="font-medium text-sm truncate" title={material.title}>{material.title}</p>
                                    <p className="text-xs text-muted-foreground truncate">
                                      {material.type === "folder" 
                                        ? `${tri(language, "Папка", "Қалта", "Folder")} • ${tri(language, "элементов", "элемент", "items")}: ${(allMaterials as Material[]).filter(m => m.parent_id === material.id).length}`
                                        : material.type === "link"
                                        ? tri(language, "Ссылка", "Сілтеме", "Link")
                                        : material.type === "text"
                                        ? tri(language, "Текст", "Мәтін", "Text")
                                        : `${tri(language, "Файл", "Файл", "File")} • ${tri(language, "покупатель", "сатып алушы", "buyer")}: ${material.allow_download !== false ? tri(language, "скач.", "жүктеу", "download") : "—"} • ${tri(language, "преподаватель", "оқытушы", "teacher")}: ${material.teacher_allow_download !== false ? tri(language, "скач.", "жүктеу", "download") : "—"}${material.available_at ? ` • 🕐 ${new Date(material.available_at).toLocaleDateString(tri(language, "ru-RU", "kk-KZ", "en-GB"), { day: '2-digit', month: '2-digit' })} ${new Date(material.available_at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}` : ''}`
                                      }
                                   </p>
                                 </div>
                                </div>
                               <div className="flex gap-0.5 justify-end w-full" onClick={(e) => e.stopPropagation()}>
                                {material.type === "link" && material.file_url && (
                                  <a
                                    href={safeHref(material.file_url)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center justify-center rounded-md text-sm font-medium hover:bg-accent hover:text-accent-foreground h-7 w-7 sm:h-8 sm:w-8"
                                    title={tri(language, "Открыть ссылку", "Сілтемені ашу", "Open link")}
                                  >
                                    <ExternalLink className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                                  </a>
                                )}
                                {material.type === "file" && material.file_url && (() => {
                                  const dlUrl = getFileUrl(material, 'download');
                                  const vUrl = getFileUrl(material, 'view');
                                  const needsOffice = isOfficeDocument(material.title) && isS3Path(material.file_url!);
                                  return (
                                    <>
                                      {dlUrl && (
                                        <a
                                          href={dlUrl}
                                          className="inline-flex items-center justify-center rounded-md text-sm font-medium hover:bg-accent hover:text-accent-foreground h-7 w-7 sm:h-8 sm:w-8"
                                          title={tri(language, "Скачать", "Жүктеу", "Download")}
                                        >
                                          <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                                        </a>
                                      )}
                                      {vUrl ? (
                                        <a
                                          href={vUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center justify-center rounded-md text-sm font-medium hover:bg-accent hover:text-accent-foreground h-7 w-7 sm:h-8 sm:w-8"
                                          title={tri(language, "Открыть в браузере", "Браузерде ашу", "Open in browser")}
                                        >
                                          <ExternalLink className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                                        </a>
                                      ) : needsOffice ? (
                                        <Button 
                                          variant="ghost" 
                                          size="icon" 
                                          className="h-7 w-7 sm:h-8 sm:w-8"
                                          onClick={() => handleOfficeView(material)}
                                          title={tri(language, "Открыть в браузере", "Браузерде ашу", "Open in browser")}
                                        >
                                          <ExternalLink className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                                        </Button>
                                      ) : null}
                                    </>
                                  );
                                })()}
                                 <Button
                                   variant="ghost"
                                   size="icon"
                                   className="h-7 w-7 sm:h-8 sm:w-8"
                                   onClick={() => material.type === "folder" ? handleOpenFolder(material.id) : handleEdit(material)}
                                 >
                                   <Edit className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                                 </Button>
                                 <Button
                                   variant="ghost"
                                   size="icon"
                                   className="h-7 w-7 sm:h-8 sm:w-8 text-destructive hover:bg-destructive/10 hover:text-destructive"
                                   onClick={() => setDeletingMaterial({ id: material.id, title: material.title, file_url: material.file_url })}
                                 >
                                   <Trash2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                                 </Button>
                               </div>
                             </div>
                        )}
                     </CardContent>
                   </Card>
                 ))}
               </div>
             )}
           </div>
         </DialogContent>
       </Dialog>
 
       {/* Delete confirmation */}
       <AlertDialog open={!!deletingMaterial} onOpenChange={(open) => { if (!open) setDeletingMaterial(null); }}>
         <AlertDialogContent>
           <AlertDialogHeader>
             <AlertDialogTitle>{tri(language, "Удалить?", "Жою керек пе?", "Delete?")}</AlertDialogTitle>
             <AlertDialogDescription>
               {tri(language, "Вы уверены, что хотите удалить", "Жойғыңыз келе ме:", "Are you sure you want to delete")} "{deletingMaterial?.title}"? 
               {(allMaterials as Material[]).find(m => m.id === deletingMaterial?.id)?.type === "folder" && 
                 " " + tri(language, "Все файлы внутри папки также будут удалены.", "Қалта ішіндегі барлық файлдар да жойылады.", "All files inside the folder will be deleted too.")
               }
             </AlertDialogDescription>
           </AlertDialogHeader>
           <AlertDialogFooter>
             <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
             <AlertDialogAction
               onClick={handleDelete}
               className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
             >
               {deleteMaterial.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : t("delete")}
             </AlertDialogAction>
           </AlertDialogFooter>
         </AlertDialogContent>
       </AlertDialog>

     </>
    </TooltipProvider>
   );
 };
 
 export default ProductMaterialsManager;
