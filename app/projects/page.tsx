"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useWebSocket } from "@/hooks/useWebSocket";

export default function Projects() {
  const router = useRouter();
  const [projects, setProjects] = useState<any[]>([]);

  const { sendMessage } = useWebSocket({
    projectId: "dashboard",
    onStatus: (status, data) => {
      try {
        if (!data) return;
        if ((data as any).type === 'project_created') {
          const p = (data as any).project;
          setProjects((prev) => [p, ...prev]);
        }
        if ((data as any).type === 'project_update') {
          const upd = (data as any).project;
          setProjects((prev) => prev.map((x) => (x.id === upd.id ? { ...x, ...upd } : x)));
        }
      } catch (err) {
        console.error(err);
      }
    }
  });

  useEffect(() => {
    try {
      const raw = localStorage.getItem('projects');
      const stored = raw ? JSON.parse(raw) as any[] : [];
      // show unfinished or resumable projects first
      const sorted = stored.sort((a, b) => (a.status === 'Completed' ? 1 : -1));
      setProjects(sorted);
    } catch (err) {
      console.error(err);
      setProjects([]);
    }
  }, []);

  const handleResume = (proj: any) => {
    // update local state and localStorage
    const updated = { ...proj, status: 'Resumed' };
    setProjects((p) => p.map((x) => (x.id === proj.id ? updated : x)));
    try {
      const raw = localStorage.getItem('projects');
      const stored = raw ? JSON.parse(raw) as any[] : [];
      const newStored = stored.map((x) => (x.id === proj.id ? { ...x, status: 'Resumed' } : x));
      localStorage.setItem('projects', JSON.stringify(newStored));
    } catch {}

    // notify server and navigate to project chat
    try { sendMessage?.({ type: 'project_update', project: updated }); } catch {}
    router.push(`/${proj.id}/chat`);
  };

  return (
    <main className="min-h-screen bg-slate-950 text-white p-8">
      <h1 className="text-3xl font-semibold mb-6">Projects</h1>

      {projects.length === 0 && (
        <div className="text-slate-400">No projects found. Create one from the dashboard.</div>
      )}

      <div className="space-y-4 mt-4">
        {projects.map((proj) => (
          <div key={proj.id} className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 flex justify-between items-center">
            <div>
              <div className="font-semibold">{proj.name}</div>
              <div className="text-sm text-slate-400">Status: {proj.status ?? 'Unknown'}</div>
            </div>

            <div className="flex gap-2">
              {proj.status !== 'Completed' && (
                <button onClick={() => handleResume(proj)} className="px-4 py-2 rounded bg-blue-600">Resume</button>
              )}

              <button onClick={() => router.push(`/${proj.id}/chat`)} className="px-4 py-2 rounded bg-zinc-700">Open</button>
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}