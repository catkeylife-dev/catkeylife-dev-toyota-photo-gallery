import { initializeApp } from "firebase/app";
import { 
  getFirestore, 
  doc, 
  setDoc, 
  getDoc,
  updateDoc,
  serverTimestamp,
  collection,
  getDocs,
  query,
  where,
  orderBy,
  deleteDoc
} from "firebase/firestore";
import { getStorage, ref, uploadBytes, getDownloadURL, deleteObject } from "firebase/storage";
import { 
  getAuth,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  sendPasswordResetEmail
} from "firebase/auth";
import { getFunctions } from "firebase/functions";
import { vehicles as fallbackVehicles, albums as fallbackAlbums, images as fallbackImages } from "./data";
import { Vehicle, Album, VehicleImage, VehicleCategory, SharedCollection, SharedCollectionImage, Company, UserProfile, UserRole, UserStatus } from "./types";
import firebaseConfig from "../firebase-applet-config.json";
export { firebaseConfig };

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Initialize Firestore
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

// Initialize Storage
export const storage = getStorage(app);

// Initialize Auth
export const auth = getAuth(app);

// Initialize Functions
export const functions = getFunctions(app);

export function emailToUserDocId(email: string): string {
  if (!email) return "";
  return email.trim().toLowerCase();
}

// Lookups for local fallbacks to ensure amazing layout aesthetics even when fields are empty in Firebase
const fallbackVehicleMap = new Map<string, Vehicle>(
  fallbackVehicles.map(v => [v.id, v])
);

const fallbackAlbumMap = new Map<string, Album>(
  fallbackAlbums.map(a => [a.id, a])
);

const fallbackImageMap = new Map<string, VehicleImage>(
  fallbackImages.map(img => [img.id, img])
);

// Fallback high-quality covers based on album description or name
const uiCovers: Record<string, string> = {
  "ngoại thất": 'https://images.unsplash.com/photo-1605559424843-9e4c228bf1c2?q=80&w=400&auto=format&fit=crop',
  "nội thất": 'https://images.unsplash.com/photo-1563720223185-11003d516935?q=80&w=400&auto=format&fit=crop',
  "màu trắng": 'https://images.unsplash.com/photo-1549399542-7e3f8b79c341?q=80&w=400&auto=format&fit=crop',
  "màu đen": 'https://images.unsplash.com/photo-1503376780353-7e6692767b70?q=80&w=400&auto=format&fit=crop',
  "màu đỏ": 'https://images.unsplash.com/photo-1580273916550-e323be2ae537?q=80&w=400&auto=format&fit=crop',
  "khoang lái": 'https://images.unsplash.com/photo-1617814076367-b759c7d7e738?q=80&w=400&auto=format&fit=crop',
  "hàng ghế sau": 'https://images.unsplash.com/photo-1583121274602-3e2820c69888?q=80&w=400&auto=format&fit=crop',
  "ảnh bàn giao": 'https://images.unsplash.com/photo-1517524206127-48bbd363f3d7?q=80&w=400&auto=format&fit=crop',
  
  "ghế da": 'https://images.unsplash.com/photo-1563720223185-11003d516935?q=80&w=400&auto=format&fit=crop',
  "camera hành trình": 'https://images.unsplash.com/photo-1508962914676-134849a727f0?q=80&w=400&auto=format&fit=crop',
  "thảm sàn": 'https://images.unsplash.com/photo-1600706432502-75a0e2b3b994?q=80&w=400&auto=format&fit=crop',
  "phim cách nhiệt": 'https://images.unsplash.com/photo-1507136566006-cfc505b114fc?q=80&w=400&auto=format&fit=crop',
  "bậc bước chân": 'https://images.unsplash.com/photo-1616422285623-13ff0162193c?q=80&w=400&auto=format&fit=crop',
  "tay nắm cửa": 'https://images.unsplash.com/photo-1511919884226-fd3cad34687c?q=80&w=400&auto=format&fit=crop',
  "cốp điện": 'https://images.unsplash.com/photo-1603584173870-7f23fdae1b7a?q=80&w=400&auto=format&fit=crop',
  "camera 360": 'https://images.unsplash.com/photo-1516035069371-29a1b244cc32?q=80&w=400&auto=format&fit=crop'
};

function getFallbackImageUrl(id: string, tags: string[], title: string): string {
  const normTitle = title.toLowerCase();
  const lowerTags = tags.map(t => t.toLowerCase());
  
  if (id.includes("exterior") || lowerTags.includes("ngoại thất") || normTitle.includes("ngoại thất")) {
    return 'https://images.unsplash.com/photo-1605559424843-9e4c228bf1c2?q=80&w=800&auto=format&fit=crop';
  }
  if (id.includes("interior") || lowerTags.includes("nội thất") || normTitle.includes("nội thất")) {
    return 'https://images.unsplash.com/photo-1563720223185-11003d516935?q=80&w=800&auto=format&fit=crop';
  }
  if (id.includes("cockpit") || lowerTags.includes("khoang lái") || normTitle.includes("khoang lái")) {
    return 'https://images.unsplash.com/photo-1617814076367-b759c7d7e738?q=80&w=800&auto=format&fit=crop';
  }
  if (id.includes("rear") || lowerTags.includes("hàng ghế sau") || normTitle.includes("hàng ghế sau")) {
    return 'https://images.unsplash.com/photo-1583121274602-3e2820c69888?q=80&w=800&auto=format&fit=crop';
  }
  if (id.includes("dashcam") || lowerTags.includes("camera hành trình") || normTitle.includes("camera hành trình")) {
    return 'https://images.unsplash.com/photo-1508962914676-134849a727f0?q=80&w=800&auto=format&fit=crop';
  }
  
  for (const key of Object.keys(uiCovers)) {
    if (lowerTags.includes(key) || normTitle.includes(key) || id.includes(key)) {
      return uiCovers[key];
    }
  }

  return 'https://images.unsplash.com/photo-1549399542-7e3f8b79c341?q=80&w=800&auto=format&fit=crop';
}

export function mapVehicle(id: string, data: any): Vehicle {
  const fallback = fallbackVehicleMap.get(id);
  return {
    id,
    name: data.name || fallback?.name || "Toyota Vehicle",
    category: (data.category || fallback?.category || "SUV") as VehicleCategory,
    coverImageUrl: data.coverImageUrl || fallback?.coverImageUrl || "https://images.unsplash.com/photo-1549399542-7e3f8b79c341?q=80&w=1200&auto=format&fit=crop",
    status: (data.status || fallback?.status || "active") as "active" | "inactive",
    displayOrder: typeof data.displayOrder === "number" ? data.displayOrder : (fallback?.displayOrder ?? 99),
    priceRange: data.priceRange || fallback?.priceRange || "Xem báo giá tại đại lý",
    description: data.description || fallback?.description || "Liên hệ đại lý để nhận tư vấn đầy đủ và chính sách giá mới."
  };
}

export function mapAlbum(id: string, data: any): Album {
  const fallback = fallbackAlbumMap.get(id);
  
  const parsedName = 
    data.name || 
    data.displayName || 
    data.title || 
    data.slug || 
    fallback?.name || 
    (fallback as any)?.displayName || 
    (fallback as any)?.title || 
    (fallback as any)?.slug || 
    "Album chưa đặt tên";

  const rawType = data.albumType || data.type || data.catalogType || fallback?.catalogType || "car_images";
  const catalogType: 'car_images' | 'accessory_images' =
    (rawType === "accessory" || rawType === "accessories" || rawType === "accessory_images")
      ? "accessory_images"
      : "car_images";

  // YÊU CẦU 7: Chuẩn hóa logic scope
  let scopeVal: 'global' | 'selected_vehicles' | 'vehicle' = data.scope || "";
  if (!scopeVal) {
    if (data.isGlobal === true) {
      scopeVal = "global";
    } else if (data.vehicleId || data.carModelId) {
      scopeVal = "vehicle";
    } else if (data.vehicleIds && data.vehicleIds.length > 0) {
      scopeVal = "selected_vehicles";
    } else {
      scopeVal = "global";
    }
  }

  // YÊU CẦU 7: Chuẩn hóa vehicleId, vehicleIds
  let normalizedVehicleId = data.vehicleId || data.carModelId || "";
  let normalizedVehicleIds: string[] = Array.isArray(data.vehicleIds) ? [...data.vehicleIds] : [];

  if (normalizedVehicleId && !normalizedVehicleIds.includes(normalizedVehicleId)) {
    normalizedVehicleIds.unshift(normalizedVehicleId);
  }

  if (normalizedVehicleIds.length > 0 && !normalizedVehicleId && scopeVal === 'vehicle') {
    normalizedVehicleId = normalizedVehicleIds[0];
  }

  if (!normalizedVehicleId && fallback?.vehicleId) {
    normalizedVehicleId = fallback.vehicleId;
    if (!normalizedVehicleIds.includes(normalizedVehicleId)) {
      normalizedVehicleIds.unshift(normalizedVehicleId);
    }
  }

  // YÊU CẦU 7: Chuẩn hóa vehicleName, vehicleNames
  let normalizedVehicleName = data.vehicleName || data.carModelName || "";
  let normalizedVehicleNames: string[] = Array.isArray(data.vehicleNames) ? [...data.vehicleNames] : [];

  if (!normalizedVehicleName && normalizedVehicleNames.length > 0) {
    normalizedVehicleName = normalizedVehicleNames[0];
  }

  if (normalizedVehicleName && normalizedVehicleNames.length === 0) {
    normalizedVehicleNames = [normalizedVehicleName];
  }

  if (!normalizedVehicleName && fallback?.vehicleName) {
    normalizedVehicleName = fallback.vehicleName;
    if (normalizedVehicleNames.length === 0) {
      normalizedVehicleNames = [normalizedVehicleName];
    }
  }

  // Derive default coverImageUrl if empty
  let coverUrl = data.coverImageUrl || fallback?.coverImageUrl;
  if (!coverUrl) {
    const nameLower = parsedName.toLowerCase();
    coverUrl = uiCovers[nameLower] || "https://images.unsplash.com/photo-1549399542-7e3f8b79c341?q=80&w=400&auto=format&fit=crop";
  }

  const isGlobalVal = typeof data.isGlobal === "boolean" ? data.isGlobal : (scopeVal === 'global');

  return {
    id,
    vehicleId: normalizedVehicleId || null,
    vehicleName: normalizedVehicleName || null,
    catalogType,
    name: parsedName,
    description: data.description || fallback?.description || `Album ${parsedName}`,
    coverImageUrl: coverUrl,
    coverThumbnailUrl: data.coverThumbnailUrl || coverUrl,
    displayOrder: typeof data.displayOrder === "number" ? data.displayOrder : (fallback?.displayOrder ?? 99),
    status: (data.status || fallback?.status || "active") as "active" | "inactive",
    scope: scopeVal,
    isGlobal: isGlobalVal,
    vehicleIds: normalizedVehicleIds,
    vehicleNames: normalizedVehicleNames
  };
}

export function mapImage(id: string, data: any): VehicleImage {
  const fallback = fallbackImageMap.get(id);
  
  let imageUrl = data.imageUrl || fallback?.imageUrl;
  if (!imageUrl) {
    imageUrl = getFallbackImageUrl(id, data.tags || [], data.title || "");
  }

  let thumbnailUrl = data.thumbnailUrl || fallback?.thumbnailUrl || imageUrl;

  let createdAtStr = new Date().toISOString();
  if (data.createdAt && typeof data.createdAt.toDate === "function") {
    createdAtStr = data.createdAt.toDate().toISOString();
  } else if (data.createdAt) {
    createdAtStr = String(data.createdAt);
  } else if (fallback?.createdAt) {
    createdAtStr = fallback.createdAt;
  }

  let updatedAtStr = createdAtStr;
  if (data.updatedAt && typeof data.updatedAt.toDate === "function") {
    updatedAtStr = data.updatedAt.toDate().toISOString();
  } else if (data.updatedAt) {
    updatedAtStr = String(data.updatedAt);
  } else if (fallback?.updatedAt) {
    updatedAtStr = fallback.updatedAt;
  }

  let uploadedAtStr = createdAtStr;
  if (data.uploadedAt && typeof data.uploadedAt.toDate === "function") {
    uploadedAtStr = data.uploadedAt.toDate().toISOString();
  } else if (data.uploadedAt) {
    uploadedAtStr = String(data.uploadedAt);
  } else if (fallback?.uploadedAt) {
    uploadedAtStr = fallback.uploadedAt;
  }

  const isActive = data.isActive !== undefined ? Boolean(data.isActive) : true;

  return {
    id,
    vehicleId: data.vehicleId || fallback?.vehicleId || "",
    catalogType: (data.catalogType || fallback?.catalogType || "car_images") as "car_images" | "accessory_images",
    albumIds: Array.isArray(data.albumIds) ? data.albumIds : (fallback?.albumIds || []),
    title: data.title || fallback?.title || "Toyota Standard Image",
    imageUrl,
    thumbnailUrl,
    tags: Array.isArray(data.tags) ? data.tags : (fallback?.tags || []),
    color: data.color || fallback?.color || "",
    version: data.version || fallback?.version || "",
    note: data.note || fallback?.note || "Ảnh tư vấn kỹ thuật nội bộ.",
    status: (data.status || fallback?.status || "approved") as "approved" | "pending",
    visibility: (data.visibility || fallback?.visibility || "internal") as "internal" | "public",
    createdAt: createdAtStr,
    updatedAt: updatedAtStr,
    uploadedAt: uploadedAtStr,
    isActive,
    storagePath: data.storagePath || fallback?.storagePath || "",
    thumbnailStoragePath: data.thumbnailStoragePath || fallback?.thumbnailStoragePath || "",
    applicableVehicleIds: Array.isArray(data.applicableVehicleIds) ? data.applicableVehicleIds : [],
    applicableVehicleNames: Array.isArray(data.applicableVehicleNames) ? data.applicableVehicleNames : [],
    applyToAllVehicles: data.applyToAllVehicles !== undefined ? Boolean(data.applyToAllVehicles) : false,
    accessoryCategory: data.accessoryCategory || "",
    type: data.type || (data.catalogType === 'accessory_images' ? 'accessory' : 'car_image')
  };
}

// Security error formatting conforming to system requirements
export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
  }
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {},
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function toVietnameseSlug(text: string): string {
  let str = text.toLowerCase();
  
  // Convert accented Vietnamese characters to ASCII
  str = str.replace(/[àáạảãâầấậẩẫăằắặẳẵ]/g, "a");
  str = str.replace(/[èéẹẻẽêềếệểễ]/g, "e");
  str = str.replace(/[ìíịỉĩ]/g, "i");
  str = str.replace(/[òóọỏõôồốộổỗơờớợởỡ]/g, "o");
  str = str.replace(/[ùúụủũưừứựửữ]/g, "u");
  str = str.replace(/[ỳýỵỷỹ]/g, "y");
  str = str.replace(/đ/g, "d");
  
  // Remove special characters except alphanumeric, space and hyphen
  str = str.replace(/[^a-z0-9\s-]/g, "");
  
  // Replace spaces or multiple spaces with a single hyphen
  str = str.replace(/[\s_]+/g, "-");
  
  // Remove multiple hyphens
  str = str.replace(/-+/g, "-");
  
  // Trim leading/trailing hyphens
  str = str.trim().replace(/^-+|-+$/g, "");
  
  return str;
}

export async function fetchVehicles(): Promise<Vehicle[]> {
  try {
    const snap = await getDocs(collection(db, "vehicles"));
    const list = snap.docs.map(doc => mapVehicle(doc.id, doc.data()));
    return list.sort((a, b) => a.displayOrder - b.displayOrder);
  } catch (error) {
    return handleFirestoreError(error, OperationType.LIST, "vehicles");
  }
}

export async function fetchAlbums(): Promise<Album[]> {
  try {
    const snap = await getDocs(collection(db, "albums"));
    const list = snap.docs.map(doc => mapAlbum(doc.id, doc.data()));
    return list.sort((a, b) => a.displayOrder - b.displayOrder);
  } catch (error) {
    return handleFirestoreError(error, OperationType.LIST, "albums");
  }
}

export async function fetchImages(): Promise<VehicleImage[]> {
  try {
    const snap = await getDocs(collection(db, "images"));
    const list = snap.docs.map(doc => mapImage(doc.id, doc.data()));
    return list
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (error) {
    return handleFirestoreError(error, OperationType.LIST, "images");
  }
}

export async function saveVehicle(vehicle: Omit<Vehicle, "id"> & { id?: string }, isEdit: boolean): Promise<string> {
  try {
    const displayOrderVal = Number(vehicle.displayOrder) || 1;
    const priceRangeVal = vehicle.priceRange || "Xem báo giá tại đại lý";
    const descriptionVal = vehicle.description || "";
    
    if (isEdit) {
      if (!vehicle.id) throw new Error("ID dòng xe không hợp lệ khi chỉnh sửa.");
      const vehicleRef = doc(db, "vehicles", vehicle.id);
      await updateDoc(vehicleRef, {
        name: vehicle.name,
        category: vehicle.category,
        coverImageUrl: vehicle.coverImageUrl || "",
        status: vehicle.status,
        displayOrder: displayOrderVal,
        priceRange: priceRangeVal,
        description: descriptionVal,
        updatedAt: serverTimestamp()
      });
      return vehicle.id;
    } else {
      const generatedId = toVietnameseSlug(vehicle.name);
      if (!generatedId) throw new Error("Không thể giải mã ID từ tên dòng xe.");
      
      const vehicleRef = doc(db, "vehicles", generatedId);
      const docSnap = await getDoc(vehicleRef);
      if (docSnap.exists()) {
        throw new Error("Dòng xe này đã tồn tại.");
      }
      
      await setDoc(vehicleRef, {
        name: vehicle.name,
        category: vehicle.category,
        coverImageUrl: vehicle.coverImageUrl || "",
        status: vehicle.status,
        displayOrder: displayOrderVal,
        priceRange: priceRangeVal,
        description: descriptionVal,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      return generatedId;
    }
  } catch (error) {
    throw error;
  }
}

export async function saveAlbum(
  album: Omit<Album, "id" | "vehicleId" | "vehicleName"> & { 
    id?: string; 
    vehicleId?: string | null; 
    vehicleName?: string | null; 
    coverThumbnailUrl?: string; 
    scope?: string; 
    isGlobal?: boolean;
    vehicleIds?: string[];
    vehicleNames?: string[];
  },
  isEdit: boolean,
  coverBlob?: Blob | null,
  coverMimeType?: string,
  thumbBlob?: Blob | null,
  thumbMimeType?: string
): Promise<string> {
  try {
    const displayOrderVal = Number(album.displayOrder) || 1;
    const descVal = album.description || "";
    let generatedId = album.id || "";

    let existingAlbumData: any = null;
    if (isEdit && album.id) {
      try {
        const existingSnap = await getDoc(doc(db, "albums", album.id));
        if (existingSnap.exists()) {
          existingAlbumData = existingSnap.data();
        }
      } catch (err) {
        console.warn("Lỗi đọc album cũ:", err);
      }
    }

    const catalogTypeVal = existingAlbumData?.catalogType || existingAlbumData?.type || album.catalogType || "car_images";
    const finalCatalogType: "car_images" | "accessory_images" = 
      (catalogTypeVal === "accessory" || catalogTypeVal === "accessories" || catalogTypeVal === "accessory_images")
        ? "accessory_images"
        : "car_images";

    let scopeVal: "vehicle" | "global" | "selected_vehicles" = "vehicle";
    let isGlobal = false;
    let vId = album.vehicleId || null;
    let vehicleIdsVal: string[] = album.vehicleIds || [];
    let vehicleNamesVal: string[] = album.vehicleNames || [];
    let vehicleName: string | null = album.vehicleName || existingAlbumData?.vehicleName || null;

    // YÊU CẦU 8: Chuẩn hóa dữ liệu trước khi lưu album
    if (finalCatalogType === "car_images") {
      scopeVal = "vehicle";
      isGlobal = false;
      vId = album.vehicleId || existingAlbumData?.vehicleId || null;
      
      if (vId) {
        vehicleIdsVal = [vId];
        // Resolve vehicleName
        try {
          const vehicleRef = doc(db, "vehicles", vId);
          const vehicleConfig = await getDoc(vehicleRef);
          if (vehicleConfig.exists()) {
            vehicleName = vehicleConfig.data().name || "";
          }
        } catch (e) {
          console.warn("Lỗi khi đồng bộ tên dòng xe cho album:", e);
        }
        if (!vehicleName) {
          vehicleName = album.vehicleName || existingAlbumData?.vehicleName || "";
        }
        vehicleNamesVal = vehicleName ? [vehicleName] : [];
      } else {
        vehicleIdsVal = [];
        vehicleNamesVal = [];
      }
    } else {
      // accessory_images
      const formScope = album.scope || existingAlbumData?.scope || "vehicle";
      const formIsGlobal = typeof album.isGlobal === "boolean" 
        ? album.isGlobal 
        : (existingAlbumData?.isGlobal !== undefined ? existingAlbumData.isGlobal : (formScope === "global"));
      const formVId = album.vehicleId || existingAlbumData?.vehicleId || null;

      if (formScope === 'global' || formIsGlobal === true || formVId === 'global') {
        scopeVal = "global";
        isGlobal = true;
        vId = null;
        vehicleName = null;
        vehicleIdsVal = [];
        vehicleNamesVal = [];
      } else if (formScope === 'selected_vehicles') {
        scopeVal = "selected_vehicles";
        isGlobal = false;
        vId = null;
        vehicleName = null;
        vehicleIdsVal = album.vehicleIds || existingAlbumData?.vehicleIds || [];
        vehicleNamesVal = album.vehicleNames || existingAlbumData?.vehicleNames || [];
      } else {
        scopeVal = "vehicle";
        isGlobal = false;
        vId = formVId;
        
        if (vId) {
          vehicleIdsVal = [vId];
          try {
            const vehicleRef = doc(db, "vehicles", vId);
            const vehicleConfig = await getDoc(vehicleRef);
            if (vehicleConfig.exists()) {
              vehicleName = vehicleConfig.data().name || "";
            }
          } catch (e) {
            console.warn("Lỗi khi đồng bộ tên dòng xe cho album:", e);
          }
          if (!vehicleName) {
            vehicleName = album.vehicleName || existingAlbumData?.vehicleName || "";
          }
          vehicleNamesVal = vehicleName ? [vehicleName] : [];
        } else {
          vehicleIdsVal = [];
          vehicleNamesVal = [];
        }
      }
    }

    const slugName = toVietnameseSlug(album.name);

    if (!isEdit) {
      if (!slugName) throw new Error("Không thể tạo slug từ tên album.");
      
      // Strict pre-creation duplication validation by name
      const albumsSnap = await getDocs(collection(db, "albums"));
      const isDuplicateName = albumsSnap.docs.some(doc => {
        const d = doc.data();
        const dCatalogType = d.catalogType || d.type || "car_images";
        const normalizedDCatalogType = (dCatalogType === "accessory" || dCatalogType === "accessories" || dCatalogType === "accessory_images")
          ? "accessory_images"
          : "car_images";

        if (normalizedDCatalogType !== finalCatalogType) return false;

        const dName = (d.name || d.displayName || d.title || "").trim().toLowerCase();
        const newName = (album.name || "").trim().toLowerCase();
        if (dName !== newName) return false;

        const isDGlobal = d.scope === 'global' || d.isGlobal === true || d.vehicleId === 'global' || !d.vehicleId;
        const isNewGlobal = scopeVal === 'global' || isGlobal;
        if (isDGlobal && isNewGlobal) return true;

        const dVehId = d.vehicleId;
        const newVehId = vId;
        if (dVehId && newVehId && dVehId === newVehId) return true;

        const dVehIds = d.vehicleIds || (dVehId ? [dVehId] : []);
        const newVehIds = vehicleIdsVal || (newVehId ? [newVehId] : []);
        const hasOverlap = dVehIds.some((id: string) => newVehIds.includes(id));
        if (hasOverlap) return true;

        return false;
      });

      if (isDuplicateName) {
        throw new Error(`Album với tên "${album.name}" đã tồn tại cho danh mục này.`);
      }

      const pathPart = vId || (vehicleIdsVal.length > 0 ? vehicleIdsVal[0] : "global");
      const candidateId = `album-${pathPart}-${slugName}`;
      
      let suffix = 0;
      let available = false;
      while (!available) {
        const currentId = suffix === 0 ? candidateId : `${candidateId}-${suffix}`;
        const checkRef = doc(db, "albums", currentId);
        const checkSnap = await getDoc(checkRef);
        if (!checkSnap.exists()) {
          generatedId = currentId;
          available = true;
        } else {
          suffix = suffix === 0 ? 2 : suffix + 1;
        }
      }
    } else {
      if (!album.id) throw new Error("ID album không hợp lệ khi chỉnh sửa.");
      
      // Name duplication lookups on edits
      const albumsSnap = await getDocs(collection(db, "albums"));
      const isDuplicateName = albumsSnap.docs.some(doc => {
        if (doc.id === album.id) return false;

        const d = doc.data();
        const dCatalogType = d.catalogType || d.type || "car_images";
        const normalizedDCatalogType = (dCatalogType === "accessory" || dCatalogType === "accessories" || dCatalogType === "accessory_images")
          ? "accessory_images"
          : "car_images";

        if (normalizedDCatalogType !== finalCatalogType) return false;

        const dName = (d.name || d.displayName || d.title || "").trim().toLowerCase();
        const newName = (album.name || "").trim().toLowerCase();
        if (dName !== newName) return false;

        const isDGlobal = d.scope === 'global' || d.isGlobal === true || d.vehicleId === 'global' || !d.vehicleId;
        const isNewGlobal = scopeVal === 'global' || isGlobal;
        if (isDGlobal && isNewGlobal) return true;

        const dVehId = d.vehicleId;
        const newVehId = vId;
        if (dVehId && newVehId && dVehId === newVehId) return true;

        const dVehIds = d.vehicleIds || (dVehId ? [dVehId] : []);
        const newVehIds = vehicleIdsVal || (newVehId ? [newVehId] : []);
        const hasOverlap = dVehIds.some((id: string) => newVehIds.includes(id));
        if (hasOverlap) return true;

        return false;
      });

      if (isDuplicateName) {
        throw new Error(`Album với tên "${album.name}" đã tồn tại cho danh mục này.`);
      }
    }

    let coverUrl = album.coverImageUrl || "";
    let coverThumbnailUrl = album.coverThumbnailUrl || "";

    // Upload cover assets safely using the stable ID
    if (coverBlob) {
      const isWebP = coverMimeType === "image/webp";
      const ext = isWebP ? "webp" : "jpg";
      const pathStr = `sales-gallery/albums/${generatedId}/cover.${ext}`;
      const coverStorageRef = ref(storage, pathStr);
      await uploadBytes(coverStorageRef, coverBlob, { contentType: coverMimeType });
      coverUrl = await getDownloadURL(coverStorageRef);
    }

    if (thumbBlob) {
      const isWebP = thumbMimeType === "image/webp";
      const ext = isWebP ? "webp" : "jpg";
      const pathStr = `sales-gallery/albums/${generatedId}/cover_thumb.${ext}`;
      const thumbStorageRef = ref(storage, pathStr);
      await uploadBytes(thumbStorageRef, thumbBlob, { contentType: thumbMimeType });
      coverThumbnailUrl = await getDownloadURL(thumbStorageRef);
    } else if (coverBlob) {
      coverThumbnailUrl = coverUrl;
    }

    const finalPayload: any = {
      vehicleId: vId,
      vehicleName: vehicleName,
      catalogType: finalCatalogType,
      name: album.name,
      description: descVal,
      coverImageUrl: coverUrl,
      displayOrder: displayOrderVal,
      status: album.status,
      updatedAt: serverTimestamp(),
      
      id: isEdit ? album.id : generatedId,
      slug: slugName,
      carModelId: vId,
      carModelName: vehicleName,
      type: finalCatalogType === "car_images" ? "car" : "accessory",
      isActive: album.status === "active",
      sortOrder: displayOrderVal,
      scope: scopeVal,
      isGlobal: isGlobal,
      vehicleIds: vehicleIdsVal,
      vehicleNames: vehicleNamesVal
    };

    if (coverThumbnailUrl) {
      finalPayload.coverThumbnailUrl = coverThumbnailUrl;
    }

    // YÊU CẦU 13: Debug rõ ràng khi save album
    console.log("SAVE ALBUM PAYLOAD", finalPayload);

    if (isEdit) {
      const albumRef = doc(db, "albums", album.id);
      await updateDoc(albumRef, finalPayload);
      return album.id;
    } else {
      const albumRef = doc(db, "albums", generatedId);
      finalPayload.createdAt = serverTimestamp();
      finalPayload.photoCount = 0;
      await setDoc(albumRef, finalPayload);
      return generatedId;
    }
  } catch (error) {
    throw error;
  }
}

export async function toggleVehicleStatus(id: string, currentStatus: "active" | "inactive"): Promise<void> {
  try {
    const vehicleRef = doc(db, "vehicles", id);
    await updateDoc(vehicleRef, {
      status: currentStatus === "active" ? "inactive" : "active",
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    return handleFirestoreError(error, OperationType.UPDATE, `vehicles/${id}`);
  }
}

export async function toggleAlbumStatus(id: string, currentStatus: "active" | "inactive"): Promise<void> {
  try {
    const albumRef = doc(db, "albums", id);
    await updateDoc(albumRef, {
      status: currentStatus === "active" ? "inactive" : "active",
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    return handleFirestoreError(error, OperationType.UPDATE, `albums/${id}`);
  }
}

// Helper to format short tag of a car
function getShortName(vehicleId: string): string {
  return vehicleId.replace(/^toyota-/, "").replace(/-/g, " ");
}

export interface SeedBaseReport {
  success: boolean;
  vehiclesCreated: number;
  vehiclesSkipped: number;
  albumsCreated: number;
  albumsSkipped: number;
  error?: string;
}

/**
 * Manually seeds the clean base catalog metadata (vehicles and albums) without overwriting existing data.
 */
export async function seedBaseCatalogData(): Promise<SeedBaseReport> {
  const report: SeedBaseReport = {
    success: true,
    vehiclesCreated: 0,
    vehiclesSkipped: 0,
    albumsCreated: 0,
    albumsSkipped: 0
  };

  try {
    const listVehicles = [
      {
        id: "toyota-vios",
        name: "Toyota Vios",
        slug: "toyota-vios",
        category: "Sedan" as VehicleCategory,
        segment: "Sedan hạng B",
        description: "Mẫu sedan bền bỉ, tiết kiệm nhiên liệu, phù hợp gia đình và kinh doanh dịch vụ.",
        priceRange: "Liên hệ đại lý",
        coverImageUrl: "",
        coverStoragePath: "",
        status: "active" as const,
        isActive: true,
        displayOrder: 1,
        sortOrder: 1
      },
      {
        id: "toyota-yaris-cross",
        name: "Toyota Yaris Cross",
        slug: "toyota-yaris-cross",
        category: "SUV" as VehicleCategory,
        segment: "SUV đô thị",
        description: "Mẫu SUV đô thị trẻ trung, linh hoạt, phù hợp khách hàng gia đình và cá nhân.",
        priceRange: "Liên hệ đại lý",
        coverImageUrl: "",
        coverStoragePath: "",
        status: "active" as const,
        isActive: true,
        displayOrder: 2,
        sortOrder: 2
      },
      {
        id: "toyota-veloz-cross",
        name: "Toyota Veloz Cross",
        slug: "toyota-veloz-cross",
        category: "MPV" as VehicleCategory,
        segment: "MPV gia đình",
        description: "Mẫu MPV 7 chỗ thực dụng, phù hợp gia đình và nhu cầu di chuyển đa dụng.",
        priceRange: "Liên hệ đại lý",
        coverImageUrl: "",
        coverStoragePath: "",
        status: "active" as const,
        isActive: true,
        displayOrder: 3,
        sortOrder: 3
      },
      {
        id: "toyota-corolla-cross",
        name: "Toyota Corolla Cross",
        slug: "toyota-corolla-cross",
        category: "SUV" as VehicleCategory,
        segment: "SUV/Crossover",
        description: "Mẫu SUV/Crossover hiện đại, cân bằng giữa tiện nghi, an toàn và phong cách.",
        priceRange: "Liên hệ đại lý",
        coverImageUrl: "",
        coverStoragePath: "",
        status: "active" as const,
        isActive: true,
        displayOrder: 4,
        sortOrder: 4
      },
      {
        id: "toyota-camry",
        name: "Toyota Camry",
        slug: "toyota-camry",
        category: "Sedan" as VehicleCategory,
        segment: "Sedan hạng D",
        description: "Mẫu sedan cao cấp, sang trọng, phù hợp khách hàng doanh nhân và gia đình.",
        priceRange: "Liên hệ đại lý",
        coverImageUrl: "",
        coverStoragePath: "",
        status: "active" as const,
        isActive: true,
        displayOrder: 5,
        sortOrder: 5
      },
      {
        id: "toyota-fortuner",
        name: "Toyota Fortuner",
        slug: "toyota-fortuner",
        category: "SUV" as VehicleCategory,
        segment: "SUV 7 chỗ",
        description: "Mẫu SUV 7 chỗ mạnh mẽ, bền bỉ, phù hợp gia đình và công việc.",
        priceRange: "Liên hệ đại lý",
        coverImageUrl: "",
        coverStoragePath: "",
        status: "active" as const,
        isActive: true,
        displayOrder: 6,
        sortOrder: 6
      }
    ];

    for (const v of listVehicles) {
      const vRef = doc(db, "vehicles", v.id);
      const vSnap = await getDoc(vRef);
      if (vSnap.exists()) {
        report.vehiclesSkipped++;
      } else {
        await setDoc(vRef, {
          id: v.id,
          name: v.name,
          slug: v.slug,
          category: v.category,
          segment: v.segment,
          description: v.description,
          priceRange: v.priceRange,
          coverImageUrl: v.coverImageUrl,
          coverStoragePath: v.coverStoragePath,
          status: v.status,
          isActive: v.isActive,
          displayOrder: v.displayOrder,
          sortOrder: v.sortOrder,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
        report.vehiclesCreated++;
      }

      // Default Albums for this Vehicle
      const carAlbums = [
        { name: "Ngoại thất", slug: "ngoai-that", displayOrder: 1 },
        { name: "Nội thất", slug: "noi-that", displayOrder: 2 },
        { name: "Màu xe", slug: "mau-xe", displayOrder: 3 },
        { name: "Chi tiết", slug: "chi-tiet", displayOrder: 4 },
        { name: "Bàn giao", slug: "ban-giao", displayOrder: 5 }
      ];

      const accAlbums = [
        { name: "Phụ kiện nội thất", slug: "phu-kien-noi-that", displayOrder: 1 },
        { name: "Phụ kiện ngoại thất", slug: "phu-kien-ngoai-that", displayOrder: 2 },
        { name: "Tiện nghi", slug: "tien-nghi", displayOrder: 3 },
        { name: "Điện tử", slug: "dien-tu", displayOrder: 4 }
      ];

      // Nhóm Ảnh xe
      for (const alb of carAlbums) {
        const albumId = `album-${v.id}-${alb.slug}`;
        const aRef = doc(db, "albums", albumId);
        const aSnap = await getDoc(aRef);
        if (aSnap.exists()) {
          report.albumsSkipped++;
        } else {
          await setDoc(aRef, {
            id: albumId,
            name: alb.name,
            slug: alb.slug,
            vehicleId: v.id,
            carModelId: v.id,
            vehicleName: v.name,
            carModelName: v.name,
            type: "car",
            catalogType: "car_images",
            description: `Album ${alb.name} của xe ${v.name}`,
            coverImageUrl: "",
            coverThumbnailUrl: "",
            coverStoragePath: "",
            status: "active",
            isActive: true,
            photoCount: 0,
            displayOrder: alb.displayOrder,
            sortOrder: alb.displayOrder,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          });
          report.albumsCreated++;
        }
      }

      // Nhóm Phụ kiện
      for (const alb of accAlbums) {
        const albumId = `album-${v.id}-${alb.slug}`;
        const aRef = doc(db, "albums", albumId);
        const aSnap = await getDoc(aRef);
        if (aSnap.exists()) {
          report.albumsSkipped++;
        } else {
          await setDoc(aRef, {
            id: albumId,
            name: alb.name,
            slug: alb.slug,
            vehicleId: v.id,
            carModelId: v.id,
            vehicleName: v.name,
            carModelName: v.name,
            type: "accessory",
            catalogType: "accessory_images",
            description: `Album ${alb.name} của xe ${v.name}`,
            coverImageUrl: "",
            coverThumbnailUrl: "",
            coverStoragePath: "",
            status: "active",
            isActive: true,
            photoCount: 0,
            displayOrder: alb.displayOrder,
            sortOrder: alb.displayOrder,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          });
          report.albumsCreated++;
        }
      }
    }
  } catch (err: any) {
    report.success = false;
    report.error = err?.message || String(err);
  }

  return report;
}

/**
 * Seed initial structural data to Firestore.
 * Using setDoc with { merge: true } to prevent overwriting existing documents.
 */
export async function seedInitialData(): Promise<void> {
  console.warn("Chức năng khởi tạo dữ liệu mẫu đã bị khóa hoàn toàn.");
  return;
  const seedVehicles = [
    { id: "toyota-vios", name: "Toyota Vios", category: "Sedan", displayOrder: 1 },
    { id: "toyota-camry", name: "Toyota Camry", category: "Sedan", displayOrder: 2 },
    { id: "toyota-corolla-cross", name: "Toyota Corolla Cross", category: "SUV/Crossover", displayOrder: 3 },
    { id: "toyota-yaris-cross", name: "Toyota Yaris Cross", category: "SUV/Crossover", displayOrder: 4 },
    { id: "toyota-fortuner", name: "Toyota Fortuner", category: "SUV", displayOrder: 5 },
    { id: "toyota-innova-cross", name: "Toyota Innova Cross", category: "MPV", displayOrder: 6 },
    { id: "toyota-veloz-cross", name: "Toyota Veloz Cross", category: "MPV", displayOrder: 7 },
    { id: "toyota-raize", name: "Toyota Raize", category: "SUV đô thị", displayOrder: 8 },
    { id: "toyota-hilux", name: "Toyota Hilux", category: "Bán tải", displayOrder: 9 },
    { id: "toyota-land-cruiser-prado", name: "Toyota Land Cruiser Prado", category: "SUV cao cấp", displayOrder: 10 }
  ];

  const carAlbumPresets = [
    { name: "Ngoại thất", slug: "ngoai-that", displayOrder: 1 },
    { name: "Nội thất", slug: "noi-that", displayOrder: 2 },
    { name: "Màu trắng", slug: "mau-trang", displayOrder: 3 },
    { name: "Màu đen", slug: "mau-den", displayOrder: 4 },
    { name: "Màu đỏ", slug: "mau-do", displayOrder: 5 },
    { name: "Khoang lái", slug: "khoang-lai", displayOrder: 6 },
    { name: "Hàng ghế sau", slug: "hang-ghe-sau", displayOrder: 7 },
    { name: "Ảnh bàn giao", slug: "anh-ban-giao", displayOrder: 8 }
  ];

  const accessoryAlbumPresets = [
    { name: "Ghế da", slug: "ghe-da", displayOrder: 1 },
    { name: "Camera hành trình", slug: "camera-hanh-trinh", displayOrder: 2 },
    { name: "Thảm sàn", slug: "tham-san", displayOrder: 3 },
    { name: "Phim cách nhiệt", slug: "phim-cach-nhiet", displayOrder: 4 },
    { name: "Bậc bước chân", slug: "bac-buoc-chan", displayOrder: 5 },
    { name: "Tay nắm cửa", slug: "tay-nam-cua", displayOrder: 6 },
    { name: "Cốp điện", slug: "cop-dien", displayOrder: 7 },
    { name: "Camera 360", slug: "camera-360", displayOrder: 8 }
  ];

  // 1. Seed Vehicles
  for (const v of seedVehicles) {
    const vehicleRef = doc(db, "vehicles", v.id);
    await setDoc(
      vehicleRef,
      {
        name: v.name,
        category: v.category,
        coverImageUrl: "",
        status: "active",
        displayOrder: v.displayOrder,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      },
      { merge: true }
    );

    // 2. Seed Albums for each Vehicle
    // 8 car_images albums
    for (const ca of carAlbumPresets) {
      const albumId = `album-${v.id}-${ca.slug}`;
      const albumRef = doc(db, "albums", albumId);
      await setDoc(
        albumRef,
        {
          vehicleId: v.id,
          catalogType: "car_images",
          name: ca.name,
          description: "",
          coverImageUrl: "",
          displayOrder: ca.displayOrder,
          status: "active",
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        },
        { merge: true }
      );
    }

    // 8 accessory_images albums
    for (const ac of accessoryAlbumPresets) {
      const albumId = `album-${v.id}-${ac.slug}`;
      const albumRef = doc(db, "albums", albumId);
      await setDoc(
        albumRef,
        {
          vehicleId: v.id,
          catalogType: "accessory_images",
          name: ac.name,
          description: "",
          coverImageUrl: "",
          displayOrder: ac.displayOrder,
          status: "active",
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        },
        { merge: true }
      );
    }

    // 3. Seed 3 Sample Images for each Vehicle
    const shortName = getShortName(v.id);

    // Image 1: Exterior
    const img1Id = `image-${v.id}-exterior-01`;
    const img1Ref = doc(db, "images", img1Id);
    await setDoc(
      img1Ref,
      {
        vehicleId: v.id,
        catalogType: "car_images",
        albumIds: [`album-${v.id}-ngoai-that`],
        title: `${v.name} - Ngoại thất`,
        imageUrl: "",
        thumbnailUrl: "",
        tags: ["toyota", shortName, "ngoại thất", "showroom"],
        color: "",
        version: "",
        note: "Ảnh dùng cho mục đích tư vấn và truyền thông nội bộ",
        status: "approved",
        visibility: "internal",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      },
      { merge: true }
    );

    // Image 2: Interior
    const img2Id = `image-${v.id}-interior-01`;
    const img2Ref = doc(db, "images", img2Id);
    await setDoc(
      img2Ref,
      {
        vehicleId: v.id,
        catalogType: "car_images",
        albumIds: [`album-${v.id}-noi-that`],
        title: `${v.name} - Nội thất`,
        imageUrl: "",
        thumbnailUrl: "",
        tags: ["toyota", shortName, "nội thất", "khoang lái"],
        color: "",
        version: "",
        note: "Ảnh dùng cho mục đích tư vấn và truyền thông nội bộ",
        status: "approved",
        visibility: "internal",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      },
      { merge: true }
    );

    // Image 3: Dashcam
    const img3Id = `image-${v.id}-dashcam-01`;
    const img3Ref = doc(db, "images", img3Id);
    await setDoc(
      img3Ref,
      {
        vehicleId: v.id,
        catalogType: "accessory_images",
        albumIds: [`album-${v.id}-camera-hanh-trinh`],
        title: `Camera hành trình cho ${v.name}`,
        imageUrl: "",
        thumbnailUrl: "",
        tags: ["toyota", shortName, "camera hành trình", "phụ kiện"],
        color: "",
        version: "",
        note: "Ảnh phụ kiện dùng cho mục đích tư vấn khách hàng",
        status: "approved",
        visibility: "internal",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      },
      { merge: true }
    );
  }

  // 4. Seed User Admin initial account
  const userRef = doc(db, "users", "cat-keylife-gmail-com");
  await setDoc(
    userRef,
    {
      email: "cat.keylife@gmail.com",
      displayName: "Trình",
      role: "admin",
      status: "active",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    },
    { merge: true }
  );
}

/**
 * Compress an image on client side using Canvas.
 * Resizes maximum dimension to 1600px and saves as JPEG with 0.8 quality.
 */
export async function compressImage(file: File): Promise<Blob> {
  return new Promise((resolve) => {
    if (!file.type.startsWith("image/")) {
      resolve(file); // fallback
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        let width = img.width;
        let height = img.height;
        const maxDim = 1600;

        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(file);
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);

        canvas.toBlob(
          (blob) => {
            if (blob) {
              resolve(blob);
            } else {
              resolve(file);
            }
          },
          "image/jpeg",
          0.8
        );
      };
      img.onerror = () => resolve(file);
      img.src = e.target?.result as string;
    };
    reader.onerror = () => resolve(file);
    reader.readAsDataURL(file);
  });
}

/**
 * Clean a file name, mapping it to a slugified filename with a .jpg extension
 */
export function makeSafeFileName(fileName: string): string {
  const dotIndex = fileName.lastIndexOf(".");
  let name = dotIndex !== -1 ? fileName.substring(0, dotIndex) : fileName;
  let safeName = toVietnameseSlug(name);
  if (!safeName) {
    safeName = "photo";
  }
  return `${safeName}.jpg`;
}

/**
 * Handle processed images uploads, Firebase Storage sub-directory mapping, and Firestore logging
 */
export async function uploadVehicleImage(
  processed: {
    displayBlob: Blob;
    thumbnailBlob: Blob;
    originalWidth: number;
    originalHeight: number;
    originalFileSize: number;
    originalFileName: string;
    originalMimeType: string;
    displayWidth: number;
    displayHeight: number;
    displayFileSize: number;
    displayMimeType: string;
    thumbnailWidth: number;
    thumbnailHeight: number;
    thumbnailFileSize: number;
    thumbnailMimeType: string;
    compressionApplied: boolean;
    resizeApplied: boolean;
  },
  params: {
    vehicleId: string;
    catalogType: "car_images" | "accessory_images";
    albumId: string;
    vehicleName: string;
    albumName: string;
    title?: string;
    color?: string;
    version?: string;
    note?: string;
    tags?: string[];
    applicableVehicleIds?: string[];
    applicableVehicleNames?: string[];
    applyToAllVehicles?: boolean;
    accessoryCategory?: string;
    type?: "car_image" | "accessory";
    albumIds?: string[];
  }
): Promise<string> {
  const timestamp = Date.now();
  const randomShortId = Math.random().toString(36).substring(2, 6);
  const imageDocId = `image-${params.vehicleId}-${timestamp}-${randomShortId}`;
  
  const typeFolder = params.catalogType === "car_images" ? "car" : "accessory";
  const displayExt = processed.displayMimeType === "image/webp" ? ".webp" : ".jpg";
  const thumbExt = processed.thumbnailMimeType === "image/webp" ? ".webp" : ".jpg";

  const displayStoragePath = `sales-gallery/images/${params.vehicleId}/${typeFolder}/${imageDocId}/display${displayExt}`;
  const thumbnailStoragePath = `sales-gallery/images/${params.vehicleId}/${typeFolder}/${imageDocId}/thumbnail${thumbExt}`;

  console.log("--- START UPLOAD PROCESS ---");
  console.log("Vehicle ID:", params.vehicleId);
  console.log("Photo ID:", imageDocId);
  console.log("Display Storage Path:", displayStoragePath);
  console.log("Thumbnail Storage Path:", thumbnailStoragePath);

  // 1. Upload Display Image
  let displayURL = "";
  try {
    const displayRef = ref(storage, displayStoragePath);
    console.log("Đang bắt đầu truyền tải file hiển thị chính lên Firebase Storage...");
    const snap = await uploadBytes(displayRef, processed.displayBlob);
    displayURL = await getDownloadURL(snap.ref);
    console.log("Truyền tải file hiển thị lên Storage thành công. URL:", displayURL);
  } catch (storageError: any) {
    console.error("Firebase Storage Display Upload Failed:", storageError);
    const code = storageError.code || "storage/display-upload-failed";
    throw new Error(`STORAGE_ERROR:${code}:${storageError.message || String(storageError)}`);
  }

  // 2. Upload Thumbnail Image
  let thumbnailURL = "";
  try {
    const thumbRef = ref(storage, thumbnailStoragePath);
    console.log("Đang bắt đầu truyền tải file thumbnail lên Storage...");
    const snap = await uploadBytes(thumbRef, processed.thumbnailBlob);
    thumbnailURL = await getDownloadURL(snap.ref);
    console.log("Truyền tải file thumbnail lên Storage thành công. URL:", thumbnailURL);
  } catch (storageError: any) {
    console.error("Firebase Storage Thumbnail Upload Failed:", storageError);
    const code = storageError.code || "storage/thumbnail-upload-failed";
    throw new Error(`STORAGE_ERROR:${code}:${storageError.message || String(storageError)}`);
  }

  // 3. Fill defaults
  const finalTitle = params.title?.trim() || `${params.vehicleName} - ${params.albumName}`;
  const finalNote = params.note?.trim() || "Ảnh dùng cho mục đích tư vấn và truyền thông nội bộ";
  const tagsList = params.tags && params.tags.length > 0 
    ? params.tags 
    : [
        params.vehicleName.toLowerCase(),
        params.albumName.toLowerCase(),
        params.catalogType === "car_images" ? "ảnh xe" : "phụ kiện"
      ];

  // 4. Write record to Firestore
  try {
    const imageDocRef = doc(db, "images", imageDocId);
    console.log("Đang ghi siêu dữ liệu ảnh hoàn chỉnh lên Firestore...");
    
    const docData = {
      vehicleId: params.vehicleId,
      catalogType: params.catalogType,
      type: params.type || (params.catalogType === "car_images" ? "car" : "accessory"),
      albumId: params.albumId,
      albumName: params.albumName,
      albumIds: params.albumIds || [params.albumId],
      title: finalTitle,
      imageUrl: displayURL,
      thumbnailUrl: thumbnailURL,
      storagePath: displayStoragePath,
      thumbnailStoragePath: thumbnailStoragePath,
      tags: tagsList,
      color: params.color || "",
      version: params.version || "",
      note: finalNote,
      status: "approved",
      visibility: "internal",
      uploadedBy: "admin-demo",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      uploadedAt: serverTimestamp(),
      isActive: true,
      applicableVehicleIds: params.applicableVehicleIds || [],
      applicableVehicleNames: params.applicableVehicleNames || [],
      applyToAllVehicles: params.applyToAllVehicles !== undefined ? params.applyToAllVehicles : false,
      accessoryCategory: params.accessoryCategory || "",
      // Rich metadata parameters
      originalWidth: processed.originalWidth,
      originalHeight: processed.originalHeight,
      originalFileSize: processed.originalFileSize,
      originalFileName: processed.originalFileName,
      originalMimeType: processed.originalMimeType,
      displayWidth: processed.displayWidth,
      displayHeight: processed.displayHeight,
      displayFileSize: processed.displayFileSize,
      displayMimeType: processed.displayMimeType,
      thumbnailWidth: processed.thumbnailWidth,
      thumbnailHeight: processed.thumbnailHeight,
      thumbnailFileSize: processed.thumbnailFileSize,
      thumbnailMimeType: processed.thumbnailMimeType,
      compressionApplied: processed.compressionApplied,
      resizeApplied: processed.resizeApplied
    };

    await setDoc(imageDocRef, docData);
    console.log("Đã ghi thành công siêu dữ liệu Firestore images!", imageDocId);
    console.log("--- UPLOAD PROCESS FINISHED SUCCESSFULLY ---");
    return imageDocId;
  } catch (firestoreError: any) {
    console.error("Firestore Save Document Failed:", firestoreError);
    const code = firestoreError.code || "firestore/unknown";
    throw new Error(`FIRESTORE_ERROR:${code}:${firestoreError.message || String(firestoreError)}`);
  }
}

/**
 * Update metadata and status of an uploaded image document in Firestore
 */
export async function updateVehicleImageMetadata(imageId: string, updates: any): Promise<void> {
  try {
    const imageDocRef = doc(db, "images", imageId);
    
    // Normalize properties to avoid undefined and keep data consistent
    const cleanUpdates: any = {
      updatedAt: serverTimestamp()
    };

    // Standard properties
    if (updates.title !== undefined) cleanUpdates.title = updates.title || "";
    if (updates.vehicleId !== undefined) cleanUpdates.vehicleId = updates.vehicleId || "";
    if (updates.vehicleName !== undefined) cleanUpdates.vehicleName = updates.vehicleName || "Toyota";
    if (updates.catalogType !== undefined) cleanUpdates.catalogType = updates.catalogType;
    if (updates.type !== undefined) cleanUpdates.type = updates.type;
    
    // YÊU CẦU 5: Synchronize albumId and albumName
    if (updates.albumIds !== undefined) {
      cleanUpdates.albumIds = Array.isArray(updates.albumIds) ? updates.albumIds : [];
      cleanUpdates.albumId = updates.albumId || (cleanUpdates.albumIds[0] || "");
      if (updates.albumName !== undefined) {
        cleanUpdates.albumName = updates.albumName || "";
      }
    } else if (updates.albumId !== undefined) {
      cleanUpdates.albumId = updates.albumId;
      cleanUpdates.albumIds = [updates.albumId];
      if (updates.albumName !== undefined) {
        cleanUpdates.albumName = updates.albumName || "";
      }
    }
    
    if (updates.color !== undefined) cleanUpdates.color = updates.color || "";
    if (updates.version !== undefined) cleanUpdates.version = updates.version || "";
    if (updates.tags !== undefined) cleanUpdates.tags = Array.isArray(updates.tags) ? updates.tags : [];
    if (updates.note !== undefined) cleanUpdates.note = updates.note || "";
    if (updates.status !== undefined) cleanUpdates.status = updates.status;
    if (updates.visibility !== undefined) cleanUpdates.visibility = updates.visibility;
    if (updates.isActive !== undefined) cleanUpdates.isActive = Boolean(updates.isActive);
    
    // Accessory properties
    if (updates.applicableVehicleIds !== undefined) {
      cleanUpdates.applicableVehicleIds = Array.isArray(updates.applicableVehicleIds) ? updates.applicableVehicleIds : [];
    }
    if (updates.applicableVehicleNames !== undefined) {
      cleanUpdates.applicableVehicleNames = Array.isArray(updates.applicableVehicleNames) ? updates.applicableVehicleNames : [];
    }
    if (updates.applyToAllVehicles !== undefined) {
      cleanUpdates.applyToAllVehicles = Boolean(updates.applyToAllVehicles);
    }
    if (updates.accessoryCategory !== undefined) {
      cleanUpdates.accessoryCategory = updates.accessoryCategory || "";
    }

    // Double security: remove any accidental undefined values
    for (const key of Object.keys(cleanUpdates)) {
      if (cleanUpdates[key] === undefined) {
        delete cleanUpdates[key];
      }
    }

    // YÊU CẦU 13: Debug rõ ràng khi save image
    console.log("SAVE IMAGE PAYLOAD", cleanUpdates);

    await updateDoc(imageDocRef, cleanUpdates);
    console.log(`Successfully updated image ID: ${imageId}`);
  } catch (error: any) {
    console.error(`Failed to update metadata for image ID: ${imageId}`, error);
    throw new Error(error?.message || String(error));
  }
}

/**
 * Delete a vehicle image from Firestore and its corresponding files from Firebase Storage if present.
 */
export async function deleteVehicleImage(image: VehicleImage): Promise<{ success: boolean; error?: string; storageErrors: string[] }> {
  console.log("--- FIREBASE DELETION IN PROGRESS ---", image.id);
  const storageErrors: string[] = [];
  try {
    const docRef = doc(db, "images", image.id);
    await deleteDoc(docRef);
  } catch (dbError: any) {
    console.error("Failed to delete Firestore image document:", dbError);
    return { success: false, error: dbError?.message || String(dbError), storageErrors };
  }

  // If Firestore is successful, delete Storage files
  if (image.storagePath) {
    try {
      const mainRef = ref(storage, image.storagePath);
      await deleteObject(mainRef);
      console.log(`Deleted main image storage blob: ${image.storagePath}`);
    } catch (storageErr: any) {
      console.warn(`Failed to delete main Storage blob at: ${image.storagePath}`, storageErr);
      storageErrors.push(`main: ${storageErr?.message || String(storageErr)}`);
    }
  }

  if (image.thumbnailStoragePath) {
    try {
      const thumbRef = ref(storage, image.thumbnailStoragePath);
      await deleteObject(thumbRef);
      console.log(`Deleted thumbnail image storage blob: ${image.thumbnailStoragePath}`);
    } catch (storageErr: any) {
      console.warn(`Failed to delete thumbnail Storage blob at: ${image.thumbnailStoragePath}`, storageErr);
      storageErrors.push(`thumbnail: ${storageErr?.message || String(storageErr)}`);
    }
  }

  return { success: true, storageErrors };
}

export function isDemoAlbum(name: string | undefined): boolean {
  if (!name) return false;
  const lowerName = name.trim().toLowerCase();
  
  // Whitelist to prevent deleting safe albums
  const safeAlbumNames = [
    "ngoại thất", "ngoai that",
    "nội thất", "noi that",
    "ghế da", "ghe da",
    "camera hành trình", "camera hanh trinh",
    "thảm sàn", "tham san",
    "phim cách nhiệt", "phim cach nhiet",
    "bậc bước chân", "bac buoc chan",
    "tay nắm cửa", "tay nam cua",
    "cốp điện", "cop dien",
    "camera 360", "camera360", "camera 360"
  ];
  if (safeAlbumNames.includes(lowerName)) {
    return false;
  }
  
  // Custom slug converter matching toVietnameseSlug
  const slug = toVietnameseSlug(name).toLowerCase();
  const safeSlugs = [
    "ngoai-that",
    "noi-that",
    "ghe-da",
    "camera-hanh-trinh",
    "tham-san",
    "phim-cach-nhiet",
    "bac-buoc-chan",
    "tay-nam-cua",
    "cop-dien",
    "camera-360"
  ];
  if (safeSlugs.includes(slug)) {
    return false;
  }

  // Exact demo values
  const exactDemoLower = [
    "khoang lái", "khoang lai",
    "hàng ghế sau", "hang ghe sau",
    "màu trắng", "mau trang",
    "màu đen", "mau den",
    "màu đỏ", "mau do",
    "test"
  ];
  if (exactDemoLower.includes(lowerName)) {
    return true;
  }
  
  const exactDemoSlugs = ["khoang-lai", "hang-ghe-sau", "mau-trang", "mau-den", "mau-do", "test"];
  if (exactDemoSlugs.includes(slug)) {
    return true;
  }

  // Partial match checks
  if (
    lowerName.includes("test") || 
    lowerName.includes("demo") || 
    lowerName.includes("mẫu") || 
    lowerName.includes("mau")
  ) {
    return true;
  }
  
  if (
    slug.includes("test") || 
    slug.includes("demo") || 
    slug.includes("mau")
  ) {
    return true;
  }

  return false;
}

export interface CleanupResult {
  success: boolean;
  albumsDeleted: number;
  photosDeleted: number;
  photosUpdated: number;
  storageErrors: string[];
  error?: string;
}

export async function cleanupDemoAlbumsOnce(userRole: string): Promise<CleanupResult> {
  const result: CleanupResult = {
    success: false,
    albumsDeleted: 0,
    photosDeleted: 0,
    photosUpdated: 0,
    storageErrors: []
  };

  if (userRole !== 'admin') {
    console.log("Cleanup skipped: User is not an admin.");
    return result;
  }

  try {
    // 1. Check double execution protection
    const cleanupRef = doc(db, 'system', 'cleanup-demo-albums');
    const cleanupSnap = await getDoc(cleanupRef);
    if (cleanupSnap.exists() && cleanupSnap.data()?.done === true) {
      console.log("Cleanup demo albums has already been executed previously. Skipping to prevent duplicate work.");
      return {
        success: true,
        albumsDeleted: 0,
        photosDeleted: 0,
        photosUpdated: 0,
        storageErrors: []
      };
    }

    console.log("Starting administrative database cleanup for demo albums...");

    // 2. Load all albums
    const albumsSnap = await getDocs(collection(db, "albums"));
    const allAlbums: any[] = [];
    albumsSnap.forEach(docSnap => {
      allAlbums.push({ id: docSnap.id, ...docSnap.data() });
    });

    // Filter demo albums
    const demoAlbums = allAlbums.filter(album => isDemoAlbum(album.name));
    if (demoAlbums.length === 0) {
      console.log("No demo albums found in Firestore. Completing cleanup mark.");
      await setDoc(cleanupRef, {
        done: true,
        cleanedAt: serverTimestamp()
      });
      result.success = true;
      return result;
    }

    console.log(`Found ${demoAlbums.length} demo albums to delete:`, demoAlbums.map(a => a.name));

    // 3. Load all images
    const imagesSnap = await getDocs(collection(db, "images"));
    const allImages: any[] = [];
    imagesSnap.forEach(docSnap => {
      allImages.push({ id: docSnap.id, ...docSnap.data() });
    });

    const demoAlbumIds = new Set(demoAlbums.map(a => a.id));

    // 4. Process each related image
    for (const img of allImages) {
      if (!img.albumIds || img.albumIds.length === 0) continue;
      
      const containsDemo = img.albumIds.some((id: string) => demoAlbumIds.has(id));
      if (!containsDemo) continue;

      const remainingAlbumIds = img.albumIds.filter((id: string) => !demoAlbumIds.has(id));

      if (remainingAlbumIds.length === 0) {
        // Option A: Image belongs only to deleted demo albums -> Delete completely
        if (img.storagePath) {
          try {
            const fileRef = ref(storage, img.storagePath);
            await deleteObject(fileRef);
          } catch (storageError: any) {
            console.warn(`Storage file deletion failed for ${img.storagePath}:`, storageError);
            result.storageErrors.push(`Lỗi xóa tệp Storage (${img.title}): ${storageError.message || String(storageError)}`);
          }
        }
        await deleteDoc(doc(db, "images", img.id));
        result.photosDeleted++;
      } else {
        // Option B: Image belongs to other valid albums -> Keep image, remove associations only
        await updateDoc(doc(db, "images", img.id), {
          albumIds: remainingAlbumIds,
          updatedAt: serverTimestamp()
        });
        result.photosUpdated++;
      }
    }

    // 5. Delete the demo albums documents
    for (const album of demoAlbums) {
      await deleteDoc(doc(db, "albums", album.id));
      result.albumsDeleted++;
    }

    // 6. Record cleanup complete event
    await setDoc(cleanupRef, {
      done: true,
      cleanedAt: serverTimestamp()
    });

    result.success = true;

    // Log the consolidated cleanup results inside console
    console.log("=== TOYOTA HÀ ĐÔNG DEMO DATA CLEANUP COMPLETE ===");
    console.log(`- Số album demo đã xóa: ${result.albumsDeleted}`);
    console.log(`- Số ảnh bị xóa triệt để: ${result.photosDeleted}`);
    console.log(`- Số ảnh được giữ lại nhưng gỡ album demo: ${result.photosUpdated}`);
    if (result.storageErrors.length > 0) {
      console.warn("- Danh sách lỗi Storage:", result.storageErrors);
    }
    console.log("==================================================");

    return result;
  } catch (error: any) {
    console.error("Cleanup demo albums failed:", error);
    result.success = false;
    result.error = error?.message || String(error);
    return result;
  }
}

/**
 * Simple random short alphanumeric string generator for secure public share links
 */
export function generateShareId(): string {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let result = '';
  for (let i = 0; i < 10; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

function cleanUndefinedForFirestore(obj: any): any {
  if (obj === null || obj === undefined) return null;
  if (obj instanceof Date) return obj;
  if (typeof obj.toDate === 'function') return obj; // Firestore Timestamp
  if (Array.isArray(obj)) {
    return obj.map(item => cleanUndefinedForFirestore(item));
  }
  if (obj && typeof obj === 'object') {
    if (obj.constructor && obj.constructor.name !== 'Object') {
      return obj;
    }
    const cleaned: any = {};
    for (const key of Object.keys(obj)) {
      const val = obj[key];
      if (val === undefined) {
        cleaned[key] = null;
      } else {
        cleaned[key] = cleanUndefinedForFirestore(val);
      }
    }
    return cleaned;
  }
  return obj;
}

/**
 * Creates a shared collection record in Firestore.
 */
export async function createSharedCollection(data: Omit<SharedCollection, 'createdAt' | 'expiresAt' | 'isActive'>): Promise<string> {
  try {
    const shareId = data.shareId || generateShareId();
    const docRef = doc(db, "sharedCollections", shareId);
    
    // Default expiration is exactly 30 days
    const createdAtDate = new Date();
    const expiresAtDate = new Date();
    expiresAtDate.setDate(createdAtDate.getDate() + 30);

    const fullDoc: SharedCollection = {
      ...data,
      shareId,
      createdAt: createdAtDate,
      expiresAt: expiresAtDate,
      isActive: true
    };

    const cleanedDoc = cleanUndefinedForFirestore(fullDoc);

    await setDoc(docRef, cleanedDoc);
    return shareId;
  } catch (error) {
    return handleFirestoreError(error, OperationType.CREATE, "sharedCollections");
  }
}

/**
 * Fetches single shared collection by ID.
 * Since this is a public lookup, we handle the document fetch cleanly.
 */
export async function fetchSharedCollection(shareId: string): Promise<SharedCollection | null> {
  try {
    const docRef = doc(db, "sharedCollections", shareId);
    const docSnap = await getDoc(docRef);
    if (!docSnap.exists()) {
      return null;
    }
    const d = docSnap.data();
    
    // Map Firestore Timestamps to JS Dates or standard ISO strings if needed
    const createdAt = d.createdAt?.toDate ? d.createdAt.toDate() : new Date(d.createdAt);
    const expiresAt = d.expiresAt?.toDate ? d.expiresAt.toDate() : new Date(d.expiresAt);

    return {
      ...(d as SharedCollection),
      createdAt,
      expiresAt
    };
  } catch (error) {
    return handleFirestoreError(error, OperationType.GET, `sharedCollections/${shareId}`);
  }
}

/**
 * Seeding initial companies if collection is empty
 */
export async function seedInitialCompanies(): Promise<void> {
  try {
    const collRef = collection(db, "companies");
    const snap = await getDocs(collRef);
    if (!snap.empty) {
      console.log("Companies collection already seeded.");
      return;
    }

    console.log("Seeding initial companies: THD, THB, TTBA...");
    const initialCompanies = [
      {
        id: "thd",
        code: "THD",
        name: "Toyota Hà Đông",
        fullName: "Công ty Cổ phần Toyota Hà Đông",
        address: "Do Lộ, Yên Nghĩa, Hà Đông, Hà Nội",
        logoUrl: "/icon-192.png",
        hotline: "0963388000",
        zaloUrl: "https://zalo.me/0963388000",
        status: "active" as const,
        displayOrder: 1
      },
      {
        id: "thb",
        code: "THB",
        name: "Toyota Hòa Bình",
        fullName: "Công ty TNHH Toyota Hòa Bình",
        address: "Số Phố Lâm Hóa, Quốc Lộ 6, xã Lâm Sơn, huyện Lương Sơn, tỉnh Hòa Bình",
        logoUrl: "/icon-192.png",
        hotline: "0981111666",
        zaloUrl: "https://zalo.me/0981111666",
        status: "active" as const,
        displayOrder: 2
      },
      {
        id: "ttba",
        code: "TTBA",
        name: "Toyota Tây Bắc Sơn La",
        fullName: "Công ty TNHH Toyota Tây Bắc Sơn La",
        address: "Km 10, Quốc Lộ 6, xã Chiềng Sinh, TP. Sơn La, tỉnh Sơn La",
        logoUrl: "/icon-192.png",
        hotline: "0982222888",
        zaloUrl: "https://zalo.me/0982222888",
        status: "active" as const,
        displayOrder: 3
      }
    ];

    for (const comp of initialCompanies) {
      const docRef = doc(db, "companies", comp.id);
      await setDoc(docRef, {
        code: comp.code,
        name: comp.name,
        fullName: comp.fullName,
        address: comp.address,
        logoUrl: comp.logoUrl,
        hotline: comp.hotline,
        zaloUrl: comp.zaloUrl,
        status: comp.status,
        displayOrder: comp.displayOrder,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    }
    console.log("Successfully seeded initial companies!");
  } catch (error) {
    console.error("Failed to seed initial companies:", error);
  }
}

/**
 * Fetch all companies sorted by display order
 */
export async function fetchCompanies(): Promise<Company[]> {
  try {
    await seedInitialCompanies();

    const collRef = collection(db, "companies");
    const q = query(collRef, orderBy("displayOrder", "asc"));
    const snap = await getDocs(q);
    const result: Company[] = [];
    snap.forEach(docSnap => {
      const data = docSnap.data();
      result.push({
        id: docSnap.id,
        code: data.code || "",
        name: data.name || "",
        fullName: data.fullName || "",
        address: data.address || "",
        logoUrl: data.logoUrl || "",
        hotline: data.hotline || "",
        zaloUrl: data.zaloUrl || "",
        status: data.status || "active",
        displayOrder: typeof data.displayOrder === 'number' ? data.displayOrder : 0,
        createdAt: data.createdAt,
        updatedAt: data.updatedAt
      });
    });
    return result;
  } catch (error) {
    return handleFirestoreError(error, OperationType.LIST, "companies");
  }
}

/**
 * Fetch a single company by ID
 */
export async function fetchCompanyById(companyId: string): Promise<Company | null> {
  try {
    const docRef = doc(db, "companies", companyId);
    const docSnap = await getDoc(docRef);
    if (!docSnap.exists()) return null;
    const data = docSnap.data();
    return {
      id: docSnap.id,
      code: data.code || "",
      name: data.name || "",
      fullName: data.fullName || "",
      address: data.address || "",
      logoUrl: data.logoUrl || "",
      hotline: data.hotline || "",
      zaloUrl: data.zaloUrl || "",
      status: data.status || "active",
      displayOrder: typeof data.displayOrder === 'number' ? data.displayOrder : 0,
      createdAt: data.createdAt,
      updatedAt: data.updatedAt
    };
  } catch (error) {
    return handleFirestoreError(error, OperationType.GET, `companies/${companyId}`);
  }
}

/**
 * Save / Update a company
 */
export async function saveCompany(companyId: string, companyData: Partial<Company>): Promise<void> {
  try {
    const docRef = doc(db, "companies", companyId);
    const cleanData = cleanUndefinedForFirestore({
      ...companyData,
      updatedAt: serverTimestamp()
    });
    delete cleanData.id;
    await setDoc(docRef, cleanData, { merge: true });
  } catch (error) {
    return handleFirestoreError(error, OperationType.WRITE, `companies/${companyId}`);
  }
}

/**
 * Fetch all users profile
 */
export async function fetchUserProfiles(): Promise<UserProfile[]> {
  try {
    const snap = await getDocs(collection(db, "users"));
    const list: UserProfile[] = [];
    snap.forEach(docSnap => {
      const data = docSnap.data();
      list.push({
        id: docSnap.id,
        email: data.email || docSnap.id,
        displayName: data.displayName || "",
        role: data.role || "user",
        status: data.status || "active",
        isActive: data.isActive !== false,
        phone: data.phone || data.phoneNumber || "",
        companyId: data.companyId || "",
        companyCode: data.companyCode || "",
        companyName: data.companyName || "",
        createdAt: data.createdAt,
        updatedAt: data.updatedAt
      });
    });
    return list;
  } catch (error) {
    return handleFirestoreError(error, OperationType.LIST, "users");
  }
}

/**
 * Update user company assignment
 */
export async function updateUserCompanyAndProfile(userId: string, updates: Partial<UserProfile>): Promise<void> {
  try {
    const userDocRef = doc(db, "users", userId);
    const cleanUpdates = cleanUndefinedForFirestore({
      ...updates,
      updatedAt: serverTimestamp()
    });
    delete cleanUpdates.id;
    await updateDoc(userDocRef, cleanUpdates);
  } catch (error) {
    return handleFirestoreError(error, OperationType.UPDATE, `users/${userId}`);
  }
}

/**
 * Fetch all archived deleted users profiles (Admin-only)
 */
export async function fetchDeletedUsers(): Promise<any[]> {
  try {
    const snap = await getDocs(collection(db, "deletedUsers"));
    const list: any[] = [];
    snap.forEach(docSnap => {
      const data = docSnap.data();
      list.push({
        id: docSnap.id,
        ...data
      });
    });
    return list;
  } catch (error) {
    return handleFirestoreError(error, OperationType.LIST, "deletedUsers");
  }
}


