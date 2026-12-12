import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { prisma } from "../lib/prisma.js";

const router = Router();
const makeToken = user => jwt.sign({ userId: user.id }, process.env.JWT_SECRET, { expiresIn: "7d" });
const safeUser = user => ({ id: user.id, name: user.name, email: user.email });

router.post("/register", async (req, res) => {
  try {
    const { name, email, password } = req.body;
    if (!name?.trim() || !email?.trim() || !password || password.length < 8)
      return res.status(400).json({ error: "Enter your name, a valid email and a password of at least 8 characters." });
    const normalizedEmail = email.trim().toLowerCase();
    if (await prisma.user.findUnique({ where: { email: normalizedEmail } }))
      return res.status(409).json({ error: "An account with this email already exists." });
    const user = await prisma.user.create({
      data: { name: name.trim(), email: normalizedEmail, passwordHash: await bcrypt.hash(password, 12) }
    });
    res.status(201).json({ token: makeToken(user), user: safeUser(user) });
  } catch (error) { res.status(500).json({ error: "Could not create your account." }); }
});

router.post("/login", async (req, res) => {
  const { email, password } = req.body;
  const user = await prisma.user.findUnique({ where: { email: (email || "").trim().toLowerCase() } });
  if (!user || !(await bcrypt.compare(password || "", user.passwordHash)))
    return res.status(401).json({ error: "Email or password is incorrect." });
  res.json({ token: makeToken(user), user: safeUser(user) });
});

export default router;
