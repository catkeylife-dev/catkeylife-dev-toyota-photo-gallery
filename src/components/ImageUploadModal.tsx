import React, { useState, useMemo, useRef, useEffect } from 'react';
import { 
  X, 
  Upload, 
  Check, 
  AlertCircle, 
  FileUp, 
  Loader2, 
  Sparkles, 
  Tag, 
  Info,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Camera,
  Image as ImageIcon,
  CheckCircle2,
  Sliders,
  Palette,
  Award,
  Eye,
  EyeOff,
  FolderPlus,
  Plus,
  RefreshCw
} from 'lucide-react';
import { Vehicle, Album, VehicleImage } from '../types';
import { uploadVehicleImage, saveAlbum } from '../firebase';
import { motion, AnimatePresence } from 'motion/react';
import { 
  getImageMetadata, 
  createDisplayImage, 
  createThumbnailImage, 
  formatFileSize,
  resizeImage,
  validateImageFile,
  mapStorageError
} from './imageProcessor';
import ContinuousCameraCapture from './ContinuousCameraCapture';

interface ImageUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  vehicles: Vehicle[];
  albums: Album[];
  images?: VehicleImage[];
  initialVehicleId?: string;
  initialAlbumId?: string;
  initialCatalogType?: 'car_images' | 'accessory_images';
  uploadContext?: {
    mode?: string;
    imageType?: string;
    targetVehicleId?: string;
    targetVehicleName?: string;
    targetAlbumId?: string;
    targetAlbumName?: string;
    targetAlbumIds?: string[];
    targetAlbumNames?: string[];
    source?: string;
  };
  onSuccess: (result?: {
    carModelId: string;
    carModelName: string;
    albumId: string;
    albumName: string;
    type: 'car' | 'accessory';
    uploadedPhotoIds: string[];
  }) => Promise<void>;
  onViewUploaded?: (result: {
    carModelId: string;
    carModelName: string;
    albumId: string;
    albumName: string;
    type: 'car' | 'accessory';
    uploadedPhotoIds: string[];
    uploadedAt: number;
  }) => void;
}

interface OptimizedPhoto {
  id: string;
  originalFile: File;
  previewUrl: string;
  originalWidth: number;
  originalHeight: number;
  originalSize: number;
  originalName: string;
  originalType: string;

  displayBlob: Blob;
  displayWidth: number;
  displayHeight: number;
  displaySize: number;
  displayType: string;

  thumbnailBlob: Blob;
  thumbnailWidth: number;
  thumbnailHeight: number;
  thumbnailSize: number;
  thumbnailType: string;

  resizeApplied: boolean;
  compressionApplied: boolean;

  // Granular upload status tracking for Step 3 list
  uploadStatus: 'pending' | 'uploading' | 'success' | 'error';
  errorMessage?: string;
}

// Map friendly Vietnamese titles to logical database album concepts
const PHOTO_GROUPS = {
  car_images: [
    { label: 'Ngoại thất', key: 'exterior', desc: 'Album ảnh thân vỏ, la-zăng, đèn chiếu sáng xe' },
    { label: 'Nội thất', key: 'interior', desc: 'Cabin, táp-lô, vô-lăng và ghế ngồi' },
    { label: 'Màu xe', key: 'color', desc: 'Các tùy chọn màu sơn thực tế' },
    { label: 'Chi tiết', key: 'detail', desc: 'Khoang lái thông minh, khoang động cơ, cốp xe' },
    { label: 'Bàn giao', key: 'handover', desc: 'Không gian bàn giao khánh tiết cho khách' },
    { label: 'Ảnh showroom', key: 'showroom', desc: 'Hình ảnh trưng bày thực tế tại đại lý' }
  ],
  accessory_images: [
    { label: 'Nội thất', key: 'acc_interior', desc: 'Bọc da Nappa, thảm lót sàn cao cấp' },
    { label: 'Ngoại thất', key: 'acc_exterior', desc: 'Bậc bước chân, vè che mưa, cốp điện' },
    { label: 'Tiện nghi', key: 'acc_comfort', desc: 'Hộp lạnh, sạc không dây, gập gương tự động' },
    { label: 'An toàn', key: 'acc_safety', desc: 'Cơ chế cảnh báo va chạm, cảm biến lùi' },
    { label: 'Điện tử', key: 'acc_electronics', desc: 'Camera 360, camera hành trình, màn hình Android' },
    { label: 'Chăm sóc xe', key: 'acc_care', desc: 'Phim cách nhiệt, lớp phủ Ceramic bảo vệ' }
  ]
};

export default function ImageUploadModal({ 
  isOpen, 
  onClose, 
  vehicles, 
  albums, 
  images = [],
  initialVehicleId = '', 
  initialAlbumId = '',
  initialCatalogType,
  onSuccess,
  onViewUploaded,
  uploadContext
}: ImageUploadModalProps) {
  // Mobile Wizard State: 1 (Location Selection) -> 2 (Capture & Optimize) -> 3 (Final Metadata & Upload)
  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Uploaded photo IDs for redirect/navigation tracking
  const [uploadedPhotoIds, setUploadedPhotoIds] = useState<string[]>([]);

  // Form selections and paths (Step 1)
  const [selectedVehicleId, setSelectedVehicleId] = useState(initialVehicleId || (vehicles[0]?.id || ''));
  const [catalogType, setCatalogType] = useState<'car_images' | 'accessory_images'>(initialCatalogType || 'car_images');
  const [selectedGroupKey, setSelectedGroupKey] = useState<string>('exterior');
  const [selectedAlbumId, setSelectedAlbumId] = useState<string>(initialAlbumId || '');
  const [selectedAlbumName, setSelectedAlbumName] = useState<string>('');
  const [selectedAlbum, setSelectedAlbum] = useState<Album | null>(null);

  // Multi-vehicle accessory support
  const [applicableVehicleIds, setApplicableVehicleIds] = useState<string[]>([]);
  const [applyToAllVehicles, setApplyToAllVehicles] = useState<boolean>(false);
  const [selectedAlbumIds, setSelectedAlbumIds] = useState<string[]>([]);
  const [accessoryCategory, setAccessoryCategory] = useState<string>('');

  // Search and filter state for accessory album selection
  const [accessorySearchQuery, setAccessorySearchQuery] = useState<string>('');
  const [accessoryFilterChip, setAccessoryFilterChip] = useState<'all' | 'global' | 'vehicle' | 'selected'>('all');

  // Sync applicable elements
  useEffect(() => {
    if (selectedVehicleId && applicableVehicleIds.length === 0) {
      setApplicableVehicleIds([selectedVehicleId]);
    }
  }, [selectedVehicleId, applicableVehicleIds]);

  useEffect(() => {
    if (selectedAlbumId && selectedAlbumIds.length === 0) {
      setSelectedAlbumIds([selectedAlbumId]);
    }
  }, [selectedAlbumId, selectedAlbumIds]);

  // State for album creation and live local overrides
  const [localCreatedAlbums, setLocalCreatedAlbums] = useState<Album[]>([]);
  const [isCreatingAlbum, setIsCreatingAlbum] = useState(false);
  const [newAlbumName, setNewAlbumName] = useState('');
  const [newAlbumDescription, setNewAlbumDescription] = useState('');
  const [newAlbumCatalogType, setNewAlbumCatalogType] = useState<'car_images' | 'accessory_images'>('car_images');
  const [newAlbumVehicleId, setNewAlbumVehicleId] = useState(selectedVehicleId || '');
  const [newAlbumCoverUrl, setNewAlbumCoverUrl] = useState('');
  
  // New Quick Album Cover upload states
  const [quickAlbumCoverFile, setQuickAlbumCoverFile] = useState<File | null>(null);
  const [quickAlbumCoverPreview, setQuickAlbumCoverPreview] = useState<string>('');
  const [isProcessingQuickCover, setIsProcessingQuickCover] = useState<boolean>(false);
  const [quickCoverMetaInfo, setQuickCoverMetaInfo] = useState<{ width: number; height: number; size: string; mimeType: string } | null>(null);
  const [quickCoverProcessError, setQuickCoverProcessError] = useState<string | null>(null);
  const [quickCoverBlob, setQuickCoverBlob] = useState<Blob | null>(null);
  const [quickCoverMimeType, setQuickCoverMimeType] = useState<string>('');
  const [quickThumbBlob, setQuickThumbBlob] = useState<Blob | null>(null);
  const [quickThumbMimeType, setQuickThumbMimeType] = useState<string>('');
  const [isAlbumSaving, setIsAlbumSaving] = useState(false);
  const [albumSuccessMsg, setAlbumSuccessMsg] = useState('');
  const [albumErrorMsg, setAlbumErrorMsg] = useState('');

  // Common Metadata Fields (Step 3) - Applies to all images
  const [title, setTitle] = useState('');
  const [color, setColor] = useState('');
  const [version, setVersion] = useState('');
  const [note, setNote] = useState('Ảnh thực tế lưu kho Toyota Hà Đông phục vụ mục đích tư vấn người dùng Việt.');
  const [tagsInput, setTagsInput] = useState('');

  // Files Optimization Core States (Step 2)
  const [optimizedPhotos, setOptimizedPhotos] = useState<OptimizedPhoto[]>([]);
  const [isOptimizing, setIsOptimizing] = useState(false);
  const [optimizingIndex, setOptimizingIndex] = useState(0);
  const [optimizingTotal, setOptimizingTotal] = useState(0);

  // Upload Management States
  const [isUploading, setIsUploading] = useState(false);
  const [uploadIndex, setUploadIndex] = useState(0);
  const [totalUploads, setTotalUploads] = useState(0);
  const [uploadGlobalError, setUploadGlobalError] = useState<string | null>(null);

  // UI state for expansions
  const [showTechnicalDetails, setShowTechnicalDetails] = useState(false);
  const [expandAllPhotos, setExpandAllPhotos] = useState(false);
  const [isContinuousCapturing, setIsContinuousCapturing] = useState(false);

  // Input refs
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const libraryInputRef = useRef<HTMLInputElement>(null);

  // Helper mapping to normalize input types
  function normalizeCatalogType(typeStr: string): 'car_images' | 'accessory_images' {
    if (!typeStr) return 'car_images';
    const norm = typeStr.toLowerCase().trim();
    if (norm === 'car' || norm === 'car_images' || norm === 'ảnh xe' || norm === 'ảnh xe thực tế') {
      return 'car_images';
    }
    if (norm === 'accessory' || norm === 'accessory_images' || norm === 'phụ kiện' || norm === 'trang bị phụ kiện') {
      return 'accessory_images';
    }
    return 'car_images';
  }

  // Prevent user from closing page when actively uploading
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isUploading) {
        e.preventDefault();
        e.returnValue = 'Đang có file ảnh đang tải lên đám mây. Bạn có chắc chắn muốn thoát khỏi hệ thống?';
        return e.returnValue;
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [isUploading]);

  // Sync selected vehicle, album, and type when initial parameters change or modal opens
  useEffect(() => {
    if (isOpen) {
      // 1. Reset entire internal uploader form states to prevent old memory contamination (YÊU CẦU 5)
      setStep(1);
      setUploadedPhotoIds([]);
      setTitle('');
      setColor('');
      setVersion('');
      setTagsInput('');
      setUploadGlobalError(null);
      setIsUploading(false);
      setUploadIndex(0);
      setTotalUploads(0);
      setExpandAllPhotos(false);
      setShowTechnicalDetails(false);
      
      // Clear out optimized photos if any
      optimizedPhotos.forEach(p => {
        try {
          if (p.previewUrl) URL.revokeObjectURL(p.previewUrl);
        } catch (e) {
          console.warn("Could not revoke object URL", e);
        }
      });
      setOptimizedPhotos([]);

      // Reset album creation states
      setNewAlbumName('');
      setNewAlbumDescription('');
      setNewAlbumCoverUrl('');
      setQuickAlbumCoverFile(null);
      setQuickAlbumCoverPreview('');
      setQuickCoverMetaInfo(null);
      setQuickCoverBlob(null);
      setQuickThumbBlob(null);
      setAlbumSuccessMsg('');
      setAlbumErrorMsg('');

      // Default fallback
      let defaultVehId = vehicles[0]?.id || '';
      let defaultCatalogType: 'car_images' | 'accessory_images' = 'car_images';
      let defaultAlbumId = '';

      // Determine the values from props and uploadContext (YÊU CẦU 2 & 3 & 4)
      let finalVehId = initialVehicleId || defaultVehId;
      let finalCatalogType = initialCatalogType || defaultCatalogType;
      let finalAlbumId = initialAlbumId || defaultAlbumId;

      if (uploadContext) {
        if (uploadContext.targetVehicleId) {
          finalVehId = uploadContext.targetVehicleId;
        }
        if (uploadContext.imageType) {
          finalCatalogType = normalizeCatalogType(uploadContext.imageType);
        }
        if (uploadContext.targetAlbumId) {
          finalAlbumId = uploadContext.targetAlbumId;
        }
      }

      // 2. Preselect right vehicle
      setSelectedVehicleId(finalVehId);
      setCatalogType(finalCatalogType);

      // 3. Preselect right album (YÊU CẦU 2)
      setSelectedAlbumId(finalAlbumId);
      if (finalAlbumId) {
        setSelectedAlbumIds([finalAlbumId]);
      } else {
        setSelectedAlbumIds([]);
      }

      // Check accessory specific context requirements (YÊU CẦU 3 & 4)
      if (finalCatalogType === 'accessory_images') {
        const matchingAlbum = albums.find(a => a.id === finalAlbumId);
        if (matchingAlbum) {
          // If accessory album, determine compatibility vehicle scope
          const isGlob = matchingAlbum.scope === 'global' || matchingAlbum.isGlobal === true || matchingAlbum.vehicleId === 'global' || !matchingAlbum.vehicleId || matchingAlbum.vehicleId === '';
          if (isGlob) {
            // YÊU CẦU 4: "Nếu album phụ kiện là global: Có thể tự bật "Áp dụng cho tất cả dòng xe". Album hiện tại vẫn được chọn sẵn."
            setApplyToAllVehicles(true);
            setApplicableVehicleIds(vehicles.map(v => v.id));
          } else {
            // YÊU CẦU 3 & 4: Determine applicable vehicle IDs based on matching album vehicleIds or vehicleId
            let targetVehs: string[] = [];
            if (matchingAlbum.vehicleIds && matchingAlbum.vehicleIds.length > 0) {
              targetVehs = matchingAlbum.vehicleIds;
            } else if (matchingAlbum.vehicleId) {
              targetVehs = [matchingAlbum.vehicleId];
            }
            if (targetVehs.length > 0) {
              setApplyToAllVehicles(false);
              setApplicableVehicleIds(targetVehs);
              // Make sure the selectedVehicleId conforms to one of these vehicles
              if (!targetVehs.includes(finalVehId)) {
                setSelectedVehicleId(targetVehs[0]);
              }
            } else {
              setApplyToAllVehicles(false);
              setApplicableVehicleIds([finalVehId]);
            }
          }
        } else {
          // No specific album matched yet, fallback to single vehicle
          setApplyToAllVehicles(false);
          setApplicableVehicleIds([finalVehId]);
        }
      } else {
        // Car images: only single vehicle applicable
        setApplyToAllVehicles(false);
        setApplicableVehicleIds([finalVehId]);
      }

      // 4. Debug to verify context (YÊU CẦU 8)
      const currentVehicle = vehicles.find(v => v.id === finalVehId) || null;
      const currentAlbumObj = albums.find(a => a.id === finalAlbumId) || null;
      console.log("OPEN UPLOADER CONTEXT", {
        source: uploadContext?.source || "unknown",
        imageType: finalCatalogType,
        targetVehicleId: finalVehId,
        targetVehicleName: currentVehicle ? currentVehicle.name : '',
        targetAlbumId: finalAlbumId,
        targetAlbumName: currentAlbumObj ? currentAlbumObj.name : '',
        currentVehicle,
        currentAlbum: currentAlbumObj
      });
    }
  }, [isOpen, initialVehicleId, initialAlbumId, initialCatalogType, uploadContext, vehicles, albums]);

  // Combined albums from props and local session creations
  const allAvailableAlbums = useMemo(() => {
    const activeFromProps = albums.filter(a => a.status === 'active');
    const combined = [...activeFromProps, ...localCreatedAlbums];
    const seen = new Set<string>();
    return combined.filter(a => {
      if (seen.has(a.id)) return false;
      seen.add(a.id);
      return true;
    });
  }, [albums, localCreatedAlbums]);

  const albumsToDisplay = useMemo(() => {
    return allAvailableAlbums.filter(
      (a) => {
        if (catalogType === 'accessory_images') {
          if (a.catalogType !== 'accessory_images') return false;
          const isGlob = a.scope === 'global' || a.isGlobal === true || a.vehicleId === 'global' || !a.vehicleId || a.vehicleId === '';
          const isSelected = a.scope === 'selected_vehicles' && a.vehicleIds && a.vehicleIds.includes(selectedVehicleId);
          const isOldMatch = a.vehicleId === selectedVehicleId;
          const isCarModelMatch = (a as any).carModelId === selectedVehicleId;
          return isGlob || isSelected || isOldMatch || isCarModelMatch;
        }
        
        const rawType = a.catalogType || (a as any).albumType || (a as any).type || '';
        const isCarImages = 
          rawType === 'car_images' || 
          rawType === 'car' || 
          rawType === 'vehicle' || 
          rawType === 'image';
          
        if (!isCarImages) return false;

        const belongsToVehicle = 
          a.vehicleId === selectedVehicleId ||
          (a.vehicleIds && a.vehicleIds.includes(selectedVehicleId)) ||
          (a as any).carModelId === selectedVehicleId;
          
        return belongsToVehicle;
      }
    );
  }, [allAvailableAlbums, selectedVehicleId, catalogType]);

  const getVehicleNameById = (vhId?: string | null) => {
    if (!vhId) return 'Dùng chung';
    if (vhId === 'global') return 'Dùng chung';
    const v = vehicles.find((item) => item.id === vhId);
    return v ? v.name : 'Dùng chung';
  };

  const isGlobalAlbumCheck = (albumItem: any) => {
    return albumItem.isGlobal === true || albumItem.scope === 'global' || !albumItem.vehicleId || albumItem.vehicleId === 'global';
  };

  const getAlbumVehicleDisplayName = (albumItem: any) => {
    if (isGlobalAlbumCheck(albumItem)) return 'Dùng chung';
    if (albumItem.vehicleName) return albumItem.vehicleName;
    if (albumItem.carModelName) return albumItem.carModelName;
    if (albumItem.vehicle?.name) return albumItem.vehicle?.name;
    return getVehicleNameById(albumItem.vehicleId);
  };

  const filteredAccessoryAlbums = useMemo(() => {
    if (catalogType !== 'accessory_images') return [];
    
    // Start with all accessory albums
    let list = allAvailableAlbums.filter(a => a.catalogType === 'accessory_images');
    
    // Filter by Search Query
    if (accessorySearchQuery.trim()) {
      const q = accessorySearchQuery.toLowerCase().trim();
      list = list.filter(album => {
        const displayAlbumName = album.name || album.title || "Album chưa đặt tên";
        const displayVehicleName = getAlbumVehicleDisplayName(album);
        const isGlobalAlbum = isGlobalAlbumCheck(album);
        const globalStr = isGlobalAlbum ? "dùng chung" : "";
        
        return (
          displayAlbumName.toLowerCase().includes(q) ||
          displayVehicleName.toLowerCase().includes(q) ||
          globalStr.includes(q)
        );
      });
    }
    
    // Filter by Filter Chip
    if (accessoryFilterChip === 'global') {
      list = list.filter(album => isGlobalAlbumCheck(album));
    } else if (accessoryFilterChip === 'vehicle') {
      list = list.filter(album => !isGlobalAlbumCheck(album));
    } else if (accessoryFilterChip === 'selected') {
      list = list.filter(album => selectedAlbumIds.includes(album.id));
    }
    
    return list;
  }, [allAvailableAlbums, catalogType, accessorySearchQuery, accessoryFilterChip, selectedAlbumIds, vehicles]);

  // Synchronise auto selection of matched database Album ID
  useEffect(() => {
    if (albumsToDisplay.length > 0) {
      const matchExists = albumsToDisplay.find(a => a.id === selectedAlbumId);
      if (!matchExists) {
        // Safe-guard: if the selected album matches current vehicle and type but hasn't synced into displaying set yet,
        // do not force reset it immediately.
        const generalMatch = allAvailableAlbums.find(a => a.id === selectedAlbumId);
        if (catalogType === 'accessory_images') {
          if (generalMatch && generalMatch.catalogType === 'accessory_images') {
            return;
          }
        } else {
          if (generalMatch) {
            const rawType = generalMatch.catalogType || (generalMatch as any).albumType || (generalMatch as any).type || '';
            const isCarImages = 
              rawType === 'car_images' || 
              rawType === 'car' || 
              rawType === 'vehicle' || 
              rawType === 'image';
            if (isCarImages) {
              const belongsToVehicle = 
                generalMatch.vehicleId === selectedVehicleId ||
                (generalMatch.vehicleIds && generalMatch.vehicleIds.includes(selectedVehicleId)) ||
                (generalMatch as any).carModelId === selectedVehicleId;
              if (belongsToVehicle) {
                return;
              }
            }
          }
        }
        setSelectedAlbumId(albumsToDisplay[0].id);
      }
    } else {
      setSelectedAlbumId('');
    }
  }, [albumsToDisplay, selectedAlbumId, allAvailableAlbums, selectedVehicleId, catalogType]);

  // Synchronise selectedAlbumName and selectedAlbum with selectedAlbumId
  useEffect(() => {
    const albumObj = allAvailableAlbums.find(a => a.id === selectedAlbumId);
    if (albumObj) {
      setSelectedAlbumName(albumObj.name);
      setSelectedAlbum(albumObj);
    } else {
      setSelectedAlbumName('');
      setSelectedAlbum(null);
    }
  }, [selectedAlbumId, allAvailableAlbums]);

  const handleCreateQuickAlbumSubmit = async () => {
    if (!newAlbumName.trim()) {
      setAlbumErrorMsg('Vui lòng nhập tên album.');
      return;
    }
    try {
      setIsAlbumSaving(true);
      setAlbumErrorMsg('');
      setAlbumSuccessMsg('');

      const normalizedCat = normalizeCatalogType(newAlbumCatalogType);
      
      const newAlbumPayload = {
        vehicleId: newAlbumVehicleId,
        catalogType: normalizedCat,
        name: newAlbumName.trim(),
        description: newAlbumDescription.trim(),
        coverImageUrl: newAlbumCoverUrl.trim() || '',
        displayOrder: 99,
        status: 'active' as const
      };

      const createdId = await saveAlbum(
        newAlbumPayload, 
        false, 
        quickCoverBlob, 
        quickCoverMimeType, 
        quickThumbBlob, 
        quickThumbMimeType
      );

      const matchedVeh = vehicles.find(v => v.id === newAlbumVehicleId);
      const vehicleName = matchedVeh?.name || '';

      const createdAlbumObj: Album & { [key: string]: any } = {
        id: createdId,
        vehicleId: newAlbumVehicleId,
        catalogType: normalizedCat,
        name: newAlbumName.trim(),
        description: newAlbumDescription.trim(),
        coverImageUrl: newAlbumCoverUrl.trim() || '',
        displayOrder: 99,
        status: 'active' as const,
        
        // Extended schema matching requested fields for maximum safety and compatibility
        albumId: createdId,
        albumName: newAlbumName.trim(),
        carModelId: newAlbumVehicleId,
        carModelName: vehicleName,
        type: normalizedCat === 'car_images' ? 'car' : 'accessory',
        isActive: true,
        descriptionText: newAlbumDescription.trim()
      };

      // Add new album to local list in state immediately
      setLocalCreatedAlbums(prev => [createdAlbumObj, ...prev]);
      
      // Select newly created album and its matching parameters immediately (avoiding filtering out or resets)
      setSelectedVehicleId(newAlbumVehicleId);
      setCatalogType(normalizedCat);
      setSelectedAlbumId(createdId);
      setSelectedAlbumName(newAlbumName.trim());
      setSelectedAlbum(createdAlbumObj);
      
      // Update parent data
      if (onSuccess) {
        await onSuccess();
      }

      setAlbumSuccessMsg('Đã tạo album và chọn làm nơi lưu ảnh.');
      
      setTimeout(() => {
        setIsCreatingAlbum(false);
        setNewAlbumName('');
        setNewAlbumDescription('');
        setNewAlbumCoverUrl('');
        setAlbumSuccessMsg('');
        
        // Reset quick cover image uploads
        if (quickAlbumCoverPreview) {
          URL.revokeObjectURL(quickAlbumCoverPreview);
        }
        setQuickAlbumCoverFile(null);
        setQuickAlbumCoverPreview('');
        setQuickCoverBlob(null);
        setQuickCoverMimeType('');
        setQuickThumbBlob(null);
        setQuickThumbMimeType('');
        setQuickCoverMetaInfo(null);
        setQuickCoverProcessError(null);
      }, 1500);

    } catch (error: any) {
      console.error("Create quick album failed:", error);
      const friendlyError = mapStorageError(error);
      setAlbumErrorMsg(friendlyError);
    } finally {
      setIsAlbumSaving(false);
    }
  };

  const handleQuickCoverFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const validationErr = validateImageFile(file);
    if (validationErr) {
      setQuickCoverProcessError(validationErr);
      e.target.value = '';
      return;
    }

    setIsProcessingQuickCover(true);
    setQuickCoverProcessError(null);
    setQuickAlbumCoverFile(file);

    try {
      const localPreviewUrl = URL.createObjectURL(file);
      setQuickAlbumCoverPreview(localPreviewUrl);

      // max longest dimension 1200, quality 0.8
      const procResult = await resizeImage(file, 1200, 0.8);
      setQuickCoverBlob(procResult.blob);
      setQuickCoverMimeType(procResult.mimeType);

      // max longest dimension 400, quality 0.8
      const thumbResult = await resizeImage(file, 400, 0.8);
      setQuickThumbBlob(thumbResult.blob);
      setQuickThumbMimeType(thumbResult.mimeType);

      setQuickCoverMetaInfo({
        width: procResult.width,
        height: procResult.height,
        size: (procResult.blob.size / 1024).toFixed(1) + ' KB',
        mimeType: procResult.mimeType
      });
    } catch (err: any) {
      console.error("Lỗi tối ưu ảnh bìa trong modal:", err);
      setQuickCoverProcessError(err?.message || "Không thể tối ưu hóa và nén hình ảnh.");
    } finally {
      setIsProcessingQuickCover(false);
    }
  };

  const handleClearQuickCoverImage = () => {
    if (quickAlbumCoverPreview) {
      URL.revokeObjectURL(quickAlbumCoverPreview);
    }
    setQuickAlbumCoverFile(null);
    setQuickAlbumCoverPreview('');
    setQuickCoverBlob(null);
    setQuickCoverMimeType('');
    setQuickThumbBlob(null);
    setQuickThumbMimeType('');
    setQuickCoverMetaInfo(null);
    setQuickCoverProcessError(null);
    setNewAlbumCoverUrl('');
  };

  // Display details of current selections without engineering slugs
  const selectedVehicleObj = useMemo(() => vehicles.find(v => v.id === selectedVehicleId), [vehicles, selectedVehicleId]);
  const selectedAlbumObj = useMemo(() => allAvailableAlbums.find(a => a.id === selectedAlbumId), [allAvailableAlbums, selectedAlbumId]);
  const activePhotosGroupList = PHOTO_GROUPS[catalogType];
  const selectedGroupObj = useMemo(() => activePhotosGroupList.find(g => g.key === selectedGroupKey), [activePhotosGroupList, selectedGroupKey]);

  // Dynamic image statistics summary
  const optimizedSizeSummary = useMemo(() => {
    const totalBytes = optimizedPhotos.reduce((sum, p) => sum + p.displaySize, 0);
    return formatFileSize(totalBytes);
  }, [optimizedPhotos]);

  // Core background image compression engine
  const handleFilesChange = async (filesList: FileList | File[] | null) => {
    if (!filesList) return;
    const filesArray = Array.isArray(filesList) ? filesList : Array.from(filesList);

    for (const file of filesArray) {
      const validationError = validateImageFile(file);
      if (validationError) {
        setUploadGlobalError(validationError);
        return;
      }
    }

    const files = filesArray.filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) return;

    setIsOptimizing(true);
    setUploadGlobalError(null);
    setOptimizingTotal(files.length);
    setOptimizingIndex(0);

    const newlyProcessed: OptimizedPhoto[] = [];

    for (let i = 0; i < files.length; i++) {
      setOptimizingIndex(i + 1);
      const file = files[i];
      try {
        // Read native attributes
        const originalMetadata = await getImageMetadata(file);

        // Compress / scale down display resolution (max 1920)
        const displayResult = await createDisplayImage(file);

        // Compress / scale down thumbnail resolution (max 480)
        const thumbnailResult = await createThumbnailImage(file);

        const newPhoto: OptimizedPhoto = {
          id: `opt-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
          originalFile: file,
          previewUrl: URL.createObjectURL(file),
          originalWidth: originalMetadata.width,
          originalHeight: originalMetadata.height,
          originalSize: file.size,
          originalName: file.name,
          originalType: file.type,

          displayBlob: displayResult.blob,
          displayWidth: displayResult.width,
          displayHeight: displayResult.height,
          displaySize: displayResult.blob.size,
          displayType: displayResult.mimeType,

          thumbnailBlob: thumbnailResult.blob,
          thumbnailWidth: thumbnailResult.width,
          thumbnailHeight: thumbnailResult.height,
          thumbnailSize: thumbnailResult.blob.size,
          thumbnailType: thumbnailResult.mimeType,

          resizeApplied: displayResult.appliedResize,
          compressionApplied: displayResult.appliedCompression,
          uploadStatus: 'pending' // Ready for upload
        };

        newlyProcessed.push(newPhoto);
      } catch (err: any) {
        console.error("Lỗi tối ưu hóa file:", file.name, err);
        setUploadGlobalError(`Không thể tối ưu hóa hình ảnh "${file.name}": ${err.message || String(err)}`);
      }
    }

    setOptimizedPhotos((prev) => [...prev, ...newlyProcessed]);
    setIsOptimizing(false);
    setOptimizingIndex(0);
    setOptimizingTotal(0);
  };

  // Remove single image from list
  const removeImage = (idToRem: string) => {
    const photo = optimizedPhotos.find(p => p.id === idToRem);
    if (photo) {
      URL.revokeObjectURL(photo.previewUrl);
    }
    setOptimizedPhotos(prev => prev.filter(p => p.id !== idToRem));
  };

  // Safe reset of entire state machine to begin new batch upload
  const handleReset = () => {
    optimizedPhotos.forEach(p => URL.revokeObjectURL(p.previewUrl));
    setOptimizedPhotos([]);
    setTitle('');
    setColor('');
    setVersion('');
    setTagsInput('');
    setUploadGlobalError(null);
    setIsUploading(false);
    setStep(1);
    setIsOptimizing(false);
    setUploadIndex(0);
    setTotalUploads(0);
    setExpandAllPhotos(false);
    setShowTechnicalDetails(false);
  };

  // Sequential individual photo uploader
  const uploadSinglePhoto = async (photoId: string): Promise<string | null> => {
    const index = optimizedPhotos.findIndex(p => p.id === photoId);
    if (index === -1) return null;

    // Transition photo element state to uploading
    setOptimizedPhotos(prev => {
      const copy = [...prev];
      copy[index] = { ...copy[index], uploadStatus: 'uploading', errorMessage: undefined };
      return copy;
    });

    const photo = optimizedPhotos[index];

    if (!selectedVehicleObj || !selectedAlbumObj) {
      const err = 'Thông tin dòng xe hoặc Album không xác định.';
      setOptimizedPhotos(prev => {
        const copy = [...prev];
        copy[index] = { ...copy[index], uploadStatus: 'error', errorMessage: err };
        return copy;
      });
      return null;
    }

    const cleanTags = Array.from(
      new Set(
        tagsInput
          .split(',')
          .map((t) => t.trim())
          .filter((t) => t.length > 0)
      )
    ) as string[];

    const applicableVehicleObjs = vehicles.filter(v => applicableVehicleIds.includes(v.id));
    const applicableVehicleNames = applicableVehicleObjs.map(v => v.name);

    console.log("UPLOAD PAYLOAD CONTEXT", {
      selectedVehicleIds: catalogType === 'accessory_images' ? applicableVehicleIds : [selectedVehicleId],
      selectedAlbumIds: catalogType === 'accessory_images' ? selectedAlbumIds : [selectedAlbumId],
      imageType: catalogType === 'car_images' ? 'car_image' : 'accessory',
      uploadPayloadPreview: {
        vehicleId: selectedVehicleId,
        catalogType,
        albumId: catalogType === 'accessory_images' && selectedAlbumIds.length > 0 ? selectedAlbumIds[0] : selectedAlbumId,
        albumIds: catalogType === 'accessory_images' ? selectedAlbumIds : [selectedAlbumId],
        vehicleName: selectedVehicleObj?.name,
        albumName: catalogType === 'accessory_images' && selectedAlbumIds.length > 0
          ? (albums.find(a => a.id === selectedAlbumIds[0])?.name || selectedAlbumObj?.name)
          : selectedAlbumObj?.name,
        title: title.trim() || undefined,
        color: color.trim() || undefined,
        version: version.trim() || undefined,
        note: note.trim() || undefined,
        tags: cleanTags.length > 0 ? cleanTags : undefined,
        applicableVehicleIds: catalogType === 'accessory_images' ? applicableVehicleIds : [selectedVehicleId],
        applicableVehicleNames: catalogType === 'accessory_images' ? applicableVehicleNames : [selectedVehicleObj?.name],
        applyToAllVehicles: catalogType === 'accessory_images' ? applyToAllVehicles : false,
        accessoryCategory: catalogType === 'accessory_images' ? accessoryCategory : "",
        type: catalogType === 'car_images' ? 'car_image' : 'accessory'
      }
    });

    try {
      const createdDocId = await uploadVehicleImage(
        {
          displayBlob: photo.displayBlob,
          thumbnailBlob: photo.thumbnailBlob,
          originalWidth: photo.originalWidth,
          originalHeight: photo.originalHeight,
          originalFileSize: photo.originalSize,
          originalFileName: photo.originalName,
          originalMimeType: photo.originalType,
          displayWidth: photo.displayWidth,
          displayHeight: photo.displayHeight,
          displayFileSize: photo.displaySize,
          displayMimeType: photo.displayType,
          thumbnailWidth: photo.thumbnailWidth,
          thumbnailHeight: photo.thumbnailHeight,
          thumbnailFileSize: photo.thumbnailSize,
          thumbnailMimeType: photo.thumbnailType,
          compressionApplied: photo.compressionApplied,
          resizeApplied: photo.resizeApplied
        },
        {
          vehicleId: selectedVehicleId,
          catalogType,
          albumId: catalogType === 'accessory_images' && selectedAlbumIds.length > 0 ? selectedAlbumIds[0] : selectedAlbumId,
          albumIds: catalogType === 'accessory_images' ? selectedAlbumIds : [selectedAlbumId],
          vehicleName: selectedVehicleObj.name,
          albumName: catalogType === 'accessory_images' && selectedAlbumIds.length > 0
            ? (albums.find(a => a.id === selectedAlbumIds[0])?.name || selectedAlbumObj.name)
            : selectedAlbumObj.name,
          title: title.trim() || undefined,
          color: color.trim() || undefined,
          version: version.trim() || undefined,
          note: note.trim() || undefined,
          tags: cleanTags.length > 0 ? cleanTags : undefined,
          applicableVehicleIds: catalogType === 'accessory_images' ? applicableVehicleIds : [selectedVehicleId],
          applicableVehicleNames: catalogType === 'accessory_images' ? applicableVehicleNames : [selectedVehicleObj.name],
          applyToAllVehicles: catalogType === 'accessory_images' ? applyToAllVehicles : false,
          accessoryCategory: catalogType === 'accessory_images' ? accessoryCategory : "",
          type: catalogType === 'car_images' ? 'car_image' : 'accessory'
        }
      );

      // Succeeded
      setOptimizedPhotos(prev => {
        const copy = [...prev];
        // Ensure index matches safely
        const foundIdx = copy.findIndex(p => p.id === photoId);
        if (foundIdx !== -1) {
          copy[foundIdx] = { ...copy[foundIdx], uploadStatus: 'success' };
        }
        return copy;
      });
      return createdDocId;
    } catch (err: any) {
      console.error(`Không thể upload ảnh: ${photo.originalName}`, err);
      const errMsg = err?.message || String(err);
      let shortErr = mapStorageError(err);
      if (errMsg.startsWith("STORAGE_ERROR:")) {
        const parts = errMsg.split(":");
        const code = parts[1];
        if (code === "unauthorized" || code.includes("unauthorized") || code.includes("permission")) {
          shortErr = "Không thể tải ảnh lên. Vui lòng kiểm tra dung lượng ảnh, định dạng ảnh hoặc quyền tài khoản.";
        } else {
          shortErr = `Lỗi tải ảnh lên: ${code || "hệ thống"}`;
        }
      } else if (errMsg.startsWith("FIRESTORE_ERROR:")) {
        shortErr = 'Lỗi lưu dữ liệu Firestore';
      }

      setOptimizedPhotos(prev => {
        const copy = [...prev];
        const foundIdx = copy.findIndex(p => p.id === photoId);
        if (foundIdx !== -1) {
          copy[foundIdx] = { ...copy[foundIdx], uploadStatus: 'error', errorMessage: shortErr };
        }
        return copy;
      });
      return null;
    }
  };

  // Run sequential uploads for pending or retry items
  const initiateUploadQueue = async (targetPhotos: OptimizedPhoto[]) => {
    setIsUploading(true);
    setUploadGlobalError(null);
    setUploadIndex(0);
    setTotalUploads(targetPhotos.length);

    const completedIds: string[] = [];

    for (let i = 0; i < targetPhotos.length; i++) {
      setUploadIndex(i + 1);
      const photo = targetPhotos[i];
      const createdId = await uploadSinglePhoto(photo.id);
      if (createdId) {
        completedIds.push(createdId);
      }
    }

    const updatedIds = Array.from(new Set([...uploadedPhotoIds, ...completedIds]));
    setUploadedPhotoIds(updatedIds);

    // Refresh parents gallery list trigger
    try {
      await onSuccess({
        carModelId: selectedVehicleId,
        carModelName: selectedVehicleObj?.name || '',
        albumId: selectedAlbumId,
        albumName: selectedAlbumObj?.name || '',
        type: catalogType === 'car_images' ? 'car' : 'accessory',
        uploadedPhotoIds: updatedIds
      });
    } catch (refreshErr) {
      console.error("Lỗi khi load lại dữ liệu từ Firestore:", refreshErr);
    }

    setIsUploading(false);
  };

  // Submit and Upload Images sequentially
  const handleSubmitAll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (optimizedPhotos.length === 0) {
      setUploadGlobalError('Danh sách trống. Vui lòng chọn ít nhất 1 ảnh thiết bị.');
      return;
    }
    if (!selectedVehicleId) {
      setUploadGlobalError('Chưa chọn dòng xe liên kết.');
      return;
    }
    if (!selectedAlbumId) {
      setUploadGlobalError('Không định vị được Album đích. Vui lòng kiểm tra lại thiết lập.');
      return;
    }

    setUploadedPhotoIds([]);
    const pendingQueue = optimizedPhotos.filter(p => p.uploadStatus !== 'success');
    await initiateUploadQueue(pendingQueue);
  };

  // Trigger retry flow dynamically for a single photo
  const handleSingleRetry = async (photoId: string) => {
    setIsUploading(true);
    setUploadGlobalError(null);
    const createdId = await uploadSinglePhoto(photoId);
    
    let updatedIds = uploadedPhotoIds;
    if (createdId) {
      updatedIds = Array.from(new Set([...uploadedPhotoIds, createdId]));
      setUploadedPhotoIds(updatedIds);
    }
    
    try {
      await onSuccess({
        carModelId: selectedVehicleId,
        carModelName: selectedVehicleObj?.name || '',
        albumId: selectedAlbumId,
        albumName: selectedAlbumObj?.name || '',
        type: catalogType === 'car_images' ? 'car' : 'accessory',
        uploadedPhotoIds: updatedIds
      });
    } catch (refreshErr) {
      console.error(refreshErr);
    }
    setIsUploading(false);
  };

  // Trigger upload retry flow for all failed items
  const handleRetryFailed = async () => {
    const failedQueue = optimizedPhotos.filter(p => p.uploadStatus === 'error');
    if (failedQueue.length === 0) return;
    await initiateUploadQueue(failedQueue);
  };

  if (!isOpen) return null;

  // Compute stats of uploads to show on overlay
  const totalSuccessCount = optimizedPhotos.filter(p => p.uploadStatus === 'success').length;
  const totalErrorCount = optimizedPhotos.filter(p => p.uploadStatus === 'error').length;
  const hasFinishedUploading = totalSuccessCount + totalErrorCount === optimizedPhotos.length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-0 md:p-4 bg-neutral-950/90 backdrop-blur-md overflow-hidden">
      <motion.div
        initial={{ opacity: 0, y: 30, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 30, scale: 0.98 }}
        className="bg-neutral-900 border border-neutral-800 rounded-none md:rounded-2xl w-full h-full md:h-[90vh] md:max-w-xl text-white shadow-2xl flex flex-col justify-between overflow-hidden relative"
      >
        {/* HEADER SECTION WITH PROGRESS TRACKER */}
        <div className="bg-neutral-950 border-b border-neutral-800 px-5 py-4 shrink-0 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#EB0A1E] block animate-pulse"></span>
              <h3 className="font-black text-sm tracking-widest uppercase">TOYOTA SALES UPLOADER</h3>
            </div>
            
            <button 
              type="button"
              onClick={() => {
                if (!isUploading && !isOptimizing) onClose();
              }}
              className="p-1 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded-full transition-all cursor-pointer disabled:opacity-20"
              disabled={isUploading || isOptimizing}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Stepper visual tracking */}
          <div className="flex items-center justify-between gap-1 mt-1 text-[11px] font-mono select-none px-1">
            <div className={`flex items-center gap-1.5 pb-1 border-b-2 transition-all ${step >= 1 ? 'border-[#EB0A1E] text-[#EB0A1E] font-bold' : 'border-neutral-800 text-neutral-500'}`}>
              <span className="w-4 h-4 rounded-full bg-neutral-900 border border-neutral-800 flex items-center justify-center text-[10px]">1</span>
              <span>Lưu xe</span>
            </div>
            <div className="h-[1px] bg-neutral-800 flex-1 mx-2"></div>
            <div className={`flex items-center gap-1.5 pb-1 border-b-2 transition-all ${step >= 2 ? 'border-[#EB0A1E] text-[#EB0A1E] font-bold' : 'border-neutral-800 text-neutral-500'}`}>
              <span className="w-4 h-4 rounded-full bg-neutral-900 border border-neutral-800 flex items-center justify-center text-[10px]">2</span>
              <span>Chụp ảnh</span>
            </div>
            <div className="h-[1px] bg-neutral-800 flex-1 mx-2"></div>
            <div className={`flex items-center gap-1.5 pb-1 border-b-2 transition-all ${step >= 3 ? 'border-[#EB0A1E] text-[#EB0A1E] font-bold' : 'border-neutral-800 text-neutral-500'}`}>
              <span className="w-4 h-4 rounded-full bg-neutral-900 border border-neutral-800 flex items-center justify-center text-[10px]">3</span>
              <span>Gửi ảnh</span>
            </div>
          </div>
        </div>

        {/* CORE OPTIMIZIER AND UPLOADER OVERLAYS */}
        <AnimatePresence>
          {isOptimizing && (
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-x-0 top-[110px] bottom-0 bg-neutral-950/95 z-50 flex flex-col items-center justify-center p-8 text-center"
            >
              <Loader2 className="w-14 h-14 text-red-500 animate-spin mb-4" />
              <h4 className="font-extrabold text-neutral-100 text-lg">Đang Tối Ưu Hóa Hình Ảnh</h4>
              <p className="text-xs text-neutral-400 mt-2 max-w-xs leading-relaxed">
                Đang xử lý hình ảnh {optimizingIndex} trên {optimizingTotal} ảnh gốc.
              </p>
              <p className="text-[10px] text-neutral-500 font-mono mt-1">Đang tạo WebP (FullHD 1920px & Thumbnail 480px) trực tiếp bằng Canvas...</p>
              
              <div className="w-full max-w-xs bg-neutral-905 border border-neutral-800 h-3 rounded-full mt-6 overflow-hidden">
                <div 
                  className="bg-[#EB0A1E] h-full rounded-full transition-all duration-300 shadow-[0_0_10px_#EB0A1E]" 
                  style={{ width: `${(optimizingIndex / optimizingTotal) * 100}%` }}
                />
              </div>
              <span className="text-[10px] font-mono text-neutral-400 mt-2">
                {Math.round((optimizingIndex / optimizingTotal) * 100)}%
              </span>
            </motion.div>
          )}

          {isUploading && (
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="absolute inset-0 bg-neutral-950/95 z-50 flex flex-col p-6 items-center justify-center text-center overflow-y-auto"
            >
              <Loader2 className="w-14 h-14 text-red-500 animate-spin mb-4 shrink-0" />
              <h4 className="font-extrabold text-[#EB0A1E] text-lg tracking-wider">ĐANG TẢI LÊN TOYOTA CLOUD STORAGE</h4>
              
              <p className="text-xs text-neutral-400 mt-1">
                Tiến độ: {uploadIndex} / {totalUploads} ảnh
              </p>

              <div className="w-full max-w-xs bg-neutral-900 border border-neutral-800 h-3 rounded-full mt-4 overflow-hidden shrink-0">
                <div 
                  className="bg-[#EB0A1E] h-full rounded-full transition-all duration-300 shadow-[0_0_10px_#EB0A1E]" 
                  style={{ width: `${(uploadIndex / totalUploads) * 100}%` }}
                />
              </div>

              {/* Individual item tracking inside progress list */}
              <div className="w-full max-w-sm mt-6 border border-neutral-800 bg-neutral-900/50 rounded-xl p-3.5 space-y-2 max-h-56 overflow-y-auto scrollbar-thin">
                <p className="text-[10px] font-mono text-neutral-400 uppercase tracking-widest text-left block border-b border-neutral-800 pb-1.5">DANH SÁCH KHAI BÁO TẢI LÊN</p>
                {optimizedPhotos.map((photo) => (
                  <div key={photo.id} className="flex items-center justify-between text-xs py-1 text-left">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <img src={photo.previewUrl} alt="Thumbnail preview" className="w-7 h-7 object-cover rounded-md border border-neutral-800 shrink-0" />
                      <span className="truncate text-neutral-300 font-mono text-[11px] flex-1">{photo.originalName}</span>
                    </div>

                    <div className="shrink-0 ml-2 font-mono text-[10px]">
                      {photo.uploadStatus === 'pending' && (
                        <span className="text-neutral-500">Đang chờ...</span>
                      )}
                      {photo.uploadStatus === 'uploading' && (
                        <span className="text-cyan-400 animate-pulse font-bold">Đang tải...</span>
                      )}
                      {photo.uploadStatus === 'success' && (
                        <span className="text-emerald-400 font-bold flex items-center gap-1">
                          Thành công <Check className="w-3 h-3" />
                        </span>
                      )}
                      {photo.uploadStatus === 'error' && (
                        <span className="text-rose-400 font-bold">Lỗi</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </motion.div>
          )}

          {/* UPLOAD QUEUE CONCLUDED RESULTS SCREEN */}
          {!isUploading && !isOptimizing && optimizedPhotos.length > 0 && hasFinishedUploading && (
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="absolute inset-0 bg-neutral-950 z-50 flex flex-col p-6 items-center justify-center text-center overflow-y-auto"
            >
              {totalErrorCount > 0 ? (
                <>
                  <AlertCircle className="w-16 h-16 text-[#EB0A1E] mb-3" />
                  <h4 className="font-black text-xl text-white">HOÀN TẤT VỚI LỖI PHÁT SINH</h4>
                  <p className="text-xs text-neutral-400 mt-2 max-w-sm leading-relaxed">
                    Đã tải lên thành công <span className="text-emerald-400 font-extrabold">{totalSuccessCount}</span> ảnh.
                    Có <span className="text-[#EB0A1E] font-extrabold">{totalErrorCount}</span> ảnh gặp sự cố kết nối hoặc bộ nhớ Storage bị gián đoạn.
                  </p>

                  {/* Failed files panel view */}
                  <div className="w-full max-w-sm mt-5 bg-neutral-900 border border-neutral-800 rounded-xl p-3.5 space-y-2 max-h-48 overflow-y-auto">
                    {optimizedPhotos.filter(p => p.uploadStatus === 'error').map((photo) => (
                      <div key={photo.id} className="flex items-center justify-between py-1 border-b border-neutral-850 last:border-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <img src={photo.previewUrl} alt="Fail preview" className="w-6 h-6 object-cover rounded border border-rose-950" />
                          <span className="text-[11px] font-mono truncate text-neutral-400">{photo.originalName}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleSingleRetry(photo.id)}
                          className="px-2.5 py-1 bg-[#EB0A1E] hover:bg-red-600 rounded text-[10px] font-bold text-white transition-all cursor-pointer"
                        >
                          Thử lại
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-col gap-2 w-full max-w-xs mt-6">
                    <button
                      type="button"
                      onClick={handleRetryFailed}
                      className="w-full bg-[#EB0A1E] hover:bg-[#ff1e32] py-3 rounded-xl text-xs font-bold text-white transition-all shadow-md flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      Thử lại tất cả ảnh lỗi ({totalErrorCount})
                    </button>
                    <button
                      type="button"
                      onClick={handleReset}
                      className="w-full bg-neutral-900 hover:bg-neutral-800 text-neutral-300 py-2.5 rounded-xl text-xs font-bold transition-all border border-neutral-800 cursor-pointer"
                    >
                      Bỏ qua & Tải lô mới
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="w-16 h-16 rounded-full bg-emerald-900/30 border border-emerald-500/50 flex items-center justify-center text-emerald-400 mb-4 animate-bounce">
                    <CheckCircle2 className="w-9 h-9" />
                  </div>
                  <h4 className="font-black text-xl text-white tracking-wide uppercase">TẢI LÊN TOÀN BỘ THÀNH CÔNG!</h4>
                  <p className="text-xs text-neutral-400 mt-2 max-w-xs leading-relaxed">
                    Đã lưu đồng bộ tệp và hoàn thành đồng bộ dữ liệu của <span className="text-emerald-400 font-extrabold">{totalSuccessCount} tệp ảnh đã nén</span> lên hệ thống Toyota Hà Đông thành công.
                  </p>

                  <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-3 mt-4 text-[11px] text-neutral-400 font-mono w-full max-w-xs text-left">
                    <div className="flex justify-between py-1 border-b border-neutral-850">
                      <span>Dòng xe:</span>
                      <span className="text-white font-bold">{selectedVehicleObj?.name}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-neutral-850">
                      <span>Phân loại:</span>
                      <span className="text-white font-bold">{catalogType === 'car_images' ? 'Ảnh xe' : 'Phụ kiện'}</span>
                    </div>
                    <div className="flex justify-between py-1">
                      <span>Nhóm lưu:</span>
                      <span className="text-red-400 font-bold">{selectedAlbumObj?.name}</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 w-full max-w-xs mt-6">
                    <button
                      type="button"
                      onClick={() => {
                        const result = {
                          carModelId: selectedVehicleId,
                          carModelName: selectedVehicleObj?.name || '',
                          albumId: selectedAlbumId,
                          albumName: selectedAlbumObj?.name || '',
                          type: catalogType === 'car_images' ? ('car' as const) : ('accessory' as const),
                          uploadedPhotoIds: uploadedPhotoIds,
                          uploadedAt: Date.now()
                        };
                        
                        if (onViewUploaded) {
                          onViewUploaded(result);
                        }
                        onClose();
                      }}
                      className="w-full bg-[#EB0A1E] hover:bg-neutral-900 border border-[#EB0A1E] text-white hover:text-white py-3 rounded-xl text-xs font-bold transition-all shadow-md cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      Xem ngay ảnh vừa upload
                    </button>
                    <button
                      type="button"
                      onClick={handleReset}
                      className="w-full bg-neutral-900 border border-neutral-800 hover:bg-neutral-800 text-neutral-200 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer"
                    >
                      Tiếp tục tải thêm ảnh khác
                    </button>
                  </div>
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* STEP 1: CHỌN NƠI LƯU ẢNH (SELECT LOCATION) */}
        {step === 1 && (
          <div className="flex-1 flex flex-col justify-between overflow-y-auto p-5 space-y-5">
            <div className="space-y-4">
              <div className="bg-neutral-950 p-4 border border-neutral-850 rounded-xl flex items-start gap-3">
                <Info className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
                <p className="text-[11px] text-neutral-400 leading-relaxed text-left">
                   Hãy chọn phân loại trưng bày, dòng xe tương ứng và thư mục lưu trữ phù hợp dưới đây. Giao diện thân thiết gọn gàng.
                </p>
              </div>

              {/* Context Banner indicating auto-routing (YÊU CẦU 6) */}
              {uploadContext && uploadContext.targetAlbumName && (
                <div className="bg-red-950/20 border border-[#EB0A1E]/30 rounded-xl p-4 text-left space-y-1.5 animate-fade-in select-none">
                  <div className="flex items-center gap-1.5 text-xs text-[#EB0A1E] font-black uppercase tracking-wider font-mono">
                    <span className="w-2 h-2 rounded-full bg-[#EB0A1E] animate-pulse shrink-0"></span>
                    <span>Đang thêm ảnh vào album: {uploadContext.targetAlbumName}</span>
                  </div>
                  <div className="text-[11px] text-neutral-400 font-sans leading-normal space-y-0.5 pl-3.5">
                    <div>&bull; Dòng xe áp dụng: <strong className="text-neutral-200">{uploadContext.targetVehicleName || selectedVehicleObj?.name}</strong></div>
                    <div>&bull; Phân loại: <strong className="text-neutral-200">{catalogType === 'accessory_images' ? 'Trang bị phụ kiện' : 'Ảnh xe thực tế'}</strong></div>
                  </div>
                </div>
              )}

              {/* 1. Image Category (Car Gallery vs Accessories) Split */}
              <div className="space-y-1.5 text-left">
                <label className="text-[11px] font-black text-[#EB0A1E] uppercase tracking-wider block font-mono font-bold">1. Phân loại ảnh trưng bày *</label>
                 <div className="grid grid-cols-2 gap-3.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (!uploadContext) {
                        setCatalogType('car_images');
                      }
                    }}
                    className={`flex items-center justify-center gap-2 py-3 rounded-xl border text-xs font-bold transition-all duration-200 ${
                      uploadContext ? 'cursor-not-allowed opacity-75' : 'cursor-pointer'
                    } ${
                      catalogType === 'car_images' 
                        ? 'border-[#EB0A1E] bg-[#EB0A1E]/10 text-white font-heavy shadow-inner shadow-black/40' 
                        : 'border-neutral-800 bg-neutral-950 text-neutral-400 hover:text-white'
                    }`}
                  >
                    <ImageIcon className="w-4 h-4 shrink-0" />
                    <span>Ảnh xe thực tế</span>
                  </button>
                  
                  <button
                    type="button"
                    onClick={() => {
                      if (!uploadContext) {
                        setCatalogType('accessory_images');
                      }
                    }}
                    className={`flex items-center justify-center gap-2 py-3 rounded-xl border text-xs font-bold transition-all duration-200 ${
                      uploadContext ? 'cursor-not-allowed opacity-75' : 'cursor-pointer'
                    } ${
                      catalogType === 'accessory_images' 
                        ? 'border-[#EB0A1E] bg-[#EB0A1E]/10 text-white font-heavy shadow-inner shadow-black/40' 
                        : 'border-neutral-800 bg-neutral-950 text-neutral-400 hover:text-white'
                    }`}
                  >
                    <Palette className="w-4 h-4 shrink-0" />
                    <span>Trang bị phụ kiện</span>
                  </button>
                </div>
              </div>

              {/* 2. Dòng xe tương ứng */}
              {catalogType === 'car_images' ? (
                <div className="space-y-1.5 text-left">
                  <label className="text-[11px] font-black text-neutral-400 uppercase tracking-wider block font-mono">2. Dòng xe tương ứng *</label>
                  <div className="relative">
                    <select
                      value={selectedVehicleId}
                      disabled={!!uploadContext}
                      onChange={(e) => {
                        setSelectedVehicleId(e.target.value);
                      }}
                      className="w-full bg-neutral-955 border border-neutral-850 text-white rounded-xl px-4 py-3 text-xs focus:border-[#EB0A1E] focus:outline-none focus:ring-1 focus:ring-[#EB0A1E] appearance-none disabled:opacity-75 disabled:cursor-not-allowed"
                    >
                      <option value="" disabled>-- Chọn dòng xe của xe --</option>
                      {vehicles.map((v) => (
                        <option key={v.id} value={v.id}>{v.name}</option>
                      ))}
                    </select>
                    <div className="absolute inset-y-0 right-4 flex items-center pointer-events-none text-neutral-400">
                      <Sliders className="w-4 h-4" />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-3.5 text-left bg-neutral-950/60 p-4 border border-neutral-850 rounded-xl">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-black text-neutral-400 uppercase tracking-wider block font-mono">2. Dòng xe áp dụng phụ kiện *</label>
                    <label className="flex items-center gap-2 text-xs font-bold text-neutral-200 cursor-pointer">
                      <input 
                        type="checkbox" 
                        checked={applyToAllVehicles}
                        onChange={(e) => setApplyToAllVehicles(e.target.checked)}
                        className="rounded border-neutral-700 text-[#EB0A1E] focus:ring-[#EB0A1E] h-4 w-4 bg-neutral-950"
                      />
                      <span>Áp dụng cho tất cả dòng xe</span>
                    </label>
                  </div>

                  {!applyToAllVehicles && (
                    <div className="space-y-1.5">
                      <span className="text-[10px] text-neutral-500 font-bold block">Tích chọn các dòng xe tương thích:</span>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-40 overflow-y-auto pr-1">
                        {vehicles.map((v) => {
                          const isChecked = applicableVehicleIds.includes(v.id);
                          return (
                            <button
                              key={v.id}
                              type="button"
                              onClick={() => {
                                setApplicableVehicleIds(prev => {
                                  if (prev.includes(v.id)) {
                                    return prev.filter(id => id !== v.id);
                                  } else {
                                    return [...prev, v.id];
                                  }
                                });
                              }}
                              className={`py-2 px-3 text-left rounded-lg text-[11px] font-bold border transition-all truncate cursor-pointer ${
                                isChecked 
                                  ? 'bg-[#EB0A1E]/10 border-[#EB0A1E] text-white font-extrabold' 
                                  : 'bg-neutral-950 border-neutral-850 text-neutral-450 hover:text-white hover:border-neutral-700'
                              }`}
                            >
                              {isChecked ? '✓ ' : '+ '} {v.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-neutral-400 block">Danh mục phụ kiện phụ (Ví dụ: Thảm sàn, Camera hành trình...)</label>
                    <input
                      type="text"
                      value={accessoryCategory}
                      onChange={(e) => setAccessoryCategory(e.target.value)}
                      placeholder="Thảm sàn, Phim cách nhiệt, Camera..."
                      className="w-full bg-neutral-950 border border-neutral-800 text-white rounded-lg px-3 py-2 text-xs focus:border-red-500 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {/* 3. Chọn album lưu ảnh */}
              <div className="space-y-3.5 text-left">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-black text-neutral-400 uppercase tracking-wider block font-mono">
                    3. Chọn album lưu ảnh * {catalogType === 'accessory_images' && '(Có thể chọn nhiều)'}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setNewAlbumVehicleId(catalogType === 'accessory_images' ? 'global' : selectedVehicleId);
                      setNewAlbumCatalogType(catalogType);
                      setIsCreatingAlbum(true);
                    }}
                    className="text-[11px] font-bold text-red-450 hover:text-red-300 flex items-center gap-1.5 bg-red-950/45 px-2.5 py-1.5 rounded-lg border border-red-900/30 transition-all cursor-pointer"
                  >
                    <FolderPlus className="w-3.5 h-3.5 shrink-0 animate-pulse text-red-500" />
                    <span>Tạo Album Mới</span>
                  </button>
                </div>

                {catalogType === 'accessory_images' && (
                  <div className="space-y-3">
                    {/* Album đã chọn */}
                    <div className="bg-neutral-950 p-3.5 border border-neutral-850 rounded-xl space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-black text-neutral-400 uppercase tracking-wider block font-mono">
                          Album phụ kiện đã chọn ({selectedAlbumIds.length})
                        </span>
                        {selectedAlbumIds.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setSelectedAlbumIds([])}
                            className="text-[10px] text-neutral-500 hover:text-red-400 font-bold"
                          >
                            Xóa tất cả
                          </button>
                        )}
                      </div>
                      {selectedAlbumIds.length > 0 ? (
                        <div className="flex flex-wrap gap-2 max-h-32 overflow-y-auto pr-1">
                          {selectedAlbumIds.map(id => {
                            const albumItem = allAvailableAlbums.find(a => a.id === id);
                            if (!albumItem) return null;
                            const displayAlbumName = albumItem.name || albumItem.title || "Album chưa đặt tên";
                            const displayVehicleName = getAlbumVehicleDisplayName(albumItem);
                            return (
                              <div
                                key={id}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#EB0A1E]/10 border border-[#EB0A1E]/30 rounded-lg text-xs text-neutral-200"
                              >
                                <span className="font-bold">{displayAlbumName}</span>
                                <span className="text-neutral-500 text-[10px]">&bull;</span>
                                <span className="text-neutral-400 text-[10px]">{displayVehicleName}</span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedAlbumIds(prev => prev.filter(item => item !== id));
                                  }}
                                  className="hover:bg-red-950/40 p-0.5 rounded text-neutral-400 hover:text-red-500 transition-colors cursor-pointer ml-0.5"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <span className="text-xs text-neutral-500 italic block">Chưa chọn album phụ kiện.</span>
                      )}
                    </div>

                    {/* Tìm kiếm */}
                    <div className="relative">
                      <input
                        type="text"
                        value={accessorySearchQuery}
                        onChange={(e) => setAccessorySearchQuery(e.target.value)}
                        placeholder="Tìm album theo tên hoặc dòng xe..."
                        className="w-full bg-neutral-950 border border-neutral-800 text-white rounded-xl pl-4 pr-10 py-3 text-xs focus:border-[#EB0A1E] focus:outline-none focus:ring-1 focus:ring-[#EB0A1E] transition-all"
                      />
                      {accessorySearchQuery ? (
                        <button
                          type="button"
                          onClick={() => setAccessorySearchQuery('')}
                          className="absolute inset-y-0 right-3 flex items-center text-neutral-400 hover:text-white"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      ) : (
                        <div className="absolute inset-y-0 right-4 flex items-center pointer-events-none text-neutral-400">
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                          </svg>
                        </div>
                      )}
                    </div>

                    {/* Bộ lọc đơn giản */}
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1.5 scrollbar-thin snap-x">
                      {[
                        { id: 'all', label: 'Tất cả' },
                        { id: 'global', label: 'Dùng chung' },
                        { id: 'vehicle', label: 'Theo dòng xe' },
                        { id: 'selected', label: `Đã chọn (${selectedAlbumIds.length})` }
                      ].map((chip) => {
                        const isActive = accessoryFilterChip === chip.id;
                        return (
                          <button
                            key={chip.id}
                            type="button"
                            onClick={() => setAccessoryFilterChip(chip.id as any)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap snap-align-start transition-all cursor-pointer ${
                              isActive
                                ? 'bg-[#EB0A1E] text-white shadow-md font-extrabold'
                                : 'bg-neutral-950 border border-neutral-850 text-neutral-450 hover:text-white'
                            }`}
                          >
                            {chip.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {catalogType === 'accessory_images' ? (
                  filteredAccessoryAlbums.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-72 overflow-y-auto pr-1">
                      {filteredAccessoryAlbums.map((albumItem) => {
                        const isSelected = selectedAlbumIds.includes(albumItem.id);
                        const photoCount = images ? images.filter(img => img.albumIds && img.albumIds.includes(albumItem.id)).length : 0;
                        const displayAlbumName = albumItem.name || albumItem.title || "Album chưa đặt tên";
                        const displayVehicleName = getAlbumVehicleDisplayName(albumItem);
                        const isGlobalAlbum = isGlobalAlbumCheck(albumItem);

                        return (
                          <button
                            key={albumItem.id}
                            type="button"
                            onClick={() => {
                              setSelectedAlbumIds(prev => {
                                if (prev.includes(albumItem.id)) {
                                  return prev.filter(id => id !== albumItem.id);
                                } else {
                                  return [...prev, albumItem.id];
                                }
                              });
                            }}
                            className={`p-3.5 rounded-xl text-left border-2 transition-all duration-300 cursor-pointer min-h-[64px] flex flex-col justify-between relative overflow-hidden ${
                              isSelected
                                ? 'border-[#EB0A1E] bg-[#EB0A1E]/15 shadow-[0_0_12px_rgba(235,10,30,0.25)] ring-1 ring-[#EB0A1E]'
                                : 'border-neutral-850 bg-neutral-950 hover:bg-neutral-900 text-neutral-300 hover:border-neutral-700'
                            }`}
                          >
                            <div className="space-y-1 w-full">
                              <div className="flex items-start justify-between gap-2">
                                <div className="space-y-0.5 min-w-0 flex-1">
                                  <h4 className={`font-extrabold text-xs tracking-wide truncate ${isSelected ? 'text-red-400 font-black' : 'text-white'}`}>
                                    📁 {displayAlbumName}
                                  </h4>
                                  <p className="text-[10px] text-neutral-400 font-medium truncate">
                                    {displayVehicleName}
                                  </p>
                                </div>
                                {isSelected && (
                                  <span className="text-[9px] font-black uppercase bg-[#EB0A1E] text-white px-1.5 py-0.5 rounded tracking-wide shadow-sm shrink-0 flex items-center gap-0.5">
                                    <Check className="w-2.5 h-2.5" /> Ok
                                  </span>
                                )}
                              </div>
                              {albumItem.description ? (
                                <p className="text-[10px] text-neutral-500 line-clamp-1 leading-relaxed mt-1">
                                  {albumItem.description}
                                </p>
                              ) : null}
                            </div>
                            <div className="flex items-center justify-between mt-3 pt-2 border-t border-neutral-900/60 text-[9px] font-mono text-neutral-500">
                              <span className="text-[9px] font-semibold text-neutral-450">
                                {isGlobalAlbum ? "Dùng chung" : "Theo dòng xe"}
                              </span>
                              <span className={`px-1.5 py-0.5 rounded ${isSelected ? 'bg-red-950/40 text-red-300 font-bold' : 'bg-neutral-900 text-neutral-400'}`}>
                                {photoCount} ảnh
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="text-center p-6 border border-dashed border-neutral-800 rounded-2xl bg-neutral-950/40 space-y-3">
                      <p className="text-[11px] text-neutral-400 leading-normal">
                        Không tìm thấy album phụ kiện nào khớp với bộ lọc/tìm kiếm hiện tại.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setNewAlbumVehicleId(catalogType === 'accessory_images' ? 'global' : selectedVehicleId);
                          setNewAlbumCatalogType(catalogType);
                          setIsCreatingAlbum(true);
                        }}
                        className="mx-auto text-xs font-bold text-white bg-[#EB0A1E] hover:bg-[#ff1e32] flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl shadow-md transition-all cursor-pointer"
                      >
                        <FolderPlus className="w-4 h-4 shrink-0" />
                        <span>Tạo album mới ngay</span>
                      </button>
                    </div>
                  )
                ) : (
                  albumsToDisplay.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-72 overflow-y-auto pr-1">
                      {albumsToDisplay.map((albumItem) => {
                        const isSelected = selectedAlbumId === albumItem.id;
                        const photoCount = images ? images.filter(img => img.albumIds && img.albumIds.includes(albumItem.id)).length : 0;
                        
                        return (
                          <button
                            key={albumItem.id}
                            type="button"
                            onClick={() => setSelectedAlbumId(albumItem.id)}
                            className={`p-3.5 rounded-xl text-left border-2 transition-all duration-300 cursor-pointer min-h-[64px] flex flex-col justify-between relative overflow-hidden ${
                              isSelected
                                ? 'border-[#EB0A1E] bg-[#EB0A1E]/15 shadow-[0_0_12px_rgba(235,10,30,0.25)] ring-1 ring-[#EB0A1E]'
                                : 'border-neutral-850 bg-neutral-950 hover:bg-neutral-900 text-neutral-300 hover:border-neutral-700'
                            }`}
                          >
                            <div className="space-y-1 w-full">
                              <div className="flex items-start justify-between gap-2">
                                <div className="space-y-0.5 min-w-0 flex-1">
                                  <h4 className={`font-extrabold text-xs tracking-wide truncate ${isSelected ? 'text-red-400 font-black' : 'text-white'}`}>
                                    📁 {albumItem.name || albumItem.title || "Album chưa đặt tên"}
                                  </h4>
                                  <p className="text-[10px] text-neutral-400 font-medium truncate">
                                    {getAlbumVehicleDisplayName(albumItem)}
                                  </p>
                                </div>
                                {isSelected && (
                                  <span className="text-[9px] font-black uppercase bg-[#EB0A1E] text-white px-1.5 py-0.5 rounded tracking-wide shadow-sm shrink-0 flex items-center h-4 mt-0.5">
                                    Đang chọn
                                  </span>
                                )}
                              </div>
                              {albumItem.description ? (
                                <p className="text-[10px] text-neutral-400 line-clamp-1 leading-relaxed mt-0.5">
                                  {albumItem.description}
                                </p>
                              ) : (
                                <p className="text-[10px] text-neutral-600 italic line-clamp-1 leading-relaxed mt-0.5">
                                  Không có mô tả album
                                </p>
                              )}
                            </div>
                            <div className="flex items-center justify-between mt-3 pt-2 border-t border-neutral-900/60 text-[9px] font-mono text-neutral-500">
                              <span>Sức chứa:</span>
                              <span className={`px-1.5 py-0.5 rounded ${isSelected ? 'bg-red-950/40 text-red-300 font-bold' : 'bg-neutral-900 text-neutral-400'}`}>
                                {photoCount} ảnh
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="text-center p-6 border border-dashed border-neutral-800 rounded-2xl bg-neutral-950/40 space-y-3">
                      <p className="text-[11px] text-neutral-400 leading-normal">
                        Mẫu xe hiện thời chưa có album hoạt động nào thuộc danh mục phân loại này.
                        <br /> Nhấp nút bên dưới để khởi tạo một album mới bắt đầu lưu giữ tài nguyên tư vấn.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setNewAlbumVehicleId(selectedVehicleId);
                          setNewAlbumCatalogType(catalogType);
                          setIsCreatingAlbum(true);
                        }}
                        className="mx-auto text-xs font-bold text-white bg-[#EB0A1E] hover:bg-[#ff1e32] flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl shadow-md transition-all cursor-pointer"
                      >
                        <FolderPlus className="w-4 h-4 shrink-0" />
                        <span>Tạo album mới ngay</span>
                      </button>
                    </div>
                  )
                )}
              </div>
            </div>

            {/* Step navigation bottom bar */}
            <div className="pt-4 border-t border-neutral-850 flex justify-end">
              <button
                type="button"
                disabled={catalogType === 'accessory_images' ? selectedAlbumIds.length === 0 : !selectedAlbumId}
                onClick={() => setStep(2)}
                className="bg-[#EB0A1E] hover:bg-[#ff1e32] disabled:bg-neutral-800 disabled:opacity-40 text-white min-h-[44px] px-6 py-2.5 rounded-xl text-xs font-bold tracking-widest uppercase transition-all flex items-center justify-center gap-1 cursor-pointer"
              >
                <span>TIẾP THEO: CHỤP & CHỌN ẢNH</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: CHỤP HOẶC CHỌN ẢNH (SELECT OR CAPTURE PHOTOS) */}
        {step === 2 && (
          <div className="flex-1 flex flex-col justify-between overflow-y-auto p-5 space-y-4">
            <div className="space-y-4">
              {/* Back button and label */}
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="flex items-center gap-1.5 text-neutral-400 hover:text-white text-xs font-bold cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Nơi lưu ảnh</span>
                </button>
                <span className="text-[10px] font-mono shrink bg-neutral-950 border border-neutral-800 px-2 py-1 rounded-md text-neutral-400 block max-w-xs truncate">
                  🎯 Nơi lưu: {selectedVehicleObj?.name} &rsaquo; {selectedAlbumObj?.name}
                </span>
              </div>

              {/* 3 Action Options for capturing/choosing files */}
              <div className="flex flex-col gap-3">
                {/* 1. Continuous Camera Capture */}
                <button
                  type="button"
                  onClick={() => setIsContinuousCapturing(true)}
                  className="w-full bg-gradient-to-r from-[#EB0A1E] to-red-700 hover:from-red-600 hover:to-red-750 active:scale-[0.99] hover:scale-[1.005] transition-all rounded-2xl p-4.5 text-center cursor-pointer flex flex-col items-center justify-center border border-red-500 shadow-md min-h-[110px]"
                >
                  <Camera className="w-8 h-8 text-white mb-2 animate-pulse" />
                  <span className="text-sm font-extrabold text-white">Chụp liên tiếp (Mẫu xe & Phụ kiện)</span>
                  <p className="text-[10px] text-red-100 font-medium mt-1">Chụp liên tục nhiều hình góc xe nhanh chóng không ngắt quãng</p>
                </button>

                <div className="grid grid-cols-2 gap-3">
                  {/* 2. Single Photo Capture */}
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className="bg-neutral-900/60 border border-neutral-850 hover:bg-neutral-900 hover:border-neutral-700 active:scale-[0.98] transition-all rounded-xl p-4 text-center cursor-pointer flex flex-col items-center justify-center min-h-[96px]"
                  >
                    <div className="w-8 h-8 bg-neutral-950 rounded-full flex items-center justify-center border border-neutral-800 text-neutral-300 mb-1.5">
                      <Camera className="w-4.5 h-4.5" />
                    </div>
                    <span className="text-xs font-bold text-neutral-200">Chụp 1 ảnh</span>
                    <p className="text-[9px] text-neutral-500 mt-0.5 font-sans">Dùng bộ chụp mặc định</p>
                  </button>

                  {/* 3. Photo Library Pick */}
                  <button
                    type="button"
                    onClick={() => libraryInputRef.current?.click()}
                    className="bg-neutral-950 border border-neutral-850 hover:bg-neutral-900 hover:border-neutral-750 hover:scale-[1.01] active:scale-[0.98] transition-all rounded-xl p-4 text-center cursor-pointer flex flex-col items-center justify-center min-h-[96px]"
                  >
                    <div className="w-8 h-8 bg-neutral-950 rounded-full flex items-center justify-center border border-neutral-800 text-neutral-300 mb-1.5">
                      <ImageIcon className="w-4.5 h-4.5" />
                    </div>
                    <span className="text-sm font-extrabold text-neutral-200">Chọn từ thư viện</span>
                    <p className="text-[9px] text-neutral-500 font-sans mt-0.5 font-sans">Nhiều tệp cùng lúc</p>
                  </button>
                </div>
              </div>

              {/* Hidden System Device triggers */}
              <input 
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(e) => handleFilesChange(e.target.files)}
                className="hidden"
              />
              <input 
                ref={libraryInputRef}
                type="file"
                multiple
                accept="image/*"
                onChange={(e) => handleFilesChange(e.target.files)}
                className="hidden"
              />

              {/* Optimization result card metrics */}
              {optimizedPhotos.length > 0 && (
                <div className="space-y-3.5 bg-neutral-950 p-4 border border-neutral-850 rounded-xl">
                  <div className="flex flex-col gap-1 text-left">
                    <span className="text-xs font-extrabold text-emerald-400 animate-pulse flex items-center gap-1">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{optimizedPhotos.length} ảnh đã nén WebP thành công</span>
                    </span>
                    <span className="text-[10px] text-neutral-400 font-mono">
                      Tổng kích cỡ lưu trữ đám mây: <span className="font-bold text-white">{optimizedSizeSummary}</span> (Nén tự động display & thumbnail)
                    </span>
                  </div>

                  {/* Compact Preview Grid limit 6 photos */}
                  <div>
                    <p className="text-[9px] font-mono text-neutral-500 text-left mb-1.5 uppercase tracking-wider">Xem nhanh tệp ({optimizedPhotos.length} hình)</p>
                    <div className="grid grid-cols-6 gap-2">
                      {optimizedPhotos.slice(0, expandAllPhotos ? 999 : 6).map((ph, idx) => (
                        <div key={ph.id} className="relative aspect-square rounded overflow-hidden bg-neutral-900 border border-neutral-800 group">
                          <img src={ph.previewUrl} alt="Quick thumbnail preview" className="w-full h-full object-cover" />
                          <button
                            type="button"
                            onClick={() => removeImage(ph.id)}
                            className="absolute top-0.5 right-0.5 bg-black/80 hover:bg-[#EB0A1E] text-white p-1 rounded transition-all cursor-pointer"
                            title="Xóa bỏ tệp"
                          >
                            <Trash2 className="w-2.5 h-2.5" />
                          </button>
                        </div>
                      ))}

                      {/* Expanding trigger button */}
                      {optimizedPhotos.length > 6 && !expandAllPhotos && (
                        <button
                          type="button"
                          onClick={() => setExpandAllPhotos(true)}
                          className="bg-neutral-900 border border-neutral-800 text-[9px] font-bold text-[#EB0A1E] rounded flex flex-col items-center justify-center p-1 hover:bg-neutral-850 font-mono transition-all cursor-pointer"
                        >
                          +{optimizedPhotos.length - 6} ảnh
                          <span className="text-[7px] text-neutral-400 block mt-0.5">XEM THÊM</span>
                        </button>
                      )}
                    </div>

                    {expandAllPhotos && (
                      <button
                        type="button"
                        onClick={() => setExpandAllPhotos(false)}
                        className="text-[10px] text-red-400 hover:underline select-none mt-2 font-mono block text-left"
                      >
                        Thu gọn về 6 ảnh đầu tiên
                      </button>
                    )}
                  </div>

                  {/* Technical collapsible block for debuggers */}
                  <div className="border-t border-neutral-850 pt-2 text-left">
                    <button
                      type="button"
                      onClick={() => setShowTechnicalDetails(!showTechnicalDetails)}
                      className="flex items-center justify-between text-[10px] font-mono text-neutral-400 hover:text-white select-none w-full cursor-pointer py-1"
                    >
                      <span>{showTechnicalDetails ? '▼ HỦY HIỂN THỊ THÔNG SỐ KỸ THUẬT' : '► XEM THÔNG SỐ KỸ THUẬT (DEBUG)'}</span>
                      <span>WebP Format</span>
                    </button>

                    {showTechnicalDetails && (
                      <div className="mt-2.5 space-y-2 bg-neutral-900 rounded-lg p-2.5 font-mono text-[9px] text-neutral-400 border border-neutral-850 max-h-40 overflow-y-auto">
                        {optimizedPhotos.map((photo) => (
                          <div key={photo.id} className="border-b border-neutral-850 pb-2 last:border-0 last:pb-0 font-mono">
                            <p className="font-bold text-white truncate max-w-full">{photo.originalName}</p>
                            <div className="grid grid-cols-3 gap-1.5 mt-1.5">
                              <div>
                                <span className="text-[8px] text-neutral-500 block">ẢNH GỐC</span>
                                <span className="text-red-400 block font-medium">{photo.originalWidth}x{photo.originalHeight}</span>
                                <span className="block">{formatFileSize(photo.originalSize)}</span>
                              </div>
                              <div>
                                <span className="text-[8px] text-neutral-500 block">HIỂN THỊ</span>
                                <span className="text-emerald-400 block font-medium">{photo.displayWidth}x{photo.displayHeight}</span>
                                <span className="block">{formatFileSize(photo.displaySize)}</span>
                              </div>
                              <div>
                                <span className="text-[8px] text-neutral-500 block">THUMBNAIL</span>
                                <span className="text-cyan-400 block font-medium">{photo.thumbnailWidth}x{photo.thumbnailHeight}</span>
                                <span className="block">{formatFileSize(photo.thumbnailSize)}</span>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {uploadGlobalError && (
                <div className="bg-rose-950/80 border border-rose-800 p-3 rounded-xl flex items-start gap-2.5 text-xs text-rose-300 text-left">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span className="leading-relaxed leading-relaxed">{uploadGlobalError}</span>
                </div>
              )}
            </div>

            {/* Step navigation bottom bar */}
            <div className="pt-4 border-t border-neutral-850 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="px-5 py-2.5 border border-neutral-800 hover:bg-neutral-800 text-neutral-300 rounded-xl text-xs font-bold transition-all cursor-pointer"
              >
                Trở lại bước 1
              </button>
              
              <button
                type="button"
                disabled={optimizedPhotos.length === 0}
                onClick={() => setStep(3)}
                className="bg-[#EB0A1E] hover:bg-[#ff1e32] disabled:bg-neutral-850 disabled:opacity-40 text-white min-h-[44px] px-6 py-2.5 rounded-xl text-xs font-bold tracking-widest uppercase transition-all flex items-center justify-center gap-1 cursor-pointer"
              >
                <span>TIẾP TỤC: THÔNG TIN CHUNG</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: KIỂM TRA PHÁT HÀNH & UPLOAD (METADATA AND TRANSMIT) */}
        {step === 3 && (
          <div className="flex-1 flex flex-col justify-between overflow-y-auto p-5 pb-24 md:pb-5 space-y-4 relative">
            <div className="space-y-4">
              
              {/* Back button and target banner details */}
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="flex items-center gap-1.5 text-neutral-400 hover:text-white text-xs font-bold cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Quay lại Chụp ảnh</span>
                </button>
              </div>

              {/* Concise summary of batch target */}
              <div className="bg-neutral-950 p-3.5 border border-neutral-850 rounded-xl text-left space-y-1.5 font-mono text-[11px]">
                <p className="text-[10px] text-neutral-500 uppercase tracking-widest font-black block border-b border-neutral-850 pb-1 mb-1">KIỂM TRA GỐC ĐÍCH PHÂN BỔ</p>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1">
                  <div>
                    <span className="text-neutral-500 block">DÒNG XE:</span>
                    <span className="text-white font-bold text-xs">{selectedVehicleObj?.name}</span>
                  </div>
                  <div>
                    <span className="text-neutral-500 block">PHÂN LOẠI:</span>
                    <span className="text-white font-bold">{catalogType === 'car_images' ? 'Khu vực ảnh xe' : 'Hệ thống phụ kiện'}</span>
                  </div>
                  <div className="col-span-2 pt-1">
                    <span className="text-neutral-500 block">ALBUM ĐÍCH:</span>
                    <span className="text-red-400 font-bold">📁 {selectedAlbumObj?.name}</span>
                  </div>
                  <div className="pt-1">
                    <span className="text-neutral-500 block">TỔNG SỐ ẢNH:</span>
                    <span className="text-white font-bold">{optimizedPhotos.length} hình đã chọn</span>
                  </div>
                  <div className="pt-1">
                    <span className="text-neutral-500 block">DUNG LƯỢNG LƯU:</span>
                    <span className="text-emerald-400 font-semibold">{optimizedSizeSummary}</span>
                  </div>
                </div>
              </div>

              {/* Batch General Parameters applied to all photos */}
              <div className="bg-neutral-950/40 p-4 border border-neutral-850/80 rounded-xl space-y-3.5">
                <div className="flex items-center gap-2 border-b border-neutral-850 pb-2">
                  <Sliders className="w-4 h-4 text-red-500 shrink-0" />
                  <span className="text-[11px] font-black uppercase tracking-wider block font-mono">Thông tin chung (Thiết lập cho toàn bộ ảnh)</span>
                </div>

                {/* Common Title input with fallback default naming */}
                <div className="space-y-1 text-left">
                  <label className="text-[11px] font-bold text-neutral-400 block">Tiêu đề chung ảnh</label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={`Tự động sinh: ${selectedVehicleObj?.name || 'Xe'} - ${selectedAlbumObj?.name || 'Album'}`}
                    className="w-full bg-neutral-950 border border-neutral-800 text-white rounded-lg px-3 py-2 text-xs focus:border-red-500 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3.5">
                  {/* Common Color option */}
                  <div className="space-y-1 text-left">
                    <label className="text-[11px] font-bold text-neutral-400 block">Màu sắc xe (Tùy chọn)</label>
                    <input
                      type="text"
                      value={color}
                      onChange={(e) => setColor(e.target.value)}
                      placeholder="ví dụ: Đen (218)"
                      className="w-full bg-neutral-950 border border-neutral-800 text-white rounded-lg px-3 py-2 text-xs focus:border-red-500 focus:outline-none"
                    />
                  </div>

                  {/* Common Version option */}
                  <div className="space-y-1 text-left">
                    <label className="text-[11px] font-bold text-neutral-400 block">Phiên bản xe (Tùy chọn)</label>
                    <input
                      type="text"
                      value={version}
                      onChange={(e) => setVersion(e.target.value)}
                      placeholder="ví dụ: 1.5HEV Crossover"
                      className="w-full bg-neutral-950 border border-neutral-800 text-white rounded-lg px-3 py-2 text-xs focus:border-red-500 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Common tags tagsInput */}
                <div className="space-y-1 text-left">
                  <label className="text-[11px] font-bold text-neutral-400 block">Tags từ khóa phục vụ tìm kiếm (Cách biệt bằng phẩy)</label>
                  <input
                    type="text"
                    value={tagsInput}
                    onChange={(e) => setTagsInput(e.target.value)}
                    placeholder="ví dụ: vios, ngoại thất, màu đỏ, showroom"
                    className="w-full bg-neutral-950 border border-neutral-800 text-white rounded-lg px-3 py-2 text-xs focus:border-red-500 focus:outline-none animate-none"
                  />
                </div>

                {/* Common comment */}
                <div className="space-y-1 text-left col-span-2">
                  <label className="text-[11px] font-bold text-neutral-400 block">Ghi chú hình ảnh</label>
                  <textarea
                    rows={2}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Nhập ghi chú chi tiết hiển thị cho khách xem hàng..."
                    className="w-full bg-neutral-950 border border-neutral-800 text-white rounded-lg px-3 py-2 text-xs focus:border-red-500 focus:outline-none resize-none"
                  />
                </div>
              </div>

              {uploadGlobalError && (
                <div className="bg-rose-950/80 border border-rose-800 p-3 rounded-xl flex items-start gap-2.5 text-xs text-rose-300 text-left">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span className="leading-relaxed leading-relaxed">{uploadGlobalError}</span>
                </div>
              )}
            </div>

            {/* STICKY FIXED FOOTER FOR MOBILE (Always floating at bottom viewport) */}
            <div className="fixed bottom-0 left-0 right-0 p-4 border-t border-neutral-800 bg-neutral-950 md:relative md:bg-transparent md:border-0 md:p-0 flex items-center justify-between gap-3 font-semibold text-xs z-40">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="px-5 py-3 border border-neutral-800 hover:bg-neutral-850 text-neutral-300 rounded-xl text-xs font-bold transition-all cursor-pointer bg-neutral-900"
              >
                Trở lại bước 2
              </button>
              
              <button
                onClick={handleSubmitAll}
                type="button"
                disabled={optimizedPhotos.length === 0}
                className="bg-[#EB0A1E] hover:bg-[#ff1e32] hover:scale-[1.01] disabled:bg-neutral-800 text-white px-6 py-3 rounded-xl text-xs font-extrabold tracking-wider transition-all flex items-center justify-center gap-1.5 shadow-md flex-1 cursor-pointer select-none"
              >
                <FileUp className="w-4.5 h-4.5 shrink-0" />
                <span>UPLOAD {optimizedPhotos.length} ẢNH TỐI ƯU</span>
              </button>
            </div>
          </div>
        )}

        {/* QUICK ALBUM CREATION MODAL OVERLAY */}
        <AnimatePresence>
          {isCreatingAlbum && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-neutral-950/90 backdrop-blur-md z-50 flex items-center justify-center p-4"
            >
              <motion.div
                initial={{ scale: 0.95, y: 15 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 0.95, y: 15 }}
                className="bg-neutral-900 border border-neutral-800 rounded-2xl w-full max-w-md shadow-2xl relative text-left font-sans flex flex-col max-h-[92vh] md:max-h-[85vh] overflow-hidden"
              >
                {/* Modal Header - Fixed at Top */}
                <div className="flex items-center justify-between border-b border-neutral-800 p-4 shrink-0">
                  <h4 className="text-sm font-bold text-white flex items-center gap-2">
                    <FolderPlus className="w-4.5 h-4.5 text-red-500 animate-pulse" />
                    <span>Tạo Album Mới Nhanh</span>
                  </h4>
                  <button
                    type="button"
                    onClick={() => setIsCreatingAlbum(false)}
                    className="text-neutral-400 hover:text-white p-1.5 rounded-lg hover:bg-neutral-800 transition-all cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Modal Body - Scrollable content with padding-bottom for visual safety */}
                <div className="flex-1 overflow-y-auto p-4 md:p-5 space-y-4 text-xs font-sans pb-10 scrollbar-thin">
                  {albumErrorMsg && (
                    <div className="bg-rose-950/50 border border-rose-800/60 p-2.5 rounded-xl text-xs text-rose-300 flex items-start gap-2 animate-none">
                      <AlertCircle className="w-4 h-4 text-rose-400 mt-0.5 shrink-0" />
                      <span className="leading-relaxed">{albumErrorMsg}</span>
                    </div>
                  )}

                  {albumSuccessMsg && (
                    <div className="bg-emerald-950/50 border border-emerald-800/60 p-2.5 rounded-xl text-xs text-emerald-300 flex items-start gap-2 animate-none">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                      <span className="leading-relaxed">{albumSuccessMsg}</span>
                    </div>
                  )}

                  {/* Album Name */}
                  <div className="space-y-1.5 text-left">
                    <label className="text-neutral-400 block font-bold">Tên album *</label>
                    <input
                      type="text"
                      value={newAlbumName}
                      onChange={(e) => setNewAlbumName(e.target.value)}
                      placeholder="ví dụ: Corolla Cross HEV"
                      className="w-full bg-neutral-950 border border-neutral-800 text-white rounded-lg px-3 py-2.5 text-xs focus:border-red-500 focus:outline-none focus:ring-1 focus:ring-red-500 transition-all"
                      required
                      autoFocus
                    />
                  </div>

                  {/* Linked Car Model */}
                  <div className="space-y-1.5 text-left">
                    <label className="text-neutral-400 block font-bold">Mẫu xe liên kết *</label>
                    <select
                      value={newAlbumVehicleId}
                      onChange={(e) => setNewAlbumVehicleId(e.target.value)}
                      className="w-full bg-neutral-950 border border-neutral-800 text-white rounded-lg px-3 py-2.5 text-xs focus:border-red-500 focus:outline-none transition-all"
                    >
                      <option value="" disabled>-- Chọn dòng xe --</option>
                      {vehicles.map((v) => (
                        <option key={v.id} value={v.id}>{v.name}</option>
                      ))}
                    </select>
                  </div>

                  {/* Catalog Type */}
                  <div className="space-y-1.5 text-left">
                    <label className="text-neutral-400 block font-bold">Phân loại album *</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setNewAlbumCatalogType('car_images')}
                        className={`py-2 px-3 border rounded-lg hover:text-white transition-all text-center text-xs font-bold cursor-pointer ${
                          newAlbumCatalogType === 'car_images'
                            ? 'border-red-500 bg-red-950/20 text-white'
                            : 'border-neutral-800 bg-neutral-950 text-neutral-400'
                        }`}
                      >
                        Ảnh xe thực tế
                      </button>
                      <button
                        type="button"
                        onClick={() => setNewAlbumCatalogType('accessory_images')}
                        className={`py-2 px-3 border rounded-lg hover:text-white transition-all text-center text-xs font-bold cursor-pointer ${
                          newAlbumCatalogType === 'accessory_images'
                            ? 'border-red-500 bg-red-950/20 text-white'
                            : 'border-neutral-800 bg-neutral-950 text-neutral-400'
                        }`}
                      >
                        Trang bị phụ kiện
                      </button>
                    </div>
                  </div>

                  {/* Description */}
                  <div className="space-y-1.5 text-left">
                    <label className="text-neutral-400 block font-bold">Mô tả tóm tắt</label>
                    <textarea
                      rows={2}
                      value={newAlbumDescription}
                      onChange={(e) => setNewAlbumDescription(e.target.value)}
                      placeholder="Mô tả tóm lược giúp khách hàng dễ nắm bắt..."
                      className="w-full bg-neutral-950 border border-neutral-800 text-white rounded-lg px-3 py-2 text-xs focus:border-red-500 focus:outline-none resize-none transition-all"
                    />
                  </div>

                  {/* Visual Album Cover Selector */}
                  <div className="space-y-1.5 text-left">
                    <label className="text-neutral-400 block font-bold">Ảnh bìa Album (Không bắt buộc)</label>
                    
                    <input 
                      type="file" 
                      id="quick-album-cover-upload" 
                      accept="image/*" 
                      onChange={handleQuickCoverFileChange} 
                      className="hidden" 
                    />

                    <div className="bg-neutral-950 border border-neutral-850 rounded-xl overflow-hidden p-3 flex flex-col items-center gap-3 transition-all hover:border-neutral-750">
                      
                      {/* Limited Height Cover Preview for perfect screen density */}
                      <div className="relative w-full h-[140px] md:h-[160px] max-h-[160px] bg-neutral-900 border border-neutral-800 rounded-lg flex flex-col items-center justify-center overflow-hidden shrink-0 group">
                        {isProcessingQuickCover ? (
                          <div className="absolute inset-0 bg-neutral-950/80 flex flex-col items-center justify-center gap-2 z-10">
                            <Loader2 className="w-5 h-5 text-red-500 animate-spin" />
                            <span className="text-[10px] text-neutral-400 font-medium font-sans">Đang xử lý ảnh bìa...</span>
                          </div>
                        ) : null}

                        {quickAlbumCoverPreview || newAlbumCoverUrl ? (
                          <>
                            <img 
                              src={quickAlbumCoverPreview || newAlbumCoverUrl} 
                              alt="Cover preview" 
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover transition-transform group-hover:scale-105" 
                            />
                            <div className="absolute inset-y-0 inset-x-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                              <label htmlFor="quick-album-cover-upload" className="p-2 bg-neutral-900/95 hover:bg-neutral-800 text-white rounded-full transition-all cursor-pointer shadow-md">
                                <RefreshCw className="w-4 h-4 text-emerald-400" />
                              </label>
                              <button 
                                type="button" 
                                onClick={handleClearQuickCoverImage}
                                className="p-2 bg-neutral-900/95 hover:bg-red-950/90 text-white rounded-full transition-all cursor-pointer shadow-md"
                                title="Xóa ảnh"
                              >
                                <Trash2 className="w-4 h-4 text-red-500" />
                              </button>
                            </div>
                          </>
                        ) : (
                          <label htmlFor="quick-album-cover-upload" className="w-full h-full flex flex-col items-center justify-center p-4 text-center cursor-pointer hover:bg-neutral-850/50 transition-colors">
                            <div className="w-9 h-9 bg-neutral-850 text-neutral-400 rounded-full flex items-center justify-center mb-1 border border-neutral-800">
                              <Camera className="w-3.5 h-3.5" />
                            </div>
                            <span className="text-[11px] font-bold text-neutral-300 font-sans">Chọn ảnh bìa album</span>
                            <span className="text-[9px] text-neutral-500 mt-0.5 font-sans">Không bắt buộc, có thể để trống</span>
                          </label>
                        )}
                      </div>

                      <div className="w-full flex flex-col text-left space-y-1">
                        {quickAlbumCoverPreview || newAlbumCoverUrl ? (
                          <>
                            <div className="flex items-center gap-1.5">
                              <span className="inline-block w-2 bg-emerald-500 h-2 rounded-full animate-pulse shrink-0"></span>
                              <h4 className="text-[10px] font-bold text-white uppercase tracking-wide">Đã nạp ảnh đại diện</h4>
                            </div>
                            <p className="text-[10px] text-neutral-400 leading-normal font-sans">
                              Đã xử lý nén tối ưu (1200px siêu nhẹ).
                            </p>
                            {quickCoverMetaInfo && (
                              <div className="text-[9px] font-mono text-neutral-500 flex justify-between pt-0.5">
                                <div>Size: <span className="text-neutral-300">{quickCoverMetaInfo.size}</span></div>
                                <div>Gốc: <span className="text-neutral-300">{quickCoverMetaInfo.width}&times;{quickCoverMetaInfo.height}px</span></div>
                              </div>
                            )}
                            <div className="flex items-center gap-1.5 pt-1">
                              <label 
                                htmlFor="quick-album-cover-upload" 
                                className="px-2.5 py-1 bg-neutral-850 hover:bg-neutral-800 border border-neutral-800 rounded-md text-[9px] font-bold text-white transition-all cursor-pointer inline-flex items-center gap-1 font-sans"
                              >
                                <RefreshCw className="w-2.5 h-2.5 text-emerald-400" />
                                Đổi ảnh
                              </label>
                              <button
                                type="button"
                                onClick={handleClearQuickCoverImage}
                                className="px-2.5 py-1 bg-neutral-850 hover:bg-red-950/20 text-neutral-400 hover:text-red-400 border border-neutral-800 hover:border-red-900/50 rounded-md text-[9px] font-bold transition-all cursor-pointer inline-flex items-center gap-1 font-sans"
                              >
                                <Trash2 className="w-2.5 h-2.5 text-red-500" />
                                Xóa
                              </button>
                            </div>
                          </>
                        ) : (
                          <>
                            <p className="text-[10px] text-neutral-500 leading-normal font-sans">
                              Hệ thống tự động sử dụng hình ảnh chất lượng từ danh sách đăng tải nếu bỏ trống.
                            </p>
                            <div className="pt-1 select-none">
                              <label 
                                htmlFor="quick-album-cover-upload"
                                className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-750 text-white rounded-lg text-[9px] font-bold transition-all cursor-pointer inline-flex items-center gap-1 shadow-sm uppercase font-sans"
                              >
                                <Upload className="w-2.5 h-2.5 text-white" />
                                Chọn từ máy
                              </label>
                            </div>
                          </>
                        )}

                        {quickCoverProcessError && (
                          <div className="text-[9px] text-red-400 bg-red-950/20 border border-red-900/30 rounded p-1 mt-1 font-mono">
                            Lỗi: {quickCoverProcessError}
                          </div>
                        )}
                      </div>

                    </div>
                  </div>
                </div>

                {/* Modal Footer - Sticky/Fixed inside modal bottom with safe-area padding */}
                <div className="shrink-0 p-4 border-t border-neutral-800 bg-neutral-900/95 flex md:flex-row flex-col-reverse items-stretch md:items-center justify-end gap-3 text-xs font-bold font-sans pb-safe pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
                  <button
                    type="button"
                    onClick={() => setIsCreatingAlbum(false)}
                    className="h-11 md:h-9 px-5 py-2.5 bg-neutral-800 hover:bg-neutral-750 text-neutral-300 rounded-lg cursor-pointer hover:text-white transition-all text-center flex items-center justify-center font-bold"
                    disabled={isAlbumSaving}
                  >
                    Hủy bỏ
                  </button>
                  <button
                    type="button"
                    onClick={handleCreateQuickAlbumSubmit}
                    className="h-11 md:h-9 px-5 py-2.5 bg-[#EB0A1E] hover:bg-[#ff1e32] active:scale-[0.99] text-white rounded-lg flex items-center justify-center gap-1.5 disabled:opacity-40 disabled:pointer-events-none transition-all cursor-pointer shadow-md font-bold"
                    disabled={isAlbumSaving || isProcessingQuickCover || !newAlbumName.trim()}
                  >
                    {isAlbumSaving ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Đang lưu...</span>
                      </>
                    ) : isProcessingQuickCover ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Đang xử lý...</span>
                      </>
                    ) : (
                      <span>Tạo và Chọn luôn</span>
                    )}
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>

      {/* Standalone continuous mode camera overlay */}
      {isContinuousCapturing && (
        <ContinuousCameraCapture
          onComplete={(files) => {
            setIsContinuousCapturing(false);
            handleFilesChange(files);
          }}
          onCancel={() => {
            setIsContinuousCapturing(false);
          }}
        />
      )}
    </div>
  );
}
