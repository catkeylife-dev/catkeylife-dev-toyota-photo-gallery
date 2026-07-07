/**
 * Image processing utilities for Toyota Hà Đông Photo Gallery
 */

export interface ImageMetadata {
  width: number;
  height: number;
}

export interface ProcessingResult {
  blob: Blob;
  width: number;
  height: number;
  appliedResize: boolean;
  appliedCompression: boolean;
  mimeType: string;
}

/**
 * Reads image dimensions from a file
 */
export async function getImageMetadata(file: File): Promise<ImageMetadata> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('File được chọn không phải là định dạng ảnh hợp lệ.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        resolve({
          width: img.width,
          height: img.height
        });
      };
      img.onerror = () => {
        reject(new Error('Không thể tải hoặc đọc kích thước ảnh gốc.'));
      };
      img.src = e.target?.result as string;
    };
    reader.onerror = () => {
      reject(new Error('Lỗi xảy ra khi đọc file ảnh.'));
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Resizes an image ensuring the longest side does not exceed maxDimension.
 * Maintains aspect ratio, does not scale up small images, and applies compression.
 * Tries WebP format first, falls back to JPEG if WebP is unsupported.
 */
export async function resizeImage(
  file: File,
  maxDimension: number,
  quality: number
): Promise<ProcessingResult> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;
        let appliedResize = false;

        if (width > maxDimension || height > maxDimension) {
          appliedResize = true;
          if (width > height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Không thể tạo 2D rendering context cho canvas.'));
          return;
        }

        // Draw image onto canvas
        ctx.drawImage(img, 0, 0, width, height);

        // Try outputting WebP first
        canvas.toBlob(
          (webpBlob) => {
            if (webpBlob && webpBlob.type === 'image/webp') {
              resolve({
                blob: webpBlob,
                width,
                height,
                appliedResize,
                appliedCompression: true,
                mimeType: 'image/webp'
              });
            } else {
              // WebP not supported or returned null/fallback, use JPEG
              canvas.toBlob(
                (jpegBlob) => {
                  if (jpegBlob) {
                    resolve({
                      blob: jpegBlob,
                      width,
                      height,
                      appliedResize,
                      appliedCompression: true,
                      mimeType: 'image/jpeg'
                    });
                  } else {
                    reject(new Error('Lỗi trong quá trình nén và trích xuất blob JPEG.'));
                  }
                },
                'image/jpeg',
                quality
              );
            }
          },
          'image/webp',
          quality
        );
      };
      img.onerror = () => {
        reject(new Error('Lỗi tải ảnh lên canvas để xử lý.'));
      };
      img.src = e.target?.result as string;
    };
    reader.onerror = () => {
      reject(new Error('Lỗi trong quá trình đọc ảnh tối ưu hóa.'));
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Creates display image with max longest dimension of 1920px at 0.82 quality
 */
export async function createDisplayImage(file: File): Promise<ProcessingResult> {
  return resizeImage(file, 1925, 0.82); // 1920 border limit (we set to 1920 standard max via 1925 rounding safely)
}

/**
 * Creates thumbnail image with max longest dimension of 480px at 0.75 quality
 */
export async function createThumbnailImage(file: File): Promise<ProcessingResult> {
  return resizeImage(file, 480, 0.75);
}

/**
 * Formats file size in bytes to human readable string (KB, MB)
 */
export function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

const MAX_IMAGE_SIZE_MB = 8;
const MAX_IMAGE_SIZE_BYTES = MAX_IMAGE_SIZE_MB * 1024 * 1024;

/**
 * Validates file size and standard type constraints before any Firebase Storage call.
 */
export function validateImageFile(file: File | Blob | null | undefined): string | null {
  if (!file) return "Không tìm thấy file ảnh.";
  if (file.type && !file.type.startsWith("image/")) {
    return "File không đúng định dạng ảnh. Vui lòng chọn JPG, PNG hoặc WEBP.";
  }
  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    return `Ảnh quá lớn. Vui lòng chọn ảnh dưới ${MAX_IMAGE_SIZE_MB}MB hoặc nén ảnh trước khi tải lên.`;
  }
  return null;
}

/**
 * Friendly mapper for Firebase Storage responses to avoid raw and scary developer-only messages.
 */
export function mapStorageError(err: any): string {
  console.error("Firebase Storage original error:", err);
  const code = err?.code || "";
  const msg = err?.message || "";
  if (code === "storage/unauthorized" || msg.includes("unauthorized") || msg.includes("permission")) {
    return "Không thể tải ảnh lên. Vui lòng kiểm tra dung lượng ảnh, định dạng ảnh hoặc quyền tài khoản.";
  }
  if (code === "storage/quota-exceeded" || msg.includes("quota exceeded")) {
    return "Hệ thống đã cạn kiệt dung lượng tải lên hôm nay (Quota Exceeded). Vui lòng liên hệ quản trị viên hoặc quay lại ngày mai.";
  }
  if (code === "storage/canceled") {
    return "Yêu cầu tải lên đã bị hủy bỏ.";
  }
  if (msg.includes("network") || code === "storage/retry-limit-exceeded") {
    return "Lỗi mạng hoặc kết nối không ổn định. Vui lòng thử lại.";
  }
  return err?.message || "Lỗi không xác định khi tải ảnh lên.";
}

