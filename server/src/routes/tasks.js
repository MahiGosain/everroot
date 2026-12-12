import { Router } from "express";
import { prisma } from "../lib/prisma.js";
const router = Router();

router.get("/", async (req, res) => {
  const { month } = req.query;
  const where = { goal: { userId: req.user.userId } };
  if (month && /^\d{4}-\d{2}$/.test(month)) {
    const start = new Date(`${month}-01T00:00:00.000Z`);
    const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
    where.date = { gte: start, lt: end };
  }
  const tasks = await prisma.task.findMany({ where, include: { goal: { select: { id: true, title: true, color: true } } }, orderBy: [{ date: "asc" }, { createdAt: "asc" }] });
  res.json(tasks);
});

router.post("/", async (req, res) => {
  const { title, description, date, duration = 30, goalId } = req.body;
  if (!title?.trim() || !date || !goalId) return res.status(400).json({ error: "Title, date and goal are required." });
  const goal = await prisma.goal.findFirst({ where: { id: goalId, userId: req.user.userId } });
  if (!goal) return res.status(404).json({ error: "Goal not found." });
  const parsedDate = new Date(`${date}T12:00:00.000Z`);
  if (Number.isNaN(parsedDate.getTime())) return res.status(400).json({ error: "Invalid date." });
  const task = await prisma.task.create({ data: { title: title.trim(), description, date: parsedDate, duration: Math.max(5, Math.min(600, Number(duration) || 30)), goalId }, include: { goal: { select: { id: true, title: true, color: true } } } });
  res.status(201).json(task);
});

router.patch("/:id", async (req, res) => {
  const existing = await prisma.task.findFirst({ where: { id: req.params.id, goal: { userId: req.user.userId } } });
  if (!existing) return res.status(404).json({ error: "Task not found." });
  const data = {};
  if (typeof req.body.title === "string" && req.body.title.trim()) data.title = req.body.title.trim();
  if (typeof req.body.description === "string") data.description = req.body.description;
  if (typeof req.body.completed === "boolean") {
    data.completed = req.body.completed;
    data.completedAt = req.body.completed ? new Date() : null;
  }
  if (req.body.date) data.date = new Date(`${req.body.date}T12:00:00.000Z`);
  if (req.body.duration) data.duration = Math.max(5, Math.min(600, Number(req.body.duration)));
  const task = await prisma.task.update({ where: { id: existing.id }, data, include: { goal: { select: { id: true, title: true, color: true } } } });
  res.json(task);
});

router.delete("/:id", async (req, res) => {
  const existing = await prisma.task.findFirst({ where: { id: req.params.id, goal: { userId: req.user.userId } } });
  if (!existing) return res.status(404).json({ error: "Task not found." });
  await prisma.task.delete({ where: { id: existing.id } });
  res.status(204).end();
});
export default router;
