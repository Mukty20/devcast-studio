import { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  CheckCircle2,
  Cloud,
  CloudOff,
  Copy,
  Download,
  Film,
  FolderOpen,
  HardDrive,
  Loader2,
  LogIn,
  LogOut,
  Play,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { SavedVideoRecord } from '../types/studio';
import { loadProjectVideoBlob } from '../services/libraryService';

interface VideoLibraryProps {
  user: User | null;
  authReady: boolean;
  isSyncing: boolean;
  syncError: string | null;
  records: SavedVideoRecord[];
  activeProjectId: string;
  openProjectIds: string[];
  onSignIn: () => void;
  onSignOut: () => void;
  onRefresh: () => void;
  onNewVideo: () => void;
  onSaveCurrentDraft: () => void;
  onOpenRecord: (record: SavedVideoRecord) => void;
  onDuplicateRecord: (record: SavedVideoRecord) => void;
  onDeleteRecord: (record: SavedVideoRecord) => void;
  onExportRecord: (record: SavedVideoRecord) => void;
}

function formatRelativeTime(ms: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return new Date(ms).toLocaleDateString();
}

export function VideoLibrary({
  user,
  authReady,
  isSyncing,
  syncError,
  records,
  activeProjectId,
  openProjectIds,
  onSignIn,
  onSignOut,
  onRefresh,
  onNewVideo,
  onSaveCurrentDraft,
  onOpenRecord,
  onDuplicateRecord,
  onDeleteRecord,
  onExportRecord,
}: VideoLibraryProps) {
  const [filter, setFilter] = useState<'all' | 'draft' | 'completed'>('all');
  const [search, setSearch] = useState('');
  const [previewVideo, setPreviewVideo] = useState<{ title: string; url: string; ext: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((rec) => {
      if (filter !== 'all' && rec.status !== filter) return false;
      if (!q) return true;
      return (
        rec.title.toLowerCase().includes(q) ||
        rec.project.rawInput.toLowerCase().includes(q) ||
        rec.project.metadata.tags.toLowerCase().includes(q)
      );
    });
  }, [records, filter, search]);

  const counts = useMemo(() => {
    const drafts = records.filter((r) => r.status === 'draft').length;
    const completed = records.filter((r) => r.status === 'completed').length;
    return { all: records.length, drafts, completed };
  }, [records]);

  async function handlePlayCachedVideo(record: SavedVideoRecord) {
    setBusyId(record.id);
    setFeedback(null);
    try {
      const blob = await loadProjectVideoBlob(record.id);
      if (!blob) {
        setFeedback(
          'This video’s scenes are saved, but its rendered MP4 is not cached on this device yet. Open it to re-export in one click.',
        );
        return;
      }
      if (previewVideo?.url) URL.revokeObjectURL(previewVideo.url);
      const url = URL.createObjectURL(blob);
      setPreviewVideo({
        title: record.title,
        url,
        ext: (record.lastExportExt || 'mp4').toUpperCase(),
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleDownloadCachedVideo(record: SavedVideoRecord) {
    setBusyId(record.id);
    setFeedback(null);
    try {
      const blob = await loadProjectVideoBlob(record.id);
      if (!blob) {
        setFeedback(
          'No cached MP4 on this device yet. Opening project so you can re-export immediately.',
        );
        onExportRecord(record);
        return;
      }
      const ext = record.lastExportExt || (blob.type.includes('webm') ? 'webm' : 'mp4');
      const safeName = record.title.replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 48) || 'devcast-video';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${safeName}.${ext}`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
      setFeedback(`Downloaded ${safeName}.${ext}.`);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      {/* Cloud Sync Account Card */}
      <div className="rounded-xl border border-[#232c3b] bg-[#11161f] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          {user?.photoURL ? (
            <img
              src={user.photoURL}
              alt={user.displayName || 'Account avatar'}
              className="w-10 h-10 rounded-full border border-[#313d50] shrink-0 object-cover"
              referrerPolicy="no-referrer"
            />
          ) : (
            <div className="w-10 h-10 rounded-full border border-[#313d50] bg-[#171e2a] flex items-center justify-center shrink-0">
              {user ? (
                <Cloud className="w-4 h-4 text-emerald-400" />
              ) : (
                <CloudOff className="w-4 h-4 text-[#94a3b8]" />
              )}
            </div>
          )}

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-[#f1f5f9] truncate">
                {user ? user.displayName || 'Cloud Library Connected' : 'Cloud Video Library'}
              </h2>
              {user ? (
                <span className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-mono text-emerald-300">
                  <CheckCircle2 className="w-3 h-3" /> Cloud Synced
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded border border-[#313d50] bg-[#171e2a] px-1.5 py-0.5 text-[10px] font-mono text-[#94a3b8]">
                  <HardDrive className="w-3 h-3" /> Local Device
                </span>
              )}
            </div>
            <p className="text-xs text-[#94a3b8] leading-relaxed mt-0.5">
              {user
                ? `${user.email} · Drafts & completed video plans sync across devices. Exported MP4 files cache locally for instant replay.`
                : 'Sign in with Google to save ideas, unfinished drafts, and completed video plans to private cloud storage.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {!authReady ? (
            <span className="inline-flex items-center gap-1.5 text-xs text-[#94a3b8]">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Checking account...
            </span>
          ) : user ? (
            <>
              <button
                type="button"
                onClick={onRefresh}
                disabled={isSyncing}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-[#232c3b] bg-[#0a0e14] px-3 py-1.5 text-xs font-medium text-[#cbd5e1] hover:text-white cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              <button
                type="button"
                onClick={onSignOut}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-[#232c3b] bg-[#0a0e14] px-3 py-1.5 text-xs font-medium text-[#cbd5e1] hover:text-rose-300 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="min-h-[40px] inline-flex items-center gap-2 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#60a5fa] cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              Sign in with Google
            </button>
          )}
        </div>
      </div>

      {/* Actions, Search & Filters */}
      <div className="rounded-xl border border-[#232c3b] bg-[#11161f] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onNewVideo}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-zinc-100 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-white cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New Video
            </button>
            <button
              type="button"
              onClick={onSaveCurrentDraft}
              disabled={isSyncing}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-[#3b82f6]/45 bg-[#3b82f6]/15 px-3.5 py-2 text-xs font-semibold text-[#dbeafe] hover:bg-[#60a5fa]/25 cursor-pointer disabled:opacity-50"
            >
              {isSyncing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              Save Current as Draft
            </button>
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-[#232c3b] bg-[#0a0e14] p-1">
            {([
              { id: 'all', label: `All (${counts.all})` },
              { id: 'draft', label: `Drafts (${counts.drafts})` },
              { id: 'completed', label: `Done (${counts.completed})` },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`min-h-[32px] px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap transition-colors ${
                  filter === tab.id
                    ? 'bg-[#3b82f6] text-white'
                    : 'text-[#94a3b8] hover:text-[#e2e8f0]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-[#64748b] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search saved titles, scripts, or hashtags..."
            className="w-full rounded-lg border border-[#232c3b] bg-[#0a0e14] pl-9 pr-3 py-2 text-sm sm:text-xs text-[#f1f5f9] placeholder:text-[#64748b] focus:outline-none focus:border-[#3b82f6]"
          />
        </div>

        {syncError && (
          <p className="text-xs text-rose-400 leading-relaxed">{syncError}</p>
        )}
        {feedback && (
          <p className="text-xs text-emerald-300 leading-relaxed">{feedback}</p>
        )}
      </div>

      {/* Inline Cached MP4 Player */}
      {previewVideo && (
        <div className="rounded-xl border border-[#3b82f6]/45 bg-[#11161f] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#f1f5f9] truncate">
                {previewVideo.title} ({previewVideo.ext})
              </p>
              <p className="text-[11px] text-[#64748b]">Playing cached video from this device</p>
            </div>
            <button
              type="button"
              onClick={() => {
                URL.revokeObjectURL(previewVideo.url);
                setPreviewVideo(null);
              }}
              aria-label="Close video preview"
              className="w-8 h-8 rounded-lg border border-[#232c3b] bg-[#0a0e14] flex items-center justify-center text-[#94a3b8] hover:text-white cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <video
            src={previewVideo.url}
            controls
            playsInline
            className="w-full max-w-[280px] aspect-9/16 mx-auto rounded-lg border border-[#232c3b] bg-black"
          />
        </div>
      )}

      {/* Project Cards */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#232c3b] bg-[#11161f] p-8 text-center space-y-2">
          <Film className="w-7 h-7 text-[#475569] mx-auto" />
          <p className="text-sm font-medium text-[#cbd5e1]">
            {records.length === 0 ? 'No saved videos yet' : 'No videos match your filter'}
          </p>
          <p className="text-xs text-[#64748b] max-w-sm mx-auto leading-relaxed">
            Tap &ldquo;Save Current as Draft&rdquo; to store this idea, or export a video to automatically archive it in your library.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {filtered.map((record) => {
            const isActive = record.id === activeProjectId;
            const isOpenTab = openProjectIds.includes(record.id);
            const motionCount = record.project.beats.filter((b) => b.visualType === 'motion').length;

            return (
              <article
                key={record.id}
                className={`rounded-xl border p-4 bg-[#11161f] flex flex-col justify-between gap-3 transition-colors ${
                  isActive
                    ? 'border-[#3b82f6]/75'
                    : 'border-[#232c3b] hover:border-[#313d50]'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-[#f1f5f9] leading-snug line-clamp-2">
                        {record.title}
                      </h3>
                      <p className="text-[11px] font-mono text-[#64748b] mt-0.5">
                        {record.sceneCount} scenes · {record.durationSec.toFixed(1)}s
                        {motionCount > 0 ? ` · ${motionCount} motion` : ''}
                        {' · '}
                        {formatRelativeTime(record.updatedAt)}
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase tracking-wide shrink-0 ${
                        record.status === 'completed'
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                          : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                      }`}
                    >
                      {record.status}
                    </span>
                  </div>

                  <p className="text-xs text-[#94a3b8] line-clamp-2 leading-relaxed">
                    {record.project.beats[0]?.narration || record.project.rawInput || 'Draft video ready to build.'}
                  </p>

                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                    <span className="inline-flex items-center gap-1 rounded border border-[#232c3b] bg-[#0a0e14] px-1.5 py-0.5 text-[#94a3b8]">
                      {record.source === 'cloud' ? (
                        <><Cloud className="w-3 h-3 text-emerald-400" /> Cloud</>
                      ) : (
                        <><HardDrive className="w-3 h-3 text-[#94a3b8]" /> Device</>
                      )}
                    </span>
                    {record.hasLocalExport ? (
                      <span className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-emerald-300">
                        {(record.lastExportExt || 'mp4').toUpperCase()} Ready
                        {record.lastExportQuality ? ` · ${record.lastExportQuality}` : ''}
                      </span>
                    ) : (
                      <span className="rounded border border-[#232c3b] bg-[#0a0e14] px-1.5 py-0.5 text-[#64748b]">
                        Re-export on open
                      </span>
                    )}
                    {isOpenTab && (
                      <span className="rounded border border-[#3b82f6]/30 bg-[#3b82f6]/10 px-1.5 py-0.5 text-[#93c5fd]">
                        {isActive ? 'Active Tab' : 'Open Tab'}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[#232c3b]">
                  <button
                    type="button"
                    onClick={() => onOpenRecord(record)}
                    className="min-h-[36px] flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-zinc-100 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-white cursor-pointer whitespace-nowrap"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    {isActive ? 'Editing' : record.status === 'draft' ? 'Resume Draft' : 'Open'}
                  </button>

                  {record.hasLocalExport && (
                    <button
                      type="button"
                      onClick={() => void handlePlayCachedVideo(record)}
                      disabled={busyId === record.id}
                      title="Watch saved video"
                      className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-[#232c3b] bg-[#0a0e14] px-2.5 py-1.5 text-xs text-[#cbd5e1] hover:text-white cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleDownloadCachedVideo(record)}
                    disabled={busyId === record.id}
                    title={record.hasLocalExport ? 'Re-download MP4' : 'Open & re-export MP4'}
                    className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-[#232c3b] bg-[#0a0e14] px-2.5 py-1.5 text-xs text-[#cbd5e1] hover:text-emerald-300 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onDuplicateRecord(record)}
                    title="Duplicate into a new draft"
                    className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-[#232c3b] bg-[#0a0e14] px-2.5 py-1.5 text-xs text-[#cbd5e1] hover:text-white cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onDeleteRecord(record)}
                    title="Delete video"
                    className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-[#232c3b] bg-[#0a0e14] px-2.5 py-1.5 text-xs text-[#94a3b8] hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
