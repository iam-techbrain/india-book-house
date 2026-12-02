import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Truck,
  Plus,
  RotateCcw,
  Search,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  History,
  Boxes,
  Package,
  ShoppingCart,
  Calendar,
  X,
  BarChart3,
  ArrowRight,
  Trash2
} from 'lucide-react';
import { schoolStockAPI, schoolsAPI, itemsAPI, mastersAPI, authAPI } from '../../services/api';
import { formatDateTime } from '../books/StockHistoryPanel';
import SchoolWiseBooksReport from '../reports/SchoolWiseBooksReport';

const DISPATCH_ACTION_BADGES = {
  DISPATCH_IN: { label: 'Dispatched In', classes: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  RETURN_OUT: { label: 'Returned Out', classes: 'bg-amber-50 text-amber-700 border-amber-200' },
  STUDENT_SALE: { label: 'Student Sale', classes: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  STUDENT_RETURN: { label: 'Student Return', classes: 'bg-teal-50 text-teal-700 border-teal-200' }
};

// Dedicated School-Wise Stock Cards, Dispatch & Report Manager
export default function SchoolDispatchManager({
  initialTab = 'stocks',
  initialSchoolFilter = 'ALL',
  embedded = false
}) {
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState(initialTab);
  const [reportSchoolFilter, setReportSchoolFilter] = useState(initialSchoolFilter || 'ALL');
  const [errorMsg, setErrorMsg] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);

  useEffect(() => {
    setActiveTab(initialTab || 'stocks');
  }, [initialTab]);

  // Stock List Filters
  const [schoolFilter, setSchoolFilter] = useState(initialSchoolFilter || 'ALL');
  const [classFilter, setClassFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // Log Filters
  const [logSchoolFilter, setLogSchoolFilter] = useState(initialSchoolFilter || 'ALL');

  useEffect(() => {
    const val = initialSchoolFilter || 'ALL';
    setSchoolFilter(val);
    setLogSchoolFilter(val);
    setReportSchoolFilter(val);
  }, [initialSchoolFilter]);
  const [logActionFilter, setLogActionFilter] = useState('ALL');
  const [logStartDate, setLogStartDate] = useState('');
  const [logEndDate, setLogEndDate] = useState('');
  const [logSearch, setLogSearch] = useState('');

  // Dispatch Modal State
  const [isDispatchOpen, setIsDispatchOpen] = useState(false);
  const [dispatchSchoolId, setDispatchSchoolId] = useState('');
  const [dispatchStaffSelect, setDispatchStaffSelect] = useState('');
  const [dispatchCustomStaff, setDispatchCustomStaff] = useState('');
  const [dispatchChallanNo, setDispatchChallanNo] = useState('');
  const [dispatchRemarks, setDispatchRemarks] = useState('');
  const [dispatchBookSearch, setDispatchBookSearch] = useState('');
  const [dispatchClassFilter, setDispatchClassFilter] = useState('');
  const [selectedBookQtys, setSelectedBookQtys] = useState({});

  // Return Modal State
  const [returnTarget, setReturnTarget] = useState(null);
  const [returnQty, setReturnQty] = useState('');
  const [returnStaffName, setReturnStaffName] = useState('');
  const [returnRemarks, setReturnRemarks] = useState('');

  // Queries for Schools, Staff/Users, Masters & Warehouse Items
  const { data: schoolsList = [] } = useQuery({
    queryKey: ['schools'],
    queryFn: async () => {
      const res = await schoolsAPI.getAll();
      return res.data || [];
    }
  });

  const { data: staffUsersList = [] } = useQuery({
    queryKey: ['staff-users'],
    queryFn: async () => {
      const res = await authAPI.getUsers();
      return res.data || [];
    }
  });

  useEffect(() => {
    if (schoolsList.length > 0 && !dispatchSchoolId) {
      setDispatchSchoolId(String(schoolsList[0].id));
    }
  }, [schoolsList, dispatchSchoolId]);

  const { data: mastersData } = useQuery({
    queryKey: ['masters-all'],
    queryFn: async () => {
      const res = await mastersAPI.getAll();
      return res.data || {};
    }
  });
  const classesList = mastersData?.classes || [];

  const { data: warehouseItems = [] } = useQuery({
    queryKey: ['items', 'dispatch-picker'],
    queryFn: async () => {
      const res = await itemsAPI.getAll({});
      return res.data || [];
    }
  });

  // Query Unfiltered School Stocks Overview (keeps KPIs exact when showing All Schools)
  const {
    data: allStocksData,
    isLoading: overviewLoading,
    refetch: refetchOverviewStocks
  } = useQuery({
    queryKey: ['school-stock', 'overview'],
    queryFn: async () => {
      const res = await schoolStockAPI.getStocks({});
      return res.data || { summary: {}, stocks: [] };
    }
  });

  // Query Filtered School Stocks for Table
  const {
    data: stocksData,
    isLoading: stocksLoading,
    refetch: refetchStocks
  } = useQuery({
    queryKey: ['school-stock', 'filtered', { schoolFilter, classFilter, searchQuery }],
    queryFn: async () => {
      const params = {};
      if (schoolFilter && schoolFilter !== 'ALL') params.school_id = schoolFilter;
      if (classFilter) params.class_id = classFilter;
      if (searchQuery.trim()) params.search = searchQuery.trim();
      const res = await schoolStockAPI.getStocks(params);
      return res.data || { summary: {}, stocks: [] };
    }
  });

  // Query School Dispatch Logs
  const {
    data: logsData,
    isLoading: logsLoading,
    refetch: refetchLogs
  } = useQuery({
    queryKey: ['school-dispatch-logs', { logSchoolFilter, logActionFilter, logStartDate, logEndDate, logSearch }],
    queryFn: async () => {
      const params = {};
      if (logSchoolFilter && logSchoolFilter !== 'ALL') params.school_id = logSchoolFilter;
      if (logActionFilter && logActionFilter !== 'ALL') params.action_type = logActionFilter;
      if (logStartDate) params.start_date = logStartDate;
      if (logEndDate) params.end_date = logEndDate;
      if (logSearch.trim()) params.search = logSearch.trim();
      const res = await schoolStockAPI.getLogs(params);
      return res.data || { summary: {}, logs: [] };
    },
    enabled: activeTab === 'logs'
  });

  const invalidateAllStockQueries = () => {
    queryClient.invalidateQueries({ queryKey: ['school-stock'] });
    queryClient.invalidateQueries({ queryKey: ['school-dispatch-logs'] });
    queryClient.invalidateQueries({ queryKey: ['items'] });
    queryClient.invalidateQueries({ queryKey: ['stock-logs'] });
    queryClient.invalidateQueries({ queryKey: ['school-books-report'] });
    queryClient.invalidateQueries({ queryKey: ['students-roster'] });
  };

  // Dispatch Mutation
  const dispatchMutation = useMutation({
    mutationFn: async (payload) => schoolStockAPI.dispatch(payload),
    onSuccess: (res) => {
      setSuccessMsg(res?.message || 'Books dispatched to school successfully');
      setIsDispatchOpen(false);
      setSelectedBookQtys({});
      setDispatchBookSearch('');
      setDispatchClassFilter('');
      setDispatchStaffSelect('');
      setDispatchCustomStaff('');
      setDispatchChallanNo('');
      setDispatchRemarks('');
      invalidateAllStockQueries();
    },
    onError: (err) => {
      setErrorMsg(err.message || 'Failed to dispatch books');
    }
  });

  // Return Stock Mutation
  const returnMutation = useMutation({
    mutationFn: async (payload) => schoolStockAPI.returnStock(payload),
    onSuccess: (res) => {
      setSuccessMsg(res?.message || 'Unsold books returned to warehouse');
      setReturnTarget(null);
      setReturnQty('');
      setReturnStaffName('');
      setReturnRemarks('');
      invalidateAllStockQueries();
    },
    onError: (err) => {
      setErrorMsg(err.message || 'Failed to return books');
    }
  });

  // Remove School Stock Allocation Mutation
  const removeAllocationMutation = useMutation({
    mutationFn: async (id) => schoolStockAPI.remove(id),
    onSuccess: (res) => {
      setSuccessMsg(res?.message || 'School stock entry removed');
      invalidateAllStockQueries();
    },
    onError: (err) => {
      const msg = err.message || 'Failed to remove school stock entry';
      setErrorMsg(msg);
      window.alert(msg);
    }
  });

  const handleRemoveAllocation = (st) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    if ((parseInt(st.remaining_qty) || 0) > 0) {
      const msg = `Please return the remaining ${st.remaining_qty} unit(s) of "${st.item_name}" back to Main Warehouse using the Return button before removing it from this school.`;
      setErrorMsg(msg);
      window.alert(msg);
      return;
    }
    if (!window.confirm(`Remove "${st.item_name}" (${st.item_code}) from ${st.school_name}'s stock list?`)) return;
    removeAllocationMutation.mutate(st.id);
  };

  const openDispatchModal = (presetSchoolId = null, presetItemId = null) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    const targetSchool = presetSchoolId
      ? String(presetSchoolId)
      : (schoolFilter !== 'ALL' ? String(schoolFilter) : (schoolsList[0]?.id ? String(schoolsList[0].id) : ''));
    setDispatchSchoolId(targetSchool);
    setSelectedBookQtys(presetItemId ? { [String(presetItemId)]: '1' } : {});
    setDispatchBookSearch('');
    setDispatchClassFilter('');
    const defaultStaff = staffUsersList.find((u) => u.role === 'staff') || staffUsersList[0];
    setDispatchStaffSelect(defaultStaff ? defaultStaff.name : '');
    setDispatchCustomStaff('');
    setDispatchChallanNo('');
    setDispatchRemarks('');
    setIsDispatchOpen(true);
  };

  const handleToggleDispatchBook = (item) => {
    const key = String(item.id);
    setSelectedBookQtys((prev) => {
      if (prev[key] !== undefined) {
        const next = { ...prev };
        delete next[key];
        return next;
      }
      return { ...prev, [key]: '1' };
    });
  };

  const handleDispatchBookQtyChange = (item, value) => {
    const key = String(item.id);
    if (value === '') {
      setSelectedBookQtys((prev) => {
        if (prev[key] === undefined) return prev;
        return { ...prev, [key]: '' };
      });
      return;
    }
    const maxStock = parseInt(item.stock_qty) || 0;
    const numeric = Math.max(0, parseInt(value) || 0);
    const clamped = maxStock > 0 ? Math.min(maxStock, numeric) : numeric;
    setSelectedBookQtys((prev) => ({ ...prev, [key]: String(clamped) }));
  };

  const handleSubmitDispatch = (e) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const validItems = Object.entries(selectedBookQtys)
      .filter(([, qty]) => parseInt(qty) > 0)
      .map(([itemId, qty]) => ({ item_id: parseInt(itemId), qty: parseInt(qty) }));

    if (!dispatchSchoolId) {
      setErrorMsg('Please select a target school.');
      return;
    }
    if (validItems.length === 0) {
      setErrorMsg('Please check at least one book/item and enter quantity > 0.');
      return;
    }

    const resolvedStaffName = dispatchStaffSelect === '__CUSTOM__'
      ? dispatchCustomStaff.trim()
      : dispatchStaffSelect;

    dispatchMutation.mutate({
      school_id: parseInt(dispatchSchoolId),
      items: validItems,
      staff_name: resolvedStaffName,
      challan_no: dispatchChallanNo,
      remarks: dispatchRemarks
    });
  };

  const handleSubmitReturn = (e) => {
    e.preventDefault();
    if (!returnTarget) return;
    const qty = parseInt(returnQty);
    if (isNaN(qty) || qty <= 0) {
      setErrorMsg('Please enter a valid positive return quantity.');
      return;
    }
    setErrorMsg(null);
    setSuccessMsg(null);
    returnMutation.mutate({
      school_id: returnTarget.school_id,
      item_id: returnTarget.item_id,
      qty,
      staff_name: returnStaffName,
      remarks: returnRemarks
    });
  };

  const allStocks = allStocksData?.stocks || [];
  const stocks = stocksData?.stocks || [];
  const stockSummary = (schoolFilter !== 'ALL' ? stocksData?.summary : allStocksData?.summary) || {
    total_titles: stocks.length,
    total_dispatched: stocks.reduce((s, r) => s + (parseInt(r.dispatched_qty) || 0), 0),
    total_remaining: stocks.reduce((s, r) => s + (parseInt(r.remaining_qty) || 0), 0),
    total_sold: stocks.reduce((s, r) => s + (parseInt(r.sold_qty) || 0), 0),
    total_returned: stocks.reduce((s, r) => s + (parseInt(r.returned_qty) || 0), 0)
  };

  const logSummary = logsData?.summary || {
    logs_count: 0,
    total_dispatched_in: 0,
    total_returned_out: 0,
    total_sold: 0
  };
  const logs = logsData?.logs || [];

  const availableWarehouseItems = warehouseItems.filter((it) => (parseInt(it.stock_qty) || 0) > 0);

  const openFullReport = (targetSchoolId = 'ALL') => {
    setReportSchoolFilter(targetSchoolId ? String(targetSchoolId) : 'ALL');
    setActiveTab('report');
  };

  return (
    <div className={embedded ? 'space-y-5' : 'p-6 space-y-6 max-w-7xl mx-auto'}>
      {/* Header (Standalone vs Embedded inside Manage School) */}
      {!embedded ? (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
              <Truck className="w-6 h-6 text-indigo-600" />
              <span>School Stock, Dispatch &amp; Reports</span>
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Click any school card to inspect its items, dispatch or return stock, or open the complete School-Wise Books Report.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openFullReport(schoolFilter !== 'ALL' ? schoolFilter : 'ALL')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-purple-200 bg-purple-50 text-purple-700 hover:bg-purple-100 font-semibold text-xs transition"
            >
              <BarChart3 className="w-4 h-4" />
              <span>Full School-Wise Report</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>

            <button
              onClick={() => {
                refetchOverviewStocks();
                refetchStocks();
                if (activeTab === 'logs') refetchLogs();
              }}
              className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 transition"
              title="Refresh"
            >
              <RefreshCw className={`w-4 h-4 ${(overviewLoading || stocksLoading || logsLoading) ? 'animate-spin' : ''}`} />
            </button>

            <button
              onClick={() => openDispatchModal()}
              disabled={schoolsList.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs shadow-sm transition active:scale-95 disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              <span>Dispatch Books to School</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            onClick={() => {
              refetchOverviewStocks();
              refetchStocks();
              if (activeTab === 'logs') refetchLogs();
            }}
            className="p-2 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 transition"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${(overviewLoading || stocksLoading || logsLoading) ? 'animate-spin' : ''}`} />
          </button>

          {activeTab === 'stocks' && (
            <button
              onClick={() => openDispatchModal(schoolFilter !== 'ALL' ? schoolFilter : undefined)}
              disabled={schoolsList.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs shadow-sm transition active:scale-95 disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              <span>Dispatch Books to School</span>
            </button>
          )}
        </div>
      )}

      {/* Standalone Mode Tabs */}
      {!embedded && (
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200">
          <button
            type="button"
            onClick={() => setActiveTab('stocks')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold border-b-2 transition ${
              activeTab === 'stocks'
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Boxes className="w-4 h-4" />
            <span>School Cards &amp; Stock</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('report')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold border-b-2 transition ${
              activeTab === 'report'
                ? 'border-purple-600 text-purple-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>School-Wise Books Report</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('logs')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold border-b-2 transition ${
              activeTab === 'logs'
                ? 'border-emerald-600 text-emerald-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <History className="w-4 h-4" />
            <span>Dispatch &amp; Return Logs</span>
          </button>
        </div>
      )}

      {/* Notifications */}
      {successMsg && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button type="button" onClick={() => setSuccessMsg(null)} className="font-bold">&times;</button>
        </div>
      )}
      {errorMsg && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button type="button" onClick={() => setErrorMsg(null)} className="font-bold">&times;</button>
        </div>
      )}

      {activeTab === 'stocks' ? (
        <>
          {/* Summary KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Total Dispatched</span>
                <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                  <Truck className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-extrabold text-slate-900 mt-2">{stockSummary.total_dispatched}</div>
              <div className="text-[11px] text-slate-500 mt-1">{stockSummary.total_titles} school book allocations</div>
            </div>

            <div className="p-4 rounded-xl bg-white border border-emerald-200/80 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">Remaining at Schools</span>
                <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <Package className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-extrabold text-emerald-700 mt-2">{stockSummary.total_remaining}</div>
              <div className="text-[11px] text-slate-500 mt-1">Unsold stock currently at school</div>
            </div>

            <div className="p-4 rounded-xl bg-white border border-indigo-200/80 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-700">Sold at Schools</span>
                <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <ShoppingCart className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-extrabold text-indigo-700 mt-2">{stockSummary.total_sold}</div>
              <div className="text-[11px] text-slate-500 mt-1">Issued via student checklists</div>
            </div>

            <div className="p-4 rounded-xl bg-white border border-amber-200/80 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700">Returned to Warehouse</span>
                <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
                  <RotateCcw className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-extrabold text-amber-700 mt-2">{stockSummary.total_returned}</div>
              <div className="text-[11px] text-slate-500 mt-1">Unsold stock brought back to godown</div>
            </div>
          </div>

          {/* Stock Filters + Items List */}
          <div id="school-items-list" className="space-y-3">
            {/* Filters */}
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full md:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search school, book, code..."
                className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-xs outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={schoolFilter}
                onChange={(e) => setSchoolFilter(e.target.value)}
                className="px-3 py-2 border border-indigo-200 rounded-lg text-xs bg-indigo-50/40 text-indigo-900 font-semibold outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="ALL">All Schools</option>
                {schoolsList.map((s) => (
                  <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
                ))}
              </select>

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
          </div>

          {/* School Stock Table */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">School</th>
                    <th className="py-3 px-4">Book / Item</th>
                    <th className="py-3 px-3">Class</th>
                    <th className="py-3 px-3 text-right">Price</th>
                    <th className="py-3 px-3 text-right">Dispatched</th>
                    <th className="py-3 px-3 text-right">Returned</th>
                    <th className="py-3 px-3 text-right">Sold</th>
                    <th className="py-3 px-3 text-right">Remaining</th>
                    <th className="py-3 px-4 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {stocks.length === 0 ? (
                    <tr>
                      <td colSpan="9" className="py-10 text-center text-slate-400">
                        No books dispatched to schools yet. Click &quot;Dispatch Books to School&quot; to send stock from Main Warehouse.
                      </td>
                    </tr>
                  ) : (
                    stocks.map((st) => (
                      <tr key={st.id} className="hover:bg-slate-50/70 transition">
                        <td className="py-3 px-4">
                          <span className="inline-flex items-center gap-1.5 font-bold text-slate-900">
                            <School className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                            <span>{st.school_name}</span>
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{st.item_name}</div>
                          <div className="text-[10px] font-mono text-blue-600">{st.item_code} &bull; {st.item_type}</div>
                        </td>
                        <td className="py-3 px-3 text-slate-600 font-medium">{st.class_grade || `Class ${st.class_id}`}</td>
                        <td className="py-3 px-3 text-right font-semibold text-slate-800">₹{parseFloat(st.price || 0).toFixed(2)}</td>
                        <td className="py-3 px-3 text-right font-bold text-slate-900">{st.dispatched_qty}</td>
                        <td className="py-3 px-3 text-right font-semibold text-amber-600">{st.returned_qty}</td>
                        <td className="py-3 px-3 text-right font-bold text-indigo-600">{st.sold_qty}</td>
                        <td className="py-3 px-3 text-right">
                          <span className={`px-2 py-0.5 rounded-full font-extrabold ${
                            st.remaining_qty > 0
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-slate-100 text-slate-500'
                          }`}>
                            {st.remaining_qty}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openDispatchModal(st.school_id, st.item_id)}
                              className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 font-semibold text-[11px]"
                              title="Send More Stock"
                            >
                              + Send
                            </button>
                            <button
                              type="button"
                              disabled={st.remaining_qty <= 0}
                              onClick={() => {
                                setReturnTarget(st);
                                setReturnQty('');
                                setReturnStaffName('');
                                setReturnRemarks('');
                              }}
                              className="px-2.5 py-1 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 font-semibold text-[11px] disabled:opacity-40"
                              title="Return Unsold Stock to Warehouse"
                            >
                              Return
                            </button>
                            <button
                              type="button"
                              disabled={removeAllocationMutation.isPending}
                              onClick={() => handleRemoveAllocation(st)}
                              className="p-1.5 rounded-lg border border-red-200 bg-red-50 text-red-600 hover:bg-red-100 transition disabled:opacity-40"
                              title={st.remaining_qty > 0 ? 'Return remaining stock first before removing' : 'Remove from School Stock'}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
          </div>
        </>
      ) : activeTab === 'report' ? (
        <SchoolWiseBooksReport
          key={reportSchoolFilter}
          initialSchoolFilter={reportSchoolFilter}
          onAddBookForSchool={(schoolId) => openDispatchModal(schoolId)}
          embedded
        />
      ) : (
        /* Tab 3: Dedicated School Dispatch & Return Logs */
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl bg-white border border-emerald-200/80 shadow-sm">
              <div className="text-[11px] font-bold uppercase text-emerald-700">Total Dispatched In</div>
              <div className="text-2xl font-extrabold text-emerald-700 mt-1">+{logSummary.total_dispatched_in}</div>
            </div>
            <div className="p-4 rounded-xl bg-white border border-indigo-200/80 shadow-sm">
              <div className="text-[11px] font-bold uppercase text-indigo-700">Student Sales</div>
              <div className="text-2xl font-extrabold text-indigo-700 mt-1">-{logSummary.total_sold}</div>
            </div>
            <div className="p-4 rounded-xl bg-white border border-amber-200/80 shadow-sm">
              <div className="text-[11px] font-bold uppercase text-amber-700">Returned to Warehouse</div>
              <div className="text-2xl font-extrabold text-amber-700 mt-1">-{logSummary.total_returned_out}</div>
            </div>
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-sm">
              <div className="text-[11px] font-bold uppercase text-slate-500">Logged Entries</div>
              <div className="text-2xl font-extrabold text-slate-900 mt-1">{logSummary.logs_count}</div>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full md:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Search book, staff, challan, remarks..."
                className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-xs outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={logSchoolFilter}
                onChange={(e) => setLogSchoolFilter(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white text-slate-700 font-semibold outline-none"
              >
                <option value="ALL">All Schools</option>
                {schoolsList.map((s) => (
                  <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
                ))}
              </select>

              <select
                value={logActionFilter}
                onChange={(e) => setLogActionFilter(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white text-slate-700 font-semibold outline-none"
              >
                <option value="ALL">All Actions</option>
                <option value="DISPATCH_IN">Dispatched In (+)</option>
                <option value="STUDENT_SALE">Student Sale (-)</option>
                <option value="STUDENT_RETURN">Student Return (+)</option>
                <option value="RETURN_OUT">Returned to Warehouse (-)</option>
              </select>

              <div className="flex items-center gap-1.5 text-xs text-slate-600">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                <input
                  type="date"
                  value={logStartDate}
                  onChange={(e) => setLogStartDate(e.target.value)}
                  className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs outline-none"
                />
                <span className="text-slate-400">to</span>
                <input
                  type="date"
                  value={logEndDate}
                  onChange={(e) => setLogEndDate(e.target.value)}
                  className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs outline-none"
                />
                {(logStartDate || logEndDate) && (
                  <button
                    type="button"
                    onClick={() => { setLogStartDate(''); setLogEndDate(''); }}
                    className="px-2 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50 rounded"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Date & Time</th>
                    <th className="py-3 px-4">School</th>
                    <th className="py-3 px-4">Book / Item</th>
                    <th className="py-3 px-3">Action</th>
                    <th className="py-3 px-3 text-right">Qty</th>
                    <th className="py-3 px-3 text-center">School Stock</th>
                    <th className="py-3 px-3">Staff / Challan</th>
                    <th className="py-3 px-4">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {logs.length === 0 ? (
                    <tr>
                      <td colSpan="8" className="py-8 text-center text-slate-400">
                        {logsLoading ? 'Loading dispatch logs...' : 'No school dispatch logs found yet.'}
                      </td>
                    </tr>
                  ) : (
                    logs.map((log) => {
                      const badge = DISPATCH_ACTION_BADGES[log.action_type] || {
                        label: log.action_type,
                        classes: 'bg-slate-100 text-slate-700 border-slate-200'
                      };
                      const isPositive = log.qty_change > 0;
                      return (
                        <tr key={log.id} className="hover:bg-slate-50/70 transition">
                          <td className="py-3 px-4 whitespace-nowrap text-slate-600 font-medium">
                            {formatDateTime(log.createdAt)}
                          </td>
                          <td className="py-3 px-4 font-bold text-slate-900">{log.school_name}</td>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-900">{log.item_name}</div>
                            <div className="text-[10px] font-mono text-blue-600">{log.item_code}</div>
                          </td>
                          <td className="py-3 px-3">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${badge.classes}`}>
                              {badge.label}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right font-extrabold">
                            <span className={isPositive ? 'text-emerald-600' : 'text-red-600'}>
                              {isPositive ? `+${log.qty_change}` : log.qty_change}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-center font-mono text-[11px] text-slate-700 whitespace-nowrap">
                            {log.previous_stock} &rarr; <strong>{log.new_stock}</strong>
                          </td>
                          <td className="py-3 px-3 text-slate-700">
                            {log.staff_name && <div className="font-semibold">{log.staff_name}</div>}
                            {log.challan_no && <div className="text-[10px] font-mono text-indigo-600">{log.challan_no}</div>}
                            {!log.staff_name && !log.challan_no && <span className="text-slate-400">{log.performed_by || 'Admin'}</span>}
                          </td>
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
      )}

      {/* Dispatch Books to School Modal */}
      {isDispatchOpen && (() => {
        const filteredDispatchItems = availableWarehouseItems.filter((it) => {
          if (dispatchClassFilter && String(it.class_id) !== String(dispatchClassFilter)) return false;
          if (dispatchBookSearch.trim()) {
            const q = dispatchBookSearch.trim().toLowerCase();
            const matchCode = (it.item_code || '').toLowerCase().includes(q);
            const matchName = (it.name || '').toLowerCase().includes(q);
            const matchSub = (it.subject || '').toLowerCase().includes(q);
            const matchType = (it.item_type || '').toLowerCase().includes(q);
            if (!matchCode && !matchName && !matchSub && !matchType) return false;
          }
          return true;
        });

        const selectedEntries = Object.entries(selectedBookQtys).filter(([, qty]) => parseInt(qty) > 0);
        const totalSelectedUnits = selectedEntries.reduce((sum, [, qty]) => sum + (parseInt(qty) || 0), 0);

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
            <div className="bg-white rounded-2xl shadow-xl border border-slate-200 p-6 max-w-3xl w-full space-y-4 max-h-[90vh] flex flex-col">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <Truck className="w-5 h-5 text-indigo-600" />
                    <span>Dispatch Books from Main Warehouse to School</span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Select school &amp; staff, check the books you want to send, and enter quantities.
                  </p>
                </div>
                <button type="button" onClick={() => setIsDispatchOpen(false)} className="p-1 text-slate-400 hover:text-slate-600">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSubmitDispatch} className="space-y-4 overflow-hidden flex-1 flex flex-col">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Target School *</label>
                    <select
                      required
                      value={dispatchSchoolId}
                      onChange={(e) => setDispatchSchoolId(e.target.value)}
                      className="w-full px-3 py-2 border border-indigo-200 rounded-lg text-xs bg-indigo-50/30 font-semibold outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      {schoolsList.map((s) => (
                        <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Select Staff / Carrier *</label>
                    <select
                      value={dispatchStaffSelect}
                      onChange={(e) => {
                        const chosenName = e.target.value;
                        setDispatchStaffSelect(chosenName);
                        const staffObj = staffUsersList.find((u) => u.name === chosenName);
                        if (staffObj?.assigned_school_id) {
                          setDispatchSchoolId(String(staffObj.assigned_school_id));
                        }
                      }}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white font-semibold outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <option value="">-- Select Staff --</option>
                      {staffUsersList.map((u) => (
                        <option key={u.id} value={u.name}>
                          {u.name} ({u.role}{u.assigned_school_name ? ` • ${u.assigned_school_name}` : ''})
                        </option>
                      ))}
                      <option value="__CUSTOM__">+ Enter Custom Name...</option>
                    </select>
                    {dispatchStaffSelect === '__CUSTOM__' && (
                      <input
                        type="text"
                        required
                        value={dispatchCustomStaff}
                        onChange={(e) => setDispatchCustomStaff(e.target.value)}
                        placeholder="Type staff / carrier name"
                        className="mt-1.5 w-full px-3 py-1.5 border border-indigo-200 rounded-lg text-xs outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Challan / Slip No</label>
                    <input
                      type="text"
                      value={dispatchChallanNo}
                      onChange={(e) => setDispatchChallanNo(e.target.value)}
                      placeholder="e.g. CH-2026-01"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs outline-none font-mono focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>

                {/* Book Search & Class Filter Bar */}
                <div className="flex flex-col sm:flex-row gap-2 items-center bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                  <div className="relative flex-1 w-full">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      value={dispatchBookSearch}
                      onChange={(e) => setDispatchBookSearch(e.target.value)}
                      placeholder="Search books by code, name, subject..."
                      className="w-full pl-8 pr-3 py-1.5 border border-slate-200 rounded-lg text-xs bg-white outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <select
                    value={dispatchClassFilter}
                    onChange={(e) => setDispatchClassFilter(e.target.value)}
                    className="w-full sm:w-40 px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white font-medium outline-none"
                  >
                    <option value="">All Classes</option>
                    {classesList.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>

                {/* Scrollable Searchable Checkbox + Qty Book Checklist */}
                <div className="flex-1 overflow-y-auto border border-slate-200 rounded-xl min-h-[200px]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200 sticky top-0 z-10">
                      <tr>
                        <th className="py-2.5 px-3 w-10 text-center">Pick</th>
                        <th className="py-2.5 px-3">Book / Item</th>
                        <th className="py-2.5 px-2">Class</th>
                        <th className="py-2.5 px-3 text-right">Available</th>
                        <th className="py-2.5 px-3 w-28 text-right">Send Qty</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredDispatchItems.length === 0 ? (
                        <tr>
                          <td colSpan="5" className="py-8 text-center text-slate-400">
                            No available warehouse books match your search.
                          </td>
                        </tr>
                      ) : (
                        filteredDispatchItems.map((item) => {
                          const key = String(item.id);
                          const isChecked = selectedBookQtys[key] !== undefined;
                          const qtyValue = selectedBookQtys[key] ?? '';

                          return (
                            <tr
                              key={item.id}
                              className={`transition ${isChecked ? 'bg-indigo-50/50' : 'hover:bg-slate-50'}`}
                            >
                              <td className="py-2.5 px-3 text-center">
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => handleToggleDispatchBook(item)}
                                  className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                                />
                              </td>
                              <td
                                className="py-2.5 px-3 cursor-pointer"
                                onClick={() => handleToggleDispatchBook(item)}
                              >
                                <div className="font-semibold text-slate-900">{item.name}</div>
                                <div className="text-[10px] text-slate-500">
                                  <span className="font-mono font-bold text-blue-600">{item.item_code}</span>
                                  {' '}&bull; {item.item_type}
                                  {item.subject ? ` • ${item.subject}` : ''}
                                </div>
                              </td>
                              <td className="py-2.5 px-2 text-slate-600 whitespace-nowrap">
                                {item.class_grade || `Class ${item.class_id}`}
                              </td>
                              <td className="py-2.5 px-3 text-right">
                                <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold border border-emerald-200">
                                  {item.stock_qty}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-right">
                                <input
                                  type="number"
                                  min="1"
                                  max={item.stock_qty}
                                  value={qtyValue}
                                  onChange={(e) => handleDispatchBookQtyChange(item, e.target.value)}
                                  placeholder="0"
                                  className={`w-20 px-2.5 py-1.5 border rounded-lg text-xs text-right font-bold outline-none ${
                                    isChecked
                                      ? 'border-indigo-400 bg-white text-indigo-700 ring-1 ring-indigo-200'
                                      : 'border-slate-200 bg-slate-50 text-slate-600'
                                  }`}
                                />
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Remarks (Optional)</label>
                  <input
                    type="text"
                    value={dispatchRemarks}
                    onChange={(e) => setDispatchRemarks(e.target.value)}
                    placeholder="e.g. Sent for Class 1-5 counter setup"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs outline-none"
                  />
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-3 border-t border-slate-100">
                  <div className="text-xs font-semibold text-slate-600">
                    Selected: <span className="font-extrabold text-indigo-700">{selectedEntries.length}</span> book(s)
                    {' '}&bull; Total Qty: <span className="font-extrabold text-emerald-700">{totalSelectedUnits}</span> units
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setIsDispatchOpen(false)}
                      className="px-3 py-2 rounded-lg text-xs text-slate-600 hover:bg-slate-100"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={dispatchMutation.isPending || selectedEntries.length === 0}
                      className="px-4 py-2 rounded-lg text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 shadow-sm disabled:opacity-50"
                    >
                      {dispatchMutation.isPending ? 'Dispatching...' : `Confirm Dispatch (${totalSelectedUnits})`}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* Return Unsold Books Modal */}
      {returnTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 p-6 max-w-md w-full space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <RotateCcw className="w-5 h-5 text-amber-600" />
                <span>Return Stock to Main Warehouse</span>
              </h3>
              <button type="button" onClick={() => setReturnTarget(null)} className="p-1 text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
              <div className="font-bold text-slate-900">{returnTarget.school_name}</div>
              <div className="text-slate-600">
                {returnTarget.item_name} (<span className="font-mono font-bold text-blue-600">{returnTarget.item_code}</span>)
              </div>
              <div className="text-slate-500">
                Available at School: <strong className="text-emerald-600">{returnTarget.remaining_qty}</strong>
              </div>
            </div>

            <form onSubmit={handleSubmitReturn} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Return Quantity *</label>
                <input
                  type="number"
                  min="1"
                  max={returnTarget.remaining_qty}
                  required
                  autoFocus
                  value={returnQty}
                  onChange={(e) => setReturnQty(e.target.value)}
                  placeholder={`Max ${returnTarget.remaining_qty}`}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-bold outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Staff / Returned By (Optional)</label>
                <input
                  type="text"
                  value={returnStaffName}
                  onChange={(e) => setReturnStaffName(e.target.value)}
                  placeholder="e.g. Raju Kumar"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Remarks (Optional)</label>
                <input
                  type="text"
                  value={returnRemarks}
                  onChange={(e) => setReturnRemarks(e.target.value)}
                  placeholder="e.g. Unsold books returned after counter"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setReturnTarget(null)} className="px-3 py-2 rounded-lg text-xs text-slate-600 hover:bg-slate-100">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={returnMutation.isPending}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-amber-600 text-white hover:bg-amber-700 shadow-sm disabled:opacity-50"
                >
                  {returnMutation.isPending ? 'Returning...' : 'Confirm Return'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
