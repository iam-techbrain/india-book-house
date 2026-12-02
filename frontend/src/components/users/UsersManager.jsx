import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  UserCog,
  Plus,
  Edit2,
  Trash2,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Search,
  School,
  Shield,
  X
} from 'lucide-react';
import { usersAPI, schoolsAPI, mastersAPI } from '../../services/api';

// Manage Admin & Staff accounts with School and Class assignments
export default function UsersManager() {
  const queryClient = useQueryClient();

  const [errorMsg, setErrorMsg] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [schoolFilter, setSchoolFilter] = useState('ALL');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    role: 'staff',
    mobile_no: '',
    address: '',
    assigned_school_id: '',
    assigned_class_ids: []
  });

  const { data: users = [], isLoading: loading, refetch: refetchUsers } = useQuery({
    queryKey: ['users'],
    queryFn: async () => {
      const res = await usersAPI.getAll();
      return res.data || [];
    }
  });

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
  const rolesList = [
    { id: 1, name: 'admin' },
    { id: 2, name: 'staff' }
  ];

  const invalidateUserCaches = () => {
    queryClient.invalidateQueries({ queryKey: ['users'] });
    queryClient.invalidateQueries({ queryKey: ['staff-users'] });
  };

  const createMutation = useMutation({
    mutationFn: async (payload) => usersAPI.create(payload),
    onSuccess: (res) => {
      setSuccessMsg(res?.message || 'User created successfully');
      setIsModalOpen(false);
      setEditingUser(null);
      invalidateUserCaches();
    },
    onError: (err) => {
      setErrorMsg(err.message || 'Failed to create user');
    }
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, payload }) => usersAPI.update(id, payload),
    onSuccess: (res) => {
      setSuccessMsg(res?.message || 'User updated successfully');
      setIsModalOpen(false);
      setEditingUser(null);
      invalidateUserCaches();
    },
    onError: (err) => {
      setErrorMsg(err.message || 'Failed to update user');
    }
  });

  const deleteMutation = useMutation({
    mutationFn: async (id) => usersAPI.delete(id),
    onSuccess: () => {
      setSuccessMsg('User deleted successfully');
      invalidateUserCaches();
    },
    onError: (err) => {
      setErrorMsg(err.message || 'Failed to delete user');
    }
  });

  const handleOpenAdd = () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setEditingUser(null);
    setFormData({
      name: '',
      email: '',
      password: '',
      role: 'staff',
      mobile_no: '',
      address: '',
      assigned_school_id: '',
      assigned_class_ids: []
    });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (u) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setEditingUser(u);
    setFormData({
      name: u.name || '',
      email: u.email || '',
      password: '',
      role: u.role || 'staff',
      mobile_no: u.mobile_no || '',
      address: u.address || '',
      assigned_school_id: u.assigned_school_id ? String(u.assigned_school_id) : '',
      assigned_class_ids: Array.isArray(u.assigned_class_ids) ? u.assigned_class_ids.map(Number) : []
    });
    setIsModalOpen(true);
  };

  const handleToggleUserClass = (classId) => {
    const numId = Number(classId);
    setFormData((prev) => {
      const exists = prev.assigned_class_ids.includes(numId);
      const next = exists
        ? prev.assigned_class_ids.filter((id) => id !== numId)
        : [...prev.assigned_class_ids, numId].sort((a, b) => a - b);
      return { ...prev, assigned_class_ids: next };
    });
  };

  const handleSave = (e) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const payload = {
      name: formData.name,
      email: formData.email,
      role: formData.role,
      mobile_no: formData.mobile_no,
      address: formData.address,
      assigned_school_id: formData.assigned_school_id ? parseInt(formData.assigned_school_id) : null,
      assigned_class_ids: formData.assigned_class_ids
    };
    if (formData.password && formData.password.trim() !== '') {
      payload.password = formData.password;
    }

    if (editingUser) {
      updateMutation.mutate({ id: editingUser.id, payload });
    } else {
      createMutation.mutate(payload);
    }
  };

  const handleDelete = (u) => {
    if (!window.confirm(`Are you sure you want to remove user "${u.name}"?`)) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    deleteMutation.mutate(u.id);
  };

  const filteredUsers = users.filter((u) => {
    if (schoolFilter !== 'ALL') {
      if (schoolFilter === 'UNASSIGNED' && u.assigned_school_id) return false;
      if (schoolFilter !== 'UNASSIGNED' && String(u.assigned_school_id) !== String(schoolFilter)) return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const matchName = (u.name || '').toLowerCase().includes(q);
      const matchEmail = (u.email || '').toLowerCase().includes(q);
      const matchSchool = (u.assigned_school_name || '').toLowerCase().includes(q);
      if (!matchName && !matchEmail && !matchSchool) return false;
    }
    return true;
  });

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <UserCog className="w-6 h-6 text-blue-600" />
            <span>Manage Staff &amp; Users</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Create staff logins and assign specific Schools and Classes for field counters and dispatch tracking.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => refetchUsers()}
            className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 transition"
            title="Refresh Users"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            onClick={handleOpenAdd}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs shadow-sm transition active:scale-95"
          >
            <Plus className="w-4 h-4" />
            <span>Add Staff / User</span>
          </button>
        </div>
      </div>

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

      {/* Search & School Filter */}
      <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search name, email, school..."
            className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-xs outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <select
          value={schoolFilter}
          onChange={(e) => setSchoolFilter(e.target.value)}
          className="px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white text-slate-700 font-semibold outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="ALL">All Users ({users.length})</option>
          <option value="UNASSIGNED">Unassigned / All-School Access</option>
          {schoolsList.map((s) => (
            <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
          ))}
        </select>
      </div>

      {/* Users Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">User / Staff Name</th>
                <th className="py-3 px-4">Mobile</th>
                <th className="py-3 px-3">Role</th>
                <th className="py-3 px-4">Assigned School</th>
                <th className="py-3 px-4">Assigned Classes</th>
                <th className="py-3 px-4 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan="6" className="py-8 text-center text-slate-400">
                    No users found.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/80 transition">
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900">{u.name}</div>
                      <div className="text-[11px] text-slate-500">{u.email}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-600">{u.mobile_no || '-'}</td>
                    <td className="py-3 px-3">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        u.role === 'admin'
                          ? 'bg-blue-50 text-blue-700 border border-blue-200'
                          : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      }`}>
                        <Shield className="w-2.5 h-2.5" />
                        <span>{u.role}</span>
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      {u.assigned_school_name ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                          <School className="w-3 h-3" />
                          <span>{u.assigned_school_name}</span>
                        </span>
                      ) : (
                        <span className="text-[11px] font-semibold text-slate-400">All Schools</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      {Array.isArray(u.assigned_class_ids) && u.assigned_class_ids.length > 0 ? (
                        <div className="flex flex-wrap gap-1 max-w-[220px]">
                          {u.assigned_class_ids.map((cid) => {
                            const cls = classesList.find((c) => Number(c.id) === Number(cid));
                            return (
                              <span
                                key={cid}
                                className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-bold"
                              >
                                {cls ? cls.name : `Class ${cid}`}
                              </span>
                            );
                          })}
                        </div>
                      ) : (
                        <span className="text-[11px] font-semibold text-slate-400">All Classes</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          onClick={() => handleOpenEdit(u)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition"
                          title="Edit User & Assignments"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleDelete(u)}
                          disabled={deleteMutation.isPending}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition disabled:opacity-50"
                          title="Delete User"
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

      {/* Add / Edit User Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 p-6 max-w-lg w-full space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                {editingUser ? `Edit User: ${editingUser.name}` : 'Create Staff / User Account'}
              </h3>
              <button type="button" onClick={() => setIsModalOpen(false)} className="p-1 text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="e.g. Raju Kumar"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Role *</label>
                  <select
                    value={formData.role}
                    onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white font-semibold outline-none uppercase"
                  >
                    {rolesList.map((r) => (
                      <option key={r.id} value={r.name}>{r.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Email Address *</label>
                  <input
                    type="email"
                    required
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="staff@indiabookcentre.com"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    {editingUser ? 'New Password (Optional)' : 'Password *'}
                  </label>
                  <input
                    type="password"
                    required={!editingUser}
                    value={formData.password}
                    onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                    placeholder={editingUser ? 'Leave blank to keep current' : 'Enter password'}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Mobile No</label>
                  <input
                    type="text"
                    value={formData.mobile_no}
                    onChange={(e) => setFormData({ ...formData, mobile_no: e.target.value })}
                    placeholder="e.g. 9876543210"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Assign School</label>
                  <select
                    value={formData.assigned_school_id}
                    onChange={(e) => setFormData({ ...formData, assigned_school_id: e.target.value })}
                    className="w-full px-3 py-2 border border-indigo-200 rounded-lg text-xs bg-indigo-50/30 font-semibold outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="">All Schools (Full Access)</option>
                    {schoolsList.map((s) => (
                      <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Assign Classes Checkboxes */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label className="block text-xs font-semibold text-slate-600">
                    Assign Classes (Leave unchecked for All Classes)
                  </label>
                  <div className="flex items-center gap-2 text-[11px] font-bold">
                    {classesList.length > 0 && (
                      <>
                        <button
                          type="button"
                          onClick={() => setFormData((p) => ({ ...p, assigned_class_ids: classesList.map((c) => Number(c.id)) }))}
                          className="text-indigo-600 hover:underline"
                        >
                          Select All
                        </button>
                        <button
                          type="button"
                          onClick={() => setFormData((p) => ({ ...p, assigned_class_ids: [] }))}
                          className="text-slate-500 hover:underline"
                        >
                          Clear
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1.5 max-h-36 overflow-y-auto p-2.5 rounded-xl border border-slate-200 bg-slate-50/70">
                  {classesList.length === 0 ? (
                    <span className="col-span-3 text-[11px] text-slate-400 text-center py-2">
                      No classes found in Master Data
                    </span>
                  ) : (
                    classesList.map((c) => {
                      const checked = formData.assigned_class_ids.includes(Number(c.id));
                      return (
                        <label
                          key={c.id}
                          className={`flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition ${
                            checked
                              ? 'bg-blue-50 border-blue-300 text-blue-800'
                              : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => handleToggleUserClass(c.id)}
                            className="w-3.5 h-3.5 rounded text-blue-600"
                          />
                          <span className="truncate">{c.name}</span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-3 py-2 rounded-lg text-xs text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending || updateMutation.isPending}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 shadow-sm disabled:opacity-50"
                >
                  {editingUser
                    ? (updateMutation.isPending ? 'Updating...' : 'Update User')
                    : (createMutation.isPending ? 'Creating...' : 'Create User')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
