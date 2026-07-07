import React, { useEffect, useState, useMemo, useRef } from 'react';
import { X, ChevronLeft, ChevronRight, Download, Link, Info, Tag, Calendar, Edit3, AlertCircle, Share2, CheckCircle2 } from 'lucide-react';
import { VehicleImage, Album } from '../types';
import { motion, AnimatePresence } from 'motion/react';
import { fetchImageAsFile } from '../utils';

interface ImageViewerProps {
  photo: VehicleImage;
  photosList?: VehicleImage[];
  onClose: () => void;
  onNext: () => void;
  onPrev: () => void;
  relatedCarName?: string;
  relatedAlbumName?: string;
  albums?: Album[];
  onEditImage?: (image: VehicleImage) => void;
  onNavigateToCar?: (vehicleId: string, albumId?: string) => void;
  companyCode?: string;
}

export default function ImageViewer({
  photo,
  photosList = [],
  onClose,
  onNext,
  onPrev,
  relatedCarName = 'Toyota',
  relatedAlbumName = 'Catalog xe Toyota Hà Đông',
  albums = [],
  onEditImage,
  onNavigateToCar,
  companyCode
}: ImageViewerProps) {
  const [copied, setCopied] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [downloadFeedback, setDownloadFeedback] = useState<string | null>(null);
  const [showInfo, setShowInfo] = useState(true);
  const [imageError, setImageError] = useState(false);
  
  // Direct download states
  const [isDownloading, setIsDownloading] = useState(false);
  const [showManualSaveInstructions, setShowManualSaveInstructions] = useState(false);
  const [currentDownloadUrl, setCurrentDownloadUrl] = useState('');
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [isTesting, setIsTesting] = useState(false);
  
  // Mobile responsive views state
  const [isMobile, setIsMobile] = useState(false);
  const [isInfoOpen, setIsInfoOpen] = useState(false);
  const [uiVisible, setUiVisible] = useState(true);
  const [imageLoading, setImageLoading] = useState(true);

  // Swipe gesture detection
  const touchStartX = useRef<number>(0);
  const touchStartY = useRef<number>(0);

  // Bottom Sheet drag to dismiss state 
  const bsTouchStartY = useRef<number | null>(null);
  const [bsTranslateY, setBsTranslateY] = useState(0);

  // Check if we are running in a Dev or Preview environment for diagnostic testing
  const isDevPreview = useMemo(() => {
    return (import.meta as any).env?.DEV || 
      window.location.hostname.includes('localhost') || 
      window.location.hostname.includes('127.5.0.1') || 
      window.location.hostname.includes('run.app');
  }, []);

  // Dynamic responsive breakpoint observer
  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Lock body scroll on active session, restore cleanly on close
  useEffect(() => {
    const originalOverflow = document.body.style.overflow;
    const originalHeight = document.body.style.height;
    
    document.body.style.overflow = 'hidden';
    document.body.style.height = '100vh';
    
    return () => {
      document.body.style.overflow = originalOverflow;
      document.body.style.height = originalHeight;
    };
  }, []);

  // Trigger loading and error states reset when photo transitions
  useEffect(() => {
    setImageLoading(true);
    setImageError(false);
  }, [photo.id]);

  // Programmatic pre-caching of adjacent images for seamless scrolling
  useEffect(() => {
    if (!photosList || photosList.length <= 1) return;
    const curIdx = photosList.findIndex(p => p.id === photo.id);
    if (curIdx === -1) return;
    
    const nextIdx = (curIdx + 1) % photosList.length;
    const prevIdx = (curIdx - 1 + photosList.length) % photosList.length;
    
    const nextImage = photosList[nextIdx];
    const prevImage = photosList[prevIdx];
    
    if (nextImage?.imageUrl) {
      const img = new Image();
      img.src = nextImage.imageUrl;
    }
    if (prevImage?.imageUrl) {
      const img = new Image();
      img.src = prevImage.imageUrl;
    }
  }, [photo.id, photosList]);

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') onNext();
      if (e.key === 'ArrowLeft') onPrev();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, onNext, onPrev]);

  // Resolve authentic album name
  const actualAlbumName = useMemo(() => {
    if (photo.albumIds && photo.albumIds.length > 0 && albums && albums.length > 0) {
      const matched = albums.find(a => a.id === photo.albumIds[0]);
      if (matched) return matched.name;
    }
    return relatedAlbumName;
  }, [photo.albumIds, albums, relatedAlbumName]);

  // Find dynamic counter indices
  const currentIndex = useMemo(() => {
    if (!photosList || photosList.length === 0) return 0;
    const idx = photosList.findIndex(p => p.id === photo.id);
    return idx === -1 ? 0 : idx;
  }, [photo.id, photosList]);

  const totalPhotos = useMemo(() => {
    if (!photosList || photosList.length === 0) return 1;
    return photosList.length;
  }, [photosList]);

  const handleCopyLink = () => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(photo.imageUrl)
        .then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        })
        .catch((err) => {
          console.error("Failed to copy using clipboard API:", err);
          fallbackCopyLink();
        });
    } else {
      fallbackCopyLink();
    }
  };

  const fallbackCopyLink = () => {
    try {
      const text = photo.imageUrl;
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      const success = document.execCommand("copy");
      document.body.removeChild(textarea);
      if (success) {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } else {
        throw new Error("Copy command unsuccessful");
      }
    } catch (e) {
      console.error("Fallback copy failed:", e);
      alert(`Đường dẫn ảnh là:\n\n${photo.imageUrl}\n\nHãy sao chép liên kết này.`);
    }
  };

  const getDownloadFilename = () => {
    try {
      const currentIndex = photosList.findIndex(p => p.id === photo.id);
      const indexStr = currentIndex !== -1 ? String(currentIndex + 1).padStart(2, '0') : '';
      
      const carName = relatedCarName && relatedCarName !== 'Toyota' ? relatedCarName : '';
      const albumName = relatedAlbumName && !relatedAlbumName.toLowerCase().includes('catalog') ? relatedAlbumName : '';
      
      const removeDiacritics = (str: string): string => {
        return str
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/đ/g, "d")
          .replace(/Đ/g, "D")
          .replace(/[^a-zA-Z0-9\s-_]/g, " ")
          .trim();
      };
      
      const sanitize = (str: string): string => {
        return removeDiacritics(str)
          .toLowerCase()
          .replace(/[\s\-_]+/g, "-");
      };
      
      const compCode = companyCode ? companyCode.trim().toLowerCase() : 'toyota-ha-dong';
      const cleanCar = carName ? sanitize(carName) : '';
      const cleanAlbum = albumName ? sanitize(albumName) : '';

      if (!cleanCar && !cleanAlbum) {
        const customPrefix = companyCode && companyCode.trim().toUpperCase() !== 'THD' ? `${companyCode.trim().toLowerCase()}-photo` : 'toyota-photo';
        return `${customPrefix}-${indexStr || '01'}.jpg`;
      }

      const parts = [
        compCode,
        cleanCar,
        cleanAlbum
      ].filter(Boolean);
      
      if (indexStr) {
        parts.push(indexStr);
      }
      
      const fileNameStr = parts.join('-');
      return `${fileNameStr.slice(0, 80)}.jpg`;
    } catch (e) {
      return companyCode && companyCode.trim().toUpperCase() !== 'THD' ? `${companyCode.trim().toLowerCase()}-photo.jpg` : 'toyota-photo.jpg';
    }
  };

  const handleDownload = async () => {
    if (isDownloading) return;

    setIsDownloading(true);
    setDownloaded(true);
    setDownloadFeedback("Đang tải ảnh...");

    const currentIndex = photosList.findIndex(p => p.id === photo.id);
    const idxNum = currentIndex !== -1 ? currentIndex + 1 : 1;

    try {
      // Use the newly developed standard fetchImageAsFile function
      const file = await fetchImageAsFile(photo, idxNum, companyCode, relatedCarName, actualAlbumName);
      
      const blobUrl = URL.createObjectURL(file);

      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      a.remove();

      // Revoke the object URL after letting download initiate
      setTimeout(() => {
        URL.revokeObjectURL(blobUrl);
      }, 3000);
      
      setDownloadFeedback("Đã bắt đầu tải ảnh về thiết bị.");
    } catch (error: any) {
      console.warn("Direct download with fetchImageAsFile failed, showing manual instructions modal fallback.", error);
      
      // Fallback url for manual instructions
      const fallbackUrl = photo.imageUrl || (photo as any).url || (photo as any).downloadURL || photo.thumbnailUrl;
      setCurrentDownloadUrl(fallbackUrl);
      setShowManualSaveInstructions(true);
      setDownloadFeedback(`Tải ảnh lỗi: ${error?.message || "Trình duyệt không hỗ trợ"}`);
    } finally {
      setIsDownloading(false);
      setTimeout(() => {
        setDownloaded(false);
        setDownloadFeedback(null);
      }, 5000);
    }
  };

  const handleTestFetch = async () => {
    setIsTesting(true);
    setTestResult(null);
    try {
      const currentIndex = photosList.findIndex(p => p.id === photo.id);
      const idxNum = currentIndex !== -1 ? currentIndex + 1 : 1;
      
      const file = await fetchImageAsFile(photo, idxNum, companyCode, relatedCarName, actualAlbumName);
      const fileSizeKBs = (file.size / 1024).toFixed(1);
      
      setTestResult({
        success: true,
        message: `Đã chuẩn bị file thành công: ${file.name}, dung lượng: ${fileSizeKBs} KB`
      });
    } catch (error: any) {
      setTestResult({
        success: false,
        message: `Lỗi chuẩn bị file: ${error?.message || String(error)}`
      });
    } finally {
      setIsTesting(false);
    }
  };

  // Touch handlers for image swiping navigation
  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const endX = e.changedTouches[0].clientX;
    const endY = e.changedTouches[0].clientY;
    const diffX = endX - touchStartX.current;
    const diffY = endY - touchStartY.current;
    
    const minSwipeX = 45; // pixels
    const maxSwipeY = 85; // restrict diagonal accidental slips

    if (Math.abs(diffX) > minSwipeX && Math.abs(diffY) < maxSwipeY) {
      if (diffX < 0) {
        onNext(); // swiped left
      } else {
        onPrev(); // swiped right
      }
    }
  };

  // Touch handlers for Bottom Sheet pull-down to dismiss
  const handleBsTouchStart = (e: React.TouchEvent) => {
    bsTouchStartY.current = e.touches[0].clientY;
  };

  const handleBsTouchMove = (e: React.TouchEvent) => {
    if (bsTouchStartY.current === null) return;
    const deltaY = e.touches[0].clientY - bsTouchStartY.current;
    if (deltaY > 0) {
      setBsTranslateY(deltaY);
    }
  };

  const handleBsTouchEnd = () => {
    if (bsTranslateY > 90) {
      setIsInfoOpen(false);
    }
    setBsTranslateY(0);
    bsTouchStartY.current = null;
  };

  // ==========================================
  // MOBILE RENDER BRANCH (Pure, Clean Fullscreen)
  // ==========================================
  if (isMobile) {
    return (
      <div 
        id="full-screen-viewer-mobile" 
        className="fixed inset-0 z-50 bg-[#000000] flex flex-col justify-between overflow-hidden select-none"
      >
        {/* Top Header Overlay */}
        <AnimatePresence>
          {uiVisible && (
            <motion.div
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="absolute top-0 left-0 right-0 z-40 bg-gradient-to-b from-black/85 via-black/40 to-transparent pt-[max(12px,env(safe-area-inset-top))] pb-8 px-4 flex items-center justify-between pointer-events-auto"
            >
              <div className="flex flex-col text-left max-w-[50%]">
                <span className="text-white/40 text-[9px] uppercase tracking-widest font-mono font-extrabold mb-1">
                  {photo.catalogType === 'car_images' ? 'Hình ảnh Mẫu xe' : 'Trang bị Phụ kiện'}
                </span>
                <h3 className="text-white font-extrabold text-xs truncate">
                  {relatedCarName}
                </h3>
              </div>

              {/* Photo indicator badge */}
              <div className="bg-black/45 border border-neutral-800/80 backdrop-blur-md px-3.5 py-1.5 rounded-full text-[10px] font-black text-neutral-300 font-mono tracking-widest leading-none">
                {currentIndex + 1} / {totalPhotos}
              </div>

              {/* Secure Close button */}
              <button
                onClick={onClose}
                className="w-11 h-11 flex items-center justify-center rounded-full bg-black/45 hover:bg-neutral-800 border border-neutral-800/80 backdrop-blur-md text-white active:scale-90 transition-all cursor-pointer"
                aria-label="Đóng viewer"
              >
                <X className="w-5 h-5" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Dynamic Image Showroom Center */}
        <div 
          className="flex-1 w-full flex items-center justify-center relative select-none cursor-pointer"
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setUiVisible(!uiVisible);
            }
          }}
        >
          {imageLoading && !imageError && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
              <div className="flex flex-col items-center gap-3">
                <div className="w-10 h-10 rounded-full border-[3px] border-neutral-800 border-t-red-500 animate-spin" />
                <span className="text-[10px] text-neutral-400 font-mono tracking-wider animate-pulse font-medium">ĐANG TẢI ẢNH ĐỘ PHÂN GIẢI CAO...</span>
              </div>
            </div>
          )}

          {imageError ? (
            <div className="flex flex-col items-center justify-center bg-neutral-950/80 border border-neutral-850 p-6 rounded-2xl text-center max-w-xs mx-4 z-10">
              <AlertCircle className="w-9 h-9 text-[#EB0A1E] mb-2.5" />
              <p className="text-xs font-bold text-white mb-1">Không tải được hình ảnh</p>
              <p className="text-[10px] text-neutral-500 leading-normal">
                Sự cố truyền dữ liệu hoặc tệp ảnh không khả dụng. Bạn có thể sử dụng các liên kết tư vấn để kiểm tra.
              </p>
            </div>
          ) : (
            <div 
              className="w-full h-full flex items-center justify-center px-2 py-4"
              onClick={() => setUiVisible(!uiVisible)}
            >
              <AnimatePresence mode="wait">
                <motion.img
                  key={photo.id}
                  initial={{ opacity: 0, scale: 0.98 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 1.02 }}
                  transition={{ duration: 0.2, ease: 'easeOut' }}
                  src={photo.imageUrl}
                  alt={photo.title}
                  onLoad={() => setImageLoading(false)}
                  onError={() => setImageError(true)}
                  className="max-w-full max-h-full object-contain cursor-pointer shadow-2xl transition-all"
                  referrerPolicy="no-referrer"
                />
              </AnimatePresence>
            </div>
          )}

          {/* Tiny subtle micro indicators for left/right directions so non-swipe customers stay oriented */}
          {uiVisible && !imageError && (
            <>
              {totalPhotos > 1 && (
                <button 
                  onClick={(e) => { e.stopPropagation(); onPrev(); }}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/40 border border-neutral-800/40 text-white/50 flex items-center justify-center hover:bg-neutral-800 active:scale-90 transition-all cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              )}
              {totalPhotos > 1 && (
                <button 
                  onClick={(e) => { e.stopPropagation(); onNext(); }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/40 border border-neutral-800/40 text-white/50 flex items-center justify-center hover:bg-neutral-800 active:scale-90 transition-all cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              )}
            </>
          )}
        </div>

        {/* Minimal Customer Specs Bottom Panel */}
        <AnimatePresence>
          {uiVisible && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              className="absolute bottom-0 left-0 right-0 z-40 bg-gradient-to-t from-black/95 via-black/65 to-transparent pb-[max(16px,env(safe-area-inset-bottom))] pt-12 px-5 flex flex-col pointer-events-auto"
            >
              <div className="flex items-end justify-between gap-4">
                <div className="flex-1 text-left min-w-0">
                  <div className="flex flex-wrap gap-1.5 mb-1.5">
                    <span className="inline-block px-2 py-0.5 bg-red-950/45 border border-red-900/35 text-red-400 font-extrabold text-[9px] font-mono rounded tracking-wider uppercase">
                      {actualAlbumName}
                    </span>
                  </div>
                  <h2 className="text-white font-extrabold text-sm tracking-tight leading-snug truncate drop-shadow-md">
                    {photo.title}
                  </h2>
                </div>

                {/* Info Toggle Button */}
                <button
                  onClick={() => setIsInfoOpen(true)}
                  className="w-12 h-12 rounded-full bg-[#EB0A1E] text-white flex items-center justify-center hover:bg-[#ff1e32] active:scale-90 shadow-lg shadow-red-950/40 transition-all cursor-pointer shrink-0"
                  aria-label="Xem chi tiết"
                >
                  <Info className="w-5 h-5 text-white" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* High-Fidelity Consulting Bottom Sheet */}
        <AnimatePresence>
          {isInfoOpen && (
            <div 
              className="absolute inset-0 bg-black/75 z-50 flex items-end justify-center"
              onClick={() => setIsInfoOpen(false)}
            >
              <motion.div
                initial={{ y: "100%" }}
                animate={{ y: 0 }}
                exit={{ y: "100%" }}
                transition={{ type: "spring", damping: 25, stiffness: 280 }}
                onClick={(e) => e.stopPropagation()}
                onTouchStart={handleBsTouchStart}
                onTouchMove={handleBsTouchMove}
                onTouchEnd={handleBsTouchEnd}
                style={{ 
                  transform: `translateY(${bsTranslateY}px)`, 
                  transition: bsTouchStartY.current === null ? 'transform 0.25s cubic-bezier(0.16, 1, 0.3, 1)' : 'none' 
                }}
                className="w-full bg-[#121212] border-t border-neutral-800/80 rounded-t-[24px] max-h-[75vh] min-h-[45vh] overflow-y-auto pb-[max(20px,env(safe-area-inset-bottom))] flex flex-col relative"
              >
                {/* Visual Pull Bar drag handle */}
                <div className="w-12 h-1.5 bg-neutral-800 rounded-full mx-auto my-3.5 shrink-0 cursor-grab active:cursor-grabbing" />

                <div className="px-5 pb-5 space-y-5 text-left flex-1 overflow-y-auto font-sans select-text">
                  {/* Title & Classification */}
                  <div>
                    <span className="inline-block px-2.5 py-0.5 rounded text-[8px] uppercase tracking-widest font-black bg-[#EB0A1E]/15 border border-[#EB0A1E]/30 text-red-400 mb-2 font-mono">
                      {photo.catalogType === 'car_images' ? 'Hình ảnh tư vấn Xe' : 'Trang bị phụ kiện bản quyền'}
                    </span>
                    <h2 className="text-base font-black text-white tracking-tight leading-snug">
                      {photo.title}
                    </h2>
                  </div>

                  {/* Clean Spec Grid */}
                  <div className="space-y-3 bg-neutral-950/40 border border-neutral-850 p-4 rounded-xl">
                    <div className="flex justify-between items-center text-xs py-1 border-b border-neutral-900/40">
                      <span className="text-neutral-500 font-medium">Dòng xe</span>
                      <span className="font-extrabold text-white">🚗 {relatedCarName}</span>
                    </div>
                    <div className="flex justify-between items-center text-xs py-1 border-b border-neutral-900/40">
                      <span className="text-neutral-500 font-medium font-sans">Danh mục Album</span>
                      <span className="font-semibold text-neutral-300 truncate max-w-[180px]">📁 {actualAlbumName}</span>
                    </div>
                    {photo.color && (
                      <div className="flex justify-between items-center text-xs py-1 border-b border-neutral-900/40">
                        <span className="text-neutral-500 font-medium">Bản màu ngoại thất</span>
                        <span className="font-semibold text-neutral-300">{photo.color}</span>
                      </div>
                    )}
                    {photo.version && (
                      <div className="flex justify-between items-center text-xs py-1">
                        <span className="text-neutral-500 font-medium">Phiên bản truyền thông</span>
                        <span className="font-semibold text-neutral-300">{photo.version}</span>
                      </div>
                    )}
                  </div>

                  {/* Consulting Notes */}
                  {photo.note ? (
                    <div className="bg-neutral-950/60 border border-neutral-850 rounded-xl p-4 space-y-1.5">
                      <span className="text-[9px] font-mono tracking-widest text-[#EB0A1E] font-black uppercase">💡 GHI CHÚ TƯ VẤN KHÁCH HÀNG</span>
                      <p className="text-xs text-neutral-300 font-medium leading-relaxed font-sans">{photo.note}</p>
                    </div>
                  ) : (
                    <div className="bg-neutral-950/30 border border-neutral-850/40 rounded-xl p-4 space-y-1">
                      <span className="text-[9px] font-mono tracking-widest text-neutral-500 font-black uppercase">💡 GHI CHÚ TƯ VẤN</span>
                      <p className="text-[10px] text-neutral-500 italic">Nhân viên chưa tạo ghi chú tư vấn cụ thể cho tài nguyên này.</p>
                    </div>
                  )}

                  {/* Filtered elegant Tags Block */}
                  {photo.tags && photo.tags.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-[9px] text-neutral-500 font-mono tracking-wide uppercase font-bold">Từ khóa tìm kiếm nhanh</p>
                      <div className="flex flex-wrap gap-1.5">
                        {photo.tags.slice(0, 4).map((tag, idx) => (
                          <span key={idx} className="bg-neutral-900 text-neutral-400 text-[10px] font-medium px-2.5 py-1.5 rounded-lg border border-neutral-850 font-mono">
                            #{tag}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Direct Actions in Bottom Sheet */}
                  <div className="pt-4 border-t border-neutral-900/60 sticky bottom-0 bg-[#121212] space-y-3">
                    {copied && (
                      <div className="bg-blue-950/40 text-blue-400 border border-blue-900/30 rounded-lg py-2.5 text-[10px] text-center font-bold">
                        ✓ Đã copy liên kết ảnh vào khay nhớ tạm!
                      </div>
                    )}
                    {downloadFeedback && (
                      <div className="bg-emerald-950/40 text-emerald-400 border border-emerald-900/30 rounded-lg py-2.5 text-[10px] text-center font-bold px-3">
                        {downloadFeedback}
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <button 
                        onClick={handleCopyLink}
                        className="flex items-center justify-center gap-1.5 bg-neutral-900 border border-neutral-800 hover:border-neutral-750 text-neutral-300 hover:text-white py-3 px-4 rounded-xl font-bold transition-all cursor-pointer active:bg-neutral-950"
                      >
                        <Link className="w-3.5 h-3.5" /> Sao chép Link
                      </button>
                      <button
                        onClick={handleDownload}
                        disabled={isDownloading}
                        className={`flex items-center justify-center gap-1.5 bg-[#EB0A1E] hover:bg-[#ff1e32] text-white py-3 px-4 rounded-xl font-bold transition-all cursor-pointer ${isDownloading ? 'opacity-50 cursor-not-allowed' : ''}`}
                      >
                        <Download className="w-3.5 h-3.5" /> {isDownloading ? 'Đang tải...' : 'Tải ảnh UHD'}
                      </button>
                    </div>

                    {onEditImage && (
                      <button
                        onClick={() => {
                          onEditImage(photo);
                          onClose();
                        }}
                        className="w-full flex items-center justify-center gap-1.5 bg-neutral-900 border border-neutral-800/80 text-neutral-400 hover:text-white py-3 rounded-xl font-bold text-xs transition-all cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Sửa thông tin tư vấn
                      </button>
                    )}

                    {isDevPreview && (
                      <div className="border border-dashed border-neutral-800 rounded-xl p-3 bg-neutral-950/40 space-y-2 text-left">
                        <div className="flex justify-between items-center">
                          <span className="text-[9px] font-mono text-neutral-500 uppercase tracking-widest font-black">⚙️ Môi trường thử nghiệm</span>
                          {isTesting && (
                            <span className="text-[9px] text-[#EB0A1E] animate-pulse">Đang nạp...</span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={handleTestFetch}
                          disabled={isTesting}
                          className="w-full py-2 bg-neutral-850 hover:bg-neutral-800 text-neutral-200 text-[11px] font-bold rounded-lg transition-all cursor-pointer border border-neutral-800 font-sans active:scale-95 disabled:opacity-50"
                        >
                          Kiểm tra tải ảnh
                        </button>
                        {testResult && (
                          <div className={`p-2 rounded text-[10px] leading-relaxed break-words font-mono ${testResult.success ? 'bg-emerald-950/40 text-emerald-400 border border-emerald-900/30' : 'bg-red-950/40 text-red-400 border border-red-900/40'}`}>
                            {testResult.message}
                          </div>
                        )}
                      </div>
                    )}

                    <button
                      onClick={() => setIsInfoOpen(false)}
                      className="w-full py-2.5 bg-neutral-800 hover:bg-neutral-750 text-neutral-400 hover:text-neutral-200 rounded-xl font-bold text-xs transition-all cursor-pointer"
                    >
                      Đóng thông tin chi tiết
                    </button>
                  </div>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </div>
    );
  }

  // ==========================================
  // DESKTOP & TABLET VIEW RENDER BRANCH
  // ==========================================
  return (
    <div id="full-screen-viewer" className="fixed inset-0 z-50 flex flex-col md:flex-row bg-[#080808]/96 backdrop-blur-xl transition-all duration-300">
      
      {/* Close Button on Desktop */}
      <button 
        id="btn-close-viewer"
        onClick={onClose}
        className="absolute top-4 right-4 z-50 flex items-center justify-center w-12 h-12 rounded-full bg-white/10 hover:bg-white/20 active:bg-[#EB0A1E]/80 text-white transition-colors duration-200 cursor-pointer"
        aria-label="Đóng viewer"
      >
        <X className="w-6 h-6" />
      </button>

      {/* Main Image Frame Section */}
      <div className="relative flex-1 flex items-center justify-center p-4 select-none">
        {/* Navigation - PREV */}
        {totalPhotos > 1 && (
          <button
            id="btn-prev-photo"
            onClick={onPrev}
            className="absolute left-4 z-40 flex items-center justify-center w-12 h-12 md:w-14 md:h-14 rounded-full bg-white/5 hover:bg-white/15 hover:scale-105 active:scale-95 text-white transition-all duration-200 cursor-pointer border border-white/5"
          >
            <ChevronLeft className="w-6 h-6 md:w-8 md:h-8" />
          </button>
        )}

        {/* Central Displayed Image with elegant slide transition effect */}
        <div className="max-w-full max-h-[80vh] md:max-h-screen flex items-center justify-center overflow-hidden">
          <AnimatePresence mode="popLayout">
            {imageError ? (
              <div key="err" className="flex flex-col items-center justify-center bg-neutral-900 border border-neutral-800 p-8 rounded-xl text-center text-neutral-400 max-w-sm mx-4 shadow-xl">
                <AlertCircle className="w-10 h-10 text-[#EB0A1E] mb-3" />
                <h3 className="font-bold text-white mb-1 text-sm">Không thể nạp hình ảnh hiển thị lớn</h3>
                <p className="text-xs leading-relaxed text-neutral-500">
                  Ảnh gặp sự cố đường truyền hoặc đã được gỡ khỏi bộ lưu trữ đám mây. Hãy thử kiểm tra lại kết nối.
                </p>
              </div>
            ) : (
              <div className="relative">
                {imageLoading && (
                  <div className="absolute inset-0 flex items-center justify-center z-10 bg-neutral-950/20 backdrop-blur-sm rounded-lg">
                    <div className="flex flex-col items-center gap-2">
                      <div className="w-10 h-10 rounded-full border-2 border-neutral-800 border-t-red-500 animate-spin" />
                    </div>
                  </div>
                )}
                <motion.img
                  key={photo.id}
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 1.02 }}
                  transition={{ duration: 0.25, ease: 'easeOut' }}
                  src={photo.imageUrl}
                  alt={photo.title}
                  onLoad={() => setImageLoading(false)}
                  onError={() => setImageError(true)}
                  className="max-w-full max-h-[75vh] md:max-h-[90vh] object-contain rounded-lg shadow-2xl border border-white/5"
                  referrerPolicy="no-referrer"
                />
              </div>
            )}
          </AnimatePresence>
        </div>

        {/* Navigation - NEXT */}
        {totalPhotos > 1 && (
          <button
            id="btn-next-photo"
            onClick={onNext}
            className="slate-action-btn absolute right-4 z-40 flex items-center justify-center w-12 h-12 md:w-14 md:h-14 rounded-full bg-white/5 hover:bg-white/15 hover:scale-105 active:scale-95 text-white transition-all duration-200 cursor-pointer border border-white/5"
          >
            <ChevronRight className="w-6 h-6 md:w-8 md:h-8" />
          </button>
        )}
      </div>

      {/* Information Panel (Right on Desktop) */}
      <div 
        id="viewer-info-drawer"
        className={`w-full md:w-[420px] bg-[#121212] border-t md:border-t-0 md:border-l border-white/10 p-6 flex flex-col justify-between overflow-y-auto shrink-0 transition-all duration-300 ${
          showInfo ? 'h-auto md:h-full' : 'h-16 md:h-full overflow-hidden'
        }`}
      >
        <div>
          {/* Header & Toggle Info */}
          <div className="flex items-center justify-between pb-4 border-b border-white/5 mb-4">
            <span className="text-xs font-mono tracking-widest text-[#EB0A1E] font-semibold uppercase">THÔNG TIN HÌNH ẢNH</span>
            <button 
              onClick={() => setShowInfo(!showInfo)}
              className="text-white/60 hover:text-white md:hidden cursor-pointer"
            >
              <Info className="w-5 h-5" />
            </button>
          </div>

          <div className="space-y-5">
            {/* Model and Album Meta */}
            <div>
              <span className="inline-block px-2.5 py-0.5 rounded text-[10px] uppercase tracking-wider font-semibold bg-[#EB0A1E] text-white mb-2">
                {photo.catalogType === 'car_images' ? 'Mẫu xe Toyota' : 'Phụ kiện chính hãng'}
              </span>
              <h2 className="text-xl md:text-2xl font-bold text-white tracking-tight leading-snug">
                {photo.title}
              </h2>
            </div>

            {/* Context Stats Grid */}
            <div className="grid grid-cols-2 gap-3 bg-white/[0.03] p-3.5 rounded-lg border border-white/5 text-sm">
              <div>
                <p className="text-[11px] text-neutral-500 font-mono font-medium">DÒNG XE</p>
                <p className="font-semibold text-white mt-0.5">{relatedCarName}</p>
              </div>
              <div>
                <p className="text-[11px] text-neutral-500 font-mono font-medium">DANH MỤC ALBUM</p>
                <p className="font-semibold text-neutral-300 mt-0.5">{actualAlbumName}</p>
              </div>
            </div>

            {/* Secondary Metadata Info (Version, Color, Note) */}
            <div className="space-y-2 bg-white/[0.02] p-4 rounded-lg border border-white/5 text-xs text-neutral-300">
              {photo.color && (
                <div className="flex justify-between py-1 border-b border-white/5">
                  <span className="text-neutral-500">Màu sắc phối bản:</span>
                  <span className="font-medium text-white">{photo.color}</span>
                </div>
              )}
              {photo.version && (
                <div className="flex justify-between py-1 border-b border-white/5">
                  <span className="text-neutral-500">Phiên bản / Nhãn hiệu:</span>
                  <span className="font-medium text-white">{photo.version}</span>
                </div>
              )}
              {photo.note && (
                <div className="pt-1">
                  <span className="text-neutral-500 block mb-1">Ghi chú tư vấn:</span>
                  <p className="text-neutral-400 italic font-sans leading-relaxed">{photo.note}</p>
                </div>
              )}
            </div>

            {/* Tags area */}
            {photo.tags && photo.tags.length > 0 && (
              <div className="space-y-2">
                <p className="text-[11px] text-neutral-500 font-mono flex items-center gap-1.5 uppercase font-medium">
                  <Tag className="w-3" /> Từ khóa tìm kiếm
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {photo.tags.map((tag, i) => (
                    <span 
                      key={`${tag}-${i}`}
                      className="text-xs bg-white/5 hover:bg-white/10 text-neutral-300 px-2.5 py-1 rounded transition-colors"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Quality Standard Badges */}
            <div className="pt-2">
              <div className="bg-white/[0.02] rounded-lg p-3 border border-white/5 flex items-start gap-3">
                <Calendar className="w-4 h-4 text-[#EB0A1E] shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs text-neutral-300 font-medium font-sans">Dữ liệu hình ảnh phục vụ tư vấn bán hàng và phụ kiện tại Toyota Hà Đông.</p>
                  <p className="text-[10px] text-neutral-500 mt-0.5">Ảnh dùng cho mục đích tư vấn khách hàng và truyền thông nội bộ Toyota Hà Đông.</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Dynamic Actions Footer */}
        <div className="pt-6 border-t border-white/5 mt-6 space-y-3">
          {/* Action toast states */}
          {downloadFeedback && (
            <div className="bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded-md p-2.5 text-xs text-center font-medium animate-pulse px-3">
              {downloadFeedback}
            </div>
          )}
          {copied && (
            <div className="bg-blue-500/10 text-blue-400 border border-blue-500/20 rounded-md p-2.5 text-xs text-center font-medium">
              ✓ Đã sao chép liên kết ảnh vào bộ nhớ tạm!
            </div>
          )}

          {/* Navigate to Car model & Album */}
          {onNavigateToCar && photo.vehicleId && (
            <button
              id="btn-navigate-car-viewer"
              onClick={() => {
                onNavigateToCar(photo.vehicleId, (photo as any).albumId || photo.albumIds?.[0]);
              }}
              className="w-full flex items-center justify-center gap-2 bg-[#EB0A1E]/10 hover:bg-[#EB0A1E]/20 text-[#EB0A1E] border border-[#EB0A1E]/20 hover:border-[#EB0A1E]/40 py-3 px-4 rounded-lg font-bold text-sm transition-all cursor-pointer"
            >
              🚗 Xem Chi tiết dòng xe & Album mẫu
            </button>
          )}

          {/* Sửa thông tin button */}
          {onEditImage && (
            <button
              id="btn-edit-image-viewer"
              onClick={() => {
                onEditImage(photo);
                onClose();
              }}
              className="w-full flex items-center justify-center gap-2 bg-neutral-900 border border-white/10 hover:border-white/25 text-white hover:bg-neutral-850 py-3 px-4 rounded-lg font-bold text-sm transition-all cursor-pointer"
            >
              <Edit3 className="w-4 h-4 text-[#EB0A1E]" /> Sửa thông tin ảnh
            </button>
          )}

          <div className="flex gap-2">
            {/* Copy Link button */}
            <button
              id="btn-copy-link-viewer"
              onClick={handleCopyLink}
              className="flex-1 flex items-center justify-center gap-2 border border-white/15 hover:border-white/30 text-white hover:bg-white/5 active:bg-white/10 py-3 px-4 rounded-lg font-medium text-sm transition-all cursor-pointer"
            >
              <Link className="w-4 h-4" /> Sao chép Link
            </button>

            {/* Download button */}
            <button
              id="btn-download-viewer"
              onClick={handleDownload}
              disabled={isDownloading}
              className={`flex-1 flex items-center justify-center gap-2 bg-[#EB0A1E] hover:bg-[#ff1e32] active:bg-[#c00615] text-white py-3 px-4 rounded-lg font-semibold text-sm transition-all shadow-md shadow-[#EB0A1E]/10 cursor-pointer ${isDownloading ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              <Download className="w-4 h-4" /> {isDownloading ? 'Đang tải...' : 'Tải ảnh UHD'}
            </button>
          </div>

          {isDevPreview && (
            <div className="border border-dashed border-white/10 rounded-lg p-3 bg-white/5 space-y-2 mt-1">
              <div className="flex justify-between items-center">
                <span className="text-[9px] font-mono text-neutral-400 uppercase tracking-widest font-extrabold flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 bg-[#EB0A1E] rounded-full animate-pulse"></span>
                  KIỂM THỬ TẢI ẢNH (PREVIEW/DEV)
                </span>
                {isTesting && <span className="text-[9px] text-white animate-pulse">Đang nạp...</span>}
              </div>
              <button
                type="button"
                onClick={handleTestFetch}
                disabled={isTesting}
                className="w-full py-2 bg-white/10 hover:bg-white/15 text-white text-[11px] font-bold rounded-md transition-all cursor-pointer border border-white/10"
              >
                Kiểm tra tải ảnh (Test)
              </button>
              {testResult && (
                <div className={`p-2 rounded text-[10px] text-left leading-relaxed break-words font-mono ${testResult.success ? 'bg-emerald-950/40 text-emerald-300 border border-emerald-900/30' : 'bg-red-950/40 text-red-300 border border-red-900/40'}`}>
                  {testResult.message}
                </div>
              )}
            </div>
          )}

          <div className="text-center mt-2">
            <span className="text-[10px] text-neutral-500 text-center block font-mono">
              TOYOTA HÀ ĐÔNG PHOTO GALLERY
            </span>
          </div>
        </div>

      </div>

      {/* MANUAL SAVE INSTRUCTIONS MODAL (YÊU CẦU 5) */}
      <AnimatePresence>
        {showManualSaveInstructions && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 px-4 animate-fade-in">
            <div className="bg-neutral-900 border border-neutral-800 rounded-2xl max-w-sm w-full p-6 text-center space-y-4 shadow-xl">
              <div className="flex justify-center">
                <div className="w-12 h-12 rounded-full bg-[#EB0A1E]/10 flex items-center justify-center text-[#EB0A1E]">
                  <AlertCircle className="w-6 h-6 animate-pulse" />
                </div>
              </div>
              
              <div className="space-y-1">
                <h3 className="text-white font-bold text-base">Không tải trực tiếp được</h3>
                <p className="text-neutral-400 text-xs leading-relaxed">
                  Trình duyệt này không cho phép tải trực tiếp về máy. Anh/chị vui lòng nhấn giữ vào ảnh và chọn <strong>"Lưu ảnh"</strong> hoặc click nút bên dưới để mở ảnh.
                </p>
              </div>

              <div className="space-y-2 pt-2">
                <button
                  onClick={() => {
                    window.open(currentDownloadUrl, "_blank");
                  }}
                  className="w-full py-3 bg-[#EB0A1E] hover:bg-[#ff1e32] text-white font-bold text-xs rounded-xl transition-all cursor-pointer shadow-md shadow-[#EB0A1E]/10"
                >
                  Mở ảnh để lưu thủ công
                </button>
                <button
                  onClick={() => setShowManualSaveInstructions(false)}
                  className="w-full py-3 bg-neutral-800 hover:bg-neutral-750 text-neutral-400 hover:text-white font-bold text-xs rounded-xl transition-all cursor-pointer"
                >
                  Đóng hướng dẫn
                </button>
              </div>
            </div>
          </div>
        )}
      </AnimatePresence>

    </div>
  );
}
