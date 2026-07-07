import React, { useState, useMemo, useEffect } from 'react';
import { ArrowLeft, Search, Grid, Eye, Check, HelpCircle, Layers, Settings2, Plus, LogOut, Trash2, RefreshCw, Menu, X, Share2, Copy } from 'lucide-react';
import { Vehicle, VehicleImage, Album, UserProfile, Company, MAX_DIRECT_SHARE_IMAGES } from '../types';
import { motion, AnimatePresence } from 'motion/react';
import { tokenizeSearchQuery, normalizeSearchText } from './searchUtils';
import { ToyotaHadongLogo } from './Logo';
import { deleteVehicleImage, saveAlbum, fetchVehicles, compressImage, toVietnameseSlug } from '../firebase';
interface CarDetailProps {
  car: Vehicle;
  onBack: () => void;
  onSelectPhoto: (photo: VehicleImage, relatedAlbumName: string, containerPhotosList: VehicleImage[]) => void;
  albums: Album[];
  images: VehicleImage[];
  onOpenAdmin?: () => void;
  onOpenUpload?: (
    vehicleId: string, 
    albumId?: string, 
    catalogType?: 'car_images' | 'accessory_images',
    context?: {
      mode?: string;
      imageType?: string;
      targetVehicleId?: string;
      targetVehicleName?: string;
      targetAlbumId?: string;
      targetAlbumName?: string;
      targetAlbumIds?: string[];
      targetAlbumNames?: string[];
      source?: string;
    }
  ) => void;
  lastUpdatedPhoto?: VehicleImage | null;
  clearLastUpdatedPhoto?: () => void;
  lastUploadResult?: {
    carModelId: string;
    carModelName: string;
    albumId: string;
    albumName: string;
    type: 'car' | 'accessory';
    uploadedPhotoIds: string[];
    uploadedAt: number;
  } | null;
  clearLastUploadResult?: () => void;
  userProfile?: { email: string; displayName: string; role: 'admin' | 'edit' | 'user'; status: 'active' | 'inactive' } | null;
  onLogout: () => void;
  initialAlbumId?: string | null;
  initialTab?: 'vehicle' | 'accessory' | null;
  navigationSource?: 'vehicle_card' | 'search_album' | 'search_image' | 'direct_album' | 'manual' | null;
  onRefresh?: () => Promise<void>;
  triggerToast?: (message: string, type: 'success' | 'info' | 'error') => void;
  isMultiSelectMode?: boolean;
  setIsMultiSelectMode?: (val: boolean) => void;
  selectedPhotoIds?: string[];
  togglePhotoSelection?: (photo: VehicleImage) => void;
  onSelectPhotosBatch?: (photos: VehicleImage[]) => void;
  onDeselectPhotosBatch?: (photoIds: string[]) => void;
  onShareAlbum?: (albumName: string, albumId: string, photos: VehicleImage[], originalCount: number) => void;
  currentCompany?: Company;
}

function removeVietnameseTones(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase();
}

function findDefaultVehicleAlbum(activeAlbums: Album[]): Album | null {
  if (activeAlbums.length === 0) return null;

  // 1. Album có name chính xác là “Ngoại thất” (không phân biệt hoa thường hoặc khoảng trắng thừa)
  const opt1 = activeAlbums.find(a => a.name.trim().toLowerCase() === 'ngoại thất');
  if (opt1) return opt1;

  // 2. Album có slug chứa “ngoai-that”
  const opt2 = activeAlbums.find(a => {
    const slug = toVietnameseSlug(a.name);
    return slug.includes('ngoai-that');
  });
  if (opt2) return opt2;

  // 3. Album có name sau khi bỏ dấu/lowercase chứa “ngoai that”
  const opt3 = activeAlbums.find(a => {
    const noTone = removeVietnameseTones(a.name);
    return noTone.includes('ngoai that');
  });
  if (opt3) return opt3;

  // 4. Album active có displayOrder nhỏ nhất, sau đó là album active đầu tiên
  const sorted = [...activeAlbums].sort((a, b) => {
    const orderA = typeof a.displayOrder === 'number' ? a.displayOrder : Number(a.displayOrder) || 999999;
    const orderB = typeof b.displayOrder === 'number' ? b.displayOrder : Number(b.displayOrder) || 999999;
    return orderA - orderB;
  });
  return sorted[0];
}

type TabType = 'vehicle' | 'accessory';

export default function CarDetail({ 
  car, 
  onBack, 
  onSelectPhoto, 
  albums, 
  images, 
  onOpenAdmin, 
  onOpenUpload,
  lastUpdatedPhoto = null,
  clearLastUpdatedPhoto,
  lastUploadResult = null,
  clearLastUploadResult,
  userProfile,
  onLogout,
  initialAlbumId = null,
  initialTab = 'vehicle',
  navigationSource = null,
  onRefresh,
  triggerToast,
  isMultiSelectMode = false,
  setIsMultiSelectMode,
  selectedPhotoIds = [],
  togglePhotoSelection,
  onSelectPhotosBatch,
  onDeselectPhotosBatch,
  onShareAlbum,
  currentCompany
}: CarDetailProps) {
  const [activeTab, setActiveTab] = useState<TabType>(initialTab || 'vehicle');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedChip, setSelectedChip] = useState('Tất cả');
  const [selectedAlbumId, setSelectedAlbumId] = useState<string | null>(initialAlbumId || null);
  const [lastInitializedCarId, setLastInitializedCarId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [imageToDelete, setImageToDelete] = useState<VehicleImage | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Quick Accessory Album Creation Modal States
  const [showQuickAlbumModal, setShowQuickAlbumModal] = useState(false);
  const [quickAlbumName, setQuickAlbumName] = useState('');
  const [quickAlbumScope, setQuickAlbumScope] = useState<'global' | 'selected_vehicles' | 'vehicle'>('global');
  const [quickAlbumVehicleId, setQuickAlbumVehicleId] = useState('');
  const [quickAlbumVehicleIds, setQuickAlbumVehicleIds] = useState<string[]>([]);
  const [quickAlbumDesc, setQuickAlbumDesc] = useState('');
  const [quickAlbumDisplayOrder, setQuickAlbumDisplayOrder] = useState('1');
  const [isSavingQuickAlbum, setIsSavingQuickAlbum] = useState(false);
  const [allVehiclesList, setAllVehiclesList] = useState<Vehicle[]>([]);
  
  // Cover image states
  const [quickAlbumFile, setQuickAlbumFile] = useState<File | null>(null);
  const [quickAlbumFilePreview, setQuickAlbumFilePreview] = useState<string | null>(null);
  const [isCompressingCover, setIsCompressingCover] = useState(false);

  // Quick Car Album Creation Modal States (Yêu cầu 2)
  const [showQuickCarAlbumModal, setShowQuickCarAlbumModal] = useState(false);
  const [quickCarAlbumName, setQuickCarAlbumName] = useState('');
  const [quickCarAlbumDesc, setQuickCarAlbumDesc] = useState('');
  const [quickCarAlbumDisplayOrder, setQuickCarAlbumDisplayOrder] = useState('1');
  const [isSavingQuickCarAlbum, setIsSavingQuickCarAlbum] = useState(false);

  // Album Sharing Confirmation States (YÊU CẦU 2 & 3)
  const [showAlbumShareLimitConfirm, setShowAlbumShareLimitConfirm] = useState(false);
  const [albumSharePhotosTotalCount, setAlbumSharePhotosTotalCount] = useState(0);
  const [albumPhotosToShare, setAlbumPhotosToShare] = useState<VehicleImage[]>([]);

  const [quickCarAlbumFile, setQuickCarAlbumFile] = useState<File | null>(null);
  const [quickCarAlbumFilePreview, setQuickCarAlbumFilePreview] = useState<string | null>(null);
  const [isCompressingCarCover, setIsCompressingCarCover] = useState(false);

  useEffect(() => {
    if (showQuickAlbumModal) {
      fetchVehicles()
        .then(setAllVehiclesList)
        .catch(err => {
          console.error("Lỗi khi tải danh sách dòng xe:", err);
        });
    }
  }, [showQuickAlbumModal]);

  useEffect(() => {
    return () => {
      if (quickAlbumFilePreview) {
        URL.revokeObjectURL(quickAlbumFilePreview);
      }
    };
  }, [quickAlbumFilePreview]);

  useEffect(() => {
    return () => {
      if (quickCarAlbumFilePreview) {
        URL.revokeObjectURL(quickCarAlbumFilePreview);
      }
    };
  }, [quickCarAlbumFilePreview]);

  const handleOpenQuickAlbumPopup = () => {
    setQuickAlbumName('');
    setQuickAlbumScope('global'); // Mặc định hiển thị ở tất cả dòng xe
    setQuickAlbumVehicleId('');
    setQuickAlbumVehicleIds([car.id]); // Mặc định chọn sẵn dòng xe hiện tại nếu đổi sang "Chọn dòng xe hiển thị"
    setQuickAlbumDesc('');
    setQuickAlbumFile(null);
    setQuickAlbumFilePreview(null);
    setIsCompressingCover(false);
    
    // Auto calculate display order
    let maxOrder = 0;
    accessoryAlbums.forEach(al => {
      const ord = typeof al.displayOrder === 'number' ? al.displayOrder : Number(al.displayOrder) || 0;
      if (ord > maxOrder) maxOrder = ord;
    });
    setQuickAlbumDisplayOrder(String(maxOrder + 1));
    
    setShowQuickAlbumModal(true);
  };

  const handleOpenQuickCarAlbumPopup = () => {
    setQuickCarAlbumName('');
    setQuickCarAlbumDesc('');
    setQuickCarAlbumFile(null);
    setQuickCarAlbumFilePreview(null);
    setIsCompressingCarCover(false);
    
    // Auto calculate display order
    let maxOrder = 0;
    vehicleAlbums.forEach(al => {
      const ord = typeof al.displayOrder === 'number' ? al.displayOrder : Number(al.displayOrder) || 0;
      if (ord > maxOrder) maxOrder = ord;
    });
    setQuickCarAlbumDisplayOrder(String(maxOrder + 1));
    
    setShowQuickCarAlbumModal(true);
  };

  const handleCarCoverFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Validate type
    const validTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (!validTypes.includes(file.type)) {
      if (triggerToast) {
        triggerToast('Định dạng file không hợp lệ. Chỉ chấp nhận JPG, JPEG, PNG, WEBP.', 'error');
      } else {
        alert('Định dạng file không hợp lệ. Chỉ chấp nhận JPG, JPEG, PNG, WEBP.');
      }
      return;
    }

    // Validate size (5MB = 5 * 1024 * 1024)
    if (file.size > 5 * 1024 * 1024) {
      if (triggerToast) {
        triggerToast('Ảnh đại diện quá lớn. Vui lòng chọn ảnh dưới 5MB.', 'error');
      } else {
        alert('Ảnh đại diện quá lớn. Vui lòng chọn ảnh dưới 5MB.');
      }
      return;
    }

    setIsCompressingCarCover(true);
    try {
      if (quickCarAlbumFilePreview) {
        URL.revokeObjectURL(quickCarAlbumFilePreview);
      }
      const previewUrl = URL.createObjectURL(file);
      setQuickCarAlbumFilePreview(previewUrl);
      setQuickCarAlbumFile(file);
    } catch (err) {
      console.error("Lỗi khi xử lý ảnh đại diện album xe:", err);
      if (triggerToast) triggerToast('Không thể tải ảnh đại diện. Vui lòng thử lại.', 'error');
    } finally {
      setIsCompressingCarCover(false);
    }
  };

  const handleRemoveCarCoverFile = () => {
    if (quickCarAlbumFilePreview) {
      URL.revokeObjectURL(quickCarAlbumFilePreview);
    }
    setQuickCarAlbumFile(null);
    setQuickCarAlbumFilePreview(null);
  };

  const handleSaveQuickCarAlbum = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickCarAlbumName.trim()) {
      if (triggerToast) triggerToast('Vui lòng nhập tên album.', 'error');
      return;
    }

    setIsSavingQuickCarAlbum(true);
    try {
      let compressedBlob: Blob | null = null;
      let fileType = '';
      if (quickCarAlbumFile) {
        compressedBlob = await compressImage(quickCarAlbumFile);
        fileType = quickCarAlbumFile.type || 'image/jpeg';
      }

      const generatedId = await saveAlbum({
        vehicleId: car.id, // Theo yêu cầu 2: tự động gán xe hiện tại
        catalogType: 'car_images', // mặc định là album xe
        name: quickCarAlbumName.trim(),
        description: quickCarAlbumDesc.trim(),
        coverImageUrl: '', // Trống ban đầu, gán URL thực tế sau khi upload
        displayOrder: Number(quickCarAlbumDisplayOrder) || 1,
        status: 'active',
        scope: 'vehicle',
        isGlobal: false
      }, false, compressedBlob, fileType);

      if (triggerToast) triggerToast('Đã tạo album ảnh xe mới.', 'success');
      
      // Close modal
      setShowQuickCarAlbumModal(false);

      // Clean preview
      if (quickCarAlbumFilePreview) {
        URL.revokeObjectURL(quickCarAlbumFilePreview);
      }
      setQuickCarAlbumFile(null);
      setQuickCarAlbumFilePreview(null);

      // Refresh data
      if (onRefresh) {
        await onRefresh();
      }

      // Select new album
      if (generatedId) {
        setSelectedAlbumId(generatedId);
      }
    } catch (error: any) {
      console.error("Lỗi khi tạo album xe nhanh:", error);
      if (triggerToast) {
        triggerToast('Không thể tạo album. Vui lòng kiểm tra quyền tài khoản hoặc cấu hình hệ thống.', 'error');
      }
    } finally {
      setIsSavingQuickCarAlbum(false);
    }
  };

  const handleCoverFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Validate type
    const validTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (!validTypes.includes(file.type)) {
      if (triggerToast) {
        triggerToast('Định dạng file không hợp lệ. Chỉ chấp nhận JPG, JPEG, PNG, WEBP.', 'error');
      } else {
        alert('Định dạng file không hợp lệ. Chỉ chấp nhận JPG, JPEG, PNG, WEBP.');
      }
      return;
    }

    // Validate size (5MB = 5 * 1024 * 1024)
    if (file.size > 5 * 1024 * 1024) {
      if (triggerToast) {
        triggerToast('Ảnh đại diện quá lớn. Vui lòng chọn ảnh dưới 5MB.', 'error');
      } else {
        alert('Ảnh đại diện quá lớn. Vui lòng chọn ảnh dưới 5MB.');
      }
      return;
    }

    setIsCompressingCover(true);
    try {
      if (quickAlbumFilePreview) {
        URL.revokeObjectURL(quickAlbumFilePreview);
      }
      const previewUrl = URL.createObjectURL(file);
      setQuickAlbumFilePreview(previewUrl);
      setQuickAlbumFile(file);
    } catch (err) {
      console.error("Lỗi khi xử lý ảnh đại diện:", err);
      if (triggerToast) triggerToast('Không thể tải ảnh đại diện. Vui lòng thử lại.', 'error');
    } finally {
      setIsCompressingCover(false);
    }
  };

  const handleRemoveCoverFile = () => {
    if (quickAlbumFilePreview) {
      URL.revokeObjectURL(quickAlbumFilePreview);
    }
    setQuickAlbumFile(null);
    setQuickAlbumFilePreview(null);
  };

  const handleSaveQuickAlbum = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickAlbumName.trim()) {
      if (triggerToast) triggerToast('Vui lòng nhập tên album.', 'error');
      return;
    }
    const isGlob = quickAlbumScope === 'global';
    if (!isGlob && (!quickAlbumVehicleIds || quickAlbumVehicleIds.length === 0)) {
      if (triggerToast) {
        triggerToast('Vui lòng chọn ít nhất một dòng xe để album hiển thị.', 'error');
      } else {
        alert('Vui lòng chọn ít nhất một dòng xe để album hiển thị.');
      }
      return;
    }

    setIsSavingQuickAlbum(true);
    try {
      let compressedBlob: Blob | null = null;
      let fileType = '';
      if (quickAlbumFile) {
        compressedBlob = await compressImage(quickAlbumFile);
        fileType = quickAlbumFile.type || 'image/jpeg';
      }

      const vehicleIdsVal = isGlob ? [] : quickAlbumVehicleIds;
      const vehicleNamesVal = isGlob ? [] : quickAlbumVehicleIds.map(id => {
        const found = allVehiclesList.find(v => v.id === id);
        return found ? found.name : id;
      });

      const generatedId = await saveAlbum({
        vehicleId: null,
        catalogType: 'accessory_images',
        name: quickAlbumName.trim(),
        description: quickAlbumDesc.trim(),
        coverImageUrl: '', // Trống ban đầu, saveAlbum sẽ upload coverBlob và gán vào nếu có
        displayOrder: Number(quickAlbumDisplayOrder) || 1,
        status: 'active',
        scope: quickAlbumScope,
        isGlobal: isGlob,
        vehicleIds: vehicleIdsVal,
        vehicleNames: vehicleNamesVal
      }, false, compressedBlob, fileType);

      if (triggerToast) triggerToast('Đã tạo album phụ kiện mới.', 'success');
      
      // Close modal
      setShowQuickAlbumModal(false);

      // Clean preview
      if (quickAlbumFilePreview) {
        URL.revokeObjectURL(quickAlbumFilePreview);
      }
      setQuickAlbumFile(null);
      setQuickAlbumFilePreview(null);

      // Refresh data via App.tsx callback
      if (onRefresh) {
        await onRefresh();
      }

      // Automatically select the newly created album
      if (generatedId) {
        setSelectedAlbumId(generatedId);
      }
    } catch (error: any) {
      console.error("Lỗi khi tạo album nhanh:", error);
      if (triggerToast) {
        triggerToast('Không thể tạo album. Vui lòng kiểm tra quyền tài khoản hoặc cấu hình hệ thống.', 'error');
      }
    } finally {
      setIsSavingQuickAlbum(false);
    }
  };

  const showDeleteButton = useMemo(() => {
    return !!(userProfile && (userProfile.role === 'admin' || userProfile.role === 'edit'));
  }, [userProfile]);

  const handleDeleteImageFast = async () => {
    if (!imageToDelete) {
      if (triggerToast) triggerToast("Không tìm thấy tệp tin ảnh để xóa.", "error");
      return;
    }
    
    if (!imageToDelete.id) {
      if (triggerToast) triggerToast("Không tìm thấy ID ảnh để xóa.", "error");
      return;
    }

    setIsDeleting(true);
    try {
      console.log("--- FAST IMAGE DELETION INITIATED FROM CARD ---");
      console.log("Image ID:", imageToDelete.id);
      console.log("Storage Path:", imageToDelete.storagePath);

      const res = await deleteVehicleImage(imageToDelete);
      
      if (res.success) {
        setImageToDelete(null);
        if (triggerToast) {
          if (res.storageErrors && res.storageErrors.length > 0) {
            triggerToast("Đã xóa dữ liệu ảnh. Một số file lưu trữ có thể cần dọn thủ công.", "success");
          } else {
            triggerToast("Đã xóa ảnh thành công.", "success");
          }
        }
        if (onRefresh) {
          await onRefresh();
        }
      } else {
        if (triggerToast) {
          const errMsg = res.error || "Tài khoản không có quyền xóa ảnh.";
          triggerToast(`Tài khoản không có quyền xóa ảnh. ${errMsg}`, "error");
        }
      }
    } catch (error: any) {
      console.error("Fast deletion uncaught exception:", error);
      if (triggerToast) {
        triggerToast(`Không thể xóa ảnh: ${error.message || String(error)}`, "error");
      }
    } finally {
      setIsDeleting(false);
    }
  };

  const isViewingUploadedPhotos = useMemo(() => {
    return !!(
      lastUploadResult && 
      lastUploadResult.carModelId === car.id
    );
  }, [lastUploadResult, car.id]);

  // Synchronize incoming initialTab and initialAlbumId updates
  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
    if (initialAlbumId !== undefined) {
      setSelectedAlbumId(initialAlbumId);
    }
  }, [initialTab, initialAlbumId]);

  // Listen for photo updates to dynamically re-route tab/album filtering
  useEffect(() => {
    if (lastUpdatedPhoto && lastUpdatedPhoto.vehicleId === car.id) {
      console.log("Detecting last updated photo inside CarDetail for dynamic re-routing:", lastUpdatedPhoto);
      const targetTab: TabType = lastUpdatedPhoto.catalogType === 'car_images' ? 'vehicle' : 'accessory';
      const targetAlbumId = lastUpdatedPhoto.albumIds?.[0] || null;

      setActiveTab(targetTab);
      setSelectedAlbumId(targetAlbumId);
      setSelectedChip('Tất cả'); // reset layout tags

      if (clearLastUpdatedPhoto) {
        clearLastUpdatedPhoto();
      }
    }
  }, [lastUpdatedPhoto, car.id, clearLastUpdatedPhoto]);

  // Listen for session upload events to dynamically re-route active tab & album to show uploaded item
  useEffect(() => {
    if (lastUploadResult && lastUploadResult.carModelId === car.id) {
      console.log("Detecting last upload result inside CarDetail for dynamic re-routing:", lastUploadResult);
      const targetTab: TabType = lastUploadResult.type === 'car' ? 'vehicle' : 'accessory';
      const targetAlbumId = lastUploadResult.albumId;

      setActiveTab(targetTab);
      setSelectedAlbumId(targetAlbumId);
      setSelectedChip('Tất cả'); // reset Tag filter to see it clearly
    }
  }, [lastUploadResult, car.id]);

  // Get active lists for this specific vehicle dynamically from flat collections
  const allVehiclePhotos = useMemo(() => {
    return images.filter(img => img.vehicleId === car.id && img.catalogType === 'car_images');
  }, [car.id, images]);

  const allAccessoryPhotos = useMemo(() => {
    return images.filter(img => {
      if (img.catalogType !== 'accessory_images' && img.type !== 'accessory') {
        return false;
      }
      return (
        img.vehicleId === car.id ||
        img.applyToAllVehicles === true ||
        (img.applicableVehicleIds && img.applicableVehicleIds.includes(car.id))
      );
    });
  }, [car.id, images]);

  const vehicleAlbums = useMemo(() => {
    let list = albums.filter(al => {
      const rawType = al.catalogType || (al as any).albumType || (al as any).type || '';
      const isCarImages = 
        rawType === 'car_images' || 
        rawType === 'car' || 
        rawType === 'vehicle' || 
        rawType === 'image';
        
      if (!isCarImages) return false;

      const belongsToVehicle = 
        al.vehicleId === car.id ||
        (al.vehicleIds && al.vehicleIds.includes(car.id)) ||
        (al as any).carModelId === car.id;
        
      return belongsToVehicle;
    });

    if (userProfile?.role === 'user') {
      list = list.filter(album => allVehiclePhotos.some(photo => photo.albumIds && photo.albumIds.includes(album.id)));
    }
    return list;
  }, [car.id, albums, userProfile, allVehiclePhotos]);

  const accessoryAlbums = useMemo(() => {
    let list = albums.filter(al => {
      const rawType = al.catalogType || (al as any).albumType || (al as any).type || '';
      const isAccessory = 
        rawType === 'accessory_images' || 
        rawType === 'accessory' || 
        rawType === 'accessories';
        
      if (!isAccessory) return false;

      const isGlob = al.scope === 'global' || al.isGlobal === true || al.vehicleId === 'global' || !al.vehicleId || al.vehicleId === '';
      const isSelected = (al.scope === 'selected_vehicles' || al.scope === 'vehicle' || !al.scope) && al.vehicleIds && al.vehicleIds.includes(car.id);
      const isOldMatch = al.vehicleId === car.id;
      const isCarModelMatch = (al as any).carModelId === car.id;
      return isGlob || isSelected || isOldMatch || isCarModelMatch;
    });
    if (userProfile?.role === 'user') {
      list = list.filter(album => allAccessoryPhotos.some(photo => photo.albumIds && photo.albumIds.includes(album.id)));
    }
    return list;
  }, [car.id, albums, userProfile, allAccessoryPhotos]);

  const activeTabAlbums = useMemo(() => {
    return activeTab === 'vehicle' ? vehicleAlbums : accessoryAlbums;
  }, [activeTab, vehicleAlbums, accessoryAlbums]);

  // YÊU CẦU 6: Thêm debug tạm thời trong console khi render sidebar
  useEffect(() => {
    console.log("ALBUM SIDEBAR DEBUG", {
      currentVehicleId: car.id,
      activeTab,
      totalAlbums: albums.length,
      filteredAlbums: activeTabAlbums.map(a => ({
        id: a.id,
        name: a.name,
        slug: (a as any).slug,
        albumType: a.catalogType || (a as any).albumType,
        scope: a.scope,
        vehicleId: a.vehicleId,
        vehicleIds: a.vehicleIds,
        status: a.status,
        isActive: (a as any).isActive
      }))
    });
  }, [car.id, activeTab, albums, activeTabAlbums]);

  // Automated Default Album Selector (exterior-first logic with search and target album awareness)
  useEffect(() => {
    if (car.id !== lastInitializedCarId) {
      const activeVehAlbums = vehicleAlbums.filter(al => al.status === 'active');
      
      const isNormalNavigation = 
        navigationSource === 'vehicle_card' || 
        (!initialAlbumId && navigationSource !== 'search_album' && navigationSource !== 'search_image' && navigationSource !== 'direct_album');

      if (isNormalNavigation) {
        if (activeVehAlbums.length > 0) {
          const defaultAlbum = findDefaultVehicleAlbum(activeVehAlbums);
          setActiveTab(initialTab || 'vehicle');
          setSelectedAlbumId(defaultAlbum ? defaultAlbum.id : null);
          setLastInitializedCarId(car.id);
        } else if (albums.length > 0) {
          setActiveTab(initialTab || 'vehicle');
          setSelectedAlbumId(null);
          setLastInitializedCarId(car.id);
        }
      } else {
        // Search results or direct navigation - always open requested target album specifically
        if (albums.length > 0) {
          setActiveTab(initialTab || 'vehicle');
          setSelectedAlbumId(initialAlbumId);
          setLastInitializedCarId(car.id);
        }
      }
    }
  }, [car.id, vehicleAlbums, albums, lastInitializedCarId, initialAlbumId, initialTab, navigationSource]);

  // Current tab photos
  const currentCategoryPhotos = useMemo(() => {
    return activeTab === 'vehicle' ? allVehiclePhotos : allAccessoryPhotos;
  }, [activeTab, allVehiclePhotos, allAccessoryPhotos]);

  // Dynamic filter chips based on actual tags and colors present in currentCategoryPhotos
  const dynamicFilterChips = useMemo(() => {
    const chipsSet = new Set<string>();

    currentCategoryPhotos.forEach(photo => {
      // Add color if it exists
      if (photo.color && photo.color.trim()) {
        chipsSet.add(photo.color.trim());
      }
      // Add tags
      if (photo.tags && Array.isArray(photo.tags)) {
        photo.tags.forEach(tag => {
          if (tag && tag.trim()) {
            chipsSet.add(tag.trim());
          }
        });
      }
    });

    // Keep older key segments if matched
    const legacyChips = ['Ngoại thất', 'Nội thất', 'Bàn giao'];
    legacyChips.forEach(chip => {
      const chipLower = chip.toLowerCase();
      const hasMatch = currentCategoryPhotos.some(photo => {
        if (chipLower === 'ngoại thất' && photo.albumIds.includes(`album-${car.id}-exterior`)) return true;
        if (chipLower === 'nội thất' && photo.albumIds.includes(`album-${car.id}-interior`)) return true;
        if (chipLower === 'bàn giao' && photo.albumIds.includes(`album-${car.id}-handover`)) return true;
        return false;
      });
      if (hasMatch) {
        chipsSet.add(chip);
      }
    });

    return ['Tất cả', ...Array.from(chipsSet)];
  }, [currentCategoryPhotos, car.id]);

  // Execute premium client search/filtering dynamically
  const filteredPhotos = useMemo(() => {
    let result = currentCategoryPhotos;

    // 1. Filter by Selected Album
    if (selectedAlbumId) {
      result = result.filter(p => p.albumIds.includes(selectedAlbumId));
    }

    // 2. Filter by chips (Vehicle photos only, and when no album is specifically isolated)
    if (activeTab === 'vehicle' && selectedChip !== 'Tất cả' && !selectedAlbumId) {
      const chipLower = selectedChip.toLowerCase().trim();
      result = result.filter(photo => {
        // Specific checks for backward compatibility
        if (chipLower === 'ngoại thất' && photo.albumIds.includes(`album-${car.id}-exterior`)) return true;
        if (chipLower === 'nội thất' && photo.albumIds.includes(`album-${car.id}-interior`)) return true;
        if (chipLower === 'bàn giao' && photo.albumIds.includes(`album-${car.id}-handover`)) return true;
        
        // Exact or partial color match
        if (photo.color && photo.color.toLowerCase().trim() === chipLower) return true;

        // Custom tag check
        if (photo.tags && photo.tags.some(t => t.toLowerCase().trim() === chipLower)) return true;
        
        // Tags search for fallback
        return (
          photo.title.toLowerCase().includes(chipLower) ||
          photo.tags.some(t => t.toLowerCase().includes(chipLower))
        );
      });
    }

    // 3. Filter by text search query
    if (searchQuery.trim() !== '') {
      const tokens = tokenizeSearchQuery(searchQuery);
      if (tokens.length > 0) {
        result = result.filter(p => {
          // Find all albums associated with this photo
          const associatedAlbums = albums.filter(al => p.albumIds.includes(al.id));
          const parts = [
            p.title || '',
            (p.tags || []).join(' '),
            p.color || '',
            p.version || '',
            p.note || '',
            p.catalogType === 'car_images' ? 'ảnh xe car' : 'phụ kiện accessory'
          ];
          associatedAlbums.forEach(al => {
            parts.push(al.name || '');
          });
          
          const photoSearchTextNormalized = normalizeSearchText(parts.join(' '));
          
          // Must match ALL tokens
          return tokens.every(tok => photoSearchTextNormalized.includes(tok));
        });
      }
    }

    // 4. Sort control based on album selection
    if (selectedAlbumId) {
      // Sorting for specific album view: displayOrder ASC, then createdAt ASC
      result = [...result].sort((a, b) => {
        const orderA = typeof (a as any).displayOrder === 'number' ? (a as any).displayOrder : Number((a as any).displayOrder) || 999999;
        const orderB = typeof (b as any).displayOrder === 'number' ? (b as any).displayOrder : Number((b as any).displayOrder) || 999999;
        if (orderA !== orderB) {
          return orderA - orderB;
        }
        const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return timeA - timeB; // ASC (stabilize order)
      });
    } else {
      // For "All photos" / Null album: sort by createdAt DESC
      result = [...result].sort((a, b) => {
        const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return timeB - timeA; // DESC (most recent first)
      });

      // Prioritize displaying recently uploaded photos in this session at the top
      if (lastUploadResult && lastUploadResult.carModelId === car.id && lastUploadResult.uploadedPhotoIds && lastUploadResult.uploadedPhotoIds.length > 0) {
        const idsSet = new Set(lastUploadResult.uploadedPhotoIds);
        result = [...result].sort((a, b) => {
          const aIsRecent = idsSet.has(a.id);
          const bIsRecent = idsSet.has(b.id);
          if (aIsRecent && !bIsRecent) return -1;
          if (!aIsRecent && bIsRecent) return 1;
          return 0; // maintain default sorting for the rest
        });
      }
    }

    return result;
  }, [currentCategoryPhotos, activeTab, selectedChip, selectedAlbumId, searchQuery, car.id, albums, lastUploadResult]);

  const handleSelectAll = () => {
    if (onSelectPhotosBatch) {
      onSelectPhotosBatch(filteredPhotos);
    }
  };

  const handleDeselectAll = () => {
    if (onDeselectPhotosBatch) {
      onDeselectPhotosBatch(selectedPhotoIds);
    }
  };

  const handleShareAlbumClick = () => {
    if (!selectedAlbumId) return;

    const activeAlb = (activeTab === 'vehicle' ? vehicleAlbums : accessoryAlbums).find(a => a.id === selectedAlbumId);
    const albumName = activeAlb ? activeAlb.name : 'Album ảnh';

    // Find all images belonging to this album
    const albumPhotos = images.filter(img => img.albumIds && img.albumIds.includes(selectedAlbumId));

    if (albumPhotos.length === 0) {
      if (triggerToast) {
        triggerToast("Album này chưa có ảnh để chia sẻ.", "error");
      } else {
        alert("Album này chưa có ảnh để chia sẻ.");
      }
      return;
    }

    // Sort to ensure a stable, beautiful, and natural flow of images for client sharing
    const sorted = [...albumPhotos].sort((a, b) => {
      const orderA = typeof (a as any).displayOrder === 'number' ? (a as any).displayOrder : (a as any).displayOrder !== undefined && (a as any).displayOrder !== null && !isNaN(Number((a as any).displayOrder)) ? Number((a as any).displayOrder) : NaN;
      const orderB = typeof (b as any).displayOrder === 'number' ? (b as any).displayOrder : (b as any).displayOrder !== undefined && (b as any).displayOrder !== null && !isNaN(Number((b as any).displayOrder)) ? Number((b as any).displayOrder) : NaN;
      
      const hasOrderA = !isNaN(orderA);
      const hasOrderB = !isNaN(orderB);

      if (hasOrderA && hasOrderB) {
        if (orderA !== orderB) return orderA - orderB;
      } else if (hasOrderA) {
        return -1;
      } else if (hasOrderB) {
        return 1;
      }

      const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      if (timeA !== timeB) {
        return timeA - timeB;
      }
      return 0; // fallback to original array order
    });

    const total = sorted.length;
    if (total > 40) {
      setAlbumSharePhotosTotalCount(total);
      setAlbumPhotosToShare(sorted.slice(0, 40));
      setShowAlbumShareLimitConfirm(true);
    } else {
      if (onShareAlbum) {
        onShareAlbum(albumName, selectedAlbumId, sorted, total);
      }
    }
  };

  const handleConfirmAlbumShareLimit = () => {
    setShowAlbumShareLimitConfirm(false);
    if (!selectedAlbumId) return;

    const activeAlb = (activeTab === 'vehicle' ? vehicleAlbums : accessoryAlbums).find(a => a.id === selectedAlbumId);
    const albumName = activeAlb ? activeAlb.name : 'Album ảnh';

    if (onShareAlbum) {
      onShareAlbum(albumName, selectedAlbumId, albumPhotosToShare, albumSharePhotosTotalCount);
    }
  };

  // Request debug logging for administrative content uploading card
  useEffect(() => {
    console.log("=== DEBUG ALBUM UPLOAD CARD ===");
    console.log("currentUser role:", userProfile?.role);
    console.log("canManageContent:", !!(userProfile && (userProfile.role === 'admin' || userProfile.role === 'edit')));
    console.log("selectedVehicleId:", car.id);
    console.log("selectedAlbumId:", selectedAlbumId);
    console.log("filteredPhotos.length:", filteredPhotos.length);
    console.log("upload card rendered:", !!(userProfile && userProfile.role !== 'user'));
  }, [userProfile, car.id, selectedAlbumId, filteredPhotos.length]);

  const statsHeaderLabel = useMemo(() => {
    let label = 'Tất cả ảnh';
    if (selectedAlbumId) {
      const activeAlb = (activeTab === 'vehicle' ? vehicleAlbums : accessoryAlbums).find(a => a.id === selectedAlbumId);
      if (activeAlb) {
        if (activeTab === 'vehicle') {
          label = `Toyota ${car.name} - ${activeAlb.name}`;
        } else {
          label = activeAlb.name;
        }
      } else {
        label = 'Album';
      }
    } else if (activeTab === 'vehicle' && selectedChip !== 'Tất cả') {
      label = selectedChip;
    } else if (activeTab === 'accessory') {
      label = 'Phụ kiện';
    }
    
    return `${label} · ${filteredPhotos.length} ảnh`;
  }, [filteredPhotos.length, selectedAlbumId, activeTab, selectedChip, vehicleAlbums, accessoryAlbums, car.name]);

  return (
    <div id="car-detail-page" className="min-h-screen bg-neutral-50 pb-20">
      
      {/* Mobile-only Sticky Header */}
      <div className="sticky top-0 z-50 bg-white/95 backdrop-blur-md border-b border-neutral-200/80 h-14 px-4 flex items-center justify-between shadow-sm sm:hidden select-none">
        {/* Left: Logo + Title */}
        <button
          type="button"
          onClick={onBack}
          aria-label="Về trang chủ"
          className="flex items-center text-left hover:opacity-85 active:scale-[0.98] transition-all cursor-pointer focus:outline-none shrink-0"
        >
          <ToyotaHadongLogo className="h-6" showText={true} textColor="text-neutral-900" subtextColor="text-neutral-500" companyName={currentCompany?.name} companyLogoUrl={currentCompany?.logoUrl} />
        </button>

        {/* Right: Actions */}
        <div className="flex items-center gap-1.5 relative">
          {userProfile && (
            <span 
              className="text-[8px] font-bold uppercase font-mono tracking-widest leading-none px-2 py-1 rounded text-white select-none mr-1"
              style={{ backgroundColor: userProfile.role === 'admin' ? '#EB0A1E' : userProfile.role === 'edit' ? '#2563EB' : '#4B5563' }}
            >
              {userProfile.role}
            </span>
          )}

          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="flex items-center justify-center w-10 h-10 rounded-xl bg-neutral-100 active:bg-neutral-200 text-neutral-700 transition-all cursor-pointer border border-neutral-200/40 shrink-0"
            aria-label="Mở menu quản lý"
          >
            {mobileMenuOpen ? <X className="w-5 h-5 text-neutral-600" /> : <Menu className="w-5 h-5 text-neutral-600" />}
          </button>

          <AnimatePresence>
            {mobileMenuOpen && (
              <>
                <div 
                  className="fixed inset-0 z-40 bg-transparent" 
                  onClick={() => setMobileMenuOpen(false)} 
                />
                
                <motion.div
                  initial={{ opacity: 0, scale: 0.95, y: -8 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: -8 }}
                  transition={{ duration: 0.15 }}
                  className="absolute right-0 top-12 z-50 w-52 bg-white rounded-2xl border border-neutral-200 shadow-xl overflow-hidden py-1.5 flex flex-col text-left font-sans"
                >
                  <div className="px-3 py-2 border-b border-neutral-100 bg-neutral-50/50 mb-1">
                    <div className="text-[11px] font-bold text-neutral-800 truncate">{userProfile?.displayName}</div>
                    <div className="text-[9px] text-neutral-400 font-mono truncate">{userProfile?.email}</div>
                  </div>

                  {userProfile && userProfile.role !== 'user' && onOpenUpload && (
                    <button
                      onClick={() => {
                        setMobileMenuOpen(false);
                        const catalogType = activeTab === 'vehicle' ? 'car_images' : 'accessory_images';
                        const currentAlbum = selectedAlbumId ? (activeTab === 'vehicle' ? vehicleAlbums : accessoryAlbums).find(a => a.id === selectedAlbumId) : undefined;
                        onOpenUpload(car.id, selectedAlbumId || undefined, catalogType, currentAlbum ? {
                          mode: "album",
                          imageType: currentAlbum.catalogType || (activeTab === 'vehicle' ? "car_images" : "accessory_images"),
                          targetVehicleId: car.id,
                          targetVehicleName: car.name,
                          targetAlbumId: currentAlbum.id,
                          targetAlbumName: currentAlbum.name,
                          targetAlbumIds: [currentAlbum.id],
                          targetAlbumNames: [currentAlbum.name],
                          source: "mobile_user_dropdown"
                        } : undefined);
                      }}
                      className="flex items-center gap-2.5 px-3.5 py-2.5 text-xs text-neutral-700 hover:bg-neutral-50 active:bg-neutral-100 hover:text-[#EB0A1E] font-medium transition-colors w-full text-left cursor-pointer"
                    >
                      <Plus className="w-4 h-4 text-neutral-500" />
                      <span>Upload ảnh mới</span>
                    </button>
                  )}

                  {onOpenAdmin && (
                    <button
                      onClick={() => {
                        setMobileMenuOpen(false);
                        onOpenAdmin();
                      }}
                      className="flex items-center gap-2.5 px-3.5 py-2.5 text-xs text-neutral-700 hover:bg-neutral-50 active:bg-neutral-100 font-medium transition-colors w-full text-left cursor-pointer"
                    >
                      <Settings2 className="w-4 h-4 text-neutral-500" />
                      <span>Quản trị hệ thống</span>
                    </button>
                  )}

                  <button
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onLogout();
                    }}
                    className="flex items-center gap-2.5 px-3.5 py-2.5 text-xs text-rose-600 hover:bg-rose-50 active:bg-rose-100 font-medium transition-colors border-t border-neutral-100 mt-1 w-full text-left cursor-pointer"
                  >
                    <LogOut className="w-4 h-4 text-rose-500" />
                    <span>Đăng xuất</span>
                  </button>
                </motion.div>
              </>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Cover Section */}
      <div className="relative h-[340px] md:h-[420px] w-full overflow-hidden bg-neutral-900">
        <img 
          src={car.coverImageUrl} 
          alt={car.name} 
          className="absolute inset-0 h-full w-full object-cover opacity-75 object-center animate-fade-in"
          referrerPolicy="no-referrer"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-neutral-950 via-neutral-900/40 to-neutral-850/50" />
        
        {/* Mobile Navigation Back Button */}
        <div className="absolute top-3 left-4 z-15 block sm:hidden">
          <button
            onClick={onBack}
            className="flex items-center gap-1 px-3 rounded-lg bg-black/55 hover:bg-black/70 text-white backdrop-blur-md border border-white/10 transition-all cursor-pointer h-9 text-xs font-bold font-sans"
            aria-label="Quay lại danh sách"
          >
            <ArrowLeft className="w-4 h-4 text-[#EB0A1E]" /> 
            <span>Danh sách</span>
          </button>
        </div>

        {/* Floating Top Nav bar inside cover (Desktop only) */}
        <div className="hidden sm:flex absolute top-0 left-0 right-0 p-4 md:p-6 items-center justify-between z-10 select-none">
          <div className="flex items-center gap-3.5">
            <button
              type="button"
              onClick={onBack}
              aria-label="Về trang chủ"
              title="Về trang chủ"
              className="flex items-center text-left hover:opacity-85 active:scale-[0.98] transition-all cursor-pointer p-1.5 -m-1.5 rounded-lg focus:outline-none shrink-0"
            >
              <ToyotaHadongLogo className="h-8 md:h-10" textColor="text-white" subtextColor="text-white/60" companyName={currentCompany?.name} companyLogoUrl={currentCompany?.logoUrl} />
            </button>
            <div className="hidden sm:block w-[1px] h-6 bg-white/20 shrink-0" />
            <button
              id="btn-back-home"
              onClick={onBack}
              className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white backdrop-blur-md border border-white/10 transition-all font-medium text-xs md:text-sm shadow-lg cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-[#EB0A1E]" /> Trở lại danh sách
            </button>
          </div>
          
          <div className="flex items-center gap-2">
            {onOpenUpload && (
              <button
                onClick={() => {
                  const catalogType = activeTab === 'vehicle' ? 'car_images' : 'accessory_images';
                  const currentAlbum = selectedAlbumId ? (activeTab === 'vehicle' ? vehicleAlbums : accessoryAlbums).find(a => a.id === selectedAlbumId) : undefined;
                  onOpenUpload(car.id, selectedAlbumId || undefined, catalogType, currentAlbum ? {
                    mode: "album",
                    imageType: currentAlbum.catalogType || (activeTab === 'vehicle' ? "car_images" : "accessory_images"),
                    targetVehicleId: car.id,
                    targetVehicleName: car.name,
                    targetAlbumId: currentAlbum.id,
                    targetAlbumName: currentAlbum.name,
                    targetAlbumIds: [currentAlbum.id],
                    targetAlbumNames: [currentAlbum.name],
                    source: "desktop_top_nav"
                  } : undefined);
                }}
                className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-full bg-[#EB0A1E] hover:bg-red-600 text-white transition-all cursor-pointer shadow-lg border border-[#EB0A1E] text-[11px]"
              >
                <Plus className="w-3.5 h-3.5" />
                Upload ảnh
              </button>
            )}
            {onOpenAdmin && (
              <button
                onClick={onOpenAdmin}
                className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-full bg-white/10 hover:bg-white/20 text-white backdrop-blur-md border border-white/10 transition-all cursor-pointer shadow-lg hover:text-red-400 text-[11px]"
              >
                Quản trị
              </button>
            )}

            {userProfile ? (
              <div className="flex items-center gap-2.5 border-l border-white/15 pl-3.5">
                <div className="text-right">
                  <div className="text-[11px] font-bold text-white leading-none">{userProfile.displayName}</div>
                  <div className="text-[8px] font-bold uppercase font-mono mt-0.5 tracking-widest leading-none px-1.5 py-0.5 rounded text-white bg-neutral-900 border border-neutral-800 inline-block font-sans" style={{ backgroundColor: userProfile.role === 'admin' ? '#EB0A1E' : userProfile.role === 'edit' ? '#2563EB' : '#4B5563' }}>
                    {userProfile.role}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onLogout}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] border border-white/20 hover:border-[#EB0A1E] text-white/80 hover:text-[#EB0A1E] hover:bg-white/10 rounded-full transition-all cursor-pointer font-bold shrink-0 shadow-lg"
                  title="Đăng xuất"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Đăng xuất</span>
                </button>
              </div>
            ) : (
              <span className="text-xs tracking-widest font-mono font-semibold text-white/80 bg-neutral-950/60 px-3.5 py-1.5 rounded-full border border-white/5 backdrop-blur-sm hidden sm:inline-block">
                TOYOTA DIGITAL RECORD
              </span>
            )}
          </div>
        </div>

        {/* Floating Hero Info details */}
        <div className="absolute bottom-0 left-0 right-0 p-6 md:p-10 text-white max-w-5xl mx-auto">
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
          >
            <div className="flex flex-wrap items-center gap-2 mb-3">
              <span className="px-3 py-1 font-semibold text-xs uppercase tracking-wider bg-[#EB0A1E] text-white rounded">
                Dòng {car.category}
              </span>
              <span className="px-3 py-1 text-xs bg-white/10 text-neutral-200 rounded backdrop-blur-sm font-mono">
                {car.priceRange}
              </span>
            </div>
            
            <h1 className="text-4xl md:text-5xl font-extrabold tracking-tight mb-3">
              {car.name}
            </h1>
            
            <p className="text-sm md:text-base text-neutral-300 max-w-2xl leading-relaxed font-light">
              {car.description}
            </p>
          </motion.div>
        </div>
      </div>

      {/* Main Core Content Controller */}
      <div className="max-w-7xl mx-auto px-4 md:px-8 mt-8">
        
        {/* TAB CONTROLLERS (Vehicle vs Accessories) */}
        <div className="bg-white rounded-xl shadow-sm p-2 flex border border-neutral-200/60 mb-6 max-w-md mx-auto md:mx-0">
          <button
            id="tab-btn-car"
            onClick={() => {
              setActiveTab('vehicle');
              const activeVehAlbums = vehicleAlbums.filter(al => al.status === 'active');
              const defaultAlbum = findDefaultVehicleAlbum(activeVehAlbums);
              setSelectedAlbumId(defaultAlbum ? defaultAlbum.id : null);
            }}
            className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
              activeTab === 'vehicle' 
                ? 'bg-neutral-900 text-white shadow-sm' 
                : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-50'
            }`}
          >
            <Grid className="w-4 h-4" /> Ảnh xe mẫu
          </button>
          
          <button
            id="tab-btn-accessory"
            onClick={() => {
              setActiveTab('accessory');
              setSelectedAlbumId(null);
            }}
            className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
              activeTab === 'accessory' 
                ? 'bg-[#EB0A1E] text-white shadow-sm' 
                : 'text-neutral-600 hover:text-[#EB0A1E] hover:bg-red-50'
            }`}
          >
            <Settings2 className="w-4 h-4" /> Ảnh phụ kiện mẫu
          </button>
        </div>

        <div className="flex flex-col lg:flex-row gap-6 items-start">
          
          {/* LEFT AREA: Filter Sidebar & Album Index list */}
          <div className="w-full lg:w-80 shrink-0 space-y-6">
            
            {/* Search inside model */}
            <div className="bg-white rounded-xl border border-neutral-200 p-5 shadow-sm">
              <h3 className="text-sm font-semibold text-neutral-800 mb-3 flex items-center gap-2">
                <Search className="w-4 h-4 text-[#EB0A1E]" /> Tìm trong xe {car.name}
              </h3>
              <div className="relative">
                <input
                  type="text"
                  placeholder="Màu xe, vô lăng, thảm..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-4 py-2.5 bg-neutral-50 rounded-lg text-sm border border-neutral-200/80 focus:border-[#EB0A1E]/50 focus:outline-none transition-colors"
                />
                <Search className="absolute left-3 top-3.5 w-4 h-4 text-neutral-400" />
              </div>
              {searchQuery && (
                <button 
                  onClick={() => setSearchQuery('')}
                  className="text-xs text-[#EB0A1E] hover:underline mt-2 inline-block cursor-pointer"
                >
                  Xóa từ khóa
                </button>
              )}
            </div>

            {/* Album Index Panel (Only visible on Desktop) */}
            <div className="hidden lg:block bg-white rounded-xl border border-neutral-200 p-5 shadow-sm">
              <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
                <h3 className="text-sm font-bold text-neutral-800 flex items-center gap-2">
                  <Layers className="w-4 h-4 text-neutral-500" /> 
                  {activeTab === 'vehicle' ? 'Danh sách Album' : 'Album Phụ kiện'}
                </h3>
                <div className="flex items-center gap-2">
                  {activeTab === 'accessory' && userProfile && (userProfile.role === 'admin' || userProfile.role === 'edit') && (
                    <button
                      type="button"
                      onClick={handleOpenQuickAlbumPopup}
                      className="text-[11px] font-bold text-[#EB0A1E] bg-red-50 hover:bg-red-100 p-1.5 px-2 rounded-lg border border-red-200/45 transition-all cursor-pointer flex items-center gap-1 select-none"
                    >
                      <Plus className="w-3 h-3" /> Thêm mới album
                    </button>
                  )}
                  {activeTab === 'vehicle' && userProfile && (userProfile.role === 'admin' || userProfile.role === 'edit') && (
                    <button
                      type="button"
                      onClick={handleOpenQuickCarAlbumPopup}
                      className="text-[11px] font-bold text-[#EB0A1E] bg-red-50 hover:bg-red-100 p-1.5 px-2 rounded-lg border border-red-200/45 transition-all cursor-pointer flex items-center gap-1 select-none"
                    >
                      <Plus className="w-3 h-3" /> Thêm album
                    </button>
                  )}
                  {selectedAlbumId && (
                    <button 
                      onClick={() => setSelectedAlbumId(null)}
                      className="text-xs text-[#EB0A1E] hover:underline cursor-pointer"
                    >
                      Xem tất cả
                    </button>
                  )}
                </div>
              </div>

              {/* Scrollable list representation of albums */}
              <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                {activeTab === 'vehicle' ? (
                  vehicleAlbums.length === 0 ? (
                    <div className="text-center py-8 text-xs text-neutral-550 italic font-mono bg-neutral-50 rounded-lg p-4">
                      Chưa có ảnh trong mục này.
                    </div>
                  ) : (
                    vehicleAlbums.map((album) => {
                      const isSelected = selectedAlbumId === album.id;
                      const albumPhotosCount = allVehiclePhotos.filter(p => p.albumIds.includes(album.id)).length;
                      return (
                        <button
                          key={album.id}
                          id={`album-item-${album.id}`}
                          onClick={() => {
                            setSelectedAlbumId(album.id);
                            setSelectedChip('Tất cả');
                          }}
                          className={`w-full flex items-center gap-3 p-2 rounded-lg text-left transition-all border cursor-pointer ${
                            isSelected 
                              ? 'bg-neutral-900 text-white border-neutral-900 shadow-md' 
                              : 'bg-neutral-50 text-neutral-700 hover:bg-neutral-100 border-neutral-200/40'
                          }`}
                        >
                          <img 
                            src={album.coverImageUrl || 'https://images.unsplash.com/photo-1549399542-7e3f8b79c341?q=80&w=120'} 
                            alt={album.name} 
                            className="w-12 h-12 rounded object-cover border border-neutral-200 shrink-0" 
                            referrerPolicy="no-referrer"
                          />
                          <div className="min-w-0 flex-1">
                            <p className={`text-xs font-bold truncate ${isSelected ? 'text-white' : 'text-neutral-800'}`}>
                              {album.name}
                            </p>
                            <p className={`text-[11px] mt-0.5 ${isSelected ? 'text-neutral-400' : 'text-neutral-500'}`}>
                              {albumPhotosCount} hình ảnh
                            </p>
                          </div>
                        </button>
                      );
                    })
                  )
                ) : (
                  accessoryAlbums.length === 0 ? (
                    <div className="text-center py-8 text-xs text-neutral-500 italic bg-neutral-55 rounded-lg p-4 border border-dashed border-neutral-200">
                      Chưa có ảnh phụ kiện cho dòng xe này.
                    </div>
                  ) : (
                    accessoryAlbums.map((album) => {
                      const isSelected = selectedAlbumId === album.id;
                      const albumPhotosCount = allAccessoryPhotos.filter(p => p.albumIds.includes(album.id)).length;
                      
                      let scopeDisplay = '';
                      const isGlobal = album.isGlobal || album.scope === 'global' || album.vehicleId === 'global';
                      if (isGlobal) {
                        scopeDisplay = 'Hiển thị ở tất cả dòng xe';
                      } else if (album.scope === 'selected_vehicles') {
                        const numVehicles = album.vehicleIds?.length || 0;
                        if (numVehicles === 1 && album.vehicleNames && album.vehicleNames[0]) {
                          scopeDisplay = `Hiển thị ở ${album.vehicleNames[0]}`;
                        } else {
                          scopeDisplay = `Hiển thị ở ${numVehicles} dòng xe`;
                        }
                      } else if (album.vehicleId) {
                        scopeDisplay = album.vehicleName ? `Hiển thị ở ${album.vehicleName}` : 'Hiển thị ở 1 dòng xe';
                      } else {
                        scopeDisplay = 'Hiển thị ở tất cả dòng xe';
                      }

                      return (
                        <button
                          key={album.id}
                          id={`album-item-${album.id}`}
                          onClick={() => {
                            setSelectedAlbumId(album.id);
                          }}
                          className={`w-full flex items-center gap-3 p-2 rounded-lg text-left transition-all border cursor-pointer ${
                            isSelected 
                              ? 'bg-red-700 text-white border-red-700 shadow-md' 
                              : 'bg-neutral-50 text-neutral-700 hover:bg-neutral-100 border-neutral-200/40'
                          }`}
                        >
                          <img 
                            src={album.coverImageUrl || 'https://images.unsplash.com/photo-1617788138017-80ad40651399?q=80&w=400'} 
                            alt={album.name} 
                            className="w-12 h-12 rounded object-cover border border-neutral-200 shrink-0" 
                            referrerPolicy="no-referrer"
                          />
                          <div className="min-w-0 flex-1">
                            <p className={`text-xs font-bold truncate ${isSelected ? 'text-white' : 'text-neutral-800'}`}>
                              {album.name}
                            </p>
                            <p className={`text-[11px] mt-0.5 ${isSelected ? 'text-neutral-200' : 'text-neutral-500'}`}>
                              {albumPhotosCount} góc độ lắp đặt
                            </p>
                            <p className={`text-[10px] style-italic mt-0.5 opacity-80 ${isSelected ? 'text-red-100' : 'text-neutral-400'}`}>
                              {scopeDisplay}
                            </p>
                          </div>
                        </button>
                      );
                    })
                  )
                )}
              </div>
            </div>

            {/* Compact Guidelines info */}
            <div className="bg-neutral-900/5 border border-dashed border-neutral-350 rounded-xl p-4 text-neutral-600 shadow-sm">
              <span className="text-[11px] font-bold text-[#EB0A1E] block mb-1 uppercase font-mono tracking-wider">▲ Tư vấn nội bộ</span>
              <p className="text-[11px] leading-relaxed">
                Ảnh dùng cho mục đích tư vấn khách hàng và truyền thông nội bộ {currentCompany?.name || "Toyota Hà Đông"}.
              </p>
            </div>

          </div>

          {/* RIGHT AREA: Filter Chips & Active Gallery Grid */}
          <div className="flex-1 w-full space-y-6">

            {/* Mobile Horizon Album Selector */}
            {(activeTabAlbums.length > 0 || (userProfile && (userProfile.role === 'admin' || userProfile.role === 'edit'))) && (
              <div className="lg:hidden bg-white rounded-xl border border-neutral-200 p-4 shadow-sm space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <p className="text-xs font-bold text-neutral-800 uppercase tracking-wider font-mono">
                    {activeTab === 'vehicle' ? 'Chọn Album xe' : 'Chọn Album phụ kiện'}
                  </p>
                  <div className="flex items-center gap-2">
                    {activeTab === 'accessory' && userProfile && (userProfile.role === 'admin' || userProfile.role === 'edit') && (
                      <button
                        type="button"
                        onClick={handleOpenQuickAlbumPopup}
                        className="text-[11px] font-bold text-[#EB0A1E] bg-red-50 hover:bg-red-100 p-1.5 px-2 rounded-lg border border-red-200/40 transition-all cursor-pointer flex items-center gap-1 select-none"
                      >
                        <Plus className="w-3 h-3" /> Thêm mới album
                      </button>
                    )}
                    {activeTab === 'vehicle' && userProfile && (userProfile.role === 'admin' || userProfile.role === 'edit') && (
                      <button
                        type="button"
                        onClick={handleOpenQuickCarAlbumPopup}
                        className="text-[11px] font-bold text-[#EB0A1E] bg-red-50 hover:bg-red-100 p-1.5 px-2 rounded-lg border border-red-200/40 transition-all cursor-pointer flex items-center gap-1 select-none"
                      >
                        <Plus className="w-3 h-3" /> Thêm album
                      </button>
                    )}
                    {selectedAlbumId && (
                      <button 
                        onClick={() => setSelectedAlbumId(null)}
                        className="text-xs text-[#EB0A1E] font-bold hover:underline cursor-pointer"
                      >
                        Xem tất cả
                      </button>
                    )}
                  </div>
                </div>
                
                {activeTabAlbums.length === 0 ? (
                  <div className="text-center py-5 text-xs text-neutral-500 italic bg-neutral-50 rounded-lg p-3 border border-neutral-150">
                    {activeTab === 'vehicle' ? 'Chưa có album ảnh xe nào. Hãy thêm mới!' : 'Chưa có album phụ kiện nào. Hãy thêm mới album!'}
                  </div>
                ) : (
                  <div className="flex overflow-x-auto gap-2 pb-1.5 scrollbar-none snap-x -mx-1 px-1">
                    <button
                      onClick={() => {
                        setSelectedAlbumId(null);
                        setSelectedChip('Tất cả');
                      }}
                      className={`px-4 py-2 rounded-full text-xs font-bold whitespace-nowrap snap-center cursor-pointer transition-all shrink-0 ${
                        !selectedAlbumId 
                          ? 'bg-[#EB0A1E] text-white shadow-sm shadow-red-200' 
                          : 'bg-neutral-100 hover:bg-neutral-200 text-neutral-700'
                      }`}
                    >
                      Tất cả album
                    </button>
                    {activeTabAlbums.map((album) => {
                      const isSelected = selectedAlbumId === album.id;
                      const count = (activeTab === 'vehicle' ? allVehiclePhotos : allAccessoryPhotos).filter(p => p.albumIds.includes(album.id)).length;
                      return (
                        <button
                          key={album.id}
                          onClick={() => {
                            setSelectedAlbumId(album.id);
                            setSelectedChip('Tất cả');
                          }}
                          className={`px-4 py-2 rounded-full text-xs font-bold whitespace-nowrap snap-center cursor-pointer transition-all shrink-0 ${
                            isSelected 
                              ? 'bg-neutral-900 text-white shadow-sm' 
                              : 'bg-neutral-100 hover:bg-neutral-200 text-neutral-700'
                          }`}
                        >
                          {album.name} ({count})
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
            
            {/* Filter chips bar */}
            {userProfile?.role !== 'user' && activeTab === 'vehicle' && !selectedAlbumId && dynamicFilterChips.length > 1 && (
              <div className="bg-white rounded-xl border border-neutral-200/80 p-4 shadow-sm">
                <p className="text-xs font-semibold text-neutral-750 mb-2.5">Lọc theo tag/màu</p>
                <div className="flex flex-wrap gap-2">
                  {dynamicFilterChips.map(chip => {
                    const isSelected = selectedChip === chip;
                    return (
                      <button
                        key={chip}
                        onClick={() => setSelectedChip(chip)}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-all ${
                          isSelected 
                            ? 'bg-[#EB0A1E] text-white shadow-sm' 
                            : 'bg-neutral-100 hover:bg-neutral-200 text-neutral-700'
                        }`}
                      >
                        {chip}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {isViewingUploadedPhotos && (
              <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-sm animate-fade-in mb-6">
                <div className="flex items-center gap-3">
                  <div className="bg-emerald-500 text-white rounded-full p-1.5 shrink-0 animate-pulse">
                    <Check className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="font-extrabold text-sm text-neutral-900">Đang xem ảnh vừa upload trong album "{lastUploadResult?.albumName || 'Album mới'}"</h4>
                    <p className="text-xs text-emerald-700 mt-0.5">Hệ thống tự động đồng bộ theo dòng xe và ưu tiên đẩy toàn bộ các ảnh vừa tải lên lên đầu danh sách.</p>
                  </div>
                </div>
                <button
                  onClick={() => {
                    setSelectedAlbumId(null);
                    setSelectedChip('Tất cả');
                    setSearchQuery('');
                    if (clearLastUploadResult) {
                      clearLastUploadResult();
                    }
                  }}
                  className="px-3.5 py-2 bg-[#EB0A1E] hover:bg-neutral-900 text-white hover:text-white text-xs font-bold rounded-xl transition-all shadow-sm shrink-0 cursor-pointer"
                >
                  Xóa lọc & Xem tất cả ảnh
                </button>
              </div>
            )}

            {/* Current album description stats banner */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
              <div>
                <h3 className="text-lg font-bold text-neutral-900 flex items-center gap-2">
                  <span>{statsHeaderLabel}</span>
                </h3>
                {selectedAlbumId && (
                  <p className="text-xs text-neutral-500 mt-1 font-mono">
                    Đang xem bộ ảnh album riêng biệt. Bấm <button onClick={() => setSelectedAlbumId(null)} className="text-[#EB0A1E] font-bold hover:underline inline cursor-pointer">vào đây</button> để quay về xem tất cả.
                  </p>
                )}
              </div>
              
              {filteredPhotos.length > 0 && (
                <div className="flex flex-wrap gap-2 items-center">
                  <button
                    type="button"
                    onClick={() => setIsMultiSelectMode?.(!isMultiSelectMode)}
                    className={`px-4 py-2 text-xs font-bold rounded-xl flex items-center gap-2 border transition-all cursor-pointer shrink-0 ${
                      isMultiSelectMode 
                        ? 'bg-neutral-950 text-white border-neutral-900 shadow-md hover:bg-neutral-900'
                        : 'bg-white hover:bg-neutral-50 text-neutral-800 border-neutral-300 shadow-sm'
                    }`}
                  >
                    {isMultiSelectMode ? (
                      <>
                        <X className="w-3.5 h-3.5 text-[#EB0A1E]" /> Thoát chọn
                      </>
                    ) : (
                      <>
                        <Layers className="w-3.5 h-3.5 text-[#EB0A1E]" /> Chọn ảnh chia sẻ
                      </>
                    )}
                  </button>

                  {selectedAlbumId && !isMultiSelectMode && (
                    <button
                      type="button"
                      onClick={handleShareAlbumClick}
                      className="px-4 py-2 text-xs font-black rounded-xl flex items-center gap-2 bg-[#EB0A1E] hover:bg-red-650 text-white border border-[#EB0A1E] transition-all cursor-pointer shrink-0 shadow-md active:scale-95 text-[11px]"
                    >
                      <Share2 className="w-3.5 h-3.5 text-white" /> Chia sẻ album
                    </button>
                  )}

                  {isMultiSelectMode && (
                    <>
                      <button
                        type="button"
                        disabled={filteredPhotos.length === 0}
                        onClick={handleSelectAll}
                        className="px-4 py-2.5 text-xs font-extrabold rounded-xl bg-red-50 hover:bg-red-100 disabled:bg-neutral-100 text-[#EB0A1E] disabled:text-neutral-400 border border-red-200 hover:border-red-300 disabled:border-neutral-200 shadow-sm flex items-center gap-1.5 transition-all cursor-pointer shrink-0 active:scale-95 duration-150"
                      >
                        Chọn tất cả ({Math.min(filteredPhotos.length, MAX_DIRECT_SHARE_IMAGES)})
                      </button>
                      <button
                        type="button"
                        disabled={selectedPhotoIds.length === 0}
                        onClick={handleDeselectAll}
                        className="px-4 py-2.5 text-xs font-semibold rounded-xl bg-white hover:bg-neutral-50 disabled:bg-neutral-50 text-neutral-600 disabled:text-neutral-450 border border-neutral-200 hover:border-neutral-300 disabled:border-neutral-150 shadow-sm flex items-center gap-1.5 transition-all cursor-pointer shrink-0 active:scale-95 duration-150"
                      >
                        <span className="hidden sm:inline">Bỏ chọn tất cả</span>
                        <span className="inline sm:hidden">Bỏ chọn</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Gallery grid of photos */}
            {filteredPhotos.length === 0 && !(userProfile && userProfile.role !== 'user') ? (
              <div className="bg-white border border-neutral-200 rounded-2xl p-12 text-center shadow-sm w-full">
                <HelpCircle className="w-12 h-12 text-neutral-300 mx-auto mb-3" />
                <h4 className="text-base font-bold text-neutral-800">
                  {selectedAlbumId ? (
                    (() => {
                      const album = (activeTab === 'vehicle' ? vehicleAlbums : accessoryAlbums).find(a => a.id === selectedAlbumId);
                      return album ? `Album ${album.name} hiện chưa có ảnh.` : 'Không tìm thấy hình ảnh nào';
                    })()
                  ) : activeTab === 'accessory' ? (
                    'Chưa có ảnh phụ kiện cho dòng xe này.' 
                  ) : (
                    'Không tìm thấy hình ảnh nào'
                  )}
                </h4>
                {activeTab !== 'accessory' && !selectedAlbumId && (
                  <p className="text-xs text-neutral-500 mt-1 max-w-sm mx-auto">
                    Vui lòng gõ lại từ khóa hoặc chuyển đổi mô-đun album để tra cứu đầy đủ.
                  </p>
                )}
                {selectedAlbumId && (
                  <p className="text-xs text-neutral-500 mt-1 max-w-sm mx-auto">
                    Tư vấn bán hàng chưa tải ảnh lên album này cho xe {car.name}.
                  </p>
                )}
                {(searchQuery || selectedChip !== 'Tất cả' || selectedAlbumId) && (
                  <button
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedChip('Tất cả');
                      setSelectedAlbumId(null);
                    }}
                    className="mt-4 px-4 py-2 bg-neutral-950 text-white rounded-lg text-xs font-medium hover:bg-[#EB0A1E] transition-colors cursor-pointer"
                  >
                    Xóa lọc & Xem tất cả ảnh
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredPhotos.map((photo) => {
                  const associatedAlbum = albums.find(al => photo.albumIds && photo.albumIds.includes(al.id));
                  const albumName = associatedAlbum ? associatedAlbum.name : ((photo as any).albumName || 'Chung');
                  const isSelected = selectedPhotoIds.includes(photo.id);

                  const handleCardClick = () => {
                    if (isMultiSelectMode && togglePhotoSelection) {
                      togglePhotoSelection(photo);
                    } else {
                      onSelectPhoto(photo, albumName, filteredPhotos);
                    }
                  };

                  return (
                    <div
                      key={photo.id}
                      onClick={handleCardClick}
                      className={`group relative bg-white border ${
                        isMultiSelectMode 
                          ? isSelected 
                            ? 'border-[#EB0A1E] ring-2 ring-[#EB0A1E]/30 scale-[0.98]'
                            : 'border-neutral-200 opacity-75 hover:opacity-100'
                          : 'border-neutral-200 hover:border-neutral-400 hover:shadow-md'
                      } rounded-xl overflow-hidden shadow-sm transition-all duration-300 flex flex-col justify-between cursor-pointer animate-fade-in`}
                    >
                      {/* Checkbox badge on top-right */}
                      {isMultiSelectMode && (
                        <div className="absolute top-2.5 right-2.5 z-10 select-none">
                          <div className={`w-5 h-5 rounded-full border flex items-center justify-center transition-colors shadow-md ${
                            isSelected 
                              ? 'bg-[#EB0A1E] border-[#EB0A1E] text-white font-bold' 
                              : 'bg-black/50 border-white/60 text-transparent'
                          }`}>
                            {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                          </div>
                        </div>
                      )}

                      {/* Image container frame */}
                      <div className="relative aspect-video w-full bg-neutral-100 overflow-hidden">
                        <img
                          src={photo.thumbnailUrl || photo.imageUrl}
                          alt={photo.title}
                          className={`h-full w-full object-cover transition-transform duration-500 group-hover:scale-105 ${
                            isSelected ? 'opacity-75 scale-[1.01]' : ''
                          }`}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                        />
                        {/* Hover Overlay - Refined design, hidden on mobile */}
                        {!isMultiSelectMode && (
                          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity duration-300 hidden md:flex items-center justify-center pointer-events-none">
                            <span className="px-3 py-1.5 bg-[#EB0A1E] text-white rounded-full shadow-lg transform scale-90 group-hover:scale-100 transition-transform duration-300 font-bold text-[11px] flex items-center gap-1.5">
                              <Eye className="w-3.5 h-3.5" /> Xem lớn
                            </span>
                          </div>
                        )}

                        {/* Top float banner badge for category type */}
                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded text-[9px] bg-neutral-900/80 text-white/90 backdrop-blur-md uppercase tracking-wider font-mono font-semibold">
                          {albumName}
                        </span>
                      </div>

                      {/* Photo details area */}
                      <div className="p-3">
                        <h4 className="text-xs font-bold text-neutral-800 line-clamp-2 leading-snug group-hover:text-[#EB0A1E] transition-colors" title={photo.title}>
                          {photo.title}
                        </h4>
                        
                        {/* Tag list */}
                        <div className="flex flex-wrap gap-1 mt-2 overflow-hidden h-[18px]">
                          {photo.tags.slice(0, 2).map((t, idx) => (
                            <span key={idx} className="text-[10px] text-neutral-400 font-mono">
                              #{t}
                            </span>
                          ))}
                        </div>
                      </div>

                      {/* Card actions */}
                      <div className="px-3 pb-3 border-t border-neutral-50 pt-2 flex items-center justify-between text-neutral-500 h-13 min-h-[52px]">
                        <span 
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectPhoto(photo, albumName, filteredPhotos);
                          }}
                          className="text-[#EB0A1E] text-xs font-bold flex items-center gap-1 hover:underline cursor-pointer shrink-0"
                        >
                          Chi tiết <Eye className="w-3.5 h-3.5" />
                        </span>

                        <div className="flex items-center gap-2 shrink-0">
                          {!showDeleteButton && (
                            <span className="text-[9px] text-neutral-400 font-medium font-mono uppercase hidden sm:inline-block">
                              UHD READY
                            </span>
                          )}

                          {showDeleteButton && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setImageToDelete(photo);
                              }}
                              className="p-2.5 md:p-2 bg-rose-50 hover:bg-rose-100 text-[#EB0A1E] border border-rose-100/40 rounded-lg transition-all duration-200 cursor-pointer shadow-sm flex items-center justify-center min-w-[40px] min-h-[40px] md:min-w-[32px] md:min-h-[32px] hover:scale-105 active:scale-95"
                              title="Xóa ảnh"
                              aria-label="Xóa ảnh"
                              id={`btn-fast-delete-${photo.id}`}
                            >
                              <Trash2 className="w-3.5 h-3.5 md:w-4 md:h-4 text-[#EB0A1E]" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}

                {/* Upload Card for admin and edit roles inside the selected album */}
                {userProfile && userProfile.role !== 'user' && (
                  <button
                    type="button"
                    onClick={() => {
                      if (onOpenUpload) {
                        const catalogType = activeTab === 'vehicle' ? 'car_images' : 'accessory_images';
                        const currentAlbum = selectedAlbumId ? (activeTab === 'vehicle' ? vehicleAlbums : accessoryAlbums).find(a => a.id === selectedAlbumId) : undefined;
                        onOpenUpload(car.id, selectedAlbumId || undefined, catalogType, currentAlbum ? {
                          mode: "album",
                          imageType: currentAlbum.catalogType || (activeTab === 'vehicle' ? "car_images" : "accessory_images"),
                          targetVehicleId: car.id,
                          targetVehicleName: car.name,
                          targetAlbumId: currentAlbum.id,
                          targetAlbumName: currentAlbum.name,
                          targetAlbumIds: [currentAlbum.id],
                          targetAlbumNames: [currentAlbum.name],
                          source: "album_upload_card"
                        } : undefined);
                      }
                    }}
                    id="btn-upload-card-album"
                    className="aspect-video w-full flex flex-col items-center justify-center p-4 border-2 border-dashed border-neutral-200 hover:border-[#EB0A1E] bg-white hover:bg-neutral-50/55 rounded-xl transition-all duration-300 cursor-pointer text-center group min-h-[160px] md:min-h-[180px] h-full space-y-2 select-none animate-fade-in"
                  >
                    <div className="p-3 bg-neutral-50 rounded-full shadow-sm border border-neutral-100 group-hover:scale-110 group-hover:border-red-100 group-hover:bg-red-50/20 transition-all duration-300">
                      <Plus className="w-5 h-5 text-neutral-400 group-hover:text-[#EB0A1E]" />
                    </div>
                    <div className="space-y-0.5">
                      <span className="block text-xs font-bold text-neutral-700 group-hover:text-[#EB0A1E] font-sans">
                        Upload ảnh
                      </span>
                      <span className="block text-[10px] text-neutral-400 font-sans">
                        Thêm ảnh vào album này
                      </span>
                    </div>
                  </button>
                )}
              </div>
            )}

            {/* Collapsible Full Album List for Mobile ONLY */}
            {activeTabAlbums.length > 0 && (
              <div id="collapsible-mobile-albums" className="lg:hidden mt-8 bg-white rounded-2xl border border-neutral-200 p-5 shadow-sm space-y-4">
                <details className="group">
                  <summary className="flex items-center justify-between font-bold text-sm text-neutral-800 cursor-pointer list-none select-none">
                    <span className="flex items-center gap-2">
                      <Layers className="w-4 h-4 text-[#EB0A1E]" />
                      Xem danh sách album đầy đủ ({activeTabAlbums.length})
                    </span>
                    <span className="transition-transform duration-200 group-open:rotate-180 text-neutral-400 text-[10px]">
                      ▼
                    </span>
                  </summary>
                  
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4 pt-4 border-t border-neutral-100">
                    {activeTabAlbums.map((album) => {
                      const isSelected = selectedAlbumId === album.id;
                      const count = (activeTab === 'vehicle' ? allVehiclePhotos : allAccessoryPhotos).filter(p => p.albumIds.includes(album.id)).length;
                      return (
                        <button
                          key={album.id}
                          onClick={() => {
                            setSelectedAlbumId(album.id);
                            setSelectedChip('Tất cả');
                            // Scroll back up comfortably
                            window.scrollTo({ top: 280, behavior: 'smooth' });
                          }}
                          className={`flex items-center gap-3 p-2.5 rounded-xl text-left transition-all border cursor-pointer ${
                            isSelected 
                              ? 'bg-neutral-900 text-white border-neutral-900 shadow-sm' 
                              : 'bg-neutral-50 text-neutral-700 hover:bg-neutral-100 border-neutral-200/50'
                          }`}
                        >
                          <img 
                            src={album.coverImageUrl} 
                            alt={album.name} 
                            className="w-10 h-10 rounded-lg object-cover border border-neutral-200 shrink-0" 
                            referrerPolicy="no-referrer"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold truncate">
                              {album.name}
                            </p>
                            <p className="text-[10px] text-neutral-500 font-mono mt-0.5">
                              {count} hình ảnh
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </details>
              </div>
            )}

          </div>

        </div>

      </div>

      {/* COMPREHENSIVE QUICK IMAGE DELETION CONFIRMATION OVERLAY */}
      <AnimatePresence>
        {imageToDelete && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-neutral-900 rounded-2xl p-6 max-w-md w-full border border-neutral-800 shadow-2xl space-y-5 text-left font-sans max-h-[90vh] overflow-y-auto relative"
            >
              <div className="w-12 h-12 bg-rose-950/40 text-[#EB0A1E] border border-rose-900/40 rounded-full flex items-center justify-center">
                <Trash2 className="w-5 h-5 animate-bounce" />
              </div>

              <div className="space-y-2">
                <h4 className="text-base font-extrabold text-white font-sans">Bạn có chắc chắn muốn xóa ảnh này không?</h4>
                <p className="text-xs text-neutral-400 font-sans leading-relaxed">
                  Tệp tin ảnh gốc và ảnh thu nhỏ sẽ bị xóa vĩnh viễn khỏi hệ thống lưu trữ. Thao tác này không thể hoàn tác.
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
                    <div className="text-xs font-bold text-neutral-100 truncate">{imageToDelete.title || "Chưa đặt tên"}</div>
                    <div className="text-[11px] text-neutral-400">
                      Xe: <strong className="text-neutral-200">{car.name}</strong>
                    </div>
                    <div className="text-[11px] text-neutral-400">
                      Album: <strong className="text-neutral-200">
                        {albums.find(a => imageToDelete.albumIds?.includes(a.id))?.name || "Chưa phân loại"}
                      </strong>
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
                  disabled={isDeleting}
                  className="flex-1 py-1 px-4 bg-neutral-800 hover:bg-neutral-750 disabled:opacity-50 text-neutral-300 hover:text-white rounded-xl text-xs font-bold transition-all cursor-pointer text-center h-11"
                >
                  Hủy bỏ
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={handleDeleteImageFast}
                  className="flex-1 py-1 px-4 bg-[#EB0A1E] hover:bg-red-650 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-all shadow-md cursor-pointer flex items-center justify-center gap-1.5 font-sans active:scale-95 text-center h-11"
                >
                  {isDeleting ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Đang xóa...
                    </>
                  ) : (
                    'Xóa ảnh'
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* QUICK ACCESSORY ALBUM CREATION MODAL */}
      <AnimatePresence>
        {showQuickAlbumModal && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white rounded-2xl max-w-lg w-full border border-neutral-200 shadow-2xl overflow-hidden text-left flex flex-col max-h-[90vh]"
            >
              {/* Modal Header */}
              <div className="bg-neutral-900 px-6 py-4 flex items-center justify-between text-white shrink-0">
                <div className="flex items-center gap-2">
                  <span className="text-xl">📁</span>
                  <div>
                    <h3 className="text-sm font-bold tracking-tight">Thêm album phụ kiện</h3>
                    <p className="text-[10px] text-neutral-400 font-mono">Tạo nhanh nhóm phụ kiện</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowQuickAlbumModal(false)}
                  className="p-1 rounded-full hover:bg-neutral-800 transition-colors text-neutral-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Form wrapping scrollable body and sticky footer */}
              <form onSubmit={handleSaveQuickAlbum} className="flex flex-col flex-1 overflow-hidden">
                {/* Scrollable Form Body */}
                <div className="p-6 space-y-4 text-neutral-800 overflow-y-auto flex-1">
                  {/* Tên album */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-neutral-400 uppercase font-mono tracking-wide block">Tên album phụ kiện *</label>
                    <input
                      type="text"
                      required
                      value={quickAlbumName}
                      onChange={(e) => setQuickAlbumName(e.target.value)}
                      placeholder="ví dụ: Camera hành trình, Thảm sàn 3D, Dán phim cách nhiệt..."
                      className="w-full bg-neutral-50 border border-neutral-200 rounded-lg px-3 py-2 text-xs focus:border-[#EB0A1E] focus:outline-none focus:bg-white transition-colors text-neutral-800"
                    />
                  </div>

                  {/* Phạm vi Album */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-neutral-400 uppercase font-mono tracking-wide block">Phạm vi album *</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setQuickAlbumScope('global');
                        }}
                        className={`py-2 px-3 text-xs font-bold rounded-lg border transition-all text-center cursor-pointer ${
                          quickAlbumScope === 'global'
                            ? 'bg-[#EB0A1E] text-white border-[#EB0A1E] shadow-sm'
                            : 'bg-neutral-50 hover:bg-neutral-100 text-neutral-700 border-neutral-200'
                        }`}
                      >
                        🌍 Hiển thị ở tất cả dòng xe
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setQuickAlbumScope('selected_vehicles');
                          if (quickAlbumVehicleIds.length === 0) {
                            setQuickAlbumVehicleIds([car.id]);
                          }
                        }}
                        className={`py-2 px-3 text-xs font-bold rounded-lg border transition-all text-center cursor-pointer ${
                          quickAlbumScope === 'selected_vehicles'
                            ? 'bg-[#EB0A1E] text-white border-[#EB0A1E] shadow-sm'
                            : 'bg-neutral-50 hover:bg-neutral-100 text-neutral-700 border-neutral-200'
                        }`}
                      >
                        🚗 Chọn dòng xe hiển thị
                      </button>
                    </div>
                  </div>

                  {/* Dòng xe hiển thị (Hiển thị nếu scope === 'selected_vehicles') */}
                  {quickAlbumScope === 'selected_vehicles' && (
                    <div className="space-y-2 bg-red-50/20 p-4 rounded-xl border border-red-100">
                      <div className="flex items-center justify-between">
                        <label className="text-[10px] font-bold text-neutral-500 uppercase font-mono tracking-wide">
                          Dòng xe hiển thị *
                        </label>
                        <div className="flex gap-2 text-[10px]">
                          <button
                            type="button"
                            onClick={() => setQuickAlbumVehicleIds(allVehiclesList.map(v => v.id))}
                            className="font-medium text-red-600 hover:underline cursor-pointer"
                          >
                            Chọn tất cả
                          </button>
                          <span className="text-neutral-300">|</span>
                          <button
                            type="button"
                            onClick={() => setQuickAlbumVehicleIds([])}
                            className="font-medium text-neutral-500 hover:underline cursor-pointer"
                          >
                            Bỏ chọn tất cả
                          </button>
                        </div>
                      </div>
                      
                      <div className="grid grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
                        {allVehiclesList.map(v => {
                          const isChecked = quickAlbumVehicleIds.includes(v.id);
                          return (
                            <button
                              key={v.id}
                              type="button"
                              onClick={() => {
                                if (isChecked) {
                                  setQuickAlbumVehicleIds(quickAlbumVehicleIds.filter(id => id !== v.id));
                                } else {
                                  setQuickAlbumVehicleIds([...quickAlbumVehicleIds, v.id]);
                                }
                              }}
                              className={`flex items-center justify-between p-2 rounded-lg border text-left transition-all ${
                                isChecked
                                  ? 'bg-red-50 border-red-300 text-red-700 font-medium ring-1 ring-red-300/30'
                                  : 'bg-white border-neutral-200 text-neutral-700 hover:bg-neutral-50'
                              }`}
                            >
                              <span className="text-[11px] truncate">{v.name}</span>
                              <div className={`w-3.5 h-3.5 rounded flex items-center justify-center border transition-all ${
                                isChecked
                                  ? 'bg-[#EB0A1E] border-[#EB0A1E] text-white'
                                  : 'border-neutral-350 bg-white'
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
                      {quickAlbumVehicleIds.length === 0 && (
                        <p className="text-[10px] text-red-500 font-medium font-semibold animate-pulse">Vui lòng chọn ít nhất một dòng xe để album hiển thị.</p>
                      )}
                    </div>
                  )}

                  {/* Ảnh đại diện album */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-neutral-400 uppercase font-mono tracking-wide block">Ảnh đại diện album (Không bắt buộc)</label>
                    <div className="flex gap-3 p-3 bg-neutral-50 rounded-xl border border-neutral-200">
                      {/* Preview box */}
                      <div className="relative w-16 h-16 bg-neutral-200 border border-neutral-300 rounded-lg overflow-hidden flex items-center justify-center shrink-0">
                        {quickAlbumFilePreview ? (
                          <img 
                            src={quickAlbumFilePreview} 
                            alt="Ảnh đại diện album preview" 
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="text-center text-neutral-400 select-none">
                            <span className="block text-xl">🖼️</span>
                            <span className="text-[8px] block font-semibold mt-0.5 uppercase tracking-wide">Trống</span>
                          </div>
                        )}
                      </div>

                      {/* Choose/Actions */}
                      <div className="flex-1 flex flex-col justify-between">
                        <p className="text-[10px] text-neutral-500 leading-tight">
                          Chấp nhận JPG, PNG, WEBP. Dung lượng dưới 5MB. Nhấp chọn bên dưới để chọn file.
                        </p>
                        
                        <div className="flex items-center gap-1.5 mt-2">
                          <label className="cursor-pointer bg-neutral-900 hover:bg-neutral-800 disabled:opacity-50 text-white rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-all shadow-sm select-none inline-flex items-center gap-1">
                            {isCompressingCover ? '⏳ Đang tải...' : '📁 Chọn ảnh đại diện'}
                            <input 
                              type="file"
                              accept="image/jpeg,image/jpg,image/png,image/webp"
                              onChange={handleCoverFileChange}
                              disabled={isCompressingCover || isSavingQuickAlbum}
                              className="hidden"
                            />
                          </label>
                          {quickAlbumFilePreview && (
                            <button
                              type="button"
                              onClick={handleRemoveCoverFile}
                              disabled={isSavingQuickAlbum}
                              className="bg-red-50 hover:bg-red-100 disabled:opacity-50 text-[#EB0A1E] border border-red-250 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-all select-none flex items-center gap-1 cursor-pointer"
                            >
                              Xóa ảnh
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Mô tả album */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-neutral-400 uppercase font-mono tracking-wide block">Mô tả album (Không bắt buộc)</label>
                    <textarea
                      value={quickAlbumDesc}
                      onChange={(e) => setQuickAlbumDesc(e.target.value)}
                      placeholder="Giới thiệu nhanh về nhóm phụ kiện này..."
                      rows={2}
                      className="w-full bg-neutral-50 border border-neutral-200 rounded-lg px-3 py-2 text-xs focus:border-[#EB0A1E] focus:outline-none focus:bg-white transition-colors text-neutral-800 resize-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    {/* Thứ tự hiển thị */}
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-neutral-400 uppercase font-mono tracking-wide block">Thứ tự hiển thị*</label>
                      <input
                        type="number"
                        required
                        value={quickAlbumDisplayOrder}
                        onChange={(e) => setQuickAlbumDisplayOrder(e.target.value)}
                        className="w-full bg-neutral-50 border border-neutral-200 rounded-lg px-3 py-2 text-xs focus:border-[#EB0A1E] focus:outline-none text-neutral-800"
                      />
                    </div>

                    {/* Trạng thái */}
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-neutral-400 uppercase font-mono tracking-wide block">Trạng thái</label>
                      <div className="w-full bg-neutral-100 border border-neutral-200 text-neutral-500 rounded-lg px-3 py-2 text-xs font-semibold select-none flex items-center h-[34px]">
                        🟢 Active (Đang hoạt động)
                      </div>
                    </div>
                  </div>
                </div>

                {/* Footer fixed at absolute bottom */}
                <div className="flex gap-3 p-6 border-t border-neutral-100 bg-neutral-50 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowQuickAlbumModal(false)}
                    disabled={isSavingQuickAlbum || isCompressingCover}
                    className="flex-1 py-2.5 px-4 bg-neutral-100 hover:bg-neutral-200 disabled:opacity-50 text-neutral-700 rounded-xl text-xs font-bold transition-all cursor-pointer text-center"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingQuickAlbum || isCompressingCover}
                    className="flex-1 py-2.5 px-4 bg-[#EB0A1E] hover:bg-red-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-all shadow-md cursor-pointer flex items-center justify-center gap-1.5 active:scale-95"
                  >
                    {isSavingQuickAlbum ? (
                      <>
                        <RefreshCw className="w-3 animate-spin" /> Đang lưu...
                      </>
                    ) : isCompressingCover ? (
                      <>
                        <RefreshCw className="w-3 animate-spin" /> Đang nén ảnh...
                      </>
                    ) : (
                      'Lưu album'
                    )}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* QUICK CAR ALBUM CREATION MODAL (Yêu cầu 2) */}
      <AnimatePresence>
        {showQuickCarAlbumModal && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white rounded-2xl max-w-lg w-full border border-neutral-200 shadow-2xl overflow-hidden text-left flex flex-col max-h-[90vh]"
            >
              {/* Modal Header */}
              <div className="bg-neutral-900 px-6 py-4 flex items-center justify-between text-white shrink-0">
                <div className="flex items-center gap-2">
                  <span className="text-xl">🚗</span>
                  <div>
                    <h3 className="text-sm font-bold tracking-tight">Thêm album ảnh xe mẫu</h3>
                    <p className="text-[10px] text-neutral-400 font-mono">Tạo album ảnh xe cho dòng {car.name}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowQuickCarAlbumModal(false)}
                  className="p-1 rounded-full hover:bg-neutral-800 transition-colors text-neutral-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Form wrapping scrollable body and sticky footer */}
              <form onSubmit={handleSaveQuickCarAlbum} className="flex flex-col flex-1 overflow-hidden">
                {/* Scrollable Form Body */}
                <div className="p-6 space-y-4 text-neutral-800 overflow-y-auto flex-1">
                  
                  {/* Tên album */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-neutral-400 uppercase font-mono tracking-wide block">Tên album ảnh xe *</label>
                    <input
                      type="text"
                      required
                      value={quickCarAlbumName}
                      onChange={(e) => setQuickCarAlbumName(e.target.value)}
                      placeholder="ví dụ: Ngoại thất, Nội thất sáng, Chi tiết Option..."
                      className="w-full bg-neutral-50 border border-neutral-200 rounded-lg px-3 py-2 text-xs focus:border-[#EB0A1E] focus:outline-none focus:bg-white transition-colors text-neutral-800"
                    />
                  </div>

                  {/* Dòng xe liên kết mặc định */}
                  <div className="space-y-1 bg-neutral-50 p-3 rounded-lg border border-neutral-250">
                    <label className="text-[10px] font-bold text-neutral-400 uppercase font-mono tracking-wide block">Dòng xe liên kết</label>
                    <p className="text-xs font-bold text-neutral-850">{car.name} ({car.id})</p>
                    <p className="text-[9px] text-neutral-500 mt-1">Hệ thống tự động liên kết album này vào dòng xe hiện tại.</p>
                  </div>

                  {/* Ảnh đại diện album */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-neutral-400 uppercase font-mono tracking-wide block">Ảnh đại diện album (Không bắt buộc)</label>
                    <div className="flex gap-3 p-3 bg-neutral-50 rounded-xl border border-neutral-200">
                      {/* Preview box */}
                      <div className="relative w-16 h-16 bg-neutral-200 border border-neutral-300 rounded-lg overflow-hidden flex items-center justify-center shrink-0">
                        {quickCarAlbumFilePreview ? (
                          <img 
                            src={quickCarAlbumFilePreview} 
                            alt="Ảnh đại diện album preview" 
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="text-center text-neutral-400 select-none">
                            <span className="block text-xl">🖼️</span>
                            <span className="text-[8px] block font-semibold mt-0.5 uppercase tracking-wide">Trống</span>
                          </div>
                        )}
                      </div>

                      {/* Choose/Actions */}
                      <div className="flex-1 flex flex-col justify-between">
                        <p className="text-[10px] text-[#555] leading-tight">
                          Chấp nhận JPG, PNG, WEBP. Dung lượng dưới 5MB. Nhấp chọn bên dưới để chọn file.
                        </p>
                        
                        <div className="flex items-center gap-1.5 mt-2">
                          <label className="cursor-pointer bg-neutral-950 hover:bg-neutral-850 disabled:opacity-50 text-white rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-all shadow-sm select-none inline-flex items-center gap-1">
                            {isCompressingCarCover ? '⏳ Đang tải...' : '📁 Chọn ảnh đại diện'}
                            <input 
                              type="file"
                              accept="image/jpeg,image/jpg,image/png,image/webp"
                              onChange={handleCarCoverFileChange}
                              disabled={isCompressingCarCover || isSavingQuickCarAlbum}
                              className="hidden"
                            />
                          </label>
                          {quickCarAlbumFilePreview && (
                            <button
                              type="button"
                              onClick={handleRemoveCarCoverFile}
                              disabled={isSavingQuickCarAlbum}
                              className="bg-red-50 hover:bg-red-100 disabled:opacity-50 text-[#EB0A1E] border border-red-250 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-all select-none flex items-center gap-1 cursor-pointer"
                            >
                              Xóa ảnh
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Mô tả album */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-neutral-400 uppercase font-mono tracking-wide block">Mô tả album (Không bắt buộc)</label>
                    <textarea
                      value={quickCarAlbumDesc}
                      onChange={(e) => setQuickCarAlbumDesc(e.target.value)}
                      placeholder="Giới thiệu nhanh về nhóm ảnh xe mẫu này..."
                      rows={2}
                      className="w-full bg-neutral-50 border border-neutral-200 rounded-lg px-3 py-2 text-xs focus:border-[#EB0A1E] focus:outline-none focus:bg-white transition-colors text-neutral-800 resize-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    {/* Thứ tự hiển thị */}
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-neutral-400 uppercase font-mono tracking-wide block">Thứ tự hiển thị*</label>
                      <input
                        type="number"
                        required
                        value={quickCarAlbumDisplayOrder}
                        onChange={(e) => setQuickCarAlbumDisplayOrder(e.target.value)}
                        className="w-full bg-neutral-50 border border-neutral-200 rounded-lg px-3 py-2 text-xs focus:border-[#EB0A1E] focus:outline-none text-neutral-800"
                      />
                    </div>

                    {/* Trạng thái */}
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-neutral-400 uppercase font-mono tracking-wide block">Trạng thái</label>
                      <div className="w-full bg-neutral-100 border border-neutral-200 text-neutral-500 rounded-lg px-3 py-2 text-xs font-semibold select-none flex items-center h-[34px]">
                        🟢 Active (Đang hoạt động)
                      </div>
                    </div>
                  </div>
                </div>

                {/* Footer fixed */}
                <div className="flex gap-3 p-6 border-t border-neutral-100 bg-neutral-50 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowQuickCarAlbumModal(false)}
                    disabled={isSavingQuickCarAlbum || isCompressingCarCover}
                    className="flex-1 py-2.5 px-4 bg-neutral-100 hover:bg-neutral-200 disabled:opacity-50 text-neutral-700 rounded-xl text-xs font-bold transition-all cursor-pointer text-center"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingQuickCarAlbum || isCompressingCarCover}
                    className="flex-1 py-2.5 px-4 bg-[#EB0A1E] hover:bg-red-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-all shadow-md cursor-pointer flex items-center justify-center gap-1.5 active:scale-95"
                  >
                    {isSavingQuickCarAlbum ? (
                      <>
                        <RefreshCw className="w-3 animate-spin" /> Đang lưu...
                      </>
                    ) : isCompressingCarCover ? (
                      <>
                        <RefreshCw className="w-3 animate-spin" /> Đang nén ảnh...
                      </>
                    ) : (
                      'Lưu album'
                    )}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ALBUM SHARING TRUNCATION CONFIRMATION DIALOG (Yêu cầu 3) */}
      <AnimatePresence>
        {showAlbumShareLimitConfirm && (
          <div className="fixed inset-0 z-[160] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              className="bg-white rounded-3xl max-w-md w-full border border-neutral-200 shadow-2xl overflow-hidden text-left flex flex-col text-neutral-800 font-sans"
            >
              <div className="h-1.5 w-full bg-amber-500" />
              <div className="p-6 md:p-7 space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-amber-50 flex items-center justify-center text-amber-500 shrink-0">
                    <span className="text-xl">⚠️</span>
                  </div>
                  <div>
                    <h3 className="text-base font-black tracking-tight text-neutral-900">Album vượt quá 40 ảnh</h3>
                    <p className="text-[11px] text-neutral-550 font-mono">Giới hạn chia sẻ tối đa: 40 ảnh</p>
                  </div>
                </div>

                <p className="text-xs text-neutral-600 leading-relaxed font-sans">
                  Album này hiển thị thực tế có tới <span className="text-[#EB0A1E] font-black">{albumSharePhotosTotalCount}</span> ảnh. Để đảm bảo liên kết tải nhanh, mượt mà khi khách hàng mở trên điện thoại (đặc biệt qua mạng di động 4G/5G), hệ thống sẽ chọn lọc <span className="font-bold text-neutral-900">40 bức ảnh đầu tiên</span> theo đúng thứ tự sắp xếp tự nhiên để gửi đi.
                </p>

                <div className="bg-amber-50/45 rounded-xl p-3 border border-amber-200/50 text-[11px] text-amber-800 leading-normal font-sans">
                  <strong>Khuyến nghị từ hệ thống:</strong> 40 ảnh đầu tiên đã bao gồm đầy đủ tổng thể và chi tiết sản phẩm. Quý anh/chị tư vấn bán hàng có thể an tâm bấm tiếp tục tạo link!
                </div>
              </div>

              <div className="flex gap-2.5 p-6 border-t border-neutral-100 bg-neutral-50 shrink-0 text-xs font-sans">
                <button
                  type="button"
                  onClick={() => {
                    setShowAlbumShareLimitConfirm(false);
                    setAlbumPhotosToShare([]);
                  }}
                  className="flex-1 py-3 px-4 bg-white hover:bg-neutral-100 border border-neutral-250 text-neutral-600 hover:text-neutral-800 rounded-xl font-bold transition-all cursor-pointer text-center"
                >
                  Hủy tạo
                </button>
                <button
                  type="button"
                  onClick={handleConfirmAlbumShareLimit}
                  className="flex-1 py-3 px-4 bg-[#EB0A1E] hover:bg-red-700 text-white rounded-xl font-bold transition-all shadow-md cursor-pointer text-center flex items-center justify-center gap-1 active:scale-95 duration-100 uppercase tracking-wide"
                >
                  Tiếp tục tạo link
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

    </div>
  );
}
