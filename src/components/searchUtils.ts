import { Vehicle, Album, VehicleImage } from '../types';

/**
 * Chuẩn hóa text tìm kiếm:
 * - Chuyển sang chữ thường
 * - Loại bỏ dấu tiếng Việt (diacritics)
 * - Giữ lại chữ, số và dấu cách
 * - Thu gọn nhiều khoảng trắng liên tiếp thành 1 khoảng trắng
 * - Trim hai đầu
 */
export function normalizeSearchText(text: string): string {
  if (!text) return '';
  let str = text.toLowerCase();
  
  // Remove Vietnamese diacritics
  str = str.replace(/[àáạảãâầấậẩẫăằắặẳẵ]/g, "a");
  str = str.replace(/[èéẹẻẽêềếệểễ]/g, "e");
  str = str.replace(/[ìíịỉĩ]/g, "i");
  str = str.replace(/[òóọỏõôồốộổỗơờớợởỡ]/g, "o");
  str = str.replace(/[ùúụủũưừứựửữ]/g, "u");
  str = str.replace(/[ỳýỵỷỹ]/g, "y");
  str = str.replace(/đ/g, "d");
  
  // Replace anything that is not alphanumeric or spaces/tabs
  str = str.replace(/[^a-z0-9\s]/g, "");
  
  // Replace multiple whitespaces with single space
  str = str.replace(/\s+/g, " ");
  
  return str.trim();
}

/**
 * Tách chuỗi truy vấn thành danh sách các token (từ khóa) rời rạc
 */
export function tokenizeSearchQuery(query: string): string[] {
  const normalized = normalizeSearchText(query);
  if (!normalized) return [];
  return normalized.split(' ').filter(Boolean);
}

/**
 * Tính toán điểm phù hợp cho một bức ảnh (VehicleImage)
 * Trả về score > 0 nếu khớp tất cả các tokens trong query, ngược lại trả về 0.
 */
export function scoreImage(
  img: VehicleImage,
  query: string,
  queryTokens: string[],
  vehicle?: Vehicle,
  albumsList?: Album[]
): number {
  if (queryTokens.length === 0) return 0;

  // Xây dựng searchText tổng hợp
  const parts = [
    img.title || '',
    (img.tags || []).join(' '),
    img.color || '',
    img.version || '',
    img.note || ''
  ];

  if (vehicle) {
    parts.push(vehicle.name || '');
    parts.push(vehicle.category || '');
  }

  if (albumsList && albumsList.length > 0) {
    albumsList.forEach(al => {
      parts.push(al.name || '');
    });
  }

  if (img.catalogType === 'car_images') {
    parts.push('ảnh xe car images');
  } else if (img.catalogType === 'accessory_images') {
    parts.push('phụ kiện accessory images');
  }

  const searchTextNormalized = normalizeSearchText(parts.join(' '));

  // Kiểm tra xem searchText có chứa TẤT CẢ tokens của query hay không
  const matchesAll = queryTokens.every(tok => searchTextNormalized.includes(tok));
  if (!matchesAll) return 0;

  // Lấy cụm query chuẩn hóa đầy đủ
  const q = normalizeSearchText(query);
  let score = 0;

  // Nguyên cụm nằm trong Title: +100
  const normTitle = normalizeSearchText(img.title || '');
  if (normTitle.includes(q)) {
    score += 100;
  }

  // Khớp với Tên xe
  if (vehicle) {
    const normCarName = normalizeSearchText(vehicle.name);
    if (normCarName.includes(q)) {
      score += 50;
    } else if (queryTokens.some(tok => normCarName.includes(tok))) {
      score += 25;
    }
  }

  // Khớp với Album
  if (albumsList && albumsList.length > 0) {
    const normAlbums = albumsList.map(al => normalizeSearchText(al.name));
    const wholeAlbumMatch = normAlbums.some(aName => aName.includes(q));
    if (wholeAlbumMatch) {
      score += 40;
    } else {
      const anyTokenMatch = normAlbums.some(aName => queryTokens.some(tok => aName.includes(tok)));
      if (anyTokenMatch) {
        score += 20;
      }
    }
  }

  // Khớp với Tags
  if (img.tags && img.tags.length > 0) {
    const normTags = img.tags.map(t => normalizeSearchText(t));
    const wholeTagMatch = normTags.some(tName => tName.includes(q));
    if (wholeTagMatch) {
      score += 30;
    } else {
      const anyTagTokenMatch = normTags.some(tName => queryTokens.some(tok => tName.includes(tok)));
      if (anyTagTokenMatch) {
        score += 15;
      }
    }
  }

  // Khớp với Màu sắc
  if (img.color) {
    const normColor = normalizeSearchText(img.color);
    if (normColor.includes(q)) {
      score += 25;
    } else if (queryTokens.some(tok => normColor.includes(tok))) {
      score += 20;
    }
  }

  // Khớp tất cả tokens: +10
  score += 10;

  // Nếu có ảnh thật: +5
  if (img.imageUrl && !img.imageUrl.includes('placeholder') && !img.imageUrl.startsWith('data:')) {
    score += 5;
  }

  return score;
}

/**
 * Tính toán điểm phù hợp cho một Album
 * Trả về score > 0 nếu khớp tất cả tokens trong query, ngược lại trả về 0.
 */
export function scoreAlbum(
  album: Album,
  query: string,
  queryTokens: string[],
  vehicle?: Vehicle
): number {
  if (queryTokens.length === 0) return 0;

  const parts = [
    album.name || '',
    vehicle ? vehicle.name || '' : '',
    album.catalogType === 'car_images' ? 'ảnh xe car' : 'phụ kiện accessory'
  ];

  const searchTextNormalized = normalizeSearchText(parts.join(' '));

  const matchesAll = queryTokens.every(tok => searchTextNormalized.includes(tok));
  if (!matchesAll) return 0;

  const q = normalizeSearchText(query);
  let score = 0;

  // Tên album khớp nguyên cụm query: +80
  const normAlbumName = normalizeSearchText(album.name);
  if (normAlbumName.includes(q)) {
    score += 80;
  }

  // Tên dòng xe khớp nguyên cụm query: +50
  if (vehicle) {
    const normCarName = normalizeSearchText(vehicle.name);
    if (normCarName.includes(q)) {
      score += 50;
    }
  }

  score += 10;
  return score;
}

/**
 * Tính toán điểm phù hợp cho một Dòng xe (Vehicle)
 */
export function scoreVehicle(
  vehicle: Vehicle,
  query: string,
  queryTokens: string[]
): number {
  if (queryTokens.length === 0) return 0;

  const parts = [
    vehicle.name || '',
    vehicle.category || '',
    vehicle.description || ''
  ];

  const searchTextNormalized = normalizeSearchText(parts.join(' '));

  const matchesAll = queryTokens.every(tok => searchTextNormalized.includes(tok));
  if (!matchesAll) return 0;

  const q = normalizeSearchText(query);
  let score = 0;

  // Tên xe chứa cụm query: +80
  const normCarName = normalizeSearchText(vehicle.name);
  if (normCarName.includes(q)) {
    score += 80;
  }

  // Phân khúc chứa cụm query: +50
  const normCategory = normalizeSearchText(vehicle.category);
  if (normCategory.includes(q)) {
    score += 50;
  }

  score += 10;
  return score;
}
