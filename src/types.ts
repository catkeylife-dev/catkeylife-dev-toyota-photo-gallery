export type VehicleCategory = 'Sedan' | 'SUV' | 'MPV' | 'Bán tải';

export interface Vehicle {
  id: string;
  name: string;
  category: VehicleCategory;
  coverImageUrl: string;
  status: 'active' | 'inactive';
  displayOrder: number;
  priceRange: string;      // Thông tin hiển thị giúp UI sang trọng
  description: string;     // Mô tả mẫu xe
}

export interface Album {
  id: string;
  vehicleId?: string | null;
  vehicleName?: string | null;
  catalogType: 'car_images' | 'accessory_images';
  name: string;
  description: string;
  coverImageUrl: string;
  coverThumbnailUrl?: string;
  displayOrder: number;
  status: 'active' | 'inactive';
  scope?: 'global' | 'selected_vehicles' | 'vehicle';
  isGlobal?: boolean;
  vehicleIds?: string[];
  vehicleNames?: string[];
}

export interface VehicleImage {
  id: string;
  vehicleId: string;
  catalogType: 'car_images' | 'accessory_images';
  albumIds: string[]; // Một ảnh có thể thuộc nhiều album
  title: string;
  imageUrl: string;
  thumbnailUrl: string;
  tags: string[];
  color: string;
  version: string;
  note: string;
  status: 'approved' | 'pending' | 'inactive' | 'archived' | 'hidden';
  visibility: 'internal' | 'public';
  createdAt: string;
  updatedAt: string;
  storagePath?: string; // Lưu trữ đường dẫn Firebase Storage để kiểm soát xóa ảnh
  thumbnailStoragePath?: string; // Đường dẫn ảnh thumbnail trên Firebase Storage
  // Advanced metadata for quality check and optimization
  originalWidth?: number;
  originalHeight?: number;
  originalFileSize?: number;
  originalFileName?: string;
  originalMimeType?: string;
  displayWidth?: number;
  displayHeight?: number;
  displayFileSize?: number;
  displayMimeType?: string;
  thumbnailWidth?: number;
  thumbnailHeight?: number;
  thumbnailFileSize?: number;
  thumbnailMimeType?: string;
  compressionApplied?: boolean;
  resizeApplied?: boolean;
  uploadedAt?: string;
  isActive?: boolean;
  // Multi-vehicle accessory support properties
  applicableVehicleIds?: string[];
  applicableVehicleNames?: string[];
  applyToAllVehicles?: boolean;
  accessoryCategory?: string;
  type?: 'car_image' | 'accessory';
}

export type UserRole = 'admin' | 'edit' | 'user';
export type UserStatus = 'active' | 'inactive';

export interface UserProfile {
  id: string; // doc ID
  email: string;
  displayName: string;
  role: UserRole;
  status: UserStatus;
  isActive?: boolean;
  phone?: string; // Số điện thoại / Zalo để liên hệ tư vấn
  companyId?: string;
  companyCode?: string;
  companyName?: string;
  createdAt?: any;
  updatedAt?: any;
}

export interface Company {
  id: string;
  code: string;
  name: string;
  fullName: string;
  address: string;
  logoUrl: string;
  logoPath?: string;
  logoUpdatedAt?: any;
  hotline: string;
  zaloUrl: string;
  status: 'active' | 'inactive';
  displayOrder: number;
  createdAt?: any;
  updatedAt?: any;
}

export interface SharedCollectionImage {
  imageId: string;
  imageUrl: string;
  thumbnailUrl: string;
  title: string;
  vehicleId?: string | null;
  vehicleName: string;
  albumId?: string | null;
  albumName: string;
  type?: string;
  tags?: string[];
  displayOrder?: number;
}

export interface SharedCollection {
  shareId: string;
  title: string;
  vehicleId: string | null;
  vehicleName: string | null;
  albumId: string | null;
  albumName: string | null;
  imageIds: string[];
  images: SharedCollectionImage[];
  createdBy: string;
  createdByEmail: string;
  consultantName?: string;
  consultantPhone?: string;
  consultantEmail?: string;
  shareMode?: string;
  imageCount?: number;
  maxImageLimit?: number;
  companyId?: string;
  companyCode?: string;
  companyName?: string;
  companyFullName?: string;
  companyLogoUrl?: string;
  companyAddress?: string;
  companyHotline?: string;
  companyZaloUrl?: string;
  createdAt: any;
  expiresAt: any;
  isActive: boolean;
}

export const MAX_DIRECT_SHARE_IMAGES = 10;
export const MAX_DIRECT_SHARE_BYTES = 50 * 1024 * 1024;

