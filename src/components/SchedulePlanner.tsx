import { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  Clock,
  FolderOpen,
  Loader2,
  RotateCcw,
  Send,
  Trash2,
} from 'lucide-react';
import type {
  ExportQuality,
  ScheduledPost,
  SchedulePlatform,
  ScheduleStatus,
  StudioProject,
} from '../types/studio';

interface SchedulePlannerProps {
  project: StudioProject;
  defaultQuality: ExportQuality;
  defaultWebhookUrl: string;
  posts: ScheduledPost[];
  onUpdatePosts: (next: ScheduledPost[]) => void;
  onLoadSnapshot: (snapshot: StudioProject) => void;
}

type FilterTab = 'upcoming' | 'posted' | 'draft' | 'all';

function getDefaultDateTime(): { date: string; time: string } {
  const d = new Date(Date.now() + 2 * 60 * 60 * 1000);
  d.setMinutes(0, 0, 0);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  return { date: `${yyyy}-${mm}-${dd}`, time: `${hh}:00` };
}

function formatIcsDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${date.getUTCFullYear()}` +
    `${pad(date.getUTCMonth() + 1)}` +
    `${pad(date.getUTCDate())}T` +
    `${pad(date.getUTCHours())}` +
    `${pad(date.getUTCMinutes())}` +
    `${pad(date.getUTCSeconds())}Z`
  );
}

function escapeIcsText(val: string): string {
  return val
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function downloadIcsReminder(post: ScheduledPost) {
  const start = new Date(post.scheduledAt);
  if (Number.isNaN(start.getTime())) return;
  const end = new Date(start.getTime() + 15 * 60 * 1000);
  const now = new Date();
  const description = [
    `Platform: ${post.platform}`,
    `Quality: ${post.quality.toUpperCase()} (${post.durationSec}s)`,
    '',
    'Caption:',
    post.caption,
    '',
    post.tags ? `Tags: ${post.tags}` : '',
    post.notes ? `Notes: ${post.notes}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//DevCast Studio//Plan Scheduler//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${post.id}@devcast.studio`,
    `DTSTAMP:${formatIcsDate(now)}`,
    `DTSTART:${formatIcsDate(start)}`,
    `DTEND:${formatIcsDate(end)}`,
    `SUMMARY:${escapeIcsText(`Post (${post.platform}): ${post.title}`)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT10M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(`Time to upload "${post.title}" to ${post.platform}`)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `devcast-schedule-${post.id}.ics`;
  a.click();
  URL.revokeObjectURL(url);
}

function formatCountdown(isoDate: string, nowMs: number): { label: string; isDue: boolean } {
  const targetMs = new Date(isoDate).getTime();
  if (Number.isNaN(targetMs)) return { label: 'Invalid date', isDue: false };
  const diffMin = Math.round((targetMs - nowMs) / 60000);
  if (diffMin <= 0) {
    const agoMin = Math.abs(diffMin);
    if (agoMin < 60) return { label: agoMin <= 2 ? 'Due now' : `Overdue ${agoMin}m`, isDue: true };
    const agoHrs = Math.round(agoMin / 60);
    if (agoHrs < 24) return { label: `Overdue ${agoHrs}h`, isDue: true };
    return { label: `Overdue ${Math.round(agoHrs / 24)}d`, isDue: true };
  }
  if (diffMin < 60) return { label: `In ${diffMin}m`, isDue: false };
  const hrs = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  if (hrs < 24) return { label: mins > 0 ? `In ${hrs}h ${mins}m` : `In ${hrs}h`, isDue: false };
  const days = Math.floor(hrs / 24);
  const remHrs = hrs % 24;
  return { label: remHrs > 0 ? `In ${days}d ${remHrs}h` : `In ${days}d`, isDue: false };
}

function formatDisplayDateTime(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function SchedulePlanner({
  project,
  defaultQuality,
  defaultWebhookUrl,
  posts,
  onUpdatePosts,
  onLoadSnapshot,
}: SchedulePlannerProps) {
  const defaults = useMemo(() => getDefaultDateTime(), []);
  const totalSec = useMemo(
    () => project.beats.reduce((sum, b) => sum + b.duration, 0),
    [project.beats],
  );

  const [title, setTitle] = useState(project.metadata.title);
  const [caption, setCaption] = useState(project.metadata.caption);
  const [tags, setTags] = useState(project.metadata.tags);
  const [platform, setPlatform] = useState<SchedulePlatform>('All Platforms');
  const [date, setDate] = useState(defaults.date);
  const [time, setTime] = useState(defaults.time);
  const [quality, setQuality] = useState<ExportQuality>(defaultQuality);
  const [webhookUrl, setWebhookUrl] = useState(defaultWebhookUrl);
  const [notes, setNotes] = useState('');
  const [saveSnapshot, setSaveSnapshot] = useState(true);
  const [formFeedback, setFormFeedback] = useState<string | null>(null);

  const [filter, setFilter] = useState<FilterTab>('upcoming');
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<Record<string, string>>({});
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [notifEnabled, setNotifEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('devcast_schedule_notif') === '1';
    } catch {
      return false;
    }
  });
  const [notifiedIds, setNotifiedIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setTitle(project.metadata.title);
    setCaption(project.metadata.caption);
    setTags(project.metadata.tags);
  }, [project.metadata.title, project.metadata.caption, project.metadata.tags]);

  useEffect(() => {
    setQuality(defaultQuality);
  }, [defaultQuality]);

  useEffect(() => {
    if (defaultWebhookUrl && !webhookUrl) {
      setWebhookUrl(defaultWebhookUrl);
    }
  }, [defaultWebhookUrl, webhookUrl]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!notifEnabled || typeof Notification === 'undefined' || Notification.permission !== 'granted') {
      return;
    }
    posts.forEach((post) => {
      if (post.status !== 'scheduled' || notifiedIds[post.id]) return;
      const diff = new Date(post.scheduledAt).getTime() - nowMs;
      if (diff <= 0 && diff > -10 * 60 * 1000) {
        try {
          new Notification(`Time to post: ${post.title}`, {
            body: `${post.platform} · ${post.quality.toUpperCase()} video ready to publish.`,
            icon: '/pwa-192x192.png',
          });
        } catch {
          // Ignore environments blocking Notification constructor
        }
        setNotifiedIds((prev) => ({ ...prev, [post.id]: true }));
      }
    });
  }, [nowMs, notifEnabled, notifiedIds, posts]);

  async function handleToggleNotifications() {
    if (notifEnabled) {
      setNotifEnabled(false);
      try {
        localStorage.setItem('devcast_schedule_notif', '0');
      } catch {
        // ignore
      }
      return;
    }
    if (typeof Notification === 'undefined') {
      setFormFeedback('Browser notifications are not supported on this device. Use .ics calendar reminders instead.');
      return;
    }
    const perm =
      Notification.permission === 'granted'
        ? 'granted'
        : await Notification.requestPermission();
    if (perm === 'granted') {
      setNotifEnabled(true);
      try {
        localStorage.setItem('devcast_schedule_notif', '1');
      } catch {
        // ignore
      }
      setFormFeedback('In-app reminders enabled while DevCast Studio is open.');
    } else {
      setFormFeedback('Notification permission denied. Download .ics reminders for phone alerts.');
    }
  }

  function handleAddPost(status: ScheduleStatus) {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setFormFeedback('Add a video title before saving to your schedule.');
      return;
    }
    const scheduledDate = new Date(`${date}T${time || '12:00'}`);
    if (Number.isNaN(scheduledDate.getTime())) {
      setFormFeedback('Pick a valid date and time.');
      return;
    }

    const newPost: ScheduledPost = {
      id: `sched-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      title: cleanTitle,
      caption: caption.trim(),
      tags: tags.trim(),
      platform,
      scheduledAt: scheduledDate.toISOString(),
      status,
      quality,
      durationSec: totalSec,
      webhookUrl: webhookUrl.trim() || undefined,
      notes: notes.trim() || undefined,
      projectSnapshot: saveSnapshot ? JSON.parse(JSON.stringify(project)) as StudioProject : undefined,
    };

    onUpdatePosts([newPost, ...posts]);
    setNotes('');
    setFormFeedback(
      status === 'scheduled'
        ? `Scheduled "${cleanTitle}" for ${formatDisplayDateTime(newPost.scheduledAt)}.`
        : `Saved "${cleanTitle}" to schedule drafts.`,
    );
    setFilter(status === 'draft' ? 'draft' : 'upcoming');
  }

  function handleSetStatus(postId: string, status: ScheduleStatus) {
    onUpdatePosts(posts.map((p) => (p.id === postId ? { ...p, status } : p)));
  }

  function handleDelete(postId: string) {
    onUpdatePosts(posts.filter((p) => p.id !== postId));
  }

  async function handleDispatchPostWebhook(post: ScheduledPost) {
    const targetUrl = (post.webhookUrl || webhookUrl).trim();
    if (!targetUrl) {
      setActionNotice((prev) => ({
        ...prev,
        [post.id]: 'Add a webhook URL (n8n, Make, or Zapier) in the form above first.',
      }));
      return;
    }
    setSendingId(post.id);
    setActionNotice((prev) => ({ ...prev, [post.id]: '' }));
    try {
      const res = await fetch('/api/webhook/dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          webhookUrl: targetUrl,
          payload: {
            source: 'DevCast Studio Scheduler',
            scheduledPostId: post.id,
            scheduledAt: post.scheduledAt,
            platform: post.platform,
            quality: post.quality,
            durationSec: post.durationSec,
            metadata: {
              title: post.title,
              caption: post.caption,
              tags: post.tags,
            },
            notes: post.notes ?? '',
          },
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        status?: number;
        error?: string;
      };
      if (res.ok && data.ok) {
        setActionNotice((prev) => ({
          ...prev,
          [post.id]: `Webhook sent (HTTP ${data.status ?? 200}).`,
        }));
      } else {
        setActionNotice((prev) => ({
          ...prev,
          [post.id]: data.error || `Webhook returned HTTP ${data.status ?? res.status}.`,
        }));
      }
    } catch {
      setActionNotice((prev) => ({
        ...prev,
        [post.id]: 'Could not reach webhook relay.',
      }));
    } finally {
      setSendingId(null);
    }
  }

  const counts = useMemo(() => {
    return {
      upcoming: posts.filter((p) => p.status === 'scheduled').length,
      posted: posts.filter((p) => p.status === 'posted').length,
      draft: posts.filter((p) => p.status === 'draft').length,
      all: posts.length,
    };
  }, [posts]);

  const filteredPosts = useMemo(() => {
    const list = posts.filter((p) => {
      if (filter === 'all') return true;
      if (filter === 'upcoming') return p.status === 'scheduled';
      return p.status === filter;
    });
    return [...list].sort((a, b) => {
      if (filter === 'posted') {
        return new Date(b.scheduledAt).getTime() - new Date(a.scheduledAt).getTime();
      }
      return new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime();
    });
  }, [posts, filter]);

  return (
    <div className="space-y-5 sm:space-y-6">
      <section className="rounded-xl border border-[#232c3b] bg-[#11161f] p-4 sm:p-6 space-y-4 sm:space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-white">Plan &amp; Schedule</h1>
            <p className="text-sm text-[#94a3b8] mt-1">
              Queue videos ahead of time, download phone calendar reminders, or trigger an automation webhook.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleToggleNotifications()}
            className={`w-full sm:w-auto min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              notifEnabled
                ? 'border-[#3b82f6]/45 bg-[#3b82f6]/12 text-emerald-300'
                : 'border-[#313d50] bg-[#171e2a] text-[#cbd5e1] hover:bg-[#1e2736]'
            }`}
          >
            {notifEnabled ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
            {notifEnabled ? 'Alerts On' : 'Enable Alerts'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1 sm:col-span-2">
            <span className="block text-xs font-medium text-[#cbd5e1]">Video Title</span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Title for your scheduled post"
              className="w-full min-h-[42px] sm:min-h-0 rounded-lg border border-[#232c3b] bg-[#0a0e14] px-3 py-2 text-base sm:text-sm text-[#f1f5f9] focus:border-[#3b82f6] focus:outline-none"
            />
          </label>

          <label className="space-y-1">
            <span className="block text-xs font-medium text-[#cbd5e1]">Platform</span>
            <select
              value={platform}
              onChange={(e) => setPlatform(e.target.value as SchedulePlatform)}
              className="w-full min-h-[42px] sm:min-h-0 rounded-lg border border-[#232c3b] bg-[#0a0e14] px-3 py-2 text-base sm:text-sm text-[#f1f5f9] focus:border-[#3b82f6] focus:outline-none"
            >
              <option value="All Platforms">All Platforms</option>
              <option value="YouTube Shorts">YouTube Shorts</option>
              <option value="TikTok">TikTok</option>
              <option value="Instagram Reels">Instagram Reels</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="block text-xs font-medium text-[#cbd5e1]">Target Export Quality</span>
            <select
              value={quality}
              onChange={(e) => setQuality(e.target.value as ExportQuality)}
              className="w-full min-h-[42px] sm:min-h-0 rounded-lg border border-[#232c3b] bg-[#0a0e14] px-3 py-2 text-base sm:text-sm text-[#f1f5f9] focus:border-[#3b82f6] focus:outline-none"
            >
              <option value="4k">4K Ultra HD (2160×3840)</option>
              <option value="1080p">1080p Full HD (1080×1920)</option>
              <option value="720p">720p HD (720×1280)</option>
            </select>
          </label>

          <label className="space-y-1 min-w-0">
            <span className="block text-xs font-medium text-[#cbd5e1]">Publish Date</span>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full min-w-0 max-w-full min-h-[42px] sm:min-h-0 rounded-lg border border-[#232c3b] bg-[#0a0e14] px-3 py-2 text-base sm:text-sm text-[#f1f5f9] focus:border-[#3b82f6] focus:outline-none"
            />
          </label>

          <label className="space-y-1 min-w-0">
            <span className="block text-xs font-medium text-[#cbd5e1]">Publish Time</span>
            <input
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className="w-full min-w-0 max-w-full min-h-[42px] sm:min-h-0 rounded-lg border border-[#232c3b] bg-[#0a0e14] px-3 py-2 text-base sm:text-sm text-[#f1f5f9] focus:border-[#3b82f6] focus:outline-none"
            />
          </label>

          <label className="space-y-1 sm:col-span-2">
            <span className="block text-xs font-medium text-[#cbd5e1]">Caption</span>
            <textarea
              rows={2}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              className="w-full rounded-lg border border-[#232c3b] bg-[#0a0e14] p-3 text-base sm:text-sm text-[#f1f5f9] focus:border-[#3b82f6] focus:outline-none"
            />
          </label>

          <label className="space-y-1">
            <span className="block text-xs font-medium text-[#cbd5e1]">Hashtags</span>
            <input
              type="text"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              className="w-full min-h-[40px] sm:min-h-0 rounded-lg border border-[#232c3b] bg-[#0a0e14] px-3 py-2 text-sm sm:text-xs font-mono text-[#e2e8f0] focus:border-[#3b82f6] focus:outline-none"
            />
          </label>

          <label className="space-y-1">
            <span className="block text-xs font-medium text-[#cbd5e1]">Webhook URL (Optional)</span>
            <input
              type="url"
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="https://hook.us1.make.com/..."
              className="w-full min-h-[40px] sm:min-h-0 rounded-lg border border-[#232c3b] bg-[#0a0e14] px-3 py-2 text-sm sm:text-xs text-[#e2e8f0] placeholder:text-[#475569] focus:border-[#3b82f6] focus:outline-none"
            />
          </label>

          <label className="space-y-1 sm:col-span-2">
            <span className="block text-xs font-medium text-[#cbd5e1]">Prep Notes (Optional)</span>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Export in 4K, add trending sound inside Instagram app"
              className="w-full min-h-[40px] sm:min-h-0 rounded-lg border border-[#232c3b] bg-[#0a0e14] px-3 py-2 text-sm sm:text-xs text-[#e2e8f0] placeholder:text-[#475569] focus:border-[#3b82f6] focus:outline-none"
            />
          </label>
        </div>

        <label className="flex items-center gap-2.5 text-xs text-[#cbd5e1] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={saveSnapshot}
            onChange={(e) => setSaveSnapshot(e.target.checked)}
            className="w-4 h-4 rounded border-[#313d50] bg-[#0a0e14] accent-[#3b82f6]"
          />
          Save a copy of the current scenes &amp; script so you can reload it later
        </label>

        {formFeedback && (
          <p className="text-xs text-emerald-400">{formFeedback}</p>
        )}

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5">
          <button
            type="button"
            onClick={() => handleAddPost('scheduled')}
            className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-2 rounded-lg bg-[#3b82f6] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#60a5fa] transition-colors cursor-pointer"
          >
            <CalendarPlus className="w-4 h-4" />
            Schedule This Video
          </button>
          <button
            type="button"
            onClick={() => handleAddPost('draft')}
            className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-2 rounded-lg border border-[#313d50] bg-[#171e2a] px-4 py-2.5 text-xs font-semibold text-[#e2e8f0] hover:bg-[#1e2736] transition-colors cursor-pointer"
          >
            Save as Plan Draft
          </button>
        </div>

        <p className="text-[11px] text-[#64748b] leading-relaxed">
          Your schedule stays saved on this device. For phone alarms when the app is closed, tap &ldquo;.ics&rdquo; on any item to add it to Android/Google Calendar; for hands-free auto-posting, connect an n8n, Make, or Zapier webhook.
        </p>
      </section>

      {/* Queue List */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <h2 className="text-sm font-semibold text-[#e2e8f0]">Content Queue</h2>
          <div className="grid grid-cols-2 sm:flex items-center gap-0.5 rounded-lg border border-[#232c3b] bg-[#0a0e14] p-0.5 w-full sm:w-auto">
            {([
              { id: 'upcoming', label: `Upcoming (${counts.upcoming})` },
              { id: 'draft', label: `Drafts (${counts.draft})` },
              { id: 'posted', label: `Posted (${counts.posted})` },
              { id: 'all', label: `All (${counts.all})` },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`min-h-[38px] sm:min-h-0 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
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

        {filteredPosts.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#232c3b] bg-[#11161f]/60 p-8 text-center space-y-1.5">
            <Calendar className="w-6 h-6 text-[#475569] mx-auto" />
            <p className="text-sm font-medium text-[#cbd5e1]">No items in this view yet</p>
            <p className="text-xs text-[#64748b]">
              Schedule the active project above to build your upcoming upload calendar.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredPosts.map((post) => {
              const countdown = formatCountdown(post.scheduledAt, nowMs);
              const isSending = sendingId === post.id;
              return (
                <article
                  key={post.id}
                  className="rounded-xl border border-[#232c3b] bg-[#11161f] p-4 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-mono text-[#94a3b8]">
                        <span className="text-[#93c5fd] font-semibold">{post.platform}</span>
                        <span aria-hidden="true">·</span>
                        <span>{post.quality.toUpperCase()}</span>
                        <span aria-hidden="true">·</span>
                        <span>{post.durationSec}s</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            post.status === 'posted'
                              ? 'text-emerald-400'
                              : post.status === 'draft'
                                ? 'text-amber-300'
                                : countdown.isDue
                                  ? 'text-rose-400 font-semibold'
                                  : 'text-[#cbd5e1]'
                          }
                        >
                          {post.status === 'posted'
                            ? 'Posted'
                            : post.status === 'draft'
                              ? 'Draft'
                              : countdown.label}
                        </span>
                      </div>
                      <h3 className="text-sm font-semibold text-[#f1f5f9] break-words">
                        {post.title}
                      </h3>
                      <div className="flex items-center gap-1.5 text-xs text-[#94a3b8]">
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        <span>{formatDisplayDateTime(post.scheduledAt)}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleDelete(post.id)}
                      aria-label="Delete scheduled item"
                      title="Delete"
                      className="self-start w-9 h-9 sm:w-auto sm:h-auto sm:p-1.5 flex items-center justify-center rounded-lg border border-[#232c3b] bg-[#0a0e14] text-[#64748b] hover:text-rose-400 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {post.caption && (
                    <p className="text-xs text-[#94a3b8] whitespace-pre-line line-clamp-3">
                      {post.caption}
                    </p>
                  )}

                  {post.notes && (
                    <p className="text-[11px] text-amber-200/80">
                      Note: {post.notes}
                    </p>
                  )}

                  <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-stretch sm:items-center gap-2 pt-2 border-t border-[#232c3b]">
                    {post.status !== 'posted' ? (
                      <button
                        type="button"
                        onClick={() => handleSetStatus(post.id, 'posted')}
                        className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#3b82f6]/45 bg-[#3b82f6]/12 px-3 py-1.5 text-xs font-medium text-[#dbeafe] hover:bg-[#3b82f6]/20 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Mark Posted</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleSetStatus(post.id, 'scheduled')}
                        className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#313d50] bg-[#171e2a] px-3 py-1.5 text-xs font-medium text-[#e2e8f0] hover:bg-[#1e2736] cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                        <span>Move Up</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => downloadIcsReminder(post)}
                      className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#313d50] bg-[#171e2a] px-3 py-1.5 text-xs font-medium text-[#e2e8f0] hover:bg-[#1e2736] cursor-pointer"
                    >
                      <Calendar className="w-3.5 h-3.5 shrink-0" />
                      <span>Reminder (.ics)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleDispatchPostWebhook(post)}
                      disabled={isSending}
                      className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#313d50] bg-[#171e2a] px-3 py-1.5 text-xs font-medium text-[#e2e8f0] hover:bg-[#1e2736] cursor-pointer disabled:opacity-50"
                    >
                      {isSending ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      ) : (
                        <Send className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>Send Webhook</span>
                    </button>

                    {post.projectSnapshot && (
                      <button
                        type="button"
                        onClick={() => onLoadSnapshot(post.projectSnapshot!)}
                        className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#3b82f6]/45 bg-[#3b82f6]/10 px-3 py-1.5 text-xs font-medium text-[#93c5fd] hover:bg-[#60a5fa]/20 cursor-pointer"
                      >
                        <FolderOpen className="w-3.5 h-3.5 shrink-0" />
                        <span>Load in Editor</span>
                      </button>
                    )}
                  </div>

                  {actionNotice[post.id] && (
                    <p className="text-xs text-[#94a3b8]">{actionNotice[post.id]}</p>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
