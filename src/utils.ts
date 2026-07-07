import { VehicleImage } from './types';

// Helper to remove Vietnamese diacritics
export function removeDiacritics(str: string): string {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .replace(/[^a-zA-Z0-9\s-_]/g, " ")
    .trim();
}

// Helper to sanitize file names
export function sanitize(str: string): string {
  return removeDiacritics(str)
    .toLowerCase()
    .replace(/[\s\-_]+/g, "-");
}

/**
 * Robustly fetches an image from Firebase Storage (or any URL) and converts it to a File on the browser.
 * 
 * @param image The image object containing various URL references
 * @param index Optional counter index for the image in album/car
 * @param companyCode Optional dealer code (e.g., 'thd' for Toyota Hà Đông)
 * @param vehicleName Optional vehicle model name
 * @param albumName Optional album name
 */
export async function fetchImageAsFile(
  image: any,
  index?: number,
  companyCode?: string,
  vehicleName?: string,
  albumName?: string
): Promise<File> {
  const imageId = image?.id || 'unknown_image_id';
  
  // 1. URL Selection Priority
  const selectedUrl = image?.uhdUrl || image?.originalUrl || image?.imageUrl || image?.url || image?.downloadURL || image?.thumbnailUrl;

  if (!selectedUrl) {
    const error = new Error("URL ảnh không tồn tại: Không tìm thấy trường liên kết ảnh nào hợp lệ.");
    console.error("FETCH IMAGE AS FILE FAILED", {
      imageId,
      selectedUrl: null,
      responseStatus: null,
      errorName: "URL ảnh không tồn tại",
      errorMessage: error.message,
      error
    });
    throw error;
  }

  let response: Response;
  // 2. Fetch with GET and CORS
  try {
    response = await fetch(selectedUrl, { method: 'GET', mode: 'cors' });
  } catch (error: any) {
    // If we're unable to fetch, it is most likely a CORS error (origin blocked) or Network Disconnect
    const isTypeError = error instanceof TypeError;
    const errorName = isTypeError ? "CORS" : "NetworkError";
    const errorMessage = isTypeError 
      ? "Lỗi CORS: Trình duyệt bị chặn tải tệp trực tiếp từ Firebase Storage origin do thiếu cấu hình Access-Control-Allow-Origin."
      : (error?.message || String(error));

    console.error("FETCH IMAGE AS FILE FAILED", {
      imageId,
      selectedUrl,
      responseStatus: null,
      errorName,
      errorMessage,
      error
    });
    throw new Error(errorMessage);
  }

  // 3. Check response status (HTTP 403, 404, etc.)
  if (!response.ok) {
    const status = response.status;
    let errorName = `HTTP ${status}`;
    let errorMessage = `Lỗi phản hồi máy chủ: Nhận mã trạng thái HTTP ${status}`;

    if (status === 403) {
      errorName = "HTTP 403/404";
      errorMessage = "HTTP 403: Không có quyền truy cập ảnh (Forbidden/Access Denied). Vui lòng cấu hình bảo mật Storage.";
    } else if (status === 404) {
      errorName = "HTTP 403/404";
      errorMessage = "HTTP 404: Tệp hình ảnh không tồn tại trên Storage bucket.";
    }

    const error = new Error(errorMessage);
    console.error("FETCH IMAGE AS FILE FAILED", {
      imageId,
      selectedUrl,
      responseStatus: status,
      errorName,
      errorMessage,
      error
    });
    throw error;
  }

  // 4. Convert response to Blob
  let blob: Blob;
  try {
    blob = await response.blob();
  } catch (error: any) {
    const errorName = "Không chuyển được Blob";
    const errorMessage = "Lỗi xử lý luồng dữ liệu nhị phân: Không thể đọc phản hồi thành đối tượng Blob.";
    console.error("FETCH IMAGE AS FILE FAILED", {
      imageId,
      selectedUrl,
      responseStatus: response.status,
      errorName,
      errorMessage,
      error
    });
    throw new Error(errorMessage);
  }

  // 5. Determine correct MIME type
  let mimeType = blob.type || 'image/jpeg';
  if (mimeType === 'application/octet-stream' || !mimeType) {
    if (selectedUrl.toLowerCase().includes('.png')) {
      mimeType = 'image/png';
    } else if (selectedUrl.toLowerCase().includes('.webp')) {
      mimeType = 'image/webp';
    } else {
      mimeType = 'image/jpeg';
    }
  }

  // 6. Name normalization: {companyCode}-{vehicleName}-{albumName}-{index}.jpg
  // Example: thd-toyota-hilux-ngoai-that-01.jpg
  const fallbackCompanyCode = companyCode ? companyCode : 'thd';
  const compCode = sanitize(fallbackCompanyCode);
  const cleanCar = vehicleName ? sanitize(vehicleName) : '';
  const cleanAlbum = albumName ? sanitize(albumName) : '';
  const indexStr = index !== undefined ? String(index).padStart(2, '0') : '01';

  let fileName = '';
  if (!cleanCar && !cleanAlbum) {
    fileName = `${compCode}-photo-${indexStr}.jpg`;
  } else {
    fileName = [compCode, cleanCar, cleanAlbum, indexStr].filter(Boolean).join('-');
    // Replace duplicate hyphens
    fileName = fileName.replace(/-+/g, '-');
    fileName = `${fileName}.jpg`;
  }

  // 7. Create File from Blob
  try {
    const file = new File([blob], fileName, { type: mimeType });
    return file;
  } catch (error: any) {
    const errorName = "Trình duyệt không hỗ trợ";
    const errorMessage = "Trình duyệt hiện tại không hỗ trợ hàm khởi tạo File object mới từ Blob dữ liệu.";
    console.error("FETCH IMAGE AS FILE FAILED", {
      imageId,
      selectedUrl,
      responseStatus: response.status,
      errorName,
      errorMessage,
      error
    });
    throw new Error(errorMessage);
  }
}
