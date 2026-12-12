import { Layout } from "@/components/Layout";

const About = () => {
  return (
    <Layout>
      <section className="container-wide py-16 md:py-24">
        <div className="max-w-2xl space-y-10">
          <div className="space-y-4">
            <p className="text-xs text-muted-foreground">About</p>
            <h1 className="text-display text-foreground">
              A quiet studio for the work and the voice behind it.
            </h1>
          </div>

          <div className="space-y-6 text-base md:text-lg leading-relaxed text-muted-foreground">
            <p>
              <span className="text-foreground">ARA</span> keeps your notes, images, sketches, sound, and code together in one local place.
            </p>
            <p>
              Each piece can hold a short voice note from the moment it was made, followed by later reflections so you can listen back and notice how your thinking shifted over time.
            </p>
            <p>
              Everything stays privately in your browser's IndexedDB. Export your archive as JSON whenever you want a backup.
            </p>
          </div>
        </div>
      </section>
    </Layout>
  );
};

export default About;
