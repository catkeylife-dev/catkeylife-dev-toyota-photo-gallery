import React, { useState, useEffect, useMemo } from 'react';
import Home from './components/Home';
import CarDetail from './components/CarDetail';
import ImageViewer from './components/ImageViewer';
import AdminPanel from './components/AdminPanel';
import ImageUploadModal from './components/ImageUploadModal';
import ImageEditModal from './components/ImageEditModal';
import Login from './components/Login';
import ShareViewer from './components/ShareViewer';
import PublicSharePage from './components/PublicSharePage';
import { Vehicle, VehicleImage, Album, UserProfile, SharedCollection, SharedCollectionImage, Company, MAX_DIRECT_SHARE_IMAGES, MAX_DIRECT_SHARE_BYTES } from './types';
import { fetchVehicles, fetchAlbums, fetchImages, auth, db, emailToUserDocId, cleanupDemoAlbumsOnce, seedBaseCatalogData, createSharedCollection, fetchCompanyById, fetchCompanies } from './firebase';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { AlertCircle, ShieldAlert, Layers, X, Check, Share2, Copy, ExternalLink, RefreshCw } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { fetchImageAsFile } from './utils';

type ViewType = 'home' | 'car-detail';

const PUBLIC_APP_URL = "https://toyota-photo-catalog.web.app";
export const MAX_MANUAL_SHARE_IMAGES = 20;
export const MAX_ALBUM_SHARE_IMAGES = 40;
export const MAX_SHARE_IMAGES = 20; // fallback just in case

export function formatToyotaVehicleName(name: string | null | undefined): string {
  if (!name) return "";
  const clean = name.trim();
  return clean.toLowerCase().startsWith("toyota ")
    ? clean
    : `Toyota ${clean}`;
}

export function normalizeShareImage(
  photo: any, 
  index: number,
  currentVehicleId?: string | null,
  currentVehicleName?: string | null,
  currentAlbumId?: string | null,
  currentAlbumName?: string | null
): {
  imageId: string;
  imageUrl: string;
  thumbnailUrl: string;
  title: string;
  vehicleId: string | null;
  vehicleName: string;
  albumId: string | null;
  albumName: string;
  type: string;
  tags: string[];
  displayOrder?: number;
} {
  const vehicleId =
    photo.vehicleId ||
    photo.carModelId ||
    photo.vehicle?.id ||
    photo.vehicle?.vehicleId ||
    photo.vehicle?.slug ||
    currentVehicleId ||
    null;

  const vehicleName =
    photo.vehicleName ||
    photo.carModelName ||
    photo.vehicle?.name ||
    photo.vehicle?.vehicleName ||
    currentVehicleName ||
    "Toyota Hà Đông";

  const albumId =
    photo.albumId ||
    photo.categoryId ||
    photo.album?.id ||
    photo.album?.albumId ||
    currentAlbumId ||
    null;

  const albumName =
    photo.albumName ||
    photo.categoryName ||
    photo.album?.name ||
    photo.album?.albumName ||
    currentAlbumName ||
    "Album ảnh";

  const imageUrl =
    photo.imageUrl ||
    photo.url ||
    photo.originalUrl ||
    photo.uhdUrl ||
    photo.downloadURL ||
    photo.src ||
    "";

  const thumbnailUrl =
    photo.thumbnailUrl ||
    photo.thumbUrl ||
    photo.imageUrl ||
    photo.url ||
    imageUrl;

  const type = photo.catalogType || photo.type || "car_images";
  const displayOrder = typeof photo.displayOrder === 'number' ? photo.displayOrder : !isNaN(Number(photo.displayOrder)) ? Number(photo.displayOrder) : undefined;

  return {
    imageId: photo.id || photo.imageId || `image-${index}`,
    imageUrl,
    thumbnailUrl,
    title: photo.title || `${vehicleName} - ${albumName}`,
    vehicleId,
    vehicleName,
    albumId,
    albumName,
    type,
    tags: Array.isArray(photo.tags) ? photo.tags : [],
    displayOrder,
  };
}

function checkIsShareRoute(): string | null {
  const hash = window.location.hash || "";
  const pathname = window.location.pathname || "";

  const shareIdFromHash = hash.startsWith("#/share/")
    ? hash.replace("#/share/", "").split("?")[0]
    : null;
  if (shareIdFromHash) return shareIdFromHash;

  const shareIdFromPath = pathname.startsWith("/share/")
    ? pathname.replace("/share/", "").split("/")[0]
    : null;
  if (shareIdFromPath) return shareIdFromPath;

  const params = new URLSearchParams(window.location.search);
  const queryShare = params.get('share');
  if (queryShare) return queryShare;

  return null;
}

export default function App() {
  const [publicShareId, setPublicShareId] = React.useState<string | null>(() => {
    const hash = window.location.hash || "";
    const pathname = window.location.pathname || "";
    const href = window.location.href || "";

    // Yêu cầu 9: Fallback regex từ href cực kỳ chắc chắn
    const hrefMatch = href.match(/#\/share\/([^?/#]+)/);
    if (hrefMatch && hrefMatch[1]) {
      return hrefMatch[1];
    }

    const shareIdFromHash = hash.startsWith("#/share/")
      ? hash.replace("#/share/", "").split("?")[0].split("/")[0]
      : null;

    const shareIdFromPath = pathname.startsWith("/share/")
      ? pathname.replace("/share/", "").split("?")[0].split("/")[0]
      : null;

    return shareIdFromHash || shareIdFromPath;
  });

  React.useEffect(() => {
    const handleUrlChange = () => {
      const hash = window.location.hash || "";
      const pathname = window.location.pathname || "";
      const href = window.location.href || "";

      const hrefMatch = href.match(/#\/share\/([^?/#]+)/);
      if (hrefMatch && hrefMatch[1]) {
        setPublicShareId(hrefMatch[1]);
        return;
      }

      const shareIdFromHash = hash.startsWith("#/share/")
        ? hash.replace("#/share/", "").split("?")[0].split("/")[0]
        : null;

      const shareIdFromPath = pathname.startsWith("/share/")
        ? pathname.replace("/share/", "").split("?")[0].split("/")[0]
        : null;

      setPublicShareId(shareIdFromHash || shareIdFromPath);
    };

    window.addEventListener("hashchange", handleUrlChange);
    window.addEventListener("popstate", handleUrlChange);
    return () => {
      window.removeEventListener("hashchange", handleUrlChange);
      window.removeEventListener("popstate", handleUrlChange);
    };
  }, []);

  console.log("PHOTO GALLERY BUILD VERSION: share-route-fix-v2");

  const currentHash = window.location.hash || "";
  const currentPathname = window.location.pathname || "";
  const shareIdFromHash = currentHash.startsWith("#/share/")
    ? currentHash.replace("#/share/", "").split("?")[0].split("/")[0]
    : null;
  const shareIdFromPath = currentPathname.startsWith("/share/")
    ? currentPathname.replace("/share/", "").split("?")[0].split("/")[0]
    : null;

  console.log("PUBLIC SHARE ROUTE CHECK V2", {
    hash: currentHash,
    pathname: currentPathname,
    shareIdFromHash,
    shareIdFromPath,
    publicShareId
  });

  if (publicShareId) {
    return <PublicSharePage shareId={publicShareId} />;
  }

  return <InnerApp />;
}

const fallbackCompany: Company = {
  id: "thd",
  code: "THD",
  name: "Toyota Hà Đông",
  fullName: "Công ty Cổ phần Toyota Hà Đông",
  address: "Do Lộ, Yên Nghĩa, Hà Đông, Hà Nội",
  logoUrl: "/icon-192.png",
  hotline: "0963388000",
  zaloUrl: "https://zalo.me/0963388000",
  status: "active",
  displayOrder: 1
};

function InnerApp() {
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [currentCompany, setCurrentCompany] = useState<Company>(fallbackCompany);
  const [authChecking, setAuthChecking] = useState(true);
  const [currentView, setCurrentView] = useState<ViewType>('home');
  const [selectedCar, setSelectedCar] = useState<Vehicle | null>(null);
  const [carDetailInitialAlbumId, setCarDetailInitialAlbumId] = useState<string | null>(null);
  const [carDetailInitialTab, setCarDetailInitialTab] = useState<'vehicle' | 'accessory' | null>(null);
  const [carDetailNavigationSource, setCarDetailNavigationSource] = useState<'vehicle_card' | 'search_album' | 'search_image' | 'direct_album' | 'manual' | null>(null);
  const [isAdminOpen, setIsAdminOpen] = useState(false);
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [uploadInitialVehicleId, setUploadInitialVehicleId] = useState('');
  const [uploadInitialAlbumId, setUploadInitialAlbumId] = useState('');
  const [uploadInitialCatalogType, setUploadInitialCatalogType] = useState<string>('');
  const [editingImage, setEditingImage] = useState<VehicleImage | null>(null);
  const [lastUpdatedPhoto, setLastUpdatedPhoto] = useState<VehicleImage | null>(null);
  const [lastUploadResult, setLastUploadResult] = useState<{
    carModelId: string;
    carModelName: string;
    albumId: string;
    albumName: string;
    type: 'car' | 'accessory';
    uploadedPhotoIds: string[];
    uploadedAt: number;
  } | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'info' | 'error' } | null>(null);
  const [swUpdateAvailable, setSwUpdateAvailable] = useState(false);

  // Multi-select & Web Sharing States
  const [activeShareId, setActiveShareId] = useState<string | null>(() => checkIsShareRoute());
  const [isMultiSelectMode, setIsMultiSelectMode] = useState(false);
  const [selectedPhotos, setSelectedPhotos] = useState<VehicleImage[]>([]);
  const [sharingInProgress, setSharingInProgress] = useState(false);
  const [generatedShareUrl, setGeneratedShareUrl] = useState<string | null>(null);
  const [showShareSuccessModal, setShowShareSuccessModal] = useState(false);
  const [shareIntentZalo, setShareIntentZalo] = useState(false);
  
  // Pre-sharing customization modal states (Name/SĐT configuration)
  const [showShareConfigModal, setShowShareConfigModal] = useState(false);
  const [shareConfigTitle, setShareConfigTitle] = useState('');
  const [shareConfigName, setShareConfigName] = useState('');
  const [shareConfigPhone, setShareConfigPhone] = useState('');

  // Album Sharing States (YÊU CẦU 2 & 9)
  const [isAlbumShareMode, setIsAlbumShareMode] = useState<boolean>(false);
  const [albumShareContext, setAlbumShareContext] = useState<{
    albumId: string;
    albumName: string;
    images: VehicleImage[];
    originalTotalCount: number;
  } | null>(null);

  // DIRECT SHARING PREPARATION STATES (BƯỚC 2)
  const [preparedFiles, setPreparedFiles] = useState<File[]>([]);
  const [failedImages, setFailedImages] = useState<VehicleImage[]>([]);
  const [isPreparing, setIsPreparing] = useState(false);
  const [preparationStep, setPreparationStep] = useState(0);
  const [showPrepareModal, setShowPrepareModal] = useState(false);
  const [showShareMethodModal, setShowShareMethodModal] = useState(false);
  const [directShareError, setDirectShareError] = useState(false);
  const [preparationResult, setPreparationResult] = useState<{ successCount: number; failedCount: number } | null>(null);

  // DIRECT SHARING PREPARATION STATES (BƯỚC 3)
  const [isSharingDirectly, setIsSharingDirectly] = useState(false);
  const [directShareStatusText, setDirectShareStatusText] = useState<string | null>(null);
  const [deviceCanShareFiles, setDeviceCanShareFiles] = useState<boolean | null>(null);

  // Multi-turn (multi-batch) direct sharing state (YÊU CẦU 7)
  const [multiTurnImages, setMultiTurnImages] = useState<VehicleImage[]>([]);
  const [multiTurnCurrentIndex, setMultiTurnCurrentIndex] = useState<number>(0);
  const [isMultiTurnActive, setIsMultiTurnActive] = useState<boolean>(false);
  const [isPreparingMultiTurn, setIsPreparingMultiTurn] = useState<boolean>(false);

  const triggerGlobalToast = (message: string, type: 'success' | 'info' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4500);
  };

  const triggerWebShareOrFallback = async (shareUrl: string) => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: "Bộ ảnh Toyota Hà Đông",
          text: "Anh/chị xem bộ ảnh xe/phụ kiện tại đây:",
          url: shareUrl
        });
        triggerGlobalToast("Chia sẻ thành công!", "success");
        return true;
      } catch (err: any) {
        const isCancel = err.name === 'AbortError' || err.message?.toLowerCase().includes('abort') || err.message?.toLowerCase().includes('cancel');
        if (isCancel) {
          triggerGlobalToast("Đã hủy chia sẻ. Link vẫn có thể sao chép để gửi sau.", "info");
          return true;
        }
        console.warn("Web Share failed, falling back:", err);
      }
    }

    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        triggerGlobalToast("Đã sao chép link chia sẻ. Anh/chị mở Zalo và dán link để gửi cho khách.", "success");
        return true;
      }
    } catch (clipErr) {
      console.warn("Clipboard fallback failed:", clipErr);
    }

    triggerGlobalToast("Không thể sao chép tự động. Vui lòng bấm Copy link bên dưới.", "info");
    return false;
  };

  const [uploadContext, setUploadContext] = useState<{
    mode?: string;
    imageType?: string;
    targetVehicleId?: string;
    targetVehicleName?: string;
    targetAlbumId?: string;
    targetAlbumName?: string;
    targetAlbumIds?: string[];
    targetAlbumNames?: string[];
    source?: string;
  } | undefined>(undefined);

  const handleOpenUpload = (
    initialVehicleId: string = '', 
    initialAlbumId: string = '', 
    initialCatalogType?: 'car_images' | 'accessory_images',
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
  ) => {
    setUploadInitialVehicleId(initialVehicleId);
    setUploadInitialAlbumId(initialAlbumId);
    setUploadInitialCatalogType(initialCatalogType || '');
    setUploadContext(context);
    setIsUploadOpen(true);
  };
  
  // Real Firestore Datasets
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [images, setImages] = useState<VehicleImage[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorString, setErrorString] = useState<string | null>(null);

  // Added APP ROUTE CHECK debug logging conforming to user specifications
  console.log("APP ROUTE CHECK", {
    hash: window.location.hash,
    pathname: window.location.pathname,
    isShareRoute: !!activeShareId,
    publicShareId: activeShareId
  });

  // Active sub-datasets for storefront client-view standard
  const activeVehicles = useMemo(() => {
    const isViewer = !currentUser || currentUser.role === 'user';
    const activeList = vehicles.filter(v => v.status === 'active');
    return activeList;
  }, [vehicles, currentUser]);

  const activeAlbums = useMemo(() => {
    const isViewer = !currentUser || currentUser.role === 'user';
    const activeList = albums.filter(a => a.status === 'active');
    if (isViewer) {
      // Rule 2 & 5: Viewer only sees active albums with at least 1 approved image
      return activeList.filter(album => 
        images.some(img => 
          img.status === 'approved' && 
          img.albumIds && 
          img.albumIds.includes(album.id) && 
          img.vehicleId === album.vehicleId
        )
      );
    }
    return activeList;
  }, [albums, images, currentUser]);

  // Gallery main only shows approved status
  const approvedImages = useMemo(() => {
    const isViewer = !currentUser || currentUser.role === 'user';
    if (isViewer) {
      // Rule 3 & 4: Only see approved, no pending, inactive, or archived
      return images.filter(img => img.status === 'approved');
    }
    return images.filter(img => img.status === 'approved' || img.status === 'pending');
  }, [images, currentUser]);

  // Image Viewer Lightbox States
  const [selectedPhoto, setSelectedPhoto] = useState<VehicleImage | null>(null);
  const [viewerAlbumName, setViewerAlbumName] = useState('Ảnh dùng cho mục đích tư vấn và truyền thông nội bộ');
  const [viewerPhotosList, setViewerPhotosList] = useState<VehicleImage[]>([]);

  const loadData = async () => {
    setLoading(true);
    setErrorString(null);
    try {
      const [vDocs, albDocs, imgDocs] = await Promise.all([
        fetchVehicles(),
        fetchAlbums(),
        fetchImages()
      ]);

      setVehicles(vDocs);
      setAlbums(albDocs);
      setImages(imgDocs);

      // Synchronize opened viewer image with newly loaded dataset from Firestore
      setSelectedPhoto(prev => {
        if (!prev) return null;
        const freshPhoto = imgDocs.find(img => img.id === prev.id);
        return freshPhoto || prev;
      });

      setViewerPhotosList(prevList => {
        if (!prevList || prevList.length === 0) return [];
        return prevList.map(item => {
          const freshItem = imgDocs.find(img => img.id === item.id);
          return freshItem || item;
        });
      });

      console.log("Loaded Firestore datasets: vehicles:", vDocs.length, "albums:", albDocs.length, "images:", imgDocs.length);
    } catch (err: any) {
      console.error("Failed to load Firestore resources:", err);
      // Update errorString with exactly the user-requested Vietnamese help message
      setErrorString("Không thể tải dữ liệu từ Firebase. Vui lòng kiểm tra cấu hình hoặc quyền truy cập Firestore.");
      setVehicles([]);
      setAlbums([]);
      setImages([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const handleSwUpdate = () => {
      console.log("App received sw-update-found event! Displaying update prompt.");
      setSwUpdateAvailable(true);
    };
    window.addEventListener('sw-update-found', handleSwUpdate);
    return () => {
      window.removeEventListener('sw-update-found', handleSwUpdate);
    };
  }, []);

  useEffect(() => {
    // Register listener for auth status
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (checkIsShareRoute()) {
        setAuthChecking(false);
        setLoading(false);
        return;
      }
      try {
        setAuthChecking(true);
        if (!firebaseUser || !firebaseUser.email) {
          setCurrentUser(null);
          setAuthChecking(false);
          setLoading(false);
          return;
        }

        const emailLower = firebaseUser.email.trim().toLowerCase();
        const uid = firebaseUser.uid;

        console.log("Logged in UID:", uid);
        console.log("Logged in email:", emailLower);
        console.log("Trying to read user doc:", `users/${emailLower}`);

        const userDocRef = doc(db, 'users', emailLower);
        let userDocSnap;
        try {
          userDocSnap = await getDoc(userDocRef);
        } catch (getErr: any) {
          console.error("Error direct reading user doc:", getErr);
          const isPermissionDenied = getErr?.code === 'permission-denied' || getErr?.message?.includes('permission');
          if (isPermissionDenied) {
            triggerGlobalToast("Không có quyền đọc thông tin tài khoản. Vui lòng kiểm tra document users/{emailLower} và Firestore Rules.", 'error');
          } else {
            triggerGlobalToast(`Không thể đọc thông tin người dùng: ${getErr.message || String(getErr)}`, 'error');
          }
          await signOut(auth);
          setCurrentUser(null);
          setAuthChecking(false);
          setLoading(false);
          return;
        }

        // If document doesn't exist, auto-seed if this is cat.keylife@gmail.com
        if (!userDocSnap.exists()) {
          if (emailLower === 'cat.keylife@gmail.com') {
            console.log("Auto seeding initial admin in Firestore users collection at UID:", uid);
            try {
              await setDoc(userDocRef, {
                email: 'cat.keylife@gmail.com',
                displayName: 'Trình',
                role: 'admin',
                isActive: true,
                status: 'active',
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp()
              });
              userDocSnap = await getDoc(userDocRef);
            } catch (fsErr) {
              console.error("Auto seeding doc failed:", fsErr);
            }
          }
        }

        if (!userDocSnap.exists()) {
          await signOut(auth);
          setCurrentUser(null);
          triggerGlobalToast('Tài khoản chưa được cấp quyền sử dụng hệ thống.', 'error');
          setAuthChecking(false);
          setLoading(false);
          return;
        }

        const userData = userDocSnap.data();
        const isActive = userData.isActive === true;
        const isStatusActive = userData.status === 'active';
        const role = userData.role;
        const displayName = userData.displayName || firebaseUser.displayName || emailLower.split('@')[0];

        if (!isActive || !isStatusActive) {
          await signOut(auth);
          setCurrentUser(null);
          triggerGlobalToast('Tài khoản chưa được kích hoạt.', 'error');
          setAuthChecking(false);
          setLoading(false);
          return;
        }

        // Valid roles: admin, edit, user
        const validRoles = ['admin', 'edit', 'user'];
        if (!role || !validRoles.includes(role)) {
          await signOut(auth);
          setCurrentUser(null);
          triggerGlobalToast('Tài khoản chưa được phân quyền phù hợp.', 'error');
          setAuthChecking(false);
          setLoading(false);
          return;
        }

        const userPhone = userData.phone || userData.phoneNumber || userData.zalo || userData.zaloPhone || userData.mobile || '';

        let userCompany: Company | null = null;
        if (userData.companyId) {
          try {
            const comp = await fetchCompanyById(userData.companyId);
            if (comp && comp.status === 'active') {
              userCompany = comp;
            }
          } catch (compErr) {
            console.error("Failed to load user company by ID:", compErr);
          }
        }

        if (!userCompany && userData.companyCode) {
          try {
            const allComps = await fetchCompanies();
            const matchedComp = allComps.find(
              c => c.code.trim().toUpperCase() === userData.companyCode.trim().toUpperCase() && c.status === 'active'
            );
            if (matchedComp) {
              userCompany = matchedComp;
            }
          } catch (allCompsErr) {
            console.error("Failed to list companies for code fallback resolution:", allCompsErr);
          }
        }

        if (!userCompany) {
          userCompany = fallbackCompany;
          console.warn("User chưa có companyId hợp lệ, fallback về THD.");
        }

        setCurrentCompany(userCompany);

        setCurrentUser({
          id: emailLower,
          email: firebaseUser.email || emailLower,
          displayName,
          phone: userPhone,
          role: role as any,
          status: userData.status || 'active',
          isActive: isActive,
          companyId: userData.companyId || '',
          companyCode: userData.companyCode || '',
          companyName: userData.companyName || ''
        });

        // Load application catalog information
        await loadData();

      } catch (authError: any) {
        console.error("Authorization check failed:", authError);
        triggerGlobalToast(`Lỗi xác thực & kiểm tra quyền: ${authError?.message || String(authError)}`, 'error');
        setCurrentUser(null);
      } finally {
        setAuthChecking(false);
      }
    });

    return () => unsubscribe();
  }, []);

  // Synchronize route paths/hash paths for shared collections (/share/{id} or /#/share/{id})
  useEffect(() => {
    const extractShareId = (): string | null => {
      // 1. First, try hash routes: /#/share/{shareId}
      const hash = window.location.hash || '';
      const hashMatch = hash.match(/#\/share\/([a-zA-Z0-9_-]+)/);
      if (hashMatch && hashMatch[1]) {
        return hashMatch[1];
      }

      // 2. Second, try query params: ?share={shareId}
      const params = new URLSearchParams(window.location.search);
      const queryShare = params.get('share');
      if (queryShare) return queryShare;

      // 3. Third, try path routes: /share/{shareId}
      const path = window.location.pathname || '';
      const pathMatch = path.match(/\/share\/([a-zA-Z0-9_-]+)/);
      if (pathMatch && pathMatch[1]) {
        return pathMatch[1];
      }

      return null;
    };

    const initialId = extractShareId();
    if (initialId) {
      console.log("Deep link Share ID detected:", initialId);
      setActiveShareId(initialId);
    }

    const handleLocationChange = () => {
      const refreshedId = extractShareId();
      setActiveShareId(refreshedId);
    };

    window.addEventListener('hashchange', handleLocationChange);
    window.addEventListener('popstate', handleLocationChange);
    return () => {
      window.removeEventListener('hashchange', handleLocationChange);
      window.removeEventListener('popstate', handleLocationChange);
    };
  }, []);

  const clearPreparationState = () => {
    setPreparedFiles([]);
    setFailedImages([]);
    setIsPreparing(false);
    setPreparationStep(0);
    setPreparationResult(null);
    setDirectShareError(false);
  };

  // Reset directShareError when modal opens to ensure clean state every single time
  useEffect(() => {
    if (showShareMethodModal) {
      console.log("[SHARE_MODAL_OPEN] Resetting stale direct share error, clearing pre-prepared files.");
      setDirectShareError(false);
      setPreparedFiles([]);
      setFailedImages([]);
      setPreparationStep(0);
      setPreparationResult(null);
    }
  }, [showShareMethodModal]);

  const totalSizeMB = useMemo(() => {
    const totalBytes = preparedFiles.reduce((sum, file) => sum + file.size, 0);
    return totalBytes / (1024 * 1024);
  }, [preparedFiles]);

  const isTooLarge = totalSizeMB > 50;

  const progressPercent = useMemo(() => {
    let totalCount = selectedPhotos.length;
    if (isAlbumShareMode && albumShareContext) {
      totalCount = albumShareContext.images.length;
    } else if (isMultiTurnActive && multiTurnImages.length > 0) {
      const startIndex = multiTurnCurrentIndex * MAX_DIRECT_SHARE_IMAGES;
      const currentBatchPhotos = multiTurnImages.slice(startIndex, startIndex + MAX_DIRECT_SHARE_IMAGES);
      totalCount = currentBatchPhotos.length;
    }
    if (totalCount === 0) return 0;
    return Math.round((preparationStep / totalCount) * 100);
  }, [preparationStep, selectedPhotos.length, isAlbumShareMode, albumShareContext, isMultiTurnActive, multiTurnImages.length, multiTurnCurrentIndex]);

  // Clean multi-selection states when views change, car changes, or multi selection exits/enters (YÊU CẦU 14)
  useEffect(() => {
    setSelectedPhotos([]);
    clearPreparationState();
    setIsAlbumShareMode(false);
    setAlbumShareContext(null);
    setShowShareMethodModal(false);
    setDirectShareError(false);
    setMultiTurnImages([]);
    setMultiTurnCurrentIndex(0);
    setIsMultiTurnActive(false);
    setIsPreparingMultiTurn(false);
  }, [currentView, selectedCar]);

  // Clean preparation memory when selected photos change
  useEffect(() => {
    clearPreparationState();
  }, [selectedPhotos]);

  // Check direct file sharing compatibility on load or when preparedFiles changes
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.share || !navigator.canShare) {
      setDeviceCanShareFiles(false);
      return;
    }
    try {
      const dummyFile = new File(["test"], "test.png", { type: "image/png" });
      const canShare = navigator.canShare({ files: [dummyFile] });
      setDeviceCanShareFiles(canShare);
    } catch (e) {
      setDeviceCanShareFiles(false);
    }
  }, []);

  const isMobileDevice = () => {
    if (typeof navigator === 'undefined') return false;
    return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
  };

  const prepareFilesAsync = async (imagesToPrepare: VehicleImage[]): Promise<{ prepared: File[]; failed: VehicleImage[] }> => {
    setIsPreparing(true);
    setPreparationResult(null);
    setPreparedFiles([]);
    setFailedImages([]);
    setPreparationStep(0);

    const results: File[] = [];
    const errors: VehicleImage[] = [];
    let completedCount = 0;

    const promises = imagesToPrepare.map(async (img, idx) => {
      let file: File | null = null;
      let attempt = 0;
      const maxAttempts = 3; // 1 initial + 2 retries
      
      while (attempt < maxAttempts) {
        attempt++;
        try {
          const photoCar = vehicles.find(v => v.id === img.vehicleId);
          const relatedCarName = photoCar?.name || "Toyota";
          const photoAlbum = albums.find(a => img.albumIds?.includes(a.id));
          const actualAlbumName = photoAlbum?.name || "Album";
          const compCode = currentCompany?.code || "thd";
          
          file = await fetchImageAsFile(img, idx + 1, compCode, relatedCarName, actualAlbumName);
          
          // Validation checks
          if (!file) {
            throw new Error(`Không tải được tệp tin thứ ${idx + 1}`);
          }
          if (file.size <= 0) {
            throw new Error(`Tệp tin thứ ${idx + 1} trống (dung lượng bằng 0)`);
          }
          if (!file.name) {
            throw new Error(`Tên tệp tin thứ ${idx + 1} không hợp lệ`);
          }
          const validMimeTypes = ['image/jpeg', 'image/png', 'image/webp'];
          if (!validMimeTypes.includes(file.type)) {
            throw new Error(`Định dạng tệp tin thứ ${idx + 1} không hợp lệ: ${file.type}`);
          }
          
          break; // Success!
        } catch (err: any) {
          const errMsg = err?.message || String(err);
          console.warn(`[Lượt thử ${attempt}/${maxAttempts}] Tải ảnh thất bại cho ID: ${img.id}. Chi tiết: ${errMsg}`);
          if (attempt >= maxAttempts) {
            throw err; // Re-throw if final attempt failed
          }
          // Short delay before retrying
          await new Promise(resolve => setTimeout(resolve, 350));
        }
      }
      
      completedCount++;
      setPreparationStep(completedCount);
      return file!;
    });

    try {
      const settleResults = await Promise.allSettled(promises);
      settleResults.forEach((res, idx) => {
        if (res.status === 'fulfilled' && res.value) {
          results.push(res.value);
        } else {
          errors.push(imagesToPrepare[idx]);
          const errorReason = res.status === 'rejected' ? res.reason : 'Tệp tải về bị trống hoặc không hợp lệ';
          console.error(`Tải ảnh thứ ${idx + 1} thất bại hoàn toàn sau các lượt thử. Lý do:`, errorReason);
        }
      });
    } catch (err) {
      console.error("Critical error in Promise.allSettled in prepareFilesAsync:", err);
    }

    setPreparedFiles(results);
    setFailedImages(errors);
    setIsPreparing(false);

    const successCount = results.length;
    const failedCount = errors.length;
    setPreparationResult({ successCount, failedCount });

    const isDevPreview = (import.meta as any).env?.DEV || 
      window.location.hostname.includes('localhost') || 
      window.location.hostname.includes('127.5.0.1') || 
      window.location.hostname.includes('run.app');

    if (isDevPreview) {
      console.log("PREPARE MULTIPLE FILES RESULT", {
        selectedCount: imagesToPrepare.length,
        successCount,
        failedCount,
        totalBytes: results.reduce((sum, f) => sum + f.size, 0),
        preparedFileNames: results.map(f => f.name)
      });
    }

    return { prepared: results, failed: errors };
  };

  const triggerNavigatorShare = async (filesToShare: File[], referencePhotos = selectedPhotos) => {
    if (filesToShare.length === 0) return;

    setIsSharingDirectly(true);
    setDirectShareStatusText("Đang mở bảng chia sẻ...");

    let vehicleName = "";
    let albumName = "";
    
    if (referencePhotos.length > 0) {
      const firstImg = referencePhotos[0];
      const firstCar = vehicles.find(v => v.id === firstImg.vehicleId);
      if (firstCar) vehicleName = firstCar.name;
      
      const firstAlbum = albums.find(a => firstImg.albumIds?.includes(a.id) || a.id === firstImg.albumId);
      if (firstAlbum) albumName = firstAlbum.name;
    }
    
    let shareTitle = "Bộ ảnh Toyota thực tế";
    if (vehicleName && albumName) {
      shareTitle = `Ảnh Toyota ${vehicleName} - ${albumName}`;
    } else if (vehicleName) {
      shareTitle = `Ảnh Toyota ${vehicleName}`;
    } else if (albumName) {
      shareTitle = `Ảnh Toyota - ${albumName}`;
    }

    const compName = currentCompany?.name || "Toyota Hà Đông";
    const consultant = shareConfigName.trim();
    
    let shareText = "Bộ ảnh Toyota thực tế.";
    if (consultant) {
      shareText = `Bộ ảnh thực tế được gửi bởi ${consultant} - ${compName}.`;
    }

    const shareData = {
      files: filesToShare,
      title: shareTitle,
      text: shareText
    };

    const totalBytes = filesToShare.reduce((sum, f) => sum + f.size, 0);
    const canShareResult = (typeof navigator !== 'undefined' && navigator.canShare) ? navigator.canShare(shareData) : false;

    // Core debug logging as requested
    console.log("[WEB_SHARE_API_DEBUG] Initiating share request:", {
      numPhotosSelected: referencePhotos.length,
      actualFilesCount: filesToShare.length,
      totalBytesSum: totalBytes,
      navigatorCanShareResult: canShareResult,
      browserHasNavigatorShare: !!(typeof navigator !== 'undefined' && navigator.share),
      browserHasNavigatorCanShare: !!(typeof navigator !== 'undefined' && navigator.canShare),
      shareTitle,
      shareText,
      files: filesToShare.map(f => ({ name: f.name, size: f.size, type: f.type }))
    });

    if (!navigator.share) {
      console.error("WEB_SHARE_API_UNSUPPORTED: navigator.share is undefined");
      triggerGlobalToast("Thiết bị hoặc trình duyệt này không hỗ trợ gửi trực tiếp hình ảnh. Vui lòng gửi bằng link.", "error");
      setIsSharingDirectly(false);
      setDirectShareStatusText(null);
      return;
    }

    if (navigator.canShare && !canShareResult) {
      console.error("CANNOT_SHARE_FILES_ERROR", {
        fileCount: filesToShare.length,
        totalBytesSum: totalBytes,
        files: filesToShare.map(f => ({ name: f.name, size: f.size, type: f.type }))
      });
      triggerGlobalToast("Một hoặc nhiều ảnh chưa sẵn sàng để chia sẻ. Vui lòng giảm bớt ảnh hoặc gửi bằng link.", "error");
      setIsSharingDirectly(false);
      setDirectShareStatusText(null);
      return;
    }

    try {
      console.log("INVOKING_NAVIGATOR_SHARE", {
        fileCount: filesToShare.length,
        totalBytes: totalBytes,
        files: filesToShare.map(f => ({ name: f.name, size: f.size, type: f.type }))
      });
      await navigator.share(shareData);
      
      setDirectShareStatusText("Đã mở bảng chia sẻ ảnh.");
      triggerGlobalToast("Đã mở bảng chia sẻ ảnh.", "success");
      setShowShareMethodModal(false);
    } catch (error: any) {
      const errName = error?.name || "UnknownError";
      const errMsg = error?.message || "";
      const isAbort = errName === 'AbortError' || errMsg.toLowerCase().includes('abort') || errMsg.toLowerCase().includes('cancel');
      const isNotAllowed = errName === 'NotAllowedError' || errMsg.toLowerCase().includes('notallowed') || errMsg.toLowerCase().includes('permission');
      const isDataError = errName === 'DataError' || errMsg.toLowerCase().includes('data');

      console.error("DIRECT_FILE_SHARE_FAILED_LOG", {
        errorName: errName,
        errorMessage: errMsg,
        numPhotosSelected: referencePhotos.length,
        preparedFileCount: filesToShare.length,
        preparedFileNames: filesToShare.map(file => file.name),
        totalBytes: totalBytes,
        error
      });

      if (isAbort) {
        console.log("User closed or cancelled the share dialog (AbortError as expected)");
      } else if (isNotAllowed) {
        triggerGlobalToast("Quyền ứng dụng bị từ chối (NotAllowedError). Yêu cầu bấm trực tiếp để kích hoạt. Vui lòng thử lại.", "error");
      } else if (isDataError) {
        triggerGlobalToast("Định dạng dữ liệu ảnh không tương thích hoặc không sẵn sàng để gửi trực tiếp (DataError).", "error");
      } else {
        triggerGlobalToast(`Không thể chia sẻ bộ ảnh: ${errMsg || errName || "Hệ thống từ chối"}`, "error");
        setDirectShareError(true);
      }
    } finally {
      setIsSharingDirectly(false);
      setDirectShareStatusText(null);
      
      // Clean up temporary Blob URLs, files, input element, etc.
      console.log("[SHARE_CLEANUP] Revoking temporary variables, resetting file cache.");
      setPreparedFiles([]);
      setFailedImages([]);
      setPreparationStep(0);
      setPreparationResult(null);

      // Reset any file input values in the DOM just in case
      try {
        const fileInputs = document.querySelectorAll('input[type="file"]') as NodeListOf<HTMLInputElement>;
        fileInputs.forEach(input => {
          input.value = "";
        });
      } catch (domErr) {
        console.warn("Could not clear DOM file inputs:", domErr);
      }
    }
  };

  const handleDirectShareAction = async () => {
    if (isPreparing || isSharingDirectly) return;
    setDirectShareError(false);
    const targetPhotos = (isAlbumShareMode && albumShareContext) ? albumShareContext.images : selectedPhotos;

    if (targetPhotos.length === 0) {
      triggerGlobalToast("Vui lòng chọn ít nhất 1 ảnh.", "error");
      return;
    }

    // CHECK BEFORE PREPARATION (YÊU CẦU 4)
    if (targetPhotos.length > MAX_DIRECT_SHARE_IMAGES) {
      triggerGlobalToast("Chrome hỗ trợ gửi trực tiếp tối đa 10 ảnh mỗi lần. Vui lòng gửi bằng link hoặc chia nhiều lượt.", "error");
      return;
    }

    const { prepared, failed } = await prepareFilesAsync(targetPhotos);

    const successCount = prepared.length;
    const failedCount = failed.length;

    // Check size (> 50MB) (YÊU CẦU 5)
    const totalBytes = prepared.reduce((sum, file) => sum + file.size, 0);
    if (totalBytes > MAX_DIRECT_SHARE_BYTES) {
      triggerGlobalToast("Bộ ảnh vượt giới hạn dung lượng chia sẻ trực tiếp. Vui lòng giảm số ảnh hoặc gửi bằng link.", "error");
      return;
    }

    // Check if any errors occurred
    if (failedCount > 0) {
      return;
    }

    // Attempt direct share if supported & no errors
    const shareData = {
      files: prepared,
      title: "Bộ ảnh Toyota",
      text: "Bộ ảnh Toyota thực tế."
    };

    if (!navigator.share) {
      triggerGlobalToast("Trình duyệt không hỗ trợ gửi trực tiếp. Vui lòng gửi bằng link.", "error");
      setDirectShareError(true);
      return;
    }

    if (navigator.canShare && !navigator.canShare(shareData)) {
      triggerGlobalToast("Một hoặc nhiều ảnh đã tải nhưng chưa sẵn sàng để chia sẻ. Vui lòng bớt ảnh hoặc gửi bằng link.", "error");
      return;
    }

    await triggerNavigatorShare(prepared, targetPhotos);
  };

  const startMultiTurnSharing = (images: VehicleImage[]) => {
    setMultiTurnImages(images);
    setMultiTurnCurrentIndex(0);
    setIsMultiTurnActive(true);
    setDirectShareError(false);
  };

  const handleShareCurrentMultiTurnBatch = async () => {
    if (multiTurnImages.length === 0 || isPreparing || isSharingDirectly) return;
    
    setDirectShareError(false);
    
    const startIndex = multiTurnCurrentIndex * MAX_DIRECT_SHARE_IMAGES;
    const currentBatchPhotos = multiTurnImages.slice(startIndex, startIndex + MAX_DIRECT_SHARE_IMAGES);
    const totalBatches = Math.ceil(multiTurnImages.length / MAX_DIRECT_SHARE_IMAGES);
    
    // Prepare files (this triggers progress loader on screen)
    const { prepared, failed } = await prepareFilesAsync(currentBatchPhotos);
    
    if (failed.length > 0) {
      triggerGlobalToast(`Không thể tải và chuẩn bị một số hình ảnh cho Lượt ${multiTurnCurrentIndex + 1}.`, "error");
      return;
    }
    
    const totalBytes = prepared.reduce((sum, file) => sum + file.size, 0);
    if (totalBytes > MAX_DIRECT_SHARE_BYTES) {
      triggerGlobalToast("Lượt ảnh này vượt giới hạn dung lượng chia sẻ trực tiếp. Vui lòng gửi bằng link.", "error");
      return;
    }
    
    let vehicleName = "";
    let albumName = "";
    if (currentBatchPhotos.length > 0) {
      const firstImg = currentBatchPhotos[0];
      const firstCar = vehicles.find(v => v.id === firstImg.vehicleId);
      if (firstCar) vehicleName = firstCar.name;
      
      const firstAlbum = albums.find(a => firstImg.albumIds?.includes(a.id) || a.id === firstImg.albumId);
      if (firstAlbum) albumName = firstAlbum.name;
    }
    
    let shareTitle = `Bộ ảnh Toyota Lượt ${multiTurnCurrentIndex + 1}`;
    if (vehicleName && albumName) {
      shareTitle = `Ảnh Toyota ${vehicleName} - ${albumName} (Lượt ${multiTurnCurrentIndex + 1})`;
    } else if (vehicleName) {
      shareTitle = `Ảnh Toyota ${vehicleName} (Lượt ${multiTurnCurrentIndex + 1})`;
    }
    
    const compName = currentCompany?.name || "Toyota Hà Đông";
    const consultant = shareConfigName.trim();
    let shareText = `Bộ ảnh thực tế (Phần ${multiTurnCurrentIndex + 1}/${totalBatches}).`;
    if (consultant) {
      shareText = `Bộ ảnh thực tế Phần ${multiTurnCurrentIndex + 1}/${totalBatches} được gửi bởi ${consultant} - ${compName}.`;
    }
    
    const shareData = {
      files: prepared,
      title: shareTitle,
      text: shareText
    };
    
    if (!navigator.share) {
      triggerGlobalToast("Thiết bị hoặc trình duyệt không hỗ trợ gửi trực tiếp hình ảnh. Vui lòng gửi bằng link.", "error");
      setIsPreparing(false);
      return;
    }

    if (navigator.canShare && !navigator.canShare(shareData)) {
      triggerGlobalToast("Một hoặc nhiều ảnh ở lượt này chưa sẵn sàng để chia sẻ. Vui lòng gửi bằng link.", "error");
      setIsPreparing(false);
      return;
    }
    
    try {
      console.log("INVOKING_NAVIGATOR_SHARE_MULTITURN", {
        turnIndex: multiTurnCurrentIndex + 1,
        fileCount: prepared.length,
        totalBytes,
        files: prepared.map(f => ({ name: f.name, size: f.size, type: f.type }))
      });
      await navigator.share(shareData);
      
      // Advance to next batch index
      setMultiTurnCurrentIndex(prev => prev + 1);
      triggerGlobalToast(`Đã gửi lượt ${multiTurnCurrentIndex + 1}/${totalBatches} thành công!`, "success");
    } catch (err: any) {
      const errName = err?.name;
      const errMsg = err?.message || "";
      const isAbort = errName === 'AbortError' || errMsg.toLowerCase().includes('abort') || errMsg.toLowerCase().includes('cancel');
      const isNotAllowed = errName === 'NotAllowedError' || errMsg.toLowerCase().includes('notallowed') || errMsg.toLowerCase().includes('permission');
      const isDataError = errName === 'DataError' || errMsg.toLowerCase().includes('data');

      console.error("MULTITURN_DIRECT_FILE_SHARE_FAILED_LOG", {
        errorName: errName,
        errorMessage: errMsg,
        preparedFileCount: prepared.length,
        preparedFileNames: prepared.map(file => file.name),
        totalBytes,
        err
      });

      if (isAbort) {
        console.log("User cancelled multi-turn share batch");
      } else if (isNotAllowed) {
        triggerGlobalToast("Quyền ứng dụng bị từ chối (NotAllowedError). Yêu cầu bấm trực tiếp để kích hoạt. Vui lòng thử lại.", "error");
      } else if (isDataError) {
        triggerGlobalToast("Định dạng dữ liệu ảnh không tương thích hoặc không sẵn sàng để gửi trực tiếp (DataError).", "error");
      } else {
        triggerGlobalToast(`Gửi trực tiếp lượt ${multiTurnCurrentIndex + 1} thất bại: ${errMsg || errName || "Sự cố không xác định"}`, "error");
        setDirectShareError(true);
      }
    } finally {
      setIsPreparing(false); 
      setPreparedFiles([]);
      setFailedImages([]);
      setPreparationStep(0);
      setPreparationResult(null);

      // Reset DOM file input values just in case
      try {
        const fileInputs = document.querySelectorAll('input[type="file"]') as NodeListOf<HTMLInputElement>;
        fileInputs.forEach(input => {
          input.value = "";
        });
      } catch (domErr) {
        console.warn("Could not clear DOM file inputs:", domErr);
      }
    }
  };

  const handleRetryFailed = async () => {
    if (failedImages.length === 0) return;

    const toRetry = [...failedImages];
    setFailedImages([]);

    const results = [...preparedFiles];
    const errors: VehicleImage[] = [];

    setIsPreparing(true);
    setPreparationResult(null);

    for (let i = 0; i < toRetry.length; i++) {
      const img = toRetry[i];
      const stepIdx = results.length + 1;
      setPreparationStep(stepIdx);

      const photoCar = vehicles.find(v => v.id === img.vehicleId);
      const relatedCarName = photoCar?.name || "Toyota";
      const photoAlbum = albums.find(a => img.albumIds?.includes(a.id));
      const actualAlbumName = photoAlbum?.name || "Album";
      const compCode = currentCompany?.code || "thd";

      try {
        const file = await fetchImageAsFile(img, stepIdx, compCode, relatedCarName, actualAlbumName);
        results.push(file);
      } catch (err) {
        console.error(`Failed to retry fetch image ${img.id}`, err);
        errors.push(img);
      }
    }

    setPreparedFiles(results);
    setFailedImages(errors);
    setIsPreparing(false);

    const successCount = results.length;
    const failedCount = errors.length;
    setPreparationResult({ successCount, failedCount });

    // Try sharing again if zero failed images left, or let the user choose
    const targetPhotos = (isAlbumShareMode && albumShareContext) ? albumShareContext.images : selectedPhotos;
    const canShare = !!navigator.share && !!navigator.canShare && navigator.canShare({ files: results });
    
    if (errors.length === 0 && canShare) {
      await triggerNavigatorShare(results, targetPhotos);
    }
  };

  const handleDownloadAction = async () => {
    const targetPhotos = (isAlbumShareMode && albumShareContext) ? albumShareContext.images : selectedPhotos;
    if (targetPhotos.length === 0) return;

    let filesToDownload = preparedFiles;
    if (preparedFiles.length === 0 || preparedFiles.length !== targetPhotos.length) {
      const { prepared } = await prepareFilesAsync(targetPhotos);
      filesToDownload = prepared;
    }

    if (filesToDownload.length === 0) {
      triggerGlobalToast("Không thể chuẩn bị ảnh để tải xuống.", "error");
      return;
    }

    filesToDownload.forEach(file => {
      const blobUrl = URL.createObjectURL(file);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 3000);
    });

    triggerGlobalToast(`Đã tải xuống ${filesToDownload.length} ảnh.`, "success");
    setShowShareMethodModal(false);
  };

  const togglePhotoSelection = (photo: VehicleImage) => {
    setSelectedPhotos(prev => {
      const isSelected = prev.some(p => p.id === photo.id);
      if (isSelected) {
        return prev.filter(p => p.id !== photo.id);
      } else {
        if (prev.length >= MAX_DIRECT_SHARE_IMAGES) {
          triggerGlobalToast("Chrome hỗ trợ gửi trực tiếp tối đa 10 ảnh mỗi lần. Với nhiều ảnh hơn, vui lòng gửi bằng link.", "error");
          return prev;
        }
        return [...prev, photo];
      }
    });
  };

  const handleSelectPhotosBatch = (photosToSelect: VehicleImage[]) => {
    if (photosToSelect.length === 0) {
      triggerGlobalToast("Không có ảnh để chọn.", "info");
      return;
    }

    setSelectedPhotos(prev => {
      const currentIds = new Set(prev.map(p => p.id));
      const candidates = photosToSelect.filter(p => !currentIds.has(p.id));

      const remainingSlots = MAX_DIRECT_SHARE_IMAGES - prev.length;

      if (remainingSlots <= 0) {
        triggerGlobalToast("Chrome hỗ trợ gửi trực tiếp tối đa 10 ảnh mỗi lần. Với nhiều ảnh hơn, vui lòng gửi bằng link.", "error");
        return prev;
      }

      if (candidates.length === 0) {
        triggerGlobalToast("Tất cả ảnh hiển thị đã được chọn từ trước.", "info");
        return prev;
      }

      const toAdd = candidates.slice(0, remainingSlots);
      const updated = [...prev, ...toAdd];

      if (photosToSelect.length > MAX_DIRECT_SHARE_IMAGES || candidates.length > remainingSlots) {
        triggerGlobalToast(
          `Đã chọn tối đa ${MAX_DIRECT_SHARE_IMAGES} ảnh để gửi trực tiếp.`,
          "info"
        );
      } else {
        triggerGlobalToast(`Đã chọn thêm ${toAdd.length} hình ảnh thành công.`, "success");
      }

      return updated;
    });
  };

  const handleDeselectPhotosBatch = (photoIdsToDeselect: string[]) => {
    setSelectedPhotos(prev => {
      const idsToRemove = new Set(photoIdsToDeselect);
      const updated = prev.filter(p => !idsToRemove.has(p.id));
      triggerGlobalToast("Đã bỏ chọn các ảnh.", "info");
      return updated;
    });
  };

  const clearPhotoSelection = () => {
    setSelectedPhotos([]);
  };

  const generateShareId = () => {
    const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let result = '';
    for (let i = 0; i < 12; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return result;
  };

  const initiateShareConfig = (isZalo: boolean = false) => {
    // Reset any album sharing modes when user manually initiates a photo share configuration
    setIsAlbumShareMode(false);
    setAlbumShareContext(null);

    if (selectedPhotos.length === 0) {
      triggerGlobalToast("Vui lòng chọn ít nhất 1 ảnh để tạo link chia sẻ.", "error");
      return;
    }
    if (selectedPhotos.length > MAX_MANUAL_SHARE_IMAGES) {
      triggerGlobalToast(`Mỗi lần chia sẻ tối đa ${MAX_MANUAL_SHARE_IMAGES} ảnh. Vui lòng bỏ bớt ảnh trước khi tạo link.`, "error");
      return;
    }

    setShareIntentZalo(isZalo);

    const firstImg = selectedPhotos[0];
    const associatedCar = vehicles.find(v => v.id === firstImg.vehicleId);

    let shareTitle = "Bộ sưu tập ảnh xe & phụ kiện";
    if (selectedCar) {
      shareTitle = `Kho ảnh ${formatToyotaVehicleName(selectedCar.name)} thực tế - Toyota Hà Đông`;
    } else if (associatedCar) {
      shareTitle = `Kho ảnh ${formatToyotaVehicleName(associatedCar.name)} - Toyota Hà Đông`;
    }

    const defaultName = currentUser?.displayName || '';
    const defaultPhone = currentUser?.phone || '';

    // Safe debug log requested in task instruction
    console.log("Pre-share configuration initialized:", {
      currentUserEmail: currentUser?.email,
      currentUserDisplayName: currentUser?.displayName,
      currentUserPhone: currentUser?.phone,
      consultantNameDefault: defaultName,
      consultantPhoneDefault: defaultPhone
    });

    setShareConfigTitle(shareTitle);
    setShareConfigName(defaultName);
    setShareConfigPhone(defaultPhone);
    setShowShareConfigModal(true);
  };

  const handleShareAlbum = (albumName: string, albumId: string, photos: VehicleImage[], originalCount: number) => {
    setIsAlbumShareMode(true);
    setAlbumShareContext({
      albumId,
      albumName,
      images: photos,
      originalTotalCount: originalCount
    });

    let shareTitle = "Bộ sưu tập ảnh xe & phụ kiện";
    if (selectedCar) {
      shareTitle = `Album ${albumName} - ${formatToyotaVehicleName(selectedCar.name)}`;
    } else {
      shareTitle = `Album ${albumName} - Toyota Hà Đông`;
    }

    const defaultName = currentUser?.displayName || '';
    const defaultPhone = currentUser?.phone || '';

    setShareConfigTitle(shareTitle);
    setShareConfigName(defaultName);
    setShareConfigPhone(defaultPhone);
    setShareIntentZalo(false);
    setShowShareMethodModal(true);
  };

  const createAlbumShareLink = async () => {
    if (!isAlbumShareMode || !albumShareContext) {
      triggerGlobalToast("Không xác định được album cần chia sẻ.", "error");
      return;
    }

    const { albumId, albumName, images: albumImages } = albumShareContext;

    if (!albumImages || albumImages.length === 0) {
      triggerGlobalToast("Album này chưa có ảnh để chia sẻ.", "error");
      return;
    }

    const currentVehicleId = selectedCar?.id || null;
    const currentVehicleName = selectedCar?.name || "Toyota Hà Đông";
    const currentAlbum = { id: albumId, name: albumName };

    function normalizeAlbumShareImage(photo: any, index: number) {
      const imageUrl =
        photo.imageUrl ||
        photo.url ||
        photo.originalUrl ||
        photo.uhdUrl ||
        photo.downloadURL ||
        "";

      const thumbnailUrl =
        photo.thumbnailUrl ||
        photo.thumbUrl ||
        photo.previewUrl ||
        imageUrl ||
        null;

      const vehicleId =
        photo.vehicleId ||
        currentVehicleId ||
        null;

      const vehicleName =
        photo.vehicleName ||
        currentVehicleName ||
        "";

      const imgAlbumId =
        photo.albumId ||
        currentAlbum?.id ||
        null;

      const imgAlbumName =
        photo.albumName ||
        currentAlbum?.name ||
        "";

      return {
        imageId: photo.id || photo.imageId || `album-image-${index}`,
        imageUrl,
        thumbnailUrl,
        title: photo.title || `${vehicleName} - ${imgAlbumName}`,
        vehicleId,
        vehicleName,
        albumId: imgAlbumId,
        albumName: imgAlbumName,
        type: photo.type || "car",
        tags: Array.isArray(photo.tags) ? photo.tags : [],
        displayOrder:
          typeof photo.displayOrder === "number"
            ? photo.displayOrder
            : index
      };
    }

    const normalizedImages = albumImages
      .slice(0, MAX_ALBUM_SHARE_IMAGES)
      .map(normalizeAlbumShareImage)
      .filter(img => img.imageUrl);

    const missingImageUrlCount = albumImages.length - normalizedImages.length;
    if (missingImageUrlCount > 0) {
      console.warn(`${missingImageUrlCount} photos missed imageUrl and were filtered out.`);
      triggerGlobalToast("Có một số ảnh thiếu đường dẫn nên không được đưa vào link chia sẻ.", "info");
    }

    if (normalizedImages.length === 0) {
      triggerGlobalToast("Không có ảnh hợp lệ để tạo link chia sẻ.", "error");
      return;
    }

    let sharePayload: any = null;

    try {
      // YÊU CẦU 1: Load user profile hiện tại, từ Firestore để tránh thông tin stale
      let userProfile: any = null;
      let userCompanyId = currentUser?.companyId || "";
      let userCompanyCode = currentUser?.companyCode || "";
      let userCompanyName = currentUser?.companyName || "";

      if (currentUser?.email) {
        try {
          const docId = emailToUserDocId(currentUser.email);
          const uDocRef = doc(db, "users", docId);
          const uDocSnap = await getDoc(uDocRef);
          if (uDocSnap.exists()) {
            userProfile = uDocSnap.data();
            userCompanyId = userProfile.companyId || "";
            userCompanyCode = userProfile.companyCode || "";
            userCompanyName = userProfile.companyName || "";
          }
        } catch (uErr) {
          console.error("DEBUG: Failed to reload user profile under share flow:", uErr);
        }
      }

      if (!userProfile && currentUser) {
        userProfile = {
          companyId: currentUser.companyId,
          companyCode: currentUser.companyCode,
          companyName: currentUser.companyName
        };
      }

      // Load company tương ứng từ collection companies
      let activeCompany: Company | null = null;
      if (userCompanyId) {
        try {
          const comp = await fetchCompanyById(userCompanyId);
          if (comp && comp.status === 'active') {
            activeCompany = comp;
          } else {
            console.warn("Không tìm thấy company theo companyId, fallback THD.");
          }
        } catch (compErr) {
          console.error("Failed to load user company by ID in share flow:", compErr);
        }
      } else {
        console.warn("User chưa có companyId, fallback THD.");
      }

      if (!activeCompany && userCompanyCode) {
        try {
          const allComps = await fetchCompanies();
          const matchedComp = allComps.find(
            c => c.code.trim().toUpperCase() === userCompanyCode.trim().toUpperCase() && c.status === 'active'
          );
          if (matchedComp) {
            activeCompany = matchedComp;
          }
        } catch (allCompsErr) {
          console.error("Failed to list companies for fallback resolution in share flow:", allCompsErr);
        }
      }

      const resolvedCompany: Company = activeCompany || fallbackCompany;

      const shareId = generateShareId();
      const firstNormalized = normalizedImages[0];

      const mappedImages: SharedCollectionImage[] = normalizedImages.map((img, index) => ({
        imageId: img.imageId,
        imageUrl: img.imageUrl,
        thumbnailUrl: img.thumbnailUrl || img.imageUrl,
        title: img.title || `${img.vehicleName} - ${img.albumName}`,
        vehicleId: img.vehicleId || null,
        vehicleName: img.vehicleName || "",
        albumId: img.albumId || null,
        albumName: img.albumName || "",
        type: img.type || "car",
        tags: Array.isArray(img.tags) ? img.tags : [],
        displayOrder: typeof img.displayOrder === 'number' ? img.displayOrder : index
      }));

      // YÊU CẦU 2 & 3: Lưu snapshot company vào sharedCollections và không hardcode
      sharePayload = {
        shareId,
        shareMode: "album",
        title: shareConfigTitle.trim() || `Album ${albumName} - ${resolvedCompany.name}`,
        albumId: currentAlbum?.id || null,
        albumName: currentAlbum?.name || "",
        vehicleId: currentVehicleId || null,
        vehicleName: currentVehicleName || "",
        imageCount: normalizedImages.length,
        maxImageLimit: MAX_ALBUM_SHARE_IMAGES,
        images: mappedImages,
        imageIds: normalizedImages.map(img => img.imageId),
        consultantName: shareConfigName.trim() || "",
        consultantPhone: shareConfigPhone.trim() || "",
        consultantEmail: currentUser?.email || "",
        createdBy: currentUser?.displayName || currentUser?.email || `Tư vấn viên ${resolvedCompany.name}`,
        createdByEmail: currentUser?.email || 'user@toyotahadong.com.vn',
        companyId: resolvedCompany.id,
        companyCode: resolvedCompany.code,
        companyName: resolvedCompany.name,
        companyFullName: resolvedCompany.fullName || resolvedCompany.name || "",
        companyAddress: resolvedCompany.address || "",
        companyLogoUrl: resolvedCompany.logoUrl || "",
        companyHotline: resolvedCompany.hotline || "",
        companyZaloUrl: resolvedCompany.zaloUrl || "",
        isActive: true
      };

      // YÊU CẦU 8: Debug khi tạo link share
      console.log("CREATE SHARE COMPANY DEBUG", {
        currentUserEmail: currentUser?.email,
        userCompanyId: userProfile?.companyId,
        userCompanyCode: userProfile?.companyCode,
        userCompanyName: userProfile?.companyName,
        currentCompany: resolvedCompany,
        payloadCompanyId: sharePayload.companyId,
        payloadCompanyCode: sharePayload.companyCode,
        payloadCompanyName: sharePayload.companyName,
        payloadCompanyLogoUrl: sharePayload.companyLogoUrl
      });

      const newShareId = await createSharedCollection(sharePayload);
      const shareLink = `${PUBLIC_APP_URL}/share.html?id=${newShareId}`;

      setGeneratedShareUrl(shareLink);
      setShowShareConfigModal(false);
      setShowShareSuccessModal(true);

      if (shareIntentZalo) {
        await triggerWebShareOrFallback(shareLink);
      } else {
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(shareLink);
            triggerGlobalToast("Đã tự động sao chép liên kết chia sẻ!", "success");
          }
        } catch (clipErr) {
          console.warn("Could not copy directly to clipboard:", clipErr);
        }
      }
    } catch (error: any) {
      console.error("CREATE ALBUM SHARE FAILED", {
        errorCode: error?.code,
        errorMessage: error?.message,
        currentUser,
        currentUserEmail: currentUser?.email,
        currentUserRole: currentUser?.role,
        currentAlbum,
        currentAlbumId: currentAlbum?.id,
        currentAlbumName: currentAlbum?.name,
        currentVehicleId,
        currentVehicleName,
        albumImagesCount: albumImages?.length,
        normalizedImagesCount: normalizedImages?.length,
        payloadPreview: sharePayload,
        error
      });

      const detailMsg = error?.message ? ` Chi tiết: ${error.message}` : "";
      triggerGlobalToast(`Không thể tạo link chia sẻ album.${detailMsg}`, "error");
    }
  };

  const createManualShareLink = async () => {
    if (selectedPhotos.length === 0) {
      triggerGlobalToast("Vui lòng chọn ít nhất 1 ảnh để tạo link chia sẻ.", "error");
      return;
    }

    const currentVehicleId = selectedCar?.id || null;
    const currentVehicleName = selectedCar?.name || "Toyota Hà Đông";

    function normalizeManualShareImage(photo: any, index: number) {
      const imageUrl =
        photo.imageUrl ||
        photo.url ||
        photo.originalUrl ||
        photo.uhdUrl ||
        photo.downloadURL ||
        "";

      const thumbnailUrl =
        photo.thumbnailUrl ||
        photo.thumbUrl ||
        photo.previewUrl ||
        imageUrl ||
        null;

      const vehicleId =
        photo.vehicleId ||
        currentVehicleId ||
        null;

      const vehicleName =
        photo.vehicleName ||
        currentVehicleName ||
        "";

      return {
        imageId: photo.id || photo.imageId || `manual-image-${index}`,
        imageUrl,
        thumbnailUrl,
        title: photo.title || `${vehicleName} - Album ảnh`,
        vehicleId,
        vehicleName,
        albumId: photo.albumId || null,
        albumName: photo.albumName || "Album ảnh",
        type: photo.type || "car",
        tags: Array.isArray(photo.tags) ? photo.tags : [],
        displayOrder:
          typeof photo.displayOrder === "number"
            ? photo.displayOrder
            : index
      };
    }

    const normalizedImages = selectedPhotos
      .map(normalizeManualShareImage)
      .filter(img => img.imageUrl);

    const missingImageUrlCount = selectedPhotos.length - normalizedImages.length;
    if (missingImageUrlCount > 0) {
      console.warn(`${missingImageUrlCount} photos missed imageUrl and were filtered out.`);
      triggerGlobalToast("Có một số ảnh thiếu đường dẫn nên không được đưa vào link chia sẻ.", "info");
    }

    if (normalizedImages.length === 0) {
      triggerGlobalToast("Không có ảnh hợp lệ để tạo link chia sẻ.", "error");
      return;
    }

    let sharePayload: any = null;

    try {
      // YÊU CẦU 1: Load user profile hiện tại, từ Firestore để tránh thông tin stale
      let userProfile: any = null;
      let userCompanyId = currentUser?.companyId || "";
      let userCompanyCode = currentUser?.companyCode || "";
      let userCompanyName = currentUser?.companyName || "";

      if (currentUser?.email) {
        try {
          const docId = emailToUserDocId(currentUser.email);
          const uDocRef = doc(db, "users", docId);
          const uDocSnap = await getDoc(uDocRef);
          if (uDocSnap.exists()) {
            userProfile = uDocSnap.data();
            userCompanyId = userProfile.companyId || "";
            userCompanyCode = userProfile.companyCode || "";
            userCompanyName = userProfile.companyName || "";
          }
        } catch (uErr) {
          console.error("DEBUG: Failed to reload user profile under share flow:", uErr);
        }
      }

      if (!userProfile && currentUser) {
        userProfile = {
          companyId: currentUser.companyId,
          companyCode: currentUser.companyCode,
          companyName: currentUser.companyName
        };
      }

      // Load company tương ứng từ collection companies
      let activeCompany: Company | null = null;
      if (userCompanyId) {
        try {
          const comp = await fetchCompanyById(userCompanyId);
          if (comp && comp.status === 'active') {
            activeCompany = comp;
          } else {
            console.warn("Không tìm thấy company theo companyId, fallback THD.");
          }
        } catch (compErr) {
          console.error("Failed to load user company by ID in share flow:", compErr);
        }
      } else {
        console.warn("User chưa có companyId, fallback THD.");
      }

      if (!activeCompany && userCompanyCode) {
        try {
          const allComps = await fetchCompanies();
          const matchedComp = allComps.find(
            c => c.code.trim().toUpperCase() === userCompanyCode.trim().toUpperCase() && c.status === 'active'
          );
          if (matchedComp) {
            activeCompany = matchedComp;
          }
        } catch (allCompsErr) {
          console.error("Failed to list companies for fallback resolution in share flow:", allCompsErr);
        }
      }

      const resolvedCompany: Company = activeCompany || fallbackCompany;

      const shareId = generateShareId();
      const firstNormalized = normalizedImages[0];

      const mappedImages: SharedCollectionImage[] = normalizedImages.map((img, index) => ({
        imageId: img.imageId,
        imageUrl: img.imageUrl,
        thumbnailUrl: img.thumbnailUrl || img.imageUrl,
        title: img.title || `${img.vehicleName} - ${img.albumName}`,
        vehicleId: img.vehicleId || null,
        vehicleName: img.vehicleName || "",
        albumId: img.albumId || null,
        albumName: img.albumName || "",
        type: img.type || "car",
        tags: Array.isArray(img.tags) ? img.tags : [],
        displayOrder: typeof img.displayOrder === 'number' ? img.displayOrder : index
      }));

      // YÊU CẦU 2 & 3: Lưu snapshot company vào sharedCollections và không hardcode
      sharePayload = {
        shareId,
        shareMode: "manual",
        title: shareConfigTitle.trim() || `Bộ sưu tập ảnh từ ${resolvedCompany.name}`,
        vehicleId: currentVehicleId || firstNormalized.vehicleId || null,
        vehicleName: currentVehicleName || firstNormalized.vehicleName || null,
        albumId: firstNormalized.albumId || null,
        albumName: firstNormalized.albumName || "Album ảnh",
        imageIds: normalizedImages.map(img => img.imageId),
        images: mappedImages,
        createdBy: currentUser?.displayName || currentUser?.email || `Tư vấn viên ${resolvedCompany.name}`,
        createdByEmail: currentUser?.email || 'user@toyotahadong.com.vn',
        consultantName: shareConfigName.trim() || "",
        consultantPhone: shareConfigPhone.trim() || "",
        consultantEmail: currentUser?.email || '',
        companyId: resolvedCompany.id,
        companyCode: resolvedCompany.code,
        companyName: resolvedCompany.name,
        companyFullName: resolvedCompany.fullName || resolvedCompany.name || "",
        companyAddress: resolvedCompany.address || "",
        companyLogoUrl: resolvedCompany.logoUrl || "",
        companyHotline: resolvedCompany.hotline || "",
        companyZaloUrl: resolvedCompany.zaloUrl || "",
        isActive: true
      };

      // YÊU CẦU 8: Debug khi tạo link share
      console.log("CREATE SHARE COMPANY DEBUG", {
        currentUserEmail: currentUser?.email,
        userCompanyId: userProfile?.companyId,
        userCompanyCode: userProfile?.companyCode,
        userCompanyName: userProfile?.companyName,
        currentCompany: resolvedCompany,
        payloadCompanyId: sharePayload.companyId,
        payloadCompanyCode: sharePayload.companyCode,
        payloadCompanyName: sharePayload.companyName,
        payloadCompanyLogoUrl: sharePayload.companyLogoUrl
      });

      const newShareId = await createSharedCollection(sharePayload);
      const shareLink = `${PUBLIC_APP_URL}/share.html?id=${newShareId}`;

      setGeneratedShareUrl(shareLink);
      setShowShareConfigModal(false);
      setShowShareSuccessModal(true);

      if (shareIntentZalo) {
        await triggerWebShareOrFallback(shareLink);
      } else {
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(shareLink);
            triggerGlobalToast("Đã tự động sao chép liên kết chia sẻ!", "success");
          }
        } catch (clipErr) {
          console.warn("Could not copy directly to clipboard:", clipErr);
        }
      }
    } catch (error: any) {
      console.error("CREATE MANUAL SHARE FAILED", {
        errorCode: error?.code,
        errorMessage: error?.message,
        currentUser,
        currentUserEmail: currentUser?.email,
        currentUserRole: currentUser?.role,
        selectedPhotosCount: selectedPhotos.length,
        normalizedImagesCount: normalizedImages.length,
        payloadPreview: sharePayload,
        error
      });

      const detailMsg = error?.message ? ` Chi tiết: ${error.message}` : "";
      triggerGlobalToast(`Không thể tạo link chia sẻ thủ công.${detailMsg}`, "error");
    }
  };

  const handleConfirmCreateShareLink = async () => {
    if (!shareConfigName.trim()) {
      triggerGlobalToast("Vui lòng nhập tên tư vấn bán hàng.", "error");
      return;
    }
    if (!shareConfigPhone.trim()) {
      triggerGlobalToast("Vui lòng nhập số điện thoại / Zalo tư vấn.", "error");
      return;
    }

    setSharingInProgress(true);
    try {
      if (isAlbumShareMode) {
        await createAlbumShareLink();
      } else {
        await createManualShareLink();
      }
    } finally {
      setSharingInProgress(false);
    }
  };

  // Flag and logic to clean up demo albums once upon Admin login (no UI changes required)
  const [cleanupExecuted, setCleanupExecuted] = useState(false);
  useEffect(() => {
    // Disabled automatic background cleanup completely upon admin login to satisfy strict data safety rules (rule 3, 8)
    const SHOULD_CLEANUP_DEMO_ALBUMS = false;
    
    async function runCleanup() {
      if (!SHOULD_CLEANUP_DEMO_ALBUMS) return;
      if (!currentUser || currentUser.role !== 'admin') return;
      if (cleanupExecuted) return;

      setCleanupExecuted(true);
      try {
        const res = await cleanupDemoAlbumsOnce(currentUser.role);
        if (res.success) {
          if (res.albumsDeleted > 0 || res.photosDeleted > 0 || res.photosUpdated > 0) {
            triggerGlobalToast(`Đã dọn dẹp xong dữ liệu demo: xóa ${res.albumsDeleted} album mẫu, ${res.photosDeleted} ảnh và cập nhật ${res.photosUpdated} ảnh.`, 'success');
            // Refresh dataset instantly to update UI
            await loadData();
          } else {
            console.log("Cleanup executed: No new demo albums to delete or already done.");
          }
        } else if (res.error) {
          triggerGlobalToast(`Hệ thống: Không thể xóa album mẫu: ${res.error}`, 'error');
        }
      } catch (err: any) {
        console.error("Cleanup demo albums failed:", err);
        triggerGlobalToast(`Hệ thống: Không thể dọn dẹp album mẫu: ${err?.message || String(err)}`, 'error');
      }
    }

    runCleanup();
  }, [currentUser, cleanupExecuted]);

  // Hook up manual confirmed admin cleanup handler as requested in Requirement 9
  const handleManualCleanup = async () => {
    if (!currentUser || currentUser.role !== 'admin') {
      triggerGlobalToast("Chỉ có admin mới được phép dọn dẹp dữ liệu demo.", "error");
      return;
    }
    const confirmed = window.confirm(
      "XÁC NHẬN DỌN DẸP THỦ CÔNG:\n\nBạn có chắc chắn muốn dọn dẹp toàn bộ dữ liệu mẫu (các Album demo, file ảnh demo, metadata liên quan)? Thao tác này sẽ xóa các album demo khỏi Firestore & các ảnh liên đới trên Firebase Storage. Hành động này không thể phục hồi!"
    );
    if (!confirmed) return;

    try {
      triggerGlobalToast("Đang bắt đầu dọn dẹp dữ liệu demo thủ công...", "info");
      const res = await cleanupDemoAlbumsOnce(currentUser.role);
      if (res.success) {
        if (res.albumsDeleted > 0 || res.photosDeleted > 0 || res.photosUpdated > 0) {
          triggerGlobalToast(`Dọn dẹp hoàn tất! Đã xóa ${res.albumsDeleted} album mẫu, ${res.photosDeleted} ảnh và cập nhật ${res.photosUpdated} ảnh.`, "success");
          await loadData();
        } else {
          triggerGlobalToast("Không tìm thấy dữ liệu demo mới để dọn dẹp, hoặc đã hoàn tất dọn dẹp trước đó.", "info");
        }
      } else {
        triggerGlobalToast(`Gặp lỗi khi dọn dẹp: ${res.error || "Lỗi không xác định"}`, "error");
      }
    } catch (err: any) {
      console.error("Manual cleanup failed:", err);
      triggerGlobalToast(`Lỗi dọn dẹp dữ liệu: ${err?.message || String(err)}`, "error");
    }
  };

  // Compute newlyAddedPhotos dynamically
  const newlyAddedPhotos = useMemo(() => {
    // 1. Filter active approved valid images
    const activeApprovedImages = images.filter(img => {
      // Must be approved status
      if (img.status !== 'approved') return false;
      // Must have isActive !== false (which is true or undefined)
      if (img.isActive === false) return false;
      // Must have valid imageUrl or thumbnailUrl
      if (!img.imageUrl && !img.thumbnailUrl) return false;
      
      // Must belong to an active vehicle
      const associatedVehicle = vehicles.find(v => v.id === img.vehicleId);
      if (!associatedVehicle || associatedVehicle.status !== 'active') return false;
      
      return true;
    });

    // 2. Identify real userloaded images vs pre-seeded/mock images
    const realUploadedImages = activeApprovedImages.filter(img => {
      // Real upload has storagePath and does not start with 'image-' (the prefix of pre-seeded sample image docs)
      return (img.storagePath && img.storagePath.length > 0) || !img.id.startsWith('image-');
    });

    // Decide what to display
    const useMockDataOnlyWhenFirestoreEmpty = true;
    let sourceList = activeApprovedImages;
    if (useMockDataOnlyWhenFirestoreEmpty && realUploadedImages.length > 0) {
      // If there are any real user-uploaded photos, prioritize them and do NOT mix with mock/seeded ones!
      sourceList = realUploadedImages;
    }

    // 3. Sort by priority: uploadedAt desc > createdAt desc > updatedAt desc
    const sortedList = [...sourceList].sort((a, b) => {
      const getTimestamp = (img: VehicleImage) => {
        if (img.uploadedAt) return new Date(img.uploadedAt).getTime();
        if (img.createdAt) return new Date(img.createdAt).getTime();
        if (img.updatedAt) return new Date(img.updatedAt).getTime();
        return 0;
      };
      return getTimestamp(b) - getTimestamp(a);
    });

    const result = sortedList.slice(0, 12); // Limit to 12 as requested
    
    // Console log debug as requested by requirements
    console.log("Latest photos loaded:", result);
    console.log("Latest photos count:", result.length);
    if (result.length > 0) {
      console.log("First latest photo:", result[0]);
    }

    return result;
  }, [images, vehicles]);

  // Synchronize deep link or update selected vehicle data if updated from database
  const activeSelectedCar = useMemo(() => {
    if (!selectedCar) return null;
    const foundCar = vehicles.find(v => v.id === selectedCar.id) || selectedCar;
    const isViewer = !currentUser || currentUser.role === 'user';
    if (isViewer && foundCar.status !== 'active') {
      return null;
    }
    return foundCar;
  }, [selectedCar, vehicles, currentUser]);

  // Navigation handlers
  const handleViewUploaded = (result: {
    carModelId: string;
    carModelName: string;
    albumId: string;
    albumName: string;
    type: 'car' | 'accessory';
    uploadedPhotoIds: string[];
    uploadedAt: number;
  }) => {
    // 1. Refresh global Firestore dataset so the new photos are loaded in state
    loadData();

    // 2. Locate the vehicle
    const targetCar = vehicles.find(v => v.id === result.carModelId);
    if (!targetCar) {
      // Fallback: match by name of the vehicle
      const matchedByName = vehicles.find(v => v.name.toLowerCase().trim() === result.carModelName.toLowerCase().trim());
      if (matchedByName) {
        setLastUploadResult({
          ...result,
          carModelId: matchedByName.id
        });
        setSelectedCar(matchedByName);
        setCarDetailInitialTab(result.type === 'accessory' ? 'accessory' : 'vehicle');
        setCarDetailInitialAlbumId(result.albumId);
        setCarDetailNavigationSource('direct_album');
        setCurrentView('car-detail');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        triggerGlobalToast(`Không tìm thấy dòng xe vừa upload: ${result.carModelName}. Vui lòng quay lại hoặc liên hệ quản trị viên.`, 'error');
      }
      return;
    }

    setLastUploadResult(result);
    setSelectedCar(targetCar);
    setCarDetailInitialTab(result.type === 'accessory' ? 'accessory' : 'vehicle');
    setCarDetailInitialAlbumId(result.albumId);
    setCarDetailNavigationSource('direct_album');
    setCurrentView('car-detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectCar = (car: Vehicle) => {
    setSelectedCar(car);
    setCarDetailInitialTab(null);
    setCarDetailInitialAlbumId(null);
    setCarDetailNavigationSource('vehicle_card');
    setCurrentView('car-detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectCarWithAlbum = (car: Vehicle, tab: 'vehicle' | 'accessory' | null, albumId: string | null) => {
    setSelectedCar(car);
    setCarDetailInitialTab(tab);
    setCarDetailInitialAlbumId(albumId);
    setCarDetailNavigationSource('search_album');
    setCurrentView('car-detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigateFromPhoto = (vehicleId: string, albumId?: string) => {
    const targetCar = vehicles.find(v => v.id === vehicleId);
    if (targetCar) {
      const targetAlbum = albums.find(a => a.id === albumId);
      const tab = targetAlbum ? (targetAlbum.catalogType === 'accessory_images' ? 'accessory' as const : 'vehicle' as const) : null;
      
      setSelectedCar(targetCar);
      setCarDetailInitialTab(tab);
      setCarDetailInitialAlbumId(albumId || null);
      setCarDetailNavigationSource(albumId ? 'search_album' : 'search_image');
      setCurrentView('car-detail');
      setSelectedPhoto(null); // Close the viewer cleanly
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleBackToHome = () => {
    setCurrentView('home');
    setSelectedCar(null);
    setCarDetailInitialTab(null);
    setCarDetailInitialAlbumId(null);
    setCarDetailNavigationSource(null);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
      setCurrentUser(null);
      setSelectedCar(null);
      setCarDetailInitialTab(null);
      setCarDetailInitialAlbumId(null);
      setCarDetailNavigationSource(null);
      setCurrentView('home');
      setIsAdminOpen(false);
      setIsUploadOpen(false);
      setEditingImage(null);
      setSelectedPhoto(null);
      triggerGlobalToast('Đăng xuất tài khoản thành công!', 'success');
    } catch (error: any) {
      console.error("Logout failed:", error);
      triggerGlobalToast('Không thể đăng xuất: ' + (error?.message || String(error)), 'error');
    }
  };

  const handleSelectPhoto = (photo: VehicleImage, relatedAlbumName: string, containerPhotosList: VehicleImage[]) => {
    setSelectedPhoto(photo);
    setViewerAlbumName(relatedAlbumName);
    setViewerPhotosList(containerPhotosList || [photo]);
  };

  // Next / Previous Photo triggers
  const handleNextPhoto = () => {
    if (!selectedPhoto || viewerPhotosList.length <= 1) return;
    const currentIndex = viewerPhotosList.findIndex(p => p.id === selectedPhoto.id);
    if (currentIndex !== -1) {
      const nextIndex = (currentIndex + 1) % viewerPhotosList.length;
      setSelectedPhoto(viewerPhotosList[nextIndex]);
    }
  };

  const handlePrevPhoto = () => {
    if (!selectedPhoto || viewerPhotosList.length <= 1) return;
    const currentIndex = viewerPhotosList.findIndex(p => p.id === selectedPhoto.id);
    if (currentIndex !== -1) {
      const prevIndex = (currentIndex - 1 + viewerPhotosList.length) % viewerPhotosList.length;
      setSelectedPhoto(viewerPhotosList[prevIndex]);
    }
  };

  // Auto-reset selection states when transitioning views to maintain pristine visual state
  useEffect(() => {
    setIsMultiSelectMode(false);
    setSelectedPhotos([]);
  }, [currentView, selectedCar]);

  if (activeShareId) {
    return (
      <div className="bg-neutral-950 text-neutral-100 min-h-screen">
        <ShareViewer 
          shareId={activeShareId} 
          onBackToNormal={() => {
            setActiveShareId(null);
            window.location.hash = '';
            if (window.location.pathname.includes('/share/')) {
              window.location.href = window.location.origin;
            }
          }} 
        />
      </div>
    );
  }

  return (
    <div className="bg-neutral-50 text-neutral-900 font-sans min-h-screen">
      
      {/* Dynamic Firestore Error Alert notification strip */}
      {errorString && (
        <div className="bg-red-50 border-b border-red-200 text-red-800 text-xs px-4 py-3 font-medium flex items-center gap-2.5 shadow-sm z-50 sticky top-0">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
          <p className="flex-1">{errorString}</p>
          <button 
            onClick={() => setErrorString(null)}
            className="text-red-900 hover:text-red-950 underline font-semibold ml-2 text-[10px] whitespace-nowrap"
          >
            Đóng thông báo
          </button>
        </div>
      )}

      {/* Auth verification state check */}
      {authChecking ? (
        <div id="auth-checking-indicator" className="fixed inset-0 z-50 bg-neutral-950 flex flex-col items-center justify-center p-6 space-y-4">
          <div className="w-10 h-10 border-4 border-neutral-800 border-t-[#EB0A1E] rounded-full animate-spin" />
          <div className="space-y-1 text-center">
            <h3 className="text-xs font-bold text-neutral-300 font-mono tracking-widest uppercase">Đang kiểm tra quyền truy cập...</h3>
            <p className="text-[10px] text-neutral-500 font-mono">Bảo mật hệ thống thư viện Toyota Hà Đông</p>
          </div>
        </div>
      ) : !currentUser ? (
        <Login onLoginSuccess={(profile) => {
          setCurrentUser(profile);
          triggerGlobalToast(`Chào mừng ${profile.displayName} đã đăng nhập hệ thống!`, 'success');
        }} />
      ) : (
        <>
          {/* Loading Skeleton & Overlay indicator */}
          {loading && vehicles.length === 0 ? (
            <div className="flex flex-col items-center justify-center min-h-screen bg-neutral-50 text-neutral-800 p-6 space-y-4">
              <div className="w-12 h-12 border-4 border-neutral-200 border-t-[#EB0A1E] rounded-full animate-spin" />
              <div className="space-y-1 text-center">
                <h3 className="text-sm font-bold text-neutral-900 font-sans tracking-tight">Đang tải dữ liệu và thiết lập...</h3>
                <p className="text-xs text-neutral-500 font-mono">Kết nối cơ sở dữ liệu Cloud Firestore...</p>
              </div>
            </div>
          ) : (
            /* Route Display Router logic */
            currentView === 'home' ? (
              <Home 
                onSelectCar={handleSelectCar} 
                onSelectCarWithAlbum={handleSelectCarWithAlbum}
                onSelectPhoto={handleSelectPhoto}
                vehicles={activeVehicles}
                albums={activeAlbums}
                images={approvedImages}
                newlyAddedPhotos={newlyAddedPhotos}
                onRefresh={loadData}
                onOpenAdmin={currentUser.role !== 'user' ? () => setIsAdminOpen(true) : undefined}
                onOpenUpload={currentUser.role !== 'user' ? () => handleOpenUpload('') : undefined}
                userProfile={currentUser}
                onLogout={handleLogout}
                isMultiSelectMode={isMultiSelectMode}
                setIsMultiSelectMode={setIsMultiSelectMode}
                selectedPhotoIds={selectedPhotos.map(p => p.id)}
                togglePhotoSelection={togglePhotoSelection}
                onSelectPhotosBatch={handleSelectPhotosBatch}
                onDeselectPhotosBatch={handleDeselectPhotosBatch}
                currentCompany={currentCompany}
              />
            ) : (
              activeSelectedCar && (
                <CarDetail 
                  car={activeSelectedCar} 
                  onBack={handleBackToHome}
                  onSelectPhoto={handleSelectPhoto}
                  albums={activeAlbums}
                  images={approvedImages}
                  onOpenAdmin={currentUser.role !== 'user' ? () => setIsAdminOpen(true) : undefined}
                  onOpenUpload={currentUser.role !== 'user' ? (vehicleId, albumId, catType, context) => handleOpenUpload(vehicleId, albumId, catType, context) : undefined}
                  lastUpdatedPhoto={lastUpdatedPhoto}
                  clearLastUpdatedPhoto={() => setLastUpdatedPhoto(null)}
                  lastUploadResult={lastUploadResult}
                  clearLastUploadResult={() => setLastUploadResult(null)}
                  userProfile={currentUser}
                  onLogout={handleLogout}
                  initialAlbumId={carDetailInitialAlbumId}
                  initialTab={carDetailInitialTab}
                  navigationSource={carDetailNavigationSource}
                  onRefresh={loadData}
                  triggerToast={triggerGlobalToast}
                  isMultiSelectMode={isMultiSelectMode}
                  setIsMultiSelectMode={setIsMultiSelectMode}
                  selectedPhotoIds={selectedPhotos.map(p => p.id)}
                  togglePhotoSelection={togglePhotoSelection}
                  onSelectPhotosBatch={handleSelectPhotosBatch}
                  onDeselectPhotosBatch={handleDeselectPhotosBatch}
                  onShareAlbum={handleShareAlbum}
                  currentCompany={currentCompany}
                />
              )
            )
          )}

          {/* ADMIN PANEL SLIDE OVER */}
          <AdminPanel
            isOpen={isAdminOpen}
            onClose={() => setIsAdminOpen(false)}
            vehicles={vehicles}
            albums={albums}
            images={images}
            onRefresh={loadData}
            onOpenUpload={currentUser.role !== 'user' ? () => handleOpenUpload('') : undefined}
            onEditImage={currentUser.role !== 'user' ? (img) => setEditingImage(img) : undefined}
            userRole={currentUser.role}
            currentUserEmail={currentUser.email}
          />

          {/* IMAGE UPLOAD MODAL */}
          {currentUser.role !== 'user' && (
            <ImageUploadModal
              isOpen={isUploadOpen}
              onClose={() => setIsUploadOpen(false)}
              vehicles={activeVehicles}
              albums={activeAlbums}
              images={images}
              initialVehicleId={uploadInitialVehicleId}
              initialAlbumId={uploadInitialAlbumId}
              initialCatalogType={uploadInitialCatalogType as any}
              uploadContext={uploadContext}
              onSuccess={async (result) => {
                await loadData();
                if (result) {
                  setLastUploadResult({
                    ...result,
                    uploadedAt: Date.now()
                  });
                }
              }}
              onViewUploaded={handleViewUploaded}
            />
          )}

          {/* IMAGE EDIT MODAL */}
          {currentUser.role !== 'user' && (
            <ImageEditModal
              isOpen={!!editingImage}
              onClose={() => setEditingImage(null)}
              photo={editingImage}
              vehicles={vehicles}
              albums={albums}
              onSuccess={async (updatedPhoto) => {
                // 1. Diagnose position updates to prepare localized informative messages
                const oldPhoto = images.find(img => img.id === updatedPhoto.id);
                let toastMsg = 'Cập nhật thông tin hình ảnh thành công!';

                if (oldPhoto) {
                  const hasVehicleChanged = oldPhoto.vehicleId !== updatedPhoto.vehicleId;
                  const hasCatalogChanged = oldPhoto.catalogType !== updatedPhoto.catalogType;
                  const hasAlbumChanged = JSON.stringify(oldPhoto.albumIds) !== JSON.stringify(updatedPhoto.albumIds);

                  if (hasVehicleChanged || hasCatalogChanged || hasAlbumChanged) {
                    const catalogName = updatedPhoto.catalogType === 'car_images' ? 'giao diện Ảnh xe' : 'Phụ kiện';
                    const targetAlbum = albums.find(a => updatedPhoto.albumIds?.includes(a.id));
                    const albumName = targetAlbum ? targetAlbum.name : 'Album mới';
                    const targetCar = vehicles.find(v => v.id === updatedPhoto.vehicleId);
                    const carName = targetCar ? targetCar.name : 'Dòng xe mới';

                    if (hasVehicleChanged) {
                      toastMsg = `Đã chuyển ảnh sang dòng xe ${carName} / ${catalogName} / ${albumName}.` ;
                      
                      // High premium UX: auto navigate view to the newly target car detail to avoid missing photo confusion
                      if (targetCar) {
                        setSelectedCar(targetCar);
                        setCurrentView('car-detail');
                      }
                    } else {
                      toastMsg = `Đã chuyển ảnh sang ${catalogName} / ${albumName}.`;
                    }
                  }
                }

                // 2. Optimistic mutations to guarantee instantaneous rendering response
                setImages(prev => 
                  prev.map(img => img.id === updatedPhoto.id ? updatedPhoto : img)
                );

                setSelectedPhoto(prev => {
                  if (prev && prev.id === updatedPhoto.id) {
                    return updatedPhoto;
                  }
                  return prev;
                });

                setViewerPhotosList(prevList => {
                  if (!prevList || prevList.length === 0) return [];
                  return prevList.map(item => item.id === updatedPhoto.id ? updatedPhoto : item);
                });

                setLastUpdatedPhoto(updatedPhoto);
                triggerGlobalToast(toastMsg, 'success');

                // 3. Load latest state from Firestore in background
                await loadData();
              }}
            />
          )}

          {/* FULL-SCREEN IMMERSIVE LIGHTBOX */}
          {selectedPhoto && (
            <ImageViewer
              photo={selectedPhoto}
              photosList={viewerPhotosList}
              albums={albums}
              relatedCarName={vehicles.find(v => v.id === selectedPhoto.vehicleId)?.name || activeSelectedCar?.name || 'Toyota'}
              relatedAlbumName={viewerAlbumName}
              onClose={() => setSelectedPhoto(null)}
              onNext={handleNextPhoto}
              onPrev={handlePrevPhoto}
              onEditImage={currentUser.role !== 'user' ? (img) => setEditingImage(img) : undefined}
              onNavigateToCar={handleNavigateFromPhoto}
              companyCode={currentCompany?.code}
            />
          )}

          {/* FLOATING ACTION BAR FOR MULTI-SELECT SHARING (YÊU CẦU 1, 15) */}
          <AnimatePresence>
            {isMultiSelectMode && !showShareConfigModal && !showShareSuccessModal && (
              <motion.div
                initial={{ y: 100, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: 100, opacity: 0 }}
                className="fixed bottom-0 left-0 right-0 md:bottom-6 md:inset-x-4 md:max-w-xl md:mx-auto z-[100]"
                id="floating-share-bar"
              >
                <div className="bg-neutral-900 border-t md:border border-neutral-800 text-white md:rounded-3xl p-4 md:p-5 shadow-2xl backdrop-blur-md flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div className="flex items-center gap-2.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#EB0A1E] animate-pulse shrink-0" />
                    <span className="text-sm font-black uppercase text-white tracking-wide">
                      Đã chọn {selectedPhotos.length}/{MAX_DIRECT_SHARE_IMAGES} ảnh
                    </span>
                  </div>
                  
                  <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
                    <button
                      type="button"
                      id="btn-deselect-all"
                      onClick={clearPhotoSelection}
                      className="px-3 py-2 text-xs font-bold text-neutral-400 hover:text-white transition-colors cursor-pointer"
                    >
                      Bỏ chọn tất cả
                    </button>
                    <button
                      type="button"
                      id="btn-cancel-select"
                      onClick={() => {
                        setIsMultiSelectMode(false);
                        setSelectedPhotos([]);
                      }}
                      className="px-3 py-2 text-xs font-bold text-neutral-400 hover:text-white transition-colors cursor-pointer"
                    >
                      Hủy
                    </button>
                    <button
                      type="button"
                      id="btn-continue-share"
                      disabled={selectedPhotos.length === 0}
                      onClick={() => {
                        setShowShareMethodModal(true);
                      }}
                      className="px-5 py-2.5 bg-[#EB0A1E] hover:bg-red-650 disabled:bg-neutral-800 text-white disabled:text-neutral-500 text-xs font-black uppercase tracking-wider rounded-xl transition-all shadow-lg cursor-pointer disabled:cursor-not-allowed active:scale-95 duration-100 font-sans"
                    >
                      Tiếp tục
                    </button>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* PRE-SHARE CONFIGURATION DIALOG */}
          <AnimatePresence>
            {showShareConfigModal && (
              <div className="fixed inset-0 z-[150] overflow-y-auto bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
                <motion.div
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  className="bg-neutral-900 border border-neutral-800 text-white rounded-3xl max-w-lg w-full overflow-hidden shadow-2xl relative"
                >
                  <div className="h-1.5 w-full bg-[#EB0A1E]" />
                  <div className="p-6 md:p-8 space-y-5">
                    <div className="space-y-1.5">
                      <h3 className="text-sm font-mono uppercase tracking-wider text-[#EB0A1E] font-bold">CẤU HÌNH THÔNG TIN LIÊN HỆ</h3>
                      <h4 className="text-lg font-black text-white">Đính kèm thông tin tư vấn bán hàng</h4>
                      <p className="text-xs text-neutral-400">
                        Thông tin này sẽ được hiển thị nổi bật trên góc trang chia sẻ và thay thế Hotline liên hệ mặc định, giúp khách hàng liên lạc thẳng đến bạn.
                      </p>
                    </div>

                    <div className="space-y-4">
                      {/* Title */}
                      <div className="space-y-1.5">
                        <label className="text-[10px] font-mono tracking-widest text-neutral-400 uppercase font-bold block">Tiêu đề bộ ảnh chia sẻ *</label>
                        <input
                          type="text"
                          required
                          value={shareConfigTitle}
                          onChange={(e) => setShareConfigTitle(e.target.value)}
                          placeholder="Ví dụ: Kho ảnh Hilux kèm nắp thùng thực tế"
                          className="w-full bg-neutral-950 border border-neutral-800 focus:border-[#EB0A1E] focus:ring-1 focus:ring-[#EB0A1E] rounded-xl px-3.5 py-3 text-xs text-white focus:outline-none transition-all"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {/* Consultant Name */}
                        <div className="space-y-1.5">
                          <label className="text-[10px] font-mono tracking-widest text-neutral-400 uppercase font-bold block">Tên người tư vấn *</label>
                          <input
                            type="text"
                            required
                            value={shareConfigName}
                            onChange={(e) => setShareConfigName(e.target.value)}
                            placeholder="Tên của bạn"
                            className="w-full bg-neutral-950 border border-neutral-800 focus:border-[#EB0A1E] focus:ring-1 focus:ring-[#EB0A1E] rounded-xl px-3.5 py-3 text-xs text-white focus:outline-none transition-all"
                          />
                        </div>

                        {/* Consultant Phone */}
                        <div className="space-y-1.5">
                          <label className="text-[10px] font-mono tracking-widest text-neutral-400 uppercase font-bold block">SĐT liên hệ/Zalo *</label>
                          <input
                            type="text"
                            required
                            value={shareConfigPhone}
                            onChange={(e) => setShareConfigPhone(e.target.value)}
                            placeholder="SĐT di động"
                            className="w-full bg-neutral-950 border border-neutral-800 focus:border-[#EB0A1E] focus:ring-1 focus:ring-[#EB0A1E] rounded-xl px-3.5 py-3 text-xs text-white focus:outline-none transition-all font-mono"
                          />
                        </div>
                      </div>

                      {/* Company Info Notice (Yêu cầu 9) */}
                      <div className="bg-[#EB0A1E]/10 border border-[#EB0A1E]/20 p-3.5 rounded-xl text-left text-xs space-y-1">
                        <p className="font-semibold text-neutral-200">
                          Đơn vị hiển thị trên link: <span className="text-[#EB0A1E] font-bold">{currentCompany.name}</span>
                        </p>
                        <p className="text-[10px] text-neutral-400 font-sans">
                          Logo, địa chỉ, hotline và Zalo liên hệ trên trang chia sẻ sẽ tự động áp dụng theo đơn vị công tác của tài khoản {currentUser?.email} (không thể thay đổi).
                        </p>
                      </div>

                      {/* Image count summary */}
                      <div className="bg-neutral-950/60 border border-neutral-850 p-4 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                        <span className="text-neutral-400 font-medium font-sans">Danh sách chia sẻ:</span>
                        <div className="text-left sm:text-right font-sans">
                          {isAlbumShareMode && albumShareContext ? (
                            <>
                              <p className="font-bold text-neutral-200">
                                Link chia sẻ album gồm <span className="text-[#EB0A1E] font-black">{albumShareContext.images.length}</span>/{MAX_ALBUM_SHARE_IMAGES} ảnh.
                              </p>
                              {albumShareContext.originalTotalCount > MAX_ALBUM_SHARE_IMAGES && (
                                <p className="text-[10px] text-amber-500 font-bold uppercase tracking-wider mt-0.5">
                                  Album gốc có {albumShareContext.originalTotalCount} ảnh. Hệ thống đã chọn 40 ảnh đầu tiên để đảm bảo link tải nhanh cho khách hàng.
                                </p>
                              )}
                            </>
                          ) : (
                            <>
                              <p className="font-bold text-neutral-200">
                                Link chia sẻ hiện gồm <span className="text-[#EB0A1E] font-black">{selectedPhotos.length}</span>/{MAX_MANUAL_SHARE_IMAGES} ảnh đã chọn.
                              </p>
                              {selectedPhotos.length === MAX_MANUAL_SHARE_IMAGES && (
                                <p className="text-[10px] text-[#EB0A1E] font-black uppercase tracking-wider mt-0.5 animate-pulse">
                                  Đã đạt giới hạn {MAX_MANUAL_SHARE_IMAGES} ảnh cho một link chia sẻ.
                                </p>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex gap-2.5 pt-4 border-t border-neutral-800 justify-end text-xs font-sans">
                      <button
                        type="button"
                        onClick={() => {
                          setShowShareConfigModal(false);
                          setIsAlbumShareMode(false);
                          setAlbumShareContext(null);
                        }}
                        className="py-3 px-4 bg-neutral-950 hover:bg-neutral-850 text-neutral-400 hover:text-white rounded-xl font-bold transition-all cursor-pointer"
                      >
                        Hủy bỏ
                      </button>
                      <button
                        type="button"
                        onClick={handleConfirmCreateShareLink}
                        disabled={sharingInProgress}
                        className="py-3 px-5 bg-[#EB0A1E] hover:bg-red-650 disabled:bg-neutral-800 text-white disabled:text-neutral-550 rounded-xl font-black uppercase tracking-wider flex items-center gap-1.5 transition-all shadow-md cursor-pointer"
                      >
                        {sharingInProgress ? (
                          <>
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Đang tạo link...
                          </>
                        ) : (
                          <>
                            <Check className="w-4 h-4 stroke-[2.5]" /> Xác nhận tạo link
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>

          {/* STREAMLINED SHARING METHOD SELECTOR & PROGRESS MODAL */}
          <AnimatePresence>
            {showShareMethodModal && (
              <div className="fixed inset-0 z-[165] overflow-y-auto bg-black/85 backdrop-blur-md flex items-center justify-center p-4" id="share-method-modal-outer">
                <motion.div
                  initial={{ opacity: 0, scale: 0.95, y: 20 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: 20 }}
                  className="bg-[#121212] border border-neutral-800 text-white rounded-3xl max-w-lg w-full overflow-hidden shadow-2xl relative"
                  id="share-method-modal"
                >
                  {/* Banner Line Accent */}
                  <div className="h-1.5 w-full bg-[#EB0A1E]" />
                  
                  {/* Close Button */}
                  <button
                    type="button"
                    onClick={() => {
                      setShowShareMethodModal(false);
                      setDirectShareError(false);
                      clearPreparationState();
                      if (isAlbumShareMode) {
                        setIsAlbumShareMode(false);
                        setAlbumShareContext(null);
                      }
                    }}
                    disabled={isPreparing}
                    className="absolute top-4 right-4 text-neutral-400 hover:text-white p-1.5 bg-neutral-900/40 hover:bg-neutral-850 rounded-full transition-colors cursor-pointer disabled:opacity-30 animate-none"
                    id="btn-close-method-modal"
                  >
                    <X className="w-5 h-5" />
                  </button>

                  <div className="p-6 md:p-8 space-y-6">
                    {/* STATE 2: ACTIVE PREPARATION PROGRESS */}
                    {isPreparing ? (
                      <div className="space-y-6 text-center py-4" id="progress-state-container">
                        <div className="relative w-20 h-20 mx-auto">
                          <div className="absolute inset-0 rounded-full border-4 border-neutral-800" />
                          <div className="absolute inset-0 rounded-full border-4 border-t-[#EB0A1E] animate-spin" />
                          <div className="absolute inset-0 flex items-center justify-center text-neutral-300">
                            <Share2 className="w-6 h-6 text-[#EB0A1E]" />
                          </div>
                        </div>

                        <div className="space-y-2">
                          <h3 className="text-lg font-black text-white uppercase tracking-tight">
                            Đang xử lý hình ảnh
                          </h3>
                          <div className="flex justify-between items-center bg-neutral-900 px-4 py-2.5 rounded-xl border border-neutral-850 text-xs font-bold text-neutral-300">
                            <span>Đang chuẩn bị ảnh {preparationStep}/{(isAlbumShareMode && albumShareContext) ? albumShareContext.images.length : selectedPhotos.length}...</span>
                            <span className="text-[#EB0A1E]">{progressPercent}%</span>
                          </div>
                        </div>

                        {/* Progress bar */}
                        <div className="w-full bg-neutral-850 h-2 rounded-full overflow-hidden">
                          <motion.div
                            className="bg-[#EB0A1E] h-full"
                            style={{ width: `${progressPercent}%` }}
                            transition={{ duration: 0.1 }}
                          />
                        </div>

                        <p className="text-[11px] text-neutral-500 font-medium leading-relaxed">
                          Vui lòng giữ kết nối ổn định. Hệ thống đang tối ưu hóa kích thước và tiêu chuẩn hóa tên tệp.
                        </p>
                      </div>
                    ) : isMultiTurnActive && multiTurnImages.length > 0 ? (
                      /* STATE M: MULTI-TURN SHARING CONTROL (YÊU CẦU 7 & 8) */
                      <div className="space-y-6 text-center" id="multi-turn-sharing-container">
                        <div className="w-16 h-16 bg-[#EB0A1E]/10 border border-[#EB0A1E]/20 rounded-full flex items-center justify-center mx-auto text-[#EB0A1E]">
                          <Share2 className="w-8 h-8" />
                        </div>
                        
                        {(() => {
                          const totalBatches = Math.ceil(multiTurnImages.length / MAX_DIRECT_SHARE_IMAGES);
                          const remainingCount = multiTurnImages.length - (multiTurnCurrentIndex * MAX_DIRECT_SHARE_IMAGES);
                          const currentBatchSize = Math.min(MAX_DIRECT_SHARE_IMAGES, remainingCount);
                          
                          if (multiTurnCurrentIndex >= totalBatches) {
                            return (
                              <div className="space-y-5">
                                <div className="space-y-2">
                                  <h3 className="text-lg font-black text-white uppercase tracking-tight text-emerald-400">Gửi ảnh hoàn tất</h3>
                                  <p className="text-xs text-neutral-400 leading-relaxed">
                                    Tất cả <span className="font-extrabold text-white">{multiTurnImages.length}</span> ảnh đã được xử lý và gửi thành công qua các lượt!
                                  </p>
                                </div>
                                
                                <div className="pt-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setShowShareMethodModal(false);
                                      setMultiTurnImages([]);
                                      setMultiTurnCurrentIndex(0);
                                      setIsMultiTurnActive(false);
                                    }}
                                    className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs sm:text-sm font-black uppercase tracking-wider text-center cursor-pointer transition-all"
                                    id="btn-multiturn-complete"
                                  >
                                    Đóng & Hoàn tất
                                  </button>
                                </div>
                              </div>
                            );
                          }
                          
                          return (
                            <div className="space-y-5">
                              <div className="space-y-2">
                                <h3 className="text-lg font-black text-white uppercase tracking-tight">Gửi ảnh theo từng lượt</h3>
                                {multiTurnCurrentIndex === 0 ? (
                                  <p className="text-xs text-neutral-400 leading-relaxed">
                                    Bộ ảnh có <span className="font-extrabold text-[#EB0A1E]">{multiTurnImages.length}</span> ảnh. Trình duyệt hỗ trợ gửi trực tiếp tối đa {MAX_DIRECT_SHARE_IMAGES} ảnh mỗi lần. Để đảm bảo tương thích, ảnh sẽ được chia làm <span className="font-extrabold text-white">{totalBatches} lượt gửi</span>.
                                  </p>
                                ) : (
                                  <p className="text-xs text-neutral-400 leading-relaxed">
                                    Đã xử lý lượt <span className="font-extrabold text-emerald-400">{multiTurnCurrentIndex}/{totalBatches}</span>. Tiếp tục gửi <span className="font-extrabold text-[#EB0A1E]">{remainingCount}</span> ảnh còn lại?
                                  </p>
                                )}
                              </div>
                              
                              {/* Batch Progress Bar Grid */}
                              <div className="grid grid-cols-2 gap-2 bg-neutral-900 border border-neutral-850 p-3 rounded-2xl text-left">
                                {Array.from({ length: totalBatches }).map((_, index) => {
                                  let statusColor = "bg-neutral-950 text-neutral-500 border border-neutral-850 opacity-50";
                                  let statusLabel = "Chưa gửi";
                                  
                                  if (index < multiTurnCurrentIndex) {
                                    statusColor = "bg-emerald-950/20 border border-emerald-950 text-emerald-400 font-bold opacity-100";
                                    statusLabel = "Đã gửi";
                                  } else if (index === multiTurnCurrentIndex) {
                                    statusColor = "bg-[#EB0A1E]/10 border border-[#EB0A1E]/30 text-[#EB0A1E] font-black opacity-100";
                                    statusLabel = "Đang gửi";
                                  }
                                  
                                  const startIdx = index * MAX_DIRECT_SHARE_IMAGES;
                                  const endIdx = Math.min(startIdx + MAX_DIRECT_SHARE_IMAGES, multiTurnImages.length);
                                  
                                  return (
                                    <div key={index} className={`p-2 rounded-xl text-[11px] font-mono space-y-1 block transition-all ${statusColor}`}>
                                      <div className="font-bold uppercase tracking-wider text-neutral-300">Lượt {index + 1}</div>
                                      <div className="text-xs">Ảnh {startIdx + 1} đến {endIdx}</div>
                                      <div className="text-[10px] uppercase tracking-wide opacity-80 font-bold">{statusLabel}</div>
                                    </div>
                                  );
                                })}
                              </div>
                              
                              <div className="space-y-3 pt-2">
                                <button
                                  type="button"
                                  onClick={handleShareCurrentMultiTurnBatch}
                                  className="w-full py-3 px-4 bg-[#EB0A1E] hover:bg-neutral-850 text-white rounded-xl text-xs md:text-sm font-black uppercase tracking-wider text-center cursor-pointer transition-all flex items-center justify-center gap-2 shadow-md hover:scale-[1.02] active:scale-95 duration-150"
                                  id="btn-multiturn-send-next"
                                >
                                  {multiTurnCurrentIndex === 0 ? (
                                    <>Chuẩn bị & Gửi Lượt 1 ({currentBatchSize} ảnh)</>
                                  ) : (
                                    <>Gửi lượt tiếp theo ({currentBatchSize} ảnh)</>
                                  )}
                                </button>
                                
                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowShareMethodModal(false);
                                    if (isAlbumShareMode && albumShareContext) {
                                      setShowShareConfigModal(true);
                                    } else {
                                      initiateShareConfig(false);
                                    }
                                  }}
                                  className="w-full py-3 px-4 bg-neutral-900 border border-neutral-800 text-white hover:text-white rounded-xl text-xs font-bold text-center cursor-pointer hover:border-[#EB0A1E]/30 transition-all"
                                  id="btn-multiturn-link"
                                >
                                  Gửi toàn bộ ảnh bằng Link (Khuyên dùng)
                                </button>
                                
                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowShareMethodModal(false);
                                    setMultiTurnImages([]);
                                    setMultiTurnCurrentIndex(0);
                                    setIsMultiTurnActive(false);
                                  }}
                                  className="w-full py-2 px-4 text-neutral-500 hover:text-neutral-300 text-xs font-bold text-center cursor-pointer transition-all"
                                  id="btn-multiturn-cancel"
                                >
                                  Kết thúc / Hủy bỏ
                                </button>
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    ) : (isAlbumShareMode && albumShareContext && albumShareContext.images.length > MAX_DIRECT_SHARE_IMAGES) && !showShareConfigModal ? (
                      /* STATE C1: Album size overflow limit warning (if > 10 images, direct sharing is disabled) */
                      <div className="space-y-5 text-center" id="album-limit-warning-container">
                        <div className="w-16 h-16 bg-neutral-900 border border-neutral-800 rounded-2xl flex items-center justify-center mx-auto text-[#EB0A1E]">
                          <AlertCircle className="w-8 h-8" />
                        </div>
                        <div className="space-y-2">
                          <h3 className="text-lg font-black text-white uppercase tracking-tight">Gửi ảnh trực tiếp bị giới hạn</h3>
                          <p className="text-xs text-neutral-400 leading-relaxed text-center">
                            Album có <span className="font-extrabold text-[#EB0A1E]">{albumShareContext.images.length}</span> ảnh. Trình duyệt hỗ trợ gửi trực tiếp tối đa {MAX_DIRECT_SHARE_IMAGES} ảnh mỗi lần.
                          </p>
                          <p className="text-xs text-neutral-400 leading-relaxed">
                            Vui lòng gửi toàn bộ bằng link để khách hàng nhận trọn vẹn album hoặc chọn tối đa {MAX_DIRECT_SHARE_IMAGES} ảnh.
                          </p>
                        </div>

                        <div className="space-y-3 pt-2">
                          {/* Option: Link Sharing (Nút chính - khuyên dùng) */}
                          <button
                            type="button"
                            onClick={() => {
                              setShowShareMethodModal(false);
                              setShowShareConfigModal(true);
                            }}
                            className="w-full text-left p-4 bg-[#EB0A1E] hover:bg-neutral-900 border border-[#EB0A1E]/30 rounded-2xl flex items-center justify-between gap-4 transition-all cursor-pointer text-left"
                            id="btn-limit-link-share"
                          >
                            <div className="space-y-1">
                              <span className="text-sm font-black text-white">Gửi toàn bộ bằng Link (Hỗ trợ tốt nhất)</span>
                              <p className="text-xs text-white/80 leading-relaxed">
                                Đóng gói toàn bộ {albumShareContext.images.length} ảnh thành một liên kết xem chuyên nghiệp, chuẩn nét với đầy đủ thông tin của bạn.
                              </p>
                            </div>
                            <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center text-white shrink-0">
                              <ExternalLink className="w-5 h-5" />
                            </div>
                          </button>

                          {/* Option: Select max 10 photos */}
                          <button
                            type="button"
                            onClick={() => {
                              if (albumShareContext) {
                                const selected = albumShareContext.images.slice(0, MAX_DIRECT_SHARE_IMAGES);
                                setSelectedPhotos(selected);
                                setIsAlbumShareMode(false);
                                setAlbumShareContext(null);
                                triggerGlobalToast(`Đã chọn tối đa ${MAX_DIRECT_SHARE_IMAGES} ảnh để gửi trực tiếp.`, "success");
                                setTimeout(() => {
                                  handleDirectShareAction();
                                }, 100);
                              }
                            }}
                            className="w-full text-left p-4 bg-neutral-900 hover:bg-neutral-850 border border-neutral-800 hover:border-neutral-700 rounded-2xl flex items-center justify-between gap-4 transition-all cursor-pointer text-left group"
                            id="btn-limit-select-max-20"
                          >
                            <div className="space-y-1">
                              <span className="text-sm font-black text-[#EB0A1E]">Chọn tối đa {MAX_DIRECT_SHARE_IMAGES} ảnh</span>
                              <p className="text-xs text-neutral-400 leading-relaxed">
                                Chỉ chọn {MAX_DIRECT_SHARE_IMAGES} ảnh đầu tiên của bộ ảnh để gửi trực tiếp qua Zalo/Messenger/Bộ nhớ.
                              </p>
                            </div>
                            <div className="w-10 h-10 rounded-xl bg-neutral-850 border border-neutral-800 flex items-center justify-center text-neutral-300 shrink-0 group-hover:bg-[#EB0A1E]/10 transition-all">
                              <Layers className="w-5 h-5 text-neutral-400" />
                            </div>
                          </button>

                          {/* Option: Multi-turn / Multi-batch Sharing */}
                          <button
                            type="button"
                            onClick={() => {
                              if (albumShareContext) {
                                startMultiTurnSharing(albumShareContext.images);
                              }
                            }}
                            className="w-full text-left p-4 bg-neutral-900 hover:bg-neutral-850 border border-neutral-800 hover:border-[#EB0A1E]/20 rounded-2xl flex items-center justify-between gap-4 transition-all cursor-pointer text-left"
                            id="btn-limit-multiturn-share"
                          >
                            <div className="space-y-1">
                              <span className="text-sm font-black text-white">Chia thành nhiều lượt gửi</span>
                              <p className="text-xs text-neutral-400 leading-relaxed">
                                Tự động chia bộ ảnh thành các nhóm tối đa {MAX_DIRECT_SHARE_IMAGES} ảnh để gửi trực tiếp lần lượt cực kỳ ổn định.
                              </p>
                            </div>
                            <div className="w-10 h-10 rounded-xl bg-neutral-850 border border-neutral-800 flex items-center justify-center text-neutral-300 shrink-0">
                              <Share2 className="w-5 h-5 text-neutral-400" />
                            </div>
                          </button>

                          {/* Option: Download */}
                          <button
                            type="button"
                            onClick={handleDownloadAction}
                            className="w-full text-left p-4 bg-neutral-900 hover:bg-neutral-850 border border-neutral-800 hover:border-neutral-700 rounded-2xl flex items-center justify-between gap-4 transition-all cursor-pointer text-left"
                            id="btn-limit-download"
                          >
                            <div className="space-y-1">
                              <span className="text-sm font-black text-white">Lưu album về máy</span>
                              <p className="text-xs text-neutral-400 leading-relaxed">
                                Tải zip hoặc tải tuần tự toàn bộ {albumShareContext.images.length} ảnh đã đổi tên chuẩn về album ảnh thiết bị của bạn.
                              </p>
                            </div>
                            <div className="w-10 h-10 rounded-xl bg-neutral-850 border border-neutral-800 flex items-center justify-center text-neutral-200 shrink-0">
                              <svg className="w-5 h-5 text-neutral-400" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3" />
                              </svg>
                            </div>
                          </button>
                        </div>
                      </div>
                    ) : isTooLarge ? (
                      /* STATE C2: OVERSIZED IMAGES FOR DIRECT SHARE (>50MB) */
                      <div className="space-y-5 text-center" id="oversized-warning-container">
                        <div className="w-16 h-16 bg-red-950/20 border border-red-900/40 text-red-500 rounded-2xl flex items-center justify-center mx-auto">
                          <AlertCircle className="w-8 h-8" />
                        </div>
                        <div className="space-y-2">
                          <h3 className="text-lg font-black text-white uppercase tracking-tight">Kích thước ảnh quá lớn</h3>
                          <p className="text-xs text-neutral-400 leading-relaxed">
                            Bộ ảnh quá lớn để gửi trực tiếp. Vui lòng giảm số ảnh hoặc gửi bằng link.
                          </p>
                          <p className="text-xs text-neutral-500 font-mono mt-1">
                            Tổng dung lượng: {totalSizeMB.toFixed(1)} MB (Giới hạn tối đa 50MB)
                          </p>
                        </div>

                        <div className="flex flex-col sm:flex-row gap-3 pt-3">
                          <button
                            type="button"
                            onClick={() => {
                              setShowShareMethodModal(false);
                            }}
                            className="flex-1 py-3 px-4 bg-neutral-900 border border-neutral-800 hover:bg-neutral-850 text-neutral-300 rounded-xl text-xs font-bold transition-all cursor-pointer text-center"
                            id="btn-oversized-back"
                          >
                            Quay lại chọn ảnh
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setShowShareMethodModal(false);
                              if (isAlbumShareMode && albumShareContext) {
                                setShowShareConfigModal(true);
                              } else {
                                initiateShareConfig(false);
                              }
                            }}
                            className="flex-1 py-3 px-4 bg-[#EB0A1E] hover:bg-red-650 text-white rounded-xl text-xs font-black uppercase tracking-wider text-center cursor-pointer transition-all active:scale-95 shadow-md flex items-center justify-center gap-1.5"
                            id="btn-oversized-link"
                          >
                            Gửi bằng Link (Phù hợp nhất)
                          </button>
                        </div>
                      </div>
                    ) : (preparationResult && failedImages.length > 0) ? (
                      /* STATE C3: IMAGE PREPARATION FAILURE (YÊU CẦU 8) */
                      <div className="space-y-5 text-center" id="preparation-failure-container">
                        <div className="w-16 h-16 bg-amber-950/20 border border-amber-900/40 text-amber-500 rounded-2xl flex items-center justify-center mx-auto">
                          <AlertCircle className="w-8 h-8" />
                        </div>
                        <div className="space-y-2">
                          <h3 className="text-md md:text-lg font-black text-white uppercase tracking-tight">Xử lý hình ảnh bị gián đoạn</h3>
                          <p className="text-xs text-neutral-400 leading-relaxed">
                            Đã chuẩn bị thành công <span className="font-extrabold text-emerald-400">{preparedFiles.length}</span> ảnh. Có <span className="font-extrabold text-amber-500">{failedImages.length}</span> ảnh gặp sự cố kết nối.
                          </p>
                        </div>

                        <div className="space-y-3 pt-2">
                          {/* Continue with successful ones */}
                          {preparedFiles.length > 0 && (
                            <button
                              type="button"
                              onClick={async () => {
                                const targetPhotos = (isAlbumShareMode && albumShareContext) ? albumShareContext.images : selectedPhotos;
                                await triggerNavigatorShare(preparedFiles, targetPhotos);
                              }}
                              className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black uppercase tracking-wider text-center cursor-pointer transition-all shadow-md"
                              id="btn-failure-send-ready"
                            >
                              Gửi các ảnh đã sẵn sàng ({preparedFiles.length} ảnh)
                            </button>
                          )}

                          {/* Retry failed ones */}
                          <button
                            type="button"
                            onClick={handleRetryFailed}
                            className="w-full py-3 px-4 bg-neutral-900 border border-neutral-800 hover:border-neutral-750 text-neutral-300 hover:text-white rounded-xl text-xs font-black uppercase tracking-wider text-center cursor-pointer transition-all"
                            id="btn-failure-retry"
                          >
                            🔄 Thử lại ảnh lỗi
                          </button>

                          {/* Alternative: Link share */}
                          <button
                            type="button"
                            onClick={() => {
                              setShowShareMethodModal(false);
                              if (isAlbumShareMode && albumShareContext) {
                                setShowShareConfigModal(true);
                              } else {
                                initiateShareConfig(false);
                              }
                            }}
                            className="w-full py-3 px-4 bg-neutral-950 border border-neutral-850 hover:bg-neutral-900 text-neutral-400 rounded-xl text-xs font-bold text-center cursor-pointer transition-all"
                            id="btn-failure-link"
                          >
                            Chuyển sang "Gửi bằng Link"
                          </button>
                        </div>
                      </div>
                    ) : directShareError ? (
                      /* STATE C4: UNSUPPORTED DEVICE / COMPATIBILITY ERRORS (YÊU CẦU 6) */
                      <div className="space-y-5 text-center" id="compatibility-error-container">
                        <div className="w-16 h-16 bg-neutral-900 border border-neutral-800 text-[#EB0A1E] rounded-2xl flex items-center justify-center mx-auto">
                          <AlertCircle className="w-8 h-8" />
                        </div>
                        <div className="space-y-2">
                          <h3 className="text-md md:text-lg font-black text-white uppercase tracking-tight">Hỗ trợ gửi trực tiếp bị giới hạn</h3>
                          <p className="text-xs text-neutral-400 leading-relaxed">
                            Thiết bị hoặc trình duyệt hiện tại không hỗ trợ gửi trực tiếp nhiều hình ảnh qua Web Share API.
                          </p>
                          {/Zalo/i.test(navigator.userAgent) && (
                            <p className="text-xs text-amber-500 font-bold bg-amber-500/5 p-2 px-3 rounded-lg border border-amber-500/10 inline-block leading-normal">
                              ⚠️ Bạn đang dùng Trình duyệt Zalo. Hãy chuyển sang trình duyệt Chrome để gửi ảnh trực tiếp tốt nhất.
                            </p>
                          )}
                        </div>

                        <div className="space-y-3 pt-2">
                          <button
                            type="button"
                            onClick={async () => {
                              setShowShareMethodModal(false);
                              if (isAlbumShareMode && albumShareContext) {
                                setShowShareConfigModal(true);
                              } else {
                                initiateShareConfig(false);
                              }
                            }}
                            className="w-full py-3.5 px-4 bg-[#EB0A1E] hover:bg-red-650 text-white rounded-xl text-xs md:text-sm font-black uppercase tracking-wider text-center cursor-pointer transition-all active:scale-95 shadow-md flex items-center justify-center gap-1.5"
                            id="btn-unsupported-link"
                          >
                            <ExternalLink className="w-4 h-4" /> Gửi bằng Link (Khuyên dùng)
                          </button>

                          <button
                            type="button"
                            onClick={handleDownloadAction}
                            className="w-full py-3 px-4 bg-neutral-900 hover:bg-neutral-850 border border-neutral-800 text-neutral-300 rounded-xl text-xs font-bold text-center cursor-pointer transition-all"
                            id="btn-unsupported-download"
                          >
                            Tải ảnh về máy của bạn
                          </button>
                        </div>
                      </div>
                    ) : (
                      /* STATE A: METHOD CHOOSE FORM */
                      <div className="space-y-5 text-left" id="method-selection-container">
                        <div className="space-y-1 text-center">
                          <span className="text-[10px] font-mono uppercase tracking-widest text-[#EB0A1E] font-extrabold px-2.5 py-1 bg-[#EB0A1E]/10 rounded-full inline-block">
                            Toyota Gallery
                          </span>
                          <h3 className="text-lg font-black text-white uppercase tracking-tight">Gửi ảnh đến khách hàng</h3>
                          <p className="text-xs text-neutral-400">
                            Chọn cách thức phù hợp nhất để gửi bộ ảnh chuyên nghiệp đến đối tác của bạn.
                          </p>
                        </div>

                        <div className="space-y-3 pt-2">
                          {/* Option 1: Direct Share */}
                          {deviceCanShareFiles === false ? (
                            <div className="w-full p-4 bg-neutral-950/40 border border-neutral-850/60 rounded-2xl flex items-start gap-3.5" id="direct-option-disabled">
                              <div className="w-10 h-10 rounded-xl bg-neutral-900 flex items-center justify-center text-neutral-500 shrink-0">
                                <AlertCircle className="w-5 h-5" />
                              </div>
                              <div className="space-y-1 flex-1">
                                <span className="text-sm font-bold text-neutral-600">1. Gửi ảnh trực tiếp</span>
                                <p className="text-xs text-neutral-550 leading-relaxed font-sans">
                                  Không khả dụng trên trình duyệt hiện tại. Hãy chọn gửi bằng link để chia sẻ mượt mà.
                                </p>
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={handleDirectShareAction}
                              className="w-full text-left p-4 bg-[#1a1a1a] hover:bg-neutral-850 border border-neutral-800 hover:border-neutral-700 rounded-2xl flex items-center justify-between gap-4 transition-all cursor-pointer text-left group"
                              id="btn-option-direct"
                            >
                              <div className="space-y-1">
                                <div className="flex items-center gap-2">
                                  <span className="text-sm font-black text-white group-hover:text-[#EB0A1E] transition-colors">1. Gửi ảnh trực tiếp</span>
                                  <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#EB0A1E] bg-[#EB0A1E]/10 p-1 px-1.5 rounded-md leading-none">
                                    Tối đa {MAX_DIRECT_SHARE_IMAGES} ảnh
                                  </span>
                                </div>
                                <p className="text-xs text-neutral-400 leading-relaxed font-sans font-medium">
                                  Khách nhận từng ảnh qua Zalo, Messenger hoặc ứng dụng khác. Tối đa {MAX_DIRECT_SHARE_IMAGES} ảnh.
                                </p>
                              </div>
                              <div className="w-10 h-10 rounded-xl bg-neutral-800 border border-neutral-700 flex items-center justify-center text-neutral-300 shrink-0 group-hover:bg-[#EB0A1E]/15 group-hover:text-[#EB0A1E] group-hover:border-[#EB0A1E]/30 transition-all">
                                <Share2 className="w-5 h-5" />
                              </div>
                            </button>
                          )}

                          {/* Option 2: Link Share */}
                          <button
                            type="button"
                            onClick={() => {
                              setShowShareMethodModal(false);
                              if (isAlbumShareMode && albumShareContext) {
                                setShowShareConfigModal(true);
                              } else {
                                initiateShareConfig(false);
                              }
                            }}
                            className="w-full text-left p-4 bg-[#1a1a1a] hover:bg-neutral-850 border border-neutral-800 hover:border-neutral-700 rounded-2xl flex items-center justify-between gap-4 transition-all cursor-pointer text-left group"
                            id="btn-option-link"
                          >
                            <div className="space-y-1">
                              <span className="text-sm font-black text-white group-hover:text-[#EB0A1E] transition-colors">2. Tạo link xem ảnh chuyên nghiệp</span>
                              <p className="text-xs text-neutral-400 leading-relaxed font-sans">
                                Đóng gói toàn bộ ảnh thành liên kết xem tiện lợi. Khách có thể xem và tải về cực kỳ mượt mà.
                              </p>
                            </div>
                            <div className="w-10 h-10 rounded-xl bg-neutral-800 border border-neutral-700 flex items-center justify-center text-neutral-300 shrink-0 group-hover:bg-[#EB0A1E]/15 group-hover:text-[#EB0A1E] group-hover:border-[#EB0A1E]/30 transition-all">
                              <ExternalLink className="w-5 h-5" />
                            </div>
                          </button>

                          {/* Option 3: Download */}
                          <button
                            type="button"
                            onClick={handleDownloadAction}
                            className="w-full text-left p-4 bg-[#1a1a1a] hover:bg-neutral-850 border border-neutral-800 hover:border-neutral-700 rounded-2xl flex items-center justify-between gap-4 transition-all cursor-pointer text-left group"
                            id="btn-option-download"
                          >
                            <div className="space-y-1">
                              <span className="text-sm font-black text-white group-hover:text-[#EB0A1E] transition-colors">3. Tải toàn bộ ảnh về máy</span>
                              <p className="text-xs text-neutral-400 leading-relaxed">
                                Tải nhanh toàn bộ ảnh gốc đã đổi tên chuẩn về bộ nhớ của điện thoại/máy tính của bạn.
                              </p>
                            </div>
                            <div className="w-10 h-10 rounded-xl bg-neutral-800 border border-neutral-700 flex items-center justify-center text-neutral-300 shrink-0 group-hover:bg-[#EB0A1E]/15 group-hover:text-[#EB0A1E] group-hover:border-[#EB0A1E]/30 transition-all">
                              <svg className="w-5 h-5 text-neutral-400" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3" />
                              </svg>
                            </div>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Modal Footer */}
                  <div className="p-4 bg-neutral-950 border-t border-neutral-850 flex items-center justify-between gap-4 text-xs font-mono text-neutral-500 uppercase font-bold">
                    <span>Toyota Hà Đông Hub</span>
                    <span>Security Verified</span>
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>

          {/* SHARING SUCCESS DIALOG / MODAL (PUBLIC INTERFACE PREVIEW) */}
          <AnimatePresence>
            {showShareSuccessModal && generatedShareUrl && (
              <div className="fixed inset-0 z-[150] overflow-y-auto bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
                <motion.div
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  className="bg-neutral-900 border border-neutral-800 text-white rounded-3xl max-w-lg w-full overflow-hidden shadow-2xl relative animate-fade-in"
                >
                  <div className="h-1.5 w-full bg-[#EB0A1E]" />

                  <div className="p-6 md:p-8 space-y-6">
                    <div className="text-center space-y-3">
                      <div className="w-14 h-14 rounded-full bg-emerald-950 border border-emerald-500/30 flex items-center justify-center mx-auto text-emerald-400">
                        <Check className="w-7 h-7 stroke-[2.5]" />
                      </div>
                      <h3 className="text-lg md:text-xl font-black text-white tracking-tight">KHO ẢNH CHIA SẺ ĐÃ SẴN SÀNG!</h3>
                      <p className="text-xs text-neutral-400 leading-normal max-w-sm mx-auto">
                        Đã đóng gói {isAlbumShareMode && albumShareContext ? albumShareContext.images.length : selectedPhotos.length} ảnh chất lượng cao thành liên kết công khai. Đối tác và khách hàng có thể mở link xem tức thời không cần đăng nhập.
                      </p>
                    </div>

                    <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-3 flex items-center justify-between gap-3 font-mono text-xs">
                      <input
                        type="text"
                        readOnly
                        value={generatedShareUrl}
                        className="bg-transparent border-none text-neutral-200 flex-1 focus:ring-0 truncate pr-2 select-all outline-none"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(generatedShareUrl);
                            triggerGlobalToast("Đã sao chép liên kết vào bộ nhớ tạm!", "success");
                          } catch (err) {
                            triggerGlobalToast("Vui lòng bôi đen link để sao chép", "error");
                          }
                        }}
                        className="p-1 px-2.5 rounded-lg bg-neutral-900 hover:bg-neutral-850 text-[#EB0A1E] border border-neutral-800 text-[10px] font-bold uppercase tracking-tight flex items-center gap-1 cursor-pointer transition-all active:scale-95"
                      >
                        <Copy className="w-3 h-3" /> Copy
                      </button>
                    </div>

                    <div className="space-y-3 pt-2">
                      <button
                        type="button"
                        onClick={() => triggerWebShareOrFallback(generatedShareUrl)}
                        className="w-full py-3.5 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs md:text-sm font-black uppercase tracking-wider text-center flex items-center justify-center gap-2 border border-blue-600 shadow-md cursor-pointer transition-all active:scale-[0.98]"
                      >
                        <Share2 className="w-4 h-4 shrink-0 text-white" /> CHIA SẺ QUA ZALO NGAY
                      </button>
                      
                      <div className="flex gap-2">
                        <a
                          href={generatedShareUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex-1 py-3 bg-neutral-950 hover:bg-neutral-900 border border-neutral-800 text-neutral-300 hover:text-white rounded-xl text-xs font-bold text-center flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-95"
                        >
                          <ExternalLink className="w-3.5 h-3.5" /> Xem thử trang
                        </a>
                        
                        <button
                          type="button"
                          onClick={() => {
                            setShowShareSuccessModal(false);
                            setIsMultiSelectMode(false);
                            setSelectedPhotos([]);
                            setIsAlbumShareMode(false);
                            setAlbumShareContext(null);
                          }}
                          className="flex-1 py-3 bg-neutral-950 hover:bg-neutral-900 border border-neutral-800 text-neutral-400 hover:text-neutral-200 rounded-xl text-xs font-bold transition-all cursor-pointer active:scale-95"
                        >
                          Hoàn tất & Đóng
                        </button>
                      </div>
                    </div>
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>
        </>
      )}

      {/* DYNAMIC TOAST NOTIFICATIONS HUB */}
      {toast && (
        <div id="dynamic-toast" className="fixed bottom-6 right-6 z-50 pointer-events-none max-w-sm w-full animate-fade-in">
          <div className={`p-4 rounded-xl shadow-2xl border flex items-center gap-3 backdrop-blur-md transition-all duration-300 ${
            toast.type === 'success' 
              ? 'bg-emerald-950/95 border-emerald-500/30 text-emerald-300' 
              : toast.type === 'error'
              ? 'bg-rose-950/95 border-rose-500/30 text-rose-300'
              : 'bg-neutral-900/95 border-neutral-800 text-white'
          }`}>
          <div className={`w-2 h-2 rounded-full shrink-0 ${toast.type === 'success' ? 'bg-emerald-400' : toast.type === 'error' ? 'bg-rose-500' : 'bg-[#EB0A1E]'}`} />
            <p className="text-xs font-bold leading-normal font-sans pr-2">{toast.message}</p>
          </div>
        </div>
      )}

      {/* APP VERSION UPDATE PROMPT CARD (YÊU CẦU 6) */}
      {swUpdateAvailable && (
        <div id="sw-update-notification" className="fixed bottom-6 left-6 z-50 max-w-sm w-full animate-fade-in">
          <div className="p-4 rounded-xl shadow-2xl border bg-neutral-900 border-[#EB0A1E]/30 text-white flex flex-col gap-3">
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-full bg-[#EB0A1E]/10 border border-[#EB0A1E]/20 flex items-center justify-center shrink-0">
                <RefreshCw className="w-4 h-4 text-[#EB0A1E]" />
              </div>
              <div className="space-y-1 text-left">
                <p className="text-xs font-black font-mono text-[#EB0A1E] uppercase tracking-wider font-bold">Phiên bản mới khả dụng</p>
                <p className="text-neutral-400 text-[11px] leading-relaxed">Đã có phiên bản mới, vui lòng tải lại trang để trải nghiệm trực tiếp các tính năng và hình ảnh vừa cập nhật.</p>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => {
                  window.location.reload();
                }}
                className="flex-1 py-1.5 bg-[#EB0A1E] hover:bg-red-600 text-white font-heavy text-[11px] uppercase tracking-wider rounded-lg transition-all cursor-pointer font-bold text-center border border-[#EB0A1E] active:scale-95"
              >
                Tải lại trang
              </button>
              <button
                onClick={() => setSwUpdateAvailable(false)}
                className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-750 text-neutral-400 hover:text-white font-bold text-[11px] rounded-lg transition-all cursor-pointer active:scale-95"
              >
                Bỏ qua
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
