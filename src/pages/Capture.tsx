import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Check, ImagePlus, Link2, X } from "lucide-react";
import { toast } from "sonner";
import { Layout } from "@/components/Layout";
import { VoiceRecorder, type RecordedTake } from "@/components/VoiceRecorder";
import { Button } from "@/components/ui/button";
import { addArtwork, useStoreReady } from "@/data/artworkStore";
import type { MediaPreview } from "@/data/artworks";
import { buildSparkInput } from "@/lib/capture";
import { MAX_VIDEO_BYTES, blobToDataUrl, imageFileToDataUrl, normalizeLiveUrl, videoPosterDataUrl } from "@/lib/media";

const fieldClass = "w-full min-w-0 bg-transparent border-b border-separator py-3 text-base text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-accent";

export default function Capture() {
  const navigate = useNavigate();
  const ready = useStoreReady();
  const fileRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [drive, setDrive] = useState("");
  const [take, setTake] = useState<RecordedTake | null>(null);
  const [recordingBusy, setRecordingBusy] = useState(false);
  const [media, setMedia] = useState<MediaPreview | null>(null);
  const [mediaName, setMediaName] = useState("");
  const [mediaBusy, setMediaBusy] = useState(false);
  const [showLink, setShowLink] = useState(false);
  const [link, setLink] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const normalizedLink = normalizeLiveUrl(link);
  const invalidLink = Boolean(link.trim() && !normalizedLink);

  const pickFile = async (file: File | undefined) => {
    if (!file || mediaBusy || saving) return;
    setMediaBusy(true);
    setError(null);
    try {
      if (file.type.startsWith("image/")) {
        setMedia({ kind: "image", src: await imageFileToDataUrl(file), alt: "Quick Spark rough image" });
      } else if (file.type.startsWith("video/")) {
        if (file.size > MAX_VIDEO_BYTES) throw new Error("Choose a shorter video, up to 25 MB.");
        const [src, poster] = await Promise.all([blobToDataUrl(file), videoPosterDataUrl(file)]);
        setMedia({ kind: "video", src, poster, alt: "Quick Spark rough video" });
      } else throw new Error("Choose an image or a short video.");
      setMediaName(file.name);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setMediaBusy(false);
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready || recordingBusy || mediaBusy || saving || invalidLink) return;
    setSaving(true);
    setError(null);
    try {
      const spark = await addArtwork(buildSparkInput({ title, drive, take, media, liveUrl: normalizedLink }));
      toast.success("Spark saved");
      navigate(`/work/${spark.id}`);
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  };

  return (
    <Layout hideFooter>
      <section className="max-w-xl mx-auto px-6 pt-6 sm:pt-10 pb-12">
        <Button asChild variant="ghost" size="sm" className="px-0 text-muted-foreground">
          <Link to="/work"><ArrowLeft aria-hidden /> Projects</Link>
        </Button>
        <h1 className="font-display text-4xl sm:text-5xl font-bold mt-5">Quick Spark</h1>
        <p className="text-label mt-3">Recorded when made</p>

        <form onSubmit={save} className="mt-3 space-y-6">
          <VoiceRecorder quickCapture onConfirm={setTake} onBusyChange={setRecordingBusy} />

          <div
            className="border border-dashed border-separator p-4 space-y-3"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const file = e.dataTransfer.files[0];
              if (file) pickFile(file);
              else {
                const url = e.dataTransfer.getData("text/uri-list") || e.dataTransfer.getData("text/plain");
                if (url) { setLink(url.trim()); setShowLink(true); }
              }
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button type="button" variant="ghost" className="px-0 text-sm" onClick={() => fileRef.current?.click()} disabled={mediaBusy || saving}>
                <ImagePlus aria-hidden /> {mediaBusy ? "Preparing…" : "Image or short video"}
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setShowLink(true)}>
                <Link2 aria-hidden /> Live URL
              </Button>
            </div>
            <input ref={fileRef} type="file" accept="image/*,video/*" aria-label="Image or short video" className="sr-only" onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ""; }} />
            {media && (
              <div className="flex items-center gap-3">
                <img src={media.kind === "image" ? media.src : media.poster} alt={media.alt} className="w-16 h-16 shrink-0 object-cover" />
                <span className="flex-1 min-w-0 truncate text-sm text-muted-foreground">{mediaName}</span>
                <Button type="button" variant="ghost" size="icon" aria-label="Remove media" onClick={() => { setMedia(null); setMediaName(""); }}><X aria-hidden /></Button>
              </div>
            )}
            {showLink && (
              <input aria-label="Live URL" inputMode="url" autoComplete="url" spellCheck={false} className={fieldClass} placeholder="https://…" value={link} onChange={(e) => setLink(e.target.value)} aria-invalid={invalidLink} aria-describedby={invalidLink ? "capture-url-error" : undefined} />
            )}
            {invalidLink && <p id="capture-url-error" className="text-sm text-destructive">Enter a valid web address.</p>}
          </div>

          <div>
            <label htmlFor="spark-drive" className="text-label">Raw drive note <span className="normal-case">(optional)</span></label>
            <input id="spark-drive" className={fieldClass} placeholder="What hit you just now?" value={drive} onChange={(e) => setDrive(e.target.value)} />
          </div>
          <div>
            <label htmlFor="spark-title" className="text-label">Title <span className="normal-case">(optional)</span></label>
            <input id="spark-title" className={fieldClass} placeholder="Spark — right now" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" size="lg" className="w-full h-14 bg-accent text-accent-foreground text-base" disabled={!ready || recordingBusy || mediaBusy || saving || invalidLink}>
            <Check aria-hidden /> {saving ? "Saving…" : "Save Spark"}
          </Button>
        </form>
      </section>
    </Layout>
  );
}