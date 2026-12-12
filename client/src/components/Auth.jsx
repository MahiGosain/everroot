import { useState } from "react";
import { Sprout, ArrowRight } from "lucide-react";
import { api, setSession } from "../lib/api";

export default function Auth({ onLogin }) {
  const [mode, setMode] = useState("register");
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault(); setError(""); setBusy(true);
    try {
      const data = await api(`/auth/${mode}`, { method: "POST", body: JSON.stringify(form) });
      setSession(data.token, data.user); onLogin(data.user);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return <main className="auth-shell">
    <section className="auth-card">
      <div className="brand-mark"><Sprout size={25}/></div>
      <div className="eyebrow">A LITTLE PROGRESS, EVERY DAY</div>
      <h1>{mode === "register" ? "Let your goals take root." : "Welcome back."}</h1>
      <p className="muted">Build consistency, grow your goals, and make every day count.</p>
      <form onSubmit={submit} className="auth-form">
        {mode === "register" && <input required placeholder="Your name" value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/>}
        <input required type="email" placeholder="Email address" value={form.email} onChange={e=>setForm({...form,email:e.target.value})}/>
        <input required minLength="8" type="password" placeholder="Password (at least 8 characters)" value={form.password} onChange={e=>setForm({...form,password:e.target.value})}/>
        {error && <div className="error-text">{error}</div>}
        <button className="primary-btn full" disabled={busy}>{busy ? "Please wait…" : mode === "register" ? "Create your space" : "Sign in"} <ArrowRight size={17}/></button>
      </form>
      <p className="switch-auth">{mode === "register" ? "Already growing with us?" : "New to Everroot?"} <button onClick={()=>{setMode(mode==="register"?"login":"register");setError("");}}>{mode==="register"?"Sign in":"Create an account"}</button></p>
    </section>
    <aside className="auth-art"><div className="sun"></div><div className="auth-plant">🌳</div><div className="art-quote">“Great things are done by a series of small things brought together.”</div><span>— Vincent van Gogh</span></aside>
  </main>;
}
