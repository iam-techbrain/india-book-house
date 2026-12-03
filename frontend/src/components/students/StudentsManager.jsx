import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  GraduationCap,
  Search,
  CheckCircle2,
  AlertCircle,
  Plus,
  Package,
  Save,
  X,
  Ban,
  RefreshCw,
  Upload,
  Download,
  FileSpreadsheet,
  Eye,
  BookOpen,
  School,
  Trash2,
  List,
  Receipt,
  Edit2,
  AlertTriangle,
  Clock,
  Check,
  Minus
} from 'lucide-react';
import { studentsAPI, schoolsAPI, mastersAPI, bundlesAPI } from '../../services/api';
import StudentBillModal from './StudentBillModal';

// Canonical 3-state status helper for student bundle/checklist items
function getItemStatus(it) {
  if (!it) return 'PENDING';
  const explicit = (it.item_status || '').toString().trim().toUpperCase();
  if (explicit === 'ISSUED' || explicit === 'DECLINED' || explicit === 'PENDING') return explicit;
  const legacy = (it.status || '').toString().trim().toUpperCase();
  if (legacy === 'YES' || legacy === 'ISSUED' || it.purchased === true) return 'ISSUED';
  if (legacy === 'DECLINED') return 'DECLINED';
  return 'PENDING';
}

function applyStatusToItem(it, nextStatus, duePaid = false) {
  const price = parseFloat(it.price) || 0;
  const qty = Math.max(1, parseInt(it.qty) || 1);
  const isIssued = nextStatus === 'ISSUED';
  const isDeclined = nextStatus === 'DECLINED';
  const isDuePaid = nextStatus === 'PENDING' && Boolean(duePaid);
  return {
    ...it,
    purchased: isIssued,
    due_paid: isDuePaid,
    item_status: nextStatus,
    status: isIssued ? 'YES' : (isDeclined ? 'DECLINED' : 'NO'),
    reason: isIssued ? 'Issued' : (isDeclined ? 'Not Taken (Declined)' : (isDuePaid ? 'Due (Advance Paid)' : 'Due (Pending Delivery)')),
    subtotal: (isIssued || isDuePaid) ? (price * qty) : 0
  };
}

function getBundleStatusEntry(val) {
  if (!val) return { item_status: 'ISSUED', due_paid: false };
  if (typeof val === 'string') return { item_status: val, due_paid: false };
  return {
    item_status: val.item_status || 'ISSUED',
    due_paid: (val.item_status || 'ISSUED') === 'PENDING' && Boolean(val.due_paid)
  };
}

export default function StudentsManager() {
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState('checklist');

  // School-Wise Student List Filters
  const [listSchoolId, setListSchoolId] = useState('ALL');
  const [listClassId, setListClassId] = useState('');
  const [listSectionId, setListSectionId] = useState('');
  const [listPaymentStatus, setListPaymentStatus] = useState('');
  const [listSearch, setListSearch] = useState('');

  // Active form filter selections
  const [schoolId, setSchoolId] = useState('');
  const [classId, setClassId] = useState(1);
  const [sectionId, setSectionId] = useState('');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [hasSearched, setHasSearched] = useState(false);

  // Applied filters triggered explicitly by the Search button
  const [appliedFilters, setAppliedFilters] = useState({
    schoolId: '',
    classId: 1,
    sectionId: '',
    paymentStatus: ''
  });

  // Debounced auto-save timers & saving indicator state per student
  const saveTimeoutsRef = useRef({});
  const [savingStatus, setSavingStatus] = useState({});

  // Inline table edits for Concession & Paid Amount: { [studentId]: { concession, paid_amount, isDirty: boolean } }
  const [rowEdits, setRowEdits] = useState({});
  const [savingRows, setSavingRows] = useState({});

  // TanStack Query for dynamic Master Lookup Tables
  const { data: mastersData } = useQuery({
    queryKey: ['masters-all'],
    queryFn: async () => {
      const res = await mastersAPI.getAll();
      return res.data || {};
    }
  });
  const classesList = mastersData?.classes || [];

  const [errorMsg, setErrorMsg] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);

  // Details & Concessions Modal State
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [checklistItems, setChecklistItems] = useState([]);
  const [concession, setConcession] = useState(0);
  const [concessionReason, setConcessionReason] = useState('');
  const [paidAmount, setPaidAmount] = useState(0);
  const [billStudent, setBillStudent] = useState(null);

  // Edit Student Modal State
  const [editingStudent, setEditingStudent] = useState(null);
  const [editStudentForm, setEditStudentForm] = useState({
    student_id: '',
    student_name: '',
    father_name: '',
    email: '',
    school_id: '',
    class_id: 1,
    section_id: 1,
    remarks: ''
  });

  // Register Student Modal
  const [isRegisterOpen, setIsRegisterOpen] = useState(false);
  const [registerForm, setRegisterForm] = useState({
    student_id: '',
    student_name: '',
    father_name: '',
    email: '',
    auto_check_all: false,
    bundle_id: '',
    item_statuses: {}
  });

  // Assign Bundle & Per-Book Status Modal State
  const [bundleModalStudent, setBundleModalStudent] = useState(null);
  const [bundleModalBundleId, setBundleModalBundleId] = useState('');
  const [bundleItemStatuses, setBundleItemStatuses] = useState({});

  // Excel Roster Upload State
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [uploadSchoolId, setUploadSchoolId] = useState('');
  const [uploadFile, setUploadFile] = useState(null);
  const [uploadStatus, setUploadStatus] = useState(null);

  // Current logged-in user (used for assigned school & class filtering)
  const loggedUser = useMemo(() => {
    try {
      const raw = localStorage.getItem('ibh_user');
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }, []);

  // TanStack Query for Schools Dropdown (Cached)
  const { data: allSchools = [] } = useQuery({
    queryKey: ['schools'],
    queryFn: async () => {
      const res = await schoolsAPI.getAll();
      return res.data || [];
    }
  });

  // Restrict schools for non-admin staff when assigned_school_id is set
  const schools = useMemo(() => {
    if (loggedUser && loggedUser.role !== 'admin' && loggedUser.assigned_school_id) {
      const assignedOnly = allSchools.filter((s) => Number(s.id) === Number(loggedUser.assigned_school_id));
      if (assignedOnly.length > 0) return assignedOnly;
    }
    return allSchools;
  }, [allSchools, loggedUser]);

  // Set default school when schools list is loaded
  useEffect(() => {
    if (schools.length > 0) {
      const preferredSchool = (loggedUser?.assigned_school_id &&
        schools.find((s) => Number(s.id) === Number(loggedUser.assigned_school_id))) || schools[0];
      const isValidCurrentSchool = schools.some((s) => s.id === Number(schoolId));
      if (!schoolId || !isValidCurrentSchool) {
        setSchoolId(preferredSchool.id);
        setAppliedFilters((prev) => ({ ...prev, schoolId: preferredSchool.id }));
      }
      const isValidUploadSchool = schools.some((s) => s.id === Number(uploadSchoolId));
      if (!uploadSchoolId || !isValidUploadSchool) {
        setUploadSchoolId(String(preferredSchool.id));
      }
      if (loggedUser && loggedUser.role !== 'admin' && loggedUser.assigned_school_id) {
        setListSchoolId(String(loggedUser.assigned_school_id));
      }
    }
  }, [schools, schoolId, uploadSchoolId, loggedUser]);

  // Current selected school object for curriculum & board auto-detection
  const currentSchool = schools.find((s) => s.id === Number(schoolId)) || schools[0];

  // Available classes: universal across schools, scoped for non-admin staff if assigned_class_ids is set
  const availableClassesList = useMemo(() => {
    let list = classesList;
    if (loggedUser && loggedUser.role !== 'admin' && Array.isArray(loggedUser.assigned_class_ids) && loggedUser.assigned_class_ids.length > 0) {
      const userClassSet = new Set(loggedUser.assigned_class_ids.map(Number));
      const userFiltered = list.filter((c) => userClassSet.has(Number(c.class_number || c.id)));
      if (userFiltered.length > 0) list = userFiltered;
    }
    return list;
  }, [classesList, loggedUser]);

  // Ensure selected classId stays valid within availableClassesList
  useEffect(() => {
    if (availableClassesList.length > 0) {
      const exists = availableClassesList.some((c) => Number(c.class_number || c.id) === Number(classId));
      if (!exists) {
        const firstCid = Number(availableClassesList[0].class_number || availableClassesList[0].id);
        setClassId(firstCid);
      }
    }
  }, [availableClassesList, classId]);

  // TanStack Query for Student Roster using appliedFilters
  const {
    data: rosterData,
    isLoading: loading,
    refetch: refetchRoster
  } = useQuery({
    queryKey: [
      'students-roster',
      appliedFilters.schoolId,
      appliedFilters.classId,
      appliedFilters.sectionId,
      appliedFilters.paymentStatus
    ],
    queryFn: async () => {
      const params = {
        school_id: appliedFilters.schoolId,
        class_id: appliedFilters.classId,
        section_id: appliedFilters.sectionId
      };
      if (appliedFilters.paymentStatus) params.payment_status = appliedFilters.paymentStatus;

      const res = await studentsAPI.getRoster(params);
      return res.data || null;
    },
    enabled: hasSearched && Boolean(appliedFilters.schoolId)
  });

  // TanStack Query for School-Wise Student List across all classes/sections
  const {
    data: schoolListData,
    isLoading: schoolListLoading,
    refetch: refetchSchoolList
  } = useQuery({
    queryKey: ['students-school-list', { listSchoolId, listClassId, listSectionId, listPaymentStatus, listSearch }],
    queryFn: async () => {
      const params = {};
      if (listSchoolId && listSchoolId !== 'ALL') params.school_id = listSchoolId;
      if (listClassId) params.class_id = listClassId;
      if (listSectionId) params.section_id = listSectionId;
      if (listPaymentStatus) params.payment_status = listPaymentStatus;
      if (listSearch.trim()) params.search = listSearch.trim();
      const res = await studentsAPI.getSchoolList(params);
      return res.data || { summary: {}, students: [] };
    },
    enabled: activeTab === 'school-list'
  });

  // Query active School + Class Book Bundles for quick student assignment
  const { data: bundlesListData } = useQuery({
    queryKey: ['book-bundles', 'student-picker'],
    queryFn: async () => {
      const res = await bundlesAPI.getAll({});
      return res.data?.bundles || [];
    }
  });
  const allActiveBundles = bundlesListData || [];

  const getBundlesForStudent = (sid, cid) =>
    allActiveBundles.filter(
      (b) => Number(b.school_id) === Number(sid) && Number(b.class_id) === Number(cid) && b.status === 'ACTIVE'
    );

  // Apply Bundle directly onto an enrolled student (with optional per-book 3-state statuses)
  const applyBundleMutation = useMutation({
    mutationFn: async ({ bundleId, studentId, itemStatuses }) =>
      bundlesAPI.applyToStudent(bundleId, {
        student_id: studentId,
        ...(itemStatuses ? { item_statuses: itemStatuses } : {})
      }),
    onSuccess: (res) => {
      setErrorMsg(null);
      setSuccessMsg(res?.message || 'Book bundle assigned to student');
      setBundleModalStudent(null);
      queryClient.invalidateQueries({ queryKey: ['students-roster'] });
      queryClient.invalidateQueries({ queryKey: ['students-school-list'] });
      queryClient.invalidateQueries({ queryKey: ['book-bundles'] });
      queryClient.invalidateQueries({ queryKey: ['school-stock'] });
      queryClient.invalidateQueries({ queryKey: ['school-dispatch-logs'] });
      queryClient.invalidateQueries({ queryKey: ['school-books-report'] });
      queryClient.invalidateQueries({ queryKey: ['student-bundle-books-report'] });
      queryClient.invalidateQueries({ queryKey: ['items'] });
    },
    onError: (err) => {
      setErrorMsg(err.message || 'Failed to apply bundle to student');
    }
  });

  // Build initial per-book 3-state map for a bundle & optional existing student items
  const buildDefaultBundleStatuses = (bundle, existingItems = [], preserveStudentBundleId = null) => {
    const map = {};
    if (!bundle) return map;
    const existingByCode = new Map();
    if (preserveStudentBundleId && Number(preserveStudentBundleId) === Number(bundle.id)) {
      (existingItems || []).forEach((it) => {
        const c = (it.code || it.item_code || '').toString().trim().toUpperCase();
        if (c) {
          const st = getItemStatus(it);
          existingByCode.set(c, { item_status: st, due_paid: st === 'PENDING' && Boolean(it.due_paid) });
        }
      });
    }
    const items = bundle.items_json || bundle.items || [];
    items.forEach((bItem) => {
      const code = (bItem.item_code || bItem.code || '').toString().trim().toUpperCase();
      if (!code) return;
      if (existingByCode.has(code)) {
        map[code] = existingByCode.get(code);
        return;
      }
      const qtyPer = Math.max(1, parseInt(bItem.qty_per_bundle) || 1);
      const hasPacked = (parseInt(bItem.prepared_qty) || 0) > 0;
      const rem = parseInt(bItem.remaining_qty) || 0;
      map[code] = {
        item_status: (hasPacked && rem < qtyPer) ? 'PENDING' : 'ISSUED',
        due_paid: false
      };
    });
    return map;
  };

  const openAssignBundleModal = (student) => {
    const matching = getBundlesForStudent(student.school_id, student.class_id);
    if (matching.length === 0) {
      setErrorMsg('No active book bundle found for this school and class. Please create one in Manage School -> Bundles first.');
      return;
    }
    const preferred = (student.bundle_id && matching.find((b) => Number(b.id) === Number(student.bundle_id)))
      || matching.find((b) => (parseInt(b.remaining_qty) || 0) > 0)
      || matching[0];
    let existingItems = student.items_checklist || [];
    if (typeof existingItems === 'string') {
      try { existingItems = JSON.parse(existingItems); } catch (e) { existingItems = []; }
    }
    setBundleModalStudent(student);
    setBundleModalBundleId(String(preferred.id));
    setBundleItemStatuses(buildDefaultBundleStatuses(preferred, existingItems, student.bundle_id));
  };

  // Delete Student Mutation (restores purchased book stock automatically on backend)
  const deleteStudentMutation = useMutation({
    mutationFn: async (id) => studentsAPI.delete(id),
    onSuccess: (res) => {
      setSuccessMsg(res?.message || 'Student deleted successfully and book stock restored');
      queryClient.invalidateQueries({ queryKey: ['students-roster'] });
      queryClient.invalidateQueries({ queryKey: ['students-school-list'] });
      queryClient.invalidateQueries({ queryKey: ['schools'] });
      queryClient.invalidateQueries({ queryKey: ['items'] });
      queryClient.invalidateQueries({ queryKey: ['school-books-report'] });
      queryClient.invalidateQueries({ queryKey: ['stock-logs'] });
      queryClient.invalidateQueries({ queryKey: ['school-stock'] });
      queryClient.invalidateQueries({ queryKey: ['school-dispatch-logs'] });
      queryClient.invalidateQueries({ queryKey: ['book-bundles'] });
    },
    onError: (err) => {
      setErrorMsg(err.message || 'Failed to delete student');
    }
  });

  const handleDeleteStudent = (student) => {
    if (!window.confirm(`Are you sure you want to delete "${student.student_name}" (${student.student_id})? Any purchased books will be restored to stock.`)) {
      return;
    }
    setErrorMsg(null);
    setSuccessMsg(null);
    deleteStudentMutation.mutate(student.id);
  };

  // Handle explicit Search / Filter button click in the top filter bar
  const handleApplyFilter = (e) => {
    if (e) e.preventDefault();
    setHasSearched(true);
    setAppliedFilters({
      schoolId: Number(schoolId),
      classId: Number(classId),
      sectionId: sectionId ? Number(sectionId) : '',
      paymentStatus: paymentStatusFilter
    });
  };

  // TanStack Mutation for Updating Student Checklist via Details modal
  const updateChecklistMutation = useMutation({
    mutationFn: async ({ id, payload }) => {
      return await studentsAPI.updateChecklist(id, payload);
    },
    onSuccess: (res) => {
      setSuccessMsg(res?.message || 'Checklist updated successfully');
      setSelectedStudent(null);
      queryClient.invalidateQueries({ queryKey: ['students-roster'] });
      queryClient.invalidateQueries({ queryKey: ['students-school-list'] });
      queryClient.invalidateQueries({ queryKey: ['schools'] });
      queryClient.invalidateQueries({ queryKey: ['items'] });
      queryClient.invalidateQueries({ queryKey: ['school-books-report'] });
      queryClient.invalidateQueries({ queryKey: ['student-bundle-books-report'] });
      queryClient.invalidateQueries({ queryKey: ['stock-logs'] });
      queryClient.invalidateQueries({ queryKey: ['school-stock'] });
      queryClient.invalidateQueries({ queryKey: ['school-dispatch-logs'] });
      queryClient.invalidateQueries({ queryKey: ['book-bundles'] });
    },
    onError: (err) => {
      setErrorMsg(err.message || 'Failed to update checklist');
    }
  });

  // Shared optimistic update + debounced save for inline 3-state checklist edits
  const commitInlineChecklistUpdate = (student, updatedItems) => {
    const gross = updatedItems.reduce((acc, it) => acc + (parseFloat(it.subtotal) || 0), 0);
    const conc = parseFloat(student.concession) || 0;
    const net = Math.max(0, gross - conc);
    const paid = parseFloat(student.paid_amount) || 0;
    const due = Math.max(0, net - paid);
    let status = 'UNPAID';
    if (due === 0 && net > 0) status = 'PAID';
    else if (paid > 0 && due > 0) status = 'PARTIAL';

    const issuedCount = updatedItems.filter((i) => getItemStatus(i) === 'ISSUED').length;
    const declinedCount = updatedItems.filter((i) => getItemStatus(i) === 'DECLINED').length;
    const pendingCount = updatedItems.filter((i) => getItemStatus(i) === 'PENDING').length;

    queryClient.setQueryData(
      [
        'students-roster',
        appliedFilters.schoolId,
        appliedFilters.classId,
        appliedFilters.sectionId,
        appliedFilters.paymentStatus
      ],
      (old) => {
        if (!old || !old.students) return old;
        const updatedStudents = old.students.map((s) => {
          if (s.id === student.id) {
            return {
              ...s,
              items_checklist: updatedItems,
              purchased_items_count: issuedCount,
              issued_items_count: issuedCount,
              declined_items_count: declinedCount,
              pending_items_count: pendingCount,
              total_payment: gross,
              net_payable: net,
              due_amount: due,
              payment_status: status
            };
          }
          return s;
        });
        return { ...old, students: updatedStudents };
      }
    );

    setSavingStatus((prev) => ({ ...prev, [student.id]: 'saving' }));

    if (saveTimeoutsRef.current[student.id]) {
      clearTimeout(saveTimeoutsRef.current[student.id]);
    }

    saveTimeoutsRef.current[student.id] = setTimeout(async () => {
      try {
        await studentsAPI.updateChecklist(student.id, { checked_items: updatedItems });
        queryClient.invalidateQueries({ queryKey: ['items'] });
        queryClient.invalidateQueries({ queryKey: ['school-books-report'] });
        queryClient.invalidateQueries({ queryKey: ['student-bundle-books-report'] });
        queryClient.invalidateQueries({ queryKey: ['students-school-list'] });
        queryClient.invalidateQueries({ queryKey: ['book-bundles'] });
        queryClient.invalidateQueries({ queryKey: ['stock-logs'] });
        queryClient.invalidateQueries({ queryKey: ['school-stock'] });
        queryClient.invalidateQueries({ queryKey: ['school-dispatch-logs'] });
        setSavingStatus((prev) => ({ ...prev, [student.id]: 'saved' }));
        setTimeout(() => {
          setSavingStatus((prev) => {
            const next = { ...prev };
            delete next[student.id];
            return next;
          });
        }, 2000);
      } catch (err) {
        setErrorMsg(err.message || 'Failed to update item checklist');
        queryClient.invalidateQueries({ queryKey: ['students-roster'] });
        setSavingStatus((prev) => {
          const next = { ...prev };
          delete next[student.id];
          return next;
        });
      }
    }, 600);
  };

  // Inline 3-state status change (ISSUED = Taken, DECLINED = Not Taken/Line Cut, PENDING = Due)
  const handleInlineSetItemStatus = (student, itemIndex, nextStatus, duePaid = false) => {
    let items = student.items_checklist || [];
    if (typeof items === 'string') {
      try { items = JSON.parse(items); } catch (e) { items = []; }
    }
    const updatedItems = items.map((it, idx) => (idx === itemIndex ? applyStatusToItem(it, nextStatus, duePaid) : it));
    commitInlineChecklistUpdate(student, updatedItems);
  };

  // Toggle whether a PENDING (Due) book's money has already been paid in advance
  const handleInlineToggleDuePaid = (student, itemIndex) => {
    let items = student.items_checklist || [];
    if (typeof items === 'string') {
      try { items = JSON.parse(items); } catch (e) { items = []; }
    }
    const updatedItems = items.map((it, idx) => {
      if (idx !== itemIndex) return it;
      return applyStatusToItem(it, 'PENDING', !Boolean(it.due_paid));
    });
    commitInlineChecklistUpdate(student, updatedItems);
  };

  // Inline Set All items for a student's row to ISSUED / DECLINED / PENDING
  const handleInlineSetAllStatus = (student, nextStatus) => {
    let items = student.items_checklist || [];
    if (typeof items === 'string') {
      try { items = JSON.parse(items); } catch (e) { items = []; }
    }
    const updatedItems = items.map((it) => applyStatusToItem(it, nextStatus));
    commitInlineChecklistUpdate(student, updatedItems);
  };

  // TanStack Mutation for Registering Student
  const registerStudentMutation = useMutation({
    mutationFn: async (payload) => {
      return await studentsAPI.register(payload);
    },
    onSuccess: (res) => {
      setSuccessMsg(res?.message || 'Student registered successfully');
      setHasSearched(true);
      setIsRegisterOpen(false);
      setRegisterForm({
        student_id: '',
        student_name: '',
        father_name: '',
        email: '',
        auto_check_all: false,
        bundle_id: '',
        item_statuses: {}
      });
      queryClient.invalidateQueries({ queryKey: ['students-roster'] });
      queryClient.invalidateQueries({ queryKey: ['students-school-list'] });
      queryClient.invalidateQueries({ queryKey: ['schools'] });
      queryClient.invalidateQueries({ queryKey: ['items'] });
      queryClient.invalidateQueries({ queryKey: ['school-books-report'] });
      queryClient.invalidateQueries({ queryKey: ['student-bundle-books-report'] });
      queryClient.invalidateQueries({ queryKey: ['stock-logs'] });
      queryClient.invalidateQueries({ queryKey: ['school-stock'] });
      queryClient.invalidateQueries({ queryKey: ['school-dispatch-logs'] });
      queryClient.invalidateQueries({ queryKey: ['book-bundles'] });
    },
    onError: (err) => {
      setErrorMsg(err.message || 'Failed to register student');
    }
  });

  // TanStack Mutation for Updating Student Profile
  const updateStudentMutation = useMutation({
    mutationFn: async ({ id, payload }) => {
      return await studentsAPI.update(id, payload);
    },
    onSuccess: (res) => {
      setSuccessMsg(res?.message || 'Student updated successfully');
      setEditingStudent(null);
      queryClient.invalidateQueries({ queryKey: ['students-roster'] });
      queryClient.invalidateQueries({ queryKey: ['students-school-list'] });
      queryClient.invalidateQueries({ queryKey: ['schools'] });
      queryClient.invalidateQueries({ queryKey: ['items'] });
      queryClient.invalidateQueries({ queryKey: ['school-books-report'] });
      queryClient.invalidateQueries({ queryKey: ['stock-logs'] });
      queryClient.invalidateQueries({ queryKey: ['school-stock'] });
      queryClient.invalidateQueries({ queryKey: ['school-dispatch-logs'] });
      queryClient.invalidateQueries({ queryKey: ['book-bundles'] });
    },
    onError: (err) => {
      setErrorMsg(err.message || 'Failed to update student');
    }
  });

  // TanStack Mutation for Excel Upload
  const uploadRosterMutation = useMutation({
    mutationFn: async ({ schoolId: targetSchoolId, file }) => {
      const formData = new FormData();
      formData.append('school_id', targetSchoolId);
      formData.append('file', file);
      return await studentsAPI.uploadExcel(formData);
    },
    onSuccess: (res) => {
      const msg = res?.message || 'Students roster uploaded successfully!';
      setSuccessMsg(msg);
      setUploadStatus({ type: 'success', message: msg });
      const targetSchool = res?.data?.school_id || Number(uploadSchoolId) || Number(schoolId);
      if (targetSchool) {
        setSchoolId(Number(targetSchool));
        setAppliedFilters((prev) => ({ ...prev, schoolId: Number(targetSchool) }));
      }
      setHasSearched(true);
      setUploadFile(null);
      queryClient.invalidateQueries({ queryKey: ['students-roster'] });
      queryClient.invalidateQueries({ queryKey: ['students-school-list'] });
      queryClient.invalidateQueries({ queryKey: ['schools'] });
      queryClient.invalidateQueries({ queryKey: ['items'] });
      queryClient.invalidateQueries({ queryKey: ['school-books-report'] });
      setTimeout(() => {
        setIsUploadOpen(false);
        setUploadStatus(null);
      }, 2000);
    },
    onError: (err) => {
      const baseMsg = err?.message || 'Failed to upload students roster';
      const detail = err?.error && err.error !== baseMsg ? `${baseMsg} (${err.error})` : baseMsg;
      setErrorMsg(detail);
      setUploadStatus({ type: 'error', message: detail, data: err?.data || null });
    }
  });

  const handleUploadRoster = (e) => {
    e.preventDefault();
    if (!schools || schools.length === 0) {
      setUploadStatus({ type: 'error', message: 'No schools found in the list! Please register a school first.' });
      return;
    }
    const targetId = schools.some((s) => s.id === Number(uploadSchoolId))
      ? Number(uploadSchoolId)
      : (schools.some((s) => s.id === Number(schoolId)) ? Number(schoolId) : schools[0]?.id);
    if (!targetId) {
      setUploadStatus({ type: 'error', message: 'Please select a target school.' });
      return;
    }
    if (!uploadFile) {
      setUploadStatus({ type: 'error', message: 'Please select an Excel file to upload.' });
      return;
    }
    setUploadStatus(null);
    setErrorMsg(null);
    setSuccessMsg(null);
    uploadRosterMutation.mutate({ schoolId: targetId, file: uploadFile });
  };

  const students = rosterData?.students || [];
  const finSummary = rosterData?.section_financial_summary;
  const curriculumInfo = rosterData?.class_curriculum;

  // Calculate aggregated financial summary considering any live row edits
  const displaySummary = useMemo(() => {
    if (!students || students.length === 0) return finSummary;
    let totalPayment = 0;
    let totalConcession = 0;
    let totalPaid = 0;
    let totalDue = 0;

    students.forEach((s) => {
      const edit = rowEdits[s.id];
      const conc = edit !== undefined ? Math.max(0, parseFloat(edit.concession) || 0) : (parseFloat(s.concession) || 0);
      const paid = edit !== undefined ? Math.max(0, parseFloat(edit.paid_amount) || 0) : (parseFloat(s.paid_amount) || 0);
      const gross = parseFloat(s.total_payment) || 0;
      const net = Math.max(0, gross - conc);
      const due = Math.max(0, net - paid);

      totalPayment += gross;
      totalConcession += conc;
      totalPaid += paid;
      totalDue += due;
    });

    return {
      total_students_in_roster: students.length,
      grand_total_payment: totalPayment,
      grand_concession_given: totalConcession,
      grand_paid_collected: totalPaid,
      grand_due_balance: totalDue
    };
  }, [students, finSummary, rowEdits]);

  // Handle inline typing of Concession, Paid Amount, Concession Reason or Remarks
  const handleRowFinanceChange = (student, field, value) => {
    setRowEdits((prev) => {
      const existing = prev[student.id] || {
        concession: student.concession ?? 0,
        paid_amount: student.paid_amount ?? 0,
        concession_reason: student.concession_reason || '',
        remarks: student.remarks || ''
      };
      return {
        ...prev,
        [student.id]: {
          ...existing,
          [field]: value,
          isDirty: true
        }
      };
    });
  };

  // Save inline financial edits & remarks for a student row
  const handleSaveStudentFinance = async (student) => {
    const edit = rowEdits[student.id];
    if (!edit) return;
    setSavingRows((prev) => ({ ...prev, [student.id]: true }));
    setErrorMsg(null);
    setSuccessMsg(null);

    const concVal = Math.max(0, parseFloat(edit.concession) || 0);
    const paidVal = Math.max(0, parseFloat(edit.paid_amount) || 0);
    const concReason = edit.concession_reason !== undefined ? edit.concession_reason : (student.concession_reason || '');
    const remarksVal = edit.remarks !== undefined ? edit.remarks : (student.remarks || '');

    try {
      await studentsAPI.updateChecklist(student.id, {
        concession: concVal,
        paid_amount: paidVal,
        concession_reason: concReason,
        remarks: remarksVal
      });
      setRowEdits((prev) => {
        const next = { ...prev };
        delete next[student.id];
        return next;
      });
      setSuccessMsg(`Financials & remarks saved for ${student.student_name}!`);
      queryClient.invalidateQueries({ queryKey: ['students-roster'] });
      queryClient.invalidateQueries({ queryKey: ['school-books-report'] });
    } catch (err) {
      setErrorMsg(err.message || 'Failed to save financial updates');
    } finally {
      setSavingRows((prev) => {
        const next = { ...prev };
        delete next[student.id];
        return next;
      });
    }
  };

  // Real-time search filter for students inside the table card
  const filteredStudents = students.filter((s) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.trim().toLowerCase();
    const id = (s.student_id || '').toLowerCase();
    const name = (s.student_name || '').toLowerCase();
    const father = (s.father_name || '').toLowerCase();
    return id.includes(q) || name.includes(q) || father.includes(q);
  });

  // Open Details Modal
  const openDetailsModal = (student) => {
    setSelectedStudent(student);
    let items = student.items_checklist || [];
    if (typeof items === 'string') {
      try { items = JSON.parse(items); } catch (e) { items = []; }
    }
    setChecklistItems(JSON.parse(JSON.stringify(items)));
    setConcession(student.concession || 0);
    setConcessionReason(student.concession_reason || '');
    setPaidAmount(student.paid_amount || 0);
  };

  // Open Bill Modal merging any unsaved inline row financial edits
  const openBillForRow = (student) => {
    const edit = rowEdits[student.id];
    if (!edit) {
      setBillStudent(student);
      return;
    }
    setBillStudent({
      ...student,
      concession: edit.concession ?? student.concession,
      paid_amount: edit.paid_amount ?? student.paid_amount,
      concession_reason: edit.concession_reason ?? student.concession_reason,
      remarks: edit.remarks ?? student.remarks
    });
  };

  // Open Edit Student Modal with prefilled student profile fields
  const openEditStudentModal = (student) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setEditingStudent(student);
    setEditStudentForm({
      student_id: student.student_id || '',
      student_name: student.student_name || '',
      father_name: student.father_name || '',
      email: student.email || '',
      school_id: student.school_id ? String(student.school_id) : (schools[0]?.id ? String(schools[0].id) : ''),
      class_id: Number(student.class_id) || 1,
      section_id: Number(student.section_id) || 1,
      remarks: student.remarks || ''
    });
  };

  const handleSaveEditStudent = (e) => {
    e.preventDefault();
    if (!editingStudent) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    updateStudentMutation.mutate({
      id: editingStudent.id,
      payload: {
        student_id: editStudentForm.student_id,
        student_name: editStudentForm.student_name,
        father_name: editStudentForm.father_name,
        email: editStudentForm.email,
        school_id: parseInt(editStudentForm.school_id) || editingStudent.school_id,
        class_id: parseInt(editStudentForm.class_id) || editingStudent.class_id,
        section_id: parseInt(editStudentForm.section_id) || 1,
        remarks: editStudentForm.remarks
      }
    });
  };

  // Modal set 3-state status for an item (ISSUED / DECLINED / PENDING)
  const setModalItemStatus = (index, nextStatus, duePaid = false) => {
    setChecklistItems((prev) => prev.map((it, idx) => (idx === index ? applyStatusToItem(it, nextStatus, duePaid) : it)));
  };

  const toggleModalDuePaid = (index) => {
    setChecklistItems((prev) => prev.map((it, idx) => {
      if (idx !== index) return it;
      return applyStatusToItem(it, 'PENDING', !Boolean(it.due_paid));
    }));
  };

  // Calculate real-time numbers in Details modal
  const calcGross = checklistItems.reduce((acc, it) => acc + (parseFloat(it.subtotal) || 0), 0);
  const parsedConcession = Math.max(0, parseFloat(concession) || 0);
  const calcNet = Math.max(0, calcGross - parsedConcession);
  const parsedPaid = Math.max(0, parseFloat(paidAmount) || 0);
  const calcDue = Math.max(0, calcNet - parsedPaid);

  let dynamicPaymentStatus = 'UNPAID';
  if (calcDue === 0 && calcNet > 0) dynamicPaymentStatus = 'PAID';
  else if (parsedPaid > 0 && calcDue > 0) dynamicPaymentStatus = 'PARTIAL';

  // Save Modal Checklist & Concession
  const handleSaveChecklist = () => {
    if (!selectedStudent) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    updateChecklistMutation.mutate({
      id: selectedStudent.id,
      payload: {
        checked_items: checklistItems,
        concession: parsedConcession,
        concession_reason: concessionReason,
        paid_amount: parsedPaid
      }
    });
  };

  // Register Student submit
  const handleRegister = (e) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    registerStudentMutation.mutate({
      school_id: schoolId,
      class_id: classId,
      section_id: sectionId,
      student_id: registerForm.student_id,
      student_name: registerForm.student_name,
      father_name: registerForm.father_name,
      email: registerForm.email,
      auto_check_all: registerForm.bundle_id ? false : registerForm.auto_check_all,
      bundle_id: registerForm.bundle_id ? parseInt(registerForm.bundle_id) : null,
      item_statuses: registerForm.bundle_id ? registerForm.item_statuses : null
    });
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <GraduationCap className="w-6 h-6 text-blue-600" />
            <span>Manage Students & Book Checklist</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Multi-school roster filter with auto-detected curriculum, inline book checkboxes, and real-time fee calculation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => (activeTab === 'school-list' ? refetchSchoolList() : refetchRoster())}
            className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 transition"
            title="Refresh Student Data"
          >
            <RefreshCw className={`w-4 h-4 ${(loading || schoolListLoading) ? 'animate-spin' : ''}`} />
          </button>

          {/* Download Student Roster Excel Template */}
          <a
            href={studentsAPI.downloadTemplate()}
            download
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-slate-700 bg-white hover:bg-slate-50 text-xs font-semibold shadow-sm transition"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            <span>Roster Template</span>
          </a>

          {/* Upload Excel Button */}
          <div className="relative inline-flex items-center">
            <button
              onClick={() => {
                setUploadStatus(null);
                setUploadFile(null);
                const activeId = schools.some((s) => s.id === Number(schoolId))
                  ? String(schoolId)
                  : (schools[0]?.id ? String(schools[0].id) : '');
                setUploadSchoolId(activeId);
                setIsUploadOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-blue-300 text-blue-800 bg-blue-50 hover:bg-blue-100 text-xs font-semibold shadow-sm transition"
            >
              <Upload className="w-3.5 h-3.5 text-blue-600" />
              <span>Upload Roster</span>
            </button>
          </div>

          <button
            onClick={() => {
              const matchingBundles = getBundlesForStudent(schoolId, classId);
              const preferred = matchingBundles.find((b) => (parseInt(b.remaining_qty) || 0) > 0) || matchingBundles[0];
              setRegisterForm((prev) => ({
                ...prev,
                bundle_id: preferred ? String(preferred.id) : '',
                item_statuses: preferred ? buildDefaultBundleStatuses(preferred) : {}
              }));
              setIsRegisterOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs shadow-sm transition active:scale-95"
          >
            <Plus className="w-4 h-4" />
            <span>Register Student</span>
          </button>
        </div>
      </div>

      {/* View Switcher Tabs: Class Checklist vs School-Wise Student List */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab('checklist')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold border-b-2 transition ${
            activeTab === 'checklist'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <BookOpen className="w-4 h-4" />
          <span>Class Checklist &amp; Fee Entry</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('school-list')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold border-b-2 transition ${
            activeTab === 'school-list'
              ? 'border-indigo-600 text-indigo-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <List className="w-4 h-4" />
          <span>School-Wise Student List</span>
        </button>
      </div>

      {/* Notifications */}
      {successMsg && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center justify-between gap-2 shadow-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            <span className="font-semibold">{successMsg}</span>
          </div>
          <button type="button" onClick={() => setSuccessMsg(null)} className="text-emerald-700 hover:text-emerald-900 font-bold text-sm leading-none">&times;</button>
        </div>
      )}
      {errorMsg && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs flex items-start justify-between gap-2 shadow-xs">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-600 mt-0.5" />
            <span className="font-semibold whitespace-pre-line">{errorMsg}</span>
          </div>
          <button type="button" onClick={() => setErrorMsg(null)} className="text-red-700 hover:text-red-900 font-bold text-sm leading-none">&times;</button>
        </div>
      )}

      {/* Workflow Step Notification: Displayed when no schools exist */}
      {schools.length === 0 && (
        <div className="p-4 rounded-xl bg-amber-50/90 border border-amber-200 text-amber-900 text-xs shadow-xs space-y-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-amber-900 text-sm">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>Important Setup Steps: No school is registered in the system yet!</span>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-1 text-slate-700">
            <div className="bg-white/80 p-2.5 rounded-lg border border-amber-200/60 shadow-2xs">
              <span className="font-extrabold text-amber-700 block text-[11px] uppercase tracking-wide">Step 1 (Mandatory)</span>
              <p className="mt-0.5 text-slate-800 font-medium">Go to Manage Schools and register your first affiliated school.</p>
            </div>
            <div className="bg-white/80 p-2.5 rounded-lg border border-amber-200/60 opacity-80 shadow-2xs">
              <span className="font-extrabold text-slate-500 block text-[11px] uppercase tracking-wide">Step 2</span>
              <p className="mt-0.5 text-slate-800 font-medium">Upload the Student Roster Excel file or enroll students manually.</p>
            </div>
            <div className="bg-white/80 p-2.5 rounded-lg border border-amber-200/60 opacity-80 shadow-2xs">
              <span className="font-extrabold text-slate-500 block text-[11px] uppercase tracking-wide">Step 3</span>
              <p className="mt-0.5 text-slate-800 font-medium">Click Search to display students, manage the book checklist & collect fees.</p>
            </div>
          </div>
        </div>
      )}

      {/* School-Wise Student List View vs Class Checklist View */}
      {activeTab === 'school-list' ? (() => {
        const listSummary = schoolListData?.summary || {
          total_students: 0,
          total_books_received: 0,
          total_net_payable: 0,
          total_paid: 0,
          total_due: 0
        };
        const schoolStudents = schoolListData?.students || [];

        return (
          <div className="space-y-5">
            {/* Filters */}
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-3">
              <div className="relative w-full md:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={listSearch}
                  onChange={(e) => setListSearch(e.target.value)}
                  placeholder="Search student, ID, father, school..."
                  className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-xs outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <select
                  value={listSchoolId}
                  onChange={(e) => setListSchoolId(e.target.value)}
                  className="px-3 py-2 border border-indigo-200 rounded-lg text-xs bg-indigo-50/40 text-indigo-900 font-semibold outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {!(loggedUser && loggedUser.role !== 'admin' && loggedUser.assigned_school_id) && (
                    <option value="ALL">All Schools</option>
                  )}
                  {schools.map((s) => (
                    <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
                  ))}
                </select>

                <select
                  value={listClassId}
                  onChange={(e) => setListClassId(e.target.value)}
                  className="px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white text-slate-700 font-semibold outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">All Classes</option>
                  {availableClassesList.map((c) => (
                    <option key={c.id} value={c.class_number || c.id}>{c.name}</option>
                  ))}
                </select>

                <select
                  value={listSectionId}
                  onChange={(e) => setListSectionId(e.target.value)}
                  className="px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white text-slate-700 font-semibold outline-none"
                >
                  <option value="">All Sections</option>
                  <option value={1}>Sec A</option>
                  <option value={2}>Sec B</option>
                  <option value={3}>Sec C</option>
                  <option value={4}>Sec D</option>
                </select>

                <select
                  value={listPaymentStatus}
                  onChange={(e) => setListPaymentStatus(e.target.value)}
                  className="px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white text-slate-700 font-medium outline-none"
                >
                  <option value="">All Payment Statuses</option>
                  <option value="PAID">PAID</option>
                  <option value="PARTIAL">PARTIAL</option>
                  <option value="UNPAID">UNPAID</option>
                </select>
              </div>
            </div>

            {/* Summary KPI Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-sm">
                <div className="text-[11px] font-bold uppercase text-slate-500">Total Students</div>
                <div className="text-2xl font-extrabold text-slate-900 mt-1">{listSummary.total_students}</div>
              </div>
              <div className="p-4 rounded-xl bg-white border border-indigo-200/80 shadow-sm">
                <div className="text-[11px] font-bold uppercase text-indigo-700">Books Received (Total)</div>
                <div className="text-2xl font-extrabold text-indigo-700 mt-1">{listSummary.total_books_received}</div>
              </div>
              <div className="p-4 rounded-xl bg-white border border-emerald-200/80 shadow-sm">
                <div className="text-[11px] font-bold uppercase text-emerald-700">Total Paid</div>
                <div className="text-2xl font-extrabold text-emerald-700 mt-1">₹{(listSummary.total_paid || 0).toLocaleString()}</div>
              </div>
              <div className="p-4 rounded-xl bg-white border border-red-200/80 shadow-sm">
                <div className="text-[11px] font-bold uppercase text-red-700">Total Due</div>
                <div className="text-2xl font-extrabold text-red-600 mt-1">₹{(listSummary.total_due || 0).toLocaleString()}</div>
              </div>
            </div>

            {/* School-Wise Students Table */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-4 border-b border-slate-100 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <School className="w-4 h-4 text-indigo-600" />
                  <span>School-Wise Students &amp; Received Books Directory</span>
                </h3>
                <span className="text-xs text-slate-400">{schoolStudents.length} students</span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-4">Student ID &amp; Name</th>
                      <th className="py-3 px-4">School</th>
                      <th className="py-3 px-3">Class &amp; Sec</th>
                      <th className="py-3 px-4">Books Received</th>
                      <th className="py-3 px-3 text-right">Net / Paid / Due</th>
                      <th className="py-3 px-3 text-center">Status</th>
                      <th className="py-3 px-4 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {schoolStudents.length === 0 ? (
                      <tr>
                        <td colSpan="7" className="py-10 text-center text-slate-400">
                          {schoolListLoading ? 'Loading school-wise students...' : 'No students found matching selected filters.'}
                        </td>
                      </tr>
                    ) : (
                      schoolStudents.map((st) => (
                        <tr key={st.id} className="hover:bg-slate-50/80 transition">
                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-900">{st.student_name}</div>
                            <div className="text-[11px] text-slate-500">
                              <span className="font-mono font-bold text-blue-600">{st.student_id}</span>
                              {st.father_name ? ` • S/o ${st.father_name}` : ''}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-semibold text-slate-800">{st.school_name}</td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold">
                              {st.class_grade} &bull; Sec {st.section}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            {(() => {
                              const allList = st.items_checklist || [];
                              const takenCount = allList.filter((i) => getItemStatus(i) === 'ISSUED').length;
                              const declinedCount = allList.filter((i) => getItemStatus(i) === 'DECLINED').length;
                              const dueCount = allList.filter((i) => getItemStatus(i) === 'PENDING').length;
                              return (
                                <>
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {st.bundle_name && (
                                      <span className="px-2 py-0.5 rounded bg-purple-50 text-purple-800 border border-purple-200 text-[10px] font-bold">
                                        📦 {st.bundle_name}
                                      </span>
                                    )}
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold border bg-emerald-50 text-emerald-700 border-emerald-200">
                                      ✓ {takenCount} Taken
                                    </span>
                                    {declinedCount > 0 && (
                                      <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold border bg-slate-100 text-slate-600 border-slate-300 line-through">
                                        {declinedCount} Cut
                                      </span>
                                    )}
                                    {dueCount > 0 && (
                                      <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-extrabold border bg-amber-50 text-amber-800 border-amber-300">
                                        <AlertTriangle className="w-2.5 h-2.5 text-amber-600" />
                                        {dueCount} Due
                                      </span>
                                    )}
                                  </div>
                                  {allList.length > 0 && (
                                    <div className="flex flex-wrap gap-1 mt-1 max-w-xs">
                                      {allList.slice(0, 4).map((bk, idx) => {
                                        const stCode = getItemStatus(bk);
                                        if (stCode === 'DECLINED') {
                                          return (
                                            <span key={idx} className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 border border-slate-200 text-[10px] font-medium line-through truncate max-w-[130px]" title={`${bk.name} (Not Taken)`}>
                                              {bk.name}
                                            </span>
                                          );
                                        }
                                        if (stCode === 'PENDING') {
                                          return (
                                            <span key={idx} className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border text-[10px] font-bold truncate max-w-[165px] ${
                                              bk.due_paid
                                                ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                                : 'bg-amber-50 text-amber-800 border-amber-300'
                                            }`} title={`${bk.name} (${bk.due_paid ? 'Book Due • ₹ Paid' : 'Due / Pending'})`}>
                                              <AlertTriangle className="w-2.5 h-2.5 text-amber-600 shrink-0" />
                                              <span className="truncate">{bk.name}{bk.due_paid ? ' (₹Paid)' : ''}</span>
                                            </span>
                                          );
                                        }
                                        return (
                                          <span key={idx} className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-medium truncate max-w-[130px]" title={bk.name}>
                                            {bk.name}{bk.qty > 1 ? ` x${bk.qty}` : ''}
                                          </span>
                                        );
                                      })}
                                      {allList.length > 4 && (
                                        <span className="text-[10px] font-bold text-slate-500">
                                          +{allList.length - 4} more
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </>
                              );
                            })()}
                          </td>
                          <td className="py-3 px-3 text-right whitespace-nowrap font-mono">
                            <div className="text-slate-900 font-bold">Net: ₹{st.net_payable}</div>
                            <div className="text-[10px] text-emerald-700 font-semibold">Paid: ₹{st.paid_amount}</div>
                            {st.due_amount > 0 && (
                              <div className="text-[10px] text-red-600 font-bold">Due: ₹{st.due_amount}</div>
                            )}
                          </td>
                          <td className="py-3 px-3 text-center">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                              st.payment_status === 'PAID'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : st.payment_status === 'PARTIAL'
                                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                : 'bg-red-50 text-red-700 border border-red-200'
                            }`}>
                              {st.payment_status}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditStudentModal(st)}
                                className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-blue-600 hover:bg-blue-50 transition"
                                title="Edit Student Profile (Name, ID, Father, Class, Section)"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setBillStudent(st)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-700 hover:bg-indigo-100 font-semibold text-[11px]"
                                title="View or Print Student Bill"
                              >
                                <Receipt className="w-3.5 h-3.5" />
                                <span>Bill</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openDetailsModal(st)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold text-[11px]"
                                title="View or Edit Student Books & Payment"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Books / Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteStudent(st)}
                                disabled={deleteStudentMutation.isPending}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition disabled:opacity-50"
                                title="Delete Student"
                              >
                                <Trash2 className="w-4 h-4" />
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
        );
      })() : (
        <>
          {/* Filter Bar with School, Class, Section, Payment Status & Curriculum Auto-Detection */}
      <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-4">
        {/* Row 1: Dropdown Filters & Search Button */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-12 gap-3 items-end">
          {/* School Selector */}
          <div className="sm:col-span-2 md:col-span-2 lg:col-span-4">
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
              Select School
            </label>
            <select
              value={schoolId}
              onChange={(e) => setSchoolId(parseInt(e.target.value))}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white text-slate-800 font-semibold outline-none focus:ring-2 focus:ring-blue-500"
            >
              {schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>
          </div>

          {/* Class Selector */}
          <div className="sm:col-span-1 md:col-span-1 lg:col-span-3">
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
              Class Grade
            </label>
            <select
              value={classId}
              onChange={(e) => setClassId(parseInt(e.target.value))}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white text-slate-800 font-semibold outline-none focus:ring-2 focus:ring-blue-500"
            >
              {availableClassesList.length === 0 ? (
                <option value={1}>Class 1</option>
              ) : (
                availableClassesList.map((c) => (
                  <option key={c.id} value={c.class_number || c.id}>{c.name}</option>
                ))
              )}
            </select>
          </div>

          {/* Section Selector */}
          <div className="sm:col-span-1 md:col-span-1 lg:col-span-2">
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
              Section
            </label>
            <select
              value={sectionId}
              onChange={(e) => setSectionId(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white text-slate-800 font-semibold outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">All Sections</option>
              <option value={1}>Sec A</option>
              <option value={2}>Sec B</option>
              <option value={3}>Sec C</option>
              <option value={4}>Sec D</option>
            </select>
          </div>

          {/* Payment Status Filter */}
          <div className="sm:col-span-1 md:col-span-1 lg:col-span-2">
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
              Payment Status
            </label>
            <select
              value={paymentStatusFilter}
              onChange={(e) => setPaymentStatusFilter(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white text-slate-800 font-medium outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">All Statuses</option>
              <option value="PAID">PAID</option>
              <option value="PARTIAL">PARTIAL</option>
              <option value="UNPAID">UNPAID</option>
            </select>
          </div>

          {/* Search Action Button */}
          <div className="sm:col-span-1 md:col-span-1 lg:col-span-1 flex items-end">
            <button
              type="button"
              onClick={handleApplyFilter}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-blue-600 hover:bg-blue-700 active:scale-95 text-white text-xs font-bold rounded-lg shadow-sm transition"
              title="Apply filters & load roster"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Search</span>
            </button>
          </div>
        </div>

        {/* Auto-detected Board & Curriculum Pill */}
        {currentSchool && (
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-gradient-to-r from-blue-50/90 via-indigo-50/80 to-purple-50/70 border border-blue-200/80 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-extrabold text-blue-900 flex items-center gap-1.5">
                <BookOpen className="w-4 h-4 text-blue-600" />
                <span>{currentSchool.name}</span>
                <span className="font-mono text-[11px] text-slate-500 font-normal">({currentSchool.code})</span>
              </span>

              <span className="text-slate-300 hidden sm:inline">&bull;</span>

              <span className="inline-flex items-center gap-1 text-slate-700 font-medium">
                Affiliated Board:
                <span className="px-2 py-0.5 rounded-full font-bold bg-white text-blue-700 border border-blue-200 text-[11px]">
                  {currentSchool.board_type || 'CBSE'}
                </span>
              </span>

              <span className="text-slate-300 hidden sm:inline">&bull;</span>

              <span className="inline-flex items-center gap-1 text-slate-700 font-medium">
                Auto-detected Curriculum:
                <span className="px-2 py-0.5 rounded-full font-extrabold bg-indigo-600 text-white shadow-xs text-[11px] uppercase tracking-wide">
                  {currentSchool.curriculum || 'NCERT'}
                </span>
              </span>
            </div>

            {curriculumInfo && (
              <div className="text-right text-[11px] font-semibold text-slate-600">
                <span>Standard Kit: </span>
                <span className="font-bold text-slate-900">₹{curriculumInfo.full_package_cost_per_student}</span>
                <span className="text-slate-400"> ({curriculumInfo.total_package_items_count} items)</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Roster & Financial Section: Revealed ONLY after clicking Search */}
      {!hasSearched ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center shadow-xs">
          <div className="w-14 h-14 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto mb-4 shadow-xs">
            <Search className="w-7 h-7" />
          </div>
          <h3 className="text-base font-bold text-slate-900">Search to View Student Roster</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto mt-1 mb-6">
            Select School, Class Grade & Section above, then click &ldquo;Search&rdquo; to load and display the students roster and book checklist.
          </p>
          <button
            type="button"
            onClick={handleApplyFilter}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 active:scale-95 text-white text-xs font-bold rounded-xl shadow-md shadow-blue-500/20 transition"
          >
            <Search className="w-4 h-4" />
            <span>Search Roster</span>
          </button>
        </div>
      ) : (
        <>
          {/* Financial Section Summary */}
          {displaySummary && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div className="p-3 rounded-lg bg-white border border-slate-200">
            <div className="text-[10px] uppercase font-bold text-slate-500">Roster Students</div>
            <div className="text-xl font-bold text-slate-900 mt-1">{displaySummary.total_students_in_roster}</div>
          </div>
          <div className="p-3 rounded-lg bg-white border border-slate-200">
            <div className="text-[10px] uppercase font-bold text-slate-500">Gross Kit Total</div>
            <div className="text-xl font-bold text-slate-900 mt-1">₹{displaySummary.grand_total_payment}</div>
          </div>
          <div className="p-3 rounded-lg bg-white border border-slate-200">
            <div className="text-[10px] uppercase font-bold text-amber-600">Total Concession</div>
            <div className="text-xl font-bold text-amber-600 mt-1">₹{displaySummary.grand_concession_given}</div>
          </div>
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200">
            <div className="text-[10px] uppercase font-bold text-emerald-700">Collected</div>
            <div className="text-xl font-bold text-emerald-700 mt-1">₹{displaySummary.grand_paid_collected}</div>
          </div>
          <div className="p-3 rounded-lg bg-red-50 border border-red-200">
            <div className="text-[10px] uppercase font-bold text-red-700">Due Balance</div>
            <div className="text-xl font-bold text-red-700 mt-1">₹{displaySummary.grand_due_balance}</div>
          </div>
        </div>
      )}

      {/* Student Roster Table with Sub-line Checklist & Real-time Calculation */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <span>Class {appliedFilters.classId} &bull; {appliedFilters.sectionId ? `Section ${appliedFilters.sectionId === 1 ? 'A' : appliedFilters.sectionId === 2 ? 'B' : appliedFilters.sectionId === 3 ? 'C' : 'D'}` : 'All Sections'} Roster</span>
            <span className="text-xs px-2 py-0.5 rounded-full font-bold bg-blue-50 text-blue-700 border border-blue-200">
              {currentSchool?.curriculum || 'NCERT'}
            </span>
          </h3>

          <div className="flex flex-wrap items-center gap-3">
            {/* Search Student Input inside this Table Card */}
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search student by name or ID..."
                className="w-full pl-8 pr-7 py-1.5 border border-slate-200 rounded-lg text-xs outline-none focus:ring-2 focus:ring-blue-500 bg-white"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1.5 text-slate-400 hover:text-slate-600 text-sm font-bold leading-none"
                  title="Clear search"
                >
                  &times;
                </button>
              )}
            </div>

            <span className="text-xs font-semibold text-slate-600 shrink-0 bg-slate-100 px-3 py-1.5 rounded-full border border-slate-200/60">
              {searchQuery.trim()
                ? `${filteredStudents.length} of ${students.length} students enrolled`
                : `${students.length} students enrolled`}
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/90 text-slate-600 font-bold border-b border-slate-200 text-[11px] uppercase tracking-wider">
              <tr>
                <th className="py-2.5 px-2 whitespace-nowrap w-[260px]">Student Details</th>
                <th className="py-2.5 px-2 whitespace-nowrap min-w-[320px]">Books Checklist (Items Sub-line)</th>
                <th className="py-2.5 px-2 text-center whitespace-nowrap w-[210px]">Fees & Payment</th>
                <th className="py-2.5 px-2 text-center whitespace-nowrap w-[240px]">Details & Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan="4" className="py-10 text-center text-slate-400">
                    {searchQuery.trim()
                      ? `No students found matching "${searchQuery}".`
                      : 'No students found. Select school/class and click "Search" or click "Register Student".'}
                  </td>
                </tr>
              ) : (
                filteredStudents.map((student) => {
                  let items = student.items_checklist || [];
                  if (typeof items === 'string') {
                    try { items = JSON.parse(items); } catch (e) { items = []; }
                  }
                  const checkedCount = items.filter((i) => i.purchased).length;

                  // Financial calculations for the row
                  const currentEdit = rowEdits[student.id];
                  const rowConcession = currentEdit !== undefined && currentEdit.concession !== undefined ? currentEdit.concession : (student.concession ?? 0);
                  const rowPaid = currentEdit !== undefined && currentEdit.paid_amount !== undefined ? currentEdit.paid_amount : (student.paid_amount ?? 0);
                  const rowConcReason = currentEdit !== undefined && currentEdit.concession_reason !== undefined ? currentEdit.concession_reason : (student.concession_reason || '');
                  const rowRemarks = currentEdit !== undefined && currentEdit.remarks !== undefined ? currentEdit.remarks : (student.remarks || '');
                  const isRowDirty = Boolean(currentEdit?.isDirty);

                  const grossTotal = parseFloat(student.total_payment) || 0;
                  const parsedConc = Math.max(0, parseFloat(rowConcession) || 0);
                  const rowNet = Math.max(0, grossTotal - parsedConc);
                  const parsedPaid = Math.max(0, parseFloat(rowPaid) || 0);
                  const rowDue = Math.max(0, rowNet - parsedPaid);

                  let rowStatus = 'UNPAID';
                  if (rowDue === 0 && rowNet > 0) rowStatus = 'PAID';
                  else if (parsedPaid > 0 && rowDue > 0) rowStatus = 'PARTIAL';

                  const hasConcession = parsedConc > 0;

                  // Whole card border & background highlight when edited/unsaved
                  const cardHighlightClass = isRowDirty
                    ? 'border-2 border-red-400 bg-red-50/30 shadow-xs'
                    : 'border border-slate-200/90 bg-slate-50/80 group-hover:bg-white shadow-2xs';

                  return (
                    <tr key={student.id} className="hover:bg-slate-50/50 transition-colors align-top group">
                      {/* 1. Student Details Card: Disabled read-only boxes, filled height, h-[165px] */}
                      <td className="py-2 px-1.5 whitespace-nowrap align-top w-[260px]">
                        <div className={`w-full h-[165px] p-2.5 rounded-xl flex flex-col justify-between transition-all ${cardHighlightClass}`}>
                          {/* 1. Header: Student Name & Section Badge + Unsaved Indicator */}
                          <div className="flex items-center justify-between gap-1 pb-1 border-b border-slate-200/80 shrink-0">
                            <div className="flex items-center gap-1.5 truncate">
                              <span className="font-extrabold text-slate-900 text-xs truncate max-w-[140px]" title={student.student_name}>
                                {student.student_name}
                              </span>
                              {isRowDirty && (
                                <span className="px-1.5 py-0.2 rounded text-[9px] font-extrabold bg-red-100 text-red-700 border border-red-300 animate-pulse shrink-0">
                                  Unsaved
                                </span>
                              )}
                            </div>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-50 text-indigo-700 border border-indigo-200 shrink-0">
                              Sec {student.section || 'A'}
                            </span>
                          </div>

                          {/* 4 Clean Disabled/Read-only Info Boxes filling the height evenly */}
                          <div className="space-y-1 flex-1 pt-1">
                            {/* Row 1: ID */}
                            <div className="flex items-center gap-1.5">
                              <label className="text-[10px] font-bold text-slate-500 w-11 shrink-0 select-none">
                                ID:
                              </label>
                              <div className="flex-1 bg-slate-100/90 border border-slate-200/90 rounded-md px-2 py-0.5 text-right font-mono font-bold text-blue-700 text-xs select-none cursor-default truncate">
                                {student.student_id}
                              </div>
                            </div>

                            {/* Row 2: Class */}
                            <div className="flex items-center gap-1.5">
                              <label className="text-[10px] font-bold text-slate-500 w-11 shrink-0 select-none">
                                Class:
                              </label>
                              <div className="flex-1 bg-slate-100/90 border border-slate-200/90 rounded-md px-2 py-0.5 text-right text-xs font-semibold text-slate-700 select-none cursor-default truncate">
                                {student.class_grade ? (student.class_grade.startsWith('Class') ? student.class_grade : `Class ${student.class_grade}`) : 'Class 1'}
                              </div>
                            </div>

                            {/* Row 3: Roll */}
                            <div className="flex items-center gap-1.5">
                              <label className="text-[10px] font-bold text-slate-500 w-11 shrink-0 select-none">
                                Roll:
                              </label>
                              <div className="flex-1 bg-slate-100/90 border border-slate-200/90 rounded-md px-2 py-0.5 text-right text-xs font-semibold text-slate-700 select-none cursor-default truncate">
                                {student.roll_no ? `Roll #${student.roll_no}` : (student.student_id ? `#${student.student_id.slice(-3)}` : '-')}
                              </div>
                            </div>

                            {/* Row 4: Father */}
                            <div className="flex items-center gap-1.5">
                              <label className="text-[10px] font-bold text-slate-500 w-11 shrink-0 select-none">
                                Father:
                              </label>
                              <div className="flex-1 bg-slate-100/90 border border-slate-200/90 rounded-md px-2 py-0.5 text-right text-xs font-semibold text-slate-800 select-none cursor-default truncate" title={student.father_name || '-'}>
                                {student.father_name || '-'}
                              </div>
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* 2. Interactive Sub-line Books Checklist: 3-state (Taken / Not Taken Line-Cut / Due Sign) */}
                      <td className="py-2 px-1.5 align-top">
                        {(() => {
                          const rowBundles = getBundlesForStudent(student.school_id, student.class_id);
                          const takenCount = items.filter((i) => getItemStatus(i) === 'ISSUED').length;
                          const declinedCount = items.filter((i) => getItemStatus(i) === 'DECLINED').length;
                          const dueCount = items.filter((i) => getItemStatus(i) === 'PENDING').length;

                          if (items.length === 0 && rowBundles.length === 0) {
                            return (
                              <div className={`w-full h-[165px] p-3 text-center text-[11px] text-slate-400 italic rounded-xl border flex items-center justify-center ${cardHighlightClass}`}>
                                No books mapped for this class
                              </div>
                            );
                          }

                          return (
                            <div className={`w-full h-[165px] rounded-xl p-2.5 flex flex-col transition-all ${cardHighlightClass}`}>
                              {/* Header with Bundle badge, 3-state counts, Assign Bundle button & Quick Actions */}
                              <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] font-bold pb-1.5 mb-1 border-b border-slate-200 shrink-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  {student.bundle_code && (
                                    <span className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 border border-purple-200 font-bold text-[9px]" title={student.bundle_name || student.bundle_code}>
                                      📦 {student.bundle_code}
                                    </span>
                                  )}
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200" title="Taken (Normal)">
                                    ✓ {takenCount}
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 line-through" title="Not Taken (Line Cut)">
                                    {declinedCount}
                                  </span>
                                  <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border ${dueCount > 0 ? 'bg-amber-50 text-amber-800 border-amber-300' : 'bg-slate-50 text-slate-400 border-slate-200'}`} title="Due Books">
                                    <AlertTriangle className="w-2.5 h-2.5" /> {dueCount} Due
                                  </span>
                                  {savingStatus[student.id] === 'saving' && (
                                    <span className="text-[10px] text-blue-600 font-bold animate-pulse">
                                      Saving...
                                    </span>
                                  )}
                                  {savingStatus[student.id] === 'saved' && (
                                    <span className="text-[10px] text-emerald-600 font-bold">
                                      ✔ Saved
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-1.5">
                                  {rowBundles.length > 0 && (
                                    <>
                                      <button
                                        type="button"
                                        disabled={applyBundleMutation.isPending}
                                        onClick={() => openAssignBundleModal(student)}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-purple-600 text-white hover:bg-purple-700 font-bold text-[10px] transition disabled:opacity-50 shadow-2xs"
                                        title="Assign / Edit Bundle Books (Taken, Not Taken, Due)"
                                      >
                                        <Package className="w-3 h-3" />
                                        <span>{student.bundle_id ? 'Bundle' : 'Assign Bundle'}</span>
                                      </button>
                                      <span className="text-slate-300">&bull;</span>
                                    </>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handleInlineSetAllStatus(student, 'ISSUED')}
                                    className="text-blue-600 hover:text-blue-800 hover:underline font-bold"
                                    title="Mark all books as Taken"
                                  >
                                    All Taken
                                  </button>
                                  <span className="text-slate-300">&bull;</span>
                                  <button
                                    type="button"
                                    onClick={() => handleInlineSetAllStatus(student, 'PENDING')}
                                    className="text-amber-700 hover:text-amber-900 hover:underline font-semibold"
                                    title="Mark all books as Due"
                                  >
                                    All Due
                                  </button>
                                </div>
                              </div>

                              {/* Scrollable sub-lines occupying the rest of the 165px height */}
                              <div className="flex-1 overflow-y-auto space-y-1 pr-1 divide-y divide-slate-100">
                                {items.length === 0 ? (
                                  <div className="h-full flex items-center justify-center text-[11px] text-slate-400 italic">
                                    Click &ldquo;Assign Bundle&rdquo; above to assign books
                                  </div>
                                ) : (
                                  items.map((it, idx) => {
                                    const itemSt = getItemStatus(it);
                                    const isTaken = itemSt === 'ISSUED';
                                    const isCut = itemSt === 'DECLINED';
                                    const isDue = itemSt === 'PENDING';
                                    return (
                                      <div
                                        key={idx}
                                        className={`flex items-center gap-1.5 pt-1 pb-0.5 px-1.5 rounded transition ${
                                          isTaken
                                            ? 'bg-blue-50/60 text-slate-900'
                                            : isCut
                                            ? 'bg-slate-100/80 text-slate-400'
                                            : 'bg-amber-50/70 text-amber-950'
                                        }`}
                                      >
                                        {/* 3-State Compact Buttons: Taken | Cut (Not Taken) | Due */}
                                        <div className="inline-flex items-center rounded border border-slate-200 bg-white overflow-hidden shrink-0">
                                          <button
                                            type="button"
                                            onClick={() => handleInlineSetItemStatus(student, idx, 'ISSUED')}
                                            title="Book Taken (Normal)"
                                            className={`px-1.5 py-0.5 text-[10px] font-bold transition ${
                                              isTaken ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:bg-emerald-50 hover:text-emerald-700'
                                            }`}
                                          >
                                            <Check className="w-3 h-3" />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleInlineSetItemStatus(student, idx, 'DECLINED')}
                                            title="Not Taken (Line Cut)"
                                            className={`px-1.5 py-0.5 text-[10px] font-bold border-x border-slate-200 transition ${
                                              isCut ? 'bg-slate-700 text-white' : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
                                            }`}
                                          >
                                            <Minus className="w-3 h-3" />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleInlineSetItemStatus(student, idx, 'PENDING')}
                                            title="Not Available / Due (Due Sign)"
                                            className={`px-1.5 py-0.5 text-[10px] font-bold transition ${
                                              isDue ? 'bg-amber-500 text-white' : 'text-slate-400 hover:bg-amber-50 hover:text-amber-700'
                                            }`}
                                          >
                                            <AlertTriangle className="w-3 h-3" />
                                          </button>
                                        </div>

                                        <span
                                          className={`truncate flex-1 text-[11px] font-semibold ${
                                            isCut ? 'line-through text-slate-400 decoration-slate-600 decoration-2' : ''
                                          }`}
                                          title={it.name}
                                        >
                                          {it.name}
                                        </span>

                                        {isDue && (
                                          <button
                                            type="button"
                                            onClick={() => handleInlineToggleDuePaid(student, idx)}
                                            title={it.due_paid ? 'Money already paid for this Due book (Click to mark Unpaid)' : 'Click if student already paid money for this Due book'}
                                            className={`inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded border text-[9px] font-extrabold shrink-0 transition cursor-pointer ${
                                              it.due_paid
                                                ? 'bg-emerald-600 text-white border-emerald-700 hover:bg-emerald-700'
                                                : 'bg-amber-100 text-amber-800 border-amber-300 hover:bg-amber-200'
                                            }`}
                                          >
                                            <AlertTriangle className="w-2.5 h-2.5" />
                                            <span>{it.due_paid ? 'DUE • ₹PAID' : 'DUE'}</span>
                                          </button>
                                        )}

                                        <span className="text-[10px] text-slate-400 font-mono shrink-0 hidden sm:inline">
                                          #{it.code}
                                        </span>
                                        <span className={`text-[11px] font-bold shrink-0 ${isCut ? 'line-through text-slate-400' : 'text-slate-800'}`}>
                                          ₹{it.price}
                                        </span>
                                      </div>
                                    );
                                  })
                                )}
                              </div>
                            </div>
                          );
                        })()}
                      </td>

                      {/* 3. Fees & Payment Card: Exact h-[165px], breathing gap above Save, Blue Save button */}
                      <td className="py-2 px-1.5 whitespace-nowrap align-top w-[210px]">
                        <div className={`w-full h-[165px] p-2.5 rounded-xl flex flex-col justify-between transition-all ${cardHighlightClass}`}>
                          {/* 1. Status sabse uper rahega + Net Fee */}
                          <div className="flex items-center justify-between gap-1 pb-1 border-b border-slate-200/80 shrink-0">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wide ${
                              rowStatus === 'PAID' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
                              rowStatus === 'PARTIAL' ? 'bg-amber-50 text-amber-700 border border-amber-200' :
                              'bg-red-50 text-red-700 border border-red-200'
                            }`}>
                              {rowStatus}
                            </span>
                            <span className="text-[11px] font-bold text-slate-700 font-mono">
                              Net: <span className="text-slate-900 font-extrabold">₹{rowNet}</span>
                            </span>
                          </div>

                          {/* Inputs group with comfortable py-1 height */}
                          <div className="space-y-1 flex-1 pt-1">
                            {/* 2. Pahle Concession */}
                            <div className="flex items-center gap-1.5">
                              <label className="text-[10px] font-bold text-amber-800 w-11 shrink-0 select-none">
                                Conc:
                              </label>
                              <div className="relative flex-1">
                                <span className="absolute left-2 top-1 text-xs font-bold text-amber-600 select-none pointer-events-none">₹</span>
                                <input
                                  type="number"
                                  min="0"
                                  value={rowConcession}
                                  onChange={(e) => handleRowFinanceChange(student, 'concession', e.target.value)}
                                  onKeyDown={(e) => { if (e.key === 'Enter' && isRowDirty) handleSaveStudentFinance(student); }}
                                  placeholder="0"
                                  className={`w-full pl-5 pr-2 py-1 text-right text-xs font-bold rounded-md outline-none transition ${
                                    isRowDirty
                                      ? 'border-2 border-red-500 bg-red-50 text-red-900 shadow-2xs focus:ring-1 focus:ring-red-400'
                                      : 'border border-amber-200 bg-white text-amber-900 hover:border-amber-300 focus:ring-1 focus:ring-amber-500'
                                  }`}
                                  title="Concession amount (₹)"
                                />
                              </div>
                            </div>

                            {/* 3. Uske neache Paid */}
                            <div className="flex items-center gap-1.5">
                              <label className="text-[10px] font-bold text-emerald-800 w-11 shrink-0 select-none">
                                Paid:
                              </label>
                              <div className="relative flex-1">
                                <span className="absolute left-2 top-1 text-xs font-bold text-emerald-600 select-none pointer-events-none">₹</span>
                                <input
                                  type="number"
                                  min="0"
                                  value={rowPaid}
                                  onChange={(e) => handleRowFinanceChange(student, 'paid_amount', e.target.value)}
                                  onKeyDown={(e) => { if (e.key === 'Enter' && isRowDirty) handleSaveStudentFinance(student); }}
                                  placeholder="0"
                                  className={`w-full pl-5 pr-2 py-1 text-right text-xs font-bold rounded-md outline-none transition ${
                                    isRowDirty
                                      ? 'border-2 border-red-500 bg-red-50 text-red-900 shadow-2xs focus:ring-1 focus:ring-red-400'
                                      : 'border border-emerald-200 bg-white text-emerald-900 hover:border-emerald-300 focus:ring-1 focus:ring-emerald-500'
                                  }`}
                                  title="Paid amount collected (₹)"
                                />
                              </div>
                            </div>

                            {/* 4. Due box disabled */}
                            <div className="flex items-center gap-1.5">
                              <label className="text-[10px] font-bold text-red-700 w-11 shrink-0 select-none">
                                Due:
                              </label>
                              <div className="relative flex-1">
                                <span className="absolute left-2 top-1 text-xs font-bold text-red-500 select-none pointer-events-none">₹</span>
                                <input
                                  type="text"
                                  disabled
                                  value={rowDue}
                                  className="w-full pl-5 pr-2 py-1 text-right text-xs font-extrabold rounded-md border border-slate-200 bg-slate-100 text-red-600 font-mono cursor-not-allowed select-none"
                                  title="Due Balance (Disabled / Auto-calculated)"
                                />
                              </div>
                            </div>
                          </div>

                          {/* 5. Save Button: Blue color when dirty with mt-2 breathing room */}
                          <button
                            type="button"
                            onClick={() => handleSaveStudentFinance(student)}
                            disabled={!isRowDirty || savingRows[student.id]}
                            className={`w-full inline-flex items-center justify-center gap-1.5 py-1 px-2.5 rounded-md font-bold text-xs transition shadow-2xs shrink-0 mt-2 ${
                              isRowDirty
                                ? 'bg-blue-600 hover:bg-blue-700 active:scale-95 text-white shadow-xs cursor-pointer animate-pulse'
                                : 'bg-slate-200/70 border border-slate-200 text-slate-400 cursor-not-allowed'
                            }`}
                            title={isRowDirty ? 'Click to save changes (or press Enter)' : 'Save (Disabled until changes made)'}
                          >
                            {savingRows[student.id] ? (
                              <>
                                <RefreshCw className="w-3 h-3 animate-spin text-white" />
                                <span>Saving...</span>
                              </>
                            ) : (
                              <>
                                <Save className={`w-3 h-3 ${isRowDirty ? 'text-white' : 'text-slate-400'}`} />
                                <span>{isRowDirty ? 'Save Changes' : 'Save'}</span>
                              </>
                            )}
                          </button>
                        </div>
                      </td>

                      {/* 4. Details & Remarks Card: Exact h-[165px], vertical stack, no overflow */}
                      <td className="py-2 px-1.5 align-top w-[240px]">
                        <div className={`w-full h-[165px] p-2.5 rounded-xl flex flex-col justify-between transition-all ${cardHighlightClass}`}>
                          {/* 1. Details, Bill, Edit & Delete Buttons: Top, clean horizontal row */}
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => openDetailsModal(student)}
                              className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-bold text-xs shadow-xs transition"
                              title="View Complete Student Details & Breakdown Modal"
                            >
                              <Eye className="w-3.5 h-3.5 text-white" />
                              <span>Details</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openBillForRow(student)}
                              className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 font-bold text-xs transition"
                              title="Generate & Print Student Bill"
                            >
                              <Receipt className="w-3.5 h-3.5" />
                              <span>Bill</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditStudentModal(student)}
                              className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-blue-600 hover:bg-blue-50 transition"
                              title="Edit Student Profile"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteStudent(student)}
                              disabled={deleteStudentMutation.isPending}
                              className="p-1.5 rounded-lg border border-red-200 bg-red-50 text-red-600 hover:bg-red-100 transition disabled:opacity-50"
                              title="Delete Student"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          {/* Text boxes group: clean vertical stack */}
                          <div className="space-y-1.5 flex-1 pt-1.5 flex flex-col justify-between">
                            {/* 2. Concession Reason Text Box - ONLY editable when concession > 0 */}
                            <div className="flex flex-col w-full">
                              <div className="flex items-center justify-between w-full mb-0.5">
                                <label className="text-[10px] font-bold text-amber-800 select-none">
                                  Concession Reason:
                                </label>
                                {!hasConcession && (
                                  <span className="text-[9px] font-semibold text-slate-400 italic">
                                    (Conc &gt; 0 only)
                                  </span>
                                )}
                              </div>
                              <input
                                type="text"
                                disabled={!hasConcession}
                                value={rowConcReason}
                                onChange={(e) => handleRowFinanceChange(student, 'concession_reason', e.target.value)}
                                onKeyDown={(e) => { if (e.key === 'Enter' && isRowDirty) handleSaveStudentFinance(student); }}
                                placeholder={hasConcession ? "e.g. Sibling / Staff discount" : "Locked (Enter concession first)"}
                                className={`w-full px-2 py-1 text-xs rounded-md outline-none transition ${
                                  !hasConcession
                                    ? 'border border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed placeholder:text-slate-400'
                                    : isRowDirty
                                    ? 'border-2 border-red-500 bg-red-50 text-red-900 shadow-2xs focus:ring-1 focus:ring-red-400'
                                    : 'border border-amber-200 bg-white text-slate-800 hover:border-amber-300 focus:ring-1 focus:ring-amber-500'
                                }`}
                                title={hasConcession ? "Reason for concession" : "Enter a concession amount > 0 first"}
                              />
                            </div>

                            {/* 3. Remarks Text Box - clean vertical stack, 100% inside container */}
                            <div className="flex flex-col w-full">
                              <label className="block text-[10px] font-bold text-slate-600 select-none mb-0.5">
                                Remarks:
                              </label>
                              <input
                                type="text"
                                value={rowRemarks}
                                onChange={(e) => handleRowFinanceChange(student, 'remarks', e.target.value)}
                                onKeyDown={(e) => { if (e.key === 'Enter' && isRowDirty) handleSaveStudentFinance(student); }}
                                placeholder="e.g. Fees pending till 5th"
                                className={`w-full px-2 py-1 text-xs rounded-md outline-none transition ${
                                  isRowDirty
                                    ? 'border-2 border-red-500 bg-red-50 text-red-900 shadow-2xs focus:ring-1 focus:ring-red-400'
                                    : 'border border-slate-200 bg-white text-slate-800 hover:border-slate-300 focus:ring-1 focus:ring-blue-500'
                                }`}
                                title="General student remarks"
                              />
                            </div>
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
        </>
      )}
        </>
      )}

      {/* Interactive Item Checklist & Financial Details Modal */}
      {selectedStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="p-5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Eye className="w-4 h-4 text-blue-600" />
                  <span>Student Details & Allocation:</span>
                  <span className="text-blue-600">{selectedStudent.student_name}</span>
                </h3>
                <p className="text-xs text-slate-500">
                  ID: {selectedStudent.student_id} &bull; {selectedStudent.class_grade || `Class ${selectedStudent.class_id || appliedFilters.classId}`} (Sec {selectedStudent.section || 'A'}) &bull; Father: {selectedStudent.father_name || '-'}
                </p>
              </div>
              <button
                onClick={() => setSelectedStudent(null)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-200 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Checklist items list */}
            <div className="flex-1 overflow-y-auto p-5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <div className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-2">
                  <span>Book Status Per Bundle:</span>
                  {selectedStudent.bundle_name && (
                    <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-800 border border-purple-200 text-[10px] normal-case">
                      📦 {selectedStudent.bundle_name} ({selectedStudent.bundle_code})
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 text-[10px] font-bold">
                  <button
                    type="button"
                    onClick={() => setChecklistItems((prev) => prev.map((it) => applyStatusToItem(it, 'ISSUED')))}
                    className="px-2 py-1 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100"
                  >
                    All Taken
                  </button>
                  <button
                    type="button"
                    onClick={() => setChecklistItems((prev) => prev.map((it) => applyStatusToItem(it, 'DECLINED')))}
                    className="px-2 py-1 rounded bg-slate-100 text-slate-700 border border-slate-300 hover:bg-slate-200 line-through"
                  >
                    All Not Taken
                  </button>
                  <button
                    type="button"
                    onClick={() => setChecklistItems((prev) => prev.map((it) => applyStatusToItem(it, 'PENDING')))}
                    className="px-2 py-1 rounded bg-amber-50 text-amber-800 border border-amber-300 hover:bg-amber-100"
                  >
                    All Due
                  </button>
                </div>
              </div>

              {checklistItems.map((item, idx) => {
                const itemSt = getItemStatus(item);
                const isTaken = itemSt === 'ISSUED';
                const isCut = itemSt === 'DECLINED';
                const isDue = itemSt === 'PENDING';
                return (
                  <div
                    key={idx}
                    className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 transition ${
                      isTaken
                        ? 'border-blue-300 bg-blue-50/40 shadow-xs'
                        : isCut
                        ? 'border-slate-200 bg-slate-100/70'
                        : 'border-amber-300 bg-amber-50/40'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 flex items-center gap-2 flex-wrap">
                          <span className={isCut ? 'line-through text-slate-400 decoration-slate-600 decoration-2' : ''}>
                            {item.name}
                          </span>
                          <span className="px-1.5 py-0.2 rounded text-[10px] font-semibold bg-slate-100 text-slate-600">
                            {item.item_type || 'BOOK'}
                          </span>
                          {isDue && (
                            <button
                              type="button"
                              onClick={() => toggleModalDuePaid(idx)}
                              title={item.due_paid ? 'Advance Paid for this Due book (click to mark Unpaid)' : 'Click if money already paid for this Due book'}
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-extrabold cursor-pointer transition ${
                                item.due_paid
                                  ? 'bg-emerald-600 text-white border-emerald-700 hover:bg-emerald-700'
                                  : 'bg-amber-100 text-amber-800 border-amber-300 hover:bg-amber-200'
                              }`}
                            >
                              <AlertTriangle className="w-3 h-3" />
                              <span>{item.due_paid ? 'DUE • ₹ PAID (Click to Unpaid)' : 'DUE (Click if ₹ Paid)'}</span>
                            </button>
                          )}
                          {isCut && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 text-[10px] font-bold">
                              NOT TAKEN
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Code: {item.code} {item.subject ? `• ${item.subject}` : ''}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <div className={`text-xs font-bold font-mono ${isCut ? 'line-through text-slate-400' : 'text-slate-900'}`}>
                        ₹{parseFloat(item.price).toFixed(2)}
                      </div>

                      <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white overflow-hidden shadow-2xs">
                        <button
                          type="button"
                          onClick={() => setModalItemStatus(idx, 'ISSUED')}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold transition ${
                            isTaken ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-emerald-50 hover:text-emerald-700'
                          }`}
                          title="Book Taken (Normal)"
                        >
                          <Check className="w-3 h-3" />
                          <span>Taken</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setModalItemStatus(idx, 'DECLINED')}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold border-x border-slate-200 transition ${
                            isCut ? 'bg-slate-700 text-white' : 'text-slate-600 hover:bg-slate-100'
                          }`}
                          title="Book Not Taken (Line Cut)"
                        >
                          <Minus className="w-3 h-3" />
                          <span>Not Taken</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setModalItemStatus(idx, 'PENDING')}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold transition ${
                            isDue ? 'bg-amber-500 text-white' : 'text-slate-600 hover:bg-amber-50 hover:text-amber-700'
                          }`}
                          title="Book Unavailable / Due (Due Sign)"
                        >
                          <AlertTriangle className="w-3 h-3" />
                          <span>Due</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Financial Details Summary in Footer */}
            <div className="p-5 border-t border-slate-200 bg-slate-50 space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-2.5 bg-white rounded-lg border border-slate-200 shadow-2xs">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Gross Kit Price</div>
                  <div className="text-base font-bold text-slate-900 mt-0.5 font-mono">₹{calcGross}</div>
                </div>

                <div className="p-2.5 bg-white rounded-lg border border-slate-200 shadow-2xs">
                  <div className="text-[10px] font-bold uppercase text-amber-600">Concession</div>
                  <div className="text-base font-bold text-amber-700 mt-0.5 font-mono">₹{concession || 0}</div>
                  {concessionReason && (
                    <div className="text-[10px] text-slate-500 truncate mt-0.5" title={concessionReason}>Reason: {concessionReason}</div>
                  )}
                </div>

                <div className="p-2.5 bg-white rounded-lg border border-slate-200 shadow-2xs">
                  <div className="text-[10px] font-bold uppercase text-emerald-600">Paid Amount</div>
                  <div className="text-base font-bold text-emerald-700 mt-0.5 font-mono">₹{paidAmount || 0}</div>
                </div>

                <div className="p-2.5 bg-white rounded-lg border border-slate-200 shadow-2xs">
                  <div className="text-[10px] font-bold uppercase text-red-600">Due Balance</div>
                  <div className="text-base font-bold text-red-600 mt-0.5 font-mono">₹{calcDue}</div>
                </div>
              </div>

              {/* Status and Action Buttons */}
              <div className="flex items-center justify-between pt-2">
                <div className="text-xs font-medium flex items-center gap-2">
                  <span className="text-slate-600 font-semibold">Payment Status:</span>
                  <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                    dynamicPaymentStatus === 'PAID' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
                    dynamicPaymentStatus === 'PARTIAL' ? 'bg-amber-50 text-amber-700 border border-amber-200' :
                    'bg-red-50 text-red-700 border border-red-200'
                  }`}>
                    {dynamicPaymentStatus}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setBillStudent({
                      ...selectedStudent,
                      items_checklist: checklistItems,
                      concession: parsedConcession,
                      concession_reason: concessionReason,
                      paid_amount: parsedPaid
                    })}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 font-semibold text-xs transition"
                  >
                    <Receipt className="w-3.5 h-3.5" />
                    <span>View / Print Bill</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedStudent(null)}
                    className="px-4 py-2 rounded-lg text-xs font-semibold bg-slate-200 text-slate-700 hover:bg-slate-300 transition"
                  >
                    Close Details
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveChecklist}
                    disabled={updateChecklistMutation.isPending}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs shadow-sm transition disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{updateChecklistMutation.isPending ? 'Saving...' : 'Save Items Allocation'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Register Student Modal */}
      {isRegisterOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 p-6 max-w-md w-full space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              Register Student (Class {classId} - Sec {sectionId === 1 ? 'A' : 'B'})
            </h3>

            <form onSubmit={handleRegister} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Student ID *</label>
                <input
                  type="text"
                  required
                  value={registerForm.student_id}
                  onChange={(e) => setRegisterForm({ ...registerForm, student_id: e.target.value })}
                  placeholder="e.g. TGS-2026-006"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs outline-none uppercase font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Student Name *</label>
                <input
                  type="text"
                  required
                  value={registerForm.student_name}
                  onChange={(e) => setRegisterForm({ ...registerForm, student_name: e.target.value })}
                  placeholder="e.g. Yashvardhan Singh"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Father's Name</label>
                <input
                  type="text"
                  value={registerForm.father_name}
                  onChange={(e) => setRegisterForm({ ...registerForm, father_name: e.target.value })}
                  placeholder="e.g. Ramesh Singh"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Email (Optional)</label>
                <input
                  type="email"
                  value={registerForm.email}
                  onChange={(e) => setRegisterForm({ ...registerForm, email: e.target.value })}
                  placeholder="e.g. student@school.com"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs outline-none"
                />
              </div>

              {(() => {
                const modalBundles = getBundlesForStudent(schoolId, classId);
                const selectedRegBundle = modalBundles.find((b) => String(b.id) === String(registerForm.bundle_id));
                const regBundleItems = selectedRegBundle ? (selectedRegBundle.items_json || selectedRegBundle.items || []) : [];
                return modalBundles.length > 0 ? (
                  <div className="p-3 rounded-xl bg-purple-50/70 border border-purple-200 space-y-2">
                    <label className="block text-xs font-bold text-purple-900">
                      Select Book Bundle (Assigns Kit Books &amp; Status)
                    </label>
                    <select
                      value={registerForm.bundle_id}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        const nextBundle = modalBundles.find((b) => String(b.id) === String(nextId));
                        setRegisterForm({
                          ...registerForm,
                          bundle_id: nextId,
                          item_statuses: nextBundle ? buildDefaultBundleStatuses(nextBundle) : {}
                        });
                      }}
                      className="w-full px-3 py-2 border border-purple-300 rounded-lg text-xs bg-white font-semibold text-purple-950 outline-none"
                    >
                      <option value="">-- None (Manual Checklist Selection) --</option>
                      {modalBundles.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.bundle_name} — ₹{parseFloat(b.bundle_price || 0).toFixed(0)} ({b.remaining_qty} bundles left)
                        </option>
                      ))}
                    </select>

                    {selectedRegBundle && regBundleItems.length > 0 && (
                      <div className="max-h-40 overflow-y-auto space-y-1 pt-1 border-t border-purple-200/80">
                        {regBundleItems.map((bItem, bIdx) => {
                          const code = (bItem.item_code || bItem.code || '').toString().trim().toUpperCase();
                          const { item_status: st, due_paid: duePaid } = getBundleStatusEntry(registerForm.item_statuses?.[code]);
                          return (
                            <div key={bIdx} className="flex items-center justify-between gap-2 bg-white px-2 py-1 rounded-lg border border-purple-100 text-[11px]">
                              <span className={`truncate flex-1 font-semibold ${st === 'DECLINED' ? 'line-through text-slate-400' : 'text-slate-800'}`}>
                                {bItem.item_name || bItem.name}
                              </span>
                              <div className="flex items-center gap-1 shrink-0">
                                {st === 'PENDING' && (
                                  <button
                                    type="button"
                                    onClick={() => setRegisterForm((prev) => ({
                                      ...prev,
                                      item_statuses: {
                                        ...prev.item_statuses,
                                        [code]: { item_status: 'PENDING', due_paid: !duePaid }
                                      }
                                    }))}
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                                      duePaid
                                        ? 'bg-emerald-600 text-white border-emerald-700'
                                        : 'bg-amber-50 text-amber-800 border-amber-300'
                                    }`}
                                    title="Toggle if Due book money is already paid"
                                  >
                                    {duePaid ? '₹ Paid' : 'Unpaid'}
                                  </button>
                                )}
                                <div className="inline-flex rounded border border-slate-200 overflow-hidden shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => setRegisterForm((prev) => ({
                                      ...prev,
                                      item_statuses: { ...prev.item_statuses, [code]: { item_status: 'ISSUED', due_paid: false } }
                                    }))}
                                    className={`px-1.5 py-0.5 text-[10px] font-bold ${st === 'ISSUED' ? 'bg-emerald-600 text-white' : 'text-slate-500 hover:bg-emerald-50'}`}
                                  >
                                    Taken
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setRegisterForm((prev) => ({
                                      ...prev,
                                      item_statuses: { ...prev.item_statuses, [code]: { item_status: 'DECLINED', due_paid: false } }
                                    }))}
                                    className={`px-1.5 py-0.5 text-[10px] font-bold border-x border-slate-200 ${st === 'DECLINED' ? 'bg-slate-700 text-white' : 'text-slate-500 hover:bg-slate-100'}`}
                                  >
                                    Cut
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setRegisterForm((prev) => ({
                                      ...prev,
                                      item_statuses: { ...prev.item_statuses, [code]: { item_status: 'PENDING', due_paid: false } }
                                    }))}
                                    className={`px-1.5 py-0.5 text-[10px] font-bold ${st === 'PENDING' ? 'bg-amber-500 text-white' : 'text-slate-500 hover:bg-amber-50'}`}
                                  >
                                    Due
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : null;
              })()}

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="auto_check"
                  disabled={Boolean(registerForm.bundle_id)}
                  checked={Boolean(registerForm.bundle_id) ? false : registerForm.auto_check_all}
                  onChange={(e) => setRegisterForm({ ...registerForm, auto_check_all: e.target.checked })}
                  className="w-4 h-4 text-blue-600 rounded disabled:opacity-40"
                />
                <label htmlFor="auto_check" className={`text-xs font-medium ${registerForm.bundle_id ? 'text-slate-400' : 'text-slate-700'}`}>
                  Auto-tick all NCERT books as purchased
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setIsRegisterOpen(false)}
                  className="px-3 py-2 rounded-lg text-xs text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={registerStudentMutation.isPending}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 shadow-sm disabled:opacity-50"
                >
                  {registerStudentMutation.isPending ? 'Registering...' : 'Register Student'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Upload Student Roster Excel Modal */}
      {isUploadOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 p-6 max-w-md w-full space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-blue-600" />
                <span>Bulk Upload Students Roster</span>
              </h3>
              <button
                type="button"
                onClick={() => {
                  setIsUploadOpen(false);
                  setUploadStatus(null);
                  setUploadFile(null);
                }}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold leading-none p-1"
                title="Close"
              >
                &times;
              </button>
            </div>

            <p className="text-xs text-slate-500">
              Bulk enroll students for a school. <strong>Class</strong> must match Master Classes (0 rows saved if any row fails validation).
            </p>

            {/* School Warning if No School in List */}
            {schools.length === 0 && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs space-y-2">
                <div className="flex items-center gap-2 font-bold text-amber-800">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>No school found in the list!</span>
                </div>
                <p className="text-[11px] text-amber-700 leading-relaxed">
                  There are no schools registered yet. Please go to &apos;Manage Schools&apos; to register a school before uploading student rosters.
                </p>
                <a
                  href="/manage-schools"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold transition shadow-xs"
                >
                  <School className="w-3.5 h-3.5" />
                  <span>Go to Manage Schools</span>
                </a>
              </div>
            )}

            {/* Real-time Inline Upload Status & Detailed Validation Errors */}
            {uploadStatus && (
              <div className={`p-3 rounded-xl border text-xs space-y-2.5 ${
                uploadStatus.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}>
                <div className="flex items-start gap-2 font-semibold">
                  {uploadStatus.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  )}
                  <span className="whitespace-pre-line">{uploadStatus.message}</span>
                </div>

                {uploadStatus.type === 'error' && Array.isArray(uploadStatus.data?.errors) && uploadStatus.data.errors.length > 0 && (
                  <div className="space-y-2">
                    <div className="max-h-48 overflow-y-auto rounded-lg border border-red-200 bg-white">
                      <table className="w-full text-left text-[11px]">
                        <thead className="bg-red-100/70 text-red-900 font-bold sticky top-0">
                          <tr>
                            <th className="py-1.5 px-2">Row</th>
                            <th className="py-1.5 px-2">Student ID / Name</th>
                            <th className="py-1.5 px-2">Column</th>
                            <th className="py-1.5 px-2">Value</th>
                            <th className="py-1.5 px-2">Reason</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-red-100">
                          {uploadStatus.data.errors.map((errItem, idx) => (
                            <tr key={`${errItem.row_number}-${errItem.field}-${idx}`}>
                              <td className="py-1 px-2 font-mono font-bold text-slate-700">#{errItem.row_number}</td>
                              <td className="py-1 px-2">
                                <div className="font-mono font-semibold text-slate-900">{errItem.student_id}</div>
                                <div className="text-[10px] text-slate-500">{errItem.student_name}</div>
                              </td>
                              <td className="py-1 px-2 font-bold text-red-700">{errItem.field}</td>
                              <td className="py-1 px-2 font-mono text-slate-800">{errItem.value}</td>
                              <td className="py-1 px-2 text-red-800">{errItem.reason}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {Array.isArray(uploadStatus.data.allowed_classes) && (
                      <div className="p-2 rounded-lg bg-white border border-slate-200 text-[10px] text-slate-600">
                        <strong>Allowed Master Classes:</strong> {uploadStatus.data.allowed_classes.join(', ')}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <form onSubmit={handleUploadRoster} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Target School *</label>
                <select
                  value={uploadSchoolId || schoolId || ''}
                  disabled={schools.length === 0}
                  onChange={(e) => setUploadSchoolId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white font-semibold outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50 disabled:bg-slate-100"
                >
                  {schools.length === 0 ? (
                    <option value="">No school available in list</option>
                  ) : (
                    schools.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.code} &bull; {s.curriculum || 'NCERT'})
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div className={`border-2 border-dashed rounded-xl p-5 text-center transition ${
                schools.length === 0 ? 'border-slate-200 opacity-50 bg-slate-50 cursor-not-allowed' : 'border-slate-300 hover:border-blue-500 cursor-pointer'
              }`}>
                <input
                  type="file"
                  accept=".xlsx, .xls, .csv"
                  required
                  disabled={schools.length === 0 || uploadRosterMutation.isPending}
                  onChange={(e) => {
                    setUploadStatus(null);
                    setUploadFile(e.target.files[0]);
                  }}
                  className="w-full text-xs text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 disabled:opacity-50"
                />
                <p className="text-[11px] text-slate-400 mt-2">
                  Columns: [Student ID, Student Name, Father Name, Class, Section, Email] &bull; <strong>Max 500 rows per upload</strong>
                </p>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsUploadOpen(false);
                    setUploadStatus(null);
                    setUploadFile(null);
                  }}
                  className="px-3 py-2 rounded-lg text-xs text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={schools.length === 0 || uploadRosterMutation.isPending || !uploadFile}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 shadow-sm disabled:opacity-50 flex items-center gap-1.5"
                >
                  {uploadRosterMutation.isPending && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                  <span>{uploadRosterMutation.isPending ? 'Processing...' : 'Upload & Process'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Student Profile Modal */}
      {editingStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 p-6 max-w-lg w-full space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Edit2 className="w-4 h-4 text-blue-600" />
                <span>Edit Student Details</span>
              </h3>
              <button
                type="button"
                onClick={() => setEditingStudent(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEditStudent} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Student ID *</label>
                  <input
                    type="text"
                    required
                    value={editStudentForm.student_id}
                    onChange={(e) => setEditStudentForm({ ...editStudentForm, student_id: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs outline-none uppercase font-mono focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Student Name *</label>
                  <input
                    type="text"
                    required
                    value={editStudentForm.student_name}
                    onChange={(e) => setEditStudentForm({ ...editStudentForm, student_name: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Father Name</label>
                  <input
                    type="text"
                    value={editStudentForm.father_name}
                    onChange={(e) => setEditStudentForm({ ...editStudentForm, father_name: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Email</label>
                  <input
                    type="email"
                    value={editStudentForm.email}
                    onChange={(e) => setEditStudentForm({ ...editStudentForm, email: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">School *</label>
                <select
                  required
                  value={editStudentForm.school_id}
                  onChange={(e) => setEditStudentForm({ ...editStudentForm, school_id: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white font-semibold outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {schools.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Class *</label>
                  <select
                    required
                    value={editStudentForm.class_id}
                    onChange={(e) => setEditStudentForm({ ...editStudentForm, class_id: parseInt(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white font-semibold outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {availableClassesList.length === 0 ? (
                      <option value={editStudentForm.class_id}>Class {editStudentForm.class_id}</option>
                    ) : (
                      availableClassesList.map((c) => (
                        <option key={c.id} value={c.class_number || c.id}>{c.name}</option>
                      ))
                    )}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Section *</label>
                  <select
                    required
                    value={editStudentForm.section_id}
                    onChange={(e) => setEditStudentForm({ ...editStudentForm, section_id: parseInt(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white font-semibold outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value={1}>Section A</option>
                    <option value={2}>Section B</option>
                    <option value={3}>Section C</option>
                    <option value={4}>Section D</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Remarks</label>
                <input
                  type="text"
                  value={editStudentForm.remarks}
                  onChange={(e) => setEditStudentForm({ ...editStudentForm, remarks: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {(Number(editStudentForm.school_id) !== Number(editingStudent.school_id) ||
                Number(editStudentForm.class_id) !== Number(editingStudent.class_id)) && (
                <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-800 font-semibold">
                  Note: Changing School or Class will reset the student&apos;s book checklist for the new class and return previously issued items to stock.
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingStudent(null)}
                  className="px-3.5 py-2 rounded-lg text-xs text-slate-600 hover:bg-slate-100 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={updateStudentMutation.isPending}
                  className="px-4 py-2 rounded-lg text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-sm disabled:opacity-50"
                >
                  {updateStudentMutation.isPending ? 'Updating...' : 'Update Student'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Assign Book Bundle & Per-Book Status Modal */}
      {bundleModalStudent && (() => {
        const available = getBundlesForStudent(bundleModalStudent.school_id, bundleModalStudent.class_id);
        const activeBundle = available.find((b) => String(b.id) === String(bundleModalBundleId)) || available[0];
        const bItems = activeBundle ? (activeBundle.items_json || activeBundle.items || []) : [];

        let takenCnt = 0;
        let cutCnt = 0;
        let dueCnt = 0;
        let bundleBillTotal = 0;

        bItems.forEach((bi) => {
          const code = (bi.item_code || bi.code || '').toString().trim().toUpperCase();
          const { item_status: st, due_paid: duePaid } = getBundleStatusEntry(bundleItemStatuses[code]);
          const qtyPer = Math.max(1, parseInt(bi.qty_per_bundle) || 1);
          const price = parseFloat(bi.price) || 0;
          if (st === 'ISSUED') {
            takenCnt += 1;
            bundleBillTotal += price * qtyPer;
          } else if (st === 'DECLINED') {
            cutCnt += 1;
          } else {
            dueCnt += 1;
            if (duePaid) bundleBillTotal += price * qtyPer;
          }
        });

        const setAllBundleModalStatus = (statusVal) => {
          const next = {};
          bItems.forEach((bi) => {
            const code = (bi.item_code || bi.code || '').toString().trim().toUpperCase();
            if (!code) return;
            const qtyPer = Math.max(1, parseInt(bi.qty_per_bundle) || 1);
            const hasPacked = (parseInt(bi.prepared_qty) || 0) > 0;
            const rem = parseInt(bi.remaining_qty) || 0;
            const isOut = hasPacked && rem < qtyPer;
            next[code] = {
              item_status: (statusVal === 'ISSUED' && isOut) ? 'PENDING' : statusVal,
              due_paid: false
            };
          });
          setBundleItemStatuses(next);
        };

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
            <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
              <div className="p-5 border-b border-slate-200 flex items-center justify-between bg-purple-50/60">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                    <Package className="w-5 h-5 text-purple-600" />
                    <span>Assign Bundle &amp; Book Status:</span>
                    <span className="text-purple-700">{bundleModalStudent.student_name}</span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    ID: {bundleModalStudent.student_id} &bull; {bundleModalStudent.class_grade} (Sec {bundleModalStudent.section || 'A'})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setBundleModalStudent(null)}
                  className="p-1 rounded-lg text-slate-400 hover:bg-slate-200 transition"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 flex-1 overflow-y-auto space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Select Book Bundle</label>
                  <select
                    value={bundleModalBundleId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      const nextB = available.find((b) => String(b.id) === String(nextId));
                      setBundleModalBundleId(nextId);
                      setBundleItemStatuses(buildDefaultBundleStatuses(nextB, bundleModalStudent.items_checklist, bundleModalStudent.bundle_id));
                    }}
                    className="w-full px-3 py-2 border border-purple-300 rounded-lg text-xs bg-white font-semibold text-purple-950 outline-none focus:ring-2 focus:ring-purple-500"
                  >
                    {available.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.bundle_name} ({b.bundle_code}) — ₹{parseFloat(b.bundle_price || 0).toFixed(0)} ({b.remaining_qty} ready)
                      </option>
                    ))}
                  </select>
                </div>

                {/* Legend & Quick Buttons */}
                <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px]">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-semibold text-slate-700">✓ Taken = Normal</span>
                    <span className="font-semibold text-slate-500 line-through">Not Taken = Line Cut</span>
                    <span className="inline-flex items-center gap-1 font-bold text-amber-800">
                      <AlertTriangle className="w-3 h-3 text-amber-600" />
                      Due = Due Sign
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 font-bold">
                    <button
                      type="button"
                      onClick={() => setAllBundleModalStatus('ISSUED')}
                      className="px-2 py-1 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 text-[10px]"
                    >
                      All Taken
                    </button>
                    <button
                      type="button"
                      onClick={() => setAllBundleModalStatus('DECLINED')}
                      className="px-2 py-1 rounded bg-slate-100 text-slate-700 border border-slate-300 hover:bg-slate-200 text-[10px] line-through"
                    >
                      All Cut
                    </button>
                    <button
                      type="button"
                      onClick={() => setAllBundleModalStatus('PENDING')}
                      className="px-2 py-1 rounded bg-amber-50 text-amber-800 border border-amber-300 hover:bg-amber-100 text-[10px]"
                    >
                      All Due
                    </button>
                  </div>
                </div>

                {/* Bundle Books List */}
                <div className="space-y-2">
                  {bItems.map((bi, idx) => {
                    const code = (bi.item_code || bi.code || '').toString().trim().toUpperCase();
                    const qtyPer = Math.max(1, parseInt(bi.qty_per_bundle) || 1);
                    const hasPacked = (parseInt(bi.prepared_qty) || 0) > 0;
                    const rem = parseInt(bi.remaining_qty) || 0;
                    const isOut = hasPacked && rem < qtyPer;
                    const { item_status: currentSt, due_paid: duePaid } = getBundleStatusEntry(bundleItemStatuses[code]);
                    const isTaken = currentSt === 'ISSUED';
                    const isCut = currentSt === 'DECLINED';
                    const isDue = currentSt === 'PENDING';

                    return (
                      <div
                        key={code || idx}
                        className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 transition ${
                          isTaken
                            ? 'border-emerald-200 bg-emerald-50/30'
                            : isCut
                            ? 'border-slate-200 bg-slate-100/70'
                            : 'border-amber-300 bg-amber-50/50'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className={`text-xs font-bold ${isCut ? 'line-through text-slate-400 decoration-slate-600 decoration-2' : 'text-slate-900'}`}>
                              {bi.item_name || bi.name}
                            </span>
                            {isDue && (
                              <button
                                type="button"
                                onClick={() => setBundleItemStatuses((prev) => ({
                                  ...prev,
                                  [code]: { item_status: 'PENDING', due_paid: !duePaid }
                                }))}
                                className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border text-[10px] font-extrabold cursor-pointer transition ${
                                  duePaid
                                    ? 'bg-emerald-600 text-white border-emerald-700 hover:bg-emerald-700'
                                    : 'bg-amber-100 text-amber-800 border-amber-300 hover:bg-amber-200'
                                }`}
                                title="Click to toggle if money for this Due book is already paid"
                              >
                                <AlertTriangle className="w-3 h-3" />
                                <span>{duePaid ? 'DUE • ₹ PAID' : 'DUE (Click if ₹ Paid)'}</span>
                              </button>
                            )}
                            {isOut && (
                              <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-bold">
                                Out of Stock in Bundle
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            <span className="font-mono">{code}</span> &bull; {bi.subject || '-'} &bull; Qty: {qtyPer} &bull; ₹{parseFloat(bi.price || 0).toFixed(2)}
                            {hasPacked && (
                              <span className={`ml-2 font-semibold ${rem > 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                                ({rem} left)
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white overflow-hidden shrink-0">
                          <button
                            type="button"
                            disabled={isOut}
                            onClick={() => setBundleItemStatuses((prev) => ({ ...prev, [code]: { item_status: 'ISSUED', due_paid: false } }))}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold transition disabled:opacity-40 disabled:cursor-not-allowed ${
                              isTaken ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-emerald-50 hover:text-emerald-700'
                            }`}
                          >
                            <Check className="w-3 h-3" />
                            <span>Taken</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setBundleItemStatuses((prev) => ({ ...prev, [code]: { item_status: 'DECLINED', due_paid: false } }))}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold border-x border-slate-200 transition ${
                              isCut ? 'bg-slate-700 text-white' : 'text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            <Minus className="w-3 h-3" />
                            <span>Not Taken</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setBundleItemStatuses((prev) => ({ ...prev, [code]: { item_status: 'PENDING', due_paid: duePaid } }))}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold transition ${
                              isDue ? 'bg-amber-500 text-white' : 'text-slate-600 hover:bg-amber-50 hover:text-amber-700'
                            }`}
                          >
                            <AlertTriangle className="w-3 h-3" />
                            <span>Due</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="p-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold">
                    ✓ {takenCnt} Taken
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-300 font-bold line-through">
                    {cutCnt} Not Taken
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-300 font-bold">
                    <AlertTriangle className="w-3 h-3 text-amber-600" />
                    {dueCnt} Due
                  </span>
                  <span className="font-extrabold text-slate-900 ml-1">
                    Bill Total: ₹{bundleBillTotal.toFixed(2)}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setBundleModalStudent(null)}
                    className="px-4 py-2 rounded-lg text-xs font-semibold bg-slate-200 text-slate-700 hover:bg-slate-300 transition"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={applyBundleMutation.isPending || !activeBundle}
                    onClick={() => applyBundleMutation.mutate({
                      bundleId: activeBundle.id,
                      studentId: bundleModalStudent.id,
                      itemStatuses: bundleItemStatuses
                    })}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs shadow-sm transition disabled:opacity-50"
                  >
                    <Package className="w-3.5 h-3.5" />
                    <span>{applyBundleMutation.isPending ? 'Assigning...' : 'Assign Bundle & Save'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Student Bill / Fee Invoice Modal */}
      <StudentBillModal
        student={billStudent}
        onClose={() => setBillStudent(null)}
      />
    </div>
  );
}
