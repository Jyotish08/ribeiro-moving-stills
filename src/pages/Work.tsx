import { Layout } from "@/components/Layout";
import { ProjectListItem } from "@/components/ProjectListItem";
import { artworksByDate } from "@/data/artworks";

const Work = () => {
  return (
    <Layout showEchelonFooter>
      {/* Header */}
      <section className="container-wide pt-16 md:pt-24 pb-16 md:pb-20">
        <h1 className="font-display text-6xl md:text-8xl lg:text-9xl font-bold tracking-tight">
          Projects
        </h1>
        <p className="mt-6 max-w-md text-muted-foreground">
          AI images, AI video, paint and pixels, web and UI — each piece comes with a voice memo recorded the moment it was made.
        </p>
      </section>

      {/* Artwork List */}
      <section className="pb-24 border-t border-separator">
        {artworksByDate.map((artwork) => (
          <ProjectListItem key={artwork.id} artwork={artwork} />
        ))}
      </section>
    </Layout>
  );
};

export default Work;
