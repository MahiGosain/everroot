import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
const dayNames = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
export default function Calendar({ month, setMonth, tasks, selected, setSelected, onAdd }) {
  const year = month.getFullYear(), m = month.getMonth();
  const first = new Date(year,m,1);
  const offset = (first.getDay()+6)%7;
  const count = new Date(year,m+1,0).getDate();
  const cells = [...Array(offset).fill(null), ...Array.from({length:count},(_,i)=>i+1)];
  while (cells.length%7) cells.push(null);
  const taskMap = {};
  tasks.forEach(t => { const d = new Date(t.date).getDate(); (taskMap[d] ||= []).push(t); });
  const monthLabel = month.toLocaleDateString("en-US",{month:"long",year:"numeric"});
  function shift(delta) { setMonth(new Date(year,m+delta,1)); setSelected(null); }
  return <section className="panel calendar-panel">
    <div className="section-head">
      <div><div className="eyebrow">YOUR MONTH AT A GLANCE</div><h2>{monthLabel}</h2></div>
      <div className="calendar-actions"><button className="icon-btn" onClick={()=>shift(-1)} aria-label="Previous month"><ChevronLeft/></button><button className="icon-btn" onClick={()=>shift(1)} aria-label="Next month"><ChevronRight/></button><button className="text-btn" onClick={()=>{setMonth(new Date());setSelected(new Date().toISOString().slice(0,10));}}>Today</button></div>
    </div>
    <div className="calendar-grid">
      {dayNames.map(d=><div className="weekday" key={d}>{d}</div>)}
      {cells.map((day,i)=>{
        if(!day) return <div className="calendar-cell empty" key={`e${i}`}/>;
        const date = `${year}-${String(m+1).padStart(2,"0")}-${String(day).padStart(2,"0")}`;
        const list = taskMap[day] || [];
        const done = list.filter(t=>t.completed).length;
        const isToday = date === new Date().toISOString().slice(0,10);
        return <button key={date} className={`calendar-cell ${selected===date?"selected":""} ${isToday?"today":""}`} onClick={()=>setSelected(date)}>
          <span className="date-number">{day}</span>
          {list.length>0 && <div className="day-dots">{list.slice(0,4).map((t,j)=><i key={t.id} style={{background:t.goal?.color||"#6d9e79"}}/>)}{list.length>4&&<small>+{list.length-4}</small>}</div>}
          {list.length>0 && <span className="day-count">{done}/{list.length}</span>}
        </button>;
      })}
    </div>
    <div className="calendar-foot"><span><i className="legend-dot"/> Task scheduled</span><span>Tap a date to view its plan</span></div>
  </section>;
}
