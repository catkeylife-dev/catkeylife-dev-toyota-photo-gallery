import React, { useState, useEffect } from 'react';
import { ToyotaHadongLogo } from './Logo';
import { fetchSharedCollection } from '../firebase';
import { SharedCollection, SharedCollectionImage } from '../types';
import { fetchImageAsFile } from '../utils';
import { 
  Eye, 
  MapPin, 
  Phone, 
  Calendar, 
  ChevronLeft, 
  ChevronRight, 
  X, 
  Download, 
  Share2, 
  ExternalLink,
  MessageSquare,
  AlertTriangle,
  AlertCircle,
  Compass
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

interface ShareViewerProps {
  shareId: string;
  onBackToNormal?: () => void;
}

export default function ShareViewer({ shareId, onBackToNormal }: ShareViewerProps) {
  const [loading, setLoading] = useState(true);
  const [shareData, setShareData] = useState<SharedCollection | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isExpired, setIsExpired] = useState(false);

  // Lightbox States
  const [selectedPhotoIndex, setSelectedPhotoIndex] = useState<number | null>(null);
  // Advisory Modal State
  const [showAdvisoryModal, setShowAdvisoryModal] = useState(false);

  // Direct download states
  const [downloadFeedback, setDownloadFeedback] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [showManualSaveInstructions, setShowManualSaveInstructions] = useState(false);
  const [currentDownloadUrl, setCurrentDownloadUrl] = useState('');

  const getDownloadFilename = (photo: SharedCollectionImage, index: number) => {
    try {
      const indexStr = String(index + 1).padStart(2, '0');
      const carName = photo.vehicleName || '';
      const albumName = photo.albumName || '';
      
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
      
      const compCode = shareData?.companyCode ? shareData.companyCode.trim().toLowerCase() : 'toyota-ha-dong';
      const cleanCar = carName ? sanitize(carName) : '';
      const cleanAlbum = albumName ? sanitize(albumName) : '';

      if (!cleanCar && !cleanAlbum) {
        const customPrefix = shareData?.companyCode && shareData.companyCode.trim().toUpperCase() !== 'THD' ? `${shareData.companyCode.trim().toLowerCase()}-photo` : 'toyota-photo';
        return `${customPrefix}-${indexStr}.jpg`;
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
      return shareData?.companyCode && shareData.companyCode.trim().toUpperCase() !== 'THD' ? `${shareData.companyCode.trim().toLowerCase()}-photo.jpg` : 'toyota-photo.jpg';
    }
  };

  const handleDownload = async (photo: SharedCollectionImage, index: number) => {
    if (isDownloading) return;

    setIsDownloading(true);
    setDownloadFeedback("Đang tải ảnh...");

    try {
      // Load standard vehicle/album properties relative to this share photo and set up client-side file
      const file = await fetchImageAsFile(
        photo, 
        index + 1, 
        shareData?.companyCode, 
        photo.vehicleName, 
        photo.albumName
      );

      const blobUrl = URL.createObjectURL(file);

      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      a.remove();

      // Revoke blob URL so browser memory stays optimized
      setTimeout(() => {
        URL.revokeObjectURL(blobUrl);
      }, 3000);
      
      setDownloadFeedback("Đã bắt đầu tải ảnh về thiết bị.");
    } catch (error: any) {
      console.warn("Direct download with fetchImageAsFile failed on share page. Falling back to manual save panel.", error);
      
      const fallbackUrl = photo.imageUrl || (photo as any).url || (photo as any).downloadURL || photo.thumbnailUrl;
      setCurrentDownloadUrl(fallbackUrl);
      setShowManualSaveInstructions(true);
      setDownloadFeedback(`Tải ảnh lỗi: ${error?.message || "Nhấn giữ ảnh để lưu."}`);
    } finally {
      setIsDownloading(false);
      setTimeout(() => {
        setDownloadFeedback(null);
      }, 5000);
    }
  };

  useEffect(() => {
    async function loadSharedData() {
      setLoading(true);
      setErrorMsg(null);
      setIsExpired(false);
      try {
        const data = await fetchSharedCollection(shareId);
        if (!data) {
          setErrorMsg("Liên kết chia sẻ không tồn tại.");
          return;
        }

        if (!data.isActive) {
          setErrorMsg("Liên kết chia sẻ không còn hiệu lực.");
          return;
        }

        const now = new Date();
        const expiry = new Date(data.expiresAt);
        if (expiry < now) {
          setIsExpired(true);
          setErrorMsg("Liên kết chia sẻ đã hết hạn.");
          return;
        }

        setShareData(data);
      } catch (err: any) {
        console.error("Error loading share data:", err);
        setErrorMsg("Không thể tải thông tin bộ ảnh. Vui lòng thử lại sau.");
      } finally {
        setLoading(false);
      }
    }

    if (shareId) {
      loadSharedData();
    }
  }, [shareId]);

  const activePhoto = selectedPhotoIndex !== null && shareData ? shareData.images[selectedPhotoIndex] : null;

  const consultantName = shareData?.consultantName?.trim() || "";
  const consultantPhone = shareData?.consultantPhone?.trim() || "";

  const handleNextPhoto = () => {
    if (selectedPhotoIndex === null || !shareData) return;
    setSelectedPhotoIndex((selectedPhotoIndex + 1) % shareData.images.length);
  };

  const handlePrevPhoto = () => {
    if (selectedPhotoIndex === null || !shareData) return;
    setSelectedPhotoIndex((selectedPhotoIndex - 1 + shareData.images.length) % shareData.images.length);
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-neutral-900 text-white p-6 space-y-6">
        <div className="w-12 h-12 border-4 border-neutral-800 border-t-[#EB0A1E] rounded-full animate-spin" />
        <div className="space-y-1.5 text-center">
          <h3 className="text-sm font-bold tracking-tight text-neutral-200">Đang chuẩn bị bộ ảnh chia sẻ...</h3>
          <p className="text-xs text-neutral-500 font-mono">Đang giải mã thư mục Toyota Hà Đông</p>
        </div>
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-neutral-900 text-neutral-100 p-6">
        <div className="bg-neutral-950 max-w-md w-full p-8 rounded-3xl border border-neutral-800 text-center shadow-xl space-y-6">
          <div className="w-14 h-14 bg-red-950/40 border border-red-900/40 rounded-full flex items-center justify-center mx-auto text-red-500">
            <AlertTriangle className="w-7 h-7" />
          </div>
          <div className="space-y-2">
            <h2 className="text-lg font-bold text-white">Rất tiếc!</h2>
            <p className="text-sm text-neutral-400 leading-relaxed">{errorMsg}</p>
          </div>
          {onBackToNormal && (
            <button
              onClick={onBackToNormal}
              className="w-full py-3 bg-neutral-900 hover:bg-neutral-850 text-xs font-semibold rounded-xl text-neutral-300 transition-colors border border-neutral-800 cursor-pointer"
            >
              Về trang chủ
            </button>
          )}
        </div>
      </div>
    );
  }

  const imagesToShow = shareData?.images || [];

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100 selection:bg-[#EB0A1E] selection:text-white flex flex-col justify-between">
      {/* Upper Brand Header */}
      <header className="border-b border-neutral-900 bg-neutral-950 px-4 py-4 md:px-8 sticky top-0 z-40 backdrop-blur-md bg-opacity-95">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <ToyotaHadongLogo className="h-7 md:h-10" textColor="text-white" subtextColor="text-neutral-500" />
          {onBackToNormal && (
            <button
              onClick={onBackToNormal}
              className="text-[10px] md:text-xs font-bold text-neutral-400 hover:text-white flex items-center gap-1 bg-neutral-900/60 px-2.5 py-1.5 rounded-lg border border-neutral-800 transition-colors cursor-pointer"
            >
              <Compass className="w-3.5 h-3.5" /> Thư viện chung
            </button>
          )}
        </div>
      </header>

      {/* Main Container */}
      <main className="max-w-6xl w-full mx-auto px-4 py-8 md:py-12 flex-1">
        
        {/* Gallery Title & Subtext */}
        <div className="mb-8 md:mb-12 space-y-3.5 border-l-4 border-[#EB0A1E] pl-4">
          <span className="text-[10px] tracking-widest font-mono text-neutral-500 font-bold uppercase block">
            BỘ SƯU TẬP ẢNH CHIA SẺ
          </span>
          <h1 className="text-xl md:text-3xl font-extrabold text-white tracking-tight">
            {shareData?.title || 'Bộ ảnh Xe & Phụ kiện Toyota Hà Đông'}
          </h1>
          {(shareData?.vehicleName || shareData?.albumName) && (
            <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs text-neutral-400">
              {shareData.vehicleName && (
                <span className="bg-neutral-900 px-3 py-1 rounded-full font-semibold border border-neutral-800 text-white">
                  📍 {shareData.vehicleName}
                </span>
              )}
              {shareData.albumName && (
                <span className="bg-neutral-900 px-3 py-1 rounded-full font-semibold border border-neutral-800 text-white">
                  📂 {shareData.albumName}
                </span>
              )}
              <span className="text-[10px] text-neutral-500 font-mono ml-1">
                ({imagesToShow.length} ảnh)
              </span>
            </div>
          )}
          {consultantName && (
            <div className="pt-1 text-xs text-neutral-400 font-medium flex items-center gap-2.5">
              <span>Tư vấn gửi ảnh: <span className="text-white font-semibold">{consultantName}</span></span>
              {consultantPhone && (
                <>
                  <span className="text-neutral-700">|</span>
                  <span>SĐT/Zalo: <span className="text-white font-mono font-semibold">{consultantPhone}</span></span>
                </>
              )}
            </div>
          )}
        </div>

        {/* Informative advice strip */}
        <div className="mb-8 bg-neutral-900/35 border border-neutral-900 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-bold text-neutral-300">Nhấp vào một hình ảnh bất kỳ để xem kích thước lớn</p>
            <p className="text-[10px] text-neutral-500 font-mono uppercase">Lớp tối ưu dữ liệu - Không nhân bản tệp tin gốc</p>
          </div>
          <button
            onClick={() => setShowAdvisoryModal(true)}
            className="px-5 py-2.5 bg-[#EB0A1E] hover:bg-[#ff1529] text-xs font-bold rounded-xl text-white transition-all shadow-lg shadow-[#eb0a1e33] flex items-center justify-center gap-2 cursor-pointer shrink-0"
          >
            <Phone className="w-3.5 h-3.5" /> Liên hệ tư vấn ngay
          </button>
        </div>

        {/* Gallery Grid */}
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          {imagesToShow.map((img, idx) => (
            <div
              key={img.imageId || idx}
              onClick={() => setSelectedPhotoIndex(idx)}
              className="group relative aspect-video bg-neutral-900 border border-neutral-900 hover:border-neutral-800 rounded-2xl overflow-hidden cursor-pointer shadow-md hover:shadow-lg transition-all duration-300 flex flex-col justify-between"
            >
              {/* Image Frame */}
              <div className="relative w-full h-full overflow-hidden">
                <img
                  src={img.thumbnailUrl || img.imageUrl}
                  alt={img.title}
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                  loading="lazy"
                  referrerPolicy="no-referrer"
                />
                
                {/* Micro Hover Overlay */}
                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex items-center justify-center">
                  <span className="px-3 py-1.5 bg-neutral-900/90 text-white rounded-xl text-[10px] font-bold tracking-wider uppercase border border-neutral-800 flex items-center gap-1.5 scale-90 group-hover:scale-100 transition-transform duration-300">
                    <Eye className="w-3.5 h-3.5 text-[#EB0A1E]" /> Xem lớn
                  </span>
                </div>
              </div>

              {/* Detail footer of individual picture */}
              <div className="absolute bottom-0 left-0 right-0 p-2.5 bg-gradient-to-t from-black/90 via-black/40 to-transparent pointer-events-none">
                <p className="text-[10px] md:text-xs font-bold text-white truncate drop-shadow-sm">
                  {img.title || `Ảnh ${idx+1}`}
                </p>
              </div>
            </div>
          ))}
        </div>

        {/* Secondary helper info */}
        <div className="mt-12 text-center text-neutral-500 space-y-1.5">
          <p className="text-xs">Hình ảnh tham khảo từ Toyota Hà Đông.</p>
          <p className="text-[10px] font-mono">Bảo mật & lưu trữ bởi Toyota Hà Đông Photo Gallery.</p>
        </div>
      </main>

      {/* Elegant minimalist footer */}
      <footer className="border-t border-neutral-900 py-8 px-4 text-center text-neutral-600 bg-neutral-950 mt-16">
        <div className="max-w-6xl mx-auto space-y-1">
          <p className="text-xs">Hệ thống thông tin Toyota Hà Đông.</p>
          <p className="text-[10px]">Địa chỉ: Do Lộ, Yên Nghĩa, Hà Đông, Hà Nội</p>
        </div>
      </footer>

      {/* 1. Fullscreen Gallery Lightbox Component */}
      <AnimatePresence>
        {selectedPhotoIndex !== null && activePhoto && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-neutral-950 flex flex-col justify-between"
          >
            {/* Top Bar actions inside lightbox */}
            <div className="flex items-center justify-between p-4 bg-gradient-to-b from-black/80 to-transparent relative z-10">
              <div className="min-w-0 flex-1 pr-6">
                <p className="text-xs text-neutral-400 truncate">
                  {shareData?.title}
                </p>
                <h4 className="text-sm font-bold text-white truncate">
                  {activePhoto.title}
                </h4>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {downloadFeedback && (
                  <span className="text-[10px] text-emerald-400 font-bold bg-emerald-950/40 border border-emerald-900/30 rounded px-2 py-1 animate-pulse">
                    {downloadFeedback}
                  </span>
                )}
                <button
                  onClick={() => handleDownload(activePhoto, selectedPhotoIndex)}
                  disabled={isDownloading}
                  title="Tải ảnh gốc"
                  className={`p-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-neutral-200 transition-colors border border-neutral-800 cursor-pointer ${isDownloading ? 'opacity-50 cursor-not-allowed' : ''}`}
                >
                  <Download className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setSelectedPhotoIndex(null)}
                  className="p-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-neutral-200 transition-colors border border-neutral-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Middle Main Content Carousel */}
            <div className="flex-1 flex items-center justify-between px-4 relative">
              {/* Prev Trigger */}
              <button
                onClick={handlePrevPhoto}
                className="absolute left-4 p-3 rounded-full bg-neutral-900/60 hover:bg-neutral-800 border border-neutral-800 cursor-pointer transition-colors text-white z-10 shrink-0"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>

              {/* Main Image View */}
              <div className="h-full w-full flex items-center justify-center p-4">
                <img
                  src={activePhoto.imageUrl}
                  alt={activePhoto.title}
                  className="max-h-[75vh] max-w-full rounded-2xl object-contain shadow-2xl"
                  referrerPolicy="no-referrer"
                />
              </div>

              {/* Next Trigger */}
              <button
                onClick={handleNextPhoto}
                className="absolute right-4 p-3 rounded-full bg-neutral-900/60 hover:bg-neutral-800 border border-neutral-800 cursor-pointer transition-colors text-white z-10 shrink-0"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>

            {/* Bottom Bar Info / Thumbs List carousel */}
            <div className="p-4 bg-gradient-to-t from-black/80 to-transparent text-center space-y-3 relative z-10">
              <span className="text-[11px] font-mono text-neutral-400 bg-neutral-900/60 border border-neutral-800 px-3 py-1 rounded-full uppercase">
                {selectedPhotoIndex + 1} / {imagesToShow.length} ảnh
              </span>
              <p className="text-xs text-neutral-400">
                {activePhoto.vehicleName ? `${activePhoto.vehicleName} · ` : ''}
                {activePhoto.albumName || 'Toyota Hà Đông'}
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 2. Advisory Consultation Info Modal */}
      <AnimatePresence>
        {showAdvisoryModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 select-none">
            {/* Overlay backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowAdvisoryModal(false)}
              className="absolute inset-0 bg-black/75 backdrop-blur-sm cursor-pointer"
            />
            
            {/* Container Body */}
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              className="bg-neutral-900 border border-neutral-800 max-w-md w-full rounded-3xl p-6 relative z-10 shadow-2xl space-y-6"
            >
              {/* Header */}
              <div className="flex items-center justify-between pb-4 border-b border-neutral-800">
                <div className="space-y-0.5">
                  <h3 className="font-bold text-white text-base">Liên hệ Toyota Hà Đông</h3>
                  <p className="text-[10px] text-neutral-400 font-mono uppercase tracking-wider">Hỗ trợ tư vấn bán hàng & phụ kiện</p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAdvisoryModal(false)}
                  className="p-2 hover:bg-neutral-800 rounded-xl transition-all text-neutral-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Consultation Details */}
              <div className="space-y-4">
                {/* Advisor Contacts */}
                <div className="space-y-3">
                  {/* Telephone Link */}
                  <a
                    href={`tel:${consultantPhone ? consultantPhone.replace(/\s+/g, '') : '0981358999'}`}
                    className="flex items-center gap-4 p-3.5 rounded-2xl bg-[#EB0A1E]/10 border border-[#EB0A1E]/20 hover:border-[#EB0A1E]/40 transition-all text-left"
                  >
                    <div className="w-10 h-10 bg-[#EB0A1E] rounded-xl flex items-center justify-center font-bold text-white shadow-md select-none shrink-0">
                      <Phone className="w-5 h-5 shrink-0" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] text-[#EB0A1E] font-bold uppercase tracking-wider font-mono">
                        {consultantName ? `Tư vấn bán hàng: ${consultantName}` : 'Hotline Kinh Doanh'}
                      </p>
                      <p className="text-sm font-bold text-white font-mono mt-0.5">
                        {consultantPhone || '0981.358.999'}
                      </p>
                    </div>
                  </a>

                  {/* Zalo Link */}
                  <a
                    href={`https://zalo.me/${consultantPhone ? consultantPhone.replace(/\D/g, '') : '0981358999'}`}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-4 p-3.5 rounded-2xl bg-blue-950/20 border border-blue-900/30 hover:border-blue-900/50 transition-all text-left"
                  >
                    <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center font-bold text-white shadow-md select-none shrink-0">
                      <MessageSquare className="w-5 h-5 shrink-0" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] text-blue-400 font-bold uppercase tracking-wider font-mono">Chat Zalo Nhận Báo Giá</p>
                      <p className="text-sm font-bold text-white mt-0.5">
                        {consultantName ? `Nhắn tin cho ${consultantName}` : 'Mở cuộc trò chuyện Zalo'}
                      </p>
                    </div>
                  </a>
                </div>

                {/* Showroom Address */}
                <div className="p-3.5 rounded-2xl bg-neutral-950 border border-neutral-800 flex gap-3 text-left">
                  <MapPin className="w-5 h-5 text-neutral-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-neutral-300">Địa chỉ Showroom</p>
                    <p className="text-[11px] text-neutral-400 leading-relaxed">
                      Do Lộ, Yên Nghĩa, Hà Đông, Hà Nội (Gần bến xe Yên Nghĩa).
                    </p>
                  </div>
                </div>
              </div>

              {/* Bottom Advisory Info */}
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setShowAdvisoryModal(false)}
                  className="w-full py-3 bg-neutral-800 hover:bg-neutral-750 text-xs font-semibold rounded-xl text-neutral-200 transition-colors border border-neutral-700 cursor-pointer"
                >
                  Đóng cửa sổ
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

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
