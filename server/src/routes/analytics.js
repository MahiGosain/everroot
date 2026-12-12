import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { growthForTasks } from "../services/growth.js";
const router = Router();

router.get("/", async (req, res) => {
  const tasks = await prisma.task.findMany({ where: { goal: { userId: req.user.userId } }, include: { goal: { select: { id: true, title: true, color: true } } } });
  const completed = tasks.filter(t => t.completed);
  const days = new Set(completed.map(t => new Date(t.date).toISOString().slice(0, 10)));
  const today = new Date().toISOString().slice(0, 10);
  let streak = 0;
  const cursor = new Date(`${today}T12:00:00Z`);
  while (days.has(cursor.toISOString().slice(0, 10))) { streak++; cursor.setUTCDate(cursor.getUTCDate() - 1); }
  const goals = await prisma.goal.findMany({ where: { userId: req.user.userId }, include: { tasks: true } });
  res.json({
    totalTasks: tasks.length, completedTasks: completed.length,
    completionRate: tasks.length ? Math.round(completed.length / tasks.length * 100) : 0,
    activeDays: days.size, currentStreak: streak,
    goals: goals.map(({ tasks: goalTasks, ...goal }) => ({ ...goal, growth: growthForTasks(goalTasks), completed: goalTasks.filter(t => t.completed).length, total: goalTasks.length }))
  });
});
export default router;
