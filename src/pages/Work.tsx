import { useState } from "react";
import { Plus } from "lucide-react";
import { Layout } from "@/components/Layout";
import { ProjectListItem } from "@/components/ProjectListItem";
import { NewEntrySheet } from "@/components/NewEntrySheet";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { resetDemoData, useArtworks, useHasLocalChanges } from "@/data/artworkStore";

const Work = () => {
  const artworksByDate = useArtworks();
  const hasLocalChanges = useHasLocalChanges();
  const [newOpen, setNewOpen] = useState(false);

  return (
    <Layout showEchelonFooter>
      {/* Header */}
      <section className="container-wide pt-16 md:pt-24 pb-16 md:pb-20">
        <h1 className="font-display text-6xl md:text-8xl lg:text-9xl font-bold tracking-tight">
          Projects
        </h1>
        <div className="mt-6 flex flex-col md:flex-row md:items-end md:justify-between gap-8">
          <p className="max-w-md text-muted-foreground">
            AI images, AI video, paint and pixels, web and UI — each piece comes with a voice memo recorded the moment it was made.
          </p>
          <div className="flex items-center gap-6">
            {hasLocalChanges && (
              <AlertDialog>
                <AlertDialogTrigger className="text-xs uppercase tracking-widest text-muted-foreground hover-highlight">
                  Reset demo data
                </AlertDialogTrigger>
                <AlertDialogContent className="border-separator">
                  <AlertDialogHeader>
                    <AlertDialogTitle className="font-display">Reset demo data?</AlertDialogTitle>
                    <AlertDialogDescription>
                      This removes every piece and voice memo you added in this browser and brings back the original five samples.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel className="rounded-none">Keep my entries</AlertDialogCancel>
                    <AlertDialogAction onClick={resetDemoData} className="rounded-none bg-destructive text-destructive-foreground hover:bg-destructive/90">
                      Reset
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            )}
            <button
              type="button"
              onClick={() => setNewOpen(true)}
              className="inline-flex items-center gap-2 bg-accent text-accent-foreground px-5 py-3 text-xs uppercase tracking-widest transition-transform duration-300 hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <Plus size={14} aria-hidden /> New entry
            </button>
          </div>
        </div>
      </section>

      {/* Artwork List */}
      <section className="pb-24 border-t border-separator">
        {artworksByDate.map((artwork) => (
          <ProjectListItem key={artwork.id} artwork={artwork} />
        ))}
      </section>

      <NewEntrySheet open={newOpen} onOpenChange={setNewOpen} />
    </Layout>
  );
};

export default Work;
