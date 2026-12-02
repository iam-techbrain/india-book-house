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
  History
} from 'lucide-react';
import { reportsAPI, schoolsAPI, mastersAPI } from '../../services/api';

// Reusable School-Wise Books Report displaying Total, Remaining, Sold and Due books per school
export default function SchoolWiseBooksReport({
  initialSchoolFilter = 'ALL',
  onAddBookForSchool,
  onViewBundleLogs,
  onViewBundles,
  embedded = false
}) {
  const [schoolFilter, setSchoolFilter] = useState(initialSchoolFilter);
  const [classFilter, setClassFilter] = useState('');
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
    }
  });

  const summary = reportData?.summary || {
    total_schools: 0,
    total_titles: 0,
    total_books: 0,
    remaining_books: 0,
    sold_books: 0,
    due_books: 0,
    pending_issue_books: 0,
    payment_due_books: 0,
    total_sale_amount: 0,
    total_due_amount: 0
  };

  const schoolRows = reportData?.schools || [];

  const toggleExpand = (key) => {
    setExpandedSchools((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Export current school-wise report as CSV
  const handleExportCsv = () => {
    const headers = [
      'School Code',
      'School Name',
      'Board',
      'Students',
      'Titles',
      'Total Books',
      'Remaining Stock',
      'Sold Books',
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

  return (
    <div className={embedded ? 'space-y-5' : 'p-6 space-y-6 max-w-7xl mx-auto'}>
      {/* Header (shown on standalone page) */}
      {!embedded && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
              <BarChart3 className="w-6 h-6 text-indigo-600" />
              <span>School-Wise Books Report</span>
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Track Total Books, Remaining Stock, Sold Books, and Due Books across every school.
            </p>
          </div>
          <div className="flex items-center gap-2">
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
        </div>
      )}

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
            <span>School-Wise Stock, Sale & Due Breakdown</span>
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
                <th className="py-3 px-3 text-right">Due Books</th>
                <th className="py-3 px-4 text-right">Sale / Fee Due (₹)</th>
                <th className="py-3 px-4 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {schoolRows.length === 0 ? (
                <tr>
                  <td colSpan="9" className="py-8 text-center text-slate-400">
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
                          <div className="flex flex-col items-end gap-0.5">
                            <span className={`px-2 py-0.5 rounded-full font-bold ${
                              row.due_books > 0
                                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                : 'bg-slate-100 text-slate-500'
                            }`}>
                              {row.due_books} pending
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
                          <td colSpan="9" className="bg-slate-50/90 p-4 border-y border-slate-200">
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
                                        <td className="py-2 px-3 text-right">
                                          <span className="font-bold text-amber-700">{bk.due_books}</span>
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
    </div>
  );
}
