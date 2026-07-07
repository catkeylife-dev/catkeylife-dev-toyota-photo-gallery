import React, { useState, useEffect, useRef } from 'react';
import { 
  X, 
  Check, 
  Camera, 
  Trash2, 
  AlertCircle, 
  Loader2, 
  RefreshCw,
  AlertTriangle
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

interface ContinuousCameraCaptureProps {
  onComplete: (files: File[]) => void;
  onCancel: () => void;
  preferredFacingMode?: 'environment' | 'user';
}

interface CapturedPhotoItem {
  id: string;
  previewUrl: string;
  blob: Blob;
  fileName: string;
}

export default function ContinuousCameraCapture({
  onComplete,
  onCancel,
  preferredFacingMode = 'environment'
}: ContinuousCameraCaptureProps) {
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>(preferredFacingMode);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [capturedPhotos, setCapturedPhotos] = useState<CapturedPhotoItem[]>([]);
  const [isCapturing, setIsCapturing] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const [shutterFlash, setShutterFlash] = useState(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const singleCaptureInputRef = useRef<HTMLInputElement>(null);
  const libraryInputRef = useRef<HTMLInputElement>(null);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    
    const newItems: CapturedPhotoItem[] = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const previewUrl = URL.createObjectURL(file);
      const photoId = `captured-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
      newItems.push({
        id: photoId,
        previewUrl,
        blob: file,
        fileName: file.name || `continuous-fallback-${Date.now()}-${i + 1}.jpg`
      });
    }
    setCapturedPhotos((prev) => [...prev, ...newItems]);
    e.target.value = '';
  };

  // Lock body scroll when camera is open on mobile
  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, []);

  // Initialize and restart camera when facingMode changes
  useEffect(() => {
    let activeStream: MediaStream | null = null;

    async function startCamera() {
      setIsInitializing(true);
      setCameraError(null);

      // Stop previous streams first
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
      }

      // Try different resolution parameters sequentially for maximum support
      const constraintsList = [
        {
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1920, max: 3840 },
            height: { ideal: 1080, max: 2160 }
          },
          audio: false
        },
        {
          video: {
            facingMode: facingMode,
            width: { ideal: 1280 },
            height: { ideal: 720 }
          },
          audio: false
        },
        {
          video: { facingMode: facingMode },
          audio: false
        },
        {
          video: true,
          audio: false
        }
      ];

      let success = false;
      for (const constraints of constraintsList) {
        try {
          // Verify getUserMedia support
          if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            throw new Error('Trình duyệt của bạn không hỗ trợ API truy cập Camera (getUserMedia).');
          }

          const mediaStream = await navigator.mediaDevices.getUserMedia(constraints);
          activeStream = mediaStream;
          setStream(mediaStream);

          if (videoRef.current) {
            videoRef.current.srcObject = mediaStream;
          }
          success = true;
          break; // successfully connected!
        } catch (err: any) {
          console.warn('Thử cấu hình camera thất bại:', constraints, err);
        }
      }

      if (!success) {
        setCameraError(
          'Không thể truy cập camera. Vui lòng cấp quyền sử dụng camera cho trình duyệt, sử dụng HTTPS, hoặc quay lại chọn ảnh từ thư viện.'
        );
      }
      setIsInitializing(false);
    }

    startCamera();

    return () => {
      if (activeStream) {
        activeStream.getTracks().forEach((track) => track.stop());
      }
    };
  }, [facingMode]);

  // Handle capture of the current frame from the video tag
  const capturePhoto = async () => {
    if (!videoRef.current || !stream || isCapturing) return;

    setIsCapturing(true);
    // Flash effect
    setShutterFlash(true);
    setTimeout(() => setShutterFlash(false), 150);

    try {
      const video = videoRef.current;
      const canvas = canvasRef.current || document.createElement('canvas');
      
      // Keep actual high-res stream aspect ratio and dimensions
      const width = video.videoWidth || 1280;
      const height = video.videoHeight || 720;
      
      canvas.width = width;
      canvas.height = height;

      const context = canvas.getContext('2d');
      if (context) {
        // Draw the current video frame
        context.drawImage(video, 0, 0, width, height);

        // Export to blob
        canvas.toBlob(
          (blob) => {
            if (blob) {
              const photoId = `captured-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
              const fileName = `continuous-snap-${Date.now()}-${capturedPhotos.length + 1}.jpg`;
              const previewUrl = URL.createObjectURL(blob);

              setCapturedPhotos((prev) => [
                ...prev,
                {
                  id: photoId,
                  previewUrl,
                  blob,
                  fileName
                }
              ]);
            }
            setIsCapturing(false);
          },
          'image/jpeg',
          0.92 // high quality jpeg
        );
      } else {
        setIsCapturing(false);
      }
    } catch (err) {
      console.error('Lỗi khi chụp frame từ camera:', err);
      setIsCapturing(false);
    }
  };

  // Delete captured photo from staging array
  const deletePhoto = (idToDel: string) => {
    const item = capturedPhotos.find((p) => p.id === idToDel);
    if (item) {
      URL.revokeObjectURL(item.previewUrl);
    }
    setCapturedPhotos((prev) => prev.filter((p) => p.id !== idToDel));
  };

  // Flip facing direction
  const toggleFacingMode = () => {
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
  };

  // Finish capturing session and export all staging blobs as standard File items
  const handleFinish = () => {
    // Stop tracks
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
    }

    const files = capturedPhotos.map((item) => {
      return new File([item.blob], item.fileName, { type: 'image/jpeg' });
    });

    onComplete(files);

    // Clean up local preview allocations
    capturedPhotos.forEach((item) => {
      URL.revokeObjectURL(item.previewUrl);
    });
  };

  // Force shutdown camera and cancel
  const handleCancelClick = () => {
    if (capturedPhotos.length > 0) {
      setShowCancelConfirm(true);
    } else {
      shutdownAndCancel();
    }
  };

  const shutdownAndCancel = () => {
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
    }
    // Revoke all preview object URLs
    capturedPhotos.forEach((item) => {
      URL.revokeObjectURL(item.previewUrl);
    });
    onCancel();
  };

  return (
    <div className="fixed inset-0 bg-black z-[9999] flex flex-col justify-between overflow-hidden font-sans select-none">
      
      {/* SHUTTER SNAP FLASH BLINK EFFECT */}
      <AnimatePresence>
        {shutterFlash && (
          <motion.div 
            initial={{ opacity: 0.95 }}
            animate={{ opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="absolute inset-0 bg-white z-[10000] pointer-events-none"
          />
        )}
      </AnimatePresence>

      {/* HEADER BAR */}
      <div className="bg-gradient-to-b from-black/80 to-transparent p-4 flex items-center justify-between z-10">
        <div className="flex items-center gap-2">
          <div className="w-2.5 h-2.5 bg-red-500 rounded-full animate-pulse" />
          <span className="text-white font-extrabold text-xs tracking-wider uppercase">Chế độ chụp liên tiếp</span>
        </div>

        {/* Dynamic Photo Count */}
        <div className="px-3 py-1 bg-[#EB0A1E]/90 text-white rounded-full text-xs font-bold font-mono tracking-widest shadow-lg">
          ĐÃ CHỤP: {capturedPhotos.length} ẢNH
        </div>

        {/* Right Toggle/Close */}
        <div className="flex items-center gap-2.5">
          {!cameraError && !isInitializing && (
            <button
              type="button"
              onClick={toggleFacingMode}
              className="p-2.5 bg-neutral-900/80 hover:bg-neutral-800 text-white rounded-xl transition-all cursor-pointer active:scale-95 border border-neutral-800"
              title="Đổi camera trước/sau"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={handleCancelClick}
            className="p-2.5 bg-neutral-900/80 hover:bg-[#EB0A1E] text-white rounded-xl transition-all cursor-pointer active:scale-95 border border-neutral-800"
            title="Hủy bỏ"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* MAIN SCREEN AREA */}
      <div className="flex-1 relative flex items-center justify-center bg-neutral-950 overflow-hidden">
        {isInitializing && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-neutral-950 text-neutral-400 z-20">
            <Loader2 className="w-8 h-8 text-[#EB0A1E] animate-spin" />
            <p className="text-xs font-medium tracking-wide">Đang khởi tạo camera...</p>
          </div>
        )}

        {cameraError ? (
          <div className="p-6 max-w-sm text-center space-y-5 bg-neutral-900 border border-neutral-800 rounded-2xl mx-4 z-20 shadow-2xl font-sans">
            <div className="w-12 h-12 bg-amber-500/10 border border-amber-500/20 rounded-full flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6 text-amber-500" />
            </div>

            <div className="space-y-2">
              <h5 className="text-white text-xs font-extrabold tracking-wide uppercase font-sans">
                Không thể mở camera trực tiếp trong môi trường hiện tại.
              </h5>
              <p className="text-[11px] text-neutral-400 leading-relaxed font-sans">
                Bạn có thể dùng Chụp 1 ảnh hoặc Chọn từ thư viện để tiếp tục upload.
              </p>
            </div>

            {/* AI Studio Iframe Preview Assist Notice */}
            {(window.self !== window.top || window.location.hostname.includes('asia-southeast1.run.app') || window.location.hostname.includes('ai.studio')) && (
              <div className="p-3 bg-blue-950/15 border border-blue-500/15 rounded-xl text-[10px] text-blue-300 font-sans leading-relaxed text-left flex items-start gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 text-blue-400 shrink-0 mt-0.5" />
                <span>
                  Chế độ chụp liên tiếp có thể hoạt động ổn hơn khi app chạy trên link Firebase Hosting chính thức.
                </span>
              </div>
            )}

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => singleCaptureInputRef.current?.click()}
                className="w-full h-11 bg-white hover:bg-neutral-100 text-neutral-950 text-xs font-bold rounded-xl cursor-pointer flex items-center justify-center gap-2 active:scale-95 transition-all font-sans"
              >
                <Camera className="w-4 h-4 text-[#EB0A1E]" />
                <span>Chụp 1 ảnh</span>
              </button>

              <button
                type="button"
                onClick={() => libraryInputRef.current?.click()}
                className="w-full h-11 bg-neutral-800 hover:bg-neutral-750 text-white text-xs font-bold rounded-xl cursor-pointer flex items-center justify-center gap-2 active:scale-95 transition-all border border-neutral-700 font-sans"
              >
                <Check className="w-4 h-4 text-emerald-500" />
                <span>Chọn từ thư viện</span>
              </button>

              <button
                type="button"
                onClick={shutdownAndCancel}
                className="w-full h-11 bg-neutral-900 hover:bg-neutral-850 text-neutral-400 hover:text-white text-xs font-bold rounded-xl cursor-pointer flex items-center justify-center gap-2 active:scale-95 transition-all border border-neutral-800 font-sans"
              >
                <span>Quay lại</span>
              </button>
            </div>

            <div className="pt-2 border-t border-neutral-800 flex justify-center">
              <button
                type="button"
                onClick={() => {
                  setCameraError(null);
                  setIsInitializing(true);
                  setFacingMode(prev => prev === 'environment' ? 'user' : 'environment');
                }}
                className="text-[10px] text-neutral-450 hover:text-white underline font-semibold flex items-center gap-1 cursor-pointer font-sans"
              >
                <RefreshCw className="w-3 h-3" /> Thử lại camera / Cài đặt lại
              </button>
            </div>
          </div>
        ) : (
          /* LIVE VIDEO COMPONENT */
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="w-full h-full object-cover md:object-contain bg-black"
          />
        )}

        {/* Warning if captured photo number exceeds 50 */}
        {capturedPhotos.length >= 50 && (
          <div className="absolute top-2 left-1/2 -translate-x-1/2 bg-amber-500/90 text-neutral-950 px-3 py-1.5 rounded-xl text-[10px] font-bold shadow-lg z-30 flex items-center gap-1.5 animate-bounce">
            <AlertCircle className="w-3.5 h-3.5" />
            <span>Đã chụp khá nhiều ảnh, hãy cân nhắc "Hoàn tất" để lưu trữ tránh tốn bộ nhớ!</span>
          </div>
        )}
      </div>

      {/* BOTTOM CONTROL & THUMBNAIL BAR */}
      <div className="bg-gradient-to-t from-black/95 via-black/90 to-black/60 pt-4 pb-safe pb-[calc(1.2rem+env(safe-area-inset-bottom,0px))] px-4 space-y-4 z-10 shrink-0 border-t border-neutral-900">
        
        {/* HORIZONTAL THUMBNAILS GALLERY OF SNAPSHOTS */}
        {capturedPhotos.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[10px] text-neutral-400 font-bold px-1">
              <span>ĐÃ CHỤP XONG ({capturedPhotos.length})</span>
              <span className="text-neutral-500 font-mono">Nhấn biểu tượng Thùng rác để bỏ ảnh chụp lỗi</span>
            </div>
            <div className="flex gap-2 overflow-x-auto py-1 scrollbar-none snap-x select-none">
              {capturedPhotos.map((item, index) => (
                <div 
                  key={item.id} 
                  className="relative w-16 h-16 rounded-xl border border-neutral-800 bg-neutral-900 shrink-0 snap-end group overflow-hidden"
                >
                  <img 
                    src={item.previewUrl} 
                    alt={`Preview Snap ${index + 1}`} 
                    className="w-full h-full object-cover" 
                  />
                  <span className="absolute bottom-1 left-1 bg-black/75 text-white text-[9px] font-black px-1 rounded font-mono">
                    #{index + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => deletePhoto(item.id)}
                    className="absolute top-1 right-1 bg-black/80 hover:bg-[#EB0A1E] text-white p-1 rounded-lg transition-all cursor-pointer shadow-md"
                    title="Xóa ảnh"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* THREE CORE BUTTONS: CANCEL, PHOTO SHUTTER, DONE */}
        <div className="flex items-center justify-between gap-6 max-w-sm mx-auto">
          {/* 1. Reset / Return button */}
          <button
            type="button"
            onClick={handleCancelClick}
            className="flex-1 min-h-[44px] bg-neutral-900 border border-neutral-800 hover:bg-neutral-800 text-neutral-300 hover:text-white rounded-2xl flex items-center justify-center transition-all cursor-pointer font-bold text-xs"
          >
            Hủy bỏ
          </button>

          {/* 2. MASSIVE MAIN CAPTURE SHUTTER */}
          <button
            type="button"
            disabled={isInitializing || !!cameraError || isCapturing}
            onClick={capturePhoto}
            className="w-18 h-18 rounded-full bg-white flex items-center justify-center relative shadow-[0_0_20px_rgba(255,255,255,0.4)] hover:scale-105 active:scale-95 disabled:scale-100 disabled:opacity-45 cursor-pointer select-none border-4 border-neutral-950 shrink-0 transition-transform"
          >
            <div className="w-14 h-14 rounded-full border-2 border-neutral-900 bg-neutral-100 flex items-center justify-center">
              <Camera className="w-7 h-7 text-[#EB0A1E]" />
            </div>
          </button>

          {/* 3. DONE HOÀN TẤT */}
          <button
            type="button"
            onClick={handleFinish}
            disabled={capturedPhotos.length === 0}
            className="flex-1 min-h-[44px] bg-gradient-to-r from-[#EB0A1E] to-red-700 hover:scale-[1.01] hover:brightness-110 active:scale-[0.98] text-white rounded-2xl flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:bg-neutral-900 disabled:from-neutral-900 disabled:to-neutral-900 disabled:border disabled:border-neutral-800 disabled:text-neutral-550 font-black text-xs shadow-md"
          >
            <Check className="w-4 h-4" />
            <span>Xong ({capturedPhotos.length})</span>
          </button>
        </div>
      </div>

      {/* DISCARD CONFIRMATION MODAL OVERLAY */}
      <AnimatePresence>
        {showCancelConfirm && (
          <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[11000] flex items-center justify-center p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-neutral-900 border border-neutral-800 rounded-2xl max-w-sm w-full p-6 text-center space-y-4"
            >
              <div className="w-12 h-12 bg-amber-955/40 border border-amber-900/50 rounded-full flex items-center justify-center mx-auto">
                <AlertCircle className="w-6 h-6 text-amber-500 animate-pulse" />
              </div>
              <div className="space-y-1">
                <h4 className="text-white font-bold text-sm">Hủy bỏ các ảnh vừa chụp?</h4>
                <p className="text-[11px] text-neutral-400 leading-relaxed">
                  Bạn đã chụp được <strong className="text-white">{capturedPhotos.length} ảnh</strong>. Nếu rời đi bây giờ, toàn bộ nỗ lực này sẽ bị xóa khỏi bộ lưu tạm.
                </p>
              </div>
              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCancelConfirm(false)}
                  className="flex-1 py-2.5 rounded-xl bg-neutral-800 text-neutral-300 font-bold hover:text-white transition-all cursor-pointer text-xs"
                >
                  Tiếp tục chụp
                </button>
                <button
                  type="button"
                  onClick={shutdownAndCancel}
                  className="flex-1 py-2.5 rounded-xl bg-[#EB0A1E] text-white font-bold hover:bg-rose-600 transition-all cursor-pointer text-xs shadow-md"
                >
                  Xác nhận Hủy
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* HIDDEN FALLBACK INPUTS */}
      <input
        type="file"
        ref={singleCaptureInputRef}
        accept="image/*"
        capture="environment"
        onChange={handleFileUpload}
        className="hidden"
        style={{ display: 'none' }}
      />
      <input
        type="file"
        ref={libraryInputRef}
        accept="image/*"
        multiple
        onChange={handleFileUpload}
        className="hidden"
        style={{ display: 'none' }}
      />

    </div>
  );
}
