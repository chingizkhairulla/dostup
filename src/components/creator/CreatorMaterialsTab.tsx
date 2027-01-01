import { tri } from "@/lib/tri";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { creatorCreds, invokeApi } from "@/lib/sessionApi";
import { orderMaterials, type MaterialSortMode } from "@/lib/materialOrder";
import { useCallback, useEffect, useRef, useState } from "react";
import { useCreatorProducts } from "@/hooks/useProducts";
import SectionHeader from "@/components/layout/SectionHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Loader2, Library, Plus, Folder, FileText, Link as LinkIcon, Type,
  ChevronRight, Pencil, Trash2, Download, Check, X,
  GripVertical, Home, ArrowUpDown, Star, RotateCcw, HardDrive, RefreshCw, Copy, Eye,
  ExternalLink
} from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
  ContextMenuSub,
  ContextMenuSubTrigger,
  ContextMenuSubContent,
  ContextMenuPortal,
} from "@/components/ui/context-menu";
import ProductMaterialsManager from "./ProductMaterialsManager";
import ProductSwitcher from "./ProductSwitcher";
import { useSelectedCreatorProduct } from "@/hooks/useSelectedCreatorProduct";
import NoProductsEmptyState from "./NoProductsEmptyState";
import { useLanguage } from "@/contexts/LanguageContext";
import {
  useProductMaterials,
  useUpdateMaterial,
  useDeleteMaterial,
  useDeletedMaterials,
  useRestoreMaterial,
  usePermanentlyDeleteMaterial,
  useEmptyTrash,
  useAllCreatorMaterials,
} from "@/hooks/useMaterials";
import { Progress } from "@/components/ui/progress";
import { supabase } from "@/integrations/supabase/client";
import MaterialsSearchBar from "@/components/materials/MaterialsSearchBar";
import MaterialsSectionsNav, { type MaterialsSection } from "@/components/materials/MaterialsSectionsNav";
import BookmarkStars from "@/components/materials/BookmarkStars";
import TextMaterialDialog from "@/components/materials/TextMaterialDialog";
import { downloadMaterialFiles, isDownloadableMaterial, materialActionClass, materialCardTitle, startMaterialDownloads } from "@/components/materials/materialCard";
import { Switch } from "@/components/ui/switch";
import {
  indexBookmarks,
  useBulkSetBookmarksPublic,
  useMaterialBookmarks,
  useToggleBookmark,
  useToggleBookmarkPublic,
  PENDING_BOOKMARK_PREFIX,
  type BookmarkState,
  type BookmarkViewer,
} from "@/hooks/useMaterialBookmarks";
import { useMemo } from "react";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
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
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import { isS3Path, isOfficeDocument, buildS3RedirectUrl, buildStorageRedirectUrl, parseStoragePath } from "@/lib/fileRedirect";
import { requestMaterialToken, buildProxyUrl } from "@/lib/materialToken";
import { calculateMaterialFolderSizes, formatMaterialBytes, isMaterialFile } from "@/lib/materialStorage";
import { openLink } from "@/lib/safeLink";

interface Props { creatorName: string; onGoToProducts?: () => void; }

const CreatorMaterialsTab = ({ creatorName, onGoToProducts }: Props) => {
  const { data: products = [], isLoading } = useCreatorProducts();
  const { language } = useLanguage();
  const [selectedId, setSelectedId] = useSelectedCreatorProduct(products);
  const [mode, setMode] = useState<"add" | "edit" | null>(null);
  const [addParentId, setAddParentId] = useState<string | null>(null);
  const [section, setSection] = useState<MaterialsSection>("library");
  // Tracks which folder the user is currently browsing inside the read-only list,
  // so the top "Add" button can default the target to that folder.
  const [currentBrowseFolderId, setCurrentBrowseFolderId] = useState<string | null>(null);

  // Reset section when switching products so user always lands in library.
  useEffect(() => {
    setSection("library");
  }, [selectedId]);


  const product = products.find((p) => p.id === selectedId);
  const viewer: BookmarkViewer = { userType: "creator", userRef: creatorName };
  const { data: trashItems = [] } = useDeletedMaterials(product?.id);

  // Trash badge behaves like notifications: disappears after viewing trash.
  const trashSeenKey = product?.id ? `trash-seen-${product.id}` : null;
  const [lastSeenTrash, setLastSeenTrash] = useState<string | null>(() => {
    if (typeof window === "undefined" || !trashSeenKey) return null;
    return window.localStorage.getItem(trashSeenKey);
  });

  useEffect(() => {
    if (section === "trash" && product?.id) {
      const now = new Date().toISOString();
      const key = `trash-seen-${product.id}`;
      window.localStorage.setItem(key, now);
      setLastSeenTrash(now);
    }
  }, [section, product?.id]);

  const trashBadgeCount = useMemo(() => {
    if (!lastSeenTrash) return trashItems.length;
    const seen = new Date(lastSeenTrash).getTime();
    return trashItems.filter((item) => {
      const deleted = item.deleted_at ? new Date(item.deleted_at).getTime() : 0;
      return deleted > seen;
    }).length;
  }, [trashItems, lastSeenTrash]);

  if (isLoading) {
    return (
      <div className="flex justify-center py-8">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (products.length === 0) {
    return (
      <div className="space-y-3">
        <SectionHeader title={tri(language, "Материалы", "Материалдар", "Materials")} />
        <NoProductsEmptyState section="materials" onGoToProducts={onGoToProducts} />
      </div>
    );
  }

  const addButton = (
    <Button size="sm" className="gap-2" onClick={() => { setAddParentId(currentBrowseFolderId); setMode("add"); }}>
      <Plus className="w-4 h-4" />
      {tri(language, "Добавить", "Қосу", "Add")}
    </Button>
  );

  return (
    <div className="space-y-4">
      <SectionHeader title={tri(language, "Материалы", "Материалдар", "Materials")} />
      <div className="flex items-center justify-between gap-2">
        <ProductSwitcher
          products={products.map((p) => ({ id: p.id, title: p.title }))}
          selectedId={selectedId}
          onChange={(id) => setSelectedId(id)}
          className="min-w-0 flex-1 justify-start px-2 sm:px-3"
        />
          <MaterialsSectionsNav
            value={section}
            onChange={setSection}
            addButton={addButton}
            showTrash
            trashCount={trashBadgeCount}
            showStorage
            fitContent
          />
      </div>

      {product && section !== "storage" && (
        <CreatorMaterialsReadOnlyList
          key={product.id}
          productId={product.id}
          section={section}
          viewer={viewer}
          onAddInFolder={(folderId) => {
            setAddParentId(folderId);
            setMode("add");
          }}
          onCurrentFolderChange={setCurrentBrowseFolderId}
        />
      )}

      {section === "storage" && (
        <CreatorStorageList creatorName={creatorName} />
      )}

      {product && mode && (
        <ProductMaterialsManager
          productId={product.id}
          productTitle={product.title}
          isOpen={!!mode}
          mode={mode}
          initialFolderId={addParentId}
          onClose={() => { setMode(null); setAddParentId(null); }}
        />
      )}
    </div>
  );
};

type ListProps = {
  items: Mat[];
  childrenOf: (id: string) => Mat[];
  getIcon: (type: string) => JSX.Element;
  flat: boolean;
  onOpenFolder: (id: string) => void;
  renamingId: string | null;
  renameValue: string;
  setRenameValue: (v: string) => void;
  startRename: (m: Mat) => void;
  submitRename: () => void;
  cancelRename: () => void;
  isSavingRename: boolean;
  onDelete: (m: Mat) => void;
  onOpen: (m: Mat) => void;
  getFileUrl: (m: Mat, action: 'view' | 'download') => string | null;
  language: string;
  onAddInFolder: (folderId: string) => void;
  draggingId: string | null;
  dragOverId: string | null;
  dropPosition: "before" | "after" | "inside" | null;
  setDraggingId: (id: string | null) => void;
  setDragOverId: (id: string | null) => void;
  setDropPosition: (p: "before" | "after" | "inside" | null) => void;
  onReorder: (draggedId: string, targetId: string, position: "before" | "after" | "inside") => void;
  isNoop: (draggedId: string, targetId: string, position: "before" | "after" | "inside") => boolean;
  draggedParentId: string | null;
  reorderWithinParent: boolean;
  bookmarkFor: (id: string) => BookmarkState | undefined;
  onToggleBookmark: (m: Mat) => void;
  onTogglePublic: (m: Mat) => void;
  viewerType: "creator";
  allFolders: Mat[];
  onMoveToFolder: (materialId: string, target: string | null) => void;
  onDownloadFolder: (folderId: string) => void;
};

const MaterialList = (props: ListProps) => {
  const {
    items,
    draggingId,
    dragOverId,
    dropPosition,
    isNoop,
    setDragOverId,
    setDropPosition,
    setDraggingId,
    onReorder,
    reorderWithinParent,
  } = props;

  const isGapLit = (gapIndex: number): boolean => {
    if (!draggingId || !dragOverId || !dropPosition || dropPosition === "inside") return false;
    const overIdx = items.findIndex((it) => it.id === dragOverId);
    if (overIdx === -1) return false;
    const targetGap = dropPosition === "before" ? overIdx : overIdx + 1;
    if (targetGap !== gapIndex) return false;
    return !isNoop(draggingId, dragOverId, dropPosition);
  };

  // Привязываем гэп к карточке: гэп 0 = before items[0], остальные = after items[i-1].
  const resolveGapTarget = (gapIndex: number): { targetId: string; position: "before" | "after" } | null => {
    if (items.length === 0) return null;
    if (gapIndex === 0) return { targetId: items[0].id, position: "before" };
    const prev = items[gapIndex - 1];
    if (!prev) return null;
    return { targetId: prev.id, position: "after" };
  };

  const Gap = ({ index }: { index: number }) => {
    const lit = isGapLit(index);
    const handleOver = (e: React.DragEvent) => {
      if (!draggingId || !reorderWithinParent) return;
      const t = resolveGapTarget(index);
      if (!t || t.targetId === draggingId) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = "move";
      if (dragOverId !== t.targetId) setDragOverId(t.targetId);
      if (dropPosition !== t.position) setDropPosition(t.position);
    };
    const handleDrop = (e: React.DragEvent) => {
      if (!reorderWithinParent) return;
      e.preventDefault();
      e.stopPropagation();
      const id = draggingId;
      const t = resolveGapTarget(index);
      setDragOverId(null);
      setDropPosition(null);
      setDraggingId(null);
      if (id && t && t.targetId !== id && !isNoop(id, t.targetId, t.position)) {
        onReorder(id, t.targetId, t.position);
      }
    };
    return (
      <div
        className="relative h-4"
        onDragEnter={handleOver}
        onDragOver={handleOver}
        onDrop={handleDrop}
      >
        <div
          className={`absolute left-0 right-0 top-1/2 h-px -translate-y-1/2 rounded transition-colors ${lit ? "bg-primary" : "bg-transparent"}`}
        />
      </div>
    );
  };

  // Большие крайние посадочные зоны: верх списка и пустая область под списком.
  const EdgeZone = ({ edge }: { edge: "top" | "bottom" }) => {
    if (items.length === 0) return null;
    const target = edge === "top" ? items[0] : items[items.length - 1];
    const position: "before" | "after" = edge === "top" ? "before" : "after";
    const active =
      !!draggingId &&
      dragOverId === target.id &&
      dropPosition === position &&
      !isNoop(draggingId, target.id, position);
    const handleOver = (e: React.DragEvent) => {
      if (!draggingId || draggingId === target.id || !reorderWithinParent) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = "move";
      if (dragOverId !== target.id) setDragOverId(target.id);
      if (dropPosition !== position) setDropPosition(position);
    };
    const handleDrop = (e: React.DragEvent) => {
      if (!reorderWithinParent) return;
      e.preventDefault();
      e.stopPropagation();
      const id = draggingId;
      setDragOverId(null);
      setDropPosition(null);
      setDraggingId(null);
      if (id && id !== target.id && !isNoop(id, target.id, position)) {
        onReorder(id, target.id, position);
      }
    };
    return (
      <div
        className={`relative ${edge === "bottom" ? "flex-1" : ""}`}
        style={{
          minHeight:
            edge === "top"
              ? 36
              : draggingId
                ? Math.max(320, Math.round((typeof window !== "undefined" ? window.innerHeight : 800) * 0.6))
                : 24,
        }}
        onDragEnter={handleOver}
        onDragOver={handleOver}
        onDrop={handleDrop}
      >
        <div className={`absolute left-0 right-0 ${edge === "top" ? "bottom-2" : "top-2"} h-px rounded transition-colors ${active ? "bg-primary" : "bg-transparent"}`} />
      </div>
    );
  };

  const getContainerEdgeTarget = (e: React.DragEvent): { targetId: string; position: "before" | "after" } | null => {
    if (items.length === 0) return null;
    const cards = Array.from(e.currentTarget.querySelectorAll<HTMLElement>("[data-material-card='true']"));
    const firstCard = cards[0];
    const lastCard = cards[cards.length - 1];
    if (!firstCard || !lastCard) return null;
    const firstRect = firstCard.getBoundingClientRect();
    const lastRect = lastCard.getBoundingClientRect();
    if (e.clientY <= firstRect.top + firstRect.height / 2) {
      return { targetId: items[0].id, position: "before" };
    }
    if (e.clientY >= lastRect.top + lastRect.height / 2) {
      return { targetId: items[items.length - 1].id, position: "after" };
    }
    return null;
  };

  // Fallback на уровне контейнера: если дроп прошёл мимо карточек/гэпов,
  // всё равно кладём материал в самый верх или самый низ по положению курсора.
  const handleContainerOver = (e: React.DragEvent) => {
    if (!draggingId || items.length === 0 || !reorderWithinParent) return;
    const target = getContainerEdgeTarget(e);
    if (!target || target.targetId === draggingId || isNoop(draggingId, target.targetId, target.position)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (dragOverId !== target.targetId) setDragOverId(target.targetId);
    if (dropPosition !== target.position) setDropPosition(target.position);
  };
  const handleContainerDrop = (e: React.DragEvent) => {
    if (!draggingId || items.length === 0 || !reorderWithinParent) return;
    const target = getContainerEdgeTarget(e);
    if (!target || target.targetId === draggingId || isNoop(draggingId, target.targetId, target.position)) return;
    e.preventDefault();
    const id = draggingId;
    setDragOverId(null);
    setDropPosition(null);
    setDraggingId(null);
    onReorder(id, target.targetId, target.position);
  };

  return (
    <div
      className={`flex flex-col ${draggingId ? "min-h-[45vh]" : ""}`}
      onDragOver={handleContainerOver}
      onDrop={handleContainerDrop}
    >
      <EdgeZone edge="top" />
      {items.map((m, i) => (
        <div key={m.id} className="flex flex-col">
          <MaterialNode
            material={m}
            getIcon={props.getIcon}
            flat={props.flat}
            onOpenFolder={props.onOpenFolder}
            renamingId={props.renamingId}
            renameValue={props.renameValue}
            setRenameValue={props.setRenameValue}
            startRename={props.startRename}
            submitRename={props.submitRename}
            cancelRename={props.cancelRename}
            isSavingRename={props.isSavingRename}
            onDelete={props.onDelete}
            onOpen={props.onOpen}
            getFileUrl={props.getFileUrl}
            language={props.language}
            onAddInFolder={props.onAddInFolder}
            draggingId={props.draggingId}
            dragOverId={props.dragOverId}
            dropPosition={props.dropPosition}
            setDraggingId={props.setDraggingId}
            setDragOverId={props.setDragOverId}
            setDropPosition={props.setDropPosition}
            onReorder={props.onReorder}
            isNoop={props.isNoop}
            draggedParentId={props.draggedParentId}
            reorderWithinParent={reorderWithinParent}
            bookmarkState={props.bookmarkFor(m.id)}
            onToggleBookmark={() => props.onToggleBookmark(m)}
            onTogglePublic={() => props.onTogglePublic(m)}
            viewerType={props.viewerType}
            allFolders={props.allFolders}
            onMoveToFolder={props.onMoveToFolder}
            onDownloadFolder={props.onDownloadFolder}
          />
          {i < items.length - 1 && <Gap index={i + 1} />}
        </div>
      ))}
      <EdgeZone edge="bottom" />
    </div>
  );
};

export default CreatorMaterialsTab;

interface Mat {
  id: string;
  title: string;
  type: string;
  parent_id?: string | null;
  file_url?: string | null;
  cover_url?: string | null;
  content?: string | null;
  created_at?: string;
  order_index: number;
}

const CreatorMaterialsReadOnlyList = ({
  productId,
  onAddInFolder,
  section,
  viewer,
  onCurrentFolderChange,
}: {
  productId: string;
  onAddInFolder: (folderId: string) => void;
  section: MaterialsSection;
  viewer: BookmarkViewer;
  onCurrentFolderChange?: (id: string | null) => void;
}) => {
  const { language, t } = useLanguage();
  const { data: allMaterials = [], isLoading } = useProductMaterials(productId, { creatorOnly: true });
  const updateMaterial = useUpdateMaterial();
  const deleteMaterial = useDeleteMaterial();
  const { data: bookmarkRows = [] } = useMaterialBookmarks(viewer);
  const toggleBookmark = useToggleBookmark(viewer);
  const togglePublic = useToggleBookmarkPublic(viewer);
  const bulkSetPublic = useBulkSetBookmarksPublic(viewer);
  const [query, setQuery] = useState("");
  const [folderPath, setFolderPath] = useState<Mat[]>([]);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [deletingMat, setDeletingMat] = useState<Mat | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [dropPosition, setDropPosition] = useState<"before" | "after" | "inside" | null>(null);
  // Подсветка крошки (breadcrumb), на которую тащат материал.
  // "home" → корень; иначе id папки из folderPath.
  const [dragOverCrumb, setDragOverCrumb] = useState<string | null>(null);

  const queryClient = useQueryClient();
  const sortKey = ["product-material-sort", productId];
  const sortPreference = useQuery({
    queryKey: sortKey,
    enabled: section === "library" || section === "bookmarks",
    queryFn: () => invokeApi<{ sortMode: MaterialSortMode }>("manage-materials", {
      action: "product_sort", productId, ...creatorCreds(),
    }),
  });
  const saveSort = useMutation({
    // Saved one after another, so the last choice wins.
    scope: { id: `material-sort-${productId}` },
    mutationFn: (sortMode: MaterialSortMode) => invokeApi<{ sortMode: MaterialSortMode }>("manage-materials", {
      action: "product_sort", productId, sortMode, ...creatorCreds(),
    }),
    onMutate: async (sortMode) => {
      await queryClient.cancelQueries({ queryKey: sortKey });
      queryClient.setQueryData(sortKey, { sortMode });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["simple-materials"] });
    },
    onError: () => {
      toast.error(t("materialsSortFailed"));
      void queryClient.invalidateQueries({ queryKey: sortKey });
    },
  });
  const sortMode = sortPreference.data?.sortMode ?? "manual";

  const q = query.trim().toLowerCase();
  const list = allMaterials as Mat[];
  const bookmarkIndex = useMemo(() => indexBookmarks(bookmarkRows, viewer), [bookmarkRows, viewer]);
  const isBookmarksSection = section === "bookmarks";
  const isTrashSection = section === "trash";
  // List of material ids in current product that the viewer personally bookmarked.
  const myBookmarkedIds = useMemo(() => {
    const ids = new Set<string>();
    const productMatIds = new Set(list.map((m) => m.id));
    for (const row of bookmarkRows) {
      if (
        row.user_type === viewer.userType &&
        row.user_ref === viewer.userRef &&
        productMatIds.has(row.material_id)
      ) {
        ids.add(row.material_id);
      }
    }
    return ids;
  }, [bookmarkRows, viewer, list]);
  const myBookmarksInProduct = useMemo(
    () => bookmarkRows.filter(
      (r) =>
        r.user_type === viewer.userType &&
        r.user_ref === viewer.userRef &&
        myBookmarkedIds.has(r.material_id),
    ),
    [bookmarkRows, viewer, myBookmarkedIds],
  );
  const allMyArePublic = myBookmarksInProduct.length > 0 &&
    myBookmarksInProduct.every((r) => r.is_public);
  const draggedItem = draggingId ? list.find((m) => m.id === draggingId) ?? null : null;
  const draggedParentId = draggedItem?.parent_id ?? null;
  const currentFolderId = folderPath.length > 0 ? folderPath[folderPath.length - 1].id : null;

  useEffect(() => {
    onCurrentFolderChange?.(currentFolderId);
  }, [currentFolderId, onCurrentFolderChange]);

  // Если текущая папка была удалена/переименована-перемещена, чистим путь до валидной части.
  useEffect(() => {
    if (folderPath.length === 0) return;
    const validPath: Mat[] = [];
    let expectedParent: string | null = null;
    for (const f of folderPath) {
      const fresh = list.find((m) => m.id === f.id);
      if (!fresh || fresh.type !== "folder" || (fresh.parent_id ?? null) !== expectedParent) break;
      validPath.push(fresh);
      expectedParent = fresh.id;
    }
    if (validPath.length !== folderPath.length) setFolderPath(validPath);
  }, [list]);

  const filtered = useMemo(() => {
    let base: Mat[];
    if (isBookmarksSection) {
      base = list.filter((m) => myBookmarkedIds.has(m.id));
      if (q) base = base.filter((m) => (m.title.trim() || m.content || "").toLowerCase().includes(q));
    } else if (q) {
      base = list.filter((m) => (m.title.trim() || m.content || "").toLowerCase().includes(q));
    } else {
      base = list.filter((m) => (m.parent_id ?? null) === currentFolderId);
    }
    return orderMaterials(base, sortMode);
  }, [list, q, currentFolderId, sortMode, isBookmarksSection, myBookmarkedIds]);

  const getIcon = (type: string) => {
    if (type === "folder") return <Folder className="w-4 h-4 text-primary" />;
    if (type === "link") return <LinkIcon className="w-4 h-4 text-primary" />;
    if (type === "text") return <Type className="w-4 h-4 text-primary" />;
    return <FileText className="w-4 h-4 text-primary" />;
  };

  const openFolder = (id: string) => {
    const folder = list.find((m) => m.id === id);
    if (!folder || folder.type !== "folder") return;
    setFolderPath((p) => [...p, folder]);
  };

  const goToPathIndex = (index: number) => {
    // index = -1 → дом (корень)
    if (index < 0) setFolderPath([]);
    else setFolderPath((p) => p.slice(0, index + 1));
  };

  const childrenOf = (id: string) => list.filter((m) => m.parent_id === id);

  const siblingsOf = (parentId: string | null) =>
    list
      .filter((m) => (m.parent_id ?? null) === parentId)
      .slice()
      .sort((a, b) => list.indexOf(a) - list.indexOf(b));

  // Returns true if dropping `draggedId` at `position` relative to `targetId`
  // would not change anything (already in that spot).
  const isNoop = (
    draggedId: string,
    targetId: string,
    position: "before" | "after" | "inside",
  ): boolean => {
    if (draggedId === targetId) return true;
    const dragged = list.find((m) => m.id === draggedId);
    const target = list.find((m) => m.id === targetId);
    if (!dragged || !target) return false;
    if (position === "inside") {
      return dragged.parent_id === target.id;
    }
    const targetParent = target.parent_id ?? null;
    if ((dragged.parent_id ?? null) !== targetParent) return false;
    const sibs = siblingsOf(targetParent);
    const di = sibs.findIndex((s) => s.id === draggedId);
    const ti = sibs.findIndex((s) => s.id === targetId);
    if (di === -1 || ti === -1) return false;
    if (position === "before") return di === ti - 1 || di === ti;
    return di === ti + 1 || di === ti;
  };

  const isDescendant = (parentId: string, maybeChildId: string): boolean => {
    let cur = list.find((m) => m.id === maybeChildId);
    while (cur?.parent_id) {
      if (cur.parent_id === parentId) return true;
      cur = list.find((m) => m.id === cur!.parent_id);
    }
    return false;
  };

  const reorder = async (
    draggedId: string,
    targetId: string,
    position: "before" | "after" | "inside",
  ) => {
    if (draggedId === targetId) return;
    const dragged = list.find((m) => m.id === draggedId);
    const target = list.find((m) => m.id === targetId);
    if (!dragged || !target) return;
    if (dragged.type === "folder" && isDescendant(draggedId, targetId)) return;

    let newParent: string | null;
    if (position === "inside") {
      if (target.type !== "folder") return;
      newParent = target.id;
    } else {
      newParent = target.parent_id ?? null;
    }

    const siblings = list
      .filter((m) => (m.parent_id ?? null) === newParent && m.id !== draggedId)
      .slice()
      .sort((a, b) => list.indexOf(a) - list.indexOf(b));

    let insertIdx: number;
    if (position === "inside") {
      insertIdx = siblings.length;
    } else {
      const ti = siblings.findIndex((s) => s.id === targetId);
      insertIdx = position === "before" ? ti : ti + 1;
      if (insertIdx < 0) insertIdx = siblings.length;
    }
    siblings.splice(insertIdx, 0, dragged);

    try {
      await Promise.all(
        siblings.map((s, i) =>
          updateMaterial.mutateAsync({
            id: s.id,
            productId,
            order_index: i,
            ...(s.id === draggedId ? { parent_id: newParent } : {}),
          }),
        ),
      );
    } catch {
      toast.error(tri(language, "Ошибка", "Қате", "Something went wrong"));
    }
  };

  // Перенос материала в самый верх указанной папки (или корня, если targetFolderId = null).
  const moveToFolderTop = async (draggedId: string, targetFolderId: string | null) => {
    const dragged = list.find((m) => m.id === draggedId);
    if (!dragged) return;
    if (dragged.type === "folder" && targetFolderId && isDescendant(draggedId, targetFolderId)) return;
    const currentSibs = siblingsOf(targetFolderId);
    if ((dragged.parent_id ?? null) === targetFolderId && currentSibs[0]?.id === draggedId) return;

    const siblings = list
      .filter((m) => (m.parent_id ?? null) === targetFolderId && m.id !== draggedId)
      .slice()
      .sort((a, b) => list.indexOf(a) - list.indexOf(b));
    siblings.unshift(dragged);
    try {
      await Promise.all(
        siblings.map((s, i) =>
          updateMaterial.mutateAsync({
            id: s.id,
            productId,
            order_index: i,
            ...(s.id === draggedId ? { parent_id: targetFolderId } : {}),
          }),
        ),
      );
    } catch {
      toast.error(tri(language, "Ошибка", "Қате", "Something went wrong"));
    }
  };

  // Обработчики drag-over/drop для крошек (Home + папки в пути).
  const makeCrumbDnD = (crumbId: string | "home", targetFolderId: string | null) => {
    const canDrop = (): boolean => {
      if (!draggingId) return false;
      const dragged = list.find((m) => m.id === draggingId);
      if (!dragged) return false;
      if (dragged.type === "folder" && targetFolderId && isDescendant(draggingId, targetFolderId)) return false;
      // Запрещаем перенос в ту же папку.
      if ((dragged.parent_id ?? null) === targetFolderId) return false;
      return true;
    };
    return {
      onDragOver: (e: React.DragEvent) => {
        if (!canDrop()) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = "copy";
        setDragOverId(null);
        setDropPosition(null);
        if (dragOverCrumb !== crumbId) setDragOverCrumb(crumbId);
      },
      onDragEnter: (e: React.DragEvent) => {
        if (!canDrop()) return;
        e.preventDefault();
        e.stopPropagation();
        setDragOverId(null);
        setDropPosition(null);
        if (dragOverCrumb !== crumbId) setDragOverCrumb(crumbId);
      },
      onDragLeave: (e: React.DragEvent) => {
        e.stopPropagation();
        setDragOverCrumb((cur) => (cur === crumbId ? null : cur));
      },
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        const id = draggingId;
        setDragOverCrumb(null);
        setDragOverId(null);
        setDropPosition(null);
        setDraggingId(null);
        if (id && canDrop()) {
          moveToFolderTop(id, targetFolderId);
        }
      },
    };
  };

  const getFileUrl = (m: Mat, action: 'view' | 'download'): string | null => {
    if (!m.file_url) return null;
    if (isS3Path(m.file_url)) {
      if (action === 'view' && isOfficeDocument(m.title)) return null;
      return buildS3RedirectUrl(m.file_url, 'creator', undefined, action === 'download' ? m.title : undefined);
    }
    const path = parseStoragePath(m.file_url);
    return path ? buildStorageRedirectUrl(path, action === 'download' ? m.title : undefined)
      : /^https?:\/\//i.test(m.file_url) ? m.file_url : null;
  };

  const openMaterial = async (m: Mat) => {
    if (m.type === "link" && m.file_url) {
      openLink(m.file_url);
      return;
    }
    if (isMaterialFile(m.type) && m.file_url) {
      const vUrl = getFileUrl(m, 'view');
      if (vUrl) { window.open(vUrl, "_blank"); return; }
      if (isOfficeDocument(m.title) && isS3Path(m.file_url)) {
        const t = toast.loading(tri(language, "Подготовка файла...", "Файл дайындалуда...", "Preparing the file..."));
        try {
          const token = await requestMaterialToken(m.file_url, 'creator');
          const proxyUrl = buildProxyUrl(token);
          window.open(`https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(proxyUrl)}`, '_blank');
        } catch (e) {
          toast.error(String(e instanceof Error ? e.message : e));
        } finally {
          toast.dismiss(t);
        }
      }
    }
  };

  const downloadFolder = async (folderId: string) => {
    const urls = downloadMaterialFiles(list, folderId, (material) => getFileUrl(material, 'download'));
    if (!urls.length) {
      toast.info(t("materialsNothingToDownload"));
      return;
    }
    await startMaterialDownloads(urls);
  };

  const startRename = (m: Mat) => { setRenamingId(m.id); setRenameValue(m.title.trim()); };
  const cancelRename = () => { setRenamingId(null); setRenameValue(""); };
  const submitRename = async () => {
    if (!renamingId) return;
    const newTitle = renameValue.trim();
    const current = list.find(material => material.id === renamingId);
    // Nothing to save: just leave editing.
    if ((!newTitle && current?.type !== "text") || newTitle === current?.title.trim()) {
      cancelRename();
      return;
    }
    try {
      await updateMaterial.mutateAsync({ id: renamingId, productId, title: newTitle });
      toast.success(tri(language, "Сохранено", "Сақталды", "Saved"));
      cancelRename();
    } catch {
      toast.error(tri(language, "Ошибка", "Қате", "Something went wrong"));
    }
  };

  const confirmDelete = async () => {
    if (!deletingMat) return;
    try {
      await deleteMaterial.mutateAsync({ id: deletingMat.id, productId, file_url: deletingMat.file_url });
      toast.success(tri(language, "Удалено", "Жойылды", "Deleted"));
      setDeletingMat(null);
    } catch {
      toast.error(tri(language, "Ошибка", "Қате", "Something went wrong"));
    }
  };

  const handleToggleBookmark = (mat: Mat) => {
    const existing = bookmarkIndex.get(mat.id)?.mine?.id ?? null;
    if (existing?.startsWith(PENDING_BOOKMARK_PREFIX)) return;
    toggleBookmark.mutate({ materialId: mat.id, existingId: existing });
  };

  const handleTogglePublic = (mat: Mat) => {
    const mine = bookmarkIndex.get(mat.id)?.mine;
    if (!mine) return;
    togglePublic.mutate({ id: mine.id, isPublic: !mine.is_public });
  };

  const handleBulkPublic = (next: boolean) => {
    bulkSetPublic.mutate({
      // A star that is still being saved has no server id yet.
      ids: myBookmarksInProduct.map((r) => r.id).filter((id) => !id.startsWith(PENDING_BOOKMARK_PREFIX)),
      isPublic: next,
    });
  };

  if (isLoading) {
    return (
      <div className="flex justify-center py-6">
        <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (isTrashSection) {
    return <CreatorTrashList productId={productId} language={language} getIcon={getIcon} />;
  }

  return (
    <div className="space-y-3">
      {/* Гасим нативный drag-over у поисковой строки, чтобы при перетаскивании
          материала не появлялся плюсик-курсор копирования. */}
      <div
        className="flex items-center gap-2"
        onDragOver={(e) => {
          if (draggingId) {
            e.preventDefault();
            e.dataTransfer.dropEffect = "none";
          }
        }}
        onDrop={(e) => {
          if (draggingId) e.preventDefault();
        }}
      >
        <div className="flex-1 min-w-0">
          <MaterialsSearchBar value={query} onChange={setQuery} resultCount={filtered.length} />
        </div>
        {isBookmarksSection && myBookmarksInProduct.length > 0 && (
          <label className="flex h-9 flex-shrink-0 cursor-pointer items-center gap-2 rounded-md border border-input bg-background px-2 text-sm sm:px-3">
            {/* On phones an icon replaces the words, like the sort filter. */}
            <Eye className="h-4 w-4 text-muted-foreground sm:hidden" />
            <span className="hidden whitespace-nowrap sm:inline">{tri(language, "Показывать ученикам", "Оқушыларға көрсету", "Show to students")}</span>
            <Switch className="scale-90" checked={allMyArePublic} onCheckedChange={handleBulkPublic}
              aria-label={tri(language, "Показывать ученикам", "Оқушыларға көрсету", "Show to students")} />
          </label>
        )}
        {!isBookmarksSection && (
        <Select
          value={sortMode}
          onValueChange={(value) => saveSort.mutate(value as MaterialSortMode)}
        >
          {/* On phones the trigger shrinks to icon + arrow; the list it opens is unchanged. */}
          <SelectTrigger
            className="h-9 w-auto flex-shrink-0 gap-1.5 px-2 focus:ring-0 focus:ring-offset-0 focus-visible:bg-muted sm:min-w-[160px] sm:gap-2 sm:px-3"
            aria-label={t("materialsSort")}
          >
            <ArrowUpDown className="w-4 h-4 flex-shrink-0 text-muted-foreground" />
            <div className="hidden min-w-0 truncate sm:block">
              <SelectValue />
            </div>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="newest">{t("sortNewest")}</SelectItem>
            <SelectItem value="oldest">{t("materialsSortOldest")}</SelectItem>
            <SelectItem value="manual">{t("materialsSortManual")}</SelectItem>
          </SelectContent>
        </Select>
        )}
      </div>

      {!isBookmarksSection && !q && (
        <nav className="flex items-center gap-1 text-sm flex-wrap" aria-label="breadcrumb">
          {folderPath.length === 0 ? (
            <span className="inline-flex items-center gap-1 px-2 py-1 text-muted-foreground">
              <Home className="w-3.5 h-3.5" />
              {tri(language, "Главная", "Басты бет", "Home")}
            </span>
          ) : (
          <button
            type="button"
            onClick={() => goToPathIndex(-1)}
            {...makeCrumbDnD("home", null)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-accent text-muted-foreground hover:text-white transition-colors ${dragOverCrumb === "home" ? "bg-accent text-white ring-2 ring-primary" : ""}`}
          >
            <Home className="w-3.5 h-3.5" />
            {tri(language, "Главная", "Басты бет", "Home")}
          </button>
          )}
          {folderPath.length > 0 && folderPath.map((f, i) => (
            <div key={f.id} className="flex items-center gap-1">
              <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" />
              {i === folderPath.length - 1 ? (
                <span
                  {...makeCrumbDnD(f.id, f.id)}
                  className={`px-2 py-1 font-medium truncate max-w-[180px] rounded-md transition-colors ${dragOverCrumb === f.id ? "bg-accent text-white ring-2 ring-primary" : ""}`}
                  title={f.title}
                >
                  {f.title}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => goToPathIndex(i)}
                  {...makeCrumbDnD(f.id, f.id)}
                  className={`px-2 py-1 rounded-md hover:bg-accent text-muted-foreground hover:text-white transition-colors truncate max-w-[180px] ${dragOverCrumb === f.id ? "bg-accent text-white ring-2 ring-primary" : ""}`}
                  title={f.title}
                >
                  {f.title}
                </button>
              )}
            </div>
          ))}
        </nav>
      )}

      {filtered.length === 0 ? (
        <div className="text-center py-6 text-sm text-muted-foreground">
          {q
            ? tri(language, "Ничего не найдено", "Ештеңе табылмады", "No results")
            : isBookmarksSection
              ? tri(language, "Нет помеченных материалов", "Белгіленген материалдар жоқ", "No bookmarked materials")
              : tri(language, "Пока нет материалов", "Әзірге материалдар жоқ", "No materials yet")}
        </div>
      ) : (
        <MaterialList
          items={filtered}
          childrenOf={childrenOf}
          getIcon={getIcon}
          flat={!!q || isBookmarksSection}
          onOpenFolder={openFolder}
          renamingId={renamingId}
          renameValue={renameValue}
          setRenameValue={setRenameValue}
          startRename={startRename}
          submitRename={submitRename}
          cancelRename={cancelRename}
          isSavingRename={updateMaterial.isPending}
          onDelete={(mat) => setDeletingMat(mat)}
          onOpen={openMaterial}
          getFileUrl={getFileUrl}
          language={language}
          onAddInFolder={onAddInFolder}
          draggingId={draggingId}
          dragOverId={dragOverId}
          dropPosition={dropPosition}
          setDraggingId={setDraggingId}
          setDragOverId={setDragOverId}
          setDropPosition={setDropPosition}
          onReorder={reorder}
          isNoop={isNoop}
          draggedParentId={draggedParentId}
          reorderWithinParent={sortMode === "manual" && !isBookmarksSection}
          bookmarkFor={(id) => bookmarkIndex.get(id)}
          onToggleBookmark={handleToggleBookmark}
          onTogglePublic={handleTogglePublic}
          viewerType="creator"
          allFolders={list.filter((m) => m.type === "folder")}
          onMoveToFolder={moveToFolderTop}
          onDownloadFolder={downloadFolder}
        />
      )}

      <Dialog open={!!deletingMat} onOpenChange={(open) => !open && setDeletingMat(null)}>
        <DialogContent hideCloseButton className="max-w-md">
          <DialogTitle className="text-center text-base font-medium leading-relaxed">
            {tri(language, "После удаления материал отправится в корзину", "Жойылған материал себетке жіберіледі", "After deletion, the material will go to the trash")}
          </DialogTitle>
          <div className="flex justify-center">
            <Button variant="destructive" onClick={confirmDelete}>
              {tri(language, "Удалить", "Жою", "Delete")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

const MaterialNode = ({
  material,
  getIcon,
  flat,
  onOpenFolder,
  renamingId,
  renameValue,
  setRenameValue,
  startRename,
  submitRename,
  cancelRename,
  isSavingRename,
  onDelete,
  onOpen,
  getFileUrl,
  language,
  onAddInFolder,
  draggingId,
  dragOverId,
  dropPosition,
  setDraggingId,
  setDragOverId,
  setDropPosition,
  onReorder,
  isNoop,
  draggedParentId,
  reorderWithinParent,
  bookmarkState,
  onToggleBookmark,
  onTogglePublic,
  viewerType,
  allFolders,
  onMoveToFolder,
  onDownloadFolder,
}: {
  material: Mat;
  getIcon: (type: string) => JSX.Element;
  flat: boolean;
  onOpenFolder: (id: string) => void;
  renamingId: string | null;
  renameValue: string;
  setRenameValue: (v: string) => void;
  startRename: (m: Mat) => void;
  submitRename: () => void;
  cancelRename: () => void;
  isSavingRename: boolean;
  onDelete: (m: Mat) => void;
  onOpen: (m: Mat) => void;
  getFileUrl: (m: Mat, action: 'view' | 'download') => string | null;
  language: string;
  onAddInFolder: (folderId: string) => void;
  draggingId: string | null;
  dragOverId: string | null;
  dropPosition: "before" | "after" | "inside" | null;
  setDraggingId: (id: string | null) => void;
  setDragOverId: (id: string | null) => void;
  setDropPosition: (p: "before" | "after" | "inside" | null) => void;
  onReorder: (draggedId: string, targetId: string, position: "before" | "after" | "inside") => void;
  isNoop: (draggedId: string, targetId: string, position: "before" | "after" | "inside") => boolean;
  draggedParentId: string | null;
  reorderWithinParent: boolean;
  bookmarkState: BookmarkState | undefined;
  onToggleBookmark: () => void;
  onTogglePublic: () => void;
  viewerType: "creator";
  allFolders: Mat[];
  onMoveToFolder: (materialId: string, target: string | null) => void;
  onDownloadFolder: (folderId: string) => void;
}) => {
  const isFolder = material.type === "folder";
  const isRenaming = renamingId === material.id;
  const [dialogOpen, setDialogOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const clickTimer = useRef<number>();
  useEffect(() => () => window.clearTimeout(clickTimer.current), []);
  // A click or tap outside the name field ends renaming and saves the new name.
  const renameForm = useRef<HTMLFormElement>(null);
  const pressedOutside = useRef(false);
  useEffect(() => {
    if (!isRenaming) return;
    const outside = (event: PointerEvent) => !renameForm.current?.contains(event.target as Node);
    const down = (event: PointerEvent) => { pressedOutside.current = outside(event); };
    // pointerup, not pointerdown: scrolling on a phone must not end renaming.
    const up = (event: PointerEvent) => {
      const clicked = pressedOutside.current && outside(event);
      pressedOutside.current = false;
      if (clicked && !isSavingRename) submitRename();
    };
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("pointerup", up, true);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("pointerup", up, true);
    };
  });
  const title = materialCardTitle(material);
  const canDownload = isDownloadableMaterial(material);
  const downloadUrl = canDownload ? getFileUrl(material, 'download') : null;
  const copyValue = material.type === "text" ? material.content : material.file_url;
  const isActiveTarget = !!(dragOverId === material.id && draggingId && draggingId !== material.id);
  const positionIsNoop = isActiveTarget && dropPosition
    ? isNoop(draggingId!, material.id, dropPosition)
    : false;
  const showInsideRing = isActiveTarget && dropPosition === "inside" && isFolder && !positionIsNoop;
  const coverUrl = material.cover_url
    ? isS3Path(material.cover_url)
      ? buildS3RedirectUrl(material.cover_url, "creator")
      : (() => {
          const path = parseStoragePath(material.cover_url || "");
          return path ? buildStorageRedirectUrl(path) : null;
        })()
    : null;

  const handleCardClick = () => {
    if (isRenaming) return;
    if (isFolder && !flat) { onOpenFolder(material.id); return; }
    if (material.type === "link" && material.file_url) { openLink(material.file_url); return; }
    if (material.type === "text") { setDialogOpen(true); return; }
    if (!isFolder) onOpen(material);
  };

  const copyToClipboard = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(tri(language, "Скопировано", "Көшірілді", "Copied"));
    } catch {
      toast.error(tri(language, "Ошибка", "Қате", "Something went wrong"));
    }
  };

  const triggerDownload = () => {
    if (!downloadUrl) return;
    const a = document.createElement("a");
    a.href = downloadUrl;
    a.rel = "noopener";
    a.download = material.title || "";
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div>
      <ContextMenu onOpenChange={open => {
        window.clearTimeout(clickTimer.current);
        setMenuOpen(open);
      }}>
        <ContextMenuTrigger asChild disabled={isRenaming}>
        <Card
        data-material-card="true"
        className={`${!isRenaming ? "cursor-pointer hover:bg-muted/70 transition-colors" : ""} ${menuOpen ? "bg-muted" : ""} ${showInsideRing ? "ring-2 ring-primary" : ""} ${draggingId === material.id ? "opacity-50" : ""}`}
        onClick={event => {
          if (isRenaming || menuOpen) return;
          window.clearTimeout(clickTimer.current);
          if (event.detail === 0) handleCardClick();
          else if (event.detail === 1) clickTimer.current = window.setTimeout(handleCardClick, 350);
        }}
        onDoubleClick={event => {
          if (isRenaming || menuOpen) return;
          window.clearTimeout(clickTimer.current);
          event.currentTarget.dispatchEvent(new MouseEvent("contextmenu", {
            bubbles: true, cancelable: true, clientX: event.clientX, clientY: event.clientY,
          }));
        }}
        draggable={!isRenaming && !flat}
        onDragStart={(e) => {
          e.stopPropagation();
          setDraggingId(material.id);
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", material.id);
        }}
        onDragOver={(e) => {
          if (!draggingId || draggingId === material.id) return;
          const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
          const y = e.clientY - rect.top;
          const h = rect.height;
          let pos: "before" | "after" | "inside";
          const suppressInside = isFolder && draggedParentId === material.id;
          if (isFolder && !suppressInside) {
            if (y < h * 0.25) pos = "before";
            else if (y > h * 0.75) pos = "after";
            else pos = "inside";
          } else {
            pos = y < h / 2 ? "before" : "after";
          }
          // В режимах сортировки newest/oldest менять порядок внутри одного
          // родителя нельзя — разрешён только drop «внутрь» папки.
          if (!reorderWithinParent && pos !== "inside") return;
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = "move";
          if (dragOverId !== material.id) setDragOverId(material.id);
          if (dropPosition !== pos) setDropPosition(pos);
        }}
        onDragLeave={(e) => {
          e.stopPropagation();
          // Не сбрасываем состояние: иначе линия моргает при переходе
          // между соседними карточками (через зазор между ними).
          // Состояние перезапишется в onDragOver следующей карточки
          // или очистится в onDrop / onDragEnd.
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          const id = draggingId;
          const pos = dropPosition ?? "after";
          setDragOverId(null);
          setDropPosition(null);
          setDraggingId(null);
          if (id && id !== material.id && !isNoop(id, material.id, pos)) {
            onReorder(id, material.id, pos);
          }
        }}
        onDragEnd={() => {
          setDraggingId(null);
          setDragOverId(null);
          setDropPosition(null);
        }}
      >
        <CardContent className="p-3 flex items-center gap-2">
          {!flat && (
            <GripVertical className="w-4 h-4 text-muted-foreground flex-shrink-0 cursor-grab" />
          )}
          <div className="w-8 h-8 overflow-hidden rounded bg-primary/10 flex items-center justify-center flex-shrink-0">
            {coverUrl ? (
              <img src={coverUrl} alt="" className="h-full w-full object-cover" />
            ) : (
              getIcon(material.type)
            )}
          </div>
          {isRenaming ? (
            <form
              ref={renameForm}
              className="flex min-w-0 flex-1 items-center gap-1"
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => { e.preventDefault(); submitRename(); }}
            >
              <Input
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                autoFocus
                className="h-8 text-sm flex-1 min-w-0"
              />
              <Button type="submit" size="icon" variant="ghost" className="h-8 w-8 min-h-0 flex-shrink-0 hover:bg-primary/15 hover:text-primary" aria-label={tri(language, "Сохранить название", "Атауын сақтау", "Save name")} disabled={isSavingRename}>
                {isSavingRename ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              </Button>
            </form>
          ) : (
            <>
              <div className="min-w-0 flex-1">
                <p className="font-medium text-sm truncate" title={title}>{title}</p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className={materialActionClass}
                title={tri(language, "Переименовать", "Атын өзгерту", "Rename")}
                onClick={(e) => { e.stopPropagation(); startRename(material); }}
              >
                <Pencil className="w-3 h-3" />
              </Button>
              <div className="grid w-[100px] shrink-0 grid-cols-3 items-center gap-0.5 sm:flex sm:w-auto [&_button:hover]:bg-primary/15 [&_button:hover]:text-primary [&_a:hover]:bg-primary/15 [&_a:hover]:text-primary [&_button:hover_svg]:text-primary" onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
                <BookmarkStars
                  viewerType={viewerType}
                  state={bookmarkState}
                  onToggleMine={onToggleBookmark}
                  onTogglePublic={onTogglePublic}
                />
                {isFolder && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className={materialActionClass}
                    title={tri(language, "Скачать все файлы", "Барлық файлдарды жүктеу", "Download all files")}
                    onClick={(e) => { e.stopPropagation(); onDownloadFolder(material.id); }}
                  >
                    <Download className="w-4 h-4" />
                  </Button>
                )}
                {downloadUrl && (
                  <a
                    href={downloadUrl}
                    className={materialActionClass}
                    download
                    title={tri(language, "Скачать", "Жүктеу", "Download")}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Download className="w-4 h-4" />
                  </a>
                )}
                {!isFolder && !canDownload && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className={materialActionClass}
                    title={material.type === "text" ? (tri(language, "Скопировать текст", "Мәтінді көшіру", "Copy text")) : (tri(language, "Скопировать ссылку", "Сілтемені көшіру", "Copy link"))}
                    disabled={!copyValue}
                    onClick={(e) => { e.stopPropagation(); void copyToClipboard(copyValue ?? ""); }}
                  >
                    <Copy className="w-4 h-4" />
                  </Button>
                )}
                {canDownload && !downloadUrl && (
                  <Button variant="ghost" size="icon" className={materialActionClass} disabled title={tri(language, "Скачать", "Жүктеу", "Download")}>
                    <Download className="h-4 w-4" />
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 min-h-0 text-destructive"
                  title={tri(language, "Удалить", "Жою", "Delete")}
                  onClick={() => onDelete(material)}
                >
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
            </>
          )}
        </CardContent>
        </Card>
        </ContextMenuTrigger>
        <ContextMenuContent className="w-max min-w-64 whitespace-nowrap">
          <ContextMenuItem onSelect={() => startRename(material)}>
            <Pencil className="w-4 h-4 mr-2" />
            {tri(language, "Переименовать", "Атын өзгерту", "Rename")}
          </ContextMenuItem>
          <ContextMenuItem onSelect={onToggleBookmark}>
            <Star className={`w-4 h-4 mr-2 ${bookmarkState?.mine ? "text-yellow-500 fill-yellow-500" : ""}`} />
            {bookmarkState?.mine
              ? (tri(language, "Снять пометку", "Белгіні алу", "Remove bookmark"))
              : (tri(language, "Пометить", "Белгілеу", "Bookmark"))}
          </ContextMenuItem>
          <ContextMenuSub>
            <ContextMenuSubTrigger>
              <Folder className="w-4 h-4 mr-2" />
              {tri(language, "Переместить в папку", "Папкаға жылжыту", "Move to folder")}
            </ContextMenuSubTrigger>
            <ContextMenuPortal>
            <ContextMenuSubContent className="w-56 max-w-[var(--radix-context-menu-content-available-width)] max-h-72 overflow-y-auto">
              {(material.parent_id ?? null) !== null && (
                <ContextMenuItem onSelect={() => onMoveToFolder(material.id, null)}>
                  <Home className="w-4 h-4 mr-2" />
                  {tri(language, "Главная", "Басты бет", "Home")}
                </ContextMenuItem>
              )}
              {allFolders
                .filter((f) => f.id !== material.id && f.id !== (material.parent_id ?? null))
                .map((f) => (
                  <ContextMenuItem key={f.id} onSelect={() => onMoveToFolder(material.id, f.id)}>
                    <Folder className="w-4 h-4 mr-2 shrink-0" />
                    <span className="min-w-0 truncate">{f.title}</span>
                  </ContextMenuItem>
                ))}
              {allFolders.filter((f) => f.id !== material.id && f.id !== (material.parent_id ?? null)).length === 0 &&
                (material.parent_id ?? null) === null && (
                  <div className="px-2 py-1.5 text-xs text-muted-foreground">
                    {tri(language, "Нет других папок", "Папкалар жоқ", "No other folders")}
                  </div>
                )}
            </ContextMenuSubContent>
            </ContextMenuPortal>
          </ContextMenuSub>
          {isFolder && (
            <ContextMenuItem onSelect={() => onDownloadFolder(material.id)}>
              <Download className="w-4 h-4 mr-2" />
              {tri(language, "Скачать все файлы", "Барлық файлдарды жүктеу", "Download all files")}
            </ContextMenuItem>
          )}
          {downloadUrl && (
            <ContextMenuItem onSelect={triggerDownload}>
              <Download className="w-4 h-4 mr-2" />
              {tri(language, "Скачать", "Жүктеу", "Download")}
            </ContextMenuItem>
          )}
          {material.type === "link" && material.file_url && (
            <>
              <ContextMenuItem onSelect={() => openLink(material.file_url)}>
                <ExternalLink className="w-4 h-4 mr-2" />
                {tri(language, "Открыть", "Ашу", "Open")}
              </ContextMenuItem>
              <ContextMenuItem onSelect={() => copyToClipboard(material.file_url || "")}>
                <Copy className="w-4 h-4 mr-2" />
                {tri(language, "Скопировать ссылку", "Сілтемені көшіру", "Copy link")}
              </ContextMenuItem>
            </>
          )}
          <ContextMenuSeparator />
          <ContextMenuItem
            onSelect={() => onDelete(material)}
            className="text-destructive focus:text-destructive"
          >
            <Trash2 className="w-4 h-4 mr-2" />
            {tri(language, "Удалить", "Жою", "Delete")}
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
      {material.type === "text" && (
        <TextMaterialDialog material={dialogOpen ? material : null} onClose={() => setDialogOpen(false)} />
      )}
    </div>
  );
};

const TRASH_TTL_DAYS = 30;

const CreatorTrashList = ({
  productId,
  language,
  getIcon,
}: {
  productId: string;
  language: string;
  getIcon: (type: string) => JSX.Element;
}) => {
  const { data: items = [], isLoading } = useDeletedMaterials(productId);
  const { data: liveMaterials = [] } = useProductMaterials(productId, { creatorOnly: true });
  const restore = useRestoreMaterial();
  const permanentDelete = usePermanentlyDeleteMaterial();
  const emptyTrash = useEmptyTrash();
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<{ id: string; title: string; file_url: string | null } | null>(null);
  const [restorePick, setRestorePick] = useState<{ id: string; title: string; missingFolderTitle: string | null } | null>(null);
  const [pickedFolder, setPickedFolder] = useState<string>("__home__");

  const folderMap = useMemo(() => {
    const m = new Map<string, string>();
    liveMaterials.forEach((x) => {
      if (x.type === "folder") m.set(x.id, x.title);
    });
    return m;
  }, [liveMaterials]);

  const liveFolders = useMemo(
    () => liveMaterials.filter((x) => x.type === "folder"),
    [liveMaterials],
  );

  const formatSize = (bytes?: number | null) => {
    if (!bytes || bytes <= 0) return "—";
    const units = ["B", "KB", "MB", "GB"];
    let v = bytes;
    let i = 0;
    while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
    return `${v.toFixed(v >= 10 || i === 0 ? 0 : 1)} ${units[i]}`;
  };

  const homeLabel = tri(language, "Главная", "Басты бет", "Home");

  const handleRestoreClick = (m: typeof items[number]) => {
    const origId = m.original_parent_id ?? null;
    const origExists = origId ? folderMap.has(origId) : true; // null = home, always exists
    if (origExists) {
      const target = origId ? folderMap.get(origId)! : homeLabel;
      restore.mutate(
        { id: m.id, productId },
        {
          onSuccess: () =>
            toast.success(
              tri(language, `Восстановлено в "${target}"`, `"${target}" қалтасына қалпына келтірілді`, `Restored to "${target}"`),
            ),
          onError: () => toast.error(tri(language, "Ошибка", "Қате", "Something went wrong")),
        },
      );
    } else {
      setPickedFolder("__home__");
      setRestorePick({
        id: m.id,
        title: m.title,
        missingFolderTitle: null, // folder title is gone, only id was stored
      });
    }
  };

  const daysLeft = (deletedAt: string | null) => {
    if (!deletedAt) return TRASH_TTL_DAYS;
    const ms = new Date(deletedAt).getTime() + TRASH_TTL_DAYS * 86400_000 - Date.now();
    return Math.max(0, Math.ceil(ms / 86400_000));
  };

  if (isLoading) {
    return (
      <div className="flex justify-center py-6">
        <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Trash2 className="w-4 h-4" />
          <span>
            {tri(language, `Корзина — удаляется навсегда через 30 дней`, `Себет — 30 күннен кейін мәңгілікке жойылады`, "Trash — deleted forever after 30 days")}
          </span>
        </div>
        {items.length > 0 && (
          <Button
            size="sm"
            variant="outline"
            className="h-9 min-h-0 text-destructive hover:bg-destructive/10 hover:text-destructive active:bg-destructive/15"
            onClick={() => setConfirmEmpty(true)}
          >
            <Trash2 className="w-4 h-4 mr-1" />
            {tri(language, "Очистить", "Тазалау", "Empty")}
          </Button>
        )}
      </div>

      {items.length === 0 ? (
        <div className="text-center py-10 text-sm text-muted-foreground">
          {tri(language, "Корзина пуста", "Себет бос", "Trash is empty")}
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {items.map((m) => {
            const left = daysLeft(m.deleted_at as string | null);
            const isCritical = left <= 5;
            return (
              <Card key={m.id}>
                <CardContent className="flex items-center gap-3 p-3">
                  <div className="w-8 h-8 rounded-md bg-muted flex items-center justify-center flex-shrink-0">
                    {getIcon(m.type)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-sm truncate">{m.title}</div>
                    <div className="text-xs text-muted-foreground flex flex-wrap gap-x-2 gap-y-0.5">
                      <span>
                        {tri(language, "Удалено", "Жойылған", "Deleted")}:{" "}
                        {m.deleted_at
                          ? new Date(m.deleted_at).toLocaleDateString(
                              tri(language, "ru-RU", "kk-KZ", "en-GB"),
                            )
                          : "—"}
                      </span>
                      <span>
                        {tri(language, "Папка", "Қалта", "Folder")}:{" "}
                        {m.original_parent_id
                          ? folderMap.get(m.original_parent_id) ??
                            (tri(language, "(удалена)", "(жойылған)", "(deleted)"))
                          : homeLabel}
                      </span>
                      {m.type === "file" && (
                        <span>
                          {tri(language, "Размер", "Өлшемі", "Size")}: {formatSize(m.file_size)}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-col items-center px-2 flex-shrink-0">
                    <span className="text-[10px] uppercase tracking-wide text-muted-foreground leading-none">
                      {tri(language, "осталось", "қалды", "left")}
                    </span>
                    <span className={`text-lg font-bold leading-tight ${isCritical ? "text-destructive" : "text-orange-500"}`}>
                      {left}
                    </span>
                    <span className="text-[10px] text-muted-foreground leading-none">
                      {tri(language, "дн.", "күн", "days")}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    <Button
                      size="icon"
                      variant="ghost"
                      title={tri(language, "Восстановить", "Қалпына келтіру", "Restore")}
                      onClick={() => handleRestoreClick(m)}
                      disabled={restore.isPending}
                    >
                      <RotateCcw className="w-4 h-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="text-destructive hover:bg-destructive/10 hover:text-destructive active:bg-destructive/15"
                      title={tri(language, "Удалить навсегда", "Мәңгілікке жою", "Delete forever")}
                      onClick={() => setConfirmDelete({ id: m.id, title: m.title, file_url: m.file_url ?? null })}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <AlertDialog open={confirmEmpty} onOpenChange={(o) => !o && setConfirmEmpty(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {tri(language, "Очистить корзину?", "Себетті тазалау?", "Empty the trash?")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {tri(language, "Все материалы будут удалены навсегда. Это действие нельзя отменить.", "Барлық материалдар мәңгілікке жойылады. Бұл әрекетті болдырмау мүмкін емес.", "All materials will be deleted forever. This cannot be undone.")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tri(language, "Отмена", "Болдырмау", "Cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/85 active:bg-destructive/15 active:text-destructive"
              onClick={() => {
                emptyTrash.mutate(
                  { productId },
                  {
                    onSuccess: () => {
                      toast.success(tri(language, "Корзина очищена", "Себет тазаланды", "Trash emptied"));
                      setConfirmEmpty(false);
                    },
                    onError: () => toast.error(tri(language, "Ошибка", "Қате", "Something went wrong")),
                  },
                );
              }}
            >
              {tri(language, "Очистить", "Тазалау", "Empty")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!confirmDelete} onOpenChange={(o) => !o && setConfirmDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {tri(language, "Удалить навсегда?", "Мәңгілікке жою керек пе?", "Delete forever?")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {tri(language, `"${confirmDelete?.title}" будет удалён навсегда.`, `"${confirmDelete?.title}" мәңгілікке жойылады.`, `"${confirmDelete?.title}" will be deleted forever.`)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tri(language, "Отмена", "Болдырмау", "Cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/85 active:bg-destructive/15 active:text-destructive"
              onClick={() => {
                if (!confirmDelete) return;
                permanentDelete.mutate(
                  { id: confirmDelete.id, productId, file_url: confirmDelete.file_url },
                  {
                    onSuccess: () => {
                      toast.success(tri(language, "Удалено", "Жойылды", "Deleted"));
                      setConfirmDelete(null);
                    },
                    onError: () => toast.error(tri(language, "Ошибка", "Қате", "Something went wrong")),
                  },
                );
              }}
            >
              {tri(language, "Удалить", "Жою", "Delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!restorePick} onOpenChange={(o) => !o && setRestorePick(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {tri(language, "Восстановить материал", "Қалпына келтіру", "Restore material")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {tri(language, "Папка была удалена. Файл будет восстановлен в Главную, либо можете выбрать в какую папку хотите.", "Қалта жойылған. Файл басты бетке қалпына келтіріледі немесе басқа қалтаны таңдай аласыз.", "The folder was deleted. The file will be restored to Home, or you can choose another folder.")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="py-2">
            <Select value={pickedFolder} onValueChange={setPickedFolder}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__home__">
                  <span className="inline-flex items-center gap-2">
                    <Home className="w-4 h-4" />
                    {homeLabel}
                  </span>
                </SelectItem>
                {liveFolders.map((f) => (
                  <SelectItem key={f.id} value={f.id}>
                    <span className="inline-flex items-center gap-2">
                      <Folder className="w-4 h-4" />
                      {f.title}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>{tri(language, "Отмена", "Болдырмау", "Cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!restorePick) return;
                const target = pickedFolder === "__home__" ? null : pickedFolder;
                restore.mutate(
                  { id: restorePick.id, productId, targetParentId: target },
                  {
                    onSuccess: () => {
                      const name =
                        target ? folderMap.get(target) ?? "—" : homeLabel;
                      toast.success(
                        tri(language, `Восстановлено в "${name}"`, `"${name}" қалтасына қалпына келтірілді`, `Restored to "${name}"`),
                      );
                      setRestorePick(null);
                    },
                    onError: () => toast.error(tri(language, "Ошибка", "Қате", "Something went wrong")),
                  },
                );
              }}
            >
              {tri(language, "Восстановить", "Қалпына келтіру", "Restore")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};
// ============================================================
// Storage view — creator-only. Shows total bytes used across all
// of the creator's products with a quota progress bar and a list
// of all files sorted by size. Read-only: names + sizes only,
// no open/download. Includes a "refresh sizes" backfill action.
// ============================================================

const STORAGE_QUOTA_BYTES = 10 * 1024 * 1024 * 1024; // 10 GB

const CreatorStorageList = ({ creatorName }: { creatorName: string }) => {
  const { language } = useLanguage();
  const { data: files = [], isLoading, refetch } = useAllCreatorMaterials(creatorName);
  const [sortDir, setSortDir] = useState<"desc" | "asc">("desc");
  const [refreshing, setRefreshing] = useState(false);
  const [view, setView] = useState<"files" | "folders">("files");
  const autoRefreshStarted = useRef(false);

  // Split by type
  const fileItems = useMemo(
    () => files.filter((f) => f.type === "file" || f.type === "link"),
    [files],
  );
  const folderItems = useMemo(
    () => files.filter((f) => f.type === "folder"),
    [files],
  );

  // Compute recursive folder size: sum of all descendant file sizes.
  const folderSizes = useMemo(() => calculateMaterialFolderSizes(files), [files]);

  const sortedFiles = useMemo(() => {
    const arr = [...fileItems];
    arr.sort((a, b) => {
      const av = a.file_size ?? -1;
      const bv = b.file_size ?? -1;
      return sortDir === "desc" ? bv - av : av - bv;
    });
    return arr;
  }, [fileItems, sortDir]);

  const sortedFolders = useMemo(() => {
    const arr = [...folderItems];
    arr.sort((a, b) => {
      const av = folderSizes.get(a.id) ?? 0;
      const bv = folderSizes.get(b.id) ?? 0;
      return sortDir === "desc" ? bv - av : av - bv;
    });
    return arr;
  }, [folderItems, folderSizes, sortDir]);

  const totalBytes = useMemo(
    () => fileItems.reduce((s, f) => s + (f.file_size ?? 0), 0),
    [fileItems],
  );
  const missingCount = useMemo(
    () => fileItems.filter((f) => f.type === "file" && f.file_size == null).length,
    [fileItems],
  );
  const pct = Math.min(100, Math.round((totalBytes / STORAGE_QUOTA_BYTES) * 100));

  const handleRefreshSizes = useCallback(async (showToast = true) => {
    const token = localStorage.getItem("creator_token") || "";
    const name = localStorage.getItem("creator_name") || creatorName;
    if (!token || !name) {
      if (showToast) toast.error(tri(language, "Требуется вход", "Авторизация қажет", "Please sign in"));
      return;
    }
    setRefreshing(true);
    try {
      const { data, error } = await supabase.functions.invoke(
        "material-file-sizes",
        { body: { token, creatorName: name } },
      );
      if (error) throw error;
      const updated = (data as { updated?: number } | null)?.updated ?? 0;
      if (showToast) {
        toast.success(
          tri(language, `Обновлено: ${updated}`, `Жаңартылды: ${updated}`, `Updated: ${updated}`),
        );
      }
      await refetch();
    } catch (e) {
      console.error(e);
      if (showToast) toast.error(tri(language, "Ошибка", "Қате", "Something went wrong"));
    } finally {
      setRefreshing(false);
    }
  }, [creatorName, language, refetch]);

  useEffect(() => {
    if (missingCount === 0 || autoRefreshStarted.current) return;
    autoRefreshStarted.current = true;
    void handleRefreshSizes(false);
  }, [handleRefreshSizes, missingCount]);

  if (isLoading) {
    return (
      <div className="flex justify-center py-6">
        <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2">
              <HardDrive className="w-5 h-5 text-accent" />
              <div className="font-medium">
                {tri(language, "Хранилище", "Қойма", "Storage")}
              </div>
            </div>
            <div className="text-sm tabular-nums">
              <span className="font-semibold">{formatMaterialBytes(totalBytes)}</span>
              <span className="text-muted-foreground">
                {" "}/ {formatMaterialBytes(STORAGE_QUOTA_BYTES)} ({pct}%)
              </span>
            </div>
          </div>
          <Progress value={pct} className="h-2" />
          {missingCount > 0 && (
            <div className="flex items-center justify-between gap-3 flex-wrap text-xs text-muted-foreground">
              <span>
                {tri(language, `У ${missingCount} файлов размер не определён`, `${missingCount} файлдың өлшемі белгісіз`, `Files with unknown size: ${missingCount}`)}
              </span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void handleRefreshSizes(true)}
                disabled={refreshing}
                className="gap-2"
              >
                {refreshing ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <RefreshCw className="w-4 h-4" />
                )}
                {tri(language, "Пересчитать размеры", "Өлшемдерді есептеу", "Recalculate sizes")}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="flex items-center justify-between gap-2">
        <div className="text-sm text-muted-foreground">
          {view === "files"
            ? tri(language, `Всего файлов: ${fileItems.length}`, `Барлық файл: ${fileItems.length}`, `Total files: ${fileItems.length}`)
            : tri(language, `Всего папок: ${folderItems.length}`, `Барлық қалта: ${folderItems.length}`, `Total folders: ${folderItems.length}`)}
        </div>
        <Button
          size="sm"
          variant="outline"
          className="gap-2"
          onClick={() => setSortDir((d) => (d === "desc" ? "asc" : "desc"))}
        >
          <ArrowUpDown className="w-4 h-4" />
          {sortDir === "desc"
            ? tri(language, "От большего к меньшему", "Үлкеннен кішіге", "Largest first")
            : tri(language, "От меньшего к большему", "Кішіден үлкенге", "Smallest first")}
        </Button>
      </div>

      <div className="inline-flex rounded-lg border p-0.5 bg-muted/40 w-fit">
        <button
          type="button"
          onClick={() => setView("files")}
          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
            view === "files"
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {tri(language, "Файлы", "Файлдар", "Files")}
        </button>
        <button
          type="button"
          onClick={() => setView("folders")}
          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
            view === "folders"
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {tri(language, "Папки", "Қалталар", "Folders")}
        </button>
      </div>

      {view === "folders" && (
        sortedFolders.length === 0 ? (
          <div className="text-center py-10 text-sm text-muted-foreground">
            {tri(language, "Нет папок", "Қалталар жоқ", "No folders")}
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            {sortedFolders.map((f) => {
            const size = folderSizes.get(f.id) ?? 0;
            return (
              <Card key={f.id} className="opacity-90">
                <CardContent className="flex items-center gap-3 p-3">
                  <div className="w-8 h-8 rounded-md bg-muted flex items-center justify-center flex-shrink-0">
                    <Folder className="w-4 h-4 text-muted-foreground" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium truncate">{f.title}</div>
                  </div>
                  <div className="text-sm tabular-nums font-medium text-muted-foreground flex-shrink-0">
                    {formatMaterialBytes(size)}
                  </div>
                </CardContent>
              </Card>
            );
            })}
          </div>
        )
      )}

      {view === "files" && (
        sortedFiles.length === 0 ? (
          <div className="text-center py-10 text-sm text-muted-foreground">
            {tri(language, "Нет файлов", "Файлдар жоқ", "No files")}
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            {sortedFiles.map((f) => (
            <Card key={f.id}>
              <CardContent className="flex items-center gap-3 p-3">
                <div className="w-8 h-8 rounded-md bg-muted flex items-center justify-center flex-shrink-0">
                  {f.type === "link" ? (
                    <LinkIcon className="w-4 h-4 text-muted-foreground" />
                  ) : (
                    <FileText className="w-4 h-4 text-muted-foreground" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium truncate">{f.title}</div>
                </div>
                <div className="text-sm tabular-nums font-medium text-muted-foreground flex-shrink-0">
                  {f.type === "link" ? formatMaterialBytes(0) : f.file_size == null ? (tri(language, "Размер недоступен", "Өлшемі белгісіз", "Size unavailable")) : formatMaterialBytes(f.file_size)}
                </div>
              </CardContent>
            </Card>
            ))}
          </div>
        )
      )}
    </div>
  );
};
