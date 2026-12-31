import express from "express";
import cookieParser from "cookie-parser";
import { errorHandler, HttpError } from "./http.js";
import { auth } from "./middleware/auth.js";
import { router as authRoutes } from "./routes/auth.js";
import { router as classes } from "./routes/classes.js";
import { router as teachers } from "./routes/teachers.js";
import { router as students } from "./routes/students.js";
import { router as attendances } from "./routes/attendance.js";
import { router as assignments } from "./routes/assignments.js";
import { router as today } from "./routes/today.js";

const app = express();

app.disable("x-powered-by");
app.use(express.json({ limit: "100kb" }));
app.use(cookieParser());

app.get("/api/health", (req, res) => {
  res.json({ ok: "true" });
});
app.use("/api/auth", authRoutes);
app.use("/api", auth);
app.use("/api/classes", classes);
app.use("/api/teachers", teachers);
app.use("/api/students", students);
app.use("/api/attendances", attendances);
app.use("/api/assignments", assignments);
app.use("/api/today", today);

app.use((req) => {
  throw new HttpError(404, `No route for ${req.method} ${req.path}`);
});
app.use(errorHandler);

export default app;
