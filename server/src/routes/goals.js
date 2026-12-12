import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { growthForTasks } from "../services/growth.js";
const router = Router();

router.get("/", async (req, res) => {
  const goals = await prisma.goal.findMany({
    where: { userId: req.user.userId }, include: { tasks: true }, orderBy: { createdAt: "asc" }
  });
  res.json(goals.map(({ tasks, ...goal }) => ({ ...goal, growth: growthForTasks(tasks) })));
});

router.post("/", async (req, res) => {
  const { title, category = "Personal", color = "#5D9B72" } = req.body;
  if (!title?.trim()) return res.status(400).json({ error: "Goal title is required." });
  const goal = await prisma.goal.create({ data: { title: title.trim(), category, color, userId: req.user.userId } });
  res.status(201).json({ ...goal, growth: growthForTasks([]) });
});

router.delete("/:id", async (req, res) => {
  const result = await prisma.goal.deleteMany({ where: { id: req.params.id, userId: req.user.userId } });
  if (!result.count) return res.status(404).json({ error: "Goal not found." });
  res.status(204).end();
});
export default router;
