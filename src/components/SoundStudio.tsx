import { useEffect, useRef, useState } from 'react';
import {
  AudioWaveform,
  Check,
  Loader2,
  Mic,
  Music2,
  Pause,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  Wand2,
} from 'lucide-react';
import type { MusicTrack, MusicVibe, StudioProject } from '../types/studio';
import { searchTrendingMusic } from '../services/musicService';
import {
  alignBeatsToAudio,
  distributeTranscriptAcrossBeats,
  generateGeminiVoiceover,
  generateHuggingFaceVoiceover,
  measureAudioDuration,
  recommendAudioDirection,
  transcribeAudioDetailed,
} from '../services/ttsService';
import { audioEngine } from '../engine/audioEngine';

interface SoundStudioProps {
  project: StudioProject;
  onUpdateProject: (updater: (prev: StudioProject) => StudioProject) => void;
  voiceoverUrl: string | null;
  onVoiceoverChange: (url: string | null, blob?: Blob | null) => void;
  useBrowserSpeech: boolean;
  onToggleBrowserSpeech: (enabled: boolean) => void;
}

const VIRAL_PRESETS = [
  { label: 'Viral Phonk', query: 'drift phonk instrumental' },
  { label: 'Dark Synthwave', query: 'dark synthwave cyberpunk' },
  { label: 'Lo-Fi Coding', query: 'lofi hip hop coding beats' },
  { label: 'Cyberpunk Tech', query: 'cyberpunk electronic instrumental' },
  { label: 'Suspense Tension', query: 'cinematic tech tension beat' },
];

const HF_MODELS = [
  { id: 'facebook/mms-tts-eng', label: 'Meta MMS English (Fast)' },
  { id: 'espnet/kan-bayashi_ljspeech_vits', label: 'ESPnet VITS LJSpeech' },
  { id: 'microsoft/speecht5_tts', label: 'Microsoft SpeechT5' },
];

const GEMINI_VOICES = [
  { id: 'Kore', label: 'Kore (Crisp Studio)' },
  { id: 'Puck', label: 'Puck (Upbeat Creator)' },
  { id: 'Charon', label: 'Charon (Deep Tech)' },
  { id: 'Fenrir', label: 'Fenrir (Bold Reviewer)' },
  { id: 'Zephyr', label: 'Zephyr (Calm Explainer)' },
];

export function SoundStudio({
  project,
  onUpdateProject,
  voiceoverUrl,
  onVoiceoverChange,
  useBrowserSpeech,
  onToggleBrowserSpeech,
}: SoundStudioProps) {
  const [searchQuery, setSearchQuery] = useState(
    project.recommendation.recommendedSearch || 'dark synthwave cyberpunk',
  );
  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [previewTrackId, setPreviewTrackId] = useState<string | null>(null);

  const [recommending, setRecommending] = useState(false);
  const [geminiVoice, setGeminiVoice] = useState<string>(
    project.recommendation.recommendedVoice || 'Kore',
  );
  const [hfModel, setHfModel] = useState(HF_MODELS[0].id);
  const [generatingGeminiVo, setGeneratingGeminiVo] = useState(false);
  const [generatingHfVo, setGeneratingHfVo] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [voStatus, setVoStatus] = useState<string | null>(null);

  const [recording, setRecording] = useState(false);
  const [auditioningSynth, setAuditioningSynth] = useState(false);
  const [voiceDurationSec, setVoiceDurationSec] = useState<number | null>(null);

  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const lastRecordedBlobRef = useRef<Blob | null>(null);
  const lastSearchedRecRef = useRef<string>('');

  useEffect(() => {
    const query = project.recommendation.recommendedSearch || 'dark synthwave cyberpunk';
    if (query !== lastSearchedRecRef.current) {
      lastSearchedRecRef.current = query;
      void runMusicSearch(query);
    }
  }, [project.recommendation.recommendedSearch]);

  useEffect(() => {
    if (!voiceoverUrl) {
      setVoiceDurationSec(null);
      return;
    }
    void (async () => {
      const dur = await measureAudioDuration(voiceoverUrl);
      if (dur) setVoiceDurationSec(dur);
    })();
  }, [voiceoverUrl]);

  useEffect(() => {
    return () => {
      audioEngine.stopSynthLoop();
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
      }
    };
  }, []);

  async function runMusicSearch(queryToRun: string) {
    setSearchQuery(queryToRun);
    setSearching(true);
    setSearchError(null);
    try {
      const jamendoId = localStorage.getItem('dc_jamendo') || '';
      const results = await searchTrendingMusic(queryToRun, jamendoId);
      setTracks(results);
      if (results.length === 0) {
        setSearchError('No preview tracks matched that search. Try a preset below or use the built-in synth.');
      }
    } catch {
      setSearchError('Could not load music search results. Built-in synth beats remain ready.');
    } finally {
      setSearching(false);
    }
  }

  function handleTogglePreview(track: MusicTrack) {
    const audioEl = previewAudioRef.current;
    if (!audioEl) return;

    if (previewTrackId === track.id) {
      audioEl.pause();
      setPreviewTrackId(null);
      return;
    }

    if (auditioningSynth) {
      audioEngine.stopSynthLoop();
      setAuditioningSynth(false);
    }

    audioEl.src = track.previewUrl;
    audioEl.volume = 0.75;
    void audioEl.play().catch(() => {
      setSearchError('Preview stream could not play in this browser tab.');
    });
    setPreviewTrackId(track.id);
  }

  function handleSelectTrack(track: MusicTrack) {
    onUpdateProject((prev) => ({
      ...prev,
      selectedTrack: prev.selectedTrack?.id === track.id ? null : track,
    }));
  }

  function handleSelectSynthVibe(vibe: MusicVibe) {
    onUpdateProject((prev) => ({
      ...prev,
      musicVibe: vibe,
      selectedTrack: null,
    }));
  }

  function handleToggleSynthAudition() {
    if (auditioningSynth) {
      audioEngine.stopSynthLoop();
      setAuditioningSynth(false);
      return;
    }
    if (previewAudioRef.current && previewTrackId) {
      previewAudioRef.current.pause();
      setPreviewTrackId(null);
    }
    audioEngine.startSynthLoop(project.musicVibe, false);
    setAuditioningSynth(true);
  }

  async function handleRefreshRecommendation() {
    setRecommending(true);
    try {
      const fullScript = project.beats.map((b) => b.narration).join(' ');
      const groqKey = localStorage.getItem('dc_groq') || '';
      const rec = await recommendAudioDirection(fullScript, project.angle, '', groqKey);
      if (rec.recommendedVoice) {
        setGeminiVoice(rec.recommendedVoice);
      }
      onUpdateProject((prev) => ({
        ...prev,
        recommendation: rec,
      }));
    } finally {
      setRecommending(false);
    }
  }

  function handleApplyFullAudioPlan() {
    const rec = project.recommendation;
    if (rec.recommendedVoice) {
      setGeminiVoice(rec.recommendedVoice);
    }
    onUpdateProject((prev) => ({
      ...prev,
      musicVibe: rec.recommendedMusicVibe ?? prev.musicVibe,
      duckLevel: rec.suggestedDuckLevel ?? prev.duckLevel,
      autoDuck: true,
    }));
    void runMusicSearch(rec.recommendedSearch);
  }

  async function handleGenerateGeminiVoice() {
    const fullScript = project.beats.map((b) => b.narration.trim()).filter(Boolean).join(' ');
    if (!fullScript) {
      setVoStatus('Add narration lines to your scenes first.');
      return;
    }

    setGeneratingGeminiVo(true);
    setVoStatus('Synthesizing studio voiceover...');
    try {
      const result = await generateGeminiVoiceover(
        fullScript,
        geminiVoice,
        project.recommendation.voicePersona || 'Clear, energetic tech creator narration',
      );
      if (result) {
        lastRecordedBlobRef.current = result.blob;
        onVoiceoverChange(result.url, result.blob);
        const aligned = await alignBeatsToAudio(project.beats, result.blob);
        if (aligned.duration) {
          setVoiceDurationSec(aligned.duration);
          const durById = new Map(aligned.beats.map((b) => [b.id, b.duration]));
          onUpdateProject((prev) => ({
            ...prev,
            beats: aligned.beats.length === prev.beats.length
              ? prev.beats.map((b, idx) => ({
                  ...b,
                  duration: durById.get(b.id) ?? aligned.beats[idx]?.duration ?? b.duration,
                }))
              : prev.beats,
          }));
          setVoStatus(`Gemini voice (${geminiVoice}) ready — pause-synced ${project.beats.length} scenes to ${aligned.duration.toFixed(1)}s.`);
        } else {
          setVoStatus(`Gemini voice (${geminiVoice}) ready on timeline.`);
        }
      } else {
        setVoStatus('Voice synthesis unavailable right now. Use Mic Recording or Browser Speech below.');
      }
    } finally {
      setGeneratingGeminiVo(false);
    }
  }

  async function handleGenerateHfVoice() {
    const fullScript = project.beats.map((b) => b.narration.trim()).filter(Boolean).join(' ');
    if (!fullScript) {
      setVoStatus('Add narration lines to your scenes first.');
      return;
    }

    setGeneratingHfVo(true);
    setVoStatus('Requesting Hugging Face inference...');
    try {
      const healthRes = await fetch('/api/health').catch(() => null);
      const health = healthRes && healthRes.ok ? ((await healthRes.json()) as { hfConfigured?: boolean }) : null;
      const clientToken = localStorage.getItem('dc_hf') || '';

      if (!health?.hfConfigured && !clientToken) {
        setVoStatus('Add HF_TOKEN in Settings > Secrets to use Hugging Face TTS, or use Gemini AI Voice.');
        return;
      }

      const url = await generateHuggingFaceVoiceover(fullScript, clientToken, hfModel);
      if (url) {
        onVoiceoverChange(url, null);
        const aligned = await alignBeatsToAudio(project.beats, url);
        if (aligned.duration) {
          setVoiceDurationSec(aligned.duration);
          const durById = new Map(aligned.beats.map((b) => [b.id, b.duration]));
          onUpdateProject((prev) => ({
            ...prev,
            beats: aligned.beats.length === prev.beats.length
              ? prev.beats.map((b, idx) => ({
                  ...b,
                  duration: durById.get(b.id) ?? aligned.beats[idx]?.duration ?? b.duration,
                }))
              : prev.beats,
          }));
          setVoStatus(`Hugging Face voiceover ready — pause-synced scenes to ${aligned.duration.toFixed(1)}s.`);
        } else {
          setVoStatus('Hugging Face voiceover ready.');
        }
      } else {
        setVoStatus('Hugging Face model is warming up or unavailable. Try Gemini AI Voice instead.');
      }
    } finally {
      setGeneratingHfVo(false);
    }
  }

  async function handleToggleMicRecording() {
    if (recording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordedChunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) {
          recordedChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recordedChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size > 0) {
          lastRecordedBlobRef.current = blob;
          const url = URL.createObjectURL(blob);
          onVoiceoverChange(url, blob);
          void (async () => {
            const aligned = await alignBeatsToAudio(project.beats, blob);
            if (aligned.duration) {
              setVoiceDurationSec(aligned.duration);
              const durById = new Map(aligned.beats.map((b) => [b.id, b.duration]));
              onUpdateProject((prev) => ({
                ...prev,
                beats: aligned.beats.length === prev.beats.length
                  ? prev.beats.map((b, idx) => ({
                      ...b,
                      duration: durById.get(b.id) ?? aligned.beats[idx]?.duration ?? b.duration,
                    }))
                  : prev.beats,
              }));
              setVoStatus(`Mic voiceover captured — pause-synced scenes to ${aligned.duration.toFixed(1)}s.`);
            } else {
              setVoStatus('Mic voiceover captured and attached to timeline.');
            }
          })();
        }
      };

      recorder.start();
      setRecording(true);
      setVoStatus('Recording microphone... speak your script naturally.');
    } catch {
      setVoStatus('Microphone permission denied or unavailable.');
    }
  }

  async function handleTranscribeVoiceover() {
    let blob = lastRecordedBlobRef.current;
    if (!blob && voiceoverUrl) {
      try {
        blob = await fetch(voiceoverUrl).then((r) => r.blob());
        lastRecordedBlobRef.current = blob;
      } catch {
        blob = null;
      }
    }
    if (!blob) {
      setVoStatus('Record a microphone take first to transcribe it.');
      return;
    }

    setTranscribing(true);
    setVoStatus('Transcribing voiceover into scene captions...');
    try {
      const { transcript, error } = await transcribeAudioDetailed(blob);
      if (!transcript) {
        setVoStatus(error || 'Transcription unavailable right now.');
        return;
      }

      const distributedBeats = distributeTranscriptAcrossBeats(project.beats, transcript);
      const aligned = await alignBeatsToAudio(distributedBeats, blob, voiceDurationSec);
      if (aligned.duration) {
        setVoiceDurationSec(aligned.duration);
      }
      const patchById = new Map(aligned.beats.map((b) => [b.id, { narration: b.narration, duration: b.duration }]));
      onUpdateProject((prev) => ({
        ...prev,
        beats:
          aligned.beats.length === prev.beats.length
            ? prev.beats.map((b, idx) => {
                const patch = patchById.get(b.id) ?? aligned.beats[idx];
                return patch ? { ...b, narration: patch.narration, duration: patch.duration } : b;
              })
            : distributeTranscriptAcrossBeats(prev.beats, transcript),
      }));
      setVoStatus(
        aligned.duration
          ? `Transcript & timings synced across all ${project.beats.length} scenes (${aligned.duration.toFixed(1)}s).`
          : 'Transcript distributed cleanly across all scene lines.',
      );
    } finally {
      setTranscribing(false);
    }
  }

  return (
    <div className="space-y-6">
      <audio
        ref={previewAudioRef}
        onEnded={() => setPreviewTrackId(null)}
        className="hidden"
      />

      {/* AI Audio Director Recommendation Banner */}
      <section className="rounded-xl border border-[#232c3b] bg-[#11161f] p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-start justify-between gap-4">
          <div className="space-y-1.5 max-w-xl min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#3b82f6]">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>AI Music &amp; Voice Director</span>
              {project.recommendation.genreLabel && (
                <>
                  <span aria-hidden="true" className="text-[#475569]">·</span>
                  <span className="text-emerald-300 font-semibold">{project.recommendation.genreLabel}</span>
                </>
              )}
              {project.recommendation.targetBpm && (
                <>
                  <span aria-hidden="true" className="text-[#475569]">·</span>
                  <span className="font-mono text-[#94a3b8]">{project.recommendation.targetBpm} BPM</span>
                </>
              )}
              <span aria-hidden="true" className="text-[#475569]">·</span>
              <span className="font-mono text-[#94a3b8]">
                {project.recommendation.voiceRate.toFixed(2)}x pace
              </span>
            </div>
            <h3 className="text-base font-semibold text-[#f1f5f9] break-words">
              Best match: &ldquo;{project.recommendation.recommendedSearch}&rdquo;
            </h3>
            <p className="text-sm text-[#94a3b8] leading-relaxed">
              {project.recommendation.vibeReason}
            </p>
            {project.recommendation.creatorStyles && project.recommendation.creatorStyles.length > 0 && (
              <p className="text-xs text-[#94a3b8]">
                Creator vibe references:{' '}
                <span className="text-[#e2e8f0]">{project.recommendation.creatorStyles.join(' · ')}</span>
              </p>
            )}
            {project.recommendation.trendingQueries && project.recommendation.trendingQueries.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-[11px] text-[#64748b] mr-0.5">Suggested searches:</span>
                {project.recommendation.trendingQueries.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void runMusicSearch(q)}
                    className={`rounded-md border px-2 py-1 text-[11px] transition-colors cursor-pointer ${
                      searchQuery.toLowerCase() === q.toLowerCase()
                        ? 'border-[#3b82f6] bg-[#3b82f6]/18 text-[#dbeafe]'
                        : 'border-[#232c3b] bg-[#0a0e14] text-[#cbd5e1] hover:border-[#313d50] hover:text-white'
                    }`}
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#94a3b8] pt-1">
              <span>
                Voice: <strong className="text-[#e2e8f0]">{project.recommendation.recommendedVoice || geminiVoice}</strong> ({project.recommendation.voicePersona})
              </span>
              {project.recommendation.recommendedMusicVibe && (
                <span>
                  Synth match: <strong className="text-[#e2e8f0] uppercase font-mono">{project.recommendation.recommendedMusicVibe}</strong>
                </span>
              )}
              {typeof project.recommendation.suggestedDuckLevel === 'number' && (
                <span>
                  Duck level: <strong className="text-[#93c5fd] font-mono">{project.recommendation.suggestedDuckLevel}%</strong>
                </span>
              )}
            </div>
            {project.recommendation.sfxTip && (
              <p className="text-xs text-[#64748b]">
                SFX tip: {project.recommendation.sfxTip}
              </p>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 w-full sm:w-auto shrink-0">
            <button
              type="button"
              onClick={() => void handleRefreshRecommendation()}
              disabled={recommending}
              className="min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#232c3b] bg-[#171e2a] px-3 py-2 text-xs font-medium text-[#cbd5e1] hover:bg-[#1e2736] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${recommending ? 'animate-spin' : ''}`} />
              Re-analyze
            </button>
            <button
              type="button"
              onClick={handleApplyFullAudioPlan}
              className="min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#3b82f6] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#60a5fa] transition-colors text-center leading-tight sm:whitespace-nowrap cursor-pointer"
            >
              <Search className="w-3.5 h-3.5 shrink-0" />
              <span>Apply Full Sound Plan</span>
            </button>
          </div>
        </div>
      </section>

      {/* Music Search & Built-In Synth Grid */}
      <section className="rounded-xl border border-[#232c3b] bg-[#11161f] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#f1f5f9]">Background Music &amp; Synth Engine</h3>
            <p className="text-xs text-[#94a3b8] mt-0.5">
              Search live previews or switch to the zero-latency procedural beat synthesizer.
            </p>
          </div>
          {project.selectedTrack ? (
            <button
              type="button"
              onClick={() =>
                onUpdateProject((prev) => ({ ...prev, selectedTrack: null }))
              }
              className="text-xs text-[#94a3b8] hover:text-[#e2e8f0] underline underline-offset-4 cursor-pointer whitespace-nowrap"
            >
              Clear track (use synth)
            </button>
          ) : null}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runMusicSearch(searchQuery);
          }}
          className="flex flex-col sm:flex-row gap-2"
        >
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-[#64748b] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search beats (e.g. phonk, dark synthwave, lofi coding)..."
              className="w-full min-h-[42px] sm:min-h-0 rounded-lg border border-[#232c3b] bg-[#0a0e14] pl-9 pr-3 py-2 text-base sm:text-sm text-[#f1f5f9] placeholder:text-[#475569] focus:border-[#3b82f6] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={searching}
            className="min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg bg-zinc-100 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            {searching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Music2 className="w-3.5 h-3.5" />}
            Search Beats
          </button>
        </form>

        {/* Viral Presets */}
        <div className="flex sm:flex-wrap gap-2 overflow-x-auto no-scrollbar pb-0.5 sm:pb-0">
          {VIRAL_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => void runMusicSearch(preset.query)}
              className={`min-h-[36px] sm:min-h-0 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                searchQuery.toLowerCase() === preset.query.toLowerCase()
                  ? 'border-[#3b82f6]/65 bg-[#3b82f6]/15 text-[#93c5fd]'
                  : 'border-[#232c3b] bg-[#171e2a]/70 text-[#94a3b8] hover:border-[#313d50] hover:text-[#e2e8f0]'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>

        {/* Playable Track Results */}
        {searchError && (
          <p className="text-xs text-amber-400">{searchError}</p>
        )}

        {tracks.length > 0 && (
          <div className="grid grid-cols-1 gap-2 max-h-64 overflow-y-auto pr-1">
            {tracks.map((track) => {
              const isSelected = project.selectedTrack?.id === track.id;
              const isPreviewing = previewTrackId === track.id;
              return (
                <div
                  key={track.id}
                  className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 transition-colors ${
                    isSelected
                      ? 'border-[#3b82f6] bg-[#3b82f6]/10'
                      : 'border-[#232c3b] bg-[#0a0e14]/70 hover:border-[#313d50]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-md bg-[#171e2a] border border-[#232c3b] overflow-hidden shrink-0 flex items-center justify-center">
                      {track.artwork ? (
                        <img
                          src={track.artwork}
                          alt={track.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Music2 className="w-4 h-4 text-[#475569]" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#f1f5f9] truncate">
                        {track.title}
                      </p>
                      <div className="flex items-center gap-1.5 text-xs text-[#64748b] truncate">
                        <span className="truncate">{track.artist}</span>
                        <span aria-hidden="true">·</span>
                        <span className="whitespace-nowrap">{track.source}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleTogglePreview(track)}
                      aria-label={isPreviewing ? 'Pause preview' : 'Play preview'}
                      className="w-10 h-10 sm:w-8 sm:h-8 rounded-lg border border-[#232c3b] bg-[#171e2a] flex items-center justify-center text-[#cbd5e1] hover:text-white hover:border-[#313d50] cursor-pointer"
                    >
                      {isPreviewing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectTrack(track)}
                      className={`min-h-[40px] sm:min-h-0 inline-flex items-center gap-1 rounded-lg px-2.5 sm:px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isSelected
                          ? 'bg-[#3b82f6] text-white'
                          : 'border border-[#232c3b] bg-[#171e2a] text-[#cbd5e1] hover:bg-[#1e2736]'
                      }`}
                    >
                      {isSelected ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Selected</span>
                        </>
                      ) : (
                        <>
                          <span className="sm:hidden">Use</span>
                          <span className="hidden sm:inline">Use Track</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Fallback Procedural Synth Vibe Selector */}
        <div className="pt-3 border-t border-[#232c3b] flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 min-w-0">
            <span className="text-xs font-medium text-[#94a3b8] mr-1">
              Built-in Synth Vibe:
            </span>
            <div className="flex sm:flex-wrap gap-2 overflow-x-auto no-scrollbar pb-0.5 sm:pb-0">
              {([
                { id: 'phonk', label: 'Phonk · 128 BPM' },
                { id: 'synthwave', label: 'Synthwave · 114 BPM' },
                { id: 'lofi', label: 'Lo-Fi · 88 BPM' },
              ] as const).map((vibe) => {
                const active = !project.selectedTrack && project.musicVibe === vibe.id;
                return (
                  <button
                    key={vibe.id}
                    type="button"
                    onClick={() => handleSelectSynthVibe(vibe.id)}
                    className={`min-h-[38px] sm:min-h-0 rounded-lg border px-3 py-1.5 text-xs font-mono transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'border-[#3b82f6]/70 bg-[#3b82f6]/18 text-[#dbeafe]'
                        : 'border-[#232c3b] bg-[#171e2a] text-[#94a3b8] hover:text-[#e2e8f0]'
                    }`}
                  >
                    {vibe.label}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={handleToggleSynthAudition}
            className="min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#232c3b] bg-[#171e2a] px-3 py-1.5 text-xs font-medium text-[#cbd5e1] hover:bg-[#1e2736] cursor-pointer whitespace-nowrap shrink-0 w-full sm:w-auto"
          >
            {auditioningSynth ? <Square className="w-3 h-3 text-rose-400" /> : <AudioWaveform className="w-3.5 h-3.5 text-emerald-400" />}
            {auditioningSynth ? 'Stop Synth' : 'Test Synth Beat'}
          </button>
        </div>
      </section>

      {/* AI Voiceover & Mic Narration */}
      <section className="rounded-xl border border-[#232c3b] bg-[#11161f] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#f1f5f9]">AI Voiceover &amp; Mic Narration</h3>
            <p className="text-xs text-[#94a3b8] mt-0.5">
              Generate a studio voiceover, record your mic directly, or enable browser speech synthesis.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-[#cbd5e1] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={project.autoDuck}
              onChange={(e) =>
                onUpdateProject((prev) => ({ ...prev, autoDuck: e.target.checked }))
              }
              className="rounded border-[#313d50] bg-[#171e2a] text-[#3b82f6] focus:ring-[#3b82f6]"
            />
            Auto-duck music under voice
          </label>
        </div>

        {/* Music Mix & Ducking Controls */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 rounded-lg border border-[#232c3b] bg-[#0a0e14]/70 p-3.5">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#cbd5e1]">Music Volume</span>
              <span className="font-mono text-[#94a3b8]">
                {project.musicVolume ?? 75}%
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  onUpdateProject((prev) => ({
                    ...prev,
                    musicVolume: Math.max(0, (prev.musicVolume ?? 75) - 5),
                  }))
                }
                aria-label="Decrease music volume"
                className="w-9 h-9 sm:w-7 sm:h-7 rounded border border-[#232c3b] bg-[#171e2a] text-xs font-mono text-[#cbd5e1] hover:bg-[#1e2736] cursor-pointer flex items-center justify-center shrink-0"
              >
                -
              </button>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={project.musicVolume ?? 75}
                onChange={(e) =>
                  onUpdateProject((prev) => ({
                    ...prev,
                    musicVolume: Number(e.target.value),
                  }))
                }
                className="flex-1 min-w-0 accent-[#3b82f6] cursor-pointer"
              />
              <button
                type="button"
                onClick={() =>
                  onUpdateProject((prev) => ({
                    ...prev,
                    musicVolume: Math.min(100, (prev.musicVolume ?? 75) + 5),
                  }))
                }
                aria-label="Increase music volume"
                className="w-9 h-9 sm:w-7 sm:h-7 rounded border border-[#232c3b] bg-[#171e2a] text-xs font-mono text-[#cbd5e1] hover:bg-[#1e2736] cursor-pointer flex items-center justify-center shrink-0"
              >
                +
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs gap-2">
              <span className="font-medium text-[#cbd5e1]">
                Duck Music Level {project.autoDuck ? '(During Voice)' : '(Disabled)'}
              </span>
              <span className="font-mono text-[#3b82f6] shrink-0">
                {project.duckLevel ?? 25}%
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!project.autoDuck}
                onClick={() =>
                  onUpdateProject((prev) => ({
                    ...prev,
                    duckLevel: Math.max(0, (prev.duckLevel ?? 25) - 5),
                  }))
                }
                aria-label="Reduce ducked music level"
                className="w-9 h-9 sm:w-7 sm:h-7 rounded border border-[#232c3b] bg-[#171e2a] text-xs font-mono text-[#cbd5e1] hover:bg-[#1e2736] cursor-pointer disabled:opacity-40 flex items-center justify-center shrink-0"
              >
                -
              </button>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                disabled={!project.autoDuck}
                value={project.duckLevel ?? 25}
                onChange={(e) =>
                  onUpdateProject((prev) => ({
                    ...prev,
                    duckLevel: Number(e.target.value),
                  }))
                }
                className="flex-1 min-w-0 accent-[#3b82f6] cursor-pointer disabled:opacity-40"
              />
              <button
                type="button"
                disabled={!project.autoDuck}
                onClick={() =>
                  onUpdateProject((prev) => ({
                    ...prev,
                    duckLevel: Math.min(100, (prev.duckLevel ?? 25) + 5),
                  }))
                }
                aria-label="Increase ducked music level"
                className="w-9 h-9 sm:w-7 sm:h-7 rounded border border-[#232c3b] bg-[#171e2a] text-xs font-mono text-[#cbd5e1] hover:bg-[#1e2736] cursor-pointer disabled:opacity-40 flex items-center justify-center shrink-0"
              >
                +
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {/* Gemini Voiceover */}
          <div className="rounded-lg border border-[#232c3b] bg-[#0a0e14]/70 p-3.5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#cbd5e1]">Gemini Studio Voice</span>
              <select
                value={geminiVoice}
                onChange={(e) => setGeminiVoice(e.target.value)}
                className="w-full sm:w-auto min-h-[38px] sm:min-h-0 rounded-md border border-[#232c3b] bg-[#171e2a] px-2 py-1 text-sm sm:text-xs text-[#e2e8f0] focus:outline-none focus:border-[#3b82f6]"
              >
                {GEMINI_VOICES.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => void handleGenerateGeminiVoice()}
              disabled={generatingGeminiVo}
              className="w-full min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-2 rounded-lg bg-[#3b82f6] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#60a5fa] transition-colors cursor-pointer disabled:opacity-50"
            >
              {generatingGeminiVo ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
              Generate Gemini AI Voice
            </button>
          </div>

          {/* Hugging Face TTS Option */}
          <div className="rounded-lg border border-[#232c3b] bg-[#0a0e14]/70 p-3.5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#cbd5e1]">Hugging Face TTS</span>
              <select
                value={hfModel}
                onChange={(e) => setHfModel(e.target.value)}
                className="w-full sm:max-w-44 min-h-[38px] sm:min-h-0 truncate rounded-md border border-[#232c3b] bg-[#171e2a] px-2 py-1 text-sm sm:text-xs text-[#e2e8f0] focus:outline-none focus:border-[#3b82f6]"
              >
                {HF_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => void handleGenerateHfVoice()}
              disabled={generatingHfVo}
              className="w-full min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-2 rounded-lg border border-[#313d50] bg-[#171e2a] px-3.5 py-2 text-xs font-medium text-[#e2e8f0] hover:bg-[#1e2736] transition-colors cursor-pointer disabled:opacity-50"
            >
              {generatingHfVo ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Volume2 className="w-3.5 h-3.5" />}
              Generate HF AI Voice
            </button>
          </div>
        </div>

        {/* Mic Recorder + Speech Fallback */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3 pt-2">
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => void handleToggleMicRecording()}
              className={`min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 sm:px-3.5 py-2 text-xs font-semibold transition-colors text-center leading-tight sm:whitespace-nowrap cursor-pointer ${
                recording
                  ? 'bg-rose-600 text-white hover:bg-rose-500'
                  : 'border border-[#313d50] bg-[#171e2a] text-[#f1f5f9] hover:bg-[#1e2736]'
              }`}
            >
              {recording ? <Square className="w-3.5 h-3.5 shrink-0" /> : <Mic className="w-3.5 h-3.5 text-rose-400 shrink-0" />}
              <span>{recording ? 'Stop Recording' : 'Record Mic'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleTranscribeVoiceover()}
              disabled={transcribing || (!lastRecordedBlobRef.current && !voiceoverUrl)}
              className="min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#232c3b] bg-[#171e2a] px-2.5 sm:px-3 py-2 text-xs font-medium text-[#cbd5e1] hover:bg-[#1e2736] transition-colors text-center leading-tight sm:whitespace-nowrap cursor-pointer disabled:opacity-40"
            >
              {transcribing ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <Sparkles className="w-3.5 h-3.5 text-[#3b82f6] shrink-0" />}
              <span>Sync Mic to Script</span>
            </button>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-[#cbd5e1] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={useBrowserSpeech}
              onChange={(e) => onToggleBrowserSpeech(e.target.checked)}
              className="w-4 h-4 rounded border-[#313d50] bg-[#171e2a] text-[#3b82f6] focus:ring-[#3b82f6]"
            />
            Browser speech fallback (when no audio take)
          </label>
        </div>

        {voStatus && (
          <p className="text-xs text-[#94a3b8]">{voStatus}</p>
        )}

        {voiceoverUrl && (
          <div className="space-y-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3">
            <div className="flex items-center gap-2 sm:gap-3">
              <audio controls src={voiceoverUrl} className="h-9 flex-1 min-w-0" />
              <button
                type="button"
                onClick={() => {
                  lastRecordedBlobRef.current = null;
                  setVoiceDurationSec(null);
                  onVoiceoverChange(null, null);
                  setVoStatus('Voiceover removed.');
                }}
                aria-label="Remove voiceover"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-[#94a3b8] hover:text-rose-400 hover:bg-[#171e2a] transition-colors cursor-pointer shrink-0"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-emerald-500/15">
              <span className="text-[11px] font-mono text-emerald-300/90">
                {voiceDurationSec ? `Voice: ${voiceDurationSec.toFixed(1)}s` : 'Measuring voice...'} · Scenes: {project.beats.reduce((s, b) => s + b.duration, 0).toFixed(1)}s
              </span>
              <button
                type="button"
                onClick={() => {
                  void (async () => {
                    const source = lastRecordedBlobRef.current ?? voiceoverUrl;
                    const aligned = await alignBeatsToAudio(project.beats, source, voiceDurationSec);
                    if (aligned.duration) {
                      setVoiceDurationSec(aligned.duration);
                      const durById = new Map(aligned.beats.map((b) => [b.id, b.duration]));
                      onUpdateProject((prev) => ({
                        ...prev,
                        beats: aligned.beats.length === prev.beats.length
                          ? prev.beats.map((b, idx) => ({
                              ...b,
                              duration: durById.get(b.id) ?? aligned.beats[idx]?.duration ?? b.duration,
                            }))
                          : prev.beats,
                      }));
                      setVoStatus(`Pause-synced ${project.beats.length} scenes cleanly to ${aligned.duration.toFixed(1)}s voiceover.`);
                    }
                  })();
                }}
                className="min-h-[34px] sm:min-h-0 rounded-md border border-[#3b82f6]/45 bg-[#3b82f6]/15 px-2.5 py-1 text-[11px] font-semibold text-[#dbeafe] hover:bg-[#3b82f6]/25 cursor-pointer"
              >
                Sync Scene Timing to Voice
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
