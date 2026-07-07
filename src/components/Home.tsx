import React, { useState, useMemo } from 'react';
import { Search, Car as CarIcon, Sparkles, BookOpen, ChevronRight, Plus, LogOut, Layers, Menu, X, Settings2, Check, Eye } from 'lucide-react';
import { Vehicle, VehicleImage, Album, UserProfile, Company, MAX_DIRECT_SHARE_IMAGES } from '../types';
import { motion, AnimatePresence } from 'motion/react';
import { tokenizeSearchQuery, scoreImage, scoreAlbum, scoreVehicle, normalizeSearchText } from './searchUtils';

import { ToyotaHadongLogo } from './Logo';

interface HomeProps {
  onSelectCar: (car: Vehicle) => void;
  onSelectCarWithAlbum?: (car: Vehicle, tab: 'vehicle' | 'accessory' | null, albumId: string | null) => void;
  onSelectPhoto: (photo: VehicleImage, relatedAlbumName: string, containerPhotosList: VehicleImage[]) => void;
  vehicles: Vehicle[];
  albums: Album[];
  images: VehicleImage[];
  newlyAddedPhotos: VehicleImage[];
  onRefresh: () => Promise<void>;
  onOpenAdmin?: () => void;
  onOpenUpload?: () => void;
  userProfile?: { email: string; displayName: string; role: 'admin' | 'edit' | 'user'; status: 'active' | 'inactive'; companyId?: string; companyCode?: string; companyName?: string } | null;
  onLogout: () => void;
  isMultiSelectMode?: boolean;
  setIsMultiSelectMode?: (val: boolean) => void;
  selectedPhotoIds?: string[];
  togglePhotoSelection?: (photo: VehicleImage) => void;
  onSelectPhotosBatch?: (photos: VehicleImage[]) => void;
  onDeselectPhotosBatch?: (photoIds: string[]) => void;
  currentCompany?: Company;
}

interface LatestPhotoCardProps {
  key?: React.Key;
  photo: VehicleImage;
  albums: Album[];
  vehicles: Vehicle[];
  onSelectPhoto: (photo: VehicleImage, relatedAlbumName: string, containerPhotosList: VehicleImage[]) => void;
  newlyAddedPhotos: VehicleImage[];
  isMultiSelectMode?: boolean;
  selectedPhotoIds?: string[];
  togglePhotoSelection?: (photo: VehicleImage) => void;
}

function LatestPhotoCard({ 
  photo, 
  albums, 
  vehicles, 
  onSelectPhoto, 
  newlyAddedPhotos,
  isMultiSelectMode = false,
  selectedPhotoIds = [],
  togglePhotoSelection
}: LatestPhotoCardProps) {
  const [imageError, setImageError] = useState(false);

  // 1. Resolve vehicle name
  const associatedVehicle = vehicles.find(v => v.id === photo.vehicleId);
  // Support custom fields in photo payload if saved on the photo doc directly
  const carModelName = (photo as any).carModelName || (associatedVehicle ? associatedVehicle.name : 'Toyota');

  // 2. Resolve album and mainGroup name
  const albumObj = albums.find(al => photo.albumIds && photo.albumIds.includes(al.id));
  const albumName = albumObj ? albumObj.name : ((photo as any).albumName || 'Chung');
  const mainGroupName = (photo as any).mainGroup || albumName;

  // 3. Resolve display titles and accessories
  const isAccessory = photo.catalogType === 'accessory_images' || photo.status === 'approved' && (photo as any).accessoryName;
  const displayName = isAccessory && (photo as any).accessoryName 
    ? (photo as any).accessoryName 
    : (photo.title || albumName);

  const imgSrc = photo.thumbnailUrl || photo.imageUrl;
  const isSelected = selectedPhotoIds.includes(photo.id);

  const handleClick = () => {
    if (isMultiSelectMode && togglePhotoSelection) {
      togglePhotoSelection(photo);
    } else {
      onSelectPhoto(photo, albumName, newlyAddedPhotos);
    }
  };

  return (
    <div
      onClick={handleClick}
      className={`group relative h-40 bg-neutral-900 rounded-xl overflow-hidden shadow-sm border ${
        isMultiSelectMode 
          ? isSelected 
            ? 'border-[#EB0A1E] ring-2 ring-[#EB0A1E]/30 scale-[0.98]'
            : 'border-neutral-200 opacity-60 hover:opacity-90'
          : 'border-neutral-200 hover:border-neutral-450 hover:shadow-md'
      } cursor-pointer transition-all duration-300`}
    >
      {/* Checkbox indicator */}
      {isMultiSelectMode && (
        <div className="absolute top-2.5 right-2.5 z-10 select-none">
          <div className={`w-5 h-5 rounded-full border flex items-center justify-center transition-colors shadow-md ${
            isSelected 
              ? 'bg-[#EB0A1E] border-[#EB0A1E] text-white font-bold' 
              : 'bg-black/40 border-white/60 text-transparent'
          }`}>
            {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
          </div>
        </div>
      )}

      {/* Lightbox Trigger Under Select Mode */}
      {isMultiSelectMode && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onSelectPhoto(photo, albumName, newlyAddedPhotos);
          }}
          className="absolute bottom-2.5 right-2.5 z-10 p-1.5 rounded-lg bg-black/65 hover:bg-black/85 text-white/90 border border-white/10 flex items-center justify-center cursor-pointer transition-all active:scale-95"
          title="Xem lớn"
        >
          <Eye className="w-3.5 h-3.5" />
        </button>
      )}

      {imageError || !imgSrc ? (
        <div className="h-full w-full bg-neutral-950 flex flex-col items-center justify-center p-3 text-center border-2 border-dashed border-neutral-800">
          <span className="text-neutral-500 text-lg">🖼️</span>
          <span className="text-[10px] text-neutral-400 font-bold block mt-1 uppercase font-mono tracking-tight">Ảnh lỗi hoặc tải chậm</span>
          <span className="text-[9px] text-neutral-600 block leading-tight mt-0.5">Nhấp vào để xem trực tiếp</span>
        </div>
      ) : (
        <img
          src={imgSrc}
          alt={photo.title}
          onError={() => setImageError(true)}
          className={`h-full w-full object-cover transition-transform duration-500 group-hover:scale-110 ${
            isSelected ? 'opacity-70 scale-[1.02]' : 'opacity-90 hover:opacity-100'
          }`}
          loading="lazy"
          referrerPolicy="no-referrer"
        />
      )}
      
      {/* Shade mask bottom detail labels */}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/70 to-transparent p-3 flex flex-col justify-end pointer-events-none">
        <div className="flex items-center gap-1.5 flex-nowrap shrink-0 overflow-hidden leading-none mb-0.5">
          <span className="text-[9px] text-[#EB0A1E] font-extrabold tracking-tight uppercase shrink-0">
            {carModelName}
          </span>
          <span className="text-[8px] text-white/40 shrink-0">|</span>
          <span className="text-[9px] text-white/70 truncate font-mono uppercase">
            {mainGroupName}
          </span>
        </div>
        <p className="text-[11px] font-black text-white truncate leading-snug tracking-tight" title={photo.title}>
          {displayName}
        </p>
      </div>

      {/* Hover zoom indicator */}
      {!isMultiSelectMode && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity">
          <span className="bg-white/95 text-neutral-900 border border-white px-2.5 py-1 text-[10px] rounded font-bold tracking-tight">
            XEM NGAY
          </span>
        </div>
      )}
    </div>
  );
}

export default function Home({ 
  onSelectCar, 
  onSelectCarWithAlbum,
  onSelectPhoto, 
  vehicles, 
  albums, 
  images, 
  newlyAddedPhotos,
  onRefresh,
  onOpenAdmin,
  onOpenUpload,
  userProfile,
  onLogout,
  isMultiSelectMode = false,
  setIsMultiSelectMode,
  selectedPhotoIds = [],
  togglePhotoSelection,
  onSelectPhotosBatch,
  onDeselectPhotosBatch,
  currentCompany
}: HomeProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('Tất cả');
  const [homeMode, setHomeMode] = useState<'all' | 'car_images' | 'accessory_images'>('all');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchTab, setSearchTab] = useState<'photos' | 'albums'>('photos');

  // Debounce search query changes with 400ms delay as requested (YÊU CẦU 1)
  React.useEffect(() => {
    if (!searchQuery.trim()) {
      setDebouncedSearchQuery('');
      return;
    }
    const handler = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, 400);

    return () => {
      clearTimeout(handler);
    };
  }, [searchQuery]);

  // Helper function to format Toyota vehicle name
  const formatToyotaVehicleName = (name: string | null | undefined): string => {
    if (!name) return "";
    const clean = name.trim();
    return clean.toLowerCase().startsWith("toyota ")
      ? clean
      : `Toyota ${clean}`;
  };

  // Helper function to resolve and open an album in its correct context
  const handleOpenAlbum = (album: Album) => {
    let selectCarObj: Vehicle | undefined = undefined;

    if (album.vehicleId) {
      selectCarObj = vehicles.find(v => v.id === album.vehicleId);
    } else if (album.vehicleIds && album.vehicleIds.length > 0) {
      // Find first matching active vehicle
      for (const vId of album.vehicleIds) {
        const match = vehicles.find(v => v.id === vId && v.status === 'active');
        if (match) {
          selectCarObj = match;
          break;
        }
      }
    }

    // Default to the first active vehicle if no specific is mapping
    if (!selectCarObj) {
      selectCarObj = vehicles.find(v => v.status === 'active');
    }

    if (selectCarObj && onSelectCarWithAlbum) {
      onSelectCarWithAlbum(
        selectCarObj,
        album.catalogType === 'car_images' ? 'vehicle' : 'accessory',
        album.id
      );
    } else if (selectCarObj) {
      onSelectCar(selectCarObj);
    }
  };

  // Reset searchTab when query is emptied
  React.useEffect(() => {
    if (!searchQuery) {
      setSearchTab('photos');
    }
  }, [searchQuery]);

  const searchContainerRef = React.useRef<HTMLDivElement>(null);

  const handleLogoClick = () => {
    setSearchQuery('');
    setSelectedCategory('Tất cả');
    setHomeMode('all');
    setShowDropdown(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Handle click outside to close the search dropdown
  React.useEffect(() => {
    function handleClickOutside(event: MouseEvent | TouchEvent) {
      if (searchContainerRef.current && !searchContainerRef.current.contains(event.target as Node)) {
        setShowDropdown(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("touchstart", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("touchstart", handleClickOutside);
    };
  }, []);



  // Categories of cars
  const carCategories = ['Tất cả', 'Sedan', 'SUV', 'MPV', 'Bán tải'];

  // Smart suggestions dynamically generated from active approved photos in Firestore
  const suggestions = useMemo(() => {
    // Extract dynamic keywords from active images
    const activeImages = images.filter(img => {
      if (img.status !== 'approved') return false;
      if (img.isActive === false) return false;
      if (!img.imageUrl && !img.thumbnailUrl) return false;
      
      // Check if vehicle associated is active
      const associatedVehicle = vehicles.find(v => v.id === img.vehicleId);
      if (!associatedVehicle || associatedVehicle.status !== 'active') return false;
      return true;
    });

    const candidates: { label: string; count: number; source: string; score: number }[] = [];

    const addCandidate = (labelStr: string | undefined | null, source: string) => {
      if (!labelStr) return;
      const cleanLabel = labelStr.trim();
      if (cleanLabel.length < 3 || cleanLabel.length > 30) return;
      
      // Skip if it contains technical looking IDs
      if (/^[a-f0-9-]{10,}$/i.test(cleanLabel)) return; // GUID-like
      if (/^(image-|album-|vehicle-|car_images|accessory_images|active|inactive)/i.test(cleanLabel)) return;
      if (/^[0-9]+$/.test(cleanLabel)) return; // Number only

      const existing = candidates.find(c => c.label.toLowerCase() === cleanLabel.toLowerCase());
      if (existing) {
        existing.count += 1;
        if (cleanLabel !== existing.label) {
          if (cleanLabel !== cleanLabel.toLowerCase() && existing.label === existing.label.toLowerCase()) {
            existing.label = cleanLabel;
          }
        }
      } else {
        candidates.push({
          label: cleanLabel,
          count: 1,
          source,
          score: 0
        });
      }
    };

    // For each active approved photo, extract meaningful user keywords
    activeImages.forEach(img => {
      // 1. Vehicle name
      const veh = vehicles.find(v => v.id === img.vehicleId);
      if (veh) {
        addCandidate(veh.name, 'carModelName');
      }
      if ((img as any).carModelName) {
        addCandidate((img as any).carModelName, 'carModelName');
      }

      // 2. Album & group names
      if (img.albumIds && img.albumIds.length > 0) {
        img.albumIds.forEach(id => {
          const alb = albums.find(a => a.id === id);
          if (alb) {
            addCandidate(alb.name, 'albumName');
          }
        });
      }
      if ((img as any).albumName) {
        addCandidate((img as any).albumName, 'albumName');
      }
      if ((img as any).mainGroup) {
        addCandidate((img as any).mainGroup, 'mainGroup');
      }

      // 3. Accessory metadata
      if ((img as any).accessoryName) {
        addCandidate((img as any).accessoryName, 'accessoryName');
      }
      if ((img as any).accessoryCategory) {
        addCandidate((img as any).accessoryCategory, 'accessoryCategory');
      }

      // 4. Color metadata
      if (img.color) {
        addCandidate(img.color, 'color');
        const colorLower = img.color.toLowerCase();
        if (colorLower === 'trắng') addCandidate('Màu trắng', 'color');
        else if (colorLower === 'đỏ') addCandidate('Màu đỏ', 'color');
        else if (colorLower === 'đen') addCandidate('Màu đen', 'color');
        else if (colorLower === 'bạc') addCandidate('Màu bạc', 'color');
        else if (colorLower === 'xám') addCandidate('Màu xám', 'color');
        else if (colorLower === 'xanh') addCandidate('Màu xanh', 'color');
      }

      // 5. Explicit tags
      if (img.tags && img.tags.length > 0) {
        img.tags.forEach(t => {
          addCandidate(t, 'tag');
        });
      }
    });

    // Scoring to prioritize better keywords
    candidates.forEach(c => {
      let sourceMultiplier = 1.0;
      if (c.source === 'carModelName') sourceMultiplier = 2.0;
      else if (c.source === 'albumName') sourceMultiplier = 1.7;
      else if (c.source === 'mainGroup') sourceMultiplier = 1.4;
      else if (c.source === 'accessoryName') sourceMultiplier = 1.5;
      else if (c.source === 'color') sourceMultiplier = 1.2;
      else if (c.source === 'tag') sourceMultiplier = 1.0;

      c.score = c.count * sourceMultiplier;
    });

    const sorted = candidates.sort((a, b) => b.score - a.score);

    // Limit to 5 - 8 keywords
    const result = sorted.slice(0, 8).map(c => ({
      label: c.label,
      query: c.label,
      count: c.count,
      source: c.source
    }));

    // Temporary console log debug as requested
    console.log("Generated search suggestions:", result);

    return result;
  }, [images, vehicles, albums]);

  // Performance logging helpers (YÊU CẦU 10)
  const performanceLoggingStart = (label: string) => {
    if (process.env.NODE_ENV !== 'production') {
      console.time(label);
    }
  };
  const performanceLoggingEnd = (label: string) => {
    if (process.env.NODE_ENV !== 'production') {
      console.timeEnd(label);
    }
  };

  // YÊU CẦU 3 & 7: Tạo search index nhẹ trên client sử dụng useMemo để pre-index album
  const indexedAlbums = useMemo(() => {
    return albums.map(album => {
      const parentVehicle = vehicles.find(v => v.id === album.vehicleId);
      const vehicleName = parentVehicle ? parentVehicle.name : '';
      const vehicleNames = album.vehicleIds && album.vehicleIds.length > 0
        ? album.vehicleIds.map(vId => vehicles.find(v => v.id === vId)?.name || '').filter(Boolean).join(' ')
        : '';
        
      const parts = [
        album.name || '',
        vehicleName,
        vehicleNames,
        album.catalogType === 'car_images' ? 'ảnh xe car images' : 'phụ kiện accessory images',
        album.scope || '',
        ((album as any).tags || []).join(' ')
      ];
      
      return {
        ...album,
        parentVehicle,
        normalizedSearchText: normalizeSearchText(parts.join(' '))
      };
    });
  }, [albums, vehicles]);

  // YÊU CẦU 3 & 7: Tạo search index nhẹ trên client sử dụng useMemo để pre-index hình ảnh
  const indexedImages = useMemo(() => {
    return images.map(img => {
      const parentVehicle = vehicles.find(v => v.id === img.vehicleId);
      const vehicleName = parentVehicle ? parentVehicle.name : '';
      
      const associatedAlbums = albums.filter(al => img.albumIds?.includes(al.id));
      const albumNames = associatedAlbums.map(al => al.name).join(' ');
      const primaryAlbumName = associatedAlbums[0] ? associatedAlbums[0].name : 'Chung';
      
      const parts = [
        img.title || '',
        vehicleName,
        albumNames,
        (img.tags || []).join(' '),
        img.color || '',
        img.version || '',
        img.note || '',
        (img as any).description || '',
        img.catalogType === 'car_images' ? 'ảnh xe car images' : 'phụ kiện accessory images',
        (img as any).accessoryCategory || ''
      ];
      
      return {
        ...img,
        parentVehicle,
        primaryAlbumName,
        associatedAlbums,
        normalizedSearchText: normalizeSearchText(parts.join(' '))
      };
    });
  }, [images, vehicles, albums]);

  // Dynamic search list across live client database with token-matching and scoring
  const searchResults = useMemo(() => {
    performanceLoggingStart("quick-search");
    
    // YÊU CẦU 2: Chỉ tìm kiếm khi độ dài từ khóa tối thiểu là 2 ký tự
    const activeQuery = debouncedSearchQuery.trim();
    if (activeQuery.length < 2) {
      performanceLoggingEnd("quick-search");
      return { cars: [], albums: [], photos: [] };
    }
    
    const tokens = tokenizeSearchQuery(activeQuery);
    if (tokens.length === 0) {
      performanceLoggingEnd("quick-search");
      return { cars: [], albums: [], photos: [] };
    }

    // Get roles
    const isViewer = !userProfile || userProfile.role === 'user';

    // 1. Search vehicles matching name, category
    const scoredCarsList: { car: Vehicle; score: number }[] = [];
    vehicles.forEach(c => {
      // If Viewer, we only show active status vehicles
      if (isViewer && c.status !== 'active') return;

      const score = scoreVehicle(c, activeQuery, tokens);
      if (score > 0) {
        scoredCarsList.push({ car: c, score });
      }
    });
    // Sort cars by score descending
    scoredCarsList.sort((a, b) => b.score - a.score);
    const carsList = scoredCarsList.map(item => item.car);

    // 2. Search albums matching name, vehicle
    const scoredAlbumsList: { album: Album; score: number }[] = [];
    indexedAlbums.forEach(al => {
      // If Viewer, only show active status albums
      if (isViewer && al.status !== 'active') return;

      const parentVehicle = vehicles.find(v => v.id === al.vehicleId);
      if (!parentVehicle) return;
      if (isViewer && parentVehicle.status !== 'active') return;

      // Clean fast search check first: matched tokens on pre-computed search strings
      const matchesAll = tokens.every(tok => al.normalizedSearchText.includes(tok));
      if (!matchesAll) return;

      const score = scoreAlbum(al, activeQuery, tokens, parentVehicle);
      if (score > 0) {
        // Viewer only sees albums that have at least one approved image
        if (isViewer) {
          const hasImage = indexedImages.some(img => 
            img.vehicleId === al.vehicleId && 
            img.albumIds?.includes(al.id) && 
            img.status === 'approved'
          );
          if (!hasImage) return;
        }
        scoredAlbumsList.push({ album: al, score });
      }
    });
    // Sort albums by score descending
    scoredAlbumsList.sort((a, b) => b.score - a.score);
    const albumsList = scoredAlbumsList.map(item => item.album);

    // 3. Search photos matching search text & tokens
    const scoredPhotos: { photo: VehicleImage; car: Vehicle; albumName: string; score: number }[] = [];
    const searchImages = isViewer ? indexedImages.filter(img => img.status === 'approved') : indexedImages;

    searchImages.forEach(img => {
      if (!img.parentVehicle) return;
      if (isViewer && img.parentVehicle.status !== 'active') return;

      // Clean fast search check: matched tokens on pre-computed search strings
      const matchesAll = tokens.every(tok => img.normalizedSearchText.includes(tok));
      if (!matchesAll) return;

      const score = scoreImage(img, activeQuery, tokens, img.parentVehicle, img.associatedAlbums);
      if (score > 0) {
        scoredPhotos.push({ 
          photo: img, 
          car: img.parentVehicle, 
          albumName: img.primaryAlbumName, 
          score 
        });
      }
    });

    // Sort scored photos by score descending
    scoredPhotos.sort((a, b) => b.score - a.score);

    performanceLoggingEnd("quick-search");

    return { 
      cars: carsList, 
      albums: albumsList, 
      photos: scoredPhotos 
    };
  }, [debouncedSearchQuery, vehicles, indexedAlbums, indexedImages, userProfile]);

  // YÊU CẦU 7: Khai báo rõ các phần useMemo theo đúng danh sách thiết kế
  const albumSearchResults = useMemo(() => {
    return searchResults.albums;
  }, [searchResults.albums]);

  const imageSearchResults = useMemo(() => {
    return searchResults.photos;
  }, [searchResults.photos]);

  const limitedAlbumResults = useMemo(() => {
    return searchResults.albums.slice(0, 6);
  }, [searchResults.albums]);

  const limitedImageResults = useMemo(() => {
    return searchResults.photos.slice(0, 8);
  }, [searchResults.photos]);

  const currentVisiblePhotos = useMemo(() => {
    if (debouncedSearchQuery.trim().length >= 2) {
      return searchResults.photos.map(p => p.photo);
    } else {
      return newlyAddedPhotos;
    }
  }, [debouncedSearchQuery, searchResults.photos, newlyAddedPhotos]);

  const handleSelectAll = () => {
    if (onSelectPhotosBatch) {
      onSelectPhotosBatch(currentVisiblePhotos);
    }
  };

  const handleDeselectAll = () => {
    if (onDeselectPhotosBatch) {
      onDeselectPhotosBatch(selectedPhotoIds);
    }
  };

  // Trigger search with smooth scroll helper
  const triggerSearch = (term: string) => {
    setSearchQuery(term);
    setSelectedCategory('Tất cả');
    setShowDropdown(false);
    setTimeout(() => {
      const el = document.getElementById('search-full-results-section');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 150);
  };

  // View all results helper
  const viewAllResults = () => {
    setShowDropdown(false);
    setTimeout(() => {
      const el = document.getElementById('search-full-results-section');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 120);
  };

  // Filtered cars list by select category
  const filteredCars = useMemo(() => {
    if (selectedCategory === 'Tất cả') return vehicles;
    return vehicles.filter(car => car.category === selectedCategory);
  }, [selectedCategory, vehicles]);

  return (
    <div id="homepage" className="bg-neutral-50 min-h-screen pb-24">
      
      {/* Toyota Brand Navigation Header */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-neutral-200 px-4 py-3.5 select-none">
        
        {/* Desktop Header */}
        <div className="hidden sm:flex max-w-7xl mx-auto items-center justify-between">
          <button
            type="button"
            onClick={handleLogoClick}
            aria-label="Về trang chủ"
            title="Về trang chủ"
            className="flex items-center text-left hover:opacity-85 active:scale-[0.98] transition-all cursor-pointer p-1.5 -m-1.5 rounded-lg focus:outline-none shrink-0"
          >
            <ToyotaHadongLogo className="h-8 md:h-11" companyName={currentCompany?.name} companyLogoUrl={currentCompany?.logoUrl} />
          </button>
          
          <div className="flex items-center gap-2">
            {onOpenUpload && (
              <button
                onClick={onOpenUpload}
                className="text-xs font-bold px-3 py-1.5 bg-[#EB0A1E] border border-[#EB0A1E] text-white rounded-lg hover:bg-red-600 active:bg-red-700 transition-all flex items-center gap-1.5 cursor-pointer shadow-sm text-[11px]"
              >
                <Plus className="w-3.5 h-3.5" />
                Upload ảnh mới
              </button>
            )}
            {onOpenAdmin && (
              <button
                onClick={onOpenAdmin}
                className="text-xs font-bold px-3 py-1.5 bg-neutral-900 border border-neutral-800 text-white rounded-lg hover:bg-neutral-800 hover:text-red-400 active:bg-neutral-950 transition-all flex items-center gap-1.5 cursor-pointer shadow-sm text-[11px]"
              >
                <Sparkles className="w-3.5 h-3.5 text-red-500" />
                Quản trị
              </button>
            )}

            {userProfile ? (
              <div className="flex items-center gap-2.5 border-l border-neutral-200 pl-3.5">
                <div className="text-right">
                  <div className="text-[11px] font-bold text-neutral-800 leading-none">{userProfile.displayName}</div>
                  <div className="text-[8px] font-bold uppercase font-mono mt-0.5 tracking-widest leading-none px-1.5 py-0.5 rounded text-white bg-neutral-900 shadow-sm border border-neutral-850 inline-block font-sans" style={{ backgroundColor: userProfile.role === 'admin' ? '#EB0A1E' : userProfile.role === 'edit' ? '#2563EB' : '#4B5563' }}>
                    {userProfile.role}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onLogout}
                  className="flex items-center gap-1.5 px-2.5 py-1 text-[11px] border border-neutral-200 hover:border-[#EB0A1E] text-neutral-500 hover:text-[#EB0A1E] hover:bg-red-50 rounded-lg transition-all cursor-pointer font-bold shrink-0 shadow-sm"
                  title="Đăng xuất"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Đăng xuất</span>
                </button>
              </div>
            ) : (
              <span className="text-xs bg-neutral-100 text-neutral-600 font-mono px-3 py-1.5 rounded-lg border border-neutral-200">
                Toàn quyền đại lý v2.0
              </span>
            )}
          </div>
        </div>

        {/* Mobile Header (Hidden on Desktop) */}
        <div className="flex sm:hidden items-center justify-between">
          <button
            type="button"
            onClick={handleLogoClick}
            aria-label="Về trang chủ"
            className="flex items-center text-left hover:opacity-85 active:scale-[0.98] transition-all cursor-pointer focus:outline-none shrink-0"
          >
            <ToyotaHadongLogo className="h-6" showText={true} textColor="text-neutral-900" subtextColor="text-neutral-500" companyName={currentCompany?.name} companyLogoUrl={currentCompany?.logoUrl} />
          </button>

          <div className="flex items-center gap-1.5 relative">
            {userProfile && (
              <span 
                className="text-[8px] font-bold uppercase font-mono tracking-widest leading-none px-2 py-1 rounded text-white select-none mr-1"
                style={{ backgroundColor: userProfile.role === 'admin' ? '#EB0A1E' : userProfile.role === 'edit' ? '#2563EB' : '#4B5563' }}
              >
                {userProfile.role}
              </span>
            )}

            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="flex items-center justify-center w-10 h-10 rounded-xl bg-neutral-100 active:bg-neutral-200 text-neutral-700 transition-all cursor-pointer border border-neutral-200/45"
              aria-label="Mở menu điều hướng"
            >
              {mobileMenuOpen ? <X className="w-5 h-5 text-neutral-600" /> : <Menu className="w-5 h-5 text-neutral-600" />}
            </button>

            <AnimatePresence>
              {mobileMenuOpen && (
                <>
                  <div 
                    className="fixed inset-0 z-40 bg-transparent" 
                    onClick={() => setMobileMenuOpen(false)} 
                  />
                  
                  <motion.div
                    initial={{ opacity: 0, scale: 0.95, y: -8 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95, y: -8 }}
                    transition={{ duration: 0.15 }}
                    className="absolute right-0 top-12 z-50 w-52 bg-white rounded-2xl border border-neutral-200 shadow-xl overflow-hidden py-1.5 flex flex-col text-left font-sans"
                  >
                    <div className="px-3 py-2 border-b border-neutral-100 bg-neutral-50/50 mb-1">
                      <div className="text-[11px] font-bold text-neutral-800 truncate">{userProfile?.displayName}</div>
                      <div className="text-[9px] text-neutral-400 font-mono truncate">{userProfile?.email}</div>
                    </div>

                    {userProfile && userProfile.role !== 'user' && onOpenUpload && (
                      <button
                        onClick={() => {
                          setMobileMenuOpen(false);
                          onOpenUpload();
                        }}
                        className="flex items-center gap-2.5 px-3.5 py-2.5 text-xs text-neutral-700 hover:bg-neutral-50 active:bg-neutral-100 hover:text-[#EB0A1E] font-medium transition-colors w-full text-left cursor-pointer"
                      >
                        <Plus className="w-4 h-4 text-neutral-500" />
                        <span>Upload ảnh mới</span>
                      </button>
                    )}

                    {onOpenAdmin && (
                      <button
                        onClick={() => {
                          setMobileMenuOpen(false);
                          onOpenAdmin();
                        }}
                        className="flex items-center gap-2.5 px-3.5 py-2.5 text-xs text-neutral-700 hover:bg-neutral-50 active:bg-neutral-100 font-medium transition-colors w-full text-left cursor-pointer"
                      >
                        <Settings2 className="w-4 h-4 text-neutral-500" />
                        <span>Quản trị hệ thống</span>
                      </button>
                    )}

                    <button
                      onClick={() => {
                        setMobileMenuOpen(false);
                        onLogout();
                      }}
                      className="flex items-center gap-2.5 px-3.5 py-2.5 text-xs text-rose-600 hover:bg-rose-50 active:bg-rose-100 font-medium transition-colors border-t border-neutral-100 mt-1 w-full text-left cursor-pointer"
                    >
                      <LogOut className="w-4 h-4 text-rose-500" />
                      <span>Đăng xuất</span>
                    </button>
                  </motion.div>
                </>
              )}
            </AnimatePresence>
          </div>
        </div>
      </header>

      {/* Hero Search Section - Luxurious Toyota RED Background theme */}
      <section className="relative bg-neutral-950 text-white py-16 md:py-24 px-4 border-b border-neutral-900 z-20">
        {/* Background container wrapper that handles the overflow of blur lights safely and prevents horizontal scrollbar, while keeping search dropdown visible */}
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-neutral-900 via-[#181818] to-black opacity-95" />
          {/* Subtle grid accent background */}
          <div className="absolute inset-0 bg-[linear-gradient(to_right,#80808012_1px,transparent_1px),linear-gradient(to_bottom,#80808012_1px,transparent_1px)] bg-[size:24px_24px]" />
          {/* Top-right soft light reflection */}
          <div className="absolute top-[-100px] right-[-100px] w-96 h-96 bg-[#EB0A1E]/15 rounded-full blur-3xl pointer-events-none" />
        </div>

        <div className="max-w-4xl mx-auto text-center relative z-10 space-y-6">
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            className="space-y-4"
          >
            <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#EB0A1E]/10 border border-[#EB0A1E]/20 text-xs text-[#ff3344] font-bold font-mono tracking-wide uppercase">
              HỖ TRỢ TƯ VẤN BÁN HÀNG
            </span>
            
            <div className="space-y-1">
              <span className="block text-xs md:text-sm font-bold tracking-widest text-[#ff3344] uppercase font-sans">
                {currentCompany?.name || "Toyota Hà Đông"}
              </span>
              <h1 className="text-4xl md:text-5xl lg:text-6xl font-black tracking-tight leading-none text-white font-sans">
                Photo Gallery
              </h1>
            </div>
            
            <p className="text-neutral-400 text-sm md:text-base max-w-2xl mx-auto font-light leading-relaxed">
              Tra cứu nhanh ảnh xe, ảnh phụ kiện phục vụ tư vấn khách hàng tại {currentCompany?.name || "Toyota Hà Đông"}.
            </p>
          </motion.div>

          {/* LARGE SEARCH BAR */}
          <div ref={searchContainerRef} className="max-w-2xl mx-auto relative pt-4 space-y-4">
            <div className="relative">
              <input
                id="search-input-main"
                type="text"
                placeholder="Tìm dòng xe, màu xe, nội thất, phụ kiện..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setShowDropdown(true);
                }}
                onFocus={() => {
                  if (searchQuery.trim().length > 0) {
                    setShowDropdown(true);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    setShowDropdown(false);
                    setTimeout(() => {
                      const el = document.getElementById('search-full-results-section');
                      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }, 120);
                  }
                }}
                className="w-full bg-white/5 border border-white/15 focus:border-[#ff3344]/50 focus:bg-white/10 rounded-2xl py-4.5 pl-12 pr-6 text-base text-white placeholder-neutral-500 focus:outline-none transition-all shadow-xl"
              />
              <Search className="absolute left-4 top-5 w-5 h-5 text-neutral-400" />
            </div>

            {/* Smart Suggestions Chips */}
            {suggestions.length > 0 && (
              <div className="flex flex-col md:flex-row items-center justify-center gap-2.5 text-xs max-w-full overflow-hidden px-2 mt-2">
                <span className="text-neutral-400 font-bold shrink-0 uppercase tracking-wider text-[10px] md:text-xs">
                  Đang có trong thư viện:
                </span>
                <div className="flex items-center gap-2 overflow-x-auto pb-1 md:pb-0 max-w-full justify-start md:justify-center w-full md:w-auto -mx-2 px-2 md:-mx-0 md:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {suggestions.map((sug, i) => (
                    <button
                      key={i}
                      onClick={() => triggerSearch(sug.query)}
                      className="bg-white/5 hover:bg-white/12 active:bg-white/20 border border-white/10 hover:border-white/20 text-neutral-200 px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all shadow-sm shrink-0 cursor-pointer"
                    >
                      {sug.label} <span className="opacity-40 text-[9px] font-mono font-bold">({sug.count})</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {searchQuery && showDropdown && (
              <div 
                id="search-autocomplete-results"
                className="absolute top-full left-1/2 -translate-x-1/2 w-[calc(100vw-32px)] md:w-[760px] mt-3 bg-white border border-neutral-200 shadow-2xl rounded-2xl p-4 text-left flex flex-col z-[1000] max-h-[58vh] overflow-hidden text-neutral-900 animate-fade-in"
              >
                {/* Sticky Header inside dropdown */}
                <div className="bg-white sticky top-0 z-10 flex items-center justify-between text-xs text-neutral-500 border-b border-neutral-100 pb-2.5 mb-2 shrink-0">
                  <span className="font-semibold flex items-center gap-1.5 text-neutral-800">
                    <Search className="w-4 h-4 text-[#EB0A1E] shrink-0" />
                    {searchQuery.trim().length < 2 ? (
                      <span>Tìm kiếm nhanh</span>
                    ) : (
                      <span>Xem nhanh kết quả cho &ldquo;{searchQuery}&rdquo;</span>
                    )}
                  </span>
                  <div className="flex items-center gap-3">
                    {searchQuery.trim().length >= 2 && (
                      <>
                        <button 
                          onClick={() => {
                            setSearchTab('photos');
                            viewAllResults();
                          }} 
                          className="text-[#EB0A1E] font-bold hover:underline cursor-pointer text-xs"
                        >
                          Xem tất cả ảnh ({searchResults.photos.length})
                        </button>
                        <span className="text-neutral-300">|</span>
                      </>
                    )}
                    <button 
                      onClick={() => {
                        setSearchQuery('');
                        setShowDropdown(false);
                      }} 
                      className="text-neutral-500 font-bold hover:underline cursor-pointer"
                    >
                      Xóa bỏ
                    </button>
                  </div>
                </div>

                {/* Scrollable list content */}
                <div className="min-h-0 flex-1 overflow-y-auto space-y-4 pr-1.5 scrollbar-thin">
                  
                  {searchQuery.trim().length < 2 ? (
                    /* YÊU CẦU 2: Gợi ý bối cảnh nhập tối thiểu 2 ký tự */
                    <div className="text-center py-8 px-4 bg-neutral-50 rounded-xl border border-dashed border-neutral-200">
                      <p className="text-sm font-bold text-neutral-600">
                        Nhập ít nhất 2 ký tự để tìm kiếm.
                      </p>
                    </div>
                  ) : searchQuery !== debouncedSearchQuery ? (
                    /* Debounce typing loading feedback indicator */
                    <div className="text-center py-10 px-4 space-y-2">
                      <div className="w-6 h-6 border-2 border-[#EB0A1E] border-t-transparent rounded-full animate-spin mx-auto"></div>
                      <p className="text-xs font-bold text-neutral-500">Đang tìm kiếm...</p>
                    </div>
                  ) : (
                    <>
                      {/* Vehicles match (Dòng xe phù hợp) */}
                      {searchResults.cars.length > 0 && (
                        <div className="space-y-1.5">
                          <p className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider font-mono">Dòng xe phù hợp ({searchResults.cars.length})</p>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5">
                            {searchResults.cars.slice(0, 3).map((car) => (
                              <button
                                key={car.id}
                                type="button"
                                onClick={() => {
                                  onSelectCar(car);
                                  setSearchQuery('');
                                  setShowDropdown(false);
                                }}
                                className="w-full min-h-11 flex items-center justify-between px-3 py-2 rounded-xl bg-neutral-50 hover:bg-neutral-100 border border-neutral-200 cursor-pointer transition-colors"
                              >
                                <span className="text-xs font-bold text-neutral-850 truncate">{car.name} <span className="text-[10px] text-neutral-500 font-normal font-mono">({car.category})</span></span>
                                <ChevronRight className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* YÊU CẦU 8: Ưu tiên hiển thị Albums match trước Photos match */}
                      {limitedAlbumResults.length > 0 && (
                        <div className="space-y-1.5 border-b border-neutral-100 pb-2">
                          <div className="flex items-center justify-between">
                            <p className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider font-mono">
                              Album phù hợp ({searchResults.albums.length})
                            </p>
                            {searchResults.albums.length > 6 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSearchTab('albums');
                                  viewAllResults();
                                }}
                                className="text-[10px] text-[#EB0A1E] font-bold hover:underline cursor-pointer"
                              >
                                Xem tất cả album &rarr;
                              </button>
                            )}
                          </div>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5">
                            {limitedAlbumResults.map((album) => {
                              const car = vehicles.find(v => v.id === album.vehicleId);
                              let associatedCarName = "";
                              if (car) {
                                associatedCarName = car.name;
                              } else if (album.vehicleIds && album.vehicleIds.length > 0) {
                                const matchingCarObj = vehicles.find(v => album.vehicleIds?.includes(v.id) && v.status === 'active');
                                if (matchingCarObj) {
                                  associatedCarName = matchingCarObj.name;
                                }
                              }
                              
                              if (!associatedCarName) {
                                  associatedCarName = "Dòng xe Toyota";
                              }

                              return (
                                <button
                                  key={album.id}
                                  type="button"
                                  onClick={() => {
                                    handleOpenAlbum(album);
                                    setSearchQuery('');
                                    setShowDropdown(false);
                                  }}
                                  className="w-full flex items-center gap-2 px-3 py-2 rounded-xl bg-neutral-50 hover:bg-neutral-100 border border-neutral-200 text-left text-xs cursor-pointer transition-all"
                                >
                                  <img 
                                    src={album.coverImageUrl || 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?q=80&w=200&auto=format&fit=crop'} 
                                    className="w-9 h-9 rounded-lg object-cover border border-neutral-200 shrink-0" 
                                    referrerPolicy="no-referrer"
                                    loading="lazy" 
                                  />
                                  <div className="min-w-0 flex-1">
                                    <p className="font-bold text-neutral-800 truncate">{album.name}</p>
                                    <p className="text-[9px] text-neutral-400 font-mono uppercase">Dành cho {associatedCarName}</p>
                                  </div>
                                  <ChevronRight className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Photos match section (YÊU CẦU 4 & 5 & 8) */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <p className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider font-mono">
                            Ảnh phù hợp ({searchResults.photos.length})
                          </p>
                          {searchResults.photos.length > 8 && (
                            <button
                              type="button"
                              onClick={() => {
                                  setSearchTab('photos');
                                  viewAllResults();
                              }}
                              className="text-[10px] text-[#EB0A1E] font-bold hover:underline cursor-pointer"
                            >
                              Xem tất cả ảnh phù hợp &rarr;
                            </button>
                          )}
                        </div>
                        {limitedImageResults.length > 0 ? (
                          <div className="space-y-2">
                            {limitedImageResults.map(({ photo, car, albumName }) => (
                              <button
                                key={photo.id}
                                type="button"
                                onClick={() => {
                                  // YÊU CẦU 9: Giữ đúng context danh sách ảnh khớp khi xem
                                  const list = searchResults.photos.map(p => p.photo);
                                  onSelectPhoto(photo, albumName, list);
                                  setSearchQuery('');
                                  setShowDropdown(false);
                                }}
                                className="w-full flex items-center gap-3 p-2.5 rounded-xl bg-neutral-50 hover:bg-neutral-100 border border-neutral-200 text-left cursor-pointer transition-all"
                              >
                                <div className="w-14 h-10 md:w-16 md:h-11 rounded-lg overflow-hidden border border-neutral-100 shrink-0 bg-neutral-100">
                                  {/* YÊU CẦU 5: Chỉ dùng thumbnailUrl nhẹ, tuyệt đối không render ảnh full-size */}
                                  <img 
                                    src={photo.thumbnailUrl || photo.imageUrl || 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?q=80&w=200&auto=format&fit=crop'} 
                                    className="w-full h-full object-cover" 
                                    referrerPolicy="no-referrer"
                                    loading="lazy"
                                  />
                                </div>
                                <div className="min-w-0 flex-1 flex flex-col justify-center space-y-0.5">
                                  <div className="flex items-center gap-2">
                                    <span className="font-bold text-neutral-800 truncate text-xs md:text-sm">{photo.title}</span>
                                    <span className={`px-1.5 py-0.5 text-[8.5px] font-bold uppercase rounded-md shrink-0 font-sans tracking-tight border ${
                                      photo.catalogType === 'car_images'
                                        ? 'bg-red-50 text-red-700 border-red-200'
                                        : 'bg-blue-50 text-blue-700 border-blue-200'
                                    }`}>
                                      {photo.catalogType === 'car_images' ? 'Ảnh xe' : 'Phụ kiện'}
                                    </span>
                                  </div>
                                  <p className="text-[10px] text-neutral-500">Dòng xe: <span className="font-semibold text-neutral-700">{car.name}</span> &bull; Album: <span className="font-medium text-neutral-600">{albumName}</span></p>
                                </div>
                                <ChevronRight className="w-4 h-4 text-neutral-400 shrink-0" />
                              </button>
                            ))}
                          </div>
                        ) : (
                          <div className="text-center py-6 px-4 bg-neutral-50 rounded-xl border border-dashed border-neutral-200">
                            <p className="text-xs font-bold text-neutral-700">
                              Không tìm thấy hình ảnh phù hợp. Vui lòng nhập lại từ khóa khác.
                            </p>
                          </div>
                        )}
                      </div>

                      {/* Empty state within dropdown if everything is 0 */}
                      {searchResults.cars.length === 0 && searchResults.albums.length === 0 && searchResults.photos.length === 0 && (
                        <div className="text-center py-6 px-4 bg-neutral-50 rounded-xl border border-dashed border-neutral-200">
                          <p className="text-xs font-bold text-neutral-750">
                            Không tìm thấy ảnh phù hợp. Hãy thử tìm theo tên xe, màu xe, nội thất hoặc phụ kiện.
                          </p>
                        </div>
                      )}
                    </>
                  )}

                </div>

                {/* Sticky Footer: Double search results redirection buttons (YÊU CẦU 6: Tách rõ quick search và full search) */}
                {searchQuery.trim().length >= 2 && searchQuery === debouncedSearchQuery && (
                  <div className="border-t border-neutral-150 pt-3 mt-2 shrink-0 bg-white flex flex-col sm:flex-row gap-2">
                    {searchResults.albums.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchTab('albums');
                          viewAllResults();
                        }}
                        className="flex-1 py-2.5 bg-neutral-100 hover:bg-neutral-250 text-neutral-800 border border-neutral-250 text-xs font-bold rounded-xl tracking-wider uppercase transition-colors text-center cursor-pointer inline-flex items-center justify-center gap-1.5"
                      >
                        <Layers className="w-3.5 h-3.5 text-[#EB0A1E]" />
                        Xem tất cả album phù hợp ({searchResults.albums.length})
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setSearchTab('photos');
                        viewAllResults();
                      }}
                      className={`py-2.5 bg-[#EB0A1E] hover:bg-[#ff1e32] text-white text-xs font-bold rounded-xl tracking-wider uppercase transition-colors text-center cursor-pointer shadow-md inline-flex items-center justify-center gap-1.5 ${
                        searchResults.albums.length > 0 ? 'flex-1' : 'w-full'
                      }`}
                    >
                      Xem tất cả ảnh phù hợp ({searchResults.photos.length}) &darr;
                    </button>
                  </div>
                )}

              </div>
            )}
          </div>

          {/* TWO QUICK ACTION BUTTONS */}
          <div className="flex items-center justify-center gap-4 pt-4 max-w-sm mx-auto">
            <button
              id="btn-quick-vehicle-category"
              onClick={() => {
                setHomeMode('car_images');
                setSelectedCategory('Tất cả');
                setTimeout(() => {
                  const element = document.getElementById('catalog-grid-section');
                  if (element) element.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }, 80);
              }}
              className="flex-1 flex items-center justify-center gap-2 border border-white/20 hover:border-white/40 bg-white/5 hover:bg-white/10 text-white font-semibold py-3 px-5 rounded-xl text-sm transition-all shadow-md group cursor-pointer"
            >
              <CarIcon className="w-4 h-4 text-[#EB0A1E] group-hover:scale-110 transition-transform" /> Ảnh xe
            </button>
            <button
              id="btn-quick-accessory-category"
              onClick={() => {
                setHomeMode('accessory_images');
                setSelectedCategory('Tất cả');
                setTimeout(() => {
                  const element = document.getElementById('catalog-grid-section');
                  if (element) element.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }, 80);
              }}
              className="flex-1 flex items-center justify-center gap-2 bg-[#EB0A1E] hover:bg-[#ff1e32] text-white font-bold py-3 px-5 rounded-xl text-sm transition-all shadow-lg hover:translate-y-[-1px] cursor-pointer"
            >
              <Sparkles className="w-4 h-4" /> Ảnh phụ kiện
            </button>
          </div>

        </div>
      </section>

      {searchQuery.trim() ? (
        <>
          {/* CORE ALL MATCHING SEARCH RESULT PANEL */}
          <section id="search-full-results-section" className="max-w-7xl mx-auto px-4 md:px-8 mt-12 space-y-8 scroll-mt-24">
            <div className="bg-white rounded-3xl border border-neutral-200 p-6 md:p-8 shadow-sm space-y-6">
              
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-neutral-100 pb-5">
                <div className="space-y-1 block max-w-full">
                  <h2 className="text-xl md:text-2xl font-black text-neutral-900 tracking-tight truncate">
                    {searchTab === 'photos' 
                      ? `Ảnh phù hợp với "${searchQuery}"`
                      : `Album phù hợp với "${searchQuery}"`
                    }
                  </h2>
                  <p className="text-sm text-neutral-500 font-semibold">
                    {searchTab === 'photos' ? (
                      <>Tìm thấy <span className="text-[#EB0A1E] font-bold">{searchResults.photos.length}</span> ảnh phù hợp</>
                    ) : (
                      <>Tìm thấy <span className="text-[#EB0A1E] font-bold">{searchResults.albums.length}</span> album phù hợp</>
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="self-start md:self-auto px-4 py-2 bg-neutral-100 hover:bg-[#EB0A1E] hover:text-white text-neutral-800 text-xs font-bold rounded-xl transition-all cursor-pointer shadow-sm border border-neutral-200"
                >
                  Xóa tìm kiếm
                </button>
              </div>

              {/* TABS SELECTOR */}
              <div className="flex border-b border-neutral-150 pb-px mb-6 whitespace-nowrap overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <button
                  type="button"
                  onClick={() => setSearchTab('photos')}
                  className={`px-5 py-3 font-extrabold text-xs tracking-wider uppercase border-b-2 transition-all cursor-pointer ${
                    searchTab === 'photos'
                      ? 'border-[#EB0A1E] text-[#EB0A1E]'
                      : 'border-transparent text-neutral-500 hover:text-neutral-800'
                  }`}
                >
                  Ảnh phù hợp ({searchResults.photos.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSearchTab('albums')}
                  className={`px-5 py-3 font-extrabold text-xs tracking-wider uppercase border-b-2 transition-all cursor-pointer ${
                    searchTab === 'albums'
                      ? 'border-[#EB0A1E] text-[#EB0A1E]'
                      : 'border-transparent text-neutral-500 hover:text-neutral-800'
                  }`}
                >
                  Album phù hợp ({searchResults.albums.length})
                </button>
              </div>

              {searchTab === 'photos' ? (
                /* Photos matches grid */
                searchResults.photos.length > 0 ? (
                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
                    {searchResults.photos.map(({ photo, car, albumName }) => {
                      const isSelected = selectedPhotoIds?.includes(photo.id);
                      const handleCardClick = () => {
                        if (isMultiSelectMode && togglePhotoSelection) {
                          togglePhotoSelection(photo);
                        } else {
                          const allPhotosList = searchResults.photos.map(p => p.photo);
                          onSelectPhoto(photo, albumName, allPhotosList);
                        }
                      };

                      return (
                        <div
                          key={photo.id}
                          onClick={handleCardClick}
                          className={`group relative aspect-video bg-neutral-900 rounded-xl overflow-hidden shadow-sm border ${
                            isMultiSelectMode 
                              ? isSelected 
                                ? 'border-[#EB0A1E] ring-2 ring-[#EB0A1E]/30 scale-[0.98]'
                                : 'border-neutral-200 opacity-60 hover:opacity-90'
                              : 'border-neutral-200 hover:border-neutral-450 hover:shadow-md'
                          } cursor-pointer transition-all duration-300 flex flex-col justify-between`}
                        >
                          <img
                            src={photo.thumbnailUrl || photo.imageUrl}
                            alt={photo.title}
                            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-110 opacity-95 hover:opacity-100"
                            loading="lazy"
                            referrerPolicy="no-referrer"
                          />
                          
                          {/* Checkbox indicator */}
                          {isMultiSelectMode && (
                            <div className="absolute top-2.5 right-2.5 z-10 select-none">
                              <div className={`w-5 h-5 rounded-full border flex items-center justify-center transition-colors shadow-md ${
                                isSelected 
                                  ? 'bg-[#EB0A1E] border-[#EB0A1E] text-white font-bold' 
                                  : 'bg-black/40 border-white/60 text-transparent'
                              }`}>
                                {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                              </div>
                            </div>
                          )}

                          {/* Top Type Indicator Badge */}
                          <div className="absolute top-2 left-2 flex gap-1">
                            <span className="px-1.5 py-0.5 rounded text-[8px] uppercase font-bold tracking-wider bg-white/95 text-neutral-900 shadow-sm font-sans">
                              {photo.catalogType === 'car_images' ? 'Ảnh xe' : 'Phụ kiện'}
                            </span>
                          </div>

                          {/* Bottom overlay labels */}
                          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-3 flex flex-col justify-end">
                            <span className="text-[9px] text-white/80 font-mono tracking-widest uppercase">
                              {car.name} &bull; {albumName}
                            </span>
                            <p className="text-[11px] font-bold text-white truncate leading-tight mt-0.5" title={photo.title}>
                              {photo.title}
                            </p>
                          </div>

                          {/* Hover Overlay */}
                          {!isMultiSelectMode && (
                            <div className="absolute inset-0 flex items-center justify-center bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity">
                              <span className="bg-[#EB0A1E] text-white px-3 py-1 text-[10px] rounded-full font-bold shadow">
                                XEM ẢNH
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  /* Empty state for photos */
                  <div className="text-center py-12 md:py-16 bg-neutral-50 rounded-2xl border border-dashed border-neutral-200 p-6 space-y-4">
                    <p className="text-sm font-bold text-neutral-700">
                      Không tìm thấy ảnh phù hợp. Hãy thử tìm theo tên xe, màu xe, nội thất hoặc phụ kiện.
                    </p>
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="px-4 py-2 bg-neutral-905 text-white bg-neutral-900 hover:bg-[#EB0A1E] text-xs font-bold rounded-xl transition-all cursor-pointer font-sans"
                    >
                      Quay lại trang chủ
                    </button>
                  </div>
                )
              ) : (
                /* Albums match view */
                searchResults.albums.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
                    {searchResults.albums.map((album) => {
                      const photoCount = images.filter(img => img.albumIds?.includes(album.id) && img.status === 'approved').length;
                      
                      // Associated vehicle/car model resolver
                      const car = vehicles.find(v => v.id === album.vehicleId);
                      let associatedCarName = "";
                      if (car) {
                        associatedCarName = car.name;
                      } else if (album.vehicleIds && album.vehicleIds.length > 0) {
                        const matchingCarObj = vehicles.find(v => album.vehicleIds?.includes(v.id) && v.status === 'active');
                        if (matchingCarObj) {
                          associatedCarName = matchingCarObj.name;
                        }
                      }
                      
                      const catalogLabel = album.catalogType === 'car_images' ? 'Ảnh xe thực tế' : 'Phụ kiện chính hãng';
                      const formattedCarName = formatToyotaVehicleName(associatedCarName);

                      return (
                        <div
                          key={album.id}
                          onClick={() => handleOpenAlbum(album)}
                          className="group bg-neutral-50 rounded-2xl border border-neutral-200 overflow-hidden hover:border-neutral-400 hover:shadow-lg transition-all duration-300 flex flex-col cursor-pointer"
                        >
                          {/* Card Banner / Cover Wrap */}
                          <div className="relative aspect-video overflow-hidden bg-neutral-100 shrink-0">
                            <img
                              src={album.coverImageUrl}
                              alt={album.name}
                              className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
                              referrerPolicy="no-referrer"
                            />
                            {/* Type badge sticker */}
                            <div className="absolute top-3 left-3 flex gap-1 z-10">
                              <span className={`px-2 py-0.5 rounded-md text-[8.5px] font-black uppercase tracking-wider shadow-sm border ${
                                album.catalogType === 'car_images'
                                  ? 'bg-red-50 text-red-700 border-red-200'
                                  : 'bg-blue-50 text-blue-700 border-blue-200'
                              }`}>
                                {catalogLabel}
                              </span>
                            </div>
                            
                            {/* Image count stickers */}
                            <div className="absolute bottom-3 right-3 bg-black/75 px-2 py-1 rounded-md text-[10px] text-white font-bold font-mono shadow-md backdrop-blur-xs flex items-center gap-1">
                              <BookOpen className="w-3.5 h-3.5 text-[#EB0A1E]" />
                              {photoCount} ảnh
                            </div>
                          </div>

                          {/* Card details */}
                          <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                            <div className="space-y-1">
                              {formattedCarName && (
                                <p className="text-[10px] text-[#EB0A1E] font-black uppercase tracking-wider font-mono">
                                  {formattedCarName}
                                </p>
                              )}
                              <h3 className="text-sm font-bold text-neutral-850 line-clamp-2 leading-snug group-hover:text-[#EB0A1E] transition-colors">
                                {album.name}
                              </h3>
                              {album.description && (
                                <p className="text-xs text-neutral-500 line-clamp-2 leading-relaxed font-sans">
                                  {album.description}
                                </p>
                              )}
                            </div>

                            {/* Action triggering button */}
                            <div className="pt-2.5 border-t border-neutral-150 flex items-center justify-between text-xs text-neutral-550 font-bold">
                              <span>Mở album chi tiết</span>
                              <ChevronRight className="w-4 h-4 text-neutral-400 group-hover:text-[#EB0A1E] group-hover:translate-x-1 transition-all" />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  /* Empty state for albums */
                  <div className="text-center py-12 md:py-16 bg-neutral-50 rounded-2xl border border-dashed border-neutral-200 p-6 space-y-4">
                    <p className="text-sm font-bold text-neutral-700">
                      Không tìm thấy album phù hình phù hợp. Vui lòng thử từ khóa khác.
                    </p>
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="px-4 py-2 bg-neutral-900 text-white hover:bg-[#EB0A1E] text-xs font-bold rounded-xl transition-all cursor-pointer font-sans"
                    >
                      Quay lại trang chủ
                    </button>
                  </div>
                )
              )}

              {/* Collateral catalog and album search matches shortcut navigation */}
              {(searchResults.cars.length > 0 || searchResults.albums.length > 0) && (
                <div className="border-t border-neutral-100 pt-5 space-y-4">
                  <p className="text-xs font-bold text-neutral-400 uppercase tracking-widest font-mono">Lối tắt tra cứu danh mục nhanh</p>
                  <div className="flex flex-wrap gap-2">
                    {searchResults.cars.map(car => (
                      <button
                        key={car.id}
                        type="button"
                        onClick={() => {
                          onSelectCar(car);
                          setSearchQuery('');
                        }}
                        className="px-3 py-2 rounded-xl border border-neutral-200/80 bg-neutral-50 hover:bg-[#EB0A1E] hover:text-white text-neutral-800 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                      >
                        <CarIcon className="w-3.5 h-3.5 shrink-0" />
                        Xem Catalog: {car.name}
                      </button>
                    ))}
                    {searchResults.albums.map(album => {
                      const car = vehicles.find(v => v.id === album.vehicleId);
                      if (!car) return null;
                      return (
                        <button
                          key={album.id}
                          type="button"
                          onClick={() => {
                            handleOpenAlbum(album);
                            setSearchQuery('');
                          }}
                          className="px-3 py-2 rounded-xl border border-neutral-200/80 bg-neutral-50 hover:bg-[#EB0A1E] hover:text-white text-neutral-800 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                        >
                          <Layers className="w-3.5 h-3.5 text-[#EB0A1E] shrink-0" />
                          Album: {album.name} ({car.name})
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

            </div>
          </section>

          {/* Back to Home Button */}
          <div className="max-w-7xl mx-auto px-4 md:px-8 mt-12 text-center pb-8">
            <button
              onClick={() => setSearchQuery('')}
              className="px-5 py-3 border border-neutral-300 hover:border-neutral-400 bg-white hover:bg-neutral-50 rounded-xl text-xs font-bold text-neutral-600 transition-all shadow-sm cursor-pointer"
            >
              &larr; Thu gọn kết quả tìm kiếm và quay về trang chủ
            </button>
          </div>
        </>
      ) : (
        <>
          {/* Model Categories section */}
          <section id="catalog-grid-section" className="max-w-7xl mx-auto px-4 md:px-8 mt-12 space-y-6">
            
            {homeMode !== 'all' && (
              <div className="flex items-center gap-1.5 text-xs text-neutral-500 font-medium">
                <button 
                  onClick={() => setHomeMode('all')} 
                  className="hover:text-[#EB0A1E] font-bold transition-colors cursor-pointer"
                >
                  Trang chủ
                </button>
                <span className="text-neutral-300">/</span>
                <span className="text-neutral-700 font-bold uppercase tracking-wider text-[10px]">
                  {homeMode === 'car_images' ? 'Thư mục ảnh xe' : 'Thư mục ảnh phụ kiện'}
                </span>
              </div>
            )}

            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-neutral-200 pb-5">
              <div>
                <h2 className="text-2xl font-black text-neutral-950 flex flex-wrap items-center gap-2">
                  <BookOpen className="w-6 h-6 text-[#EB0A1E]" />
                  {homeMode === 'all' && `DANH SÁCH DÒNG XE ${(currentCompany?.name || 'TOYOTA HÀ ĐÔNG').toUpperCase()}`}
                  {homeMode === 'car_images' && 'CHỌN DÒNG XE ĐỂ XEM ẢNH XE'}
                  {homeMode === 'accessory_images' && 'CHỌN DÒNG XE ĐỂ XEM PHỤ KIỆN'}
                  {homeMode !== 'all' && (
                    <button
                      onClick={() => setHomeMode('all')}
                      className="text-[10px] font-bold text-neutral-600 bg-neutral-100 hover:bg-neutral-200 border border-neutral-200 px-2.5 py-1 rounded-md transition-all cursor-pointer normal-case uppercase tracking-wide ml-2"
                    >
                      &larr; Quay lại trang chủ
                    </button>
                  )}
                </h2>
                <p className="text-neutral-500 text-xs mt-1">
                  {homeMode === 'all' && 'Thư viện catalog xe mẫu kỹ thuật số có sẵn. Nhấp chọn bất cứ dòng xe để tra cứu và xem chi tiết.'}
                  {homeMode === 'car_images' && 'Chọn một dòng xe dưới đây để xem danh bạ hình ảnh thực tế, xe mới bàn giao và các góc hình mẫu.'}
                  {homeMode === 'accessory_images' && 'Chọn một dòng xe dưới đây để xem chi tiết danh mục phụ kiện lắp đặt chính hãng.'}
                </p>
              </div>

              {/* Modern filter segment pill tabs */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
                {carCategories.map(cat => (
                  <button
                    key={cat}
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                      selectedCategory === cat 
                        ? 'bg-neutral-900 text-white shadow-sm font-bold' 
                        : 'bg-neutral-100 hover:bg-neutral-200 text-neutral-600'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {/* Toyota Catalog Grid */}
            {vehicles.length === 0 ? (
              <div id="firestore-empty-state-card" className="bg-white rounded-2xl border border-neutral-200 p-12 text-center space-y-4 shadow-sm w-full coll-span-full">
                <div className="w-16 h-16 bg-red-50 rounded-full flex items-center justify-center mx-auto border border-red-100">
                  <CarIcon className="w-8 h-8 text-[#EB0A1E]" />
                </div>
                <div className="space-y-1.5 max-w-md mx-auto">
                  <h3 id="empty-state-greeting" className="text-sm font-bold text-neutral-800 font-sans">Chưa có dữ liệu xe.</h3>
                  <p className="text-xs text-neutral-500 leading-relaxed font-sans">Vui lòng vào Quản trị để thêm dòng xe.</p>
                </div>
              </div>
            ) : filteredCars.length === 0 ? (
              <div className="bg-white rounded-2xl border border-neutral-200 p-12 text-center space-y-2 shadow-sm w-full col-span-full">
                <p className="text-xs font-semibold text-neutral-500 font-sans">Không tìm thấy dòng xe nào thuộc phân mục &ldquo;{selectedCategory}&rdquo;.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 w-full col-span-full">
                {filteredCars.map((car) => {
                  // Car photos counts
                  const carAlbumsCount = albums.filter(al => 
                    al.vehicleId === car.id && 
                    al.catalogType === 'car_images' && 
                    al.status === 'active'
                  ).length;
                  
                  const carImagesCount = images.filter(img => 
                    img.vehicleId === car.id && 
                    img.catalogType === 'car_images' && 
                    img.status === 'approved'
                  ).length;

                  // Accessory counts
                  const accessoryAlbumsCount = albums.filter(al => 
                    al.vehicleId === car.id && 
                    al.catalogType === 'accessory_images' && 
                    al.status === 'active'
                  ).length;
                  
                  const accessoryImagesCount = images.filter(img => 
                    img.vehicleId === car.id && 
                    img.catalogType === 'accessory_images' && 
                    img.status === 'approved'
                  ).length;

                  // Overall albumCount
                  const albumCount = albums.filter(al => al.vehicleId === car.id).length;

                  return (
                    <div
                      key={car.id}
                      id={`car-card-${car.id}`}
                      className="group bg-white rounded-2xl border border-neutral-200 overflow-hidden hover:shadow-xl hover:border-neutral-350 transition-all duration-300 flex flex-col justify-between"
                    >
                      
                      {/* Visual card cover thumbnail */}
                      <div className="relative aspect-video w-full bg-neutral-100 overflow-hidden">
                        <img
                          src={car.coverImageUrl}
                          alt={car.name}
                          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105 animate-fade-in"
                          referrerPolicy="no-referrer"
                        />
                        {/* Category overlay label */}
                        <span className="absolute top-3 left-3 px-2 py-0.5 rounded text-[10px] uppercase font-bold tracking-widest bg-white text-neutral-900 shadow-sm font-mono">
                          {car.category}
                        </span>

                        {/* Red/Black Accent Ribbon */}
                        <div className="absolute right-0 bottom-0 px-3 py-1 text-[10px] font-bold text-white bg-neutral-900 bg-opacity-90 rounded-tl-lg font-mono">
                          {homeMode === 'all' && `${albumCount} THƯ MỤC`}
                          {homeMode === 'car_images' && `${carAlbumsCount} THƯ MỤC XE`}
                          {homeMode === 'accessory_images' && `${accessoryAlbumsCount} ALBUM PHỤ KIỆN`}
                        </div>
                      </div>

                      {/* Car information details */}
                      <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                        <div className="space-y-2">
                          <h3 className="text-lg font-bold text-neutral-900 leading-tight group-hover:text-[#EB0A1E] transition-colors" id={`car-title-${car.id}`}>
                            {car.name}
                          </h3>
                          <p className="text-xs text-neutral-500 font-mono font-medium">
                            Mức giá đề xuất: <span className="text-neutral-800 font-bold">{car.priceRange}</span>
                          </p>
                          
                          {homeMode === 'all' ? (
                            <p className="text-xs text-neutral-600 line-clamp-2 leading-relaxed">
                              {car.description}
                            </p>
                          ) : homeMode === 'car_images' ? (
                            <div className="space-y-1 bg-neutral-50 p-2.5 rounded-lg border border-neutral-150">
                              <div className="flex items-center justify-between text-[11px] text-neutral-500 font-mono">
                                <span>Số thư mục ảnh xe:</span>
                                <span className="font-bold text-neutral-800">{carAlbumsCount}</span>
                              </div>
                              <div className="flex items-center justify-between text-[11px] text-neutral-500 font-mono">
                                <span>Góc độ thực tế:</span>
                                <span className="font-bold text-neutral-800">{carImagesCount} ảnh</span>
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-1 bg-neutral-50 p-2.5 rounded-lg border border-neutral-150">
                              <div className="flex items-center justify-between text-[11px] text-[#EB0A1E] font-medium">
                                <span>Số album phụ kiện:</span>
                                <span className="font-extrabold">{accessoryAlbumsCount}</span>
                              </div>
                              <div className="flex items-center justify-between text-[11px] text-neutral-500 font-mono">
                                <span>Lượt lắp đặt thực tế:</span>
                                <span className="font-bold text-neutral-800">{accessoryImagesCount} ảnh</span>
                              </div>
                            </div>
                          )}
                        </div>

                        {/* View Details Call To Action button */}
                        <button
                          onClick={() => {
                            if (homeMode === 'car_images') {
                              if (onSelectCarWithAlbum) {
                                onSelectCarWithAlbum(car, 'vehicle', null);
                              } else {
                                onSelectCar(car);
                              }
                            } else if (homeMode === 'accessory_images') {
                              if (onSelectCarWithAlbum) {
                                onSelectCarWithAlbum(car, 'accessory', null);
                              } else {
                                onSelectCar(car);
                              }
                            } else {
                              onSelectCar(car);
                            }
                          }}
                          className={`w-full py-2.5 rounded-xl font-bold text-xs tracking-wider transition-all flex items-center justify-center gap-1.5 uppercase cursor-pointer ${
                            homeMode === 'accessory_images'
                              ? 'bg-red-50 hover:bg-[#EB0A1E] text-[#EB0A1E] hover:text-white border border-red-200/50 hover:border-transparent'
                              : 'bg-neutral-100/80 hover:bg-[#EB0A1E] text-neutral-900 hover:text-white'
                          }`}
                        >
                          {homeMode === 'all' && 'Xem Album & Phụ kiện'}
                          {homeMode === 'car_images' && 'Xem ảnh xe'}
                          {homeMode === 'accessory_images' && 'Xem phụ kiện'}
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>

                      </div>

                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* NEWLY UPDATED PHOTO SECTION */}
          <section className="max-w-7xl mx-auto px-4 md:px-8 mt-16 space-y-6">
            <div className="border-t border-neutral-200 pt-10">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-3 flex-wrap">
                    <h2 className="text-2xl font-black text-neutral-950 flex items-center gap-2">
                      <Sparkles className="w-6 h-6 text-[#EB0A1E]" /> ẢNH MỚI CẬP NHẬT 
                    </h2>
                    <span className="text-[10px] font-mono tracking-widest text-[#EB0A1E] uppercase bg-red-100 border border-red-200 px-3 py-1 rounded-full font-bold">
                      LATEST LIVE
                    </span>
                  </div>
                  <p className="text-neutral-500 text-xs max-w-xl">
                    Sản phẩm thực tế bàn giao, phụ kiện chính hiệu vừa lắp đặt tại {currentCompany?.name || "Toyota Hà Đông"}.
                  </p>
                </div>

                {newlyAddedPhotos.length > 0 && (
                  <div className="flex flex-wrap gap-2 items-center">
                    <button
                      type="button"
                      onClick={() => setIsMultiSelectMode?.(!isMultiSelectMode)}
                      className={`px-4 py-2.5 text-xs font-bold rounded-xl flex items-center gap-2 border transition-all cursor-pointer shrink-0 ${
                        isMultiSelectMode 
                          ? 'bg-neutral-950 text-white border-neutral-900 shadow-md hover:bg-neutral-900 animate-pulse'
                          : 'bg-white hover:bg-neutral-50 text-neutral-800 border-neutral-300 shadow-sm'
                      }`}
                    >
                      {isMultiSelectMode ? (
                        <>
                          <X className="w-3.5 h-3.5 text-[#EB0A1E]" /> Thoát chọn
                        </>
                      ) : (
                        <>
                          <Layers className="w-3.5 h-3.5 text-[#EB0A1E]" /> Chọn nhiều ảnh
                        </>
                      )}
                    </button>

                    {isMultiSelectMode && (
                      <>
                        <button
                          type="button"
                          disabled={currentVisiblePhotos.length === 0}
                          onClick={handleSelectAll}
                          className="px-4 py-2.5 text-xs font-extrabold rounded-xl bg-red-50 hover:bg-red-100 disabled:bg-neutral-100 text-[#EB0A1E] disabled:text-neutral-400 border border-red-200 hover:border-red-300 disabled:border-neutral-200 shadow-sm flex items-center gap-1.5 transition-all cursor-pointer shrink-0 active:scale-95 duration-150"
                        >
                          Chọn tất cả ({Math.min(currentVisiblePhotos.length, MAX_DIRECT_SHARE_IMAGES)})
                        </button>
                        <button
                          type="button"
                          disabled={selectedPhotoIds.length === 0}
                          onClick={handleDeselectAll}
                          className="px-4 py-2.5 text-xs font-semibold rounded-xl bg-white hover:bg-neutral-50 disabled:bg-neutral-50 text-neutral-600 disabled:text-neutral-450 border border-neutral-200 hover:border-neutral-300 disabled:border-neutral-150 shadow-sm flex items-center gap-1.5 transition-all cursor-pointer shrink-0 active:scale-95 duration-150"
                        >
                          <span className="hidden sm:inline">Bỏ chọn tất cả</span>
                          <span className="inline sm:hidden">Bỏ chọn</span>
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Photogrid style */}
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
              {newlyAddedPhotos.map((photo) => (
                <LatestPhotoCard
                  key={photo.id}
                  photo={photo}
                  albums={albums}
                  vehicles={vehicles}
                  onSelectPhoto={onSelectPhoto}
                  newlyAddedPhotos={newlyAddedPhotos}
                  isMultiSelectMode={isMultiSelectMode}
                  selectedPhotoIds={selectedPhotoIds}
                  togglePhotoSelection={togglePhotoSelection}
                />
              ))}
            </div>
          </section>
        </>
      )}

      {/* Footer Area */}
      <footer className="bg-neutral-950 text-white mt-24 py-12 px-6 border-t border-neutral-900 relative overflow-hidden">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-6 relative z-10">
          <div className="flex items-center gap-3">
            <ToyotaHadongLogo className="h-8 md:h-11" textColor="text-white" subtextColor="text-neutral-500" companyName={currentCompany?.name} companyLogoUrl={currentCompany?.logoUrl} />
          </div>

          <div className="text-center md:text-right space-y-1">
            <p className="text-xs text-neutral-400">Copyright © 2026 {currentCompany?.fullName || "Công ty Cổ phần Toyota Hà Đông"}.</p>
            <p className="text-[10px] text-neutral-600 font-mono">Dữ liệu hình ảnh phục vụ hoạt động tư vấn bán hàng và phụ kiện tại {currentCompany?.name || "Toyota Hà Đông"}.</p>
          </div>
        </div>
      </footer>



    </div>

  );
}
