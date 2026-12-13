import { createServer } from "node:http";
import { createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(fileURLToPath(new URL("..", import.meta.url)));
const clientRoot = join(root, "client");
const dataDir = join(root, ".data");
const dbPath = join(dataDir, "everroot.json");
const envPath = join(root, "server", ".env");
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, "");
  }
}
const port = Number(process.env.PORT || process.env.EVERROOT_PORT || 3000);
const appUrl = (process.env.EVERROOT_URL || process.env.RENDER_EXTERNAL_URL || `http://localhost:${port}`).replace(/\/$/, "");
const secretPath = join(dataDir, "local-secret");
mkdirSync(dataDir, { recursive: true });
if (!existsSync(secretPath)) writeFileSync(secretPath, randomBytes(48).toString("base64url"), { mode: 0o600 });
const secret = readFileSync(secretPath, "utf8");

function loadDb() {
  if (!existsSync(dbPath)) return { users: [], goals: [], tasks: [] };
  try { return JSON.parse(readFileSync(dbPath, "utf8")); } catch { return { users: [], goals: [], tasks: [] }; }
}
function saveDb(db) {
  const temp = `${dbPath}.${process.pid}.tmp`;
  writeFileSync(temp, JSON.stringify(db, null, 2));
  renameSync(temp, dbPath);
}
function json(res, status, data) {
  const body = data == null ? "" : JSON.stringify(data);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(body);
}
function tokenFor(user) {
  const payload = Buffer.from(JSON.stringify({ id: user.id, exp: Date.now() + 7 * 86400000 })).toString("base64url");
  const sig = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}
function userFor(req, db) {
  const match = /^Bearer (.+)$/.exec(req.headers.authorization || "");
  if (!match) return null;
  const [payload, signature] = match[1].split(".");
  if (!payload || !signature) return null;
  const expected = createHmac("sha256", secret).update(payload).digest();
  let actual;
  try { actual = Buffer.from(signature, "base64url"); } catch { return null; }
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (claims.exp < Date.now()) return null;
    return db.users.find(user => user.id === claims.id) || null;
  } catch { return null; }
}
async function bodyOf(req) {
  let data = "";
  for await (const chunk of req) {
    data += chunk;
    if (data.length > 1_000_000) throw Object.assign(new Error("Request too large."), { status: 413 });
  }
  try { return data ? JSON.parse(data) : {}; }
  catch { throw Object.assign(new Error("Send valid JSON."), { status: 400 }); }
}
const userView = ({ id, name, email }) => ({ id, name, email });
function growthFor(tasks) {
  const daily = new Map();
  for (const task of tasks) { const row = daily.get(task.date) || { total: 0, completed: 0 }; row.total++; if (task.completed) row.completed++; daily.set(task.date, row); }
  const days = [...daily.values()].filter(d => d.completed > 0).length;
  const points = [...daily.values()].reduce((sum, d) => sum + (d.total ? d.completed / d.total : 0), 0);
  const stages = [[0,"seed","Seed"],[0.01,"sprout","Sprout"],[7,"plant","Small plant"],[30,"sapling","Sapling"],[180,"growing-tree","Large tree"],[365,"everroot","Fully grown tree"]];
  const [at,key,label] = [...stages].reverse().find(s => points >= s[0]);
  const next = stages.find(s => s[0] > points);
  return { activeDays: days, growthPoints: Math.round(points * 100) / 100, stage: { key, label }, nextStage: next ? { key: next[1], label: next[2] } : null, progressToNext: next ? Math.min(100, Math.round(points / next[0] * 100)) : 100 };
}
const goalColor = ["#5D9B72","#7399A5","#BE9461","#9B81A9","#D18A7B"];
function localPlan({ course, topics, days, dailyMinutes }) {
  const requested = /\bin\s+(\d{1,3})\s+days?\b/i.exec(String(course||""));
  const count = Math.min(120, Math.max(1, Number(requested?.[1]) || Number(days) || 14));
  const minutes = Math.min(600, Math.max(15, Number(dailyMinutes) || 90));
  let list = String(topics || "").split(/[\n,;]+/).map(t => t.trim().replace(/^[-*•\d.)\s]+/, "")).filter(Boolean);
  if (!list.length) {
    const text = String(course || "Your subject").toLowerCase();
    const curricula = [
      ["dbms|database",["Database concepts and DBMS architecture","ER model and ER diagrams","Relational model, keys and constraints","Relational algebra","SQL queries and joins","Normalization: 1NF through BCNF","Transactions and ACID properties","Concurrency control and locking","Indexes and query optimization","Backup, recovery and review"]],
      ["dsa|data structure|algorithm",["Complexity analysis and Big O","Arrays and two-pointer patterns","Strings and hashing","Binary search","Sorting and searching practice","Recursion and backtracking","Linked lists","Stacks and queues","Trees and traversals","Graphs and BFS/DFS","Dynamic programming foundations","Mixed problems and review"]],
      ["java",["Java syntax and types","Control flow and methods","Arrays and strings","Classes and objects","Inheritance and interfaces","Collections framework","Exceptions and file I/O","Generics and streams","Concurrency basics","Build a small project and review"]],
      ["sql",["SELECT, filtering and sorting","Aggregations and GROUP BY","Joins and subqueries","CTEs and window functions","Schema design and keys","Indexes and query plans","Transactions and practice"]]
    ];
    list = curricula.find(([pattern]) => new RegExp(pattern).test(text))?.[1] || [`Foundations of ${course || "your subject"}`,"Core concepts and terminology","Guided examples and notes","Practice problems","Intermediate concepts","Apply ideas in a small exercise","Review and self-test"];
  }
  const tasks = [], reviewDays = new Set();
  for(let day=6;day<=count;day+=6)reviewDays.add(day);
  if(count>2)reviewDays.add(count);
  const studyDays=Array.from({length:count},(_,i)=>i+1).filter(day=>!reviewDays.has(day));
  const buckets=Array.from({length:count+1},()=>[]);
  list.forEach((topic,i)=>{const day=studyDays[Math.min(studyDays.length-1,Math.floor(i*studyDays.length/list.length))]||1;buckets[day].push(topic);});
  for(let day=1;day<=count;day++){
    if(reviewDays.has(day)){tasks.push({title:day===count?"Final review and self-test":"Review and practice",description:"Revisit earlier topics, solve practice questions and note what needs another pass.",day,duration:Math.min(minutes,Math.round(minutes*.8))});continue;}
    const topicsForDay=buckets[day];
    if(topicsForDay.length){for(const topic of topicsForDay)tasks.push({title:`Study: ${topic}`.slice(0,180),description:"Learn the key ideas, work through an example and capture concise notes.",day,duration:Math.max(15,Math.round(minutes/topicsForDay.length))});}
    else{const previous=list[Math.max(0,Math.floor((day-1)*list.length/studyDays.length)-1)];tasks.push({title:`Practice: ${previous}`,description:"Apply the concept with timed exercises and explain your solution.",day,duration:minutes});}
  }
  return { title: `${String(course || list[0]).trim().slice(0, 70)} study plan`, summary: `A ${count}-day roadmap with ${list.length} learning topics, regular practice and review. Adjust the schedule to your pace.`, tasks };
}
async function groqJson(messages, maxTokens = 2500) {
  if (!process.env.GROQ_API_KEY) return null;
  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.GROQ_API_KEY}` }, body: JSON.stringify({ model: process.env.GROQ_MODEL || "openai/gpt-oss-20b", temperature: 0.35, max_tokens: maxTokens, response_format: { type: "json_object" }, messages }) });
  if (!response.ok) throw new Error("The AI service could not complete that request. Try again or remove the key to use the built-in planner.");
  const result = await response.json();
  return JSON.parse(result.choices?.[0]?.message?.content || "{}");
}
function supabaseConfig(){
  const url=(process.env.SUPABASE_URL||"").replace(/\/$/,"");
  const key=process.env.SUPABASE_ANON_KEY||process.env.SUPABASE_PUBLISHABLE_KEY||"";
  if(!url||!key||url.includes("YOUR_PROJECT_REF")||key.includes("YOUR_PUBLIC"))throw Object.assign(new Error("Connect Supabase first: add SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY to server/.env, then restart Everroot."),{status:503});
  return{url,key};
}
async function sbFetch(path,{token,method="GET",body,prefer}={}){
  const {url,key}=supabaseConfig();
  const response=await fetch(`${url}${path}`,{method,headers:{apikey:key,Authorization:`Bearer ${token||key}`,...(body===undefined?{}:{"Content-Type":"application/json"}),...(prefer?{Prefer:prefer}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
  const data=response.status===204?null:await response.json().catch(()=>({}));
  if(!response.ok)throw Object.assign(new Error(data?.msg||data?.message||data?.error_description||data?.error||"Supabase request failed."),{status:response.status});
  return data;
}
async function sbAuth(path,body,token){
  const {url,key}=supabaseConfig();
  const response=await fetch(`${url}/auth/v1/${path}`,{method:"POST",headers:{apikey:key,"Content-Type":"application/json",...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify(body||{})});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw Object.assign(new Error(data?.msg||data?.message||data?.error_description||data?.error||"Supabase authentication failed."),{status:response.status});
  return data;
}
async function sbUser(token){try{return await sbFetch("/auth/v1/user",{token});}catch{return null}}
function appUser(user){return{id:user.id,name:user.user_metadata?.name||user.user_metadata?.full_name||user.email?.split("@")[0]||"Everroot user",email:user.email};}
function appGoal(g){return{id:g.id,title:g.title,category:g.category,color:g.color,userId:g.user_id,createdAt:g.created_at};}
function appTask(t){return{id:t.id,title:t.title,description:t.description,date:`${String(t.date).slice(0,10)}T12:00:00.000Z`,dateKey:String(t.date).slice(0,10),duration:t.duration,completed:t.completed,goalId:t.goal_id,completedAt:t.completed_at,createdAt:t.created_at,goal:t.goal||null};}
async function supabaseApi(req,res,url,path){
  if(req.method==="GET"&&path==="/api/health")return json(res,200,{status:"ok",app:"Everroot",mode:"supabase"});
  if(req.method==="GET"&&path==="/api/config"){
    const candidateKey=process.env.SUPABASE_PUBLISHABLE_KEY||process.env.SUPABASE_ANON_KEY||"";
    const configured=Boolean(process.env.SUPABASE_URL&&!process.env.SUPABASE_URL.includes("YOUR_PROJECT_REF")&&candidateKey&&!candidateKey.includes("YOUR_PUBLIC"));
    return json(res,200,{configured,hasAi:Boolean(process.env.GROQ_API_KEY),message:configured?"Supabase is connected.":"Add the Supabase project URL and public key to server/.env."});
  }
  const authMatch=/^\/api\/auth\/(register|login|refresh|logout|resend)$/.exec(path);
  if(req.method==="POST"&&authMatch){
    const input=await bodyOf(req),action=authMatch[1];
    try{
      let data;
      if(action==="register"){
        if(!String(input.name||"").trim()||!String(input.email||"").trim()||String(input.password||"").length<8)return json(res,400,{error:"Enter your name, email and a password of at least 8 characters."});
        data=await sbAuth(`signup?redirect_to=${encodeURIComponent(appUrl)}`,{email:String(input.email).trim().toLowerCase(),password:input.password,data:{name:String(input.name).trim()}});
        if(!data.session)return json(res,200,{verificationRequired:true,message:"Check your email to confirm your account, then sign in here."});
      }else if(action==="login"){
        data=await sbAuth("token?grant_type=password",{email:String(input.email||"").trim().toLowerCase(),password:input.password||""});
      }else if(action==="refresh"){
        data=await sbAuth("token?grant_type=refresh_token",{refresh_token:input.refresh_token});
      }else if(action==="resend"){
        const email=String(input.email||"").trim().toLowerCase();if(!email)return json(res,400,{error:"Enter the email address you used to sign up."});
        await sbAuth(`resend?redirect_to=${encodeURIComponent(appUrl)}`,{type:"signup",email});
        return json(res,200,{message:"If that account still needs confirmation, a fresh email is on its way."});
      }else{
        const token=(req.headers.authorization||"").replace(/^Bearer\s+/,"");
        if(token)await sbAuth("logout",{},token).catch(()=>{});
        return json(res,204);
      }
      return json(res,200,{token:data.access_token,refreshToken:data.refresh_token,user:appUser(data.user)});
    }catch(error){return json(res,error.status===400||error.status===422?400:error.status||502,{error:error.message});}
  }
  const token=(req.headers.authorization||"").replace(/^Bearer\s+/,"");
  if(!token)return json(res,401,{error:"Please sign in to continue."});
  let authUser;try{authUser=await sbUser(token);}catch{}
  if(!authUser?.id)return json(res,401,{error:"Your Supabase session expired. Please sign in again."});
  if(req.method==="GET"&&path==="/api/auth/user")return json(res,200,appUser(authUser));
  const [goalRows,taskRows]=await Promise.all([
    sbFetch("/rest/v1/goals?select=id,title,category,color,user_id,created_at&order=created_at.asc",{token}),
    sbFetch("/rest/v1/tasks?select=*,goal:goals(id,title,color)&order=date.asc",{token})
  ]);
  const goals=goalRows.map(appGoal),tasks=taskRows.map(appTask),goalMap=new Map(goals.map(g=>[g.id,g]));
  if(req.method==="GET"&&path==="/api/goals")return json(res,200,goals.map(g=>({...g,growth:growthFor(tasks.filter(t=>t.goalId===g.id))})));
  if(req.method==="POST"&&path==="/api/goals"){
    const input=await bodyOf(req),title=String(input.title||"").trim();if(!title)return json(res,400,{error:"Goal title is required."});
    const colors=["#5D9B72","#7399A5","#BE9461","#9B81A9","#D18A7B"];
    const rows=await sbFetch("/rest/v1/goals",{token,method:"POST",prefer:"return=representation",body:{title,category:input.category||"Personal",color:colors[goals.length%colors.length],user_id:authUser.id}});
    const g=appGoal(rows[0]);return json(res,201,{...g,growth:growthFor([])});
  }
  const goalDelete=/^\/api\/goals\/([^/]+)$/.exec(path);
  if(req.method==="DELETE"&&goalDelete){if(!goalMap.has(goalDelete[1]))return json(res,404,{error:"Goal not found."});await sbFetch(`/rest/v1/goals?id=eq.${encodeURIComponent(goalDelete[1])}`,{token,method:"DELETE"});return json(res,204);}
  if(req.method==="GET"&&path==="/api/tasks"){
    const month=url.searchParams.get("month");const selected=month?tasks.filter(t=>t.dateKey.startsWith(month)):tasks;return json(res,200,selected.sort((a,b)=>a.dateKey.localeCompare(b.dateKey)||String(a.createdAt).localeCompare(String(b.createdAt))));
  }
  if(req.method==="POST"&&path==="/api/tasks/bulk"){
    const input=await bodyOf(req);if(!Array.isArray(input.tasks)||input.tasks.length<1||input.tasks.length>600)return json(res,400,{error:"Send between 1 and 600 planned tasks."});
    const seen=new Set(tasks.map(t=>`${t.goalId}|${t.dateKey}|${t.title.trim().toLowerCase()}`)),rows=[];let skipped=0;
    for(const item of input.tasks){const title=String(item?.title||"").trim(),date=String(item?.date||"").slice(0,10),goalId=String(item?.goalId||"");if(!title||title.length>180||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!goalMap.has(goalId))return json(res,400,{error:"Each planned task needs a title, valid date and one of your goals."});const key=`${goalId}|${date}|${title.toLowerCase()}`;if(seen.has(key)){skipped++;continue;}seen.add(key);rows.push({goal_id:goalId,title,description:String(item.description||"").slice(0,400),date,duration:Math.max(5,Math.min(600,Number(item.duration)||60))});}
    if(!rows.length)return json(res,200,{created:0,skipped});
    await sbFetch("/rest/v1/tasks",{token,method:"POST",prefer:"return=minimal",body:rows});return json(res,201,{created:rows.length,skipped});
  }
  if(req.method==="POST"&&path==="/api/tasks"){
    const input=await bodyOf(req),title=String(input.title||"").trim();if(!title||!input.date||!goalMap.has(input.goalId))return json(res,400,{error:"Title, date and goal are required."});
    const date=String(input.date).slice(0,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return json(res,400,{error:"Invalid date."});
    const rows=await sbFetch("/rest/v1/tasks",{token,method:"POST",prefer:"return=representation",body:{goal_id:input.goalId,title,description:String(input.description||""),date,duration:Math.max(5,Math.min(600,Number(input.duration)||30))}});
    return json(res,201,appTask({...rows[0],goal:goalMap.get(rows[0].goal_id)}));
  }
  const taskRoute=/^\/api\/tasks\/([^/]+)$/.exec(path);
  if(taskRoute){const old=tasks.find(t=>t.id===taskRoute[1]);if(!old)return json(res,404,{error:"Task not found."});
    if(req.method==="DELETE"){await sbFetch(`/rest/v1/tasks?id=eq.${encodeURIComponent(old.id)}`,{token,method:"DELETE"});return json(res,204);}
    if(req.method==="PATCH"){
      const input=await bodyOf(req),update={};if(typeof input.title==="string"&&input.title.trim())update.title=input.title.trim();if(typeof input.description==="string")update.description=input.description;if(typeof input.completed==="boolean"){update.completed=input.completed;update.completed_at=input.completed?new Date().toISOString():null;}if(typeof input.date==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(input.date))update.date=input.date;if(Number(input.duration))update.duration=Math.max(5,Math.min(600,Number(input.duration)));
      const rows=await sbFetch(`/rest/v1/tasks?id=eq.${encodeURIComponent(old.id)}`,{token,method:"PATCH",prefer:"return=representation",body:update});return json(res,200,appTask({...rows[0],goal:goalMap.get(old.goalId)}));
    }
  }
  if(req.method==="GET"&&path==="/api/analytics"){
    const completed=tasks.filter(t=>t.completed),dates=new Set(completed.map(t=>t.dateKey));let streak=0,cursor=new Date(`${new Date().toISOString().slice(0,10)}T12:00:00Z`);while(dates.has(cursor.toISOString().slice(0,10))){streak++;cursor.setUTCDate(cursor.getUTCDate()-1);}
    const daily=new Map();for(const t of tasks){const row=daily.get(t.dateKey)||{total:0,completed:0};row.total++;if(t.completed)row.completed++;daily.set(t.dateKey,row);}const score=d=>{const x=daily.get(d);return x?{date:d,total:x.total,completed:x.completed,score:Math.round(x.completed/x.total*100)}:{date:d,total:0,completed:0,score:0};};
    const today=new Date(`${new Date().toISOString().slice(0,10)}T12:00:00Z`),dailyScores=[];for(let i=364;i>=0;i--){const d=new Date(today);d.setUTCDate(d.getUTCDate()-i);dailyScores.push(score(d.toISOString().slice(0,10)));}
    const now=new Date(),weekStart=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()));weekStart.setUTCDate(weekStart.getUTCDate()-((weekStart.getUTCDay()+6)%7));const weekDates=new Set(Array.from({length:7},(_,i)=>{const d=new Date(weekStart);d.setUTCDate(d.getUTCDate()+i);return d.toISOString().slice(0,10);}));
    const weekly=tasks.filter(t=>weekDates.has(t.dateKey)),monthly=tasks.filter(t=>t.dateKey.startsWith(now.toISOString().slice(0,7))),rate=xs=>xs.length?Math.round(xs.filter(x=>x.completed).length/xs.length*100):0,weekdayCounts=Array(7).fill(0),names=["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
    for(const t of completed)weekdayCounts[new Date(`${t.dateKey}T12:00:00Z`).getUTCDay()]++;
    const growthHistory=[];for(let i=11;i>=0;i--){const d=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-i,1)),end=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)),until=end.toISOString().slice(0,10);growthHistory.push({month:d.toLocaleDateString("en-US",{month:"short",timeZone:"UTC"}),points:growthFor(tasks.filter(t=>t.dateKey<=until)).growthPoints});}
    return json(res,200,{totalTasks:tasks.length,completedTasks:completed.length,completionRate:rate(tasks),activeDays:dates.size,currentStreak:streak,totalLearningHours:Math.round(completed.reduce((n,t)=>n+(t.duration||0),0)/60*10)/10,weeklyCompletionRate:rate(weekly),monthlyCompletionRate:rate(monthly),weeklyCompleted:weekly.filter(t=>t.completed).length,monthlyCompleted:monthly.filter(t=>t.completed).length,dailyScores,growthHistory,productiveDays:weekdayCounts.map((count,day)=>({day:names[day],count})).sort((a,b)=>b.count-a.count)});
  }
  if(req.method==="POST"&&path==="/api/ai/plan"){
    const input=await bodyOf(req);if(!String(input.course||input.topics||"").trim()||!input.startDate||!goalMap.has(input.goalId))return json(res,400,{error:"Provide a course or topic list, start date and goal."});
    const natural=/\bin\s+(\d{1,3})\s+days?\b/i.exec(String(input.course||"")),normalized={...input,days:Math.min(120,Math.max(1,Number(natural?.[1])||Number(input.days)||14))},dailyLimit=Math.max(15,Math.min(600,Number(input.dailyMinutes)||90)),prompt=`Create a complete ${normalized.days}-day learning plan. Return exactly one main task for every day from day 1 through day ${normalized.days}; never stop early. Course: ${normalized.course||"use the supplied topics"}. Topics: ${normalized.topics||"identify a sensible sequence"}. Total study time must not exceed ${dailyLimit} minutes per day. Include logical prerequisites, practice, and revision. Keep descriptions concise. Return compact JSON with title, summary, tasks [{title,description,day,duration}].`;
    const ai=await groqJson([{role:"system",content:"You are a practical tutor. Return valid JSON only. Preserve every supplied topic, include every requested day, and keep to the daily time limit."},{role:"user",content:prompt}],5000).catch(()=>null),fallback=localPlan(normalized),byDay=new Map();
    for(const item of Array.isArray(ai?.tasks)?ai.tasks.slice(0,normalized.days*4):[]){const day=Number(item?.day),title=String(item?.title||"").trim();if(!Number.isInteger(day)||day<1||day>normalized.days||!title)continue;const list=byDay.get(day)||[];list.push({title:title.slice(0,180),description:String(item.description||"").slice(0,400),duration:Math.max(5,Math.min(dailyLimit,Number(item.duration)||dailyLimit))});byDay.set(day,list);}
    const combine=(items,day)=>({title:items.map(t=>t.title).join(" + ").slice(0,180),description:items.map(t=>t.description).filter(Boolean).join(" ").slice(0,400),day,duration:Math.min(dailyLimit,items.reduce((sum,t)=>sum+(Number(t.duration)||0),0)||dailyLimit)}),aiTasks=[...byDay].map(([day,items])=>combine(items,day)),coveredDays=new Set(aiTasks.map(t=>t.day)),missingDays=Array.from({length:normalized.days},(_,i)=>i+1).filter(day=>!coveredDays.has(day)),fallbackByDay=new Map();
    for(const t of fallback.tasks){const list=fallbackByDay.get(t.day)||[];list.push(t);fallbackByDay.set(t.day,list);}
    const filledTasks=missingDays.map(day=>combine(fallbackByDay.get(day)||[{title:`Study session: ${normalized.course||"review your topics"}`,description:"Review the next topic, work through an example, and complete focused practice.",duration:dailyLimit}],day)),planTasks=[...aiTasks,...filledTasks].sort((a,b)=>a.day-b.day),source=aiTasks.length?ai:fallback,fillNote=missingDays.length?` The AI omitted ${missingDays.length} day${missingDays.length===1?"":"s"}; built-in study sessions fill those gaps.`:"";
    return json(res,200,{title:String(source.title||fallback.title),summary:`${String(source.summary||fallback.summary)} Complete schedule: ${normalized.days} days, ${planTasks.length} tasks.${fillNote}`,tasks:planTasks,days:normalized.days,startDate:input.startDate,goalId:input.goalId,provider:aiTasks.length?"groq":"built-in"});
  }
  if(req.method==="POST"&&path==="/api/ai/reschedule"){
    const input=await bodyOf(req),start=String(input.startDate||new Date().toISOString().slice(0,10)).slice(0,10),cap=Math.max(15,Math.min(600,Number(input.availableMinutes)||90)),horizon=Math.max(1,Math.min(60,Number(input.days)||7)),requested=Array.isArray(input.pendingTasks)?input.pendingTasks.map(x=>typeof x==="string"?tasks.find(t=>t.id===x):x.id?tasks.find(t=>t.id===x.id)||x:x).filter(Boolean):tasks.filter(t=>!t.completed&&t.dateKey<start),pending=requested.filter(t=>!t.completed).sort((a,b)=>a.dateKey.localeCompare(b.dateKey));
    let day=1,load=0;const result=pending.map(t=>{const duration=Math.max(5,Number(t.duration)||30);if(load+duration>cap&&load){day++;load=0}const assigned=Math.min(day,horizon),date=new Date(`${start}T12:00:00Z`);date.setUTCDate(date.getUTCDate()+assigned-1);load+=duration;return{taskId:t.id,title:t.title,day:assigned,date:date.toISOString().slice(0,10),duration,goalId:t.goalId}});
    return json(res,200,{summary:`Redistributed ${result.length} pending task${result.length===1?"":"s"} across ${horizon} days with a ${cap}-minute daily target.`,tasks:result});
  }
  if(req.method==="POST"&&path==="/api/ai/chat"){
    const input=await bodyOf(req),message=String(input.message||"").trim();if(!message)return json(res,400,{error:"Type a question first."});
    const history=Array.isArray(input.history)?input.history.slice(-12):[],affirmative=/^(yes|yeah|yep|sure|ok|okay|do it|please do|go ahead|apply it|that works)[.!\s]*$/i.test(message);
    const pendingUpdate=[...history].reverse().filter(x=>x?.role==="assistant").flatMap(x=>Array.isArray(x.suggestions)?x.suggestions:[]).find(x=>x?.action==="update-description");
    if(affirmative&&pendingUpdate){const target=tasks.find(t=>t.id===pendingUpdate.taskId);if(target&&typeof pendingUpdate.description==="string"){await sbFetch(`/rest/v1/tasks?id=eq.${encodeURIComponent(target.id)}`,{token,method:"PATCH",prefer:"return=representation",body:{description:pendingUpdate.description}});return json(res,200,{reply:`Done — I added the links to “${target.title}” on ${target.dateKey}. They’re saved in the task notes.`,suggestions:[],provider:"groq",applied:true});}}
    if(/\b(have you done|did you do|is it done|was it added|did it save)\b/i.test(message)&&history.some(x=>x?.role==="assistant"&&/\bDone — I added the links\b/i.test(String(x.text||""))))return json(res,200,{reply:"Yes — the links were added to the task notes and saved.",suggestions:[],provider:"groq"});
    const urls=[...message.matchAll(/https?:\/\/[^\s<>"']+/gi)].map(x=>x[0].replace(/[),.;!?]+$/g,"")).filter((x,i,a)=>x&&a.indexOf(x)===i);
    if(urls.length&&/\b(add|attach|put|include|save|insert)\b/i.test(message)){
      const months={jan:"01",january:"01",feb:"02",february:"02",mar:"03",march:"03",apr:"04",april:"04",may:"05",jun:"06",june:"06",jul:"07",july:"07",aug:"08",august:"08",sep:"09",september:"09",oct:"10",october:"10",nov:"11",november:"11",dec:"12",december:"12"};
      const dateMatch=message.match(/\b(\d{1,2})\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/i)||message.match(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})\b/i);
      let candidates=tasks;if(dateMatch){const day=Number(/^\d+$/.test(dateMatch[1])?dateMatch[1]:dateMatch[2]),monthName=(/^\d+$/.test(dateMatch[1])?dateMatch[2]:dateMatch[1]).toLowerCase();candidates=tasks.filter(t=>t.dateKey.slice(5)===`${months[monthName]}-${String(day).padStart(2,"0")}`);}
      const words=message.toLowerCase().split(/[^a-z0-9]+/).filter(w=>w.length>3&&!/https|december|planner|links|these|add|task|today/.test(w)),ranked=candidates.map(t=>({task:t,score:words.filter(w=>t.title.toLowerCase().includes(w)).length})).sort((a,b)=>b.score-a.score),target=ranked.length===1?ranked[0].task:ranked[0]?.score>0?ranked[0].task:null;
      if(target){const existing=String(target.description||"").trim(),addedLinks=urls.filter(url=>!existing.includes(url));if(!addedLinks.length)return json(res,200,{reply:`Those links are already in the notes for “${target.title}” on ${target.dateKey}.`,suggestions:[],provider:"groq"});const description=[existing,...addedLinks.map(url=>`- ${url}`)].filter(Boolean).join("\n"),suggestion={action:"update-description",taskId:target.id,title:target.title,date:target.dateKey,duration:target.duration,goalId:target.goalId,description,addedLinks};return json(res,200,{reply:`I found “${target.title}” on ${target.dateKey}. I can add these links to its task notes. Reply “yes” or click Apply task update.`,suggestions:[suggestion],provider:"groq"});}
      return json(res,200,{reply:"I found the links, but couldn’t identify a matching task. Tell me its name or date so I attach them to the right item.",suggestions:[],provider:"groq"});
    }
    const pending=tasks.filter(t=>!t.completed).sort((a,b)=>a.dateKey.localeCompare(b.dateKey)),context=JSON.stringify({pending:pending.map(t=>({id:t.id,title:t.title,date:t.dateKey,duration:t.duration,goalId:t.goalId})),goals:goals.map(g=>({id:g.id,title:g.title})),today:new Date().toISOString().slice(0,10)}),ai=await groqJson([{role:"system",content:"You are an encouraging productivity assistant. Use actual pending tasks. Return JSON {reply,suggestions:[{taskId,title,date,duration,goalId,action}]}. Never claim a change was made; suggestions need user approval."},{role:"user",content:`Context: ${context}\nRecent chat: ${JSON.stringify(history.map(x=>({role:x.role,text:x.text,suggestions:x.suggestions})))}\nRequest: ${message}`}],1200).catch(()=>null);
    let reply,suggestions=[];const lower=message.toLowerCase();
    if(ai?.reply){reply=String(ai.reply);suggestions=Array.isArray(ai.suggestions)?ai.suggestions:[];}
    else if(/pending|left|remaining|unfinished/.test(lower)){reply=pending.length?`You have ${pending.length} pending tasks. Here are the next ones by date.`:"You’re all caught up. Use the study planner to map your next learning sprint.";suggestions=pending.slice(0,8).map(t=>({taskId:t.id,title:t.title,date:t.dateKey,duration:t.duration,goalId:t.goalId,action:"keep"}));}
    else if(/missed|behind|reschedul|catch up/.test(lower)){const overdue=pending.filter(t=>t.dateKey<new Date().toISOString().slice(0,10));let load=0,day=1;const cap=Math.max(15,Number(input.availableMinutes)||90),base=new Date();base.setUTCDate(base.getUTCDate()+1);suggestions=overdue.map(t=>{const duration=t.duration||30;if(load+duration>cap&&load){day++;load=0;}load+=duration;const d=new Date(base);d.setUTCDate(d.getUTCDate()+day-1);return{taskId:t.id,title:t.title,date:d.toISOString().slice(0,10),duration,goalId:t.goalId,action:"reschedule"};});reply=suggestions.length?`I found ${suggestions.length} overdue tasks and spread them out, aiming for about ${cap} minutes each day. Review before applying.`:"I couldn’t find overdue tasks. Tell me your time limit and I can create a catch-up outline.";}
    else if(/hour|60|min|today/.test(lower)){let total=0;suggestions=[];for(const t of pending.filter(t=>t.dateKey<=new Date().toISOString().slice(0,10))){if(total+(t.duration||30)<=60){total+=t.duration||30;suggestions.push({taskId:t.id,title:t.title,date:t.dateKey,duration:t.duration,goalId:t.goalId,action:"keep"});}}reply=suggestions.length?`Start with these ${suggestions.length} tasks (${total} minutes total).`:"No due tasks fit within an hour. Pick one small pending task, then use the rest for review.";}
    else if(/revision schedule|schedule.*revision|revision.*week/.test(lower)){if(!goals.length)reply="Plant a goal first, then I can create a revision schedule under that tree.";else{const base=new Date();suggestions=[];for(let i=0;i<5;i++){const d=new Date(base);d.setUTCDate(d.getUTCDate()+i);const old=pending[i%Math.max(1,pending.length)];suggestions.push({title:old?`Review: ${old.title}`:"Review key concepts and practice questions",date:d.toISOString().slice(0,10),duration:45,goalId:goals[0].id,action:"create"});}reply="Here’s a five-session revision week. I used your pending tasks as review topics where possible. Add it when it looks right.";}}
    else if(/exam|prioriti|15 day|revision|review/.test(lower)){suggestions=pending.slice(0,10).map((t,i)=>({taskId:t.id,title:t.title,date:t.dateKey,duration:t.duration,goalId:t.goalId,action:"prioritize",rank:i+1}));reply=suggestions.length?`Start with the earliest pending items, then reserve time for practice and review. Here are ${suggestions.length} tasks to prioritize.`:"There are no pending tasks yet. Add your syllabus in the study planner.";}
    else reply=`I can help you catch up, pick tasks that fit an hour, list pending topics, prioritize for an exam, or create a revision schedule. You have ${pending.length} pending tasks across ${goals.length} goals.`;
    return json(res,200,{reply,suggestions,provider:ai?"groq":"built-in"});
  }
  return json(res,404,{error:"Route not found."});
}
function taskView(task, db) {
  const goal = db.goals.find(g => g.id === task.goalId);
  return { ...task, date: `${task.date}T12:00:00.000Z`, goal: goal ? { id: goal.id, title: goal.title, color: goal.color } : null };
}
function sendError(res, error) { json(res, error.status || 500, { error: error.status ? error.message : "Something went wrong. Please try again." }); }

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const path = decodeURIComponent(url.pathname);
  try {
    if(path.startsWith("/api/"))return await supabaseApi(req,res,url,path);
    if (path.startsWith("/api/")) {
      const db = loadDb();
      if (req.method === "GET" && path === "/api/health") return json(res, 200, { status: "ok", app: "Everroot", mode: "local" });
      if (req.method === "POST" && ["/api/auth/register", "/api/auth/login"].includes(path)) {
        const input = await bodyOf(req);
        const email = String(input.email || "").trim().toLowerCase();
        const password = String(input.password || "");
        let user = db.users.find(item => item.email === email);
        if (path.endsWith("/register")) {
          const name = String(input.name || "").trim();
          if (!name || !/^\S+@\S+\.\S+$/.test(email) || password.length < 8) return json(res, 400, { error: "Enter your name, a valid email and a password of at least 8 characters." });
          if (user) return json(res, 409, { error: "An account with this email already exists." });
          const salt = randomBytes(16).toString("hex");
          user = { id: randomUUID(), name, email, passwordHash: `${salt}:${scryptSync(password, salt, 64).toString("hex")}`, createdAt: new Date().toISOString() };
          db.users.push(user); saveDb(db);
        } else {
          if (!user) return json(res, 401, { error: "Email or password is incorrect." });
          const [salt, stored] = user.passwordHash.split(":");
          const candidate = scryptSync(password, salt, 64);
          if (!stored || !timingSafeEqual(candidate, Buffer.from(stored, "hex"))) return json(res, 401, { error: "Email or password is incorrect." });
        }
        return json(res, 200, { token: tokenFor(user), user: userView(user) });
      }
      const user = userFor(req, db);
      if (!user) return json(res, 401, { error: "Please log in to continue." });
      const ownGoals = db.goals.filter(g => g.userId === user.id);
      const ownTasks = db.tasks.filter(t => ownGoals.some(g => g.id === t.goalId));
      if (req.method === "GET" && path === "/api/goals") return json(res, 200, ownGoals.map(g => ({ ...g, growth: growthFor(ownTasks.filter(t => t.goalId === g.id)) })));
      if (req.method === "POST" && path === "/api/goals") {
        const input = await bodyOf(req); const title = String(input.title || "").trim();
        if (!title) return json(res, 400, { error: "Goal title is required." });
        const goal = { id: randomUUID(), title, category: String(input.category || "Personal"), color: goalColor[ownGoals.length % goalColor.length], userId: user.id, createdAt: new Date().toISOString() };
        db.goals.push(goal); saveDb(db); return json(res, 201, { ...goal, growth: growthFor([]) });
      }
      const goalDelete = /^\/api\/goals\/([^/]+)$/.exec(path);
      if (req.method === "DELETE" && goalDelete) {
        const goal = ownGoals.find(g => g.id === goalDelete[1]); if (!goal) return json(res, 404, { error: "Goal not found." });
        db.goals = db.goals.filter(g => g.id !== goal.id); db.tasks = db.tasks.filter(t => t.goalId !== goal.id); saveDb(db); return json(res, 204);
      }
      if (req.method === "GET" && path === "/api/tasks") {
        const month = url.searchParams.get("month");
        const items = ownTasks.filter(t => !month || t.date.startsWith(month)).sort((a,b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
        return json(res, 200, items.map(t => taskView(t, db)));
      }
      if (req.method === "POST" && path === "/api/tasks") {
        const input = await bodyOf(req); const title = String(input.title || "").trim();
        const goal = ownGoals.find(g => g.id === input.goalId);
        if (!title || !input.date || !goal) return json(res, 400, { error: "Title, date and goal are required." });
        const date = String(input.date).slice(0, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T12:00:00Z`))) return json(res, 400, { error: "Invalid date." });
        const task = { id: randomUUID(), title, description: String(input.description || ""), date, duration: Math.max(5, Math.min(600, Number(input.duration) || 30)), completed: false, goalId: goal.id, createdAt: new Date().toISOString() };
        db.tasks.push(task); saveDb(db); return json(res, 201, taskView(task, db));
      }
      const taskMatch = /^\/api\/tasks\/([^/]+)$/.exec(path);
      if (taskMatch) {
        const task = ownTasks.find(t => t.id === taskMatch[1]); if (!task) return json(res, 404, { error: "Task not found." });
        if (req.method === "DELETE") { db.tasks = db.tasks.filter(t => t.id !== task.id); saveDb(db); return json(res, 204); }
        if (req.method === "PATCH") {
          const input = await bodyOf(req);
          if (typeof input.title === "string" && input.title.trim()) task.title = input.title.trim();
          if (typeof input.completed === "boolean") task.completed = input.completed;
          if (typeof input.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.date)) task.date = input.date;
          if (Number(input.duration)) task.duration = Math.max(5, Math.min(600, Number(input.duration)));
          saveDb(db); return json(res, 200, taskView(task, db));
        }
      }
      if (req.method === "GET" && path === "/api/analytics") {
        const completed = ownTasks.filter(t => t.completed); const activeDates = new Set(completed.map(t => t.date));
        let streak = 0; const cursor = new Date(`${new Date().toISOString().slice(0,10)}T12:00:00Z`);
        while (activeDates.has(cursor.toISOString().slice(0,10))) { streak++; cursor.setUTCDate(cursor.getUTCDate() - 1); }
        const byDate = new Map();
        for (const task of ownTasks) { const d=byDate.get(task.date)||{total:0,completed:0,minutes:0};d.total++;if(task.completed){d.completed++;d.minutes+=task.duration||0;}byDate.set(task.date,d); }
        const scoreFor = date => {const d=byDate.get(date);return d?{date,total:d.total,completed:d.completed,score:Math.round(d.completed/d.total*100)}:{date,total:0,completed:0,score:0};};
        const dailyScores=[];const today=new Date(`${new Date().toISOString().slice(0,10)}T12:00:00Z`);
        for(let i=364;i>=0;i--){const day=new Date(today);day.setUTCDate(day.getUTCDate()-i);dailyScores.push(scoreFor(day.toISOString().slice(0,10)));}
        const now=new Date(), weekStart=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()));weekStart.setUTCDate(weekStart.getUTCDate()-((weekStart.getUTCDay()+6)%7));
        const weekDates=new Set(Array.from({length:7},(_,i)=>{const d=new Date(weekStart);d.setUTCDate(d.getUTCDate()+i);return d.toISOString().slice(0,10);}));
        const monthPrefix=now.toISOString().slice(0,7);const weekly=ownTasks.filter(t=>weekDates.has(t.date)),monthly=ownTasks.filter(t=>t.date.startsWith(monthPrefix));
        const rate=items=>items.length?Math.round(items.filter(t=>t.completed).length/items.length*100):0;
        const weekdayCounts=Array(7).fill(0);for(const task of completed)weekdayCounts[new Date(`${task.date}T12:00:00Z`).getUTCDay()]++;
        const weekdays=["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
        const growthHistory=[];for(let i=11;i>=0;i--){const d=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-i,1));const end=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0));const until=end.toISOString().slice(0,10);growthHistory.push({month:d.toLocaleDateString("en-US",{month:"short",timeZone:"UTC"}),points:growthFor(ownTasks.filter(t=>t.date<=until)).growthPoints});}
        const goals=ownGoals.map(g=>({id:g.id,title:g.title,color:g.color,...growthFor(ownTasks.filter(t=>t.goalId===g.id))}));
        return json(res, 200, { totalTasks: ownTasks.length, completedTasks: completed.length, completionRate: rate(ownTasks), activeDays: activeDates.size, currentStreak: streak, totalLearningHours: Math.round(completed.reduce((n,t)=>n+(t.duration||0),0)/60*10)/10, weeklyCompletionRate:rate(weekly), monthlyCompletionRate:rate(monthly), weeklyCompleted:weekly.filter(t=>t.completed).length, monthlyCompleted:monthly.filter(t=>t.completed).length, dailyScores, growthHistory, productiveDays:weekdayCounts.map((count,day)=>({day:weekdays[day],count})).sort((a,b)=>b.count-a.count), goals });
      }
      if (req.method === "POST" && path === "/api/ai/plan") {
        const input = await bodyOf(req); if (!String(input.course || input.topics || "").trim() || !input.startDate || !ownGoals.some(g => g.id === input.goalId)) return json(res, 400, { error: "Provide a course or topic list, start date and goal." });
        const requested=/\bin\s+(\d{1,3})\s+days?\b/i.exec(String(input.course||""));const normalized={...input,days:Math.min(120,Math.max(1,Number(requested?.[1])||Number(input.days)||14))};
        const prompt=`Create a ${normalized.days}-day learning roadmap. Course: ${normalized.course||"use supplied topics"}. Topics: ${normalized.topics||"identify a sensible course sequence"}. Daily available minutes: ${Number(input.dailyMinutes)||90}. Include practice and review. Return JSON with title, summary and tasks [{title,description,day,duration}].`;
        const ai=await groqJson([{role:"system",content:"You are a practical tutor. Return only valid JSON. Preserve every supplied topic and use logical prerequisites."},{role:"user",content:prompt}]).catch(()=>null);
        const fallback=localPlan(normalized), source=Array.isArray(ai?.tasks)&&ai.tasks.length?ai:fallback;
        const tasks=source.tasks.map(t=>({title:String(t.title||"Study session").slice(0,180),description:String(t.description||"").slice(0,400),day:Math.max(1,Math.min(normalized.days,Number(t.day)||1)),duration:Math.max(5,Math.min(600,Number(t.duration)||Number(input.dailyMinutes)||60))}));
        return json(res, 200, { title:String(source.title||fallback.title),summary:String(source.summary||fallback.summary),tasks,startDate:input.startDate,goalId:input.goalId,provider:ai?"groq":"built-in" });
      }
      if (req.method === "POST" && path === "/api/ai/reschedule") {
        const input=await bodyOf(req), start=String(input.startDate||new Date().toISOString().slice(0,10)).slice(0,10), cap=Math.max(15,Math.min(600,Number(input.availableMinutes)||90)), horizon=Math.max(1,Math.min(60,Number(input.days)||7));
        const selected=Array.isArray(input.pendingTasks)?input.pendingTasks.map(x=>typeof x==="string"?ownTasks.find(t=>t.id===x):x.id?ownTasks.find(t=>t.id===x.id)||x:x).filter(Boolean):ownTasks.filter(t=>!t.completed&&t.date<start);
        const sorted=selected.filter(t=>!t.completed).sort((a,b)=>a.date.localeCompare(b.date));let day=1,load=0;
        const tasks=sorted.map(t=>{const duration=Math.max(5,Number(t.duration)||30);if(load+duration>cap&&load>0){day++;load=0;}const placedDay=Math.min(day,horizon),date=new Date(`${start}T12:00:00Z`);date.setUTCDate(date.getUTCDate()+placedDay-1);load+=duration;return{id:t.id||null,title:t.title||"Study task",duration,day:placedDay,date:date.toISOString().slice(0,10),goalId:t.goalId};});
        return json(res,200,{summary:`Redistributed ${tasks.length} pending task${tasks.length===1?"":"s"} across the next ${horizon} day${horizon===1?"":"s"}, keeping daily work near ${cap} minutes.`,tasks});
      }
      if (req.method === "POST" && path === "/api/ai/chat") {
        const input=await bodyOf(req),message=String(input.message||"").trim();if(!message)return json(res,400,{error:"Type a question first."});
        const pending=ownTasks.filter(t=>!t.completed).sort((a,b)=>a.date.localeCompare(b.date));
        const context=JSON.stringify({pending:pending.map(t=>({id:t.id,title:t.title,date:t.date,duration:t.duration,goalId:t.goalId})),goals:ownGoals.map(g=>({id:g.id,title:g.title})),today:new Date().toISOString().slice(0,10)});
        const ai=await groqJson([{role:"system",content:"You are an encouraging productivity and study assistant. Use the user's actual pending tasks. Return JSON with reply and optional suggestions [{taskId,title,date,duration,goalId,action}]. Do not claim to change the calendar; suggestions require user approval."},{role:"user",content:`Context: ${context}\nRecent chat: ${JSON.stringify(history.map(x=>({role:x.role,text:x.text,suggestions:x.suggestions})))}\nRequest: ${message}`}],1200).catch(()=>null);
        let reply, suggestions=[];const lower=message.toLowerCase();
        if(ai?.reply){reply=String(ai.reply);suggestions=Array.isArray(ai.suggestions)?ai.suggestions:[];}
        else if(/pending|left|remaining|unfinished/.test(lower)){reply=pending.length?`You have ${pending.length} pending tasks. Here are the next ones by date.`:"You’re all caught up. Add a new goal or use the planner to map your next learning sprint.";suggestions=pending.slice(0,8).map(t=>({taskId:t.id,title:t.title,date:t.date,duration:t.duration,goalId:t.goalId,action:"keep"}));}
        else if(/missed|behind|reschedul|catch up/.test(lower)){const overdue=pending.filter(t=>t.date<new Date().toISOString().slice(0,10));const start=new Date();start.setUTCDate(start.getUTCDate()+1);let load=0,day=1;const cap=Math.max(15,Number(input.availableMinutes)||90);suggestions=overdue.map(t=>{if(load+(t.duration||30)>cap&&load){day++;load=0;}load+=t.duration||30;const d=new Date(start);d.setUTCDate(d.getUTCDate()+day-1);return{taskId:t.id,title:t.title,date:d.toISOString().slice(0,10),duration:t.duration,goalId:t.goalId,action:"reschedule"};});reply=suggestions.length?`You have ${suggestions.length} overdue tasks. I spread them across the next few days, aiming for about ${cap} minutes per day. Review these suggestions before applying them.`:"I couldn’t find overdue tasks. Tell me your available minutes per day and I can make a catch-up outline.";}
        else if(/hour|60|min|today/.test(lower)){const todayTasks=pending.filter(t=>t.date<=new Date().toISOString().slice(0,10));let minutes=0;suggestions=[];for(const t of todayTasks){if(minutes+(t.duration||30)<=60){minutes+=t.duration||30;suggestions.push({taskId:t.id,title:t.title,date:t.date,duration:t.duration,goalId:t.goalId,action:"keep"});}}reply=suggestions.length?`For a one-hour session, start with these ${suggestions.length} task${suggestions.length===1?"":"s"} (${minutes} minutes total).`:`There are no due tasks that fit within an hour. Pick one small pending task and use the rest of the time for review.`;}
        else if(/revision schedule|schedule.*revision|revision.*week/.test(lower)){
          if(!ownGoals.length){reply="Plant a goal first, then I can create a revision schedule under that tree.";}
          else{const goalId=ownGoals[0].id,base=new Date();suggestions=[];for(let i=0;i<5;i++){const d=new Date(base);d.setUTCDate(d.getUTCDate()+i);const source=pending[i%Math.max(1,pending.length)];suggestions.push({title:source?`Review: ${source.title}`:"Review key concepts and practice questions",date:d.toISOString().slice(0,10),duration:45,goalId,action:"create"});}reply="Here’s a five-session revision week. I used your pending tasks as review topics where possible. Add it to your calendar when it looks right.";}
        }
        else if(/exam|prioriti|15 day|revision|review/.test(lower)){suggestions=pending.slice(0,10).map((t,i)=>({taskId:t.id,title:t.title,date:t.date,duration:t.duration,goalId:t.goalId,action:"prioritize",rank:i+1}));reply=suggestions.length?`I’d start with the earliest pending items, then reserve time for practice and review. Here are your top ${suggestions.length} tasks to prioritize.`:"Your calendar has no pending tasks yet. Add your syllabus or topics and I’ll help structure a revision plan.";}
        else reply=`I can help you catch up, choose what fits into an hour, list pending topics, prioritize for an exam, or create a revision schedule. You have ${pending.length} pending task${pending.length===1?"":"s"} across ${ownGoals.length} goal${ownGoals.length===1?"":"s"}.`;
        return json(res,200,{reply,suggestions,provider:ai?"groq":"built-in"});
      }
      return json(res, 404, { error: "Route not found." });
    }

    const relative = path === "/" ? "index.html" : path.slice(1);
    const file = normalize(join(clientRoot, relative));
    if (!(file === clientRoot || file.startsWith(clientRoot + sep)) || !existsSync(file)) { res.writeHead(404); return res.end("Not found"); }
    const type = ({ ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml" })[extname(file)] || "application/octet-stream";
    res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-cache" }); res.end(readFileSync(file));
  } catch (error) { sendError(res, error); }
});
server.listen(port, "0.0.0.0", () => console.log(`Everroot app listening at ${appUrl}`));
