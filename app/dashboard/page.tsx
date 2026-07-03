"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useEffect, useRef } from "react";
import { useWebSocket } from "@/hooks/useWebSocket";


export default function DashboardPage() {
  const router = useRouter();
  const [creating, setCreating] = useState(false);

  // Real-time state
  const [stats, setStats] = useState([
    { title: "Projects", value: 3 },
    { title: "Containers", value: 1 },
    { title: "Sessions", value: 2 },
    { title: "Generated Apps", value: 5 },
  ]);

  const [projects, setProjects] = useState([
    {
      name: "Expense Tracker",
      status: "Running",
      runtime: "Gemini Container",
    },
    {
      name: "CRM Dashboard",
      status: "Idle",
      runtime: "Stopped",
    },
    {
      name: "Portfolio Builder",
      status: "Running",
      runtime: "Gemini Container",
    },
  ]);

  const [containers, setContainers] = useState([
    {
      id: "container-001",
      image: "node:20-bookworm",
      status: "Running",
      cpu: "14%",
      ram: "512MB",
    },
    {
      id: "container-002",
      image: "node:20-bookworm",
      status: "Idle",
      cpu: "0%",
      ram: "0MB",
    },
  ]);

  const [logs, setLogs] = useState([
    "[10:21:02] Container started",
    "[10:21:05] Installing dependencies",
    "[10:21:11] Creating Next.js project",
    "[10:21:20] Generating dashboard page",
    "[10:21:35] Build successful",
  ]);

  // UI refs
  const containersRef = useRef<HTMLElement | null>(null);

  const handleViewContainers = () => {
    if (containersRef.current) {
      containersRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
      setLogs((l) => [`[ui] Focused containers`, ...l]);
    }
  };

  const handleDownloads = async () => {
    setLogs((l) => [`[ui] Download requested`, ...l]);
    try {
      // Try to notify server via websocket first
      sendMessage?.({ type: "download_request" });
      // Best-effort fetch fallback
      await fetch("/api/downloads", { method: "POST" }).catch(() => null);
    } catch (err) {
      console.warn("Download request failed:", err);
    }
  };

  // WebSocket hookup for realtime updates (project-level channel 'dashboard')
  const { isConnected, sendMessage } = useWebSocket({
    projectId: "dashboard",
    onStatus: (status, data) => {
      try {
        if (!data) return;
        // Generic handlers for common realtime event types
        if ((data as any).type === "container_update") {
          setContainers((prev) => {
            // naive merge: replace by id when present
            const incoming = (data as any).containers as any[];
            if (!incoming) return prev;
            const map = new Map(prev.map((c) => [c.id, c]));
            incoming.forEach((c) => map.set(c.id, { ...map.get(c.id), ...c }));
            return Array.from(map.values());
          });
        }

        if ((data as any).type === "stats") {
          const incoming = (data as any).stats as { title: string; value: number }[];
          if (incoming) setStats(incoming);
        }

        if ((data as any).type === "log") {
          const msg = (data as any).message as string;
          if (msg) setLogs((l) => [msg, ...l].slice(0, 200));
        }
      } catch (err) {
        console.error("Failed to handle realtime status event:", err);
      }
    },
  });

  useEffect(() => {
    if (isConnected) {
      setLogs((l) => [`[realtime] Connected to dashboard channel`, ...l]);
    } else {
      setLogs((l) => [`[realtime] Disconnected from dashboard channel`, ...l]);
    }
  }, [isConnected]);

  // Require auth - redirect to login if not authenticated
  useEffect(() => {
    try {
      const raw = localStorage.getItem('claudable_current_user');
      if (!raw) {
        router.push('/login');
      }
    } catch (err) {
      router.push('/login');
    }
  }, [router]);

  const handleCreateProject = async () => {
  try {
    setCreating(true);
      const projectId = `project-${Date.now()}`;

      // Optimistic UI update
      const newProject = {
        name: `New Project ${new Date().toLocaleTimeString()}`,
        status: "Creating",
        runtime: "Pending",
      };
      setProjects((p) => [newProject, ...p]);
      setStats((s) => s.map((st) => (st.title === "Projects" ? { ...st, value: st.value + 1 } : st)));

      const response = await fetch("/api/projects", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          project_id: projectId,
          name: "New AI Project",
          initialPrompt: "Build a cloud native application",
          preferredCli: "ollama",
          selectedModel: "qwen2.5-coder:14b",
          description: "Cloud-native AI generated application",
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        console.error(result);
        alert("Failed to create project");
        // rollback optimistic update
        setProjects((p) => p.filter((proj) => proj !== newProject));
        setStats((s) => s.map((st) => (st.title === "Projects" ? { ...st, value: Math.max(0, st.value - 1) } : st)));
        return;
      }

      console.log("Project created:", result);

      // persist project locally so Projects page can show it
      try {
        const raw = localStorage.getItem('projects');
        const stored = raw ? JSON.parse(raw) as any[] : [];
        const projectRecord = {
          id: projectId,
          name: result?.name ?? newProject.name,
          status: result?.status ?? 'Running',
          runtime: result?.runtime ?? 'Container',
          createdAt: Date.now(),
        };
        stored.unshift(projectRecord);
        localStorage.setItem('projects', JSON.stringify(stored));
      } catch (err) {
        // ignore
      }

      // notify server via websocket if available
      try {
        sendMessage?.({ type: "project_created", project: result });
      } catch {}

      // navigate to project chat
      router.push(`/${projectId}/chat`);
  } catch (error) {
    console.error(error);
    alert("Error creating project");
  } finally {
    setCreating(false);
  }
};
  

  return (
    <main className="min-h-screen bg-black text-white p-8">
      {/* Header */}
      <div className="mb-10">
        <h1 className="text-4xl font-bold mb-2">
          Claudable Cloud Dashboard
        </h1>

        <p className="text-gray-400 text-lg">
          Build complete AI applications entirely in the cloud.
        </p>

        <p className="text-zinc-400 mt-2">
          Recruiter tip: create a sample project to evaluate candidate work and quickly inspect running environments.
        </p>
      </div>

      {/* Stats */}
      <section className="mb-10">
        <h2 className="text-2xl font-semibold mb-4">
          Platform Overview
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {stats.map((stat) => (
            <div
              key={stat.title}
              className="bg-zinc-900 border border-zinc-800 rounded-xl p-6"
            >
              <p className="text-gray-400">{stat.title}</p>

              <h3 className="text-4xl font-bold mt-2">
                {stat.value}
              </h3>
            </div>
          ))}
        </div>
      </section>

      {/* Quick Actions */}
      <section className="mb-10">
        <h2 className="text-2xl font-semibold mb-4">
          Quick Actions
        </h2>

        <div className="flex flex-wrap gap-4">
          <button
            onClick={handleCreateProject}
            disabled={creating}
            aria-label="Create a new project"
            title="Create a new AI project"
            className="bg-blue-600 hover:bg-blue-700 px-6 py-3 rounded-lg"
          >
            {creating ? "Creating..." : "Create New Project"}
          </button>

          <Link
            href="/projects"
            className="bg-zinc-800 hover:bg-zinc-700 px-6 py-3 rounded-lg"
          >
            Resume Project
          </Link>

          <button
            onClick={handleViewContainers}
            aria-label="View running containers"
            title="Scroll to running containers"
            className="bg-zinc-800 hover:bg-zinc-700 px-6 py-3 rounded-lg"
          >
            Open Containers
          </button>

          <button
            onClick={handleDownloads}
            aria-label="Request downloads"
            title="Request downloadable artifacts"
            className="bg-zinc-800 hover:bg-zinc-700 px-6 py-3 rounded-lg"
          >
            Request Downloads
          </button>
        </div>
      </section>

      {/* Recent Projects */}
      <section className="mb-10">
        <h2 className="text-2xl font-semibold mb-4">
          Recent Projects
        </h2>

        <div className="space-y-4">
          {projects.map((project) => (
            <div
              key={project.name}
              className="bg-zinc-900 border border-zinc-800 rounded-xl p-5"
            >
              <div className="flex justify-between">
                <div>
                  <h3 className="text-xl font-semibold">
                    {project.name}
                  </h3>

                  <p className="text-gray-400">
                    Runtime: {project.runtime}
                  </p>
                </div>

                <div>
                  <span className="bg-green-600 px-4 py-2 rounded-full text-sm">
                    {project.status}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Containers */}
      <section
        ref={(el) => {
          containersRef.current = el;
        }}
        className="mb-10"
      >
        <h2 className="text-2xl font-semibold mb-4">
          Running Containers
        </h2>

        <div className="grid md:grid-cols-2 gap-5">
          {containers.map((container) => (
            <div
              key={container.id}
              className="bg-zinc-900 border border-zinc-800 rounded-xl p-5"
            >
              <h3 className="text-lg font-bold mb-2">
                {container.id}
              </h3>

              <p>Image: {container.image}</p>
              <p>Status: {container.status}</p>
              <p>CPU Usage: {container.cpu}</p>
              <p>RAM Usage: {container.ram}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Streaming Logs */}
      <section>
        <h2 className="text-2xl font-semibold mb-4">
          Live Activity Stream
        </h2>

        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 font-mono text-sm">
          {logs.map((log, index) => (
            <div key={index} className="mb-2 text-green-400">
              {log}
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
