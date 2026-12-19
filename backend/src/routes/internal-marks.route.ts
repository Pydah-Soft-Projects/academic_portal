import { Router } from "express";
import type { RowDataPacket } from "mysql2";
import type { AuthedRequest } from "../middleware/auth.middleware.js";
import {
  requirePermission,
  scopedFilters,
  ensureEntityScope,
  getAuthz,
  statusFromAuthzError,
} from "../authz/require-permission.js";
import {
  shouldRestrictToOwnTeachingLoad,
  resolveStaffLinkIdForUser,
} from "../authz/faculty-self-scope.js";
import { queryAcademic } from "../db/pools.js";
import {
  getSubjectFacultyHierarchy,
  listExamNotificationsForAccess,
  listAccessRules,
  saveAccessRule,
  deleteAccessRule,
  getFacultyAssignedSubjects,
  getStudentsForMarksEntry,
  saveMarksDraft,
  submitMarksForApproval,
  getInternalMarksSubmissions,
  processApprovalAction,
  forwardSubmissionToEms,
  getApprovalConfigs,
  saveApprovalConfigs,
  getInternalMarksAuditLogs,
  getInternalMarksPendingReport,
  upsertAssignmentCycleWindow,
  upsertAssignmentSubjectWindow,
  upsertExamNotificationAccessConfig,
  type AccessLevel,
  type InternalMarksStatus,
} from "../services/internal-marks.service.js";

export const internalMarksRouter = Router();

function num(val: unknown): number | undefined {
  if (typeof val !== "string" && typeof val !== "number") return undefined;
  if (val === "" || val === "all") return undefined;
  const n = Number(val);
  return Number.isFinite(n) ? n : undefined;
}

function str(val: unknown): string | undefined {
  if (typeof val !== "string" || val === "" || val === "all") return undefined;
  return val.trim();
}

/** Exam Notifications Overview for Access Management */
internalMarksRouter.get(
  "/exam-notifications",
  requirePermission("internal_marks_mgmt.view"),
  async (req: AuthedRequest, res, next) => {
    try {
      const collegeId = num(req.query.collegeId);
      const scoped = scopedFilters(req, { collegeId });
      const data = await listExamNotificationsForAccess({
        collegeId: scoped.collegeId ?? collegeId,
        collegeIds: scoped.collegeIds,
      });
      res.json({ data });
    } catch (error) {
      const status = statusFromAuthzError(error);
      if (status === 401 || status === 403) {
        res.status(status).json({ message: (error as Error).message || "Forbidden" });
        return;
      }
      next(error);
    }
  }
);

/** Superadmin / HOD Hierarchy View */
internalMarksRouter.get(
  "/subjects-hierarchy",
  requirePermission("internal_marks_mgmt.view"),
  async (req: AuthedRequest, res, next) => {
    try {
      const collegeId = num(req.query.collegeId);
      const courseId = num(req.query.courseId);
      const branchId = num(req.query.branchId);
      const subjectId = num(req.query.subjectId);
      const facultyId = num(req.query.facultyId);
      const year = num(req.query.year);
      const semester = num(req.query.semester);
      const examId = num(req.query.examId);
      const regParam = req.query.regulationId;
      const regulationId = regParam === "all" ? "all" : regParam === "auto" ? "auto" : num(regParam);

      const scoped = scopedFilters(req, { collegeId, branchId });

      const result = await getSubjectFacultyHierarchy({
        collegeId: scoped.collegeId ?? collegeId,
        collegeIds: scoped.collegeIds,
        courseId,
        branchId: scoped.branchId ?? branchId,
        branchIds: scoped.branchIds,
        subjectId,
        facultyId,
        year,
        semester,
        regulationId,
        examId,
      });

      res.json(result);
    } catch (error) {
      const status = statusFromAuthzError(error);
      if (status === 401 || status === 403) {
        res.status(status).json({ message: (error as Error).message || "Forbidden" });
        return;
      }
      next(error);
    }
  }
);

/** List Access Rules */
internalMarksRouter.get(
  "/access-rules",
  requirePermission("internal_marks_mgmt.view"),
  async (req: AuthedRequest, res, next) => {
    try {
      const collegeId = num(req.query.collegeId);
      const courseId = num(req.query.courseId);
      const branchId = num(req.query.branchId);

      const scoped = scopedFilters(req, { collegeId, branchId });

      const rules = await listAccessRules({
        collegeId: scoped.collegeId ?? collegeId,
        courseId,
        branchId: scoped.branchId ?? branchId,
      });
      res.json({ data: rules });
    } catch (error) {
      const status = statusFromAuthzError(error);
      if (status === 401 || status === 403) {
        res.status(status).json({ message: (error as Error).message || "Forbidden" });
        return;
      }
      next(error);
    }
  }
);

/** Create/Update Access Rule */
internalMarksRouter.post(
  "/access-rules",
  requirePermission("internal_marks_mgmt.edit"),
  async (req: AuthedRequest, res, next) => {
    try {
      if (!req.authUser) {
        res.status(401).json({ message: "Authentication required" });
        return;
      }

      const { accessLevel, collegeId, courseId, branchId, subjectId, facultyStaffLinkId, isEnabled } = req.body;

      if (!accessLevel || typeof isEnabled !== "boolean") {
        res.status(400).json({ message: "accessLevel and isEnabled are required" });
        return;
      }

      // Verify scope for the target college/branch
      ensureEntityScope(req, {
        collegeId: num(collegeId),
        branchId: num(branchId),
      });

      const result = await saveAccessRule(req.authUser.id, {
        accessLevel: accessLevel as AccessLevel,
        collegeId: num(collegeId),
        courseId: num(courseId),
        branchId: num(branchId),
        subjectId: num(subjectId),
        facultyStaffLinkId: num(facultyStaffLinkId),
        isEnabled: Boolean(isEnabled),
      });

      res.json(result);
    } catch (error) {
      const status = statusFromAuthzError(error);
      if (status === 401 || status === 403) {
        res.status(status).json({ message: (error as Error).message || "Forbidden" });
        return;
      }
      next(error);
    }
  }
);

/** Delete Access Rule */
internalMarksRouter.delete(
  "/access-rules/:id",
  requirePermission("internal_marks_mgmt.edit"),
  async (req: AuthedRequest, res, next) => {
    try {
      if (!req.authUser) {
        res.status(401).json({ message: "Authentication required" });
        return;
      }

      const id = Number(req.params.id);
      if (!id) {
        res.status(400).json({ message: "Invalid rule ID" });
        return;
      }

      const ruleRows = await queryAcademic<(RowDataPacket & { college_id: number | null; branch_id: number | null })[]>(
        `SELECT college_id, branch_id FROM ap_internal_marks_access WHERE id = ? LIMIT 1`,
        [id]
      );
      if (ruleRows[0]) {
        ensureEntityScope(req, {
          collegeId: ruleRows[0].college_id,
          branchId: ruleRows[0].branch_id,
        });
      }

      const result = await deleteAccessRule(req.authUser.id, id);
      res.json(result);
    } catch (error) {
      const status = statusFromAuthzError(error);
      if (status === 401 || status === 403) {
        res.status(status).json({ message: (error as Error).message || "Forbidden" });
        return;
      }
      next(error);
    }
  }
);

/** Faculty Assigned Subjects */
internalMarksRouter.get(
  "/faculty-subjects",
  requirePermission("internal_marks.view"),
  async (req: AuthedRequest, res, next) => {
    try {
      if (!req.authUser) {
        res.status(401).json({ message: "Authentication required" });
        return;
      }

      const result = await getFacultyAssignedSubjects(
        req.authUser.id,
        req.authUser.hrmsEmployeeId
      );

      res.json(result);
    } catch (error) {
      next(error);
    }
  }
);

/** Pending Internal Marks & Notification Progress Report */
internalMarksRouter.get(
  "/pending-report",
  requirePermission("internal_marks.view"),
  async (req: AuthedRequest, res, next) => {
    try {
      const authz = getAuthz(req);
      const isLeadership =
        authz.scope.isGlobal ||
        authz.roleKeys.some((k) =>
          [
            "super_admin",
            "superadmin",
            "admin",
            "principal",
            "vice_principal",
            "vice-principal",
            "hod",
          ].includes(k.toLowerCase())
        );

      if (!isLeadership) {
        res.status(403).json({
          message:
            "The Pending List & Notifications report is only accessible to Principal, Vice Principal, HOD, and Administrators.",
        });
        return;
      }

      const collegeId = num(req.query.collegeId);
      const courseId = num(req.query.courseId);
      const branchId = num(req.query.branchId);
      const year = num(req.query.year);
      const semester = num(req.query.semester);
      const examId = num(req.query.examId);
      const statusFilter = str(req.query.status);

      const scoped = scopedFilters(req, { collegeId, branchId });

      const result = await getInternalMarksPendingReport({
        collegeId: scoped.collegeId ?? collegeId,
        collegeIds: scoped.collegeIds,
        courseId,
        branchId: scoped.branchId ?? branchId,
        branchIds: scoped.branchIds,
        year,
        semester,
        examId,
        statusFilter: statusFilter as "all" | "pending" | "posted" | undefined,
      });

      res.json(result);
    } catch (error) {
      next(error);
    }
  }
);

/** Student Marks Entry List */
internalMarksRouter.get(
  "/students",
  requirePermission("internal_marks.view"),
  async (req: AuthedRequest, res, next) => {
    try {
      const collegeId = num(req.query.collegeId);
      const courseId = num(req.query.courseId);
      const branchId = num(req.query.branchId);
      const subjectId = num(req.query.subjectId);
      let facultyStaffLinkId = num(req.query.facultyStaffLinkId);
      const batch = str(req.query.batch);
      const section = str(req.query.section);
      const semester = num(req.query.semester);
      const year = num(req.query.year);
      const examId = num(req.query.examId);

      if (!collegeId || !courseId || !branchId || !subjectId) {
        res.status(400).json({
          message: "collegeId, courseId, branchId, and subjectId are required",
        });
        return;
      }

      const authz = getAuthz(req);
      let isOwnLoad = true;
      const userStaffLinkId = await resolveStaffLinkIdForUser(authz.userId);

      if (!facultyStaffLinkId && userStaffLinkId) {
        facultyStaffLinkId = userStaffLinkId;
      }

      if (shouldRestrictToOwnTeachingLoad(authz)) {
        if (userStaffLinkId != null && facultyStaffLinkId != null && facultyStaffLinkId !== userStaffLinkId) {
          isOwnLoad = false;
        }
      }

      // If it is the faculty's own teaching load, allow entry across branches within the college.
      // Otherwise, enforce strict branch scope for administrative / viewer access.
      if (!userStaffLinkId || facultyStaffLinkId !== userStaffLinkId) {
        scopedFilters(req, { collegeId, branchId });
      } else {
        scopedFilters(req, { collegeId });
      }

      const data = await getStudentsForMarksEntry({
        collegeId,
        courseId,
        branchId,
        subjectId,
        facultyStaffLinkId: facultyStaffLinkId || 0,
        year,
        batch,
        semester,
        section,
        examId,
        bypassFacultyAssignmentCheck: !shouldRestrictToOwnTeachingLoad(authz),
      });

      if (!isOwnLoad) {
        data.uploadAccess = false;
      }

      res.json({ data });
    } catch (error) {
      const status = statusFromAuthzError(error);
      if (status === 401 || status === 403) {
        res.status(status).json({ message: (error as Error).message || "Forbidden" });
        return;
      }
      next(error);
    }
  }
);

/** Save Draft Marks */
internalMarksRouter.post(
  "/draft",
  requirePermission("internal_marks.edit"),
  async (req: AuthedRequest, res, next) => {
    try {
      if (!req.authUser) {
        res.status(401).json({ message: "Authentication required" });
        return;
      }

      const {
        collegeId,
        courseId,
        branchId,
        subjectId,
        facultyStaffLinkId,
        batch,
        semesterNumber,
        section,
        examId,
        maxMarks,
        entries,
      } = req.body;

      if (
        !collegeId ||
        !courseId ||
        !branchId ||
        !subjectId ||
        !facultyStaffLinkId ||
        !Array.isArray(entries)
      ) {
        res.status(400).json({ message: "Missing required marks draft fields" });
        return;
      }

      ensureEntityScope(req, {
        collegeId: num(collegeId),
        branchId: num(branchId),
      });

      const authz = getAuthz(req);
      if (shouldRestrictToOwnTeachingLoad(authz)) {
        const userStaffLinkId = await resolveStaffLinkIdForUser(authz.userId);
        if (userStaffLinkId != null && Number(facultyStaffLinkId) !== userStaffLinkId) {
          res.status(403).json({ message: "You can only save marks for your own assigned subjects" });
          return;
        }
      }

      const result = await saveMarksDraft(req.authUser.id, {
        collegeId: Number(collegeId),
        courseId: Number(courseId),
        branchId: Number(branchId),
        subjectId: Number(subjectId),
        facultyStaffLinkId: Number(facultyStaffLinkId),
        batch: str(batch),
        semesterNumber: num(semesterNumber),
        section: str(section),
        examId: num(examId),
        maxMarks: Number(maxMarks) || 30,
        focusedComponentCode: str(req.body.focusedComponentCode) ?? null,
        bypassFacultyAssignmentCheck: !shouldRestrictToOwnTeachingLoad(authz),
        entries,
      });

      res.json(result);
    } catch (error) {
      const status = statusFromAuthzError(error);
      if (status === 401 || status === 403) {
        res.status(status).json({ message: (error as Error).message || "Forbidden" });
        return;
      }
      next(error);
    }
  }
);

/** Submit Marks for Approval */
internalMarksRouter.post(
  "/submit",
  requirePermission("internal_marks.edit"),
  async (req: AuthedRequest, res, next) => {
    try {
      if (!req.authUser) {
        res.status(401).json({ message: "Authentication required" });
        return;
      }

      const { submissionId, comments } = req.body;
      if (!submissionId) {
        res.status(400).json({ message: "submissionId is required" });
        return;
      }

      const authz = getAuthz(req);
      if (shouldRestrictToOwnTeachingLoad(authz)) {
        const userStaffLinkId = await resolveStaffLinkIdForUser(authz.userId);
        const subCheck = await queryAcademic<(RowDataPacket & { faculty_staff_link_id: number; college_id: number; branch_id: number })[]>(
          `SELECT faculty_staff_link_id, college_id, branch_id FROM ap_internal_marks_submissions WHERE id = ? LIMIT 1`,
          [Number(submissionId)]
        );
        if (subCheck[0]) {
          ensureEntityScope(req, {
            collegeId: subCheck[0].college_id,
            branchId: subCheck[0].branch_id,
          });
          if (userStaffLinkId != null && Number(subCheck[0].faculty_staff_link_id) !== userStaffLinkId) {
            res.status(403).json({ message: "You can only submit marks for your own assigned subjects" });
            return;
          }
        }
      }

      const result = await submitMarksForApproval(req.authUser.id, {
        submissionId: Number(submissionId),
        comments: str(comments),
        bypassFacultyAssignmentCheck: !shouldRestrictToOwnTeachingLoad(authz),
      });

      res.json(result);
    } catch (error) {
      const status = statusFromAuthzError(error);
      if (status === 401 || status === 403) {
        res.status(status).json({ message: (error as Error).message || "Forbidden" });
        return;
      }
      next(error);
    }
  }
);

/** Get Submissions for Approvers & Tracking */
internalMarksRouter.get(
  "/submissions",
  requirePermission("internal_marks.view"),
  async (req: AuthedRequest, res, next) => {
    try {
      const authz = getAuthz(req);
      const canAccessApprovals =
        authz.scope.isGlobal ||
        authz.roleKeys.some((k) =>
          [
            "super_admin",
            "superadmin",
            "admin",
            "principal",
            "vice_principal",
            "vice-principal",
          ].includes(k.toLowerCase())
        );

      if (!canAccessApprovals) {
        res.status(403).json({
          message:
            "Submissions & Approvals is only accessible to Principal, Vice Principal, and Administrators.",
        });
        return;
      }

      const collegeId = num(req.query.collegeId);
      const courseId = num(req.query.courseId);
      const branchId = num(req.query.branchId);
      const subjectId = num(req.query.subjectId);
      const status = str(req.query.status) as InternalMarksStatus | undefined;

      const scoped = scopedFilters(req, { collegeId, branchId });

      const submissions = await getInternalMarksSubmissions({
        collegeId: scoped.collegeId ?? collegeId,
        courseId,
        branchId: scoped.branchId ?? branchId,
        subjectId,
        status,
        userRoleKeys: req.authz?.roleKeys,
      });

      res.json({ data: submissions });
    } catch (error) {
      const status = statusFromAuthzError(error);
      if (status === 401 || status === 403) {
        res.status(status).json({ message: (error as Error).message || "Forbidden" });
        return;
      }
      next(error);
    }
  }
);

/** Approve / Reject / Return Submission */
internalMarksRouter.post(
  "/submissions/:id/action",
  requirePermission("internal_marks.edit"),
  async (req: AuthedRequest, res, next) => {
    try {
      if (!req.authUser) {
        res.status(401).json({ message: "Authentication required" });
        return;
      }

      const authz = getAuthz(req);
      const submissionId = Number(req.params.id);
      const { action, comments } = req.body;

      if (!submissionId || !["approve", "reject", "return", "forward_to_ems"].includes(action)) {
        res.status(400).json({ message: "Valid submission ID and action (approve, reject, return, forward_to_ems) are required" });
        return;
      }

      const isApprover =
        authz.scope.isGlobal ||
        authz.roleKeys.some((k) =>
          [
            "super_admin",
            "superadmin",
            "admin",
            "principal",
            "vice_principal",
            "vice-principal",
          ].includes(k.toLowerCase())
        );
      const isHod = authz.roleKeys.some((k) => k.toLowerCase() === "hod");

      // HODs can return submitted marks back to staff for editing within their branch scope;
      // approving, rejecting, and forwarding to EMS remain restricted to Principal / Vice Principal / Admin.
      if (!isApprover && !(isHod && action === "return")) {
        res.status(403).json({
          message:
            action === "return"
              ? "Returning submissions is restricted to HOD, Principal, Vice Principal, and Administrators."
              : "Approving, rejecting, or forwarding submissions is restricted to Principal, Vice Principal, and Administrators.",
        });
        return;
      }

      const subCheck = await queryAcademic<(RowDataPacket & { college_id: number; branch_id: number })[]>(
        `SELECT college_id, branch_id FROM ap_internal_marks_submissions WHERE id = ? LIMIT 1`,
        [submissionId]
      );
      if (subCheck[0]) {
        ensureEntityScope(req, {
          collegeId: subCheck[0].college_id,
          branchId: subCheck[0].branch_id,
        });
      }

      const roleKey =
        req.authz?.roleKeys?.find((r) => ["super_admin", "principal", "vice_principal", "hod"].includes(r)) ||
        req.authz?.roleKeys?.[0] ||
        "staff";

      const result = await processApprovalAction(req.authUser.id, roleKey, {
        submissionId,
        action,
        comments: str(comments),
      });

      res.json(result);
    } catch (error) {
      const status = statusFromAuthzError(error);
      if (status === 401 || status === 403) {
        res.status(status).json({ message: (error as Error).message || "Forbidden" });
        return;
      }
      next(error);
    }
  }
);

/** Forward Approved Submission to EMS Database */
internalMarksRouter.post(
  "/submissions/:id/forward-to-ems",
  requirePermission("internal_marks.edit"),
  async (req: AuthedRequest, res, next) => {
    try {
      if (!req.authUser) {
        res.status(401).json({ message: "Authentication required" });
        return;
      }

      const authz = getAuthz(req);
      const canAccessApprovals =
        authz.scope.isGlobal ||
        authz.roleKeys.some((k) =>
          [
            "super_admin",
            "superadmin",
            "admin",
            "principal",
            "vice_principal",
            "vice-principal",
          ].includes(k.toLowerCase())
        );

      if (!canAccessApprovals) {
        res.status(403).json({
          message:
            "Forwarding marks to EMS is restricted to Principal, Vice Principal, and Administrators.",
        });
        return;
      }

      const submissionId = Number(req.params.id);
      if (!submissionId) {
        res.status(400).json({ message: "Valid submission ID is required" });
        return;
      }

      const subCheck = await queryAcademic<(RowDataPacket & { college_id: number; branch_id: number })[]>(
        `SELECT college_id, branch_id FROM ap_internal_marks_submissions WHERE id = ? LIMIT 1`,
        [submissionId]
      );
      if (subCheck[0]) {
        ensureEntityScope(req, {
          collegeId: subCheck[0].college_id,
          branchId: subCheck[0].branch_id,
        });
      }

      const roleKey =
        req.authz?.roleKeys?.find((r) => ["super_admin", "principal", "vice_principal", "hod"].includes(r)) ||
        req.authz?.roleKeys?.[0] ||
        "staff";
      const result = await forwardSubmissionToEms(req.authUser.id, roleKey, submissionId);

      if (!result.success && result.error) {
        res.status(400).json(result);
        return;
      }

      res.json(result);
    } catch (error) {
      const status = statusFromAuthzError(error);
      if (status === 401 || status === 403) {
        res.status(status).json({ message: (error as Error).message || "Forbidden" });
        return;
      }
      next(error);
    }
  }
);

/** Approval Workflows Configuration */
internalMarksRouter.get(
  "/approval-configs",
  requirePermission("internal_marks_mgmt.view", "internal_marks.view"),
  async (req: AuthedRequest, res, next) => {
    try {
      const collegeId = num(req.query.collegeId);
      const configs = await getApprovalConfigs(collegeId);
      res.json({ data: configs });
    } catch (error) {
      next(error);
    }
  }
);

internalMarksRouter.post(
  "/approval-configs",
  requirePermission("internal_marks_mgmt.edit"),
  async (req: AuthedRequest, res, next) => {
    try {
      if (!req.authUser) {
        res.status(401).json({ message: "Authentication required" });
        return;
      }

      const { collegeId, levels } = req.body;
      if (!Array.isArray(levels)) {
        res.status(400).json({ message: "levels array is required" });
        return;
      }

      const result = await saveApprovalConfigs(
        req.authUser.id,
        num(collegeId) ?? null,
        levels
      );

      res.json(result);
    } catch (error) {
      next(error);
    }
  }
);

/** Audit Logs */
internalMarksRouter.get(
  "/audit-logs",
  requirePermission("internal_marks_mgmt.view"),
  async (req: AuthedRequest, res, next) => {
    try {
      const collegeId = num(req.query.collegeId);
      const subjectId = num(req.query.subjectId);

      const logs = await getInternalMarksAuditLogs({ collegeId, subjectId });
      res.json({ data: logs });
    } catch (error) {
      next(error);
    }
  }
);

/** Configure Start / End Date Window for Non-Mandatory Assignment Cycles */
internalMarksRouter.put(
  "/assignment-window",
  requirePermission("internal_marks.edit"),
  async (req: AuthedRequest, res, next) => {
    try {
      if (!req.authUser) {
        res.status(401).json({ message: "Authentication required" });
        return;
      }
      const authz = getAuthz(req);
      if (shouldRestrictToOwnTeachingLoad(authz)) {
        res.status(403).json({
          message: "Only leadership or administrators can configure assignment deadlines.",
        });
        return;
      }
      const { syntheticExamId, startDate, endDate, componentWindows } = req.body as {
        syntheticExamId: number;
        startDate?: string | null;
        endDate?: string | null;
        componentWindows?: Record<string, { startDate?: string | null; endDate?: string | null }> | null;
      };
      const result = await upsertAssignmentCycleWindow(req.authUser.id, {
        syntheticExamId: Number(syntheticExamId),
        startDate: startDate ?? null,
        endDate: endDate ?? null,
        componentWindows: componentWindows ?? null,
      });
      res.json(result);
    } catch (error) {
      const status = (error as { status?: number }).status;
      if (status && status >= 400 && status < 500) {
        res.status(status).json({ message: (error as Error).message });
        return;
      }
      next(error);
    }
  }
);

/** Configure End Date Windows for an Individual Subject / Faculty under an Assignment Cycle */
internalMarksRouter.put(
  "/assignment-subject-window",
  requirePermission("internal_marks.edit"),
  async (req: AuthedRequest, res, next) => {
    try {
      if (!req.authUser) {
        res.status(401).json({ message: "Authentication required" });
        return;
      }
      const authz = getAuthz(req);
      if (shouldRestrictToOwnTeachingLoad(authz)) {
        res.status(403).json({
          message: "Only leadership or administrators can configure assignment deadlines.",
        });
        return;
      }
      const { syntheticExamId, branchId, subjectId, facultyStaffLinkId, sectionName, componentWindows } =
        req.body as {
          syntheticExamId: number;
          branchId: number;
          subjectId: number;
          facultyStaffLinkId?: number | null;
          sectionName?: string | null;
          componentWindows: Record<string, { startDate?: string | null; endDate?: string | null }>;
        };
      const result = await upsertAssignmentSubjectWindow(req.authUser.id, {
        syntheticExamId: Number(syntheticExamId),
        branchId: Number(branchId),
        subjectId: Number(subjectId),
        facultyStaffLinkId: facultyStaffLinkId ? Number(facultyStaffLinkId) : null,
        sectionName: sectionName ?? null,
        componentWindows: componentWindows ?? {},
      });
      res.json(result);
    } catch (error) {
      const status = (error as { status?: number }).status;
      if (status && status >= 400 && status < 500) {
        res.status(status).json({ message: (error as Error).message });
        return;
      }
      next(error);
    }
  }
);


/** Configure Automatic Access Days Window for an EMS Exam Notification */
internalMarksRouter.put(
  "/exam-access-window",
  requirePermission("internal_marks_mgmt.edit"),
  async (req: AuthedRequest, res, next) => {
    try {
      if (!req.authUser) {
        res.status(401).json({ message: "Authentication required" });
        return;
      }
      const { examId, startDate, daysCount, isEnabled } = req.body as {
        examId: number;
        startDate?: string | null;
        daysCount?: number | null;
        isEnabled?: boolean;
      };
      const result = await upsertExamNotificationAccessConfig(req.authUser.id, {
        examId: Number(examId),
        startDate: startDate ?? null,
        daysCount: daysCount != null ? Number(daysCount) : null,
        isEnabled,
      });
      res.json(result);
    } catch (error) {
      const status = (error as { status?: number }).status;
      if (status && status >= 400 && status < 500) {
        res.status(status).json({ message: (error as Error).message });
        return;
      }
      next(error);
    }
  }
);
