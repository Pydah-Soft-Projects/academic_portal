export type PrintableLessonPlanInput = {
  collegeName?: string | null;
  departmentName?: string | null;
  facultyName: string;
  designation?: string | null;
  subjectName: string;
  subjectCode?: string | null;
  yearOfStudy?: number | null;
  semesterNumber?: number | null;
  sectionName?: string | null;
  batch?: string | null;
  academicYear?: string | null;
  planType: "units" | "experiments";
  weeklyPeriods?: number;
  timetableActualSlots?: number;
  totalSlots: number;
  units: Array<{
    unitNumber: number;
    unitTitle: string;
    topics: Array<{
      topicOrder: number;
      topicName: string;
      slotsCount: number;
    }>;
  }>;
};

const ROMAN_NUMERALS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];

function toRoman(n: number): string {
  return ROMAN_NUMERALS[n - 1] ?? String(n);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function printLessonPlan(input: PrintableLessonPlanInput): void {
  const collegeTitle = (input.collegeName || "PYDAH COLLEGE OF ENGINEERING(A)").toUpperCase();
  const deptTitle = input.departmentName
    ? `DEPARTMENT OF ${input.departmentName.toUpperCase()}`
    : "DEPARTMENT";
  const classParts = [
    input.yearOfStudy ? `Year ${input.yearOfStudy}` : null,
    input.semesterNumber ? `Sem ${input.semesterNumber}` : null,
    input.sectionName ? `Sec ${input.sectionName}` : null,
    input.batch ? `Batch ${input.batch}` : null,
  ]
    .filter(Boolean)
    .join(" • ");

  let serial = 0;
  const rowsHtml: string[] = [];

  for (const unit of input.units) {
    const roman = toRoman(unit.unitNumber);
    const trimmedTitle = (unit.unitTitle || "").trim();
    const isGenericUnitTitle =
      !trimmedTitle ||
      trimmedTitle.toLowerCase() === `unit ${unit.unitNumber}` ||
      trimmedTitle.toLowerCase() === `unit ${roman.toLowerCase()}`;

    const unitLabel =
      input.planType === "experiments"
        ? `Experiment ${unit.unitNumber}${trimmedTitle && trimmedTitle.toLowerCase() !== `experiment ${unit.unitNumber}` ? `: ${trimmedTitle}` : ""}`
        : isGenericUnitTitle
          ? `Unit ${roman}`
          : `Unit ${roman}: ${trimmedTitle}`;

    const topics =
      unit.topics.length > 0
        ? unit.topics
        : [{ topicOrder: 1, topicName: unit.unitTitle || "—", slotsCount: 0 }];

    const unitTotalPeriods = topics.reduce((sum, t) => sum + (Number(t.slotsCount) || 0), 0);

    rowsHtml.push(`
      <tr class="unit-header-row">
        <td colspan="2" class="unit-title-cell">${escapeHtml(unitLabel)}</td>
        <td class="col-periods unit-subtotal-cell">${unitTotalPeriods}</td>
      </tr>
    `);

    for (const topic of topics) {
      serial += 1;
      rowsHtml.push(`
        <tr>
          <td class="col-sno">${serial}</td>
          <td class="col-topic">${escapeHtml(topic.topicName || "—")}</td>
          <td class="col-periods">${topic.slotsCount}</td>
        </tr>
      `);
    }
  }

  const isDense = serial > 32;
  const isVeryDense = serial > 50;
  const bodyFont = isVeryDense ? "8pt" : isDense ? "8.5pt" : "9.5pt";
  const cellPad = isVeryDense ? "1.5px 5px" : isDense ? "2px 6px" : "3px 6px";
  const signMarginTop = isVeryDense ? "14px" : isDense ? "18px" : "24px";

  const subjectDisplay = input.subjectCode
    ? `${input.subjectName} (${input.subjectCode})`
    : input.subjectName;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Lesson Plan - ${escapeHtml(subjectDisplay)}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 8mm 10mm;
    }
    * {
      box-sizing: border-box;
    }
    html, body {
      height: 100%;
    }
    body {
      font-family: "Times New Roman", Times, serif;
      color: #000;
      margin: 0;
      padding: 0;
      font-size: ${bodyFont};
      line-height: 1.26;
      display: flex;
      flex-direction: column;
      min-height: 100vh;
    }
    .content-wrap {
      flex: 1 0 auto;
      display: flex;
      flex-direction: column;
    }
    .plan-table {
      flex: ${serial <= 40 ? "1 0 auto" : "0 0 auto"};
    }
    .header {
      text-align: center;
      margin-bottom: 6px;
    }
    .header .college {
      font-size: 12.5pt;
      font-weight: 700;
      letter-spacing: 0.2px;
    }
    .header .affiliation {
      font-size: 9pt;
      font-weight: 700;
      margin-top: 1px;
    }
    .header .department {
      font-size: 10pt;
      font-weight: 700;
      margin-top: 2px;
    }
    .header .doc-title {
      font-size: 11pt;
      font-weight: 700;
      text-decoration: underline;
      margin-top: 3px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
    }
    .meta-table {
      margin-bottom: 6px;
    }
    .meta-table td {
      border: 1px solid #000;
      padding: 3px 6px;
      font-size: ${bodyFont};
      font-weight: 700;
    }
    .plan-table th,
    .plan-table td {
      border: 1px solid #000;
      padding: ${cellPad};
      vertical-align: top;
      font-size: ${bodyFont};
    }
    .plan-table thead th {
      background: #f3f4f6;
      font-weight: 700;
      text-align: center;
    }
    .plan-table .col-sno {
      width: 8%;
      text-align: center;
      font-weight: 700;
    }
    .plan-table .col-topic {
      width: 78%;
    }
    .plan-table .col-periods {
      width: 14%;
      text-align: center;
    }
    .plan-table .unit-header-row td {
      background: #e5e7eb;
      font-weight: 700;
      border-top: 1.5px solid #000;
      border-bottom: 1px solid #000;
    }
    .plan-table .unit-title-cell {
      padding-left: 8px;
      letter-spacing: 0.2px;
    }
    .plan-table .unit-subtotal-cell {
      text-align: center;
    }
    .plan-table tfoot td {
      font-weight: 700;
      background: #f3f4f6;
    }
    .sign-row {
      margin-top: ${signMarginTop};
      padding-top: 8px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 20px;
      page-break-inside: avoid;
    }
    .sign-item {
      flex: 1;
      text-align: center;
      font-size: ${bodyFont};
    }
    .sign-line {
      border-top: 1px solid #000;
      padding-top: 4px;
      font-weight: 700;
    }
    @media print {
      thead {
        display: table-header-group;
      }
      tr {
        page-break-inside: avoid;
      }
    }
  </style>
</head>
<body>
  <div class="content-wrap">
    <div class="header">
      <div class="college">${escapeHtml(collegeTitle)}</div>
      <div class="affiliation">Approved by AICTE &amp; Govt of AP, Affiliated to JNTUK, PATAVALA - 533461</div>
      <div class="department">${escapeHtml(deptTitle)}</div>
      <div class="doc-title">LESSON PLAN</div>
    </div>

    <table class="meta-table">
      <tr>
        <td style="width: 58%;">Name of the Faculty: ${escapeHtml(input.facultyName)}</td>
        <td style="width: 42%;">Academic Year: ${escapeHtml(input.academicYear || "—")}</td>
      </tr>
      <tr>
        <td>${input.designation ? `Designation: ${escapeHtml(input.designation)}, ` : ""}Subject: ${escapeHtml(subjectDisplay)}</td>
        <td>Class / Section: ${escapeHtml(classParts || "—")}</td>
      </tr>
      <tr>
        <td>Timetable Planned: ${input.timetableActualSlots != null && input.timetableActualSlots > 0 ? `${input.timetableActualSlots} Slots` : "—"}${input.weeklyPeriods ? ` (${input.weeklyPeriods} periods/wk)` : ""}</td>
        <td>Faculty Planned: ${input.totalSlots} Slots</td>
      </tr>
    </table>

    <table class="plan-table">
      <thead>
        <tr>
          <th class="col-sno">S. No.</th>
          <th class="col-topic">Topic Covered</th>
          <th class="col-periods">No. of Periods</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml.join("")}
      </tbody>
      <tfoot>
        <tr>
          <td colspan="2" style="text-align: right;">Total No. of Periods</td>
          <td class="col-periods">${input.totalSlots}</td>
        </tr>
      </tfoot>
    </table>
  </div>

  <div class="sign-row">
    <div class="sign-item">
      <div class="sign-line">Subject Teacher Sign</div>
    </div>
    <div class="sign-item">
      <div class="sign-line">HOD Sign</div>
    </div>
    <div class="sign-item">
      <div class="sign-line">Principal Sign</div>
    </div>
  </div>
</body>
</html>`;

  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    return;
  }

  doc.open();
  doc.write(html);
  doc.close();

  const cleanup = () => {
    setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 500);
  };

  iframe.onload = () => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    cleanup();
  };
}
