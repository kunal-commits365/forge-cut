import type { Project } from '@forgecut/shared';
export function EditorShell({project,onBack}:{project:Project;onBack:()=>void}) {
  return <main className="space-y-6 p-6">
    <button onClick={onBack}>Back to projects</button>
    <h1 className="text-2xl">{project.title}</h1>
    <section aria-label="Editor" className="grid min-h-80 place-items-center rounded border border-slate-800">
      <div className="text-center"><h2 className="text-xl">Your editor is ready</h2><p className="mt-2 text-slate-400">This project has no media yet.</p></div>
    </section>
    <section aria-label="Timeline" className="rounded border border-slate-800 p-6">Empty timeline · {project.timeline.aspectRatio} · {project.timeline.fps} fps</section>
  </main>;
}

