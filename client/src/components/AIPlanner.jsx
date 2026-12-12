import { useState } from "react";
import { Sparkles, WandSparkles, CalendarPlus, LoaderCircle } from "lucide-react";
import { api } from "../lib/api";

export default function AIPlanner({ goals, onAddPlan }) {
  const [mode,setMode] = useState("course");
  const [form,setForm] = useState({course:"",topics:"",days:14,dailyMinutes:90,startDate:new Date().toISOString().slice(0,10),goalId:goals[0]?.id||""});
  const [plan,setPlan] = useState(null); const [error,setError] = useState(""); const [busy,setBusy] = useState(false); const [saved,setSaved] = useState(false);
  async function generate(e){e.preventDefault();setBusy(true);setError("");setPlan(null);setSaved(false);try{const result=await api("/ai/plan",{method:"POST",body:JSON.stringify({...form,course:mode==="course"?form.course:"",topics:mode==="topics"?form.topics:""})});setPlan(result);}catch(err){setError(err.message);}finally{setBusy(false);}}
  async function add(){await onAddPlan(plan);setSaved(true);}
  return <div className="ai-layout">
    <section className="panel ai-form-panel">
      <div className="ai-heading"><div className="ai-icon"><Sparkles/></div><div><div className="eyebrow">YOUR PERSONAL PLANNING ASSISTANT</div><h2>Turn big goals into daily steps.</h2></div></div>
      <p className="muted">Tell Everroot what you want to learn. AI will shape it into a realistic, day-wise plan you can add to your calendar.</p>
      <div className="mode-tabs"><button className={mode==="course"?"active":""} onClick={()=>setMode("course")}>Build from a course</button><button className={mode==="topics"?"active":""} onClick={()=>setMode("topics")}>I have a topic list</button></div>
      <form onSubmit={generate} className="planner-form">
        {mode==="course"?<label>What do you want to learn?<textarea required rows="3" placeholder="e.g. I want to learn DBMS from beginner to interview level. Include SQL practice and revision." value={form.course} onChange={e=>setForm({...form,course:e.target.value})}/></label>:<label>Paste your topics<textarea required rows="5" placeholder={"Arrays\nStrings\nBinary Search\nRecursion\nLinked Lists\nTrees\nGraphs"} value={form.topics} onChange={e=>setForm({...form,topics:e.target.value})}/></label>}
        <div className="two-fields"><label>Plan length (days)<input type="number" min="1" max="120" value={form.days} onChange={e=>setForm({...form,days:Number(e.target.value)})}/></label><label>Minutes per day<input type="number" min="15" max="600" value={form.dailyMinutes} onChange={e=>setForm({...form,dailyMinutes:Number(e.target.value)})}/></label></div>
        <div className="two-fields"><label>Start date<input type="date" value={form.startDate} onChange={e=>setForm({...form,startDate:e.target.value})}/></label><label>Grow this goal<select value={form.goalId} onChange={e=>setForm({...form,goalId:e.target.value})}>{goals.map(g=><option value={g.id} key={g.id}>{g.title}</option>)}</select></label></div>
        {error&&<div className="error-text">{error}</div>}
        <button className="primary-btn full" disabled={busy||!goals.length}>{busy?<><LoaderCircle className="spin"/> Creating your plan…</>:<><WandSparkles size={17}/> Generate my roadmap</>}</button>
      </form>
      <p className="tiny-note">AI-generated plans are suggestions. Review the schedule before adding it.</p>
    </section>
    <section className="panel plan-preview">
      <div className="eyebrow">YOUR ROADMAP PREVIEW</div>
      {!plan?<div className="preview-empty"><div className="preview-orbit">✦</div><h3>Your next chapter starts here.</h3><p>Your generated day-wise plan will appear here, ready for review.</p><div className="preview-tags"><span>Structured topics</span><span>Daily focus</span><span>Revision time</span></div></div>:
      <><h2>{plan.title}</h2><p className="muted">{plan.summary}</p><div className="generated-list">{plan.tasks.map((t,i)=><div className="generated-task" key={i}><span className="day-pill">DAY {t.day}</span><div><strong>{t.title}</strong>{t.description&&<p>{t.description}</p>}</div><small>{t.duration}m</small></div>)}</div><button className="primary-btn full" onClick={add} disabled={saved}><CalendarPlus size={17}/>{saved?"Added to your calendar":"Add all tasks to calendar"}</button></>}
    </section>
  </div>;
}
