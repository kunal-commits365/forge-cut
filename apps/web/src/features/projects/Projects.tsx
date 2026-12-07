import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '@clerk/react';
import { ProjectSchema, type Project } from '@forgecut/shared';
import { requestApi } from '../../lib/api.js';
import { EditorShell } from '../editor/EditorShell.js';
export function Projects() {
  const { getToken } = useAuth();
  const [projects,setProjects] = useState<{id:string;title:string}[]>([]);
  const [project,setProject] = useState<Project>();
  const [title,setTitle] = useState('');
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  useEffect(() => {
    let active = true; // Ignore requests after unmount.
    void getToken().then(token => requestApi('/api/projects',token)).then(data => {
      if (active) setProjects(data as {id:string;title:string}[]);
    }).catch(() => { if (active) setError('Unable to load projects. Check the API and database.'); });
    return () => { active = false; };
  },[getToken]);
  useEffect(()=>{const id=location.hash.match(/^#project\/([0-9a-f-]{36})$/i)?.[1];if(id)void open(id);},[getToken]);
  async function create(event:FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const created = ProjectSchema.parse(await requestApi('/api/projects',await getToken(),{method:'POST',body:JSON.stringify({title})}));
      setProjects(previous => [{id:created.id,title:created.title},...previous]); location.hash="project/"+created.id; setProject(created); setTitle('');
    } catch (error) { setError(error instanceof Error ? error.message : 'Unable to create project.'); }
    finally { setBusy(false); }
  }
  async function open(id:string) {
    setBusy(true); setError('');
    try { setProject(ProjectSchema.parse(await requestApi(`/api/projects/${id}`,await getToken())));location.hash="project/"+id; }
    catch { setError('Unable to open project.'); } finally { setBusy(false); }
  }
  async function remove(item:{id:string;title:string}) {
    if (!window.confirm(`Delete ${item.title}? This removes the project, timeline, versions, assets and exports. This cannot be undone.`)) return;
    setBusy(true); setError('');
    try {
      await requestApi(`/api/projects/${item.id}`,await getToken(),{method:'DELETE',body:'{}'});
      setProjects(previous => previous.filter(p => p.id !== item.id));
    } catch (error) { setError(error instanceof Error ? error.message : 'Unable to delete project.'); }
    finally { setBusy(false); }
  }
  if (project) return <EditorShell project={project} onBack={() => {location.hash="";setProject(undefined);}} />;
  return <main className="space-y-6 p-6">
    <h1 className="text-2xl">Projects</h1>
    <form onSubmit={event => void create(event)} className="flex flex-wrap items-center gap-3">
      <label htmlFor="title">Project name</label><input id="title" value={title} onChange={event => setTitle(event.target.value)} maxLength={120} required />
      <button disabled={busy || !title.trim()}>Create project</button>
    </form>
    {error && <p role="alert">{error}</p>}
    <ul className="space-y-2">{projects.map(item => <li key={item.id} className="flex items-center gap-3">
      <button disabled={busy} onClick={() => void open(item.id)}>{item.title}</button>
      <button disabled={busy} aria-label={`Delete ${item.title}`} onClick={() => void remove(item)}>Delete</button>
    </li>)}</ul>
  </main>;
}

