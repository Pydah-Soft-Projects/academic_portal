import { Router } from "express";
import type { AuthedRequest } from "../middleware/auth.middleware.js";
import {
  ensureEntityScope,
  getAuthz,
  requirePermission,
  scopedFilters,
  statusFromAuthzError,
} from "../authz/require-permission.js";
import {
  ownTeachingStaffLinkId,
  resolveStaffLinkIdForUser,
  shouldRestrictToOwnTeachingLoad,
} from "../authz/faculty-self-scope.js";
import {
  checkStaffAbsentOnDate,
  getAttendanceAnalytics,
  getAttendanceMonthStatus,
  getAttendanceSession,
  getDailyAttendanceAnalytics,
  getWeeklyAttendanceAnalytics,
  getMonthlyAttendanceAnalytics,
  getSemesterAttendanceAnalytics,
  getSlotsAttendanceSummary,
  getSubjectWiseStudentAttendance,
  listAttendanceSessions,
  postAttendance,
  updateAttendanceSessionTopic,
  type AttendanceMark,
} from "../services/attendance.service.js";
import { getClassSessionById } from "../services/class-sessions.service.js";
import { writeAuditLog } from "../services/audit.service.js";

export const attendanceRouter = Router();

function num(value: unknown) {
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  if (value === "" || value === "all") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

function str(value: unknown) {
  if (typeof value !== "string" || value === "" || value === "all") return undefined;
  return value;
}

function statusFromError(error: unknown) {
  return Number((error as { status?: number }).status) || 500;
}

function scopedQuery(req: AuthedRequest) {
  return scopedFilters(req, {
    collegeId: num(req.query.collegeId),
    branchId: num(req.query.branchId),
  });
}

async function facultyFilter(req: AuthedRequest) {
  const authz = getAuthz(req);
  const staffLinkId = await ownTeachingStaffLinkId(authz);
  return staffLinkId === undefined ? undefined : staffLinkId ?? -1;
}

attendanceRouter.get(
  "/sessions",
  requirePermission("attendance.view"),
  async (req: AuthedRequest, res, next) => {
    try {
      const scoped = scopedQuery(req);
      const authz = getAuthz(req);
      const userStaffLinkId = await resolveStaffLinkIdForUser(authz.userId);
      const isStaffOnly = shouldRestrictToOwnTeachingLoad(authz);

      const scopeParam = str(req.query.scope);
      const isMineScope =
        isStaffOnly ||
        scopeParam === "mine" ||
        req.query.mine === "true" ||
        req.query.mine === "1";

      const facultyStaffLinkId = isMineScope ? (userStaffLinkId ?? -1) : undefined;
      const includeFacultyStaffLinkId =
        !isMineScope && userStaffLinkId != null ? userStaffLinkId : undefined;
      const generate =
        req.query.generate === "false" || req.query.generate === "0" ? false : true;
      res.json(
        await listAttendanceSessions({
          date: str(req.query.date),
          startDate: str(req.query.startDate),
          endDate: str(req.query.endDate),
          collegeId: isMineScope ? undefined : scoped.collegeId,
          collegeIds: isMineScope ? undefined : scoped.collegeIds,
          courseId: num(req.query.courseId),
          branchId: isMineScope ? undefined : scoped.branchId,
          branchIds: isMineScope ? undefined : scoped.branchIds,
          batch: str(req.query.batch),
          year: num(req.query.year),
          semester: num(req.query.semester),
          section: str(req.query.section),
          academicYear: str(req.query.academicYear),
          generate,
          ...(facultyStaffLinkId != null ? { facultyStaffLinkId } : {}),
          ...(includeFacultyStaffLinkId != null ? { includeFacultyStaffLinkId } : {}),
          currentStaffLinkId: userStaffLinkId,
        }),
      );
    } catch (error) {
      const status = statusFromAuthzError(error);
      if (status === 401 || status === 403) {
        res.status(status).json({ message: (error as Error).message || "Forbidden" });
        return;
      }
      next(error);
    }
  },
);

attendanceRouter.get(
  "/month-status",
  requirePermission("attendance.view"),
  async (req: AuthedRequest, res, next) => {
    try {
      const scoped = scopedQuery(req);
      const facultyStaffLinkId = await facultyFilter(req);
      const mine = req.query.mine === "true";
      const currentStaffLinkId = mine
        ? facultyStaffLinkId ??
          (req.authUser?.id != null ? await resolveStaffLinkIdForUser(req.authUser.id) : null)
        : facultyStaffLinkId;

      const payload = await getAttendanceMonthStatus({
        month: str(req.query.month),
        collegeId: scoped.collegeId,
        collegeIds: scoped.collegeIds,
        courseId: num(req.query.courseId),
        branchId: scoped.branchId,
        branchIds: scoped.branchIds,
        batch: str(req.query.batch),
        year: num(req.query.year),
        semester: num(req.query.semester),
        academicYear: str(req.query.academicYear),
        ...(currentStaffLinkId != null ? { facultyStaffLinkId: currentStaffLinkId } : {}),
      });
      res.json(payload);
    } catch (error) {
      const status = statusFromAuthzError(error);
      if (status === 401 || status === 403) {
        res.status(status).json({ message: (error as Error).message || "Forbidden" });
        return;
      }
      next(error);
    }
  },
);

attendanceRouter.get(
  "/today",
  requirePermission("attendance.view"),
  async (req: AuthedRequest, res, next) => {
    try {
      const scoped = scopedQuery(req);
      const facultyStaffLinkId = await facultyFilter(req);
      const payload = await listAttendanceSessions({
        collegeId: scoped.collegeId,
        collegeIds: scoped.collegeIds,
        courseId: num(req.query.courseId),
        branchId: scoped.branchId,
        branchIds: scoped.branchIds,
        batch: str(req.query.batch),
        year: num(req.query.year),
        semester: num(req.query.semester),
        section: str(req.query.section),
        academicYear: str(req.query.academicYear),
        ...(facultyStaffLinkId != null ? { facultyStaffLinkId } : {}),
      });
      res.json(payload);
    } catch (error) {
      const status = statusFromAuthzError(error);
      if (status === 401 || status === 403) {
        res.status(status).json({ message: (error as Error).message || "Forbidden" });
        return;
      }
      next(error);
    }
  },
);

attendanceRouter.get(
  "/analytics",
  requirePermission("attendance_analytics.view", "attendance.view"),
  async (req: AuthedRequest, res, next) => {
    try {
      const scoped = scopedQuery(req);
      const studentStatus = str(req.query.studentStatus) || str(req.query.studentType) || "Regular";
      res.json(
        await getAttendanceAnalytics({
          collegeId: scoped.collegeId,
          collegeIds: scoped.collegeIds,
          courseId: num(req.query.courseId),
          branchId: scoped.branchId,
          branchIds: scoped.branchIds,
          section: str(req.query.section),
          studentStatus,
        }),
      );
    } catch (error) {
      const status = statusFromAuthzError(error);
      if (status === 401 || status === 403) {
        res.status(status).json({ message: (error as Error).message || "Forbidden" });
        return;
      }
      next(error);
    }
  },
);

attendanceRouter.get(
  "/analytics/daily",
  requirePermission("attendance_analytics.view", "attendance.view"),
  async (req: AuthedRequest, res, next) => {
    try {
      const scoped = scopedQuery(req);
      const studentStatus = str(req.query.studentStatus) || str(req.query.studentType) || "Regular";
      res.json(
        await getDailyAttendanceAnalytics({
          date: str(req.query.date),
          startDate: str(req.query.startDate),
          endDate: str(req.query.endDate),
          collegeId: scoped.collegeId,
          collegeIds: scoped.collegeIds,
          courseId: num(req.query.courseId),
          branchId: scoped.branchId,
          branchIds: scoped.branchIds,
          batch: str(req.query.batch),
          year: num(req.query.year),
          semester: num(req.query.semester),
          section: str(req.query.section),
          academicYear: str(req.query.academicYear),
          studentStatus,
        }),
      );
    } catch (error) {
      const status = statusFromAuthzError(error);
      if (status === 401 || status === 403) {
        res.status(status).json({ message: (error as Error).message || "Forbidden" });
        return;
      }
      next(error);
    }
  },
);

attendanceRouter.get(
  "/analytics/slots-summary",
  requirePermission("attendance_analytics.view", "attendance.view"),
  async (req: AuthedRequest, res, next) => {
    try {
      const scoped = scopedQuery(req);
      const studentStatus = str(req.query.studentStatus) || str(req.query.studentType) || "Regular";
      res.json(
        await getSlotsAttendanceSummary({
          date: str(req.query.date),
          startDate: str(req.query.startDate),
          endDate: str(req.query.endDate),
          collegeId: scoped.collegeId,
          collegeIds: scoped.collegeIds,
          courseId: num(req.query.courseId),
          branchId: scoped.branchId,
          branchIds: scoped.branchIds,
          batch: str(req.query.batch),
          year: num(req.query.year),
          semester: num(req.query.semester),
          academicYear: str(req.query.academicYear),
          studentStatus,
        }),
      );
    } catch (error) {
      const status = statusFromAuthzError(error);
      if (status === 401 || status === 403) {
        res.status(status).json({ message: (error as Error).message || "Forbidden" });
        return;
      }
      next(error);
    }
  },
);

attendanceRouter.get(
  "/analytics/week",
  requirePermission("attendance_analytics.view", "attendance.view"),
  async (req: AuthedRequest, res, next) => {
    try {
      const scoped = scopedQuery(req);
      const studentStatus = str(req.query.studentStatus) || str(req.query.studentType) || "Regular";
      res.json(
        await getWeeklyAttendanceAnalytics({
          date: str(req.query.date),
          startDate: str(req.query.startDate),
          collegeId: scoped.collegeId,
          collegeIds: scoped.collegeIds,
          courseId: num(req.query.courseId),
          branchId: scoped.branchId,
          branchIds: scoped.branchIds,
          batch: str(req.query.batch),
          year: num(req.query.year),
          semester: num(req.query.semester),
          section: str(req.query.section),
          academicYear: str(req.query.academicYear),
          studentStatus,
        }),
      );
    } catch (error) {
      const status = statusFromAuthzError(error);
      if (status === 401 || status === 403) {
        res.status(status).json({ message: (error as Error).message || "Forbidden" });
        return;
      }
      next(error);
    }
  },
);

attendanceRouter.get(
  "/analytics/monthly",
  requirePermission("attendance_analytics.view", "attendance.view"),
  async (req: AuthedRequest, res, next) => {
    try {
      const scoped = scopedQuery(req);
      const studentStatus = str(req.query.studentStatus) || str(req.query.studentType) || "Regular";
      res.json(
        await getMonthlyAttendanceAnalytics({
          month: num(req.query.month),
          year: num(req.query.year),
          collegeId: scoped.collegeId,
          collegeIds: scoped.collegeIds,
          courseId: num(req.query.courseId),
          branchId: scoped.branchId,
          branchIds: scoped.branchIds,
          batch: str(req.query.batch),
          yearOfStudy: num(req.query.year),
          semester: num(req.query.semester),
          section: str(req.query.section),
          academicYear: str(req.query.academicYear),
          studentStatus,
        }),
      );
    } catch (error) {
      const status = statusFromAuthzError(error);
      if (status === 401 || status === 403) {
        res.status(status).json({ message: (error as Error).message || "Forbidden" });
        return;
      }
      next(error);
    }
  },
);

attendanceRouter.get(
  "/analytics/semester",
  requirePermission("attendance_analytics.view", "attendance.view"),
  async (req: AuthedRequest, res, next) => {
    try {
      const scoped = scopedQuery(req);
      const studentStatus = str(req.query.studentStatus) || str(req.query.studentType) || "Regular";
      res.json(
        await getSemesterAttendanceAnalytics({
          semester: num(req.query.semester),
          academicYear: str(req.query.academicYear),
          collegeId: scoped.collegeId,
          collegeIds: scoped.collegeIds,
          courseId: num(req.query.courseId),
          branchId: scoped.branchId,
          branchIds: scoped.branchIds,
          batch: str(req.query.batch),
          yearOfStudy: num(req.query.year),
          section: str(req.query.section),
          studentStatus,
        }),
      );
    } catch (error) {
      const status = statusFromAuthzError(error);
      if (status === 401 || status === 403) {
        res.status(status).json({ message: (error as Error).message || "Forbidden" });
        return;
      }
      next(error);
    }
  },
);

attendanceRouter.get(
  "/analytics/subject-wise",
  requirePermission("attendance_analytics.view", "attendance.view"),
  async (req: AuthedRequest, res, next) => {
    try {
      const scoped = scopedQuery(req);
      const studentStatus = str(req.query.studentStatus) || str(req.query.studentType) || "Regular";
      const rawMode = str(req.query.mode);
      const mode: "range" | "month" | "semester" =
        rawMode === "month" || rawMode === "semester" ? rawMode : "range";
      res.json(
        await getSubjectWiseStudentAttendance({
          mode,
          startDate: str(req.query.startDate),
          endDate: str(req.query.endDate),
          month: num(req.query.month),
          monthYear: num(req.query.monthYear),
          collegeId: scoped.collegeId,
          collegeIds: scoped.collegeIds,
          courseId: num(req.query.courseId),
          branchId: scoped.branchId,
          branchIds: scoped.branchIds,
          batch: str(req.query.batch),
          yearOfStudy: num(req.query.year),
          semester: num(req.query.semester),
          section: str(req.query.section),
          academicYear: str(req.query.academicYear),
          studentStatus,
        }),
      );
    } catch (error) {
      const status = statusFromAuthzError(error);
      if (status === 401 || status === 403) {
        res.status(status).json({ message: (error as Error).message || "Forbidden" });
        return;
      }
      next(error);
    }
  },
);

attendanceRouter.get(
  "/sessions/:sessionId",
  requirePermission("attendance.view"),
  async (req: AuthedRequest, res, next) => {
    try {
      const sessionId = Number(req.params.sessionId);
      if (!Number.isFinite(sessionId)) {
        res.status(400).json({ message: "Invalid class session id" });
        return;
      }
      const meta = await getClassSessionById(sessionId);
      if (!meta) {
        res.status(404).json({ message: "Class session not found" });
        return;
      }
      const userStaffLinkId = await resolveStaffLinkIdForUser(req.authUser!.id);
      const isOwnClass =
        userStaffLinkId != null && Number(meta.facultyStaffLinkId) === userStaffLinkId;
      if (!isOwnClass) {
        ensureEntityScope(req, {
          collegeId: meta.collegeId,
          branchId: meta.branchId,
        });
      }
      if (userStaffLinkId != null && (isOwnClass || shouldRestrictToOwnTeachingLoad(getAuthz(req)))) {
        const abs = await checkStaffAbsentOnDate(userStaffLinkId, meta.sessionDate);
        if (abs.absent) {
          res.status(403).json({
            message: `Attendance posting is disabled for ${meta.sessionDate} because you are marked ${abs.label || "absent"} in HRMS.`,
          });
          return;
        }
      }
      const facultyStaffLinkId = await facultyFilter(req);
      if (
        !isOwnClass &&
        facultyStaffLinkId != null &&
        Number(meta.facultyStaffLinkId) !== facultyStaffLinkId
      ) {
        res.status(403).json({ message: "You can only view attendance for your own assigned classes" });
        return;
      }
      const checkStaffId =
        userStaffLinkId != null && (isOwnClass || shouldRestrictToOwnTeachingLoad(getAuthz(req)))
          ? userStaffLinkId
          : null;
      res.json(await getAttendanceSession(sessionId, { checkStaffLinkId: checkStaffId }));
    } catch (error) {
      const status = statusFromError(error);
      if (status === 400 || status === 403 || status === 404 || status === 401) {
        res.status(status).json({ message: (error as Error).message });
        return;
      }
      next(error);
    }
  },
);

  attendanceRouter.post(
  "/sessions/:sessionId",
  requirePermission("attendance.post"),
  async (req: AuthedRequest, res, next) => {
    try {
      const authz = getAuthz(req);
      const isSuperAdminOnly =
        authz.roles.some((r) => r.roleKey === "super_admin") &&
        !authz.roles.some((r) => r.roleKey !== "super_admin");
      if (isSuperAdminOnly) {
        res.status(403).json({
          message:
            "Super administrators have oversight access only. Attendance must be marked and submitted by assigned faculty or academic leadership (HOD, Vice Principal, Principal).",
        });
        return;
      }
      const sessionId = Number(req.params.sessionId);
      if (!Number.isFinite(sessionId)) {
        res.status(400).json({ message: "Invalid class session id" });
        return;
      }
      const meta = await getClassSessionById(sessionId);
      if (!meta) {
        res.status(404).json({ message: "Class session not found" });
        return;
      }
      const userStaffLinkId = await resolveStaffLinkIdForUser(req.authUser!.id);
      const isOwnClass =
        userStaffLinkId != null && Number(meta.facultyStaffLinkId) === userStaffLinkId;
      if (!isOwnClass) {
        ensureEntityScope(req, {
          collegeId: meta.collegeId,
          branchId: meta.branchId,
        });
      }
      if (userStaffLinkId != null && (isOwnClass || shouldRestrictToOwnTeachingLoad(getAuthz(req)))) {
        const abs = await checkStaffAbsentOnDate(userStaffLinkId, meta.sessionDate);
        if (abs.absent) {
          res.status(403).json({
            message: `Attendance posting is disabled for ${meta.sessionDate} because you are marked ${abs.label || "absent"} in HRMS.`,
          });
          return;
        }
      }
      const facultyStaffLinkId = await facultyFilter(req);
      const body = req.body as {
        students?: Array<{
          studentDbId: number;
          admissionNumber?: string;
          status: AttendanceMark;
          remarks?: string | null;
        }>;
        editReason?: string | null;
        lessonPlanTopicId?: number | null;
        lessonPlanTopicName?: string | null;
        lessonPlanTopicCompletion?: string | null;
        lessonPlanTopicNotes?: string | null;
      };
      const isEdit = Boolean(body.editReason?.trim());
      const result = await postAttendance(sessionId, {
        students: body.students ?? [],
        editReason: body.editReason,
        lessonPlanTopicId: body.lessonPlanTopicId ?? null,
        lessonPlanTopicName: body.lessonPlanTopicName ?? null,
        lessonPlanTopicCompletion: body.lessonPlanTopicCompletion ?? null,
        lessonPlanTopicNotes: body.lessonPlanTopicNotes ?? null,
        postedByUserId: req.authUser!.id,
        requiredFacultyStaffLinkId: !isOwnClass ? (facultyStaffLinkId ?? undefined) : undefined,
      });
      await writeAuditLog({
        actorUserId: req.authUser!.id,
        action: isEdit ? "attendance.edited" : "attendance.posted",
        entityType: "ap_attendance_posts",
        entityId: Number(result.postId),
        newValue: {
          classSessionId: sessionId,
          present: result.present,
          absent: result.absent,
          od: result.od,
          leave: result.leave,
          total: result.total,
          editReason: isEdit ? "[provided]" : null,
        },
        ipAddress: req.ip,
      });
      res.status(201).json(result);
    } catch (error) {
      const status = statusFromError(error);
      if (status === 400 || status === 403 || status === 404 || status === 409 || status === 401) {
        res.status(status).json({ message: (error as Error).message });
        return;
      }
      next(error);
    }
  },
);

attendanceRouter.patch(
  "/sessions/:sessionId/topic",
  requirePermission("attendance.post", "attendance.view"),
  async (req: AuthedRequest, res, next) => {
    try {
      const sessionId = Number(req.params.sessionId);
      if (!Number.isFinite(sessionId)) {
        res.status(400).json({ message: "Invalid class session id" });
        return;
      }
      const meta = await getClassSessionById(sessionId);
      if (!meta) {
        res.status(404).json({ message: "Class session not found" });
        return;
      }
      const userStaffLinkId = await resolveStaffLinkIdForUser(req.authUser!.id);
      const isOwnClass =
        userStaffLinkId != null && Number(meta.facultyStaffLinkId) === userStaffLinkId;
      if (!isOwnClass) {
        ensureEntityScope(req, {
          collegeId: meta.collegeId,
          branchId: meta.branchId,
        });
      }
      const facultyStaffLinkId = await facultyFilter(req);
      const body = req.body as {
        lessonPlanTopicId?: number | null;
        lessonPlanTopicName?: string | null;
        lessonPlanTopicCompletion?: string | null;
        lessonPlanTopicNotes?: string | null;
      };
      const result = await updateAttendanceSessionTopic(sessionId, {
        lessonPlanTopicId: body.lessonPlanTopicId ?? null,
        lessonPlanTopicName: body.lessonPlanTopicName ?? null,
        lessonPlanTopicCompletion: body.lessonPlanTopicCompletion ?? null,
        lessonPlanTopicNotes: body.lessonPlanTopicNotes ?? null,
        requiredFacultyStaffLinkId: !isOwnClass ? (facultyStaffLinkId ?? undefined) : undefined,
      });
      await writeAuditLog({
        actorUserId: req.authUser!.id,
        action: "attendance.topic_updated",
        entityType: "ap_attendance_posts",
        entityId: sessionId,
        newValue: {
          lessonPlanTopicId: result.lessonPlanTopicId,
          lessonPlanTopicName: result.lessonPlanTopicName,
          lessonPlanTopicCompletion: result.lessonPlanTopicCompletion,
        },
        ipAddress: req.ip,
      });
      res.json(result);
    } catch (error) {
      const status = statusFromError(error);
      if (status === 400 || status === 403 || status === 404 || status === 401) {
        res.status(status).json({ message: (error as Error).message });
        return;
      }
      next(error);
    }
  },
);
