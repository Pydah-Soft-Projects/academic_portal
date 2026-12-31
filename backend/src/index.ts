import "dotenv/config";
import cors from "cors";
import cookieParser from "cookie-parser";
import express from "express";
import helmet from "helmet";
import morgan from "morgan";
import { env } from "./config/env.js";
import { loadSession, requireAuth, type AuthedRequest } from "./middleware/auth.middleware.js";
import { ensureAuthSchema } from "./services/auth.service.js";
import { ensureLessonPlanPermissions, ensureMaterialsPermissions } from "./services/role-management.service.js";
import { healthRouter } from "./routes/health.route.js";
import { authRouter, sendCurrentUser } from "./routes/auth.route.js";
import { commandCenterRouter } from "./routes/command-center.route.js";
import { studentsRouter } from "./routes/students.route.js";
import { timetablesRouter } from "./routes/timetables.route.js";
import { combineSubjectsRouter } from "./routes/combine-subjects.route.js";
import { workloadRouter } from "./routes/workload.route.js";
import { attendanceRouter } from "./routes/attendance.route.js";
import { semesterDatesRouter } from "./routes/semester-dates.route.js";
import { catalogRouter } from "./routes/catalog.route.js";
import { timingRouter } from "./routes/timing.route.js";
import { classSessionsRouter } from "./routes/class-sessions.route.js";
import { academicDatesRouter } from "./routes/academic-dates.route.js";
import { academicPlanningRouter } from "./routes/academic-planning.route.js";
import { facultyRouter } from "./routes/faculty.route.js";
import { settingsRouter } from "./routes/settings.route.js";
import { examinationsRouter } from "./routes/examinations.route.js";
import { resultsRouter } from "./routes/results.route.js";
import { usersRouter } from "./routes/users.route.js";
import { rolesRouter } from "./routes/roles.route.js";
import { permissionsRouter } from "./routes/permissions.route.js";
import { myTimetableRouter } from "./routes/my-timetable.route.js";
import { requestsRouter } from "./routes/requests.route.js";
import { requestWorkflowsRouter } from "./routes/request-workflows.route.js";
import { facultySubstitutionRouter } from "./routes/faculty-substitution.route.js";
import { mentoringRouter } from "./routes/mentoring.route.js";
import { todayTimetableRouter } from "./routes/today-timetable.route.js";
import { internalMarksRouter } from "./routes/internal-marks.route.js";
import { classTeacherRouter } from "./routes/class-teacher.route.js";
import { principalDashboardRouter } from "./routes/principal-dashboard.route.js";
import { hodRouter } from "./routes/hod.route.js";
import { timetableRequestsRouter } from "./routes/timetable-requests.route.js";
import { staffRouter } from "./routes/staff.route.js";
import { subjectAttendanceRouter } from "./routes/subject-attendance.route.js";
import { materialsRouter } from "./routes/materials.route.js";
import { lessonPlansRouter } from "./routes/lesson-plans.route.js";
import { departmentEventsRouter } from "./routes/department-events.route.js";
import { aiRouter } from "./ai/index.js";

const app = express();

app.set("trust proxy", 1);
app.use(helmet());
app.use(
  cors({
    origin: env.corsOrigin,
    credentials: true,
  }),
);
app.use(express.json({ limit: "25mb" }));
app.use(cookieParser());
app.use(morgan(env.nodeEnv === "production" ? "combined" : "dev"));
app.use(loadSession);

app.get("/", (_req, res) => {
  res.json({
    name: "Pydah Academic Portal API",
    status: "ok",
  });
});

// Explicit public endpoints (also reachable without requireAuth)
app.use("/api/health", healthRouter);
app.use("/api/auth", authRouter);

// AI Integration endpoints for Nemo AI
app.use("/ai-tools", aiRouter);
app.use("/execute-tool", aiRouter);
app.use("/api/ai-tools", aiRouter);
app.use("/api/execute-tool", aiRouter);
app.use("/api/ai", aiRouter);

// Everything under /api/* requires an authenticated AP session by default
app.use("/api", requireAuth);
app.get("/api/me", (req, res) => sendCurrentUser(req as AuthedRequest, res));


app.use("/api/command-center", commandCenterRouter);
app.use("/api/students", studentsRouter);
app.use("/api/semester-dates", semesterDatesRouter);
app.use("/api/timetables/combine-subjects", combineSubjectsRouter);
app.use("/api/timetables", timetablesRouter);
app.use("/api/today-timetable", todayTimetableRouter);
app.use("/api/timetable-requests", timetableRequestsRouter);
app.use("/api/timings", timingRouter);
app.use("/api/class-sessions", classSessionsRouter);
app.use("/api/academic-dates", academicDatesRouter);
app.use("/api/academic-planning", academicPlanningRouter);
app.use("/api/my-timetable", myTimetableRouter);
app.use("/api/requests", requestsRouter);
app.use("/api/request-workflows", requestWorkflowsRouter);
app.use("/api/faculty-substitutions", facultySubstitutionRouter);
app.use("/api/mentoring", mentoringRouter);
app.use("/api/workload", workloadRouter);
app.use("/api/attendance", attendanceRouter);
app.use("/api/catalog", catalogRouter);
app.use("/api/faculty", facultyRouter);
app.use("/api/staff", staffRouter);
app.use("/api/settings", settingsRouter);
app.use("/api/examinations", examinationsRouter);
app.use("/api/results", resultsRouter);
app.use("/api/users", usersRouter);
app.use("/api/roles", rolesRouter);
app.use("/api/permissions", permissionsRouter);
app.use("/api/internal-marks", internalMarksRouter);
app.use("/api/subject-attendance", subjectAttendanceRouter);
app.use("/api/class-teacher", classTeacherRouter);
app.use("/api/principal-dashboard", principalDashboardRouter);
app.use("/api/hod", hodRouter);
app.use("/api/materials", materialsRouter);
app.use("/api/lesson-plans", lessonPlansRouter);
app.use("/api/department-events", departmentEventsRouter);

app.use(
  (
    err: Error & { status?: number },
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    const status = Number(err.status) || 500;
    if (status >= 400 && status < 500) {
      res.status(status).json({
        message: err.message || "Request failed",
      });
      return;
    }
    console.error(err);
    res.status(500).json({
      message: err.message || "Internal server error",
    });
  },
);

if (env.nodeEnv === "production" && !env.auth.secureCookies) {
  // IP/HTTP Lightsail deploys (no TLS yet) must set AP_ALLOW_INSECURE_HTTP=true.
  // Prefer HTTPS + AP_SESSION_SECURE=true as soon as a domain/certificate is available.
  if (process.env.AP_ALLOW_INSECURE_HTTP === "true") {
    console.warn(
      "WARNING: production with AP_SESSION_SECURE=false (AP_ALLOW_INSECURE_HTTP=true). Use HTTPS when possible.",
    );
  } else {
    console.error(
      "Production requires AP_SESSION_SECURE=true when serving over HTTPS. Refusing to start.",
    );
    process.exit(1);
  }
}

ensureAuthSchema()
  .then(() => ensureMaterialsPermissions())
  .then(() => ensureLessonPlanPermissions())
  .catch((error) => {
    console.error("Failed to ensure auth schema:", error);
  })
  .finally(() => {
    app.listen(env.port, () => {
      console.log(`Academic Portal API listening on http://localhost:${env.port}`);
    });
  });
