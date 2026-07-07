import React, { useState, useMemo } from 'react';
import { 
  X, 
  Car, 
  FolderPlus, 
  Edit2, 
  Eye, 
  EyeOff, 
  Plus, 
  Save, 
  RefreshCw, 
  AlertCircle, 
  CheckCircle2,
  ListFilter,
  Layers,
  Sparkles,
  Database,
  Trash2,
  FolderOpen,
  Tag
} from 'lucide-react';
import { Vehicle, Album, VehicleCategory, VehicleImage, UserRole, UserStatus, UserProfile, Company } from '../types';
import { 
  saveVehicle, 
  saveAlbum, 
  toggleVehicleStatus, 
  toggleAlbumStatus,
  toVietnameseSlug,
  updateVehicleImageMetadata,
  deleteVehicleImage,
  db,
  auth,
  emailToUserDocId,
  firebaseConfig,
  storage,
  fetchCompanies,
  saveCompany,
  fetchUserProfiles,
  updateUserCompanyAndProfile,
  functions,
  fetchDeletedUsers
} from '../firebase';
import { 
  collection, 
  getDocs, 
  getDoc,
  doc, 
  setDoc, 
  updateDoc, 
  deleteDoc,
  serverTimestamp,
  query,
  where
} from 'firebase/firestore';
import { 
  deleteObject, 
  ref,
  uploadBytes,
  getDownloadURL,
  listAll
} from 'firebase/storage';
import { 
  createUserWithEmailAndPassword, 
  sendPasswordResetEmail,
  signOut
} from 'firebase/auth';
import { initializeApp, getApp, deleteApp, getApps } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { httpsCallable } from 'firebase/functions';
import { motion, AnimatePresence } from 'motion/react';
import { Users, Mail, UserPlus, Shield, Lock, Key, ToggleLeft, ToggleRight, LayoutDashboard, BarChart3, AlertTriangle, Upload, Loader2, Camera, Image, Copy, Building2, Globe, UserX, ShieldAlert } from 'lucide-react';
import { resizeImage, validateImageFile, mapStorageError } from './imageProcessor';

// Helper to parse dates from various formats (firestore timestamps to JS Dates)
const getDateFromField = (field: any) => {
  if (!field) return null;
  if (field instanceof Date) return field;
  if (typeof field.toDate === 'function') return field.toDate();
  if (field.seconds !== undefined) return new Date(field.seconds * 1000);
  if (typeof field === 'string' || typeof field === 'number') return new Date(field);
  return null;
};

const removeAccents = (str: string): string => {
  return str
    .normalize('NFD') // Normalizes characters to decomposed form (accents separated)
    .replace(/[\u0300-\u036f]/g, '') // Removes the accent marks
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
};

const makeSafeCode = (code: string): string => {
  return removeAccents(code)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
};

const makeSafeFileName = (fileName: string): string => {
  const lastDot = fileName.lastIndexOf('.');
  if (lastDot === -1) {
    return removeAccents(fileName).replace(/[^a-zA-Z0-9]/g, '_');
  }
  const name = fileName.slice(0, lastDot);
  const ext = fileName.slice(lastDot);
  const safeName = removeAccents(name)
    .replace(/[^a-zA-Z0-9]/g, '_')
    .replace(/_+/g, '_');
  const safeExt = ext.toLowerCase().replace(/[^a-z0-9.]/g, '');
  return `${safeName}${safeExt}`;
};

interface AdminPanelProps {
  isOpen: boolean;
  onClose: () => void;
  vehicles: Vehicle[];
  albums: Album[];
  images?: VehicleImage[];
  onRefresh: () => Promise<void>;
  onOpenUpload?: () => void;
  onEditImage?: (image: VehicleImage) => void;
  userRole?: UserRole;
  currentUserEmail?: string;
}

export default function AdminPanel({ 
  isOpen, 
  onClose, 
  vehicles, 
  albums, 
  images = [], 
  onRefresh, 
  onOpenUpload,
  onEditImage,
  userRole = 'user',
  currentUserEmail = ''
}: AdminPanelProps) {
  // Navigation tabs for the Admin Panel
  const [activeTab, setActiveTab] = useState<'overview' | 'vehicles' | 'albums' | 'images' | 'users' | 'tags'>('overview');

  // Shared collections administration states
  const [sharesList, setSharesList] = useState<any[]>([]);
  const [sharesLoading, setSharesLoading] = useState(false);
  const [showCleanupModal, setShowCleanupModal] = useState(false);
  const [cleanOption, setCleanOption] = useState<'deactivate' | 'delete'>('deactivate');
  const [isCleaningShares, setIsCleaningShares] = useState(false);

  const currentUser = useMemo(() => ({
    email: currentUserEmail,
    role: userRole
  }), [currentUserEmail, userRole]);

  const shareStats = useMemo(() => {
    let totalLinks = sharesList.length;
    let activeLinks = 0;
    let expiredLinks = 0;
    let disabledLinks = 0;
    let totalSharedImages = 0;
    let last7DaysLinks = 0;
    let last30DaysLinks = 0;

    const now = new Date();
    const nowMs = now.getTime();
    const sevenDaysAgoMs = nowMs - (7 * 24 * 60 * 60 * 1005);
    const thirtyDaysAgoMs = nowMs - (30 * 24 * 60 * 60 * 1005);

    sharesList.forEach(share => {
      let imgCount = 0;
      if (Array.isArray(share.images)) {
        imgCount = share.images.length;
      } else if (Array.isArray(share.imageIds)) {
        imgCount = share.imageIds.length;
      }
      totalSharedImages += imgCount;

      const expiresAtDate = getDateFromField(share.expiresAt);
      const createdAtDate = getDateFromField(share.createdAt);

      const isCurrentlyActive = share.isActive === true;
      const isExpired = expiresAtDate ? expiresAtDate.getTime() <= nowMs : false;

      if (!isCurrentlyActive) {
        disabledLinks++;
      } else if (isExpired) {
        expiredLinks++;
      } else {
        activeLinks++;
      }

      if (createdAtDate) {
        const createdMs = createdAtDate.getTime();
        if (createdMs >= sevenDaysAgoMs) {
          last7DaysLinks++;
        }
        if (createdMs >= thirtyDaysAgoMs) {
          last30DaysLinks++;
        }
      }
    });

    return {
      totalLinks,
      activeLinks,
      expiredLinks,
      disabledLinks,
      totalSharedImages,
      last7DaysLinks,
      last30DaysLinks
    };
  }, [sharesList]);

  const [imageToDelete, setImageToDelete] = useState<VehicleImage | null>(null);

  // Users administration submodule states
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [showUserForm, setShowUserForm] = useState(false);
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [userFormEmail, setUserFormEmail] = useState('');
  const [userFormUid, setUserFormUid] = useState('');
  const [userFormDisplayName, setUserFormDisplayName] = useState('');
  const [userFormPhone, setUserFormPhone] = useState('');
  const [userFormPassword, setUserFormPassword] = useState('');
  const [userFormRole, setUserFormRole] = useState<UserRole>('user');
  const [userFormStatus, setUserFormStatus] = useState<UserStatus>('active');
  const [userToDelete, setUserToDelete] = useState<UserProfile | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showResetPasswordConfirm, setShowResetPasswordConfirm] = useState(false);
  const [userToResetPassword, setUserToResetPassword] = useState<UserProfile | null>(null);

  // Permanent Account Deletion states (Admin-Only, safe flow)
  const [userSubTab, setUserSubTab] = useState<'active' | 'deleted'>('active');
  const [deletedUsersList, setDeletedUsersList] = useState<any[]>([]);
  const [deletedUsersLoading, setDeletedUsersLoading] = useState(false);
  const [permanentDeleteTarget, setPermanentDeleteTarget] = useState<UserProfile | null>(null);
  const [showPermanentDeleteModal, setShowPermanentDeleteModal] = useState(false);
  const [permanentDeleteStep, setPermanentDeleteStep] = useState<number>(1);
  const [permanentDeleteConfirmation, setPermanentDeleteConfirmation] = useState('');
  const [permanentDeleteCheckingStats, setPermanentDeleteCheckingStats] = useState(false);
  const [permanentDeleteStats, setPermanentDeleteStats] = useState<{ images: number; albums: number; shares: number }>({ images: 0, albums: 0, shares: 0 });

  // Companies administration states
  const [companiesList, setCompaniesList] = useState<Company[]>([]);
  const [companiesLoading, setCompaniesLoading] = useState(false);
  const [showCompanyForm, setShowCompanyForm] = useState(false);
  const [editingCompany, setEditingCompany] = useState<Company | null>(null);
  const [isNewCompany, setIsNewCompany] = useState(false);
  
  // Fields for Company form
  const [companyFormCode, setCompanyFormCode] = useState('');
  const [companyFormName, setCompanyFormName] = useState('');
  const [companyFormFullName, setCompanyFormFullName] = useState('');
  const [companyFormAddress, setCompanyFormAddress] = useState('');
  const [companyFormLogoUrl, setCompanyFormLogoUrl] = useState('');
  const [companyFormHotline, setCompanyFormHotline] = useState('');
  const [companyFormZaloUrl, setCompanyFormZaloUrl] = useState('');
  const [companyFormStatus, setCompanyFormStatus] = useState<'active' | 'inactive'>('active');
  const [companyFormDisplayOrder, setCompanyFormDisplayOrder] = useState('1');

  // Fields for logo upload (Chỉnh lại phần Logo trong Quản trị -> Đơn vị/Công ty)
  const logoInputRef = React.useRef<HTMLInputElement>(null);
  const [companyLogoFile, setCompanyLogoFile] = useState<File | null>(null);
  const [companyLogoPath, setCompanyLogoPath] = useState('');
  const [logoPreviewUrl, setLogoPreviewUrl] = useState('');
  const [logoUploadingMsg, setLogoUploadingMsg] = useState('');

  const handleLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Validate size (2MB)
    const maxSize = 2 * 1024 * 1024;
    if (file.size > maxSize) {
      triggerToast("Logo quá lớn. Vui lòng chọn file dưới 2MB.", "error");
      if (logoInputRef.current) logoInputRef.current.value = "";
      return;
    }

    // Validate type: png, jpg, jpeg, webp, svg
    const allowedTypes = ["image/png", "image/jpeg", "image/jpg", "image/webp", "image/svg+xml"];
    if (!allowedTypes.includes(file.type)) {
      triggerToast("Định dạng logo không hợp lệ. Vui lòng chọn PNG, JPG, WEBP hoặc SVG.", "error");
      if (logoInputRef.current) logoInputRef.current.value = "";
      return;
    }

    setCompanyLogoFile(file);
    if (logoPreviewUrl && logoPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(logoPreviewUrl);
    }
    const objectUrl = URL.createObjectURL(file);
    setLogoPreviewUrl(objectUrl);
    triggerToast("Đã chọn logo mới. Bấm lưu để hoàn tất upload.", "success");
  };

  const resetAndCloseCompanyForm = () => {
    setShowCompanyForm(false);
    setEditingCompany(null);
    setCompanyFormCode('');
    setCompanyFormName('');
    setCompanyFormFullName('');
    setCompanyFormAddress('');
    setCompanyFormLogoUrl('');
    setCompanyFormHotline('');
    setCompanyFormZaloUrl('');
    setCompanyFormStatus('active');
    setCompanyFormDisplayOrder('1');
    setCompanyLogoFile(null);
    setCompanyLogoPath('');
    setLogoUploadingMsg('');
    if (logoPreviewUrl && logoPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(logoPreviewUrl);
    }
    setLogoPreviewUrl('');
    if (logoInputRef.current) {
      logoInputRef.current.value = "";
    }
  };

  // User profile company fields states (Yêu cầu 3 & 4)
  const [userFormCompanyId, setUserFormCompanyId] = useState('');

  const handleInitiateResetPassword = (user: UserProfile) => {
    setUserToResetPassword(user);
    setShowResetPasswordConfirm(true);
  };

  // Loader and Notification status
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [toastMessage, setToastMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);



  // Filter conditions for Albums Tab
  const [selectedVehicleFilter, setSelectedVehicleFilter] = useState<string>('all');
  const [selectedCatalogFilter, setSelectedCatalogFilter] = useState<'all' | 'car_images' | 'accessory_images'>('all');

  // Filter conditions for Images Tab
  const [imageVehicleFilter, setImageVehicleFilter] = useState<string>('all');
  const [imageCatalogFilter, setImageCatalogFilter] = useState<'all' | 'car_images' | 'accessory_images'>('all');
  const [imageAlbumFilter, setImageAlbumFilter] = useState<string>('all');
  const [imageStatusFilter, setImageStatusFilter] = useState<string>('all');
  const [imageSearchQuery, setImageSearchQuery] = useState<string>('');

  // Form states for adding/editing a vehicle
  const [showVehicleForm, setShowVehicleForm] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<Vehicle | null>(null);
  const [vehicleName, setVehicleName] = useState('');
  const [vehicleCategory, setVehicleCategory] = useState<VehicleCategory>('Sedan');
  const [vehicleCoverUrl, setVehicleCoverUrl] = useState('');
  const [showAdvancedUrl, setShowAdvancedUrl] = useState(false);
  const [vehicleDisplayOrder, setVehicleDisplayOrder] = useState('1');
  const [vehiclePrice, setVehiclePrice] = useState('Xem báo giá tại đại lý');
  const [vehicleDesc, setVehicleDesc] = useState('');
  const [vehicleStatus, setVehicleStatus] = useState<'active' | 'inactive'>('active');

  // Form states for adding/editing an album
  const [showAlbumForm, setShowAlbumForm] = useState(false);
  const [editingAlbum, setEditingAlbum] = useState<Album | null>(null);
  const [albumVehicleId, setAlbumVehicleId] = useState('');
  const [albumCatalogType, setAlbumCatalogType] = useState<'car_images' | 'accessory_images'>('car_images');
  const [albumName, setAlbumName] = useState('');
  const [albumDesc, setAlbumDesc] = useState('');
  const [albumCoverUrl, setAlbumCoverUrl] = useState('');
  const [albumDisplayOrder, setAlbumDisplayOrder] = useState('1');
  const [albumStatus, setAlbumStatus] = useState<'active' | 'inactive'>('active');
  const [albumScope, setAlbumScope] = useState<'vehicle' | 'global' | 'selected_vehicles'>('vehicle');
  const [albumVehicleIds, setAlbumVehicleIds] = useState<string[]>([]);

  // Album Cover Image upload & optimize states
  const [albumCoverFile, setAlbumCoverFile] = useState<File | null>(null);
  const [albumCoverPreview, setAlbumCoverPreview] = useState<string>('');
  const [isProcessingCover, setIsProcessingCover] = useState<boolean>(false);
  const [coverMetaInfo, setCoverMetaInfo] = useState<{ width: number; height: number; size: string; mimeType: string } | null>(null);
  const [coverProcessError, setCoverProcessError] = useState<string | null>(null);
  const [coverBlob, setCoverBlob] = useState<Blob | null>(null);
  const [coverMimeType, setCoverMimeType] = useState<string>('');
  const [thumbBlob, setThumbBlob] = useState<Blob | null>(null);
  const [thumbMimeType, setThumbMimeType] = useState<string>('');

  // Album Deletion Confirmation Modal States
  const [albumToDelete, setAlbumToDelete] = useState<Album | null>(null);
  const [deleteAlbumConfirmationInput, setDeleteAlbumConfirmationInput] = useState('');
  const [exclusiveImagesCount, setExclusiveImagesCount] = useState(0);
  const [sharedImagesCount, setSharedImagesCount] = useState(0);

  // Tag Deletion Confirmation Modal States
  const [tagToDelete, setTagToDelete] = useState<string | null>(null);
  const [affectedImagesCount, setAffectedImagesCount] = useState(0);

  // Vehicle Deletion Confirmation Modal States
  const [vehicleToDelete, setVehicleToDelete] = useState<Vehicle | null>(null);
  const [deleteVehicleConfirmationInput, setDeleteVehicleConfirmationInput] = useState('');

  // Show a standard temporary toast notification
  const triggerToast = (text: string, type: 'success' | 'error' = 'success') => {
    setToastMessage({ text, type });
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Pre-fill Vehicle Form for addition or editing
  const openVehicleForm = (vehicle: Vehicle | null = null) => {
    if (vehicle) {
      setEditingVehicle(vehicle);
      setVehicleName(vehicle.name);
      setVehicleCategory(vehicle.category);
      setVehicleCoverUrl(vehicle.coverImageUrl);
      setVehicleDisplayOrder(String(vehicle.displayOrder));
      setVehiclePrice(vehicle.priceRange || 'Xem báo giá tại đại lý');
      setVehicleDesc(vehicle.description || '');
      setVehicleStatus(vehicle.status);
    } else {
      setEditingVehicle(null);
      setVehicleName('');
      setVehicleCategory('Sedan');
      setVehicleCoverUrl('');
      setVehicleDisplayOrder(String(vehicles.length + 1));
      setVehiclePrice('Xem báo giá tại đại lý');
      setVehicleDesc('');
      setVehicleStatus('active');
    }
    setShowVehicleForm(true);
  };

  // Pre-fill Album Form for addition or editing
  const openAlbumForm = (album: Album | null = null) => {
    // Revoke previous blob preview if any
    if (albumCoverPreview) {
      URL.revokeObjectURL(albumCoverPreview);
    }
    setAlbumCoverFile(null);
    setAlbumCoverPreview('');
    setCoverBlob(null);
    setCoverMimeType('');
    setThumbBlob(null);
    setThumbMimeType('');
    setCoverMetaInfo(null);
    setCoverProcessError(null);

    if (album) {
      setEditingAlbum(album);
      setAlbumVehicleId(album.vehicleId || '');
      setAlbumCatalogType(album.catalogType);
      setAlbumName(album.name);
      setAlbumDesc(album.description || '');
      setAlbumCoverUrl(album.coverImageUrl || '');
      setAlbumDisplayOrder(String(album.displayOrder));
      setAlbumStatus(album.status);
      const anyAlb = album as any;
      if (anyAlb.scope === 'selected_vehicles') {
        setAlbumScope('selected_vehicles');
        setAlbumVehicleIds(anyAlb.vehicleIds || []);
      } else {
        const isGlob = anyAlb.isGlobal === true || anyAlb.scope === 'global' || !album.vehicleId || album.vehicleId === 'global';
        setAlbumScope(isGlob ? 'global' : 'vehicle');
        setAlbumVehicleIds([]);
      }
    } else {
      setEditingAlbum(null);
      const defaultVehicleId = vehicles[0]?.id || '';
      setAlbumVehicleId(selectedVehicleFilter !== 'all' ? selectedVehicleFilter : defaultVehicleId);
      setAlbumCatalogType(selectedCatalogFilter !== 'all' ? selectedCatalogFilter : 'car_images');
      setAlbumName('');
      setAlbumDesc('');
      setAlbumCoverUrl('');
      setAlbumDisplayOrder('1');
      setAlbumStatus('active');
      setAlbumScope('vehicle');
      setAlbumVehicleIds([]);
    }
    setShowAlbumForm(true);
  };

  const handleCoverFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsProcessingCover(true);
    setCoverProcessError(null);
    setAlbumCoverFile(file);

    try {
      // 1. Previews locally
      const localPreviewUrl = URL.createObjectURL(file);
      setAlbumCoverPreview(localPreviewUrl);

      // 2. Resize display image (max longest dimension 1200, quality 0.8)
      const procResult = await resizeImage(file, 1200, 0.8);
      setCoverBlob(procResult.blob);
      setCoverMimeType(procResult.mimeType);

      // 3. Resize thumbnail image (max longest dimension 400, quality 0.8)
      const thumbResult = await resizeImage(file, 400, 0.8);
      setThumbBlob(thumbResult.blob);
      setThumbMimeType(thumbResult.mimeType);

      setCoverMetaInfo({
        width: procResult.width,
        height: procResult.height,
        size: (procResult.blob.size / 1024).toFixed(1) + ' KB',
        mimeType: procResult.mimeType
      });
    } catch (err: any) {
      console.error("Lỗi tối ưu ảnh bìa:", err);
      setCoverProcessError(err?.message || "Không thể tối ưu hóa và nén ảnh bìa.");
    } finally {
      setIsProcessingCover(false);
    }
  };

  const handleClearCoverImage = () => {
    if (albumCoverPreview) {
      URL.revokeObjectURL(albumCoverPreview);
    }
    setAlbumCoverFile(null);
    setAlbumCoverPreview('');
    setCoverBlob(null);
    setCoverMimeType('');
    setThumbBlob(null);
    setThumbMimeType('');
    setCoverMetaInfo(null);
    setCoverProcessError(null);
    setAlbumCoverUrl('');
  };

  // Helper to extract storage path from Firebase Storage URL
  const extractStoragePathFromUrl = (url: string): string | null => {
    try {
      if (!url || !url.includes('/o/')) return null;
      const parts = url.split('/o/');
      if (parts.length < 2) return null;
      const pathWithParams = parts[1];
      const encodedPath = pathWithParams.split('?')[0];
      return decodeURIComponent(encodedPath);
    } catch (e) {
      console.warn('Không thể giải mã đường dẫn từ URL:', url, e);
      return null;
    }
  };

  const [isUploadingCover, setIsUploadingCover] = useState(false);
  const [coverUploadError, setCoverUploadError] = useState<string | null>(null);

  const handleUploadVehicleCover = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const validationErr = validateImageFile(file);
    if (validationErr) {
      triggerToast(validationErr, 'error');
      e.target.value = '';
      return;
    }

    const idToUse = editingVehicle?.id || toVietnameseSlug(vehicleName);
    if (!idToUse) {
      triggerToast('Vui lòng nhập Tên dòng xe trước để hệ thống tạo thư mục lưu trữ đồng bộ.', 'error');
      e.target.value = '';
      return;
    }

    setIsUploadingCover(true);
    setCoverUploadError(null);

    try {
      const lastDotIndex = file.name.lastIndexOf('.');
      let baseName = lastDotIndex !== -1 ? file.name.substring(0, lastDotIndex) : file.name;
      let ext = lastDotIndex !== -1 ? file.name.substring(lastDotIndex).toLowerCase() : '.jpg';
      let safeBase = toVietnameseSlug(baseName);
      if (!safeBase) {
        safeBase = 'cover';
      }
      const timestamp = Date.now();
      const safeName = `${timestamp}-${safeBase}${ext}`;

      const storagePath = `vehicle-covers/${idToUse}/${safeName}`;
      const fileRef = ref(storage, storagePath);

      const snapshot = await uploadBytes(fileRef, file);
      const downloadUrl = await getDownloadURL(snapshot.ref);

      // Delete old photo in Storage safely if it was uploaded to vehicle-covers
      if (vehicleCoverUrl && vehicleCoverUrl.includes('vehicle-covers/')) {
        try {
          const oldPath = extractStoragePathFromUrl(vehicleCoverUrl);
          if (oldPath && oldPath.startsWith('vehicle-covers/')) {
            const oldRef = ref(storage, oldPath);
            await deleteObject(oldRef);
            console.log('Đã xóa thành công ảnh đại diện cũ trên Storage:', oldPath);
          }
        } catch (delErr) {
          console.warn('Lỗi khi xóa ảnh đại diện cũ trên Storage (có thể bỏ qua):', delErr);
        }
      }

      setVehicleCoverUrl(downloadUrl);
      triggerToast('Tải lên ảnh đại diện thành công!');
    } catch (err: any) {
      console.error('Không thể upload ảnh đại diện:', err);
      const friendlyErrMsg = mapStorageError(err);
      setCoverUploadError(friendlyErrMsg);
      triggerToast(friendlyErrMsg, 'error');
    } finally {
      setIsUploadingCover(false);
      e.target.value = '';
    }
  };

  const handleDeleteVehicleCover = async () => {
    if (!window.confirm('Bạn có chắc chắn muốn xóa ảnh đại diện hiện tại?')) {
      return;
    }

    const currentUrl = vehicleCoverUrl;
    if (!currentUrl) return;

    setIsUploadingCover(true);
    try {
      const oldPath = extractStoragePathFromUrl(currentUrl);
      if (oldPath && oldPath.startsWith('vehicle-covers/')) {
        try {
          const oldRef = ref(storage, oldPath);
          await deleteObject(oldRef);
          console.log('Đã xóa thành công file ảnh đại diện trên Storage:', oldPath);
        } catch (storageErr) {
          console.warn('Lỗi khi xóa file Storage:', storageErr);
        }
      }
      setVehicleCoverUrl('');
      triggerToast('Đã gỡ ảnh đại diện thành công.');
    } catch (err: any) {
      console.error('Không thể xóa ảnh đại diện:', err);
      triggerToast(`Có lỗi xảy ra: ${err.message}`, 'error');
    } finally {
      setIsUploadingCover(false);
    }
  };

  // Submission handler for Vehicle (Insert / Update)
  const handleSaveVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vehicleName.trim()) {
      triggerToast('Vui lòng nhập tên mẫu xe.', 'error');
      return;
    }
    setIsSubmitting(true);
    try {
      const isEdit = !!editingVehicle;
      await saveVehicle({
        id: editingVehicle?.id,
        name: vehicleName,
        category: vehicleCategory,
        coverImageUrl: vehicleCoverUrl,
        status: vehicleStatus,
        displayOrder: Number(vehicleDisplayOrder) || 1,
        priceRange: vehiclePrice,
        description: vehicleDesc
      }, isEdit);

      triggerToast(isEdit ? 'Cập nhật mẫu xe thành công!' : 'Thêm mẫu xe mới thành công!');
      setShowVehicleForm(false);
      await onRefresh();
    } catch (error: any) {
      console.error(error);
      triggerToast(error?.message || 'Có lỗi xảy ra khi lưu mẫu xe.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Submission handler for Album (Insert / Update)
  const handleSaveAlbum = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!albumName.trim()) {
      triggerToast('Vui lòng nhập tên album.', 'error');
      return;
    }
    
    const isGlobal = albumScope === 'global' && albumCatalogType === 'accessory_images';
    const isSelectedVehicles = albumScope === 'selected_vehicles' && albumCatalogType === 'accessory_images';
    
    if (albumCatalogType === 'car_images' && !albumVehicleId) {
      triggerToast('Vui lòng chọn dòng xe liên kết.', 'error');
      return;
    }
    if (albumCatalogType === 'accessory_images' && !isGlobal && !isSelectedVehicles && !albumVehicleId) {
      triggerToast('Vui lòng chọn dòng xe liên kết.', 'error');
      return;
    }
    if (isSelectedVehicles && albumVehicleIds.length === 0) {
      triggerToast('Vui lòng chọn ít nhất một dòng xe để hiển thị album.', 'error');
      return;
    }

    setIsSubmitting(true);
    try {
      const isEdit = !!editingAlbum;
      
      let finalVehicleIds: string[] = [];
      let finalVehicleNames: string[] = [];
      let finalScope: 'global' | 'vehicle' | 'selected_vehicles' = 'vehicle';
      let finalVehicleIdVal: string | null = albumVehicleId;

      if (isGlobal) {
        finalScope = 'global';
        finalVehicleIdVal = null;
      } else if (isSelectedVehicles) {
        finalScope = 'selected_vehicles';
        finalVehicleIdVal = null;
        finalVehicleIds = albumVehicleIds;
        finalVehicleNames = albumVehicleIds.map(id => {
          const v = vehicles.find(veh => veh.id === id);
          return v ? v.name : id;
        });
      } else {
        finalScope = 'vehicle';
        finalVehicleIdVal = albumVehicleId;
        finalVehicleIds = [albumVehicleId];
        const v = vehicles.find(veh => veh.id === albumVehicleId);
        finalVehicleNames = [v ? v.name : albumVehicleId];
      }

      if (isEdit && editingAlbum && albumCatalogType === 'car_images') {
        const oldVehicleId = editingAlbum.vehicleId;
        const newVehicleId = finalVehicleIdVal;
        if (oldVehicleId && newVehicleId && oldVehicleId !== newVehicleId) {
          const albumImages = images.filter(img => img.albumIds?.includes(editingAlbum.id) || (img as any).albumId === editingAlbum.id);
          if (albumImages.length > 0) {
            const matchedNewVeh = vehicles.find(v => v.id === newVehicleId);
            const newVehicleName = matchedNewVeh ? matchedNewVeh.name : newVehicleId;
            const confirmMoveAll = window.confirm(
              `Album này đang có ${albumImages.length} ảnh. Bạn có muốn CHUYỂN TOÀN BỘ ảnh trong album này sang dòng xe mới "${newVehicleName}" không?\n\n• Chọn OK: Để chuyển cả album và ảnh sang dòng xe mới (Khuyến nghị).\n• Chọn Cancel: Chỉ đổi thông tin dòng xe của album (Cảnh báo: Có thể làm album và ảnh không đồng bộ).`
            );
            if (confirmMoveAll) {
              for (const img of albumImages) {
                await updateVehicleImageMetadata(img.id, {
                  vehicleId: newVehicleId,
                  vehicleName: newVehicleName,
                  applicableVehicleIds: [newVehicleId],
                  applicableVehicleNames: [newVehicleName]
                });
              }
              triggerToast(`Đã chuyển thành công ${albumImages.length} ảnh sang dòng xe mới "${newVehicleName}".`, 'success');
            } else {
              const confirmJustAlbum = window.confirm(
                `Xác nhận: Bạn đã chọn chỉ chuyển dòng xe của album mà không chuyển ảnh.\nĐiều này có thể làm album và ảnh mất liên kết hiển thị. Bạn vẫn muốn lưu chứ?`
              );
              if (!confirmJustAlbum) {
                setIsSubmitting(false);
                return;
              }
            }
          }
        }
      }

      await saveAlbum({
        id: editingAlbum?.id,
        vehicleId: finalVehicleIdVal,
        catalogType: albumCatalogType,
        name: albumName,
        description: albumDesc,
        coverImageUrl: albumCoverUrl,
        displayOrder: Number(albumDisplayOrder) || 1,
        status: albumStatus,
        scope: finalScope,
        isGlobal: isGlobal,
        vehicleIds: finalVehicleIds,
        vehicleNames: finalVehicleNames
      }, isEdit, coverBlob, coverMimeType, thumbBlob, thumbMimeType);

      triggerToast(isEdit ? 'Cập nhật album thành công!' : 'Thêm album mới thành công!');
      setShowAlbumForm(false);
      await onRefresh();
    } catch (error: any) {
      console.error(error);
      triggerToast(error?.message || 'Có lỗi xảy ra khi lưu album.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // YÊU CẦU 12: Tự sửa liên kết album của Admin
  const handleRepairAlbumsData = async () => {
    if (userRole !== 'admin') {
      triggerToast("Chỉ Admin mới có quyền thực hiện thao tác này.", "error");
      return;
    }

    const confirmRepair = window.confirm(
      "Bạn có chắc chắn muốn TỰ ĐỘNG SỬA LIÊN KẾT ALBUM?\n\n" +
      "Hệ thống sẽ thực hiện:\n" +
      "1. Sửa lỗi lệch thông tin vehicleId và vehicleIds của tất cả album.\n" +
      "2. Chuẩn hóa vehicleNames theo vehicleName của dòng xe.\n" +
      "3. Không xóa hay làm biến mất bất kỳ album hay ảnh nào.\n\n" +
      "Nhấp OK để tiếp tục."
    );

    if (!confirmRepair) return;

    setIsSubmitting(true);
    let updatedCount = 0;

    try {
      for (const album of albums) {
        let needsFix = false;
        const updates: any = {};

        const rawType = album.catalogType || (album as any).albumType || (album as any).type || 'car_images';
        const catalogType = (rawType === "accessory" || rawType === "accessories" || rawType === "accessory_images") ? "accessory_images" : "car_images";

        if (catalogType === 'car_images') {
          const currentVId = album.vehicleId || null;
          if (currentVId) {
            const expectedIds = [currentVId];
            const hasMismatch = !album.vehicleIds || album.vehicleIds.length !== 1 || album.vehicleIds[0] !== currentVId;
            if (hasMismatch) {
              updates.vehicleIds = expectedIds;
              needsFix = true;
            }
            
            const vehObj = vehicles.find(v => v.id === currentVId);
            const expectedName = vehObj?.name || album.vehicleName || "";
            if (expectedName) {
              updates.vehicleName = expectedName;
              const hasNameMismatch = !album.vehicleNames || album.vehicleNames.length !== 1 || album.vehicleNames[0] !== expectedName;
              if (hasNameMismatch || album.vehicleName !== expectedName) {
                updates.vehicleNames = [expectedName];
                needsFix = true;
              }
            }

            if (album.scope !== 'vehicle') {
              updates.scope = 'vehicle';
              updates.isGlobal = false;
              needsFix = true;
            }
          }
        } else {
          // accessory_images
          const scope = album.scope || 'global';
          const isGlobalAlbum = (album as any).isGlobal === true || album.isGlobal === true;
          if (scope === 'global' || isGlobalAlbum) {
            if (album.scope !== 'global' || !isGlobalAlbum || (album.vehicleIds && album.vehicleIds.length > 0) || album.vehicleId) {
              updates.scope = 'global';
              updates.isGlobal = true;
              updates.vehicleId = null;
              updates.vehicleName = null;
              updates.vehicleIds = [];
              updates.vehicleNames = [];
              needsFix = true;
            }
          } else if (scope === 'selected_vehicles') {
            const cleanIds = album.vehicleIds || [];
            const cleanNames = cleanIds.map(id => {
              const v = vehicles.find(veh => veh.id === id);
              return v ? v.name : id;
            });
            const nameArrMatch = album.vehicleNames && album.vehicleNames.length === cleanNames.length && album.vehicleNames.every((n, i) => n === cleanNames[i]);
            if (!nameArrMatch || isGlobalAlbum || album.vehicleId) {
              updates.isGlobal = false;
              updates.vehicleId = null;
              updates.vehicleName = null;
              updates.vehicleIds = cleanIds;
              updates.vehicleNames = cleanNames;
              needsFix = true;
            }
          }
        }

        if (needsFix) {
          const albumRef = doc(db, "albums", album.id);
          await updateDoc(albumRef, {
            ...updates,
            updatedAt: serverTimestamp()
          });
          updatedCount++;
        }
      }

      triggerToast(`Hoàn tất! Đã chuẩn hóa liên kết thành công cho ${updatedCount} album.`, 'success');
      await onRefresh();
    } catch (err: any) {
      console.error("Lỗi khi tự sửa liên kết album:", err);
      triggerToast(`Có lỗi khi sửa liên kết album: ${err.message || String(err)}`, 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Toggle vehicle active status
  const handleToggleVehicle = async (vehicle: Vehicle) => {
    if (window.confirm(`Bạn có chắc muốn ${vehicle.status === 'active' ? 'Ẩn' : 'Hiện'} dòng xe "${vehicle.name}"?`)) {
      try {
        await toggleVehicleStatus(vehicle.id, vehicle.status);
        triggerToast(`Đã thay đổi trạng thái dòng xe thành công!`);
        await onRefresh();
      } catch (error: any) {
        console.error(error);
        triggerToast('Lỗi khi cập nhật trạng thái dòng xe.', 'error');
      }
    }
  };

  // Open Serious Confirmation Modal for Vehicle Deletion
  const handleInitiateDeleteVehicle = (vehicle: Vehicle) => {
    if (userRole !== 'admin') {
      triggerToast("Chỉ Admin mới có quyền xóa dữ liệu này.", "error");
      return;
    }
    setVehicleToDelete(vehicle);
    setDeleteVehicleConfirmationInput('');
  };

  // Real comprehensive cascading vehicle deletion
  const handleExecuteDeleteVehicle = async () => {
    if (!vehicleToDelete) return;
    
    // Check role again
    if (userRole !== 'admin') {
      triggerToast("Chỉ Admin mới có quyền xóa dữ liệu này.", "error");
      return;
    }

    const inputTrim = deleteVehicleConfirmationInput.trim();
    const isMatched = inputTrim.toUpperCase() === 'XOA' || inputTrim.toUpperCase() === 'XÓA' || inputTrim === vehicleToDelete.name;

    if (!isMatched) {
      triggerToast("Vui lòng nhập đúng từ khóa để xác nhận xóa.", "error");
      return;
    }

    setIsSubmitting(true);
    try {
      const vehicleId = vehicleToDelete.id;
      
      // 1. Gather all documents to delete
      const albumsToDelete = albums.filter(a => a.vehicleId === vehicleId || (a as any).carModelId === vehicleId);
      const imagesToDelete = (images || []).filter(img => img.vehicleId === vehicleId || (img as any).carModelId === vehicleId);

      console.log(`Cascading Deletion details for vehicle id: ${vehicleId}`);
      console.log(`Albums to delete:`, albumsToDelete.map(a => a.id));
      console.log(`Images to delete:`, imagesToDelete.map(img => img.id));

      // 2. Identify Storage paths to delete
      const storagePathsToClean = new Set<string>();

      // A. Vehicle's own cover
      if (vehicleToDelete.coverImageUrl) {
        const path = extractStoragePathFromUrl(vehicleToDelete.coverImageUrl);
        if (path) storagePathsToClean.add(path);
      }

      // B. Albums' cover images
      albumsToDelete.forEach(album => {
        if (album.coverImageUrl) {
          const path = extractStoragePathFromUrl(album.coverImageUrl);
          if (path) storagePathsToClean.add(path);
        }
        if (album.coverThumbnailUrl) {
          const path = extractStoragePathFromUrl(album.coverThumbnailUrl);
          if (path) storagePathsToClean.add(path);
        }
      });

      // C. Images' main and thumbnail paths
      imagesToDelete.forEach(img => {
        if (img.storagePath) {
          storagePathsToClean.add(img.storagePath);
        } else if (img.imageUrl) {
          const path = extractStoragePathFromUrl(img.imageUrl);
          if (path) storagePathsToClean.add(path);
        }

        if (img.thumbnailStoragePath) {
          storagePathsToClean.add(img.thumbnailStoragePath);
        } else if (img.thumbnailUrl) {
          const path = extractStoragePathFromUrl(img.thumbnailUrl);
          if (path) storagePathsToClean.add(path);
        }
      });

      // 3. Delete specific identified storage files
      console.log("Starting cleanup of specific Storage files...");
      for (const storagePath of storagePathsToClean) {
        try {
          const fileRef = ref(storage, storagePath);
          await deleteObject(fileRef);
          console.log(`Deleted Storage file: ${storagePath}`);
        } catch (storageErrAny: any) {
          console.warn(`[Expected/Handled] Error deleting Storage file at path "${storagePath}":`, storageErrAny);
        }
      }

      // 4. Delete folder paths (folders related to the vehicle) via listAll recursively
      const foldersToClean = [
        `vehicle-covers/${vehicleId}`,
        `sales-gallery/images/${vehicleId}`,
        `images/${vehicleId}`,
      ];

      // Add album subfolders: `sales-gallery/albums/${albumId}`
      albumsToDelete.forEach(album => {
        foldersToClean.push(`sales-gallery/albums/${album.id}`);
      });

      console.log("Cleaning folder levels in Storage:", foldersToClean);
      for (const folderPath of foldersToClean) {
        try {
          const folderRef = ref(storage, folderPath);
          const listRes = await listAll(folderRef);
          
          for (const item of listRes.items) {
            try {
              await deleteObject(item);
              console.log(`Deleted leftover nested file from listAll: ${item.fullPath}`);
            } catch (itemErr: any) {
              console.warn(`Failed to delete listed file "${item.fullPath}":`, itemErr);
            }
          }
        } catch (folderErr: any) {
          console.warn(`Failed to list/clean directory "${folderPath}":`, folderErr);
        }
      }

      // 5. Delete documents in Firestore (using batching or sequential updates)
      const docRefsToDelete = [
        doc(db, "vehicles", vehicleId)
      ];

      albumsToDelete.forEach(album => {
        docRefsToDelete.push(doc(db, "albums", album.id));
      });

      imagesToDelete.forEach(img => {
        docRefsToDelete.push(doc(db, "images", img.id));
      });

      console.log(`Deleting ${docRefsToDelete.length} documents from Firestore...`);
      const batchSize = 450;
      for (let i = 0; i < docRefsToDelete.length; i += batchSize) {
        const chunk = docRefsToDelete.slice(i, i + batchSize);
        await Promise.all(chunk.map(dRef => deleteDoc(dRef)));
      }

      // 6. Complete and refresh
      await onRefresh();
      triggerToast("Đã xóa dòng xe và dữ liệu liên quan.", "success");
      setVehicleToDelete(null);
      setDeleteVehicleConfirmationInput('');
    } catch (err: any) {
      console.error("Critical error in deleting vehicle:", err);
      triggerToast(`Không thể xóa dòng xe: ${err?.message || String(err)}`, "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Toggle album active status
  const handleToggleAlbum = async (album: Album) => {
    if (window.confirm(`Bạn có chắc muốn ${album.status === 'active' ? 'Ẩn' : 'Hiện'} album "${album.name}"?`)) {
      try {
        await toggleAlbumStatus(album.id, album.status);
        triggerToast(`Đã thay đổi trạng thái album thành công!`);
        await onRefresh();
      } catch (error: any) {
        console.error(error);
        triggerToast('Lỗi khi cập nhật trạng thái album.', 'error');
      }
    }
  };

  // Open Serious Confirmation Modal for Album Deletion
  const handleInitiateDeleteAlbum = (album: Album) => {
    if (userRole !== 'admin') {
      triggerToast("Chỉ Admin mới có quyền xóa dữ liệu này.", "error");
      return;
    }
    // Collect associated images
    const associatedImages = images.filter(img => img.albumIds && img.albumIds.includes(album.id));
    
    // Count exclusive images inside this album only (e.g. they only have this 1 albumId in albumIds)
    const exclusive = associatedImages.filter(img => img.albumIds && img.albumIds.length === 1).length;
    // Count shared images (e.g. they are linked to other albums as well)
    const shared = associatedImages.filter(img => img.albumIds && img.albumIds.length > 1).length;

    setAlbumToDelete(album);
    setExclusiveImagesCount(exclusive);
    setSharedImagesCount(shared);
    setDeleteAlbumConfirmationInput('');
  };

  // Real comprehensive album & nested exclusive images deletion
  const handleExecuteDeleteAlbum = async () => {
    if (!albumToDelete) return;
    
    if (userRole !== 'admin') {
      triggerToast("Chỉ Admin mới có quyền xóa dữ liệu này.", "error");
      return;
    }
    
    const normalizedConfirmText = deleteAlbumConfirmationInput.trim().toUpperCase();
    const canConfirmDelete = normalizedConfirmText === 'XOA' || normalizedConfirmText === 'XÓA';

    if (!canConfirmDelete) {
      triggerToast('Vui lòng gõ chữ XOA để xác nhận đúng yêu cầu.', 'error');
      return;
    }

    setIsSubmitting(true);
    try {
      const albumId = albumToDelete.id;
      // Step 1: Collect associated images
      const associatedImages = images.filter(img => img.albumIds && img.albumIds.includes(albumId));
      
      let deletedCount = 0;
      let updatedCount = 0;

      // Step 2: Loop to delete or update associated images
      for (const img of associatedImages) {
        if (img.albumIds && img.albumIds.length === 1 && img.albumIds[0] === albumId) {
          // Case A: Exclusive image. Delete storage file and Firestore document
          if (img.storagePath) {
            try {
              const fileRef = ref(storage, img.storagePath);
              await deleteObject(fileRef);
            } catch (storageErr: any) {
              console.warn(`Không thể xóa file thuộc Storage của ảnh ${img.id}:`, storageErr);
            }
          }
          // Delete document in Firestore
          await deleteDoc(doc(db, "images", img.id));
          deletedCount++;
        } else if (img.albumIds && img.albumIds.length > 1) {
          // Case B: Shared image across multiple albums. Filter out deleted albumId
          const updatedAlbumIds = img.albumIds.filter(id => id !== albumId);
          await updateDoc(doc(db, "images", img.id), {
            albumIds: updatedAlbumIds,
            updatedAt: serverTimestamp()
          });
          updatedCount++;
        }
      }

      // Step 3: Delete Album document itself
      await deleteDoc(doc(db, "albums", albumId));

      // Step 4: Refresh and toast
      await onRefresh();
      triggerToast(`Đã xóa album thành công. Đã xóa ${deletedCount} ảnh chỉ thuộc album này và gỡ album khỏi ${updatedCount} ảnh khác.`);
      setAlbumToDelete(null);
      setDeleteAlbumConfirmationInput('');
    } catch (error: any) {
      console.error("Lỗi khi xóa album triệt để:", error);
      triggerToast(`Không thể xóa album: ${error?.message || String(error)}`, 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Open Confirmation Modal for Tag Deletion
  const handleInitiateDeleteTag = (tagName: string) => {
    const affected = images.filter(img => img.tags && img.tags.includes(tagName)).length;
    setTagToDelete(tagName);
    setAffectedImagesCount(affected);
  };

  // Real tag deletion from all images
  const handleExecuteDeleteTag = async () => {
    if (!tagToDelete) return;
    setIsSubmitting(true);

    try {
      const tagName = tagToDelete;
      // Find all images that contain this tag
      const affectedImages = images.filter(img => img.tags && img.tags.includes(tagName));

      let updatedCount = 0;
      for (const img of affectedImages) {
        const remainingTags = img.tags.filter(t => t !== tagName);
        await updateDoc(doc(db, "images", img.id), {
          tags: remainingTags,
          updatedAt: serverTimestamp()
        });
        updatedCount++;
      }

      await onRefresh();
      triggerToast(`Đã xóa tag '${tagName}' khỏi ${updatedCount} ảnh.`);
      setTagToDelete(null);
    } catch (error: any) {
      console.error("Lỗi khi xóa tag toàn cục:", error);
      triggerToast(`Không thể xóa tag: ${error?.message || String(error)}`, 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Update image visibility (Show/Hide) conforming to security logging rules
  const handleToggleImageVisibility = async (image: VehicleImage) => {
    // Audit debug print
    console.log("--- IMAGE VISIBILITY TOGGLE INITIATED ---");
    console.log("User UID:", auth.currentUser?.uid || "Not logged in");
    console.log("User Email:", currentUserEmail);
    console.log("User Role:", userRole);
    console.log("Target Image Document ID:", image.id);
    console.log("Firestore Collection Path: images/" + image.id);
    console.log("ImageUrl Reference:", image.imageUrl);

    const isAllowed = userRole === 'admin' || userRole === 'edit';
    if (!isAllowed) {
      triggerToast("Bạn không đủ quyền chỉnh sửa trạng thái hiển thị của ảnh.", "error");
      return;
    }

    setIsSubmitting(true);
    try {
      // Determine next state
      const isCurrentlyVisible = image.status === 'approved' && image.isActive !== false;
      const nextActive = !isCurrentlyVisible;
      const nextStatus = nextActive ? "approved" : "hidden";

      const imageDocRef = doc(db, "images", image.id);
      await updateDoc(imageDocRef, {
        isActive: nextActive,
        status: nextStatus as any,
        updatedAt: serverTimestamp()
      });

      console.log(`Successfully updated image doc ${image.id} visibility to ${nextStatus} (isActive: ${nextActive})`);
      triggerToast("Đã cập nhật trạng thái ảnh.", "success");
      await onRefresh();
    } catch (error: any) {
      console.error(`Failed to update visibility status for image ID: ${image.id}`, error);
      triggerToast(`Không thể cập nhật trạng thái ảnh: ${error?.message || String(error)}`, "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Delete vehicle image and clean up linked Storage blobs safely
  const handleDeleteImage = async () => {
    if (!imageToDelete) return;

    // Secure audit path debug log
    console.log("--- IMAGE DELETION PROCESS INITIATED (ADMIN PANEL) ---");
    console.log("User UID:", auth.currentUser?.uid || "Not logged in");
    console.log("User Email:", currentUserEmail);
    console.log("User Role:", userRole);
    console.log("Target Image Info:", imageToDelete);
    console.log("Image Document ID:", imageToDelete.id);
    console.log("Firestore Path: images/" + imageToDelete.id);
    console.log("Storage Path for Full Image:", imageToDelete.storagePath);
    console.log("Storage Path for Thumbnail:", imageToDelete.thumbnailStoragePath);

    if (userRole !== 'admin') {
      triggerToast("Chỉ có tài khoản quản trị viên (Admin) mới được phép xóa ảnh vĩnh viễn.", "error");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await deleteVehicleImage(imageToDelete);
      if (res.success) {
        setImageToDelete(null);
        await onRefresh();
        if (res.storageErrors && res.storageErrors.length > 0) {
          triggerToast("Đã xóa dữ liệu ảnh. Một số file lưu trữ có thể cần dọn thủ công.", "success");
        } else {
          triggerToast("Đã xóa ảnh thành công.", "success");
        }
      } else {
        triggerToast(`Không thể xóa ảnh: ${res.error}`, "error");
      }
    } catch (error: any) {
      console.error("Uncaught deletion error in admin panel:", error);
      triggerToast(`Lỗi bất ngờ: ${error?.message || String(error)}`, "error");
    } finally {
      setIsSubmitting(false);
    }
  };



  // Load users listing
  const loadUsersFromDb = async () => {
    setUsersLoading(true);
    try {
      const snap = await getDocs(collection(db, "users"));
      const list = snap.docs.map(doc => {
        const data = doc.data();
        return {
          id: doc.id,
          email: data.email || doc.id,
          displayName: data.displayName || '',
          phone: data.phone || '',
          role: data.role || 'user',
          status: data.status || 'active',
          isActive: data.isActive !== false,
          companyId: data.companyId || '',
          companyCode: data.companyCode || '',
          companyName: data.companyName || '',
          createdAt: data.createdAt,
          updatedAt: data.updatedAt
        };
      }) as UserProfile[];
      setUsersList(list);
    } catch (error: any) {
      console.error("Lỗi lấy danh sách user:", error);
      triggerToast("Không thể tải danh sách tài khoản: " + (error?.message || String(error)), "error");
    } finally {
      setUsersLoading(false);
    }
  };

  // Delete user document
  const handleDeleteUser = async () => {
    if (!userToDelete) return;
    const emailLower = userToDelete.email.trim().toLowerCase();
    
    // Check rule:
    // "2. Không cho admin tự xóa chính mình."
    if (emailLower === currentUserEmail.trim().toLowerCase()) {
      triggerToast('Không thể tự xóa tài khoản của chính mình.', 'error');
      return;
    }

    setIsSubmitting(true);
    try {
      const userRef = doc(db, 'users', emailLower);
      await deleteDoc(userRef);
      triggerToast('Đã xóa quyền truy cập của người dùng.', 'success');
      setUserToDelete(null);
      setShowDeleteConfirm(false);
      await loadUsersFromDb();
    } catch (err: any) {
      console.error("Error deleting user doc:", err);
      triggerToast('Lỗi khi xóa người dùng: ' + (err?.message || String(err)), 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const loadDeletedUsersFromDb = async () => {
    setDeletedUsersLoading(true);
    try {
      const list = await fetchDeletedUsers();
      list.sort((a, b) => {
        const dateA = a.deletedAt ? (a.deletedAt.seconds ? a.deletedAt.seconds * 1000 : new Date(a.deletedAt).getTime()) : 0;
        const dateB = b.deletedAt ? (b.deletedAt.seconds ? b.deletedAt.seconds * 1000 : new Date(b.deletedAt).getTime()) : 0;
        return dateB - dateA;
      });
      setDeletedUsersList(list);
    } catch (err: any) {
      console.error("Lỗi lấy danh sách tài khoản archive:", err);
      triggerToast("Không thể tải danh sách lưu trữ tài khoản đã xóa: " + (err?.message || String(err)), "error");
    } finally {
      setDeletedUsersLoading(false);
    }
  };

  const initiatePermanentDelete = async (usr: UserProfile) => {
    if (usr.email.trim().toLowerCase() === currentUserEmail.trim().toLowerCase()) {
      triggerToast('Không thể xóa tài khoản của chính mình.', 'error');
      return;
    }

    setPermanentDeleteTarget(usr);
    setPermanentDeleteStep(1);
    setPermanentDeleteConfirmation('');
    setPermanentDeleteCheckingStats(true);
    setShowPermanentDeleteModal(true);

    try {
      const targetEmailLower = usr.email.trim().toLowerCase();
      
      const imagesRef = collection(db, 'images');
      let imgCount = 0;
      try {
        const [snap1, snap2, snap3] = await Promise.all([
          getDocs(query(imagesRef, where('uploadedBy', '==', targetEmailLower))),
          getDocs(query(imagesRef, where('uploadedByEmail', '==', usr.email))),
          getDocs(query(imagesRef, where('createdByEmail', '==', usr.email)))
        ]);
        const uniqueIds = new Set<string>();
        snap1.forEach(doc => uniqueIds.add(doc.id));
        snap2.forEach(doc => uniqueIds.add(doc.id));
        snap3.forEach(doc => uniqueIds.add(doc.id));
        imgCount = uniqueIds.size;
      } catch (err) {
        console.error("Lỗi đếm số ảnh hoạt động:", err);
      }

      let albCount = 0;
      try {
        const albumsRef = collection(db, 'albums');
        const snap = await getDocs(query(albumsRef, where('createdByEmail', '==', usr.email)));
        albCount = snap.size;
      } catch (err) {
        console.error("Lỗi đếm số album hoạt động:", err);
      }

      let shCount = 0;
      try {
        const sharesRef = collection(db, 'sharedCollections');
        const snap = await getDocs(query(sharesRef, where('createdByEmail', '==', usr.email)));
        shCount = snap.size;
      } catch (err) {
        console.error("Lỗi đếm số share link:", err);
      }

      setPermanentDeleteStats({
        images: imgCount,
        albums: albCount,
        shares: shCount
      });
    } catch (errNum) {
      console.error("Lỗi thống kê dữ liệu liên quan trước khi xóa:", errNum);
      setPermanentDeleteStats({ images: 0, albums: 0, shares: 0 });
    } finally {
      setPermanentDeleteCheckingStats(false);
    }
  };

  const handlePermanentDeleteAccount = async () => {
    if (!permanentDeleteTarget) return;
    const targetEmailLower = permanentDeleteTarget.email.trim().toLowerCase();
    const confirmInputLower = permanentDeleteConfirmation.trim().toLowerCase();

    if (targetEmailLower !== confirmInputLower) {
      triggerToast('Email xác nhận không khớp! Vui lòng nhập đúng email cần xóa.', 'error');
      return;
    }

    setIsSubmitting(true);
    try {
      try {
        const userDocRef = doc(db, 'users', targetEmailLower);
        await updateDoc(userDocRef, {
          status: "inactive",
          isActive: false,
          pendingDeletion: true,
          pendingDeletionAt: serverTimestamp(),
          pendingDeletionBy: currentUserEmail
        });
        triggerToast('Đã khóa tài khoản đích để tiến hành...', 'success');
      } catch (lockErr) {
        console.warn("Lỗi cập nhật trạng thái khoá từ client, gọi trực tiếp đến CF:", lockErr);
      }

      const deleteUserAccountFn = httpsCallable<any, any>(functions, 'deleteUserAccount');
      const res = await deleteUserAccountFn({
        targetUserEmail: targetEmailLower,
        confirmationEmail: confirmInputLower
      });

      if (res.data?.success) {
        triggerToast(res.data?.message || 'Đã xóa hoàn toàn tài khoản thành công và di lưu thành công!', 'success');
        setShowPermanentDeleteModal(false);
        setPermanentDeleteTarget(null);
        await loadUsersFromDb();
        if (userSubTab === 'deleted') {
          await loadDeletedUsersFromDb();
        }
      } else {
        throw new Error(res.data?.message || 'Lỗi xử lý tiêu hủy từ máy chủ.');
      }
    } catch (err: any) {
      console.error("Lỗi quá trình xóa hoàn toàn:", err);
      const errorMsg = err?.details?.message || err?.message || 'Không thể xóa tài khoản này. Vui lòng kiểm tra quyền truy cập hoặc kết nối với hệ thống.';
      triggerToast(errorMsg, 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Load companies
  const loadCompaniesFromDb = async () => {
    setCompaniesLoading(true);
    try {
      const list = await fetchCompanies();
      setCompaniesList(list);
    } catch (error: any) {
      console.error("Lỗi lấy danh sách đơn vị:", error);
      triggerToast("Không thể tải danh sách đơn vị: " + (error?.message || String(error)), "error");
    } finally {
      setCompaniesLoading(false);
    }
  };

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyFormCode.trim()) {
      triggerToast("Mã đơn vị là bắt buộc", "error");
      return;
    }
    if (!companyFormName.trim()) {
      triggerToast("Tên đơn vị là bắt buộc", "error");
      return;
    }

    setIsSubmitting(true);
    setLogoUploadingMsg("Đang tải logo...");
    try {
      const codeClean = makeSafeCode(companyFormCode);
      const idClean = codeClean.toLowerCase();

      let finalLogoUrl = companyFormLogoUrl;
      let finalLogoPath = companyLogoPath;

      if (companyLogoFile) {
        let storagePath = "";
        try {
          const timestamp = Date.now();
          const cleanFileName = makeSafeFileName(companyLogoFile.name);
          storagePath = `company-logos/${codeClean}/${timestamp}-${cleanFileName}`;
          const fileRef = ref(storage, storagePath);
          
          await uploadBytes(fileRef, companyLogoFile, { contentType: companyLogoFile.type });
          const downloadUrl = await getDownloadURL(fileRef);
          
          finalLogoUrl = downloadUrl;
          finalLogoPath = storagePath;
          triggerToast("Đã cập nhật logo công ty.", "success");

          // Xóa file logo cũ nếu đã tồn tại và khác file mới
          if (companyLogoPath && companyLogoPath !== storagePath) {
            try {
              const oldRef = ref(storage, companyLogoPath);
              await deleteObject(oldRef);
            } catch (delErr) {
              console.warn("Deleted old company logo warning (handled/ignored):", delErr);
            }
          }
        } catch (uploadErr: any) {
          console.error("UPLOAD COMPANY LOGO FAILED", {
            errorCode: uploadErr?.code,
            errorMessage: uploadErr?.message,
            companyCode: codeClean,
            companyId: editingCompany?.id || idClean,
            storagePath: storagePath,
            currentUserEmail: currentUserEmail,
            currentUserRole: userRole,
            fileName: companyLogoFile.name,
            fileSize: companyLogoFile.size,
            fileType: companyLogoFile.type,
            error: uploadErr
          });
          
          triggerToast(`Không thể tải logo. Chi tiết: ${uploadErr?.message || 'Lỗi liên quan đến quyền truy cập hoặc cấu hình.'}`, "error");
          setLogoUploadingMsg("");
          setIsSubmitting(false);
          return;
        }
      } else if (!companyFormLogoUrl && companyLogoPath) {
        // Logo bị xóa
        try {
          const oldRef = ref(storage, companyLogoPath);
          await deleteObject(oldRef);
        } catch (delErr) {
          console.warn("Deleted company logo warning (handled/ignored):", delErr);
        }
        finalLogoPath = "";
      }
      
      const payload: Company = {
        id: editingCompany?.id || idClean,
        code: codeClean,
        name: companyFormName.trim(),
        fullName: companyFormFullName.trim() || companyFormName.trim(),
        address: companyFormAddress.trim(),
        logoUrl: finalLogoUrl.trim(),
        logoPath: finalLogoPath || "",
        logoUpdatedAt: serverTimestamp(),
        hotline: companyFormHotline.trim(),
        zaloUrl: companyFormZaloUrl.trim(),
        status: companyFormStatus,
        displayOrder: Number(companyFormDisplayOrder) || 1,
        createdAt: editingCompany?.createdAt || Date.now(),
        updatedAt: Date.now()
      };

      await saveCompany(payload.id, payload);
      triggerToast(isNewCompany ? "Thêm đơn vị thành công!" : "Cập nhật đơn vị thành công!", "success");
      resetAndCloseCompanyForm();
      await loadCompaniesFromDb();
    } catch (error: any) {
      console.error("Lỗi lưu đơn vị:", error);
      triggerToast("Lỗi khi lưu đơn vị: " + (error?.message || String(error)), "error");
    } finally {
      setLogoUploadingMsg("");
      setIsSubmitting(false);
    }
  };

  // Sub tab load listener
  React.useEffect(() => {
    if (activeTab === 'users' && isOpen) {
      if (userSubTab === 'active') {
        loadUsersFromDb();
        loadCompaniesFromDb();
      } else {
        loadDeletedUsersFromDb();
      }
    }
    if (activeTab === 'companies' && isOpen) {
      loadCompaniesFromDb();
    }
  }, [activeTab, isOpen, userSubTab]);

  const loadSharesFromDb = async () => {
    if (userRole !== 'admin') return;
    setSharesLoading(true);
    try {
      const snap = await getDocs(collection(db, "sharedCollections"));
      const list = snap.docs.map(doc => {
        const data = doc.data();
        return {
          id: doc.id,
          ...data
        };
      });
      list.sort((a: any, b: any) => {
        const dateA = getDateFromField(a.createdAt);
        const dateB = getDateFromField(b.createdAt);
        if (!dateA) return 1;
        if (!dateB) return -1;
        return dateB.getTime() - dateA.getTime();
      });
      setSharesList(list);
    } catch (error: any) {
      console.error("Lỗi lấy danh sách link chia sẻ:", error);
      triggerToast("Không thể tải danh sách link chia sẻ: " + (error?.message || String(error)), "error");
    } finally {
      setSharesLoading(false);
    }
  };

  const handleToggleShareActive = async (shareId: string, currentStatus: boolean) => {
    try {
      const docRef = doc(db, "sharedCollections", shareId);
      await updateDoc(docRef, {
        isActive: !currentStatus,
        updatedAt: serverTimestamp()
      });
      triggerToast(`Đã ${currentStatus ? 'tắt' : 'bật'} link chia sẻ thành công.`, 'success');
      await loadSharesFromDb();
    } catch (err: any) {
      console.error("Error toggling share state:", err);
      triggerToast("Lỗi sửa trạng thái link: " + (err.message || String(err)), 'error');
    }
  };

  const handleCopyLink = async (shareId: string) => {
    const shareUrl = `${window.location.protocol}//${window.location.host}/share.html?id=${shareId}`;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        triggerToast("Đã sao chép liên kết chia sẻ!", "success");
      } else {
        triggerToast("Vui lòng copy thủ công: " + shareUrl, "error");
      }
    } catch (err) {
      console.error("Copy error:", err);
      triggerToast("Lỗi sao chép: " + String(err), "error");
    }
  };

  const handleCleanupExpiredShares = async () => {
    setIsCleaningShares(true);
    try {
      const now = new Date();
      const nowMs = now.getTime();

      // Find links where expiresAt <= now
      const expiredShares = sharesList.filter(share => {
        const expiresAtDate = getDateFromField(share.expiresAt);
        return expiresAtDate ? expiresAtDate.getTime() <= nowMs : false;
      });

      if (expiredShares.length === 0) {
        triggerToast("Không tìm thấy liên kết nào đã hết hạn cần dọn dẹp.", "success");
        setShowCleanupModal(false);
        return;
      }

      let count = 0;
      for (const share of expiredShares) {
        const docRef = doc(db, "sharedCollections", share.shareId);
        if (cleanOption === 'deactivate') {
          if (share.isActive) {
            await updateDoc(docRef, {
              isActive: false,
              cleanedAt: serverTimestamp(),
              cleanedBy: currentUserEmail || 'admin'
            });
            count++;
          }
        } else {
          await deleteDoc(docRef);
          count++;
        }
      }

      triggerToast(`Đã xử lý dọn dẹp ${count} liên kết hết hạn thành công!`, "success");
      await loadSharesFromDb();
      setShowCleanupModal(false);
    } catch (err: any) {
      console.error("Lỗi dọn dẹp liên kết:", err);
      triggerToast("Lỗi dọn dẹp: " + (err.message || String(err)), "error");
    } finally {
      setIsCleaningShares(false);
    }
  };

  React.useEffect(() => {
    if (isOpen && activeTab === 'overview' && userRole === 'admin') {
      loadSharesFromDb();
    }
  }, [isOpen, activeTab, userRole]);

  const handleRefreshAll = async () => {
    await onRefresh();
    if (userRole === 'admin') {
      await loadSharesFromDb();
    }
  };

  // Open creation/edit forms for users
  const openUserForm = (user: UserProfile | null = null) => {
    if (user) {
      setEditingUser(user);
      setUserFormEmail(user.email);
      setUserFormUid('');
      setUserFormDisplayName(user.displayName);
      setUserFormPhone(user.phone || '');
      setUserFormPassword(''); // Do not show password
      setUserFormRole(user.role);
      setUserFormStatus(user.status);
      
      let mappedCompId = user.companyId || '';
      if (!mappedCompId && user.companyCode) {
        const found = companiesList.find(c => c.code.trim().toUpperCase() === user.companyCode?.trim().toUpperCase());
        if (found) {
          mappedCompId = found.id;
        }
      }
      setUserFormCompanyId(mappedCompId);
    } else {
      setEditingUser(null);
      setUserFormEmail('');
      setUserFormUid('');
      setUserFormDisplayName('');
      setUserFormPhone('');
      setUserFormPassword('');
      setUserFormRole('user');
      setUserFormStatus('active');
      setUserFormCompanyId('');
    }
    setShowUserForm(true);
  };

  // Save changes to User database doc
  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const emailLower = userFormEmail.trim().toLowerCase();
    const displayNameTrim = userFormDisplayName.trim();
    const roleVal = userFormRole;
    
    if (!emailLower || !displayNameTrim) {
      triggerToast('Vui lòng nhập đầy đủ các trường bắt buộc (Email và Họ tên).', 'error');
      return;
    }

    if (!userFormCompanyId) {
      triggerToast('Vui lòng chọn công ty cho tài khoản nhân viên.', 'error');
      return;
    }

    const chosenCompany = companiesList.find(c => c.id === userFormCompanyId);
    if (!chosenCompany) {
      triggerToast('Đơn vị đã chọn không hợp lệ hoặc không tồn tại trong hệ thống.', 'error');
      return;
    }

    const validRoles: UserRole[] = ['admin', 'edit', 'user'];
    if (!validRoles.includes(roleVal as UserRole)) {
      triggerToast('Gán vai trò chức năng không hợp lệ.', 'error');
      return;
    }

    setIsSubmitting(true);
    try {
      if (editingUser) {
        // Edit Profile block - MUST update according to existing document ID, which is the email
        const docId = editingUser.email.trim().toLowerCase();

        // 8. Nếu đang sửa chính tài khoản admin hiện tại:
        // - Vẫn cho cập nhật displayName và phone.
        // - Không cho tự hạ role khỏi admin nếu đây là admin hiện tại.
        // - Không cho tự khóa chính mình nếu đây là admin hiện tại.
        // - Nhưng cập nhật số điện thoại phải được phép.
        if (docId === currentUserEmail.trim().toLowerCase()) {
          const isDemoting = roleVal !== 'admin';
          const isDisabling = userFormStatus !== 'active';
          if (isDemoting) {
            triggerToast('Bạn không thể tự hạ quyền Admin của chính mình.', 'error');
            setIsSubmitting(false);
            return;
          }
          if (isDisabling) {
            triggerToast('Bạn không thể tự khóa tài khoản của chính mình.', 'error');
            setIsSubmitting(false);
            return;
          }
        }

        const userRef = doc(db, 'users', docId);
        const payload = {
          displayName: displayNameTrim,
          phone: userFormPhone.trim(),
          role: roleVal,
          status: userFormStatus,
          isActive: userFormStatus === 'active',
          companyId: chosenCompany.id,
          companyCode: chosenCompany.code,
          companyName: chosenCompany.name,
          updatedAt: serverTimestamp()
        };

        console.log("SAVE USER COMPANY DEBUG", {
          userEmail: docId,
          selectedCompanyId: userFormCompanyId,
          selectedCompany: chosenCompany,
          payloadCompanyId: payload.companyId,
          payloadCompanyCode: payload.companyCode,
          payloadCompanyName: payload.companyName
        });

        try {
          await updateDoc(userRef, payload);
        } catch (updateErr: any) {
          console.error("SAVE USER COMPANY ERROR", updateErr);
          console.error("Firestore Update Error Context:", {
            currentUserEmail: currentUserEmail,
            currentUserRole: userRole,
            targetUserEmail: docId,
            targetDocumentPath: `users/${docId}`,
            errorCode: updateErr?.code || 'N/A',
            errorMessage: updateErr?.message || String(updateErr)
          });
          triggerToast('Không thể cập nhật người dùng. Vui lòng kiểm tra quyền admin hoặc Firestore Rules.', 'error');
          setIsSubmitting(false);
          return;
        }

        triggerToast('Cập nhật tài khoản người dùng thành công!', 'success');
        setShowUserForm(false);
        await loadUsersFromDb();
      } else {
        // Create - validation check for password
        if (!userFormPassword || userFormPassword.length < 6) {
          triggerToast('Mật khẩu ban đầu phải có ít nhất 6 ký tự.', 'error');
          setIsSubmitting(false);
          return;
        }

        let showDuplicateEmailWarning = false;

        // Try creating via Secondary App Auth
        try {
          const secondaryAppName = "SecondaryAuthApp-" + Date.now();
          const existing = getApps().find(app => app.name.startsWith("SecondaryAuthApp-") || app.name === "SecondaryAuthApp");
          if (existing) {
            await deleteApp(existing);
          }

          const secondaryApp = initializeApp(firebaseConfig, secondaryAppName);
          const secondaryAuth = getAuth(secondaryApp);

          await createUserWithEmailAndPassword(
            secondaryAuth,
            emailLower,
            userFormPassword
          );

          await signOut(secondaryAuth);
          await deleteApp(secondaryApp);
        } catch (authErr: any) {
          console.warn("Secondary Auth registration error or duplicate email:", authErr);
          
          const isEmailAlreadyInUse = authErr?.code === 'auth/email-already-in-use' || 
                                      authErr?.message?.includes('email-already-in-use') ||
                                      authErr?.message?.includes('already exists');
                                      
          if (isEmailAlreadyInUse) {
            showDuplicateEmailWarning = true;
          } else {
            triggerToast('Lỗi khi thiết lập tài khoản Auth: ' + (authErr?.message || String(authErr)), 'error');
            setIsSubmitting(false);
            return;
          }
        }

        // Add user profile under doc ID matching the emailLower
        const userRef = doc(db, 'users', emailLower);
        const payload = {
          email: emailLower,
          displayName: displayNameTrim,
          phone: userFormPhone.trim(),
          role: roleVal,
          isActive: userFormStatus === 'active',
          status: userFormStatus,
          companyId: chosenCompany.id,
          companyCode: chosenCompany.code,
          companyName: chosenCompany.name,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        };

        console.log("SAVE USER COMPANY DEBUG", {
          userEmail: emailLower,
          selectedCompanyId: userFormCompanyId,
          selectedCompany: chosenCompany,
          payloadCompanyId: payload.companyId,
          payloadCompanyCode: payload.companyCode,
          payloadCompanyName: payload.companyName
        });

        try {
          await setDoc(userRef, payload);
        } catch (createErr: any) {
          console.error("SAVE USER COMPANY ERROR", createErr);
          console.error("Firestore Creation Error Context:", {
            currentUserEmail: currentUserEmail,
            currentUserRole: userRole,
            targetUserEmail: emailLower,
            targetDocumentPath: `users/${emailLower}`,
            errorCode: createErr?.code || 'N/A',
            errorMessage: createErr?.message || String(createErr)
          });
          triggerToast('Không thể cập nhật người dùng. Vui lòng kiểm tra quyền admin hoặc Firestore Rules.', 'error');
          setIsSubmitting(false);
          return;
        }

        if (showDuplicateEmailWarning) {
          triggerToast('Email này đã có tài khoản đăng nhập. Hệ thống sẽ cập nhật quyền truy cập.', 'success');
        } else {
          triggerToast('Tạo tài khoản người dùng mới thành công!', 'success');
        }
        
        setShowUserForm(false);
        await loadUsersFromDb();
      }
    } catch (error: any) {
      console.error("General save user error:", error);
      triggerToast('Có lỗi xảy ra khi xử lý tài khoản.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Submit trigger to send a standard Reset Password Email via Firebase Auth
  const handleSendResetPassword = async (email: string) => {
    setIsSubmitting(true);
    try {
      await sendPasswordResetEmail(auth, email);
      triggerToast('Đã gửi liên kết và hướng dẫn đặt lại mật khẩu đến Email!');
      setShowResetPasswordConfirm(false);
      setUserToResetPassword(null);
    } catch (error: any) {
      console.error(error);
      triggerToast('Lỗi gửi email: ' + (error?.message || String(error)), 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Filter album dataset based on dropdown selects
  const filteredAlbums = useMemo(() => {
    return albums.filter(alb => {
      const matchVeh = selectedVehicleFilter === 'all' || alb.vehicleId === selectedVehicleFilter;
      const matchCat = selectedCatalogFilter === 'all' || alb.catalogType === selectedCatalogFilter;
      return matchVeh && matchCat;
    });
  }, [albums, selectedVehicleFilter, selectedCatalogFilter]);

  // Filter condition for Albums in the Images tab dropdown selection
  const imageAlbumsDropdown = useMemo(() => {
    if (imageVehicleFilter === 'all') return albums;
    return albums.filter(a => a.vehicleId === imageVehicleFilter);
  }, [albums, imageVehicleFilter]);

  // Derive tags with images count
  const tagsWithCount = useMemo(() => {
    const map: Record<string, number> = {};
    images.forEach(img => {
      if (img.tags && Array.isArray(img.tags)) {
        img.tags.forEach(rawTag => {
          const tag = rawTag.trim();
          if (tag) {
            map[tag] = (map[tag] || 0) + 1;
          }
        });
      }
    });
    return Object.entries(map)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [images]);

  // Comprehensive image datasets filtering based on multiple selections
  const filteredImages = useMemo(() => {
    let list = images || [];

    if (imageVehicleFilter !== 'all') {
      list = list.filter(img => 
        img.vehicleId === imageVehicleFilter ||
        img.applyToAllVehicles === true ||
        (img.applicableVehicleIds && img.applicableVehicleIds.includes(imageVehicleFilter))
      );
    }

    if (imageCatalogFilter !== 'all') {
      list = list.filter(img => img.catalogType === imageCatalogFilter);
    }

    if (imageAlbumFilter !== 'all') {
      list = list.filter(img => img.albumIds && img.albumIds.includes(imageAlbumFilter));
    }

    if (imageStatusFilter !== 'all') {
      list = list.filter(img => img.status === imageStatusFilter);
    }

    if (imageSearchQuery.trim() !== '') {
      const q = imageSearchQuery.toLowerCase().trim();
      list = list.filter(img => 
        (img.title && img.title.toLowerCase().includes(q)) ||
        (img.tags && img.tags.some(t => t.toLowerCase().includes(q))) ||
        (img.version && img.version.toLowerCase().includes(q)) ||
        (img.note && img.note.toLowerCase().includes(q))
      );
    }

    // Sort by newest upload first
    return [...list].sort((a, b) => {
      const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return timeB - timeA;
    });
  }, [images, imageVehicleFilter, imageCatalogFilter, imageAlbumFilter, imageStatusFilter, imageSearchQuery]);

  const normalizedDeleteConfirmText = deleteAlbumConfirmationInput.trim().toUpperCase();
  const canConfirmDeleteAlbum = normalizedDeleteConfirmText === 'XOA' || normalizedDeleteConfirmText === 'XÓA';

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-neutral-950 flex flex-col text-white transition-all duration-300 overflow-hidden font-sans">
      
      {/* Full-screen Immersive Panel */}
      <motion.div 
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 15 }}
        transition={{ duration: 0.25, ease: "easeOut" }}
        className="w-full h-full flex flex-col text-white overflow-hidden relative"
      >
        
        {/* Header section with brand accents */}
        <div className="bg-[#EB0A1E] px-4 md:px-6 py-3.5 flex items-center justify-between shadow-lg shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-black/20 rounded-lg flex items-center justify-center">
              <Layers className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-sm md:text-base font-extrabold tracking-tight">Khu vực Quản trị Hệ thống</h2>
              <p className="text-[10px] md:text-[11px] text-red-100 font-mono tracking-wide">Quản lý danh mục dòng xe, album, ảnh, người dùng và link chia sẻ.</p>
            </div>
          </div>
          <button 
            onClick={onClose} 
            className="px-3 py-1.5 md:px-4 md:py-2 bg-black/15 hover:bg-black/30 border border-white/20 hover:border-white/40 rounded-xl text-white font-extrabold text-[11px] md:text-xs flex items-center gap-1.5 transition-all cursor-pointer shadow-sm"
          >
            <X className="w-3.5 h-3.5" /> <span className="hidden sm:inline">Quay về thư viện</span><span className="inline sm:hidden">Đóng</span>
          </button>
        </div>

        {/* Outer body: Sidebar + Content panel wrapper */}
        <div className="flex-1 flex flex-col md:flex-row overflow-hidden bg-neutral-900">
          
          {/* Responsive Navigation Sidebar Panel */}
          <div className="md:w-64 bg-neutral-950 border-b md:border-b-0 md:border-r border-neutral-850 p-2 md:p-4 flex md:flex-col justify-start gap-1 shrink-0 overflow-x-auto md:overflow-x-visible md:overflow-y-auto scrollbar-none antialiased">
            <div className="hidden md:block mb-3.5 px-2.5">
              <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-widest block font-mono">DANH MỤC TIỆN ÍCH</span>
            </div>

            {/* Overview option */}
            {(userRole === 'admin' || userRole === 'edit') && (
              <button
                id="tab-admin-overview"
                onClick={() => setActiveTab('overview')}
                className={`w-auto md:w-full text-left px-3 py-2 md:py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-between whitespace-nowrap md:whitespace-normal cursor-pointer ${
                  activeTab === 'overview' 
                    ? 'bg-[#EB0A1E]/10 text-red-400 border border-[#EB0A1E]/30 font-extrabold' 
                    : 'text-neutral-400 hover:text-white hover:bg-neutral-900/50 border border-transparent'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <LayoutDashboard className="w-4 h-4 text-[#EB0A1E]" />
                  <span>Tổng quan</span>
                </div>
              </button>
            )}

            {/* Vehicles option */}
            {(userRole === 'admin' || userRole === 'edit') && (
              <button
                id="tab-admin-vehicles"
                onClick={() => setActiveTab('vehicles')}
                className={`w-auto md:w-full text-left px-3 py-2 md:py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-between whitespace-nowrap md:whitespace-normal cursor-pointer ${
                  activeTab === 'vehicles' 
                    ? 'bg-[#EB0A1E]/10 text-red-400 border border-[#EB0A1E]/30 font-extrabold' 
                    : 'text-neutral-400 hover:text-white hover:bg-neutral-900/50 border border-transparent'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Car className="w-4 h-4" />
                  <span>Dòng xe</span>
                </div>
                <span className="hidden md:inline-block text-[10px] font-mono px-1.5 py-0.5 rounded bg-neutral-900 text-neutral-500 font-bold">
                  {vehicles.length}
                </span>
              </button>
            )}

            {/* Albums option */}
            {(userRole === 'admin' || userRole === 'edit') && (
              <button
                id="tab-admin-albums"
                onClick={() => setActiveTab('albums')}
                className={`w-auto md:w-full text-left px-3 py-2 md:py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-between whitespace-nowrap md:whitespace-normal cursor-pointer ${
                  activeTab === 'albums' 
                    ? 'bg-[#EB0A1E]/10 text-red-400 border border-[#EB0A1E]/30 font-extrabold' 
                    : 'text-neutral-400 hover:text-white hover:bg-neutral-900/50 border border-transparent'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <FolderPlus className="w-4 h-4" />
                  <span>Album / Danh mục</span>
                </div>
                <span className="hidden md:inline-block text-[10px] font-mono px-1.5 py-0.5 rounded bg-neutral-900 text-neutral-500 font-bold">
                  {albums.length}
                </span>
              </button>
            )}

            {/* Images option */}
            {(userRole === 'admin' || userRole === 'edit') && (
              <button
                id="tab-admin-images"
                onClick={() => setActiveTab('images')}
                className={`w-auto md:w-full text-left px-3 py-2 md:py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-between whitespace-nowrap md:whitespace-normal cursor-pointer ${
                  activeTab === 'images' 
                    ? 'bg-[#EB0A1E]/10 text-red-400 border border-[#EB0A1E]/30 font-extrabold' 
                    : 'text-neutral-400 hover:text-white hover:bg-neutral-900/50 border border-transparent'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Layers className="w-4 h-4" />
                  <span>Ảnh</span>
                </div>
                <span className="hidden md:inline-block text-[10px] font-mono px-1.5 py-0.5 rounded bg-neutral-900 text-neutral-500 font-bold">
                  {images.length}
                </span>
              </button>
            )}

            {/* Tags option */}
            {(userRole === 'admin' || userRole === 'edit') && (
              <button
                id="tab-admin-tags"
                onClick={() => setActiveTab('tags')}
                className={`w-auto md:w-full text-left px-3 py-2 md:py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-between whitespace-nowrap md:whitespace-normal cursor-pointer ${
                  activeTab === 'tags' 
                    ? 'bg-[#EB0A1E]/10 text-red-400 border border-[#EB0A1E]/30 font-extrabold' 
                    : 'text-neutral-400 hover:text-white hover:bg-neutral-900/50 border border-transparent'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Tag className="w-4 h-4 text-amber-500" />
                  <span>Tag hệ thống</span>
                </div>
              </button>
            )}

            {/* Users option */}
            {userRole === 'admin' && (
              <button
                id="tab-admin-users"
                onClick={() => setActiveTab('users')}
                className={`w-auto md:w-full text-left px-3 py-2 md:py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-between whitespace-nowrap md:whitespace-normal cursor-pointer ${
                  activeTab === 'users' 
                    ? 'bg-[#EB0A1E]/10 text-red-400 border border-[#EB0A1E]/30 font-extrabold' 
                    : 'text-neutral-400 hover:text-white hover:bg-neutral-900/50 border border-transparent'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Users className="w-4 h-4 text-red-500" />
                  <span>Người dùng</span>
                </div>
              </button>
            )}

            {/* Companies option (Yêu cầu 2: Đơn vị tab) */}
            {userRole === 'admin' && (
              <button
                id="tab-admin-companies"
                onClick={() => setActiveTab('companies' as any)}
                className={`w-auto md:w-full text-left px-3 py-2 md:py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-between whitespace-nowrap md:whitespace-normal cursor-pointer ${
                  activeTab === ('companies' as any) 
                    ? 'bg-[#EB0A1E]/10 text-red-400 border border-[#EB0A1E]/30 font-extrabold' 
                    : 'text-neutral-400 hover:text-white hover:bg-neutral-900/50 border border-transparent'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Building2 className="w-4 h-4 text-emerald-500" />
                  <span>Đơn vị / Công ty</span>
                </div>
              </button>
            )}

            {/* Desktop-only action trigger in sidebar */}
            {onOpenUpload && userRole !== 'user' && (
              <div className="hidden md:block mt-auto pt-4 border-t border-neutral-850">
                <button
                  type="button"
                  onClick={onOpenUpload}
                  className="w-full py-2.5 border border-[#EB0A1E]/30 hover:border-[#EB0A1E]/50 bg-[#EB0A1E]/10 text-red-400 font-extrabold text-xs rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-95 animate-pulse"
                >
                  <Plus className="w-4 h-4" /> Upload ảnh mới
                </button>
              </div>
            )}
          </div>

          {/* Admin Contents area */}
          <div className="flex-1 overflow-y-auto p-4 md:p-8 space-y-6">

          {/* OVERVIEW DASHBOARD VIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-6 animate-fade-in text-neutral-200">
              {/* Header and description */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="text-base font-bold text-neutral-100 flex items-center gap-2">
                    <LayoutDashboard className="w-5 h-5 text-[#EB0A1E]" />
                    Báo cáo & Thống kê Tổng quan
                  </h3>
                  <p className="text-xs text-neutral-500">Giám sát tổng dư lượng dữ liệu danh mục catalog, trạng thái duyệt ảnh thực tế và cảnh báo lỗi nội dung.</p>
                </div>

              </div>

              {/* Statistics Cards Row */}
              <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                {/* 1. Vehicles */}
                <div className="bg-neutral-950 border border-neutral-800 p-4 rounded-xl flex flex-col justify-between space-y-2 relative overflow-hidden group">
                  <div className="absolute right-[-10px] top-[-10px] w-12 h-12 bg-emerald-500/5 rounded-full blur-xl group-hover:bg-emerald-500/10 transition-all pointer-events-none" />
                  <div className="flex items-center justify-between text-neutral-500">
                    <span className="text-[10px] font-bold uppercase tracking-wider font-mono">Dòng xe Active</span>
                    <Car className="w-4 h-4 text-emerald-400 shrink-0" />
                  </div>
                  <div>
                    <div className="text-2xl font-black text-neutral-100 font-mono">
                      {vehicles.filter(v => v.status === 'active').length}
                    </div>
                    <p className="text-[9px] text-neutral-500">/ {vehicles.length} tổng số xe</p>
                  </div>
                </div>

                {/* 2. Albums */}
                <div className="bg-neutral-950 border border-neutral-800 p-4 rounded-xl flex flex-col justify-between space-y-2 relative overflow-hidden group">
                  <div className="absolute right-[-10px] top-[-10px] w-12 h-12 bg-blue-500/5 rounded-full blur-xl group-hover:bg-blue-500/10 transition-all pointer-events-none" />
                  <div className="flex items-center justify-between text-neutral-500">
                    <span className="text-[10px] font-bold uppercase tracking-wider font-mono">Album Active</span>
                    <FolderPlus className="w-4 h-4 text-blue-400 shrink-0" />
                  </div>
                  <div>
                    <div className="text-2xl font-black text-neutral-100 font-mono">
                      {albums.filter(a => a.status === 'active').length}
                    </div>
                    <p className="text-[9px] text-neutral-500">/ {albums.length} tổng số album</p>
                  </div>
                </div>

                {/* 3. Approved Images */}
                <div className="bg-neutral-950 border border-neutral-800 p-4 rounded-xl flex flex-col justify-between space-y-2 relative overflow-hidden group">
                  <div className="absolute right-[-10px] top-[-10px] w-12 h-12 bg-red-500/5 rounded-full blur-xl group-hover:bg-[#EB0A1E]/10 transition-all pointer-events-none" />
                  <div className="flex items-center justify-between text-neutral-500">
                    <span className="text-[10px] font-bold uppercase tracking-wider font-mono">Ảnh Approved</span>
                    <Layers className="w-4 h-4 text-[#EB0A1E] shrink-0" />
                  </div>
                  <div>
                    <div className="text-2xl font-black text-[#EB0A1E] font-mono">
                      {images.filter(img => img.status === 'approved').length}
                    </div>
                    <p className="text-[9px] text-neutral-500">/ {images.length} tổng số ảnh</p>
                  </div>
                </div>

                {/* 4. Car Images */}
                <div className="bg-neutral-950 border border-neutral-800 p-4 rounded-xl flex flex-col justify-between space-y-2 relative overflow-hidden group">
                  <div className="absolute right-[-10px] top-[-10px] w-12 h-12 bg-amber-500/5 rounded-full blur-xl group-hover:bg-amber-500/10 transition-all pointer-events-none" />
                  <div className="flex items-center justify-between text-neutral-500">
                    <span className="text-[10px] font-bold uppercase tracking-wider font-mono">Ảnh Xe Mới</span>
                    <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
                  </div>
                  <div>
                    <div className="text-2xl font-black text-neutral-100 font-mono">
                      {images.filter(img => img.status === 'approved' && img.catalogType === 'car_images').length}
                    </div>
                    <p className="text-[9px] text-neutral-500">Đã phê duyệt</p>
                  </div>
                </div>

                {/* 5. Accessory Images */}
                <div className="bg-neutral-950 border border-neutral-800 p-4 rounded-xl flex flex-col justify-between space-y-2 relative overflow-hidden group">
                  <div className="absolute right-[-10px] top-[-10px] w-12 h-12 bg-indigo-500/5 rounded-full blur-xl group-hover:bg-indigo-500/10 transition-all pointer-events-none" />
                  <div className="flex items-center justify-between text-neutral-500">
                    <span className="text-[10px] font-bold uppercase tracking-wider font-mono">Ảnh Phụ Kiện</span>
                    <ListFilter className="w-4 h-4 text-indigo-400 shrink-0" />
                  </div>
                  <div>
                    <div className="text-2xl font-black text-neutral-100 font-mono">
                      {images.filter(img => img.status === 'approved' && img.catalogType === 'accessory_images').length}
                    </div>
                    <p className="text-[9px] text-neutral-500">Đã phê duyệt</p>
                  </div>
                </div>
              </div>

              {/* Warning Area Container (Vehicles missing images, Albums missing images) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                
                {/* 1. Vehicles with No Images Warning */}
                <div className="bg-neutral-950 border border-neutral-800 p-4 rounded-xl space-y-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-amber-500 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                    Cảnh báo dòng xe chưa có ảnh ({vehicles.filter(v => v.status === 'active' && !images.some(img => img.vehicleId === v.id && img.status === 'approved')).length})
                  </h4>
                  {vehicles.filter(v => v.status === 'active' && !images.some(img => img.vehicleId === v.id && img.status === 'approved')).length > 0 ? (
                    <div className="max-h-[140px] overflow-y-auto space-y-1.5 pr-2">
                      {vehicles.filter(v => v.status === 'active' && !images.some(img => img.vehicleId === v.id && img.status === 'approved')).map(v => (
                        <div key={v.id} className="flex items-center justify-between text-xs bg-neutral-900 px-3 py-1.5 rounded-lg border border-neutral-850">
                          <span className="font-semibold text-neutral-300">{v.name}</span>
                          <span className="text-[10px] text-neutral-500 font-mono italic">{v.category}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-xs text-neutral-500 italic bg-neutral-900 border border-neutral-850 p-3 rounded-lg flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      Tất cả dòng xe hoạt động đều đang có hình ảnh mẫu được duyệt.
                    </div>
                  )}
                </div>

                {/* 2. Albums with No Images Warning */}
                <div className="bg-neutral-950 border border-neutral-800 p-4 rounded-xl space-y-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-rose-500 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
                    Cảnh báo album chưa có ảnh ({albums.filter(a => a.status === 'active' && !images.some(img => img.albumIds && img.albumIds.includes(a.id) && img.status === 'approved')).length})
                  </h4>
                  {albums.filter(a => a.status === 'active' && !images.some(img => img.albumIds && img.albumIds.includes(a.id) && img.status === 'approved')).length > 0 ? (
                    <div className="max-h-[140px] overflow-y-auto space-y-1.5 pr-2">
                      {albums.filter(a => a.status === 'active' && !images.some(img => img.albumIds && img.albumIds.includes(a.id) && img.status === 'approved')).map(a => {
                        const targetCar = vehicles.find(v => v.id === a.vehicleId);
                        return (
                          <div key={a.id} className="flex flex-col text-xs bg-neutral-900 p-2 rounded-lg border border-neutral-850">
                            <div className="font-semibold text-neutral-300 truncate">{a.name}</div>
                            <div className="text-[10px] text-neutral-500 font-mono mt-0.5 flex justify-between">
                              <span>Dòng xe: {targetCar ? targetCar.name : a.vehicleId}</span>
                              <span className="text-[#EB0A1E]/80 font-bold tracking-wider">{a.catalogType === 'car_images' ? 'ẢNH XE' : 'PHỤ KIỆN'}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="text-xs text-neutral-500 italic bg-neutral-900 border border-neutral-850 p-3 rounded-lg flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      Tất cả album hoạt động đều đang có hình ảnh.
                    </div>
                  )}
                </div>
              </div>

              {/* BÁO CÁO LINK CHIA SẺ ẢNH */}
              {userRole === 'admin' && (
                <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-5 space-y-4 shadow-xl">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-neutral-850 pb-3">
                    <div className="flex items-center gap-2.5">
                      <Copy className="w-5 h-5 text-[#EB0A1E]" />
                      <div>
                        <h4 className="text-xs font-bold text-neutral-100 uppercase tracking-wider font-sans">Báo cáo Link Chia Sẻ Ảnh</h4>
                        <p className="text-[11px] text-neutral-400 font-sans">Quản lý và dọn dẹp các liên kết chia sẻ ảnh được thiết lập cho khách hàng.</p>
                      </div>
                    </div>
                    {userRole === 'admin' && (
                      <button
                        type="button"
                        onClick={() => {
                          setCleanOption('deactivate');
                          setShowCleanupModal(true);
                        }}
                        className="text-[11px] bg-[#EB0A1E]/10 hover:bg-[#EB0A1E]/20 text-[#EB0A1E] border border-[#EB0A1E]/30 font-bold px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all cursor-pointer uppercase tracking-wider active:scale-95 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Dọn dẹp link hết hạn
                      </button>
                    )}
                  </div>

                  {sharesLoading ? (
                    <div className="flex items-center justify-center p-8 text-xs text-neutral-400 font-mono gap-2">
                      <Loader2 className="w-4 h-4 animate-spin text-[#EB0A1E]" />
                      Đang tải dữ liệu liên kết...
                    </div>
                  ) : sharesList.length === 0 ? (
                    <div className="text-xs text-neutral-505 italic bg-neutral-900 border border-neutral-850 p-4 rounded-lg flex items-center gap-1.5 font-sans">
                      <AlertCircle className="w-4 h-4 text-neutral-400 shrink-0" />
                      Chưa có link chia sẻ nào được tạo.
                    </div>
                  ) : (
                    <>
                      {/* 4-Column Micro Grid */}
                      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 font-sans">
                        {/* 1. Total Links */}
                        <div className="bg-neutral-900/40 border border-neutral-850 p-3.5 rounded-xl space-y-1.5">
                          <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider font-mono">Tổng link đã tạo</span>
                          <div className="flex items-baseline gap-1.5">
                            <span className="text-xl font-black text-neutral-100 font-mono">{shareStats.totalLinks}</span>
                            <span className="text-[10px] text-neutral-400 font-sans">liên kết</span>
                          </div>
                          <div className="text-[10px] text-neutral-500">
                            Tổng ảnh chia sẻ: <span className="font-bold text-neutral-300 font-mono">{shareStats.totalSharedImages}</span> ảnh
                          </div>
                        </div>

                        {/* 2. Trạng thái hiệu lực */}
                        <div className="bg-neutral-900/40 border border-neutral-850 p-3.5 rounded-xl space-y-1.5">
                          <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider font-mono">Hiệu lực hiện tại</span>
                          <div className="flex items-center justify-between">
                            <div className="space-y-0.5">
                              <span className="text-sm font-bold text-emerald-400 font-mono flex items-center gap-1">
                                ● <span className="text-base text-neutral-100 font-black">{shareStats.activeLinks}</span>
                              </span>
                              <p className="text-[9px] text-neutral-500">Hoạt động</p>
                            </div>
                            <div className="space-y-0.5 text-right">
                              <span className="text-sm font-bold text-neutral-500 font-mono flex items-center gap-1 justify-end">
                                ● <span className="text-base text-neutral-100 font-black">{shareStats.disabledLinks}</span>
                              </span>
                              <p className="text-[9px] text-neutral-500">Đã tắt</p>
                            </div>
                          </div>
                        </div>

                        {/* 3. Thời hạn link */}
                        <div className="bg-neutral-900/40 border border-neutral-850 p-3.5 rounded-xl space-y-1.5">
                          <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider font-mono">Liên kết hết hạn</span>
                          <div className="flex items-baseline gap-1.5">
                            <span className="text-xl font-black text-red-500 font-mono">{shareStats.expiredLinks}</span>
                            <span className="text-[10px] text-neutral-400 font-sans">link hết hạn</span>
                          </div>
                          <div className="text-[10px] text-neutral-500 font-sans">
                            Cần vô hiệu hóa thủ công
                          </div>
                        </div>

                        {/* 4. Thời gian khởi tạo */}
                        <div className="bg-neutral-900/40 border border-neutral-850 p-3.5 rounded-xl space-y-1.5">
                          <span className="text-[10px] font-bold text-neutral-550 uppercase tracking-wider font-mono">Khởi tạo mới</span>
                          <div className="flex justify-between items-center pt-0.5">
                            <div>
                              <span className="text-base font-black text-neutral-100 font-mono">{shareStats.last7DaysLinks}</span>
                              <p className="text-[9px] text-neutral-400">7 ngày qua</p>
                            </div>
                            <div className="text-right">
                              <span className="text-base font-black text-neutral-100 font-mono">{shareStats.last30DaysLinks}</span>
                              <p className="text-[9px] text-neutral-400">30 ngày qua</p>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Recent Share List */}
                      <div className="border border-neutral-850 rounded-xl overflow-hidden bg-neutral-950/40">
                        <div className="bg-neutral-900/50 px-4 py-2.5 border-b border-neutral-850 flex items-center justify-between">
                          <span className="text-[10px] font-bold text-neutral-400 font-mono uppercase tracking-wider font-sans">Top 10 liên kết chia sẻ gần nhất</span>
                          <span className="text-[9px] text-neutral-500 font-mono font-medium">Bảo mật đa tầng &bull; Quản trị viên</span>
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-[#181818] border-b border-neutral-850 text-neutral-400 font-mono text-[9px] uppercase">
                              <tr>
                                <th className="px-4 py-2.5">Tiêu đề / Bộ sưu tập</th>
                                <th className="px-4 py-2.5">Người tạo</th>
                                <th className="px-4 py-2.5 text-center">Số ảnh</th>
                                <th className="px-4 py-2.5">Ngày tạo</th>
                                <th className="px-4 py-2.5 font-mono">Trạng thái</th>
                                <th className="px-4 py-2.5 text-right font-mono">Hành động</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-neutral-850 text-neutral-300 font-sans">
                              {sharesList.slice(0, 10).map((share) => {
                                const createdAtDate = getDateFromField(share.createdAt);
                                const expiresAtDate = getDateFromField(share.expiresAt);
                                const isCurrentlyActive = share.isActive === true;
                                const isExpired = expiresAtDate ? expiresAtDate.getTime() <= Date.now() : false;
                                
                                // Get image count safely (images list or imageIds, default to 0)
                                let numImgs = 0;
                                if (Array.isArray(share.images)) {
                                  numImgs = share.images.length;
                                } else if (Array.isArray(share.imageIds)) {
                                  numImgs = share.imageIds.length;
                                }

                                // Format dates elegantly
                                const createdStr = createdAtDate ? createdAtDate.toLocaleDateString('vi-VN', {day: '2-digit', month: '2-digit', year: 'numeric'}) : 'N/A';
                                const expiresStr = expiresAtDate ? expiresAtDate.toLocaleDateString('vi-VN', {day: '2-digit', month: '2-digit', year: 'numeric'}) : 'N/A';

                                let statusBadge = (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-950 text-emerald-400 border border-emerald-500/20">
                                    Mở
                                  </span>
                                );
                                if (!isCurrentlyActive) {
                                  statusBadge = (
                                    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-neutral-900 text-neutral-500 border border-neutral-800">
                                      Tắt
                                    </span>
                                  );
                                } else if (isExpired) {
                                  statusBadge = (
                                    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-950 text-amber-500 border border-amber-500/20">
                                      Hết hạn
                                    </span>
                                  );
                                }

                                const sUrl = `${window.location.protocol}//${window.location.host}/share.html?id=${share.shareId}`;

                                return (
                                  <tr key={share.id || share.shareId} className="hover:bg-neutral-900/30 transition-all font-sans text-xs">
                                    <td className="px-4 py-2.5">
                                      <div className="font-bold text-neutral-200 truncate max-w-[180px] md:max-w-[240px]" title={share.title}>
                                        {share.title || 'Bộ ảnh Toyota'}
                                      </div>
                                      <div className="text-[9px] text-neutral-500 font-mono truncate" title={share.shareId}>
                                        ID: {share.shareId}
                                      </div>
                                    </td>
                                    <td className="px-4 py-2.5 font-sans">
                                      <div className="text-[10px] font-mono select-all truncate max-w-[120px]" title={share.createdByEmail || share.createdBy}>
                                        {share.createdByEmail || share.createdBy || 'Ẩn danh'}
                                      </div>
                                    </td>
                                    <td className="px-4 py-2.5 text-center font-mono font-bold text-neutral-300">
                                      {numImgs}
                                    </td>
                                    <td className="px-4 py-2.5 font-mono text-[10px] leading-relaxed font-sans">
                                      <div>{createdStr}</div>
                                      <div className="text-[9px] text-neutral-500 font-normal font-sans">Hạn: {expiresStr}</div>
                                    </td>
                                    <td className="px-4 py-2.5">
                                      {statusBadge}
                                    </td>
                                    <td className="px-4 py-2.5 text-right font-sans">
                                      <div className="inline-flex items-center gap-1.5">
                                        <a
                                          href={sUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="p-1 text-neutral-400 hover:text-white bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 rounded transition-colors inline-block"
                                          title="Xem liên kết public"
                                        >
                                          <Eye className="w-3.5 h-3.5" />
                                        </a>
                                        <button
                                          type="button"
                                          onClick={() => handleCopyLink(share.shareId)}
                                          className="p-1 text-neutral-400 hover:text-white bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 rounded transition-colors"
                                          title="Sao chép link"
                                        >
                                          <Copy className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleToggleShareActive(share.shareId, isCurrentlyActive)}
                                          className={`p-1 rounded border transition-colors ${
                                            isCurrentlyActive 
                                              ? 'text-[#EB0A1E]/80 hover:text-[#EB0A1E] bg-[#EB0A1E]/10 border-[#EB0A1E]/20 hover:bg-[#EB0A1E]/20' 
                                              : 'text-emerald-400 hover:text-emerald-300 bg-emerald-950/40 border-emerald-500/20 hover:bg-emerald-950/60'
                                          }`}
                                          title={isCurrentlyActive ? "Tắt hoạt động" : "Mở hoạt động"}
                                        >
                                          {isCurrentlyActive ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                        </button>
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* Detail Statistics Table according to Vehicles */}
              <div className="bg-neutral-950 border border-neutral-800 rounded-xl overflow-hidden shadow-xl">
                <div className="bg-neutral-900 border-b border-neutral-800 px-4 py-3 flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-bold text-neutral-200 font-mono uppercase tracking-wider">Bảng thống kê số hiệu theo dòng xe</h3>
                    <p className="text-[10px] text-neutral-500">Thống kê số lượng album active và hình ảnh approved thực tế cho từng model.</p>
                  </div>
                  <div className="text-[10px] bg-neutral-950 px-2.5 py-1 text-neutral-400 border border-neutral-800 font-mono rounded">
                    Tổng cộng: {vehicles.length} Models
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#181818] border-b border-neutral-850 text-neutral-400 font-mono text-[9px] uppercase">
                      <tr>
                        <th className="px-4 py-2.5">Tên dòng xe</th>
                        <th className="px-4 py-2.5 text-center">Album ảnh xe</th>
                        <th className="px-4 py-2.5 text-center">Album phụ kiện</th>
                        <th className="px-4 py-2.5 text-center">Số ảnh xe</th>
                        <th className="px-4 py-2.5 text-center">Số ảnh phụ kiện</th>
                        <th className="px-4 py-2.5 text-center">Tổng ảnh approved</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-850">
                      {vehicles.map((veh) => {
                        const carAlbs = albums.filter(a => a.vehicleId === veh.id && a.catalogType === 'car_images' && a.status === 'active').length;
                        const accAlbs = albums.filter(a => a.vehicleId === veh.id && a.catalogType === 'accessory_images' && a.status === 'active').length;
                        const carImgs = images.filter(i => i.vehicleId === veh.id && i.catalogType === 'car_images' && i.status === 'approved').length;
                        const accImgs = images.filter(i => i.vehicleId === veh.id && i.catalogType === 'accessory_images' && i.status === 'approved').length;
                        const totalDuocDuyet = carImgs + accImgs;

                        return (
                          <tr key={veh.id} className="hover:bg-neutral-900/40 transition-all font-sans">
                            <td className="px-4 py-2.5">
                              <div className="flex items-center gap-3">
                                <img
                                  src={veh.coverImageUrl || 'https://images.unsplash.com/photo-1549399542-7e3f8b79c341?q=80&w=120'}
                                  alt={veh.name}
                                  className="w-10 h-7 object-cover rounded border border-neutral-800 bg-neutral-900 shrink-0"
                                  referrerPolicy="no-referrer"
                                />
                                <div>
                                  <div className="font-bold text-neutral-200">{veh.name}</div>
                                  <div className="text-[10px] text-neutral-500 font-mono">
                                    {veh.category} &bull; <span className={veh.status === 'active' ? 'text-emerald-500' : 'text-neutral-500'}>{veh.status === 'active' ? 'Active' : 'Inactive'}</span>
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-2.5 text-center font-mono font-medium text-neutral-300">
                              {carAlbs}
                            </td>
                            <td className="px-4 py-2.5 text-center font-mono font-medium text-amber-500/80">
                              {accAlbs}
                            </td>
                            <td className="px-4 py-2.5 text-center font-mono font-medium text-neutral-300">
                              {carImgs} <span className="text-[10px] text-neutral-500">ảnh</span>
                            </td>
                            <td className="px-4 py-2.5 text-center font-mono font-medium text-indigo-400">
                              {accImgs} <span className="text-[10px] text-neutral-500">ảnh</span>
                            </td>
                            <td className="px-4 py-2.5 text-center">
                              <span className={`inline-block px-2 py-0.5 font-mono font-bold text-[11px] rounded ${
                                totalDuocDuyet > 0
                                  ? 'bg-[#EB0A1E]/10 text-[#EB0A1E] border border-[#EB0A1E]/20'
                                  : 'bg-neutral-900 text-neutral-500 border border-neutral-800'
                              }`}>
                                {totalDuocDuyet}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>


            </div>
          )}

          {/* VEHICLES MANAGEMENT VIEW */}
          {activeTab === 'vehicles' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-neutral-200">Danh mục Dòng xe tiêu chuẩn</h3>
                  <p className="text-[11px] text-neutral-500">Thêm, sửa đổi hoặc Thay đổi trạng thái ẩn hiển thị ngoài Storefront.</p>
                </div>
                <button
                  id="btn-add-vehicle"
                  onClick={() => openVehicleForm(null)}
                  className="bg-[#EB0A1E] hover:bg-[#ff1e32] text-white text-xs font-bold px-3 py-2 rounded-lg transition-all flex items-center gap-1.5 shadow-md shadow-red-500/10 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Thêm dòng xe
                </button>
              </div>

              {/* Vehicle Form Modal / Sliding form card inside container */}
              <AnimatePresence>
                {showVehicleForm && (
                  <motion.div 
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="p-5 bg-neutral-950 border border-neutral-800 rounded-xl space-y-4"
                  >
                    <div className="flex items-center justify-between border-b border-neutral-850 pb-2.5">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-red-500 font-mono">
                        {editingVehicle ? '🛠️ Hiệu chỉnh Dòng xe' : '✨ Khởi tạo Dòng xe mới'}
                      </h4>
                      <button 
                        onClick={() => setShowVehicleForm(false)}
                        className="text-neutral-500 hover:text-white text-xs cursor-pointer"
                      >
                        Hủy bỏ
                      </button>
                    </div>

                    <form onSubmit={handleSaveVehicle} className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-neutral-400 uppercase font-mono block">Tên dòng xe *</label>
                        <input
                          type="text"
                          required
                          value={vehicleName}
                          onChange={(e) => setVehicleName(e.target.value)}
                          placeholder="ví dụ: Toyota Hilux, Toyota Camry"
                          className="w-full bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-2 text-xs focus:border-red-500 focus:outline-none"
                        />
                        <p className="text-[9px] text-neutral-500">ID tự động slug dạng: {toVietnameseSlug(vehicleName) || 'chưa tạo'}</p>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-neutral-400 uppercase font-mono block">Nhóm xe phân khúc *</label>
                        <select
                          value={vehicleCategory}
                          onChange={(e) => setVehicleCategory(e.target.value as VehicleCategory)}
                          className="w-full bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-2 text-xs focus:border-red-500 focus:outline-none"
                        >
                          <option value="Sedan">Sedan</option>
                          <option value="SUV">SUV</option>
                          <option value="MPV">MPV</option>
                          <option value="Bán tải">Bán tải</option>
                        </select>
                      </div>

                      <div className="space-y-2 col-span-1 md:col-span-2 bg-neutral-905 p-4 rounded-xl border border-neutral-850">
                        <div className="flex items-center justify-between">
                          <label className="text-[11px] font-bold text-[#EB0A1E] uppercase font-mono block tracking-wider">
                            Ảnh đại diện Dòng xe (Cover Image)
                          </label>
                          {vehicleCoverUrl && (
                            <button
                              type="button"
                              onClick={handleDeleteVehicleCover}
                              className="text-[10px] font-sans font-bold text-red-500 hover:text-red-400 transition-all cursor-pointer flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" />
                              Gỡ ảnh hiện tại
                            </button>
                          )}
                        </div>

                        {/* Uploading / Preview / Dropzone Box */}
                        <div className="relative border-2 border-dashed border-neutral-800 hover:border-neutral-750 bg-neutral-900/30 rounded-xl p-4 flex flex-col items-center justify-center text-center gap-3 min-h-[140px] transition-all">
                          {isUploadingCover ? (
                            <div className="flex flex-col items-center justify-center gap-2">
                              <Loader2 className="w-6 h-6 text-red-500 animate-spin" />
                              <span className="text-[11px] text-neutral-400 font-sans">Đang tải ảnh đại diện lên Storage...</span>
                            </div>
                          ) : vehicleCoverUrl ? (
                            <div className="flex flex-col sm:flex-row items-center gap-4">
                              <div className="relative w-32 h-20 rounded-lg overflow-hidden border border-neutral-800 bg-neutral-950 shadow-md">
                                <img 
                                  src={vehicleCoverUrl} 
                                  alt="Cover Preview" 
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              </div>
                              <div className="text-left space-y-1">
                                <span className="inline-block px-1.5 py-0.5 bg-green-950/40 border border-green-900/30 text-green-400 rounded text-[9px] font-mono font-bold">
                                  ✓ ĐÃ LIÊN KẾT ẢNH
                                </span>
                                <p className="text-[10px] text-neutral-500 font-mono break-all max-w-[240px] line-clamp-1">
                                  {vehicleCoverUrl}
                                </p>
                                <label 
                                  htmlFor="vehicle-cover-file-input" 
                                  className="inline-block text-[10px] font-bold text-red-400 hover:text-red-300 transition-all cursor-pointer underline hover:no-underline font-sans"
                                >
                                  Thay đổi ảnh khác
                                </label>
                              </div>
                            </div>
                          ) : (
                            <div className="flex flex-col items-center justify-center gap-1.5 p-2">
                              <div className="w-9 h-9 bg-neutral-900 border border-neutral-800 rounded-full flex items-center justify-center text-neutral-500">
                                <Upload className="w-4 h-4" />
                              </div>
                              <p className="text-[11px] text-neutral-400 font-semibold font-sans">Chưa có ảnh đại diện</p>
                              <p className="text-[10px] text-neutral-500 max-w-xs leading-normal font-sans">
                                Hãy nhập Tên dòng xe trước, sau đó bấm nút bên dưới để chọn ảnh đại diện thực tế JPG, PNG, WEBP từ thiết bị của bạn.
                              </p>
                            </div>
                          )}

                          {/* Hidden file input */}
                          <input 
                            type="file"
                            id="vehicle-cover-file-input"
                            accept="image/*"
                            disabled={isUploadingCover}
                            onChange={handleUploadVehicleCover}
                            className="hidden"
                          />

                          {(!vehicleCoverUrl && !isUploadingCover) && (
                            <label 
                              htmlFor="vehicle-cover-file-input"
                              className="px-4 py-2 bg-neutral-900 hover:bg-neutral-800 text-neutral-200 border border-neutral-800 rounded-lg text-[11px] font-bold cursor-pointer transition-all flex items-center gap-1.5"
                            >
                              <Plus className="w-3.5 h-3.5 text-red-500" />
                              Chọn ảnh từ máy tính
                            </label>
                          )}
                        </div>

                        {coverUploadError && (
                          <p className="text-[10px] text-red-400 font-mono text-center">
                            ⚠️ Error: {coverUploadError}
                          </p>
                        )}

                        {/* Collapsible Advanced Plain URL Section */}
                        <div className="pt-1 select-none">
                          <button
                            type="button"
                            onClick={() => setShowAdvancedUrl(!showAdvancedUrl)}
                            className="text-[10px] text-neutral-600 hover:text-neutral-400 font-sans transition-all cursor-pointer flex items-center gap-1 focus:outline-none"
                          >
                            <span>{showAdvancedUrl ? '▲ Ẩn cấu hình link ảnh thủ công' : '▼ Hiện cấu hình link ảnh thủ công (Nâng cao)'}</span>
                          </button>
                          
                          {showAdvancedUrl && (
                            <div className="mt-2 p-2.5 bg-neutral-950/60 rounded-lg border border-neutral-850 space-y-1 animate-fadeIn">
                              <label className="text-[9px] font-bold text-neutral-500 uppercase font-mono block">
                                Sửa Link/URL Ảnh đại diện trực tiếp (Advanced)
                              </label>
                              <input
                                type="url"
                                value={vehicleCoverUrl}
                                onChange={(e) => setVehicleCoverUrl(e.target.value)}
                                placeholder="https://images.unsplash.com/... hoặc bỏ trống"
                                className="w-full bg-neutral-900 border border-neutral-800 rounded-lg px-2.5 py-1.5 text-[10px] text-neutral-300 focus:border-red-500 focus:outline-none font-mono"
                              />
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-neutral-400 uppercase font-mono block">Khoảng giá niêm yết</label>
                        <input
                          type="text"
                          value={vehiclePrice}
                          onChange={(e) => setVehiclePrice(e.target.value)}
                          placeholder="ví dụ: 558.000.000đ - 678.000.000đ"
                          className="w-full bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-2 text-xs focus:border-red-500 focus:outline-none"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-neutral-400 uppercase font-mono block">Thứ tự hiển thị / displayOrder</label>
                        <input
                          type="number"
                          required
                          min="1"
                          value={vehicleDisplayOrder}
                          onChange={(e) => setVehicleDisplayOrder(e.target.value)}
                          className="w-full bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-2 text-xs focus:border-red-500 focus:outline-none"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-neutral-400 uppercase font-mono block">Trạng thái phát hành</label>
                        <select
                          value={vehicleStatus}
                          onChange={(e) => setVehicleStatus(e.target.value as 'active' | 'inactive')}
                          className="w-full bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-2 text-xs focus:border-red-500 focus:outline-none"
                        >
                          <option value="active">Active (Phát hành ngoài trang chủ)</option>
                          <option value="inactive">Inactive (Lưu kho - ẩn ngoài trang chủ)</option>
                        </select>
                      </div>

                      <div className="space-y-1 md:col-span-2">
                        <label className="text-[11px] font-bold text-neutral-400 uppercase font-mono block">Mô tả tóm tắt dòng xe</label>
                        <textarea
                          rows={2}
                          value={vehicleDesc}
                          onChange={(e) => setVehicleDesc(e.target.value)}
                          placeholder="Mô tả kỹ thuật nổi bật hoặc thông điệp thương hiệu..."
                          className="w-full bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-2 text-xs focus:border-red-500 focus:outline-none resize-none"
                        />
                      </div>

                      <div className="md:col-span-2 flex items-center justify-end gap-2.5 pt-2 border-t border-neutral-850">
                        <button
                          type="button"
                          onClick={() => setShowVehicleForm(false)}
                          className="px-4 py-2 border border-neutral-850 hover:bg-neutral-850 rounded-lg text-[11px] font-bold cursor-pointer"
                        >
                          Hủy bỏ
                        </button>
                        <button
                          type="submit"
                          disabled={isSubmitting}
                          className="px-4 py-2 bg-[#EB0A1E] hover:bg-[#ff1e32] text-white rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Save className="w-3.5 h-3.5" />
                          {isSubmitting ? 'Đang lưu trữ...' : 'Lưu dòng xe'}
                        </button>
                      </div>
                    </form>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Vehicles List Table View */}
              <div className="bg-neutral-950 border border-neutral-800 rounded-xl overflow-hidden scrollbar-none">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-neutral-900 border-b border-neutral-800 text-neutral-400 font-mono text-[10px] uppercase">
                      <tr>
                        <th className="px-4 py-3">Ảnh</th>
                        <th className="px-4 py-3">Tên xe / ID</th>
                        <th className="px-4 py-3">Nhóm xe</th>
                        <th className="px-4 py-3 text-center">Thứ tự</th>
                        <th className="px-4 py-3 text-center">Trạng thái</th>
                        <th className="px-4 py-3 text-center">Hành động</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-850">
                      {vehicles.map((veh) => (
                        <tr key={veh.id} className="hover:bg-neutral-900/40 transition-all">
                          <td className="px-4 py-3 select-none">
                            <img 
                              src={veh.coverImageUrl || 'https://images.unsplash.com/photo-1549399542-7e3f8b79c341?q=80&w=400&auto=format&fit=crop'} 
                              alt={veh.name} 
                              className="w-12 h-8 object-cover rounded border border-neutral-800 bg-neutral-900" 
                              referrerPolicy="no-referrer"
                            />
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-semibold text-neutral-200">{veh.name}</div>
                            <div className="text-[10px] text-neutral-500 font-mono">{veh.id}</div>
                          </td>
                          <td className="px-4 py-3">
                            <span className="px-2 py-0.5 rounded bg-neutral-900 text-neutral-300 font-mono text-[10px] inline-block">
                              {veh.category}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-center font-mono font-semibold text-neutral-400">
                            {veh.displayOrder}
                          </td>
                          <td className="px-4 py-3 text-center">
                            {veh.status === 'active' ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-emerald-400 text-[10px] uppercase bg-emerald-950/40 px-2 py-0.5 border border-emerald-900/40 rounded-full">
                                <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-pulse" /> Active
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-semibold text-neutral-500 text-[10px] uppercase bg-neutral-900 px-2 py-0.5 border border-neutral-800 rounded-full">
                                <span className="w-1.5 h-1.5 bg-neutral-500 rounded-full" /> Inactive
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-center gap-2">
                              <button
                                onClick={() => openVehicleForm(veh)}
                                className="p-1.5 bg-neutral-900 hover:bg-neutral-850 rounded hover:text-red-400 transition-all cursor-pointer"
                                title="Chỉnh sửa chi tiết"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => handleToggleVehicle(veh)}
                                className={`p-1.5 rounded transition-all cursor-pointer ${
                                  veh.status === 'active' 
                                    ? 'bg-neutral-900 hover:bg-rose-950/40 text-neutral-400 hover:text-rose-400' 
                                    : 'bg-neutral-900 hover:bg-emerald-950/40 text-neutral-400 hover:text-emerald-400'
                                }`}
                                title={veh.status === 'active' ? 'Ẩn dòng xe này' : 'Hiển thị dòng xe này'}
                              >
                                {veh.status === 'active' ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                              </button>
                              {userRole === 'admin' && (
                                <button
                                  onClick={() => handleInitiateDeleteVehicle(veh)}
                                  className="p-1.5 bg-neutral-900 hover:bg-red-950/40 text-neutral-400 hover:text-red-500 rounded transition-all cursor-pointer"
                                  title="Xóa dòng xe"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {vehicles.length === 0 && (
                  <div className="p-8 text-center text-neutral-500 text-xs">
                    Chưa có dòng xe nào trong hệ thống. Hãy khởi tạo dữ liệu mẫu hoặc bấm nút thêm mới dòng xe!
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ALBUMS / CATEGORIES MANAGEMENT VIEW */}
          {activeTab === 'albums' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-neutral-200">Quản lý cấu trúc Album / Thư viện</h3>
                  <p className="text-[11px] text-neutral-500">Đặt album định vị cho các tab Ảnh xe (car_images) hoặc Phụ kiện (accessory_images).</p>
                </div>
                <div className="flex items-center gap-2">
                  {userRole === 'admin' && (
                    <button
                      onClick={handleRepairAlbumsData}
                      className="border border-neutral-800 hover:border-amber-500/50 bg-neutral-900 text-neutral-300 hover:text-amber-400 text-xs font-bold px-3 py-2 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer"
                      title="Sửa lỗi lệch liên kết"
                    >
                      <Database className="w-3.5 h-3.5" /> Sửa dữ liệu lệch
                    </button>
                  )}
                  <button
                    id="btn-add-album"
                    onClick={() => openAlbumForm(null)}
                    className="bg-[#EB0A1E] hover:bg-[#ff1e32] text-white text-xs font-bold px-3 py-2 rounded-lg transition-all flex items-center gap-1.5 shadow-md shadow-red-500/10 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Thêm album mới
                  </button>
                </div>
              </div>

              {/* Filters Block */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-neutral-950 p-4 border border-neutral-850 rounded-xl">
                <div className="space-y-1 text-left">
                  <label className="text-[10px] text-neutral-400 uppercase font-mono tracking-tight block">Dòng xe liên kết</label>
                  <select
                    value={selectedVehicleFilter}
                    onChange={(e) => setSelectedVehicleFilter(e.target.value)}
                    className="w-full bg-neutral-900 border border-neutral-800 text-neutral-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-red-500"
                  >
                    <option value="all">-- Tất cả dòng xe --</option>
                    {vehicles.map(v => (
                      <option key={v.id} value={v.id}>{v.name}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1 text-left">
                  <label className="text-[10px] text-neutral-400 uppercase font-mono tracking-tight block font-semibold">Phân loại Catalog</label>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setSelectedCatalogFilter('all')}
                      className={`flex-1 py-1 px-3 text-[10px] font-bold rounded-lg transition-all ${
                        selectedCatalogFilter === 'all' 
                          ? 'bg-[#EB0A1E] text-white' 
                          : 'bg-neutral-900 text-neutral-400 hover:text-white border border-neutral-800'
                      }`}
                    >
                      Tất cả
                    </button>
                    <button
                      onClick={() => setSelectedCatalogFilter('car_images')}
                      className={`flex-1 py-1 px-3 text-[10px] font-bold rounded-lg transition-all ${
                        selectedCatalogFilter === 'car_images' 
                          ? 'bg-[#EB0A1E] text-white' 
                          : 'bg-neutral-900 text-neutral-400 hover:text-white border border-neutral-800'
                      }`}
                    >
                      Ảnh xe
                    </button>
                    <button
                      onClick={() => setSelectedCatalogFilter('accessory_images')}
                      className={`flex-1 py-1 px-3 text-[10px] font-bold rounded-lg transition-all ${
                        selectedCatalogFilter === 'accessory_images' 
                          ? 'bg-[#EB0A1E] text-white' 
                          : 'bg-neutral-900 text-neutral-400 hover:text-white border border-neutral-800'
                      }`}
                    >
                      Phụ kiện
                    </button>
                  </div>
                </div>
              </div>

              {/* Album Form Sliding card */}
              <AnimatePresence>
                {showAlbumForm && (
                  <motion.div 
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="p-5 bg-neutral-950 border border-neutral-800 rounded-xl space-y-4"
                  >
                    <div className="flex items-center justify-between border-b border-neutral-850 pb-2.5">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-red-500 font-mono">
                        {editingAlbum ? '🛠️ Cập nhật thông tin Album' : '✨ Khởi tạo Album mới'}
                      </h4>
                      <button 
                        onClick={() => setShowAlbumForm(false)}
                        className="text-neutral-500 hover:text-white text-xs cursor-pointer"
                      >
                        Hủy bỏ
                      </button>
                    </div>

                    {editingAlbum && (
                      <div className="p-3 bg-neutral-900 border border-neutral-800 rounded-lg text-[11px] space-y-1 font-sans text-neutral-400">
                        <p><span className="font-semibold text-neutral-350">ID / Slug Album:</span> <code className="text-amber-400 font-mono bg-neutral-950 px-1.5 py-0.5 rounded text-[10px]">{editingAlbum.id}</code></p>
                        <p><span className="font-semibold text-neutral-350">Tên hiện tại:</span> <span className="text-white font-medium">"{editingAlbum.name}"</span></p>
                        <p>
                          <span className="font-semibold text-neutral-350">Phạm vi hiển thị:</span>{' '}
                          <span className="text-cyan-400 font-medium">
                            {editingAlbum.scope === 'global' || editingAlbum.isGlobal === true || editingAlbum.vehicleId === 'global'
                              ? 'Hiển thị ở tất cả dòng xe (Global)'
                              : editingAlbum.scope === 'selected_vehicles'
                                ? `Hiển thị ở dòng xe đặc thù: ${editingAlbum.vehicleNames?.join(', ') || editingAlbum.vehicleId}`
                                : `Theo dòng xe: ${editingAlbum.vehicleName || editingAlbum.vehicleId}`}
                          </span>
                        </p>
                        <p>
                          <span className="font-semibold text-neutral-350">Phân loại:</span>{' '}
                          <span className="text-neutral-300">
                            {editingAlbum.catalogType === 'car_images' ? '🚗 Ảnh xe tiêu chuẩn' : '🔌 Phụ kiện công nghệ'}
                          </span>
                        </p>
                      </div>
                    )}

                    <form onSubmit={handleSaveAlbum} className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Phân loại album */}
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-neutral-400 uppercase font-mono block">Phân loại album *</label>
                        <select
                          value={albumCatalogType}
                          onChange={(e) => {
                            const val = e.target.value as 'car_images' | 'accessory_images';
                            setAlbumCatalogType(val);
                            if (val === 'car_images') {
                              setAlbumScope('vehicle');
                            }
                          }}
                          className="w-full bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-2 text-xs focus:border-red-500 focus:outline-none"
                        >
                          <option value="car_images">Ảnh xe tiêu chuẩn (car_images)</option>
                          <option value="accessory_images">Phụ kiện công nghệ (accessory_images)</option>
                        </select>
                      </div>

                      {/* Phạm vi Album */}
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-neutral-400 uppercase font-mono block">Phạm vi Album *</label>
                        {albumCatalogType === 'car_images' ? (
                          <div className="w-full bg-neutral-900 border border-neutral-850 text-neutral-450 rounded-lg px-3 py-2.5 text-xs flex items-center h-[34px] font-medium font-sans">
                            📁 Bắt buộc theo dòng xe (Ảnh xe)
                          </div>
                        ) : (
                          <select
                            value={albumScope}
                            onChange={(e) => {
                              const scope = e.target.value as 'global' | 'selected_vehicles';
                              setAlbumScope(scope);
                              if (scope === 'global') {
                                setAlbumVehicleId('');
                                setAlbumVehicleIds([]);
                              } else {
                                if (albumVehicleIds.length === 0 && vehicles.length > 0) {
                                  setAlbumVehicleIds([vehicles[0].id]);
                                }
                              }
                            }}
                            className="w-full bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-2 text-xs focus:border-red-500 focus:outline-none text-white"
                          >
                            <option value="global">🌍 Hiển thị ở tất cả dòng xe</option>
                            <option value="selected_vehicles">🚗 Chọn dòng xe hiển thị</option>
                          </select>
                        )}
                      </div>

                      {/* Dòng xe liên kết */}
                      <div className="space-y-1 md:col-span-2">
                        {albumCatalogType === 'car_images' ? (
                          <div className="space-y-1">
                            <label className="text-[11px] font-bold text-neutral-400 uppercase font-mono block">Dòng xe liên kết *</label>
                            <select
                              required
                              value={albumVehicleId}
                              onChange={(e) => setAlbumVehicleId(e.target.value)}
                              className="w-full bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-2 text-xs focus:border-red-500 focus:outline-none text-white"
                            >
                              <option value="">-- Chọn một mẫu xe --</option>
                              {vehicles.map(v => (
                                <option key={v.id} value={v.id}>{v.name} ({v.id})</option>
                              ))}
                            </select>
                          </div>
                        ) : albumScope === 'global' ? (
                          <div className="space-y-1">
                            <label className="text-[11px] font-bold text-neutral-400 uppercase font-mono block">Dòng xe liên kết</label>
                            <div className="w-full bg-neutral-900 border border-neutral-850 text-neutral-450 rounded-lg px-3 py-2 text-xs flex items-center h-[34px] font-sans">
                              🌍 Album dùng chung hiển thị trên toàn bộ dòng xe.
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-2 bg-neutral-900/40 p-3 rounded-lg border border-neutral-850">
                            <div className="flex items-center justify-between">
                              <label className="text-[11px] font-bold text-neutral-400 uppercase font-mono">Dòng xe áp dụng *</label>
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  onClick={() => setAlbumVehicleIds(vehicles.map(v => v.id))}
                                  className="text-[10px] text-red-450 hover:underline cursor-pointer font-semibold"
                                >
                                  Chọn tất cả
                                </button>
                                <span className="text-neutral-700 text-[10px]">|</span>
                                <button
                                  type="button"
                                  onClick={() => setAlbumVehicleIds([])}
                                  className="text-[10px] text-neutral-400 hover:underline cursor-pointer"
                                >
                                  Bỏ chọn tất cả
                                </button>
                              </div>
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-40 overflow-y-auto pr-1">
                              {vehicles.map(v => {
                                const isChecked = albumVehicleIds.includes(v.id);
                                return (
                                  <button
                                    key={v.id}
                                    type="button"
                                    onClick={() => {
                                      if (isChecked) {
                                        setAlbumVehicleIds(albumVehicleIds.filter(id => id !== v.id));
                                      } else {
                                        setAlbumVehicleIds([...albumVehicleIds, v.id]);
                                      }
                                    }}
                                    className={`flex items-center justify-between p-2 rounded-lg border text-left transition-all ${
                                      isChecked
                                        ? 'bg-red-950/20 border-red-900 text-red-400 font-medium'
                                        : 'bg-neutral-900/60 border-neutral-850 text-neutral-300 hover:bg-neutral-850'
                                    }`}
                                  >
                                    <span className="text-[11px] truncate">{v.name}</span>
                                    <div className={`w-3.5 h-3.5 rounded flex items-center justify-center border transition-all ${
                                      isChecked
                                        ? 'bg-red-650 border-red-650 text-white'
                                        : 'border-neutral-700 bg-neutral-900'
                                    }`}>
                                      {isChecked && (
                                        <svg className="w-2.5 h-2.5 stroke-[3] stroke-current" viewBox="0 0 24 24" fill="none">
                                          <polyline points="20 6 9 17 4 12" />
                                        </svg>
                                      )}
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                            {albumVehicleIds.length === 0 && (
                              <p className="text-[10px] text-red-500 font-medium font-semibold animate-pulse">Vui lòng chọn ít nhất một dòng xe để album hiển thị.</p>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Tên album */}
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-neutral-400 uppercase font-mono block">Tên album *</label>
                        <input
                          type="text"
                          required
                          value={albumName}
                          onChange={(e) => setAlbumName(e.target.value)}
                          placeholder="ví dụ: Camera hành trình, Nước hoa, ..."
                          className="w-full bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-2 text-xs focus:border-red-500 focus:outline-none"
                        />
                        <p className="text-[9px] text-neutral-500">
                          {editingAlbum ? (
                            <span className="text-amber-500 font-semibold font-mono">
                              ID thực tế (Cố định): {editingAlbum.id}
                            </span>
                          ) : (
                            `ID tự động: album-${(albumCatalogType === 'accessory_images' && albumScope === 'global' ? 'global' : albumVehicleId) || '{vehicleId}'}-${toVietnameseSlug(albumName) || '{slug}'}`
                          )}
                        </p>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 md:col-span-2 gap-4">
                        <div className="space-y-1">
                          <label className="text-[11px] font-bold text-neutral-400 uppercase font-mono block">Thứ tự hiển thị / displayOrder</label>
                          <input
                            type="number"
                            required
                            min="1"
                            value={albumDisplayOrder}
                            onChange={(e) => setAlbumDisplayOrder(e.target.value)}
                            className="w-full bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-2 text-xs focus:border-red-500 focus:outline-none"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] font-bold text-neutral-400 uppercase font-mono block">Trạng thái phát hành</label>
                          <select
                            value={albumStatus}
                            onChange={(e) => setAlbumStatus(e.target.value as 'active' | 'inactive')}
                            className="w-full bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-2 text-xs focus:border-red-500 focus:outline-none"
                          >
                            <option value="active">Active (Phát hành công khai)</option>
                            <option value="inactive">Inactive (Lưu kho - ẩn hiển thị)</option>
                          </select>
                        </div>
                      </div>

                      <div className="space-y-1 md:col-span-2">
                        <label className="text-[11px] font-bold text-neutral-400 uppercase font-mono block">Ảnh bìa Album (Không bắt buộc)</label>
                        
                        <input 
                          type="file" 
                          id="album-cover-upload" 
                          accept="image/*" 
                          onChange={handleCoverFileChange} 
                          className="hidden" 
                        />

                        <div className="bg-neutral-950 border border-neutral-850 rounded-xl overflow-hidden p-4 flex flex-col md:flex-row items-center gap-4 transition-all hover:border-neutral-750">
                          
                          <div className="relative w-full md:w-48 aspect-[16/10] bg-neutral-900 border border-neutral-800 rounded-lg flex flex-col items-center justify-center overflow-hidden shrink-0 group">
                            {isProcessingCover ? (
                              <div className="absolute inset-0 bg-neutral-950/80 flex flex-col items-center justify-center gap-2 z-10">
                                <Loader2 className="w-5 h-5 text-red-500 animate-spin" />
                                <span className="text-[10px] text-neutral-400 font-medium font-sans">Đang xử lý ảnh bìa...</span>
                              </div>
                            ) : null}

                            {albumCoverPreview || albumCoverUrl ? (
                              <>
                                <img 
                                  src={albumCoverPreview || albumCoverUrl} 
                                  alt="Cover preview" 
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover transition-transform group-hover:scale-105" 
                                />
                                <div className="absolute inset-y-0 inset-x-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                                  <label htmlFor="album-cover-upload" className="p-2 bg-neutral-900/95 hover:bg-neutral-800 text-white rounded-full transition-all cursor-pointer shadow-md">
                                    <RefreshCw className="w-4 h-4 text-emerald-400" />
                                  </label>
                                  <button 
                                    type="button" 
                                    onClick={handleClearCoverImage}
                                    className="p-2 bg-neutral-900/95 hover:bg-red-950/90 text-white rounded-full transition-all cursor-pointer shadow-md"
                                    title="Xóa ảnh"
                                  >
                                    <Trash2 className="w-4 h-4 text-red-500" />
                                  </button>
                                </div>
                              </>
                            ) : (
                              <label htmlFor="album-cover-upload" className="w-full h-full flex flex-col items-center justify-center p-4 text-center cursor-pointer hover:bg-neutral-850/50 transition-colors">
                                <div className="w-10 h-10 bg-neutral-850 text-neutral-400 rounded-full flex items-center justify-center mb-1.5 border border-neutral-800">
                                  <Camera className="w-4 h-4" />
                                </div>
                                <span className="text-[11px] font-bold text-neutral-300 font-sans">Chọn ảnh bìa album</span>
                                <span className="text-[9px] text-neutral-500 mt-0.5 font-sans">Không bắt buộc, có thể để trống</span>
                              </label>
                            )}
                          </div>

                          <div className="flex-1 w-full flex flex-col justify-center text-left space-y-1.5 md:space-y-2">
                            {albumCoverPreview || albumCoverUrl ? (
                              <>
                                <div className="flex items-center gap-2">
                                  <span className="inline-block w-2 bg-emerald-500 h-2 rounded-full animate-pulse shrink-0"></span>
                                  <h4 className="text-xs font-bold text-white uppercase tracking-wide">Đã nạp ảnh đại diện</h4>
                                </div>
                                <p className="text-[11px] text-neutral-400 leading-relaxed font-sans">
                                  Ảnh bìa sẽ hiển thị khi khách truy cập thư mục dòng xe. Hệ thống đã tối ưu hóa định dạng nén siêu nhẹ (1200px WebP) bảo toàn tỉ lệ gốc.
                                </p>
                                {coverMetaInfo && (
                                  <div className="text-[10px] font-mono text-neutral-500 space-y-0.5 pt-0.5">
                                    <div>Kích cỡ: <span className="text-neutral-300 font-semibold">{coverMetaInfo.size}</span></div>
                                    <div>Độ phân giải: <span className="text-neutral-300 font-semibold">{coverMetaInfo.width} &times; {coverMetaInfo.height} px</span></div>
                                  </div>
                                )}
                                <div className="flex items-center gap-2 pt-1">
                                  <label 
                                    htmlFor="album-cover-upload" 
                                    className="px-3 py-1.5 bg-neutral-850 hover:bg-neutral-800 border border-neutral-800 rounded-lg text-[10px] font-bold text-white transition-all cursor-pointer inline-flex items-center gap-1.5 font-sans"
                                  >
                                    <RefreshCw className="w-3 h-3 text-emerald-400" />
                                    Đổi ảnh bìa
                                  </label>
                                  <button
                                    type="button"
                                    onClick={handleClearCoverImage}
                                    className="px-3 py-1.5 bg-neutral-850 hover:bg-red-950/20 text-neutral-400 hover:text-red-450 border border-neutral-800 hover:border-red-900/50 rounded-lg text-[10px] font-bold transition-all cursor-pointer inline-flex items-center gap-1.5 font-sans"
                                  >
                                    <Trash2 className="w-3 h-3 text-red-500" />
                                    Xóa ảnh
                                  </button>
                                </div>
                              </>
                            ) : (
                              <>
                                <h4 className="text-xs font-bold text-neutral-300 uppercase tracking-wide font-sans">Tải lên ảnh bìa đại diện</h4>
                                <p className="text-[11px] text-neutral-500 leading-relaxed font-sans">
                                  Nếu không chọn ảnh bìa, hệ thống sẽ tự động sử dụng ảnh mặc định của dòng xe hoặc lấy hình ảnh đầu tiên trong album được tải lên sau này.
                                </p>
                                <div className="pt-1 select-none">
                                  <label 
                                    htmlFor="album-cover-upload"
                                    className="px-3.5 py-2 bg-[#EB0A1E] hover:bg-[#ff1e32] text-white rounded-lg text-[10px] font-extrabold tracking-wider transition-all cursor-pointer inline-flex items-center gap-1.5 shadow-md uppercase font-sans"
                                  >
                                    <Upload className="w-3 h-3 text-white" />
                                    Tải ảnh bìa lên
                                  </label>
                                </div>
                              </>
                            )}

                            {coverProcessError && (
                              <div className="text-[10px] text-red-400 bg-red-950/20 border border-red-900/30 rounded-lg p-2 mt-1">
                                ⚠️ Lỗi: {coverProcessError}
                              </div>
                            )}
                          </div>

                        </div>
                      </div>

                      <div className="space-y-1 md:col-span-2">
                        <label className="text-[11px] font-bold text-neutral-400 uppercase font-mono block">Mô tả chi tiết Album</label>
                        <textarea
                          rows={2}
                          value={albumDesc}
                          onChange={(e) => setAlbumDesc(e.target.value)}
                          placeholder="Mô tả nội dung hoặc ghi chú hướng dẫn sử dụng ảnh..."
                          className="w-full bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-2 text-xs focus:border-red-500 focus:outline-none resize-none"
                        />
                      </div>

                      <div className="md:col-span-2 flex items-center justify-end gap-2.5 pt-2 border-t border-neutral-850">
                        <button
                          type="button"
                          onClick={() => setShowAlbumForm(false)}
                          className="px-4 py-2 border border-neutral-850 hover:bg-neutral-850 rounded-lg text-[11px] font-bold cursor-pointer"
                        >
                          Hủy bỏ
                        </button>
                        <button
                          type="submit"
                          disabled={isSubmitting}
                          className="px-4 py-2 bg-[#EB0A1E] hover:bg-[#ff1e32] text-white rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Save className="w-3.5 h-3.5" />
                          {isSubmitting ? 'Đang lưu trữ...' : 'Lưu album'}
                        </button>
                      </div>
                    </form>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Albums Data Table */}
              <div className="bg-neutral-950 border border-neutral-800 rounded-xl overflow-hidden scrollbar-none">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-neutral-900 border-b border-neutral-800 text-neutral-400 font-mono text-[10px] uppercase">
                      <tr>
                        <th className="px-4 py-3">Bìa</th>
                        <th className="px-4 py-3">Tên Album / ID</th>
                        <th className="px-4 py-3">Dòng xe liên hệ</th>
                        <th className="px-4 py-3">Loại</th>
                        <th className="px-4 py-3 text-center">Thứ tự</th>
                        <th className="px-4 py-3 text-center">Trạng thái</th>
                        <th className="px-4 py-3 text-center">Hành động</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-850">
                      {filteredAlbums.map((alb) => {
                        const boundVeh = vehicles.find(v => v.id === alb.vehicleId);
                        const anyAlb = alb as any;
                        
                        let scopeLabel = "";
                        let scopeType: 'global' | 'selected' | 'old' = 'old';
                        let vehicleDetails = "";
                        
                        const isGlob = anyAlb.scope === 'global' || anyAlb.isGlobal === true || alb.vehicleId === 'global' || !alb.vehicleId;
                        if (isGlob) {
                          scopeType = 'global';
                          scopeLabel = "Tất cả dòng xe";
                        } else if (anyAlb.scope === 'selected_vehicles') {
                          scopeType = 'selected';
                          const numVehicles = anyAlb.vehicleIds?.length || 0;
                          scopeLabel = `${numVehicles} dòng xe`;
                          if (anyAlb.vehicleNames && anyAlb.vehicleNames.length > 0) {
                            const names: string[] = anyAlb.vehicleNames;
                            if (names.length <= 2) {
                              vehicleDetails = names.join(", ");
                            } else {
                              vehicleDetails = `${names.slice(0, 2).join(", ")}, và ${names.length - 2} xe khác`;
                            }
                          }
                        } else {
                          scopeType = 'old';
                          if (boundVeh) {
                            scopeLabel = boundVeh.name;
                          } else if (anyAlb.vehicleName) {
                            scopeLabel = anyAlb.vehicleName;
                          } else if (anyAlb.carModelName) {
                            scopeLabel = anyAlb.carModelName;
                          } else {
                            scopeLabel = alb.vehicleId || "Không rõ";
                          }
                        }

                        return (
                          <tr key={alb.id} className="hover:bg-neutral-900/40 transition-all">
                            <td className="px-4 py-3 select-none">
                              <img 
                                src={alb.coverImageUrl || 'https://images.unsplash.com/photo-1549399542-7e3f8b79c341?q=80&w=400&auto=format&fit=crop'} 
                                alt={alb.name} 
                                className="w-10 h-10 object-cover rounded border border-neutral-800 bg-neutral-900" 
                                referrerPolicy="no-referrer"
                              />
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-semibold text-neutral-200">{alb.name}</div>
                              <div className="text-[10px] text-neutral-500 font-mono truncate max-w-xs">{alb.id}</div>
                            </td>
                            <td className="px-4 py-3 text-neutral-300">
                              {scopeType === 'global' ? (
                                <span className="px-2 py-0.5 rounded bg-emerald-950/60 text-emerald-400 font-mono text-[10px] uppercase font-bold border border-emerald-900/40">
                                  {scopeLabel}
                                </span>
                              ) : scopeType === 'selected' ? (
                                <div className="space-y-0.5">
                                  <span className="px-2 py-0.5 rounded bg-blue-950/60 text-blue-400 font-mono text-[10px] uppercase font-bold border border-blue-900/40">
                                    {scopeLabel}
                                  </span>
                                  {vehicleDetails && (
                                    <div className="text-[10px] text-neutral-400 italic block font-sans" title={anyAlb.vehicleNames?.join(", ")}>
                                      {vehicleDetails}
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <span>{scopeLabel}</span>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              {alb.catalogType === 'car_images' ? (
                                <span className="px-2 py-0.5 rounded bg-blue-950 text-blue-300 font-sans text-[10px] inline-block font-semibold">
                                  Ảnh xe
                                </span>
                              ) : (
                                <span className={`px-2 py-0.5 rounded font-sans text-[10px] inline-flex items-center gap-1 font-semibold ${
                                  isGlob ? 'bg-[#EB0A1E]/15 text-red-400 border border-[#EB0A1E]/25' : 'bg-amber-950 text-amber-300'
                                }`}>
                                  Phụ kiện {isGlob && <span className="text-[8px] opacity-75">• Dùng chung</span>}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-center font-mono font-semibold text-neutral-400">
                              {alb.displayOrder}
                            </td>
                            <td className="px-4 py-3 text-center">
                              {alb.status === 'active' ? (
                                <span className="inline-flex items-center gap-1 font-semibold text-emerald-400 text-[10px] uppercase bg-emerald-950/40 px-2 py-0.5 border border-emerald-900/40 rounded-full">
                                  <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full" /> Active
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 font-semibold text-neutral-500 text-[10px] uppercase bg-neutral-900 px-2 py-0.5 border border-neutral-800 rounded-full">
                                  <span className="w-1.5 h-1.5 bg-neutral-500 rounded-full" /> Inactive
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center justify-center gap-2">
                                <button
                                  onClick={() => openAlbumForm(alb)}
                                  className="p-1.5 bg-neutral-900 hover:bg-neutral-850 rounded hover:text-red-400 transition-all cursor-pointer"
                                  title="Sửa album"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => handleToggleAlbum(alb)}
                                  className={`p-1.5 rounded transition-all cursor-pointer ${
                                    alb.status === 'active' 
                                      ? 'bg-neutral-900 hover:bg-rose-950/40 text-neutral-400 hover:text-rose-400' 
                                      : 'bg-neutral-900 hover:bg-emerald-950/40 text-neutral-400 hover:text-emerald-400'
                                  }`}
                                  title={alb.status === 'active' ? 'Ẩn album' : 'Hiện album'}
                                >
                                  {alb.status === 'active' ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                </button>
                                {userRole === 'admin' && (
                                  <button
                                    onClick={() => handleInitiateDeleteAlbum(alb)}
                                    className="p-1.5 bg-neutral-900 hover:bg-red-950/40 rounded text-neutral-400 hover:text-red-500 transition-all cursor-pointer"
                                    title="Xóa triệt để album"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {filteredAlbums.length === 0 && (
                  <div className="p-8 text-center text-neutral-500 text-xs">
                    Không có Album nào khớp với bộ lọc đang chọn. Hãy nhấn "+ Thêm album mới" để bắt đầu!
                  </div>
                )}
              </div>
            </div>
          )}

          {/* IMAGES TAB CONTAINER */}
          {activeTab === 'images' && (
            <div className="space-y-6">
              {/* Header Filters block */}
              <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-mono font-bold tracking-wider text-[#EB0A1E] uppercase flex items-center gap-1.5">
                    <ListFilter className="w-3.5 h-3.5" /> Bộ lọc danh sách ảnh
                  </h4>
                  <button 
                    onClick={() => {
                      setImageVehicleFilter('all');
                      setImageCatalogFilter('all');
                      setImageAlbumFilter('all');
                      setImageStatusFilter('all');
                      setImageSearchQuery('');
                    }}
                    className="text-[10px] text-neutral-400 hover:text-white underline font-mono cursor-pointer"
                  >
                    Xóa tất cả các bộ lọc
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
                  {/* Search bar */}
                  <div className="space-y-1">
                    <label className="block text-[10px] text-neutral-400 font-mono font-medium">TÌM KIẾM THEO TÊN/TỪ KHÓA</label>
                    <input 
                      type="text"
                      value={imageSearchQuery}
                      onChange={(e) => setImageSearchQuery(e.target.value)}
                      placeholder="Tìm tiêu đề, tags, ghi chú..."
                      className="w-full bg-neutral-950 border border-neutral-800 focus:border-[#EB0A1E] rounded-lg px-3 py-2 text-xs text-white placeholder-neutral-600 outline-none transition-all"
                    />
                  </div>

                  {/* Vehicle select */}
                  <div className="space-y-1">
                    <label className="block text-[10px] text-neutral-400 font-mono font-medium">BỘ LỌC DÒNG XE</label>
                    <select
                      value={imageVehicleFilter}
                      onChange={(e) => {
                        setImageVehicleFilter(e.target.value);
                        setImageAlbumFilter('all'); // Reset album selection when car changes to prevent illegal filters
                      }}
                      className="w-full bg-neutral-950 border border-neutral-800 focus:border-[#EB0A1E] rounded-lg px-2 py-2 text-xs text-white outline-none cursor-pointer"
                    >
                      <option value="all">Tất cả dòng xe ({vehicles.length})</option>
                      {vehicles.map(v => (
                        <option key={v.id} value={v.id}>{v.name}</option>
                      ))}
                    </select>
                  </div>

                  {/* Catalog Type select */}
                  <div className="space-y-1">
                    <label className="block text-[10px] text-neutral-400 font-mono font-medium">PHÂN LOẠI CATALOG</label>
                    <select
                      value={imageCatalogFilter}
                      onChange={(e) => setImageCatalogFilter(e.target.value as any)}
                      className="w-full bg-neutral-950 border border-neutral-800 focus:border-[#EB0A1E] rounded-lg px-2 py-2 text-xs text-white outline-none cursor-pointer"
                    >
                      <option value="all">Tất cả phân loại</option>
                      <option value="car_images">Ảnh xe thực tế</option>
                      <option value="accessory_images">Phụ kiện & Chi tiết</option>
                    </select>
                  </div>

                  {/* Album select */}
                  <div className="space-y-1">
                    <label className="block text-[10px] text-neutral-400 font-mono font-medium">BỘ LỌC ALBUM</label>
                    <select
                      value={imageAlbumFilter}
                      onChange={(e) => setImageAlbumFilter(e.target.value)}
                      className="w-full bg-neutral-950 border border-neutral-800 focus:border-[#EB0A1E] rounded-lg px-2 py-2 text-xs text-white outline-none cursor-pointer"
                    >
                      <option value="all">Tất cả Album ({imageAlbumsDropdown.length})</option>
                      {imageAlbumsDropdown.map(a => (
                        <option key={a.id} value={a.id}>{a.name}</option>
                      ))}
                    </select>
                  </div>

                  {/* Status select */}
                  <div className="space-y-1">
                    <label className="block text-[10px] text-neutral-400 font-mono font-medium">TRẠNG THÁI ẢNH</label>
                    <select
                      value={imageStatusFilter}
                      onChange={(e) => setImageStatusFilter(e.target.value)}
                      className="w-full bg-neutral-950 border border-neutral-800 focus:border-[#EB0A1E] rounded-lg px-2 py-2 text-xs text-white outline-none cursor-pointer"
                    >
                      <option value="all">Tất cả trạng thái</option>
                      <option value="approved">Đang Hiển thị (Approved)</option>
                      <option value="inactive">Đang ẩn (Inactive)</option>
                      <option value="archived">Đã lưu trữ (Archived)</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Upload dynamic action shortcut block */}
              <div className="flex items-center justify-between bg-neutral-900 border border-neutral-800 rounded-xl p-4">
                <div className="space-y-0.5">
                  <h4 className="text-xs font-bold font-sans text-white">Thêm ảnh catalog thực tế mới?</h4>
                  <p className="text-[10px] text-neutral-500 font-mono">Hình ảnh lưu trữ an toàn trong Firebase Storage và Firestore.</p>
                </div>
                {onOpenUpload && (
                  <button
                    onClick={() => {
                      onOpenUpload();
                      onClose(); // Hide drawer to display upload modal cleanly
                    }}
                    className="px-3.5 py-1.5 bg-[#EB0A1E] hover:bg-[#ff1e32] text-white rounded-lg text-xs font-bold transition-all flex items-center gap-1 cursor-pointer font-sans"
                  >
                    <Plus className="w-3.5 h-3.5" /> Upload ảnh mới
                  </button>
                )}
              </div>

              {/* Data Table */}
              <div className="bg-neutral-950 border border-neutral-800 rounded-xl overflow-hidden scrollbar-none">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-neutral-900 border-b border-neutral-800 text-neutral-400 font-mono text-[10px] uppercase">
                      <tr>
                        <th className="px-4 py-3">Ảnh</th>
                        <th className="px-4 py-3">Tiêu đề ảnh</th>
                        <th className="px-4 py-3">Dòng xe & Album</th>
                        <th className="px-4 py-3">Từ khóa (Tags)</th>
                        <th className="px-4 py-3 text-center">Trạng thái</th>
                        <th className="px-4 py-3 text-center">Hành động</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-900 font-sans">
                      {filteredImages.map((img) => {
                        const boundVeh = vehicles.find(v => v.id === img.vehicleId);
                        const boundAlb = albums.find(a => img.albumIds && img.albumIds.includes(a.id));
                        return (
                          <tr key={img.id} className="hover:bg-neutral-900/40 transition-all">
                            <td className="px-4 py-3 select-none">
                              <img 
                                src={img.imageUrl} 
                                alt={img.title} 
                                className="w-12 h-12 object-cover rounded border border-neutral-800 bg-neutral-900 cursor-zoom-in" 
                                referrerPolicy="no-referrer"
                              />
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-semibold text-neutral-200">{img.title}</div>
                              {img.version && (
                                <div className="text-[10px] text-neutral-400 mt-0.5">Bản: <span className="font-medium text-[#EB0A1E]">{img.version}</span></div>
                              )}
                              {img.color && (
                                <div className="text-[10px] text-neutral-500 mt-0.5">Màu: {img.color}</div>
                              )}
                            </td>
                            <td className="px-4 py-3 text-neutral-300">
                              <div className="font-medium text-neutral-200">{boundVeh ? boundVeh.name : img.vehicleId}</div>
                              <div className="text-[10px] text-neutral-500 flex items-center gap-1 mt-0.5 font-sans">
                                <FolderOpen className="w-3 h-3 text-[#EB0A1E]" /> {boundAlb ? boundAlb.name : img.albumIds?.[0] || 'Chưa phân loại'}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex flex-wrap gap-1 max-w-xs">
                                {img.tags && img.tags.map((tg, idx) => (
                                  <span key={idx} className="px-1.5 py-0.5 rounded bg-neutral-900 text-neutral-400 text-[9px] font-mono border border-neutral-850">
                                    #{tg}
                                  </span>
                                ))}
                                {(!img.tags || img.tags.length === 0) && (
                                  <span className="text-neutral-600 text-[10px] italic">Không có tags</span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-center">
                              {(img.status === 'approved' && img.isActive !== false) ? (
                                <span className="inline-flex items-center gap-1 font-semibold text-emerald-400 text-[10px] uppercase bg-emerald-950/40 px-2 py-0.5 border border-emerald-900/40 rounded-full">
                                  <span className="w-1.2 h-1.2 bg-emerald-400 rounded-full" /> Hiển thị
                                </span>
                              ) : (img.status === 'archived') ? (
                                <span className="inline-flex items-center gap-1 font-semibold text-rose-400 text-[10px] uppercase bg-rose-950/40 px-2 py-0.5 border border-rose-900/40 rounded-full">
                                  <span className="w-1.2 h-1.2 bg-rose-400 rounded-full" /> Lưu trữ
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 font-semibold text-amber-400 text-[10px] uppercase bg-amber-950/40 px-2 py-0.5 border border-amber-900/40 rounded-full">
                                  <span className="w-1.2 h-1.2 bg-amber-400 rounded-full" /> Đang ẩn
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center justify-center gap-2">
                                {/* Edit Meta Button */}
                                {onEditImage && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onEditImage(img);
                                    }}
                                    className="p-1.5 bg-neutral-900 hover:bg-neutral-850 rounded hover:text-red-400 text-neutral-400 transition-all cursor-pointer"
                                    title="Sửa thông tin"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>
                                )}

                                {/* Hide/Show image toggle Button */}
                                <button
                                  type="button"
                                  onClick={() => handleToggleImageVisibility(img)}
                                  className={`p-1.5 rounded transition-all cursor-pointer bg-neutral-900 ${
                                    (img.status === 'approved' && img.isActive !== false)
                                      ? 'text-neutral-400 hover:text-rose-400 hover:bg-rose-950/40'
                                      : 'text-neutral-400 hover:text-emerald-400 hover:bg-emerald-950/40'
                                  }`}
                                  title={(img.status === 'approved' && img.isActive !== false) ? 'Ẩn khỏi gallery' : 'Hiển thị trên gallery'}
                                >
                                  {(img.status === 'approved' && img.isActive !== false) ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                </button>

                                {/* Delete Button - Admin & Edit */}
                                {(userRole === 'admin' || userRole === 'edit') && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setImageToDelete(img);
                                    }}
                                    className="p-1.5 bg-neutral-900 hover:bg-rose-950/40 text-neutral-400 hover:text-rose-400 rounded transition-all cursor-pointer h-8 flex items-center justify-center"
                                    title="Xóa ảnh vĩnh viễn"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {filteredImages.length === 0 && (
                  <div className="p-8 text-center text-neutral-500 text-xs font-sans">
                    Không tìm thấy hình ảnh nào khớp với bộ lọc đang lọc. Hãy upload thêm ảnh hoặc xóa tìm kiếm!
                  </div>
                )}
              </div>
            </div>
          )}

          {/* USERS MANAGEMENT SUB-TAB VIEW (Admin-Only) */}
          {activeTab === 'users' && userRole === 'admin' && (
            <div className="space-y-4 animate-fade-in font-sans">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-neutral-200">Quản trị Tài khoản thành viên</h3>
                  <p className="text-[11px] text-neutral-500">Phân quyền vai trò chuyên viên (Admin / Editor / Viewer) truy cập thư viện.</p>
                </div>
                <button
                  onClick={() => openUserForm(null)}
                  className="bg-[#EB0A1E] hover:bg-[#ff1e32] text-white text-xs font-bold px-3 py-2 rounded-lg transition-all flex items-center gap-1.5 shadow-md shadow-red-500/10 cursor-pointer text-[11px]"
                >
                  <UserPlus className="w-3.5 h-3.5" /> Thêm người dùng mới
                </button>
              </div>

              {/* Sub tab selection active / deleted archive */}
              <div className="flex border-b border-neutral-800 text-xs gap-2">
                <button
                  onClick={() => setUserSubTab('active')}
                  className={`px-4 py-2 border-b-2 font-bold transition-all cursor-pointer ${
                    userSubTab === 'active'
                      ? 'border-[#EB0A1E] text-white bg-white/5'
                      : 'border-transparent text-neutral-400 hover:text-white'
                  }`}
                >
                  Tài khoản hoạt động ({usersList.length})
                </button>
                <button
                  onClick={() => setUserSubTab('deleted')}
                  className={`px-4 py-2 border-b-2 font-bold transition-all cursor-pointer ${
                    userSubTab === 'deleted'
                      ? 'border-[#EB0A1E] text-white bg-white/5'
                      : 'border-transparent text-neutral-400 hover:text-white'
                  }`}
                >
                  Hồ sơ lưu trữ đã xóa ({deletedUsersList.length})
                </button>
              </div>

              {/* User Edit & Create Forms inside expanding layout */}
              <AnimatePresence>
                {showUserForm && (
                  <motion.div
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="p-5 bg-neutral-950 border border-neutral-800 rounded-xl space-y-4"
                  >
                    <div className="flex items-center justify-between border-b border-neutral-850 pb-2.5">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-red-500 font-mono flex items-center gap-1.5">
                        <Shield className="w-3.5 h-3.5" />
                        {editingUser ? `Cập nhật thông tin: ${editingUser.email}` : 'Khởi tạo tài khoản nghiệp vụ mới'}
                      </h4>
                      <button
                        onClick={() => setShowUserForm(false)}
                        className="text-neutral-500 hover:text-white text-xs cursor-pointer"
                      >
                        Hủy bỏ
                      </button>
                    </div>

                    <form onSubmit={handleSaveUser} className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Email - Disabled on editing */}
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-neutral-400 uppercase font-mono block">Địa chỉ Email *</label>
                        <div className="relative">
                          <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-neutral-500">
                            <Mail className="w-3.5 h-3.5" />
                          </span>
                          <input
                            type="email"
                            required
                            disabled={!!editingUser}
                            value={userFormEmail}
                            onChange={(e) => setUserFormEmail(e.target.value)}
                            placeholder="user@toyotahadong.com"
                            className="w-full bg-neutral-900 border border-neutral-800 focus:border-[#EB0A1E] focus:ring-1 focus:ring-[#EB0A1E] disabled:opacity-50 disabled:bg-neutral-950 disabled:cursor-not-allowed rounded-lg pl-9 pr-3 py-2 text-xs focus:outline-none transition-all text-white placeholder-neutral-600"
                          />
                        </div>
                      </div>

                      {/* Display Name */}
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-neutral-400 uppercase font-mono block">Họ tên chuyên viên *</label>
                        <input
                          type="text"
                          required
                          value={userFormDisplayName}
                          onChange={(e) => setUserFormDisplayName(e.target.value)}
                          placeholder="Ví dụ: Nguyễn Văn Hải"
                          className="w-full bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-2 text-xs focus:border-[#EB0A1E] focus:ring-1 focus:ring-[#EB0A1E] focus:outline-none text-white placeholder-neutral-600 transition-all"
                        />
                      </div>

                      {/* Phone / Zalo */}
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-neutral-400 uppercase font-mono block">Số điện thoại / Zalo *</label>
                        <input
                          type="text"
                          required
                          value={userFormPhone}
                          onChange={(e) => setUserFormPhone(e.target.value)}
                          placeholder="Ví dụ: 0912345678"
                          className="w-full bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-2 text-xs focus:border-[#EB0A1E] focus:ring-1 focus:ring-[#EB0A1E] focus:outline-none text-white placeholder-neutral-600 transition-all"
                        />
                      </div>

                      {/* Password for creation */}
                      {!editingUser && (
                        <div className="space-y-1">
                          <label className="text-[11px] font-bold text-neutral-400 uppercase font-mono block">Mật khẩu ban đầu *</label>
                          <input
                            type="password"
                            required
                            value={userFormPassword}
                            onChange={(e) => setUserFormPassword(e.target.value)}
                            placeholder="Mật khẩu ít nhất 6 ký tự"
                            className="w-full bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-2 text-xs focus:border-[#EB0A1E] focus:ring-1 focus:ring-[#EB0A1E] focus:outline-none text-white placeholder-neutral-600 transition-all font-sans"
                          />
                        </div>
                      )}

                      {/* Role selection */}
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-neutral-400 uppercase font-mono block">Gán vai trò chức năng (Role) *</label>
                        <select
                          value={userFormRole}
                          onChange={(e) => setUserFormRole(e.target.value as UserRole)}
                          className="w-full bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-2 text-xs focus:border-[#EB0A1E] focus:outline-none font-sans cursor-pointer text-white"
                        >
                          <option value="user" className="bg-neutral-905">User (Chỉ xem và tìm kiếm, không thể upload/sửa)</option>
                          <option value="edit" className="bg-neutral-905">Edit (Được upload, tạo/sửa album, tạo/sửa dòng xe, ẩn/hiện ảnh)</option>
                          <option value="admin" className="bg-neutral-905">Admin (Toàn quyền hệ thống)</option>
                        </select>
                      </div>

                      {/* Status Selection */}
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-neutral-400 uppercase font-mono block">Trạng thái hoạt động *</label>
                        <select
                          value={userFormStatus}
                          onChange={(e) => setUserFormStatus(e.target.value as UserStatus)}
                          className="w-full bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-2 text-xs focus:border-[#EB0A1E] focus:outline-none font-sans cursor-pointer text-white"
                        >
                          <option value="active" className="bg-neutral-905">Active (Cho phép truy cập hệ thống)</option>
                          <option value="inactive" className="bg-neutral-905">Inactive (Tạm khóa tài khoản)</option>
                        </select>
                      </div>

                      {/* Đơn vị / Công ty option (Yêu cầu 3 & 4) */}
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-neutral-400 uppercase font-mono block">
                          Đơn vị / Công ty *
                          {!userFormCompanyId && editingUser && (
                            <span className="text-amber-500 font-sans normal-case ml-1 font-semibold animate-pulse">
                              (Cảnh báo: Cần phân đơn vị!)
                            </span>
                          )}
                        </label>
                        <select
                          required
                          value={userFormCompanyId}
                          onChange={(e) => setUserFormCompanyId(e.target.value)}
                          className={`w-full bg-neutral-900 border rounded-lg px-3 py-2 text-xs focus:outline-none font-sans cursor-pointer text-white ${
                            !userFormCompanyId 
                              ? 'border-yellow-600/60 focus:border-yellow-500 focus:ring-1 focus:ring-yellow-500' 
                              : 'border-neutral-800 focus:border-[#EB0A1E] focus:ring-1 focus:ring-[#EB0A1E]'
                          }`}
                        >
                          <option value="">-- Chọn Đơn vị / Công ty --</option>
                          {companiesList
                            .filter(comp => comp.status === 'active' || comp.id === userFormCompanyId)
                            .map((comp) => (
                              <option key={comp.id} value={comp.id} className="bg-neutral-950 text-white">
                                {comp.code} - {comp.name}
                              </option>
                            ))
                          }
                        </select>
                      </div>

                      {/* Save action buttons inside user form popup */}
                      <div className="md:col-span-2 flex items-center justify-end gap-2.5 pt-2 border-t border-neutral-800">
                        <button
                          type="button"
                          onClick={() => setShowUserForm(false)}
                          className="px-4 py-2 border border-neutral-800 hover:bg-neutral-850 rounded-lg text-[11px] font-bold cursor-pointer text-neutral-400 hover:text-white"
                        >
                          Hủy bỏ
                        </button>
                        <button
                          type="submit"
                          disabled={isSubmitting}
                          className="px-4 py-2 bg-[#EB0A1E] hover:bg-[#ff1e32] text-white rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Save className="w-3.5 h-3.5" />
                          {isSubmitting ? 'Đang thực hiện thiết lập...' : 'Lưu tài khoản'}
                        </button>
                      </div>
                    </form>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Active users block */}
              {userSubTab === 'active' && (
                usersLoading ? (
                  <div className="py-12 text-center text-neutral-500 text-xs font-mono flex flex-col items-center justify-center gap-2">
                    <div className="w-5 h-5 border-2 border-t-[#EB0A1E] border-neutral-800 rounded-full animate-spin" />
                    Đang truy vấn dữ liệu phân quyền chuyên viên...
                  </div>
                ) : (
                  <div className="bg-neutral-950 border border-neutral-800 rounded-xl overflow-hidden scrollbar-none">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-neutral-900 border-b border-neutral-800 text-neutral-400 font-mono text-[10px] uppercase">
                          <tr>
                            <th className="px-4 py-3">Địa chỉ chuyên viên (Email)</th>
                            <th className="px-4 py-3">Họ và tên</th>
                            <th className="px-4 py-3 hidden sm:table-cell">SĐT/Zalo</th>
                            <th className="px-4 py-3">Đơn vị</th>
                            <th className="px-4 py-3 text-center">Vai trò</th>
                            <th className="px-4 py-3 text-center">Trạng thái</th>
                            <th className="px-4 py-3 text-center">Hành động</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-neutral-800">
                        {usersList.map((usr) => {
                          const isMyself = usr.email.trim().toLowerCase() === currentUserEmail.trim().toLowerCase();
                          return (
                            <tr key={usr.id} className="hover:bg-neutral-900/45 transition-all">
                              <td className="px-4 py-3 font-mono font-medium text-neutral-300">
                                {usr.email}
                                {isMyself && (
                                  <span className="ml-2 px-1.5 py-0.5 text-[8px] bg-red-950 border border-red-900 text-[#EB0A1E] rounded-md font-sans">Bạn</span>
                                )}
                              </td>
                              <td className="px-4 py-3 font-semibold text-neutral-100">
                                <span>{usr.displayName}</span>
                              </td>
                              <td className="px-4 py-3 font-mono text-neutral-400 hidden sm:table-cell">
                                {usr.phone || <em className="text-neutral-600">chưa cập nhật</em>}
                              </td>
                              <td className="px-4 py-3">
                                {usr.companyCode ? (
                                  <span className="font-extrabold text-[#EB0A1E] font-sans text-[11px] uppercase bg-white/5 px-2 py-0.5 rounded border border-white/5 shadow-sm" title={usr.companyName || usr.companyCode}>
                                    {usr.companyCode}
                                  </span>
                                ) : usr.companyName ? (
                                  <span className="font-extrabold text-[#EB0A1E] font-sans text-[11px] uppercase bg-white/5 px-2 py-0.5 rounded border border-white/5 shadow-sm" title={usr.companyName}>
                                    {usr.companyName}
                                  </span>
                                ) : (
                                  <span className="text-amber-500 font-bold font-sans text-[11px] bg-amber-950/20 px-2 py-0.5 rounded border border-amber-900/40">
                                    Chưa phân đơn vị
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-3 text-center">
                                {usr.role === 'admin' && (
                                  <span className="px-2 py-0.5 rounded bg-red-950/40 text-[#EB0A1E] font-mono text-[9px] font-bold uppercase border border-red-900/30">
                                    ADMIN
                                  </span>
                                )}
                                {usr.role === 'edit' && (
                                  <span className="px-2 py-0.5 rounded bg-blue-950/40 text-blue-400 font-mono text-[9px] font-bold uppercase border border-blue-900/30">
                                    EDIT
                                  </span>
                                )}
                                {usr.role === 'user' && (
                                  <span className="px-2 py-0.5 rounded bg-neutral-800 text-neutral-400 font-mono text-[9px] font-bold uppercase border border-neutral-750">
                                    USER
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-3 text-center">
                                {usr.status === 'active' ? (
                                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-450 text-[9px] uppercase bg-emerald-950/20 px-2 py-0.5 border border-emerald-900 rounded-full">
                                    ACTIVE
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 font-semibold text-neutral-500 text-[9px] uppercase bg-neutral-900 px-2 py-0.5 border border-neutral-800 rounded-full">
                                    LOCKED
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-3">
                                <div className="flex items-center justify-center gap-1.5">
                                  <button
                                    onClick={() => openUserForm(usr)}
                                    className="p-1.5 bg-neutral-900 hover:bg-neutral-850 border border-neutral-800 hover:border-neutral-700 rounded hover:text-red-400 transition-all cursor-pointer text-neutral-300"
                                    title="Sửa thông tin chức danh"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    onClick={() => handleInitiateResetPassword(usr)}
                                    className="p-1.5 bg-neutral-900 hover:bg-neutral-850 border border-neutral-800 hover:border-neutral-750 rounded hover:text-blue-400 transition-all cursor-pointer text-neutral-300"
                                    title="Gửi link reset password"
                                  >
                                    <Key className="w-3.5 h-3.5" />
                                  </button>
                                  {userRole === 'admin' && (
                                    <>
                                      {/* Fast deactivation / lock */}
                                      <button
                                        disabled={isMyself}
                                        onClick={() => {
                                          setUserToDelete(usr);
                                          setShowDeleteConfirm(true);
                                        }}
                                        className={`p-1.5 border rounded transition-all cursor-pointer ${
                                          isMyself 
                                            ? 'bg-neutral-950 border-neutral-900 text-neutral-605 cursor-not-allowed opacity-40' 
                                            : 'bg-neutral-900 hover:bg-neutral-850 border-neutral-800 hover:border-neutral-700 text-neutral-300 hover:text-red-400'
                                        }`}
                                        title={isMyself ? 'Không thể vô hiệu hoá chính mình.' : 'Vô hiệu hóa quyền truy cập nhanh'}
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>

                                      {/* Permanent destructive deletion via Cloud Function */}
                                      <button
                                        disabled={isMyself}
                                        onClick={() => initiatePermanentDelete(usr)}
                                        className={`p-1.5 border rounded transition-all cursor-pointer ${
                                          isMyself 
                                            ? 'bg-neutral-950 border-neutral-900 text-neutral-605 cursor-not-allowed opacity-40' 
                                            : 'bg-neutral-900 hover:bg-[#EB0A1E]/10 text-neutral-300 hover:text-[#EB0A1E] border-neutral-800 hover:border-[#EB0A1E]/30'
                                        }`}
                                        title={isMyself ? 'Không thể xóa chính tài khoản đang đăng nhập.' : 'Hủy hoàn toàn tài khoản & Lưu archive'}
                                      >
                                        <UserX className="w-3.5 h-3.5" />
                                      </button>
                                    </>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {usersList.length === 0 && (
                    <div className="p-8 text-center text-neutral-500 text-xs font-sans">
                      Chưa có dữ liệu người dùng nào trong Firestore.
                    </div>
                  )}
                </div>
              )
            )}

              {/* Deleted Users Archival subtab */}
              {userSubTab === 'deleted' && (
                deletedUsersLoading ? (
                  <div className="py-12 text-center text-neutral-500 text-xs font-mono flex flex-col items-center justify-center gap-2">
                    <div className="w-5 h-5 border-2 border-t-[#EB0A1E] border-neutral-800 rounded-full animate-spin" />
                    Đang truy vấn dữ liệu hồ sơ chuyên viên đã xóa vĩnh viễn...
                  </div>
                ) : (
                  <div className="bg-neutral-950 border border-neutral-800 rounded-xl overflow-hidden scrollbar-none font-sans">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-neutral-900 border-b border-neutral-800 text-neutral-400 font-mono text-[10px] uppercase">
                          <tr>
                            <th className="px-4 py-3">Địa chỉ chuyên viên (Email)</th>
                            <th className="px-4 py-3">Họ và tên</th>
                            <th className="px-4 py-3 hidden sm:table-cell">Dữ liệu liên kết (Bảo tồn)</th>
                            <th className="px-4 py-3">Đơn vị cũ</th>
                            <th className="px-4 py-3 text-center">Vai trò cũ</th>
                            <th className="px-4 py-3">Đã xóa bởi / Lúc</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-neutral-800">
                          {deletedUsersList.map((usr) => {
                            const deletedDate = usr.deletedAt 
                              ? (usr.deletedAt.seconds 
                                  ? new Date(usr.deletedAt.seconds * 1000) 
                                  : new Date(usr.deletedAt))
                              : null;
                            const formattedDate = deletedDate 
                              ? deletedDate.toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) 
                              : 'N/A';
                            return (
                              <tr key={usr.id} className="hover:bg-neutral-900/40 transition-all text-neutral-300">
                                <td className="px-4 py-3 font-mono font-medium text-neutral-400 select-all">
                                  {usr.email}
                                  <span className="ml-2 px-1.5 py-0.5 text-[8px] bg-red-950 border border-red-900/45 text-[#EB0A1E] rounded font-sans">ĐÃ TIÊU HỦY</span>
                                </td>
                                <td className="px-4 py-3 font-semibold text-neutral-200">
                                  {usr.displayName}
                                </td>
                                <td className="px-4 py-3 text-neutral-400 hidden sm:table-cell">
                                  <div className="space-y-0.5 text-[11px] font-mono text-neutral-400">
                                    <div>🖼️ Thư viện: <strong>{usr.imageCount || 0}</strong> ảnh giữ nguyên</div>
                                    <div>📁 Bộ sưu tập: <strong>{usr.albumCount || 0}</strong> bộ giữ nguyên</div>
                                    <div>🔗 Link chia sẻ: <strong>{usr.shareCount || 0}</strong> liên kết</div>
                                  </div>
                                </td>
                                <td className="px-4 py-3">
                                  {usr.companyCode ? (
                                    <span className="font-extrabold text-[#EB0A1E]/80 font-sans text-[11px] uppercase bg-white/5 px-2 py-0.5 rounded border border-white/5" title={usr.companyName || usr.companyCode}>
                                      {usr.companyCode}
                                    </span>
                                  ) : (
                                    <span className="text-neutral-500 font-sans text-[11px]">Không rõ</span>
                                  )}
                                </td>
                                <td className="px-4 py-3 text-center">
                                  {usr.role === 'admin' && (
                                    <span className="px-2 py-0.5 rounded bg-red-950/25 text-red-400 font-mono text-[9px] font-bold uppercase border border-red-900/20">
                                      ADMIN
                                    </span>
                                  )}
                                  {usr.role === 'edit' && (
                                    <span className="px-2 py-0.5 rounded bg-blue-950/25 text-blue-400 font-mono text-[9px] font-bold uppercase border border-blue-900/20">
                                      EDIT
                                    </span>
                                  )}
                                  {usr.role === 'user' && (
                                    <span className="px-2 py-0.5 rounded bg-neutral-800 text-neutral-450 font-mono text-[9px] font-bold uppercase border border-neutral-750">
                                      USER
                                    </span>
                                  )}
                                </td>
                                <td className="px-4 py-3 text-[11px] leading-relaxed text-neutral-400">
                                  <div className="font-medium text-neutral-300">{usr.deletedByEmail || 'Hệ thống'}</div>
                                  <div className="text-[10px] font-mono text-neutral-500">{formattedDate}</div>
                                </td>
                              </tr>
                            );
                          })}
                          {deletedUsersList.length === 0 && (
                            <tr>
                              <td colSpan={6} className="p-8 text-center text-neutral-500 text-xs font-sans">
                                Chưa có hồ sơ chuyên viên nào được xóa vĩnh viễn và sao lưu.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )
              )}

              {/* Reset password dialog or user delete confirm modal */}
              <AnimatePresence>
                {showDeleteConfirm && userToDelete && (
                  <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
                    <motion.div
                      initial={{ scale: 0.95, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0.95, opacity: 0 }}
                      className="bg-neutral-900 border border-neutral-800 rounded-xl p-6 max-w-md w-full shadow-2xl space-y-4 text-white"
                    >
                      <div className="flex items-center gap-2.5 text-[#EB0A1E] font-bold font-sans text-sm border-b border-neutral-800 pb-3">
                        <AlertTriangle className="w-5 h-5" />
                        Xác nhận xóa quyền truy cập
                      </div>
                      <div className="space-y-3 py-1 text-xs">
                        <div className="flex justify-between border-b border-neutral-850 pb-2">
                          <span className="text-neutral-400 font-sans">Họ tên chuyên viên:</span>
                          <span className="font-semibold text-neutral-200">{userToDelete.displayName}</span>
                        </div>
                        <div className="flex justify-between border-b border-neutral-850 pb-2">
                          <span className="text-neutral-400 font-sans">Địa chỉ Email:</span>
                          <span className="font-mono text-neutral-200 font-medium">{userToDelete.email}</span>
                        </div>
                        <div className="flex justify-between border-b border-neutral-850 pb-2">
                          <span className="text-neutral-400 font-sans">Vai trò chức năng:</span>
                          <span className="font-semibold uppercase tracking-wider text-[#EB0A1E] font-mono">{userToDelete.role}</span>
                        </div>
                        <div className="p-3 bg-red-950/20 border border-red-900/30 rounded-lg text-red-500 leading-relaxed font-sans text-xs mt-2 font-medium">
                          <strong>Cảnh báo:</strong> Thao tác này chỉ xóa quyền truy cập Toyota Hà Đông Photo Gallery. Tài khoản đăng nhập Firebase Authentication nếu cần xóa hoàn toàn sẽ xử lý sau.
                        </div>
                      </div>
                      <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-800 text-xs font-sans">
                        <button
                          onClick={() => {
                            setUserToDelete(null);
                            setShowDeleteConfirm(false);
                          }}
                          className="px-4 py-2 bg-neutral-800 hover:bg-neutral-750 transition-all rounded-lg font-medium cursor-pointer"
                        >
                          Hủy bỏ
                        </button>
                        <button
                          onClick={handleDeleteUser}
                          className="px-4 py-2 bg-[#EB0A1E] hover:bg-red-700 transition-all rounded-lg font-semibold cursor-pointer"
                        >
                          Xác nhận xóa
                        </button>
                      </div>
                    </motion.div>
                  </div>
                )}

                {showResetPasswordConfirm && userToResetPassword && (
                  <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
                    <motion.div
                      initial={{ scale: 0.95, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0.95, opacity: 0 }}
                      className="bg-neutral-900 border border-neutral-800 rounded-xl p-6 max-w-md w-full shadow-2xl space-y-4 text-white"
                    >
                      <div className="flex items-center gap-2.5 text-blue-400 font-bold font-sans text-sm border-b border-neutral-800 pb-3">
                        <Key className="w-5 h-5 text-blue-400 animate-pulse" />
                        Gửi email đặt lại mật khẩu cho tài khoản này?
                      </div>
                      <div className="space-y-3 py-1 text-xs">
                        <div className="flex justify-between border-b border-neutral-850 pb-2">
                          <span className="text-neutral-400 font-sans">Họ tên chuyên viên:</span>
                          <span className="font-semibold text-neutral-200">{userToResetPassword.displayName}</span>
                        </div>
                        <div className="flex justify-between border-b border-neutral-850 pb-2">
                          <span className="text-neutral-400 font-sans">Địa chỉ Email:</span>
                          <span className="font-mono text-neutral-200 font-medium">{userToResetPassword.email}</span>
                        </div>
                      </div>
                      <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-800 text-xs font-sans">
                        <button
                          disabled={isSubmitting}
                          onClick={() => {
                            setUserToResetPassword(null);
                            setShowResetPasswordConfirm(false);
                          }}
                          className="px-4 py-2 bg-neutral-800 hover:bg-neutral-750 transition-all rounded-lg font-medium cursor-pointer"
                        >
                          Hủy bỏ
                        </button>
                        <button
                          disabled={isSubmitting}
                          onClick={() => handleSendResetPassword(userToResetPassword.email)}
                          className="px-4 py-2 bg-[#EB0A1E] hover:bg-[#ff1e32] transition-all rounded-lg font-semibold cursor-pointer"
                        >
                          {isSubmitting ? 'Đăng gửi...' : 'Xác nhận gửi'}
                        </button>
                      </div>
                    </motion.div>
                  </div>
                )}

                {showPermanentDeleteModal && permanentDeleteTarget && (
                  <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/85 backdrop-blur-sm p-4 overflow-y-auto">
                    <motion.div
                      initial={{ scale: 0.95, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0.95, opacity: 0 }}
                      className="bg-neutral-900 border border-neutral-800 rounded-xl p-6 max-w-lg w-full shadow-2xl space-y-5 text-white my-8 font-sans"
                    >
                      <div className="flex items-center gap-2.5 text-[#EB0A1E] font-bold text-sm border-b border-neutral-800 pb-3">
                        <ShieldAlert className="w-5 h-5 text-[#EB0A1E] shrink-0" />
                        Quy trình tiêu hủy & Bảo lưu hồ sơ Chuyên viên
                      </div>

                      {permanentDeleteCheckingStats ? (
                        <div className="py-12 flex flex-col items-center justify-center gap-3 text-xs font-mono text-neutral-400 text-center">
                          <div className="w-6 h-6 border-2 border-t-[#EB0A1E] border-neutral-800 rounded-full animate-spin" />
                          <div>Đang truy vấn hệ thống kiểm kê dữ liệu...</div>
                          <div className="text-[10px] text-neutral-500">Đếm số lượng dữ liệu liên kết của {permanentDeleteTarget.email}</div>
                        </div>
                      ) : (
                        <div className="space-y-4 text-xs">
                          {permanentDeleteStep === 1 ? (
                            <>
                              {/* Warning Details step 1 */}
                              <div className="space-y-2.5 bg-neutral-950/60 p-4 border border-neutral-800/80 rounded-lg">
                                <div className="text-[11px] uppercase tracking-wider text-neutral-400 font-mono font-bold">Hồ sơ chuyên viên bị xóa:</div>
                                <div className="grid grid-cols-2 gap-y-2 text-[11px] pt-1">
                                  <div className="text-neutral-400 font-medium">Địa chỉ Chuyên viên:</div>
                                  <div className="font-mono text-neutral-200 select-all font-semibold">{permanentDeleteTarget.email}</div>
                                  
                                  <div className="text-neutral-400 font-medium">Họ và tên hiển thị:</div>
                                  <div className="font-semibold text-neutral-200">{permanentDeleteTarget.displayName}</div>
                                  
                                  <div className="text-neutral-400 font-medium">Chức vụ / Vai trò:</div>
                                  <div className="font-bold text-[#EB0A1E] uppercase font-mono">{permanentDeleteTarget.role}</div>
                                  
                                  <div className="text-neutral-400 font-medium">Trạng thái hiện tại:</div>
                                  <div>
                                    {permanentDeleteTarget.status === 'active' ? (
                                      <span className="text-emerald-400 font-bold bg-emerald-950/25 px-1.5 py-0.5 rounded border border-emerald-900/30 text-[10px]">HOẠT ĐỘNG</span>
                                    ) : (
                                      <span className="text-neutral-400 font-medium bg-neutral-900 px-1.5 py-0.5 rounded border border-neutral-800 text-[10px]">LOCKED / INACTIVE</span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div className="bg-[#EB0A1E]/5 border border-red-950/40 p-4 rounded-lg space-y-2">
                                <div className="text-neutral-200 font-bold flex items-center gap-1">
                                  📊 Thống kê dữ liệu bảo lưu trên Gallery:
                                </div>
                                <div className="grid grid-cols-3 gap-2 text-center pt-1 font-mono">
                                  <div className="bg-neutral-950/40 p-2 rounded border border-neutral-800">
                                    <div className="text-lg font-bold text-neutral-100">{permanentDeleteStats.imageCount}</div>
                                    <div className="text-[9px] text-neutral-500 font-sans">Hình ảnh</div>
                                  </div>
                                  <div className="bg-neutral-950/40 p-2 rounded border border-neutral-800">
                                    <div className="text-lg font-bold text-neutral-100">{permanentDeleteStats.albumCount}</div>
                                    <div className="text-[9px] text-neutral-500 font-sans">Album</div>
                                  </div>
                                  <div className="bg-neutral-950/40 p-2 rounded border border-neutral-800">
                                    <div className="text-lg font-bold text-neutral-100">{permanentDeleteStats.shareCount}</div>
                                    <div className="text-[9px] text-neutral-500 font-sans">Shared Links</div>
                                  </div>
                                </div>
                              </div>

                              <div className="p-3.5 bg-neutral-950/50 border border-neutral-800 rounded-lg text-neutral-350 leading-relaxed space-y-1.5">
                                <div className="text-[#EB0A1E] font-bold flex items-center gap-1 text-[11px] uppercase font-mono">
                                  ⚠️ CHỈ THỊ BẢO TOÀN DỮ LIỆU:
                                </div>
                                <ul className="list-disc pl-4 space-y-1 text-[11px] text-neutral-400">
                                  <li>Toàn bộ ảnh, album, link chia sẻ do chuyên viên này khởi tạo sẽ được <strong>GIỮ NGUYÊN BẢO TỒN HOÀN TOÀN</strong>.</li>
                                  <li>Dịch vụ Firebase Auth của chuyên viên sẽ bị <strong>TIÊU HỦY HOÀN TOÀN</strong> đảm bảo quyền truy cập bị chấm dứt.</li>
                                  <li>Lưu trữ bản chụp thông tin chuyên viên sang bộ lưu trữ an toàn <code>deletedUsers</code> để phục vụ đối chiếu lịch sử khởi tạo.</li>
                                </ul>
                              </div>

                              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-neutral-800">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowPermanentDeleteModal(false);
                                    setPermanentDeleteTarget(null);
                                  }}
                                  className="px-4 py-2 border border-neutral-800 hover:bg-neutral-850 rounded-lg text-neutral-400 hover:text-white cursor-pointer transition-all"
                                >
                                  Hủy bỏ
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setPermanentDeleteStep(2)}
                                  className="px-4 py-2 bg-[#EB0A1E] hover:bg-[#ff1e32] text-white rounded-lg font-bold flex items-center gap-1 cursor-pointer transition-all"
                                >
                                  Tiếp tục thiết lập (Bước 2)
                                </button>
                              </div>
                            </>
                          ) : (
                            <>
                              {/* Step 2 inputs */}
                              <div className="space-y-4">
                                <div className="p-3 bg-red-955/35 border border-red-900/30 rounded-lg text-red-200 text-[11.5px] leading-relaxed">
                                  <strong>CẢNH BÁO TIÊU HỦY TÀI KHOẢN:</strong> Thao tác này KHÔNG THỂ đảo ngược. Khóa truy cập Firebase và xóa tài khoản vĩnh viễn. Vui lòng nhập đúng địa chỉ email của tài khoản bị xóa để xác nhận hành vi ủy quyền:
                                </div>

                                <div className="space-y-1.5">
                                  <label className="text-[11px] text-neutral-450 font-mono font-bold block uppercase">
                                    Mẫu đối chiếu email chuyên viên:
                                  </label>
                                  <div className="p-2.5 bg-neutral-950 border border-neutral-800 rounded font-mono text-neutral-400 select-all select-none">
                                    {permanentDeleteTarget.email}
                                  </div>
                                </div>

                                <div className="space-y-1.5">
                                  <label className="text-[11px] text-neutral-400 font-bold block bg-neutral-950 px-2.5 py-1.5 rounded-t border-t border-x border-neutral-800 font-mono">
                                    Nhập lại địa chỉ email trên để xác nhận:
                                  </label>
                                  <input
                                    type="email"
                                    value={permanentDeleteConfirmation}
                                    onChange={(e) => setPermanentDeleteConfirmation(e.target.value)}
                                    placeholder="ví dụ: tran.tuan@toyotahadong.com.vn"
                                    className="w-full bg-neutral-950 border border-neutral-800 focus:border-[#EB0A1E] focus:ring-1 focus:ring-[#EB0A1E] rounded-b p-2.5 font-mono text-white placeholder-neutral-700 outline-none text-xs"
                                  />
                                </div>
                              </div>

                              <div className="flex items-center justify-between pt-3 border-t border-neutral-800">
                                <button
                                  type="button"
                                  onClick={() => setPermanentDeleteStep(1)}
                                  className="px-3 py-2 border border-neutral-800 hover:bg-neutral-850 rounded-lg text-neutral-400 hover:text-white cursor-pointer transition-all"
                                >
                                  Quay lại Bước 1
                                </button>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setShowPermanentDeleteModal(false);
                                      setPermanentDeleteTarget(null);
                                    }}
                                    className="px-4 py-2 border border-neutral-800 hover:bg-neutral-850 rounded-lg text-neutral-400 hover:text-white cursor-pointer transition-all"
                                  >
                                    Huỷ bỏ
                                  </button>
                                  <button
                                    type="button"
                                    disabled={
                                      isSubmitting ||
                                      permanentDeleteConfirmation.trim().toLowerCase() !== permanentDeleteTarget.email.trim().toLowerCase()
                                    }
                                    onClick={handlePermanentDeleteAccount}
                                    className="px-4 py-2 bg-[#EB0A1E] hover:bg-[#ff1e32] text-white rounded-lg font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-lg shadow-red-500/10"
                                  >
                                    <UserX className="w-4 h-4 shrink-0" />
                                    {isSubmitting ? 'Đang tiêu hủy hoàn toàn...' : 'XÁC NHẬN TIÊU HỦY'}
                                  </button>
                                </div>
                              </div>
                            </>
                          )}
                        </div>
                      )}
                    </motion.div>
                  </div>
                )}
              </AnimatePresence>
            </div>
          )}

          {/* COMPANIES (ĐƠN VỊ) MANAGEMENT VIEW (Yêu cầu 2: Đơn vị tab) */}
          {activeTab === ('companies' as any) && userRole === 'admin' && (
            <div className="space-y-4 w-full">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-bold text-neutral-200">Quản lý Đơn vị / Công ty (THD, THB, TTBA)</h3>
                  <p className="text-[11px] text-neutral-500 font-sans">
                    Cấu hình thông tin đại lý, địa chỉ, hotline, Zalo và logo hiển thị theo từng đơn vị hoạt động.
                  </p>
                </div>
                {!showCompanyForm && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCompany(null);
                      setCompanyFormCode('');
                      setCompanyFormName('');
                      setCompanyFormFullName('');
                      setCompanyFormAddress('');
                      setCompanyFormLogoUrl('');
                      setCompanyFormHotline('');
                      setCompanyFormZaloUrl('');
                      setCompanyFormStatus('active');
                      setCompanyFormDisplayOrder('1');
                      setCompanyLogoFile(null);
                      setCompanyLogoPath('');
                      setLogoPreviewUrl('');
                      setIsNewCompany(true);
                      setShowCompanyForm(true);
                    }}
                    className="px-4 py-2 bg-[#EB0A1E] hover:bg-red-700 font-extrabold text-xs text-white rounded-xl transition-all cursor-pointer flex items-center gap-2 shadow-sm shrink-0"
                  >
                    <Plus className="w-4 h-4" /> Thêm đơn vị mới
                  </button>
                )}
              </div>

              {/* Company Create & Edit Collapsible Form (Yêu cầu 2) */}
              <AnimatePresence>
                {showCompanyForm && (
                  <motion.div
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="p-5 bg-neutral-950 border border-neutral-800 rounded-xl space-y-4"
                  >
                    <div className="flex items-center justify-between border-b border-neutral-850 pb-2.5">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-red-500 font-mono flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-[#EB0A1E]" />
                        {editingCompany ? `Cập nhật đơn vị: ${editingCompany.code}` : 'Thêm mới đơn vị thành viên'}
                      </h4>
                      <button
                        type="button"
                        onClick={resetAndCloseCompanyForm}
                        className="text-neutral-500 hover:text-white text-xs cursor-pointer"
                      >
                        Hủy bỏ
                      </button>
                    </div>

                    <form onSubmit={handleSaveCompany} className="grid grid-cols-1 md:grid-cols-2 gap-4 text-white">
                      {/* Code */}
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-neutral-400 uppercase font-mono block">Mã đơn vị * (Ví dụ: THD, THB, TTBA)</label>
                        <input
                          type="text"
                          required
                          disabled={!isNewCompany}
                          value={companyFormCode}
                          onChange={(e) => setCompanyFormCode(e.target.value)}
                          placeholder="THD"
                          className="w-full bg-neutral-900 border border-neutral-800 focus:border-[#EB0A1E] focus:ring-1 focus:ring-[#EB0A1E] disabled:opacity-50 disabled:bg-neutral-950 disabled:cursor-not-allowed rounded-lg px-3 py-2 text-xs focus:outline-none transition-all text-white placeholder-neutral-600 font-mono uppercase font-bold"
                        />
                      </div>

                      {/* Display Name */}
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-neutral-400 uppercase font-mono block">Tên viết tắt * (Hiển thị Header/Logo)</label>
                        <input
                          type="text"
                          required
                          value={companyFormName}
                          onChange={(e) => setCompanyFormName(e.target.value)}
                          placeholder="Toyota Hà Đông"
                          className="w-full bg-neutral-900 border border-neutral-800 focus:border-[#EB0A1E] focus:ring-1 focus:ring-[#EB0A1E] rounded-lg px-3 py-2 text-xs focus:outline-none transition-all text-white placeholder-neutral-600 font-bold"
                        />
                      </div>

                      {/* Full Name */}
                      <div className="space-y-1 md:col-span-2">
                        <label className="text-[11px] font-bold text-neutral-400 uppercase font-mono block">Tên đầy đủ pháp nhân (Dùng ở chân trang)</label>
                        <input
                          type="text"
                          value={companyFormFullName}
                          onChange={(e) => setCompanyFormFullName(e.target.value)}
                          placeholder="Công ty TNHH Toyota Hà Đông"
                          className="w-full bg-neutral-900 border border-neutral-800 focus:border-[#EB0A1E] focus:ring-1 focus:ring-[#EB0A1E] rounded-lg px-3 py-2 text-xs focus:outline-none transition-all text-white placeholder-neutral-600"
                        />
                      </div>

                      {/* Address */}
                      <div className="space-y-1 md:col-span-2">
                        <label className="text-[11px] font-bold text-neutral-400 uppercase font-mono block">Địa chỉ trụ sở</label>
                        <input
                          type="text"
                          value={companyFormAddress}
                          onChange={(e) => setCompanyFormAddress(e.target.value)}
                          placeholder="Do Lộ, Yên Nghĩa, Hà Đông, Hà Nội"
                          className="w-full bg-neutral-900 border border-neutral-800 focus:border-[#EB0A1E] focus:ring-1 focus:ring-[#EB0A1E] rounded-lg px-3 py-2 text-xs focus:outline-none transition-all text-white placeholder-neutral-600"
                        />
                      </div>

                      {/* Hotline */}
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-neutral-400 uppercase font-mono block">Hotline liên hệ</label>
                        <input
                          type="text"
                          value={companyFormHotline}
                          onChange={(e) => setCompanyFormHotline(e.target.value)}
                          placeholder="0988776655"
                          className="w-full bg-neutral-900 border border-neutral-800 focus:border-[#EB0A1E] focus:ring-1 focus:ring-[#EB0A1E] rounded-lg px-3 py-2 text-xs focus:outline-none transition-all text-white placeholder-neutral-600 font-mono"
                        />
                      </div>

                      {/* Zalo URL */}
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-neutral-400 uppercase font-mono block">Đường dẫn Zalo đại lý</label>
                        <input
                          type="text"
                          value={companyFormZaloUrl}
                          onChange={(e) => setCompanyFormZaloUrl(e.target.value)}
                          placeholder="https://zalo.me/..."
                          className="w-full bg-neutral-900 border border-neutral-800 focus:border-[#EB0A1E] focus:ring-1 focus:ring-[#EB0A1E] rounded-lg px-3 py-2 text-xs focus:outline-none transition-all text-white placeholder-neutral-600 font-mono"
                        />
                      </div>

                      {/* Logo công ty (Chỉnh lại phần Logo trong Quản trị -> Đơn vị/Công ty) */}
                      <div className="space-y-1.5 md:col-span-2">
                        <label className="text-[11px] font-bold text-neutral-400 uppercase font-mono block">Logo đơn vị * (PNG nền trong suốt, JPG, WEBP, SVG dưới 2MB)</label>
                        
                        <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 flex flex-col sm:flex-row items-center gap-4">
                          <div className="w-24 h-16 bg-neutral-950 rounded border border-neutral-800 flex items-center justify-center p-2 overflow-hidden shrink-0">
                            {logoPreviewUrl ? (
                              <img 
                                src={logoPreviewUrl} 
                                className="max-h-full max-w-full object-contain animate-fade-in" 
                                referrerPolicy="no-referrer" 
                                alt="Logo Preview"
                                onError={(e) => {
                                  (e.target as HTMLImageElement).src = 'https://placehold.co/120x80/0d0d0d/ffffff?text=L%E1%BB%97i+t%E1%BA%A3i';
                                }}
                              />
                            ) : (
                              <span className="text-[10px] text-neutral-500 italic block text-center">Chưa có logo</span>
                            )}
                          </div>

                          <div className="flex flex-col gap-2 w-full text-left">
                            <div className="flex flex-wrap items-center gap-3">
                              <input 
                                type="file" 
                                ref={logoInputRef} 
                                className="hidden" 
                                accept=".png,.jpg,.jpeg,.webp,.svg" 
                                onChange={handleLogoChange} 
                              />
                              <button
                                type="button"
                                disabled={isSubmitting}
                                onClick={() => logoInputRef.current?.click()}
                                className="px-3.5 py-1.5 bg-neutral-850 hover:bg-neutral-750 disabled:opacity-50 text-white border border-neutral-800 hover:border-neutral-700 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 active:scale-95"
                              >
                                {logoPreviewUrl ? "Đổi logo" : "Chọn logo từ máy"}
                              </button>

                              {logoPreviewUrl ? (
                                <button
                                  type="button"
                                  disabled={isSubmitting}
                                  onClick={() => {
                                    setCompanyLogoFile(null);
                                    setCompanyFormLogoUrl('');
                                    if (logoPreviewUrl && logoPreviewUrl.startsWith('blob:')) {
                                      URL.revokeObjectURL(logoPreviewUrl);
                                    }
                                    setLogoPreviewUrl('');
                                    if (logoInputRef.current) logoInputRef.current.value = "";
                                  }}
                                  className="px-3.5 py-1.5 bg-red-950/20 hover:bg-red-950/40 text-red-400 hover:text-red-300 border border-red-900/30 hover:border-red-800 rounded-lg text-xs font-bold transition-all cursor-pointer disabled:opacity-50 active:scale-95"
                                >
                                  Xóa logo
                                </button>
                              ) : null}
                            </div>
                            
                            {logoUploadingMsg ? (
                              <div className="text-[10px] text-red-500 font-sans flex items-center gap-1 animate-pulse font-bold">
                                {logoUploadingMsg}
                              </div>
                            ) : companyLogoFile ? (
                              <div className="text-[10px] text-emerald-400 font-sans font-medium">
                                Sẵn sàng để tải lên: <span className="font-mono text-neutral-300 font-bold">{companyLogoFile.name} ({(companyLogoFile.size / 1024).toFixed(1)} KB)</span>
                              </div>
                            ) : (
                              <div className="text-[10px] text-neutral-500 font-sans">
                                Khuyên chọn PNG nền trong suốt để đảm bảo hiển thị đẹp mắt trên mọi thiết bị.
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Status */}
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-neutral-400 uppercase font-mono block">Trạng thái phát hành</label>
                        <select
                          value={companyFormStatus}
                          onChange={(e) => setCompanyFormStatus(e.target.value as any)}
                          className="w-full bg-neutral-900 border border-neutral-800 focus:border-[#EB0A1E] focus:ring-1 focus:ring-[#EB0A1E] rounded-lg px-3 py-2 text-xs focus:outline-none transition-all text-white"
                        >
                          <option value="active">Active (Cho phép đăng nhập, hiển thị)</option>
                          <option value="inactive">Inactive (Tạm ngưng)</option>
                        </select>
                      </div>

                      {/* Thứ tự */}
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-neutral-400 uppercase font-mono block">Thứ tự hiển thị</label>
                        <input
                          type="number"
                          value={companyFormDisplayOrder}
                          onChange={(e) => setCompanyFormDisplayOrder(e.target.value)}
                          placeholder="1"
                          className="w-full bg-neutral-900 border border-neutral-800 focus:border-[#EB0A1E] focus:ring-1 focus:ring-[#EB0A1E] rounded-lg px-3 py-2 text-xs focus:outline-none transition-all text-white font-mono"
                        />
                      </div>

                      {/* Bottom action bar */}
                      <div className="md:col-span-2 pt-3 flex items-center justify-end gap-3 border-t border-neutral-850">
                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={resetAndCloseCompanyForm}
                          className="px-4 py-2 bg-neutral-800 hover:bg-neutral-750 disabled:opacity-50 rounded-lg text-xs font-bold transition-all text-neutral-300 cursor-pointer"
                        >
                          Hủy bỏ
                        </button>
                        <button
                          type="submit"
                          disabled={isSubmitting}
                          className="px-5 py-2 bg-[#EB0A1E] hover:bg-red-650 text-white rounded-lg text-xs font-bold transition-all shadow-md active:scale-95 disabled:opacity-40 cursor-pointer"
                        >
                          {isSubmitting ? 'Đang lưu...' : 'Lưu thông tin'}
                        </button>
                      </div>
                    </form>
                  </motion.div>
                )}
              </AnimatePresence>

              {companiesLoading ? (
                <div className="p-12 text-center text-neutral-400 text-xs">
                  <div className="w-6 h-6 border-2 border-neutral-700 border-t-red-500 rounded-full animate-spin mx-auto mb-2" />
                  Đang tải danh sách đơn vị...
                </div>
              ) : (
                <div className="bg-neutral-950 border border-neutral-800 rounded-xl overflow-hidden scrollbar-none">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-neutral-900 border-b border-neutral-800 text-neutral-400 font-mono text-[10px] uppercase">
                        <tr>
                          <th className="px-5 py-3">Mã đơn vị</th>
                          <th className="px-5 py-3">Logo</th>
                          <th className="px-5 py-3">Tên hiển thị</th>
                          <th className="px-5 py-3">Tên đầy đủ công ty</th>
                          <th className="px-5 py-3">Hotline</th>
                          <th className="px-5 py-3 text-center">Thứ tự</th>
                          <th className="px-5 py-3">Trạng thái</th>
                          <th className="px-5 py-3 text-center">Hành động</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-850">
                        {companiesList.map((comp) => (
                          <tr key={comp.id} className="hover:bg-neutral-900/40 transition-all text-neutral-250">
                            <td className="px-5 py-3.5 font-mono font-bold text-red-400 text-xs tracking-wider uppercase">
                              {comp.code}
                            </td>
                            <td className="px-5 py-3.5">
                              {comp.logoUrl ? (
                                <img src={comp.logoUrl} alt={comp.name} className="h-6 object-contain bg-white/10 p-0.5 rounded border border-neutral-800 max-w-[80px]" referrerPolicy="no-referrer" />
                              ) : (
                                <span className="text-[10px] text-neutral-500 italic">No logo</span>
                              )}
                            </td>
                            <td className="px-5 py-3.5 font-bold font-sans">
                              {comp.name}
                            </td>
                            <td className="px-5 py-3.5 max-w-xs truncate font-sans text-neutral-400">
                              {comp.fullName}
                            </td>
                            <td className="px-5 py-3.5 font-mono text-neutral-300">
                              {comp.hotline}
                            </td>
                            <td className="px-5 py-3.5 text-center font-mono text-[11px] font-bold text-neutral-400">
                              {comp.displayOrder}
                            </td>
                            <td className="px-5 py-3.5">
                              <span className={`inline-block px-2.5 py-0.5 rounded text-[9px] font-mono font-bold uppercase tracking-wide border ${
                                comp.status === 'active' 
                                  ? 'bg-emerald-950/40 border-emerald-900/30 text-emerald-400' 
                                  : 'bg-neutral-900 border-neutral-800 text-neutral-500'
                              }`}>
                                {comp.status === 'active' ? 'Đang chạy' : 'Tạm dừng'}
                              </span>
                            </td>
                            <td className="px-5 py-3.5 text-center">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingCompany(comp);
                                  setCompanyFormCode(comp.code);
                                  setCompanyFormName(comp.name);
                                  setCompanyFormFullName(comp.fullName);
                                  setCompanyFormAddress(comp.address || '');
                                  setCompanyFormLogoUrl(comp.logoUrl || '');
                                  setCompanyLogoPath(comp.logoPath || '');
                                  setLogoPreviewUrl(comp.logoUrl || '');
                                  setCompanyLogoFile(null);
                                  setCompanyFormHotline(comp.hotline || '');
                                  setCompanyFormZaloUrl(comp.zaloUrl || '');
                                  setCompanyFormStatus(comp.status);
                                  setCompanyFormDisplayOrder(String(comp.displayOrder || '1'));
                                  setIsNewCompany(false);
                                  setShowCompanyForm(true);
                                }}
                                className="p-1.5 bg-neutral-900 hover:bg-[#EB0A1E]/10 text-neutral-400 hover:text-white border border-neutral-800 hover:border-[#EB0A1E]/30 rounded-lg transition-all cursor-pointer inline-flex items-center"
                                title="Sửa thông tin đơn vị"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {companiesList.length === 0 && (
                    <div className="p-8 text-center text-neutral-500 text-xs">
                      Chưa có đơn vị/công ty nào trong hệ thống.
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAGS DICTIONARY MANAGEMENT VIEW */}
          {activeTab === 'tags' && (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-bold text-neutral-200">Quản lý Tags hình ảnh</h3>
                <p className="text-[11px] text-neutral-500 font-sans">
                  Xem danh sách tag toàn hệ thống và thực hiện dỡ bỏ tag thừa/lỗi khỏi toàn bộ hình ảnh liên quan. Việc xóa tag chỉ gỡ liên kết trong ảnh, giữ nguyên file.
                </p>
              </div>

              <div className="bg-neutral-950 border border-neutral-800 rounded-xl overflow-hidden scrollbar-none">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-neutral-900 border-b border-neutral-800 text-neutral-400 font-mono text-[10px] uppercase">
                      <tr>
                        <th className="px-6 py-3">Tên Tag liên kết</th>
                        <th className="px-6 py-3 text-center">Số lượng ảnh đang sử dụng</th>
                        <th className="px-6 py-3 text-center">Hành động</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-850">
                      {tagsWithCount.map((tag) => (
                        <tr key={tag.name} className="hover:bg-neutral-900/40 transition-all">
                          <td className="px-6 py-3 select-none">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-amber-950/40 border border-amber-900/30 text-amber-400 font-bold rounded-lg text-[11px]">
                              <Tag className="w-3 h-3 text-amber-500" />
                              {tag.name}
                            </span>
                          </td>
                          <td className="px-6 py-3 text-center font-mono font-bold text-neutral-300">
                            {tag.count} ảnh
                          </td>
                          <td className="px-6 py-3 text-center">
                            {userRole === 'admin' ? (
                              <button
                                onClick={() => handleInitiateDeleteTag(tag.name)}
                                className="px-3 py-1.5 bg-red-950/30 hover:bg-red-900/40 border border-red-900/30 text-red-400 hover:text-red-350 font-sans font-bold text-[11px] rounded-lg transition-all cursor-pointer flex items-center gap-1.5 mx-auto"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Xóa tag toàn cục
                              </button>
                            ) : (
                              <span className="text-[10px] font-mono text-neutral-500">Chỉ Admin được xóa</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {tagsWithCount.length === 0 && (
                  <div className="p-8 text-center text-neutral-500 text-xs">
                    Chưa có từ khóa tag nào được gán cho hình ảnh hệ thống.
                  </div>
                )}
              </div>
            </div>
          )}

          </div>
        </div>
        <AnimatePresence>
          {toastMessage && (
            <motion.div
              initial={{ opacity: 0, y: 15, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className={`absolute bottom-4 left-4 right-4 z-50 p-3.5 rounded-xl shadow-xl flex items-center gap-2.5 transition-all text-xs font-medium  ${
                toastMessage.type === 'success' 
                  ? 'bg-emerald-900 border border-emerald-700 text-emerald-100' 
                  : 'bg-rose-900 border border-rose-700 text-rose-100'
              }`}
            >
              {toastMessage.type === 'success' ? <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" /> : <AlertCircle className="w-4 h-4 text-rose-300 shrink-0 animate-bounce" />}
              <span className="flex-1 leading-normal">{toastMessage.text}</span>
              <button onClick={() => setToastMessage(null)} className="text-[10px] underline font-bold hover:text-white ml-2">Đóng</button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* COMPREHENSIVE ALBUM DELETION MODAL CONFIRMATION OVERLAY */}
        <AnimatePresence>
          {userRole === 'admin' && albumToDelete && (
            <div className="absolute inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="bg-neutral-900 rounded-2xl p-6 max-w-md w-full border border-neutral-800 shadow-2xl space-y-4 text-left font-sans"
              >
                <div className="w-12 h-12 bg-red-950/40 text-[#EB0A1E] border border-[#EB0A1E]/35 rounded-full flex items-center justify-center">
                  <AlertTriangle className="w-6 h-6 animate-pulse" />
                </div>

                <div className="space-y-1.5">
                  <h4 className="text-base font-extrabold text-white">Xóa album và ảnh liên quan?</h4>
                  <p className="text-xs text-neutral-400 leading-relaxed">
                    Thao tác này sẽ xóa album khỏi hệ thống. Các ảnh chỉ thuộc album này sẽ bị xóa khỏi Firebase Storage và Firestore. Ảnh thuộc nhiều album sẽ chỉ bị gỡ khỏi album này.
                  </p>
                </div>

                {/* Info Container */}
                <div className="bg-neutral-950 p-3.5 border border-neutral-850 rounded-xl space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-neutral-500">Tên album:</span>
                    <span className="font-bold text-neutral-200">{albumToDelete.name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-neutral-500">Dòng xe:</span>
                    <span className="font-semibold text-neutral-300">
                      {vehicles.find(v => v.id === albumToDelete.vehicleId)?.name || albumToDelete.vehicleId}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-neutral-500">Loại album:</span>
                    <span className="font-mono text-neutral-350">
                      {albumToDelete.catalogType === 'car_images' ? 'Ảnh xe' : 'Phụ kiện'}
                    </span>
                  </div>
                  <div className="border-t border-neutral-850 my-1 pt-1.5 flex justify-between text-red-450">
                    <span>Số ảnh chỉ thuộc album này (Sẽ xóa hẳn):</span>
                    <span className="font-mono font-bold">{exclusiveImagesCount} ảnh</span>
                  </div>
                  <div className="flex justify-between text-amber-500">
                    <span>Ảnh thuộc nhiều album (Sẽ gỡ liên kết):</span>
                    <span className="font-mono font-bold">{sharedImagesCount} ảnh</span>
                  </div>
                </div>

                {/* Text confirmation */}
                <div className="space-y-2">
                  <label className="text-[11px] font-bold text-red-500 uppercase block font-mono">
                    Để tiếp tục, hãy nhập chữ "XOA" hoặc "XÓA" vào ô bên dưới:
                  </label>
                  <input
                    type="text"
                    value={deleteAlbumConfirmationInput}
                    onChange={(e) => setDeleteAlbumConfirmationInput(e.target.value)}
                    placeholder="Nhập XOA"
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-red-500 font-mono font-bold text-center tracking-widest uppercase"
                  />
                  {deleteAlbumConfirmationInput.trim() !== '' && (
                    <div className="text-[10px] font-medium leading-none pt-0.5">
                      {canConfirmDeleteAlbum ? (
                        <span className="text-emerald-400 flex items-center gap-1 font-sans animate-fade-in">
                          ● Đã xác định đúng mã, bạn có thể tiếp tục xóa.
                        </span>
                      ) : (
                        <span className="text-amber-500 flex items-center gap-1 font-sans animate-fade-in">
                          ✕ Vui lòng nhập đúng XOA hoặc XÓA để xác nhận.
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex gap-2.5 pt-2">
                  <button
                    onClick={() => {
                      setAlbumToDelete(null);
                      setDeleteAlbumConfirmationInput('');
                    }}
                    disabled={isSubmitting}
                    className="flex-1 py-2.5 rounded-xl text-neutral-400 hover:text-white bg-neutral-800 hover:bg-neutral-750 text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
                  >
                    Hủy bỏ
                  </button>
                  <button
                    onClick={handleExecuteDeleteAlbum}
                    disabled={isSubmitting || !canConfirmDeleteAlbum}
                    className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition-all duration-300 shadow-md cursor-pointer flex items-center justify-center gap-1.5 font-sans ${
                      canConfirmDeleteAlbum
                        ? 'bg-[#EB0A1E] hover:bg-red-650 text-white active:scale-95'
                        : 'bg-neutral-800 text-neutral-600 cursor-not-allowed border border-neutral-850'
                    }`}
                  >
                    {isSubmitting ? (
                      <>
                        <div className="w-3.5 h-3.5 border-2 border-t-transparent border-white rounded-full animate-spin" />
                        Đang xử lý xóa...
                      </>
                    ) : (
                      'Xác nhận xóa thật'
                    )}
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* ALBUM TAG DELETION MODAL CONFIRMATION OVERLAY */}
        <AnimatePresence>
          {tagToDelete && (
            <div className="absolute inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="bg-neutral-900 rounded-2xl p-6 max-w-sm w-full border border-neutral-800 shadow-2xl space-y-4 text-left font-sans"
              >
                <div className="w-12 h-12 bg-amber-950/40 border border-amber-900/30 text-amber-500 rounded-full flex items-center justify-center">
                  <AlertTriangle className="w-6 h-6 text-amber-500" />
                </div>

                <div className="space-y-1.5 font-sans">
                  <h4 className="text-base font-extrabold text-white">Xóa tag này khỏi tất cả ảnh?</h4>
                  <p className="text-xs text-neutral-400 leading-relaxed font-sans">
                    Thao tác này chỉ gỡ tag khỏi ảnh, không xóa ảnh và không xóa file Storage khỏi hệ thống.
                  </p>
                </div>

                <div className="bg-neutral-950 p-3.5 border border-neutral-850 rounded-xl space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-neutral-500">Tên tag:</span>
                    <span className="font-bold text-amber-400">{tagToDelete}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-neutral-500 font-sans">Số ảnh bị ảnh hưởng:</span>
                    <span className="font-mono font-bold text-neutral-200">{affectedImagesCount} ảnh</span>
                  </div>
                </div>

                <div className="flex gap-2.5 pt-2">
                  <button
                    onClick={() => setTagToDelete(null)}
                    disabled={isSubmitting}
                    className="flex-1 py-2 rounded-xl text-neutral-400 hover:text-white bg-neutral-800 hover:bg-neutral-750 text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
                  >
                    Hủy bỏ
                  </button>
                  <button
                    onClick={handleExecuteDeleteTag}
                    disabled={isSubmitting}
                    className="flex-1 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold transition-all shadow-md cursor-pointer flex items-center justify-center gap-1 font-sans"
                  >
                    {isSubmitting ? (
                      <>
                        <div className="w-3.5 h-3.5 border-2 border-t-transparent border-white rounded-full animate-spin" />
                        Đang gỡ...
                      </>
                    ) : (
                      'Xác nhận gỡ tag'
                    )}
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>



        {/* COMPREHENSIVE IMAGE DELETION CONFIRMATION OVERLAY */}
        <AnimatePresence>
          {imageToDelete && (
            <div className="absolute inset-0 z-[70] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="bg-neutral-900 rounded-2xl p-6 max-w-md w-full border border-neutral-800 shadow-2xl space-y-5 text-left font-sans max-h-[90vh] overflow-y-auto"
              >
                <div className="w-12 h-12 bg-rose-950/40 text-[#EB0A1E] border border-rose-900/40 rounded-full flex items-center justify-center">
                  <Trash2 className="w-5 h-5 animate-bounce" />
                </div>

                <div className="space-y-2">
                  <h4 className="text-base font-extrabold text-white font-sans">Bạn có chắc chắn muốn xóa ảnh này không?</h4>
                  <p className="text-xs text-neutral-400 font-sans leading-relaxed">
                    Ảnh và toàn bộ tệp tin ảnh gốc, ảnh thu nhỏ liên quan sẽ bị xóa vĩnh viễn khỏi hệ thống lưu trữ Firestore & Storage. Thao tác này không thể hoàn tác.
                  </p>
                </div>

                <div className="bg-neutral-950 p-4 border border-neutral-850 rounded-xl space-y-4">
                  <div className="flex gap-3">
                    <img 
                      src={imageToDelete.imageUrl} 
                      alt={imageToDelete.title} 
                      className="w-16 h-16 object-cover rounded-lg border border-neutral-800 bg-neutral-900 shrink-0" 
                      referrerPolicy="no-referrer"
                    />
                    <div className="space-y-1 min-w-0">
                      <div className="text-xs font-bold text-neutral-100 truncate">{imageToDelete.title}</div>
                      <div className="text-[11px] text-neutral-400">
                        Xe: <strong className="text-neutral-200">{vehicles.find(v => v.id === imageToDelete.vehicleId)?.name || imageToDelete.vehicleId}</strong>
                      </div>
                      <div className="text-[11px] text-neutral-400">
                        Album: <strong className="text-neutral-200">{albums.find(a => a.id === imageToDelete.albumIds?.[0])?.name || "Chưa phân loại"}</strong>
                      </div>
                    </div>
                  </div>

                  {imageToDelete.tags && imageToDelete.tags.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-neutral-850">
                      <div className="text-[10px] text-neutral-500 font-bold uppercase tracking-wide">Nhãn (Tags):</div>
                      <div className="flex flex-wrap gap-1">
                        {imageToDelete.tags.map((tg, idx) => (
                          <span key={idx} className="px-1.5 py-0.5 rounded bg-neutral-900 text-neutral-400 text-[9px] font-mono border border-neutral-850">
                            #{tg}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setImageToDelete(null)}
                    disabled={isSubmitting}
                    className="flex-1 py-1 px-4 bg-neutral-800 hover:bg-neutral-750 disabled:opacity-50 text-neutral-300 hover:text-white rounded-xl text-xs font-bold transition-all cursor-pointer text-center h-11"
                  >
                    Hủy bỏ
                  </button>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={handleDeleteImage}
                    className="flex-1 py-1 px-4 bg-[#EB0A1E] hover:bg-red-650 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-all shadow-md cursor-pointer flex items-center justify-center gap-1.5 font-sans active:scale-95 text-center h-11"
                  >
                    {isSubmitting ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Đang xóa...
                      </>
                    ) : (
                      'Xác nhận xóa'
                    )}
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* COMPREHENSIVE VEHICLE DELETION MODAL CONFIRMATION OVERLAY */}
        <AnimatePresence>
          {userRole === 'admin' && vehicleToDelete && (
            <div className="absolute inset-x-0 inset-y-0 min-h-screen z-[100] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="bg-neutral-900 rounded-2xl p-6 max-w-md w-full border border-neutral-800 shadow-2xl space-y-4 text-left font-sans"
              >
                <div className="w-12 h-12 bg-red-950/40 text-[#EB0A1E] border border-[#EB0A1E]/35 rounded-full flex items-center justify-center">
                  <AlertTriangle className="w-6 h-6 animate-pulse" />
                </div>

                <div className="space-y-1.5 font-sans">
                  <h4 className="text-base font-extrabold text-white">Xóa dòng xe và toàn bộ dữ liệu?</h4>
                  <p className="text-xs text-neutral-400 leading-relaxed font-sans">
                    Cảnh báo nguy hiểm! Thao tác này sẽ xóa dòng xe, toàn bộ album, toàn bộ ảnh và file ảnh liên quan trên Firebase. Không thể hoàn tác.
                  </p>
                </div>

                {/* Info Container */}
                <div className="bg-neutral-950 p-3.5 border border-neutral-850 rounded-xl space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-neutral-500 font-sans">Tên dòng xe:</span>
                    <span className="font-bold text-neutral-200">{vehicleToDelete.name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-neutral-500 font-sans">ID dòng xe (Slug):</span>
                    <span className="font-semibold text-neutral-300 font-mono">
                      {vehicleToDelete.id}
                    </span>
                  </div>
                  <div className="flex justify-between text-amber-500 font-sans">
                    <span>Số album liên quan:</span>
                    <span className="font-mono font-bold">
                      {albums.filter(a => a.vehicleId === vehicleToDelete.id || (a as any).carModelId === vehicleToDelete.id).length} album
                    </span>
                  </div>
                  <div className="flex justify-between text-red-500 font-sans">
                    <span>Số ảnh liên quan:</span>
                    <span className="font-mono font-bold">
                      {(images || []).filter(img => img.vehicleId === vehicleToDelete.id || (img as any).carModelId === vehicleToDelete.id).length} ảnh
                    </span>
                  </div>
                </div>

                {/* Text confirmation */}
                <div className="space-y-2">
                  <label className="text-[11px] font-bold text-red-500 uppercase block font-mono">
                    Để xác nhận, hãy nhập chữ "XOA" hoặc nhập chính xác tên dòng xe:
                  </label>
                  <input
                    type="text"
                    value={deleteVehicleConfirmationInput}
                    onChange={(e) => setDeleteVehicleConfirmationInput(e.target.value)}
                    placeholder="Nhập XOA hoặc tên dòng xe"
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-red-500 font-mono font-bold text-center tracking-wider"
                  />
                  {deleteVehicleConfirmationInput.trim() !== '' && (
                    <div className="text-[10px] font-medium leading-none pt-0.5">
                      {(deleteVehicleConfirmationInput.trim().toUpperCase() === 'XOA' || deleteVehicleConfirmationInput.trim().toUpperCase() === 'XÓA' || deleteVehicleConfirmationInput.trim() === vehicleToDelete.name) ? (
                        <span className="text-emerald-400 flex items-center gap-1 font-sans animate-fade-in">
                          ● Mã xác nhận hoàn toàn chính xác. Bạn có thể xóa.
                        </span>
                      ) : (
                        <span className="text-amber-500 flex items-center gap-1 font-sans animate-fade-in">
                          ✕ Vui lòng nhập đúng XOA hoặc "{vehicleToDelete.name}".
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex gap-2.5 pt-2">
                  <button
                    onClick={() => {
                      setVehicleToDelete(null);
                      setDeleteVehicleConfirmationInput('');
                    }}
                    disabled={isSubmitting}
                    className="flex-1 py-2.5 rounded-xl text-neutral-400 hover:text-white bg-neutral-800 hover:bg-neutral-750 text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
                  >
                    Hủy bỏ
                  </button>
                  <button
                    onClick={handleExecuteDeleteVehicle}
                    disabled={isSubmitting || !(deleteVehicleConfirmationInput.trim().toUpperCase() === 'XOA' || deleteVehicleConfirmationInput.trim().toUpperCase() === 'XÓA' || deleteVehicleConfirmationInput.trim() === vehicleToDelete.name)}
                    className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition-all duration-300 shadow-md cursor-pointer flex items-center justify-center gap-1.5 font-sans ${
                      (deleteVehicleConfirmationInput.trim().toUpperCase() === 'XOA' || deleteVehicleConfirmationInput.trim().toUpperCase() === 'XÓA' || deleteVehicleConfirmationInput.trim() === vehicleToDelete.name)
                        ? 'bg-[#EB0A1E] hover:bg-red-650 text-white active:scale-95'
                        : 'bg-neutral-850 text-neutral-600 cursor-not-allowed border border-neutral-850'
                    }`}
                  >
                    {isSubmitting ? (
                      <>
                        <div className="w-3.5 h-3.5 border-2 border-t-transparent border-white rounded-full animate-spin" />
                        Đang xóa...
                      </>
                    ) : (
                      'Xác nhận xóa thật'
                    )}
                  </button>
                </div>
              </motion.div>
            </div>
          )}

          {showCleanupModal && (
            <div className="fixed inset-0 z-[160] flex items-center justify-center bg-black/85 backdrop-blur-sm p-4">
              <motion.div
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                className="bg-neutral-900 border border-neutral-800 rounded-xl p-5 max-w-md w-full shadow-2xl space-y-4 text-white font-sans"
              >
                <div className="flex items-center gap-2.5 text-[#EB0A1E] font-bold font-sans text-sm border-b border-neutral-850 pb-3">
                  <Trash2 className="w-5 h-5 font-semibold" />
                  Xử lý dọn dẹp các link chia sẻ hết hạn
                </div>

                <div className="space-y-3.5 text-xs font-sans">
                  {/* Stats Info */}
                  <div className="bg-neutral-950/50 p-3.5 border border-neutral-850 rounded-xl space-y-2">
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-neutral-400">Số lượng link đã hết hạn:</span>
                      <span className="font-mono font-black text-red-500 text-sm">
                        {sharesList.filter(share => {
                          const exp = getDateFromField(share.expiresAt);
                          return exp ? exp.getTime() <= Date.now() : false;
                        }).length} link
                      </span>
                    </div>
                    <div className="text-[10px] text-neutral-550 leading-relaxed pt-1.5 border-t border-neutral-850">
                      Cảnh báo: Thao tác dọn dẹp này chỉ vô hiệu hóa hoặc xóa các liên kết cấu hình chia sẻ trong collection `sharedCollections`. Ảnh gốc trong thư mục Storage hoặc Cơ sở dữ liệu Album sẽ được đảm bảo nguyên vẹn tuyệt đối.
                    </div>
                  </div>

                  {/* Clean Up Option Mode Selector */}
                  <div className="space-y-2">
                    <label className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider font-mono block">Phương án xử lý:</label>
                    <div className="grid grid-cols-1 gap-2">
                      <label className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-all ${
                        cleanOption === 'deactivate' ? 'bg-[#EB0A1E]/5 border-[#EB0A1E]/45' : 'bg-neutral-950/40 border-neutral-850 hover:bg-neutral-900/30'
                      }`}>
                        <input
                          type="radio"
                          name="cleanOption"
                          value="deactivate"
                          checked={cleanOption === 'deactivate'}
                          onChange={() => setCleanOption('deactivate')}
                          className="mt-0.5 accent-[#EB0A1E] cursor-pointer"
                        />
                        <div>
                          <p className="font-semibold text-neutral-200 text-xs">Phương án A (An toàn - Mặc định)</p>
                          <p className="text-[10px] text-neutral-400 mt-0.5 leading-relaxed">Không xóa bản ghi. Chỉ chuyển trạng thái hoạt động về <strong>Tắt (isActive: false)</strong> và lưu trữ dấu vết dọn dẹp.</p>
                        </div>
                      </label>

                      <label className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-all ${
                        cleanOption === 'delete' ? 'bg-[#EB0A1E]/5 border-[#EB0A1E]/45' : 'bg-neutral-950/40 border-neutral-850 hover:bg-neutral-900/30'
                      }`}>
                        <input
                          type="radio"
                          name="cleanOption"
                          value="delete"
                          checked={cleanOption === 'delete'}
                          onChange={() => setCleanOption('delete')}
                          className="mt-0.5 accent-[#EB0A1E] cursor-pointer"
                        />
                        <div>
                          <p className="font-semibold text-neutral-200 text-xs">Phương án B (Xóa vĩnh viễn)</p>
                          <p className="text-[10px] text-neutral-400 mt-0.5 leading-relaxed">Xóa hoàn toàn document liên kết hết hạn ra khỏi Firestore Database (không phục hồi được).</p>
                        </div>
                      </label>
                    </div>
                  </div>
                </div>

                <div className="flex gap-2.5 pt-2 font-sans text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setShowCleanupModal(false)}
                    disabled={isCleaningShares}
                    className="flex-1 py-2.5 rounded-xl text-neutral-400 hover:text-white bg-neutral-800 hover:bg-neutral-750 font-bold transition-all cursor-pointer disabled:opacity-50"
                  >
                    Hủy bỏ
                  </button>
                  <button
                    type="button"
                    onClick={handleCleanupExpiredShares}
                    disabled={isCleaningShares}
                    className="flex-1 py-2.5 bg-[#EB0A1E] hover:bg-red-650 text-white rounded-xl font-bold transition-all duration-300 shadow-md cursor-pointer flex items-center justify-center gap-1.5 active:scale-95 disabled:opacity-50"
                  >
                    {isCleaningShares ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />
                        Đang xử lý...
                      </>
                    ) : (
                      'Xác nhận dọn dẹp'
                    )}
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

      </motion.div>
    </div>
  );
}
