import "dotenv/config";
import express, { type RequestHandler } from "express";
import { createServer } from "http";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { publicPlatformScript } from "./publicConfig";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { CSRF_HEADER_NAME, createCsrfToken, verifyCsrfToken } from "./csrf";
import { ENV } from "./env";
import { serveStatic, setupVite } from "./vite";
import { handlePublishDue } from "../editorial/scheduler";

async function startServer() {
  const app = express();
  const server = createServer(app);
  app.set("trust proxy", 1);
  // Configure body parser with larger size limit for file uploads
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));
  app.use("/uploads", express.static(process.env.UPLOADS_DIR ?? "uploads"));
  app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
  app.post("/api/scheduled/publish-due", handlePublishDue);
  app.get("/api/platform/config.js", (_req, res) => {
    res
      .set("Cache-Control", "no-store")
      .type("application/javascript")
      .send(publicPlatformScript());
  });
  app.get("/api/csrf", (_req, res) => {
    try {
      const token = createCsrfToken(ENV.csrfSecret);
      res.set("Cache-Control", "no-store").json({ token });
    } catch {
      res.status(503).json({ error: "Request protection is not configured" });
    }
  });
  const csrfProtection: RequestHandler = (req, res, next) => {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      next();
      return;
    }
    if (!verifyCsrfToken(req.header(CSRF_HEADER_NAME), ENV.csrfSecret)) {
      res
        .status(403)
        .json({ error: "CSRF token is missing, invalid, or expired" });
      return;
    }
    next();
  };
  // tRPC API
  app.use(
    "/api/trpc",
    (_req, res, next) => {
      res.setHeader("Cache-Control", "no-store");
      next();
    },
    csrfProtection,
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );
  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const port = Number(process.env.PORT || "3000");
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("Invalid PORT");
  server.on("error", error => {
    console.error("Server failed:", error.message);
    process.exit(1);
  });
  server.listen(port, "0.0.0.0", () =>
    console.log(`Server listening on port ${port}`)
  );
}

startServer().catch(error => {
  console.error(error);
  process.exit(1);
});
