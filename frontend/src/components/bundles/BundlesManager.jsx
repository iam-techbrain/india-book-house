import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Package,
  Plus,
  Search,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  School,
  Trash2,
  X,
  Layers,
  Boxes,
  ShoppingCart,
  History,
  Calendar
} from 'lucide-react';
import { bundlesAPI, schoolsAPI, itemsAPI, mastersAPI, authAPI } from '../../services/api';
import { formatDateTime } from '../books/StockHistoryPanel';

const BUNDLE_LOG_BADGES = {
  BUNDLE_CREATED: { label: 'Bundle Created', classes: 'bg-blue-50 text-blue-700 border-blue-200' },
  BUNDLE_PACKED: { label: 'Bundles Packed', classes: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  STUDENT_ISSUED: { label: 'Issued to Student', classes: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  STUDENT_REVERTED: { label: 'Student Reverted', classes: 'bg-amber-50 text-amber-700 border-amber-200' }
};

// School + Class Book Package / Bundle Creator, Inventory Packing & Audit Logs Manager
export default function BundlesManager({
  initialSchoolFilter = 'ALL',
  initialTab = 'bundles',
  embedded = false
}) {
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState(initialTab || 'bundles');
  const [errorMsg, setErrorMsg] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);

  // Filters
  const [schoolFilter, setSchoolFilter] = useState(initialSchoolFilter || 'ALL');
  const [classFilter, setClassFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // Bundle Logs Filters
  const [logSchoolFilter, setLogSchoolFilter] = useState(initialSchoolFilter || 'ALL');
  const [logActionFilter, setLogActionFilter] = useState('ALL');
  const [logSearch, setLogSearch] = useState('');
  const [logStartDate, setLogStartDate] = useState('');
  const [logEndDate, setLogEndDate] = useState('');

  useEffect(() => {
    setSchoolFilter(initialSchoolFilter || 'ALL');
    setLogSchoolFilter(initialSchoolFilter || 'ALL');
  }, [initialSchoolFilter]);

  useEffect(() => {
    setActiveTab(initialTab || 'bundles');
  }, [initialTab]);

  // Create Bundle Modal State
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [bundleSchoolId, setBundleSchoolId] = useState('');
  const [bundleClassId, setBundleClassId] = useState('1');
  const [bundleName, setBundleName] = useState('');
  const [prepareQty, setPrepareQty] = useState('10');
  const [bundleStaffName, setBundleStaffName] = useState('');
  const [bundleNotes, setBundleNotes] = useState('');
  const [itemSearch, setItemSearch] = useState('');
  const [showAllClasses, setShowAllClasses] = useState(false);
  const [selectedItemQtys, setSelectedItemQtys] = useState({});

  // Pack More Modal State
  const [packTarget, setPackTarget] = useState(null);
  const [packAddQty, setPackAddQty] = useState('10');
  const [packStaffName, setPackStaffName] = useState('');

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

  const { data: warehouseItems = [] } = useQuery({
    queryKey: ['items', 'bundle-builder'],
    queryFn: async () => {
      const res = await itemsAPI.getAll({});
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
    if (schoolsList.length > 0 && !bundleSchoolId) {
      setBundleSchoolId(String(schoolsList[0].id));
    }
  }, [schoolsList, bundleSchoolId]);

  useEffect(() => {
    if (classesList.length > 0 && !bundleClassId) {
      setBundleClassId(String(classesList[0].id));
    }
  }, [classesList, bundleClassId]);

  // Query Bundles
  const {
    data: bundlesData,
    isLoading: loading,
    refetch: refetchBundles
  } = useQuery({
    queryKey: ['book-bundles', { schoolFilter, classFilter, searchQuery }],
    queryFn: async () => {
      const params = {};
      if (schoolFilter && schoolFilter !== 'ALL') params.school_id = schoolFilter;
      if (classFilter) params.class_id = classFilter;
      if (searchQuery.trim()) params.search = searchQuery.trim();
      const res = await bundlesAPI.getAll(params);
      return res.data || { summary: {}, bundles: [] };
    }
  });

  // Query Bundle Logs
  const {
    data: logsData,
    isLoading: logsLoading,
    refetch: refetchLogs
  } = useQuery({
    queryKey: ['book-bundle-logs', { logSchoolFilter, logActionFilter, logSearch, logStartDate, logEndDate }],
    queryFn: async () => {
      const params = {};
      if (logSchoolFilter && logSchoolFilter !== 'ALL') params.school_id = logSchoolFilter;
      if (logActionFilter && logActionFilter !== 'ALL') params.action_type = logActionFilter;
      if (logSearch.trim()) params.search = logSearch.trim();
      if (logStartDate) params.start_date = logStartDate;
      if (logEndDate) params.end_date = logEndDate;
      const res = await bundlesAPI.getLogs(params);
      return res.data || { summary: {}, logs: [] };
    },
    enabled: activeTab === 'logs'
  });

  const invalidateAllCaches = () => {
    queryClient.invalidateQueries({ queryKey: ['book-bundles'] });
    queryClient.invalidateQueries({ queryKey: ['book-bundle-logs'] });
    queryClient.invalidateQueries({ queryKey: ['items'] });
    queryClient.invalidateQueries({ queryKey: ['stock-logs'] });
    queryClient.invalidateQueries({ queryKey: ['school-books-report'] });
    queryClient.invalidateQueries({ queryKey: ['students-roster'] });
  };

  const createBundleMutation = useMutation({
    mutationFn: async (payload) => bundlesAPI.create(payload),
    onSuccess: (res) => {
      setErrorMsg(null);
      setSuccessMsg(res?.message || 'Book bundle created successfully');
      setIsCreateOpen(false);
      setSelectedItemQtys({});
      setBundleName('');
      setBundleNotes('');
      invalidateAllCaches();
    },
    onError: (err) => {
      setErrorMsg(err.message || 'Failed to create book bundle');
    }
  });

  const prepareMoreMutation = useMutation({
    mutationFn: async ({ id, payload }) => bundlesAPI.prepareMore(id, payload),
    onSuccess: (res) => {
      setErrorMsg(null);
      setSuccessMsg(res?.message || 'More bundles packed successfully');
      setPackTarget(null);
      setPackAddQty('10');
      invalidateAllCaches();
    },
    onError: (err) => {
      setErrorMsg(err.message || 'Failed to pack more bundles');
    }
  });

  const deleteBundleMutation = useMutation({
    mutationFn: async (id) => bundlesAPI.delete(id),
    onSuccess: (res) => {
      setErrorMsg(null);
      setSuccessMsg(res?.message || 'Bundle deleted successfully');
      invalidateAllCaches();
    },
    onError: (err) => {
      setErrorMsg(err.message || 'Failed to delete bundle');
    }
  });

  const openCreateModal = () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    const defaultSchool = schoolFilter !== 'ALL'
      ? schoolFilter
      : (schoolsList[0]?.id ? String(schoolsList[0].id) : '');
    const defaultClass = classFilter || (classesList[0]?.id ? String(classesList[0].id) : '1');
    setBundleSchoolId(defaultSchool);
    setBundleClassId(defaultClass);
    setBundleName('');
    setPrepareQty('10');
    setBundleStaffName(staffUsersList[0]?.name || '');
    setBundleNotes('');
    setItemSearch('');
    setShowAllClasses(false);
    setSelectedItemQtys({});
    setIsCreateOpen(true);
  };

  const handleToggleItem = (item) => {
    const key = String(item.id);
    setSelectedItemQtys((prev) => {
      if (prev[key] !== undefined) {
        const next = { ...prev };
        delete next[key];
        return next;
      }
      return { ...prev, [key]: '1' };
    });
  };

  const handleItemQtyChange = (itemId, val) => {
    const key = String(itemId);
    if (val === '') {
      setSelectedItemQtys((prev) => ({ ...prev, [key]: '' }));
      return;
    }
    const num = Math.max(1, parseInt(val) || 1);
    setSelectedItemQtys((prev) => ({ ...prev, [key]: String(num) }));
  };

  const handleCreateSubmit = (e) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const selectedItems = Object.entries(selectedItemQtys)
      .filter(([, q]) => parseInt(q) > 0)
      .map(([itemId, q]) => ({
        item_id: parseInt(itemId),
        qty_per_bundle: parseInt(q)
      }));

    if (!bundleSchoolId || !bundleClassId) {
      setErrorMsg('Please select both School and Class.');
      return;
    }
    if (selectedItems.length === 0) {
      setErrorMsg('Please select at least one book/item for the bundle.');
      return;
    }

    createBundleMutation.mutate({
      school_id: parseInt(bundleSchoolId),
      class_id: parseInt(bundleClassId),
      bundle_name: bundleName.trim(),
      items: selectedItems,
      prepare_qty: parseInt(prepareQty) || 0,
      staff_name: bundleStaffName,
      notes: bundleNotes
    });
  };

  const handlePackMoreSubmit = (e) => {
    e.preventDefault();
    if (!packTarget) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    prepareMoreMutation.mutate({
      id: packTarget.id,
      payload: {
        add_qty: parseInt(packAddQty) || 0,
        staff_name: packStaffName
      }
    });
  };

  const handleDelete = (bundle) => {
    if (!window.confirm(`Delete bundle "${bundle.bundle_name}" (${bundle.bundle_code})?`)) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    deleteBundleMutation.mutate(bundle.id);
  };

  const summary = bundlesData?.summary || {
    total_bundles: 0,
    total_prepared: 0,
    total_remaining: 0,
    total_issued: 0
  };
  const bundles = bundlesData?.bundles || [];
  const logSummary = logsData?.summary || {
    logs_count: 0,
    total_packed: 0,
    total_issued: 0,
    total_reverted: 0
  };
  const bundleLogs = logsData?.logs || [];

  // Items inside Create Bundle modal
  const pickerItems = warehouseItems.filter((it) => {
    if (!showAllClasses && bundleClassId && String(it.class_id) !== String(bundleClassId)) {
      return false;
    }
    if (itemSearch.trim()) {
      const q = itemSearch.trim().toLowerCase();
      return (
        (it.item_code || '').toLowerCase().includes(q) ||
        (it.name || '').toLowerCase().includes(q) ||
        (it.subject || '').toLowerCase().includes(q) ||
        (it.item_type || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const selectedList = Object.entries(selectedItemQtys)
    .map(([id, q]) => {
      const item = warehouseItems.find((it) => String(it.id) === String(id));
      const qty = parseInt(q) || 0;
      return item && qty > 0 ? { item, qty } : null;
    })
    .filter(Boolean);

  const singleBundlePrice = selectedList.reduce(
    (sum, entry) => sum + ((parseFloat(entry.item.price) || 0) * entry.qty),
    0
  );

  return (
    <div className={embedded ? 'space-y-5' : 'p-6 space-y-6 max-w-7xl mx-auto'}>
      {/* Header (shown on standalone page or top action bar when embedded) */}
      {!embedded ? (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
              <Package className="w-6 h-6 text-indigo-600" />
              <span>Book Bundles &amp; School Kits</span>
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Build School + Class book packages, prepare exact bundle quantities, and track packing &amp; issue logs.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => (activeTab === 'logs' ? refetchLogs() : refetchBundles())}
              className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 transition"
              title="Refresh"
            >
              <RefreshCw className={`w-4 h-4 ${(activeTab === 'logs' ? logsLoading : loading) ? 'animate-spin' : ''}`} />
            </button>

            <button
              onClick={openCreateModal}
              disabled={schoolsList.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs shadow-sm transition active:scale-95 disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              <span>Create School Bundle</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-end gap-2">
          <button
            onClick={() => (activeTab === 'logs' ? refetchLogs() : refetchBundles())}
            className="p-2 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 transition"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${(activeTab === 'logs' ? logsLoading : loading) ? 'animate-spin' : ''}`} />
          </button>
          {activeTab === 'bundles' && (
            <button
              onClick={openCreateModal}
              disabled={schoolsList.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs shadow-sm transition active:scale-95 disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              <span>Create School Bundle</span>
            </button>
          )}
        </div>
      )}

      {/* Standalone Mode Tabs */}
      {!embedded && (
        <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
          <button
            type="button"
            onClick={() => setActiveTab('bundles')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition ${
              activeTab === 'bundles'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Package className="w-4 h-4" />
            <span>Book Bundles ({bundles.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('logs')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition ${
              activeTab === 'logs'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            <History className="w-4 h-4" />
            <span>Bundle Packing &amp; Issue Logs</span>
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

      {activeTab === 'bundles' ? (
        <>
          {/* KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Bundle Templates</span>
                <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                  <Layers className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-extrabold text-slate-900 mt-2">{summary.total_bundles}</div>
              <div className="text-[11px] text-slate-500 mt-1">School &amp; class packages configured</div>
            </div>

            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Bundles Prepared</span>
                <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <Boxes className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-extrabold text-slate-900 mt-2">{summary.total_prepared}</div>
              <div className="text-[11px] text-slate-500 mt-1">Total sets packed from stock</div>
            </div>

            <div className="p-4 rounded-xl bg-white border border-emerald-200/80 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">Bundles Ready</span>
                <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <Package className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-extrabold text-emerald-700 mt-2">{summary.total_remaining}</div>
              <div className="text-[11px] text-slate-500 mt-1">Available to issue to students</div>
            </div>

            <div className="p-4 rounded-xl bg-white border border-purple-200/80 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-purple-700">Issued to Students</span>
                <div className="w-8 h-8 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center">
                  <ShoppingCart className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-extrabold text-purple-700 mt-2">{summary.total_issued}</div>
              <div className="text-[11px] text-slate-500 mt-1">Applied via student rosters</div>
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
                placeholder="Search bundle, code, school..."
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

          {/* Bundles Grid */}
          {bundles.length === 0 ? (
            <div className="p-10 rounded-xl bg-white border border-slate-200 text-center text-xs text-slate-400 space-y-2">
              <div>No School + Class book bundles created yet for this filter.</div>
              <div className="text-[11px]">Click &quot;Create School Bundle&quot; to group books/copies into a package for this school and class.</div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {bundles.map((b) => (
                <div key={b.id} className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 flex flex-col justify-between space-y-3 hover:shadow-md transition">
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[10px] font-mono font-bold text-indigo-600">{b.bundle_code}</div>
                        <h3 className="text-sm font-extrabold text-slate-900 truncate">{b.bundle_name}</h3>
                        <div className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5">
                          <School className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                          <span className="truncate font-semibold text-slate-700">{b.school_name}</span>
                          <span>&bull;</span>
                          <span className="font-bold text-blue-700">{b.class_grade}</span>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-[10px] font-semibold text-slate-400">Kit Price</div>
                        <div className="text-base font-extrabold text-slate-900">₹{parseFloat(b.bundle_price || 0).toFixed(2)}</div>
                      </div>
                    </div>

                    {/* Bundle Counters */}
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="p-2 rounded-lg bg-slate-50 border border-slate-100">
                        <div className="text-[10px] font-semibold text-slate-500">Prepared</div>
                        <div className="text-sm font-extrabold text-slate-900">{b.prepared_qty}</div>
                      </div>
                      <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-100">
                        <div className="text-[10px] font-semibold text-emerald-700">Ready Left</div>
                        <div className="text-sm font-extrabold text-emerald-700">{b.remaining_qty}</div>
                      </div>
                      <div className="p-2 rounded-lg bg-purple-50 border border-purple-100">
                        <div className="text-[10px] font-semibold text-purple-700">Issued</div>
                        <div className="text-sm font-extrabold text-purple-700">{b.issued_qty}</div>
                      </div>
                    </div>

                    {/* Included Items List */}
                    <div className="border-t border-slate-100 pt-2">
                      <div className="text-[10px] font-bold uppercase text-slate-400 mb-1">
                        Included Items ({b.items_json.length})
                      </div>
                      <div className="max-h-28 overflow-y-auto space-y-1 pr-1 text-[11px]">
                        {b.items_json.map((it, idx) => (
                          <div key={`${b.id}-${it.item_code}-${idx}`} className="flex items-center justify-between gap-2 text-slate-700">
                            <span className="truncate">
                              <span className="font-mono text-[10px] text-blue-600 mr-1">{it.item_code}</span>
                              {it.name}
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {it.remaining_qty !== undefined && (
                                <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                  it.remaining_qty > 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'
                                }`}>
                                  {it.remaining_qty} left
                                </span>
                              )}
                              <span className="font-bold text-slate-900">x{it.qty_per_bundle} (₹{(it.price * it.qty_per_bundle).toFixed(0)})</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPackTarget(b);
                        setPackAddQty('10');
                        setPackStaffName(staffUsersList[0]?.name || '');
                      }}
                      className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 font-bold text-xs transition"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Pack More Bundles</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(b)}
                      disabled={deleteBundleMutation.isPending}
                      className="p-1.5 rounded-lg border border-red-200 bg-red-50 text-red-600 hover:bg-red-100 transition disabled:opacity-40"
                      title="Delete Bundle"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        <div className="space-y-4">
          {/* Bundle Logs Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-sm">
              <div className="text-[11px] font-bold uppercase text-slate-500">Total Log Entries</div>
              <div className="text-2xl font-extrabold text-slate-900 mt-1">{logSummary.logs_count || bundleLogs.length}</div>
            </div>
            <div className="p-4 rounded-xl bg-white border border-emerald-200/80 shadow-sm">
              <div className="text-[11px] font-bold uppercase text-emerald-700">Bundles Packed In</div>
              <div className="text-2xl font-extrabold text-emerald-700 mt-1">+{logSummary.total_packed || 0}</div>
            </div>
            <div className="p-4 rounded-xl bg-white border border-indigo-200/80 shadow-sm">
              <div className="text-[11px] font-bold uppercase text-indigo-700">Issued to Students</div>
              <div className="text-2xl font-extrabold text-indigo-700 mt-1">{logSummary.total_issued || 0}</div>
            </div>
            <div className="p-4 rounded-xl bg-white border border-amber-200/80 shadow-sm">
              <div className="text-[11px] font-bold uppercase text-amber-700">Student Reverts</div>
              <div className="text-2xl font-extrabold text-amber-700 mt-1">{logSummary.total_reverted || 0}</div>
            </div>
          </div>

          {/* Bundle Logs Filter Bar */}
          <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-sm flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Search bundle code, student, staff, remarks..."
                className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-xs outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <select
              value={logSchoolFilter}
              onChange={(e) => setLogSchoolFilter(e.target.value)}
              className="px-3 py-2 border border-indigo-200 rounded-lg text-xs bg-indigo-50/40 text-indigo-900 font-semibold outline-none"
            >
              <option value="ALL">All Schools</option>
              {schoolsList.map((s) => (
                <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
              ))}
            </select>

            <select
              value={logActionFilter}
              onChange={(e) => setLogActionFilter(e.target.value)}
              className="px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white font-medium outline-none"
            >
              <option value="ALL">All Actions</option>
              <option value="BUNDLE_CREATED">Bundle Created</option>
              <option value="BUNDLE_PACKED">Bundles Packed</option>
              <option value="STUDENT_ISSUED">Issued to Student</option>
              <option value="STUDENT_REVERTED">Student Reverted</option>
            </select>

            <div className="flex items-center gap-1.5 text-xs">
              <Calendar className="w-4 h-4 text-slate-400" />
              <input
                type="date"
                value={logStartDate}
                onChange={(e) => setLogStartDate(e.target.value)}
                className="px-2 py-1.5 border border-slate-200 rounded-lg text-xs outline-none"
              />
              <span className="text-slate-400">to</span>
              <input
                type="date"
                value={logEndDate}
                onChange={(e) => setLogEndDate(e.target.value)}
                className="px-2 py-1.5 border border-slate-200 rounded-lg text-xs outline-none"
              />
            </div>
          </div>

          {/* Bundle Logs Table */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Date &amp; Time</th>
                    <th className="py-3 px-4">School &amp; Class</th>
                    <th className="py-3 px-4">Bundle</th>
                    <th className="py-3 px-4">Action</th>
                    <th className="py-3 px-4 text-right">Qty Change</th>
                    <th className="py-3 px-4 text-right">Stock Flow</th>
                    <th className="py-3 px-4">Student / Staff</th>
                    <th className="py-3 px-4">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {bundleLogs.length === 0 ? (
                    <tr>
                      <td colSpan="8" className="py-8 text-center text-slate-400">
                        {logsLoading ? 'Loading bundle logs...' : 'No bundle movement logs found for current filters.'}
                      </td>
                    </tr>
                  ) : (
                    bundleLogs.map((log) => {
                      const badge = BUNDLE_LOG_BADGES[log.action_type] || {
                        label: log.action_type,
                        classes: 'bg-slate-100 text-slate-700 border-slate-200'
                      };
                      const delta = parseInt(log.qty_change) || 0;
                      return (
                        <tr key={log.id} className="hover:bg-slate-50/70 transition">
                          <td className="py-3 px-4 text-[11px] text-slate-500 whitespace-nowrap">
                            {formatDateTime(log.created_at || log.createdAt)}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-900">{log.school_name || '-'}</div>
                            <div className="text-[10px] text-indigo-600 font-semibold">{log.class_grade || '-'}</div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-mono font-bold text-blue-600">{log.bundle_code}</div>
                            <div className="text-[11px] text-slate-600">{log.bundle_name}</div>
                          </td>
                          <td className="py-3 px-4">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${badge.classes}`}>
                              {badge.label}
                            </span>
                          </td>
                          <td className={`py-3 px-4 text-right font-extrabold ${delta >= 0 ? 'text-emerald-600' : 'text-indigo-600'}`}>
                            {delta > 0 ? `+${delta}` : delta}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-[11px] text-slate-600">
                            {log.previous_qty ?? '-'} &rarr; <span className="font-bold text-slate-900">{log.new_qty ?? '-'}</span>
                          </td>
                          <td className="py-3 px-4">
                            {log.student_name ? (
                              <div>
                                <div className="font-bold text-slate-800">{log.student_name}</div>
                                <div className="text-[10px] font-mono text-slate-400">{log.student_id || ''}</div>
                              </div>
                            ) : (
                              <span className="text-slate-600 font-medium">{log.staff_name || log.performed_by || '-'}</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-[11px] text-slate-500 max-w-[220px] truncate" title={log.remarks || ''}>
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

      {/* Create School Bundle Modal */}
      {isCreateOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 p-6 max-w-3xl w-full space-y-4 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Package className="w-5 h-5 text-indigo-600" />
                  <span>Create School &amp; Class Book Bundle</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Choose School + Class, check the books/copies to include, and enter how many bundles to pack.
                </p>
              </div>
              <button type="button" onClick={() => setIsCreateOpen(false)} className="p-1 text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-4 overflow-hidden flex-1 flex flex-col">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Target School *</label>
                  <select
                    required
                    value={bundleSchoolId}
                    onChange={(e) => setBundleSchoolId(e.target.value)}
                    className="w-full px-3 py-2 border border-indigo-200 rounded-lg text-xs bg-indigo-50/30 font-semibold outline-none"
                  >
                    {schoolsList.map((s) => (
                      <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Class *</label>
                  <select
                    required
                    value={bundleClassId}
                    onChange={(e) => setBundleClassId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white font-semibold outline-none"
                  >
                    {classesList.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Bundle Name (Optional)</label>
                  <input
                    type="text"
                    value={bundleName}
                    onChange={(e) => setBundleName(e.target.value)}
                    placeholder="Auto e.g. DPS - Class 1 Kit"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs outline-none"
                  />
                </div>
              </div>

              {/* Packing Count & Staff (Deducts from Main Warehouse Inventory) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div>
                  <label className="block text-xs font-bold text-indigo-900 mb-1">How Many Bundles to Pack? *</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={prepareQty}
                    onChange={(e) => setPrepareQty(e.target.value)}
                    className="w-full px-3 py-2 border border-indigo-300 rounded-lg text-xs font-extrabold text-indigo-900 bg-white outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Packed By / Staff</label>
                  <select
                    value={bundleStaffName}
                    onChange={(e) => setBundleStaffName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white font-semibold outline-none"
                  >
                    <option value="">Admin</option>
                    {staffUsersList.map((u) => (
                      <option key={u.id} value={u.name}>{u.name} ({u.role})</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Searchable Book Picker with Qty per Bundle */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={itemSearch}
                    onChange={(e) => setItemSearch(e.target.value)}
                    placeholder="Search books, notebooks, pens to include in bundle..."
                    className="w-full pl-8 pr-3 py-1.5 border border-slate-200 rounded-lg text-xs outline-none"
                  />
                </div>
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showAllClasses}
                    onChange={(e) => setShowAllClasses(e.target.checked)}
                    className="w-3.5 h-3.5 accent-indigo-600 rounded"
                  />
                  <span>Show All Classes Items</span>
                </label>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-hidden flex-1 flex flex-col min-h-[190px]">
                <div className="overflow-y-auto flex-1">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200 sticky top-0">
                      <tr>
                        <th className="py-2 px-3 w-10 text-center">Pick</th>
                        <th className="py-2 px-3">Item / Book</th>
                        <th className="py-2 px-3">Class</th>
                        <th className="py-2 px-3 text-right">Price</th>
                        <th className="py-2 px-3 text-right">Godown Stock</th>
                        <th className="py-2 px-3 text-center w-28">Qty / Bundle</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {pickerItems.length === 0 ? (
                        <tr>
                          <td colSpan="6" className="py-8 text-center text-slate-400">
                            No items found for this filter. Toggle &quot;Show All Classes Items&quot; if needed.
                          </td>
                        </tr>
                      ) : (
                        pickerItems.map((it) => {
                          const isChecked = selectedItemQtys[String(it.id)] !== undefined;
                          const qtyVal = isChecked ? selectedItemQtys[String(it.id)] : '';
                          return (
                            <tr
                              key={it.id}
                              onClick={() => handleToggleItem(it)}
                              className={`cursor-pointer transition ${isChecked ? 'bg-indigo-50/60' : 'hover:bg-slate-50'}`}
                            >
                              <td className="py-2 px-3 text-center" onClick={(e) => e.stopPropagation()}>
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => handleToggleItem(it)}
                                  className="w-4 h-4 accent-indigo-600 rounded cursor-pointer"
                                />
                              </td>
                              <td className="py-2 px-3">
                                <div className="font-semibold text-slate-900">{it.name}</div>
                                <div className="text-[10px] font-mono text-blue-600">{it.item_code} &bull; {it.item_type}</div>
                              </td>
                              <td className="py-2 px-3 text-slate-600">{it.class_grade}</td>
                              <td className="py-2 px-3 text-right font-semibold text-slate-800">₹{parseFloat(it.price || 0).toFixed(2)}</td>
                              <td className="py-2 px-3 text-right font-bold text-emerald-700">{it.stock_qty}</td>
                              <td className="py-2 px-3 text-center" onClick={(e) => e.stopPropagation()}>
                                <input
                                  type="number"
                                  min="1"
                                  disabled={!isChecked}
                                  value={qtyVal}
                                  onChange={(e) => handleItemQtyChange(it.id, e.target.value)}
                                  placeholder="0"
                                  className={`w-20 px-2 py-1 border rounded-md text-xs text-center font-bold outline-none ${
                                    isChecked ? 'border-indigo-400 bg-white text-indigo-900' : 'border-slate-200 bg-slate-100 text-slate-400'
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

                <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    Selected: <strong className="text-indigo-700">{selectedList.length}</strong> items &bull;{' '}
                    1 Bundle Price: <strong className="text-slate-900">₹{singleBundlePrice.toFixed(2)}</strong>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Packing <strong className="text-indigo-700">{parseInt(prepareQty) || 0}</strong> bundles
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setIsCreateOpen(false)} className="px-3.5 py-2 rounded-lg text-xs text-slate-600 hover:bg-slate-100 font-semibold">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createBundleMutation.isPending || selectedList.length === 0}
                  className="px-4 py-2 rounded-lg text-xs font-bold bg-indigo-600 text-white hover:bg-indigo-700 shadow-sm disabled:opacity-50"
                >
                  {createBundleMutation.isPending ? 'Creating Bundle...' : 'Save & Pack Bundles'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Pack More Bundles Modal */}
      {packTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 p-6 max-w-md w-full space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Pack More Bundles</h3>
              <button type="button" onClick={() => setPackTarget(null)} className="p-1 text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
              <div className="font-bold text-slate-900">{packTarget.bundle_name}</div>
              <div className="text-slate-600">{packTarget.school_name} &bull; {packTarget.class_grade}</div>
              <div className="text-emerald-700 font-semibold">Currently Ready: {packTarget.remaining_qty} bundles</div>
            </div>

            <form onSubmit={handlePackMoreSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Additional Bundles to Pack (From Main Warehouse) *</label>
                <input
                  type="number"
                  min="1"
                  required
                  value={packAddQty}
                  onChange={(e) => setPackAddQty(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-bold outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Staff Name (Optional)</label>
                <input
                  type="text"
                  value={packStaffName}
                  onChange={(e) => setPackStaffName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setPackTarget(null)} className="px-3 py-2 rounded-lg text-xs text-slate-600 hover:bg-slate-100">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={prepareMoreMutation.isPending}
                  className="px-4 py-2 rounded-lg text-xs font-bold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {prepareMoreMutation.isPending ? 'Packing...' : 'Pack Bundles'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
