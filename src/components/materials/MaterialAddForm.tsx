import { currentLanguage } from "@/lib/tri";
import { tri } from "@/lib/tri";
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Download, Eye, FileText, Folder, Link as LinkIcon, Type, Upload, X, Settings, Clipboard, FolderOpen } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Switch } from '@/components/ui/switch';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from '@/components/ui/context-menu';
import { discardMaterialUpload, useCreateMaterial, uploadMaterialFile } from '@/hooks/useMaterials';
import { useLanguage } from '@/contexts/LanguageContext';
import { nextMaterialOrder, type MaterialOrderItem } from '@/lib/materialDraft';
import {
  emptyMaterialAddDraft, planMaterialAdditions, removeSavedMaterialDraft,
  type MaterialAddSettings, type MaterialAddType, type MaterialFileDraft,
} from '@/lib/materialAddDraft';
import MaterialScheduleControl from './MaterialScheduleControl';

interface Props {
  productId: string;
  parentId: string | null;
  materials: MaterialOrderItem[];
  settingsTarget: HTMLElement | null;
  onComplete: () => void;
  onBusyChange: (busy: boolean) => void;
}

interface DraftUpload {
  controller: AbortController;
  result: Promise<{ url: string } | { error: unknown }>;
  progress: number;
  size: number;
}

export default function MaterialAddForm({ productId, parentId, materials, settingsTarget, onComplete, onBusyChange }: Props) {
  const { language } = useLanguage();
  const copy = {
    ru: { optional: 'Необязательно', download: 'Возможность скачать файлы', trial: 'Показывать на пробном', uploading: 'Загрузка', cancel: 'Отменить загрузку', cancelled: 'Загрузка отменена', adding: 'Добавление…', add: 'Добавить' },
    kk: { optional: 'Міндетті емес', download: 'Файлдарды жүктеп алу мүмкіндігі', trial: 'Сынақ мерзімінде көрсету', uploading: 'Жүктелуде', cancel: 'Жүктеуді тоқтату', cancelled: 'Жүктеу тоқтатылды', adding: 'Қосылуда…', add: 'Қосу' },
    en: { optional: 'Optional', download: 'Allow file downloads', trial: 'Show during trial', uploading: 'Uploading', cancel: 'Cancel upload', cancelled: 'Upload cancelled', adding: 'Adding…', add: 'Add' },
  }[language];
  const createMaterial = useCreateMaterial();
  const [activeType, setActiveType] = useState<MaterialAddType>('file');
  const [draft, setDraft] = useState(emptyMaterialAddDraft);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const submitting = useRef(false);
  const cancelRequested = useRef(false);
  const nextOrder = useRef(0);
  const [preferenceKey] = useState(() => {
    try { return `materials-file-download:${localStorage.getItem('creator_name') || 'default'}`; }
    catch { return 'materials-file-download:default'; }
  });
  const [preferences, setPreferences] = useState<MaterialAddSettings>(() => {
    const defaults = { allowDownload: true, trial: false, scheduled: false, date: '' };
    try {
      defaults.allowDownload = localStorage.getItem(preferenceKey) !== 'false';
      const saved = JSON.parse(localStorage.getItem(preferenceKey + ':settings') || 'null');
      if (typeof saved?.allowDownload === 'boolean') defaults.allowDownload = saved.allowDownload;
      return defaults;
    } catch { return defaults; }
  });
  useEffect(() => {
    try {
      localStorage.setItem(preferenceKey, String(preferences.allowDownload));
      localStorage.removeItem(preferenceKey + ':settings');
    } catch { /* The download preference still applies to the current form. */ }
  }, [preferences.allowDownload, preferenceKey]);

  const uploads = useRef(new Map<string, DraftUpload>());

  const refreshProgress = useCallback(() => {
    let totalSize = 0;
    let uploaded = 0;
    for (const entry of uploads.current.values()) {
      totalSize += entry.size;
      uploaded += entry.size * entry.progress;
    }
    setProgress(totalSize ? Math.floor(uploaded / totalSize) : 0);
  }, []);

  const startUpload = useCallback((entry: MaterialFileDraft) => {
    const controller = new AbortController();
    const upload = {
      controller,
      progress: 0,
      size: Math.max(1, entry.file.size),
      result: uploadMaterialFile(entry.file, productId, value => {
        upload.progress = value;
        refreshProgress();
      }, controller.signal).then(url => {
        upload.progress = 100;
        refreshProgress();
        return { url };
      }, error => {
        if (!controller.signal.aborted && !submitting.current) toast.error(tri(currentLanguage(), `Не удалось загрузить «${entry.file.name}». Нажмите «Добавить», чтобы повторить.`, `«${entry.file.name}» жүктелмеді. Қайталау үшін «Қосу» түймесін басыңыз.`, `Could not upload “${entry.file.name}”. Press “Add” to try again.`));
        return { error };
      }),
    };
    uploads.current.set(entry.id, upload);
    refreshProgress();
    return upload;
  }, [productId, refreshProgress]);

  const discardUpload = useCallback((upload: DraftUpload) => {
    upload.controller.abort();
    void upload.result.then(result => {
      if ('url' in result) return discardMaterialUpload(productId, result.url);
    }).catch(error => console.warn('Could not discard material upload', error));
  }, [productId]);

  // Stops unfinished uploads. The chosen files stay in the form, so "Add" can be pressed again.
  const cancelUpload = () => {
    cancelRequested.current = true;
    uploads.current.forEach((upload, id) => {
      if (upload.progress >= 100) return;
      discardUpload(upload);
      uploads.current.delete(id);
    });
    refreshProgress();
  };

  useEffect(() => {
    const activeUploads = uploads.current;
    return () => activeUploads.forEach(discardUpload);
  }, [discardUpload]);

  const addFiles = useCallback((files: FileList | File[]) => {
    if (submitting.current) return;
    const entries: MaterialFileDraft[] = Array.from(files).map(file => ({
      id: crypto.randomUUID(), file, title: file.name,
    }));
    entries.forEach(startUpload);
    setDraft(previous => ({ ...previous, files: [...previous.files, ...entries] }));
  }, [startUpload]);

  useEffect(() => {
    if (activeType !== 'file' || saving) return;
    const paste = (event: ClipboardEvent) => {
      let files = Array.from(event.clipboardData?.files ?? []);
      if (!files.length) {
        files = Array.from(event.clipboardData?.items ?? []).flatMap(item => {
          const file = item.kind === 'file' ? item.getAsFile() : null;
          return file ? [file] : [];
        });
      }
      if (!files.length) return;
      event.preventDefault();
      addFiles(files);
    };
    window.addEventListener('paste', paste, true);
    return () => window.removeEventListener('paste', paste, true);
  }, [activeType, saving, addFiles]);

  const updateFile = (id: string, updates: Partial<MaterialFileDraft>) => {
    setDraft(previous => ({ ...previous, files: previous.files.map(file => file.id === id ? { ...file, ...updates } : file) }));
  };

  const pasteFiles = async () => {
    try {
      const items = await navigator.clipboard.read();
      const files: File[] = [];
      for (const item of items) {
        const type = item.types.find(type => type !== 'text/plain' && type !== 'text/html');
        if (!type) continue;
        const blob = await item.getType(type);
        files.push(new File([blob], `pasted-${Date.now()}.${type.split('/')[1] || 'bin'}`, { type }));
      }
      if (files.length) addFiles(files);
      else toast.error(tri(language, "В буфере обмена нет файлов", "Алмасу буферінде файл жоқ", "There are no files in the clipboard"));
    } catch {
      toast.error(tri(language, "Не удалось прочитать буфер. Используйте Ctrl+V", "Буферді оқу мүмкін болмады. Ctrl+V пайдаланыңыз", "Could not read the clipboard. Use Ctrl+V"));
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting.current) return;
    let completed = false;
    const savedUploads: string[] = [];
    try {
      const additions = planMaterialAdditions(draft, preferences);
      if (!additions.length) {
        toast.error(activeType === 'file' ? tri(language, "Вставьте файл", "Файл қосыңыз", "Add a file") : activeType === 'link' ? tri(language, "Введите ссылку", "Сілтемені енгізіңіз", "Enter a link") : activeType === 'text' ? tri(language, "Введите текст", "Мәтін енгізіңіз", "Enter text") : tri(language, "Введите название папки", "Қалта атауын енгізіңіз", "Enter a folder name"));
        return;
      }
      submitting.current = true;
      cancelRequested.current = false;
      setSaving(true);
      onBusyChange(true);
      refreshProgress();
      setSettingsOpen(false);
      nextOrder.current = Math.max(nextOrder.current, nextMaterialOrder(materials, parentId));
      let added = 0;
      for (const addition of additions) {
        if (cancelRequested.current) break;
        const file = addition.file;
        let fileUrl = addition.material.file_url;
        if (file) {
          const upload = uploads.current.get(file.id);
          let result = upload ? await upload.result : await startUpload(file).result;
          if (cancelRequested.current) break;
          if ('error' in result && upload) result = await startUpload(file).result;
          if (cancelRequested.current) break;
          if ('error' in result) throw result.error;
          fileUrl = result.url;
        }
        await createMaterial.mutateAsync({
          ...addition.material, file_url: fileUrl, product_id: productId,
          parent_id: parentId, order_index: nextOrder.current,
        });
        if (file) savedUploads.push(file.id);
        nextOrder.current += 1;
        added += 1;
        // Remove only successful items. A retry keeps the remaining tabs and uploaded paths.
        setDraft(previous => removeSavedMaterialDraft(previous, addition.draftId));

      }
      if (added < additions.length) {
        toast.info(copy.cancelled);
      } else {
        toast.success(additions.length === 1 ? tri(language, "Материал добавлен!", "Материал қосылды!", "Material added!") : tri(language, "Материалы добавлены!", "Материалдар қосылды!", "Materials added!"));
        completed = true;
      }
    } catch (error) {
      toast.error(`${tri(language, "Ошибка при добавлении", "Қосу кезінде қате", "Could not add")}: ${error instanceof Error ? error.message : tri(language, "Попробуйте ещё раз", "Қайталап көріңіз", "Please try again")}`);
    } finally {
      savedUploads.forEach(id => uploads.current.delete(id));
      refreshProgress();
      submitting.current = false;
      setSaving(false);
      onBusyChange(false);
    }
    if (completed) onComplete();
  };

  const uploading = saving && uploads.current.size > 0 && progress < 100;
  const buttonText = !saving ? copy.add : uploading ? `${copy.uploading} ${progress}%` : copy.adding;

  const types = [
    { value: 'file', label: tri(language, "Файл", "Файл", "File"), icon: FileText },
    { value: 'link', label: tri(language, "Ссылка", "Сілтеме", "Link"), icon: LinkIcon },
    { value: 'text', label: tri(language, "Текст", "Мәтін", "Text"), icon: Type },
    { value: 'folder', label: tri(language, "Папка", "Қалта", "Folder"), icon: Folder },
  ] as const;

  return (
    <form onSubmit={submit} className="flex min-h-0 flex-col gap-4">
      {settingsTarget && createPortal(
        <Popover open={settingsOpen} onOpenChange={setSettingsOpen}>
          <PopoverTrigger asChild>
            <Button type="button" variant="ghost" size="icon" aria-label={tri(language, "Настроить добавление", "Қосу параметрлері", "Set up adding")} disabled={saving}
              className="h-8 w-8 min-h-0 bg-primary/10 text-primary hover:bg-primary/20 hover:text-primary">
              <Settings className="h-4 w-4" />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-[22rem] max-w-[calc(100vw-1rem)] space-y-3 rounded-xl" aria-label={tri(language, "Настройки добавления", "Қосу параметрлері", "Add settings")}>
            <p className="text-xs font-medium text-muted-foreground">{tri(language, "Для покупателя", "Сатып алушы үшін", "For the buyer")}</p>
            <label className="flex items-center justify-between gap-2 text-sm">
              <span className="flex items-center gap-2"><Download className="h-4 w-4 text-primary" />{copy.download}</span>
              <Switch checked={preferences.allowDownload}
                onCheckedChange={allowDownload => setPreferences(previous => ({ ...previous, allowDownload }))} />
            </label>
            <label className="flex items-center justify-between gap-2 text-sm">
              <span className="flex items-center gap-2"><Eye className="h-4 w-4 text-primary" />{copy.trial}</span>
              <Switch checked={preferences.trial} onCheckedChange={trial => setPreferences(previous => ({ ...previous, trial }))} />
            </label>
            <MaterialScheduleControl enabled={preferences.scheduled} value={preferences.date}
              onChange={(scheduled, date) => setPreferences(previous => ({ ...previous, scheduled, date }))} />
          </PopoverContent>
        </Popover>, settingsTarget)}
      <fieldset disabled={saving} className="flex min-h-0 min-w-0 flex-col gap-4">
        <RadioGroup value={activeType} onValueChange={(value: MaterialAddType) => setActiveType(value)}
          className="flex shrink-0 flex-nowrap justify-between gap-1 sm:justify-start sm:gap-6" aria-label={tri(language, "Тип добавления", "Қосу түрі", "Type to add")}>
          {types.map(({ value, label, icon: Icon }) => (
            <div key={value} className="flex items-center gap-1.5">
              <RadioGroupItem id={`add-type-${value}`} value={value} />
              <Label htmlFor={`add-type-${value}`} className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap text-sm sm:text-base">
                <Icon className="hidden h-4 w-4 sm:block" />{label}
              </Label>
            </div>
          ))}
        </RadioGroup>

        {activeType === 'file' && (
          <div className="flex min-h-0 flex-col gap-3">
            <ContextMenu>
              <ContextMenuTrigger asChild>
                <button type="button" aria-label={tri(language, "Вставьте файл", "Файл қосыңыз", "Add a file")} className={`flex shrink-0 flex-col items-center gap-2 rounded-lg border-2 border-dashed px-3 py-4 text-sm text-muted-foreground transition-colors hover:border-primary/50 hover:bg-primary/5 ${dragging ? 'border-primary bg-primary/5' : 'border-border'}`}
                  onClick={() => fileInput.current?.click()}
                  onDragOver={event => { event.preventDefault(); setDragging(true); }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={event => { event.preventDefault(); setDragging(false); if (!saving) addFiles(event.dataTransfer.files); }}>
                  <Upload className="h-6 w-6" />
                  <span className="sm:hidden">{tri(language, "Нажмите, чтобы вставить файл", "Файл қосу үшін басыңыз", "Tap to add a file")}</span>
                  <span className="hidden sm:inline">{tri(language, "Нажмите, перетащите или вставьте через (Ctrl+V)", "Басыңыз, сүйреп әкеліңіз немесе қойыңыз (Ctrl+V)", "Click, drag or paste (Ctrl+V)")}</span>
                </button>
              </ContextMenuTrigger>
              <ContextMenuContent>
                <ContextMenuItem onSelect={() => fileInput.current?.click()}><FolderOpen className="mr-2 h-4 w-4" />{tri(language, "Выбрать файл", "Файл таңдау", "Choose file")}</ContextMenuItem>
                <ContextMenuItem onSelect={pasteFiles}><Clipboard className="mr-2 h-4 w-4" />{tri(language, "Вставить", "Қою", "Paste")}</ContextMenuItem>
              </ContextMenuContent>
            </ContextMenu>
            <input ref={fileInput} type="file" multiple className="hidden" onChange={event => {
              if (event.target.files) addFiles(event.target.files);
              event.target.value = '';
            }} />

            {!!draft.files.length && (
              <div className="app-scroll grid min-h-0 grid-cols-1 gap-3 overflow-y-auto overscroll-contain pr-1 sm:grid-cols-2 max-h-36 sm:max-h-28" aria-label={tri(language, "Выбранные файлы", "Таңдалған файлдар", "Selected files")} tabIndex={0}>
                {draft.files.map((file, index) => (
                  <div key={file.id} className="flex min-w-0 flex-col gap-2 rounded-lg bg-muted/50 p-3">
                    <div className="flex items-center gap-2">
                      <FileText className="h-4 w-4 shrink-0 text-primary" />
                      <Input aria-label={`${tri(language, "Название файла", "Файл атауы", "File name")} ${index + 1}`} className="h-9 min-w-0" value={file.title} placeholder={file.file.name}
                        onChange={event => updateFile(file.id, { title: event.target.value })} />
                      <Tooltip><TooltipTrigger asChild>
                        <Button type="button" variant="ghost" size="icon" aria-label={`${tri(language, "Убрать файл", "Файлды алып тастау", "Remove file")} ${file.title}`} className="h-8 w-8 min-h-0 shrink-0 text-muted-foreground hover:bg-primary/15 hover:text-primary"
                          onClick={() => {
                            const upload = uploads.current.get(file.id);
                            if (upload) discardUpload(upload);
                            uploads.current.delete(file.id);
                            refreshProgress();
                            setDraft(previous => removeSavedMaterialDraft(previous, file.id));
                          }}>
                          <X className="h-4 w-4" />
                        </Button>
                      </TooltipTrigger><TooltipContent side="left">{tri(language, "Убрать файл?", "Файлды алып тастау керек пе?", "Remove file?")}</TooltipContent></Tooltip>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeType === 'link' && (
          <div className="space-y-4">
            <div className="space-y-2"><Label htmlFor="add-link-title">{tri(language, "Название", "Атауы", "Title")}</Label>
              <Input id="add-link-title" value={draft.link.title} placeholder={tri(language, "Если пусто — показывается сама ссылка", "Бос болса, сілтеменің өзі көрсетіледі", "If empty, the link itself is shown")}
                onChange={event => setDraft(previous => ({ ...previous, link: { ...previous.link, title: event.target.value } }))} />
            </div>
            <div className="space-y-2"><Label htmlFor="add-link-url">{tri(language, "Ссылка", "Сілтеме", "Link")} <span className="text-primary">*</span></Label>
              <Textarea id="add-link-url" rows={2} className="min-h-16 resize-none" placeholder="https://..." value={draft.link.url}
                onChange={event => setDraft(previous => ({ ...previous, link: { ...previous.link, url: event.target.value } }))} />
            </div>
          </div>
        )}

        {activeType === 'text' && (
          <div className="space-y-4">
            <div className="space-y-2"><Label htmlFor="add-text-title">{tri(language, "Название", "Атауы", "Title")}</Label>
              <Input id="add-text-title" value={draft.text.title} placeholder={copy.optional}
                onChange={event => setDraft(previous => ({ ...previous, text: { ...previous.text, title: event.target.value } }))} />
            </div>
            <div className="space-y-2"><Label htmlFor="add-text-content">{tri(language, "Текст", "Мәтін", "Text")} <span className="text-primary">*</span></Label>
              <Textarea id="add-text-content" rows={2} className="min-h-16 resize-none" value={draft.text.content} placeholder={tri(language, "Введите текст", "Мәтін енгізіңіз", "Enter text")}
                onChange={event => setDraft(previous => ({ ...previous, text: { ...previous.text, content: event.target.value } }))} />
            </div>
          </div>
        )}

        {activeType === 'folder' && (
          <div className="space-y-2"><Label htmlFor="add-folder-title">{tri(language, "Название", "Атауы", "Title")} <span className="text-primary">*</span></Label>
            <Input id="add-folder-title" value={draft.folder.title} placeholder={tri(language, "Введите название", "Атауын енгізіңіз", "Enter a title")}
              onChange={event => setDraft(previous => ({ ...previous, folder: { title: event.target.value } }))} />
          </div>
        )}
      </fieldset>
      <div className="relative shrink-0">
        <Button type="submit" variant="cta" className="relative w-full overflow-hidden" disabled={saving}>
          <span className="relative" aria-live="polite">{buttonText}</span>
          {saving && uploads.current.size > 0 && (
            // Orange copy of the button, revealed from the left as the upload goes.
            <span aria-hidden="true" className="gradient-primary pointer-events-none absolute inset-0 flex items-center justify-center text-primary-foreground motion-safe:transition-[clip-path]"
              style={{ clipPath: `inset(0 ${100 - progress}% 0 0)` }}>{buttonText}</span>
          )}
        </Button>
        {uploading && (
          <Button type="button" variant="ghost" size="icon" aria-label={copy.cancel} title={copy.cancel} onClick={cancelUpload}
            className="absolute right-2 top-1/2 h-8 w-8 min-h-0 -translate-y-1/2 bg-background text-primary shadow-sm hover:bg-background hover:text-primary">
            <X className="h-4 w-4" />
          </Button>
        )}
      </div>
    </form>
  );
}
