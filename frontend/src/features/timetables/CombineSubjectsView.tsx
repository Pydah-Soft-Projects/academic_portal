"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Building2,
  Check,
  Layers,
  Plus,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { useAcademicContext } from "@/components/layout/AcademicProvider";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/cn";

type SpecialSubjectOption = {
  key: string;
  subjectId: number | null;
  code: string;
  name: string;
  type: string;
  isSpecial: boolean;
  source: "preset" | "catalog" | "custom";
};

type FacultyOption = {
  hrmsEmployeeId: string;
  name: string;
  division: string;
  department: string;
  designation: string;
  employeeGroup: string;
};

type CombinedSubjectGroup = {
  id: number;
  groupName: string;
  collegeId: number;
  collegeName: string | null;
  courseId: number;
  courseName: string | null;
  branchId: number;
  branchName: string | null;
  sectionName: string | null;
  yearOfStudy: number | null;
  semesterNumber: number | null;
  academicYear: string;
  subjects: SpecialSubjectOption[];
  facultyStaffLinkId: number | null;
  facultyHrmsId: string | null;
  facultyName: string | null;
  createdAt: string;
};

export function CombineSubjectsView() {
  const { masters, filters } = useAcademicContext();

  const [specialClasses, setSpecialClasses] = useState<SpecialSubjectOption[]>([]);
  const [allSubjects, setAllSubjects] = useState<SpecialSubjectOption[]>([]);
  const [customSubjects, setCustomSubjects] = useState<SpecialSubjectOption[]>([]);
  const [loadingSubjects, setLoadingSubjects] = useState(true);

  const [facultyList, setFacultyList] = useState<FacultyOption[]>([]);
  const [loadingFaculty, setLoadingFaculty] = useState(true);

  const [savedGroups, setSavedGroups] = useState<CombinedSubjectGroup[]>([]);
  const [loadingGroups, setLoadingGroups] = useState(true);

  // Step 1: Select Special Classes / Subjects to Combine
  const [showAllSubjects, setShowAllSubjects] = useState(false);
  const [subjectSearch, setSubjectSearch] = useState("");
  const [customSubjectInput, setCustomSubjectInput] = useState("");
  const [selectedSubjectKeys, setSelectedSubjectKeys] = useState<string[]>([]);
  const [groupName, setGroupName] = useState("");

  // Step 2: Assign to Course, Branch & Section
  const [collegeId, setCollegeId] = useState<number | null>(null);
  const [courseId, setCourseId] = useState<number | null>(null);
  const [branchId, setBranchId] = useState<number | null>(null);
  const [sectionName, setSectionName] = useState<string>("All");
  const [yearOfStudy, setYearOfStudy] = useState<string>("");
  const [semesterNumber, setSemesterNumber] = useState<string>("");

  // Step 3: Assign Faculty
  const [facultySearch, setFacultySearch] = useState("");
  const [selectedFacultyId, setSelectedFacultyId] = useState<string>("");

  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [editingGroupId, setEditingGroupId] = useState<number | null>(null);
  const [editingFacultyId, setEditingFacultyId] = useState<string>("");
  const [updatingGroupId, setUpdatingGroupId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const currentAY =
    filters.academicYear ||
    masters?.defaults?.academicYear ||
    masters?.academicYears?.find((y) => y.isActive)?.label ||
    "2026-2027";

  const loadInitialData = useCallback(async () => {
    setLoadingSubjects(true);
    setLoadingFaculty(true);
    setLoadingGroups(true);
    try {
      const [subRes, facRes, grpRes] = await Promise.all([
        apiFetch("/timetables/combine-subjects/special-classes"),
        apiFetch("/timetables/faculty", { cache: "no-store" }),
        apiFetch("/timetables/combine-subjects"),
      ]);

      if (subRes.ok) {
        const subJson = (await subRes.json()) as {
          specialClasses?: SpecialSubjectOption[];
          allSubjects?: SpecialSubjectOption[];
        };
        setSpecialClasses(subJson.specialClasses ?? []);
        setAllSubjects(subJson.allSubjects ?? []);
      }

      if (facRes.ok) {
        const facJson = (await facRes.json()) as { data?: FacultyOption[] };
        setFacultyList(facJson.data ?? []);
      }

      if (grpRes.ok) {
        const grpJson = (await grpRes.json()) as { data?: CombinedSubjectGroup[] };
        setSavedGroups(grpJson.data ?? []);
      }
    } catch {
      // handled gracefully
    } finally {
      setLoadingSubjects(false);
      setLoadingFaculty(false);
      setLoadingGroups(false);
    }
  }, []);

  useEffect(() => {
    void loadInitialData();
  }, [loadInitialData]);

  // Initialize default College -> Course -> Branch from masters
  useEffect(() => {
    if (!masters?.colleges?.length) return;
    setCollegeId((prev) => prev ?? masters.defaults?.collegeId ?? masters.colleges[0].id);
  }, [masters]);

  const coursesForCollege = useMemo(() => {
    if (!masters?.courses || !collegeId) return [];
    return masters.courses.filter(
      (c) => Number(c.collegeId) === Number(collegeId) && !c.isExcludedFromTimetable,
    );
  }, [masters?.courses, collegeId]);

  useEffect(() => {
    if (!coursesForCollege.length) {
      setCourseId(null);
      return;
    }
    setCourseId((prev) =>
      prev && coursesForCollege.some((c) => Number(c.id) === Number(prev))
        ? prev
        : coursesForCollege[0].id,
    );
  }, [coursesForCollege]);

  const branchesForCourse = useMemo(() => {
    if (!masters?.branches || !courseId) return [];
    return masters.branches.filter((b) => Number(b.courseId) === Number(courseId));
  }, [masters?.branches, courseId]);

  useEffect(() => {
    if (!branchesForCourse.length) {
      setBranchId(null);
      return;
    }
    setBranchId((prev) =>
      prev && branchesForCourse.some((b) => Number(b.id) === Number(prev))
        ? prev
        : branchesForCourse[0].id,
    );
  }, [branchesForCourse]);

  const sectionsForBranch = useMemo(() => {
    if (!masters?.sections || !branchId) return [];
    const names = new Set<string>();
    for (const s of masters.sections) {
      if (Number(s.branchId) === Number(branchId) && s.name?.trim()) {
        names.add(s.name.trim());
      }
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [masters?.sections, branchId]);

  useEffect(() => {
    setSectionName("All");
  }, [branchId]);

  const combinedCatalogPool = useMemo(() => {
    const base = showAllSubjects ? allSubjects : specialClasses;
    return [...customSubjects, ...base];
  }, [showAllSubjects, allSubjects, specialClasses, customSubjects]);

  const visibleSubjectOptions = useMemo(() => {
    const q = subjectSearch.trim().toLowerCase();
    if (!q) return combinedCatalogPool;
    return combinedCatalogPool.filter((s) =>
      `${s.name} ${s.code} ${s.type}`.toLowerCase().includes(q),
    );
  }, [combinedCatalogPool, subjectSearch]);

  const allKnownOptionsMap = useMemo(() => {
    const map = new Map<string, SpecialSubjectOption>();
    for (const item of [...customSubjects, ...allSubjects, ...specialClasses]) {
      map.set(item.key, item);
    }
    return map;
  }, [customSubjects, allSubjects, specialClasses]);

  const selectedSubjects = useMemo(
    () =>
      selectedSubjectKeys
        .map((k) => allKnownOptionsMap.get(k))
        .filter((x): x is SpecialSubjectOption => Boolean(x)),
    [selectedSubjectKeys, allKnownOptionsMap],
  );

  const filteredFaculty = useMemo(() => {
    const q = facultySearch.trim().toLowerCase();
    if (!q) return facultyList;
    return facultyList.filter((f) =>
      `${f.name} ${f.hrmsEmployeeId} ${f.department} ${f.designation}`.toLowerCase().includes(q),
    );
  }, [facultyList, facultySearch]);

  const selectedFaculty = useMemo(
    () => facultyList.find((f) => f.hrmsEmployeeId === selectedFacultyId) ?? null,
    [facultyList, selectedFacultyId],
  );

  const toggleSubjectKey = (key: string) => {
    setSelectedSubjectKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };

  const handleAddCustomSpecialClass = () => {
    const trimmed = customSubjectInput.trim();
    if (!trimmed) return;
    const key = `custom_${trimmed.toLowerCase().replace(/[^a-z0-9]+/g, "_")}_${Date.now()}`;
    const newItem: SpecialSubjectOption = {
      key,
      subjectId: null,
      code: trimmed.slice(0, 10).toUpperCase(),
      name: trimmed,
      type: "special",
      isSpecial: true,
      source: "custom",
    };
    setCustomSubjects((prev) => [newItem, ...prev]);
    setSelectedSubjectKeys((prev) => [...prev, key]);
    setCustomSubjectInput("");
  };

  const handleSaveCombination = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (selectedSubjects.length === 0) {
      setFeedback({
        type: "error",
        text: "Step 1: Please select at least one special class / subject to combine.",
      });
      return;
    }
    if (!collegeId || !courseId || !branchId) {
      setFeedback({
        type: "error",
        text: "Step 2: Please select College, Course, and Branch.",
      });
      return;
    }
    if (!selectedFaculty) {
      setFeedback({
        type: "error",
        text: "Step 3: Please assign a faculty member.",
      });
      return;
    }

    const collegeObj = masters?.colleges.find((c) => Number(c.id) === Number(collegeId));
    const courseObj = coursesForCollege.find((c) => Number(c.id) === Number(courseId));
    const branchObj = branchesForCourse.find((b) => Number(b.id) === Number(branchId));

    setSaving(true);
    try {
      const res = await apiFetch("/timetables/combine-subjects", {
        method: "POST",
        body: JSON.stringify({
          groupName:
            groupName.trim() || selectedSubjects.map((s) => s.name).join(" + "),
          collegeId,
          collegeName: collegeObj?.name ?? null,
          courseId,
          courseName: courseObj?.name ?? null,
          branchId,
          branchName: branchObj?.name ?? null,
          sectionName: sectionName || "All",
          yearOfStudy: yearOfStudy ? Number(yearOfStudy) : null,
          semesterNumber: semesterNumber ? Number(semesterNumber) : null,
          academicYear: currentAY,
          subjects: selectedSubjects,
          facultyHrmsId: selectedFaculty.hrmsEmployeeId,
          facultyName: selectedFaculty.name,
        }),
      });

      const body = (await res.json().catch(() => ({}))) as {
        data?: CombinedSubjectGroup;
        message?: string;
      };
      if (!res.ok || !body.data) {
        throw new Error(body.message || "Failed to save combined subjects.");
      }

      setSavedGroups((prev) => [body.data!, ...prev]);
      setSelectedSubjectKeys([]);
      setGroupName("");
      setSelectedFacultyId("");
      setFeedback({
        type: "success",
        text: `Combined subjects "${body.data.groupName}" assigned to ${branchObj?.name ?? "Branch"} (Sec ${sectionName}) and ${selectedFaculty.name}.`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to save combined subjects.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateFaculty = async (groupId: number) => {
    const fac = facultyList.find((f) => f.hrmsEmployeeId === editingFacultyId);
    if (!fac) return;
    setUpdatingGroupId(groupId);
    try {
      const res = await apiFetch(`/timetables/combine-subjects/${groupId}`, {
        method: "PATCH",
        body: JSON.stringify({
          facultyHrmsId: fac.hrmsEmployeeId,
          facultyName: fac.name,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { data?: CombinedSubjectGroup };
      if (!res.ok || !body.data) {
        throw new Error("Failed to update faculty assignment.");
      }
      setSavedGroups((prev) => prev.map((g) => (g.id === groupId ? body.data! : g)));
      setEditingGroupId(null);
      setEditingFacultyId("");
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to update faculty.",
      });
    } finally {
      setUpdatingGroupId(null);
    }
  };

  const handleDeleteGroup = async (id: number) => {
    if (!window.confirm("Remove this combined subject allocation?")) return;
    setDeletingId(id);
    try {
      const res = await apiFetch(`/timetables/combine-subjects/${id}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Failed to delete combined subject group.");
      setSavedGroups((prev) => prev.filter((g) => g.id !== id));
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to delete.",
      });
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6 pb-16">
      {feedback && (
        <div
          className={cn(
            "rounded-xl border px-4 py-3 text-sm font-medium",
            feedback.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-800",
          )}
        >
          {feedback.text}
        </div>
      )}

      <form onSubmit={handleSaveCombination} className="space-y-6">
        {/* STEP 1: Select Special Classes / Subjects to Combine */}
        <Card className="border-border/80 bg-white p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
              <Sparkles className="h-4 w-4 text-indigo-600" />
              <span>Step 1: Select Special Classes / Subjects to Combine</span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAllSubjects((prev) => !prev)}
                className={cn(
                  "rounded-lg border px-3 py-1.5 text-xs font-semibold transition cursor-pointer",
                  showAllSubjects
                    ? "border-indigo-600 bg-indigo-50 text-indigo-700"
                    : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100",
                )}
              >
                {showAllSubjects ? "Showing: All Subjects" : "Showing: Special Classes Only"}
              </button>
            </div>
          </div>

          {/* Search & Custom Special Class Input */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={subjectSearch}
                onChange={(e) => setSubjectSearch(e.target.value)}
                placeholder="Search special classes..."
                className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-xs font-medium text-slate-900 focus:border-indigo-600 focus:outline-none"
              />
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={customSubjectInput}
                onChange={(e) => setCustomSubjectInput(e.target.value)}
                placeholder="Add custom special class (e.g. Coding Club)"
                className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-900 focus:border-indigo-600 focus:outline-none"
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleAddCustomSpecialClass}
                disabled={!customSubjectInput.trim()}
              >
                <Plus className="mr-1 h-3.5 w-3.5" />
                Add
              </Button>
            </div>
          </div>

          {/* Selected Subjects Pills */}
          {selectedSubjects.length > 0 && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-indigo-900">
                  Selected to Combine ({selectedSubjects.length})
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedSubjectKeys([])}
                  className="text-xs font-semibold text-indigo-600 hover:underline cursor-pointer"
                >
                  Clear selection
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {selectedSubjects.map((s) => (
                  <span
                    key={s.key}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-xs font-semibold text-indigo-900"
                  >
                    <span>{s.name}</span>
                    <button
                      type="button"
                      onClick={() => toggleSubjectKey(s.key)}
                      className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-rose-600 cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
              <input
                type="text"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="Combined Group Name (optional, e.g. CRT + Seminar)"
                className="h-9 w-full rounded-lg border border-indigo-200 bg-white px-3 text-xs font-medium text-slate-900 focus:border-indigo-600 focus:outline-none"
              />
            </div>
          )}

          {/* Special Classes Selection Grid */}
          {loadingSubjects ? (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div key={i} className="h-14 animate-pulse rounded-xl bg-slate-100" />
              ))}
            </div>
          ) : visibleSubjectOptions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
              No matching special classes found. Add a custom special class above or toggle &ldquo;All Subjects&rdquo;.
            </div>
          ) : (
            <div className="grid max-h-64 grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
              {visibleSubjectOptions.map((sub) => {
                const selected = selectedSubjectKeys.includes(sub.key);
                return (
                  <button
                    key={sub.key}
                    type="button"
                    onClick={() => toggleSubjectKey(sub.key)}
                    className={cn(
                      "flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition cursor-pointer",
                      selected
                        ? "border-indigo-600 bg-indigo-50/70 shadow-2xs"
                        : "border-slate-200 bg-white hover:border-indigo-300 hover:bg-slate-50",
                    )}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                          {sub.code}
                        </span>
                        <span
                          className={cn(
                            "rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase",
                            sub.isSpecial
                              ? "bg-amber-50 text-amber-700"
                              : "bg-sky-50 text-sky-700",
                          )}
                        >
                          {sub.type}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-xs font-bold text-slate-900">
                        {sub.name}
                      </p>
                    </div>
                    <div
                      className={cn(
                        "flex h-5 w-5 shrink-0 items-center justify-center rounded-md border",
                        selected
                          ? "border-indigo-600 bg-indigo-600 text-white"
                          : "border-slate-300 bg-white",
                      )}
                    >
                      {selected && <Check className="h-3.5 w-3.5" />}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </Card>

        {/* STEP 2: Assign Combined Subjects to Course, Branch & Section */}
        <Card className="border-border/80 bg-white p-5 shadow-xs space-y-4">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
            <Building2 className="h-4 w-4 text-indigo-600" />
            <span>Step 2: Assign to Course, Branch &amp; Section</span>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-6">
            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase text-slate-600">
                College
              </label>
              <select
                value={collegeId ?? ""}
                onChange={(e) => setCollegeId(Number(e.target.value))}
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 focus:border-indigo-600 focus:outline-none"
                required
              >
                {masters?.colleges.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase text-slate-600">
                Course
              </label>
              <select
                value={courseId ?? ""}
                onChange={(e) => setCourseId(Number(e.target.value))}
                disabled={coursesForCollege.length === 0}
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 focus:border-indigo-600 focus:outline-none"
                required
              >
                {coursesForCollege.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase text-slate-600">
                Branch
              </label>
              <select
                value={branchId ?? ""}
                onChange={(e) => setBranchId(Number(e.target.value))}
                disabled={branchesForCourse.length === 0}
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 focus:border-indigo-600 focus:outline-none"
                required
              >
                {branchesForCourse.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase text-slate-600">
                Section
              </label>
              <select
                value={sectionName}
                onChange={(e) => setSectionName(e.target.value)}
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 focus:border-indigo-600 focus:outline-none"
              >
                <option value="All">All Sections</option>
                {sectionsForBranch.map((sec) => (
                  <option key={sec} value={sec}>
                    Section {sec}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase text-slate-600">
                Year (Optional)
              </label>
              <select
                value={yearOfStudy}
                onChange={(e) => setYearOfStudy(e.target.value)}
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 focus:border-indigo-600 focus:outline-none"
              >
                <option value="">All Years</option>
                {(masters?.yearOptions ?? [1, 2, 3, 4]).map((y) => (
                  <option key={y} value={y}>
                    Year {y}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase text-slate-600">
                Semester (Optional)
              </label>
              <select
                value={semesterNumber}
                onChange={(e) => setSemesterNumber(e.target.value)}
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 focus:border-indigo-600 focus:outline-none"
              >
                <option value="">All Semesters</option>
                {(masters?.semesterOptions ?? [1, 2]).map((sem) => (
                  <option key={sem} value={sem}>
                    Semester {sem}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </Card>

        {/* STEP 3: Assign Faculty */}
        <Card className="border-border/80 bg-white p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
              <UserCheck className="h-4 w-4 text-indigo-600" />
              <span>Step 3: Assign Faculty</span>
            </div>

            {selectedFaculty && (
              <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700 border border-emerald-200">
                Selected: {selectedFaculty.name} ({selectedFaculty.hrmsEmployeeId})
              </span>
            )}
          </div>

          <div className="space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={facultySearch}
                onChange={(e) => setFacultySearch(e.target.value)}
                placeholder="Search faculty by name, HRMS ID, or department..."
                className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-8 text-xs font-medium text-slate-900 focus:border-indigo-600 focus:outline-none"
              />
              {facultySearch && (
                <button
                  type="button"
                  onClick={() => setFacultySearch("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                  aria-label="Clear faculty search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {loadingFaculty ? (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-14 animate-pulse rounded-xl bg-slate-100" />
                ))}
              </div>
            ) : filteredFaculty.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                {facultyList.length === 0
                  ? "No faculty members available."
                  : `No faculty matching "${facultySearch}".`}
              </div>
            ) : (
              <div className="grid max-h-56 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
                {filteredFaculty.slice(0, 60).map((f) => {
                  const isSelected = selectedFacultyId === f.hrmsEmployeeId;
                  return (
                    <button
                      key={f.hrmsEmployeeId}
                      type="button"
                      onClick={() => setSelectedFacultyId(f.hrmsEmployeeId)}
                      className={cn(
                        "flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition cursor-pointer",
                        isSelected
                          ? "border-indigo-600 bg-indigo-50/70 shadow-2xs"
                          : "border-slate-200 bg-white hover:border-indigo-300 hover:bg-slate-50",
                      )}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-slate-900">
                          {f.name}
                        </p>
                        <p className="truncate text-[11px] text-slate-500">
                          {f.hrmsEmployeeId} &bull; {f.department || f.designation || "Faculty"}
                        </p>
                      </div>
                      <div
                        className={cn(
                          "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border",
                          isSelected
                            ? "border-indigo-600 bg-indigo-600 text-white"
                            : "border-slate-300 bg-white",
                        )}
                      >
                        {isSelected && <Check className="h-3.5 w-3.5" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex justify-end pt-1">
            <Button
              type="submit"
              variant="primary"
              disabled={
                saving ||
                selectedSubjects.length === 0 ||
                !collegeId ||
                !courseId ||
                !branchId ||
                !selectedFacultyId
              }
            >
              <Layers className="mr-2 h-4 w-4" />
              {saving ? "Saving..." : "Combine Subjects & Assign Faculty"}
            </Button>
          </div>
        </Card>
      </form>

      {/* Saved Combined Subject Allocations */}
      <Card className="border-border/80 bg-white p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <BookOpen className="h-4 w-4 text-indigo-600" />
            Combined Subject Allocations ({savedGroups.length})
          </h2>
        </div>

        {loadingGroups ? (
          <div className="space-y-2">
            {[1, 2].map((i) => (
              <div key={i} className="h-16 animate-pulse rounded-xl bg-slate-100" />
            ))}
          </div>
        ) : savedGroups.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
            No combined subject allocations created yet. Use Steps 1–3 above to combine special classes and assign them to a course, branch, section, and faculty.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {savedGroups.map((grp) => (
              <div
                key={grp.id}
                className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-slate-900">
                      {grp.groupName}
                    </span>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                      {grp.courseName || "Course"} &bull; {grp.branchName || "Branch"} &bull; Sec{" "}
                      {grp.sectionName || "All"}
                    </span>
                    {(grp.yearOfStudy || grp.semesterNumber) && (
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                        {grp.yearOfStudy ? `Y${grp.yearOfStudy}` : ""}{" "}
                        {grp.semesterNumber ? `S${grp.semesterNumber}` : ""}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {grp.subjects.map((sub, idx) => (
                      <span
                        key={`${grp.id}_${sub.key || idx}`}
                        className="rounded-md bg-amber-50 border border-amber-200/70 px-2 py-0.5 text-[11px] font-semibold text-amber-800"
                      >
                        {sub.name}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {editingGroupId === grp.id ? (
                    <div className="flex items-center gap-1.5">
                      <select
                        value={editingFacultyId}
                        onChange={(e) => setEditingFacultyId(e.target.value)}
                        className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-900"
                      >
                        <option value="">Select Faculty</option>
                        {facultyList.map((f) => (
                          <option key={f.hrmsEmployeeId} value={f.hrmsEmployeeId}>
                            {f.name} ({f.hrmsEmployeeId})
                          </option>
                        ))}
                      </select>
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        disabled={!editingFacultyId || updatingGroupId === grp.id}
                        onClick={() => handleUpdateFaculty(grp.id)}
                      >
                        Save
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setEditingGroupId(null)}
                      >
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingGroupId(grp.id);
                          setEditingFacultyId(grp.facultyHrmsId || "");
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                        title="Click to change assigned faculty"
                      >
                        <Users className="h-3.5 w-3.5" />
                        {grp.facultyName || "Unassigned"}
                      </button>
                      <button
                        type="button"
                        disabled={deletingId === grp.id}
                        onClick={() => handleDeleteGroup(grp.id)}
                        className="rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-700 hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
                        title="Delete combined subject allocation"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
