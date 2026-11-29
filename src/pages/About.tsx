import { Layout } from "@/components/Layout";

const About = () => {
  return (
    <Layout showEchelonFooter>
      <section className="container-wide py-16 md:py-24">
        <div className="max-w-3xl space-y-12">
          {/* Content */}
          <div>
            <h1 className="text-display mb-8 animate-fade-in-up">About ARA</h1>
            
            <div className="space-y-6 text-lg md:text-xl leading-relaxed text-muted-foreground animate-fade-in-up" style={{ animationDelay: "0.1s" }}>
              <p>
                <span className="text-foreground">ARA</span> is a private, local-first personal archive and creative mirror for your code breakthroughs, proofs, essays, music, and visual work.
              </p>
              <p>
                Every entry can lock an original voice memo from the moment it was made, paired with an append-only revisit timeline so you can hear how your conviction and thinking evolve over time.
              </p>
              <p>
                All artifacts, voice capsules, and notes are stored privately in your browser's IndexedDB. Export your archive as JSON anytime.
              </p>
            </div>
          </div>
        </div>
      </section>
    </Layout>
  );
};

export default About;
