import { useAuth } from '../../context/AuthContext';
import { StaffPasswordDialog } from '../../components/staff/StaffPasswordDialog';
import { IssuedCredentialsDialog } from '../../components/staff/IssuedCredentialsDialog';
import type { IssuedCredential } from '../../components/staff/IssuedCredentialsDialog';
import React, { useEffect, useRef, useState } from 'react';
import {
  Users,
  UserPlus,
  Key,
  Lock,
  Unlock,
  Trash2,
  Edit,
  Search,
  Check,
  X,
  AlertCircle,
  School,
  Award,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  Download,
  UploadCloud,
  CheckCircle2,
  AlertTriangle,
  FileText,
  Phone
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { adminApi } from '../../services/api';
import { StudentAvatar } from '../../components/common/StudentAvatar';

const ANIMAL_AVATARS = ['lion', 'panda', 'rabbit', 'bear', 'fox', 'koala', 'monkey', 'cat', 'dog', 'elephant'];
const getRandomAnimal = () => ANIMAL_AVATARS[Math.floor(Math.random() * ANIMAL_AVATARS.length)];

export const AdminUsersPage: React.FC = () => {
  const { user: currentUser, logout } = useAuth();
  const requestVersion = useRef(0);
  const [passwordUser, setPasswordUser] = useState<any>(null);
  const [issuedCredentials, setIssuedCredentials] = useState<IssuedCredential[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [classrooms, setClassrooms] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters & Pagination
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  // Modals
  const [createTeacherModal, setCreateTeacherModal] = useState(false);
  const [createChildModal, setCreateChildModal] = useState(false);
  const [editUserModal, setEditUserModal] = useState<any | null>(null);
  const [resetPinModal, setResetPinModal] = useState<any | null>(null);

  // Confirmation Modal for critical account actions (Lock/Unlock, Delete)
  const [confirmActionModal, setConfirmActionModal] = useState<{
    type: 'TOGGLE_STATUS' | 'DELETE_USER';
    user: any;
    title: string;
    impactWarning: string;
    confirmBtnText: string;
    confirmBtnColor: 'danger' | 'primary';
  } | null>(null);
  const [actionSubmitting, setActionSubmitting] = useState(false);

  // Bulk Excel Student Import state
  const [bulkImportModalOpen, setBulkImportModalOpen] = useState(false);
  const [bulkExcelRows, setBulkExcelRows] = useState<any[]>([]);
  const [bulkExcelFileName, setBulkExcelFileName] = useState('');
  const [bulkTargetClass, setBulkTargetClass] = useState('');
  const [bulkDefaultAgeGroup, setBulkDefaultAgeGroup] = useState('3-4');
  const [isSubmittingBulk, setIsSubmittingBulk] = useState(false);

  // Forms
  const [teacherForm, setTeacherForm] = useState({
    name: '',
    username: '',
    email: '',
    password: '',
    contact: '',
    assignedClass: ''
  });

  const [childForm, setChildForm] = useState({
    name: '',
    username: '',
    pin: '',
    ageGroupCode: '3-4',
    assignedClass: '',
    contact: ''
  });

  const [editForm, setEditForm] = useState({
    name: '',
    email: '',
    username: '',
    contact: '',
    assignedClass: '',
    ageGroupCode: '3-4',
    status: 'ACTIVE'
  });

  const [newPin, setNewPin] = useState('');

  // Alert
  const [alert, setAlert] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    loadClassrooms();
  }, []);

  useEffect(() => {
    loadUsers();
  }, [page, roleFilter, search]);

  const showAlert = (type: 'success' | 'error', message: string) => {
    setAlert({ type, message });
    setTimeout(() => setAlert(null), 4000);
  };

  const loadClassrooms = async () => {
    try {
      const res = await adminApi.getClassrooms();
      if (res.success) setClassrooms(res.data);
    } catch (e) {
      console.warn('Could not load classrooms for user modal', e);
    }
  };

  const loadUsers = async () => {
    const version = ++requestVersion.current;
    try {
      setLoading(true);
      const res = await adminApi.getUsers({
        page,
        limit: 20,
        role: roleFilter !== 'ALL' ? roleFilter : undefined,
        search: search.trim() || undefined
      });
      if (version === requestVersion.current && res.success) {
        if (res.credentials?.length) setIssuedCredentials(res.credentials);
        setUsers(res.data);
        setTotalPages(res.pages || 1);
        setTotalCount(res.total || 0);
      }
    } catch (err: any) {
      if (version === requestVersion.current) showAlert('error', err?.message || 'Không thể tải danh sách tài khoản.');
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  };

  const normalizePhone = (value: string) => value.trim().replace(/[\s.-]/g, '');
  const isValidVnPhone = (value: string) => {
    const cleaned = normalizePhone(value);
    return !cleaned || /^(0|\+84)(3|5|7|8|9)\d{8}$/.test(cleaned);
  };

  // ── CREATE TEACHER ────────────────────────────────────────────────────────
  const handleCreateTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teacherForm.name || !teacherForm.username || !teacherForm.email || !teacherForm.password) {
      showAlert('error', 'Vui lòng điền đầy đủ các thông tin bắt buộc.');
      return;
    }
    if (!isValidVnPhone(teacherForm.contact)) {
      showAlert('error', 'Số điện thoại không hợp lệ (ví dụ: 0901234567 hoặc +84901234567).');
      return;
    }
    try {
      const res = await adminApi.createTeacher({ ...teacherForm, contact: normalizePhone(teacherForm.contact), avatar: getRandomAnimal() });
      if (res.success) {
        if (res.credentials?.length) setIssuedCredentials(res.credentials);
        showAlert('success', `Đã tạo tài khoản Giáo viên ${teacherForm.name} thành công!`);
        setCreateTeacherModal(false);
        setTeacherForm({ name: '', username: '', email: '', password: '', contact: '', assignedClass: '' });
        loadUsers();
      }
    } catch (err: any) {
      showAlert('error', err?.message || 'Tạo tài khoản giáo viên thất bại.');
    }
  };

  // ── CREATE CHILD ──────────────────────────────────────────────────────────
  const handleCreateChild = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!childForm.name || !childForm.pin) {
      showAlert('error', 'Vui lòng nhập tên học sinh và mã PIN 4 số.');
      return;
    }
    if (!/^\d{4}$/.test(childForm.pin)) {
      showAlert('error', 'Mã PIN phải đúng 4 chữ số (0-9).');
      return;
    }
    if (!isValidVnPhone(childForm.contact)) {
      showAlert('error', 'Số điện thoại không hợp lệ (ví dụ: 0901234567 hoặc +84901234567).');
      return;
    }
    try {
      const res = await adminApi.createChild({ ...childForm, contact: normalizePhone(childForm.contact), avatar: getRandomAnimal() });
      if (res.success) {
        if (res.credentials?.length) setIssuedCredentials(res.credentials);
        showAlert('success', `Đã tạo tài khoản Học sinh ${childForm.name} thành công!`);
        setCreateChildModal(false);
        setChildForm({ name: '', username: '', pin: '', ageGroupCode: '3-4', assignedClass: '', contact: '' });
        loadUsers();
      }
    } catch (err: any) {
      showAlert('error', err?.message || 'Tạo tài khoản học sinh thất bại.');
    }
  };

  // ── EDIT USER ─────────────────────────────────────────────────────────────
  const handleOpenEdit = (user: any) => {
    setEditUserModal(user);
    setEditForm({
      name: user.name,
      email: user.email || '',
      username: user.username || '',
      contact: user.contact || '',
      assignedClass: user.assignedClass?._id || user.assignedClass || '',
      ageGroupCode: user.ageGroupCode || '3-4',
      status: user.status || 'ACTIVE'
    });
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editUserModal) return;
    if (!isValidVnPhone(editForm.contact)) {
      showAlert('error', 'Số điện thoại không hợp lệ (ví dụ: 0901234567 hoặc +84901234567).');
      return;
    }
    try {
      const res = await adminApi.updateUser(editUserModal._id, { ...editForm, contact: normalizePhone(editForm.contact) });
      if (res.success) {
        if (res.credentials?.length) setIssuedCredentials(res.credentials);
        showAlert('success', res.message || 'Cập nhật tài khoản thành công!');
        setEditUserModal(null);
        loadUsers();
      }
    } catch (err: any) {
      showAlert('error', err?.message || 'Cập nhật tài khoản thất bại.');
    }
  };

  // ── RESET PIN ─────────────────────────────────────────────────────────────
  const handleResetPinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const pin = newPin.trim();
    if (!resetPinModal || !/^\d{4}$/.test(pin)) {
      showAlert('error', 'Mã PIN mới phải gồm đúng 4 chữ số (0-9).');
      return;
    }
    if (/^(1234|(\d)\2{3})$/.test(pin)) {
      showAlert('error', 'Mã PIN quá dễ đoán (không được dùng 1234 hoặc 4 chữ số trùng nhau như 0000, 1111...). Vui lòng chọn mã PIN bảo mật hơn.');
      return;
    }
    try {
      const res = await adminApi.resetChildPin(resetPinModal._id, pin);
      if (res.success) {
        if (res.credentials?.length) setIssuedCredentials(res.credentials);
        showAlert('success', res.message || 'Đặt lại mã PIN thành công!');
        setResetPinModal(null);
        setNewPin('');
        loadUsers();
      }
    } catch (err: any) {
      showAlert('error', err?.message || 'Đặt lại PIN thất bại.');
    }
  };

  // ── TOGGLE STATUS PROMPT ──────────────────────────────────────────────────
  const handlePromptToggleStatus = (user: any) => {
    const isLocking = user.status === 'ACTIVE';
    setConfirmActionModal({
      type: 'TOGGLE_STATUS',
      user,
      title: isLocking ? 'Xác Nhận Khóa Tài Khoản' : 'Xác Nhận Mở Khóa Tài Khoản',
      impactWarning: isLocking
        ? `Tài khoản của ${user.name} sẽ bị khóa tạm thời. Người dùng này sẽ KHÔNG THỂ đăng nhập vào hệ thống (cả Web và App) cho đến khi được Admin mở khóa lại.`
        : `Tài khoản của ${user.name} sẽ được kích hoạt lại. Người dùng có thể đăng nhập và tiếp tục hoạt động học tập/giảng dạy bình thường.`,
      confirmBtnText: isLocking ? 'Khóa Tài Khoản' : 'Mở Khóa Tài Khoản',
      confirmBtnColor: isLocking ? 'danger' : 'primary'
    });
  };

  // ── DELETE USER PROMPT ────────────────────────────────────────────────────
  const handlePromptDeleteUser = (user: any) => {
    setConfirmActionModal({
      type: 'DELETE_USER',
      user,
      title: 'Xác Nhận Hủy / Xóa Tài Khoản',
      impactWarning: `Bạn có chắc chắn muốn xóa tài khoản của "${user.name}"? Tài khoản sẽ bị đưa vào trạng thái vô hiệu hóa và gỡ khỏi các lớp học liên quan. Dữ liệu học bạ và kết quả học tập trong quá khứ vẫn được lưu vết an toàn.`,
      confirmBtnText: 'Xác Nhận Xóa Tài Khoản',
      confirmBtnColor: 'danger'
    });
  };

  // ── CONFIRM ACTION HANDLER ────────────────────────────────────────────────
  const handleConfirmAction = async () => {
    if (!confirmActionModal) return;
    setActionSubmitting(true);
    try {
      if (confirmActionModal.type === 'TOGGLE_STATUS') {
        const res = await adminApi.toggleUserStatus(confirmActionModal.user._id);
        if (res.success) {
          if (res.credentials?.length) setIssuedCredentials(res.credentials);
          showAlert('success', res.message || 'Thay đổi trạng thái tài khoản thành công!');
          setConfirmActionModal(null);
          loadUsers();
        }
      } else if (confirmActionModal.type === 'DELETE_USER') {
        const res = await adminApi.deleteUser(confirmActionModal.user._id);
        if (res.success) {
          if (res.credentials?.length) setIssuedCredentials(res.credentials);
          showAlert('success', res.message || 'Đã hủy tài khoản thành công.');
          setConfirmActionModal(null);
          loadUsers();
        }
      }
    } catch (err: any) {
      showAlert('error', err?.message || 'Thao tác tài khoản thất bại.');
    } finally {
      setActionSubmitting(false);
    }
  };

  const getRoleBadge = (role: string) => {
    switch (role) {
      case 'ADMIN':
        return <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-purple-100 text-purple-950 border border-purple-200">ADMIN</span>;
      case 'TEACHER':
        return <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-emerald-100 text-emerald-950 border border-emerald-200">GIÁO VIÊN</span>;
      default:
        return <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-amber-100 text-amber-950 border border-amber-200">HỌC SINH</span>;
    }
  };

  // ── EXCEL BULK IMPORT STUDENTS HELPERS ────────────────────────────────────
  const downloadSampleExcelTemplate = () => {
    const sampleData = [
      {
        'Họ và tên': 'Nguyễn Hoàng Nam',
        'Ngày sinh': '2021-05-15',
        'Mã PIN': '2468',
        'SĐT Phụ huynh': '0901234567',
        'Nhóm tuổi': '3-4'
      },
      {
        'Họ và tên': 'Trần Mai Anh',
        'Ngày sinh': '2020-08-20',
        'Mã PIN': '3579',
        'SĐT Phụ huynh': '0912345678',
        'Nhóm tuổi': '4-5'
      },
      {
        'Họ và tên': 'Lê Minh Khang',
        'Ngày sinh': '2019-11-02',
        'Mã PIN': '',
        'SĐT Phụ huynh': '0987654321',
        'Nhóm tuổi': '5-6'
      }
    ];

    const ws = XLSX.utils.json_to_sheet(sampleData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'DanhSachHocSinh');
    XLSX.writeFile(wb, 'Mau_Danh_Sach_Hoc_Sinh_KCEnglishKids.xlsx');
  };

  const handleBulkFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setBulkExcelFileName(file.name);
    const reader = new FileReader();

    reader.onload = (evt) => {
      try {
        const bstr = evt.target?.result;
        const wb = XLSX.read(bstr, { type: 'binary', cellDates: true });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        const rawData: any[] = XLSX.utils.sheet_to_json(ws, { defval: '' });

        if (!rawData || rawData.length === 0) {
          showAlert('error', 'File không có dữ liệu học sinh.');
          return;
        }

        const parsedRows = rawData.map((item, idx) => {
          // Clean keys by trimming whitespace
          const cleaned: Record<string, any> = {};
          for (const key of Object.keys(item)) {
            cleaned[key.trim()] = item[key];
          }

          const rawName =
            cleaned.name ||
            cleaned.fullName ||
            cleaned['Họ và tên'] ||
            cleaned['Họ tên'] ||
            cleaned['Tên học sinh'] ||
            cleaned['Tên'] ||
            cleaned['FullName'] ||
            cleaned['Học sinh'] ||
            '';
          const name = String(rawName).trim();

          let rawPin = cleaned.pin || cleaned['Mã PIN'] || cleaned['Mã pin'] || cleaned['PIN'] || '';
          rawPin = String(rawPin).trim();
          if (/^\d{1,3}$/.test(rawPin)) {
            rawPin = rawPin.padStart(4, '0');
          }

          let rawDob = cleaned.dob || cleaned.birthDate || cleaned['Ngày sinh'] || cleaned['Ngay sinh'] || cleaned['BirthDate'] || '';
          let dobStr = '';
          if (rawDob) {
            if (rawDob instanceof Date && !isNaN(rawDob.getTime())) {
              const yyyy = rawDob.getFullYear();
              const mm = String(rawDob.getMonth() + 1).padStart(2, '0');
              const dd = String(rawDob.getDate()).padStart(2, '0');
              dobStr = `${yyyy}-${mm}-${dd}`;
            } else if (typeof rawDob === 'string') {
              dobStr = rawDob.trim();
            }
          }

          const rawContact =
            cleaned.contact ||
            cleaned.parentContact ||
            cleaned.phone ||
            cleaned['SĐT Phụ huynh'] ||
            cleaned['Số điện thoại'] ||
            cleaned['SĐT'] ||
            cleaned['Điện thoại'] ||
            cleaned['Phone'] ||
            '';
          const contact = String(rawContact).trim();

          const rawAge =
            cleaned.ageGroupCode ||
            cleaned['Nhóm tuổi'] ||
            cleaned['Lớp tuổi'] ||
            cleaned['Độ tuổi'] ||
            bulkDefaultAgeGroup;
          const ageGroupCode = ['3-4', '4-5', '5-6'].includes(rawAge) ? rawAge : bulkDefaultAgeGroup;

          const isValid = !!name;
          const error = !name ? 'Thiếu họ tên' : undefined;

          return {
            id: `row-${idx + 1}-${Date.now()}`,
            index: idx + 1,
            name,
            dob: dobStr,
            pin: rawPin,
            contact,
            ageGroupCode,
            isValid,
            error
          };
        });

        setBulkExcelRows(parsedRows);
        showAlert('success', `Đã nạp ${parsedRows.length} dòng dữ liệu từ file ${file.name}`);
      } catch (err: any) {
        showAlert('error', 'Lỗi khi đọc file Excel: ' + (err?.message || 'File không hợp lệ'));
      }
    };

    reader.readAsBinaryString(file);
    e.target.value = '';
  };

  const handleBulkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validRows = bulkExcelRows.filter((r) => r.isValid);
    if (validRows.length === 0) {
      showAlert('error', 'Không có dữ liệu học sinh hợp lệ để tạo tài khoản.');
      return;
    }

    try {
      setIsSubmittingBulk(true);
      const res = await adminApi.bulkImportChildren({
        students: validRows,
        classroomId: bulkTargetClass || undefined,
        defaultAgeGroupCode: bulkDefaultAgeGroup
      });

      if (res.success) {
        if (res.credentials?.length) setIssuedCredentials(res.credentials);
        showAlert('success', res.message || `Đã tạo thành công ${validRows.length} tài khoản học sinh!`);
        setBulkImportModalOpen(false);
        setBulkExcelRows([]);
        setBulkExcelFileName('');
        loadUsers();
      }
    } catch (err: any) {
      showAlert('error', err?.message || 'Tạo tài khoản học sinh hàng loạt thất bại.');
    } finally {
      setIsSubmittingBulk(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {passwordUser && <StaffPasswordDialog user={passwordUser} isSelf={passwordUser.role === 'ADMIN'} onClose={() => setPasswordUser(null)} onSaved={() => { setPasswordUser(null); if (passwordUser.role === 'ADMIN') logout(); else showAlert('success', 'Đã đổi mật khẩu giáo viên.'); }} />}
      <IssuedCredentialsDialog credentials={issuedCredentials} onClose={() => setIssuedCredentials([])} />
      {/* Alert toast notification */}
      {alert && (
        <div
          className={`fixed top-5 right-5 z-50 p-4 rounded-2xl flex items-center gap-3 text-sm font-bold border transition-all ${
            alert.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-500/40'
              : 'bg-rose-50 text-rose-800 border-rose-500/40'
          }`}
        >
          {alert.type === 'success' ? <Check size={18} /> : <AlertCircle size={18} />}
          <span>{alert.message}</span>
        </div>
      )}

      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-inherit flex items-center gap-2.5">
            <Users className="text-purple-800" size={26} />
            <span>Quản Lý Tài Khoản Người Dùng</span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          <button
            id="btn-bulk-import-children"
            onClick={() => {
              setBulkExcelRows([]);
              setBulkExcelFileName('');
              setBulkImportModalOpen(true);
            }}
            className="px-3.5 py-2 rounded-2xl bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-800 border border-indigo-500/30 font-bold text-xs  flex items-center gap-1.5 transition-all"
            title="Nạp danh sách học sinh từ file Excel"
          >
            <FileSpreadsheet size={16} />
            <span>Nhập Học Sinh (Excel)</span>
          </button>
          <button
            id="btn-create-teacher"
            onClick={() => setCreateTeacherModal(true)}
            className="px-3.5 py-2 rounded-2xl bg-emerald-700 hover:bg-emerald-700 text-white font-bold text-xs  flex items-center gap-1.5 transition-all"
          >
            <UserPlus size={16} />
            <span>Tạo Giáo Viên</span>
          </button>
          <button
            id="btn-create-child"
            onClick={() => setCreateChildModal(true)}
            className="px-3.5 py-2 rounded-2xl bg-indigo-700 hover:bg-indigo-700 text-white font-bold text-xs  flex items-center gap-1.5 transition-all"
          >
            <UserPlus size={16} />
            <span>Tạo Học Sinh</span>
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white border border-slate-200 p-4 rounded-3xl space-y-3">
        <div className="flex flex-col md:flex-row gap-3 items-center justify-between">
          <div className="relative w-full md:w-96">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-600" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Tìm theo tên, email hoặc tên đăng nhập..."
              className="w-full pl-10 pr-4 py-2 rounded-2xl bg-white border border-slate-200 text-xs sm:text-sm text-inherit placeholder-slate-500 focus:outline-none focus:border-purple-500"
            />
          </div>

          <div className="flex items-center gap-2 text-xs font-bold text-slate-600">
            <span>Tổng cộng:</span>
            <span className="font-black text-purple-800 text-sm">{totalCount} tài khoản</span>
          </div>
        </div>

        {/* Role Pills */}
        <div className="flex items-center gap-2 pt-2 border-t border-slate-200 overflow-x-auto pb-1">
          <span className="text-xs font-bold text-slate-600 whitespace-nowrap">Vai trò:</span>
          {[
            { id: 'ALL', label: 'Tất cả' },
            { id: 'TEACHER', label: 'Giáo viên' },
            { id: 'CHILD', label: 'Học sinh' },
            { id: 'ADMIN', label: 'Quản trị viên' }
          ].map((r) => (
            <button
              key={r.id}
              onClick={() => {
                setRoleFilter(r.id);
                setPage(1);
              }}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-black whitespace-nowrap transition-all cursor-pointer ${
                roleFilter === r.id
                  ? 'bg-purple-700 text-white shadow-xs'
                  : 'bg-slate-50 text-slate-700 hover:text-slate-900 border border-slate-200'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {/* Users Table */}
      {loading ? (
        <div className="py-20 flex justify-center">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-purple-500 border-t-transparent" />
        </div>
      ) : users.length === 0 ? (
        <div className="py-16 text-center bg-white rounded-3xl border border-slate-200">
          <Users size={40} className="mx-auto text-slate-600 mb-3" />
          <p className="text-sm font-bold text-slate-700">Không tìm thấy tài khoản nào</p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-3xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-700 uppercase tracking-wider font-bold text-[11px]">
                  <th className="py-3 px-3">Tài khoản</th>
                  <th className="py-3 px-2.5">Vai trò</th>
                  <th className="py-3 px-3">Lớp đang học / Phụ trách</th>
                  <th className="py-3 px-2.5">Trạng thái</th>
                  <th className="py-3 px-2.5 text-center">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {users.map((u) => (
                  <tr key={u._id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        {u.role === 'CHILD' ? (
                          <StudentAvatar student={u} size="sm" />
                        ) : (
                          <div className="h-8 w-8 rounded-xl overflow-hidden bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center font-black text-xs text-white shrink-0 shadow-2xs">
                            {u.avatarUrl ? (
                              <img src={u.avatarUrl} alt="" className="h-full w-full object-cover" />
                            ) : (
                              u.name?.[0] || 'U'
                            )}
                          </div>
                        )}
                        <div>
                          <p className="font-black text-slate-900">{u.name}</p>
                          {u.role === 'CHILD' ? (
                            <div className="flex items-center gap-1.5 text-xs text-slate-600 font-semibold mt-0.5">
                              {(u.contact || (u as any).phone) ? (
                                <span className="text-slate-700 font-semibold flex items-center gap-1 text-[11px]">
                                  <Phone size={11} className="text-indigo-600 shrink-0" />
                                  <span>{u.contact || (u as any).phone}</span>
                                </span>
                              ) : (
                                <span className="text-slate-400 text-[11px] italic">Chưa có SĐT</span>
                              )}
                            </div>
                          ) : (
                            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-medium mt-0.5">
                              {u.username && (
                                <span className="font-mono text-indigo-700 bg-indigo-50 border border-indigo-100/80 px-1.5 py-0.2 rounded text-[11px] font-bold">
                                  @{u.username}
                                </span>
                              )}
                              {u.email && <span>• {u.email}</span>}
                              {(u.contact || (u as any).phone) && (
                                <span className="text-slate-700 font-semibold flex items-center gap-1 text-[11px]">
                                  • <Phone size={11} className="text-slate-400 shrink-0" />
                                  <span>{u.contact || (u as any).phone}</span>
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {getRoleBadge(u.role)}
                    </td>

                    <td className="py-3.5 px-4">
                      {(() => {
                        if (u.role === 'TEACHER') {
                          const teacherRooms = classrooms.filter(
                            (c) =>
                              String(c.teacher?._id || c.teacher) === String(u._id) &&
                              ['ACTIVE', 'UPCOMING'].includes(c.status)
                          );
                          const displayRooms =
                            teacherRooms.length > 0
                              ? teacherRooms
                              : Array.isArray((u as any).assignedClasses) && (u as any).assignedClasses.length > 0
                              ? (u as any).assignedClasses
                              : u.assignedClass
                              ? [u.assignedClass]
                              : [];
                          if (displayRooms.length > 0) {
                            return (
                              <div className="flex flex-wrap items-center gap-1.5">
                                {displayRooms.map((r: any, idx: number) => (
                                  <span
                                    key={r._id || idx}
                                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-xs text-indigo-900 font-bold"
                                  >
                                    <School size={12} className="text-indigo-700 shrink-0" />
                                    <span>{r.name || 'Lớp học'}</span>
                                  </span>
                                ))}
                              </div>
                            );
                          }
                          return <span className="text-xs text-slate-600 italic">Chưa phân công lớp</span>;
                        }
                        if (u.assignedClass) {
                          return (
                            <div className="flex items-center gap-1.5 text-xs text-indigo-900 font-bold">
                              <School size={14} className="text-indigo-700" />
                              <span>{u.assignedClass.name || 'Lớp học'}</span>
                            </div>
                          );
                        }
                        return <span className="text-xs text-slate-600 italic">Chưa xếp lớp</span>;
                      })()}
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-black border ${
                          u.status === 'ACTIVE'
                            ? 'bg-emerald-100 text-emerald-950 border-emerald-300'
                            : 'bg-rose-100 text-rose-950 border-rose-300'
                        }`}
                      >
                        {u.status === 'ACTIVE' ? 'Hoạt động' : 'Đã khóa'}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-center whitespace-nowrap">
                      <div className="flex items-center justify-center gap-1.5">
                        {(u.role === 'TEACHER' || u.role === 'ADMIN' && String(u._id) === String(currentUser?.id || currentUser?._id)) && <button type="button" title="Đổi mật khẩu" onClick={() => setPasswordUser(u)} className="p-1.5 rounded-xl text-indigo-800 hover:bg-indigo-50"><Key size={16} /></button>}
                        {u.role === 'CHILD' && (
                          <button
                            onClick={() => {
                              setResetPinModal(u);
                              setNewPin('');
                            }}
                            className="p-1.5 rounded-xl bg-slate-100 hover:bg-indigo-600/30 text-indigo-800 transition-all cursor-pointer"
                            title="Đặt lại mã PIN 4 số"
                          >
                            <Key size={14} />
                          </button>
                        )}
                        {u.role !== 'ADMIN' && (
                          <button
                            onClick={() => handlePromptToggleStatus(u)}
                            className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition-all cursor-pointer"
                            title={u.status === 'ACTIVE' ? 'Khóa tài khoản' : 'Mở khóa tài khoản'}
                          >
                            {u.status === 'ACTIVE' ? <Lock size={14} /> : <Unlock size={14} />}
                          </button>
                        )}
                        <button
                          onClick={() => handleOpenEdit(u)}
                          className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-inherit transition-all cursor-pointer"
                          title="Sửa thông tin"
                        >
                          <Edit size={14} />
                        </button>
                        {u.role !== 'ADMIN' && (
                          <button
                            onClick={() => handlePromptDeleteUser(u)}
                            className="p-1.5 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-800 transition-all cursor-pointer"
                            title="Hủy tài khoản"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination bar */}
          {totalPages > 1 && (
            <div className="p-4 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
              <span>Trang {page} / {totalPages}</span>
              <div className="flex items-center gap-2">
                <button
                  disabled={page <= 1}
                  onClick={() => setPage(page - 1)}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-100 disabled:opacity-40 text-inherit font-bold flex items-center gap-1"
                >
                  <ChevronLeft size={14} />
                  <span>Trước</span>
                </button>
                <button
                  disabled={page >= totalPages}
                  onClick={() => setPage(page + 1)}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-100 disabled:opacity-40 text-inherit font-bold flex items-center gap-1"
                >
                  <span>Sau</span>
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── MODAL: CREATE TEACHER ────────────────────────────────────────────── */}
      {createTeacherModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 w-full max-w-2xl shadow-2xl animate-scale-up">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-lg font-black text-inherit flex items-center gap-2">
                <Award className="text-emerald-800" size={20} />
                <span>Tạo Tài Khoản Giáo Viên Mới</span>
              </h2>
              <button onClick={() => setCreateTeacherModal(false)} className="text-slate-600 hover:text-inherit">
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleCreateTeacher} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                  Họ và tên giáo viên *
                </label>
                <input
                  type="text"
                  required
                  value={teacherForm.name}
                  onChange={(e) => setTeacherForm({ ...teacherForm, name: e.target.value })}
                  placeholder="Ví dụ: Cô Nguyễn Mai Phương"
                  className="w-full px-4 py-2.5 rounded-2xl bg-white border border-slate-200 text-inherit text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Tên đăng nhập *
                  </label>
                  <input
                    type="text"
                    required
                    value={teacherForm.username}
                    onChange={(e) => setTeacherForm({ ...teacherForm, username: e.target.value })}
                    placeholder="maiphuong"
                    className="w-full px-4 py-2.5 rounded-2xl bg-white border border-slate-200 text-inherit text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={teacherForm.email}
                    onChange={(e) => setTeacherForm({ ...teacherForm, email: e.target.value })}
                    placeholder="maiphuong@kcenglishkids.edu.vn"
                    className="w-full px-4 py-2.5 rounded-2xl bg-white border border-slate-200 text-inherit text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Mật khẩu khởi tạo *
                  </label>
                  <input
                    type="password"
                    required
                    value={teacherForm.password}
                    onChange={(e) => setTeacherForm({ ...teacherForm, password: e.target.value })}
                    placeholder="••••••••"
                    className="w-full px-4 py-2.5 rounded-2xl bg-white border border-slate-200 text-inherit text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Số điện thoại (Liên hệ)
                  </label>
                  <input
                    type="tel"
                    value={teacherForm.contact}
                    onChange={(e) => setTeacherForm({ ...teacherForm, contact: e.target.value })}
                    placeholder="0901234567"
                    className="w-full px-4 py-2.5 rounded-2xl bg-white border border-slate-200 text-inherit text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                  Phân công lớp phụ trách ban đầu
                </label>
                <select
                  value={teacherForm.assignedClass}
                  onChange={(e) => setTeacherForm({ ...teacherForm, assignedClass: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-2xl bg-white border border-slate-200 text-inherit text-sm focus:border-emerald-500 focus:outline-none"
                >
                  <option value="">-- Chưa gán lớp --</option>
                  {classrooms.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name} ({c.ageGroupCode} tuổi)
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => setCreateTeacherModal(false)}
                  className="px-4 py-2 rounded-2xl bg-slate-100 text-slate-700 font-bold text-xs"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-2xl bg-emerald-700 hover:bg-emerald-700 text-white font-bold text-xs "
                >
                  Tạo Giáo Viên
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL: CREATE CHILD ──────────────────────────────────────────────── */}
      {createChildModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 w-full max-w-2xl shadow-2xl animate-scale-up">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-lg font-black text-inherit flex items-center gap-2">
                <Users className="text-indigo-800" size={20} />
                <span>Tạo Tài Khoản Học Sinh Mới</span>
              </h2>
              <button onClick={() => setCreateChildModal(false)} className="text-slate-600 hover:text-inherit">
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleCreateChild} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                  Tên của bé *
                </label>
                <input
                  type="text"
                  required
                  value={childForm.name}
                  onChange={(e) => setChildForm({ ...childForm, name: e.target.value })}
                  placeholder="Ví dụ: Bé An An, Minh Khôi"
                  className="w-full px-4 py-2.5 rounded-2xl bg-white border border-slate-200 text-inherit text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Mã đăng nhập (Username)
                  </label>
                  <input
                    type="text"
                    value={childForm.username}
                    onChange={(e) => setChildForm({ ...childForm, username: e.target.value })}
                    placeholder="Để trống tự động tạo"
                    className="w-full px-4 py-2.5 rounded-2xl bg-white border border-slate-200 text-inherit text-sm focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Mã PIN 4 số (Bé đăng nhập) *
                  </label>
                  <input
                    type="password"
                    maxLength={4}
                    required
                    value={childForm.pin}
                    onChange={(e) => setChildForm({ ...childForm, pin: e.target.value })}
                    placeholder="1234"
                    className="w-full px-4 py-2.5 rounded-2xl bg-white border border-slate-200 text-inherit text-sm font-mono tracking-widest focus:border-indigo-500 focus:outline-none text-center"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Độ tuổi *
                  </label>
                  <select
                    value={childForm.ageGroupCode}
                    onChange={(e) => setChildForm({ ...childForm, ageGroupCode: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-2xl bg-white border border-slate-200 text-inherit text-sm focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="3-4">3-4 Tuổi (Mầm)</option>
                    <option value="4-5">4-5 Tuổi (Chồi)</option>
                    <option value="5-6">5-6 Tuổi (Lá)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Lớp học xếp ban đầu
                  </label>
                  <select
                    value={childForm.assignedClass}
                    onChange={(e) => setChildForm({ ...childForm, assignedClass: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-2xl bg-white border border-slate-200 text-inherit text-sm focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="">-- Chưa xếp lớp --</option>
                    {classrooms.map((c) => (
                      <option key={c._id} value={c._id}>
                        {c.name} ({c.ageGroupCode} tuổi)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                  Số điện thoại Phụ huynh (Liên hệ)
                </label>
                <input
                  type="text"
                  value={childForm.contact}
                  onChange={(e) => setChildForm({ ...childForm, contact: e.target.value })}
                  placeholder="0912345678"
                  className="w-full px-4 py-2.5 rounded-2xl bg-white border border-slate-200 text-inherit text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => setCreateChildModal(false)}
                  className="px-4 py-2 rounded-2xl bg-slate-100 text-slate-700 font-bold text-xs"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-2xl bg-indigo-700 hover:bg-indigo-700 text-white font-bold text-xs "
                >
                  Tạo Học Sinh
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL: EDIT USER ─────────────────────────────────────────────────── */}
      {editUserModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 w-full max-w-2xl shadow-2xl animate-scale-up">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-lg font-black text-inherit flex items-center gap-2">
                <Edit className="text-purple-800" size={20} />
                <span>Chỉnh Sửa Tài Khoản ({editUserModal.role})</span>
              </h2>
              <button onClick={() => setEditUserModal(null)} className="text-slate-600 hover:text-inherit">
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                  Họ và tên *
                </label>
                <input
                  type="text"
                  required
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-2xl bg-white border border-slate-200 text-inherit text-sm focus:border-purple-500 focus:outline-none"
                />
              </div>

              {editUserModal.role !== 'CHILD' && (
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Email
                  </label>
                  <input
                    type="email"
                    value={editForm.email}
                    onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-2xl bg-white border border-slate-200 text-inherit text-sm focus:border-purple-500 focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                  Lớp học phân bổ
                </label>
                <select
                  value={editForm.assignedClass}
                  onChange={(e) => setEditForm({ ...editForm, assignedClass: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-2xl bg-white border border-slate-200 text-inherit text-sm focus:border-purple-500 focus:outline-none"
                >
                  <option value="">-- Chưa gán lớp --</option>
                  {classrooms.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name} ({c.ageGroupCode} tuổi)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                  Liên hệ / SĐT
                </label>
                <input
                  type="text"
                  value={editForm.contact}
                  onChange={(e) => setEditForm({ ...editForm, contact: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-2xl bg-white border border-slate-200 text-inherit text-sm focus:border-purple-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => setEditUserModal(null)}
                  className="px-4 py-2 rounded-2xl bg-slate-100 text-slate-700 font-bold text-xs"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-2xl bg-purple-700 hover:bg-purple-700 text-white font-bold text-xs "
                >
                  Lưu Thay Đổi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL: RESET PIN ─────────────────────────────────────────────────── */}
      {resetPinModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-7 w-full max-w-sm animate-scale-up">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-black text-inherit flex items-center gap-2">
                <Key className="text-indigo-800" size={20} />
                <span>Đặt Lại Mã PIN Bé</span>
              </h2>
              <button onClick={() => setResetPinModal(null)} className="text-slate-600 hover:text-inherit">
                <X size={20} />
              </button>
            </div>

            <p className="text-xs text-slate-600 mb-4">
              Học sinh: <span className="text-inherit font-bold">{resetPinModal.name}</span>
            </p>

            <form onSubmit={handleResetPinSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5 text-center">
                  Nhập mã PIN 4 chữ số mới
                </label>
                <input
                  type="password"
                  maxLength={4}
                  required
                  autoFocus
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="••••"
                  className="w-full px-4 py-3 rounded-2xl bg-white border border-slate-200 text-inherit text-xl font-mono tracking-widest text-center focus:border-indigo-500 focus:outline-none"
                />
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200/80 rounded-xl p-2.5 mt-2.5 font-medium flex items-start gap-1.5 text-left">
                  <AlertCircle size={14} className="shrink-0 mt-0.5 text-amber-600" />
                  <span>Quy định bảo mật: Không được sử dụng mã PIN dễ đoán như <b>1234</b> hoặc 4 số giống nhau (như <b>0000</b>, <b>1111</b>...).</span>
                </p>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setResetPinModal(null)}
                  className="px-4 py-2 rounded-2xl bg-slate-100 text-slate-700 font-bold text-xs"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-2xl bg-indigo-700 hover:bg-indigo-700 text-white font-bold text-xs "
                >
                  Xác Nhận Đổi PIN
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL: BULK CREATE CHILDREN FROM EXCEL ──────────────────────── */}
      {bulkImportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 animate-fade-in">
          <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 w-full max-w-5xl max-h-[92vh] flex flex-col shadow-2xl animate-scale-up">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 shrink-0">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-2xl bg-indigo-500/20 text-indigo-800 flex items-center justify-center">
                  <FileSpreadsheet size={20} />
                </div>
                <div>
                  <h2 className="text-lg font-black text-inherit">Tạo Hàng Loạt Học Sinh Từ File Excel</h2>
                </div>
              </div>
              <button
                onClick={() => setBulkImportModalOpen(false)}
                className="text-slate-600 hover:text-inherit"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleBulkSubmit} className="flex-1 overflow-y-auto pr-1 py-4 space-y-4">
              {/* Top Configuration Bar */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-white p-4 rounded-2xl border border-slate-200">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Xếp vào lớp học (Tùy chọn)
                  </label>
                  <select
                    value={bulkTargetClass}
                    onChange={(e) => setBulkTargetClass(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs text-inherit focus:outline-none focus:border-indigo-500"
                  >
                    <option value="">-- Để trống (Chưa xếp lớp) --</option>
                    {classrooms.map((c) => (
                      <option key={c._id} value={c._id}>
                        {c.name} ({c.ageGroupCode} tuổi - GV: {c.teacher?.name || 'N/A'})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Độ tuổi mặc định nếu file thiếu
                  </label>
                  <select
                    value={bulkDefaultAgeGroup}
                    onChange={(e) => setBulkDefaultAgeGroup(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs text-inherit focus:outline-none focus:border-indigo-500"
                  >
                    <option value="3-4">3-4 Tuổi (Mầm)</option>
                    <option value="4-5">4-5 Tuổi (Chồi)</option>
                    <option value="5-6">5-6 Tuổi (Lá)</option>
                  </select>
                </div>
              </div>

              {/* Upload & Sample Template Box */}
              <div className="p-4 rounded-2xl bg-white border border-slate-200 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <span className="text-xs font-bold text-inherit block">Chọn file Excel học sinh</span>
                    <span className="text-[11px] text-slate-600">
                      Hỗ trợ cột: "Họ và tên", "Ngày sinh", "Mã PIN", "SĐT Phụ huynh", "Nhóm tuổi"
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={downloadSampleExcelTemplate}
                    className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-indigo-800 border border-indigo-500/30 text-xs font-bold flex items-center gap-1.5 transition-all self-start sm:self-auto shrink-0"
                  >
                    <Download size={13} />
                    <span>Tải file Excel mẫu (.xlsx)</span>
                  </button>
                </div>

                <label className="border-2 border-dashed border-slate-200 hover:border-indigo-500/60 rounded-2xl p-5 flex flex-col items-center justify-center cursor-pointer transition-colors bg-white group">
                  <UploadCloud size={32} className="text-slate-600 group-hover:text-indigo-800 transition-colors mb-1.5" />
                  <span className="text-xs font-bold text-slate-700 group-hover:text-inherit">
                    {bulkExcelFileName ? bulkExcelFileName : 'Nhấp để chọn file Excel (.xlsx, .xls, .csv)'}
                  </span>
                  <span className="text-[11px] text-slate-600 mt-0.5">Dung lượng tối đa 10MB</span>
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    onChange={handleBulkFileUpload}
                    className="hidden"
                  />
                </label>
              </div>

              {/* Preview Table */}
              {bulkExcelRows.length > 0 && (
                <div className="p-4 rounded-2xl bg-white border border-slate-200 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <FileText size={15} className="text-indigo-800" />
                      <span className="text-xs font-bold text-slate-700">
                        Danh sách học sinh xem trước ({bulkExcelRows.length} em)
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-800 border border-emerald-500/20">
                        <CheckCircle2 size={11} />
                        {bulkExcelRows.filter((r) => r.isValid).length} hợp lệ
                      </span>
                      {bulkExcelRows.some((r) => !r.isValid) && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/10 text-rose-800 border border-rose-500/20">
                          <AlertTriangle size={11} />
                          {bulkExcelRows.filter((r) => !r.isValid).length} lỗi
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="max-h-52 overflow-auto rounded-xl border border-slate-200" tabIndex={0} role="region" aria-label="Danh sách nhập từ Excel, cuộn để xem đủ các cột">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-white sticky top-0 text-[10px] uppercase font-bold text-slate-600 border-b border-slate-200">
                        <tr>
                          <th className="py-2 px-2.5">#</th>
                          <th className="py-2 px-2.5">Họ và tên *</th>
                          <th className="py-2 px-2.5">Ngày sinh</th>
                          <th className="py-2 px-2.5">Mã PIN</th>
                          <th className="py-2 px-2.5">Nhóm tuổi</th>
                          <th className="py-2 px-2.5">SĐT Phụ huynh</th>
                          <th className="py-2 px-2.5 text-center">Xóa</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 font-medium">
                        {bulkExcelRows.map((row) => (
                          <tr
                            key={row.id}
                            className={!row.isValid ? 'bg-rose-50 text-rose-800' : 'hover:bg-white text-slate-700'}
                          >
                            <td className="py-2 px-2.5 text-slate-600 font-mono text-[11px]">{row.index}</td>
                            <td className="py-2 px-2.5 font-bold text-inherit">
                              {row.name || '(Trống)'}
                              {!row.isValid && (
                                <span className="ml-1 px-1 py-0.5 rounded text-[9px] bg-rose-500/20 text-rose-800 border border-rose-500/30">
                                  {row.error}
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-2.5 text-slate-600 font-mono text-[11px]">{row.dob || '—'}</td>
                            <td className="py-2 px-2.5 font-mono text-[11px]">
                              {row.pin ? (
                                <span className="px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-800 border border-indigo-500/20">
                                  {row.pin}
                                </span>
                              ) : (
                                <span className="text-[10px] text-slate-600 italic">Tự sinh 4 số</span>
                              )}
                            </td>
                            <td className="py-2 px-2.5 font-bold text-slate-600 text-[11px]">{row.ageGroupCode}</td>
                            <td className="py-2 px-2.5 text-slate-600 text-[11px]">{row.contact || '—'}</td>
                            <td className="py-2 px-2.5 text-center">
                              <button
                                type="button"
                                onClick={() => setBulkExcelRows(bulkExcelRows.filter((r) => r.id !== row.id))}
                                className="p-1 rounded-lg text-slate-600 hover:text-rose-800 transition-colors"
                                title="Xóa dòng này"
                              >
                                <X size={13} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between pt-2">
                <span className="text-[11px] text-slate-600">
                  {bulkExcelRows.filter((r) => r.isValid).length > 0
                    ? `Sẵn sàng tạo ${bulkExcelRows.filter((r) => r.isValid).length} tài khoản học sinh`
                    : 'Chưa có dòng dữ liệu hợp lệ'}
                </span>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={isSubmittingBulk}
                    onClick={() => setBulkImportModalOpen(false)}
                    className="px-4 py-2 rounded-2xl bg-slate-100 hover:bg-slate-100 text-slate-700 font-bold text-xs"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={bulkExcelRows.filter((r) => r.isValid).length === 0 || isSubmittingBulk}
                    className="px-5 py-2.5 rounded-2xl bg-indigo-700 hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold text-xs  flex items-center gap-2"
                  >
                    {isSubmittingBulk ? (
                      <>
                        <div className="h-4 w-4 border-2 border-white/30 border-t-transparent rounded-full animate-spin" />
                        <span>Đang xử lý tạo tài khoản...</span>
                      </>
                    ) : (
                      <>
                        <UserPlus size={15} />
                        <span>Tạo {bulkExcelRows.filter((r) => r.isValid).length} Tài Khoản Học Sinh</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL: XÁC NHẬN THAO TÁC TÀI KHOẢN (CONFIRM ACTION MODAL) ──── */}
      {confirmActionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4 animate-fade-in">
          <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-7 w-full max-w-md shadow-2xl animate-scale-up space-y-4">
            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-10 h-10 rounded-2xl flex items-center justify-center ${
                    confirmActionModal.type === 'DELETE_USER'
                      ? 'bg-rose-100 text-rose-700'
                      : confirmActionModal.user.status === 'ACTIVE'
                      ? 'bg-amber-100 text-amber-700'
                      : 'bg-emerald-100 text-emerald-700'
                  }`}
                >
                  {confirmActionModal.type === 'DELETE_USER' ? (
                    <Trash2 size={20} />
                  ) : confirmActionModal.user.status === 'ACTIVE' ? (
                    <Lock size={20} />
                  ) : (
                    <Unlock size={20} />
                  )}
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-black text-slate-900 leading-tight">
                    {confirmActionModal.title}
                  </h3>
                  <p className="text-xs font-semibold text-slate-500">
                    Xác nhận thao tác quản trị tài khoản
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmActionModal(null)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center cursor-pointer transition-colors"
              >
                <X size={16} />
              </button>
            </div>

            {/* User Info Card */}
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Họ và tên:</span>
                <span className="text-sm font-black text-slate-900">{confirmActionModal.user.name}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Vai trò:</span>
                <span className="text-xs font-black px-2 py-0.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-100">
                  {confirmActionModal.user.role === 'ADMIN' ? 'Quản trị viên' : confirmActionModal.user.role === 'TEACHER' ? 'Giáo viên' : 'Học sinh'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Tên đăng nhập / Mã:</span>
                <span className="text-xs font-mono font-bold text-slate-700">{confirmActionModal.user.username || '—'}</span>
              </div>
              {confirmActionModal.user.email && (
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Email:</span>
                  <span className="text-xs font-semibold text-slate-700 truncate max-w-[200px]">{confirmActionModal.user.email}</span>
                </div>
              )}
              {confirmActionModal.user.contact && (
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Số điện thoại:</span>
                  <span className="text-xs font-semibold text-slate-700">{confirmActionModal.user.contact}</span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Trạng thái hiện tại:</span>
                <span
                  className={`text-xs font-black px-2 py-0.5 rounded-lg ${
                    confirmActionModal.user.status === 'ACTIVE'
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-rose-100 text-rose-800'
                  }`}
                >
                  {confirmActionModal.user.status === 'ACTIVE' ? 'Đang hoạt động' : 'Đang bị khóa'}
                </span>
              </div>
            </div>

            {/* Impact Warning */}
            <div
              className={`p-3.5 rounded-2xl border text-xs leading-relaxed font-semibold flex items-start gap-2.5 ${
                confirmActionModal.type === 'DELETE_USER'
                  ? 'bg-rose-50 border-rose-200 text-rose-900'
                  : confirmActionModal.user.status === 'ACTIVE'
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-900'
              }`}
            >
              <AlertCircle size={16} className="shrink-0 mt-0.5" />
              <span>{confirmActionModal.impactWarning}</span>
            </div>

            {/* Actions */}
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={actionSubmitting}
                onClick={() => setConfirmActionModal(null)}
                className="px-4 py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer transition-colors"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                disabled={actionSubmitting}
                onClick={handleConfirmAction}
                className={`px-5 py-2.5 rounded-2xl text-white font-bold text-xs shadow-xs transition-all flex items-center gap-2 cursor-pointer ${
                  confirmActionModal.confirmBtnColor === 'danger'
                    ? 'bg-rose-600 hover:bg-rose-700 active:scale-95'
                    : 'bg-indigo-600 hover:bg-indigo-700 active:scale-95'
                }`}
              >
                {actionSubmitting ? (
                  <>
                    <div className="h-4 w-4 border-2 border-white/30 border-t-transparent rounded-full animate-spin" />
                    <span>Đang xử lý...</span>
                  </>
                ) : (
                  <span>{confirmActionModal.confirmBtnText}</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
