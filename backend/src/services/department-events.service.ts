import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { executeAcademic, queryAcademic, queryStudent } from "../db/pools.js";
import {
  enforceAcademicScope,
  type AuthzContext,
} from "../authz/authorization.service.js";
import {
  deleteFileFromS3,
  getMaterialSignedUrl,
  uploadFileToS3,
} from "./s3.service.js";

let deptEventsSchemaReady: Promise<void> | null = null;

export async function ensureDepartmentEventsSchema(): Promise<void> {
  if (!deptEventsSchemaReady) {
    deptEventsSchemaReady = (async () => {
      await executeAcademic(`
        CREATE TABLE IF NOT EXISTS ap_department_events (
          id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
          college_id BIGINT UNSIGNED NOT NULL,
          course_id BIGINT UNSIGNED NULL,
          branch_id BIGINT UNSIGNED NOT NULL,
          target_years JSON NULL,
          title VARCHAR(255) NOT NULL,
          description TEXT NULL,
          event_date DATE NOT NULL,
          end_date DATE NULL,
          file_name VARCHAR(255) NULL,
          file_mime VARCHAR(128) NULL,
          file_size BIGINT UNSIGNED NULL,
          s3_bucket VARCHAR(128) NULL,
          s3_key VARCHAR(512) NULL,
          s3_url VARCHAR(1024) NULL,
          posted_by_user_id BIGINT UNSIGNED NOT NULL,
          posted_by_name VARCHAR(191) NULL,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          INDEX idx_de_college_branch_date (college_id, branch_id, event_date),
          INDEX idx_de_event_date (event_date)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
    })().catch((err) => {
      deptEventsSchemaReady = null;
      throw err;
    });
  }
  return deptEventsSchemaReady;
}

type EventRow = RowDataPacket & {
  id: number;
  college_id: number;
  course_id: number | null;
  branch_id: number;
  target_years: unknown;
  title: string;
  description: string | null;
  event_date: string | Date;
  end_date: string | Date | null;
  file_name: string | null;
  file_mime: string | null;
  file_size: number | null;
  s3_bucket: string | null;
  s3_key: string | null;
  s3_url: string | null;
  posted_by_user_id: number;
  posted_by_name: string | null;
  created_at: string | Date;
  updated_at: string | Date;
};

export type DepartmentEventDto = {
  id: number;
  collegeId: number;
  collegeName: string;
  courseId: number | null;
  courseName: string;
  branchId: number;
  branchName: string;
  branchCode: string | null;
  targetYears: number[];
  title: string;
  description: string | null;
  eventDate: string;
  endDate: string | null;
  fileName: string | null;
  fileMime: string | null;
  fileSize: number | null;
  fileUrl: string | null;
  downloadUrl: string | null;
  postedByUserId: number;
  postedByName: string;
  createdAt: string;
  updatedAt: string;
};

function toIsoDate(val: string | Date | null | undefined): string | null {
  if (!val) return null;
  if (val instanceof Date) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, "0");
    const d = String(val.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  const s = String(val).trim();
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(s);
  return match ? match[1] : s;
}

function toIsoTimestamp(val: string | Date): string {
  if (val instanceof Date) return val.toISOString();
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s)) {
    return s.replace(" ", "T") + "Z";
  }
  return s;
}

function parseTargetYears(raw: unknown): number[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.map(Number).filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  }
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map(Number).filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
      }
    } catch {
      return [];
    }
  }
  return [];
}

async function hydrateEvents(rows: EventRow[]): Promise<DepartmentEventDto[]> {
  if (rows.length === 0) return [];

  const collegeIds = [...new Set(rows.map((r) => Number(r.college_id)).filter((id) => id > 0))];
  const courseIds = [...new Set(rows.map((r) => Number(r.course_id)).filter((id) => id > 0))];
  const branchIds = [...new Set(rows.map((r) => Number(r.branch_id)).filter((id) => id > 0))];
  const userIds = [...new Set(rows.map((r) => Number(r.posted_by_user_id)).filter((id) => id > 0))];

  const [collegeRows, courseRows, branchRows, userRows] = await Promise.all([
    collegeIds.length
      ? queryStudent<(RowDataPacket & { id: number; name: string })[]>(
          `SELECT id, name FROM colleges WHERE id IN (${collegeIds.map(() => "?").join(",")})`,
          collegeIds,
        ).catch(() => [])
      : Promise.resolve([]),
    courseIds.length
      ? queryStudent<(RowDataPacket & { id: number; name: string })[]>(
          `SELECT id, name FROM courses WHERE id IN (${courseIds.map(() => "?").join(",")})`,
          courseIds,
        ).catch(() => [])
      : Promise.resolve([]),
    branchIds.length
      ? queryStudent<(RowDataPacket & { id: number; name: string; code: string | null })[]>(
          `SELECT id, name, code FROM course_branches WHERE id IN (${branchIds.map(() => "?").join(",")})`,
          branchIds,
        ).catch(() => [])
      : Promise.resolve([]),
    userIds.length
      ? queryAcademic<(RowDataPacket & { id: number; name: string | null })[]>(
          `SELECT id, name FROM ap_users WHERE id IN (${userIds.map(() => "?").join(",")})`,
          userIds,
        ).catch(() => [])
      : Promise.resolve([]),
  ]);

  const collegeMap = new Map(collegeRows.map((c) => [Number(c.id), c.name]));
  const courseMap = new Map(courseRows.map((c) => [Number(c.id), c.name]));
  const branchMap = new Map(branchRows.map((b) => [Number(b.id), { name: b.name, code: b.code }]));
  const userMap = new Map(userRows.map((u) => [Number(u.id), u.name]));

  return Promise.all(
    rows.map(async (row) => {
      let fileUrl: string | null = row.s3_url || null;
      let downloadUrl: string | null = row.s3_url || null;
      if (row.s3_key && row.s3_bucket) {
        try {
          fileUrl = await getMaterialSignedUrl({
            key: row.s3_key,
            bucket: row.s3_bucket,
            fileName: row.file_name || undefined,
            download: false,
            expiresInSeconds: 3600,
          });
          downloadUrl = await getMaterialSignedUrl({
            key: row.s3_key,
            bucket: row.s3_bucket,
            fileName: row.file_name || undefined,
            download: true,
            expiresInSeconds: 3600,
          });
        } catch {
          // fallback to stored s3_url
        }
      }

      const bMeta = branchMap.get(Number(row.branch_id));
      return {
        id: Number(row.id),
        collegeId: Number(row.college_id),
        collegeName: collegeMap.get(Number(row.college_id)) || `College #${row.college_id}`,
        courseId: row.course_id != null ? Number(row.course_id) : null,
        courseName: row.course_id ? courseMap.get(Number(row.course_id)) || "" : "",
        branchId: Number(row.branch_id),
        branchName: bMeta?.name || `Branch #${row.branch_id}`,
        branchCode: bMeta?.code ?? null,
        targetYears: parseTargetYears(row.target_years),
        title: row.title,
        description: row.description,
        eventDate: toIsoDate(row.event_date) || "",
        endDate: toIsoDate(row.end_date),
        fileName: row.file_name,
        fileMime: row.file_mime,
        fileSize: row.file_size != null ? Number(row.file_size) : null,
        fileUrl,
        downloadUrl,
        postedByUserId: Number(row.posted_by_user_id),
        postedByName:
          row.posted_by_name ||
          userMap.get(Number(row.posted_by_user_id)) ||
          `User #${row.posted_by_user_id}`,
        createdAt: toIsoTimestamp(row.created_at),
        updatedAt: toIsoTimestamp(row.updated_at),
      };
    }),
  );
}

export async function listDepartmentEvents(
  authz: AuthzContext,
  filters: {
    collegeId?: number;
    courseId?: number;
    branchId?: number;
    year?: number;
    month?: string; // YYYY-MM
    search?: string;
  } = {},
): Promise<DepartmentEventDto[]> {
  await ensureDepartmentEventsSchema();
  const scoped = enforceAcademicScope(authz, {
    collegeId: filters.collegeId,
    branchId: filters.branchId,
  });

  const where: string[] = ["1=1"];
  const params: unknown[] = [];

  if (scoped.collegeId != null) {
    where.push("college_id = ?");
    params.push(scoped.collegeId);
  } else if (scoped.collegeIds?.length) {
    where.push(`college_id IN (${scoped.collegeIds.map(() => "?").join(",")})`);
    params.push(...scoped.collegeIds);
  }

  if (filters.courseId) {
    where.push("course_id = ?");
    params.push(filters.courseId);
  }

  if (scoped.branchId != null) {
    where.push("branch_id = ?");
    params.push(scoped.branchId);
  } else if (scoped.branchIds?.length) {
    where.push(`branch_id IN (${scoped.branchIds.map(() => "?").join(",")})`);
    params.push(...scoped.branchIds);
  }

  if (filters.month && /^\d{4}-\d{2}$/.test(filters.month)) {
    const start = `${filters.month}-01`;
    const [y, m] = filters.month.split("-").map(Number);
    const lastDay = new Date(y, m, 0).getDate();
    const end = `${filters.month}-${String(lastDay).padStart(2, "0")}`;
    where.push("(event_date <= ? AND COALESCE(end_date, event_date) >= ?)");
    params.push(end, start);
  }

  if (filters.search && filters.search.trim()) {
    const q = `%${filters.search.trim()}%`;
    where.push("(title LIKE ? OR description LIKE ? OR posted_by_name LIKE ?)");
    params.push(q, q, q);
  }

  const rows = await queryAcademic<EventRow[]>(
    `SELECT * FROM ap_department_events WHERE ${where.join(" AND ")} ORDER BY event_date DESC, id DESC`,
    params,
  );

  let hydrated = await hydrateEvents(rows);
  if (filters.year && filters.year > 0) {
    hydrated = hydrated.filter(
      (ev) => ev.targetYears.length === 0 || ev.targetYears.includes(Number(filters.year)),
    );
  }
  return hydrated;
}

export async function createDepartmentEvent(
  authz: AuthzContext,
  input: {
    collegeId: number;
    courseId?: number | null;
    branchId: number;
    targetYears?: number[];
    title: string;
    description?: string | null;
    eventDate: string;
    endDate?: string | null;
    postedByName?: string | null;
    file?: {
      originalname: string;
      mimetype: string;
      size: number;
      buffer: Buffer;
    } | null;
  },
): Promise<DepartmentEventDto> {
  await ensureDepartmentEventsSchema();
  enforceAcademicScope(authz, {
    collegeId: input.collegeId,
    branchId: input.branchId,
  });

  if (!input.title?.trim()) {
    throw Object.assign(new Error("Event title is required"), { status: 400 });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.eventDate)) {
    throw Object.assign(new Error("Valid eventDate (YYYY-MM-DD) is required"), { status: 400 });
  }

  let s3Bucket: string | null = null;
  let s3Key: string | null = null;
  let s3Url: string | null = null;
  let fileName: string | null = null;
  let fileMime: string | null = null;
  let fileSize: number | null = null;

  if (input.file) {
    const safeName = input.file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_");
    const key = `department-events/${input.branchId}/${Date.now()}-${safeName}`;
    const uploaded = await uploadFileToS3({
      key,
      body: input.file.buffer,
      contentType: input.file.mimetype || "application/octet-stream",
    });
    s3Bucket = uploaded.bucket;
    s3Key = uploaded.key;
    s3Url = uploaded.url;
    fileName = input.file.originalname;
    fileMime = input.file.mimetype || "application/octet-stream";
    fileSize = input.file.size;
  }

  const targetYears = [...new Set((input.targetYears ?? []).map(Number).filter((n) => n > 0))].sort(
    (a, b) => a - b,
  );

  const res = await executeAcademic(
    `
    INSERT INTO ap_department_events
      (college_id, course_id, branch_id, target_years, title, description, event_date, end_date,
       file_name, file_mime, file_size, s3_bucket, s3_key, s3_url, posted_by_user_id, posted_by_name)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    [
      input.collegeId,
      input.courseId ?? null,
      input.branchId,
      JSON.stringify(targetYears),
      input.title.trim(),
      input.description?.trim() || null,
      input.eventDate,
      input.endDate && /^\d{4}-\d{2}-\d{2}$/.test(input.endDate) ? input.endDate : null,
      fileName,
      fileMime,
      fileSize,
      s3Bucket,
      s3Key,
      s3Url,
      authz.userId,
      input.postedByName ?? null,
    ],
  );

  const insertedId = Number((res as ResultSetHeader).insertId);
  const rows = await queryAcademic<EventRow[]>(
    `SELECT * FROM ap_department_events WHERE id = ? LIMIT 1`,
    [insertedId],
  );
  const hydrated = await hydrateEvents(rows);
  if (!hydrated[0]) throw new Error("Failed to reload created event");
  return hydrated[0];
}

export async function createDepartmentEventsBulk(
  authz: AuthzContext,
  input: {
    targets: Array<{ collegeId: number; courseId?: number | null; branchId: number }>;
    targetYears?: number[];
    title: string;
    description?: string | null;
    eventDate: string;
    endDate?: string | null;
    postedByName?: string | null;
    file?: {
      originalname: string;
      mimetype: string;
      size: number;
      buffer: Buffer;
    } | null;
  },
): Promise<DepartmentEventDto[]> {
  await ensureDepartmentEventsSchema();
  if (!input.targets || input.targets.length === 0) {
    throw Object.assign(new Error("At least one branch target is required"), { status: 400 });
  }
  if (!input.title?.trim()) {
    throw Object.assign(new Error("Event title is required"), { status: 400 });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.eventDate)) {
    throw Object.assign(new Error("Valid eventDate (YYYY-MM-DD) is required"), { status: 400 });
  }

  // Deduplicate and verify scope for every target branch before uploading
  const seen = new Set<number>();
  const uniqueTargets: Array<{ collegeId: number; courseId: number | null; branchId: number }> = [];
  for (const t of input.targets) {
    const cid = Number(t.collegeId);
    const bid = Number(t.branchId);
    if (!cid || !bid || seen.has(bid)) continue;
    seen.add(bid);
    enforceAcademicScope(authz, { collegeId: cid, branchId: bid });
    uniqueTargets.push({
      collegeId: cid,
      courseId: t.courseId != null ? Number(t.courseId) : null,
      branchId: bid,
    });
  }
  if (uniqueTargets.length === 0) {
    throw Object.assign(new Error("At least one valid branch target is required"), { status: 400 });
  }

  let s3Bucket: string | null = null;
  let s3Key: string | null = null;
  let s3Url: string | null = null;
  let fileName: string | null = null;
  let fileMime: string | null = null;
  let fileSize: number | null = null;

  if (input.file) {
    const safeName = input.file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_");
    const key = `department-events/${uniqueTargets[0].branchId}/${Date.now()}-${safeName}`;
    const uploaded = await uploadFileToS3({
      key,
      body: input.file.buffer,
      contentType: input.file.mimetype || "application/octet-stream",
    });
    s3Bucket = uploaded.bucket;
    s3Key = uploaded.key;
    s3Url = uploaded.url;
    fileName = input.file.originalname;
    fileMime = input.file.mimetype || "application/octet-stream";
    fileSize = input.file.size;
  }

  const targetYears = [...new Set((input.targetYears ?? []).map(Number).filter((n) => n > 0))].sort(
    (a, b) => a - b,
  );
  const endDateVal =
    input.endDate && /^\d{4}-\d{2}-\d{2}$/.test(input.endDate) ? input.endDate : null;

  const insertedIds: number[] = [];
  for (const t of uniqueTargets) {
    const res = await executeAcademic(
      `
      INSERT INTO ap_department_events
        (college_id, course_id, branch_id, target_years, title, description, event_date, end_date,
         file_name, file_mime, file_size, s3_bucket, s3_key, s3_url, posted_by_user_id, posted_by_name)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        t.collegeId,
        t.courseId,
        t.branchId,
        JSON.stringify(targetYears),
        input.title.trim(),
        input.description?.trim() || null,
        input.eventDate,
        endDateVal,
        fileName,
        fileMime,
        fileSize,
        s3Bucket,
        s3Key,
        s3Url,
        authz.userId,
        input.postedByName ?? null,
      ],
    );
    insertedIds.push(Number((res as ResultSetHeader).insertId));
  }

  const rows = await queryAcademic<EventRow[]>(
    `SELECT * FROM ap_department_events WHERE id IN (${insertedIds.map(() => "?").join(",")}) ORDER BY id DESC`,
    insertedIds,
  );
  return hydrateEvents(rows);
}

export async function updateDepartmentEvent(
  authz: AuthzContext,
  id: number,
  input: {
    collegeId?: number;
    courseId?: number | null;
    branchId?: number;
    targetYears?: number[];
    title?: string;
    description?: string | null;
    eventDate?: string;
    endDate?: string | null;
    removeFile?: boolean;
    file?: {
      originalname: string;
      mimetype: string;
      size: number;
      buffer: Buffer;
    } | null;
  },
): Promise<DepartmentEventDto> {
  await ensureDepartmentEventsSchema();
  const existingRows = await queryAcademic<EventRow[]>(
    `SELECT * FROM ap_department_events WHERE id = ? LIMIT 1`,
    [id],
  );
  const existing = existingRows[0];
  if (!existing) {
    throw Object.assign(new Error("Department event not found"), { status: 404 });
  }

  enforceAcademicScope(authz, {
    collegeId: Number(existing.college_id),
    branchId: Number(existing.branch_id),
  });

  const nextCollegeId = input.collegeId ?? Number(existing.college_id);
  const nextBranchId = input.branchId ?? Number(existing.branch_id);
  enforceAcademicScope(authz, {
    collegeId: nextCollegeId,
    branchId: nextBranchId,
  });

  let s3Bucket = existing.s3_bucket;
  let s3Key = existing.s3_key;
  let s3Url = existing.s3_url;
  let fileName = existing.file_name;
  let fileMime = existing.file_mime;
  let fileSize = existing.file_size;

  if (input.removeFile && s3Key && s3Bucket) {
    await deleteFileFromS3({ key: s3Key, bucket: s3Bucket }).catch(() => {});
    s3Bucket = null;
    s3Key = null;
    s3Url = null;
    fileName = null;
    fileMime = null;
    fileSize = null;
  }

  if (input.file) {
    if (s3Key && s3Bucket) {
      await deleteFileFromS3({ key: s3Key, bucket: s3Bucket }).catch(() => {});
    }
    const safeName = input.file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_");
    const key = `department-events/${nextBranchId}/${Date.now()}-${safeName}`;
    const uploaded = await uploadFileToS3({
      key,
      body: input.file.buffer,
      contentType: input.file.mimetype || "application/octet-stream",
    });
    s3Bucket = uploaded.bucket;
    s3Key = uploaded.key;
    s3Url = uploaded.url;
    fileName = input.file.originalname;
    fileMime = input.file.mimetype || "application/octet-stream";
    fileSize = input.file.size;
  }

  const nextYears =
    input.targetYears !== undefined
      ? [...new Set(input.targetYears.map(Number).filter((n) => n > 0))].sort((a, b) => a - b)
      : parseTargetYears(existing.target_years);

  await executeAcademic(
    `
    UPDATE ap_department_events
    SET college_id = ?,
        course_id = ?,
        branch_id = ?,
        target_years = ?,
        title = ?,
        description = ?,
        event_date = ?,
        end_date = ?,
        file_name = ?,
        file_mime = ?,
        file_size = ?,
        s3_bucket = ?,
        s3_key = ?,
        s3_url = ?,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
    `,
    [
      nextCollegeId,
      input.courseId !== undefined ? input.courseId : existing.course_id,
      nextBranchId,
      JSON.stringify(nextYears),
      input.title?.trim() || existing.title,
      input.description !== undefined ? input.description?.trim() || null : existing.description,
      input.eventDate && /^\d{4}-\d{2}-\d{2}$/.test(input.eventDate)
        ? input.eventDate
        : toIsoDate(existing.event_date),
      input.endDate !== undefined
        ? input.endDate && /^\d{4}-\d{2}-\d{2}$/.test(input.endDate)
          ? input.endDate
          : null
        : toIsoDate(existing.end_date),
      fileName,
      fileMime,
      fileSize,
      s3Bucket,
      s3Key,
      s3Url,
      id,
    ],
  );

  const updatedRows = await queryAcademic<EventRow[]>(
    `SELECT * FROM ap_department_events WHERE id = ? LIMIT 1`,
    [id],
  );
  const hydrated = await hydrateEvents(updatedRows);
  if (!hydrated[0]) throw new Error("Failed to reload updated event");
  return hydrated[0];
}

export async function deleteDepartmentEvent(authz: AuthzContext, id: number): Promise<void> {
  await ensureDepartmentEventsSchema();
  const existingRows = await queryAcademic<EventRow[]>(
    `SELECT * FROM ap_department_events WHERE id = ? LIMIT 1`,
    [id],
  );
  const existing = existingRows[0];
  if (!existing) {
    throw Object.assign(new Error("Department event not found"), { status: 404 });
  }
  enforceAcademicScope(authz, {
    collegeId: Number(existing.college_id),
    branchId: Number(existing.branch_id),
  });
  if (existing.s3_key && existing.s3_bucket) {
    await deleteFileFromS3({ key: existing.s3_key, bucket: existing.s3_bucket }).catch(() => {});
  }
  await executeAcademic(`DELETE FROM ap_department_events WHERE id = ?`, [id]);
}
