import { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  async function handleClick() {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        title="Install DevCast Studio on Android, iPhone, or Desktop"
        className={`inline-flex items-center justify-center gap-1.5 rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          isInstallable
            ? 'border-[#32b69f]/60 bg-[#32b69f]/15 text-[#5ce1ca] hover:bg-[#32b69f]/25'
            : 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:bg-zinc-800'
        } ${compact ? 'px-2.5 py-1.5 text-xs font-medium' : 'px-3 py-1.5 md:py-2 text-xs font-medium'}`}
      >
        {isInstallable ? (
          <Download className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
        )}
        <span className={compact ? 'hidden sm:inline' : 'hidden lg:inline'}>
          {isInstallable ? 'Install App' : isAndroid ? 'Android App' : isIOS ? 'iPhone App' : 'Install App'}
        </span>
        <span className={compact ? 'sm:hidden' : 'lg:hidden'}>App</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-zinc-800 bg-[#111116] p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <img
                  src="/pwa-192x192.png"
                  alt="DevCast Studio app icon"
                  className="w-10 h-10 rounded-xl border border-zinc-800 shrink-0"
                />
                <div>
                  <h3 className="text-sm font-semibold text-white">Install DevCast Studio</h3>
                  <p className="text-xs text-zinc-400">Run full-screen like a native mobile app</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install guide"
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2 text-xs text-zinc-300 leading-relaxed list-decimal list-inside">
                <li>Tap the <strong className="text-white">Share</strong> icon in Safari&apos;s toolbar.</li>
                <li>Scroll down and tap <strong className="text-white">Add to Home Screen</strong>.</li>
                <li>Tap <strong className="text-white">Add</strong> to launch DevCast Studio full-screen.</li>
              </ol>
            ) : (
              <div className="space-y-3 text-xs text-zinc-300 leading-relaxed">
                <p className="text-zinc-400">
                  Install directly on <strong className="text-zinc-200">Android</strong> (no Play Store required):
                </p>
                <ol className="space-y-2 list-decimal list-inside">
                  <li>Open this app URL in <strong className="text-white">Google Chrome</strong> on Android.</li>
                  <li>Tap the <strong className="text-white">⋮ menu</strong> in the top-right corner.</li>
                  <li>Tap <strong className="text-white">Add to Home screen</strong> or <strong className="text-white">Install app</strong>.</li>
                  <li>Launch <strong className="text-white">DevCast</strong> from your Android app drawer with full offline shell caching.</li>
                </ol>
                {!isAndroid && (
                  <p className="text-[11px] text-zinc-500 pt-1">
                    On desktop Chrome/Edge, click the install icon inside the address bar.
                  </p>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full min-h-[42px] rounded-lg bg-zinc-100 text-zinc-950 text-xs font-semibold hover:bg-white transition-colors cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-16 md:bottom-4 left-4 right-4 sm:right-auto z-50 flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-950/95 px-3 py-2 text-xs font-medium text-amber-200 shadow-lg backdrop-blur">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline mode — cached studio and local drafts remain available.</span>
    </div>
  );
}
