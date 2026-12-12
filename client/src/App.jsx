import { useEffect, useMemo, useState } from "react";
import { Sprout, LayoutDashboard, CalendarDays, Sparkles, LogOut, Plus, ArrowUpRight, Leaf, Target, CheckCircle2, Flame } from "lucide-react";
import { api, clearSession, getToken } from "./lib/api";
import Auth from "./components/Auth";
import Calendar from "./components/Calendar";
import TaskPanel from "./components/TaskPanel";
import AIPlanner from "./components/AIPlanner";
import Plant from "./components/Plant";

function App() {
  const [user,setUser] = useState(()=>{try{return JSON.parse(localStorage.getItem("everroot_user"));}catch{return null;}});
  const [view,setView] = useState("overview");
  const [month,setMonth] = useState(new Date(new Date().getFullYear(),new Date().getMonth(),1));
  const [selected,setSelected] = useState(new Date().toISOString().slice(0,10));
  const [goals,setGoals] = useState([]); const [tasks,setTasks] = useState([]); const [analytics,setAnalytics] = useState(null);
  const [loading,setLoading] = useState(false); const [error,setError] = useState(""); const [goalTitle,setGoalTitle] = useState(""); const [showGoal,setShowGoal] = useState(false);
  const monthKey = `${month.getFullYear()}-${String(month.getMonth()+1).padStart(2,"0")}`;
  async function load() {
    if(!getToken())return; setLoading(true);
    try {
      const [g,t,a]=await Promise.all([api("/goals"),api(`/tasks?month=${monthKey}`),api("/analytics")]);
      setGoals(g);setTasks(t);setAnalytics(a);setError("");
    } catch(e){setError(e.message);if(e.message.toLowerCase().includes("session")){clearSession();setUser(null);}} finally{setLoading(false);}
  }
  useEffect(()=>{load();},[user,monthKey]);
  async function createTask(data){await api("/tasks",{method:"POST",body:JSON.stringify(data)});await load();}
  async function toggleTask(task){await api(`/tasks/${task.id}`,{method:"PATCH",body:JSON.stringify({completed:!task.completed})});await load();}
  async function deleteTask(id){await api(`/tasks/${id}`,{method:"DELETE"});await load();}
  async function createGoal(e){e.preventDefault();if(!goalTitle.trim())return;await api("/goals",{method:"POST",body:JSON.stringify({title:goalTitle,category:"Personal"})});setGoalTitle("");setShowGoal(false);await load();}
  async function addPlan(plan){
    for(const t of plan.tasks){
      const d=new Date(`${plan.startDate}T12:00:00`);d.setDate(d.getDate()+t.day-1);
      const date=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
      await api("/tasks",{method:"POST",body:JSON.stringify({title:t.title,description:t.description,date,duration:t.duration,goalId:plan.goalId})});
    }
    await load();
  }
  const selectedTasks=useMemo(()=>tasks.filter(t=>new Date(t.date).toISOString().slice(0,10)===selected),[tasks,selected]);
  if(!user)return <Auth onLogin={setUser}/>;
  const completed=analytics?.completedTasks||0, total=analytics?.totalTasks||0;
  const greeting = new Date().getHours()<12?"Good morning":new Date().getHours()<18?"Good afternoon":"Good evening";
  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><Sprout size={22}/></div><span>everroot<span className="brand-period">.</span></span></div>
      <div className="side-label">WORKSPACE</div>
      <nav>
        <button className={view==="overview"?"nav-item active":"nav-item"} onClick={()=>setView("overview")}><LayoutDashboard size={18}/> Overview</button>
        <button className={view==="calendar"?"nav-item active":"nav-item"} onClick={()=>setView("calendar")}><CalendarDays size={18}/> My calendar</button>
        <button className={view==="ai"?"nav-item active":"nav-item"} onClick={()=>setView("ai")}><Sparkles size={18}/> AI planner <span className="new-pill">AI</span></button>
      </nav>
      <div className="side-label goal-label">YOUR GARDEN <button onClick={()=>setShowGoal(!showGoal)}><Plus size={15}/></button></div>
      {showGoal&&<form className="side-goal-form" onSubmit={createGoal}><input autoFocus placeholder="New goal name" value={goalTitle} onChange={e=>setGoalTitle(e.target.value)}/><button>Add</button></form>}
      <div className="goal-nav">{goals.map(g=><div className="goal-nav-item" key={g.id}><span className="goal-dot" style={{background:g.color}}/><span>{g.title}</span><small>{g.growth?.activeDays||0}d</small></div>)}</div>
      <div className="sidebar-bottom"><div className="mini-quote">“Little by little, a little becomes a lot.”</div><div className="profile"><div className="avatar">{user.name?.[0]?.toUpperCase()}</div><div><strong>{user.name}</strong><small>Growing every day</small></div><button onClick={()=>{clearSession();setUser(null);}} title="Sign out"><LogOut size={16}/></button></div></div>
    </aside>
    <main className="main-content">
      <header className="topbar"><div className="breadcrumb">Workspace <span>/</span> {view==="overview"?"Overview":view==="calendar"?"My calendar":"AI planner"}</div><div className="topbar-right"><span className="today-label">{new Date().toLocaleDateString("en-US",{weekday:"short",month:"short",day:"numeric"})}</span><div className="avatar small">{user.name?.[0]?.toUpperCase()}</div></div></header>
      <div className="page-content">
        {error&&<div className="notice-error">{error}</div>}
        {view==="ai"?<><div className="page-intro"><div><div className="eyebrow">THOUGHTFUL PLANNING, MADE SIMPLE</div><h1>Make a plan that <em>takes root.</em></h1><p>From a big syllabus to small daily wins — let AI help you map the way.</p></div></div><AIPlanner goals={goals} onAddPlan={addPlan}/></>:
        <>
          <div className="welcome-row"><div><div className="eyebrow">{greeting.toUpperCase()}, {user.name?.split(" ")[0]?.toUpperCase()}</div><h1>{view==="calendar"?"Your days, thoughtfully planned.":"Let’s grow something meaningful."}</h1><p>Every small step is a root. Keep showing up.</p></div><button className="primary-btn" onClick={()=>setView("ai")}><Sparkles size={17}/> Plan with AI</button></div>
          <div className="stats-grid">
            <div className="stat-card"><div className="stat-icon green"><CheckCircle2/></div><span>Tasks completed</span><strong>{completed}<small> / {total}</small></strong><div className="stat-foot">{analytics?.completionRate||0}% overall completion</div></div>
            <div className="stat-card"><div className="stat-icon amber"><Flame/></div><span>Current streak</span><strong>{analytics?.currentStreak||0}<small> days</small></strong><div className="stat-foot">Keep your momentum growing</div></div>
            <div className="stat-card"><div className="stat-icon sage"><Leaf/></div><span>Active days</span><strong>{analytics?.activeDays||0}</strong><div className="stat-foot">Days with completed tasks</div></div>
            <div className="stat-card"><div className="stat-icon lavender"><Target/></div><span>Your goals</span><strong>{goals.length}</strong><div className="stat-foot">Growing at your own pace</div></div>
          </div>
          {goals.length===0?<section className="empty-garden panel"><div className="empty-garden-art">🌱</div><h2>Your garden is waiting.</h2><p>Create your first goal to plant a seed. It could be learning DSA, reading more, or building a fitness routine.</p><button className="primary-btn" onClick={()=>setShowGoal(true)}><Plus size={16}/> Create your first goal</button></section>:
          <section className="garden-section"><div className="section-head"><div><div className="eyebrow">YOUR PERSONAL GARDEN</div><h2>Every goal has room to grow.</h2></div><button className="text-btn" onClick={()=>setShowGoal(true)}>+ New goal</button></div><div className="garden-grid">{goals.map(g=><div className="garden-card" key={g.id}><div className="garden-card-top"><span className="category-chip">{g.category}</span><span className="growth-days">{g.growth?.activeDays||0} active days</span></div><Plant growth={g.growth}/><h3>{g.title}</h3><div className="growth-progress"><div><span>Journey to next stage</span><strong>{g.growth?.progressToNext||0}%</strong></div><div className="progress-track"><i style={{width:`${g.growth?.progressToNext||0}%`}}/></div></div><div className="next-stage">Next: {g.growth?.nextStage?.label||"Everroot achieved"} <ArrowUpRight size={14}/></div></div>)}</div></section>}
          <div className="planner-grid"><Calendar month={month} setMonth={setMonth} tasks={tasks} selected={selected} setSelected={setSelected}/><TaskPanel date={selected} tasks={selectedTasks} goals={goals} onCreate={createTask} onToggle={toggleTask} onDelete={deleteTask}/></div>
          <div className="bottom-banner"><div className="banner-icon">✦</div><div><strong>Small steps. Strong roots.</strong><p>Your progress doesn’t have to be perfect to be meaningful.</p></div><button onClick={()=>setView("ai")}>Build my next plan <ArrowUpRight size={16}/></button></div>
        </>}
        <footer>© {new Date().getFullYear()} Everroot <span>Made for the long game.</span></footer>
      </div>
    </main>
  </div>;
}
export default App;
