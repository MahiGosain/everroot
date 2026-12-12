import { Router } from "express";
import { askGroq } from "../services/groq.js";
import { prisma } from "../lib/prisma.js";
const router = Router();

const schemaInstructions = `You are Everroot, a practical study and productivity planning assistant.
Return ONLY valid JSON with this exact shape:
{"title":"short plan title","summary":"brief plan overview","tasks":[{"title":"specific actionable task","description":"optional short detail","day":1,"duration":60}]}
Rules: day is a 1-based integer within the requested number of days; duration is minutes; tasks must be realistic; include practice and revision where appropriate; distribute workload evenly; do not invent course-specific facts with certainty; keep each task actionable.`;

router.post("/plan", async (req, res) => {
  try {
    const { course, topics, days, dailyMinutes, startDate, goalId } = req.body;
    const durationDays = Math.max(1, Math.min(120, Number(days) || 14));
    if ((!course?.trim() && !topics?.trim()) || !startDate || !goalId)
      return res.status(400).json({ error: "Provide a course or topic list, start date and goal." });
    const goal = await prisma.goal.findFirst({ where: { id: goalId, userId: req.user.userId } });
    if (!goal) return res.status(404).json({ error: "Goal not found." });
    const prompt = `Create a ${durationDays}-day learning plan.
Course/context: ${course || "Use the supplied topic list"}
Existing topics: ${topics || "Suggest a sensible topic sequence for the course"}
Available study time per day: ${Math.max(15, Math.min(600, Number(dailyMinutes) || 90))} minutes.
Start date: ${startDate}.
Generate tasks across the requested days. For a topic list, preserve all supplied topics and add revision/practice as useful.`;
    const plan = await askGroq(schemaInstructions, prompt);
    if (!Array.isArray(plan.tasks) || !plan.tasks.length) return res.status(502).json({ error: "AI did not return a usable task list. Try again." });
    const tasks = plan.tasks.map(t => ({
      title: String(t.title || "Study session").slice(0, 180),
      description: String(t.description || "").slice(0, 500),
      day: Math.max(1, Math.min(durationDays, Number(t.day) || 1)),
      duration: Math.max(5, Math.min(600, Number(t.duration) || 45))
    }));
    res.json({ title: String(plan.title || "Your learning roadmap"), summary: String(plan.summary || ""), startDate, goalId, tasks });
  } catch (error) { res.status(error.status || 502).json({ error: error.message || "AI planning failed." }); }
});

router.post("/reschedule", async (req, res) => {
  try {
    const { pendingTasks, availableMinutes, startDate } = req.body;
    if (!Array.isArray(pendingTasks) || !pendingTasks.length) return res.status(400).json({ error: "Add pending tasks to reschedule." });
    const system = `Return ONLY JSON: {"summary":"...","tasks":[{"title":"...","day":1,"duration":30}]}. Keep all supplied tasks, distribute them realistically and respect available minutes as much as possible.`;
    const result = await askGroq(system, JSON.stringify({ pendingTasks, availableMinutes, startDate }), 2500);
    res.json(result);
  } catch (error) { res.status(error.status || 502).json({ error: error.message || "Rescheduling failed." }); }
});
export default router;
