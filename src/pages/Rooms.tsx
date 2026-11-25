import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ArrowUp, ArrowDown, Plus, Trash2, EyeOff, Mic, Globe, Copy } from "lucide-react";
import { toast } from "sonner";
import { Layout } from "@/components/Layout";
import { VoiceRecorder, type RecordedTake } from "@/components/VoiceRecorder";
import { Button } from "@/components/ui/button";
import { MEDIUM_LABELS, formatArtworkDate } from "@/data/artworks";
import { useArtworks } from "@/data/artworkStore";
import { useAuth } from "@/context/AuthContext";
import { getPublishedRoomSlugs, publishRoom, unpublishRoom } from "@/lib/publish";
import {
  canCreateRoom,
  createRoom,
  deleteRoom,
  moveArtworkId,
  resolveRoomArtworks,
  useRooms,
} from "@/data/rooms";
import { cn } from "@/lib/utils";

const fieldCls =
  "w-full bg-transparent border-b border-separator py-2 text-base text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-accent transition-colors";

export default function Rooms() {
  const rooms = useRooms();
  const allArtworks = useArtworks();
  const { user, setAuthOpen } = useAuth();
  const [publishedSlugs, setPublishedSlugs] = useState<Record<string, string>>({});
  const [publishingRoomId, setPublishingRoomId] = useState<string | null>(null);

  useEffect(() => {
    getPublishedRoomSlugs().then(setPublishedSlugs);
  }, [user]);

  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [blindMode, setBlindMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [introTake, setIntroTake] = useState<RecordedTake | null>(null);
  const [recorderOpen, setRecorderOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 5) {
        toast.info("Rooms hold up to 5 curated pieces.");
        return prev;
      }
      return [...prev, id];
    });
  };

  const resetForm = () => {
    setTitle("");
    setSubtitle("");
    setBlindMode(false);
    setSelectedIds([]);
    setIntroTake(null);
    setRecorderOpen(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCreateRoom({ title, artworkIds: selectedIds }) || saving) return;
    setSaving(true);
    try {
      await createRoom({
        title,
        subtitle,
        artworkIds: selectedIds,
        blindMode,
        ...(introTake
          ? { introAudioUrl: introTake.audioUrl, introDurationSec: introTake.durationSeconds }
          : {}),
      });
      toast.success("Exhibition room created");
      resetForm();
      setCreating(false);
    } catch (err) {
      toast.error("Could not create room", { description: (err as Error).message });
    } finally {
      setSaving(false);
    }
  };

  const selectedArtworks = resolveRoomArtworks({ artworkIds: selectedIds }, allArtworks);

  return (
    <Layout showEchelonFooter>
      <section className="container-wide pt-16 md:pt-24 pb-12 md:pb-16">
        <h1 className="font-display text-6xl md:text-8xl lg:text-9xl font-bold tracking-tight">
          Rooms
        </h1>
        <div className="mt-6 flex flex-col md:flex-row md:items-end md:justify-between gap-8">
          <p className="max-w-md text-muted-foreground">
            Curated sequences of three to five pieces, paired with an optional room intro note and blind reveal pacing.
          </p>
          <button
            type="button"
            onClick={() => setCreating((v) => !v)}
            className="self-start md:self-auto inline-flex items-center gap-2 bg-accent text-accent-foreground px-5 py-3 text-xs uppercase tracking-widest transition-transform duration-300 hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Plus size={14} aria-hidden /> {creating ? "Close" : "New room"}
          </button>
        </div>
      </section>

      {creating && (
        <section className="container-wide pb-16">
          <form onSubmit={handleSubmit} className="border border-separator p-6 md:p-10 space-y-8">
            <div className="flex items-center justify-between gap-4 border-b border-separator pb-4">
              <p className="text-label">Curate a new room</p>
              <button
                type="button"
                role="switch"
                aria-checked={blindMode}
                onClick={() => setBlindMode((v) => !v)}
                className={cn(
                  "inline-flex items-center gap-1.5 text-xs uppercase tracking-widest px-3 py-1.5 border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  blindMode
                    ? "bg-accent text-accent-foreground border-accent"
                    : "border-separator text-muted-foreground hover:text-foreground",
                )}
              >
                <EyeOff size={13} aria-hidden /> Blind mode
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              <div className="space-y-1">
                <label htmlFor="room-title" className="text-label">Title</label>
                <input
                  id="room-title"
                  className={fieldCls}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. After Midnight"
                  required
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="room-subtitle" className="text-label">Subtitle (optional)</label>
                <input
                  id="room-subtitle"
                  className={fieldCls}
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  placeholder="A quiet thread connecting these pieces"
                />
              </div>
            </div>

            <div className="space-y-4">
              <div className="flex items-center justify-between gap-4">
                <p className="text-label">Pick 3–5 pieces ({selectedIds.length} selected)</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {allArtworks.map((a) => {
                  const index = selectedIds.indexOf(a.id);
                  const selected = index !== -1;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => toggleSelect(a.id)}
                      aria-pressed={selected}
                      className={cn(
                        "text-left border p-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        selected ? "border-accent bg-accent/5" : "border-separator hover:border-foreground/40",
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display font-medium truncate">{a.title}</span>
                        {selected && (
                          <span className="text-xs tabular-nums px-2 py-0.5 bg-accent text-accent-foreground">
                            {index + 1}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground mt-1">
                        {MEDIUM_LABELS[a.medium]} · {formatArtworkDate(a.dateCreated)}
                      </p>
                    </button>
                  );
                })}
              </div>

              {selectedArtworks.length > 0 && (
                <div className="border-t border-separator pt-4 space-y-2">
                  <p className="text-label">Sequence order</p>
                  <ol className="space-y-2">
                    {selectedArtworks.map((a, idx) => (
                      <li key={a.id} className="flex items-center justify-between gap-4 border border-separator px-4 py-2.5">
                        <span className="text-sm">
                          <span className="text-muted-foreground tabular-nums mr-3">{idx + 1}.</span>
                          {a.title}
                        </span>
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            disabled={idx === 0}
                            aria-label={`Move ${a.title} up`}
                            onClick={() => setSelectedIds((ids) => moveArtworkId(ids, a.id, "up"))}
                          >
                            <ArrowUp size={14} />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            disabled={idx === selectedArtworks.length - 1}
                            aria-label={`Move ${a.title} down`}
                            onClick={() => setSelectedIds((ids) => moveArtworkId(ids, a.id, "down"))}
                          >
                            <ArrowDown size={14} />
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </div>

            <div className="space-y-3">
              <p className="text-label">Room intro voice note (optional, max 20s)</p>
              {introTake && !recorderOpen ? (
                <div className="flex items-center justify-between gap-4 border border-separator px-4 py-3">
                  <span className="inline-flex items-center gap-2 text-sm">
                    <Mic size={14} className="text-accent" aria-hidden /> Intro note ready ({introTake.durationSeconds}s)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setIntroTake(null);
                      setRecorderOpen(true);
                    }}
                    className="text-xs uppercase tracking-widest hover-highlight"
                  >
                    Re-record
                  </button>
                </div>
              ) : recorderOpen ? (
                <VoiceRecorder
                  maxSeconds={20}
                  confirmLabel="Use room intro"
                  onConfirm={(t) => {
                    setIntroTake(t);
                    setRecorderOpen(false);
                  }}
                  onCancel={() => setRecorderOpen(false)}
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setRecorderOpen(true)}
                  className="inline-flex items-center gap-2 text-xs uppercase tracking-widest border border-separator px-4 py-2.5 text-muted-foreground hover:text-foreground transition-colors"
                >
                  <Mic size={13} aria-hidden /> Record 20s room intro
                </button>
              )}
            </div>

            <div className="flex items-center gap-6 border-t border-separator pt-6">
              <Button
                type="submit"
                disabled={!canCreateRoom({ title, artworkIds: selectedIds }) || saving}
                className="bg-accent text-accent-foreground px-6 py-3 text-xs uppercase tracking-widest rounded-none disabled:opacity-40"
              >
                {saving ? "Saving…" : "Create room"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  resetForm();
                  setCreating(false);
                }}
                className="text-xs uppercase tracking-widest text-muted-foreground"
              >
                Cancel
              </Button>
            </div>
          </form>
        </section>
      )}

      <section className="container-wide pb-24 border-t border-separator">
        {rooms.length === 0 ? (
          <p className="py-16 text-muted-foreground">
            No curated rooms yet. Create one to sequence 3–5 pieces into a quiet walkthrough.
          </p>
        ) : (
          <div className="divide-y divide-separator">
            {rooms.map((room) => (
              <article key={room.id} className="py-8 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-3">
                    <h2 className="font-display text-2xl md:text-3xl font-bold tracking-tight">
                      <Link to={`/room/${room.slug}`} className="hover-highlight">
                        {room.title}
                      </Link>
                    </h2>
                    {room.blindMode && (
                      <span className="text-[10px] uppercase tracking-widest px-2 py-0.5 border border-separator text-muted-foreground">
                        Blind mode
                      </span>
                    )}
                  </div>
                  {room.subtitle && <p className="text-muted-foreground">{room.subtitle}</p>}
                  <p className="text-label">
                    {room.artworkIds.length} pieces{room.introAudioUrl ? " · Intro voice note" : ""}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-5 shrink-0">
                  <Link
                    to={`/room/${room.slug}`}
                    className="inline-flex items-center gap-2 text-xs uppercase tracking-widest text-accent hover-highlight"
                  >
                    Enter room <ArrowRight size={14} aria-hidden />
                  </Link>
                  <button
                    type="button"
                    disabled={publishingRoomId === room.id}
                    onClick={async () => {
                      if (!user) {
                        setAuthOpen(true);
                        return;
                      }
                      setPublishingRoomId(room.id);
                      try {
                        const rec = await publishRoom(room, allArtworks);
                        setPublishedSlugs((prev) => ({ ...prev, [room.id]: rec.slug }));
                        toast.success("Room published to Showcase");
                      } catch (err) {
                        toast.error("Publish failed", { description: (err as Error).message });
                      } finally {
                        setPublishingRoomId(null);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 text-xs uppercase tracking-widest border border-separator px-3 py-1.5 hover:border-foreground/40 disabled:opacity-40"
                  >
                    <Globe size={12} aria-hidden />
                    {publishingRoomId === room.id
                      ? "Publishing…"
                      : publishedSlugs[room.id]
                        ? "Update Showcase"
                        : "Publish to Showcase"}
                  </button>
                  {publishedSlugs[room.id] && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          const shareUrl = `${window.location.origin}/s/room/${publishedSlugs[room.id]}`;
                          navigator.clipboard?.writeText(shareUrl);
                          toast.success("Share link copied", { description: shareUrl });
                        }}
                        className="inline-flex items-center gap-1.5 text-xs uppercase tracking-widest text-muted-foreground hover-highlight"
                      >
                        <Copy size={12} aria-hidden /> Copy share link
                      </button>
                      <button
                        type="button"
                        disabled={publishingRoomId === room.id}
                        onClick={async () => {
                          setPublishingRoomId(room.id);
                          try {
                            await unpublishRoom(room.id);
                            setPublishedSlugs((prev) => {
                              const next = { ...prev };
                              delete next[room.id];
                              return next;
                            });
                            toast.success("Room unpublished");
                          } catch (err) {
                            toast.error("Unpublish failed", { description: (err as Error).message });
                          } finally {
                            setPublishingRoomId(null);
                          }
                        }}
                        className="text-xs uppercase tracking-widest text-muted-foreground hover:text-destructive"
                      >
                        Unpublish
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => deleteRoom(room.id)}
                    aria-label={`Delete ${room.title}`}
                    className="text-muted-foreground hover:text-destructive transition-colors"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </Layout>
  );
}
