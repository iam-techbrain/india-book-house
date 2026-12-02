import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  BookOpen,
  Plus,
  FileSpreadsheet,
  Download,
  Upload,
  Search,
  Trash2,
  Edit2,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  History,
  PlusCircle,
  Calendar,
  X,
  Printer
} from 'lucide-react';
import { itemsAPI, mastersAPI } from '../../services/api';
import StockHistoryPanel, { formatDateTime } from './StockHistoryPanel';

// Inventory management component for books, notebooks, and stationery
export default function BooksManager() {
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState('list');
  const [errorMsg, setErrorMsg] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);

  // Filters
  const [classFilter, setClassFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [curriculumFilter, setCurriculumFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');

  // TanStack Query for dynamic Master Lookup Tables
  const { data: mastersData } = useQuery({
    queryKey: ['masters-all'],
    queryFn: async () => {
      const res = await mastersAPI.getAll();
      return res.data || {};
    }
  });

  const itemTypesList = mastersData?.item_types || [];
  const classesList = mastersData?.classes || [];
  const subjectsList = mastersData?.subjects || [];
  const publishersList = mastersData?.authors_publishers || [];
  const curriculumsList = mastersData?.curriculums || [];

  // Add / Edit Item Modal State
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [formData, setFormData] = useState({
    item_code: '',
    name: '',
    item_type: '',
    class_id: 1,
    subject: '',
    curriculum: 'NCERT',
    author_publisher: '',
    price: '',
    stock_qty: ''
  });

  // Open modal for creating new item
  const handleOpenAddModal = () => {
    setEditingItem(null);
    setFormData({
      item_code: '',
      name: '',
      item_type: itemTypesList[0]?.name || 'BOOK',
      class_id: classesList[0]?.id || 1,
      subject: '',
      curriculum: curriculumsList[0]?.name || 'NCERT',
      author_publisher: '',
      price: '',
      stock_qty: ''
    });
    setIsAddOpen(true);
  };

  // Open modal for editing existing item
  const handleOpenEditModal = (item) => {
    setEditingItem(item);
    setFormData({
      item_code: item.item_code || '',
      name: item.name || '',
      item_type: item.item_type || (itemTypesList[0]?.name || 'BOOK'),
      class_id: item.class_id || 1,
      subject: item.subject || '',
      curriculum: item.curriculum || (curriculumsList[0]?.name || 'NCERT'),
      author_publisher: item.author_publisher || '',
      price: item.price !== undefined ? item.price : '',
      stock_qty: item.stock_qty !== undefined ? item.stock_qty : ''
    });
    setIsAddOpen(true);
  };

  // Excel Upload Modal
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [uploadFile, setUploadFile] = useState(null);
  const [uploadResult, setUploadResult] = useState(null);

  // Quick Add Stock Modal
  const [addStockTarget, setAddStockTarget] = useState(null);
  const [addStockQty, setAddStockQty] = useState('');
  const [addStockRemarks, setAddStockRemarks] = useState('');

  // Single Item Stock History Modal
  const [historyItemTarget, setHistoryItemTarget] = useState(null);

  // Centered Delete Confirmation & Deletion Blocked Modals
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteBlockedMsg, setDeleteBlockedMsg] = useState(null);

  // TanStack Query for Items (Cached per filter queryKey)
  const { data: items = [], isLoading: loading, refetch: refetchItems } = useQuery({
    queryKey: ['items', { classFilter, typeFilter, curriculumFilter, startDate, endDate, searchQuery: submittedSearch }],
    queryFn: async () => {
      const params = {};
      if (classFilter) params.class_id = classFilter;
      if (typeFilter) params.item_type = typeFilter;
      if (curriculumFilter) params.curriculum = curriculumFilter;
      if (startDate) params.start_date = startDate;
      if (endDate) params.end_date = endDate;
      if (submittedSearch) params.search = submittedSearch;

      const res = await itemsAPI.getAll(params);
      return res.data || [];
    }
  });

  // TanStack Query for Single Item History Modal
  const { data: itemHistoryData, isLoading: historyLoading } = useQuery({
    queryKey: ['item-history', historyItemTarget?.id],
    queryFn: async () => {
      const res = await itemsAPI.getHistory(historyItemTarget.id);
      return res.data || { summary: {}, logs: [] };
    },
    enabled: Boolean(historyItemTarget?.id)
  });

  // Add Item Mutation
  const addItemMutation = useMutation({
    mutationFn: async (newItem) => {
      return await itemsAPI.create(newItem);
    },
    onSuccess: (res) => {
      setSuccessMsg(res?.message || 'Item added successfully');
      setIsAddOpen(false);
      setEditingItem(null);
      queryClient.invalidateQueries({ queryKey: ['items'] });
      queryClient.invalidateQueries({ queryKey: ['school-books-report'] });
      queryClient.invalidateQueries({ queryKey: ['stock-logs'] });
    },
    onError: (err) => {
      setErrorMsg(err.message || 'Failed to add item');
    }
  });

  // Update Item Mutation
  const updateItemMutation = useMutation({
    mutationFn: async ({ id, payload }) => {
      return await itemsAPI.update(id, payload);
    },
    onSuccess: (res) => {
      setSuccessMsg(res?.message || 'Item updated successfully');
      setIsAddOpen(false);
      setEditingItem(null);
      queryClient.invalidateQueries({ queryKey: ['items'] });
      queryClient.invalidateQueries({ queryKey: ['school-books-report'] });
      queryClient.invalidateQueries({ queryKey: ['stock-logs'] });
    },
    onError: (err) => {
      setErrorMsg(err.message || 'Failed to update item');
    }
  });

  // Quick Add Stock Mutation
  const addStockMutation = useMutation({
    mutationFn: async ({ id, add_qty, remarks }) => {
      return await itemsAPI.addStock(id, { add_qty, remarks });
    },
    onSuccess: (res) => {
      setSuccessMsg(res?.message || 'Stock added successfully');
      setAddStockTarget(null);
      setAddStockQty('');
      setAddStockRemarks('');
      queryClient.invalidateQueries({ queryKey: ['items'] });
      queryClient.invalidateQueries({ queryKey: ['school-books-report'] });
      queryClient.invalidateQueries({ queryKey: ['stock-logs'] });
      queryClient.invalidateQueries({ queryKey: ['item-history'] });
    },
    onError: (err) => {
      setErrorMsg(err.message || 'Failed to add stock');
    }
  });

  // Delete Item Mutation
  const deleteItemMutation = useMutation({
    mutationFn: async (id) => {
      return await itemsAPI.delete(id);
    },
    onSuccess: (res) => {
      setErrorMsg(null);
      setDeleteTarget(null);
      setSuccessMsg(res?.message || 'Item deleted successfully');
      queryClient.invalidateQueries({ queryKey: ['items'] });
      queryClient.invalidateQueries({ queryKey: ['school-stock'] });
      queryClient.invalidateQueries({ queryKey: ['school-dispatch-logs'] });
      queryClient.invalidateQueries({ queryKey: ['stock-logs'] });
      queryClient.invalidateQueries({ queryKey: ['school-books-report'] });
    },
    onError: (err) => {
      const msg = err.message || 'Failed to delete item';
      setSuccessMsg(null);
      setDeleteTarget(null);
      setErrorMsg(msg);
      setDeleteBlockedMsg(msg);
    }
  });

  // Excel Upload Mutation
  const uploadExcelMutation = useMutation({
    mutationFn: async (file) => {
      const data = new FormData();
      data.append('file', file);
      return await itemsAPI.uploadExcel(data);
    },
    onSuccess: (res) => {
      setErrorMsg(null);
      setSuccessMsg(res?.message || 'Excel uploaded successfully');
      setUploadResult({
        success: true,
        message: res?.message || 'Excel uploaded successfully',
        data: res?.data || {}
      });
      setUploadFile(null);
      queryClient.invalidateQueries({ queryKey: ['items'] });
      queryClient.invalidateQueries({ queryKey: ['school-books-report'] });
      queryClient.invalidateQueries({ queryKey: ['stock-logs'] });
    },
    onError: (err) => {
      const msg = err.message || 'Excel processing failed';
      setSuccessMsg(null);
      setErrorMsg(msg);
      setUploadResult({
        success: false,
        message: msg,
        data: err?.data || null
      });
    }
  });

  const handleSearch = (e) => {
    e.preventDefault();
    setSubmittedSearch(searchQuery);
  };

  const handleSaveItem = (e) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const payload = {
      ...formData,
      subject: formData.subject || null,
      curriculum: formData.curriculum || 'NCERT',
      author_publisher: formData.author_publisher ? formData.author_publisher.trim() : null,
      price: parseFloat(formData.price) || 0,
      stock_qty: parseInt(formData.stock_qty) || 0
    };

    if (editingItem) {
      updateItemMutation.mutate({ id: editingItem.id, payload });
    } else {
      addItemMutation.mutate(payload);
    }
  };

  const handleDelete = (item) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setDeleteTarget(item);
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    deleteItemMutation.mutate(deleteTarget.id);
  };

  const handleExcelUpload = (e) => {
    e.preventDefault();
    if (!uploadFile) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    uploadExcelMutation.mutate(uploadFile);
  };

  const handlePrintUploadReport = () => {
    if (!uploadResult) return;
    const esc = (val) => String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

    const data = uploadResult.data || {};
    const errRows = Array.isArray(data.errors) ? data.errors : [];
    const masters = data.masters_reference || {};

    const errorTableRows = errRows.map((errItem) => `
      <tr>
        <td>#${esc(errItem.row_number)}</td>
        <td><strong>${esc(errItem.item_code)}</strong><br/><span style="color:#64748b;font-size:11px;">${esc(errItem.item_name)}</span></td>
        <td style="color:#b91c1c;font-weight:bold;">${esc(errItem.field)}</td>
        <td><code>${esc(errItem.value)}</code></td>
        <td>${esc(errItem.reason)}</td>
      </tr>
    `).join('');

    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>Excel Upload Validation Report</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 24px; color: #0f172a; font-size: 13px; }
            h1 { font-size: 18px; margin: 0 0 6px; }
            .sub { color: #475569; margin-bottom: 16px; white-space: pre-line; }
            .grid { display: flex; gap: 12px; margin-bottom: 16px; }
            .card { flex: 1; border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 12px; text-align: center; }
            .card-label { font-size: 11px; color: #64748b; text-transform: uppercase; }
            .card-val { font-size: 20px; font-weight: bold; margin-top: 4px; }
            table { width: 100%; border-collapse: collapse; margin-top: 12px; }
            th, td { border: 1px solid #cbd5e1; padding: 8px; text-align: left; vertical-align: top; }
            th { background: #fee2e2; color: #7f1d1d; font-size: 12px; }
            .masters { margin-top: 18px; padding: 12px; border: 1px solid #cbd5e1; border-radius: 8px; background: #f8fafc; font-size: 12px; line-height: 1.6; }
          </style>
        </head>
        <body>
          <h1>Bulk Excel Upload Validation Report</h1>
          <div class="sub">${esc(uploadResult.message)}</div>
          <div class="grid">
            <div class="card"><div class="card-label">Total Rows</div><div class="card-val">${esc(data.total_rows || 0)}</div></div>
            <div class="card"><div class="card-label">${uploadResult.success ? 'Added' : 'Valid Rows'}</div><div class="card-val">${esc(uploadResult.success ? (data.inserted_count || 0) : (data.valid_count || 0))}</div></div>
            <div class="card"><div class="card-label">${uploadResult.success ? 'Updated' : 'Errors'}</div><div class="card-val">${esc(uploadResult.success ? (data.updated_count || 0) : (data.error_count || 0))}</div></div>
          </div>
          ${errRows.length > 0 ? `
            <table>
              <thead>
                <tr>
                  <th>Row #</th>
                  <th>Item Code / Name</th>
                  <th>Column</th>
                  <th>Excel Value</th>
                  <th>Exact Reason</th>
                </tr>
              </thead>
              <tbody>${errorTableRows}</tbody>
            </table>
          ` : ''}
          ${masters.item_types ? `
            <div class="masters">
              <strong>Allowed Master Data Values:</strong><br/>
              <strong>Item Types:</strong> ${esc((masters.item_types || []).join(', ') || '-')}<br/>
              <strong>Classes:</strong> ${esc((masters.classes || []).join(', ') || '-')}<br/>
              <strong>Subjects:</strong> ${esc((masters.subjects || []).join(', ') || '-')}<br/>
              <strong>Authors / Publishers:</strong> ${esc((masters.authors_publishers || []).join(', ') || '-')}
            </div>
          ` : ''}
        </body>
      </html>
    `;

    const printWin = window.open('', '_blank', 'width=920,height=720');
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
    }, 200);
  };

  const handleAddStockSubmit = (e) => {
    e.preventDefault();
    if (!addStockTarget) return;
    const qty = parseInt(addStockQty);
    if (isNaN(qty) || qty <= 0) {
      setErrorMsg('Please enter a valid positive quantity to add.');
      return;
    }
    setErrorMsg(null);
    setSuccessMsg(null);
    addStockMutation.mutate({
      id: addStockTarget.id,
      add_qty: qty,
      remarks: addStockRemarks
    });
  };

  const totalStock = items.reduce((acc, it) => acc + (parseInt(it.stock_qty) || 0), 0);
  const totalSold = items.reduce((acc, it) => acc + (parseInt(it.sold_qty) || 0), 0);
  const totalDue = items.reduce((acc, it) => acc + (parseInt(it.due_qty) || 0), 0);
  const totalUnits = totalStock + totalSold;
  const totalValuation = items.reduce((acc, it) => acc + ((parseInt(it.stock_qty) || 0) * (parseFloat(it.price) || 0)), 0);

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <BookOpen className="w-6 h-6 text-blue-600" />
            <span>Manage Books & Inventory Items</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Library inventory covering Class 1-12 Books, Copies, Pens & Stationery with Curriculum tracking.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => refetchItems()}
            className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 transition"
            title="Refresh Inventory Cache"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>

          {/* Download Excel Template */}
          <a
            href={itemsAPI.downloadTemplate()}
            download
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-slate-700 bg-white hover:bg-slate-50 text-xs font-semibold shadow-sm transition"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            <span>Template</span>
          </a>

          {/* Upload Excel Button */}
          <button
            onClick={() => {
              setUploadFile(null);
              setUploadResult(null);
              setIsUploadOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-300 text-emerald-800 bg-emerald-50 hover:bg-emerald-100 text-xs font-semibold shadow-sm transition"
          >
            <Upload className="w-3.5 h-3.5 text-emerald-600" />
            <span>Upload Excel</span>
          </button>

          {/* Add Item Button */}
          <button
            onClick={() => handleOpenAddModal()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs shadow-sm transition active:scale-95"
          >
            <Plus className="w-4 h-4" />
            <span>New Book / Item</span>
          </button>
        </div>
      </div>

      {/* View Switcher Tabs: Total Books List vs Stock History vs School-Wise Books Report */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab('list')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold border-b-2 transition ${
            activeTab === 'list'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <BookOpen className="w-4 h-4" />
          <span>Total Books List</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold border-b-2 transition ${
            activeTab === 'history'
              ? 'border-emerald-600 text-emerald-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <History className="w-4 h-4" />
          <span>Stock Addition History</span>
        </button>
      </div>

      {/* Notifications */}
      {successMsg && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}
      {errorMsg && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="whitespace-pre-line">{errorMsg}</span>
        </div>
      )}

      {activeTab === 'history' ? (
        <StockHistoryPanel />
      ) : (
        <>
          {/* Filters and Search Bar */}
          <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-sm flex flex-col lg:flex-row gap-3 items-center justify-between">
            <form onSubmit={handleSearch} className="relative w-full lg:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search code, title, author..."
                className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-xs outline-none focus:ring-2 focus:ring-blue-500"
              />
            </form>

            <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
              {/* Class Filter */}
              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white text-slate-700 font-medium outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">All Classes</option>
                {classesList.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>

              {/* Type Filter */}
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white text-slate-700 font-medium outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">All Item Types</option>
                {itemTypesList.map((t) => (
                  <option key={t.id} value={t.name}>{t.name}</option>
                ))}
              </select>

              {/* Curriculum Filter */}
              <select
                value={curriculumFilter}
                onChange={(e) => setCurriculumFilter(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white text-slate-700 font-medium outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">All Curriculums</option>
                {curriculumsList.map((cur) => (
                  <option key={cur.id} value={cur.name}>{cur.name}</option>
                ))}
              </select>

              {/* Date Range Filter */}
              <div className="flex items-center gap-1.5 text-xs text-slate-600">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="px-2 py-1.5 border border-slate-200 rounded-lg text-xs bg-white outline-none focus:ring-2 focus:ring-blue-500"
                  title="Added From Date"
                />
                <span className="text-slate-400">to</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="px-2 py-1.5 border border-slate-200 rounded-lg text-xs bg-white outline-none focus:ring-2 focus:ring-blue-500"
                  title="Added To Date"
                />
                {(startDate || endDate) && (
                  <button
                    type="button"
                    onClick={() => { setStartDate(''); setEndDate(''); }}
                    className="px-1.5 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50 rounded"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Inventory Stats Pill */}
          <div className="flex flex-wrap gap-5 text-xs font-semibold text-slate-600">
            <div>Titles: <span className="text-slate-900 font-bold">{items.length}</span></div>
            <div>Total Books: <span className="text-slate-900 font-bold">{totalUnits} units</span></div>
            <div>Remaining Stock: <span className="text-emerald-600 font-bold">{totalStock} units</span></div>
            <div>Sold Books: <span className="text-indigo-600 font-bold">{totalSold} units</span></div>
            <div>Due Books: <span className="text-amber-600 font-bold">{totalDue} units</span></div>
            <div>Stock Valuation: <span className="text-blue-600 font-bold">₹{totalValuation.toLocaleString()}</span></div>
          </div>

          {/* Table */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Code</th>
                    <th className="py-3 px-4">Item Name / Title</th>
                    <th className="py-3 px-3">Type</th>
                    <th className="py-3 px-3">Class</th>
                    <th className="py-3 px-3">Subject</th>
                    <th className="py-3 px-3">Curriculum</th>
                    <th className="py-3 px-3 text-right">Price</th>
                    <th className="py-3 px-3 text-right">Total</th>
                    <th className="py-3 px-3 text-right">Remaining</th>
                    <th className="py-3 px-3 text-right">Sold</th>
                    <th className="py-3 px-3 text-right">Due</th>
                    <th className="py-3 px-3">Added On</th>
                    <th className="py-3 px-4 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.length === 0 ? (
                    <tr>
                      <td colSpan="13" className="py-8 text-center text-slate-400">
                        No items found matching the selected filters.
                      </td>
                    </tr>
                  ) : (
                    items.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50/80 transition">
                        <td className="py-3 px-4 font-mono font-bold text-blue-600">{item.item_code}</td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{item.name}</div>
                          {item.author_publisher && (
                            <div className="text-[10px] text-slate-400">{item.author_publisher}</div>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            item.item_type === 'BOOK' ? 'bg-blue-50 text-blue-700 border border-blue-200' :
                            item.item_type === 'COPY' ? 'bg-indigo-50 text-indigo-700 border border-indigo-200' :
                            'bg-amber-50 text-amber-700 border border-amber-200'
                          }`}>
                            {item.item_type}
                          </span>
                        </td>
                        <td className="py-3 px-3 font-medium text-slate-700">{item.class_grade || `Class ${item.class_id}`}</td>
                        <td className="py-3 px-3 text-slate-500">{item.subject || '-'}</td>
                        <td className="py-3 px-3">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200 uppercase">
                            {item.curriculum || 'NCERT'}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-bold text-slate-900">₹{parseFloat(item.price).toFixed(2)}</td>
                        <td className="py-3 px-3 text-right font-bold text-slate-800">{item.total_qty ?? item.stock_qty}</td>
                        <td className="py-3 px-3 text-right">
                          <span className={`font-bold ${item.stock_qty > 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                            {item.stock_qty}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-bold text-indigo-600">{item.sold_qty || 0}</td>
                        <td className="py-3 px-3 text-right">
                          <span className={`font-bold ${(item.due_qty || 0) > 0 ? 'text-amber-600' : 'text-slate-400'}`}>
                            {item.due_qty || 0}
                          </span>
                          {(item.payment_due_qty || 0) > 0 && (
                            <div className="text-[10px] font-semibold text-red-500">
                              {item.payment_due_qty} unpaid
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="text-[11px] font-medium text-slate-700">
                            {formatDateTime(item.createdAt)}
                          </div>
                          {item.updatedAt && item.updatedAt !== item.createdAt && (
                            <div className="text-[10px] text-slate-400">
                              Upd: {formatDateTime(item.updatedAt)}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              onClick={() => {
                                setAddStockTarget(item);
                                setAddStockQty('');
                                setAddStockRemarks('');
                              }}
                              className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 transition"
                              title="Add More Stock (+)"
                            >
                              <PlusCircle className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => setHistoryItemTarget(item)}
                              className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50 transition"
                              title="View Stock Addition History"
                            >
                              <History className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleOpenEditModal(item)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition"
                              title="Edit Item"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDelete(item)}
                              disabled={deleteItemMutation.isPending}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition disabled:opacity-50"
                              title="Delete"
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
        </>
      )}

      {/* Add / Edit Item Modal */}
      {isAddOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 p-6 max-w-md w-full space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              {editingItem ? `Edit Item (${editingItem.item_code})` : 'Add New Inventory Item'}
            </h3>
            <form onSubmit={handleSaveItem} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Item Code *</label>
                  <input
                    type="text"
                    required
                    value={formData.item_code}
                    onChange={(e) => setFormData({ ...formData, item_code: e.target.value })}
                    placeholder="e.g. 0005, 5542 or BK-01"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs outline-none uppercase font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Item Type *</label>
                  <select
                    value={formData.item_type}
                    onChange={(e) => setFormData({ ...formData, item_type: e.target.value })}
                    required
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white outline-none font-semibold text-slate-800"
                  >
                    {itemTypesList.length === 0 ? (
                      <option value="">No Item Types found in Master</option>
                    ) : (
                      itemTypesList.map((t) => (
                        <option key={t.id} value={t.name}>
                          {t.name}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Item Name / Title *</label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="e.g. Rimjhim (Hindi) or 4-Line Notebook"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Class *</label>
                  <select
                    value={formData.class_id}
                    onChange={(e) => setFormData({ ...formData, class_id: parseInt(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white outline-none"
                    required
                  >
                    {classesList.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Subject (Optional)</label>
                  <select
                    value={formData.subject}
                    onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white outline-none"
                  >
                    <option value="">-- None / No Subject (Optional) --</option>
                    {subjectsList.map((s) => (
                      <option key={s.id} value={s.name}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Price (₹) *</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    placeholder="0.00"
                    value={formData.price}
                    onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Stock Qty *</label>
                  <input
                    type="number"
                    required
                    placeholder="0"
                    value={formData.stock_qty}
                    onChange={(e) => setFormData({ ...formData, stock_qty: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs outline-none"
                  />
                </div>
              </div>

              {/* Curriculum and Author / Publisher */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Curriculum <span className="text-red-500">*</span>
                  </label>
                  <select
                    required
                    value={formData.curriculum}
                    onChange={(e) => setFormData({ ...formData, curriculum: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white outline-none font-medium text-slate-800"
                  >
                    {curriculumsList.length === 0 ? (
                      <option value="NCERT">NCERT</option>
                    ) : (
                      curriculumsList.map((cur) => (
                        <option key={cur.id} value={cur.name}>
                          {cur.name}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Author / Publisher (Optional)
                  </label>
                  <select
                    value={formData.author_publisher}
                    onChange={(e) => setFormData({ ...formData, author_publisher: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white outline-none font-medium text-slate-800"
                  >
                    <option value="">-- None / No Publisher (Optional) --</option>
                    {publishersList.map((p) => (
                      <option key={p.id} value={p.name}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => {
                    setIsAddOpen(false);
                    setEditingItem(null);
                  }}
                  className="px-3 py-2 rounded-lg text-xs text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={addItemMutation.isPending || updateItemMutation.isPending}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 shadow-sm disabled:opacity-50"
                >
                  {editingItem
                    ? (updateItemMutation.isPending ? 'Updating...' : 'Update Item')
                    : (addItemMutation.isPending ? 'Saving...' : 'Save Item')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Excel Upload Modal */}
      {isUploadOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className={`bg-white rounded-2xl shadow-xl border border-slate-200 p-6 w-full max-h-[90vh] overflow-y-auto space-y-4 ${
            uploadResult?.data?.errors?.length > 0 ? 'max-w-3xl' : 'max-w-lg'
          }`}>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
                <span>Bulk Excel Upload (Main Warehouse)</span>
              </h3>
              <button
                type="button"
                onClick={() => {
                  setIsUploadOpen(false);
                  setUploadResult(null);
                  setUploadFile(null);
                }}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1">
              <div>
                <span className="font-bold text-slate-800">Columns:</span> Item Code, Item Name, Item Type, Class ID, Subject, Author / Publisher, Price, Stock Qty, Curriculum
              </div>
              <div className="text-[11px] text-indigo-700 font-semibold">
                Strict Validation: <strong>Item Type</strong>, <strong>Class ID</strong>, <strong>Subject</strong>, and <strong>Author / Publisher</strong> must match Master Data — if any value mismatches, upload will be blocked and a detailed error report will be displayed.
              </div>
            </div>

            <form onSubmit={handleExcelUpload} className="space-y-4">
              <div className="border-2 border-dashed border-slate-300 rounded-xl p-5 text-center hover:border-blue-500 transition cursor-pointer">
                <input
                  type="file"
                  accept=".xlsx, .xls"
                  required
                  onChange={(e) => {
                    setUploadFile(e.target.files[0]);
                    setUploadResult(null);
                  }}
                  className="w-full text-xs text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
                />
                <p className="text-[11px] text-slate-400 mt-2">
                  Only .xlsx or .xls files &bull; <strong>Max 500 rows per upload</strong> (Download latest Template first)
                </p>
              </div>

              {/* Validation / Upload Result Section */}
              {uploadResult && (
                <div className={`rounded-xl border p-4 space-y-3 ${
                  uploadResult.success
                    ? 'bg-emerald-50 border-emerald-200'
                    : 'bg-red-50 border-red-200'
                }`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      {uploadResult.success ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                      )}
                      <div className="text-xs font-bold text-slate-900 whitespace-pre-line break-words">
                        {uploadResult.message}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handlePrintUploadReport}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold shrink-0 transition"
                      title="Print Full Validation Report"
                    >
                      <Printer className="w-3.5 h-3.5 text-slate-600" />
                      <span>Print Report</span>
                    </button>
                  </div>

                  {uploadResult.data && (
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="p-2 rounded-lg bg-white border border-slate-200">
                        <div className="text-[10px] font-semibold text-slate-500">Total Rows</div>
                        <div className="text-sm font-extrabold text-slate-900">{uploadResult.data.total_rows || 0}</div>
                      </div>
                      {uploadResult.success ? (
                        <>
                          <div className="p-2 rounded-lg bg-white border border-emerald-200">
                            <div className="text-[10px] font-semibold text-emerald-700">Added</div>
                            <div className="text-sm font-extrabold text-emerald-700">{uploadResult.data.inserted_count || 0}</div>
                          </div>
                          <div className="p-2 rounded-lg bg-white border border-blue-200">
                            <div className="text-[10px] font-semibold text-blue-700">Updated</div>
                            <div className="text-sm font-extrabold text-blue-700">{uploadResult.data.updated_count || 0}</div>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="p-2 rounded-lg bg-white border border-emerald-200">
                            <div className="text-[10px] font-semibold text-emerald-700">Valid Rows</div>
                            <div className="text-sm font-extrabold text-emerald-700">{uploadResult.data.valid_count || 0}</div>
                          </div>
                          <div className="p-2 rounded-lg bg-white border border-red-200">
                            <div className="text-[10px] font-semibold text-red-700">Mismatches / Errors</div>
                            <div className="text-sm font-extrabold text-red-700">{uploadResult.data.error_count || 0}</div>
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {!uploadResult.success && Array.isArray(uploadResult.data?.errors) && uploadResult.data.errors.length > 0 && (
                    <div className="space-y-3">
                      <div className="max-h-72 overflow-y-auto rounded-lg border border-red-200 bg-white">
                        <table className="w-full text-left text-[11px]">
                          <thead className="bg-red-100/70 text-red-900 font-bold sticky top-0">
                            <tr>
                              <th className="py-2 px-2.5">Row</th>
                              <th className="py-2 px-2.5">Item Code / Name</th>
                              <th className="py-2 px-2.5">Column</th>
                              <th className="py-2 px-2.5">Excel Value</th>
                              <th className="py-2 px-2.5">Reason (Why Failed)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-red-100">
                            {uploadResult.data.errors.map((errItem, idx) => (
                              <tr key={`${errItem.row_number}-${errItem.field}-${idx}`} className="hover:bg-red-50/40">
                                <td className="py-1.5 px-2.5 font-mono font-bold text-slate-700">#{errItem.row_number}</td>
                                <td className="py-1.5 px-2.5">
                                  <div className="font-mono font-semibold text-slate-900">{errItem.item_code}</div>
                                  <div className="text-[10px] text-slate-500 break-words">{errItem.item_name}</div>
                                </td>
                                <td className="py-1.5 px-2.5 font-bold text-red-700">{errItem.field}</td>
                                <td className="py-1.5 px-2.5 font-mono text-slate-800">{errItem.value}</td>
                                <td className="py-1.5 px-2.5 text-red-800">{errItem.reason}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {uploadResult.data.masters_reference && (
                        <div className="p-2.5 rounded-lg bg-white border border-slate-200 text-[10px] text-slate-600 space-y-1">
                          <div className="font-bold text-slate-800">Allowed Master Data Values:</div>
                          <div><strong>Item Types:</strong> {(uploadResult.data.masters_reference.item_types || []).join(', ') || '-'}</div>
                          <div><strong>Classes:</strong> {(uploadResult.data.masters_reference.classes || []).join(', ') || '-'}</div>
                          <div><strong>Subjects:</strong> {(uploadResult.data.masters_reference.subjects || []).join(', ') || '-'}</div>
                          <div><strong>Authors / Publishers:</strong> {(uploadResult.data.masters_reference.authors_publishers || []).join(', ') || '-'}</div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsUploadOpen(false);
                    setUploadResult(null);
                    setUploadFile(null);
                  }}
                  className="px-3 py-2 rounded-lg text-xs text-slate-600 hover:bg-slate-100 font-medium"
                >
                  {uploadResult?.success ? 'Done / Close' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={uploadExcelMutation.isPending || !uploadFile}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm disabled:opacity-50"
                >
                  {uploadExcelMutation.isPending ? 'Validating & Processing...' : 'Upload & Process'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Add Stock (+) Modal */}
      {addStockTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 p-6 max-w-md w-full space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <PlusCircle className="w-5 h-5 text-emerald-600" />
                <span>Add More Stock</span>
              </h3>
              <button
                type="button"
                onClick={() => setAddStockTarget(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
              <div className="font-bold text-slate-900">{addStockTarget.name}</div>
              <div className="text-slate-500">
                Code: <span className="font-mono font-bold text-blue-600">{addStockTarget.item_code}</span>
                {' '}&bull; Current Remaining Stock:{' '}
                <span className="font-bold text-emerald-600">{addStockTarget.stock_qty}</span>
              </div>
            </div>

            <form onSubmit={handleAddStockSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Quantity to Add (+) *
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  autoFocus
                  value={addStockQty}
                  onChange={(e) => setAddStockQty(e.target.value)}
                  placeholder="e.g. 50"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs outline-none focus:ring-2 focus:ring-emerald-500 font-bold"
                />
                {parseInt(addStockQty) > 0 && (
                  <p className="text-[11px] text-emerald-700 font-semibold mt-1">
                    New Stock After Adding: {addStockTarget.stock_qty} + {parseInt(addStockQty)} ={' '}
                    <span className="font-extrabold">{(parseInt(addStockTarget.stock_qty) || 0) + parseInt(addStockQty)}</span>
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Remarks / Invoice Note (Optional)
                </label>
                <input
                  type="text"
                  value={addStockRemarks}
                  onChange={(e) => setAddStockRemarks(e.target.value)}
                  placeholder="e.g. New lot from NCERT / Bill #105"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddStockTarget(null)}
                  className="px-3 py-2 rounded-lg text-xs text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={addStockMutation.isPending}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm disabled:opacity-50"
                >
                  {addStockMutation.isPending ? 'Adding...' : 'Add Stock'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Single Item Stock History Modal */}
      {historyItemTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 p-6 max-w-2xl w-full space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <History className="w-5 h-5 text-indigo-600" />
                  <span>Stock History: {historyItemTarget.name}</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Code: <span className="font-mono font-bold text-blue-600">{historyItemTarget.item_code}</span>
                  {' '}&bull; Current Remaining: <strong className="text-emerald-600">{historyItemTarget.stock_qty}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryItemTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {itemHistoryData?.summary && (
              <div className="grid grid-cols-3 gap-3 text-center text-xs">
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-100">
                  <div className="text-[10px] font-bold uppercase text-emerald-700">Total Added</div>
                  <div className="text-base font-extrabold text-emerald-800">+{itemHistoryData.summary.total_added || 0}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-100">
                  <div className="text-[10px] font-bold uppercase text-indigo-700">Total Deducted</div>
                  <div className="text-base font-extrabold text-indigo-800">-{itemHistoryData.summary.total_deducted || 0}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Entries</div>
                  <div className="text-base font-extrabold text-slate-900">{itemHistoryData.summary.entries_count || 0}</div>
                </div>
              </div>
            )}

            <div className="overflow-y-auto flex-1 border border-slate-200 rounded-xl">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200 sticky top-0">
                  <tr>
                    <th className="py-2.5 px-3">Date & Time</th>
                    <th className="py-2.5 px-3">Action</th>
                    <th className="py-2.5 px-3 text-right">Change</th>
                    <th className="py-2.5 px-3 text-center">Stock</th>
                    <th className="py-2.5 px-3">By</th>
                    <th className="py-2.5 px-3">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {historyLoading ? (
                    <tr>
                      <td colSpan="6" className="py-6 text-center text-slate-400">Loading history...</td>
                    </tr>
                  ) : (itemHistoryData?.logs || []).length === 0 ? (
                    <tr>
                      <td colSpan="6" className="py-6 text-center text-slate-400">
                        No stock logs recorded for this item yet (new additions from now on will appear here).
                      </td>
                    </tr>
                  ) : (
                    itemHistoryData.logs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 whitespace-nowrap text-slate-600">{formatDateTime(log.createdAt)}</td>
                        <td className="py-2.5 px-3 font-semibold text-slate-800">{log.action_type}</td>
                        <td className="py-2.5 px-3 text-right font-extrabold">
                          <span className={log.qty_change > 0 ? 'text-emerald-600' : 'text-red-600'}>
                            {log.qty_change > 0 ? `+${log.qty_change}` : log.qty_change}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono text-slate-700">
                          {log.previous_stock} &rarr; <strong>{log.new_stock}</strong>
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">{log.performed_by || 'Admin'}</td>
                        <td className="py-2.5 px-3 text-slate-500">{log.remarks || '-'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Centered Yes / No Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 p-6 max-w-md w-full space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-red-50 border border-red-200 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5 text-red-600" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-slate-900">Delete Item?</h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Are you sure you want to delete <strong className="text-slate-900">&quot;{deleteTarget.name}&quot;</strong>{' '}
                  (<span className="font-mono font-semibold text-blue-700">{deleteTarget.item_code}</span>) from inventory?
                </p>
                {deleteTarget.stock_qty > 0 && (
                  <p className="text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 mt-2">
                    Note: {deleteTarget.stock_qty} unit(s) currently remain in warehouse stock.
                  </p>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={deleteItemMutation.isPending}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition disabled:opacity-50"
              >
                No
              </button>
              <button
                type="button"
                disabled={deleteItemMutation.isPending}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold shadow-sm transition disabled:opacity-50"
              >
                {deleteItemMutation.isPending ? 'Deleting...' : 'Yes, Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Centered Deletion Blocked Alert Modal */}
      {deleteBlockedMsg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl border border-red-200 p-6 max-w-md w-full space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-red-50 border border-red-200 flex items-center justify-center shrink-0">
                <AlertCircle className="w-5 h-5 text-red-600" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-base font-bold text-red-900">Cannot Delete Item</h3>
                <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                  {deleteBlockedMsg}
                </p>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setDeleteBlockedMsg(null)}
                className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
