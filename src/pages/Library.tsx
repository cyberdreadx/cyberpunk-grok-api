import React, { useState, useCallback, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { Image, Film, ArrowLeft, Link2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import CyberLayout from "@/components/CyberLayout";
import MobileBottomNav from "@/components/MobileBottomNav";
import MobileCreditsPill from "@/components/MobileCreditsPill";
import StoreOverlay from "@/components/StoreOverlay";
import PreferencesDialog from "@/components/PreferencesDialog";
import GlitchText from "@/components/GlitchText";
import ResultsGrid, { FOLDER_PINS_CHANGED, folderHasPin } from "@/components/ResultsGrid";
import HowToUseDialog from "@/components/HowToUseDialog";
import ChangelogDialog from "@/components/ChangelogDialog";
import LegalDialog from "@/components/LegalDialog";
import ShareLinksManager from "@/components/ShareLinksManager";
import { useAuth } from "@/hooks/useAuth";
import { useFolders } from "@/hooks/useFolders";
import { useToast } from "@/hooks/use-toast";
import {
  loadResults,
  deleteStoredResult,
  clearStoredResults,
} from "@/lib/storage";
import { Skeleton } from "@/components/ui/skeleton";
import type { GrokResult } from "@/hooks/useGrokApi";

const Library: React.FC = () => {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const auth = useAuth();
  const { toast } = useToast();
  const foldersHook = useFolders();

  const [results, setResults] = useState<GrokResult[]>([]);
  const [loading, setLoading] = useState(true);
  const revokeAllRef = useRef<(() => void) | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | "image" | "video">("all");

  // Dialog states
  const [guideOpen, setGuideOpen] = useState(false);
  const [storeOpen, setStoreOpen] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [changelogOpen, setChangelogOpen] = useState(false);
  const [tosOpen, setTosOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [shareLinksOpen, setShareLinksOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { results: loaded, revokeAll } = await loadResults();
      if (!cancelled) {
        revokeAllRef.current = revokeAll;
        setResults(loaded);
        setLoading(false);
      } else {
        revokeAll();
      }
    })();
    return () => {
      cancelled = true;
      revokeAllRef.current?.();
    };
  }, []);

  const deleteResult = useCallback(async (id: string) => {
    setResults(prev => prev.filter(r => r.id !== id));
    import("@/lib/shareLinks").then(({ revokeSharesForResults }) => revokeSharesForResults([id])).catch(() => {});
    try {
      const { urls } = await deleteStoredResult(id);
      import("@/lib/remotePurge").then(({ purgeRemoteUrls }) => purgeRemoteUrls(urls)).catch(() => {});
    } catch (e) { console.error("[library] delete failed:", e); }
  }, []);

  const clearResults = useCallback(async () => {
    setResults(prev => {
      const ids = prev.map(r => r.id);
      if (ids.length > 0) {
        import("@/lib/shareLinks").then(({ revokeSharesForResults }) => revokeSharesForResults(ids)).catch(() => {});
      }
      return [];
    });
    revokeAllRef.current?.();
    revokeAllRef.current = null;
    try {
      const { urls } = await clearStoredResults();
      import("@/lib/remotePurge").then(({ purgeRemoteUrls }) => purgeRemoteUrls(urls)).catch(() => {});
    } catch (e) { console.error("[library] clear failed:", e); }
  }, []);

  const updateResultFolder = useCallback((resultId: string, folderId: string | null) => {
    setResults(prev => prev.map(r => r.id === resultId ? { ...r, folderId } : r));
  }, []);

  const handleMoveToFolder = useCallback(async (resultId: string, folderId: string | null) => {
    try {
      await foldersHook.moveToFolder(resultId, folderId);
      updateResultFolder(resultId, folderId);
    } catch {
      toast({ title: t("common.error"), description: t("library.folderError"), variant: "destructive" });
    }
  }, [foldersHook, updateResultFolder, toast]);

  const handleBulkMoveToFolder = useCallback(async (ids: string[], folderId: string | null) => {
    try {
      await foldersHook.bulkMoveToFolder(ids, folderId);
      for (const id of ids) updateResultFolder(id, folderId);
    } catch {
      toast({ title: t("common.error"), description: t("library.folderErrorBulk"), variant: "destructive" });
    }
  }, [foldersHook, updateResultFolder, toast]);

  const handleBulkDelete = useCallback(async (ids: string[]) => {
    try {
      await foldersHook.bulkDelete(ids);
      for (const id of ids) deleteResult(id);
    } catch {
      toast({ title: t("common.error"), description: t("library.deleteError"), variant: "destructive" });
    }
  }, [foldersHook, deleteResult, toast]);

  const handleEmptyTrash = useCallback(async () => {
    try {
      const deletedIds = await foldersHook.emptyTrashFolder();
      for (const id of deletedIds) deleteResult(id);
    } catch {
      toast({ title: t("common.error"), description: t("library.trashError"), variant: "destructive" });
    }
  }, [foldersHook, deleteResult, toast]);

  const handleEditImage = useCallback((imageUrl: string) => {
    sessionStorage.setItem("library-edit-image", imageUrl);
    navigate("/create?action=edit");
  }, [navigate]);

  const handleAnimateImage = useCallback((imageUrl: string) => {
    sessionStorage.setItem("library-animate-image", imageUrl);
    navigate("/create?action=animate");
  }, [navigate]);

  // Filter results by search query and type
  const displayResults = React.useMemo(() => {
    let filtered = results;
    if (typeFilter !== "all") {
      filtered = filtered.filter(r => r.type === typeFilter);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      filtered = filtered.filter(r => r.revised_prompt?.toLowerCase().includes(q));
    }
    return filtered;
  }, [results, typeFilter, searchQuery]);

  // Stats — like the ALL view, these leave out the trash and anything in a
  // locked folder (PIN-protected or in the vault), so the totals do not give
  // away how much is hidden. PINs live in localStorage; the event re-renders
  // this page when one is set or removed.
  const [, bumpPins] = useState(0);
  useEffect(() => {
    const onPins = () => bumpPins((n) => n + 1);
    window.addEventListener(FOLDER_PINS_CHANGED, onPins);
    return () => window.removeEventListener(FOLDER_PINS_CHANGED, onPins);
  }, []);
  const lockedFolderIds = new Set(
    foldersHook.folders.filter((f) => f.hidden || folderHasPin(f.id)).map((f) => f.id),
  );
  const counted = results.filter(r => r.folderId !== "__trash" && !(r.folderId && lockedFolderIds.has(r.folderId)));
  const totalImages = counted.filter(r => r.type === "image").length;
  const totalVideos = counted.filter(r => r.type === "video").length;
  const totalFolders = foldersHook.folders.length;

  return (
    <CyberLayout ownBottomNav onOpenStore={() => setStoreOpen(true)}>
      <div className="max-w-6xl mx-auto px-4 pt-4 sm:pb-8 space-y-4" style={{ paddingBottom: 'calc(80px + env(safe-area-inset-bottom, 0px))' }}>
        {/* Summary row. The page title lives in the app bar now; this used to
            repeat it with a back button and a "$ ls -la" line. */}
        <div className="flex items-center gap-2 flex-wrap text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-1.5"><Image className="w-4 h-4 text-primary/70" /><b className="font-semibold text-foreground tabular-nums">{totalImages}</b> {t("library.images").toLowerCase()}</span>
          <span aria-hidden className="text-border">·</span>
          <span className="inline-flex items-center gap-1.5"><Film className="w-4 h-4 text-secondary/70" /><b className="font-semibold text-foreground tabular-nums">{totalVideos}</b> {t("library.videos").toLowerCase()}</span>
          <span aria-hidden className="text-border">·</span>
          <span className="inline-flex items-center gap-1.5"><b className="font-semibold text-foreground tabular-nums">{totalFolders}</b> {t("library.folders").toLowerCase()}</span>
          {auth.isAuthenticated && (
            <button
              onClick={() => setShareLinksOpen(true)}
              className="ms-auto inline-flex items-center gap-1.5 h-8 px-3 rounded-full border border-border/50 text-foreground/80 hover:border-primary/40 hover:text-primary transition-colors"
            >
              <Link2 className="w-4 h-4" /> Share links
            </button>
          )}
        </div>

        {/* Loading state */}
        {loading ? (
          <div className="space-y-4">
            {/* Folder bar skeleton */}
            <div className="flex items-center gap-2 overflow-hidden">
              {[80, 96, 72, 88, 64].map((w, i) => (
                <Skeleton
                  key={i}
                  className="h-7 rounded border border-border/30 bg-muted/30 flex-shrink-0"
                  style={{ width: w }}
                />
              ))}
            </div>
            {/* Grid skeleton */}
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="space-y-1.5">
                  <Skeleton
                    className="w-full rounded border border-border/20 bg-muted/20"
                    style={{ aspectRatio: "1 / 1" }}
                  />
                  <Skeleton className="h-2.5 w-3/4 bg-muted/20 rounded" />
                  <Skeleton className="h-2 w-1/2 bg-muted/15 rounded" />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <ResultsGrid
            results={displayResults}
            isLoading={false}
            onClear={clearResults}
            onDelete={deleteResult}
            onEditImage={handleEditImage}
            onAnimateImage={handleAnimateImage}
            folders={foldersHook.folders}
            selectedFilter={foldersHook.selectedFilter}
            onSelectFilter={foldersHook.selectFilter}
            onCreateFolder={foldersHook.createFolder}
            onRenameFolder={foldersHook.renameFolder}
            onDeleteFolder={foldersHook.deleteFolder}
            onToggleFolderHidden={foldersHook.toggleFolderHidden}
            onMoveToFolder={handleMoveToFolder}
            onBulkMoveToFolder={handleBulkMoveToFolder}
            onBulkDelete={handleBulkDelete}
            onEmptyTrash={handleEmptyTrash}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            typeFilter={typeFilter}
            onTypeFilterChange={setTypeFilter}
          />
        )}
      </div>


      {/* Mobile bottom navigation */}
      <MobileBottomNav
        isAuthenticated={auth.isAuthenticated}
        onOpenStore={() => setStoreOpen(true)}
        onOpenGuide={() => setGuideOpen(true)}
        onOpenChangelog={() => setChangelogOpen(true)}
        onOpenTos={() => setTosOpen(true)}
        onOpenPrivacy={() => setPrivacyOpen(true)}
        onOpenSettings={() => setPrefsOpen(true)}
      />
      <StoreOverlay open={storeOpen} onOpenChange={setStoreOpen} />
      <PreferencesDialog open={prefsOpen} onOpenChange={setPrefsOpen} />

      {/* Dialogs */}
      <HowToUseDialog open={guideOpen} onOpenChange={setGuideOpen} />
      <ChangelogDialog open={changelogOpen} onOpenChange={setChangelogOpen} />
      <LegalDialog type="tos" open={tosOpen} onOpenChange={setTosOpen} />
      <LegalDialog type="privacy" open={privacyOpen} onOpenChange={setPrivacyOpen} />
      <ShareLinksManager open={shareLinksOpen} onOpenChange={setShareLinksOpen} />

    </CyberLayout>
  );
};

export default Library;
