import Link from "next/link";
import { ArrowRight, Clapperboard, ImageIcon, Music2, Sparkles, Wand2, Zap } from "lucide-react";

const features = [
  { icon: Clapperboard, title: "AI Video Studio", desc: "Script, generate scenes, narrate, and export video projects." },
  { icon: Music2, title: "AI Music Studio", desc: "Create tracks from prompts with style, mood, and lyrics controls." },
  { icon: ImageIcon, title: "AI Image Studio", desc: "Generate and iterate on visuals with prompt history and reuse." },
  { icon: Wand2, title: "Editor & Clipper", desc: "Timeline editing, captions, overlays, and smart clip suggestions." },
  { icon: Sparkles, title: "Animation & Stories", desc: "Build scene-based stories with narration and exportable previews." },
  { icon: Zap, title: "Automations", desc: "Schedule recurring content creation and approved publishing flows." },
];

export default function HomePage() {
  return (
    <main className="min-h-screen">
      <header className="mx-auto flex max-w-7xl items-center justify-between px-6 py-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-accent to-accent-2 font-bold text-white">M</div>
          <span className="text-lg font-semibold tracking-tight">MJA Studio Pro</span>
        </div>
        <div className="flex items-center gap-3">
          <Link href="/login" className="rounded-lg px-4 py-2 text-sm text-muted hover:text-text">Sign in</Link>
          <Link href="/register" className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent/90">Create account</Link>
        </div>
      </header>

      <section className="mx-auto max-w-7xl px-6 pb-20 pt-16 md:pt-24">
        <div className="max-w-3xl">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-accent/30 bg-accent/10 px-3 py-1 text-xs text-accent">
            <Sparkles className="h-3.5 w-3.5" /> AI creative studio
          </div>
          <h1 className="text-4xl font-semibold tracking-tight text-white md:text-6xl">
            Create, edit, and publish
            <span className="bg-gradient-to-r from-accent to-accent-2 bg-clip-text text-transparent"> with one studio.</span>
          </h1>
          <p className="mt-6 max-w-2xl text-lg leading-relaxed text-muted">
            MJA Studio Pro brings video, music, images, animation, stories, editing, and publishing automations into a single production workspace.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/register" className="inline-flex items-center gap-2 rounded-lg bg-accent px-5 py-3 font-medium text-white hover:bg-accent/90">
              Start creating <ArrowRight className="h-4 w-4" />
            </Link>
            <Link href="/login" className="inline-flex items-center rounded-lg border border-border bg-panel px-5 py-3 font-medium text-text hover:bg-panel-2">
              Sign in
            </Link>
          </div>
        </div>

        <div className="mt-20 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => (
            <div key={f.title} className="rounded-xl border border-border bg-panel/60 p-5">
              <div className="mb-4 inline-flex rounded-lg bg-accent/10 p-2.5 text-accent"><f.icon className="h-5 w-5" /></div>
              <h3 className="font-semibold text-text">{f.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">{f.desc}</p>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
