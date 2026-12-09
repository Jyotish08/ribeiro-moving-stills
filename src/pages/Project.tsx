import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Download, EyeOff, GitBranch, Mic, MoreHorizontal, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { InlineAudioPlayer } from "@/components/InlineAudioPlayer";
import { Layout } from "@/components/Layout";
import { MediaPreview } from "@/components/MediaPreview";
import { NewEntrySheet } from "@/components/NewEntrySheet";
import { VoiceCapsuleRecorder } from "@/components/VoiceCapsuleRecorder";
import type { RecordedTake } from "@/components/VoiceRecorder";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Artwork } from "@/data/artworks";
import {
  addRevisitMemo,
  exportArchiveBlob,
  removeArtwork,
  todayISODate,
  useArtwork,
  useArtworks,
  useStoreReady,
} from "@/data/artworkStore";
import { getChildren } from "@/data/lineage";
import { useAuth } from "@/context/AuthContext";
import { downloadJsonFile, useResolvedMediaUrl } from "@/lib/media";
import { getPublishedArtworkStatus, publishArtwork, unpublishArtwork } from "@/lib/publish";
import { isCloudMirrorConfigured } from "@/lib/supabase";

function editorialDate(iso: string) {
  return new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function BranchThumb({ artwork }: { artwork: Artwork }) {
  const source = artwork.mediaPreview.kind === "image" ? artwork.mediaPreview.src : artwork.mediaPreview.poster;
  const src = useResolvedMediaUrl(source);
  return <img src={src} alt="" className="h-12 w-16 shrink-0 object-cover" />;
}

export default function Project() {
  const { id } = useParams();
  const artwork = useArtwork(id);
  const all = useArtworks();
  const ready = useStoreReady();
  const navigate = useNavigate();
  const { user, setAuthOpen } = useAuth();
  const [branchOpen, setBranchOpen] = useState(false);
  const [reflecting, setReflecting] = useState(false);
  const [reflectionTake, setReflectionTake] = useState<RecordedTake | null>(null);
  const [savingReflection, setSavingReflection] = useState(false);
  const [blind, setBlind] = useState(false);
  const [revealed, setRevealed] = useState(true);
  const [publishedSlug, setPublishedSlug] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);

  useEffect(() => {
    if (!id || !isCloudMirrorConfigured) return;
    getPublishedArtworkStatus(id).then((status) => setPublishedSlug(status?.slug ?? null));
  }, [id, user]);

  useEffect(() => {
    setReflecting(false);
    setReflectionTake(null);
    setBlind(Boolean(artwork?.blindRevealDefault));
    setRevealed(!artwork?.blindRevealDefault);
  }, [artwork?.id, artwork?.blindRevealDefault]);

  if (!artwork) {
    if (!ready) return <div className="min-h-screen bg-background" aria-busy="true" />;
    return <Navigate to="/" replace />;
  }

  const parent = artwork.parentId ? all.find((item) => item.id === artwork.parentId) : undefined;
  const children = getChildren(artwork, all);
  const revisits = artwork.revisitMemos ?? [];
  const hasVisual = (artwork as Artwork & { hasVisualCover?: boolean }).hasVisualCover !== false;

  const togglePublished = async () => {
    if (publishing) return;
    if (!isCloudMirrorConfigured || !user) {
      setAuthOpen(true);
      return;
    }
    setPublishing(true);
    try {
      if (publishedSlug) {
        await unpublishArtwork(artwork.id);
        setPublishedSlug(null);
        toast.success("Piece is private");
      } else {
        const result = await publishArtwork(artwork);
        setPublishedSlug(result.slug);
        toast.success("Piece is public");
      }
    } catch (error) {
      toast.error("Couldn’t update sharing", { description: (error as Error).message });
    } finally {
      setPublishing(false);
    }
  };

  const saveReflection = async () => {
    if (!reflectionTake || savingReflection) return;
    setSavingReflection(true);
    try {
      await addRevisitMemo(artwork.id, reflectionTake);
      setReflectionTake(null);
      setReflecting(false);
      toast.success("Reflection added");
    } catch (error) {
      toast.error("Couldn’t save reflection", { description: (error as Error).message });
    } finally {
      setSavingReflection(false);
    }
  };

  const deletePiece = async () => {
    if (!window.confirm(`Delete “${artwork.title}” from this browser?`)) return;
    const deleted = await removeArtwork(artwork.id);
    if (!deleted) {
      toast("This starter piece stays in the sample wall.");
      return;
    }
    navigate("/");
    toast.success("Piece deleted");
  };

  const turnOnBlindReveal = () => {
    setBlind(true);
    setRevealed(false);
  };

  return (
    <Layout hideHeader hideFooter>
      <div className="min-h-screen bg-background">
        <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#0D0E12]/90 backdrop-blur-xl">
          <div className="mx-auto flex h-16 max-w-[1480px] items-center justify-between px-5 sm:px-8 lg:px-12">
            <Link to="/" className="inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground">
              <ArrowLeft size={15} aria-hidden /> Wall
            </Link>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={togglePublished}
                disabled={publishing}
                className="inline-flex items-center rounded-full border border-white/10 p-1 text-xs disabled:opacity-50"
                aria-label={publishedSlug ? "Make piece private" : "Make piece public"}
              >
                <span className={`rounded-full px-3 py-1.5 ${!publishedSlug ? "bg-white/[0.09] text-foreground" : "text-muted-foreground"}`}>Private</span>
                <span className={`rounded-full px-3 py-1.5 ${publishedSlug ? "bg-white/[0.09] text-foreground" : "text-muted-foreground"}`}>Public</span>
              </button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button type="button" className="grid h-9 w-9 place-items-center rounded-full text-muted-foreground hover:bg-white/[0.06] hover:text-foreground" aria-label="More options">
                    <MoreHorizontal size={18} aria-hidden />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48 rounded-xl border-white/10 bg-[#14161D] p-1.5">
                  <DropdownMenuItem onClick={turnOnBlindReveal} className="gap-2 rounded-lg text-sm">
                    <EyeOff size={14} aria-hidden /> Blind Reveal
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={async () => {
                      const blob = await exportArchiveBlob();
                      downloadJsonFile(`ara-${todayISODate()}.json`, blob);
                    }}
                    className="gap-2 rounded-lg text-sm"
                  >
                    <Download size={14} aria-hidden /> Export JSON
                  </DropdownMenuItem>
                  <DropdownMenuSeparator className="bg-white/[0.08]" />
                  <DropdownMenuItem onClick={deletePiece} className="gap-2 rounded-lg text-sm text-muted-foreground focus:text-foreground">
                    <Trash2 size={14} aria-hidden /> Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </header>

        {blind && !revealed ? (
          <section className="grid min-h-[calc(100vh-4rem)] place-items-center px-6 text-center">
            <div className="max-w-xl">
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">See the work before the story</p>
              <h1 className="mt-5 text-4xl font-medium tracking-[-0.05em] sm:text-6xl">{artwork.title}</h1>
              <button type="button" onClick={() => setRevealed(true)} className="mt-8 rounded-full bg-foreground px-5 py-2.5 text-sm font-medium text-background">
                Reveal the story
              </button>
            </div>
          </section>
        ) : (
          <>
            <main className="mx-auto max-w-[1480px] px-5 py-8 sm:px-8 sm:py-12 lg:px-12 lg:py-16">
              <section className="grid gap-10 lg:grid-cols-12 lg:gap-14">
                <div className="lg:col-span-7">
                  {hasVisual ? (
                    <div className="overflow-hidden border border-white/[0.08] bg-[#14161D]">
                      <MediaPreview preview={artwork.mediaPreview} liveUrl={artwork.liveUrl} title={artwork.title} mode="full" />
                    </div>
                  ) : (
                    <div className="flex aspect-[4/3] items-end border border-white/[0.08] bg-[#14161D] p-8">
                      <p className="max-w-xl text-3xl font-medium leading-tight tracking-[-0.04em]">“{artwork.initialDriveNote}”</p>
                    </div>
                  )}
                </div>

                <div className="flex flex-col justify-center lg:col-span-5 lg:py-8">
                  <p className="font-mono text-[10px] text-muted-foreground">
                    {editorialDate(artwork.dateCreated)} · {artwork.eraLabel} · {artwork.emotionTag}
                  </p>
                  <h1 className="mt-5 text-[clamp(3rem,6vw,6.7rem)] font-medium leading-[0.92] tracking-[-0.065em]">{artwork.title}</h1>
                  <blockquote className="mt-8 max-w-xl text-lg leading-relaxed text-foreground/82 sm:text-xl">
                    “{artwork.initialDriveNote}”
                  </blockquote>
                  {artwork.audioUrl && (
                    <div className="mt-7 max-w-md">
                      <InlineAudioPlayer src={artwork.audioUrl} durationSeconds={artwork.audioMeta.durationSeconds} original label={`${artwork.title} original voice note`} />
                    </div>
                  )}
                  {(artwork.retrospectiveNotes || artwork.aiRecipe?.notes) && (
                    <p className="mt-8 max-w-lg text-sm leading-relaxed text-muted-foreground">
                      {artwork.aiRecipe?.notes || artwork.retrospectiveNotes?.[0]?.note}
                    </p>
                  )}
                </div>
              </section>

              <section className="mx-auto max-w-3xl pb-24 pt-24 sm:pt-32" aria-labelledby="evolution-title">
                {parent && (
                  <Link to={`/work/${parent.id}`} className="mb-8 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
                    ↑ Branched from {parent.title}
                  </Link>
                )}
                <h2 id="evolution-title" className="text-2xl font-medium tracking-[-0.03em]">Evolution</h2>

                <div className="relative mt-10 space-y-10 before:absolute before:bottom-4 before:left-[5px] before:top-2 before:w-px before:bg-white/10">
                  <div className="relative pl-8">
                    <span className="absolute left-0 top-1.5 h-2.5 w-2.5 rounded-full bg-foreground" aria-hidden />
                    <p className="font-mono text-[10px] text-muted-foreground">{editorialDate(artwork.dateCreated)}</p>
                    <p className="mt-2 text-base leading-relaxed text-foreground/85">The piece entered the archive.</p>
                  </div>

                  {revisits.map((memo, index) => (
                    <div key={memo.id} className="relative pl-8">
                      <span className="absolute left-[2px] top-1.5 h-1.5 w-1.5 rounded-full bg-muted-foreground" aria-hidden />
                      <p className="font-mono text-[10px] text-muted-foreground">{editorialDate(memo.recordedAt)} · Reflection {index + 1}</p>
                      {memo.note && <p className="mt-2 text-base leading-relaxed text-foreground/85">“{memo.note}”</p>}
                      <div className="mt-4 max-w-sm">
                        <InlineAudioPlayer src={memo.audioUrl} durationSeconds={memo.durationSec} compact label={`Reflection ${index + 1}`} />
                      </div>
                    </div>
                  ))}

                  {children.map((child) => (
                    <div key={child.id} className="relative pl-8">
                      <span className="absolute left-[2px] top-1.5 h-1.5 w-1.5 rounded-full bg-muted-foreground" aria-hidden />
                      <p className="font-mono text-[10px] text-muted-foreground">{editorialDate(child.dateCreated)} · New direction</p>
                      <div className="mt-3 flex items-center gap-4">
                        <BranchThumb artwork={child} />
                        <div className="min-w-0 flex-1">
                          <Link to={`/work/${child.id}`} className="font-medium hover:underline">{child.title}</Link>
                          <p className="mt-1 truncate text-sm text-muted-foreground">{child.branchNote || child.initialDriveNote}</p>
                        </div>
                        <Link to={`/work/${child.id}`} className="text-xs text-muted-foreground hover:text-foreground">Compare</Link>
                      </div>
                    </div>
                  ))}
                </div>

                {reflecting && (
                  <div className="mt-10 border-t border-white/[0.08] pt-6">
                    <VoiceCapsuleRecorder take={reflectionTake} onTakeChange={setReflectionTake} compact />
                    {reflectionTake && (
                      <div className="mt-4 flex justify-end gap-2">
                        <button type="button" onClick={() => {
                          setReflecting(false);
                          setReflectionTake(null);
                        }} className="rounded-full px-4 py-2 text-sm text-muted-foreground hover:text-foreground">Cancel</button>
                        <button type="button" onClick={saveReflection} disabled={savingReflection} className="rounded-full bg-foreground px-5 py-2 text-sm font-medium text-background disabled:opacity-40">
                          {savingReflection ? "Saving…" : "Save reflection"}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <div className="mt-12 flex flex-wrap gap-3 border-t border-white/[0.08] pt-6">
                  <button type="button" onClick={() => setReflecting((value) => !value)} className="inline-flex items-center gap-2 rounded-full border border-white/10 px-4 py-2.5 text-sm text-muted-foreground hover:text-foreground">
                    <Mic size={14} aria-hidden /> Add Reflection
                  </button>
                  <button type="button" onClick={() => setBranchOpen(true)} className="inline-flex items-center gap-2 rounded-full border border-white/10 px-4 py-2.5 text-sm text-muted-foreground hover:text-foreground">
                    <GitBranch size={14} aria-hidden /> Branch Piece
                  </button>
                </div>
              </section>
            </main>
          </>
        )}
      </div>

      <NewEntrySheet open={branchOpen} onOpenChange={setBranchOpen} parent={artwork} onCreated={(createdId) => navigate(`/work/${createdId}`)} />
    </Layout>
  );
}
