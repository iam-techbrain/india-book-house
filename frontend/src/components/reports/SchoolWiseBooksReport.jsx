import React, { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  BookOpen,
  School,
  RefreshCw,
  ChevronDown,
  ChevronRight,
  Download,
  Package,
  ShoppingCart,
  Clock,
  Boxes,
  Plus,
  History,
  AlertTriangle,
  CheckCircle2,
  Printer,
  Search,
  Users,
  MinusCircle
} from 'lucide-react';
import { reportsAPI, schoolsAPI, mastersAPI } from '../../services/api';

// Escape HTML entities for safe print output
function escHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// School-Wise Books Report & Student Bundle Book Status Report (Taken = Normal, Not Taken = Line Cut, Due = Due Sign)
export default function SchoolWiseBooksReport({
  initialSchoolFilter = 'ALL',
  onAddBookForSchool,
  onViewBundleLogs,
  onViewBundles,
  embedded = false
}) {
  const [reportTab, setReportTab] = useState('student-bundles');
  const [schoolFilter, setSchoolFilter] = useState(initialSchoolFilter);
  const [classFilter, setClassFilter] = useState('');
  const [sectionFilter, setSectionFilter] = useState('');
  const [bundleFilter, setBundleFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedSchools, setExpandedSchools] = useState({});

  useEffect(() => {
    setSchoolFilter(initialSchoolFilter || 'ALL');
  }, [initialSchoolFilter]);

  const { data: schoolsList = [] } = useQuery({
    queryKey: ['schools'],
    queryFn: async () => {
      const res = await schoolsAPI.getAll();
      return res.data || [];
    }
  });

  const { data: mastersData } = useQuery({
    queryKey: ['masters-all'],
    queryFn: async () => {
      const res = await mastersAPI.getAll();
      return res.data || {};
    }
  });
  const classesList = mastersData?.classes || [];

  // Query 1: Student-Wise Bundle Book Status Report
  const {
    data: bundleReportData,
    isLoading: bundleReportLoading,
    refetch: refetchBundleReport
  } = useQuery({
    queryKey: [
      'student-bundle-books-report',
      schoolFilter,
      classFilter,
      sectionFilter,
      bundleFilter,
      statusFilter,
      searchQuery
    ],
    queryFn: async () => {
      const params = {};
      if (schoolFilter && schoolFilter !== 'ALL' && schoolFilter !== 'GLOBAL') params.school_id = schoolFilter;
      if (classFilter) params.class_id = classFilter;
      if (sectionFilter) params.section_id = sectionFilter;
      if (bundleFilter && bundleFilter !== 'ALL') params.bundle_id = bundleFilter;
      if (statusFilter && statusFilter !== 'ALL') params.status_filter = statusFilter;
      if (searchQuery.trim()) params.search = searchQuery.trim();
      const res = await reportsAPI.getStudentBundleBooks(params);
      return res.data || { summary: {}, bundles: [], students: [] };
    },
    enabled: reportTab === 'student-bundles'
  });

  // Query 2: School-Wise Aggregate Books Report
  const {
    data: reportData,
    isLoading: loading,
    refetch: refetchReport
  } = useQuery({
    queryKey: ['school-books-report', schoolFilter, classFilter],
    queryFn: async () => {
      const params = {};
      if (schoolFilter && schoolFilter !== 'ALL') params.school_id = schoolFilter;
      if (classFilter) params.class_id = classFilter;
      const res = await reportsAPI.getSchoolBooks(params);
      return res.data || { summary: {}, schools: [] };
    },
    enabled: reportTab === 'school-stock'
  });

  const bundleSummary = bundleReportData?.summary || {
    total_students: 0,
    bundle_assigned_students: 0,
    total_books_taken: 0,
    total_books_not_taken: 0,
    total_books_due: 0,
    students_with_due_count: 0,
    students_with_not_taken_count: 0
  };
  const bundleOptions = bundleReportData?.bundles || [];
  const studentRows = bundleReportData?.students || [];

  const summary = reportData?.summary || {
    total_schools: 0,
    total_titles: 0,
    total_books: 0,
    remaining_books: 0,
    sold_books: 0,
    due_books: 0,
    pending_issue_books: 0,
    declined_books: 0,
    payment_due_books: 0,
    total_sale_amount: 0,
    total_due_amount: 0
  };
  const schoolRows = reportData?.schools || [];

  const toggleExpand = (key) => {
    setExpandedSchools((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Export CSV for active tab
  const handleExportCsv = () => {
    if (reportTab === 'student-bundles') {
      const headers = [
        'Student ID',
        'Student Name',
        'Father Name',
        'School',
        'Class',
        'Section',
        'Bundle Code',
        'Bundle Name',
        'Books Taken (Normal)',
        'Books Not Taken (Cut)',
        'Books Due (Sign)',
        'Taken Count',
        'Not Taken Count',
        'Due Count'
      ];
      const rows = studentRows.map((st) => {
        const takenNames = (st.books || []).filter((b) => b.item_status === 'ISSUED').map((b) => b.item_name).join(' | ');
        const cutNames = (st.books || []).filter((b) => b.item_status === 'DECLINED').map((b) => b.item_name).join(' | ');
        const dueNames = (st.books || []).filter((b) => b.item_status === 'PENDING').map((b) => b.item_name).join(' | ');
        return [
          `"${(st.student_id || '').replace(/"/g, '""')}"`,
          `"${(st.student_name || '').replace(/"/g, '""')}"`,
          `"${(st.father_name || '').replace(/"/g, '""')}"`,
          `"${(st.school_name || '').replace(/"/g, '""')}"`,
          `"${st.class_grade || ''}"`,
          `"${st.section || ''}"`,
          `"${st.bundle_code || ''}"`,
          `"${(st.bundle_name || '').replace(/"/g, '""')}"`,
          `"${takenNames.replace(/"/g, '""')}"`,
          `"${cutNames.replace(/"/g, '""')}"`,
          `"${dueNames.replace(/"/g, '""')}"`,
          st.taken_count || 0,
          st.not_taken_count || 0,
          st.due_count || 0
        ];
      });
      const csvContent = [headers.join(','), ...rows.map((row) => row.join(','))].join('\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `Student_Bundle_Books_Report_${new Date().toISOString().split('T')[0]}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      return;
    }

    const headers = [
      'School Code',
      'School Name',
      'Board',
      'Students',
      'Titles',
      'Total Books',
      'Remaining Stock',
      'Sold Books',
      'Not Taken (Cut)',
      'Due Books (Pending)',
      'Unpaid / Credit Books',
      'Sale Amount (INR)',
      'Fee Due Amount (INR)'
    ];
    const rows = schoolRows.map((r) => [
      `"${(r.school_code || '').replace(/"/g, '""')}"`,
      `"${(r.school_name || '').replace(/"/g, '""')}"`,
      `"${r.board_type || ''}"`,
      r.total_students || 0,
      r.total_titles || 0,
      r.total_books || 0,
      r.remaining_books || 0,
      r.sold_books || 0,
      r.declined_books || 0,
      r.due_books || 0,
      r.payment_due_books || 0,
      (r.sale_amount || 0).toFixed(2),
      (r.due_amount || 0).toFixed(2)
    ]);

    const csvContent = [headers.join(','), ...rows.map((row) => row.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `School_Wise_Books_Report_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Print Student Bundle Book Report preserving strikethrough and Due sign
  const handlePrintStudentBundleReport = () => {
    const rowsHtml = studentRows.length === 0
      ? '<tr><td colspan="6" style="text-align:center;padding:16px;">No student bundle records found.</td></tr>'
      : studentRows.map((st, idx) => {
          const booksHtml = (st.books || []).length === 0
            ? '<span style="color:#64748b;font-style:italic;">No books assigned</span>'
            : (st.books || []).map((bk) => {
                if (bk.item_status === 'DECLINED') {
                  return `<span class="bk-cut">${escHtml(bk.item_name)}</span>`;
                }
                if (bk.item_status === 'PENDING') {
                  return `<span class="${bk.due_paid ? 'bk-due-paid' : 'bk-due'}">&#9888; ${escHtml(bk.item_name)} <strong>[${bk.due_paid ? 'DUE • ₹PAID' : 'DUE'}]</strong></span>`;
                }
                return `<span class="bk-taken">${escHtml(bk.item_name)}</span>`;
              }).join(' ');

          const dueSignCell = st.due_count > 0
            ? `<span class="due-sign">&#9888; ${st.due_count} DUE</span>`
            : (st.total_books_count > 0 ? '<span class="ok-sign">&#10003; OK</span>' : '-');

          return `
            <tr>
              <td style="text-align:center;">${idx + 1}</td>
              <td>
                <div style="font-weight:bold;">${escHtml(st.student_name)}</div>
                <div style="font-size:10px;color:#475569;">${escHtml(st.student_id)}${st.father_name ? ` &bull; ${escHtml(st.father_name)}` : ''}</div>
              </td>
              <td>
                <div>${escHtml(st.school_name)}</div>
                <div style="font-size:10px;color:#475569;">${escHtml(st.class_grade)} (${escHtml(st.section || 'A')})</div>
                ${st.bundle_name ? `<div style="font-size:10px;font-weight:bold;color:#6d28d9;">${escHtml(st.bundle_name)}</div>` : ''}
              </td>
              <td>${booksHtml}</td>
              <td style="text-align:center;font-size:10px;">
                <div>Taken: <strong>${st.taken_count}</strong></div>
                <div style="text-decoration:line-through;color:#64748b;">Cut: ${st.not_taken_count}</div>
                <div>Due: <strong>${st.due_count}</strong></div>
              </td>
              <td style="text-align:center;">${dueSignCell}</td>
            </tr>
          `;
        }).join('');

    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>Student Bundle Books Report</title>
          <style>
            @page { size: A4 landscape; margin: 10mm; }
            body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; font-size: 11px; margin: 0; padding: 6px; }
            h2 { margin: 0 0 4px; font-size: 16px; }
            .legend { margin-bottom: 10px; padding: 6px 10px; border: 1px solid #cbd5e1; background: #f8fafc; font-size: 11px; }
            .legend span { margin-right: 16px; }
            table { width: 100%; border-collapse: collapse; }
            th, td { border: 1px solid #334155; padding: 5px 6px; vertical-align: top; text-align: left; }
            th { background: #f1f5f9; font-weight: bold; font-size: 10.5px; }
            .bk-taken { display: inline-block; padding: 2px 5px; margin: 1px; border: 1px solid #cbd5e1; border-radius: 3px; background: #fff; }
            .bk-cut { display: inline-block; padding: 2px 5px; margin: 1px; border: 1px solid #cbd5e1; border-radius: 3px; background: #f1f5f9; color: #64748b; text-decoration: line-through; }
            .bk-due { display: inline-block; padding: 2px 5px; margin: 1px; border: 1px solid #d97706; border-radius: 3px; background: #fef3c7; color: #92400e; font-weight: bold; }
            .bk-due-paid { display: inline-block; padding: 2px 5px; margin: 1px; border: 1px solid #059669; border-radius: 3px; background: #d1fae5; color: #065f46; font-weight: bold; }
            .due-sign { display: inline-block; padding: 2px 6px; border: 1px solid #dc2626; border-radius: 4px; background: #fee2e2; color: #b91c1c; font-weight: bold; }
            .ok-sign { color: #15803d; font-weight: bold; }
          </style>
        </head>
        <body>
          <h2>Student Bundle Book Status Report</h2>
          <div class="legend">
            <span><strong>Normal:</strong> Book Taken</span>
            <span style="text-decoration:line-through;color:#475569;"><strong>Line Cut:</strong> Book Not Taken</span>
            <span style="color:#92400e;font-weight:bold;">&#9888; [DUE]: Book Due / Unavailable</span>
            <span style="float:right;">Printed: ${new Date().toLocaleDateString()}</span>
          </div>
          <table>
            <thead>
              <tr>
                <th style="width:28px;text-align:center;">#</th>
                <th style="width:155px;">Student</th>
                <th style="width:165px;">School / Class / Bundle</th>
                <th>Bundle Books Status</th>
                <th style="width:78px;text-align:center;">Counts</th>
                <th style="width:76px;text-align:center;">Due Sign</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </body>
      </html>
    `;

    const printWin = window.open('', '_blank', 'width=1100,height=780');
    if (!printWin) {
      window.print();
      return;
    }
    printWin.document.open();
    printWin.document.write(html);
    printWin.document.close();
    printWin.focus();
    setTimeout(() => {
      printWin.print();
    }, 220);
  };

  const isCurrentLoading = reportTab === 'student-bundles' ? bundleReportLoading : loading;
  const hasExportData = reportTab === 'student-bundles' ? studentRows.length > 0 : schoolRows.length > 0;

  return (
    <div className={embedded ? 'space-y-5' : 'p-6 space-y-6 max-w-7xl mx-auto'}>
      {/* Header (shown on standalone page) */}
      {!embedded && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
              <BarChart3 className="w-6 h-6 text-indigo-600" />
              <span>Bundle &amp; School Books Report</span>
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Track student bundle books (Taken, Not Taken with strikethrough, Due with sign) and school-wise inventory.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => (reportTab === 'student-bundles' ? refetchBundleReport() : refetchReport())}
              className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 transition"
              title="Refresh Report"
            >
              <RefreshCw className={`w-4 h-4 ${isCurrentLoading ? 'animate-spin' : ''}`} />
            </button>
            {reportTab === 'student-bundles' && (
              <button
                type="button"
                onClick={handlePrintStudentBundleReport}
                disabled={studentRows.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold shadow-sm transition disabled:opacity-50"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Report</span>
              </button>
            )}
            <button
              onClick={handleExportCsv}
              disabled={!hasExportData}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold shadow-sm transition disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5 text-slate-500" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>
      )}

      {/* Report Mode Switcher Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => setReportTab('student-bundles')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition ${
            reportTab === 'student-bundles'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Package className="w-4 h-4" />
          <span>Student Bundle Book Report</span>
        </button>
        <button
          type="button"
          onClick={() => setReportTab('school-stock')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition ${
            reportTab === 'school-stock'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <BookOpen className="w-4 h-4" />
          <span>School-Wise Stock &amp; Sale Summary</span>
        </button>
      </div>

      {reportTab === 'student-bundles' ? (
        <>
          {/* Summary KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Students in Report</span>
                <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                  <Users className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-extrabold text-slate-900 mt-2">{bundleSummary.total_students || 0}</div>
              <div className="text-[11px] text-slate-500 mt-1">
                {bundleSummary.bundle_assigned_students || 0} with bundle assigned
              </div>
            </div>

            <div className="p-4 rounded-xl bg-white border border-emerald-200/80 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">Books Taken (Normal)</span>
                <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <CheckCircle2 className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-extrabold text-emerald-700 mt-2">{bundleSummary.total_books_taken || 0}</div>
              <div className="text-[11px] text-slate-500 mt-1">Issued &amp; received by students</div>
            </div>

            <div className="p-4 rounded-xl bg-white border border-slate-300 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">Not Taken (Line Cut)</span>
                <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center">
                  <MinusCircle className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-extrabold text-slate-700 line-through mt-2">{bundleSummary.total_books_not_taken || 0}</div>
              <div className="text-[11px] text-slate-500 mt-1">
                {bundleSummary.students_with_not_taken_count || 0} student(s) skipped books
              </div>
            </div>

            <div className="p-4 rounded-xl bg-white border border-amber-300 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800">Books Due (Sign)</span>
                <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
                  <AlertTriangle className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-extrabold text-amber-700 mt-2">{bundleSummary.total_books_due || 0}</div>
              <div className="text-[11px] text-amber-800 font-semibold mt-1">
                &#9888; {bundleSummary.students_with_due_count || 0} student(s) have due books
              </div>
            </div>
          </div>

          {/* Filters & Actions Bar */}
          <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5 flex-1">
                <div className="relative w-full sm:w-56">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search student, ID, bundle..."
                    className="w-full pl-8 pr-3 py-2 border border-slate-200 rounded-lg text-xs outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <select
                  value={schoolFilter}
                  onChange={(e) => {
                    setSchoolFilter(e.target.value);
                    setBundleFilter('ALL');
                  }}
                  className="px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white text-slate-800 font-semibold outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="ALL">All Schools</option>
                  {schoolsList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </select>

                <select
                  value={classFilter}
                  onChange={(e) => {
                    setClassFilter(e.target.value);
                    setBundleFilter('ALL');
                  }}
                  className="px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white text-slate-700 font-medium outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">All Classes</option>
                  {classesList.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>

                <select
                  value={sectionFilter}
                  onChange={(e) => setSectionFilter(e.target.value)}
                  className="px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white text-slate-700 font-medium outline-none"
                >
                  <option value="">All Sections</option>
                  <option value="A">Sec A</option>
                  <option value="B">Sec B</option>
                  <option value="C">Sec C</option>
                  <option value="D">Sec D</option>
                </select>

                <select
                  value={bundleFilter}
                  onChange={(e) => setBundleFilter(e.target.value)}
                  className="px-3 py-2 border border-purple-200 rounded-lg text-xs bg-purple-50/40 text-purple-900 font-semibold outline-none"
                >
                  <option value="ALL">All Bundles</option>
                  <option value="UNASSIGNED">No Bundle Assigned</option>
                  {bundleOptions.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.bundle_name} ({b.bundle_code})
                    </option>
                  ))}
                </select>

                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="px-3 py-2 border border-amber-200 rounded-lg text-xs bg-amber-50/40 text-amber-900 font-semibold outline-none"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="HAS_DUE">Has Due Books (&#9888;)</option>
                  <option value="HAS_DECLINED">Has Not-Taken Books (Cut)</option>
                  <option value="COMPLETE">All Books Taken (Complete)</option>
                  <option value="ASSIGNED_ONLY">Bundle Assigned Only</option>
                </select>
              </div>

              {embedded && (
                <div className="flex items-center gap-2">
                  {onViewBundles && (
                    <button
                      type="button"
                      onClick={() => onViewBundles(schoolFilter)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold transition"
                    >
                      <Package className="w-3.5 h-3.5" />
                      <span>School Bundles</span>
                    </button>
                  )}
                  <button
                    onClick={() => refetchBundleReport()}
                    className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 transition"
                    title="Refresh Report"
                  >
                    <RefreshCw className={`w-4 h-4 ${bundleReportLoading ? 'animate-spin' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={handlePrintStudentBundleReport}
                    disabled={studentRows.length === 0}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold shadow-sm transition disabled:opacity-50"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print</span>
                  </button>
                  <button
                    onClick={handleExportCsv}
                    disabled={studentRows.length === 0}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold shadow-sm transition disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5 text-slate-500" />
                    <span>Export CSV</span>
                  </button>
                </div>
              )}
            </div>

            {/* Visual Key Legend */}
            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100 text-[11px]">
              <span className="font-bold text-slate-500 uppercase tracking-wider text-[10px]">Report Legend:</span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white border border-slate-200 text-slate-900 font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>Book Taken (Normal)</span>
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 border border-slate-300 text-slate-500 font-semibold line-through decoration-2 decoration-slate-600">
                Book Not Taken (Line in Middle)
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-50 border border-amber-300 text-amber-900 font-bold">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                <span>Book Due / Unavailable</span>
                <span className="px-1 py-0.2 rounded bg-red-600 text-white text-[9px] font-extrabold">DUE</span>
              </span>
            </div>
          </div>

          {/* Student-Wise Bundle Book Status Table */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Package className="w-4 h-4 text-indigo-600" />
                <span>Student-Wise Bundle Book Report</span>
              </h3>
              <span className="text-xs text-slate-500 font-semibold">{studentRows.length} student(s)</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-3 w-10 text-center">#</th>
                    <th className="py-3 px-3 w-48">Student</th>
                    <th className="py-3 px-3 w-48">School / Class / Bundle</th>
                    <th className="py-3 px-4">Bundle Books (Normal / Line Cut / Due Sign)</th>
                    <th className="py-3 px-3 text-center w-28">Counts</th>
                    <th className="py-3 px-3 text-center w-28">Due Sign</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {studentRows.length === 0 ? (
                    <tr>
                      <td colSpan="6" className="py-10 text-center text-slate-400">
                        {bundleReportLoading
                          ? 'Loading student bundle book report...'
                          : 'No students found matching the selected filters.'}
                      </td>
                    </tr>
                  ) : (
                    studentRows.map((st, idx) => (
                      <tr key={st.id} className="hover:bg-slate-50/70 transition align-top">
                        <td className="py-3 px-3 text-center font-mono text-slate-400 font-bold">{idx + 1}</td>
                        <td className="py-3 px-3">
                          <div className="font-bold text-slate-900">{st.student_name}</div>
                          <div className="text-[11px] text-slate-500">
                            <span className="font-mono font-bold text-blue-600">{st.student_id}</span>
                            {st.father_name ? ` • ${st.father_name}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-semibold text-slate-800">{st.school_name}</div>
                          <div className="text-[11px] text-slate-500">
                            {st.class_grade} &bull; Sec {st.section || 'A'}
                          </div>
                          {st.bundle_name ? (
                            <span className="inline-block mt-1 px-2 py-0.5 rounded bg-purple-50 text-purple-800 border border-purple-200 text-[10px] font-bold">
                              📦 {st.bundle_name} ({st.bundle_code})
                            </span>
                          ) : (
                            <span className="inline-block mt-1 px-2 py-0.5 rounded bg-slate-100 text-slate-500 text-[10px] font-medium">
                              No Bundle Assigned
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          {(st.books || []).length === 0 ? (
                            <span className="text-[11px] text-slate-400 italic">No books assigned yet</span>
                          ) : (
                            <div className="flex flex-wrap gap-1.5">
                              {st.books.map((bk, bIdx) => {
                                if (bk.item_status === 'DECLINED') {
                                  return (
                                    <span
                                      key={`${st.id}-${bk.item_code}-${bIdx}`}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-100 text-slate-500 border border-slate-300 text-[11px] font-semibold line-through decoration-2 decoration-slate-600"
                                      title={`${bk.item_name} (${bk.item_code}) — Not Taken`}
                                    >
                                      {bk.item_name}
                                    </span>
                                  );
                                }
                                if (bk.item_status === 'PENDING') {
                                  return (
                                    <span
                                      key={`${st.id}-${bk.item_code}-${bIdx}`}
                                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-bold shadow-2xs ${
                                        bk.due_paid
                                          ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                                          : 'bg-amber-50 text-amber-900 border-amber-300'
                                      }`}
                                      title={`${bk.item_name} (${bk.item_code}) — ${bk.due_paid ? 'Due (Money Paid)' : 'Due / Not Available'}`}
                                    >
                                      <AlertTriangle className={`w-3.5 h-3.5 shrink-0 ${bk.due_paid ? 'text-emerald-600' : 'text-amber-600'}`} />
                                      <span>{bk.item_name}</span>
                                      <span className={`px-1 py-0.2 rounded text-white text-[9px] font-extrabold uppercase ${
                                        bk.due_paid ? 'bg-emerald-600' : 'bg-red-600'
                                      }`}>
                                        {bk.due_paid ? 'DUE • ₹PAID' : 'DUE'}
                                      </span>
                                    </span>
                                  );
                                }
                                return (
                                  <span
                                    key={`${st.id}-${bk.item_code}-${bIdx}`}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white text-slate-900 border border-slate-200 text-[11px] font-semibold shadow-2xs"
                                    title={`${bk.item_name} (${bk.item_code}) — Taken`}
                                  >
                                    <span>{bk.item_name}{bk.qty > 1 ? ` x${bk.qty}` : ''}</span>
                                  </span>
                                );
                              })}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center whitespace-nowrap">
                          <div className="inline-flex flex-col gap-0.5 text-[10px] font-bold">
                            <span className="text-emerald-700">Taken: {st.taken_count}</span>
                            <span className="text-slate-500 line-through">Cut: {st.not_taken_count}</span>
                            <span className={st.due_count > 0 ? 'text-amber-700' : 'text-slate-400'}>
                              Due: {st.due_count}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-center whitespace-nowrap">
                          {st.due_count > 0 ? (
                            <div className="inline-flex flex-col items-center gap-1">
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-50 text-red-700 border border-red-300 text-[11px] font-extrabold shadow-2xs">
                                <AlertTriangle className="w-3.5 h-3.5 text-red-600" />
                                <span>{st.due_count} DUE</span>
                              </span>
                              {(st.due_paid_count || 0) > 0 && (
                                <span className="text-[10px] font-bold text-emerald-700">
                                  ({st.due_paid_count} ₹ Paid)
                                </span>
                              )}
                            </div>
                          ) : st.total_books_count > 0 ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                              <span>Clear</span>
                            </span>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        <>
          {/* Summary KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Total Books</span>
                <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                  <Boxes className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-extrabold text-slate-900 mt-2">{summary.total_books || 0}</div>
              <div className="text-[11px] text-slate-500 mt-1">
                {summary.total_titles || 0} book titles across {summary.total_schools || 0} schools
              </div>
            </div>

            <div className="p-4 rounded-xl bg-white border border-emerald-200/80 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">Remaining Stock</span>
                <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <Package className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-extrabold text-emerald-700 mt-2">{summary.remaining_books || 0}</div>
              <div className="text-[11px] text-slate-500 mt-1">Available unsold stock in hand</div>
            </div>

            <div className="p-4 rounded-xl bg-white border border-indigo-200/80 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-700">Sold Books</span>
                <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <ShoppingCart className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-extrabold text-indigo-700 mt-2">{summary.sold_books || 0}</div>
              <div className="text-[11px] text-slate-500 mt-1">
                Sale Value: <span className="font-bold text-slate-800">₹{(summary.total_sale_amount || 0).toLocaleString()}</span>
                {summary.declined_books > 0 && (
                  <span className="ml-2 text-slate-400 line-through">({summary.declined_books} cut)</span>
                )}
              </div>
            </div>

            <div className="p-4 rounded-xl bg-white border border-amber-200/80 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700">Due Books (Pending)</span>
                <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
                  <Clock className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-extrabold text-amber-700 mt-2">{summary.due_books || 0}</div>
              <div className="text-[11px] text-slate-500 mt-1">
                Unpaid/Credit Books: <span className="font-bold text-red-600">{summary.payment_due_books || 0}</span> &bull; ₹{(summary.total_due_amount || 0).toLocaleString()} due
              </div>
            </div>
          </div>

          {/* Filters */}
          <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <School className="w-4 h-4 text-indigo-600" />
                <select
                  value={schoolFilter}
                  onChange={(e) => setSchoolFilter(e.target.value)}
                  className="px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white text-slate-800 font-semibold outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="ALL">All Schools + Main Warehouse</option>
                  <option value="GLOBAL">Main Warehouse (Godown Stock)</option>
                  {schoolsList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </select>
              </div>

              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white text-slate-700 font-medium outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="">All Classes</option>
                {classesList.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>

            {embedded && (
              <div className="flex flex-wrap items-center gap-2">
                {onViewBundles && (
                  <button
                    type="button"
                    onClick={() => onViewBundles(schoolFilter)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold transition"
                  >
                    <Package className="w-3.5 h-3.5" />
                    <span>School Bundles</span>
                  </button>
                )}
                {onViewBundleLogs && (
                  <button
                    type="button"
                    onClick={() => onViewBundleLogs(schoolFilter)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-purple-200 bg-purple-50 hover:bg-purple-100 text-purple-700 text-xs font-semibold transition"
                  >
                    <History className="w-3.5 h-3.5" />
                    <span>Bundle Logs</span>
                  </button>
                )}
                <button
                  onClick={() => refetchReport()}
                  className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 transition"
                  title="Refresh Report"
                >
                  <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                </button>
                <button
                  onClick={handleExportCsv}
                  disabled={schoolRows.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold shadow-sm transition disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5 text-slate-500" />
                  <span>Export CSV</span>
                </button>
              </div>
            )}
          </div>

          {/* School-Wise Summary Table with Expandable Book-Level Details */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-indigo-600" />
                <span>School-Wise Stock, Sale &amp; Due Breakdown</span>
              </h3>
              <span className="text-xs text-slate-400">Click a school row to view individual books</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">School</th>
                    <th className="py-3 px-3 text-center">Students</th>
                    <th className="py-3 px-3 text-center">Titles</th>
                    <th className="py-3 px-3 text-right">Total Books</th>
                    <th className="py-3 px-3 text-right">Remaining</th>
                    <th className="py-3 px-3 text-right">Sold</th>
                    <th className="py-3 px-3 text-right">Not Taken (Cut)</th>
                    <th className="py-3 px-3 text-right">Due Books</th>
                    <th className="py-3 px-4 text-right">Sale / Fee Due (₹)</th>
                    <th className="py-3 px-4 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {schoolRows.length === 0 ? (
                    <tr>
                      <td colSpan="10" className="py-8 text-center text-slate-400">
                        {loading ? 'Generating school-wise report...' : 'No school or book data found for selected filters.'}
                      </td>
                    </tr>
                  ) : (
                    schoolRows.map((row) => {
                      const rowKey = row.is_global_bucket ? 'GLOBAL' : `school-${row.school_id}`;
                      const isExpanded = Boolean(expandedSchools[rowKey]);

                      return (
                        <React.Fragment key={rowKey}>
                          <tr
                            onClick={() => toggleExpand(rowKey)}
                            className={`cursor-pointer transition ${
                              row.is_global_bucket ? 'bg-slate-50/70 hover:bg-slate-100/70' : 'hover:bg-blue-50/30'
                            }`}
                          >
                            <td className="py-3.5 px-4">
                              <div className="flex items-center gap-2">
                                {isExpanded ? (
                                  <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                                ) : (
                                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                                )}
                                <div>
                                  <div className="font-bold text-slate-900 flex items-center gap-1.5">
                                    <span>{row.school_name}</span>
                                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${
                                      row.is_global_bucket
                                        ? 'bg-purple-100 text-purple-700'
                                        : 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                                    }`}>
                                      {row.school_code}
                                    </span>
                                  </div>
                                  {!row.is_global_bucket && (
                                    <div className="text-[11px] text-slate-400 mt-0.5">
                                      {row.board_type} &bull; {row.curriculum}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td className="py-3.5 px-3 text-center font-semibold text-slate-700">
                              {row.is_global_bucket ? '-' : row.total_students}
                            </td>
                            <td className="py-3.5 px-3 text-center font-semibold text-slate-700">
                              {row.total_titles}
                            </td>
                            <td className="py-3.5 px-3 text-right font-extrabold text-slate-900">
                              {row.total_books}
                            </td>
                            <td className="py-3.5 px-3 text-right">
                              <span className={`px-2 py-0.5 rounded-full font-bold ${
                                row.remaining_books > 0
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-slate-100 text-slate-500'
                              }`}>
                                {row.remaining_books}
                              </span>
                            </td>
                            <td className="py-3.5 px-3 text-right">
                              <span className="px-2 py-0.5 rounded-full font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                                {row.sold_books}
                              </span>
                            </td>
                            <td className="py-3.5 px-3 text-right">
                              <span className={`px-2 py-0.5 rounded-full font-bold ${
                                (row.declined_books || 0) > 0
                                  ? 'bg-slate-100 text-slate-600 border border-slate-300 line-through'
                                  : 'bg-slate-50 text-slate-400'
                              }`}>
                                {row.declined_books || 0}
                              </span>
                            </td>
                            <td className="py-3.5 px-3 text-right">
                              <div className="flex flex-col items-end gap-0.5">
                                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-bold ${
                                  row.due_books > 0
                                    ? 'bg-amber-50 text-amber-800 border border-amber-300'
                                    : 'bg-slate-100 text-slate-500'
                                }`}>
                                  {row.due_books > 0 && <AlertTriangle className="w-3 h-3 text-amber-600" />}
                                  <span>{row.due_books} due</span>
                                </span>
                                {row.payment_due_books > 0 && (
                                  <span className="text-[10px] font-semibold text-red-600">
                                    {row.payment_due_books} unpaid
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              <div className="font-bold text-slate-900">₹{(row.sale_amount || 0).toLocaleString()}</div>
                              {!row.is_global_bucket && row.due_amount > 0 && (
                                <div className="text-[10px] font-bold text-red-600">
                                  Due: ₹{row.due_amount.toLocaleString()}
                                </div>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-center" onClick={(e) => e.stopPropagation()}>
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => toggleExpand(rowKey)}
                                  className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 font-semibold text-[11px]"
                                >
                                  {isExpanded ? 'Hide Books' : `Books (${row.total_titles})`}
                                </button>
                                {!row.is_global_bucket && onViewBundleLogs && (
                                  <button
                                    type="button"
                                    onClick={() => onViewBundleLogs(String(row.school_id))}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-purple-200 bg-purple-50 hover:bg-purple-100 text-purple-700 font-semibold text-[11px]"
                                    title="View Bundle Logs for this school"
                                  >
                                    <History className="w-3 h-3" />
                                    <span>Bundle Logs</span>
                                  </button>
                                )}
                                {!row.is_global_bucket && onAddBookForSchool && (
                                  <button
                                    type="button"
                                    onClick={() => onAddBookForSchool(row.school_id)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold text-[11px]"
                                    title="Add book directly to this school"
                                  >
                                    <Plus className="w-3 h-3" />
                                    <span>Add Book</span>
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>

                          {/* Expanded Book-by-Book Drilldown */}
                          {isExpanded && (
                            <tr>
                              <td colSpan="10" className="bg-slate-50/90 p-4 border-y border-slate-200">
                                {row.books.length === 0 ? (
                                  <div className="text-center text-xs text-slate-400 py-3">
                                    No books assigned or sold to this school yet.
                                  </div>
                                ) : (
                                  <div className="rounded-lg border border-slate-200 bg-white overflow-x-auto">
                                    <table className="w-full text-left text-[11px]">
                                      <thead className="bg-slate-100/80 text-slate-600 font-semibold border-b border-slate-200">
                                        <tr>
                                          <th className="py-2 px-3">Code</th>
                                          <th className="py-2 px-3">Book / Item Name</th>
                                          <th className="py-2 px-3">Class</th>
                                          <th className="py-2 px-3">Type</th>
                                          <th className="py-2 px-3">Stock Source</th>
                                          <th className="py-2 px-3 text-right">Price</th>
                                          <th className="py-2 px-3 text-right">Total Books</th>
                                          <th className="py-2 px-3 text-right">Remaining</th>
                                          <th className="py-2 px-3 text-right">Sold</th>
                                          <th className="py-2 px-3 text-right">Not Taken</th>
                                          <th className="py-2 px-3 text-right">Due Books</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-slate-100">
                                        {row.books.map((bk, idx) => (
                                          <tr key={`${rowKey}-${bk.item_code}-${idx}`} className="hover:bg-slate-50">
                                            <td className="py-2 px-3 font-mono font-bold text-blue-600">{bk.item_code}</td>
                                            <td className="py-2 px-3 font-semibold text-slate-900">{bk.name}</td>
                                            <td className="py-2 px-3 text-slate-600">{bk.class_grade}</td>
                                            <td className="py-2 px-3">
                                              <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 font-bold text-[10px]">
                                                {bk.item_type}
                                              </span>
                                            </td>
                                            <td className="py-2 px-3">
                                              {bk.is_global ? (
                                                <span className="px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 font-semibold text-[10px]">
                                                  Main Warehouse
                                                </span>
                                              ) : (
                                                <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 font-semibold text-[10px]">
                                                  School Stock
                                                </span>
                                              )}
                                            </td>
                                            <td className="py-2 px-3 text-right text-slate-700">₹{parseFloat(bk.price || 0).toFixed(2)}</td>
                                            <td className="py-2 px-3 text-right font-bold text-slate-900">{bk.total_books}</td>
                                            <td className="py-2 px-3 text-right font-bold text-emerald-600">
                                              {bk.is_global && !row.is_global_bucket ? '-' : bk.remaining_books}
                                            </td>
                                            <td className="py-2 px-3 text-right font-bold text-indigo-600">{bk.sold_books}</td>
                                            <td className="py-2 px-3 text-right font-bold text-slate-500 line-through">
                                              {bk.declined_books || 0}
                                            </td>
                                            <td className="py-2 px-3 text-right">
                                              <span className={`font-bold ${bk.due_books > 0 ? 'text-amber-700' : 'text-slate-400'}`}>
                                                {bk.due_books > 0 ? `⚠ ${bk.due_books}` : 0}
                                              </span>
                                              {bk.payment_due_books > 0 && (
                                                <span className="text-[10px] text-red-600 ml-1">
                                                  ({bk.payment_due_books} unpaid)
                                                </span>
                                              )}
                                            </td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                )}
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
