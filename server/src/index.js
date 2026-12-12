import "dotenv/config";
import express from "express";
import cors from "cors";
import authRoutes from "./routes/auth.js";
import goalRoutes from "./routes/goals.js";
import taskRoutes from "./routes/tasks.js";
import analyticsRoutes from "./routes/analytics.js";
import aiRoutes from "./routes/ai.js";
import { requireAuth } from "./middleware/auth.js";

const app = express();
app.use(cors({ origin: process.env.CLIENT_ORIGIN || "http://localhost:5173" }));
app.use(express.json({ limit: "1mb" }));
app.get("/api/health", (_req, res) => res.json({ status: "ok", app: "Everroot" }));
app.use("/api/auth", authRoutes);
app.use("/api/goals", requireAuth, goalRoutes);
app.use("/api/tasks", requireAuth, taskRoutes);
app.use("/api/analytics", requireAuth, analyticsRoutes);
app.use("/api/ai", requireAuth, aiRoutes);
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: "Something went wrong. Please try again." });
});
const port = process.env.PORT || 5000;
app.listen(port, () => console.log(`Everroot API listening on http://localhost:${port}`));
