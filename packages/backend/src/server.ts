import cors from "cors";
import express from "express";
import helmet from "helmet";

const app = express();
const port = Number(process.env.PORT ?? 4000);
const allowedOrigins = [process.env.WEB_ORIGIN, process.env.ADMIN_ORIGIN].filter(
  (origin): origin is string => Boolean(origin),
);

app.disable("x-powered-by");
app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error("Origin is not allowed by Taskora API CORS policy."));
  },
  credentials: true,
}));
app.use(express.json({ limit: "1mb" }));

app.get("/health", (_request, response) => {
  response.status(200).json({
    status: "ok",
    service: "taskora-api",
    environment: process.env.NODE_ENV ?? "development",
    timestamp: new Date().toISOString(),
  });
});

app.get("/api/v1", (_request, response) => {
  response.status(200).json({
    name: "Taskora API",
    version: "v1",
    status: "foundation",
    message: "Authentication and business endpoints are not enabled yet.",
  });
});

app.use((_request, response) => {
  response.status(404).json({ error: "NOT_FOUND", message: "The requested API route does not exist." });
});

app.listen(port, () => {
  console.log(`Taskora API listening on port ${port}`);
});
