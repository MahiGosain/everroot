import { useState } from "react";
import { Plus, Check, Clock3, Trash2, X } from "lucide-react";

export default function TaskPanel({ date, tasks, goals, onCreate, onToggle, onDelete }) {
  const [adding,setAdding] = useState(false);
  const [form,setForm] = useState({title:"",goalId:goals[0]?.id||"",duration:30});
  const label = date ? new Date(`${date}T12:00:00`).toLocaleDateString("en-US",{weekday:"long",month:"long",day:"numeric"}) : "Select a day";
  async function submit(e){e.preventDefault();if(!form.title.trim()||!form.goalId)return;await onCreate({...form,date});setForm({...form,title:""});setAdding(false);}
  return <section className="panel task-panel">
    <div className="section-head">
      <div><div className="eyebrow">YOUR DAILY FOCUS</div><h2>{label}</h2></div>
      <button className="icon-btn add-icon" onClick={()=>setAdding(!adding)} aria-label="Add task">{adding?<X/>:<Plus/>}</button>
    </div>
    {adding && <form className="task-form" onSubmit={submit}>
      <input autoFocus placeholder="What would you like to work on?" value={form.title} onChange={e=>setForm({...form,title:e.target.value})} required/>
      <div className="form-row"><select value={form.goalId} onChange={e=>setForm({...form,goalId:e.target.value})}>{goals.map(g=><option value={g.id} key={g.id}>{g.title}</option>)}</select><input type="number" min="5" max="600" value={form.duration} onChange={e=>setForm({...form,duration:Number(e.target.value)})}/></div>
      <button className="primary-btn full">Add task</button>
    </form>}
    {!date ? <div className="empty-state"><span>🗓️</span><p>Choose a date on your calendar to see your tasks.</p></div> :
      tasks.length===0 ? <div className="empty-state"><span>🌤️</span><p>A fresh page. Add a small task and make today count.</p><button className="soft-btn" onClick={()=>setAdding(true)}><Plus size={15}/> Add your first task</button></div> :
      <div className="task-list">{tasks.map(task=><div className={`task-row ${task.completed?"is-done":""}`} key={task.id}>
        <button className={`check-circle ${task.completed?"checked":""}`} onClick={()=>onToggle(task)} aria-label="Toggle task">{task.completed&&<Check size={14}/>}</button>
        <div className="task-copy"><strong>{task.title}</strong><span><i style={{background:task.goal?.color||"#6d9e79"}}/>{task.goal?.title||"Goal"} · <Clock3 size={12}/> {task.duration} min</span></div>
        <button className="delete-btn" onClick={()=>onDelete(task.id)} aria-label="Delete task"><Trash2 size={15}/></button>
      </div>)}</div>}
    {date && tasks.length>0 && <div className="task-summary">{tasks.filter(t=>t.completed).length} of {tasks.length} tasks completed</div>}
  </section>;
}
