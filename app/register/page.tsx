"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function RegisterPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const handleRegister = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!email || !password) {
      setError("Please enter email and password");
      return;
    }

    try {
      const raw = localStorage.getItem("claudable_users");
      const users = raw ? JSON.parse(raw) as any[] : [];

      if (users.find((u) => u.email === email)) {
        setError("An account with this email already exists");
        return;
      }

      users.push({ email, password });
      localStorage.setItem("claudable_users", JSON.stringify(users));

      // After register, redirect to login
      router.push("/login");
    } catch (err) {
      console.error(err);
      setError("Failed to create account");
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center px-4">
      <div className="w-full max-w-md rounded-3xl border border-slate-800/80 bg-slate-900/90 p-10 shadow-2xl">
        <div className="mb-6 text-center">
          <h1 className="text-2xl font-semibold text-white">Create an account</h1>
          <p className="mt-2 text-sm text-slate-400">Register to access the dashboard and manage projects.</p>
        </div>

        <form onSubmit={handleRegister} className="space-y-4">
          <label className="block">
            <span className="text-sm font-medium text-slate-300">Email</span>
            <input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              type="email"
              placeholder="you@example.com"
              className="mt-2 w-full rounded-2xl border border-slate-800 bg-slate-950 px-4 py-3 text-sm text-slate-100 outline-none"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium text-slate-300">Password</span>
            <input
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              type="password"
              placeholder="Create a password"
              className="mt-2 w-full rounded-2xl border border-slate-800 bg-slate-950 px-4 py-3 text-sm text-slate-100 outline-none"
            />
          </label>

          {error && <div className="text-sm text-red-400">{error}</div>}

          <button
            type="submit"
            className="w-full rounded-2xl bg-gradient-to-r from-slate-700 via-slate-600 to-slate-500 px-5 py-3 text-sm font-semibold text-white"
          >
            Create account
          </button>
        </form>
      </div>
    </div>
  );
}
