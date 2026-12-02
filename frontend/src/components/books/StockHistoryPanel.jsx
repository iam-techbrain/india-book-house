import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  History,
  Search,
  RefreshCw,
  TrendingUp,
  TrendingDown,
  ClipboardList,
  Calendar
} from 'lucide-react';
import { reportsAPI } from '../../services/api';

const ACTION_BADGE_MAP = {
  NEW_ITEM: { label: 'New Item', classes: 'bg-blue-50 text-blue-700 border-blue-200' },
  STOCK_ADDED: { label: 'Stock Added', classes: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  STOCK_ADJUSTED: { label: 'Stock Adjusted', classes: 'bg-amber-50 text-amber-700 border-amber-200' },
  EXCEL_UPLOAD: { label: 'Excel Upload', classes: 'bg-purple-50 text-purple-700 border-purple-200' },
  DISPATCH_OUT: { label: 'Sent to School', classes: 'bg-orange-50 text-orange-700 border-orange-200' },
  RETURN_IN: { label: 'Returned from School', classes: 'bg-teal-50 text-teal-700 border-teal-200' },
  STUDENT_SALE: { label: 'Direct Sale', classes: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  STUDENT_RETURN: { label: 'Direct Return', classes: 'bg-cyan-50 text-cyan-700 border-cyan-200' }
};

export function formatDateTime(value) {
  if (!value) return '-';
  const dt = new Date(value);
  if (isNaN(dt.getTime())) return '-';
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });
}

// Chronological Godown stock audit log viewer
export default function StockHistoryPanel() {
  const [actionFilter, setActionFilter] = useState('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const {
    data: logsData,
    isLoading: loading,
    refetch: refetchLogs
  } = useQuery({
    queryKey: ['stock-logs', { actionFilter, startDate, endDate, searchQuery }],
    queryFn: async () => {
      const params = {};
      if (actionFilter && actionFilter !== 'ALL') params.action_type = actionFilter;
      if (startDate) params.start_date = startDate;
      if (endDate) params.end_date = endDate;
      if (searchQuery.trim()) params.search = searchQuery.trim();
      const res = await reportsAPI.getStockLogs(params);
      return res.data || { summary: {}, logs: [] };
    }
  });

  const summary = logsData?.summary || {
    logs_count: 0,
    total_added_units: 0,
    total_deducted_units: 0
  };
  const logs = logsData?.logs || [];

  return (
    <div className="space-y-5">
      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl bg-white border border-emerald-200/80 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">Total Stock Added</span>
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-emerald-700 mt-2">+{summary.total_added_units || 0} units</div>
          <div className="text-[11px] text-slate-500 mt-1">New stock, restocks, Excel uploads & returns</div>
        </div>

        <div className="p-4 rounded-xl bg-white border border-indigo-200/80 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-700">Total Dispatched / Out</span>
            <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <TrendingDown className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-indigo-700 mt-2">-{summary.total_deducted_units || 0} units</div>
          <div className="text-[11px] text-slate-500 mt-1">Dispatched to schools, direct sales & adjustments</div>
        </div>

        <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Total Logged Events</span>
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
              <ClipboardList className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">{summary.logs_count || 0}</div>
          <div className="text-[11px] text-slate-500 mt-1">Showing latest 500 warehouse log entries</div>
        </div>
      </div>

      {/* Filters */}
      <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full md:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search book, code, user, remarks..."
            className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-xs outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white text-slate-700 font-semibold outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="ALL">All Actions</option>
            <option value="NEW_ITEM">New Item</option>
            <option value="STOCK_ADDED">Stock Added (+)</option>
            <option value="EXCEL_UPLOAD">Excel Upload</option>
            <option value="DISPATCH_OUT">Sent to School (-)</option>
            <option value="RETURN_IN">Returned from School (+)</option>
            <option value="STOCK_ADJUSTED">Stock Adjusted</option>
            <option value="STUDENT_SALE">Direct Sale (-)</option>
          </select>

          <div className="flex items-center gap-1.5 text-xs text-slate-600">
            <Calendar className="w-3.5 h-3.5 text-slate-400" />
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs outline-none focus:ring-2 focus:ring-blue-500"
              title="From Date"
            />
            <span className="text-slate-400">to</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs outline-none focus:ring-2 focus:ring-blue-500"
              title="To Date"
            />
            {(startDate || endDate) && (
              <button
                type="button"
                onClick={() => { setStartDate(''); setEndDate(''); }}
                className="px-2 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50 rounded"
              >
                Clear
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => refetchLogs()}
            className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 transition"
            title="Refresh Stock Logs"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* History Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <History className="w-4 h-4 text-blue-600" />
            <span>Main Warehouse Stock Audit Log</span>
          </h3>
          <span className="text-xs text-slate-400">{logs.length} entries</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Date & Time</th>
                <th className="py-3 px-4">Book / Item</th>
                <th className="py-3 px-3">Action</th>
                <th className="py-3 px-3 text-right">Qty Change</th>
                <th className="py-3 px-3 text-center">Stock Flow</th>
                <th className="py-3 px-3">Updated By</th>
                <th className="py-3 px-4">Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan="7" className="py-8 text-center text-slate-400">
                    {loading ? 'Loading stock history...' : 'No warehouse stock logs recorded yet.'}
                  </td>
                </tr>
              ) : (
                logs.map((log) => {
                  const badge = ACTION_BADGE_MAP[log.action_type] || {
                    label: log.action_type,
                    classes: 'bg-slate-100 text-slate-700 border-slate-200'
                  };
                  const isPositive = log.qty_change > 0;
                  return (
                    <tr key={log.id} className="hover:bg-slate-50/70 transition">
                      <td className="py-3 px-4 whitespace-nowrap text-slate-600 font-medium">
                        {formatDateTime(log.createdAt)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{log.item_name}</div>
                        <div className="text-[10px] font-mono text-blue-600">{log.item_code}</div>
                      </td>
                      <td className="py-3 px-3">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${badge.classes}`}>
                          {badge.label}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right">
                        <span className={`font-extrabold ${isPositive ? 'text-emerald-600' : 'text-red-600'}`}>
                          {isPositive ? `+${log.qty_change}` : log.qty_change}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-center font-mono text-[11px] text-slate-700 whitespace-nowrap">
                        <span>{log.previous_stock}</span>
                        <span className="text-slate-400 mx-1">&rarr;</span>
                        <span className="font-bold text-slate-900">{log.new_stock}</span>
                      </td>
                      <td className="py-3 px-3 font-medium text-slate-700">{log.performed_by || 'Admin'}</td>
                      <td className="py-3 px-4 text-slate-500 max-w-xs truncate" title={log.remarks || ''}>
                        {log.remarks || '-'}
                      </td>
                    </tr>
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
