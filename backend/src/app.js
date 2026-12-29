import express from "express";
import cookieParser from "cookie-parser";
import { errorHandler, HttpError } from "./http.js";

const app = express();

app.disable("x-powered-by");
app.use(express.json({ limit: "100kb" }));
app.use(cookieParser());

app.get("/api/health", (req, res) => {
  res.json({ ok: "true" });
});

app.use((req) => {
  throw new HttpError(404, `No route for ${req.method} ${req.path}`);
});
app.use(errorHandler);

export default app;
